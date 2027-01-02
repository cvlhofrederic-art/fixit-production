/**
 * Rapport de fin d'intervention gardé avec le rendez-vous : le même texte pour le bandeau de l'onglet Docs et pour le PDF.
 */
import { supabase } from '@/lib/supabase'
import { texteSansIA, type ContenuRapportIA, type DonneesChantier } from '@/lib/rapport-fin-intervention'

export interface RapportEnregistre {
  /** Celle du rendez-vous, lue avec le texte. */
  address: string | null
  rapport_ia_texte_brut: string | null
  /** « manuel » : l'artisan l'a corrigé dans le bandeau. */
  rapport_ia_source: string | null
  rapport_ia_genere_le: string | null
}

/** Ce que le téléphone sait d'une intervention finie. */
export type DonneesDuTelephone = Omit<DonneesChantier, 'adresse'>

/** La rédaction automatique actuelle est en ligne depuis le 28/12/2026 au soir. */
const REDACTION_ACTUELLE = Date.parse('2026-12-29T00:00:00Z')

export async function lireRapport(bookingId: string): Promise<RapportEnregistre | null> {
  const { data } = await supabase.from('bookings').select('address, rapport_ia_texte_brut, rapport_ia_source, rapport_ia_genere_le').eq('id', bookingId).maybeSingle()
  return data
}

/**
 * Le texte à montrer et à imprimer ; null s'il n'y en a pas : le PDF reprend alors la description. Un texte corrigé par
 * l'artisan reste le sien. Un texte automatique plus ancien que la rédaction actuelle est refait avec les données du
 * téléphone, et rien ne change dans la base tant que l'artisan n'enregistre pas.
 */
export function texteDuRapport(rapport: RapportEnregistre | null, donnees: DonneesDuTelephone | null): Partial<ContenuRapportIA> | null {
  if (!rapport?.rapport_ia_texte_brut) return null
  const aJour = rapport.rapport_ia_source === 'manuel' || Date.parse(rapport.rapport_ia_genere_le ?? '') >= REDACTION_ACTUELLE
  if (!aJour) return donnees && texteSansIA({ ...donnees, adresse: rapport.address })
  try { return JSON.parse(rapport.rapport_ia_texte_brut) } catch { return null }
}
