// tests/seo/pt-viana-do-castelo.test.tsx
//
// Distrito de Viana do Castelo, 15/12/2026. Demande du propriétaire : les neuf concelhos du distrito autres que Ponte de
// Lima (fichier de 228 villages et 2 260 lieux-dits), mêmes services, mêmes prix, visite en 48 heures comme ailleurs.
//
// Méthode retenue (consignes Google : pas de pages « doorway » ni de contenu produit en série pour des lieux) :
// - les trois pages de district (limpeza de telhados, renovação de fachadas, trabalhos verticais) couvrent le distrito
//   entier : zone dite en clair, quatre distritos, sans liste de concelhos, de villages ni de lieux-dits ;
// - la grille gagne le seul concelho de Viana do Castelo, capitale du distrito (85 778 habitants en 2021) : page ville et
//   21 pages métier x ville, avec des faits propres au concelho et sourcés (CAOP 2025 de la DGT, Lei n.º 25-A/2025, INE
//   2021, normale IPMA 1981-2010 de Viana do Castelo / Meadela, POC Caminha-Espinho, PDM 2025, rapport ORU 2024) ;
// - aucune page pour les huit autres concelhos, tant qu'aucun chantier réel n'y est documenté (data/seo/local-proof.json) ;
// - les lieux-dits (base CTT du fichier du propriétaire) restent hors du dépôt public : la base géographique n'en garde que
//   des comptes.

import { describe, it, expect, vi } from 'vitest'
import type { ReactElement } from 'react'
import { render } from '@testing-library/react'

vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

import CityPage, { generateMetadata as metadataCidade } from '@/app/pt/cidade/[slug]/page'
import ServiceCityPage, { generateMetadata as metadataServico } from '@/app/pt/servicos/[slug]/page'
import CidadesPage from '@/app/pt/cidade/page'
import HubMetierPage from '@/app/pt/perto-de-mim/[slug]/page'
import { CITIES, SERVICES, getAllPageCombos } from '@/lib/data/seo-pages-data'
import { DISTRITOS_EQUIPA, SERVICOS_DISTRITO, cobreLocal } from '@/lib/data/pt-servicos-distrito'
import { DISTRITOS_GRELHA } from '@/lib/seo/pt-meta'
import { prazoDistritoPara } from '@/lib/seo/pt-provas-locais'
import { comChantiersGrelha, sitemapsPt } from '@/lib/sitemap-pt-pages'
import { DATA_PONTE_DE_LIMA, DATA_VIANA_DO_CASTELO } from '@/lib/seo/pt-datas'
import geo from '@/data/seo/geo/viana-do-castelo.json'

const BASE = 'https://vitfix.io'
const SLUG = 'viana-do-castelo'
const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const CIDADE = CITIES.find((c) => c.slug === SLUG)!
const COMBOS = getAllPageCombos().filter((c) => c.city.slug === SLUG)
/** Les huit autres concelhos du distrito (sans page : aucun chantier documenté). */
const OUTROS_CONCELHOS = ['Arcos de Valdevez', 'Caminha', 'Melgaço', 'Monção', 'Paredes de Coura', 'Ponte da Barca', 'Valença', 'Vila Nova de Cerveira']

async function renderPage(page: Promise<ReactElement> | ReactElement) {
  const { container, unmount } = render(await page)
  const scripts = Array.from(container.querySelectorAll('script[type="application/ld+json"]'))
  const grafo = scripts.flatMap((s) => (JSON.parse(s.textContent ?? '{}')['@graph'] ?? []) as Array<Record<string, unknown>>)
  const h1 = Array.from(container.querySelectorAll('h1')).map((h) => (h.textContent ?? '').trim())
  const liens = Array.from(container.querySelectorAll('a')).map((a) => ({ href: a.getAttribute('href') ?? '', texte: (a.textContent ?? '').replace(/\s+/g, ' ').trim() }))
  const copia = container.cloneNode(true) as HTMLElement
  copia.querySelectorAll('script').forEach((s) => s.remove())
  const texte = (copia.textContent ?? '').replace(/\s+/g, ' ')
  unmount()
  return { grafo, h1, liens, texte, jsonLd: JSON.stringify(grafo) }
}

/** Titre affiché (template « %s | VITFIX » du layout PT). */
const tituloCompleto = (title: unknown) => `${String(title)} | VITFIX`

describe('base géographique (data/seo/geo/viana-do-castelo.json)', () => {
  it('30 freguesias actuelles (CAOP 2025), codes DICOFRE du concelho 1609, sans doublon', () => {
    expect(geo.slug).toBe(SLUG)
    expect(geo.distrito).toBe('Viana do Castelo')
    expect(geo.freguesias_atuais).toHaveLength(30)
    expect(new Set(geo.freguesias_atuais.map((f) => f.nome)).size).toBe(30)
    expect(new Set(geo.freguesias_atuais.map((f) => f.dicofre)).size).toBe(30)
    for (const f of geo.freguesias_atuais) expect(f.dicofre, f.nome).toMatch(/^1609\d{2}$/)
  })

  it('40 anciennes freguesias (avant 2013), chacune dans une freguesia actuelle, et inversement', () => {
    const atuais = new Set(geo.freguesias_atuais.map((f) => f.nome))
    expect(geo.antigas_freguesias).toHaveLength(40)
    expect(new Set(geo.antigas_freguesias.map((a) => a.nome)).size).toBe(40)
    for (const a of geo.antigas_freguesias) expect(atuais.has(a.freguesia_atual), a.nome).toBe(true)
    for (const f of geo.freguesias_atuais) {
      expect(f.antigas.length, f.nome).toBeGreaterThan(0)
      expect([...f.antigas].sort((a, b) => a.localeCompare(b)), f.nome).toEqual(geo.antigas_freguesias.filter((a) => a.freguesia_atual === f.nome).map((a) => a.nome).sort((a, b) => a.localeCompare(b)))
    }
  })

  it('six freguesias reposées par la Lei n.º 25-A/2025, réunies deux à deux de 2013 à 2025', () => {
    const repostas = geo.freguesias_atuais.filter((f) => 'reposta_2025' in f && f.reposta_2025)
    expect(repostas.map((f) => f.nome).sort((a, b) => a.localeCompare(b))).toEqual(['Barroselas', 'Cardielos', 'Carvoeiro', 'Mazarefes', 'Serreleis', 'Vila Fria'])
    const unioes = new Map(repostas.map((f) => [(f as { uniao_2013_2025: { dicofre: string } }).uniao_2013_2025.dicofre, f.nome]))
    expect(unioes.size).toBe(3)
    for (const f of repostas) expect(f.populacao_2021, f.nome).toBeNull()
  })

  it('population et surface : la somme des freguesias et des trois unions de 2021 redonne le concelho (INE 2021, CAOP 2025)', () => {
    const somme = geo.freguesias_atuais.reduce((t, f) => t + (f.populacao_2021 ?? 0), 0)
    const unioes = new Map(geo.freguesias_atuais.flatMap((f) => ('uniao_2013_2025' in f && f.uniao_2013_2025 ? [[f.uniao_2013_2025.dicofre, f.uniao_2013_2025.populacao_2021] as const] : [])))
    expect([...unioes.values()].sort((a, b) => a - b)).toEqual([2150, 2494, 4701])
    expect(somme + [...unioes.values()].reduce((t, n) => t + n, 0)).toBe(geo.populacao_2021)
    expect(geo.populacao_2021).toBe(85778)
    expect(geo.populacao_2021).toBe(CIDADE.population)
    expect(Math.abs(geo.freguesias_atuais.reduce((t, f) => t + f.area_km2, 0) - geo.area_km2)).toBeLessThan(0.1)
  })

  it('la ville de la grille reprend exactement les 30 freguesias : population 2021 décroissante, puis les six reposées', () => {
    expect([...CIDADE.freguesias].sort((a, b) => a.localeCompare(b))).toEqual(geo.freguesias_atuais.map((f) => f.nome).sort((a, b) => a.localeCompare(b)))
    const pop = new Map(geo.freguesias_atuais.map((f) => [f.nome, f.populacao_2021]))
    const comNumero = CIDADE.freguesias.slice(0, 24).map((n) => pop.get(n) ?? -1)
    expect(comNumero.every((n) => n > 0)).toBe(true)
    expect(comNumero).toEqual([...comNumero].sort((a, b) => b - a))
    expect(CIDADE.freguesias.slice(24).every((n) => pop.get(n) === null)).toBe(true)
    expect(CIDADE.distrito).toBe(geo.distrito)
    expect([CIDADE.lat, CIDADE.lng]).toEqual([Number(geo.coordenadas_centro.lat.toFixed(4)), Number(geo.coordenadas_centro.lon.toFixed(4))])
  })

  it('les lugares (base CTT du fichier du propriétaire) restent hors du dépôt public : comptes seulement', () => {
    expect(Array.isArray(geo.lugares)).toBe(false)
    expect(Object.keys(geo.lugares).sort((a, b) => a.localeCompare(b))).toEqual(['fontes', 'nota', 'total', 'zonas_postais', 'zonas_postais_sem_coordenadas'])
    expect(JSON.stringify(geo.lugares)).not.toMatch(/\d{4}-\d{3}/)
  })
})

describe('pages de la grille : 21 métiers x Viana do Castelo', () => {
  it('une page par métier, titre et description dans les bornes, canonical propre, aucun hreflang', async () => {
    expect(COMBOS.map((c) => c.service.slug).sort((a, b) => a.localeCompare(b))).toEqual(SERVICES.map((s) => s.slug).sort((a, b) => a.localeCompare(b)))
    for (const c of COMBOS) {
      const meta = await metadataServico(params(c.slug))
      expect(tituloCompleto(meta.title).length, c.slug).toBeLessThanOrEqual(65)
      expect(String(meta.title), c.slug).toContain('Viana do Castelo')
      expect(String(meta.title), c.slug).not.toContain('VITFIX')
      expect(String(meta.description).length, c.slug).toBeGreaterThanOrEqual(120)
      expect(String(meta.description).length, c.slug).toBeLessThanOrEqual(155)
      expect(meta.alternates?.canonical, c.slug).toBe(`${BASE}/pt/servicos/${c.slug}/`)
      expect(meta.alternates?.languages, c.slug).toBeUndefined()
    }
  })

  it('un seul H1 ; JSON-LD Service rattaché à #business, areaServed = la ville dans son distrito ; ni LocalBusiness, ni FAQPage, ni HowTo, ni Offer', async () => {
    for (const c of COMBOS) {
      const { grafo, h1, jsonLd } = await renderPage(ServiceCityPage(params(c.slug)))
      expect(h1, c.slug).toHaveLength(1)
      expect(h1[0], c.slug).toContain('Viana do Castelo')
      const servico = grafo.find((n) => n['@type'] === 'Service')
      expect(servico?.provider, c.slug).toEqual({ '@id': `${BASE}/#business` })
      expect(servico?.areaServed, c.slug).toEqual({ '@type': 'City', name: 'Viana do Castelo', containedInPlace: { '@type': 'AdministrativeArea', name: 'Distrito de Viana do Castelo' } })
      expect(jsonLd, c.slug).not.toMatch(/"LocalBusiness"|"FAQPage"|"HowTo"|"Offer"|"AggregateRating"/)
    }
  })

  it('zone de la page : freguesias réelles du concelho, lien vers la page ville, voisines Ponte de Lima, Póvoa de Varzim et Braga', async () => {
    const { texte, liens } = await renderPage(ServiceCityPage(params('canalizador-viana-do-castelo')))
    expect(texte).toContain('nas freguesias de Viana do Castelo (Santa Maria Maior e Monserrate) e Meadela, Darque, Areosa, Santa Marta de Portuzelo, Chafé')
    expect(liens.some((l) => l.href === '/pt/cidade/viana-do-castelo/')).toBe(true)
    for (const v of ['ponte-de-lima', 'povoa-de-varzim', 'braga']) expect(liens.some((l) => l.href === `/pt/servicos/canalizador-${v}/`), v).toBe(true)
  })

  it('aucune liste de concelhos du distrito ni de lieux : les huit autres concelhos ne sont nommés sur aucune page de Viana do Castelo', async () => {
    // « Caminha-Espinho » est le nom du programme de la côte (POC), pas un concelho cité.
    const nomme = (texte: string) => OUTROS_CONCELHOS.filter((n) => texte.replaceAll('Caminha-Espinho', '').includes(n))
    for (const c of COMBOS) expect(nomme((await renderPage(ServiceCityPage(params(c.slug)))).texte), c.slug).toEqual([])
    expect(nomme((await renderPage(CityPage(params(SLUG)))).texte)).toEqual([])
  })

  it('faits propres au concelho (normale IPMA 1981-2010 de Viana do Castelo / Meadela) sur les pages à introduction locale', async () => {
    const intros = Object.keys(CIDADE.serviceCityOverrides ?? {})
    expect(intros.sort((a, b) => a.localeCompare(b))).toEqual(['canalizador', 'eletricista', 'impermeabilizacao', 'isolamento-termico', 'pintor', 'telhador'])
    const textosLocais = [
      CIDADE.specialty ?? '',
      ...(CIDADE.climateChallenges ?? []),
      ...(CIDADE.landmarks ?? []),
      ...(CIDADE.notableFreguesias ?? []).map((f) => f.context),
      ...Object.values(CIDADE.serviceCityOverrides ?? {}).map((o) => o.intro ?? ''),
    ]
    // Normale de la station de Meadela, arrêtée en 2005 et complétée par l'IPMA : une moyenne de la normale, jamais un relevé
    // (« a estação regista / registou / conta »), comme pour Ponte de Lima (relecture de la PR #972).
    expect(textosLocais.filter((t) => /esta[çc][ãa]o[^.:;]{0,40}\b(regist\w*|conta)\b/i.test(t))).toEqual([])
    // La normale 1971-2000 (humidité, brouillard) interdit toute reproduction : aucun de ses chiffres.
    expect(textosLocais.join(' ')).not.toMatch(/1971-2000|nevoeiro|humidade relativa/i)
    const tout = textosLocais.join(' ')
    expect(tout).toContain('1 466,3 mm por ano em média, em 121 dias')
    expect(tout).toContain('normal 1981-2010 do IPMA para Viana do Castelo (Meadela)')
    expect(tout).toContain('Resolução do Conselho de Ministros n.º 111/2021')
    expect(tout).toContain('Aviso n.º 8101/2025/2')
    expect(tout).toContain('Aviso n.º 9320/2013')
    const { texte } = await renderPage(ServiceCityPage(params('canalizador-viana-do-castelo')))
    expect(texte).toContain('22,2 dias por ano com 20 mm ou mais')
  })

  it('centre historique : chiffres du rapport ORU 2024 de la Câmara Municipal, taxes dites comme dans le rapport', () => {
    expect(CIDADE.specialty).toContain('54 edifícios tinham graves problemas estruturais (84 em 2017) e 18 estavam em colapso estrutural (58 em 2017), com 83 obras em curso com alvará válido')
    const pintor = CIDADE.serviceCityOverrides?.pintor?.intro ?? ''
    expect(pintor).toContain('redução em 50% do valor final das taxas de urbanização e edificação e de 100% nas taxas de ocupação de domínio público')
  })

  it('liens vers les pages de district « no distrito de Viana do Castelo » depuis les métiers qui y mènent', async () => {
    const { liens } = await renderPage(ServiceCityPage(params('telhador-viana-do-castelo')))
    expect(liens.find((l) => l.href === '/pt/servicos/limpeza-de-telhados/')?.texte).toContain('Limpeza de telhados no distrito de Viana do Castelo')
    const pintor = await renderPage(ServiceCityPage(params('pintor-viana-do-castelo')))
    for (const s of ['renovacao-de-fachadas', 'trabalhos-verticais']) expect(pintor.liens.some((l) => l.href === `/pt/servicos/${s}/`), s).toBe(true)
  })

  it('capoto : prix réel avec la zone des quatre distritos, sans IVA puis avec IVA, verba 2.23 rattachée au centre historique', async () => {
    const { texte } = await renderPage(ServiceCityPage(params('isolamento-termico-viana-do-castelo')))
    expect(texte).toContain('Nos distritos do Porto, Braga, Aveiro e Viana do Castelo, a equipa VITFIX aplica capoto (sistema ETICS) por 53 a 58 € por m², sem IVA, com material e mão de obra, ou seja, entre 56,18 € e 71,34 € por m² com IVA')
    expect(texte).toContain('verba 2.23 (reabilitação de edifícios em área de reabilitação urbana, como o centro histórico de Viana do Castelo)')
  })
})

describe('page ville /pt/cidade/viana-do-castelo/', () => {
  it('métadonnées : titre et description dans les bornes, canonical', async () => {
    const meta = await metadataCidade(params(SLUG))
    expect(String(meta.title)).toMatch(/^Serviços para casa em Viana do Castelo/)
    expect(tituloCompleto(meta.title).length).toBeLessThanOrEqual(65)
    expect(String(meta.description).length).toBeGreaterThanOrEqual(120)
    expect(String(meta.description).length).toBeLessThanOrEqual(155)
    expect(String(meta.description)).toContain('distrito de Viana do Castelo')
    expect(meta.alternates?.canonical).toBe(`${BASE}/pt/cidade/${SLUG}/`)
  })

  it('un H1, les 21 métiers et les 3 pages de district « no distrito de Viana do Castelo », zone des quatre distritos', async () => {
    const { h1, liens, texte, jsonLd } = await renderPage(CityPage(params(SLUG)))
    expect(h1).toEqual(['Serviços para Casa em Viana do Castelo'])
    for (const s of SERVICES) expect(liens.some((l) => l.href === `/pt/servicos/${s.slug}-${SLUG}/`), s.slug).toBe(true)
    const distrito = SERVICOS_DISTRITO.filter((s) => cobreLocal(s, CIDADE))
    expect(distrito.map((s) => s.slug).sort((a, b) => a.localeCompare(b))).toEqual(['limpeza-de-telhados', 'renovacao-de-fachadas', 'trabalhos-verticais'])
    for (const s of distrito) expect(liens.find((l) => l.href === `/pt/servicos/${s.slug}/`)?.texte, s.slug).toContain(`${s.nome} no distrito de Viana do Castelo`)
    expect(texte).toContain('nos distritos do Porto, Braga, Aveiro e Viana do Castelo')
    expect(texte).toContain('área de reabilitação urbana desde 2013')
    expect(jsonLd).not.toMatch(/"LocalBusiness"|"FAQPage"|"HowTo"|"Offer"/)
  })

  it('histoire et patrimoine : foral de 1258, cidade en 1848, monuments classés (Câmara Municipal, Património Cultural)', async () => {
    expect(CIDADE.specialty).toContain('A vila recebeu o primeiro foral de D. Afonso III a 18 de junho de 1258; D. Maria II elevou-a a cidade a 20 de janeiro de 1848, com o nome de Viana do Castelo (até então Viana da Foz do Lima).')
    const { texte } = await renderPage(CityPage(params(SLUG)))
    for (const f of ['Monumentos Nacionais desde 1910', 'Imóvel de Interesse Público desde 1967', 'inaugurada a 30 de junho de 1878']) expect(texte, f).toContain(f)
    // Dates de construction du sanctuaire de Santa Luzia : pages de la Câmara Municipal contradictoires, rien de publié.
    expect(texte).not.toMatch(/Santa Luzia[^.]*\b(1904|1910|1943|1959)\b/)
  })
})

describe('zone, délais, hubs et sitemap', () => {
  it('distrito de Viana do Castelo dans la zone de l’équipe et de la grille ; délai de 48 heures pour les quatre services', () => {
    expect([...DISTRITOS_GRELHA]).toEqual([...DISTRITOS_EQUIPA])
    expect(DISTRITOS_EQUIPA).toContain('Viana do Castelo')
    for (const metier of ['limpeza-de-telhados', 'renovacao-de-fachadas', 'trabalhos-verticais', 'capoto']) {
      expect(prazoDistritoPara(['Viana do Castelo'], metier)?.visita_horas_max, metier).toBe(48)
    }
    // Deux villes de la grille dans le distrito : Ponte de Lima (06/12/2026) et Viana do Castelo (15/12/2026).
    expect(CITIES.filter((c) => c.distrito === 'Viana do Castelo').map((c) => c.slug)).toEqual(['ponte-de-lima', SLUG])
  })

  it('hubs métier et /pt/cidade/ lient la ville', async () => {
    const hub = await renderPage(HubMetierPage(params('canalizador')))
    expect(hub.liens.some((l) => l.href === `/pt/servicos/canalizador-${SLUG}/`)).toBe(true)
    const { liens } = await renderPage(CidadesPage())
    expect(liens.some((l) => l.href === `/pt/cidade/${SLUG}/`)).toBe(true)
  })

  it('sitemap : les 22 nouvelles URL, chacune dans un seul fichier, datées du jour de leur ajout', () => {
    expect(DATA_VIANA_DO_CASTELO).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(DATA_VIANA_DO_CASTELO > DATA_PONTE_DE_LIMA).toBe(true)
    expect(CIDADE.contentUpdatedAt).toBe(DATA_VIANA_DO_CASTELO)
    const g = sitemapsPt(BASE)
    const toutes = Object.values(g).flat()
    const urls = [...COMBOS.map((c) => `${BASE}/pt/servicos/${c.slug}/`), `${BASE}/pt/cidade/${SLUG}/`]
    expect(urls).toHaveLength(22)
    for (const u of urls) expect(toutes.filter((x) => x.url === u), u).toHaveLength(1)
    for (const c of COMBOS) {
      expect(g.servicos.find((x) => x.url === `${BASE}/pt/servicos/${c.slug}/`)?.lastModified, c.slug).toBe(comChantiersGrelha(c.service.slug, SLUG, DATA_VIANA_DO_CASTELO))
    }
    expect(g.cidades.find((x) => x.url === `${BASE}/pt/cidade/${SLUG}/`)?.lastModified).toBe(DATA_VIANA_DO_CASTELO)
  })
})
