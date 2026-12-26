/**
 * Mots français du menu, de la recherche rapide et de la déconnexion dans le design final (maquette du 23/12/2026), là
 * où ils diffèrent du design actuel. Le portugais est déjà celui de la maquette.
 *
 * Les noms ne remplacent que ceux du menu et de la recherche rapide du design final : ceux de useModulesConfig servent
 * aussi aux autres designs, à l'écran Modules et aux agents IA, et ne bougent pas. L'ancien nom reste un mot de
 * recherche : qui l'a appris retrouve son module.
 */

import { nomRubriqueCompte } from '@/components/dashboard/menu-pro/menu-btp'
import type { ActionRapide, MenuNouveau } from '@/components/dashboard/nouveau/menu-nouveau'
import type { ModuleCherchable } from '@/lib/btp/recherche-modules'
import { POINT } from './commun/formats'

const NOMS_FR: Readonly<Record<string, string>> = {
  revenus: 'Recettes',
  gantt: 'Planning Gantt',
  pointage: 'Pointage des heures',
  outillage: 'Outils et véhicules',
  estimation_materiaux: 'Estimation des matériaux',
  dictionnaire_materiaux: 'Dictionnaire des matériaux',
  calendar: 'Agenda',
  meteo: 'Météo',
  photos_chantier: 'Photos de chantier',
  dpgf: "Appels d'offres / Métrés",
  marches: "Bourse d'opportunités",
  sous_traitance: 'Sous-traitance',
  sous_traitance_offres: 'Recruter des sous-traitants',
  rfq_btp: 'Devis fournisseurs',
  marketplace_btp: 'Marketplace du BTP',
  compta_btp: 'Comptabilité IA',
  rentabilite: 'Rentabilité',
  messages: 'Messages',
  clients: 'Clients',
  horaires: 'Horaires de chantier',
  portfolio: 'Références de chantier',
  parrainage: 'Programme de parrainage',
  espace_salarie: 'Mon espace',
}

/** Rubriques renommées, tant que l'utilisateur leur a laissé leur nom par défaut. */
const RUBRIQUES_FR: Readonly<Record<string, { defaut: string; final: string }>> = {
  'cat-pilotage': { defaut: 'Pilotage', final: 'Gestion' },
}

/** Nom d'un module dans le design final, à partir de celui que lui donne useModulesConfig dans la langue de l'écran. */
export const nomDeModuleFinal = (id: string, nom: string, isPt: boolean): string => (isPt ? nom : NOMS_FR[id] ?? nom)

/** Nom d'une rubrique du menu dans le design final, à partir du nom affiché dans la langue de l'écran. */
export const nomDeRubriqueFinal = (id: string, nom: string): string => {
  const rubrique = RUBRIQUES_FR[id]
  return rubrique?.defaut === nom ? rubrique.final : nom
}

/** Le menu et la liste de recherche, avec les noms du design final. */
export function nomsDuDesignFinal(menu: MenuNouveau, isPt: boolean): MenuNouveau {
  if (isPt) return menu
  const groupes = menu.groupes.map(groupe => ({
    ...groupe,
    nom: nomDeRubriqueFinal(groupe.id, groupe.nom),
    entrees: groupe.entrees.map(entree => ({ ...entree, libelle: nomDeModuleFinal(entree.id, entree.libelle, isPt) })),
  }))
  // Une entrée de recherche porte le nom de sa rubrique, pas son identifiant : l'ancien nom retrouve le nouveau.
  const rubriques = new Map(menu.groupes.map((groupe, i) => [groupe.nom, groupes[i].nom]))
  const cherchables = menu.cherchables.map(entree => {
    const libelle = nomDeModuleFinal(entree.id, entree.libelle, isPt)
    const rubrique = rubriques.get(entree.rubrique) ?? entree.rubrique
    const anciensNoms = [libelle === entree.libelle ? '' : entree.libelle, rubrique === entree.rubrique ? '' : entree.rubrique]
    return { ...entree, libelle, rubrique, description: [entree.description, ...anciensNoms].filter(Boolean).join(' ') }
  })
  return { groupes, cherchables }
}

/** Actions de la recherche rapide : « Pointer des heures », que l'ancien nom retrouve aussi. */
export function actionsDuDesignFinal(actions: ActionRapide[], isPt: boolean): ActionRapide[] {
  if (isPt) return actions
  return actions.map(action => (action.id === 'saisir_heures' ? { ...action, libelle: 'Pointer des heures', motsCles: action.libelle } : action))
}

/** Dernière ligne de la recherche rapide, comme dans la maquette : la fenêtre de déconnexion, pas un écran. */
export const ID_DECONNEXION = 'deconnexion'

export const ligneDeconnexion = (isPt: boolean): ModuleCherchable => ({
  id: ID_DECONNEXION, libelle: isPt ? 'Sair' : 'Déconnexion', rubrique: nomRubriqueCompte(isPt),
  description: isPt ? 'Terminar sessão' : 'Se déconnecter, quitter',
})

interface TextesCoquille { rechercher: string; echap: string; entree: string; sortir: string }

const TEXTES_PT: TextesCoquille = { rechercher: 'Pesquisar módulos e ações', echap: 'Esc', entree: 'Enter', sortir: 'Sair' }
const TEXTES_FR: TextesCoquille = { rechercher: 'Rechercher un module ou une action', echap: 'Échap', entree: 'Entrée', sortir: 'Se déconnecter' }
const TEXTES_FR_FINAL: TextesCoquille = { rechercher: 'Rechercher modules et actions', echap: 'Esc', entree: 'Enter', sortir: 'Déconnexion' }

/** Textes de la recherche rapide et de la fenêtre de déconnexion, dans chaque design. */
export function textesDeLaCoquille(isPt: boolean, designFinal: boolean): TextesCoquille {
  if (isPt) return TEXTES_PT
  return designFinal ? TEXTES_FR_FINAL : TEXTES_FR
}

/** Prénom et nom donnés à l'ouverture du compte (inscription ou invitation) ; '' s'ils manquent. */
export function nomDeLaPersonne(metadonnees: Readonly<Record<string, unknown>> | undefined): string {
  const nom = metadonnees?.full_name
  return typeof nom === 'string' ? nom.trim() : ''
}

/** Sous le nom de la société, dans la fenêtre du compte : la personne connectée et son rôle, ou le rôle seul. */
export function personneEtRole(personne: string, societe: string | undefined, role: string): string {
  return personne && personne !== societe?.trim() ? `${personne}${POINT}${role}` : role
}
