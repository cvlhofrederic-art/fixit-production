/**
 * Calculs de l'écran Estimation des matériaux du design final : phrases du moteur réécrites dans les deux langues, champs
 * d'un ouvrage, contrôle de la saisie, lecture du résultat. Le vrai moteur produit chaque phrase et chaque quantité.
 */
import { describe, expect, it } from 'vitest'
import { alertesDuCalcul, lireLeCalcul, listeACopier, materiauxDe } from '@/components/dashboard/final/estimativa/calcul'
import { champsDe, dimensionsEcrites, fauteDe, geometrieEnCours, saisieDe, surfaceDe, type SaisieOuvrage } from '@/components/dashboard/final/estimativa/dimensions'
import { couleursDesMetiers, metiersAvecOuvrages, metiersPourLAnalyse } from '@/components/dashboard/final/estimativa/metiers'
import { ALL_TRADES_LIST } from '@/lib/btp/estimation-materiaux'
import { phraseDuRefus, traduireAvertissement, traduireRaisonDesPertes } from '@/lib/btp/phrases-estimation'
import { allRecipes, computeProfileWasteBonus, estimateProject, recipeRegistry, type ChantierProfile, type Geometry, type Recipe, type RecipeMaterial } from '@/lib/estimation-materiaux'
import { propre } from '../helpers/ecran-final'

const materiau = (id: string, plus: Partial<RecipeMaterial> = {}): RecipeMaterial => ({
  id, name: `Produit ${id}`, category: 'autre', quantityPerBase: 1, unit: 'kg', geometryMultiplier: 'none', wasteFactor: 1.1, wasteReason: 'Coupes', ...plus,
})
const recette = (geometryMode: Recipe['geometryMode'], plus: Partial<Recipe> = {}): Recipe => ({
  id: `essai-${geometryMode}`, name: 'Ouvrage "essai"', trade: 'maconnerie', country: 'FR', baseUnit: 'm2', geometryMode, materials: [materiau('a')], dtuReferences: [], version: '1', ...plus,
})
const PROFIL: ChantierProfile = { difficulty: 'standard', size: 'moyen', workforceLevel: 'mixte', complexShapes: false, isPistoletPainting: false }
const estimer = (ouvrages: { recette: Recipe; geometry: Geometry; label?: string }[], chantierProfile = PROFIL) => estimateProject(
  { items: ouvrages.map(({ recette: { id }, geometry, label }) => ({ recipeId: id, geometry, label })), chantierProfile },
  Object.fromEntries(ouvrages.map(({ recette: r }) => [r.id, r])))
const catalogue = (...recettes: Recipe[]) => new Map(recettes.map((r) => [r.id, r]))

/** Tout ce que le moteur dit d'un ouvrage, tel quel. */
function phrasesDuMoteur(r: Recipe, geometry: Geometry, label?: string): string[] {
  const { items, warnings } = estimer([{ recette: r, geometry, label }])
  return [...warnings, ...items.flatMap((item) => item.warnings)]
}

describe('phrases du moteur, réécrites', () => {
  const contraintes = { minThickness: 0.1, maxThickness: 0.2, minArea: 10, maxHeight: 3 }
  const CAS: [cas: string, moteur: string[], fr: string, pt: string][] = [
    ['volume incomplet', phrasesDuMoteur(recette('volume'), {}), 'Ouvrage "essai" : dimensions insuffisantes. Indiquez la longueur, la largeur et l\'épaisseur, ou la surface et l\'épaisseur, ou le volume.', 'Ouvrage "essai": dimensões insuficientes. Indique o comprimento, a largura e a espessura, ou a superfície e a espessura, ou o volume.'],
    ['surface absente', phrasesDuMoteur(recette('area'), {}, 'Séjour [nord]'), 'Séjour [nord] : dimensions insuffisantes. Indiquez la surface, ou la longueur et la hauteur.', 'Séjour [nord]: dimensões insuficientes. Indique a superfície, ou o comprimento e a altura.'],
    ['longueur absente', phrasesDuMoteur(recette('length'), {}), 'Ouvrage "essai" : dimensions insuffisantes. Indiquez la longueur.', 'Ouvrage "essai": dimensões insuficientes. Indique o comprimento.'],
    ['nombre absent', phrasesDuMoteur(recette('count'), {}), 'Ouvrage "essai" : dimensions insuffisantes. Indiquez le nombre.', 'Ouvrage "essai": dimensões insuficientes. Indique a quantidade.'],
    ['mur sans mesure', phrasesDuMoteur(recette('area_minus_openings'), {}), 'Ouvrage "essai" : dimensions insuffisantes. Indiquez la surface, ou la longueur et la hauteur.', 'Ouvrage "essai": dimensões insuficientes. Indique a superfície, ou o comprimento e a altura.'],
    ['ouvertures trop grandes', phrasesDuMoteur(recette('area_minus_openings'), { area: 5, openings: 6 }), 'Ouvrage "essai" : les ouvertures (6 m²) prennent toute la surface (5 m²).', 'Ouvrage "essai": as aberturas (6 m²) ocupam toda a superfície (5 m²).'],
    ['beaucoup d’ouvertures', phrasesDuMoteur(recette('area_minus_openings'), { area: 10, openings: 5 }), 'les ouvertures font 50 % de la surface, à vérifier.', 'as aberturas ocupam 50 % da superfície, a verificar.'],
    ['épaisseur absente', phrasesDuMoteur(recette('area', { materials: [materiau('a', { geometryMultiplier: 'thickness' })] }), { area: 5 }), 'quantité de "Produit a" non calculable. Indiquez l\'épaisseur.', 'quantidade de "Produit a" não calculável. Indique a espessura.'],
    ['hauteur absente', phrasesDuMoteur(recette('area', { materials: [materiau('a', { geometryMultiplier: 'height' })] }), { area: 5 }), 'quantité de "Produit a" non calculable. Indiquez la hauteur.', 'quantidade de "Produit a" não calculável. Indique a altura.'],
    ['périmètre inconnu', phrasesDuMoteur(recette('area', { materials: [materiau('a', { geometryMultiplier: 'perimeter' })] }), { area: 5 }), 'quantité de "Produit a" non calculable. Indiquez la longueur et la largeur, ou le périmètre.', 'quantidade de "Produit a" não calculável. Indique o comprimento e a largura, ou o perímetro.'],
    ['couches non dites', phrasesDuMoteur(recette('area', { materials: [materiau('a', { geometryMultiplier: 'coats' })] }), { area: 5 }), '"Produit a" compté pour 2 couches (DTU 59.1, classe B). Indiquez le nombre de couches s\'il est différent.', '"Produit a" contado para 2 demãos (DTU 59.1, classe B). Indique o número de demãos se for diferente.'],
    ['trop mince', phrasesDuMoteur(recette('volume', { constraints: contraintes }), { area: 20, thickness: 0.07 }), 'épaisseur de 7 cm, sous le minimum de 10 cm.', 'espessura de 7 cm, abaixo do mínimo de 10 cm.'],
    ['trop épais', phrasesDuMoteur(recette('volume', { constraints: contraintes }), { area: 20, thickness: 0.29 }), 'épaisseur de 29 cm, au-dessus du maximum de 20 cm. Ouvrage inhabituel.', 'espessura de 29 cm, acima do máximo de 20 cm. Trabalho fora do habitual.'],
    ['petite surface', phrasesDuMoteur(recette('area', { constraints: contraintes }), { area: 4.5 }), 'surface de 4,5 m², sous le minimum de 10 m². Quantités moins fiables.', 'superfície de 4,5 m², abaixo do mínimo de 10 m². Quantidades menos fiáveis.'],
    ['trop haut', phrasesDuMoteur(recette('area_minus_openings', { constraints: contraintes }), { length: 5, height: 4 }), 'hauteur de 4 m, au-dessus du maximum de 3 m. Ouvrage hors standard.', 'altura de 4 m, acima do máximo de 3 m. Trabalho fora do padrão.'],
    ['hors catalogue', estimateProject({ items: [{ recipeId: 'inconnue', geometry: {} }] }, {}).warnings, 'Ouvrage absent du catalogue, non calculé : inconnue.', 'Trabalho ausente do catálogo, não calculado: inconnue.'],
  ]
  it.each(CAS)('%s', (_, moteur, fr, pt) => {
    expect(moteur).toHaveLength(1)
    expect(traduireAvertissement(moteur[0], false)).toBe(fr)
    expect(traduireAvertissement(moteur[0], true)).toBe(pt)
  })

  it('l’hypothèse ajoutée par la route d’analyse', () => {
    const phrase = 'Recettes hors scope pays PT ignorées : dalle-a, mur-b'
    expect(traduireAvertissement(phrase, false)).toBe("Ouvrages du catalogue d'un autre pays, écartés : dalle-a, mur-b.")
    expect(traduireAvertissement(phrase, true)).toBe('Trabalhos do catálogo de outro país, excluídos: dalle-a, mur-b.')
  })

  it('une phrase inconnue reste telle quelle', () => {
    expect(traduireAvertissement('[Mur] Autre phrase', true)).toBe('[Mur] Autre phrase')
  })

  it('aucune recette du catalogue ne laisse une phrase du moteur sans traduction', () => {
    const geometries: Geometry[] = [{}, { area: 1, openings: 0.9 }, { length: 9, height: 9, thickness: 0.001 }, { length: 9, width: 9, thickness: 9 }]
    const phrases = allRecipes.flatMap((r) => geometries.flatMap((geometry) => phrasesDuMoteur(r, geometry)))
    expect(phrases.length).toBeGreaterThan(200)
    expect(phrases.filter((phrase) => traduireAvertissement(phrase, true) === phrase)).toEqual([])
  })

  it('les cinq raisons des pertes', () => {
    const { reasons } = computeProfileWasteBonus({ difficulty: 'difficile', size: 'petit', workforceLevel: 'apprenti', complexShapes: true, isPistoletPainting: true }, 'peinture')
    expect(reasons).toHaveLength(5)
    expect(traduireRaisonDesPertes(reasons.join(' · '), true).split(' · ')).toEqual([
      '+5 % obra difícil (acessos, falta de espaço)', '+5 % obra pequena (menos de 10 m², arredondamento das embalagens)', '+5 % equipa pouco experiente',
      '+3 % formas complexas (ângulos, muitas aberturas)', '+10 % aplicação à pistola (névoa, ressaltos)',
    ])
    expect(traduireRaisonDesPertes(reasons.join(' · '), false)).toContain('+5 % équipe peu expérimentée')
  })
})

describe('refus du serveur', () => {
  it.each([
    [400, /refusées/, /recusados/], [401, /session a expiré/, /sessão expirou/], [403, /pas accès/, /não tem acesso/], [422, /autre pays/, /outro país/],
    [429, /Trop de demandes/, /Demasiados pedidos/], [500, /pas abouti/, /não foi concluído/], [undefined, /Pas de réponse/, /Sem resposta/],
  ])('statut %s', (statut, fr, pt) => {
    expect(phraseDuRefus({ message: 'Invalid input', statut }, false)).toMatch(fr)
    expect(phraseDuRefus({ message: 'Invalid input', statut }, true)).toMatch(pt)
  })
  it('garde ce que la route dit déjà dans la langue de l’écran', () => {
    expect(phraseDuRefus({ message: 'L’analyse IA est indisponible.', statut: 503 }, false)).toBe("L'analyse IA est indisponible.")
  })
})

const noms = (r: Recipe, geometrie?: Geometry) => champsDe(r, geometrie).map(({ nom, facultatif }) => nom + (facultatif ? '?' : ''))
const avec = (geometryMultiplier: RecipeMaterial['geometryMultiplier']) => ({ materials: [materiau('a', { geometryMultiplier })] })

describe('champs d’un ouvrage', () => {
  it('selon sa mesure et ce que ses matériaux demandent', () => {
    expect(noms(recette('volume'))).toEqual(['longueur', 'largeur', 'epaisseur'])
    expect(noms(recette('area'))).toEqual(['surface'])
    expect(noms(recette('area', avec('thickness')))).toEqual(['surface', 'epaisseur'])
    expect(noms(recette('area', avec('coats')))).toEqual(['surface', 'couches?'])
    expect(noms(recette('area_minus_openings'))).toEqual(['longueur', 'hauteur', 'ouvertures?'])
    expect(noms(recette('length'))).toEqual(['longueur'])
    expect(noms(recette('count'))).toEqual(['nombre'])
  })

  it('une surface dont un matériau suit le pourtour se donne par sa longueur et sa largeur : rien ne sort à zéro', () => {
    const r = recette('area', avec('perimeter'))
    expect(noms(r)).toEqual(['longueur', 'largeur'])
    const geometry = geometrieEnCours(champsDe(r), { ...saisieDe(), longueur: '4', largeur: '3' })
    expect(estimer([{ recette: r, geometry }]).aggregated[0].theoreticalQuantity).toBe(14)
  })

  it('toutes les recettes du catalogue se calculent avec leurs seuls champs obligatoires, sans quantité perdue', () => {
    const perdues = allRecipes.filter((r) => {
      const champs = champsDe(r).filter(({ facultatif }) => !facultatif)
      const saisie = champs.reduce<SaisieOuvrage>((s, { nom }) => ({ ...s, [nom]: '10' }), saisieDe())
      const { items, aggregated } = estimateProject({ items: [{ recipeId: r.id, geometry: geometrieEnCours(champs, saisie) }] }, recipeRegistry)
      return items.length === 0 || (!champsDe(r).some(({ nom }) => nom === 'perimetre') && aggregated.some(({ quantityWithWaste }) => quantityWithWaste === 0))
    })
    expect(perdues.map(({ id }) => id)).toEqual([])
  })

  it('un ouvrage déjà mesuré garde ses dimensions à la modification', () => {
    const dalle = recette('volume')
    expect(noms(dalle, { area: 40, thickness: 0.12 })).toEqual(['surface', 'epaisseur'])
    expect(noms(dalle, { volume: 3 })).toEqual(['volume'])
    expect(noms(recette('area_minus_openings'), { area: 20 })).toEqual(['surface', 'ouvertures?'])
    expect(saisieDe({ area: 40, thickness: 0.07 }, 'Garage')).toMatchObject({ etiquette: 'Garage', surface: '40', epaisseur: '7' })
  })

  it('des côtés qui contredisent la surface ou le volume lus par l’analyse ne les cachent pas : le moteur compte ceux-ci', () => {
    const mur = recette('area_minus_openings')
    expect(noms(mur, { length: 20, height: 2.5, area: 50 })).toEqual(['longueur', 'hauteur', 'ouvertures?'])
    expect(noms(mur, { length: 20, height: 2.5, area: 48 })).toEqual(['surface', 'ouvertures?'])
    expect(noms(recette('volume'), { length: 8, width: 5, thickness: 0.12, volume: 4.8 })).toEqual(['longueur', 'largeur', 'epaisseur'])
    expect(noms(recette('volume'), { length: 8, width: 5, thickness: 0.12, volume: 6 })).toEqual(['volume'])
    const auPourtour = recette('area', avec('perimeter'))
    expect(noms(auPourtour, { length: 8, width: 5, area: 40 })).toEqual(['longueur', 'largeur'])
    expect(noms(auPourtour, { length: 8, width: 5, area: 38 })).toEqual(['surface', 'longueur', 'largeur'])
  })

  it('ouvrir puis enregistrer un ouvrage analysé, sans rien toucher, ne change pas son calcul', () => {
    const sols: Geometry[] = [
      { length: 8, width: 5, area: 38, thickness: 0.12 }, { length: 8, width: 5, area: 40, thickness: 0.12, height: 2.5 }, { length: 8, width: 5, perimeter: 30, thickness: 0.1 },
      { volume: 6, length: 8, width: 5, thickness: 0.12, height: 3, area: 40 }, { area: 40, thickness: 0.12, perimeter: 26 },
    ]
    const murs: Geometry[] = [{ length: 20, height: 2.5, area: 48, openings: 2, thickness: 0.2 }, { length: 20, height: 2.5, area: 50, perimeter: 45 }, { area: 50, openings: 3, height: 2.5 }]
    const quantites = (r: Recipe, geometry: Geometry) => estimer([{ recette: r, geometry }]).aggregated.map(({ id, theoreticalQuantity }) => [id, theoreticalQuantity])
    const changees = allRecipes.filter(({ geometryMode }) => geometryMode !== 'length' && geometryMode !== 'count').flatMap((r) => (r.geometryMode === 'area_minus_openings' ? murs : sols).filter((geometry) => (
      JSON.stringify(quantites(r, geometrieEnCours(champsDe(r, geometry), saisieDe(geometry)))) !== JSON.stringify(quantites(r, geometry)))).map((geometry) => [r.id, geometry]))
    expect(changees).toEqual([])
  })

  it('l’épaisseur se tape en centimètres, la virgule passe', () => {
    expect(geometrieEnCours(champsDe(recette('volume')), { ...saisieDe(), longueur: '4,5', largeur: '2', epaisseur: '12' })).toEqual({ length: 4.5, width: 2, thickness: 0.12 })
    expect(surfaceDe({ length: 5, height: 3, openings: 2 })).toBe(13)
    expect(surfaceDe({ length: 5 })).toBeUndefined()
  })
})

describe('contrôle de la saisie', () => {
  const mur = champsDe(recette('area_minus_openings', avec('coats')))
  const faute = (saisie: Partial<SaisieOuvrage>, isPt = false, illisible = '') => fauteDe(mur, { ...saisieDe(), ...saisie }, (nom) => nom === illisible, isPt)
  it.each<[Partial<SaisieOuvrage>, string | undefined, string | undefined]>([
    [{}, 'Indiquez la longueur.', 'Indique o comprimento.'],
    [{ longueur: '4' }, 'Indiquez la hauteur.', 'Indique a altura.'],
    [{ longueur: '0', hauteur: '2' }, 'Longueur : indiquez un nombre supérieur à zéro.', 'Comprimento: indique um número acima de zero.'],
    [{ longueur: '4', hauteur: '-2' }, 'Hauteur : indiquez un nombre supérieur à zéro.', 'Altura: indique um número acima de zero.'],
    [{ longueur: '4', hauteur: '2', couches: '1.5' }, 'Couches : indiquez un nombre entier.', 'Demãos: indique um número inteiro.'],
    [{ longueur: '4', hauteur: '2', ouvertures: '8' }, 'Les ouvertures prennent toute la surface.', 'As aberturas ocupam toda a superfície.'],
    [{ longueur: '4', hauteur: '2', ouvertures: '0' }, undefined, undefined],
  ])('%o', (saisie, fr, pt) => {
    expect(faute(saisie)?.message).toBe(fr)
    expect(faute(saisie, true)?.message).toBe(pt)
  })
  it('un nombre que le navigateur ne sait pas lire n’est pas pris pour un champ vide', () => {
    expect(faute({ longueur: '4', hauteur: '2' }, false, 'ouvertures')).toEqual({ champ: 'ouvertures', message: 'Ouvertures : nombre illisible.' })
  })
})

describe('lecture du résultat', () => {
  const colle = materiau('colle', { wasteFactor: 1.2, packaging: { unit: 'kg', contentQty: 25, contentUnit: 'kg', label: 'sac 25 kg' } })
  const sol = recette('area', { id: 'sol', name: 'Sol', trade: 'carrelage', materials: [colle, materiau('carreau', { unit: 'm2', phase: 'principal' }), materiau('natte', { optional: true, condition: 'sol humide' })] })
  const mur = recette('area', { id: 'mur', name: 'Mur', trade: 'peinture', materials: [colle, materiau('peinture', { unit: 'L', phase: 'finitions', geometryMultiplier: 'thickness' })] })
  const resultat = estimer([{ recette: sol, geometry: { area: 100 }, label: 'Hall' }, { recette: mur, geometry: { area: 50 } }])
  const calcul = lireLeCalcul(resultat, catalogue(sol, mur), false)

  it('un matériau commun ne se commande qu’une fois, une option ne compte pas', () => {
    expect(calcul).toMatchObject({ aCommander: 3, options: 1, conditionnements: 8 })
    expect(calcul.ouvrages.map(({ nom, materiaux }) => [nom, materiaux])).toEqual([['Sol · Hall', 2], ['Mur', 2]])
    expect(calcul.parMetier).toEqual([{ metier: 'carrelage', materiaux: 2 }, { metier: 'peinture', materiaux: 1 }])
    expect(calcul.pertesMoyennes).toBeCloseTo((20 + 10 + 10) / 3)
    expect(materiauxDe(sol)).toBe(2)
    expect(materiauxDe(undefined)).toBe(0)
  })

  it('un matériau obligatoire ici, en option là : deux lignes, chacune avec son ouvrage', () => {
    const enOption = recette('area', { id: 'cour', name: 'Cour', materials: [{ ...colle, optional: true }] })
    const lu = lireLeCalcul(estimer([{ recette: enOption, geometry: { area: 100 } }, { recette: mur, geometry: { area: 50, thickness: 0.1 } }]), catalogue(mur, enOption), false)
    expect(lu.phases.flatMap(({ phase, lignes }) => lignes.filter(({ besoin }) => besoin.id === 'colle').map(({ ouvrages }) => [phase, ouvrages]))).toEqual([['principal', ['Mur']], ['options', ['Cour']]])
    // 50 kg et ses pertes, en sacs de 25 kg : les sacs de l'option ne s'y ajoutent pas.
    expect(lu.conditionnements).toBe(3)
  })

  it('un ouvrage sorti du catalogue garde ses matériaux, sans corps d’état inventé', () => {
    const lu = lireLeCalcul(resultat, catalogue(sol), false)
    expect(lu.aCommander).toBe(3)
    expect(lu.parMetier).toEqual([{ metier: 'carrelage', materiaux: 2 }])
  })

  it('range les matériaux par phase, les options à la fin, chaque phase à sa place', () => {
    expect(calcul.phases.map(({ phase, rang, lignes }) => [phase, rang, lignes.map(({ besoin }) => besoin.id)])).toEqual([
      ['principal', 2, ['carreau', 'colle']], ['finitions', 4, ['peinture']], ['options', 5, ['natte']]].map(([p, r, l]) => [p, r, expect.arrayContaining(l as string[])]))
    expect(calcul.phases[0].lignes.find(({ besoin }) => besoin.id === 'colle')?.ouvrages).toEqual(['Sol · Hall', 'Mur'])
  })

  it('la liste à copier dit les emballages, les conditions et ce qui n’a pas pu être compté', () => {
    const liste = listeACopier(calcul, '  Maison  ', false)
    expect(liste.startsWith('Maison\n')).toBe(true)
    expect(liste).toContain('- Produit colle : 180 kg (8 × sac 25 kg)')
    expect(liste).toContain('- Produit peinture : quantité à calculer')
    expect(liste).toMatch(/- Produit natte : 110 kg, sol humide$/)
    expect(listeACopier(calcul, '', true)).toMatch(/^Estimativa de materiais\n[^]*quantidade por calcular/)
  })

  it('les alertes nomment l’ouvrage, sans se répéter', () => {
    const [groupe, ...reste] = alertesDuCalcul(resultat, true)
    expect(reste).toEqual([])
    expect(groupe).toEqual({ titre: 'Avisos de cálculo', phrases: ['Mur: quantidade de "Produit peinture" não calculável. Indique a espessura.'] })
  })

  it('les dimensions s’écrivent dans la langue de l’écran, même pour un ouvrage hors catalogue', () => {
    expect(propre(dimensionsEcrites(recette('volume'), { length: 6, width: 4, thickness: 0.07 }, false))).toBe('Longueur 6 m · Largeur 4 m · Épaisseur 7 cm')
    expect(propre(dimensionsEcrites(undefined, { area: 12.5, coats: 2 }, true))).toBe('Superfície 12,50 m² · Demãos 2')
  })
})

describe('corps d’état', () => {
  it('l’analyse ne reçoit pas ceux que sa route refuse', () => {
    expect(metiersPourLAnalyse(['menuiserie', 'placo', 'metallerie', 'revetements_sols'], ALL_TRADES_LIST)).toEqual(['placo'])
    expect(metiersPourLAnalyse(undefined, ALL_TRADES_LIST)).toBeUndefined()
  })
  it('ni ceux qui n’ont aucun ouvrage dans le pays', () => {
    expect(metiersPourLAnalyse(['menuiserie', 'menuiserie_int', 'menuiserie_ext'], ['menuiserie'])).toEqual([])
  })
  it('seuls ceux qui ont un ouvrage dans le pays sont proposés, dans la limite du compte', () => {
    expect(metiersAvecOuvrages(['peinture', 'placo'], [{ trade: 'placo' }, { trade: 'jardin' }])).toEqual(['placo'])
    expect(metiersAvecOuvrages(ALL_TRADES_LIST, [])).toEqual([])
  })
  it('deux métiers de la même famille se distinguent sur l’anneau', () => {
    expect(new Set(couleursDesMetiers(['plomberie', 'chauffage', 'piscine']).values()).size).toBe(3)
  })
})
