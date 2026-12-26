'use client'

/**
 * Agenda de la société BTP (29/11/2026). Demandes de Frédéric du 28/11/2026 :
 * - « il faut pouvoir plusieurs agendas pour le gérant par exemple » : agendas nommés et colorés, affichés ou masqués
 *   (case à cocher, retenue sur l'appareil ; un agenda masqué ne sonne pas) ;
 * - « Réunions, Rendez-vous (physique et téléphonique on doit pouvoir différencier sur le même agenda) » : un type par
 *   événement, avec son pictogramme (👥 réunion, 📍 sur place, 📞 téléphonique) sur la couleur de son agenda ;
 * - « Début et fin de chantiers » : lus dans les chantiers (🚧 début, 🏁 fin), calque « Chantiers » ;
 * - « chronogramme fin de chantier » : sous la grille ;
 * - « sur les cases des jours de l'agenda on voit en tout petit l'heure et nom client ; quand on clique dessus une bulle
 *   d'info s'ouvre » : chaque élément est un bouton qui ouvre sa bulle (BulleAgenda), dans toutes les vues.
 * Les réservations clients (table bookings) restent dans l'agenda, avec leurs actions. L'artisan garde
 * components/dashboard/CalendarSection.tsx, inchangé (règle n° 1).
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useLocale } from '@/lib/i18n/context'
import { estAppMobile } from '@/lib/app-mobile'
import { surActivationClavier } from '@/lib/a11y/activation-clavier'
import { cleDate, dateDeCle, dateLisible } from '@/lib/agenda/dates'
import {
  COULEURS_AGENDA,
  chronogrammeFins,
  decalerPeriode,
  elementsDuJour,
  grilleDuMois,
  heurePleine,
  heuresDeLaGrille,
  iconeType,
  interlocuteurElement,
  joursDeLaSemaine,
  libelleType,
  plageAffichee,
  TYPES_EVENEMENT,
  type ContexteAgenda,
  type ElementAgenda,
  type EvenementEcran,
  type JalonChantier,
  type VueAgenda,
} from '@/lib/btp/agenda-regles'
import {
  EVENEMENT_AGENDA_MODIFIE,
  changerStatutEvenement,
  creerAgenda,
  creerEvenement,
  lireAgenda,
  messageAgenda,
  modifierAgenda,
  modifierEvenement,
  retirerAgenda,
  supprimerEvenement,
  type EvenementAEnvoyer,
} from '@/lib/btp/agenda-client'
import { ecrireAgendasMasques, lireAgendasMasques } from '@/lib/btp/rappels-agenda'
import ModaleAbsence, { type AbsenceForm } from '@/components/dashboard/agenda/ModaleAbsence'
import { useThemeVars } from '@/components/dashboard/useThemeVars'
import BulleAgenda, { type ActionsBulle } from './BulleAgenda'
import ChronogrammeFins from './ChronogrammeFins'
import ModaleAgendaBtp from './ModaleAgendaBtp'
import ModaleEvenement, { evenementVide } from './ModaleEvenement'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { paysOuLangue } from '@/lib/btp/pays-societe'
import type { Artisan, Booking } from '@/lib/types'

/** Calques retenus avec les agendas masqués (mêmes clés de l'appareil). */
const CALQUE_CHANTIERS = '__chantiers'
const CALQUE_RESERVATIONS = '__reservations'

interface AbsenceInfo { absent: boolean; reason: string; label: string; source: string; id: string }

export interface AgendaBtpSectionProps {
  artisan: Artisan
  bookings: Booking[]
  pendingBookings: Booking[]
  /** Heures pleines des horaires d'ouverture (useAvailability.getCalendarHours). */
  getCalendarHours: () => string[]
  /** Horaires d'ouverture : jours ouvrés de la vue Semaine (aucun : du lundi au vendredi). */
  availability: ReadonlyArray<{ day_of_week: number; is_available: boolean }>
  isDateAbsent: (date: Date) => AbsenceInfo
  deleteAbsence: (id: string) => void
  showAbsenceModal: boolean
  setShowAbsenceModal: (v: boolean) => void
  newAbsence: AbsenceForm
  setNewAbsence: (v: AbsenceForm) => void
  createAbsence: () => void
  updateBookingStatus: (bookingId: string, newStatus: string) => void
  openDashMessages: (booking: Booking) => void
  transformBookingToDevis: (booking: Booking) => void
  onNavigate: (page: string) => void
  /**
   * « RDV » d'un client dans la Base clients (ClientsSection) : la page pose newRdv (nom du client) et showNewRdv ;
   * l'agenda ouvre alors « Nouvel événement » prérempli, et remet le drapeau à faux en le fermant.
   */
  showNewRdv?: boolean
  setShowNewRdv?: (v: boolean) => void
  newRdv?: { client_name: string; date: string; time: string; address: string; phone: string }
  /** Notification « nouvelle réservation » : la page pose selectedBooking et showBookingDetail ; l'agenda ouvre sa bulle. */
  showBookingDetail?: boolean
  setShowBookingDetail?: (v: boolean) => void
  selectedBooking?: Booking | null
  setSelectedBooking?: (v: Booking | null) => void
  /** Pays de la fiche de la société : fériés d'une obra dont le code postal ne dit pas le pays. */
  pays?: PaysObra
}

type ModaleEvt = { id: string | null; initial: EvenementAEnvoyer }
type ModaleAg = { id: string | null; nom: string; couleur: string; membreId: string | null }

function couleurElement(el: ElementAgenda): string {
  switch (el.genre) {
    case 'evenement': return el.agenda?.couleur ?? COULEURS_AGENDA[7]
    case 'reservation': return el.reservation.status === 'pending' ? '#F59E0B' : el.reservation.status === 'completed' ? '#16A34A' : '#2563EB'
    case 'debut_chantier': return '#16A34A'
    case 'fin_chantier': return '#DC2626'
  }
}

function iconeElement(el: ElementAgenda): string {
  switch (el.genre) {
    case 'evenement': return iconeType(el.evenement.type)
    case 'reservation': return '🧾'
    case 'debut_chantier': return '🚧'
    case 'fin_chantier': return '🏁'
  }
}

function versEnvoi(e: EvenementEcran): EvenementAEnvoyer {
  return {
    agendaId: e.agendaId, type: e.type, titre: e.titre, date: e.date, journeeEntiere: e.journeeEntiere,
    heureDebut: e.heureDebut, heureFin: e.heureFin, interlocuteur: e.interlocuteur, telephone: e.telephone,
    adresse: e.adresse, chantierId: e.chantierId, notes: e.notes, rappelMinutes: e.rappelMinutes, statut: e.statut,
  }
}

export default function AgendaBtpSection(props: AgendaBtpSectionProps) {
  const {
    artisan, bookings, pendingBookings, getCalendarHours, availability, isDateAbsent, deleteAbsence,
    showAbsenceModal, setShowAbsenceModal, newAbsence, setNewAbsence, createAbsence,
    updateBookingStatus, openDashMessages, transformBookingToDevis, onNavigate,
    showNewRdv, setShowNewRdv, newRdv, showBookingDetail, setShowBookingDetail, selectedBooking, setSelectedBooking,
  } = props
  const tv = useThemeVars(true)
  const isPt = useLocale() === 'pt'
  const pays = paysOuLangue(props.pays, isPt)
  const dateLocale = isPt ? 'pt-PT' : 'fr-FR'
  const aujourdhui = cleDate(new Date())
  const heuresBase = getCalendarHours()
  const joursOuvres = (availability ?? []).filter(a => a.is_available).map(a => a.day_of_week)

  const [vue, setVue] = useState<VueAgenda>('week')
  const [reference, setReference] = useState(aujourdhui)
  const { du, au } = plageAffichee(vue, reference)
  const [contexte, setContexte] = useState<ContexteAgenda | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [masques, setMasques] = useState<Set<string>>(() => lireAgendasMasques(artisan.id))
  const [bulle, setBulle] = useState<{ element: ElementAgenda; x: number; y: number } | null>(null)
  const [modaleEvt, setModaleEvt] = useState<ModaleEvt | null>(null)
  const [modaleAg, setModaleAg] = useState<ModaleAg | null>(null)
  const [enCours, setEnCours] = useState(false)
  // Notification du navigateur (hors de l'appli) : le bouton « Activer » ne s'affiche que tant qu'elle n'est ni accordée
  // ni refusée. L'écran ne s'affiche qu'une fois connecté, jamais rendu côté serveur.
  const [permissionNavigateur, setPermissionNavigateur] = useState<string | null>(() =>
    typeof window !== 'undefined' && !estAppMobile() && typeof Notification !== 'undefined' ? Notification.permission : null)

  useEffect(() => {
    let actif = true
    void lireAgenda(du, au).then(r => {
      if (!actif) return
      if (r.ok) { setContexte(r.valeur); setErreur(null) } else setErreur(r.code)
    })
    return () => { actif = false }
  }, [du, au, version])

  const recharger = useCallback(() => setVersion(v => v + 1), [])

  // Le jour même, lu à part : le compteur « Aujourd'hui » reste juste quand une autre période est affichée.
  const [contexteDuJour, setContexteDuJour] = useState<ContexteAgenda | null>(null)
  useEffect(() => {
    let actif = true
    void lireAgenda(aujourdhui, aujourdhui).then(r => { if (actif && r.ok) setContexteDuJour(r.valeur) })
    return () => { actif = false }
  }, [aujourdhui, version])

  const agendas = useMemo(() => contexte?.agendas ?? [], [contexte])
  const evenements = useMemo(() => contexte?.evenements ?? [], [contexte])
  const chantiers = useMemo(() => contexte?.chantiers ?? [], [contexte])
  const ecriture = !!contexte?.disponible && !!contexte?.ecriture

  const elementsPar = useMemo(() => {
    const parJour = new Map<string, ElementAgenda[]>()
    const jours = vue === 'month' ? grilleDuMois(reference) : vue === 'week' ? joursDeLaSemaine(reference) : [reference]
    for (const jour of jours) {
      parJour.set(jour, elementsDuJour(jour, {
        evenements, agendas, agendasMasques: masques, reservations: bookings, chantiers,
        avecChantiers: !masques.has(CALQUE_CHANTIERS), avecReservations: !masques.has(CALQUE_RESERVATIONS), avecAnnules: true,
      }))
    }
    return parJour
  }, [vue, reference, evenements, agendas, masques, bookings, chantiers])
  const elementsDe = (jour: string) => elementsPar.get(jour) ?? []

  const basculer = (id: string) => {
    setMasques(prev => {
      const suivant = new Set(prev)
      if (suivant.has(id)) suivant.delete(id)
      else suivant.add(id)
      ecrireAgendasMasques(artisan.id, suivant)
      window.dispatchEvent(new Event(EVENEMENT_AGENDA_MODIFIE))
      return suivant
    })
  }

  const ouvrirBulle = (element: ElementAgenda, cible: HTMLElement) => {
    const r = cible.getBoundingClientRect()
    setBulle({ element, x: r.right, y: r.top + 10 })
  }

  const nouvelEvenement = (date: string, heure: string | null) => {
    if (!ecriture) return
    const premier = agendas.find(a => !masques.has(a.id)) ?? agendas[0] ?? null
    setModaleEvt({ id: null, initial: evenementVide(date, heure, premier?.id ?? null) })
  }

  const enregistrerEvenement = async (e: EvenementAEnvoyer) => {
    setEnCours(true)
    const r = modaleEvt?.id ? await modifierEvenement(modaleEvt.id, e) : await creerEvenement(e, isPt)
    setEnCours(false)
    if (!r.ok) { toast.error(messageAgenda(r.code, isPt)); return }
    toast.success(modaleEvt?.id ? (isPt ? 'Evento guardado' : 'Événement enregistré') : (isPt ? 'Evento criado' : 'Événement créé'))
    fermerModaleEvt()
    recharger()
  }

  const enregistrerAgenda = async (a: { nom: string; couleur: string }) => {
    if (!modaleAg) return
    setEnCours(true)
    // L'employé de l'agenda (membre_id, sans écran pour l'instant) est gardé tel quel au renommage.
    const saisie = { nom: a.nom, couleur: a.couleur, membreId: modaleAg.membreId }
    const r = modaleAg.id ? await modifierAgenda(modaleAg.id, saisie) : await creerAgenda(saisie)
    setEnCours(false)
    if (!r.ok) { toast.error(messageAgenda(r.code, isPt)); return }
    setModaleAg(null)
    recharger()
  }

  const retirerAgendaCourant = async () => {
    if (!modaleAg?.id) return
    if (!window.confirm(isPt
      ? 'Retirar esta agenda? Os seus eventos deixam de ser mostrados.'
      : 'Retirer cet agenda ? Ses événements ne seront plus affichés.')) return
    setEnCours(true)
    const r = await retirerAgenda(modaleAg.id)
    setEnCours(false)
    if (!r.ok) { toast.error(messageAgenda(r.code, isPt)); return }
    setModaleAg(null)
    recharger()
  }

  // Demandes de la page (Base clients, notification) : déduites des propriétés, closes à la fermeture.
  const demandeNouveau: ModaleEvt | null = !modaleEvt && showNewRdv && ecriture && newRdv ? {
    id: null,
    initial: {
      ...evenementVide(newRdv.date || aujourdhui, newRdv.time || null, (agendas.find(a => !masques.has(a.id)) ?? agendas[0])?.id ?? null),
      interlocuteur: newRdv.client_name || null, telephone: newRdv.phone || null, adresse: newRdv.address || null,
    },
  } : null
  const modaleAffichee = modaleEvt ?? demandeNouveau
  const fermerModaleEvt = () => {
    setModaleEvt(null)
    if (showNewRdv) setShowNewRdv?.(false)
  }
  const bulleDemandee = !bulle && showBookingDetail && selectedBooking ? {
    element: { genre: 'reservation' as const, cle: `r:${selectedBooking.id}`, heure: selectedBooking.booking_time?.slice(0, 5) ?? null, reservation: selectedBooking },
    x: Math.max(8, (typeof window === 'undefined' ? 1024 : window.innerWidth) / 2 - 170),
    y: 120,
  } : null
  const bulleAffichee = bulle ?? bulleDemandee
  const fermerBulle = useCallback(() => {
    setBulle(null)
    if (showBookingDetail) { setShowBookingDetail?.(false); setSelectedBooking?.(null) }
  }, [showBookingDetail, setShowBookingDetail, setSelectedBooking])

  const reservationParId = (id: string) => bookings.find(b => b.id === id)
  const changerStatut = async (id: string, statut: 'prevu' | 'fait' | 'annule') => {
    const r = await changerStatutEvenement(id, statut)
    if (!r.ok) { toast.error(messageAgenda(r.code, isPt)); return }
    fermerBulle()
    recharger()
  }
  const supprimer = async (id: string) => {
    if (!window.confirm(isPt ? 'Apagar este evento?' : 'Supprimer cet événement ?')) return
    const r = await supprimerEvenement(id)
    if (!r.ok) { toast.error(messageAgenda(r.code, isPt)); return }
    fermerBulle()
    recharger()
  }
  const actionsBulle: ActionsBulle = {
    ecriture,
    onModifier: id => {
      const e = evenements.find(x => x.id === id)
      if (!e) return
      fermerBulle()
      setModaleEvt({ id, initial: versEnvoi(e) })
    },
    onStatut: (id, statut) => { void changerStatut(id, statut) },
    onSupprimer: id => { void supprimer(id) },
    onStatutReservation: (id, statut) => { fermerBulle(); updateBookingStatus(id, statut) },
    onMessagesReservation: id => { const b = reservationParId(id); fermerBulle(); if (b) openDashMessages(b) },
    onDevisReservation: id => { const b = reservationParId(id); fermerBulle(); if (b) transformBookingToDevis(b) },
    onOuvrirChantiers: () => { fermerBulle(); onNavigate('chantiers') },
  }

  // ── Titre de la période ───────────────────────────────────────────────────
  const titre = (() => {
    const d = dateDeCle(reference)
    if (vue === 'day') return d.toLocaleDateString(dateLocale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    if (vue === 'month') return d.toLocaleDateString(dateLocale, { month: 'long', year: 'numeric' })
    const jours = joursDeLaSemaine(reference)
    const fin = dateDeCle(jours[6])
    return `${isPt ? 'Semana de' : 'Semaine du'} ${dateDeCle(jours[0]).getDate()} ${isPt ? 'a' : 'au'} ${fin.toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', year: 'numeric' })}`
  })()

  // ── Chiffres du haut ──────────────────────────────────────────────────────
  const duJour = elementsDuJour(aujourdhui, {
    evenements: contexteDuJour?.evenements ?? [], agendas: contexteDuJour?.agendas ?? agendas, agendasMasques: masques, reservations: bookings, chantiers,
  })
  const compteType = (type: EvenementEcran['type']) => duJour.filter(el => el.genre === 'evenement' && el.evenement.type === type).length
  // En retard : un jour de travail perdu (règle d'Obras), pas seulement la date passée.
  const fins = chronogrammeFins(chantiers, aujourdhui, pays)
  const finsProches = fins.filter(l => l.joursRestants >= 0 && l.joursRestants <= 7).length
  const enRetard = fins.filter(l => l.enRetard).length

  // ── Éléments ──────────────────────────────────────────────────────────────
  const etiquette = (el: ElementAgenda, taille: 'mini' | 'normale') => {
    const couleur = couleurElement(el)
    const annule = el.genre === 'evenement' && el.evenement.statut === 'annule'
    const fait = el.genre === 'evenement' && el.evenement.statut === 'fait'
    const qui = interlocuteurElement(el, isPt)
    const quoi = el.genre === 'evenement' ? libelleType(el.evenement.type, isPt) : ''
    const libelle = `${el.heure ?? ''} ${iconeElement(el)} ${qui}${quoi ? ` (${quoi})` : ''}`.trim()
    const mini = taille === 'mini'
    return (
      <button key={el.cle} type="button" className="agd-ev" title={libelle} aria-label={libelle}
        onClick={ev => { ev.stopPropagation(); ouvrirBulle(el, ev.currentTarget) }}
        style={{
          all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, width: '100%',
          borderLeft: `3px solid ${couleur}`, background: `${couleur}1A`, borderRadius: '0 3px 3px 0',
          padding: mini ? '1px 4px' : '5px 8px', marginBottom: mini ? 2 : 4, fontSize: mini ? 10 : 12, lineHeight: 1.3,
          color: '#1a1a1a', opacity: annule ? 0.5 : 1, textDecoration: annule ? 'line-through' : 'none',
          overflow: 'hidden', whiteSpace: 'nowrap',
        }}>
        <span aria-hidden="true" style={{ flexShrink: 0 }}>{iconeElement(el)}</span>
        {el.heure && <span style={{ flexShrink: 0, fontFamily: 'monospace', color: '#555' }}>{el.heure}</span>}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: mini ? 500 : 600 }}>{qui}</span>
        {!mini && el.genre === 'evenement' && el.evenement.interlocuteur && (
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--tv-text-secondary, #666)' }}>· {el.evenement.titre}</span>
        )}
        {fait && <span aria-hidden="true" style={{ flexShrink: 0 }}>✓</span>}
      </button>
    )
  }

  const absenceDe = (jour: string) => isDateAbsent(dateDeCle(jour))

  const bandeauAbsence = (jour: string) => {
    const a = absenceDe(jour)
    if (!a.absent) return null
    return (
      <div className="bande-etat" style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderLeft: `4px solid ${tv.red}`, background: tv.redBg, fontSize: 12 }}>
        <span style={{ color: tv.red, fontWeight: 600 }}>{a.source === 'devis' ? a.label : `${isPt ? 'Ausente' : 'Absent'} — ${a.reason}`}</span>
        <button type="button" className="v5-btn v5-btn-sm" style={{ color: tv.red, fontSize: 11 }} onClick={() => deleteAbsence(a.id)}>{isPt ? 'Remover' : 'Supprimer'}</button>
      </div>
    )
  }

  const caseVide = (jour: string, heure: string, dateDuJour: string) => ecriture ? {
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': `${isPt ? 'Novo evento' : 'Nouvel événement'} ${dateDuJour} ${heure}`,
    onClick: () => nouvelEvenement(jour, heure),
    onKeyDown: surActivationClavier(() => nouvelEvenement(jour, heure)),
  } : {}

  // ── Grilles ───────────────────────────────────────────────────────────────
  const grilleHoraire = (jours: string[]) => {
    const tous = jours.flatMap(j => elementsDe(j))
    const heures = heuresDeLaGrille(heuresBase, tous.map(el => el.heure))
    const colonnes = `60px repeat(${jours.length}, minmax(0, 1fr))`
    const sansHeure = jours.map(j => elementsDe(j).filter(el => el.heure === null))
    // Une fois par jour et non par case vide (jusqu'à 70 cases en vue Semaine, à chaque rendu).
    const datesLisibles = jours.map(j => dateLisible(j, dateLocale))
    return (
      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: jours.length > 1 ? 800 : 0 }}>
          {jours.length > 1 && (
            <div style={{ display: 'grid', gridTemplateColumns: colonnes, borderBottom: `1px solid ${tv.border}` }}>
              <div />
              {jours.map(j => {
                const d = dateDeCle(j)
                const estAujourdhui = j === aujourdhui
                const absent = absenceDe(j).absent
                return (
                  <button key={j} type="button" onClick={() => { setReference(j); setVue('day') }}
                    style={{ all: 'unset', cursor: 'pointer', padding: 8, textAlign: 'center', borderLeft: `1px solid ${tv.border}`, background: absent ? 'var(--tv-absence-bg, #FBE4E4)' : 'transparent' }}>
                    <div style={{ fontSize: 11, textTransform: 'uppercase', color: estAujourdhui ? tv.primary : absent ? tv.red : 'var(--tv-text-mid, #888)', fontWeight: estAujourdhui ? 700 : 400 }}>
                      {d.toLocaleDateString(dateLocale, { weekday: 'short' })}
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: estAujourdhui ? tv.primary : absent ? tv.red : tv.text }}>{d.getDate()}</div>
                  </button>
                )
              })}
            </div>
          )}
          {jours.length === 1 && bandeauAbsence(jours[0])}
          {sansHeure.some(l => l.length > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: colonnes, borderBottom: `1px solid ${tv.border}`, background: 'var(--tv-bg, #FAFAFA)' }}>
              <div className="agd-journee" style={{ padding: '6px 8px', fontSize: 10, color: 'var(--tv-text-mid, #888)', textAlign: 'right' }}>{isPt ? 'Dia' : 'Journée'}</div>
              {sansHeure.map((liste, i) => (
                <div key={jours[i]} style={{ padding: 4, borderLeft: `1px solid ${tv.border}` }}>
                  {liste.map(el => etiquette(el, jours.length > 1 ? 'mini' : 'normale'))}
                </div>
              ))}
            </div>
          )}
          {heures.map(heure => (
            <div key={heure} style={{ display: 'grid', gridTemplateColumns: colonnes, borderBottom: `1px solid ${tv.border}` }}>
              <div style={{ padding: '6px 8px', textAlign: 'right', fontSize: 11, color: 'var(--tv-text-mid, #888)', fontFamily: 'monospace' }}>{heure}</div>
              {jours.map((j, i) => {
                const ici = elementsDe(j).filter(el => heurePleine(el.heure) === heure)
                const absent = absenceDe(j).absent
                return (
                  <div key={j} {...(ici.length === 0 && !absent ? caseVide(j, heure, datesLisibles[i]) : {})}
                    style={{ minHeight: jours.length > 1 ? 52 : 56, padding: 4, borderLeft: `1px solid ${tv.border}`, background: absent ? 'var(--tv-absence-bg, #FBE4E4)' : undefined, ...(ici.length === 0 && !absent && ecriture ? { cursor: 'pointer' } : {}) }}>
                    {ici.map(el => etiquette(el, jours.length > 1 ? 'mini' : 'normale'))}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    )
  }

  const grilleMois = () => {
    const cases = grilleDuMois(reference)
    const mois = reference.slice(0, 7)
    const nomsJours = isPt ? ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] : ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
    return (
      <div className="agd-mois">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', borderBottom: `1px solid ${tv.border}` }}>
          {nomsJours.map(n => <div key={n} style={{ padding: 8, textAlign: 'center', fontSize: 11, textTransform: 'uppercase', color: 'var(--tv-text-mid, #888)' }}>{n}</div>)}
        </div>
        {Array.from({ length: 6 }, (_, semaine) => (
          <div key={semaine} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', borderBottom: `1px solid ${tv.border}` }}>
            {cases.slice(semaine * 7, semaine * 7 + 7).map(jour => {
              const d = dateDeCle(jour)
              const duMois = jour.slice(0, 7) === mois
              const estAujourdhui = jour === aujourdhui
              const absence = absenceDe(jour)
              const liste = elementsDe(jour)
              const visibles = liste.slice(0, 4)
              const dateDuJour = dateLisible(jour, dateLocale)
              return (
                <div key={jour} style={{ minHeight: 96, padding: 4, borderLeft: `1px solid ${tv.border}`, minWidth: 0,
                  background: absence.absent ? 'var(--tv-absence-bg, #FBE4E4)' : !duMois ? 'var(--tv-bg, #FAFAFA)' : '#fff' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                    <button type="button" onClick={() => { setReference(jour); setVue('day') }}
                      aria-label={dateDuJour}
                      style={{ all: 'unset', cursor: 'pointer', fontSize: 12, fontWeight: 700, width: 22, height: 22, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%',
                        ...(estAujourdhui ? { background: tv.primary, color: '#fff' } : { color: duMois ? tv.text : 'var(--tv-text-mid, #BBB)' }) }}>
                      {d.getDate()}
                    </button>
                    {ecriture && duMois && (
                      <button type="button" onClick={() => nouvelEvenement(jour, null)} aria-label={`${isPt ? 'Novo evento' : 'Nouvel événement'} ${dateDuJour}`}
                        style={{ all: 'unset', cursor: 'pointer', fontSize: 13, color: 'var(--tv-text-mid, #999)', padding: '0 4px' }}>+</button>
                    )}
                  </div>
                  {absence.absent && (
                    <div className="v5-badge v5-badge-red pastille-mois" style={{ fontSize: 9, marginBottom: 2, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {absence.source === 'devis' ? absence.label : absence.reason || (isPt ? 'Ausente' : 'Absent')}
                    </div>
                  )}
                  <div style={{ opacity: duMois ? 1 : 0.55 }}>
                    {visibles.map(el => etiquette(el, 'mini'))}
                  </div>
                  {liste.length > visibles.length && (
                    <button type="button" className="aide-champ" onClick={() => { setReference(jour); setVue('day') }}
                      style={{ all: 'unset', cursor: 'pointer', fontSize: 10, color: 'var(--tv-text-mid, #666)', paddingLeft: 4 }}>
                      +{liste.length - visibles.length} {isPt ? 'mais' : 'de plus'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    )
  }

  const joursSemaine = joursDeLaSemaine(reference).filter(j => {
    const jour = dateDeCle(j).getDay()
    const ouvres = joursOuvres.length > 0 ? joursOuvres : [1, 2, 3, 4, 5]
    return ouvres.includes(jour) || elementsDe(j).length > 0
  })

  const ouvrirJalon = (jalon: JalonChantier, x: number, y: number) =>
    setBulle({ element: { genre: 'fin_chantier', cle: `f:${jalon.chantierId}`, heure: null, jalon }, x, y })

  return (
    <div className="v5-fade agenda-btp">
      <style>{`.agenda-btp button:focus-visible { outline: 2px solid var(--tv-primary, #F57C00); outline-offset: 1px; }`}</style>
      <div className="v5-pg-t" style={{ display: 'flex', flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1>Agenda</h1>
          <p>{isPt ? 'Reuniões, marcações presenciais e telefónicas, obras' : 'Réunions, rendez-vous sur place et téléphoniques, chantiers'}</p>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {(['day', 'week', 'month'] as const).map(v => (
            <button key={v} type="button" onClick={() => setVue(v)} className={`v5-btn v5-btn-sm${vue === v ? ' v5-btn-p' : ''}`}>
              {v === 'day' ? (isPt ? 'Dia' : 'Jour') : v === 'week' ? (isPt ? 'Semana' : 'Semaine') : (isPt ? 'Mês' : 'Mois')}
            </button>
          ))}
          <button type="button" onClick={() => setShowAbsenceModal(true)} className="v5-btn v5-btn-sm v5-btn-d">{isPt ? 'Ausência' : 'Absence'}</button>
          {ecriture && (
            <button type="button" onClick={() => nouvelEvenement(vue === 'day' ? reference : aujourdhui, null)} className="v5-btn v5-btn-sm v5-btn-p">
              + {isPt ? 'Novo evento' : 'Nouvel événement'}
            </button>
          )}
        </div>
      </div>

      <div style={{ padding: 16 }}>
        {erreur && (
          <div role="alert" className="v5-card ag-alerte err" style={{ padding: '12px 16px', marginBottom: 12, borderLeft: '4px solid #DC2626', fontSize: 13 }}>
            {messageAgenda(erreur, isPt)}{' '}
            <button type="button" className="v5-btn v5-btn-sm" onClick={recharger}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
          </div>
        )}
        {contexte && !contexte.disponible && (
          <div role="status" className="v5-card ag-alerte warn" style={{ padding: '12px 16px', marginBottom: 12, borderLeft: '4px solid #F59E0B', fontSize: 13 }}>
            {messageAgenda('migration_requise', isPt)}
          </div>
        )}

        <div className="v5-kpi-g" style={{ marginBottom: 16 }}>
          <div className="v5-kpi hl">
            <div className="v5-kpi-l">{isPt ? 'Hoje' : 'Aujourd’hui'}</div>
            <div className="v5-kpi-v">{duJour.length}</div>
            <div className="v5-kpi-s">📞 {compteType('rdv_telephone')} · 📍 {compteType('rdv_physique')} · 👥 {compteType('reunion')}</div>
          </div>
          <div className="v5-kpi">
            <div className="v5-kpi-l">{isPt ? 'Marcações por confirmar' : 'Réservations à valider'}</div>
            <div className="v5-kpi-v">{pendingBookings.length}</div>
            <div className="v5-kpi-s">{isPt ? 'pedidos de clientes' : 'demandes de clients'}</div>
          </div>
          <div className="v5-kpi">
            <div className="v5-kpi-l">{isPt ? 'Fins de obra em 7 dias' : 'Fins de chantier sous 7 jours'}</div>
            <div className="v5-kpi-v">{finsProches}</div>
            <div className="v5-kpi-s">🏁 {isPt ? 'ver o cronograma' : 'voir le chronogramme'}</div>
          </div>
          <div className="v5-kpi">
            <div className="v5-kpi-l">{isPt ? 'Obras atrasadas' : 'Chantiers en retard'}</div>
            <div className="v5-kpi-v" style={enRetard > 0 ? { color: 'var(--tv-red, #DC2626)' } : undefined}>{enRetard}</div>
            <div className="v5-kpi-s">{isPt ? 'fim prevista ultrapassada' : 'fin prévue dépassée'}</div>
          </div>
        </div>

        {/* Agendas et calques */}
        <div className="v5-card" style={{ marginBottom: 16, padding: '12px 16px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#555', marginRight: 4 }}>Agendas</span>
          {agendas.map(a => (
            <span key={a.id} className="ag-agenda" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: `1px solid ${tv.border}`, borderRadius: 14, padding: '3px 6px 3px 10px', fontSize: 12 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={!masques.has(a.id)} onChange={() => basculer(a.id)} style={{ accentColor: a.couleur }} />
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: a.couleur }} />
                {a.nom}
              </label>
              {ecriture && (
                <button type="button" onClick={() => setModaleAg({ id: a.id, nom: a.nom, couleur: a.couleur, membreId: a.membreId })}
                  aria-label={`${isPt ? 'Modificar' : 'Modifier'} ${a.nom}`} style={{ all: 'unset', cursor: 'pointer', color: 'var(--tv-text-secondary, #999)', padding: '0 4px' }}>✎</button>
              )}
            </span>
          ))}
          {agendas.length === 0 && contexte?.disponible && (
            <span style={{ fontSize: 12, color: 'var(--tv-text-secondary, #666)' }}>
              {isPt ? 'O primeiro evento cria a «Agenda da empresa».' : 'Le premier événement crée l’« Agenda de la société ».'}
            </span>
          )}
          {ecriture && (
            <button type="button" className="v5-btn v5-btn-sm" onClick={() => setModaleAg({ id: null, nom: '', couleur: COULEURS_AGENDA[agendas.length % COULEURS_AGENDA.length], membreId: null })}>
              + Agenda
            </button>
          )}
          <span style={{ width: 1, height: 20, background: tv.border, margin: '0 4px' }} />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={!masques.has(CALQUE_CHANTIERS)} onChange={() => basculer(CALQUE_CHANTIERS)} />
            🚧 🏁 {isPt ? 'Início e fim das obras' : 'Début et fin des chantiers'}
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={!masques.has(CALQUE_RESERVATIONS)} onChange={() => basculer(CALQUE_RESERVATIONS)} />
            🧾 {isPt ? 'Marcações de clientes' : 'Réservations clients'}
          </label>
          {permissionNavigateur === 'default' && (
            <button type="button" className="v5-btn v5-btn-sm" style={{ marginLeft: 'auto' }}
              onClick={() => { void Notification.requestPermission().then(p => setPermissionNavigateur(p)) }}>
              🔔 {isPt ? 'Ativar as notificações' : 'Activer les notifications'}
            </button>
          )}
        </div>

        {/* Légende des types */}
        <div className="agd-legende" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 11, color: 'var(--tv-text-mid, #666)', marginBottom: 8 }}>
          {TYPES_EVENEMENT.filter(t => t !== 'autre').map(t => <span key={t}>{iconeType(t)} {libelleType(t, isPt)}</span>)}
          <span>🧾 {isPt ? 'Marcação de cliente' : 'Réservation client'}</span>
          <span>🚧 {isPt ? 'Início da obra' : 'Début de chantier'}</span>
          <span>🏁 {isPt ? 'Fim da obra' : 'Fin de chantier'}</span>
        </div>

        <div className="v5-card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 20px', borderBottom: '1px solid #E5E7EB', flexWrap: 'wrap' }}>
            <button type="button" className="v5-btn v5-btn-sm ag-fleche prec" aria-label={isPt ? 'Anterior' : 'Précédent'} onClick={() => setReference(r => decalerPeriode(vue, r, -1))}>◀</button>
            <span className="v5-st" style={{ textTransform: 'capitalize' }}>{titre}</span>
            <button type="button" className="v5-btn v5-btn-sm ag-fleche suiv" aria-label={isPt ? 'Seguinte' : 'Suivant'} onClick={() => setReference(r => decalerPeriode(vue, r, 1))}>▶</button>
            <button type="button" className="v5-btn v5-btn-sm" onClick={() => setReference(aujourdhui)}>{isPt ? 'Hoje' : 'Aujourd’hui'}</button>
            {!contexte && !erreur && <span style={{ fontSize: 12, color: '#888' }}>{isPt ? 'A carregar…' : 'Chargement…'}</span>}
          </div>
          {vue === 'day' && grilleHoraire([reference])}
          {vue === 'week' && grilleHoraire(joursSemaine)}
          {vue === 'month' && grilleMois()}
        </div>

        <ChronogrammeFins chantiers={chantiers} aujourdhui={aujourdhui} isPt={isPt} pays={pays} dateLocale={dateLocale} onOuvrir={ouvrirJalon} />

        {pendingBookings.length > 0 && (
          <div className="v5-card">
            <div className="carte-entete" style={{ padding: '16px 20px', borderBottom: '1px solid #E5E7EB' }}>
              <span className="v5-st">{isPt ? `Marcações de clientes por confirmar (${pendingBookings.length})` : `Réservations clients à valider (${pendingBookings.length})`}</span>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: '8px 20px 14px' }}>
              {pendingBookings.map(b => {
                const el: ElementAgenda = { genre: 'reservation', cle: `r:${b.id}`, heure: b.booking_time?.slice(0, 5) ?? null, reservation: b }
                return (
                  <li key={b.id} style={{ padding: '6px 0', borderBottom: '1px solid #F3F4F6', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 12, fontFamily: 'monospace', color: '#555', flexShrink: 0 }}>{b.booking_date && dateLisible(b.booking_date, dateLocale, { day: 'numeric', month: 'short' })} {b.booking_time?.slice(0, 5)}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>{etiquette(el, 'normale')}</div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>

      {bulleAffichee && (
        <BulleAgenda element={bulleAffichee.element} x={bulleAffichee.x} y={bulleAffichee.y} isPt={isPt} pays={pays} dateLocale={dateLocale}
          chantiers={chantiers} actions={actionsBulle} onFermer={fermerBulle} />
      )}
      {modaleAffichee && (
        <ModaleEvenement isPt={isPt} initial={modaleAffichee.initial} modification={modaleAffichee.id !== null} agendas={agendas}
          chantiers={chantiers} enCours={enCours} onEnregistrer={e => { void enregistrerEvenement(e) }} onFermer={fermerModaleEvt} />
      )}
      {modaleAg && (
        <ModaleAgendaBtp isPt={isPt} initial={modaleAg} enCours={enCours} onEnregistrer={a => { void enregistrerAgenda(a) }}
          onRetirer={modaleAg.id ? () => { void retirerAgendaCourant() } : null} onFermer={() => setModaleAg(null)} />
      )}
      {showAbsenceModal && (
        <ModaleAbsence isV5 isPt={isPt} tv={tv} newAbsence={newAbsence} setNewAbsence={setNewAbsence}
          onClose={() => setShowAbsenceModal(false)} createAbsence={createAbsence} />
      )}
    </div>
  )
}
