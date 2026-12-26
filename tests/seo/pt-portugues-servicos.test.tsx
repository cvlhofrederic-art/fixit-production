// tests/seo/pt-portugues-servicos.test.tsx
//
// Portugais européen des pages de services (23/12/2026), du blog et des pages fixes (25/12/2026), puis de l'accueil et des
// mots proposés par son champ de recherche (26/12/2026). Les textes affichés ont été relus, chaque correction contrôlée dans
// Priberam, Ciberdúvidas ou l'Accord orthographique de 1990. Ces tests gardent les règles générales et les mots corrigés, y
// compris dans les champs de données qu'aucune page n'affiche.

import { describe, it, expect, vi } from 'vitest'
import type { ReactElement } from 'react'
import { fireEvent, render } from '@testing-library/react'

vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')
vi.mock('@/lib/i18n/server', () => ({ getServerTranslation: async () => ({ locale: 'pt' }) }))
// L'accueil est un composant client : navigation, session et apparition au défilement sont neutralisées.
vi.mock('next/navigation', async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  },
}))
vi.stubGlobal('IntersectionObserver', class { observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn() })

import HubMetierPage from '@/app/pt/perto-de-mim/[slug]/page'
import ServiceCityPage from '@/app/pt/servicos/[slug]/page'
import UrgenciaPage from '@/app/pt/urgencia/page'
import CidadePage from '@/app/pt/cidade/[slug]/page'
import PtHomePage, { metadata as metadataInicio } from '@/app/pt/page'
import * as avaliacoes from '@/app/pt/avaliacoes/page'
import * as blog from '@/app/pt/blog/page'
import * as cidade from '@/app/pt/cidade/page'
import * as comoFunciona from '@/app/pt/como-funciona/page'
import * as condominio from '@/app/pt/condominio/page'
import * as especialidades from '@/app/pt/especialidades/page'
import * as pertoDeMim from '@/app/pt/perto-de-mim/page'
import * as precos from '@/app/pt/precos/page'
import PrecosServicePage, { generateStaticParams as guiasDePrecos } from '@/app/pt/precos/[slug]/page'
import * as profissionaisVerificados from '@/app/pt/profissionais-verificados/page'
import * as servicos from '@/app/pt/servicos/page'
import * as simuladorOrcamento from '@/app/pt/simulador-orcamento/page'
import * as torneSeParceiro from '@/app/pt/torne-se-parceiro/page'
import { BLOG_ARTICLES, CITIES, SERVICES } from '@/lib/data/seo-pages-data'
import { METODOS_METIER } from '@/lib/data/pt-metodos'
import { LanguageProvider } from '@/lib/i18n/context'
import { SERVICE_KEYWORDS, searchServices } from '@/lib/search-keywords'
import provas from '@/data/seo/local-proof.json'

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const limpo = (texto: string | null | undefined) => (texto ?? '').replace(/\s+/g, ' ').trim()

/** Toutes les chaînes d'une source de contenu, affichées ou non. */
const textos = (valor: unknown): string[] =>
  typeof valor === 'string' ? [valor] : Object.values(valor ?? {}).flatMap(textos)

/** Textes des articles, titres et descriptions Google compris ; ni slug, ni rubrique, ni volume de recherche. */
const ARTIGOS = BLOG_ARTICLES.map(({ title, metaTitle, metaDesc, intro, sections, ctaText }) => ({ title, metaTitle, metaDesc, intro, sections, ctaText }))
const PALAVRAS_DA_PESQUISA = SERVICE_KEYWORDS.map(({ pt }) => pt)
const TEXTOS = textos([SERVICES, CITIES, METODOS_METIER, provas, ARTIGOS, PALAVRAS_DA_PESQUISA])

const FORMAS: ReadonlyArray<[regra: string, proibido: RegExp]> = [
  ['« antibolor », « subtelha » : pas de trait d’union, sauf « anti- » devant h ou i et « sub- » devant b, h ou r (Accord de 1990, base XVI)', /\banti-(?![hi])\S+|\bsub-(?![bhr])\S+/gi],
  ['« multirriscos », « multisserviços » : r et s doublés, sans trait d’union (base XVI)', /multi-?(?:ris|ser)\S+/gi],
  ['« curtos-circuitos » : les deux mots s’accordent', /curto-circuitos/gi],
  ['mots du Brésil', /assoalho|rejunt|decodific|\bgrês\b|sob medida|massa corrida|fechamento|ladrilhamento|forração|dar descarga|faturamento|\bduchas?\b/gi],
  ['mots et notations d’une autre langue', /astilla|7\/7|24h\/7j|F-Gás|duplo vidro|\bargon\b|zig-zag|epoxy|multiconnector|itemizad|overkill|real-time|por vários postos|Proof of Work|RCPro|duplagem|\bDPE\b/gi],
  ['« telhador » : « telhadista » est absent de Priberam', /telhadista/gi],
  ['« betonilha » : « chapa de betão » est un calque du français « chape », « chapa » étant une tôle', /chapas? (?:de )?betão/gi],
  ['une obra « tem direito » au taux réduit : « qualificar para », sans complément, est un calque de l’anglais', /\bobras? qualificam?\b|\bqualificam? para\b/gi],
  ['« rés do chão » : sans traits d’union (base XV)', /rés-do-chão/gi],
  ['« (ex.: berço, cama) » : point d’abréviation, deux-points collés', /\bex ?:/gi],
  ['« Conformidade com o RGPD » : « RGPD Conforme » dirait que c’est le règlement qui est conforme', /RGPD Conforme/g],
  ['« faturas », « 3,45 kVA » : orthographe de 1990 et virgule décimale', /factur\S+|\d\.\d+ ?kVA/gi],
  ['« a ameaçar », « a ranger » : pas de gérondif pour une action en cours', /ameaçando|rangendo/gi],
  ['« precisar de » et « necessitar de » devant un nom', /(?<!\b(?:ser|de que(?: [a-zà-ú]+){0,3}) )\b(?:precis|necessit)am?\s+(?!(?:(?:sempre|realmente|também|ainda|mesmo)\s+)?d[aeo]s?\b)[a-zà-ú]+/gi],
  ['« tudo aquilo de que um profissional precisa » : la relative garde la préposition', /\bo que (?:[a-zà-ú]+ ){0,3}(?:precis|necessit)am?\b(?! d[aeo]s?\b)/gi],
  ['« ajuda em todo o processo » : « ajudar em » devant un nom', /\bajud(?:a[mr]?|amos|ou|aram) com (?:[oa]s?|tod[oa]s?|est[ea]s?|ess[ea]s?) /gi],
  ['« entre 2 e 4 semanas », « entre reparar e substituir »', /\bentre (?:\d+ a \d+|[a-zà-ú]+r ou )/gi],
  ['« antes de o trabalho estar concluído » : pas de contraction devant le sujet d’un infinitif', /\bantes d[oa]s? [a-zà-ú]+ (?:estar|ser|ter)\b/gi],
  ['« danos causados pela água »', /danos de água/gi],
  ['« Perguntas frequentes: preços » : deux-points, pas la virgule de l’ancien tiret', /Perguntas frequentes, \S+/g],
  ['« aparelhos de ar condicionado »', /ar condicionados/gi],
  ['« Preços de canalizador »', /\bPreços (?:Canalizador|Eletricista|Pintor)\b/g],
  ['« IVA de 6% em obras », « chamar um profissional » : un titre garde ses prépositions et ses articles', /\bIVA \d+ ?% em\b|\bManutenção Alojamento\b|\bCertificado Portugal\b|\bGestão Obras\b|\bgerir manutenção\b|\bChamar Profissional\b/g],
  ['« são verificados e têm seguro » : « são » ne régit pas « com seguro »', /\bsão verificad[oa]s e com\b/gi],
]

/** « Blog VITFIX : Dicas » : pas d'espace avant les deux-points. Hors métiers, dont lib/seo/pt-meta.ts réécrit les titres. */
const ESPACO_ANTES_DE_DOIS_PONTOS = /\S* :(?: \S*|$)/g

/** Texte visible d'une page (sans le JSON-LD), titres h2 et rubriques des cartes d'articles. */
async function rendre(page: Promise<ReactElement> | ReactElement) {
  const { container, unmount } = render(await page)
  container.querySelectorAll('script').forEach((s) => s.remove())
  const resultado = {
    texto: limpo(container.textContent),
    titulos: Array.from(container.querySelectorAll('h2')).map((h) => limpo(h.textContent)),
    rubricas: Array.from(container.querySelectorAll('a[href^="/pt/blog/"] span.uppercase')).map((s) => limpo(s.textContent)),
  }
  unmount()
  return resultado
}

/** Textes d'une page fixe : ce qui s'affiche, l'aide des champs, les messages WhatsApp préparés, les métadonnées et le JSON-LD. */
async function textosDaPagina(pagina: ReactElement | Promise<ReactElement>, metadata?: unknown) {
  const { container, unmount, queryByText } = render(await pagina)
  const maisServicos = queryByText(/^Ver os \d+ serviços/) // accueil : vingt services sont repliés derrière ce bouton
  if (maisServicos) fireEvent.click(maisServicos)
  const jsonLd = Array.from(container.querySelectorAll('script')).map((s) => JSON.parse(s.textContent ?? '{}'))
  container.normalize() // React sépare « Preços de » et {nome} en deux nœuds de texte : les réunir
  const nos = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  const vistos: string[] = []
  while (nos.nextNode()) if (nos.currentNode.parentElement?.tagName !== 'SCRIPT') vistos.push(nos.currentNode.textContent ?? '')
  container.querySelectorAll('[placeholder]').forEach((c) => vistos.push(c.getAttribute('placeholder') ?? ''))
  container.querySelectorAll('a[href^="https://wa.me/"]').forEach((a) => vistos.push(new URL(a.getAttribute('href') ?? '').searchParams.get('text') ?? ''))
  unmount()
  return [...vistos, ...textos([jsonLd, metadata])]
}

const INICIO = <LanguageProvider initialLocale="pt"><PtHomePage /></LanguageProvider>
const PAGINAS = {
  'blog': blog,
  'cidade': cidade,
  'como-funciona': comoFunciona,
  'condominio': condominio,
  'especialidades': especialidades,
  'perto-de-mim': pertoDeMim,
  'precos': precos,
  'profissionais-verificados': profissionaisVerificados,
  'servicos': servicos,
  'simulador-orcamento': simuladorOrcamento,
  'torne-se-parceiro': torneSeParceiro,
}
const PAGINAS_FIXAS: ReadonlyArray<[url: string, textos: () => Promise<string[]>]> = [
  ['/pt/', () => textosDaPagina(INICIO, metadataInicio)],
  ['/pt/cidade/porto/', () => textosDaPagina(CidadePage(params('porto')))],
  ...Object.entries(PAGINAS).map(([nome, { default: pagina, metadata }]): [string, () => Promise<string[]>] =>
    [`/pt/${nome}/`, () => textosDaPagina(pagina(), metadata)]),
  ...guiasDePrecos().map(({ slug }): [string, () => Promise<string[]>] =>
    [`/pt/precos/${slug}/`, () => textosDaPagina(PrecosServicePage(params(slug)))]),
  ['/pt/avaliacoes/', async () => textosDaPagina(avaliacoes.default(), await avaliacoes.generateMetadata())],
]

describe('textes des métiers, des villes, des méthodes, des photos, du blog et de la recherche de l’accueil', () => {
  it.each(FORMAS)('%s', (_, proibido) => {
    expect(TEXTOS.length).toBeGreaterThan(1000)
    expect(TEXTOS.flatMap((t) => t.match(proibido) ?? [])).toEqual([])
  })

  it('blog : pas d’espace avant les deux-points', () => {
    expect(textos(ARTIGOS).flatMap((t) => t.match(ESPACO_ANTES_DE_DOIS_PONTOS) ?? [])).toEqual([])
  })

  it('blog : deux-points, pas une virgule, entre le sujet d’un titre et la suite', () => {
    expect(BLOG_ARTICLES.flatMap((a) => [a.title, a.metaTitle]).filter((t) => /^[^:?]*, [^:]*$/.test(t))).toEqual([])
  })

  it.each(['eletricista', 'canalizador'])('%s : « todos os dias », pour que la description tienne entière dans /llms-full.txt, coupé à 150 caractères', (slug) => {
    expect(SERVICES.find((s) => s.slug === slug)?.metaDesc.replace(' em {city}', '').length).toBeLessThanOrEqual(150)
  })
})

describe('pages fixes : mêmes règles, titres de partage et JSON-LD compris', () => {
  it.each(PAGINAS_FIXAS)('%s', async (_, textosDela) => {
    const lidos = await textosDela()
    expect(lidos.length).toBeGreaterThan(20)
    const proibidos = [...FORMAS.map(([, proibido]) => proibido), ESPACO_ANTES_DE_DOIS_PONTOS]
    expect(proibidos.flatMap((proibido) => lidos.flatMap((t) => t.match(proibido) ?? []))).toEqual([])
  })

  it('accueil : les services repliés sont lus aussi', async () => {
    expect(await textosDaPagina(INICIO)).toContain('Serralharia civil')
  })

  it('accueil : chaque exemple du champ « Tipo de serviço » trouve un service', () => {
    const exemplos = render(INICIO).container.querySelector('input')?.placeholder.replace(/^ex\.: |…$/g, '').split(', ') ?? []
    expect(exemplos).toContain('betonilha')
    expect(exemplos.filter((exemplo) => searchServices(exemplo, 'pt').length === 0)).toEqual([])
  })

  it('accueil : « telhadista » et « ducha », que des visiteurs tapent, trouvent le service sans jamais s’afficher', () => {
    expect(searchServices('Telhadista', 'pt')).toEqual([{ slug: 'toiture', label: 'Telhado', match: 'telhador' }])
    expect(searchServices('ducha', 'pt')).toEqual([{ slug: 'debouchage', label: 'Desentupimento', match: 'duche entupido' }])
    expect(searchServices('telhadis', 'pt')).toEqual(searchServices('Telhadista', 'pt'))
    expect(searchServices('ducha entupida', 'pt')).toEqual(searchServices('ducha', 'pt'))
    expect(searchServices('ducha', 'fr')).toEqual([])
  })
})

describe('gabarits : deux-points entre une annonce et son sujet, « 7 dias por semana »', () => {
  it('hub', async () => {
    const { texto, titulos } = await rendre(HubMetierPage(params('eletricista')))
    expect(titulos).toContain('Eletricista perto de si: escolha o seu concelho')
    expect(titulos).toContain('Perguntas frequentes: Eletricista perto de mim')
    expect(texto).toContain('WhatsApp: urgência')
  })

  it('page par ville, avec les rubriques des articles en toutes lettres', async () => {
    const { texto, titulos, rubricas } = await rendre(ServiceCityPage(params('canalizador-porto')))
    expect(titulos).toContain('Zona de atuação: Porto')
    expect(titulos).toContain('Perguntas frequentes: Canalizador e picheleiro no Porto')
    expect(texto).toContain('WhatsApp: resposta rápida')
    expect(texto).toContain('Serviço 7 dias por semana')
    expect(rubricas).toContain('Canalização')
    expect(rubricas).not.toContain('canalizacao')
  })

  it('/pt/urgencia/', async () => {
    const { texto } = await rendre(UrgenciaPage())
    expect(texto).toContain('URGÊNCIA: 24h, 7 dias por semana')
    expect(texto.match(/WhatsApp: resposta imediata/g)).toHaveLength(2)
    expect(texto).toContain('Descreva a situação e enviamos um profissional imediatamente.')
  })
})
