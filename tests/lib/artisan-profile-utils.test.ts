/** Montants de la fiche publique (lib/artisan-profile-utils.ts), relevés du 22/12/2026. */
import { describe, expect, it } from 'vitest'
import {
  estimationDemande, getSmartPrice, hauteursProposees, parseServiceTag, prestationDeHauteur, prixCatalogue, prixDuMotif, uniteDemandee,
} from '@/lib/artisan-profile-utils'

const prestation = (unite: string) => ({ name: 'Demolição de paredes', description: `Interior [unit:${unite}|min:25|max:40]` })

describe('unités enregistrées par l’écran des prestations BTP', () => {
  // La fiche ne les reconnaissait pas : elle ne demandait pas la quantité, et le prix d'une unité partait pour le total.
  it.each([['m²', 'm2'], ['m³', 'm3'], ['u', 'unite'], ['t', 'tonne'], ['h', 'heure']])('« %s » vaut « %s »', (btp, fiche) => {
    expect(parseServiceTag(prestation(btp))).toEqual({ unit: fiche, min: 25, max: 40 })
  })

  it('les autres unités restent telles quelles', () => {
    expect(['m2', 'ml', 'jour', 'forfait'].map((unite) => parseServiceTag(prestation(unite))?.unit)).toEqual(['m2', 'ml', 'jour', 'forfait'])
  })
})

describe('unité dont la quantité est demandée', () => {
  // L'écran des prestations BTP a une vingtaine d'unités : toutes se comptent, sauf un forfait et un temps passé.
  it.each(['m2', 'ml', 'm', 'unite', 'pce', 'ens', 'pt', 'L', 'sac', 'rl', 'palette', 'benne', 'camion'])('« %s » : elle-même', (unite) => {
    expect(uniteDemandee(prestation(unite))).toBe(unite)
  })

  it.each(['forfait', 'heure', 'h', 'jour', 'semaine'])('« %s » : aucune', (unite) => {
    expect(uniteDemandee(prestation(unite))).toBeNull()
  })

  // Prestations créées sur l'écran mobile ou par Fixy avant le 18/12/2026.
  it.each([['Tonte pelouse', 'm2'], ['Taille de haie', 'ml'], ['Dépannage', null]])('sans étiquette de prix, « %s » : %s', (name, unite) => {
    expect(uniteDemandee({ name, price_ttc: 80 })).toBe(unite)
  })
})

describe('prix du catalogue affiché', () => {
  it.each([
    ['m²', '25 – 40€/m²', '25 – 40€/m²'],
    ['u', '25 – 40€/u', '25 – 40€/u'],
    ['arbre', '25 – 40€/u', '25 – 40€/u'],
    ['t', '25 – 40€/t', '25 – 40€/t'],
    ['camion', '25 – 40€/camion', '25 – 40€/camião'],
    ['jour', '25 – 40€/jour', '25 – 40€/dia'],
    ['forfait', '25 – 40€', '25 – 40€'],
  ])('« %s » : %s, et %s sous /pt', (unite, fr, pt) => {
    const tag = parseServiceTag(prestation(unite))!
    expect([prixCatalogue(tag, 'fr'), prixCatalogue(tag, 'pt')]).toEqual([fr, pt])
  })

  it('prix unique : pas de fausse fourchette', () => {
    expect(prixCatalogue({ unit: 'm2', min: 25, max: 25 }, 'fr')).toBe('25€/m²')
  })
})

describe('hauteur d’un arbre', () => {
  const arbre = (id: string, name: string, unite = 'arbre') => ({ id, name, description: `Taille [unit:${unite}|min:100|max:200]` })
  const HAUTEURS = getSmartPrice('Élagage arbre', 0).tiers ?? []
  const prestationPour = (label: string, idChoisi: string, catalogue: ReturnType<typeof arbre>[]) =>
    prestationDeHauteur(catalogue, idChoisi, HAUTEURS.find((hauteur) => hauteur.label === label)!)?.id

  // Écrite avec une espace, la taille n'était pas reconnue : la prestation passait pour « toutes tailles ».
  it.each([
    ['Élagage arbre < 5 m', '< 5 m'], ['Élagage arbre 5 à 10 m', '5 – 10 m'], ['Élagage arbre 10 – 20 m', '10 – 20 m'],
    ['Élagage arbre > 20 m', '> 20 m'], ['Élagage arbre (10-20m)', '10 – 20 m'],
  ])('« %s » est la prestation de « %s »', (name, hauteur) => {
    expect(prestationPour(hauteur, 'toutes', [arbre('toutes', 'Élagage arbre'), arbre('taille', name)])).toBe('taille')
  })

  it.each(['Poda de árvore < 5 m', 'Poda de árvore 5 a 10 m', 'Poda de árvore 10 a 20 m', 'Poda de árvore > 20 m'])('« %s » dit sa taille : aucune à choisir', (name) => {
    expect(hauteursProposees(arbre('poda', name))).toBeUndefined()
  })

  it('chaque « Poda … » a sa carte : la hauteur n’en désigne pas une autre', () => {
    const catalogue = [arbre('oliveiras', 'Poda de oliveiras'), arbre('grande', 'Poda de árvore grande'), arbre('fruto', 'Poda de árvores de fruto')]
    expect(prestationPour('10 – 20 m', 'fruto', catalogue)).toBe('fruto')
  })

  it('carte unique de l’élagage : faute de la taille, la prestation choisie passe avant une autre qui les vaut toutes', () => {
    const catalogue = [arbre('defaut', 'Élagage arbre'), arbre('toutes', 'Élagage toutes tailles'), arbre('petit', 'Élagage petit arbre')]
    expect(['toutes', 'defaut', 'petit'].map((id) => prestationPour('10 – 20 m', id, catalogue))).toEqual(['toutes', 'defaut', 'defaut'])
    expect(prestationPour('< 5 m', 'toutes', catalogue)).toBe('petit')
  })

  it('arbre sans prix au catalogue : la carte du motif annonce ses hauteurs, pas « Sur devis »', () => {
    expect(prixDuMotif({ name: 'Élagage arbre', description: '[unit:arbre|min:0|max:0]' }, 'fr').tiers).toEqual(HAUTEURS)
  })

  it('une haie se mesure : ni hauteur à choisir, ni prestation d’une hauteur', () => {
    const haies = [arbre('haie', 'Élagage de haie', 'ml'), arbre('sebes', 'Poda de sebes', 'ml'), arbre('topos', 'Poda de topos', 'm²'), arbre('muro', 'Poda de sebes', 'm')]
    expect(haies.map(hauteursProposees)).toEqual([undefined, undefined, undefined, undefined])
    expect(prestationPour('< 5 m', 'haie', [haies[0], arbre('defaut', 'Élagage arbre')])).toBe('defaut')
    expect(prestationPour('< 5 m', 'petite', [arbre('petite', 'Élagage de haie < 5 m', 'ml'), arbre('defaut', 'Élagage arbre')])).toBe('defaut')
  })
})

describe('estimationDemande', () => {
  it.each(['', '0', '-5'])('quantité « %s » : aucun montant, pas le prix d’une unité', (quantite) => {
    expect(estimationDemande([prestation('m²')], () => quantite)).toEqual({ min: 0, max: 0, partielle: true })
  })

  it('quantité donnée : le prix de toute la surface', () => {
    expect(estimationDemande([prestation('m²')], () => '10')).toEqual({ min: 250, max: 400, partielle: false })
  })

  it.each([
    ['min:0|max:50', { min: 0, max: 50, partielle: false }],
    ['min:10|max:0', { min: 0, max: 0, partielle: true }],
  ])('étiquette « %s » : seul un prix maximum compte', (prix, montant) => {
    expect(estimationDemande([{ name: 'Terrasse', description: `[unit:forfait|${prix}]` }], () => '')).toEqual(montant)
  })

  // « 1 600€ » se lisait « 1 ».
  it.each([
    ['Élagage grand arbre (10-20m)', 800, 1600],
    ['Élagage très grand arbre (> 20m)', 1600, 3000],
    ['Tonte pelouse', 80, 180],
  ])('sans étiquette de prix, « %s » : le barème de son nom', (name, min, max) => {
    expect(estimationDemande([{ name, price_ttc: 1200 }], () => '100')).toEqual({ min, max, partielle: false })
  })

  it('une prestation « Sur devis » parmi les autres : l’estimation est partielle', () => {
    const surDevis = { name: 'Terrasse', description: 'Étude sur place [unit:forfait|min:0|max:0]' }
    expect(estimationDemande([prestation('forfait'), surDevis], () => '')).toEqual({ min: 25, max: 40, partielle: true })
  })
})
