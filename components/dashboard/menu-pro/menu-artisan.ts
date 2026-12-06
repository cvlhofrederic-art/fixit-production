/**
 * Menu latéral du tableau de bord d'un artisan (orgRole 'artisan') : ses rubriques et ses entrées, sans React ni rendu.
 *
 * Le menu du nouveau design (nouveau/MenuNouveau) le lit, et la page Modules de l'artisan (ModulesArtisan) en tire ses
 * interrupteurs : un par entrée liée à un module, sous la rubrique et le libellé du menu. Le menu « Rétro »
 * (V5SidebarArtisan) garde son propre rendu ; des tests vérifient que tous montrent les mêmes rubriques et les mêmes
 * entrées, avec les mêmes conditions (module activé dans « Modules », dictionnaire selon la langue) :
 * tests/components/design-nouveau-menu.test.tsx et tests/pro-dashboard/menu-artisan-interrupteurs-modules.test.tsx.
 */

import { ID_MODULE_DICTIONNAIRE, dictionnaireDisponible } from '@/lib/dictionnaire-materiaux/disponibilite'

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

/**
 * « Modules » dans la recherche rapide de l'artisan : sa page allume et éteint les modules de son menu, figé
 * (ModulesArtisan.tsx). Le bloc Compte de la société BTP, lui, réorganise aussi le menu.
 */
export const DESCRIPTION_MODULES_ARTISAN = { fr: 'Activer ou désactiver les modules du menu', pt: 'Ativar ou desativar os módulos do menu' } as const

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

export interface RubriqueArtisanVisible {
  id: string
  nom: string
  /** module : celui de « Modules » qui commande l'entrée ; son identifiant peut différer de l'écran (chantiers_v22). */
  entrees: Array<{ id: string; libelle: string; module?: string }>
}

/**
 * Rubriques réellement affichées pour cet artisan : une entrée liée à un module éteint dans « Modules » disparaît,
 * le dictionnaire des matériaux n'existe que dans les langues dont le pays en a un (comme côté BTP), et une rubrique
 * sans entrée n'est pas montrée.
 */
export function rubriquesArtisanVisibles(isPt: boolean, isModuleEnabled: (module: string) => boolean): RubriqueArtisanVisible[] {
  const dictionnaire = dictionnaireDisponible(isPt ? 'PT' : 'FR')
  return RUBRIQUES_ARTISAN
    .map(rubrique => ({
      id: rubrique.id,
      nom: isPt ? rubrique.pt : rubrique.fr,
      entrees: rubrique.entrees
        .filter(entree => (entree.id !== ID_MODULE_DICTIONNAIRE || dictionnaire) && (!entree.module || isModuleEnabled(entree.module)))
        .map(entree => ({ id: entree.id, libelle: isPt ? entree.pt : entree.fr, module: entree.module })),
    }))
    .filter(rubrique => rubrique.entrees.length > 0)
}

/** Vrai si l'entrée du menu artisan correspond à la section ouverte (la messagerie couvre aussi « comm_pro »). */
export function entreeArtisanActive(id: string, activePage: string): boolean {
  if (id === 'messages') return activePage === 'messages' || activePage === 'comm_pro'
  return activePage === id
}
