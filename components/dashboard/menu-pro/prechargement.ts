/**
 * Préchargement du code d'une section au survol de son entrée de menu : les sections du tableau de bord pro sont
 * chargées à la demande, le survol en gagne le temps de chargement avant le clic.
 *
 * Source commune des menus Rétro (V5Sidebar, V5SidebarArtisan) et du menu du nouveau design (06/12/2026).
 */

import { AGENTS_BTP, sectionDeLAgent } from '@/lib/btp/agents/agents'

export type CartePrechargement = Readonly<Record<string, () => void>>

/** Sections présentes dans les deux menus. */
const COMMUNES: CartePrechargement = {
  home: () => import('@/components/dashboard/HomeSection'),
  calendar: () => import('@/components/dashboard/CalendarSection'),
  devis: () => import('@/components/dashboard/DevisSection'),
  factures: () => import('@/components/dashboard/FacturesSection'),
  pipeline: () => import('@/components/dashboard/PipelineSection'),
  clients: () => import('@/components/dashboard/ClientsSection'),
  messages: () => import('@/components/dashboard/MessagerieArtisan'),
  comptabilite: () => import('@/components/dashboard/ComptabiliteSection'),
  materiaux: () => import('@/components/dashboard/MateriauxSection'),
  dictionnaire_materiaux: () => import('@/components/dashboard/DictionnaireMateriauxSection'),
  rapports: () => import('@/components/dashboard/RapportsSection'),
  stats: () => import('@/components/dashboard/StatsRevenusSection'),
  settings: () => import('@/components/dashboard/SettingsSection'),
  wallet: () => import('@/components/dashboard/WalletConformiteSection'),
  marketplace_btp: () => import('@/components/dashboard/MarketplaceProBTPSection'),
}

/** Menu d'une société BTP (pro_societe). */
export const PRECHARGEMENT_SOCIETE: CartePrechargement = {
  ...COMMUNES,
  chantiers: () => import('@/components/dashboard/btp/ChantiersBTPSection'),
  equipes: () => import('@/components/dashboard/EquipesBTPV2'),
  gantt: () => import('@/components/dashboard/btp/GanttSection'),
  pointage: () => import('@/components/dashboard/btp/PointageEquipesSection'),
  outillage: () => import('@/components/dashboard/btp/OutillageSection'),
  seguros: () => import('@/components/dashboard/btp/SegurosSection'),
  estimation_materiaux: () => import('@/components/dashboard/EstimationMateriauxSection'),
  modules: () => import('@/components/dashboard/ModulesSection'),
  compta_btp: () => import('@/components/dashboard/ComptaBTPSection'),
  rentabilite: () => import('@/components/dashboard/RentabiliteChantierSection'),
  contas: () => import('@/components/dashboard/btp/ContasSection'),
  gestion_comptes: () => import('@/components/dashboard/CompteUtilisateursSection'),
  ...Object.fromEntries(AGENTS_BTP.map(agent => [sectionDeLAgent(agent), () => import('@/components/dashboard/btp/agents-ia/AgentsIaBtp')])),
}

/** Menu d'un artisan. */
export const PRECHARGEMENT_ARTISAN: CartePrechargement = {
  ...COMMUNES,
  chantiers_v22: () => import('@/components/dashboard/ChantiersSection'),
  motifs: () => import('@/components/dashboard/MotifsSection'),
  horaires: () => import('@/components/dashboard/HorairesSection'),
  bibliotheque: () => import('@/components/dashboard/BibliothequeSection'),
  photos_chantier: () => import('@/components/dashboard/PhotosChantierSection'),
}

const dejaPrecharges = new Set<string>()

/** Précharge une fois le code de la section survolée (sans effet pour une section absente de la carte). */
export function prechargerSection(carte: CartePrechargement, page: string | undefined): void {
  if (!page || dejaPrecharges.has(page) || !carte[page]) return
  dejaPrecharges.add(page)
  carte[page]()
}
