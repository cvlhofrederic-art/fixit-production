import { PRECHARGEMENT_SOCIETE, type CartePrechargement } from '@/components/dashboard/menu-pro/prechargement'

/**
 * Écrans du design final, refaits d'après la maquette, et leur code. Les autres (`materiaux`, `canal`) y gardent celui d'avant.
 *
 * Vide côté serveur : ce design ne s'active qu'une fois le compte connu, dans le navigateur, et la taille du Worker est
 * limitée. `page.tsx` les charge avec `ssr: false` pour la même raison (tests/pro-dashboard/ecrans-finaux-hors-serveur).
 */
const ECRANS_FINAUX: CartePrechargement = typeof window === 'undefined' ? {} : {
  home: () => import('./tableau-de-bord/TableauDeBordFinal'),
  revenus: () => import('./recettes/RecettesFinal'),
  stats: () => import('./statistiques/StatistiquesFinal'),
  devis: () => import('./devis/DevisFinal'),
  factures: () => import('./factures/FacturesFinal'),
  comptabilite: () => import('./contabilidade/ContabilidadeFinal'),
  situations: () => import('./situations/SituationsFinal'),
  garanties: () => import('./retenues/RetenuesFinal'),
  contrats: () => import('./contrats/ContratsFinal'),
  motifs: () => import('./prestations/PrestationsFinal'),
  prestations: () => import('./prestations/PrestationsFinal'),
  bibliotheque: () => import('./prestations/PrestationsFinal'),
  rapports: () => import('./rapports/RapportsFinal'),
  clients: () => import('./clients/ClientsFinal'),
  portail_client: () => import('./portal-cliente/PortalClienteFinal'),
  chantiers: () => import('./chantiers/ChantiersFinal'),
  equipes: () => import('./equipes/EquipesFinal'),
  portfolio: () => import('./referencias/ReferencesFinal'),
  photos_chantier: () => import('./photos/PhotosFinal'),
  calendar: () => import('./agenda/AgendaFinal'),
  messages: () => import('./mensagens/MensagensFinal'),
  comm_pro: () => import('./mensagens/MensagensFinal'),
  outillage: () => import('./outillage/OutillageFinal'),
  seguros: () => import('./seguros/SegurosFinal'),
  gantt: () => import('./gantt/GanttFinal'),
  pointage: () => import('./pointage/PointageFinal'),
  horaires: () => import('./horaires/HorairesFinal'),
  wallet: () => import('./conformidade/ConformidadeFinal'),
  gestion_comptes: () => import('./comptes/ComptesFinal'),
  meteo: () => import('./meteo/MeteoFinal'),
  dpgf: () => import('./concursos/ConcursosFinal'),
  sous_traitance: () => import('./subempreitadas/SubempreitadasFinal'),
  rfq_btp: () => import('./rfq/RfqFinal'),
  pipeline: () => import('./pipeline/PipelineFinal'),
  marches: () => import('./bolsa/BolsaFinal'),
  sous_traitance_offres: () => import('./recrutar/RecrutarFinal'),
  rentabilite: () => import('./rentabilidade/RentabilidadeFinal'),
  marketplace_btp: () => import('./marketplace/MarketplaceFinal'),
  contas: () => import('./contas/ContasFinal'),
  compta_btp: () => import('./contabilidade-ia/ContabilidadeIaFinal'),
  estimation_materiaux: () => import('./estimativa/EstimativaFinal'),
  dictionnaire_materiaux: () => import('./dicionario/DicionarioFinal'),
  parrainage: () => import('./parrainage/ParrainageFinal'),
  help: () => import('./ajuda/AjudaFinal'),
  modules: () => import('./modulos/ModulosFinal'),
  agent_fixy: () => import('./agentes/AgentesFinal'),
  agent_max: () => import('./agentes/AgentesFinal'),
  agent_lea: () => import('./agentes/AgentesFinal'),
  agent_alfredo: () => import('./agentes/AgentesFinal'),
  agent_tempo: () => import('./agentes/AgentesFinal'),
  espace_salarie: () => import('./minha-area/MinhaAreaFinal'),
  settings: () => import('./perfil/PerfilFinal'),
}

/** Un écran refait a son propre en-tête, avec son fil « Tableau de bord › rubrique ». */
export const estUnEcranFinal = (ecran: string): boolean => Object.hasOwn(ECRANS_FINAUX, ecran)

/** Code chargé dès le survol d'une entrée du menu. */
export const PRECHARGEMENT_FINAL: CartePrechargement = { ...PRECHARGEMENT_SOCIETE, ...ECRANS_FINAUX }
