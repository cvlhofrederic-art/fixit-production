import { CalendarDays, CircleCheck, Inbox, Wrench, type LucideIcon } from 'lucide-react'
import { decouperAdresse } from '@/lib/devis-prerempli'
import { jourOuvreDans, nomFerie, paysDuCodePostal, type PaysObra } from '@/lib/btp/jours-feries'
import { datePlausible } from '../agenda/lignes'
import type { TeinteTuile } from '../commun/Etiquettes'
import { metierDe, type Metier } from '../commun/metiers'
import { lireInstant } from './dates'

/** Étapes d'un ordre de service, comme le serveur les enregistre. */
export type Etape = 'en_attente' | 'accepte' | 'en_cours' | 'termine' | 'refuse'
/** Les quatre étapes de la frise et des compteurs ; un ordre refusé en est sorti. */
export type EtapeSuivie = Exclude<Etape, 'refuse'>
export type Urgence = 'urgente' | 'haute' | 'normale' | 'basse'

interface MotsDeLEtape { pt: string; fr: string }

/** `un` : l'étape d'un ordre ; `plusieurs` : le compteur. */
export const ETAPES_SUIVIES: readonly { id: EtapeSuivie; un: MotsDeLEtape; plusieurs: MotsDeLEtape; icone: LucideIcon; teinte: TeinteTuile }[] = [
  { id: 'en_attente', un: { pt: 'A responder', fr: 'À traiter' }, plusieurs: { pt: 'A responder', fr: 'À traiter' }, icone: Inbox, teinte: 'a' },
  { id: 'accepte', un: { pt: 'Planeada', fr: 'Planifié' }, plusieurs: { pt: 'Planeadas', fr: 'Planifiés' }, icone: CalendarDays, teinte: 'v' },
  { id: 'en_cours', un: { pt: 'Em curso', fr: 'En cours' }, plusieurs: { pt: 'Em curso', fr: 'En cours' }, icone: Wrench, teinte: 'y' },
  { id: 'termine', un: { pt: 'Concluída', fr: 'Terminé' }, plusieurs: { pt: 'Concluídas', fr: 'Terminés' }, icone: CircleCheck, teinte: 'g' },
]

const URGENCES: Readonly<Record<Urgence, { rang: number; pt: string; fr: string }>> = {
  urgente: { rang: 0, pt: 'Urgente', fr: 'Urgent' },
  haute: { rang: 1, pt: 'Alta', fr: 'Haute' },
  normale: { rang: 2, pt: 'Normal', fr: 'Normale' },
  basse: { rang: 3, pt: 'Baixa', fr: 'Basse' },
}

export const urgenceEnMots = (urgence: Urgence, isPt: boolean): string => (isPt ? URGENCES[urgence].pt : URGENCES[urgence].fr)

export function etapeEnMots(etape: Etape, isPt: boolean): string {
  const mots = ETAPES_SUIVIES.find(({ id }) => id === etape)?.un ?? { pt: 'Recusada', fr: 'Refusé' }
  return isPt ? mots.pt : mots.fr
}

/** Rang de l'étape dans la frise ; -1 pour un ordre refusé. */
export const rangDeLEtape = (etape: Etape): number => ETAPES_SUIVIES.findIndex(({ id }) => id === etape)

/** Message d'un ordre tel que le serveur le rend, dans la liste des ordres ou dans une conversation. */
export interface LigneOrdre {
  id: string
  conversation_id: string
  created_at?: string
  ordre_mission?: unknown
  conversations?: { contact_id?: string; contact_name?: string } | null
}

export interface Ordre {
  /** Message qui porte l'ordre : c'est lui que le serveur fait avancer. */
  id: string
  conversationId: string
  contactId: string
  /** Donneur d'ordre. */
  client: string
  titre: string
  description: string
  adresse: string
  /** Date demandée, « AAAA-MM-JJ » ; vide si elle manque ou ne se lit pas. */
  date: string
  /** Heure d'arrivée choisie à l'acceptation. */
  heure: string
  minutes: number
  urgence: Urgence
  etape: Etape
  /** Numéro donné par le donneur d'ordre. */
  reference: string
  /** Rendez-vous créé d'avance dans l'agenda, confirmé à l'acceptation. */
  rendezVousId: string
  recu: Date | null
  metier: Metier
  /** Pays du lieu, pour ses jours fériés. */
  pays: PaysObra
}

const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')
const HEURE = /^\d{1,2}:\d{2}/

/** « 9:00 » devient « 09:00 ». */
const lireHeure = (valeur: unknown): string => HEURE.exec(texte(valeur))?.[0].padStart(5, '0') ?? ''

const lireDate = (valeur: unknown): string => {
  const cle = texte(valeur).slice(0, 10)
  return datePlausible(cle) ? cle : ''
}

/** Un ordre lu avec tolérance, ou `null` si la ligne n'en porte pas. */
export function lireOrdre(ligne: LigneOrdre | null | undefined, paysSociete: PaysObra, isPt: boolean): Ordre | null {
  const brut = ligne?.ordre_mission
  if (!ligne?.id || !brut || typeof brut !== 'object') return null
  const o = brut as Record<string, unknown>
  const titre = texte(o.titre) || (isPt ? 'Ordem de serviço' : 'Ordre de service')
  const adresse = texte(o.adresse)
  const etape = texte(o.statut) as Etape
  const urgence = texte(o.urgence) as Urgence
  return {
    id: ligne.id, conversationId: ligne.conversation_id, contactId: texte(ligne.conversations?.contact_id),
    client: texte(ligne.conversations?.contact_name) || 'Contact',
    titre, description: texte(o.description), adresse, date: lireDate(o.date_souhaitee), heure: lireHeure(o.arrival_time),
    minutes: typeof o.duration_minutes === 'number' && o.duration_minutes > 0 ? o.duration_minutes : 0,
    urgence: Object.hasOwn(URGENCES, urgence) ? urgence : 'normale',
    etape: etape === 'refuse' || rangDeLEtape(etape) >= 0 ? etape : 'en_attente',
    reference: texte(o.reference_aj), rendezVousId: texte(o.mission_id), recu: lireInstant(ligne.created_at), metier: metierDe(titre),
    pays: paysDuCodePostal(decouperAdresse(adresse).codePostal) ?? paysSociete,
  }
}

/** « jour férié », « week-end », ou rien pour un jour travaillé. */
export function jourNonTravaille({ date, pays }: Pick<Ordre, 'date' | 'pays'>, isPt: boolean): string {
  if (!date || jourOuvreDans(pays)(date)) return ''
  if (nomFerie(date, pays, isPt)) return isPt ? 'feriado' : 'jour férié'
  return isPt ? 'fim de semana' : 'week-end'
}

/** Sans date, à la fin, dans un sens comme dans l'autre. */
const parDate = (a: Ordre, b: Ordre, recentsDAbord = false): number => {
  if (!a.date || !b.date) return Number(!a.date) - Number(!b.date)
  return recentsDAbord ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)
}
const parUrgence = (a: Ordre, b: Ordre): number => URGENCES[a.urgence].rang - URGENCES[b.urgence].rang || parDate(a, b)

const ORDRE_DU_SUIVI: readonly Etape[] = ['en_cours', 'accepte', 'termine', 'refuse']
const CLOS: ReadonlySet<Etape> = new Set(['termine', 'refuse'])
/** Les ordres en route par date ; ceux qui sont clos, le plus récent d'abord. */
const parEtape = (a: Ordre, b: Ordre): number =>
  ORDRE_DU_SUIVI.indexOf(a.etape) - ORDRE_DU_SUIVI.indexOf(b.etape) || parDate(a, b, CLOS.has(a.etape))

/** Ce qui attend une réponse, par urgence puis par date, et le suivi. */
export function ranger(ordres: readonly Ordre[], filtre?: EtapeSuivie): { aTraiter: Ordre[]; suivi: Ordre[] } {
  const montres = filtre ? ordres.filter(({ etape }) => etape === filtre) : [...ordres]
  return {
    aTraiter: montres.filter(({ etape }) => etape === 'en_attente').sort(parUrgence),
    suivi: montres.filter(({ etape }) => etape !== 'en_attente').sort(parEtape),
  }
}

export const combien = (ordres: readonly Ordre[], ...etapes: readonly Etape[]): number => ordres.filter(({ etape }) => etapes.includes(etape)).length
