// Base géographique du concelho d'Águeda (data/seo/agueda-localidades.json, demande du propriétaire du 06/12/2026) :
// - le fichier versionné est bien celui que produisent les sources (scripts/seo/agueda-localidades.mjs --verifier) ;
// - 15 freguesias en vigueur (Lei n.º 25-A/2025), les mêmes que la page ville, et 20 freguesias historiques ;
// - chaque lieu dans le concelho, rattaché à une freguesia, coordonnées dans les limites, slug unique, aucune page propre ;
// - « verified » = au moins deux familles de sources indépendantes (Câmara et Wikipédia comptent pour une, la liste du
//   propriétaire ne compte pas) ;
// - Trofa de Águeda distinguée du município da Trofa ; variantes d'accent en alias, pas en doublon ;
// - pages de service du concelho : chaque aldeia citée en liste entre parenthèses existe dans la base, vérifiée, dans une
//   freguesia de sa section (le test a trouvé en production « Gandra », graphie de la ficha de la Câmara, pour « Gândara », graphie
//   de sa page « Lugares », des CTT et de la Wikipédia) ;
// - page ville : les lieux des cartes « Freguesias » sont déclarés dans LUGARES_DAS_CARTAS, existent, vérifiés, dans la
//   freguesia de la carte, et aucun autre lieu de la base n'y est cité sans déclaration ; la date du contenu est celle du lastmod ;
// - la freguesia d'un chantier réel d'Águeda (data/seo/local-proof.json) est un lieu de la base (aucun chantier
//   d'Águeda au 06/12/2026 : ce test ne vérifie rien tant qu'il n'y en a pas).

import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  BASE_AGUEDA,
  FREGUESIAS_ATUAIS_AGUEDA,
  LOCALIDADES_AGUEDA,
  LUGARES_AGUEDA,
  freguesiasAtuaisDe,
  procurarLocalidadesAgueda,
} from '@/lib/data/agueda-localidades'
import { CITIES } from '@/lib/data/seo-pages-data'
import { SERVICOS_CONCELHO } from '@/lib/data/pt-servicos-concelho'
import { DATA_CIDADE_AGUEDA_LOCALIDADES } from '@/lib/seo/pt-datas'
import provas from '@/data/seo/local-proof.json'

const RAIZ = process.cwd()
const AGUEDA = CITIES.find((c) => c.slug === 'agueda')!
// Familles de sources indépendantes (scripts/seo/agueda-localidades.mjs) : la Wikipédia recopie souvent la liste de la Câmara.
const FAMILIA: Record<string, string> = { camara: 'listas', wikipedia: 'listas', ctt: 'ctt', osm: 'osm', documentos: 'documentos' }
// Lieux que nomment les cartes « Freguesias » de la page ville : [texte cité, nom dans la base]. Un lieu ajouté à une
// carte se déclare ici : le test vérifie alors qu'il existe, vérifié, dans la freguesia de la carte (un nom mal écrit et non
// déclaré n'est pas détecté, d'où la déclaration).
const LUGARES_DAS_CARTAS: Record<string, [string, string][]> = {
  Águeda: [['Giesteira', 'Zona Industrial da Giesteira'], ['EN 1 Norte', 'Zona Industrial EN 1 Norte']],
  Fermentelos: [['Fermentelos', 'Fermentelos']],
  'Préstimo e Macieira de Alcoba': [['Urgueira', 'Urgueira'], ['Macieira de Alcoba', 'Macieira de Alcoba']],
}
const HISTORICAS = [
  'Agadão', 'Aguada de Baixo', 'Aguada de Cima', 'Águeda', 'Barrô', 'Belazaima do Chão', 'Borralha', 'Castanheira do Vouga',
  'Espinhel', 'Fermentelos', 'Lamas do Vouga', 'Macieira de Alcoba', 'Macinhata do Vouga', 'Óis da Ribeira', 'Préstimo',
  'Recardães', 'Segadães', 'Travassô', 'Trofa', 'Valongo do Vouga',
]

/** Lieux de la base dont le nom (ou un alias) apparaît comme mot entier dans le texte, casse respectée. */
function lugaresCitados(texto: string): Map<string, typeof LUGARES_AGUEDA> {
  const achados = new Map<string, typeof LUGARES_AGUEDA>()
  for (const l of LUGARES_AGUEDA) {
    for (const nome of [l.name, ...l.aliases]) {
      if (nome.length < 4) continue
      const re = new RegExp(`(?<!\\p{L})${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u')
      if (re.test(texto)) achados.set(l.name, [...(achados.get(l.name) ?? []), l])
    }
  }
  return achados
}

describe('Base géographique d’Águeda', () => {
  it('le fichier versionné correspond aux sources', () => {
    const saida = execFileSync(process.execPath, [join(RAIZ, 'scripts/seo/agueda-localidades.mjs'), '--verifier'], { encoding: 'utf8' })
    expect(saida).toContain('à jour')
  })

  it('porte les valeurs communes du concelho', () => {
    expect(BASE_AGUEDA).toMatchObject({ municipality: 'Águeda', municipality_code: '0101', district: 'Aveiro', country: 'Portugal', country_code: 'PT' })
    for (const l of LOCALIDADES_AGUEDA) {
      expect(l.municipality, l.slug).toBe('Águeda')
      expect(l.district, l.slug).toBe('Aveiro')
    }
  })

  it('a les 15 freguesias en vigueur de la page ville et les 20 freguesias historiques', () => {
    expect(FREGUESIAS_ATUAIS_AGUEDA).toHaveLength(15)
    expect([...FREGUESIAS_ATUAIS_AGUEDA].sort()).toEqual([...AGUEDA.freguesias].sort())
    const historicas = LOCALIDADES_AGUEDA.filter((l) => (l.type === 'parish' || l.type === 'former_parish') && l.historical_parish).map((l) => l.historical_parish)
    expect([...historicas].sort()).toEqual([...HISTORICAS].sort())
  })

  it('rattache chaque lieu à une freguesia du concelho, de façon cohérente', () => {
    const uniaoDe = new Map(LOCALIDADES_AGUEDA.filter((l) => l.type === 'former_parish').map((l) => [l.historical_parish, l.current_parish]))
    const atual = (h: string) => uniaoDe.get(h) ?? h
    for (const l of LUGARES_AGUEDA) {
      expect(HISTORICAS, `${l.slug} : freguesia historique`).toContain(l.historical_parish)
      expect(l.current_parish, l.slug).toBe(atual(l.historical_parish!))
      for (const f of freguesiasAtuaisDe(l)) expect(FREGUESIAS_ATUAIS_AGUEDA, l.slug).toContain(f)
    }
  })

  it('a des slugs uniques et aucune page par localité', () => {
    const slugs = LOCALIDADES_AGUEDA.map((l) => l.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const l of LOCALIDADES_AGUEDA) {
      expect(l.slug, l.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(l.seo_page_url, l.slug).toBe(l.type === 'municipality' ? '/pt/cidade/agueda/' : null)
    }
  })

  it('garde coordonnées et codes postaux dans le concelho', () => {
    for (const l of LOCALIDADES_AGUEDA) {
      if (l.latitude !== null) {
        expect(l.latitude, l.slug).toBeGreaterThan(40.45)
        expect(l.latitude, l.slug).toBeLessThan(40.75)
        expect(l.longitude!, l.slug).toBeGreaterThan(-8.6)
        expect(l.longitude!, l.slug).toBeLessThan(-8.15)
      }
      for (const cp of l.postal_codes ?? []) expect(cp, l.slug).toMatch(/^375\d-\d{3}$/)
    }
  })

  it('ne marque « verified » qu’avec deux familles de sources indépendantes, et dit sinon quoi vérifier', () => {
    let camaraEWikipedia = 0
    for (const l of LUGARES_AGUEDA) {
      const familias = new Set(l.source.map((s) => FAMILIA[s]).filter(Boolean))
      if (l.verified) expect(familias.size, l.slug).toBeGreaterThanOrEqual(2)
      else expect(l.to_verify, l.slug).toBeTruthy()
      if (l.source.includes('camara') && l.source.includes('wikipedia') && familias.size === 1) {
        expect(l.verified, l.slug).toBe(false)
        camaraEWikipedia++
      }
    }
    expect(camaraEWikipedia).toBeGreaterThan(0)
  })

  it('distingue Trofa de Águeda du município da Trofa', () => {
    const trofa = LUGARES_AGUEDA.find((l) => l.historical_parish === 'Trofa' && l.name === 'Trofa')!
    expect(trofa.slug).toBe('trofa-agueda')
    expect(trofa.aliases).toContain('Trofa (Águeda)')
    expect(trofa.note).toMatch(/município da Trofa \(distrito do Porto\)/)
  })

  it('met les variantes d’accent en alias plutôt qu’en doublon', () => {
    const cle = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const vus = new Map<string, string>()
    for (const l of LUGARES_AGUEDA) {
      const k = `${cle(l.name)}|${l.historical_parish}`
      expect(vus.get(k), `${l.slug} double ${vus.get(k)}`).toBeUndefined()
      vus.set(k, l.slug)
    }
    expect(procurarLocalidadesAgueda('Agueda').map((l) => l.slug)).toContain('agueda')
    expect(procurarLocalidadesAgueda('belazaima do chao').length).toBeGreaterThan(0)
  })

  it('reprend chaque lieu de la liste du propriétaire', () => {
    const pedido = JSON.parse(readFileSync(join(RAIZ, 'docs/seo/agueda-localidades/fontes/pedido-2026-12-06.json'), 'utf8')) as { freguesias: Record<string, string[]> }
    for (const [setor, nomes] of Object.entries(pedido.freguesias)) {
      for (const nome of nomes) {
        const achados = procurarLocalidadesAgueda(nome)
        expect(achados.length, `${nome} (${setor})`).toBeGreaterThan(0)
      }
    }
  })
})

describe('Lieux nommés dans les pages d’Águeda', () => {
  it('pages de service du concelho : chaque aldeia citée entre parenthèses est dans une freguesia de sa section', () => {
    const paginas = SERVICOS_CONCELHO.filter((s) => s.cidade === 'agueda')
    expect(paginas.length).toBeGreaterThan(0)
    let citadas = 0
    for (const p of paginas) {
      for (const g of p.zona.grupos) {
        for (const [, lista] of g.texto.matchAll(/\(([^)]+)\)/g)) {
          // Seules les parenthèses qui énumèrent des noms propres (« (Alombada, Chãs, Moita) »), pas les incises.
          if (!/^\p{Lu}/u.test(lista)) continue
          for (const nome of lista.split(/,\s*|\s+e\s+/).map((x) => x.trim()).filter(Boolean)) {
            if (/^\d|Lei|Decreto|PMDFCI|Ramsar/.test(nome)) continue
            const achados = procurarLocalidadesAgueda(nome)
            expect(achados.length, `${p.slug} / ${g.titulo} : « ${nome} » absent de la base`).toBeGreaterThan(0)
            expect(achados.some((l) => l.verified && freguesiasAtuaisDe(l).some((f) => g.freguesias.includes(f))), `${p.slug} / ${g.titulo} : « ${nome} » non vérifié ou hors de la section`).toBe(true)
            citadas++
          }
        }
      }
    }
    expect(citadas).toBeGreaterThan(0)
  })

  it('page ville : les lieux des cartes de freguesia sont déclarés, vérifiés et dans la freguesia de la carte', () => {
    const cartes = AGUEDA.notableFreguesias ?? []
    expect(cartes.map((c) => c.name).sort()).toEqual(Object.keys(LUGARES_DAS_CARTAS).sort())
    for (const c of cartes) {
      expect(AGUEDA.freguesias, c.name).toContain(c.name)
      const declarados = LUGARES_DAS_CARTAS[c.name]
      for (const [citado, nome] of declarados) {
        expect(c.context, `${c.name} : « ${citado} » n'est plus dans la carte`).toContain(citado)
        const daBase = LUGARES_AGUEDA.filter((l) => l.name === nome)
        expect(daBase.some((l) => l.verified && freguesiasAtuaisDe(l).includes(c.name)), `${c.name} : « ${nome} » absent de la base, non vérifié ou hors de la freguesia`).toBe(true)
      }
      // lugaresCitados rend le nom de la base même quand c'est un alias ou un nom plus court qui a été trouvé : le texte
      // cité et le nom déclaré valent tous deux déclaration.
      const permitidos = declarados.flatMap(([citado, nome]) => [citado, nome])
      for (const [nome] of lugaresCitados(c.context)) {
        expect(permitidos, `${c.name} : « ${nome} » cité sans être déclaré`).toContain(nome)
      }
    }
  })

  it('page ville : la date du contenu est celle du lastmod de la page', () => {
    expect(AGUEDA.contentUpdatedAt).toBe(DATA_CIDADE_AGUEDA_LOCALIDADES)
  })

  it('chantiers réels d’Águeda : la freguesia ou le lieu indiqué existe dans la base', () => {
    // Aucun chantier d'Águeda au 06/12/2026 : la boucle ne vérifie rien tant que local-proof.json n'en a pas.
    expect(procurarLocalidadesAgueda('Valongo do Vouga').length).toBeGreaterThan(0)
    const chantiers = (provas as { chantiers: { cidade: string; freguesia?: string }[] }).chantiers
    for (const c of chantiers.filter((x) => x.cidade === 'agueda' && x.freguesia)) {
      expect(procurarLocalidadesAgueda(c.freguesia!).length, c.freguesia).toBeGreaterThan(0)
    }
  })
})
