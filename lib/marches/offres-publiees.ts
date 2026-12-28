import { joursEntre } from '@/lib/agenda/dates'
import { jourDe, lienDe, montantDe, texteDe } from './annonces'
import { delaiEnMots } from './candidatures'
import type { CandidatureRecue, OffrePubliee } from './recrutement'

export type StatutOffre = 'ouverte' | 'analyse' | 'attribuee' | 'cloturee' | 'annulee'
export type Certification = 'rc' | 'decennale' | 'qualibat'

/** Annonce de la société, prête à montrer. Une donnée absente ou illisible vaut une chaîne vide ou `null`. */
export interface OffreLue {
  id: string
  titre: string
  /** Identifiant de `METIERS_RECHERCHES`. */
  metier: string
  type: string
  ville: string
  codePostal: string
  budgetMin: number | null
  budgetMax: number | null
  /** « AAAA-MM-JJ » */
  debut: string
  duree: string
  /** « AAAA-MM-JJ » */
  limite: string
  /** Jours qui restent, 0 le dernier jour, négatif ensuite. */
  jours: number | null
  urgence: string
  personnes: number | null
  exigences: Certification[]
  /** `null` : statut que le logiciel ne connaît pas. */
  statut: StatutOffre | null
  recues: number
}

export type StatutCandidat = 'attente' | 'acceptee' | 'refusee' | 'retiree'

export interface CandidatLu {
  id: string
  /** Sa fiche publique, qui donne son téléphone. */
  ficheId: string
  nom: string
  ville: string
  photo: string
  /** `null` : aucun avis encore. */
  note: number | null
  /** Attestations validées ; ce qui manque ne se dit pas, Vitfix n'en sait rien. */
  certifications: Certification[]
  prix: number | null
  materiaux: boolean
  delai: string
  description: string
  statut: StatutCandidat | null
}

const STATUTS: Readonly<Record<string, StatutOffre>> = { open: 'ouverte', in_review: 'analyse', awarded: 'attribuee', closed: 'cloturee', cancelled: 'annulee' }
const STATUTS_CANDIDATS: Readonly<Record<string, StatutCandidat>> = { pending: 'attente', accepted: 'acceptee', rejected: 'refusee', withdrawn: 'retiree' }

/** Une ligne abîmée est laissée de côté : les autres s'affichent quand même. */
function lignesDe<T extends { id: string }>(lignes: unknown): Partial<T>[] {
  return Array.isArray(lignes) ? lignes.filter((ligne) => typeof ligne?.id === 'string') : []
}

const entier = (valeur: unknown): number => Math.max(0, Math.trunc(Number(valeur)) || 0)

const certifications = (rc: unknown, decennale: unknown, qualibat: unknown): Certification[] => {
  const vraies: [Certification, unknown][] = [['rc', rc], ['decennale', decennale], ['qualibat', qualibat]]
  return vraies.filter(([, valeur]) => valeur === true).map(([nom]) => nom)
}

/** Annonces de la société, dans l'ordre du serveur (la plus récente d'abord). `aujourdhui` : « AAAA-MM-JJ ». */
export function lireOffres(offres: unknown, aujourdhui: string): OffreLue[] {
  return lignesDe<OffrePubliee>(offres).map((offre) => {
    const limite = jourDe(offre.deadline)
    return {
      id: offre.id ?? '', titre: texteDe(offre.title), metier: texteDe(offre.category), type: texteDe(offre.mission_type),
      ville: texteDe(offre.location_city), codePostal: texteDe(offre.location_postal),
      budgetMin: montantDe(offre.budget_min), budgetMax: montantDe(offre.budget_max),
      debut: jourDe(offre.start_date), duree: texteDe(offre.duration_text),
      limite, jours: limite ? joursEntre(aujourdhui, limite) : null,
      urgence: texteDe(offre.urgency), personnes: entier(offre.nb_intervenants_souhaite) || null,
      exigences: certifications(offre.require_rc_pro, offre.require_decennale, offre.require_qualibat),
      statut: STATUTS[offre.status ?? ''] ?? null, recues: entier(offre.candidatures_count),
    }
  })
}

/** Candidats d'une annonce, dans l'ordre du serveur. */
export function lireCandidats(candidatures: unknown, isPt: boolean): CandidatLu[] {
  return lignesDe<CandidatureRecue>(candidatures).map((candidature) => {
    const { profile } = candidature
    return {
      id: candidature.id ?? '', ficheId: texteDe(candidature.artisan_id),
      nom: texteDe(candidature.artisan_company_name) || texteDe(profile?.company_name), ville: texteDe(profile?.city), photo: lienDe(profile?.photo_url),
      note: montantDe(candidature.artisan_rating) ?? montantDe(profile?.rating_avg),
      certifications: certifications(profile?.rc_pro_valid, profile?.decennale_valid, profile?.qualibat_valid),
      prix: montantDe(candidature.price), materiaux: candidature.materials_included === true, delai: delaiEnMots(candidature.timeline, isPt),
      description: texteDe(candidature.description), statut: STATUTS_CANDIDATS[candidature.status ?? ''] ?? null,
    }
  })
}

const estEnCours = ({ statut }: OffreLue): boolean => statut === 'ouverte' || statut === 'analyse'
const dateAVenir = ({ jours }: OffreLue): boolean => jours !== null && jours >= 0

/** La Bourse ne montre que les annonces ouvertes dont la date limite n'est pas passée. */
export const estVisible = (offre: OffreLue): boolean => offre.statut === 'ouverte' && dateAVenir(offre)

/** Une annonce déjà attribuée ne l'est pas une seconde fois, et accepter un candidat rouvrirait une annonce annulée. */
export const peutSAttribuer = (offre: OffreLue, candidats: readonly CandidatLu[]): boolean =>
  offre.statut !== 'attribuee' && offre.statut !== 'annulee' && !candidats.some(({ statut }) => statut === 'acceptee')

const RANGS: readonly (StatutOffre | null)[] = ['ouverte', 'analyse', 'attribuee', 'cloturee', 'annulee', null]

/** Annonces dont les candidatures sont à lire : celles qui en ont, les ouvertes d'abord. */
export const avecCandidatures = (offres: readonly OffreLue[]): OffreLue[] => parStatut(offres).filter(({ recues }) => recues > 0)
/** Une même place garde l'ordre du serveur. */
const parStatut = (offres: readonly OffreLue[]): OffreLue[] => [...offres].sort((a, b) => RANGS.indexOf(a.statut) - RANGS.indexOf(b.statut))

export interface BilanOffres {
  /** Ouvertes d'abord, annulées à la fin. */
  parStatut: OffreLue[]
  enCours: number
  visibles: number
  recues: number
  avecCandidatures: OffreLue[]
  /** Encore à échoir, la plus proche d'abord. */
  prochaines: OffreLue[]
}

export const bilanDesOffres = (offres: readonly OffreLue[]): BilanOffres => ({
  parStatut: parStatut(offres),
  enCours: offres.filter(estEnCours).length,
  visibles: offres.filter(estVisible).length,
  recues: offres.reduce((total, { recues }) => total + recues, 0),
  avecCandidatures: avecCandidatures(offres),
  prochaines: offres.filter((offre) => estEnCours(offre) && dateAVenir(offre)).sort((a, b) => a.limite.localeCompare(b.limite)),
})

export interface BilanCandidats {
  aEtudier: number
  /** Moyenne des candidats qui ont un avis ; `null` si aucun n'en a. */
  note: number | null
  /** Le mieux noté. */
  meilleur: string
}

export function bilanDesCandidats(lus: readonly { offre: OffreLue; candidats: readonly CandidatLu[] }[]): BilanCandidats {
  const notes = lus.flatMap(({ candidats }) => candidats).flatMap(({ nom, note }) => (note === null ? [] : [{ nom, note }])).sort((a, b) => b.note - a.note)
  return {
    aEtudier: lus.filter(({ offre, candidats }) => peutSAttribuer(offre, candidats)).flatMap(({ candidats }) => candidats).filter(({ statut }) => statut === 'attente').length,
    note: notes.length > 0 ? notes.reduce((total, { note }) => total + note, 0) / notes.length : null,
    meilleur: notes[0]?.nom ?? '',
  }
}
