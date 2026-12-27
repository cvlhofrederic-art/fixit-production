import { deriveCoherenceAlerts, type Trade } from '@/lib/btp/estimation-materiaux'
import { traduireAvertissement } from '@/lib/btp/phrases-estimation'
import type { EstimationResult, MaterialNeed, Recipe } from '@/lib/estimation-materiaux'
import { dimensionsEcrites } from './dimensions'
import { dire, NOM_DE_L_ECRAN, PHASES, quantite, uniteEcrite, type Phase } from './textes'

export interface LigneDeMateriau {
  cle: string
  besoin: MaterialNeed
  /** Corps d'état du premier ouvrage qui le demande : il donne sa couleur à la ligne. */
  metier?: Trade
  /** Ouvrages qui le demandent. */
  ouvrages: string[]
}

export interface PhaseDuCalcul {
  phase: Phase
  /** Place de la phase dans un chantier, la même quand une autre est vide. */
  rang: number
  lignes: LigneDeMateriau[]
}

export interface OuvrageCalcule {
  cle: string
  metier?: Trade
  nom: string
  dimensions: string
  /** Matériaux à commander, sans ceux en option. Un matériau commun à deux ouvrages compte dans chacun. */
  materiaux: number
}

export interface CalculLu {
  phases: PhaseDuCalcul[]
  ouvrages: OuvrageCalcule[]
  /** Matériaux à commander, sans ceux en option, un matériau commun ne comptant qu'une fois. */
  aCommander: number
  options: number
  conditionnements: number
  pertesMoyennes: number
  /** Les matériaux à commander, chacun dans le corps d'état du premier ouvrage qui le demande. */
  parMetier: { metier: Trade; materiaux: number }[]
}

export type Recettes = ReadonlyMap<string, Recipe>

/** Un ouvrage au même nom que d'autres se reconnaît à son étiquette. */
export const nomDeLOuvrage = (nom: string, etiquette?: string): string => (etiquette ? `${nom} · ${etiquette}` : nom)

/** Matériaux à commander d'un ouvrage, connus avant tout calcul : les quantités seules en dépendent. */
export const materiauxDe = (recette: Recipe | undefined): number => recette?.materials.filter(({ optional }) => !optional).length ?? 0

const memeMateriau = (a: MaterialNeed) => (b: MaterialNeed): boolean =>
  a.id === b.id && a.unit === b.unit && a.phase === b.phase && a.optional === b.optional

/** Le résultat du serveur tel que l'écran le montre. */
export function lireLeCalcul({ aggregated, items }: EstimationResult, recettes: Recettes, isPt: boolean): CalculLu {
  const lignes = aggregated.map((besoin): LigneDeMateriau => {
    const demandeurs = items.filter(({ materials }) => materials.some(memeMateriau(besoin)))
    return {
      cle: [besoin.id, besoin.unit, besoin.phase, besoin.optional].join('|'), besoin,
      metier: demandeurs[0] && recettes.get(demandeurs[0].recipeId)?.trade,
      ouvrages: [...new Set(demandeurs.map(({ recipeName, label }) => nomDeLOuvrage(recipeName, label)))],
    }
  })
  const requis = lignes.filter(({ besoin }) => !besoin.optional)
  const phases = (Object.keys(PHASES) as Phase[])
    .map((phase, i) => ({ phase, rang: i + 1, lignes: lignes.filter(({ besoin }) => (besoin.optional ? 'options' : besoin.phase) === phase) }))
    .filter((p) => p.lignes.length > 0)
  return {
    phases,
    ouvrages: items.map(({ recipeId, recipeName, label, geometry, materials }, i) => ({
      cle: `${recipeId}:${i}`, metier: recettes.get(recipeId)?.trade, nom: nomDeLOuvrage(recipeName, label),
      dimensions: dimensionsEcrites(recettes.get(recipeId), geometry, isPt), materiaux: materials.filter(({ optional }) => !optional).length,
    })).sort((a, b) => b.materiaux - a.materiaux),
    aCommander: requis.length,
    options: lignes.length - requis.length,
    conditionnements: somme(requis.map(({ besoin }) => besoin.packagingRecommendation?.unitsToOrder ?? 0)),
    pertesMoyennes: requis.length > 0 ? somme(requis.map(({ besoin }) => besoin.wasteBreakdown.totalPercent)) / requis.length : 0,
    parMetier: compterParMetier(requis),
  }
}

const somme = (valeurs: readonly number[]): number => valeurs.reduce((total, valeur) => total + valeur, 0)

function compterParMetier(lignes: readonly LigneDeMateriau[]): CalculLu['parMetier'] {
  const comptes = new Map<Trade, number>()
  for (const { metier } of lignes) if (metier) comptes.set(metier, (comptes.get(metier) ?? 0) + 1)
  return [...comptes].map(([metier, materiaux]) => ({ metier, materiaux })).sort((a, b) => b.materiaux - a.materiaux)
}

/** « 25,20 m² » ; rien quand le moteur n'a pas pu compter ce matériau, faute d'une dimension. */
export const quantiteEcrite = ({ quantityWithWaste, unit }: MaterialNeed, isPt: boolean): string | undefined =>
  (quantityWithWaste > 0 ? `${quantite(quantityWithWaste)} ${uniteEcrite(unit, isPt)}` : undefined)

/** « 4 × palette 64 u ». */
export const emballageEcrit = ({ packagingRecommendation: emballage }: MaterialNeed): string | undefined =>
  (emballage && emballage.unitsToOrder > 0 ? `${emballage.unitsToOrder} × ${emballage.packagingLabel}` : undefined)

export interface GroupeDAlertes {
  titre: string
  phrases: string[]
}

/** Ce que le calcul signale : ouvrages complémentaires oubliés, dimensions inhabituelles, ouvrages non calculés. */
export function alertesDuCalcul(resultat: EstimationResult, isPt: boolean): GroupeDAlertes[] {
  const groupes: GroupeDAlertes[] = [
    { titre: isPt ? 'Trabalhos complementares em falta' : 'Ouvrages complémentaires manquants', phrases: deriveCoherenceAlerts(resultat, isPt) },
    {
      titre: isPt ? 'Avisos de cálculo' : 'Avertissements de calcul',
      phrases: resultat.items.flatMap(({ recipeName, label, warnings }) => warnings.map((texte) => `${nomDeLOuvrage(recipeName, label)}${isPt ? ': ' : ' : '}${traduireAvertissement(texte, isPt)}`)),
    },
    { titre: isPt ? 'Avisos gerais' : 'Avertissements généraux', phrases: resultat.warnings.map((texte) => traduireAvertissement(texte, isPt)) },
  ]
  return groupes.map(({ titre, phrases }) => ({ titre, phrases: [...new Set(phrases)] })).filter(({ phrases }) => phrases.length > 0)
}

/** La liste à coller dans un message ou un document, dans la langue de l'écran. */
export function listeACopier({ phases }: CalculLu, projet: string, isPt: boolean): string {
  const lignes = phases.flatMap(({ phase, lignes: materiaux }) => ['', dire(PHASES[phase], isPt).toUpperCase(), ...materiaux.map(({ besoin }) => ligneACopier(besoin, isPt))])
  return [projet.trim() || dire(NOM_DE_L_ECRAN, isPt), ...lignes].join('\n')
}

function ligneACopier(besoin: MaterialNeed, isPt: boolean): string {
  const parties = [`- ${besoin.name}${isPt ? ': ' : ' : '}`, quantiteEcrite(besoin, isPt) ?? (isPt ? 'quantidade por calcular' : 'quantité à calculer')]
  const emballage = emballageEcrit(besoin)
  if (emballage) parties.push(` (${emballage})`)
  if (besoin.optional && besoin.condition) parties.push(`, ${besoin.condition}`)
  return parties.join('')
}
