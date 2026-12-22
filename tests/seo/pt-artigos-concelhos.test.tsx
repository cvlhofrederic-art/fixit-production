// tests/seo/pt-artigos-concelhos.test.tsx
//
// Audit SEO de décembre 2026 (accord du propriétaire le 18/12/2026) : les pages PT disent « no Porto », « na Maia », « na
// Trofa », « na Póvoa de Varzim », jamais « em Porto » (grille métier x ville, pages ville, hubs métier, pages concelho des
// services de district, index /pt/servicos/, plan du site) ; les pages canalizador des distritos du Nord disent « Canalizador
// e picheleiro » dans le titre, le H1, la description, le JSON-LD, le fil d'Ariane et la FAQ, comme les liens qui y mènent.
// Les fonctions de titre et de description sont couvertes par tests/seo/pt-phase-1-hygiene.test.ts ; ici, les pages rendues,
// dont /pt/precos/canalizador/ (ses liens vers Marco de Canaveses, Penafiel et Amarante, qui gardent « em »). Et la FAQ de
// /pt/como-funciona/, qui reprend la phrase de la carte « Cobertura regional » et y ajoute la zone des pages de district.

import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

import ServiceCityPage, { generateMetadata as metadataServico } from '@/app/pt/servicos/[slug]/page'
import CityPage from '@/app/pt/cidade/[slug]/page'
import HubMetierPage from '@/app/pt/perto-de-mim/[slug]/page'
import ServicosHubPage from '@/app/pt/servicos/page'
import MapaDoSitePage from '@/app/pt/mapa-do-site/page'
import PrecosServicePage from '@/app/pt/precos/[slug]/page'
import ComoFuncionaPage from '@/app/pt/como-funciona/page'
import PaginaConcelhoServicoDistrito from '@/components/seo/PaginaConcelhoServicoDistrito'
import { CITIES, SERVICES } from '@/lib/data/seo-pages-data'
import { DISTRITOS_EQUIPA, LIMPEZA_DE_TELHADOS } from '@/lib/data/pt-servicos-distrito'
import { DISTRITOS_GRELHA, concelhosDaGrelha } from '@/lib/seo/pt-meta'
import { params, renderPage, combosDaCidade } from '../helpers/grelha-cidade-pt'

const COM_ARTIGO = ['porto', 'maia', 'trofa', 'povoa-de-varzim']

// « em » devant un concelho qui prend l'article : la faute relevée par l'audit (« Canalizador em Porto »).
const EM_ARTIGO = /\bem (Porto|Maia|Trofa|Póvoa de Varzim)\b/

const fautes = (page: { h1: string[]; texte: string; liens: Array<{ texte: string }>; jsonLd: string }) =>
  [...page.h1, page.texte, ...page.liens.map((l) => l.texte), page.jsonLd].filter((t) => EM_ARTIGO.test(t))

/** Texte du lien vers `href` sur une page rendue. */
const lien = (page: { liens: Array<{ href: string; texte: string }> }, href: string) => page.liens.find((l) => l.href === href)?.texte ?? ''

describe('« no Porto », « na Maia » sur les pages rendues (audit SEO de décembre 2026)', () => {
  it('pages métier x ville du Porto, de la Maia, de la Trofa et de la Póvoa de Varzim : ni H1, ni texte, ni lien, ni JSON-LD en « em Porto »', async () => {
    const combos = COM_ARTIGO.flatMap(combosDaCidade)
    expect(combos).toHaveLength(4 * 21)
    const fautives: string[] = []
    for (const { slug } of combos) if (fautes(await renderPage(ServiceCityPage(params(slug)))).length) fautives.push(slug)
    expect(fautives).toEqual([])
  })

  it('page concelho d’un service de district ouverte au Porto (page FICTIVE, jamais publiée : aucune ne l’est aujourd’hui) : « no Porto », cartes des métiers liés comprises', async () => {
    const porto = CITIES.find((c) => c.slug === 'porto')!
    const pagina = {
      slug: 'limpeza-de-telhados-porto', servico: LIMPEZA_DE_TELHADOS, city: porto, dataAbertura: '2026-11-02', dataModificacao: '2026-11-02',
      chantiers: [{ cidade: 'porto', metier: 'limpeza-de-telhados', tipo: 'Lavagem de telhado', mes: '2026-06', freguesia: 'Lugar Teste', publicado: '2026-11-02', problema: 'Musgo', solucao: 'Lavagem' }],
    }
    const page = await renderPage(<PaginaConcelhoServicoDistrito pagina={pagina} />)
    expect(fautes(page)).toEqual([])
    expect(page.texte).toContain('no Porto (Lugar Teste)')
    expect(page.texte).not.toContain('{city}')
    // Cartes des métiers liés : le sous-titre du métier, avec l'article du concelho (substituirCidade).
    const ligados = LIMPEZA_DE_TELHADOS.metiersLigados.map((m) => SERVICES.find((s) => s.slug === m)!)
    expect(ligados.length).toBeGreaterThan(0)
    for (const s of ligados) expect(lien(page, `/pt/servicos/${s.slug}-porto/`), s.slug).not.toBe('')
    // Sous-titre telhador : « … de telhados em {city}. » devient « … de telhados no Porto. ».
    expect(lien(page, '/pt/servicos/telhador-porto/')).toContain('manutenção de telhados no Porto.')
  })

  it('« Canalizador e picheleiro » dans le Nord (titre, H1, description, FAQ, liens), « Canalizador » dans le distrito de Aveiro', async () => {
    const porto = await renderPage(ServiceCityPage(params('canalizador-porto')))
    expect(porto.h1).toEqual(['Canalizador e picheleiro no Porto'])
    const meta = await metadataServico(params('canalizador-porto'))
    expect(meta.title).toBe('Canalizador e picheleiro no Porto: urgências 24h')
    expect(String(meta.description)).toMatch(/^Canalizador e picheleiro no Porto: fugas e entupimentos\./)
    // Le JSON-LD (Service et dernier maillon du BreadcrumbList) et le fil d'Ariane visible disent le même nom que le H1.
    const noms = porto.grafo.flatMap((n) => [n.name, ...((n.itemListElement as Array<{ name: string }> | undefined) ?? []).map((i) => i.name)])
    expect(noms.filter((n) => n === 'Canalizador e picheleiro no Porto')).toHaveLength(2)
    expect(noms).not.toContain('Canalizador no Porto')
    expect(porto.texte).toContain('Serviços/Canalizador e picheleiro no Porto')
    expect(porto.texte).toContain('Perguntas frequentes, Canalizador e picheleiro no Porto')
    expect((await renderPage(ServiceCityPage(params('canalizador-braga')))).h1).toEqual(['Canalizador e picheleiro em Braga'])
    expect((await renderPage(ServiceCityPage(params('canalizador-ovar')))).h1).toEqual(['Canalizador em Ovar'])
    expect((await renderPage(ServiceCityPage(params('eletricista-maia')))).h1).toEqual(['Eletricista na Maia'])
    // Liens vers une page canalizador du Nord : villes voisines (Matosinhos) et métiers liés (desentupimento).
    const matosinhos = await renderPage(ServiceCityPage(params('canalizador-matosinhos')))
    expect(lien(matosinhos, '/pt/servicos/canalizador-porto/')).toContain('Canalizador e picheleiro no Porto')
    expect(lien(await renderPage(ServiceCityPage(params('desentupimento-porto'))), '/pt/servicos/canalizador-porto/')).toContain('Canalizador e picheleiro')
    expect(lien(await renderPage(ServiceCityPage(params('desentupimento-ovar'))), '/pt/servicos/canalizador-ovar/')).not.toContain('picheleiro')
  })

  it('pages ville : « Serviços para Casa no Porto », « Cidades próximas do Porto », jamais « em Porto » ; carte « Canalizador e picheleiro » dans le Nord', async () => {
    for (const slug of ['porto', 'maia', 'trofa', 'povoa-de-varzim']) {
      expect(fautes(await renderPage(CityPage(params(slug)))), slug).toEqual([])
    }
    const porto = await renderPage(CityPage(params('porto')))
    expect(porto.h1).toEqual(['Serviços para Casa no Porto'])
    expect(porto.texte).toContain('Cidades próximas do Porto')
    expect(lien(porto, '/pt/servicos/canalizador-porto/')).toContain('Canalizador e picheleiro no Porto')
    expect((await renderPage(CityPage(params('penafiel')))).h1).toEqual(['Serviços para Casa em Penafiel'])
    expect(lien(await renderPage(CityPage(params('ovar'))), '/pt/servicos/canalizador-ovar/')).toContain('Canalizador em Ovar')
  })

  it('/pt/precos/canalizador/ et bloc « Urgências » des pages ville : liens « Canalizador e picheleiro » vers les pages du Nord', async () => {
    const precos = await renderPage(PrecosServicePage(params('canalizador')))
    for (const [slug, nome] of [['marco-de-canaveses', 'Marco de Canaveses'], ['penafiel', 'Penafiel'], ['amarante', 'Amarante']]) {
      expect(lien(precos, `/pt/servicos/canalizador-${slug}/`)).toContain(`Canalizador e picheleiro em ${nome}`)
    }
    expect(lien(await renderPage(CityPage(params('porto'))), '/pt/servicos/canalizador-porto/#urgencia')).toContain('Canalizador e picheleiro')
    const ovar = lien(await renderPage(CityPage(params('ovar'))), '/pt/servicos/canalizador-ovar/#urgencia')
    expect(ovar).toContain('Canalizador')
    expect(ovar).not.toContain('picheleiro')
  })

  it('hubs métier : liens « Canalizador e picheleiro no Porto », « na Maia », jamais « em Porto »', async () => {
    const hubs: string[] = []
    for (const s of SERVICES) if (fautes(await renderPage(HubMetierPage(params(s.slug)))).length) hubs.push(s.slug)
    expect(hubs).toEqual([])
    const canalizador = await renderPage(HubMetierPage(params('canalizador')))
    expect(lien(canalizador, '/pt/servicos/canalizador-porto/')).toContain('Canalizador e picheleiro no Porto')
    expect(lien(canalizador, '/pt/servicos/canalizador-ovar/')).toContain('Canalizador em Ovar')
    expect(lien(canalizador, '/pt/servicos/canalizador-ovar/')).not.toContain('picheleiro')
    expect(lien(await renderPage(HubMetierPage(params('eletricista'))), '/pt/servicos/eletricista-maia/')).toContain('Eletricista na Maia')
  })

  it('index /pt/servicos/ : « na sua zona », jamais « em a sua zona »', () => {
    const texte = render(<ServicosHubPage />).container.textContent ?? ''
    expect(texte).not.toContain('em a sua zona')
    expect(texte).toContain('na sua zona')
  })

  it('plan du site /pt/mapa-do-site/ : liens de la grille au nom du titre de la page liée (« Canalizador e picheleiro no Porto »)', async () => {
    const liens = (await renderPage(<MapaDoSitePage />)).liens.filter((l) => /^\/pt\/servicos\/[a-z-]+\/$/.test(l.href))
    expect(liens.length).toBeGreaterThan(21 * 24)
    expect(liens.filter((l) => EM_ARTIGO.test(l.texte)).map((l) => l.texte)).toEqual([])
    const texteDe = (href: string) => liens.find((l) => l.href === href)?.texte
    expect(texteDe('/pt/servicos/canalizador-porto/')).toBe('Canalizador e picheleiro no Porto')
    expect(texteDe('/pt/servicos/eletricista-maia/')).toBe('Eletricista na Maia')
    expect(texteDe('/pt/servicos/canalizador-ovar/')).toBe('Canalizador em Ovar')
  })

  it('/pt/como-funciona/ : la réponse sur la zone reprend la phrase de la carte « Cobertura regional » et y ajoute la zone des pages de district', () => {
    const texte = render(<ComoFuncionaPage />).container.textContent ?? ''
    const zona = `Atuamos em ${concelhosDaGrelha()}.`
    // Deux fois : la carte, puis la réponse de la FAQ, qui doit se lire seule.
    expect(texte.split(zona)).toHaveLength(3)
    expect(texte).toContain(`${zona} Para a limpeza de telhados, a renovação de fachadas e os trabalhos verticais, a equipa VITFIX desloca-se a todos os concelhos destes distritos.`)
    expect(texte).not.toContain('Entre Douro e Sousa')
    // « destes distritos » : les distritos des pages de district sont ceux de la grille.
    expect([...DISTRITOS_EQUIPA]).toEqual([...DISTRITOS_GRELHA])
  })
})
