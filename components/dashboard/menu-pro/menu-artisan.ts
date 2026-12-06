/**
 * Menu latéral du tableau de bord d'un artisan (orgRole 'artisan') : ses rubriques et ses entrées, sans React ni rendu.
 *
 * Le menu du nouveau design (nouveau/MenuNouveau) le lit. Le menu « Rétro » (V5SidebarArtisan) garde son propre rendu,
 * inchangé ; un test (tests/components/design-nouveau-menu.test.tsx) vérifie que les deux ouvrent exactement les mêmes
 * écrans, avec les mêmes conditions (module activé dans « Modules », dictionnaire selon la langue).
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

/** Rubriques du menu artisan, dans l'ordre du menu Rétro (V5SidebarArtisan). */
export const RUBRIQUES_ARTISAN: ReadonlyArray<RubriqueMenuArtisan> = [
  {
    id: 'principal', fr: 'Principal', pt: 'Principal', entrees: [
      { id: 'home', fr: 'Tableau de bord', pt: 'Painel' },
      { id: 'calendar', fr: 'Agenda', pt: 'Agenda' },
      { id: 'chantiers_v22', fr: 'Chantiers', pt: 'Obras' },
      { id: 'motifs', fr: 'Prestations', pt: 'Serviços' },
      { id: 'horaires', fr: 'Horaires', pt: 'Horários' },
    ],
  },
  {
    id: 'commercial', fr: 'Commercial', pt: 'Comercial', entrees: [
      { id: 'pipeline', fr: 'Pipeline', pt: 'Pipeline' },
      { id: 'devis', fr: 'Devis', pt: 'Orçamentos', module: 'devis' },
      { id: 'marches', fr: 'Bourse aux Marchés', pt: 'Bolsa de oportunidades', module: 'marches' },
    ],
  },
  {
    id: 'facturation', fr: 'Facturation', pt: 'Faturação', entrees: [
      { id: 'factures', fr: 'Factures', pt: 'Faturas', module: 'factures' },
      { id: 'rapports', fr: 'Rapports', pt: 'Relatórios', module: 'rapports' },
      { id: 'photos_chantier', fr: 'Photos Chantier', pt: 'Fotos de obra' },
      { id: 'bibliotheque', fr: 'Bibliothèque', pt: 'Biblioteca' },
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

export interface RubriqueArtisanVisible {
  id: string
  nom: string
  entrees: Array<{ id: string; libelle: string }>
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
        .map(entree => ({ id: entree.id, libelle: isPt ? entree.pt : entree.fr })),
    }))
    .filter(rubrique => rubrique.entrees.length > 0)
}

/** Vrai si l'entrée du menu artisan correspond à la section ouverte (la messagerie couvre aussi « comm_pro »). */
export function entreeArtisanActive(id: string, activePage: string): boolean {
  if (id === 'messages') return activePage === 'messages' || activePage === 'comm_pro'
  return activePage === id
}
