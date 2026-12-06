/**
 * Menu latéral du tableau de bord d'un artisan (orgRole 'artisan') : ses rubriques et ses entrées, sans React ni rendu.
 *
 * La page Modules de l'artisan (ModulesArtisan) en tire ses interrupteurs : un par entrée liée à un module, sous la
 * rubrique et le libellé du menu. Le menu « Rétro » (V5SidebarArtisan) garde son propre rendu ; un test
 * (tests/pro-dashboard/menu-artisan-interrupteurs-modules.test.tsx) vérifie que la page montre les mêmes rubriques et
 * les mêmes entrées que lui, et que chaque interrupteur retire exactement son entrée.
 */

import { ID_MODULE_DICTIONNAIRE } from '@/lib/dictionnaire-materiaux/disponibilite'

export interface EntreeMenuArtisan {
  /** Section ouverte (clé de navigation). */
  id: string
  fr: string
  pt: string
  /** Module dont l'activation (écran « Modules ») commande l'entrée ; sans valeur, l'entrée est toujours montrée. */
  module?: string
}

export interface RubriqueMenuArtisan {
  id: string
  fr: string
  pt: string
  entrees: ReadonlyArray<EntreeMenuArtisan>
}

/** Rubriques du menu artisan, dans l'ordre du menu Rétro (V5SidebarArtisan). */
export const RUBRIQUES_ARTISAN: ReadonlyArray<RubriqueMenuArtisan> = [
  {
    id: 'principal', fr: 'Principal', pt: 'Principal', entrees: [
      { id: 'home', fr: 'Tableau de bord', pt: 'Painel' },
      { id: 'calendar', fr: 'Agenda', pt: 'Agenda', module: 'calendar' },
      { id: 'chantiers_v22', fr: 'Chantiers', pt: 'Obras', module: 'chantiers' },
      { id: 'motifs', fr: 'Prestations', pt: 'Serviços', module: 'motifs' },
      { id: 'horaires', fr: 'Horaires', pt: 'Horários', module: 'horaires' },
    ],
  },
  {
    id: 'commercial', fr: 'Commercial', pt: 'Comercial', entrees: [
      { id: 'pipeline', fr: 'Pipeline', pt: 'Pipeline', module: 'pipeline' },
      { id: 'devis', fr: 'Devis', pt: 'Orçamentos', module: 'devis' },
      { id: 'marches', fr: 'Bourse aux Marchés', pt: 'Bolsa de oportunidades', module: 'marches' },
    ],
  },
  {
    id: 'facturation', fr: 'Facturation', pt: 'Faturação', entrees: [
      { id: 'factures', fr: 'Factures', pt: 'Faturas', module: 'factures' },
      { id: 'rapports', fr: 'Rapports', pt: 'Relatórios', module: 'rapports' },
      { id: 'photos_chantier', fr: 'Photos Chantier', pt: 'Fotos de obra', module: 'photos_chantier' },
      { id: 'bibliotheque', fr: 'Bibliothèque', pt: 'Biblioteca', module: 'bibliotheque' },
    ],
  },
  {
    id: 'communication', fr: 'Communication', pt: 'Comunicação', entrees: [
      { id: 'messages', fr: 'Messagerie', pt: 'Mensagens', module: 'messages' },
      { id: 'clients', fr: 'Base clients', pt: 'Clientes', module: 'clients' },
    ],
  },
  {
    id: 'analyse', fr: 'Analyse', pt: 'Análise', entrees: [
      { id: 'stats', fr: 'Statistiques', pt: 'Estatísticas', module: 'stats' },
      { id: 'revenus', fr: 'Revenus', pt: 'Receitas', module: 'revenus' },
      { id: 'comptabilite', fr: 'Comptabilité', pt: 'Contabilidade', module: 'comptabilite' },
      { id: 'materiaux', fr: 'Matériaux', pt: 'Materiais', module: 'materiaux' },
      { id: ID_MODULE_DICTIONNAIRE, fr: 'Dictionnaire matériaux', pt: 'Dicionário de materiais', module: ID_MODULE_DICTIONNAIRE },
      { id: 'marketplace_btp', fr: 'Marketplace BTP', pt: 'Marketplace da construção', module: 'marketplace_btp' },
    ],
  },
  {
    id: 'profil_pro', fr: 'Profil Pro', pt: 'Perfil Pro', entrees: [
      { id: 'wallet', fr: 'Conformité', pt: 'Conformidade', module: 'wallet' },
      { id: 'portfolio', fr: 'Portfolio', pt: 'Referências', module: 'portfolio' },
      { id: 'parrainage', fr: 'Parrainage', pt: 'Programa de recomendação', module: 'parrainage' },
    ],
  },
  {
    id: 'compte', fr: 'Compte', pt: 'Conta', entrees: [
      { id: 'settings', fr: 'Mon profil', pt: 'O meu perfil' },
      { id: 'modules', fr: 'Modules', pt: 'Módulos' },
      { id: 'help', fr: 'Aide', pt: 'Ajuda' },
    ],
  },
]
