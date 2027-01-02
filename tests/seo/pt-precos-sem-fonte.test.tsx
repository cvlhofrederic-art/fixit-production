// tests/seo/pt-precos-sem-fonte.test.tsx
//
// Prix sans source du marché portugais (règle 0.2 du plan SEO PT : aucune donnée inventée). Décision du propriétaire du
// 19/12/2026 (« Oui, tout ») : un prix ne se publie que s'il l'a confirmé, avec la mention de l'IVA. Reste le prix réel du
// capoto (53 à 58 € par m² sans IVA, data/seo/local-proof.json, tests/seo/pt-preco-capoto.test.tsx) et, n'étant pas des prix
// de marché, les calculs d'IVA sur un montant d'exemple, les coimas du RJUE, le seuil au-dessus duquel un contrat écrit est
// conseillé et les montants légaux de l'article sur l'alvará. Partout ailleurs, les fourchettes laissent la place à ce qui
// fait varier le prix et au orçamento gratuito : réponses « Quanto custa… » de la grille et des hubs, 23 articles du blog,
// guides /pt/precos/ et leur hub, bloc des guides des pages ville, simulateur de /pt/simulador-orcamento/ (écrit d'abord ici,
// TDD). La garantie de 2 ans des canalizadores reste (rappel du propriétaire du 19/12/2026 : l'équipe VITFIX fait aussi les
// travaux ; sa durée est à lui confirmer). lastmod : DATA_PRECOS_SEM_FONTE sur les pages dont le texte change.

import { describe, it, expect, vi } from 'vitest'
import type { ReactElement } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'

vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

import SimuladorOrcamentoClient from '@/app/pt/simulador-orcamento/SimuladorOrcamentoClient'
import SimuladorOrcamentoPage, { metadata as metadataSimulador } from '@/app/pt/simulador-orcamento/page'
import PrecosHubPage, { metadata as metadataPrecosHub } from '@/app/pt/precos/page'
import PrecosServicePage, { generateMetadata as metadataPrecos, generateStaticParams as guiasPrecos } from '@/app/pt/precos/[slug]/page'
import CityPage from '@/app/pt/cidade/[slug]/page'
import ServiceCityPage from '@/app/pt/servicos/[slug]/page'
import HubMetierPage from '@/app/pt/perto-de-mim/[slug]/page'
import { BLOG_ARTICLES, CITIES, SERVICES, getAllPageCombos, type BlogArticle } from '@/lib/data/seo-pages-data'
import { emConcelho } from '@/lib/seo/pt-artigos'
import { comAuditoriaSeo, comFactosCidades, comFotosEquipa, comPrecosSemFonte, sitemapsPt } from '@/lib/sitemap-pt-pages'
import { DATA_AUDITORIA_SEO, DATA_ENUNCIADOS_CORRIGIDOS, DATA_FONTES_BLOG, DATA_PRECOS_SEM_FONTE, DATA_REGRAS_DIREITO } from '@/lib/seo/pt-datas'

const BASE = 'https://vitfix.io'
const params = (slug: string) => ({ params: Promise.resolve({ slug }) })

/** Montant en euros, sous ses formes courantes : « 30€ », « 30 € », « €30 », « €1.000 », « 1.500 €/m² », « 30 euros ». */
const MONTANTE = /\d\s*€|€\s*\d|\d\s*euros?\b/i
/** Fin de phrase (pas après « : », qui sépare souvent un libellé de son prix). */
const FIM_DE_FRASE = /(?<=[.;!?])\s+/
/** Orçamento gratuito, sous ses tournures (« o orçamento é gratuito », « orçamento gratuito », « Orçamento grátis »). */
const ORCAMENTO_GRATUITO = /or[çc]amento (é )?(gratuito|grátis)/i

/** Métier dont la réponse « Quanto custa… » garde un prix, réel : le capoto. */
const METIER_PRECO_REAL = 'isolamento-termico'

/** Les 23 articles du blog changés par le retrait. */
const ARTIGOS_ALTERADOS = [
  'curto-circuito-o-que-fazer', 'quadro-eletrico-problemas-solucoes', 'humidade-parede-causas-reparacao', 'esquentador-nao-liga-diagnostico',
  'fuga-agua-como-agir', 'disjuntor-dispara-causas', 'canalizador-24-horas-quando-chamar', 'quanto-custa-remodelar-casa-portugal',
  'quanto-custa-remodelar-cozinha', 'quanto-custa-remodelar-casa-de-banho', 'capoto-isolamento-termico-quanto-custa',
  'substituir-banheira-base-duche-preco', 'trocar-caixilharia-preco-portugal', 'desentupir-canos-preco', 'reparar-telhado-preco-portugal',
  'microcimento-casa-de-banho-preco', 'torneira-a-pingar-como-reparar', 'autoclismo-nao-enche-causas', 'teto-a-pingar-o-que-fazer',
  'cano-entupido-como-resolver', 'cheiro-a-esgoto-em-casa', 'manutencao-alojamento-local-airbnb-portugal',
  'programa-gestao-obras-empreiteiro-portugal',
]

/**
 * Montants gardés à dessein, par article : la phrase qui les porte doit répondre au motif. Aucun autre article ne cite de
 * montant.
 */
const MONTANTES_AUTORIZADOS: Readonly<Record<string, RegExp>> = {
  // Prix réel du capoto, sans IVA puis avec IVA.
  'humidade-parede-causas-reparacao': /53 a 58 € por m², sem IVA/,
  'capoto-isolamento-termico-quanto-custa': /53 a 58 € por m², sem IVA|7 950 a 8 700 €, sem IVA/,
  // Calculs d'IVA (23 % contre 6 %) sur un montant d'exemple : de l'arithmétique, pas un prix de marché.
  'quanto-custa-remodelar-casa-portugal': /de IVA/,
  'iva-6-obras-remodelacao-portugal': /IVA|poupança|faturad|pagam/,
  // Coimas du RJUE (DL 555/99, art. 98.º).
  'obras-sem-licenca-portugal': /coima/,
  // Seuils du contrat écrit : conseillé, puis obligatoire (texte : pt-regras-direito.test.ts).
  'como-escolher-empreiteiro-confianca': /contrato escrito|acima de 20 000€, é obrigatório \(Lei n\.º 41\/2015, artigo 26\.º\)/,
  // Plafonds légaux du certificado et des classes d'alvará, coimas (textes : pt-regras-direito.test.ts).
  'empreiteiro-certificado-portugal-alvara-verificar': /Classe [1-9]: |40 000€ sem IVA|classe 1 vai até 200 000€|coima/,
}

/** Textes d'un article tels que la page et le JSON-LD les reprennent. */
const textosDoArtigo = (a: BlogArticle): string[] => [a.title, a.metaTitle, a.metaDesc, a.intro, ...a.sections.flatMap((s) => [s.heading, s.content]), a.ctaText]

/** Phrases d'un texte qui citent un montant. */
const comMontante = (texto: string): string[] => texto.split(FIM_DE_FRASE).filter((f) => MONTANTE.test(f))

/** Promesse de prix qu'un article ne tient plus (« os preços reais praticados em 2026 », « os custos reais »). */
const PROMESSA_DE_PRECOS = /pre[çc]os? (reais|detalhados|atualizados|praticados)|custos? reais|pre[çc]os? (de|para|em) 20\d\d|tabela de pre[çc]os/i
/** Comparaison de prix chiffrée (« 10% a 20% mais económica », « custo 15-20% inferior », « acréscimo de 30% »), hors IVA. */
const COMPARACAO_DE_PRECOS = /\d\s*%[^.;]*\b(mais|menos)\s+(económic|barat|car[oa])|(custo|pre[çc]o|m[ãa]o de obra)[^.;]*\d\s*%\s*(inferior|superior)|(acr[ée]scimo|majora[çc][ãa]o|suplemento)[^.;]*\d\s*%/i

/** Rendu d'une page : phrases visibles (une par élément feuille), texte, JSON-LD, liens et nombre de tableaux. */
async function rendre(page: Promise<ReactElement> | ReactElement) {
  const { container, unmount } = render(await page)
  const jsonLd = Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map((s) => s.textContent ?? '').join('\n')
  // Texte lu sur une copie sans les scripts : React démonte ensuite le DOM tel qu'il l'a rendu.
  const copia = container.cloneNode(true) as HTMLElement
  copia.querySelectorAll('script').forEach((s) => s.remove())
  const blocs = Array.from(copia.querySelectorAll('*'))
    .filter((el) => el.children.length === 0 || el.tagName === 'TR')
    .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim())
  const resultado = {
    texte: (copia.textContent ?? '').replace(/\s+/g, ' '),
    frases: blocs.flatMap((b) => b.split(FIM_DE_FRASE)).filter(Boolean),
    jsonLd,
    hrefs: Array.from(copia.querySelectorAll('a')).map((a) => a.getAttribute('href') ?? ''),
    tabelas: copia.querySelectorAll('table').length,
  }
  unmount()
  return resultado
}

describe('détecteur de montants', () => {
  it('repère les montants sous leurs formes courantes, pas les pourcentages, les durées ni les puissances', () => {
    for (const m of ['entre 30€ e 60€', '40 € – 200 €', '€150-300', '€1.000 a €10.000', '1.500 €/m²', 'cerca de 30 euros']) expect(MONTANTE.test(m), m).toBe(true)
    for (const m of ['IVA a 6%', 'a cada 3-5 anos', 'split de 9000 BTU', '30-40 dB', 'n.º 4']) expect(MONTANTE.test(m), m).toBe(false)
  })

  it('repère les comparaisons de prix chiffrées, pas les taux d’IVA, les économies d’énergie ni les seuils de prudence', () => {
    for (const f of ['A mão de obra é tipicamente 10% a 20% mais económica.', 'O EPS é mais económico (custo 15-20% inferior).', 'O seu custo é 15-25% superior ao EPS.', 'Em preço, o PVC é geralmente 10-20% mais económico.', 'com um acréscimo de 30% a 50%']) expect(COMPARACAO_DE_PRECOS.test(f), f).toBe(true)
    for (const f of ['a diferença entre 23% e 6% de IVA representa cerca de 3 400€', 'pode reduzir os custos de aquecimento entre 25% e 40%', 'até 70% do custo do isolamento', 'Preço mais de 30% abaixo do mercado']) expect(COMPARACAO_DE_PRECOS.test(f), f).toBe(false)
  })
})

describe('simulador de /pt/simulador-orcamento/ (TDD)', () => {
  /** Un pedido par service détecté, avec le nom affiché. */
  const PEDIDOS: Array<[string, string]> = [
    ['Tenho uma fuga de água na casa de banho', 'Canalização'],
    ['A tomada da cozinha não tem corrente', 'Eletricidade'],
    ['Portão de ferro enferrujado', 'Serralharia'],
    ['Pintar a sala e os quartos', 'Pintura'],
    ['Telhado com telhas partidas', 'Telhados'],
    ['Fissura grande na parede', 'Alvenaria'],
    ['Armário de madeira por medida', 'Carpintaria'],
    ['Instalar ar condicionado no quarto', 'Climatização'],
    ['Remodelação completa do apartamento', 'Remodelação'],
    ['Esgoto entupido no quintal', 'Desentupimento'],
  ]

  it.each(PEDIDOS)('« %s » : %s détecté, sans fourchette de prix, ni avant ni après la recherche', (pedido, servico) => {
    const { container } = render(<SimuladorOrcamentoClient />)
    fireEvent.change(container.querySelector('textarea') as HTMLTextAreaElement, { target: { value: pedido } })
    const antes = container.textContent ?? ''
    expect(antes).toContain(`Serviço detetado: ${servico}`)
    expect(comMontante(antes)).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: /Procurar/ }))
    const depois = container.textContent ?? ''
    expect(comMontante(depois)).toEqual([])
    expect(depois).not.toMatch(/indicativ|tempo real|médias Portugal|Portugal 2026/i)
    // Carte du service : son nom, le orçamento gratuito et la confirmation du prix par le profissional après la visite.
    expect(depois).toContain(servico)
    expect(depois).toContain('Orçamento grátis')
    expect(depois).toContain('O profissional confirma o preço após a visita')
    expect(depois).toContain('O orçamento é gratuito e confirmado pelo profissional após a visita.')
  })

  it('en-tête : le simulateur détecte le serviço et la cidade, plus « os preços em tempo real »', () => {
    const { container } = render(<SimuladorOrcamentoClient />)
    expect(container.textContent).toContain('Escreva aquilo de que precisa, em linguagem natural. Detetamos o serviço e a cidade.')
    expect(container.textContent).not.toMatch(/pre[çc]os em tempo real/i)
  })

  it('page : FAQ, métadonnées et JSON-LD sans montant ni simulation d’un prix ; description de 120 à 155 caractères', async () => {
    const { texte, frases, jsonLd } = await rendre(<SimuladorOrcamentoPage />)
    expect(frases.filter((f) => MONTANTE.test(f))).toEqual([])
    expect(MONTANTE.test(jsonLd)).toBe(false)
    expect(jsonLd).not.toMatch(/Simule o orçamento/)
    const descricao = String(metadataSimulador.description)
    for (const d of [descricao, String(metadataSimulador.openGraph?.description)]) {
      expect(MONTANTE.test(d), d).toBe(false)
      expect(d).not.toMatch(/Simule o orçamento/)
    }
    expect(descricao.length).toBeGreaterThanOrEqual(120)
    expect(descricao.length).toBeLessThanOrEqual(155)
    // Questions gardées ; réponses : ce qui fait varier le prix et le orçamento gratuito, sans « suplemento » chiffré.
    expect(texte).toContain('Quanto custa um canalizador em Portugal?')
    expect(texte).toContain('Quanto custa remodelar uma casa de banho?')
    expect(texte).not.toMatch(/suplemento|€\/m²/)
    expect(texte).toContain('Compare perfis e tarifas antes de reservar.')
    expect(texte).toContain('IVA a 6% em certas obras de remodelação e de reabilitação urbana')
  })
})

describe('grille métier x ville et hubs : réponses « Quanto custa… »', () => {
  it('aucune question ni réponse de la FAQ des 21 métiers ne cite de montant, sauf le capoto au prix réel', () => {
    const faqs = SERVICES.flatMap((s) => s.faqs.filter((f) => MONTANTE.test(`${f.question} ${f.answer}`)).map((f) => `${s.slug} : ${f.question}`))
    expect(faqs).toEqual([`${METIER_PRECO_REAL} : Quanto custa aplicar capoto por m²?`])
    // Réponses propres à une ville (serviceCityOverrides[métier].respostas) : le capoto seulement.
    const locais = CITIES.flatMap((c) => Object.entries(c.serviceCityOverrides ?? {})
      .flatMap(([metier, o]) => Object.entries(o.respostas ?? {}).filter(([, r]) => MONTANTE.test(r)).map(([q]) => `${c.slug} : ${metier} : ${q}`)))
    expect(locais).toEqual([
      `ponte-de-lima : ${METIER_PRECO_REAL} : Quanto custa aplicar capoto por m²?`,
      `viana-do-castelo : ${METIER_PRECO_REAL} : Quanto custa aplicar capoto por m²?`,
    ])
  })

  it('chaque métier garde sa question « Quanto custa… » ; la réponse dit ce qui fait varier le prix et le orçamento gratuito', () => {
    for (const s of SERVICES) {
      const faq = s.faqs.find((f) => /quanto custa/i.test(f.question))
      expect(faq, s.slug).toBeDefined()
      if (s.slug === METIER_PRECO_REAL) continue
      expect(faq?.answer, s.slug).toMatch(/[Dd]epende|varia/)
      expect(faq?.answer, s.slug).toMatch(ORCAMENTO_GRATUITO)
    }
  })

  it('pages rendues sans montant : grille de cinq villes et hubs des 20 métiers sans prix réel', async () => {
    for (const slug of ['canalizador-porto', 'pintor-marco-de-canaveses', 'jardineiro-braga', 'carpinteiro-agueda', 'estores-portoes-viana-do-castelo']) {
      const { frases } = await rendre(ServiceCityPage(params(slug)))
      expect(frases.filter((f) => MONTANTE.test(f)), slug).toEqual([])
    }
    for (const s of SERVICES.filter((x) => x.slug !== METIER_PRECO_REAL)) {
      const { frases, texte } = await rendre(HubMetierPage(params(s.slug)))
      expect(frases.filter((f) => MONTANTE.test(f)), s.slug).toEqual([])
      // La date suit ce que le hub affiche : sa réponse « Quanto custa… » (avec « Portugal » pour {city}). Le hub canalizador
      // montre à la place la FAQ du picheleiro et garde sa date.
      const resposta = (s.faqs.find((f) => /quanto custa/i.test(f.question))?.answer ?? '').replace(/\{city\}/g, 'Portugal')
      const exibida = resposta !== '' && texte.includes(resposta)
      expect(exibida, s.slug).toBe(s.slug !== 'canalizador')
      expect(comPrecosSemFonte(`/pt/perto-de-mim/${s.slug}/`, '2026-01-01') === DATA_PRECOS_SEM_FONTE, s.slug).toBe(exibida)
    }
  })
})

describe('blog PT', () => {
  it('montants seulement dans les phrases gardées à dessein (capoto, IVA, coimas, contrat écrit, alvará)', () => {
    const restantes = BLOG_ARTICLES.flatMap((a) => textosDoArtigo(a).flatMap(comMontante)
      .filter((f) => !MONTANTES_AUTORIZADOS[a.slug]?.test(f))
      .map((f) => `${a.slug} : ${f}`))
    expect(restantes).toEqual([])
  })

  it('les montants gardés sont toujours là : la liste blanche ne couvre rien d’absent', () => {
    for (const [slug, motivo] of Object.entries(MONTANTES_AUTORIZADOS)) {
      const artigo = BLOG_ARTICLES.find((a) => a.slug === slug)
      expect(artigo, slug).toBeDefined()
      expect(textosDoArtigo(artigo as BlogArticle).flatMap(comMontante).some((f) => motivo.test(f)), slug).toBe(true)
    }
  })

  it('titres et descriptions sans promesse de prix (« Preços 2026 », « Guia de preços », « com preços »), sauf le capoto, au prix réel', () => {
    const promessas = BLOG_ARTICLES.filter((a) => a.slug !== 'capoto-isolamento-termico-quanto-custa').flatMap((a) => [
      ...[a.title, a.metaTitle].filter((t) => /pre[çc]o/i.test(t)),
      ...[a.metaDesc].filter((t) => /pre[çc]os/i.test(t)),
    ].map((t) => `${a.slug} : ${t}`))
    expect(promessas).toEqual([])
  })

  it('aucune promesse de prix que l’article ne tient plus (« preços reais praticados em 2026 »), introductions et intertitres compris', () => {
    const promessas = BLOG_ARTICLES.flatMap((a) => textosDoArtigo(a).flatMap((t) => t.split(FIM_DE_FRASE))
      .filter((f) => PROMESSA_DE_PRECOS.test(f)).map((f) => `${a.slug} : ${f}`))
    expect(promessas).toEqual([])
  })

  it('aucune comparaison de prix chiffrée, hors IVA, dans les articles ni dans les FAQ de la grille', () => {
    const textos: Array<[string, string]> = [
      ...BLOG_ARTICLES.flatMap((a) => textosDoArtigo(a).map((t): [string, string] => [a.slug, t])),
      ...SERVICES.flatMap((sv) => sv.faqs.map((f): [string, string] => [sv.slug, f.answer])),
    ]
    const comparacoes = textos.flatMap(([slug, t]) => t.split(FIM_DE_FRASE).filter((f) => COMPARACAO_DE_PRECOS.test(f)).map((f) => `${slug} : ${f}`))
    expect(comparacoes).toEqual([])
  })

  it('substituir-banheira-base-duche-preco : comparaison de prix et délai d’attente retirés, garantie et orçamento détaillé gardés', () => {
    const artigo = BLOG_ARTICLES.find((a) => a.slug === 'substituir-banheira-base-duche-preco') as BlogArticle
    const corpo = textosDoArtigo(artigo).join(' ')
    expect(corpo).not.toMatch(/10% a 15% inferiores|prazos de espera/)
    expect(corpo).toContain('Na VITFIX, todos os canalizadores são verificados, dão garantia de 2 anos sobre o trabalho e apresentam orçamento detalhado antes de iniciar, sem surpresas no final.')
  })

  it('programa-gestao-obras-empreiteiro-portugal : plus de section « ROI » aux chiffres inventés', () => {
    const artigo = BLOG_ARTICLES.find((a) => a.slug === 'programa-gestao-obras-empreiteiro-portugal') as BlogArticle
    expect(artigo.sections.map((s) => s.heading)).not.toContain('ROI de um Programa de Gestão')
    expect(textosDoArtigo(artigo).join(' ')).not.toMatch(/ROI|€\s*\d/)
  })
})

describe('guides /pt/precos/ et bloc des pages ville', () => {
  it('hub /pt/precos/ et ses trois guides : ni montant (texte, JSON-LD, métadonnées) ni tableau ; orçamento gratuito ; descriptions de 120 à 155 caractères', async () => {
    const paginas = [
      { caminho: '/pt/precos/', render: await rendre(PrecosHubPage()), meta: metadataPrecosHub },
      ...await Promise.all(guiasPrecos().map(async ({ slug }) => ({
        caminho: `/pt/precos/${slug}/`, render: await rendre(PrecosServicePage(params(slug))), meta: await metadataPrecos(params(slug)),
      }))),
    ]
    expect(paginas).toHaveLength(4)
    for (const { caminho, render: r, meta } of paginas) {
      expect(r.frases.filter((f) => MONTANTE.test(f)), caminho).toEqual([])
      expect(MONTANTE.test(r.jsonLd), caminho).toBe(false)
      const textosMeta = [meta.title, meta.description, meta.openGraph?.title, meta.openGraph?.description].map(String)
      expect(textosMeta.filter((t) => MONTANTE.test(t) || /20\d\d/.test(t)), caminho).toEqual([])
      expect(r.tabelas, caminho).toBe(0)
      expect(r.texte, caminho).not.toMatch(/Tabela de pre[çc]os|Ver tabela|Faixa|Pre[çc]os atualizados|Pre[çc]os indicativos|valores de refer[êe]ncia|mais acess[íi]veis/i)
      expect(r.texte, caminho).toMatch(ORCAMENTO_GRATUITO)
      expect(String(meta.description).length, caminho).toBeGreaterThanOrEqual(120)
      expect(String(meta.description).length, caminho).toBeLessThanOrEqual(155)
    }
    // Certification électrique dite obligatoire pour vendre ou louer : affirmation sans source, retirée comme sur les pages
    // Porto (audit SEO de décembre 2026).
    expect(paginas.find((p) => p.caminho === '/pt/precos/eletricista/')?.render.texte).not.toMatch(/obrigat[óo]ri[ao][^.]*(venda|arrendamento)/i)
  })

  it('pages ville : bloc « Preços e orçamentos » sans fourchette ; liens vers les trois guides gardés', async () => {
    for (const slug of ['penafiel', 'porto', 'marco-de-canaveses', 'viana-do-castelo']) {
      const city = CITIES.find((c) => c.slug === slug)
      expect(city, slug).toBeDefined()
      const r = await rendre(CityPage(params(slug)))
      expect(r.frases.filter((f) => MONTANTE.test(f)), slug).toEqual([])
      expect(r.texte, slug).not.toMatch(/Faixa|Tabela de pre[çc]os|Ver tabela/)
      expect(r.texte, slug).toContain(`Preços e orçamentos ${emConcelho(city?.name ?? '')}`)
      for (const guia of ['canalizador', 'eletricista', 'pintor']) expect(r.hrefs, `${slug} → ${guia}`).toContain(`/pt/precos/${guia}/`)
    }
  })
})

describe('lastmod', () => {
  it('DATA_PRECOS_SEM_FONTE sur les 480 pages de la grille et les 19 hubs qui affichent une réponse de prix changée, les 24 pages ville, /pt/precos/ et ses guides, le simulateur, le plan du site et 10 des 23 articles changés, et seulement elles ; l’index du blog, le simulateur et les treize autres articles, changés depuis, portent une date plus récente', () => {
    const g = sitemapsPt(BASE)
    const chemin = (u: { url: string }) => u.url.replace(BASE, '')
    const alteradas = (liste: Array<{ url: string }>) => liste.map(chemin).filter((c) => comPrecosSemFonte(c, '') === DATA_PRECOS_SEM_FONTE).sort((a, b) => a.localeCompare(b))
    const grelha = new Set(getAllPageCombos().filter((c) => c.service.slug !== METIER_PRECO_REAL).map((c) => `/pt/servicos/${c.slug}/`))
    expect(grelha.size).toBe(480)
    expect(alteradas(g.servicos)).toEqual([...grelha].sort((a, b) => a.localeCompare(b)))
    // isolamento-termico : la carte « Artigos úteis » de trocar-caixilharia change de titre, une ancre seule ; date gardée.
    expect(alteradas(g.servicos).filter((c) => c.startsWith(`/pt/servicos/${METIER_PRECO_REAL}-`))).toEqual([])
    // Hubs : ceux qui affichent leur réponse « Quanto custa… », donc ni isolamento-termico ni canalizador (FAQ du picheleiro).
    expect(alteradas(g.hubs)).toEqual(SERVICES.filter((s) => s.slug !== METIER_PRECO_REAL && s.slug !== 'canalizador').map((s) => `/pt/perto-de-mim/${s.slug}/`).sort((a, b) => a.localeCompare(b)))
    expect(alteradas(g.hubs)).toHaveLength(19)
    expect(alteradas(g.cidades)).toEqual(CITIES.map((c) => `/pt/cidade/${c.slug}/`).sort((a, b) => a.localeCompare(b)))
    expect(alteradas(g.paginas)).toEqual(['/pt/mapa-do-site/', '/pt/precos/', '/pt/precos/canalizador/', '/pt/precos/eletricista/', '/pt/precos/pintor/', '/pt/simulador-orcamento/'])
    expect(alteradas(g.blog)).toEqual(['/pt/blog/'])
    // Le sitemap donne à chacune cette date, sauf aux pages changées depuis : l’index du blog (introductions), le simulateur
    // (avantages fiscaux de sa FAQ), les pages ville et les introductions dont un fait a été corrigé (comFactosCidades), les hubs aux photos plus récentes.
    const alteradasDepois: Readonly<Record<string, string>> = { '/pt/blog/': DATA_FONTES_BLOG, '/pt/simulador-orcamento/': DATA_REGRAS_DIREITO }
    const todas = Object.values(g).flat()
    for (const u of todas.filter((x) => comPrecosSemFonte(chemin(x), '') === DATA_PRECOS_SEM_FONTE)) expect(u.lastModified, chemin(u)).toBe(alteradasDepois[chemin(u)] ?? comFotosEquipa(chemin(u), comFactosCidades(chemin(u), DATA_PRECOS_SEM_FONTE)))
    // Articles : par leur dateModified. Treize des 23 ont changé depuis : huit d’introduction (DATA_FONTES_BLOG,
    // pt-blog-fontes.test.ts), deux de règle de droit (DATA_REGRAS_DIREITO) et trois d’énoncé faux
    // (DATA_ENUNCIADOS_CORRIGIDOS, pt-regras-direito.test.ts).
    const dataDe = (slug: string) => BLOG_ARTICLES.find((a) => a.slug === slug)?.dateModified
    const redatados = ARTIGOS_ALTERADOS.filter((slug) => dataDe(slug) !== DATA_PRECOS_SEM_FONTE)
    expect(redatados.filter((s) => dataDe(s) === DATA_FONTES_BLOG)).toHaveLength(8)
    expect(redatados.filter((s) => dataDe(s) === DATA_REGRAS_DIREITO)).toHaveLength(2)
    expect(redatados.filter((s) => dataDe(s) === DATA_ENUNCIADOS_CORRIGIDOS)).toHaveLength(3)
    expect(redatados).toHaveLength(13)
    expect(BLOG_ARTICLES.filter((a) => a.dateModified === DATA_PRECOS_SEM_FONTE).map((a) => a.slug).sort((a, b) => a.localeCompare(b))).toEqual(ARTIGOS_ALTERADOS.filter((s) => !redatados.includes(s)).sort((a, b) => a.localeCompare(b)))
    for (const slug of ARTIGOS_ALTERADOS) expect(g.blog.find((u) => u.url === `${BASE}/pt/blog/${slug}/`)?.lastModified, slug).toBe(dataDe(slug))
    // Ailleurs, aucune URL ne prend cette date, sauf une page de l'audit SEO de décembre 2026 mise en production le même jour.
    const memeJourAuditoria = (c: string) => (DATA_PRECOS_SEM_FONTE as string) === DATA_AUDITORIA_SEO && comAuditoriaSeo(c, '') === DATA_AUDITORIA_SEO
    const autres = todas.map(chemin).filter((c, i) => todas[i].lastModified === DATA_PRECOS_SEM_FONTE
      && comPrecosSemFonte(c, '') !== DATA_PRECOS_SEM_FONTE && !ARTIGOS_ALTERADOS.some((s) => c === `/pt/blog/${s}/`) && !memeJourAuditoria(c))
    expect(autres).toEqual([])
    expect(DATA_PRECOS_SEM_FONTE >= DATA_AUDITORIA_SEO).toBe(true)
    expect(comPrecosSemFonte('/pt/precos/', '2099-01-01')).toBe('2099-01-01')
    expect(comPrecosSemFonte('/pt/servicos/', '2026-01-01')).toBe('2026-01-01')
  })
})
