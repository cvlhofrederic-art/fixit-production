// tests/seo/pt-ponte-de-lima.test.tsx
//
// Concelho de Ponte de Lima (distrito de Viana do Castelo), ajouté à la grille PT le 06/12/2026 à la demande du
// propriétaire (« tout ce qu'on fait sur Porto ») : page ville, 21 pages métier x ville, zone des trois pages de district
// (limpeza de telhados, renovação de fachadas, trabalhos verticais), prix du capoto et délai de visite de 48 heures.
//
// Méthode retenue : aucune page par freguesia ni par lugar (doorway, bourrage) ; les 41 freguesias actuelles viennent de la
// base géographique du dépôt (data/seo/geo/ponte-de-lima.json : CAOP 2025 de la DGT, Lei n.º 25-A/2025, INE 2021), les
// faits propres au concelho (normales IPMA 1991-2020 de la station Ponte de Lima / Escola Agrícola, foral de 1125, paisagem
// protegida des Lagoas de Bertiandos e São Pedro d'Arcos) distinguent ses pages de celles des autres villes. La zone de
// l'équipe reste dite en clair : les trois distritos et le concelho de Ponte de Lima jusqu'au 15/12/2026, puis les quatre
// distritos, Viana do Castelo compris (demande du propriétaire du 15/12/2026, tests/seo/pt-viana-do-castelo.test.tsx) :
// les pages de Ponte de Lima lient alors les pages de district « no distrito de Viana do Castelo » et Viana do Castelo
// rejoint leurs villes voisines.

import { describe, it, expect, vi } from 'vitest'

vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

import CityPage from '@/app/pt/cidade/[slug]/page'
import ServiceCityPage from '@/app/pt/servicos/[slug]/page'
import CidadesPage, { metadata as metadataCidades } from '@/app/pt/cidade/page'
import { CITIES, SERVICES } from '@/lib/data/seo-pages-data'
import { DISTRITOS_EQUIPA } from '@/lib/data/pt-servicos-distrito'
import { DISTRITOS_GRELHA, descricaoPertoDeMim } from '@/lib/seo/pt-meta'
import { prazoDistritoPara } from '@/lib/seo/pt-provas-locais'
import { areaServidaPt } from '@/lib/seo/pt-schemas'
import { DATA_VIANA_DO_CASTELO } from '@/lib/seo/pt-datas'
import geo from '@/data/seo/geo/ponte-de-lima.json'
import {
  params, renderPage, tituloCompleto, verificarJsonLdGrelha, verificarMetadadosCidade, verificarMetadadosGrelha, verificarPaginaCidade,
  verificarSitemapCidade,
} from '../helpers/grelha-cidade-pt'

const SLUG = 'ponte-de-lima'
const NOME = 'Ponte de Lima'
const CIDADE = CITIES.find((c) => c.slug === SLUG)!

describe('base géographique (data/seo/geo/ponte-de-lima.json)', () => {
  it('41 freguesias actuelles (CAOP 2025), codes DICOFRE du concelho 1607, sans doublon', () => {
    expect(geo.slug).toBe(SLUG)
    expect(geo.freguesias_atuais).toHaveLength(41)
    expect(new Set(geo.freguesias_atuais.map((f) => f.nome)).size).toBe(41)
    expect(new Set(geo.freguesias_atuais.map((f) => f.dicofre)).size).toBe(41)
    for (const f of geo.freguesias_atuais) expect(f.dicofre, f.nome).toMatch(/^1607\d{2}$/)
  })

  it('51 anciennes freguesias (avant 2013), chacune dans une freguesia actuelle, et inversement', () => {
    const atuais = new Set(geo.freguesias_atuais.map((f) => f.nome))
    expect(geo.antigas_freguesias).toHaveLength(51)
    expect(new Set(geo.antigas_freguesias.map((a) => a.nome)).size).toBe(51)
    for (const a of geo.antigas_freguesias) expect(atuais.has(a.freguesia_atual), a.nome).toBe(true)
    for (const f of geo.freguesias_atuais) {
      expect(f.antigas.length, f.nome).toBeGreaterThan(0)
      expect([...f.antigas].sort((a, b) => a.localeCompare(b)), f.nome).toEqual(geo.antigas_freguesias.filter((a) => a.freguesia_atual === f.nome).map((a) => a.nome).sort((a, b) => a.localeCompare(b)))
    }
    // Gaifar, Sandiães et Vilar das Almas, réunies de 2013 à 2025 (Vale do Neiva), sont de nouveau des freguesias.
    for (const nome of ['Gaifar', 'Sandiães', 'Vilar das Almas']) expect(atuais.has(nome), nome).toBe(true)
  })

  it('population et surface : la somme des freguesias redonne le concelho (INE 2021, CAOP 2025)', () => {
    // Les trois freguesias reposées en 2025 n'ont pas de chiffre 2021 propre : l'association du Vale do Neiva en avait 903.
    const somme = geo.freguesias_atuais.reduce((t, f) => t + (f.populacao_2021 ?? 0), 0)
    expect(somme + 903).toBe(geo.populacao_2021)
    expect(geo.populacao_2021).toBe(CIDADE.population)
    expect(Math.abs(geo.freguesias_atuais.reduce((t, f) => t + f.area_km2, 0) - geo.area_km2)).toBeLessThan(0.1)
  })

  it('la ville de la grille reprend exactement les 41 freguesias, par population décroissante', () => {
    expect([...CIDADE.freguesias].sort((a, b) => a.localeCompare(b))).toEqual(geo.freguesias_atuais.map((f) => f.nome).sort((a, b) => a.localeCompare(b)))
    const pop = new Map(geo.freguesias_atuais.map((f) => [f.nome, f.populacao_2021 ?? -1]))
    const ordre = CIDADE.freguesias.map((n) => pop.get(n) ?? -1)
    expect(ordre).toEqual([...ordre].sort((a, b) => b - a))
    expect(CIDADE.distrito).toBe(geo.distrito)
  })

  it('les lugares (base CTT) restent hors du dépôt public : comptes et sources seulement', () => {
    expect(Array.isArray(geo.lugares)).toBe(false)
    expect(Object.values(geo.lugares.por_tipo).reduce((t, n) => t + n, 0)).toBe(geo.lugares.total)
    expect(geo.lugares.total).toBe(1403)
    expect(geo.lugares.lista_do_pedido.nao_encontrados).toHaveLength(12)
  })
})

describe('pages de la grille : 21 métiers x Ponte de Lima', () => {
  it('une page par métier, un seul H1 au nom du concelho, titre et description dans les bornes, canonical propre', async () => {
    await verificarMetadadosGrelha(SLUG, NOME)
  })

  it('JSON-LD : Service rattaché à #business, areaServed = la ville dans son distrito ; ni LocalBusiness, ni FAQPage, ni HowTo, ni Offer', async () => {
    await verificarJsonLdGrelha(SLUG, NOME, 'Viana do Castelo')
  })

  it('zone de la page : freguesias réelles du concelho, lien vers la page ville, voisines Braga et Viana do Castelo', async () => {
    const { texte, liens } = await renderPage(ServiceCityPage(params('canalizador-ponte-de-lima')))
    expect(texte).toContain('nas freguesias de Arca e Ponte de Lima, Arcozelo, Correlhã, Refóios do Lima, Fornelos e Queijada, entre outras')
    expect(liens.some((l) => l.href === '/pt/cidade/ponte-de-lima/')).toBe(true)
    expect(liens.some((l) => l.href === '/pt/servicos/canalizador-braga/')).toBe(true)
    expect(liens.some((l) => l.href === '/pt/servicos/canalizador-viana-do-castelo/')).toBe(true)
    // Jamais de liste de villages ni de lugares (bourrage) : aucun des 51 noms d'avant 2013 hors des 5 freguesias citées.
    const citees = ['Arca', 'Ponte de Lima', 'Arcozelo', 'Correlhã', 'Refóios do Lima', 'Fornelos', 'Queijada']
    const autres = geo.antigas_freguesias.map((a) => a.nome).filter((n) => !citees.includes(n) && n.length > 3)
    // Bornes Unicode (Labrujó, Navió) et nom échappé (Rebordões (Souto)) : \b ne voit pas une lettre accentuée finale.
    const nomeNoTexto = (n: string) => new RegExp(`(?<!\\p{L})${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u').test(texte)
    expect(nomeNoTexto('Arcozelo')).toBe(true)
    expect(autres.filter(nomeNoTexto)).toEqual([])
  })

  it('faits propres au concelho (IPMA de la station de Ponte de Lima) sur les pages à introduction locale', async () => {
    const intros = Object.keys(CIDADE.serviceCityOverrides ?? {})
    expect(intros.sort((a, b) => a.localeCompare(b))).toEqual(['canalizador', 'eletricista', 'impermeabilizacao', 'isolamento-termico', 'pintor', 'telhador'])
    const { texte } = await renderPage(ServiceCityPage(params('canalizador-ponte-de-lima')))
    expect(texte).toContain('15,5 dias de geada por ano e uma mínima de −6,1 °C na normal IPMA 1991-2020 da estação de Ponte de Lima')
    // Normale « série híbrida » (données en partie reconstituées) : une moyenne de la normale, jamais un relevé de la station
    // (« a estação regista / registou / conta »). Relecture adverse de la PR #972.
    const textosLocais = [
      CIDADE.specialty ?? '',
      ...(CIDADE.climateChallenges ?? []),
      ...Object.values(CIDADE.serviceCityOverrides ?? {}).map((o) => o.intro ?? ''),
    ]
    expect(textosLocais.filter((t) => /esta[çc][ãa]o[^.:;]{0,40}\b(regist\w*|conta)\b/i.test(t))).toEqual([])
    expect(textosLocais.join(' ')).toContain('A normal 1991-2020 do IPMA para Ponte de Lima (Escola Agrícola) dá 117 dias de chuva por ano')
  })

  it('liens vers les pages de district « no distrito de Viana do Castelo » depuis les métiers qui y mènent (15/12/2026)', async () => {
    const { liens } = await renderPage(ServiceCityPage(params('telhador-ponte-de-lima')))
    expect(liens.find((l) => l.href === '/pt/servicos/limpeza-de-telhados/')?.texte).toContain('Limpeza de telhados no distrito de Viana do Castelo')
  })

  it('capoto : prix réel avec la zone dite pour le concelho, sans IVA puis avec IVA', async () => {
    const { texte } = await renderPage(ServiceCityPage(params('isolamento-termico-ponte-de-lima')))
    expect(texte).toContain('No concelho de Ponte de Lima, como nos distritos do Porto, Braga e Aveiro, a equipa VITFIX aplica capoto (sistema ETICS) por 53 a 58 € por m², sem IVA, com material e mão de obra, ou seja, entre 56,18 € e 71,34 € por m² com IVA')
  })
})

describe('page ville /pt/cidade/ponte-de-lima/', () => {
  it('métadonnées : titre et description dans les bornes, canonical', async () => {
    const meta = await verificarMetadadosCidade(SLUG, NOME)
    expect(meta.title).toBe('Serviços para casa em Ponte de Lima')
  })

  it('un H1, les 21 métiers et les 3 pages de district « no distrito de Viana do Castelo », faits locaux sourcés', async () => {
    const { texte } = await verificarPaginaCidade(SLUG, NOME, 'Viana do Castelo')
    expect(texte).toContain('foral de 4 de março de 1125')
    // Normale IPMA 1991-2020 de la station de Ponte de Lima (milliers séparés par une espace, comme sur la page).
    expect(texte).toMatch(/1\s592,5 mm por ano em média, em 117 dias/)
  })

  it('la zone de l’équipe est dite par ses quatre distritos, sans liste de concelhos (15/12/2026)', async () => {
    const { texte } = await renderPage(CityPage(params(SLUG)))
    expect(texte).toContain('nos distritos do Porto, Braga, Aveiro e Viana do Castelo')
    expect(texte).not.toContain('no concelho de Ponte de Lima')
  })
})

describe('zone, délais, hub et sitemap', () => {
  it('délai de visite de 48 heures : dans tout le distrito de Viana do Castelo depuis le 15/12/2026, Ponte de Lima compris', () => {
    for (const metier of ['limpeza-de-telhados', 'renovacao-de-fachadas', 'trabalhos-verticais']) {
      expect(prazoDistritoPara(DISTRITOS_EQUIPA, metier)?.visita_horas_max, metier).toBe(48)
      expect(prazoDistritoPara(['Viana do Castelo'], metier)?.visita_horas_max, metier).toBe(48)
      // Plus d'entrée par concelho : un concelho hors distritos demandé seul n'a pas de délai.
      expect(prazoDistritoPara(DISTRITOS_EQUIPA, metier, [SLUG]), metier).toBeNull()
    }
  })

  it('distritos de la grille (pt-meta, sans import circulaire) = distritos de l’équipe (pages de district)', () => {
    expect([...DISTRITOS_GRELHA]).toEqual([...DISTRITOS_EQUIPA])
    expect(DISTRITOS_EQUIPA).toEqual(['Porto', 'Braga', 'Aveiro', 'Viana do Castelo'])
  })

  it('descriptions des hubs : zone avec le distrito de Viana do Castelo, numéro de téléphone gardé, 120 à 155 caractères', () => {
    for (const s of SERVICES) {
      const d = descricaoPertoDeMim(s.name, s.slug)
      expect(d, s.slug).toContain('Viana do Castelo')
      expect(d, s.slug).toContain('+351 912 014 971')
      expect(d.length, s.slug).toBeGreaterThanOrEqual(120)
      expect(d.length, s.slug).toBeLessThanOrEqual(155)
    }
  })

  it('areaServed de l’entité : les concelhos de la grille en City, dont Ponte de Lima et Viana do Castelo', () => {
    const zona = areaServidaPt()
    expect(zona).toContainEqual(expect.objectContaining({ '@type': 'City', name: 'Ponte de Lima' }))
    expect(zona.filter((z) => JSON.stringify(z).includes('Viana do Castelo'))).toHaveLength(2)
  })

  it('/pt/cidade/ : la ville listée sous Viana do Castelo, titre et description dans les bornes', async () => {
    expect(tituloCompleto(metadataCidades.title).length).toBeLessThanOrEqual(65)
    expect(String(metadataCidades.description).length).toBeGreaterThanOrEqual(120)
    expect(String(metadataCidades.description).length).toBeLessThanOrEqual(155)
    const { liens, texte } = await renderPage(CidadesPage())
    expect(liens.some((l) => l.href === '/pt/cidade/ponte-de-lima/')).toBe(true)
    expect(texte).toContain('Concelhos de Viana do Castelo e Ponte de Lima, ao longo do rio Lima (Alto Minho).')
    expect(texte).not.toMatch(/todo o distrito de Viana/i)
  })

  it('sitemap : les 22 URL, chacune dans un seul fichier, datées de l’ajout de Viana do Castelo à leurs villes voisines', () => {
    // Nées le 07/12/2026 (DATA_PONTE_DE_LIMA) ; toutes lient Viana do Castelo depuis le 15/12/2026 (villes voisines).
    verificarSitemapCidade(SLUG, DATA_VIANA_DO_CASTELO)
  })
})
