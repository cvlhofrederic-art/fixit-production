/**
 * Sections que la zone centrale du tableau de bord pro (app/(commun)/pro/dashboard/page.tsx) affiche à une société
 * BTP (pro_societe). Toute autre adresse de section (?p=…) ramène la société à l'accueil : un identifiant inconnu
 * laissait la zone centrale vide, et un écran d'un autre métier rendu par la même page s'ouvrait par son adresse
 * (constats coquille-9 et coquille-14 de l'audit du 11/11/2026).
 *
 * Les deux listes couvrent exactement les blocs `activePage === '…'` de la page : un test les compare.
 */

import { SECTIONS_AGENTS_BTP } from '@/lib/btp/agents/agents'
import { ALL_PRO_MODULES } from '@/lib/permissions'

/** Écrans d'autres métiers rendus par la même page, jamais ouverts à une société BTP. */
export const SECTIONS_AUTRES_METIERS: ReadonlySet<string> = new Set([
  // Conciergerie
  'proprietes', 'acces', 'channel_manager', 'tarification', 'checkinout', 'livret', 'menage', 'revpar',
  // Gestionnaire
  'immeubles', 'missions',
  // Chantiers de l'artisan (la société BTP a les siens : « chantiers »)
  'chantiers_v22',
])

/**
 * Sections du tableau de bord qui ne sont PAS des modules de permission (lib/permissions.ts) : la matrice ne les
 * connaît pas, donc aucun rôle d'équipe ne peut les ouvrir ni les fermer : elles restent ouvertes aux sous-comptes,
 * sauf au salarié de terrain, qui n'a que « Aide » en plus de ce que la matrice lui accorde (25/11/2026 ; « Mon
 * profil », qui porte le changement de mot de passe, est le module settings).
 * `prestations` est l'adresse du module `motifs` (alias de routage de V5Sidebar) : elle se garde par son module.
 */
export const MODULE_DE_LA_SECTION: Record<string, string> = { prestations: 'motifs' }

/** Sections ouvertes à une société BTP : son menu, ses écrans, et ceux qu'elle partage avec l'artisan. */
export const SECTIONS_SOCIETE_BTP: ReadonlySet<string> = new Set([
  'home', 'gestion_comptes', 'stats', 'revenus',
  'chantiers', 'gantt', 'equipes', 'pointage', 'outillage', 'estimation_materiaux', 'dictionnaire_materiaux', 'calendar', 'meteo',
  'photos_chantier', 'rapports',
  'pipeline', 'devis', 'dpgf', 'marches',
  'factures', 'situations', 'garanties',
  'sous_traitance', 'sous_traitance_offres', 'rfq_btp', 'materiaux', 'marketplace_btp',
  'compta_btp', 'rentabilite', 'comptabilite', 'contas',
  'messages', 'comm_pro', 'clients', 'portail_client', 'canal',
  'wallet', 'seguros', 'contrats', 'bibliotheque', 'motifs', 'prestations', 'horaires',
  'portfolio', 'parrainage',
  'settings', 'modules', 'help',
  // « Mon espace salarié » (04/12/2026) : fiches de paie, contrat, heures et droits de l'employé connecté.
  'espace_salarie',
  // Agents IA (rubrique « Agents IA » du menu, 28/11/2026) : hors matrice des droits, fermés au salarié de terrain.
  ...SECTIONS_AGENTS_BTP,
])

/**
 * Sections réservées aux sous-comptes de la société (employés invités, quel que soit leur rôle) : hors matrice des droits,
 * ouvertes au salarié de terrain comme aux autres, fermées au gérant (le compte de la société et le co-gérant), qui gère
 * les documents de chacun depuis Équipes. « Mon espace salarié » : ses documents, son contrat, ses heures, ses droits.
 */
export const SECTIONS_DES_SOUS_COMPTES: ReadonlySet<string> = new Set(['espace_salarie'])

// Sections réellement gouvernées par la matrice des droits (« Mon profil » en fait partie : c'est le module settings).
// Les autres (Aide, Modules, Portail client, Communication, Canal) n'ont aucun module : personne ne peut les accorder,
// elles restent donc ouvertes…
const SECTIONS_GARDEES = new Set<string>(ALL_PRO_MODULES)

// … sauf au salarié de terrain, qui n'ouvre que ce que la matrice lui accorde (décision du 25/11/2026 : la météo, son
// chantier, le pointage, et « Mon profil » pour son mot de passe), plus l'aide et, depuis le 04/12/2026, « Mon espace
// salarié » (ses fiches de paie, son contrat, ses heures et ses droits).
const SECTIONS_LIBRES_DU_SALARIE_DE_TERRAIN: ReadonlySet<string> = new Set(['help', 'espace_salarie'])

interface DroitsDuSousCompte {
  proCanAccess: (module: string) => boolean
  /** Ouvrier, chef de chantier ou conducteur de travaux. */
  salarieDeTerrain: boolean
}

/** Cette section s'ouvre pour un compte de la société (le gérant, lui, les ouvre toutes). */
export function sectionOuverteAuCompte(section: string, { proCanAccess, salarieDeTerrain }: DroitsDuSousCompte): boolean {
  const moduleGardien = MODULE_DE_LA_SECTION[section] ?? section
  if (SECTIONS_GARDEES.has(moduleGardien)) return proCanAccess(moduleGardien)
  return !salarieDeTerrain || SECTIONS_LIBRES_DU_SALARIE_DE_TERRAIN.has(section)
}
