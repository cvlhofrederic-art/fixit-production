// tests/seo/fr-faits-villes.test.tsx
//
// Faits affichés sur les 19 villes françaises, contrôlés un par un le 25/12/2026. 47 quartiers sur 124 étaient faux : d'autres
// communes (Carnoux et La Destrousse à Aubagne), des lieux d'une autre ville, de simples rues, des noms introuvables ; aucune
// population n'était à jour. Règle du dépôt : aucune donnée inventée sur les pages publiques.
//
// Références :
// - habitants : INSEE, populations de référence 2025, population municipale (https://www.insee.fr/fr/statistiques/9195882) ;
// - mairies, départements et limites des communes : https://geo.api.gouv.fr ;
// - quartiers : data/seo/faits-villes-fr-sources.json (noms vérifiés ; ancien nom, nouveau nom, raison, sources).

import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import Copropriete from '@/app/fr/copropriete/page'
import EspacesVerts from '@/app/fr/copropriete/espaces-verts/page'
import Nettoyage from '@/app/fr/copropriete/nettoyage-encombrants/page'
import Plomberie from '@/app/fr/copropriete/plomberie/page'
import Hub from '@/app/fr/pres-de-chez-moi/[slug]/page'
import Service from '@/app/fr/services/[slug]/page'
import Urgence from '@/app/fr/urgence/[slug]/page'
import Ville from '@/app/fr/ville/[slug]/page'
import { LOGO_URL } from '@/lib/constants'
import { FR_CITIES, type FrCityData } from '@/lib/data/fr-seo-pages-data'
import { faits, quartiers } from '@/data/seo/faits-villes-fr-sources.json'

/** [habitants, latitude et longitude de la mairie, département] */
const OFFICIEL: Readonly<Record<string, readonly [number, number, number, string]>> = {
  marseille: [891244, 43.2965, 5.3698, 'Bouches-du-Rhône (13)'],
  'aix-en-provence': [150374, 43.5298, 5.4474, 'Bouches-du-Rhône (13)'],
  aubagne: [47135, 43.2924, 5.5695, 'Bouches-du-Rhône (13)'],
  'la-ciotat': [39563, 43.1736, 5.6052, 'Bouches-du-Rhône (13)'],
  cassis: [6583, 43.2139, 5.5396, 'Bouches-du-Rhône (13)'],
  martigues: [48779, 43.4055, 5.0487, 'Bouches-du-Rhône (13)'],
  allauch: [21690, 43.3362, 5.4817, 'Bouches-du-Rhône (13)'],
  'salon-de-provence': [44053, 43.6407, 5.099, 'Bouches-du-Rhône (13)'],
  'saint-cyr-sur-mer': [11548, 43.1805, 5.7116, 'Var (83)'],
  bandol: [8339, 43.136, 5.7545, 'Var (83)'],
  gemenos: [6462, 43.2955, 5.6284, 'Bouches-du-Rhône (13)'],
  'sanary-sur-mer': [18779, 43.118, 5.8019, 'Var (83)'],
  'six-fours-les-plages': [37666, 43.0933, 5.8393, 'Var (83)'],
  ceyreste: [4888, 43.2143, 5.6318, 'Bouches-du-Rhône (13)'],
  'la-seyne-sur-mer': [64675, 43.1021, 5.8811, 'Var (83)'],
  hyeres: [56056, 43.1197, 6.1301, 'Var (83)'],
  'la-valette-du-var': [24031, 43.1377, 5.984, 'Var (83)'],
  'plan-de-cuques': [11883, 43.3456, 5.4619, 'Bouches-du-Rhône (13)'],
  gardanne: [21300, 43.4557, 5.4706, 'Bouches-du-Rhône (13)'],
}

/** Les villes de la liste qui se touchent. */
const LIMITROPHES: readonly (readonly [string, string])[] = [
  ['Marseille', 'Allauch'], ['Marseille', 'Aubagne'], ['Marseille', 'Cassis'], ['Marseille', 'Plan-de-Cuques'], ['Allauch', 'Plan-de-Cuques'],
  ['Allauch', 'Aubagne'], ['Aubagne', 'Gémenos'], ['Aubagne', 'Cassis'], ['Cassis', 'La Ciotat'], ['Cassis', 'Ceyreste'], ['La Ciotat', 'Ceyreste'],
  ['La Ciotat', 'Saint-Cyr-sur-Mer'], ['Saint-Cyr-sur-Mer', 'Bandol'], ['Bandol', 'Sanary-sur-Mer'], ['Sanary-sur-Mer', 'Six-Fours-les-Plages'],
  ['Six-Fours-les-Plages', 'La Seyne-sur-Mer'], ['Aix-en-Provence', 'Gardanne'],
]

const km = (lat: number, lng: number, c: FrCityData) => Math.hypot(lat - c.lat, (lng - c.lng) * Math.cos((lat * Math.PI) / 180)) * 111.2

describe('chiffres officiels', () => {
  it('habitants (INSEE) et département des 19 villes', () => {
    expect(Object.fromEntries(FR_CITIES.map((c) => [c.slug, [c.population, c.department]]))).toEqual(
      Object.fromEntries(Object.entries(OFFICIEL).map(([slug, [habitants, , , departement]]) => [slug, [habitants, departement]])),
    )
  })

  it.each(FR_CITIES)('$name : coordonnées à moins de 500 m de la mairie', (c) => {
    const [, lat, lng] = OFFICIEL[c.slug]
    expect(km(lat, lng, c)).toBeLessThan(0.5)
  })
})

it.each([
  ['/fr/pres-de-chez-moi/', Hub, 'plombier-bandol'],
  ['/fr/services/', Service, 'plombier-bandol'],
  ['/fr/urgence/', Urgence, 'plombier-urgence-bandol'],
  ['/fr/ville/', Ville, 'bandol'],
])('%s : le JSON-LD ne place pas une ville du Var dans les Bouches-du-Rhône et ne déclare que LOGO_URL comme logo', async (_adresse, Page, slug) => {
  const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ slug }) }))
  const graphe = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '{}')['@graph'] as { address?: object; logo?: string }[]
  expect(graphe.find((n) => n.address)?.address).toMatchObject({ addressLocality: 'Bandol', addressRegion: "Provence-Alpes-Côte d'Azur" })
  expect(graphe.flatMap((n) => n.logo ?? []).filter((logo) => logo !== LOGO_URL)).toEqual([])
})

describe('quartiers', () => {
  it('les noms affichés sont ceux qui ont été vérifiés, ni plus ni moins', () => {
    expect(Object.fromEntries(FR_CITIES.map((c) => [c.slug, c.quartiers]))).toEqual(quartiers)
  })

  it('aucune ville de la liste n’est donnée comme quartier d’une autre', () => {
    const villes = FR_CITIES.map((c) => c.name)
    expect(FR_CITIES.flatMap((c) => c.quartiers.filter((q) => villes.includes(q)).map((q) => `${c.name} : ${q}`))).toEqual([])
  })

  it('un quartier n’est donné qu’à une ville, et une seule fois', () => {
    // La zone d'activités des Playes s'étend sur Six-Fours et La Seyne.
    const partages = new Set(['Centre', 'Centre-ville', 'Les Playes'])
    const tous = FR_CITIES.flatMap((c) => c.quartiers).filter((q) => !partages.has(q))
    expect(tous.filter((q, i) => tous.indexOf(q) !== i)).toEqual([])
  })
})

it.each(FR_CITIES)('communes proches, $name : la plus proche et toute commune limitrophe', (c) => {
  const autres = FR_CITIES.filter((o) => o !== c)
  const plusProche = autres.reduce((a, b) => (km(c.lat, c.lng, b) < km(c.lat, c.lng, a) ? b : a)).name
  const voisines = LIMITROPHES.filter((paire) => paire.includes(c.name)).map(([a, b]) => (a === c.name ? b : a))
  expect(c.nearbyCities).toEqual(expect.arrayContaining([plusProche, ...voisines]))
  expect(c.nearbyCities).not.toContain(c.name)
})

/** Ce que la fiche d'une ville affiche, par champ du fichier des sources. */
const fiche = (slug: string): Record<string, readonly string[]> => {
  const c = FR_CITIES.find((x) => x.slug === slug)
  if (!c) throw new Error(`ville absente : ${slug}`)
  return { population: [String(c.population)], coordonnées: [`${c.lat}, ${c.lng}`], quartiers: c.quartiers, nearbyCities: c.nearbyCities }
}

describe('faits corrigés', () => {
  it('chacun a sa raison et au moins une source', () => {
    expect(faits).toHaveLength(82)
    expect(faits.filter((f) => !f.pourquoi || !f.sources.length || f.sources.some((u) => !/^https?:\/\/\S+$/.test(u)))).toEqual([])
  })

  it('la fiche de la ville porte la nouvelle valeur, plus l’ancienne', () => {
    const faux = faits.filter((f) => !fiche(f.ville)[f.champ].includes(f.maintenant) || fiche(f.ville)[f.champ].includes(f.avant))
    expect(faux.map((f) => `${f.ville}, ${f.champ} : ${f.avant} → ${f.maintenant}`)).toEqual([])
  })
})

it.each([
  ['/fr/copropriete/', Copropriete],
  ['/fr/copropriete/espaces-verts/', EspacesVerts],
  ['/fr/copropriete/nettoyage-encombrants/', Nettoyage],
  ['/fr/copropriete/plomberie/', Plomberie],
])('%s : le titre de la liste des villes cite leurs deux départements', (_adresse, Page) => {
  const { container } = render(<Page />)
  const listes = [...container.querySelectorAll('section')].filter((s) => FR_CITIES.every((c) => s.textContent?.includes(c.name)))
  expect(listes).toHaveLength(1)
  expect(listes[0].querySelector('h2')?.textContent).toMatch(/dans le 13 et le 83$/)
})
