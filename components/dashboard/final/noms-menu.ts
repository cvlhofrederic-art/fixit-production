/**
 * Noms français du menu dans le design final (maquette du 23/12/2026), là où ils diffèrent du menu actuel. Le portugais
 * est déjà celui de la maquette.
 *
 * Ces noms ne remplacent que ceux du menu et de la recherche rapide du design final : ceux de useModulesConfig servent
 * aussi aux autres designs, à l'écran Modules et aux agents IA, et ne bougent pas. L'ancien nom reste un mot de
 * recherche : qui l'a appris retrouve son module.
 */

import type { MenuNouveau } from '@/components/dashboard/nouveau/menu-nouveau'

const NOMS_FR: Readonly<Record<string, string>> = {
  revenus: 'Recettes',
  gantt: 'Planning Gantt',
  pointage: 'Pointage des heures',
  outillage: 'Outils et véhicules',
  estimation_materiaux: 'Estimation des matériaux',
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

const nomDeRubriqueFinal = (id: string, nom: string): string => {
  const rubrique = RUBRIQUES_FR[id]
  return rubrique && rubrique.defaut === nom ? rubrique.final : nom
}

/** Le menu et la liste de recherche, avec les noms du design final. */
export function nomsDuDesignFinal(menu: MenuNouveau, isPt: boolean): MenuNouveau {
  if (isPt) return menu
  const groupes = menu.groupes.map(groupe => ({
    ...groupe,
    nom: nomDeRubriqueFinal(groupe.id, groupe.nom),
    entrees: groupe.entrees.map(entree => ({ ...entree, libelle: NOMS_FR[entree.id] ?? entree.libelle })),
  }))
  // Une entrée de recherche porte le nom de sa rubrique, pas son identifiant : l'ancien nom retrouve le nouveau.
  const rubriques = new Map(menu.groupes.map((groupe, i) => [groupe.nom, groupes[i].nom]))
  const cherchables = menu.cherchables.map(entree => {
    const libelle = NOMS_FR[entree.id] ?? entree.libelle
    const rubrique = rubriques.get(entree.rubrique) ?? entree.rubrique
    const anciensNoms = [libelle === entree.libelle ? '' : entree.libelle, rubrique === entree.rubrique ? '' : entree.rubrique]
    return { ...entree, libelle, rubrique, description: [entree.description, ...anciensNoms].filter(Boolean).join(' ') }
  })
  return { groupes, cherchables }
}
