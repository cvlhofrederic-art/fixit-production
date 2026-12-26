/**
 * Appels d'offres d'une société BTP et leurs métrés (« concursos », « mapas de quantidades ») : un dossier, ses lots
 * chiffrés, sa date de remise. Logique pure, partagée par l'écran actuel et par le design final.
 */

import { joursEntre } from '@/lib/agenda/dates'
import type { Country } from '@/lib/config/companyTypes'
import { jourDe, somme } from './painel'

/** Statuts d'un appel d'offres, dans l'ordre où ils se suivent d'habitude ; on peut aussi revenir en arrière. */
export const STATUTS_CONCURSO = ['en_cours', 'soumis', 'gagné', 'perdu'] as const
export type StatutConcurso = (typeof STATUTS_CONCURSO)[number]

export interface LotDuMetre {
  numero: string
  designation: string
  montantHT: number
}

/** Appel d'offres, tel que useBTPData le rend. */
export interface Concurso {
  id: string
  titre: string
  client: string
  /** Jour de remise, AAAA-MM-JJ. */
  dateRemise: string
  montantEstime: number
  statut: StatutConcurso
  lots: LotDuMetre[]
  /** Moment de sa création ; absent juste après, tant que la liste n'est pas relue. */
  created_at?: string
}

/** Fin de la référence affichée d'un appel d'offres ; elle n'est enregistrée nulle part. */
export const numeroDuConcurso = (id: string): string => id.slice(-6)
export const referenceDuConcurso = (id: string): string => `AO-${numeroDuConcurso(id)}`

/** Taux normal sur la valeur ajoutée du pays de la société, et le nom de cette taxe dans le pays. */
export function taxeDuPays(pays: Country): { taux: number; nom: string } {
  return pays === 'PT' ? { taux: 0.23, nom: 'IVA' } : { taux: 0.20, nom: 'TVA' }
}

/** Montant sans arrondi : l'affichage arrondit. */
export const totalDesLots = (lots: readonly LotDuMetre[]): number => lots.reduce((s, l) => s + l.montantHT, 0)

// ── Fichier exporté ──────────────────────────────────────────────────────────

/** Métré en texte, dans la langue de l'écran et au taux du pays de la société. */
export function texteDuMetre(a: Concurso, pays: Country, isPt: boolean): string {
  const dateLocale = isPt ? 'pt-PT' : 'fr-FR'
  const { taux: tauxTVA, nom: tvaTxt } = taxeDuPays(pays)
  const dateRemise = a.dateRemise ? new Date(a.dateRemise).toLocaleDateString(dateLocale) : ''
  const total = totalDesLots(a.lots)
  return isPt
    ? `Mapa de quantidades: ${a.titre}\nCliente: ${a.client}\nData de entrega: ${dateRemise}\n\n${a.lots.map(l => `LOTE ${l.numero}: ${l.designation.substring(0, 40).padEnd(40)} ${l.montantHT.toLocaleString(dateLocale)} € s/ IVA`).join('\n')}\n\nTOTAL s/ IVA: ${total.toLocaleString(dateLocale)} €\n${tvaTxt} ${(tauxTVA * 100).toFixed(0)}%: ${(total * tauxTVA).toLocaleString(dateLocale)} €\nTOTAL c/ IVA: ${(total * (1 + tauxTVA)).toLocaleString(dateLocale)} €`
    : `DPGF — ${a.titre}\nClient : ${a.client}\nDate remise : ${dateRemise}\n\n${a.lots.map(l => `LOT ${l.numero} — ${l.designation.substring(0, 40).padEnd(40)} ${l.montantHT.toLocaleString(dateLocale)} € HT`).join('\n')}\n\nTOTAL HT : ${total.toLocaleString(dateLocale)} €\n${tvaTxt} ${(tauxTVA * 100).toFixed(0)}% : ${(total * tauxTVA).toLocaleString(dateLocale)} €\nTOTAL TTC : ${(total * (1 + tauxTVA)).toLocaleString(dateLocale)} €`
}

export const fichierDuMetre = (a: Concurso, isPt: boolean): string => `${isPt ? 'Mapa_de_quantidades' : 'DPGF'}_${a.titre.replace(/\s+/g, '_')}.txt`

// ── Appel d'offres prêt à montrer ────────────────────────────────────────────

/** Champs lisibles, quel que soit l'état de l'ancienne ligne. `dateRemise` : '' si inconnue. */
export interface ConcursoLu extends Concurso {
  /** Jours du calendrier jusqu'à la remise, négatif si elle est passée ; null sans date. */
  jours: number | null
  /** Total des lots hors taxes, au centime. */
  total: number
}

const enNombre = (valeur: unknown): number => {
  const lu = typeof valeur === 'string' ? Number(valeur.replace(',', '.')) : valeur
  return typeof lu === 'number' && Number.isFinite(lu) ? lu : 0
}
const enTexte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur) : '')

/** Une année à trois chiffres ou en 2100 est une faute de frappe : le délai qu'elle donnerait ne voudrait rien dire. */
export function jourDeRemise(valeur: unknown): string {
  const jour = jourDe(valeur)
  return jour?.startsWith('20') ? jour : ''
}

/** Les lots d'une ancienne ligne, quel que soit leur état. */
export function lotsDe(lots: unknown): LotDuMetre[] {
  if (!Array.isArray(lots)) return []
  return lots.filter((ligne): ligne is Partial<LotDuMetre> => typeof ligne === 'object' && ligne !== null)
    .map(({ numero, designation, montantHT }) => ({ numero: enTexte(numero), designation: enTexte(designation), montantHT: enNombre(montantHT) }))
}

const montantDesLots = (lots: readonly LotDuMetre[]): number => somme(lots.map(({ montantHT }) => montantHT))

/** `aujourdhui` : AAAA-MM-JJ. */
export function lireConcurso(concurso: Concurso, aujourdhui: string): ConcursoLu {
  const lots = lotsDe(concurso.lots)
  const dateRemise = jourDeRemise(concurso.dateRemise)
  return {
    ...concurso, titre: enTexte(concurso.titre), client: enTexte(concurso.client), montantEstime: enNombre(concurso.montantEstime), dateRemise, lots,
    jours: dateRemise ? joursEntre(aujourdhui, dateRemise) : null, total: montantDesLots(lots),
  }
}

/** Tous, du plus récemment créé au plus ancien. */
export function lireConcursos(concursos: readonly Concurso[], aujourdhui: string): ConcursoLu[] {
  return concursos.map((concurso) => lireConcurso(concurso, aujourdhui)).sort((a, b) => enTexte(b.created_at).localeCompare(enTexte(a.created_at)))
}

// ── Société ──────────────────────────────────────────────────────────────────

export interface BilanConcursos {
  /** Encore à préparer, la remise la plus proche d'abord ; ceux sans date à la fin. */
  enCours: ConcursoLu[]
  soumis: ConcursoLu[]
  gagnes: ConcursoLu[]
  perdus: ConcursoLu[]
  /** À préparer et soumis, le plus gros budget d'abord. */
  enJeu: ConcursoLu[]
  montantEnJeu: number
  /** Part des gagnés parmi les jugés, en % ; null tant qu'aucun n'est jugé. */
  tauxDeReussite: number | null
  /** Prochaine remise à préparer ; une date passée n'en est plus une. */
  prochaine: ConcursoLu | undefined
  /** Budgets de chaque statut, dans l'ordre des statuts, sans ceux qui valent zéro. */
  parStatut: { statut: StatutConcurso; montant: number }[]
}

const budgets = (concursos: readonly ConcursoLu[]): number => somme(concursos.map(({ montantEstime }) => montantEstime))

export function bilanDesConcursos(concursos: readonly ConcursoLu[]): BilanConcursos {
  const [enAttente, soumis, gagnes, perdus] = STATUTS_CONCURSO.map((statut) => concursos.filter((concurso) => concurso.statut === statut))
  const enCours = [...enAttente].sort((a, b) => (a.dateRemise || '9999').localeCompare(b.dateRemise || '9999'))
  const enJeu = [...enCours, ...soumis].sort((a, b) => b.montantEstime - a.montantEstime)
  const juges = gagnes.length + perdus.length
  return {
    enCours, soumis, gagnes, perdus, enJeu, montantEnJeu: budgets(enJeu),
    tauxDeReussite: juges > 0 ? gagnes.length / juges * 100 : null,
    prochaine: enCours.find(({ jours }) => jours !== null && jours >= 0),
    parStatut: STATUTS_CONCURSO.map((statut, i) => ({ statut, montant: budgets([enAttente, soumis, gagnes, perdus][i]) })).filter(({ montant }) => montant > 0),
  }
}

// ── Un métré ─────────────────────────────────────────────────────────────────

/** Part du budget estimé déjà chiffrée en lots, en % ; elle peut dépasser 100. Null sans budget. */
export const partChiffree = ({ total, montantEstime }: ConcursoLu): number | null => (montantEstime > 0 ? total / montantEstime * 100 : null)

const LOTS_MONTRES = 8

/** Les plus gros lots, et la part de chacun dans le total de tous, en %. */
export function plusGrosLots({ lots, total }: ConcursoLu): (LotDuMetre & { part: number })[] {
  return [...lots].sort((a, b) => b.montantHT - a.montantHT).slice(0, LOTS_MONTRES)
    .map((lot) => ({ ...lot, part: total > 0 ? lot.montantHT / total * 100 : 0 }))
}

/** Numéro proposé pour le prochain lot : le suivant du plus grand. Des numéros en lettres ne font que se compter. */
export function numeroDuProchainLot(lots: readonly LotDuMetre[]): string {
  const numeros = lots.map(({ numero }) => numero.trim()).filter((numero) => /^\d{1,4}$/.test(numero)).map(Number)
  return String(Math.max(lots.length, ...numeros) + 1)
}
