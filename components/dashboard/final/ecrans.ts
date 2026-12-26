import { PRECHARGEMENT_SOCIETE, type CartePrechargement } from '@/components/dashboard/menu-pro/prechargement'

const prestations = () => import('./prestations/PrestationsFinal')

/** Écrans du design final déjà refaits d'après la maquette, et leur code. Les autres gardent leur écran actuel. */
const ECRANS_FINAUX: CartePrechargement = {
  home: () => import('./tableau-de-bord/TableauDeBordFinal'),
  revenus: () => import('./recettes/RecettesFinal'),
  stats: () => import('./statistiques/StatistiquesFinal'),
  factures: () => import('./factures/FacturesFinal'),
  situations: () => import('./situations/SituationsFinal'),
  garanties: () => import('./retenues/RetenuesFinal'),
  contrats: () => import('./contrats/ContratsFinal'),
  motifs: prestations,
  prestations,
  bibliotheque: prestations,
  rapports: () => import('./rapports/RapportsFinal'),
  clients: () => import('./clients/ClientsFinal'),
  chantiers: () => import('./chantiers/ChantiersFinal'),
  equipes: () => import('./equipes/EquipesFinal'),
  photos_chantier: () => import('./photos/PhotosFinal'),
  calendar: () => import('./agenda/AgendaFinal'),
  outillage: () => import('./outillage/OutillageFinal'),
  gantt: () => import('./gantt/GanttFinal'),
  pointage: () => import('./pointage/PointageFinal'),
  horaires: () => import('./horaires/HorairesFinal'),
  gestion_comptes: () => import('./comptes/ComptesFinal'),
  meteo: () => import('./meteo/MeteoFinal'),
  dpgf: () => import('./concursos/ConcursosFinal'),
  sous_traitance: () => import('./subempreitadas/SubempreitadasFinal'),
  pipeline: () => import('./pipeline/PipelineFinal'),
  marches: () => import('./bolsa/BolsaFinal'),
  sous_traitance_offres: () => import('./recrutar/RecrutarFinal'),
}

/** Un écran refait a son propre en-tête, avec son fil « Tableau de bord › rubrique ». */
export const estUnEcranFinal = (ecran: string): boolean => Object.hasOwn(ECRANS_FINAUX, ecran)

/** Code chargé dès le survol d'une entrée du menu. */
export const PRECHARGEMENT_FINAL: CartePrechargement = { ...PRECHARGEMENT_SOCIETE, ...ECRANS_FINAUX }
