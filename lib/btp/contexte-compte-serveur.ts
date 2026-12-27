// Contexte BTP d'un compte, lu côté serveur : sa société (toujours résolue côté serveur, jamais désignée par le client),
// les employés, chantiers en cours, équipes et le réglage du pointage, et la fiche employé reliée à son adresse e-mail.
// Sorti de la route du pointage le 18/12/2026, sans changement, pour servir aussi la fiche Obra de l'appli Vitfix Equipa
// et ses documents (même règle d'accès) ; module à part pour que pointage-serveur, importé par d'autres routes et par
// le cron des seguros, n'hérite pas de la lecture des droits du compte.

import type { User } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getUserRole, isProGerant, societeDunAutreCompte } from '@/lib/auth-helpers'
import { resoudreSocieteDuCompte } from '@/lib/btp/perimetre-compte'
import { PerimetreIllisible } from '@/lib/btp/titulaire-documents'
import { membreDuCompte, type ResolutionMembre } from '@/lib/btp/pointage-regles'
import { lireDonneesSociete, type DonneesSociete } from '@/lib/btp/pointage-serveur'

export interface ContexteDuCompte extends DonneesSociete {
  gerant: boolean
  resolution: ResolutionMembre
}

/**
 * Société du compte (gérant : lui-même ; sous-compte actif : sa société), ses employés, chantiers en cours, équipes
 * et l'interrupteur du pointage automatique. null pour un compte qui n'est pas une société BTP.
 * `panneToleree` : une ligne d'équipe illisible est traitée comme avant le 27/11/2026, comme une ligne absente, au lieu
 * de lever une erreur. Seul « Couper » le demande.
 */
export async function lireContexteDuCompte(user: User, panneToleree = false): Promise<ContexteDuCompte | null> {
  const role = getUserRole(user)
  if (role !== 'pro_societe' && role !== 'super_admin') return null
  const resolution = await resoudreSocieteDuCompte(user, supabaseAdmin)
  // Ligne d'équipe illisible (panne) : erreur à réessayer. Le salarié recevait « compte non relié à une fiche
  // employé », sur l'écran où s'ouvre son appli (signalement du 27/11/2026).
  if (resolution.etat === 'illisible' && !panneToleree) throw new PerimetreIllisible()
  const societeId = resolution.etat === 'resolue' ? resolution.societeId : user.id
  // Co-gérant rattaché à une autre société sans ligne d'équipe active (désactivé) : la résolution retombe sur lui ; il
  // n'a pas de société à son nom, et il y aurait écrit des réglages de pointage (25/11/2026). Un salarié désactivé
  // garde sa réponse vide d'avant (aucune donnée de la société).
  if (isProGerant(user) && societeDunAutreCompte(user) && societeId === user.id) return null
  const donnees = await lireDonneesSociete(societeId)
  return { ...donnees, gerant: isProGerant(user), resolution: membreDuCompte(donnees.membres, user.email) }
}
