'use client'

/**
 * Bulle d'information d'un élément de l'agenda BTP (29/11/2026) : ouverte au clic sur un rendez-vous, une réunion,
 * une réservation client ou un début ou une fin de chantier, dans n'importe quelle vue. Elle dit de quoi il s'agit
 * (demande de Frédéric du 28/11/2026 : « quand on clique dessus une bulle d'info s'ouvre qui explique par rapport à
 * quoi est ce rendez-vous »), et porte les actions de l'élément. Fermée par Échap, la croix ou un clic à côté.
 */

import { useEffect, useLayoutEffect, useRef } from 'react'
import { formatPrice } from '@/lib/utils'
import {
  chronogrammeFins,
  clientDeReservation,
  iconeType,
  libelleEcheance,
  libelleRappel,
  libelleType,
  telephoneDeReservation,
  type ElementAgenda,
  type JalonChantier,
} from '@/lib/btp/agenda-regles'
import { cleDate, dateLisible } from '@/lib/agenda/dates'
import { semaineParDefaut } from '@/lib/btp/calendrier-obra'
import type { PaysObra } from '@/lib/btp/jours-feries'

export interface ActionsBulle {
  ecriture: boolean
  onModifier: (id: string) => void
  onStatut: (id: string, statut: 'prevu' | 'fait' | 'annule') => void
  onSupprimer: (id: string) => void
  onStatutReservation: (id: string, statut: string) => void
  onMessagesReservation: (id: string) => void
  onDevisReservation: (id: string) => void
  onOuvrirChantiers: () => void
}

interface BulleAgendaProps {
  element: ElementAgenda
  /** Point du clic (coordonnées de la fenêtre) : la bulle s'ouvre à côté, sans sortir de l'écran. */
  x: number
  y: number
  isPt: boolean
  /** Pays de la société : fériés d'une obra dont le code postal ne dit pas le pays. */
  pays: PaysObra
  dateLocale: string
  chantiers: readonly JalonChantier[]
  actions: ActionsBulle
  onFermer: () => void
}

const LARGEUR = 340

/** Statuts des chantiers (valeurs de la base, en français) tels qu'ils s'affichent sur /pt. */
const STATUTS_CHANTIER_PT: Record<string, string> = {
  'En attente': 'Por iniciar', 'En cours': 'Em curso', 'Terminé': 'Concluída', 'Annulé': 'Cancelada',
}

function Ligne({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '96px 1fr', gap: 8, fontSize: 12, padding: '5px 0', borderBottom: '1px solid #F0F0F0' }}>
      <div style={{ color: 'var(--tv-text-secondary, #666)', fontWeight: 500 }}>{libelle}</div>
      <div style={{ color: '#1a1a1a', overflowWrap: 'anywhere' }}>{children}</div>
    </div>
  )
}

const lienCarte = (adresse: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresse)}`
const lienTelephone = (numero: string) => `tel:${numero.replace(/[^\d+]/g, '')}`

export default function BulleAgenda({ element, x, y, isPt, pays, dateLocale, chantiers, actions, onFermer }: BulleAgendaProps) {
  const boite = useRef<HTMLDivElement>(null)
  // Placée à droite du clic, ou à gauche si elle déborde ; remontée si elle dépasse le bas de la fenêtre. La position
  // est posée sur l'élément avant l'affichage (mesure de sa hauteur réelle), sans second rendu.
  useLayoutEffect(() => {
    const el = boite.current
    if (!el) return
    const hauteur = el.offsetHeight
    const largeurFenetre = window.innerWidth
    const hauteurFenetre = window.innerHeight
    const largeur = Math.min(LARGEUR, largeurFenetre - 16)
    let left = x + 12
    if (left + largeur > largeurFenetre - 8) left = Math.max(8, x - largeur - 12)
    let top = y - 20
    if (top + hauteur > hauteurFenetre - 8) top = Math.max(8, hauteurFenetre - hauteur - 8)
    el.style.left = `${left}px`
    el.style.top = `${top}px`
  }, [x, y, element.cle])

  const fermer = useRef(onFermer)
  useEffect(() => { fermer.current = onFermer }, [onFermer])
  useEffect(() => {
    const clavier = (e: KeyboardEvent) => { if (e.key === 'Escape') fermer.current() }
    const clic = (e: MouseEvent) => { if (boite.current && !boite.current.contains(e.target as Node)) fermer.current() }
    document.addEventListener('keydown', clavier)
    // Au tour suivant : le clic qui ouvre la bulle ne la referme pas.
    const minuterie = window.setTimeout(() => document.addEventListener('mousedown', clic), 0)
    boite.current?.focus()
    return () => {
      document.removeEventListener('keydown', clavier)
      document.removeEventListener('mousedown', clic)
      window.clearTimeout(minuterie)
    }
  }, [element.cle])

  const dateLongue = (cle: string) => dateLisible(cle, dateLocale)

  let icone = '🗓️'
  let entete = ''
  let couleur = '#475569'
  let titre = ''
  let corps: React.ReactNode = null
  let pied: React.ReactNode = null

  if (element.genre === 'evenement') {
    const e = element.evenement
    icone = iconeType(e.type)
    entete = libelleType(e.type, isPt)
    couleur = element.agenda?.couleur ?? couleur
    titre = e.titre
    const chantier = e.chantierId ? chantiers.find(c => c.chantierId === e.chantierId) : null
    const horaire = e.journeeEntiere
      ? (isPt ? 'Dia todo' : 'Toute la journée')
      : `${e.heureDebut ?? ''}${e.heureFin ? ` – ${e.heureFin}` : ''}`
    corps = (
      <>
        <Ligne libelle={isPt ? 'Quando' : 'Quand'}>{dateLongue(e.date)} · {horaire}</Ligne>
        {element.agenda && <Ligne libelle="Agenda"><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: element.agenda.couleur, marginRight: 6 }} />{element.agenda.nom}</Ligne>}
        {e.interlocuteur && <Ligne libelle={isPt ? 'Com' : 'Avec'}>{e.interlocuteur}</Ligne>}
        {e.telephone && (
          <Ligne libelle={e.type === 'rdv_telephone' ? (isPt ? 'Ligar para' : 'Appeler le') : (isPt ? 'Telefone' : 'Téléphone')}>
            <a href={lienTelephone(e.telephone)} style={{ color: 'var(--tv-info, #2563EB)', fontWeight: 600 }}>{e.telephone}</a>
          </Ligne>
        )}
        {e.adresse && e.type !== 'rdv_telephone' && (
          <Ligne libelle={isPt ? 'Local' : 'Lieu'}>
            <a href={lienCarte(e.adresse)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--tv-info, #2563EB)' }}>{e.adresse}</a>
          </Ligne>
        )}
        {chantier && <Ligne libelle={isPt ? 'Obra' : 'Chantier'}>{chantier.titre}{chantier.client ? ` · ${chantier.client}` : ''}</Ligne>}
        <Ligne libelle={isPt ? 'Lembrete' : 'Rappel'}>{libelleRappel(e.rappelMinutes, isPt)}</Ligne>
        {e.statut !== 'prevu' && <Ligne libelle={isPt ? 'Estado' : 'Statut'}>{e.statut === 'fait' ? (isPt ? 'Feito' : 'Fait') : (isPt ? 'Cancelado' : 'Annulé')}</Ligne>}
        {e.notes && <div className="encadre-doux" style={{ fontSize: 12, color: '#444', background: 'var(--tv-bg, #FAFAFA)', borderRadius: 4, padding: 8, marginTop: 8, whiteSpace: 'pre-wrap' }}>{e.notes}</div>}
      </>
    )
    if (actions.ecriture) {
      pied = (
        <>
          <button type="button" className="v5-btn v5-btn-sm v5-btn-p" onClick={() => actions.onModifier(e.id)}>{isPt ? 'Modificar' : 'Modifier'}</button>
          {e.statut === 'prevu' && <button type="button" className="v5-btn v5-btn-sm" onClick={() => actions.onStatut(e.id, 'fait')}>{isPt ? 'Feito' : 'Fait'}</button>}
          {e.statut === 'prevu' && <button type="button" className="v5-btn v5-btn-sm" onClick={() => actions.onStatut(e.id, 'annule')}>{isPt ? 'Cancelar' : 'Annuler'}</button>}
          {e.statut !== 'prevu' && <button type="button" className="v5-btn v5-btn-sm" onClick={() => actions.onStatut(e.id, 'prevu')}>{isPt ? 'Voltar a previsto' : 'Remettre prévu'}</button>}
          <button type="button" className="v5-btn v5-btn-sm" style={{ color: 'var(--tv-red, #DC2626)' }} onClick={() => actions.onSupprimer(e.id)}>{isPt ? 'Apagar' : 'Supprimer'}</button>
        </>
      )
    }
  } else if (element.genre === 'reservation') {
    const r = element.reservation
    icone = '🧾'
    entete = isPt ? 'Marcação de cliente' : 'Réservation client'
    couleur = r.status === 'pending' ? '#F59E0B' : r.status === 'completed' ? '#16A34A' : '#2563EB'
    titre = r.services?.name || (isPt ? 'Intervenção' : 'Intervention')
    const client = clientDeReservation(r)
    const telephone = telephoneDeReservation(r)
    corps = (
      <>
        <Ligne libelle={isPt ? 'Quando' : 'Quand'}>{r.booking_date ? dateLongue(r.booking_date) : '—'} · {r.booking_time?.slice(0, 5) ?? '—'}{r.duration_minutes ? ` (${r.duration_minutes} min)` : ''}</Ligne>
        {client && <Ligne libelle={isPt ? 'Cliente' : 'Client'}>{client}</Ligne>}
        {telephone && <Ligne libelle={isPt ? 'Telefone' : 'Téléphone'}><a href={lienTelephone(telephone)} style={{ color: 'var(--tv-info, #2563EB)', fontWeight: 600 }}>{telephone}</a></Ligne>}
        {r.address && r.address !== 'A definir' && (
          <Ligne libelle={isPt ? 'Morada' : 'Adresse'}><a href={lienCarte(r.address)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--tv-info, #2563EB)' }}>{r.address}</a></Ligne>
        )}
        <Ligne libelle={isPt ? 'Estado' : 'Statut'}>
          {r.status === 'pending' ? (isPt ? 'Por confirmar' : 'À confirmer') : r.status === 'completed' ? (isPt ? 'Terminada' : 'Terminée') : (isPt ? 'Confirmada' : 'Confirmée')}
        </Ligne>
        {r.price_ttc ? <Ligne libelle={isPt ? 'Valor' : 'Montant'}>{formatPrice(r.price_ttc)}</Ligne> : null}
      </>
    )
    pied = (
      <>
        <button type="button" className="v5-btn v5-btn-sm" onClick={() => actions.onMessagesReservation(r.id)}>{isPt ? 'Mensagens' : 'Messages'}</button>
        {(r.status === 'pending' || r.status === 'confirmed') && (
          <button type="button" className="v5-btn v5-btn-sm" onClick={() => actions.onDevisReservation(r.id)}>{isPt ? 'Fazer orçamento' : 'Faire un devis'}</button>
        )}
        {r.status === 'pending' && <button type="button" className="v5-btn v5-btn-sm v5-btn-p" onClick={() => actions.onStatutReservation(r.id, 'confirmed')}>{isPt ? 'Aceitar' : 'Accepter'}</button>}
        {r.status === 'pending' && <button type="button" className="v5-btn v5-btn-sm" style={{ color: 'var(--tv-red, #DC2626)' }} onClick={() => actions.onStatutReservation(r.id, 'cancelled')}>{isPt ? 'Recusar' : 'Refuser'}</button>}
        {r.status === 'confirmed' && <button type="button" className="v5-btn v5-btn-sm v5-btn-p" onClick={() => actions.onStatutReservation(r.id, 'completed')}>{isPt ? 'Terminada' : 'Terminé'}</button>}
      </>
    )
  } else {
    const c = element.jalon
    const debut = element.genre === 'debut_chantier'
    icone = debut ? '🚧' : '🏁'
    entete = debut ? (isPt ? 'Início da obra' : 'Début du chantier') : (isPt ? 'Fim da obra' : 'Fin du chantier')
    couleur = debut ? '#16A34A' : '#DC2626'
    titre = c.titre
    const aujourdhui = cleDate(new Date())
    // Même échéance que le chronogramme : retard en jours de travail de l'obra (30/11/2026).
    const echeanceDuChantier = (jalon: JalonChantier): string => {
      const ligne = chronogrammeFins([jalon], aujourdhui, pays)[0]
      return ligne ? libelleEcheance(ligne.joursRestants, isPt, { jours: ligne.joursRetard, parDefaut: semaineParDefaut(jalon.joursTravail) }) : '—'
    }
    corps = (
      <>
        {c.client && <Ligne libelle={isPt ? 'Cliente' : 'Client'}>{c.client}</Ligne>}
        {c.adresse && <Ligne libelle={isPt ? 'Morada' : 'Adresse'}><a href={lienCarte(c.adresse)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--tv-info, #2563EB)' }}>{c.adresse}</a></Ligne>}
        <Ligne libelle={isPt ? 'Início' : 'Début'}>{c.dateDebut ? dateLongue(c.dateDebut) : '—'}</Ligne>
        <Ligne libelle={isPt ? 'Fim prevista' : 'Fin prévue'}>{c.dateFin ? dateLongue(c.dateFin) : '—'}</Ligne>
        {c.statut && <Ligne libelle={isPt ? 'Estado' : 'Statut'}>{isPt ? (STATUTS_CHANTIER_PT[c.statut] ?? c.statut) : c.statut}</Ligne>}
        {c.dateFin && c.statut !== 'Terminé' && c.statut !== 'Annulé' && (
          <Ligne libelle={isPt ? 'Prazo' : 'Échéance'}>{echeanceDuChantier(c)}</Ligne>
        )}
      </>
    )
    pied = <button type="button" className="v5-btn v5-btn-sm v5-btn-p" onClick={actions.onOuvrirChantiers}>{isPt ? 'Abrir as obras' : 'Ouvrir les chantiers'}</button>
  }

  return (
    <div
      ref={boite}
      role="dialog"
      aria-label={`${entete} : ${titre}`}
      tabIndex={-1}
      className="bulle-agenda"
      style={{
        position: 'fixed', left: x, top: y, zIndex: 1200, width: LARGEUR, maxWidth: 'calc(100vw - 16px)',
        background: '#fff', borderRadius: 8, boxShadow: '0 10px 30px rgba(0,0,0,0.18)', border: '1px solid #E5E7EB',
        borderTop: `4px solid ${couleur}`, outline: 'none',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '12px 14px 6px' }}>
        <span aria-hidden="true" style={{ fontSize: 18, lineHeight: '22px' }}>{icone}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em', color: couleur, fontWeight: 700 }}>{entete}</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#1a1a1a', overflowWrap: 'anywhere' }}>{titre}</div>
        </div>
        <button type="button" onClick={onFermer} aria-label={isPt ? 'Fechar' : 'Fermer'} className="v5-modal-x" style={{ position: 'static' }}>&times;</button>
      </div>
      <div style={{ padding: '0 14px 10px' }}>{corps}</div>
      {pied && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '10px 14px', borderTop: '1px solid var(--tv-border, #F0F0F0)' }}>{pied}</div>}
    </div>
  )
}
