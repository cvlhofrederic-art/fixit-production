/**
 * Ce que montrent le menu latéral et la recherche rapide (Ctrl K) du nouveau design, sans React ni rendu.
 *
 * Société BTP : les rubriques, les droits, les agents IA et le bloc « Compte » viennent de menu-pro/menu-btp, la même
 * source que le menu Rétro (V5Sidebar). Artisan : menu-pro/menu-artisan, aligné sur le menu Rétro (V5SidebarArtisan).
 * Un compte voit donc exactement les mêmes entrées dans les deux designs.
 */

import type { ModCategory } from '@/hooks/useModuleCategories'
import type { ModuleCherchable } from '@/lib/btp/recherche-modules'
import {
  agentsDuMenu, badgeDuModule, libelleModuleCompte, moduleActif, modulesCherchables, modulesCompteVisibles, MODULES_COMPTE,
  MOTS_CLES, nomRubriqueAgents, nomRubriqueCompte, rubriquesVisibles, sectionDuModule,
} from '@/components/dashboard/menu-pro/menu-btp'
import { DESCRIPTION_MODULES_ARTISAN, entreeArtisanActive, rubriquesArtisanVisibles } from '@/components/dashboard/menu-pro/menu-artisan'

export type RoleMenu = 'pro_societe' | 'artisan'

export interface EntreeMenuNouveau {
  /** Identifiant du module (clé de l'icône et de l'état actif). */
  id: string
  /** Section ouverte au clic (motifs → prestations côté BTP). */
  section: string
  libelle: string
  /** Pastille de nombre (réservations en attente, messages non lus, nouveaux documents). */
  badge?: number
  /** La pastille compte de nouveaux documents (Mon espace salarié), pas des éléments en attente. */
  badgeDocuments?: boolean
  /** Point jaune « en service » (Fixy). */
  pastille?: boolean
}

export interface GroupeMenuNouveau {
  id: string
  nom: string
  entrees: EntreeMenuNouveau[]
  /** Groupe « Compte » : séparé des autres par un filet, toujours en bas. */
  compte?: boolean
}

export interface ContexteMenuNouveau {
  orgRole: RoleMenu
  isPt: boolean
  isModuleEnabled: (module: string) => boolean
  /** Réservations en attente (pastille de l'agenda et de la messagerie). */
  enAttente: number
  /** Messages non lus. */
  nonLus: number
  // ── Société BTP ──
  isProGerant?: boolean
  proCanAccess?: (module: string) => boolean
  categories?: ReadonlyArray<ModCategory>
  salarieDeTerrain?: boolean
  espaceSalarie?: boolean
  nouveauxDocuments?: number
  /** Liste des modules (useModulesConfig) : la recherche y lit la description de chacun. */
  definitionsModules?: ReadonlyArray<{ id: string; description: string }>
}

export interface MenuNouveau {
  groupes: GroupeMenuNouveau[]
  /** Ce que la recherche rapide parcourt, dans l'ordre du menu, sans doublon. */
  cherchables: ModuleCherchable[]
}

const ID_GROUPE_COMPTE = 'compte'

function menuSociete(ctx: ContexteMenuNouveau): MenuNouveau {
  const { isPt, enAttente, nonLus } = ctx
  const salarieDeTerrain = !!ctx.salarieDeTerrain
  const agents = agentsDuMenu(isPt, salarieDeTerrain)
  const rubriques = rubriquesVisibles(ctx.categories, {
    isPt,
    isProGerant: !!ctx.isProGerant,
    // Sans matrice des droits chargée, rien de ce qu'elle garde n'est ouvert (même règle que le menu Rétro).
    proCanAccess: ctx.proCanAccess ?? (() => false),
    isModuleEnabled: ctx.isModuleEnabled,
    salarieDeTerrain,
  })
  const modulesCompte = modulesCompteVisibles(salarieDeTerrain, !!ctx.espaceSalarie)

  const groupes: GroupeMenuNouveau[] = []
  if (agents.length > 0) {
    groupes.push({
      id: 'agents',
      nom: nomRubriqueAgents(isPt),
      entrees: agents.map(agent => ({ id: agent.id, section: agent.id, libelle: agent.libelle, pastille: agent.pastille })),
    })
  }
  for (const rubrique of rubriques) {
    groupes.push({
      id: rubrique.id,
      nom: rubrique.nom,
      entrees: rubrique.modules.map(mod => ({
        id: mod.id, section: sectionDuModule(mod.id), libelle: mod.name, badge: badgeDuModule(mod.id, enAttente, nonLus),
      })),
    })
  }
  groupes.push({
    id: ID_GROUPE_COMPTE,
    nom: nomRubriqueCompte(isPt),
    compte: true,
    entrees: modulesCompte.map(mod => ({
      id: mod.id,
      section: mod.id,
      libelle: libelleModuleCompte(mod, isPt),
      badge: mod.id === 'espace_salarie' ? (ctx.nouveauxDocuments || undefined) : undefined,
      badgeDocuments: mod.id === 'espace_salarie' || undefined,
    })),
  })
  const cherchables = modulesCherchables({ isPt, agents, rubriques, modulesCompte, definitionsModules: ctx.definitionsModules })
  return { groupes, cherchables }
}

function menuArtisan(ctx: ContexteMenuNouveau): MenuNouveau {
  const { isPt, enAttente, nonLus } = ctx
  const rubriques = rubriquesArtisanVisibles(isPt, ctx.isModuleEnabled)
  const groupes: GroupeMenuNouveau[] = rubriques.map(rubrique => ({
    id: rubrique.id,
    nom: rubrique.nom,
    compte: rubrique.id === ID_GROUPE_COMPTE,
    entrees: rubrique.entrees.map(entree => ({
      id: entree.id, section: entree.id, libelle: entree.libelle, badge: badgeDuModule(entree.id, enAttente, nonLus),
    })),
  }))
  // Descriptions et mots-clés sont rangés par module : « Chantiers » (écran chantiers_v22) prend ceux du module chantiers.
  // Mon profil et Aide, absents de la liste des modules, prennent la description du bloc Compte de la société BTP ;
  // Modules, celle de la page de l'artisan, qui ne réorganise pas son menu.
  const descriptions = new Map((ctx.definitionsModules ?? []).map(def => [def.id, def.description]))
  const descriptionsCompte = new Map(MODULES_COMPTE.map(mod => [mod.id, isPt ? mod.descriptionPt : mod.descriptionFr]))
  descriptionsCompte.set('modules', isPt ? DESCRIPTION_MODULES_ARTISAN.pt : DESCRIPTION_MODULES_ARTISAN.fr)
  const cherchables = rubriques.flatMap(rubrique => rubrique.entrees.map(entree => {
    const cle = entree.module ?? entree.id
    const motsCles = isPt ? MOTS_CLES[cle]?.pt : MOTS_CLES[cle]?.fr
    const description = descriptions.get(cle) ?? descriptionsCompte.get(cle) ?? ''
    return { id: entree.id, libelle: entree.libelle, rubrique: rubrique.nom, description: `${description} ${motsCles ?? ''}` }
  }))
  return { groupes, cherchables }
}

/** Groupes du menu et liste de recherche du nouveau design, pour une société BTP ou un artisan. */
export function menuDuNouveauDesign(ctx: ContexteMenuNouveau): MenuNouveau {
  return ctx.orgRole === 'pro_societe' ? menuSociete(ctx) : menuArtisan(ctx)
}

/** Vrai si l'entrée du menu correspond à la section ouverte. */
export function entreeActive(orgRole: RoleMenu, id: string, activePage: string): boolean {
  return orgRole === 'pro_societe' ? moduleActif(id, activePage) : entreeArtisanActive(id, activePage)
}

/** Groupe qui contient la section ouverte (rouvert s'il était replié), ou null. */
export function groupeDeLaSection(groupes: ReadonlyArray<GroupeMenuNouveau>, orgRole: RoleMenu, activePage: string): string | null {
  const groupe = groupes.find(g => g.entrees.some(entree => entreeActive(orgRole, entree.id, activePage)))
  return groupe?.id ?? null
}

// ── Actions rapides de la recherche (Ctrl K) ───────────────────────────────────────────────────────────────

export type IdActionRapide =
  | 'nouveau_devis' | 'nouveau_chantier' | 'nouvelle_facture' | 'nouvelle_equipe' | 'saisir_heures' | 'nouveau_rdv'

/** Formulaire qu'une action rapide demande à l'écran de la société BTP d'ouvrir (page.tsx le transmet à l'écran). */
export type CreationDemandee = 'chantier' | 'equipe' | 'heures'

export interface ActionRapide {
  id: IdActionRapide
  libelle: string
  /** Module qui doit être au menu (et, pour un salarié, ouvert en écriture) pour proposer l'action. */
  module: string
  /** Autres mots qui la retrouvent dans la recherche. */
  motsCles?: string
}

interface DefinitionActionRapide {
  id: IdActionRapide
  module: string
  fr: string
  pt: string
  /** Action de la société BTP seulement (ses écrans Obras, Equipas et Registo de horas). */
  societe?: true
}

/** Dans l'ordre de la maquette (Novo orçamento, Nova obra, Nova fatura, Nova equipa, Registar horas), puis l'agenda. */
const ACTIONS_RAPIDES: ReadonlyArray<DefinitionActionRapide> = [
  { id: 'nouveau_devis', module: 'devis', fr: 'Nouveau devis', pt: 'Novo orçamento' },
  { id: 'nouveau_chantier', module: 'chantiers', fr: 'Nouveau chantier', pt: 'Nova obra', societe: true },
  { id: 'nouvelle_facture', module: 'factures', fr: 'Nouvelle facture', pt: 'Nova fatura' },
  { id: 'nouvelle_equipe', module: 'equipes', fr: 'Nouvelle équipe', pt: 'Nova equipa', societe: true },
  { id: 'saisir_heures', module: 'pointage', fr: 'Saisir des heures', pt: 'Registar horas', societe: true },
  { id: 'nouveau_rdv', module: 'calendar', fr: 'Nouveau rendez-vous', pt: 'Nova marcação' },
]

/**
 * Actions proposées par la recherche rapide : seulement celles dont le module est au menu de ce compte et qu'il peut
 * modifier (peutModifier : toujours vrai pour un artisan ou un gérant, selon la matrice des droits pour un salarié).
 * Celles de la société BTP ne sont jamais proposées à un artisan (règle n° 1 : ses écrans sont autres).
 */
export function actionsRapides(
  orgRole: RoleMenu,
  isPt: boolean,
  groupes: ReadonlyArray<GroupeMenuNouveau>,
  peutModifier: (module: string) => boolean,
): ActionRapide[] {
  const auMenu = new Set(groupes.flatMap(groupe => groupe.entrees.map(entree => entree.id)))
  return ACTIONS_RAPIDES
    .filter(action => (!action.societe || orgRole === 'pro_societe') && auMenu.has(action.module) && peutModifier(action.module))
    .map(action => ({ id: action.id, module: action.module, libelle: isPt ? action.pt : action.fr }))
}
