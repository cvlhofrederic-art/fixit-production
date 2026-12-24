// tests/seo/pt-factos-cidades.test.tsx
//
// Faits affichés sur les villes portugaises, contrôlés un par un le 23/12/2026 (demande du propriétaire : « Corrige les trucs
// faux »). Règle 0.2 : aucune donnée inventée sur les pages publiques.
//
// Références :
// - habitants : INE, Censos 2021, indicateur 0011609 (https://www.ine.pt/ine/json_indicador/pindica.jsp?op=2&varcd=0011609&lang=PT) ;
// - freguesias : Portal Autárquico de la DGAL (https://portalautarquico.dgal.gov.pt/), après la Lei n.º 25-A/2025, qui a défait
//   une partie des unions de 2013 ;
// - textes : data/seo/factos-cidades-fontes.json (ancien texte, nouveau texte, raison, sources).

import { describe, it, expect } from 'vitest'
import { CITIES, type CityData } from '@/lib/data/seo-pages-data'
import { exemplosFreguesias } from '@/lib/seo/pt-meta'
import { DATA_FACTOS_CIDADES, DATA_PRECOS_SEM_FONTE } from '@/lib/seo/pt-datas'
import { comFactosCidades, sitemapsPt } from '@/lib/sitemap-pt-pages'
import { factos } from '@/data/seo/factos-cidades-fontes.json'

/** [résidents en 2021, nombre de freguesias en vigueur] */
const OFICIAL: Readonly<Record<string, readonly [number, number]>> = {
  'marco-de-canaveses': [49541, 17],
  penafiel: [69629, 28],
  amarante: [52116, 26],
  baiao: [17534, 14],
  felgueiras: [55848, 20],
  lousada: [47364, 16],
  'pacos-de-ferreira': [55595, 16],
  paredes: [84354, 18],
  porto: [231800, 7],
  'vila-nova-de-gaia': [303824, 24],
  braga: [193324, 37],
  maia: [134977, 10],
  aveiro: [80954, 10],
  agueda: [46119, 15],
  ovar: [54953, 8],
  matosinhos: [172557, 10],
  gondomar: [164257, 7],
  valongo: [94672, 5],
  'vila-do-conde': [80825, 25],
  'santo-tirso': [67709, 14],
  'povoa-de-varzim': [64255, 12],
  trofa: [38548, 6],
  'ponte-de-lima': [41164, 41],
  'viana-do-castelo': [85778, 30],
}

const cidade = (slug: string): CityData => {
  const c = CITIES.find((x) => x.slug === slug)
  if (!c) throw new Error(`ville absente : ${slug}`)
  return c
}

describe('chiffres officiels', () => {
  it('population de l’INE et nombre de freguesias de la DGAL, pour les 24 villes', () => {
    expect(Object.fromEntries(CITIES.map((c) => [c.slug, [c.population, c.freguesias.length]]))).toEqual(OFICIAL)
  })

  it('chaque freguesia une seule fois, sous son nom, sans « União das freguesias de »', () => {
    for (const c of CITIES) {
      expect(new Set(c.freguesias).size, c.slug).toBe(c.freguesias.length)
      expect(c.freguesias.filter((n) => /uni[ãa]o d/i.test(n)), c.slug).toEqual([])
      // Une freguesia citée seule ne se retrouve pas aussi dans une union (« Lama » et « Areias, Sequeiró, Lama e Palmeira »).
      expect(c.freguesias.filter((n) => c.freguesias.some((m) => m !== n && m.split(/, | e /).includes(n))), c.slug).toEqual([])
    }
  })

  it('« … mil habitantes » dans un texte : la population de la ville, arrondie', () => {
    const citados = CITIES.flatMap((c) => [...(c.specialty ?? '').matchAll(/(\d+(?:,\d)?) mil habitantes/g)].map((m) => [c.slug, Number(m[1].replace(',', '.')) * 1000 - c.population] as const))
    expect(citados.length).toBeGreaterThan(5)
    expect(citados.filter(([, ecart]) => Math.abs(ecart) > 500)).toEqual([])
  })
})

/** Tout le texte d'une fiche et ses coordonnées ; une carte s'écrit « nom | texte », comme dans le fichier des sources. */
const textos = (slug: string): string => {
  const c = cidade(slug)
  return [
    c.specialty, ...(c.climateChallenges ?? []), ...(c.notableFreguesias ?? []).map((f) => `${f.name} | ${f.context}`),
    c.localEconomy, `${c.lat}, ${c.lng}`, ...(c.landmarks ?? []), ...Object.values(c.serviceCityOverrides ?? {}).map((o) => o.intro),
  ].join('\n')
}

const alfabetica = (a: string, b: string) => a.localeCompare(b)

describe('faits corrigés', () => {
  it('chacun a sa raison et au moins une source', () => {
    expect(factos.length).toBeGreaterThan(100)
    expect(factos.filter((f) => !f.porque || !f.fontes.length || f.fontes.some((u) => !/^https?:\/\/\S+$/.test(u)))).toEqual([])
  })

  it('aucun ancien texte ne se lit encore dans la fiche de sa ville', () => {
    expect(factos.filter((f) => textos(f.cidade).includes(f.antes)).map((f) => `${f.cidade} : ${f.antes}`)).toEqual([])
  })

  it('dates : les pages dont un fait a changé, et elles seules', () => {
    expect(DATA_FACTOS_CIDADES >= DATA_PRECOS_SEM_FONTE).toBe(true)
    // Un fait lu seulement dans /llms-full.txt (coordonnées) ne date aucune page.
    const corrigidas = [...new Set(factos.map((f) => f.pagina))].filter((p) => p.startsWith('/pt/')).sort(alfabetica)
    const { servicos, cidades } = sitemapsPt('https://vitfix.io')
    const entradas = [...servicos, ...cidades].map((u) => ({ pagina: new URL(u.url).pathname, data: u.lastModified }))
    expect(entradas.filter((e) => comFactosCidades(e.pagina, '2026-01-01') === DATA_FACTOS_CIDADES).map((e) => e.pagina).sort(alfabetica)).toEqual(corrigidas)
    expect(entradas.filter((e) => corrigidas.includes(e.pagina) && String(e.data) < DATA_FACTOS_CIDADES)).toEqual([])
    expect(CITIES.filter((c) => c.contentUpdatedAt === DATA_FACTOS_CIDADES).map((c) => `/pt/cidade/${c.slug}/`).sort(alfabetica)).toEqual(corrigidas.filter((p) => p.startsWith('/pt/cidade/')))
  })
})

describe('phrase qui cite des freguesias', () => {
  it('point-virgule dès qu’un nom officiel contient une virgule, virgule sinon', () => {
    expect(exemplosFreguesias(cidade('porto'))).toBe('Bonfim; Campanhã; Paranhos; Ramalde; Aldoar, Foz do Douro e Nevogilde, entre outras')
    expect(exemplosFreguesias(cidade('aveiro'))).toBe('Aradas, Cacia, Eixo e Eirol, Esgueira, Glória e Vera Cruz, entre outras')
  })

  it('cinq freguesias ou moins : toutes, sans « entre outras »', () => {
    expect(exemplosFreguesias(cidade('valongo'))).toBe('Valongo, Ermesinde, Alfena, Campo e Sobrado')
  })
})
