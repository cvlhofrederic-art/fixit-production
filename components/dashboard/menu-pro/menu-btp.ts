/**
 * Menu latéral du tableau de bord d'une société BTP (pro_societe) : ce qu'il montre, sans React ni rendu.
 *
 * Source unique des deux designs (06/12/2026) : le menu « Rétro » (V5Sidebar) et le menu du nouveau design
 * (nouveau/MenuNouveau) lisent ici les mêmes rubriques, les mêmes droits, les mêmes agents IA, le même bloc « Compte »
 * et la même liste de recherche ; un compte voit donc exactement les mêmes entrées dans l'un et dans l'autre.
 */

import { nomDeRubrique, type CatMod, type ModCategory } from '@/hooks/useModuleCategories'
import type { ModuleCherchable } from '@/lib/btp/recherche-modules'
import { ALL_PRO_MODULES } from '@/lib/permissions'
import { AGENTS_BTP, sectionDeLAgent } from '@/lib/btp/agents/agents'
import { ICONES_AGENTS_BTP, MOTS_CLES_AGENTS_BTP, RUBRIQUE_AGENTS_IA, TEXTES_AGENTS_BTP } from '@/components/dashboard/btp/agents-ia/agents-btp.messages'

export interface ModuleCompte {
  id: string
  icon: string
  fr: string
  pt: string
  descriptionFr: string
  descriptionPt: string
}

/** Entrées du bloc « Compte » fermées au salarié de terrain. */
export const COMPTE_FERME_AU_TERRAIN: ReadonlySet<string> = new Set(['modules'])

/** Bloc « Compte » (toujours en bas du menu). */
export const MODULES_COMPTE: ReadonlyArray<ModuleCompte> = [
  { id: 'espace_salarie', icon: '🗂️', fr: 'Mon espace salarié', pt: 'A minha área', descriptionFr: 'Fiches de paie, contrat de travail, heures et droits', descriptionPt: 'Recibos de vencimento, contrato de trabalho, horas e direitos' },
  { id: 'settings', icon: '⚙️', fr: 'Mon profil', pt: 'O meu perfil', descriptionFr: 'Paramètres du compte', descriptionPt: 'Definições da conta' },
  { id: 'modules', icon: '🧩', fr: 'Modules', pt: 'Módulos', descriptionFr: 'Activer, désactiver et réorganiser le menu', descriptionPt: 'Ativar, desativar e reorganizar o menu' },
  { id: 'help', icon: '❓', fr: 'Aide', pt: 'Ajuda', descriptionFr: 'Questions fréquentes (FAQ) et support', descriptionPt: 'Perguntas frequentes (FAQ) e suporte' },
]

/** Mots que l'on tape pour un module dont ni le nom ni la description ne les contiennent (lus avec la description). */
export const MOTS_CLES: Readonly<Record<string, { fr: string; pt: string }>> = {
  home: { fr: 'accueil', pt: 'início' },
  dictionnaire_materiaux: { fr: 'silicone mastic spatule produits fournitures quoi utiliser', pt: 'silicone mástique espátula produtos que usar lista de compras' },
  // Anciens noms portugais des modules renommés le 17/11/2026 : ceux qui les ont appris les retrouvent encore.
  motifs: { fr: '', pt: 'prestações' },
  pointage: { fr: '', pt: 'marcação de horas ponto' },
  outillage: { fr: 'outils matériel machines camion camionnette voiture inventaire vendredi', pt: 'ferramentas máquinas carrinha carro veículos inventário sexta-feira' },
  seguros: { fr: 'assurance police assureur échéance renouvellement voiture véhicule camionnette entreprise responsabilité civile accidents du travail', pt: 'seguro apólice seguradora mediador vencimento renovação carro carrinha viatura empresa responsabilidade civil acidentes de trabalho' },
  contas: { fr: 'ticket péage note de frais reçu justificatif dépense achat carburant essence gasoil repas parking photo remboursement', pt: 'talão portagem via verde recibo comprovativo despesa compra combustível gasolina gasóleo refeição estacionamento fotografia reembolso' },
  situations: { fr: '', pt: 'situações de obra' },
  garanties: { fr: '', pt: 'retenções de garantia' },
  marches: { fr: '', pt: 'bolsa de mercados' },
  parrainage: { fr: '', pt: 'apadrinhamento indicar um amigo' },
}

/**
 * Modules réellement gouvernés par la matrice des droits : une entrée de menu sans module de permission (Portail
 * client, par exemple) n'est fermée à personne, faute de pouvoir être accordée à quiconque.
 */
export const MODULES_GARDES: ReadonlySet<string> = new Set<string>(ALL_PRO_MODULES)

/** Adresse de section d'un module dont la clé de menu diffère (motifs → prestations). */
export const ROUTE_ALIAS: Readonly<Record<string, string>> = { motifs: 'prestations' }

/** Section ouverte par une entrée du menu. */
export const sectionDuModule = (id: string): string => ROUTE_ALIAS[id] ?? id

export interface DroitsMenuBtp {
  isPt: boolean
  isProGerant: boolean
  proCanAccess: (module: string) => boolean
  isModuleEnabled: (module: string) => boolean
  /**
   * Salarié de terrain (ouvrier, chef de chantier, conducteur de travaux) : son menu ne montre que ce que la matrice
   * des droits lui ouvre (pointage, chantiers, météo par défaut), plus « Mon profil » et « Aide ». Ni les entrées
   * hors matrice (Portail client…), ni « Modules », où il pouvait éteindre son propre pointage.
   */
  salarieDeTerrain: boolean
}

export interface RubriqueBtp {
  id: string
  nom: string
  modules: CatMod[]
}

/**
 * Rubriques réellement affichées : la même liste sert au rendu du menu et à la recherche, qui ne peut donc rien
 * montrer que le menu ne montre pas. La rubrique « Compte » est rendue par le bloc fixe du bas.
 */
export function rubriquesVisibles(categories: ReadonlyArray<ModCategory> | undefined, droits: DroitsMenuBtp): RubriqueBtp[] {
  if (!categories || categories.length === 0) return []
  const { isPt, isProGerant, proCanAccess, isModuleEnabled, salarieDeTerrain } = droits
  return categories
    .filter(cat => cat.id !== 'cat-compte')
    .map(cat => ({
      id: cat.id,
      nom: nomDeRubrique(cat, isPt),
      // Le rôle d'équipe filtre le menu (24/11/2026) : sans ce filtre, un ouvrier voyait tout le catalogue, Devis et
      // Factures comprises. Un salarié de terrain voit exactement ce que la matrice lui accorde (25/11/2026) : une
      // entrée hors matrice lui reste fermée, et un module accordé reste au menu même s'il l'a éteint lui-même dans
      // « Modules » avant que cet écran lui soit retiré — il n'aurait plus aucun moyen de le rallumer, et le gérant
      // non plus (le réglage est rangé sous la clé du salarié).
      modules: cat.modules.filter(m => (salarieDeTerrain
        ? proCanAccess(m.id)
        : m.on && isModuleEnabled(m.id) && (isProGerant || !MODULES_GARDES.has(m.id) || proCanAccess(m.id)))),
    }))
    .filter(rubrique => rubrique.modules.length > 0)
}

/** Entrées du bloc « Compte » visibles pour ce compte. */
export function modulesCompteVisibles(salarieDeTerrain: boolean, espaceSalarie: boolean): ModuleCompte[] {
  return MODULES_COMPTE.filter(mod => (mod.id === 'espace_salarie' ? espaceSalarie : !(salarieDeTerrain && COMPTE_FERME_AU_TERRAIN.has(mod.id))))
}

export interface AgentMenu {
  id: string
  icon: string
  libelle: string
  description: string
  /** Pastille d'état « en service » (Fixy). */
  pastille: boolean
}

/**
 * Rubrique « Agents IA » (en tête du menu, comme dans le syndic v54) : Fixy, Max Expert, Léa, Alfredo, Tempo.
 * Fermée au salarié de terrain, comme la bulle Fixy : ces agents lisent les chantiers, les équipes et les heures.
 */
export function agentsDuMenu(isPt: boolean, salarieDeTerrain: boolean): AgentMenu[] {
  if (salarieDeTerrain) return []
  const langue = isPt ? 'pt' : 'fr'
  return AGENTS_BTP.map(agent => ({
    id: sectionDeLAgent(agent),
    icon: ICONES_AGENTS_BTP[agent],
    libelle: TEXTES_AGENTS_BTP[langue][agent].name,
    description: `${TEXTES_AGENTS_BTP[langue][agent].title} ${MOTS_CLES_AGENTS_BTP[langue][agent]}`,
    pastille: agent === 'fixy',
  }))
}

/** Nom de la rubrique « Agents IA » dans la langue de l'écran. */
export const nomRubriqueAgents = (isPt: boolean): string => RUBRIQUE_AGENTS_IA[isPt ? 'pt' : 'fr']

/** Nom de la rubrique « Compte » dans la langue de l'écran. */
export const nomRubriqueCompte = (isPt: boolean): string => (isPt ? 'Conta' : 'Compte')

/** Libellé d'une entrée du bloc « Compte ». */
export const libelleModuleCompte = (mod: ModuleCompte, isPt: boolean): string => (isPt ? mod.pt : mod.fr)

/**
 * Ce que la recherche de modules parcourt, dans l'ordre du menu : agents IA, rubriques, bloc « Compte ». Un module
 * présent deux fois dans le menu (rubrique « Compte » supprimée dans Modules) ne compte qu'une fois.
 */
export function modulesCherchables(params: {
  isPt: boolean
  agents: ReadonlyArray<AgentMenu>
  rubriques: ReadonlyArray<RubriqueBtp>
  modulesCompte: ReadonlyArray<ModuleCompte>
  /** Liste des modules (useModulesConfig) : la recherche y lit la description de chacun, en dernier recours. */
  definitionsModules?: ReadonlyArray<{ id: string; description: string }>
}): ModuleCherchable[] {
  const { isPt, agents, rubriques, modulesCompte, definitionsModules } = params
  const descriptions = new Map((definitionsModules ?? []).map(def => [def.id, def.description]))
  const vus = new Set<string>()
  const cherchables: ModuleCherchable[] = []
  const ajouter = (entree: ModuleCherchable) => {
    if (vus.has(entree.id)) return
    vus.add(entree.id)
    cherchables.push(entree)
  }
  const rubriqueAgents = nomRubriqueAgents(isPt)
  for (const agent of agents) {
    ajouter({ id: agent.id, libelle: agent.libelle, rubrique: rubriqueAgents, description: agent.description })
  }
  for (const rubrique of rubriques) {
    for (const mod of rubrique.modules) {
      const motsCles = isPt ? MOTS_CLES[mod.id]?.pt : MOTS_CLES[mod.id]?.fr
      ajouter({ id: mod.id, libelle: mod.name, rubrique: rubrique.nom, description: `${descriptions.get(mod.id) ?? ''} ${motsCles ?? ''}` })
    }
  }
  const rubriqueCompte = nomRubriqueCompte(isPt)
  for (const mod of modulesCompte) {
    ajouter({ id: mod.id, libelle: libelleModuleCompte(mod, isPt), rubrique: rubriqueCompte, description: isPt ? mod.descriptionPt : mod.descriptionFr })
  }
  return cherchables
}

/** Pastille de nombre d'une entrée (réservations en attente, messages non lus). */
export function badgeDuModule(id: string, enAttente: number, nonLus: number): number | undefined {
  if (id === 'calendar') return enAttente || undefined
  if (id === 'messages') return (nonLus + enAttente) || undefined
  return undefined
}

/** Vrai si l'entrée de menu correspond à la section ouverte. */
export function moduleActif(id: string, activePage: string): boolean {
  if (id === 'motifs') return activePage === 'prestations' || activePage === 'motifs' || activePage === 'bibliotheque'
  if (id === 'messages') return activePage === 'messages' || activePage === 'comm_pro'
  return activePage === sectionDuModule(id)
}
