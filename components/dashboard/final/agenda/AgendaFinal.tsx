'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Calendar, CalendarOff, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { versEnvoi } from '@/hooks/dashboard/useAgendaBtp'
import { messageAgenda } from '@/lib/btp/agenda-client'
import type { VueAgenda } from '@/lib/btp/agenda-regles'
import type { Booking } from '@/lib/types'
import { useBulle } from '../commun/Bulle'
import { EcranFinal, EnLecture, EnTeteEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { Fenetre } from '../commun/Fenetre'
import { apostropheDroite } from '../commun/formats'
import { Onglets } from '../commun/Onglets'
import BarreAgendas from './BarreAgendas'
import { contenuDesBulles, periodeDeLAbsence, titreDeLAbsence, type GestesDesBulles } from './bulles'
import Calendrier from './Calendrier'
import EnAttente from './EnAttente'
import FenetreAbsence, { absenceProposee } from './FenetreAbsence'
import FenetreAgenda from './FenetreAgenda'
import FenetreDetail from './FenetreDetail'
import FenetreRendezVous from './FenetreRendezVous'
import FinsDesChantiers from './FinsDesChantiers'
import IndicateursDeLAgenda from './Indicateurs'
import { demain } from './lignes'
import Rappels from './Rappels'
import { useDonneesAgenda, type AbsenceDuJour, type DonneesAgenda, type EntreeAgendaFinal } from './useDonneesAgenda'
import { useGestesAgenda } from './useGestesAgenda'
import { saisieDe, type SaisieRendezVous } from './useSaisieRendezVous'

/** Écran Agenda du design final : rendez-vous de la société, réservations des clients, chantiers et absences. */
export default function AgendaFinal(entree: Readonly<EntreeAgendaFinal>) {
  const { aller, rubrique, ouvrirChantier } = entree
  const donnees = useDonneesAgenda(entree)
  const { isPt, contexte, ecriture, modifiable, pret, erreur, recharger } = donnees
  const fenetres = useFenetres(donnees)
  const ecran = useGestesAgenda(donnees, entree)
  const surLaReservation = (geste: (reservation: Booking) => void) => (id: string) => {
    const reservation = donnees.reservationDe(id)
    if (reservation) geste(reservation)
  }
  const gestes: GestesDesBulles = {
    montrer: (cle) => fenetres.montrer({ sujet: 'detail', cle }),
    ecrire: surLaReservation(entree.openDashMessages),
    repondre: modifiable ? (id, accepter) => { void ecran.changerReservation(id, accepter ? 'confirmed' : 'cancelled') } : undefined,
    supprimerAbsence: modifiable ? (absence) => fenetres.montrer({ sujet: 'suppression', absence }) : undefined,
    voirChantier: ouvrirChantier,
  }
  const { ouverte, ouvrir, bulle } = useBulle(contenuDesBulles(donnees, gestes))
  const bulles = { ouverte, ouvrir }
  const noterUneAbsence = () => {
    entree.setNewAbsence(absenceProposee(entree.newAbsence, donnees.aujourdhui))
    entree.setShowAbsenceModal(true)
  }
  const creer = ecriture ? fenetres.creer : undefined
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre="Agenda" sousTitre={isPt ? 'Calendário de marcações e planeamento' : 'Calendrier des rendez-vous et planning'} rubrique={rubrique} aller={aller}
        lectureSeule={pret && contexte !== null && !modifiable} classeActions="ag-act"
        actions={pret && contexte && <Actions donnees={donnees} absence={modifiable ? noterUneAbsence : undefined} creer={creer && (() => creer())} />}
      />
      {!pret && <EnLecture />}
      {pret && !contexte && <NonLu code={erreur} relire={recharger} isPt={isPt} />}
      {pret && contexte && (
        <>
          <Alertes donnees={donnees} />
          <IndicateursDeLAgenda donnees={donnees} gestes={gestes} />
          <BarreAgendas
            donnees={donnees} creer={ecriture ? () => fenetres.montrer({ sujet: 'agenda', modification: false }) : undefined}
            modifier={ecriture ? () => fenetres.montrer({ sujet: 'agenda', modification: true }) : undefined}
          />
          <Calendrier donnees={donnees} bulles={bulles} creer={creer} />
          <div className="ag-two mt"><FinsDesChantiers donnees={donnees} bulles={bulles} /><Rappels donnees={donnees} bulles={bulles} /></div>
          <EnAttente donnees={donnees} bulles={bulles} gestes={gestes} />
        </>
      )}
      {bulle}
      <FenetreOuverte entree={entree} donnees={donnees} fenetres={fenetres} ecran={ecran} surLaReservation={surLaReservation} />
    </EcranFinal>
  )
}

// ── En-tête et messages ──────────────────────────────────────────────────────

const VUES: readonly { id: VueAgenda; pt: string; fr: string }[] = [
  { id: 'day', pt: 'Dia', fr: 'Jour' }, { id: 'week', pt: 'Semana', fr: 'Semaine' }, { id: 'month', pt: 'Mês', fr: 'Mois' },
]

function Actions({ donnees: { isPt, vue, setVue }, absence, creer }: Readonly<{ donnees: DonneesAgenda; absence?: () => void; creer?: () => void }>) {
  return (
    <>
      <Onglets genre="affichage" libelle={isPt ? 'Vista' : 'Vue'} choix={VUES.map(({ id, pt, fr }) => ({ id, libelle: isPt ? pt : fr }))} actif={vue} onChoisir={setVue} />
      {absence && <button type="button" className="btn" onClick={absence}><CalendarOff className="i" aria-hidden="true" />{isPt ? 'Ausência' : 'Absence'}</button>}
      {creer && <button type="button" className="btn btn-y" onClick={creer}><Plus className="i" aria-hidden="true" />{isPt ? 'Nova marcação' : 'Nouveau rendez-vous'}</button>}
    </>
  )
}

/** Refus que relire ne changera pas. */
const DEFINITIFS: ReadonlySet<string> = new Set(['acces_refuse', 'lecture_seule', 'migration_requise'])

/** Pourquoi l'agenda n'est pas lu. Pour une raison inconnue, `messageAgenda` parlerait d'un enregistrement. */
function pasLuEnMots(code: string, isPt: boolean): string {
  if ([...DEFINITIFS, 'equipe_illisible', 'reseau'].includes(code)) return apostropheDroite(messageAgenda(code, isPt))
  return isPt ? 'Não foi possível carregar a agenda.' : "L'agenda n'a pas pu être chargé."
}

function Reessayer({ code, relire, isPt, classe }: Readonly<{ code: string | null; relire: () => void; isPt: boolean; classe: string }>) {
  if (code && DEFINITIFS.has(code)) return null
  return <button type="button" className={classe} onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
}

function NonLu({ code, relire, isPt }: Readonly<{ code: string | null; relire: () => void; isPt: boolean }>) {
  const attente = isPt ? 'A agenda ainda não respondeu.' : "L'agenda n'a pas encore répondu."
  return <EtatVide carte icone={Calendar} titre={code ? pasLuEnMots(code, isPt) : attente}><Reessayer code={code} relire={relire} isPt={isPt} classe="btn btn-y" /></EtatVide>
}

/** Une relecture en échec garde ce qui est à l'écran, et le dit. */
function Alertes({ donnees: { erreur, erreurDuJour, contexte, recharger, isPt } }: Readonly<{ donnees: DonneesAgenda }>) {
  const code = erreur ?? erreurDuJour ?? (contexte?.disponible ? null : 'migration_requise')
  if (!code) return null
  return (
    <div className="card es-proj" role="alert">
      <p>{pasLuEnMots(code, isPt)}</p>
      <Reessayer code={code} relire={recharger} isPt={isPt} classe="btn btn-sm" />
    </div>
  )
}

// ── Fenêtres ─────────────────────────────────────────────────────────────────

type FenetreDeLAgenda =
  | { sujet: 'detail'; cle: string }
  | { sujet: 'rendez-vous'; id: string | null; depart: SaisieRendezVous }
  | { sujet: 'agenda'; modification: boolean }
  | { sujet: 'suppression'; absence: AbsenceDuJour }

/** Une fenêtre à la fois. Un rendez-vous refermé sans l'enregistrer garde sa saisie tant que l'écran reste ouvert. */
function useFenetres(donnees: DonneesAgenda) {
  const { evenements, contexteDuJour, vue, reference, aujourdhui, nouveau, agendas } = donnees
  const [fenetre, setFenetre] = useState<FenetreDeLAgenda>()
  const brouillons = useRef(new Map<string, Partial<SaisieRendezVous>>())
  /** La fiche avec ce qui a été saisi avant de la refermer ; un agenda retiré depuis n'est pas repris. */
  const reprendre = (id: string | null, depart: SaisieRendezVous): SaisieRendezVous => {
    const saisie = { ...depart, ...brouillons.current.get(id ?? '') }
    return agendas.some((un) => un.id === saisie.agendaId) ? saisie : { ...saisie, agendaId: depart.agendaId }
  }
  return {
    fenetre, montrer: setFenetre, fermer: () => setFenetre(undefined), oublier: (id: string | null) => { brouillons.current.delete(id ?? '') },
    /** `jour` et `heure` : ceux de la case touchée, qui passent devant ceux du brouillon. */
    creer: (jour?: string, heure?: string | null) => {
      const affiche = vue === 'day' && reference >= aujourdhui ? reference : demain(aujourdhui)
      const depart = saisieDe(nouveau(jour ?? affiche, heure ?? null))
      const moment = { ...(jour && { date: jour }), ...(heure && { heure }) }
      setFenetre({ sujet: 'rendez-vous', id: null, depart: { ...reprendre(null, depart), ...moment } })
    },
    modifier: (id: string) => {
      const evenement = [...evenements, ...contexteDuJour?.evenements ?? []].find((un) => un.id === id)
      if (evenement) setFenetre({ sujet: 'rendez-vous', id, depart: reprendre(id, saisieDe(versEnvoi(evenement))) })
    },
    /** Garde ce qui a été saisi. D'une fiche enregistrée, les seuls champs changés : les autres effaceraient ce qu'un collègue modifie ensuite. */
    garder: (id: string | null, saisie: SaisieRendezVous, depart: SaisieRendezVous) => {
      if (JSON.stringify(saisie) === JSON.stringify(depart)) return
      const gardes = brouillons.current.get(id ?? '') ?? {}
      const changes = Object.entries(saisie).filter(([champ, valeur]) => champ in gardes || valeur !== depart[champ as keyof SaisieRendezVous])
      brouillons.current.set(id ?? '', id === null ? saisie : Object.fromEntries(changes) as Partial<SaisieRendezVous>)
    },
  }
}

interface FenetreOuverteProps {
  entree: EntreeAgendaFinal
  donnees: DonneesAgenda
  fenetres: ReturnType<typeof useFenetres>
  ecran: ReturnType<typeof useGestesAgenda>
  surLaReservation: (geste: (reservation: Booking) => void) => (id: string) => void
}

function FenetreOuverte(props: Readonly<FenetreOuverteProps>) {
  const { entree, donnees, fenetres, ecran } = props
  const { isPt, agendas } = donnees
  const { fenetre, fermer } = fenetres
  if (!donnees.pret) return null
  if (entree.showAbsenceModal) {
    return <FenetreAbsence saisie={entree.newAbsence} saisir={entree.setNewAbsence} creer={ecran.creerAbsence} fermer={() => entree.setShowAbsenceModal(false)} isPt={isPt} />
  }
  switch (fenetre?.sujet) {
    case 'agenda': {
      const fermerSiReussi = (refus: string | undefined) => {
        if (!refus) fermer()
        return refus
      }
      return (
        <FenetreAgenda
          agendas={agendas} modification={fenetre.modification} fermer={fermer} isPt={isPt}
          enregistrer={async (agenda, saisie) => fermerSiReussi(await ecran.enregistrerAgenda(agenda, saisie))}
          retirer={async (agenda) => fermerSiReussi(await ecran.retirerAgenda(agenda))}
        />
      )
    }
    case 'suppression': return <SuppressionAbsence absence={fenetre.absence} absences={entree.absences} supprimer={entree.deleteAbsence} fermer={fermer} isPt={isPt} />
    case 'rendez-vous': return <RendezVousSaisi key={fenetre.id ?? 'nouveau'} {...props} id={fenetre.id} depart={fenetre.depart} fermer={fermer} />
    case 'detail': return <Detail {...props} cle={fenetre.cle} fermer={fermer} />
    default: return <DemandeDUnAutreEcran {...props} />
  }
}

function RendezVousSaisi({ entree, donnees, fenetres, ecran, id, depart, fermer }: Readonly<FenetreOuverteProps & { id: string | null; depart: SaisieRendezVous; fermer: () => void }>) {
  return (
    <FenetreRendezVous
      depart={depart} modification={id !== null} artisan={entree.artisan} donnees={donnees}
      enregistrer={async (evenement) => {
        const refus = await ecran.enregistrer(id, evenement)
        if (refus) return refus
        fenetres.oublier(id)
        fermer()
        return undefined
      }}
      fermer={(saisie) => { fenetres.garder(id, saisie, depart); fermer() }}
    />
  )
}

/** Fenêtre ouverte par un autre écran : « RDV » d'un client, ou notification d'une nouvelle réservation. */
function DemandeDUnAutreEcran(props: Readonly<FenetreOuverteProps>) {
  const { entree, donnees } = props
  const { rendezVousDemande, clore, reservationDemandee, cloreReservation } = donnees
  if (rendezVousDemande) {
    const depart = saisieDe({ ...rendezVousDemande, date: entree.newRdv?.date || demain(donnees.aujourdhui) })
    return <RendezVousSaisi {...props} id={null} depart={depart} fermer={clore} />
  }
  return reservationDemandee ? <Detail {...props} cle={reservationDemandee.cle} fermer={cloreReservation} /> : null
}

function Detail({ entree, donnees, fenetres, ecran, surLaReservation, cle, fermer }: Readonly<FenetreOuverteProps & { cle: string; fermer: () => void }>) {
  const { rendezVousDe, chantierDe, ecriture, modifiable, isPt } = donnees
  const rendezVous = rendezVousDe(cle)
  if (!rendezVous) return null
  const { id, evenement } = rendezVous
  const puisFermer = (geste: () => void) => () => { fermer(); geste() }
  return (
    <FenetreDetail
      rendezVous={rendezVous} chantier={chantierDe(evenement?.chantierId)} modifiable={evenement ? ecriture : modifiable} fermer={fermer} isPt={isPt}
      gestes={{
        modifier: () => fenetres.modifier(id),
        changerStatut: (statut) => ecran.changerStatut(id, statut),
        supprimer: () => ecran.supprimer(id),
        changerReservation: (statut) => ecran.changerReservation(id, statut),
        ecrire: puisFermer(() => surLaReservation(entree.openDashMessages)(id)),
        faireUnDevis: puisFermer(() => surLaReservation(entree.transformBookingToDevis)(id)),
      }}
    />
  )
}

interface SuppressionAbsenceProps {
  absence: AbsenceDuJour
  absences: EntreeAgendaFinal['absences']
  supprimer: (id: string) => Promise<void>
  fermer: () => void
  isPt: boolean
}

/** La page dit elle-même un échec : la fenêtre ne se ferme qu'une fois l'absence sortie de la liste. */
function SuppressionAbsence({ absence, absences, supprimer, fermer, isPt }: Readonly<SuppressionAbsenceProps>) {
  const [demandee, setDemandee] = useState(false)
  const supprimee = demandee && !absences.some(({ id }) => id === absence.id)
  useEffect(() => {
    if (!supprimee) return
    toast.success(isPt ? 'Ausência eliminada' : 'Absence supprimée')
    fermer()
  }, [supprimee, fermer, isPt])
  const quoi = `${titreDeLAbsence(absence, isPt)} (${periodeDeLAbsence(absence, isPt)})`
  return (
    <Fenetre
      icone={Trash2} couleur="r" ecran="Agenda" titre={isPt ? 'Eliminar a ausência' : "Supprimer l'absence"} action={isPt ? 'Eliminar' : 'Supprimer'} avecAnnuler suppression fermer={fermer}
      valider={async () => { await supprimer(absence.id); setDemandee(true) }}
    >
      <p>{isPt ? `Eliminar ${quoi}? Os clientes voltam a poder reservar nestes dias.` : `Supprimer ${quoi} ? Les clients pourront de nouveau réserver ces jours-là.`}</p>
    </Fenetre>
  )
}
