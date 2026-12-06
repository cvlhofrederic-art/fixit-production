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

/** Libellés et module de chaque entrée, par section ouverte, dans l'ordre du menu Rétro (V5SidebarArtisan). */
const ENTREES = {
  home: { fr: 'Tableau de bord', pt: 'Painel' },
  calendar: { fr: 'Agenda', pt: 'Agenda', module: 'calendar' },
  chantiers_v22: { fr: 'Chantiers', pt: 'Obras', module: 'chantiers' },
  motifs: { fr: 'Prestations', pt: 'Serviços', module: 'motifs' },
  horaires: { fr: 'Horaires', pt: 'Horários', module: 'horaires' },
  pipeline: { fr: 'Pipeline', pt: 'Pipeline', module: 'pipeline' },
  devis: { fr: 'Devis', pt: 'Orçamentos', module: 'devis' },
  marches: { fr: 'Bourse aux Marchés', pt: 'Bolsa de oportunidades', module: 'marches' },
  factures: { fr: 'Factures', pt: 'Faturas', module: 'factures' },
  rapports: { fr: 'Rapports', pt: 'Relatórios', module: 'rapports' },
  photos_chantier: { fr: 'Photos Chantier', pt: 'Fotos de obra', module: 'photos_chantier' },
  bibliotheque: { fr: 'Bibliothèque', pt: 'Biblioteca', module: 'bibliotheque' },
  messages: { fr: 'Messagerie', pt: 'Mensagens', module: 'messages' },
  clients: { fr: 'Base clients', pt: 'Clientes', module: 'clients' },
  stats: { fr: 'Statistiques', pt: 'Estatísticas', module: 'stats' },
  revenus: { fr: 'Revenus', pt: 'Receitas', module: 'revenus' },
  comptabilite: { fr: 'Comptabilité', pt: 'Contabilidade', module: 'comptabilite' },
  materiaux: { fr: 'Matériaux', pt: 'Materiais', module: 'materiaux' },
  [ID_MODULE_DICTIONNAIRE]: { fr: 'Dictionnaire matériaux', pt: 'Dicionário de materiais', module: ID_MODULE_DICTIONNAIRE },
  marketplace_btp: { fr: 'Marketplace BTP', pt: 'Marketplace da construção', module: 'marketplace_btp' },
  wallet: { fr: 'Conformité', pt: 'Conformidade', module: 'wallet' },
  portfolio: { fr: 'Portfolio', pt: 'Referências', module: 'portfolio' },
  parrainage: { fr: 'Parrainage', pt: 'Programa de recomendação', module: 'parrainage' },
  settings: { fr: 'Mon profil', pt: 'O meu perfil' },
  modules: { fr: 'Modules', pt: 'Módulos' },
  help: { fr: 'Aide', pt: 'Ajuda' },
} satisfies Record<string, Omit<EntreeMenuArtisan, 'id'>>

function rubriqueDuMenu(id: string, fr: string, pt: string, entrees: ReadonlyArray<keyof typeof ENTREES>): RubriqueMenuArtisan {
  return { id, fr, pt, entrees: entrees.map((entree): EntreeMenuArtisan => ({ id: entree, ...ENTREES[entree] })) }
}

/** Rubriques du menu artisan, dans l'ordre du menu Rétro (V5SidebarArtisan). */
export const RUBRIQUES_ARTISAN: ReadonlyArray<RubriqueMenuArtisan> = [
  rubriqueDuMenu('principal', 'Principal', 'Principal', ['home', 'calendar', 'chantiers_v22', 'motifs', 'horaires']),
  rubriqueDuMenu('commercial', 'Commercial', 'Comercial', ['pipeline', 'devis', 'marches']),
  rubriqueDuMenu('facturation', 'Facturation', 'Faturação', ['factures', 'rapports', 'photos_chantier', 'bibliotheque']),
  rubriqueDuMenu('communication', 'Communication', 'Comunicação', ['messages', 'clients']),
  rubriqueDuMenu('analyse', 'Analyse', 'Análise', ['stats', 'revenus', 'comptabilite', 'materiaux', ID_MODULE_DICTIONNAIRE, 'marketplace_btp']),
  rubriqueDuMenu('profil_pro', 'Profil Pro', 'Perfil Pro', ['wallet', 'portfolio', 'parrainage']),
  rubriqueDuMenu('compte', 'Compte', 'Conta', ['settings', 'modules', 'help']),
]
