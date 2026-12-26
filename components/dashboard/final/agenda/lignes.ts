import { CalendarClock, CalendarDays, MapPin, Phone, Users, type LucideIcon } from 'lucide-react'
import { cleDate, dateDeCle, dateValide } from '@/lib/agenda/dates'
import {
  clientDeReservation, COULEURS_AGENDA, libelleRappel,
  type AgendaEcran, type ElementAgenda, type EvenementEcran, type ReservationAgenda, type TypeEvenement,
} from '@/lib/btp/agenda-regles'
import { coordonneesDeLaNote } from '@/lib/coordonnees-client'
import type { TonStatut } from '../commun/Etiquettes'
import { apostropheDroite, INSECABLE, jourCourt, jourMois, jourMoisAnnee, joursEntre } from '../commun/formats'

// ── Types et statuts ─────────────────────────────────────────────────────────

/** Mots de la maquette : ceux de l'ancien écran restent dans les notifications et dans Fixy. */
export const TYPES: Readonly<Record<TypeEvenement, { icone: LucideIcon; pt: string; fr: string }>> = {
  reunion: { icone: Users, pt: 'Reunião', fr: 'Réunion' },
  rdv_physique: { icone: MapPin, pt: 'Reunião presencial', fr: 'Réunion sur place' },
  rdv_telephone: { icone: Phone, pt: 'Chamada telefónica', fr: 'Appel téléphonique' },
  autre: { icone: CalendarDays, pt: 'Outro', fr: 'Autre' },
}

/** Classe de la feuille, qui dessine l'état d'un rendez-vous : prévu, à valider, annulé (barré), fait (estompé). */
export type Etat = 'conf' | 'pend' | 'canc' | 'term'

export const ETATS: Readonly<Record<Etat, { ton: TonStatut; pt: string; fr: string }>> = {
  conf: { ton: 'ok', pt: 'Previsto', fr: 'Prévu' },
  pend: { ton: 'warn', pt: 'Por validar', fr: 'À valider' },
  canc: { ton: 'bad', pt: 'Anulado', fr: 'Annulé' },
  term: { ton: 'mute', pt: 'Feito', fr: 'Fait' },
}

const ETATS_DES_EVENEMENTS = { prevu: 'conf', fait: 'term', annule: 'canc' } as const
const ETATS_DES_RESERVATIONS: ReadonlyMap<string, Etat> = new Map([['pending', 'pend'], ['completed', 'term'], ['cancelled', 'canc']])
/** Une réservation n'est dans aucun agenda : sa couleur dit où elle en est. */
const COULEURS_DES_RESERVATIONS: Readonly<Record<Etat, string>> = { pend: '#F59E0B', term: '#16A34A', conf: '#2563EB', canc: '#475569' }

/** Le texte d'une paire de traductions. */
export const dire = (mots: { pt: string; fr: string }, isPt: boolean): string => (isPt ? mots.pt : mots.fr)

// ── Rendez-vous ──────────────────────────────────────────────────────────────

/** Un rendez-vous de la société ou la réservation d'un client, prêt à montrer partout de la même façon. */
export interface RendezVous {
  /** Clé de l'agenda : `e:…` ou `r:…`. */
  cle: string
  id: string
  etat: Etat
  /** Sans icône : le type « Autre », comme dans la maquette. */
  icone?: LucideIcon
  type: string
  couleur: string
  titre: string
  /** Client ou interlocuteur ; vide si personne n'est nommé. */
  qui: string
  telephone: string
  adresse: string
  notes: string
  /** « AAAA-MM-JJ » ; vide pour une réservation sans date. */
  date: string
  /** « 08:30 » ; null pour une journée entière ou une heure pas encore fixée. */
  heure: string | null
  journeeEntiere: boolean
  /** Minutes, quand la fin est connue. */
  duree: number | null
  agenda?: AgendaEcran
  /** Rendez-vous de la société ; absent pour une réservation. */
  evenement?: EvenementEcran
  /** Réservation d'un client ; absente pour un rendez-vous de la société. */
  reservation?: ReservationAgenda
}

/** Écrit à la place de l'adresse par la prise de rendez-vous, quand le client ne la donne pas. */
const ADRESSE_A_DEFINIR = 'A definir'

const HEURE = /^([01]\d|2[0-3]):[0-5]\d/
/** Minutes depuis minuit de « 08:30 ». */
export const minutesDe = (heure: string): number => Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5))
const heureSure = (heure: string | null | undefined): string | null => (heure && HEURE.test(heure) ? heure.slice(0, 5) : null)

function dureeEntre(debut: string | null, fin: string | null): number | null {
  const minutes = debut && fin ? minutesDe(fin) - minutesDe(debut) : 0
  return minutes > 0 ? minutes : null
}

function deLaSociete(evenement: EvenementEcran, agenda: AgendaEcran | null, isPt: boolean): RendezVous {
  const { id, type, titre, date, journeeEntiere, interlocuteur, telephone, adresse, notes } = evenement
  const { icone } = TYPES[type]
  const heure = journeeEntiere ? null : heureSure(evenement.heureDebut)
  return {
    cle: `e:${id}`, id, titre, date, journeeEntiere, heure, evenement,
    etat: ETATS_DES_EVENEMENTS[evenement.statut], type: dire(TYPES[type], isPt), icone: type === 'autre' ? undefined : icone,
    couleur: agenda?.couleur ?? COULEURS_AGENDA[7], agenda: agenda ?? undefined,
    qui: interlocuteur ?? '', telephone: telephone ?? '', adresse: type === 'rdv_telephone' ? '' : adresse ?? '', notes: notes ?? '',
    duree: dureeEntre(heure, heureSure(evenement.heureFin)),
  }
}

/** Le client et son numéro sont dans la note de la réservation ; ce qui en reste est son message. */
export function deLaReservation(reservation: ReservationAgenda, isPt: boolean): RendezVous {
  const { id, status, booking_date: date, address, duration_minutes: duree } = reservation
  const { tel, reste } = coordonneesDeLaNote(reservation.notes)
  const etat = ETATS_DES_RESERVATIONS.get(status ?? '') ?? 'conf'
  return {
    cle: `r:${id}`, id, reservation, etat, couleur: COULEURS_DES_RESERVATIONS[etat],
    icone: CalendarClock, type: isPt ? 'Marcação de cliente' : 'Réservation client',
    titre: reservation.services?.name || (isPt ? 'Intervenção' : 'Intervention'),
    qui: clientDeReservation(reservation) ?? '', telephone: tel, adresse: address && address !== ADRESSE_A_DEFINIR ? address : '', notes: reste,
    date: date && dateValide(date.slice(0, 10)) ? date.slice(0, 10) : '',
    heure: heureSure(reservation.booking_time), journeeEntiere: false, duree: duree && duree > 0 ? duree : null,
  }
}

export type ElementRendezVous = Extract<ElementAgenda, { genre: 'evenement' | 'reservation' }>
export type ElementChantier = Exclude<ElementAgenda, ElementRendezVous>
export const estUnRendezVous = (element: ElementAgenda): element is ElementRendezVous => element.genre === 'evenement' || element.genre === 'reservation'
const estUnChantier = (element: ElementAgenda): element is ElementChantier => !estUnRendezVous(element)

export const decrireRendezVous = (element: ElementRendezVous, isPt: boolean): RendezVous =>
  (element.genre === 'evenement' ? deLaSociete(element.evenement, element.agenda, isPt) : deLaReservation(element.reservation, isPt))

/** Un jour : les débuts et fins de chantier au-dessus, puis les rendez-vous dans l'ordre des heures. */
export function jourDecrit(elements: readonly ElementAgenda[], isPt: boolean): { chantiers: ElementChantier[]; rendezVous: RendezVous[] } {
  return { chantiers: elements.filter(estUnChantier), rendezVous: elements.filter(estUnRendezVous).map((element) => decrireRendezVous(element, isPt)) }
}

// ── Textes ───────────────────────────────────────────────────────────────────

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')
/** « 10:30 » ; après minuit, l'heure du lendemain. */
const heureA = (minutes: number): string => `${deuxChiffres(Math.floor(minutes / 60) % 24)}:${deuxChiffres(minutes % 60)}`

/** « 45 min », « 2 h », « 1 h 30 ». */
export function dureeEnMots(minutes: number): string {
  if (minutes < 60) return `${minutes}${INSECABLE}min`
  const reste = minutes % 60
  return `${Math.floor(minutes / 60)}${INSECABLE}h${reste > 0 ? INSECABLE + deuxChiffres(reste) : ''}`
}

const SANS_HEURE = { pt: 'Hora por definir', fr: 'Heure à fixer' }

/** L'heure de début, ou ce qui en tient lieu. */
export function heureEnMots({ heure, journeeEntiere }: Pick<RendezVous, 'heure' | 'journeeEntiere'>, isPt: boolean): string {
  if (journeeEntiere) return isPt ? 'Dia inteiro' : 'Journée entière'
  return heure ?? dire(SANS_HEURE, isPt)
}

/** « 08:30 à 10:30 » ; sans fin connue, le début seul. */
export function horaireEnMots(rendezVous: RendezVous, isPt: boolean): string {
  const { heure, journeeEntiere, duree } = rendezVous
  if (journeeEntiere) return isPt ? 'dia inteiro' : 'toute la journée'
  if (!heure || !duree) return heureEnMots(rendezVous, isPt)
  return `${heure} ${isPt ? 'às' : 'à'} ${heureA(minutesDe(heure) + duree)}`
}

/** « 08:30 · Réunion sur place · objet · client · Prévu » */
export const enUneLigne = (rendezVous: RendezVous, isPt: boolean): string => {
  const { type, titre, qui, etat } = rendezVous
  return [heureEnMots(rendezVous, isPt), type, titre, qui, dire(ETATS[etat], isPt)].filter(Boolean).join(' · ')
}

/** « Lun 28/12 » ; le nom du jour ne quitte pas la date. */
export const jourEnBref = (date: Date, isPt: boolean): string => `${jourCourt(date, isPt)}${INSECABLE}${jourMois(date)}`
export const jourEnToutesLettres = (date: Date, isPt: boolean): string => `${jourCourt(date, isPt)} ${jourMoisAnnee(date)}`

/** « Aujourd'hui », « Demain », « Hier », sinon « Mer 23/12 ». */
export function jourRelatif(cle: string, aujourdhui: string, isPt: boolean): string {
  const proches = isPt ? { 0: 'Hoje', 1: 'Amanhã', '-1': 'Ontem' } : { 0: "Aujourd'hui", 1: 'Demain', '-1': 'Hier' }
  const jours = joursEntre(dateDeCle(aujourdhui), dateDeCle(cle))
  return proches[jours as keyof typeof proches] ?? jourEnBref(dateDeCle(cle), isPt)
}

/** Les mots de la maquette pour l'absence de rappel ; pour le reste, ceux de l'ancien écran. */
export const rappelEnMots = (minutes: number | null, isPt: boolean): string =>
  (minutes === null && !isPt ? 'Sans rappel' : apostropheDroite(libelleRappel(minutes, isPt)))

/** Demain, « AAAA-MM-JJ ». */
export function demain(aujourdhui: string): string {
  const date = dateDeCle(aujourdhui)
  date.setDate(date.getDate() + 1)
  return cleDate(date)
}

/** Noms de deux agendas, sans tenir compte des majuscules ni des accents. */
export const memeNom = (a: string, b: string): boolean => a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0

/** Une année mal tapée (« 0206 ») dessinerait, ou bloquerait, des siècles : la date ne compte pas. */
export const datePlausible = (cle: string | null): cle is string => !!cle && dateValide(cle) && cle >= '2000' && cle < '2100'

// ── Absences ─────────────────────────────────────────────────────────────────

/** Motifs enregistrés (sans accent, les mêmes que l'ancienne fenêtre), et leurs mots à l'écran. */
export const MOTIFS: readonly { valeur: string; pt: string; fr: string }[] = [
  { valeur: 'Conge', pt: 'Férias', fr: 'Congés' },
  { valeur: 'Maladie', pt: 'Doença', fr: 'Maladie' },
  { valeur: 'Formation', pt: 'Formação', fr: 'Formation' },
  { valeur: 'Personnel', pt: 'Pessoal', fr: 'Personnel' },
  { valeur: 'Ferie', pt: 'Feriado', fr: 'Férié' },
  { valeur: 'Autre', pt: 'Outro', fr: 'Autre' },
]
/** Proposés par défaut avant le choix d'un motif : les absences enregistrées ainsi sont des congés. */
const CONGES_D_AVANT = new Set(['Vacances', 'Férias'])
export const motifSur = (motif: string): string => (CONGES_D_AVANT.has(motif) ? 'Conge' : motif)

export function motifEnMots(motif: string, isPt: boolean): string {
  const connu = MOTIFS.find(({ valeur }) => valeur === motifSur(motif))
  if (connu) return dire(connu, isPt)
  return motif || (isPt ? 'Ausência' : 'Absence')
}
