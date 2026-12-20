// tests/helpers/grelha-cidade-pt.ts
//
// Aides partagées des tests SEO PT : rendu d'une page publique, contrôles communs à une ville de la grille (les 21 pages
// métier x ville, la page ville, leurs URL dans le sitemap) et zone des pages de district. Écrites une fois pour les tests
// de Ponte de Lima et de Viana do Castelo (et des pages de district), plutôt que recopiées d'un fichier à l'autre.

import { expect } from 'vitest'
import type { ReactElement } from 'react'
import { render } from '@testing-library/react'

import CityPage, { generateMetadata as metadataCidade } from '@/app/pt/cidade/[slug]/page'
import ServiceCityPage, { generateMetadata as metadataServico } from '@/app/pt/servicos/[slug]/page'
import { CITIES, SERVICES, getAllPageCombos } from '@/lib/data/seo-pages-data'
import { SERVICOS_DISTRITO, cobreLocal } from '@/lib/data/pt-servicos-distrito'
import { comAuditoriaSeo, comChantiersGrelha, comPrecosSemFonte, sitemapsPt } from '@/lib/sitemap-pt-pages'

export const BASE = 'https://vitfix.io'
export const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
/** Titre affiché (template « %s | VITFIX » du layout PT). */
export const tituloCompleto = (title: unknown) => `${String(title)} | VITFIX`
/** Les 21 couples métier x ville d'une ville de la grille. */
export const combosDaCidade = (slug: string) => getAllPageCombos().filter((c) => c.city.slug === slug)

/** Rendu d'une page : graphe JSON-LD, H1, liens (adresse et texte) et texte visible sans les scripts. */
export async function renderPage(page: Promise<ReactElement> | ReactElement) {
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

/** Les 21 pages métier x ville : une par métier, titre sans marque et dans les bornes, description de 120 à 155, canonical, aucun hreflang. */
export async function verificarMetadadosGrelha(slug: string, nome: string) {
  const combos = combosDaCidade(slug)
  const ordenar = (l: string[]) => [...l].sort((a, b) => a.localeCompare(b))
  expect(ordenar(combos.map((c) => c.service.slug))).toEqual(ordenar(SERVICES.map((s) => s.slug)))
  for (const c of combos) {
    const meta = await metadataServico(params(c.slug))
    expect(tituloCompleto(meta.title).length, c.slug).toBeLessThanOrEqual(65)
    expect(String(meta.title), c.slug).toContain(nome)
    expect(String(meta.title), c.slug).not.toContain('VITFIX')
    expect(String(meta.description).length, c.slug).toBeGreaterThanOrEqual(120)
    expect(String(meta.description).length, c.slug).toBeLessThanOrEqual(155)
    expect(meta.alternates?.canonical, c.slug).toBe(`${BASE}/pt/servicos/${c.slug}/`)
    expect(meta.alternates?.languages, c.slug).toBeUndefined()
  }
}

/** Les 21 pages métier x ville : un seul H1 au nom de la ville ; JSON-LD Service de #business sur la ville dans son distrito ; rien d'interdit. */
export async function verificarJsonLdGrelha(slug: string, nome: string, distrito: string) {
  for (const c of combosDaCidade(slug)) {
    const { grafo, h1, jsonLd } = await renderPage(ServiceCityPage(params(c.slug)))
    expect(h1, c.slug).toHaveLength(1)
    expect(h1[0], c.slug).toContain(nome)
    const servico = grafo.find((n) => n['@type'] === 'Service')
    expect(servico?.provider, c.slug).toEqual({ '@id': `${BASE}/#business` })
    expect(servico?.areaServed, c.slug).toEqual({ '@type': 'City', name: nome, containedInPlace: { '@type': 'AdministrativeArea', name: `Distrito de ${distrito}` } })
    expect(jsonLd, c.slug).not.toMatch(/"LocalBusiness"|"FAQPage"|"HowTo"|"Offer"|"AggregateRating"/)
  }
}

/** Métadonnées de la page ville : titre et description dans les bornes, canonical. Rend les métadonnées pour les attentes propres à la ville. */
export async function verificarMetadadosCidade(slug: string, nome: string) {
  const meta = await metadataCidade(params(slug))
  expect(String(meta.title)).toMatch(new RegExp(`^Serviços para casa em ${nome}`))
  expect(tituloCompleto(meta.title).length).toBeLessThanOrEqual(65)
  expect(String(meta.description).length).toBeGreaterThanOrEqual(120)
  expect(String(meta.description).length).toBeLessThanOrEqual(155)
  expect(meta.alternates?.canonical).toBe(`${BASE}/pt/cidade/${slug}/`)
  return meta
}

/** Page ville : un H1, les 21 métiers et les 3 pages de district « no distrito de … », sans balisage interdit. Rend le rendu pour les attentes propres à la ville. */
export async function verificarPaginaCidade(slug: string, nome: string, distrito: string) {
  const pagina = await renderPage(CityPage(params(slug)))
  expect(pagina.h1).toEqual([`Serviços para Casa em ${nome}`])
  for (const s of SERVICES) expect(pagina.liens.some((l) => l.href === `/pt/servicos/${s.slug}-${slug}/`), s.slug).toBe(true)
  const cidade = CITIES.find((c) => c.slug === slug)!
  const ligados = SERVICOS_DISTRITO.filter((s) => cobreLocal(s, cidade))
  expect(ligados.map((s) => s.slug).sort((a, b) => a.localeCompare(b))).toEqual(['limpeza-de-telhados', 'renovacao-de-fachadas', 'trabalhos-verticais'])
  for (const s of ligados) expect(pagina.liens.find((l) => l.href === `/pt/servicos/${s.slug}/`)?.texte, s.slug).toContain(`${s.nome} no distrito de ${distrito}`)
  expect(pagina.jsonLd).not.toMatch(/"LocalBusiness"|"FAQPage"|"HowTo"|"Offer"/)
  return pagina
}

/**
 * Sitemap : les 22 URL de la ville, chacune dans un seul fichier ; pages métier et page ville à la date donnée (chantiers
 * compris), ou à celle de l'audit SEO de décembre 2026 puis du retrait des prix sans source quand elles sont plus récentes.
 */
export function verificarSitemapCidade(slug: string, data: string) {
  const g = sitemapsPt(BASE)
  const toutes = Object.values(g).flat()
  const combos = combosDaCidade(slug)
  const urls = [...combos.map((c) => `${BASE}/pt/servicos/${c.slug}/`), `${BASE}/pt/cidade/${slug}/`]
  expect(urls).toHaveLength(22)
  for (const u of urls) expect(toutes.filter((x) => x.url === u), u).toHaveLength(1)
  for (const c of combos) {
    const caminho = `/pt/servicos/${c.slug}/`
    expect(g.servicos.find((x) => x.url === `${BASE}${caminho}`)?.lastModified, c.slug).toBe(comPrecosSemFonte(caminho, comAuditoriaSeo(caminho, comChantiersGrelha(c.service.slug, slug, data))))
  }
  const caminhoCidade = `/pt/cidade/${slug}/`
  expect(g.cidades.find((x) => x.url === `${BASE}${caminhoCidade}`)?.lastModified).toBe(comPrecosSemFonte(caminhoCidade, comAuditoriaSeo(caminhoCidade, data)))
}

/** Zone des pages de district depuis le 15/12/2026, dans la page rendue sans JSON-LD ni pastille. */
const ZONA_DISTRITOS = 'Porto, Braga, Aveiro e Viana do Castelo'
/** Zone du titre indexé, gardée le 15/12/2026 (65 caractères marque comprise). */
const ZONA_TITULO = 'Porto, Braga e Aveiro'

/**
 * Aucune liste de concelhos sur une page de district : Porto, Braga, Aveiro et Viana do Castelo (aussi des concelhos de la
 * grille) ne paraissent que dans la zone, dite d'un seul tenant (quatre distritos, ou le titre indexé), trois fois au plus
 * hors pastille ; le seul autre lieu de la grille nommé est le siège, Marco de Canaveses.
 */
export function verificarZonaSemListaDeConcelhos(conteudo: string) {
  const texte = conteudo.split(`· ${ZONA_DISTRITOS}`).join(' ')
  const vezes = texte.split(ZONA_DISTRITOS).length - 1 + texte.split(ZONA_TITULO).length - 1
  expect(vezes).toBeGreaterThanOrEqual(1)
  expect(vezes).toBeLessThanOrEqual(3)
  const horsZona = texte.split(ZONA_DISTRITOS).join(' ').split(ZONA_TITULO).join(' ')
  expect(CITIES.filter((city) => horsZona.includes(city.name)).map((city) => city.name)).toEqual(['Marco de Canaveses'])
  expect(texte).not.toMatch(/distrito do Porto|concelho de Ponte de Lima/)
}
