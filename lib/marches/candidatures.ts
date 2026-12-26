import { jourDe, type AnnonceLue, type GenreAnnonce } from './annonces'
import { TIMELINE_OPTIONS } from './categories'
import type { CandidatureMarche } from './types'

export type StatutCandidature = 'envoyee' | 'acceptee' | 'refusee' | 'retiree'

const STATUTS: Readonly<Record<string, StatutCandidature>> = { pending: 'envoyee', accepted: 'acceptee', rejected: 'refusee', withdrawn: 'retiree' }

export interface CandidatureLue {
  id: string
  marcheId: string
  titre: string
  annonceur: string
  ville: string
  genre: GenreAnnonce
  /** Délai annoncé, tel qu'écrit par l'entreprise. */
  delai: string
  prix: number | null
  /** Matériaux compris dans le prix. */
  materiaux: boolean
  /** « AAAA-MM-JJ » */
  envoyee: string
  /** Dernière mise à jour : pour une candidature acceptée, à peu près le jour où elle l'a été. */
  miseAJour: string
  /** `null` : statut que le logiciel ne connaît pas. */
  statut: StatutCandidature | null
  /** Le donneur d'ordre a attribué l'annonce : la mission peut être évaluée. */
  attribuee: boolean
  /** L'entreprise a déjà donné son avis sur cette mission. */
  evaluee: boolean
  /** Le donneur d'ordre a donné le sien. */
  avisRecu: boolean
}

/** L'écran d'origine enregistre un code (« 2_weeks ») ; l'écran final, ce que l'entreprise écrit. */
export function delaiEnMots(delai: string | null | undefined, isPt: boolean): string {
  const choix = TIMELINE_OPTIONS.find(({ value }) => value === delai)
  if (choix) return isPt ? choix.labelPt : choix.labelFr
  return typeof delai === 'string' ? delai.trim() : ''
}

/** La réponse ne dit pas d'où vient l'annonce : lue dans la liste si elle y est encore, sinon d'après l'annonceur. */
function genreDeLaCandidature({ marche_id: id, marche }: CandidatureMarche, annonces: ReadonlyMap<string, AnnonceLue>): GenreAnnonce {
  return annonces.get(id)?.genre ?? (marche?.publisher_type === 'entreprise' ? 'sub' : 'cli')
}

/** Candidatures de la société, la plus récente d'abord. */
export function lireCandidatures(candidatures: readonly CandidatureMarche[], annonces: readonly AnnonceLue[], isPt: boolean): CandidatureLue[] {
  const parId = new Map(annonces.map((annonce) => [annonce.id, annonce]))
  return candidatures.filter(Boolean).map((candidature) => {
    const { marche, price } = candidature
    const prix = Number(price)
    return {
      id: candidature.id, marcheId: candidature.marche_id,
      titre: marche?.title?.trim() ?? '', annonceur: marche?.publisher_name?.trim() ?? '', ville: marche?.location_city?.trim() ?? '',
      genre: genreDeLaCandidature(candidature, parId),
      delai: delaiEnMots(candidature.timeline, isPt), prix: Number.isFinite(prix) && prix > 0 ? prix : null, materiaux: candidature.materials_included === true,
      envoyee: jourDe(candidature.created_at), miseAJour: jourDe(candidature.updated_at),
      statut: STATUTS[candidature.status ?? ''] ?? null,
      attribuee: marche?.status === 'awarded', evaluee: candidature.artisan_evaluated === true, avisRecu: candidature.publisher_evaluated === true,
    }
  }).sort((a, b) => b.envoyee.localeCompare(a.envoyee))
}

/** Annonces auxquelles la société a déjà répondu : la route n'accepte qu'une candidature par annonce, même retirée. */
export const candidatureParAnnonce = (candidatures: readonly CandidatureLue[]): Map<string, CandidatureLue> =>
  new Map(candidatures.map((candidature) => [candidature.marcheId, candidature]))

export const missionsGagnees = (candidatures: readonly CandidatureLue[]): CandidatureLue[] =>
  candidatures.filter(({ statut }) => statut === 'acceptee').sort((a, b) => b.miseAJour.localeCompare(a.miseAJour))
