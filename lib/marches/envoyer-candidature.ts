import { appelDuCompte, envoiJson } from './appel-du-compte'

/** Offre envoyée pour une annonce. */
export interface OffreMarche {
  price: number
  timeline: string
  description: string
  materials_included: boolean
  guarantee: string | null
  /** Écran d'origine seulement : la route ne l'enregistre pas. */
  effectif?: number | null
}

/** Envoie la candidature. Rend `null` si elle est enregistrée, sinon l'erreur du serveur (vide s'il n'en donne pas). */
export async function envoyerCandidature(isSociete: boolean, ficheId: string, marcheId: string, offre: OffreMarche): Promise<string | null> {
  const res = await appelDuCompte(isSociete, `/api/marches/${marcheId}/candidature`, envoiJson({ artisan_id: ficheId, ...offre }))
  if (res.ok) return null
  const err = await res.json().catch(() => ({}))
  return err.error || ''
}
