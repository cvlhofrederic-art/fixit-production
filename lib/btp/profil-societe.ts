import { conditionsSansContenu, normaliserConditionsIntervention } from '@/lib/conditions-intervention'
import type { InfosPaiement } from '@/lib/rib-profil'

/** Rubriques de « Mon profil » qu'une société remplit, dans l'ordre de l'écran. */
export type RubriqueDuProfil =
  | 'email' | 'telephone' | 'presentation' | 'registre' | 'activite' | 'capital' | 'taxe' | 'police' | 'mediateur' | 'iban' | 'zones' | 'conditions'

/** Ce que « Mon profil » lit à part de la fiche. */
export interface ComplementsDuProfil {
  /** Réponse de `/api/artisan-payment-info`. */
  paiement: InfosPaiement
  /** Colonne `intervention_zones` de la fiche. */
  zones: unknown
  /** Colonne `conditions_intervention` de la fiche. */
  conditions: unknown
}

const rempli = (valeur: unknown): boolean => (typeof valeur === 'string' && valeur.trim() !== '') || typeof valeur === 'number'

/** Les prestations par jour se rangent dans un repère au bout de la présentation : seul, il n'en est pas une. */
const sansRepere = (bio: unknown): unknown => (typeof bio === 'string' ? bio.replace(/<!--DS:[\s\S]*?-->/, '') : bio)

/** L'IBAN que portent les devis et les factures : celui d'un virement actif (lib/rib-profil.ts). */
const aUnIban = ({ paiement_modes: modes }: InfosPaiement): boolean =>
  Array.isArray(modes) && modes.some((mode) => mode?.type === 'virement' && mode.actif !== false && rempli(mode.iban))

function aDesZones(zones: unknown): boolean {
  if (typeof zones !== 'object' || zones === null) return false
  const { regions, departments, cities } = zones as Record<string, unknown>
  return [regions, departments, cities].some((liste) => Array.isArray(liste) && liste.length > 0)
}

/** Rubriques encore vides ; aucune : le profil est complet. */
export function rubriquesManquantes(fiche: object, { paiement, zones, conditions }: ComplementsDuProfil): RubriqueDuProfil[] {
  const champs = fiche as Record<string, unknown>
  const rubriques: readonly (readonly [RubriqueDuProfil, boolean])[] = [
    ['email', rempli(champs.email)],
    ['telephone', rempli(champs.phone)],
    ['presentation', rempli(sansRepere(champs.bio))],
    ['registre', rempli(champs.rcs_number)],
    ['activite', rempli(champs.ape_code)],
    ['capital', rempli(champs.share_capital)],
    ['taxe', rempli(champs.tva_intra)],
    ['police', rempli(champs.insurance_number)],
    ['mediateur', rempli(champs.mediator_name)],
    ['iban', aUnIban(paiement)],
    ['zones', aDesZones(zones)],
    ['conditions', !conditionsSansContenu(normaliserConditionsIntervention(conditions))],
  ]
  return rubriques.filter(([, remplie]) => !remplie).map(([rubrique]) => rubrique)
}
