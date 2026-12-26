/**
 * Phase 1 du plan SEO PT (hygiène technique, docs/seo/pt-inventaire.md) : garde-fous sur ce que
 * la phase a changé, pour que les phases suivantes ne le défassent pas.
 *
 * 1.1 sitemaps PT découpés par modèle, une URL dans un seul fichier, /sitemap/1.xml en 410 ;
 * 1.2 anciens articles en 410 (middleware) ou 301 vers l'équivalent (tests/next-config-routage-opennext) ;
 * 1.3 entité unique #business avec adresse réelle, NIF et téléphone PT ;
 * 1.4 titres sans marque (le template de app/pt/layout.tsx l'ajoute une fois), ≤ 65 caractères ;
 * 1.5 pas d'hreflang sur la grille (aucune page FR équivalente), x-default sur /fr/ ;
 * 1.6 JSON-LD : Service + BreadcrumbList (+ WebPage), plus de FAQPage, HowTo, LocalBusiness par ville ;
 * 1.7 robots.txt : /api/og/ (image sociale) autorisé malgré « Disallow: /api/ ».
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Metadata } from 'next'
import { NextRequest } from 'next/server'
import { BLOG_ARTICLES, CITIES, SERVICES, getAllPageCombos } from '@/lib/data/seo-pages-data'
import { tituloComCidade, METIERS_URGENCIA, URGENCIA_NO_TEXTO, fraseUrgenciasEncabecado, URGENCIAS_FRASE, URGENCIAS_TEXTO } from '@/lib/seo/pt-meta'
import { QUALIFICATIVO_SERVICO, DISTRITOS_PICHELEIRO, nomeServicoNaCidade, substituirCidade, concelhoComArtigo, concelhoInicioFrase, concelhosDaGrelha } from '@/lib/seo/pt-meta'
import {
  SUFIXO_MARCA, TITULO_MAX, DESCRICAO_MAX, tituloBlog, nomeDistrito,
  tituloServico, descricaoServico,
  tituloPertoDeMim, descricaoPertoDeMim, tituloCidade, descricaoCidade, zonaGrelhaCurta,
} from '@/lib/seo/pt-meta'
import { grafo, noFilAriane, noServicoLocal, noServicoRegional, noWebPage, areaServidaPt } from '@/lib/seo/pt-schemas'
import { ENTITE_PT, ADRESSE_PT_TEXTE, TELEFONE_PT_TEXTE } from '@/lib/seo/entite-pt'
import { FICHIERS_SITEMAP_PT, comAuditoriaSeo, comFactosCidades, comPrecosSemFonte, sitemapsPt, urlsFichiersSitemapPt, dataLote1, dataLigacoesConcelho, dataLigacoesGrelhaConcelho, comChantiersGrelha, comFotosEquipa, type GroupeSitemapPt } from '@/lib/sitemap-pt-pages'
import { DATA_AUDITORIA_SEO, DATA_CIDADE_AGUEDA_LOCALIDADES, DATA_CORRECOES_FAQ, DATA_ENUNCIADOS_CORRIGIDOS, DATA_FASE_1, DATA_FASE_2, DATA_FASE_3, DATA_FASE_3_LOT_1, DATA_FONTES_BLOG, DATA_LIGACOES_DISTRITO, DATA_PAGINAS_AGUEDA, DATA_PONTE_DE_LIMA, DATA_PRECO_CAPOTO, DATA_PRECOS_PINTOR, DATA_PRECOS_SEM_FONTE, DATA_REGRAS_DIREITO, DATA_VIANA_DO_CASTELO, DATA_ZONA_DISTRITOS, DATAS_PT } from '@/lib/seo/pt-datas'
import { SERVICOS_DISTRITO, cobreDistrito, dataLigacoesServicos, servicosDistritoLigados, servicosDistritoRelacionados } from '@/lib/data/pt-servicos-distrito'
import { SERVICOS_CONCELHO } from '@/lib/data/pt-servicos-concelho'

vi.mock('@/lib/supabase-server-component', () => ({ createServerSupabaseClient: vi.fn() }))
// Pages à generateMetadata par locale (cookie, sans x-locale) : branche PT.
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (nom: string) => (nom === 'locale' ? { name: 'locale', value: 'pt' } : undefined) }),
  headers: async () => new Headers(),
}))

const BASE = process.env.NEXT_PUBLIC_APP_URL || 'https://vitfix.io'
const TITULO_MIN = 35 // Plancher du test T6 (scripts/seo/pt-tests.mjs), marque comprise.
const DESCRICAO_MIN = 120

// Imports statiques (vite n'accepte pas un chemin de module entièrement dynamique).
// Phase 2 SEO PT : plus de route urgencia/[slug] ; perto-de-mim/[slug] ne sert que les 21 hubs métier.
const ROUTES_GRILLE = {
  servicos: () => import('@/app/pt/servicos/[slug]/page'),
  'perto-de-mim': () => import('@/app/pt/perto-de-mim/[slug]/page'),
  cidade: () => import('@/app/pt/cidade/[slug]/page'),
}
const HUBS = {
  servicos: () => import('@/app/pt/servicos/page'),
  urgencia: () => import('@/app/pt/urgencia/page'),
  'perto-de-mim': () => import('@/app/pt/perto-de-mim/page'),
  cidade: () => import('@/app/pt/cidade/page'),
}
const ROUTES_SITEMAP: Record<GroupeSitemapPt, () => Promise<{ GET: () => Response | Promise<Response> }>> = {
  servicos: () => import('@/app/pt/sitemap-servicos.xml/route'),
  hubs: () => import('@/app/pt/sitemap-hubs.xml/route'),
  cidades: () => import('@/app/pt/sitemap-cidades.xml/route'),
  blog: () => import('@/app/pt/sitemap-blog.xml/route'),
  paginas: () => import('@/app/pt/sitemap-paginas.xml/route'),
}
// Pages PT à métadonnées statiques (title string) : la marque est ajoutée par le template du layout.
const PAGES_STATIQUES = {
  '/pt/': () => import('@/app/pt/page'),
  '/pt/servicos/': () => import('@/app/pt/servicos/page'),
  '/pt/urgencia/': () => import('@/app/pt/urgencia/page'),
  '/pt/perto-de-mim/': () => import('@/app/pt/perto-de-mim/page'),
  '/pt/cidade/': () => import('@/app/pt/cidade/page'),
  '/pt/blog/': () => import('@/app/pt/blog/page'),
  '/pt/precos/': () => import('@/app/pt/precos/page'),
  '/pt/especialidades/': () => import('@/app/pt/especialidades/page'),
  '/pt/condominio/': () => import('@/app/pt/condominio/page'),
  '/pt/profissionais-verificados/': () => import('@/app/pt/profissionais-verificados/page'),
  '/pt/como-funciona/': () => import('@/app/pt/como-funciona/page'),
  '/pt/torne-se-parceiro/': () => import('@/app/pt/torne-se-parceiro/page'),
  '/pt/simulador-orcamento/': () => import('@/app/pt/simulador-orcamento/page'),
  '/pt/sobre/': () => import('@/app/pt/sobre/page'),
  '/pt/sobre/ (layout)': () => import('@/app/pt/sobre/layout'),
  '/pt/pesquisar/': () => import('@/app/pt/pesquisar/page'),
  '/pt/pesquisar/ (layout)': () => import('@/app/pt/pesquisar/layout'),
  '/pt/avaliacoes/': () => import('@/app/pt/avaliacoes/page'),
  '/pt/mapa-do-site/': () => import('@/app/pt/mapa-do-site/page'),
  '/pt/mercados/publicar/': () => import('@/app/pt/mercados/publicar/page'),
  '/pt/avisos-legais/': () => import('@/app/pt/avisos-legais/page'),
  '/pt/termos/': () => import('@/app/pt/termos/page'),
  '/pt/privacidade/': () => import('@/app/pt/privacidade/page'),
  '/pt/politica-cookies/': () => import('@/app/pt/politica-cookies/page'),
}

function fichiersSous(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return fichiersSous(chemin)
    return /\.(ts|tsx)$/.test(nom) ? [chemin] : []
  })
}

describe('1.3 entité unique : adresse réelle, NIF et téléphone PT', () => {
  it('ENTITE_PT porte le NIF, le téléphone PT et l’adresse postale fournie par le propriétaire', () => {
    expect(ENTITE_PT.id).toBe('https://vitfix.io/#business')
    expect(ENTITE_PT.nif).toBe('276873297')
    expect(ENTITE_PT.taxID).toBe('PT276873297')
    expect(ENTITE_PT.telephone).toBe('+351912014971')
    expect(TELEFONE_PT_TEXTE).toBe('+351 912 014 971')
    expect(ENTITE_PT.adresse).toEqual({
      '@type': 'PostalAddress',
      streetAddress: 'Av. Dr. Artur Melo e Castro 109',
      postalCode: '4630-204',
      addressLocality: 'Marco de Canaveses',
      addressRegion: 'Porto',
      addressCountry: 'PT',
    })
    expect(ADRESSE_PT_TEXTE).toBe('Av. Dr. Artur Melo e Castro 109, 4630-204 Marco de Canaveses')
  })

  it('le nœud #business de la coquille racine (components/common/CoquilleRacine.tsx) utilise cette adresse et les concelhos de la grille en areaServed', () => {
    const layout = readFileSync(join(process.cwd(), 'components', 'common', 'CoquilleRacine.tsx'), 'utf8')
    expect(layout).toContain('ENTITE_PT.adresse')
    expect(layout).toContain('areaServidaPt()')
    // 22 concelhos, plus Ponte de Lima depuis le 06/12/2026 et Viana do Castelo depuis le 15/12/2026.
    expect(areaServidaPt()).toHaveLength(24)
    expect(areaServidaPt()).toHaveLength(CITIES.length)
    expect(areaServidaPt()[0]).toEqual({
      '@type': 'City',
      name: CITIES[0].name,
      containedInPlace: { '@type': 'AdministrativeArea', name: `Distrito ${nomeDistrito(CITIES[0].distrito)}` },
    })
    // Nom officiel : « Distrito do Porto » (article), « Distrito de Braga », « Distrito de Aveiro ».
    expect(nomeDistrito('Porto')).toBe('do Porto')
    expect(nomeDistrito('Aveiro')).toBe('de Aveiro')
    expect(areaServidaPt().map((c) => c.containedInPlace.name)).not.toContain('Distrito de Porto')
  })

  it('les avisos legais affichent le siège', () => {
    const page = readFileSync(join(process.cwd(), 'app', 'pt', 'avisos-legais', 'page.tsx'), 'utf8')
    expect(page).toContain('ADRESSE_PT_TEXTE')
  })
})

// Phase 2 SEO PT : la grille indexable est 462 servicos + 21 hubs métier + 22 pages ville (505 pages) ;
// urgencia et perto-de-mim métier x ville répondent 301 vers servicos (data/seo/pt-redirects.csv).
describe('1.4 titres et descriptions de la grille (549 pages depuis Viana do Castelo, 15/12/2026)', () => {
  const titres: Array<[string, string]> = [
    ...getAllPageCombos().map((c): [string, string] => [`servicos/${c.slug}`, tituloServico(c.service, c.city)]),
    ...SERVICES.map((s): [string, string] => [`perto-de-mim/${s.slug}`, tituloPertoDeMim(s.name, s.slug)]),
    ...CITIES.map((c): [string, string] => [`cidade/${c.slug}`, tituloCidade(c)]),
  ]
  const descriptions: Array<[string, string]> = [
    ...getAllPageCombos().map((c): [string, string] => [`servicos/${c.slug}`, descricaoServico(c.service, c.city)]),
    ...SERVICES.map((s): [string, string] => [`perto-de-mim/${s.slug}`, descricaoPertoDeMim(s.name, s.slug)]),
    ...CITIES.map((c): [string, string] => [`cidade/${c.slug}`, descricaoCidade(c, SERVICES.length)]),
  ]

  it('couvre les 504 + 21 + 24 pages (21 métiers x 24 villes, hubs, pages ville)', () => {
    expect(CITIES).toHaveLength(24)
    expect(titres).toHaveLength(21 * 24 + 21 + 24)
    expect(new Set(titres.map(([chemin]) => chemin)).size).toBe(titres.length)
  })

  it('aucun titre ne contient la marque (le template l’ajoute une fois) ni ne dépasse 65 caractères marque comprise', () => {
    const fautifs = titres
      .filter(([, t]) => /vitfix/i.test(t) || t.length + SUFIXO_MARCA.length > TITULO_MAX || t.length + SUFIXO_MARCA.length < TITULO_MIN || /[\s,;:·\-–]$/.test(t))
      .map(([chemin, t]) => `${chemin} : « ${t} » (${t.length + SUFIXO_MARCA.length})`)
    expect(fautifs).toEqual([])
  })

  it('le nom de la ville est toujours entier dans le titre (jamais « em Marco de | VITFIX »)', () => {
    const avecCidade: Array<[string, string, string]> = [
      ...getAllPageCombos().map((c): [string, string, string] => [`servicos/${c.slug}`, tituloServico(c.service, c.city), c.city.name]),
      ...CITIES.map((c): [string, string, string] => [`cidade/${c.slug}`, tituloCidade(c), c.name]),
    ]
    expect(avecCidade).toHaveLength(21 * 24 + 24)
    const fautifs = avecCidade.filter(([, t, cidade]) => !t.includes(` ${cidade}`) || /\b(e|de|do|da)\s+(em|urgente|perto)\b/.test(t)).map(([chemin, t]) => `${chemin} : « ${t} »`)
    expect(fautifs).toEqual([])
    // Cas limites : métier long x ville composée, le métier est raccourci, jamais la ville.
    const estores = SERVICES.find((s) => s.slug === 'estores-portoes')!
    const marco = CITIES.find((c) => c.slug === 'marco-de-canaveses')!
    expect(tituloServico(estores, marco)).toContain(' em Marco de Canaveses')
    expect(tituloComCidade('Estores e Portões Automáticos', 'urgente em', 'Marco de Canaveses')).toBe('Estores e Portões urgente em Marco de Canaveses')
    expect(tituloComCidade('Estores e Portões Automáticos', 'perto de mim em', 'Vila Nova de Gaia')).toBe('Estores e Portões perto de mim em Vila Nova de Gaia')
  })

  it('aucune description ne compte les freguesias ni ne dit « distrito de Porto »', () => {
    expect(descriptions.filter(([, d]) => /\d+ freguesias/.test(d) || /distrito de Porto/.test(d))).toEqual([])
    expect(descriptions.filter(([, d]) => /distrito do Porto/.test(d)).length).toBeGreaterThan(300)
  })

  it('les titres sont uniques dans chaque modèle et entre modèles', () => {
    const doublons = [...titres.reduce((m, [, t]) => m.set(t, (m.get(t) ?? 0) + 1), new Map<string, number>())]
      .filter(([, n]) => n > 1)
    expect(doublons).toEqual([])
  })

  it('chaque description tient en 155 caractères, cite la ville ou la zone et un fait réel (grille : service rendu ; pages ville : services et numéro ; hubs : zone)', () => {
    // Grille : depuis l'audit SEO de décembre 2026, le service rendu (QUALIFICATIVO_SERVICO, « fugas e entupimentos ») au lieu
    // de la population, qui n'aidait pas la personne qui cherche un profissional ; pages ville : le nombre de services et le
    // numéro de téléphone, au lieu de la population aussi.
    // Hubs : quand la zone chiffrée (« 24 concelhos do Porto, Braga, Aveiro e Viana do Castelo ») ne laisse pas la place au
    // numéro de téléphone, la zone nommée (« Porto, Braga, Aveiro e Viana do Castelo ») tient lieu de fait (descricaoPertoDeMim).
    const metierDe = new Map(getAllPageCombos().map((c) => [`servicos/${c.slug}`, c.service.slug]))
    const fait = (chemin: string, d: string) => {
      const metier = metierDe.get(chemin)
      if (metier) return d.includes(`: ${QUALIFICATIVO_SERVICO[metier]}.`) && !/habitantes/.test(d)
      if (chemin.startsWith('cidade/')) return d.includes(`: ${SERVICES.length} serviços, de eletricista a telhador.`) && d.includes(TELEFONE_PT_TEXTE) && !/habitantes/.test(d)
      return /(freguesias|concelhos)/.test(d) || (chemin.startsWith('perto-de-mim/') && d.includes(zonaGrelhaCurta()))
    }
    const fautives = descriptions
      .filter(([chemin, d]) => d.length > DESCRICAO_MAX || d.length < DESCRICAO_MIN || !fait(chemin, d))
      .map(([chemin, d]) => `${chemin} : « ${d} » (${d.length})`)
    expect(fautives).toEqual([])
    // Jamais « Poda e Abate de Árvores no Porto: poda e abate. » ni « Telhado e Cobertura no Porto: reparação de telhados. » :
    // aucun mot du qualificatif, au titre comme à la description (cinq lettres ou plus), n'est contenu dans le nom du métier (« árvore » pour
    // « Árvores ») ni n'est un mot du nom suivi d'un -s (« telhados » pour « Telhado ») ; les autres pluriels (« portão » pour
    // « Portões ») ne sont pas vus.
    const repeteMetier = (s: { slug: string; name: string }) => {
      const nome = s.name.toLowerCase()
      return QUALIFICATIVO_SERVICO[s.slug].toLowerCase().split(/[\s,]+/)
        .some((m) => m.length >= 5 && (nome.includes(m) || nome.split(/\s+/).includes(m.replace(/s$/, ''))))
    }
    expect(SERVICES.filter(repeteMetier).map((s) => s.slug)).toEqual([])
    const porto = CITIES.find((c) => c.slug === 'porto')!
    expect(descricaoServico(SERVICES.find((s) => s.slug === 'poda-arvores')!, porto)).toMatch(/^Poda e Abate de Árvores no Porto: remoção de cepos\. /)
    expect(descricaoServico(SERVICES.find((s) => s.slug === 'telhador')!, porto)).toMatch(/^Telhado e Cobertura no Porto: reparação de telhas\. /)
    // Titres : même qualificatif depuis les décisions de l'audit (« : poda e abate, 24h » et « : reparação de telhados, 24h » avant).
    expect(tituloServico(SERVICES.find((s) => s.slug === 'poda-arvores')!, porto)).toBe('Poda e Abate de Árvores no Porto: remoção de cepos, 24h')
    expect(tituloServico(SERVICES.find((s) => s.slug === 'telhador')!, porto)).toBe('Telhado e Cobertura no Porto: reparação de telhas, 24h')
  })

  it('les descriptions sont uniques', () => {
    const doublons = [...descriptions.reduce((m, [, d]) => m.set(d, (m.get(d) ?? 0) + 1), new Map<string, number>())]
      .filter(([, n]) => n > 1)
    expect(doublons).toEqual([])
  })

  it('audit SEO de décembre 2026 : « no Porto », « na Maia », « na Trofa », « na Póvoa de Varzim » ; « Canalizador e picheleiro » dans les distritos du Nord', () => {
    expect([...titres, ...descriptions].filter(([, t]) => /\bem (Porto|Maia|Trofa|Póvoa de Varzim)\b/.test(t))).toEqual([])
    const porto = CITIES.find((c) => c.slug === 'porto')!
    expect(tituloServico(SERVICES.find((s) => s.slug === 'pintor')!, porto)).toBe('Pintor no Porto: interior e exterior, 24h')
    expect(tituloCidade(porto)).toMatch(/^Serviços para casa no Porto\b/)
    expect(descricaoCidade(CITIES.find((c) => c.slug === 'maia')!, SERVICES.length)).toMatch(/^Profissionais na Maia \(distrito do Porto\)/)
    // Marco de Canaveses garde « em », comme seo-portugal/CLAUDE.md, dans les titres, les H1 et les textes (décision du
    // 19/12/2026) : ni « no » ni « do Marco de Canaveses » dans les données des pages.
    expect(JSON.stringify([CITIES, SERVICES, BLOG_ARTICLES])).not.toMatch(/\b(no|do) Marco de Canaveses/)
    expect(tituloServico(SERVICES.find((s) => s.slug === 'pintor')!, CITIES.find((c) => c.slug === 'marco-de-canaveses')!)).toContain(' em Marco de Canaveses')
    // Textes des métiers (H1, sous-titres, encarts) : chaque « {city} » suit « em », que substituirCidade accorde.
    const avant = JSON.stringify(SERVICES).split('{city}').slice(0, -1)
    expect(avant.length).toBeGreaterThan(150)
    expect(avant.filter((texte) => !texte.endsWith('em '))).toEqual([])
    expect(substituirCidade('Canalizador em {city}', 'Porto')).toBe('Canalizador no Porto')
    expect(substituirCidade('Urgência em {city}? Ligue: {city}', 'Póvoa de Varzim')).toBe('Urgência na Póvoa de Varzim? Ligue: Póvoa de Varzim')
    expect(substituirCidade('Canalizador em {city}', 'Penafiel')).toBe('Canalizador em Penafiel')
    expect([concelhoComArtigo('Porto'), concelhoInicioFrase('Maia'), concelhoInicioFrase('Baião')]).toEqual(['o Porto', 'A Maia', 'Baião'])
    // « Canalizador e picheleiro » : titre, H1 (nomeServicoNaCidade) et description des pages canalizador du Nord, jamais
    // dans le distrito de Aveiro ni pour un autre métier.
    const canalizador = SERVICES.find((s) => s.slug === 'canalizador')!
    const norte = CITIES.filter((c) => DISTRITOS_PICHELEIRO.includes(c.distrito))
    expect(norte).toHaveLength(21)
    expect(CITIES.filter((c) => tituloServico(canalizador, c).startsWith('Canalizador e picheleiro ')).map((c) => c.slug)).toEqual(norte.map((c) => c.slug))
    expect(CITIES.filter((c) => descricaoServico(canalizador, c).startsWith('Canalizador e picheleiro ')).map((c) => c.slug)).toEqual(norte.map((c) => c.slug))
    expect(nomeServicoNaCidade(SERVICES.find((s) => s.slug === 'pintor')!, porto)).toBe('Pintor')
    expect(canalizador.heroTitle.startsWith(canalizador.name)).toBe(true)
  })

  it('les gabarits de la grille, des pages ville, des hubs, des prix et des pages concelho n’écrivent plus « em » ni « de » en dur devant le nom de la ville', () => {
    const gabarits = [
      'app/pt/servicos/[slug]/page.tsx', 'app/pt/cidade/[slug]/page.tsx', 'app/pt/perto-de-mim/[slug]/page.tsx', 'app/pt/precos/[slug]/page.tsx',
      'components/seo/CityChallengesSection.tsx', 'components/seo/CityLandmarksSection.tsx', 'components/seo/NotableFreguesiasSection.tsx',
      'components/seo/PaginaServicoConcelho.tsx', 'components/seo/PaginaConcelhoServicoDistrito.tsx', 'components/seo/servico-distrito-partilhado.tsx',
    ]
    const ler = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
    expect(gabarits.filter((f) => /\b(em|de) \$?\{(city|c|nc)\.name\}/.test(ler(f)))).toEqual([])
    // Simulateur d'orçamento : article du concelho détecté dans le message WhatsApp (« no Porto »), par lib/seo/pt-artigos.ts,
    // jamais par lib/seo/pt-meta.ts (CITIES) dans ce composant client.
    const simulador = ler('app/pt/simulador-orcamento/SimuladorOrcamentoClient.tsx')
    expect(simulador).not.toMatch(/ em \$\{detectedCity\}/)
    expect(simulador).toContain('emConcelho(detectedCity)')
    expect(simulador).not.toContain('@/lib/seo/pt-meta')
  })

  // Lot 1 SEO PT : un chemin de la grille ou de hub relève-t-il d'un métier d'urgence ?
  const metierUrgencia = (chemin: string) => [...METIERS_URGENCIA].some((m) => chemin === `perto-de-mim/${m}` || chemin.startsWith(`servicos/${m}-`))

  it('lot 1 : « Urgências 24/7. » dans la description des métiers d’urgence seulement (pages métier x ville et hubs), jamais sur les pages ville ; le numéro de téléphone dans les 549 descriptions depuis les décisions de l’audit SEO de décembre 2026', () => {
    expect(descriptions.filter(([chemin, d]) => metierUrgencia(chemin) !== d.includes(URGENCIAS_TEXTO))).toEqual([])
    expect(descriptions.filter(([chemin, d]) => chemin.startsWith('cidade/') && /urg/i.test(d))).toEqual([])
    // Les 21 hubs portent le numéro depuis l'ajout de Ponte de Lima (06/12/2026) : zone de la grille plus courte si la
    // place manque (descricaoPertoDeMim).
    expect(descriptions.filter(([chemin, d]) => chemin.startsWith('perto-de-mim/') && !d.includes('+351 912 014 971')).map(([chemin]) => chemin)).toEqual([])
    // Compte exact (467 avant le lot 1, 479 sur 505 avant Ponte de Lima, 500 sur 527 avant Viana do Castelo, 513 sur 549 avant
    // l'audit SEO de décembre 2026, 515 après son premier lot, 549 depuis ses décisions) : à mettre à jour si la grille ou une
    // phrase de contact change.
    expect(descriptions.filter(([, d]) => d.includes('+351 912 014 971'))).toHaveLength(549)
    // Hors Viana do Castelo : 500 jusqu'à l'audit de décembre 2026, 494 après son premier lot, 527 depuis ses décisions (les
    // 23 pages ville, qui n'avaient jamais eu le numéro, et dix pages de la grille).
    expect(descriptions.filter(([chemin, d]) => !chemin.endsWith('viana-do-castelo') && d.includes('+351 912 014 971'))).toHaveLength(527)
    // Grille seule : le numéro dans les 504 descriptions depuis les décisions de l'audit (494 après son premier lot). Les dix
    // pages qui le perdaient faute de place, six de Ponte de Lima, au distrito long, et quatre estores-portoes de villes au
    // nom long, l'ont retrouvé : le distrito saute quand il prend la place du numéro (descricaoServico), et seulement alors.
    expect(descriptions.filter(([chemin, d]) => chemin.startsWith('servicos/') && !d.includes('+351 912 014 971')).map(([chemin]) => chemin)).toEqual([])
    const ponteDeLima = CITIES.find((c) => c.slug === 'ponte-de-lima')!
    expect(descricaoServico(SERVICES.find((s) => s.slug === 'canalizador')!, ponteDeLima)).not.toContain('(distrito')
    expect(descricaoServico(SERVICES.find((s) => s.slug === 'pintor')!, ponteDeLima)).toContain('(distrito de Viana do Castelo)')
  })

  it('lot 1 : « 24h » en qualificatif de titre des métiers d’urgence (« Eletricista em Penafiel: avarias, quadros e tomadas, 24h »), jamais dans les autres', () => {
    const titulosGrelha: Array<[string, string]> = [
      ...getAllPageCombos().map((c): [string, string] => [`servicos/${c.slug}`, tituloServico(c.service, c.city)]),
      ...SERVICES.map((s): [string, string] => [`perto-de-mim/${s.slug}`, tituloPertoDeMim(s.name, s.slug)]),
    ]
    expect(titulosGrelha.filter(([chemin, t]) => !metierUrgencia(chemin) && /24h|urgência/i.test(t))).toEqual([])
    const urgencia = titulosGrelha.filter(([chemin]) => metierUrgencia(chemin))
    expect(urgencia.length).toBe(21 * 24 + 21)
    // Les 525 titres portent « 24h » (441 sur 483 avant Ponte de Lima, 06/12/2026 ; 459 sur 504 avant Viana do Castelo,
    // 15/12/2026 ; 474 sur 525 avant l'audit SEO de décembre 2026, qui ajoute « , 24h » sans qualificatif aux titres où ni
    // le qualificatif suivi de « , 24h » ni « urgências 24h » ne tiennent, dont cinq titres « Canalizador e picheleiro » ;
    // 524 après son premier lot, le hub estores-portoes, où « urgências 24h » ne tient pas, recevant ce palier avec ses
    // décisions). Compte exact, à mettre à jour si la grille ou un qualificatif change.
    expect(urgencia.filter(([, t]) => t.includes('24h'))).toHaveLength(525)
    expect(tituloPertoDeMim('Estores e Portões Automáticos', 'estores-portoes')).toBe('Estores e Portões Automáticos perto de mim, 24h')
    const penafiel = CITIES.find((c) => c.slug === 'penafiel')!
    expect(tituloServico(SERVICES.find((s) => s.slug === 'eletricista')!, penafiel)).toBe('Eletricista em Penafiel: avarias, quadros e tomadas, 24h')
    expect(tituloServico(SERVICES.find((s) => s.slug === 'canalizador')!, penafiel)).toBe('Canalizador e picheleiro em Penafiel: urgências 24h')
    expect(tituloServico(SERVICES.find((s) => s.slug === 'canalizador')!, CITIES.find((c) => c.slug === 'ovar')!)).toBe('Canalizador em Ovar: fugas e entupimentos, 24h')
    expect(tituloServico(SERVICES.find((s) => s.slug === 'canalizador')!, CITIES.find((c) => c.slug === 'marco-de-canaveses')!)).toBe('Canalizador e picheleiro em Marco de Canaveses, 24h')
    expect(tituloServico(SERVICES.find((s) => s.slug === 'poda-arvores')!, CITIES.find((c) => c.slug === 'povoa-de-varzim')!)).toBe('Poda e Abate de Árvores na Póvoa de Varzim, 24h')
    expect(tituloPertoDeMim('Canalizador', 'canalizador')).toBe('Canalizador perto de mim: Porto, Braga e Aveiro, 24h')
    expect(tituloPertoDeMim('Pintor', 'pintor')).toBe('Pintor perto de mim: Porto, Braga e Aveiro, 24h')
    expect(tituloPertoDeMim('Pintor', 'metier-inexistente')).toBe('Pintor perto de mim: Porto, Braga e Aveiro')
    // Branche hors liste (un métier retiré de METIERS_URGENCIA retrouverait son rendu d'avant) : ni 24h ni urgências.
    const maia = CITIES.find((c) => c.slug === 'maia')!
    const fora = { ...SERVICES.find((s) => s.slug === 'pintor')!, slug: 'metier-inexistente' }
    expect(tituloServico(fora, maia)).toBe('Pintor na Maia')
    expect(descricaoServico(fora, maia)).not.toContain('Urgências')
    expect(descricaoServico(fora, maia)).toContain('Orçamento grátis pelo site, WhatsApp ou telefone')
  })

  it('lot 1 : phrase d’urgence sous le titre seulement pour un métier d’urgence et quand l’intro ne le dit pas déjà', () => {
    expect(fraseUrgenciasEncabecado('Canalizadores em Penafiel com experiência em moradias.', 'canalizador')).toBe(` ${URGENCIAS_FRASE}`)
    expect(fraseUrgenciasEncabecado('Serralheiros em Braga, 24 horas por dia.', 'serralheiro')).toBe(' Atendimento 7 dias por semana.')
    expect(fraseUrgenciasEncabecado('Serralheiros em Braga, 24 horas por dia, 7 dias por semana.', 'serralheiro')).toBe('')
    expect(fraseUrgenciasEncabecado('Canalizadores disponíveis para urgências em moradias.', 'canalizador')).toBe(' Atendimento 24 horas por dia, 7 dias por semana.')
    expect(fraseUrgenciasEncabecado('Jardineiros disponíveis 7 dias por semana.', 'jardineiro')).toBe(' Urgências: atendimento 24 horas por dia.')
    expect(fraseUrgenciasEncabecado('Para urgências, disponíveis 7 dias por semana.', 'jardineiro')).toBe(' Atendimento 24 horas por dia.')
    // Depuis la décision du 14/10, toutes les spécialités sont des métiers d'urgence ; un slug inconnu n'a rien.
    expect(fraseUrgenciasEncabecado('Pintores na Maia especializados em pintura.', 'pintor')).toBe(` ${URGENCIAS_FRASE}`)
    expect(fraseUrgenciasEncabecado('Limpeza de partes comuns.', 'limpeza-condominio')).toBe(` ${URGENCIAS_FRASE}`)
    expect(fraseUrgenciasEncabecado('Texto qualquer.', 'metier-inexistente')).toBe('')
    for (const m of METIERS_URGENCIA) expect(SERVICES.some((s) => s.slug === m), m).toBe(true)
    expect(METIERS_URGENCIA.size).toBe(SERVICES.length)
    // Garde-fou de cohérence : chaque métier listé a un texte d'urgence qui annonce l'urgence (sinon la page
    // contredirait son titre « 24h » et sa description « Urgências 24/7 »).
    for (const s of SERVICES) {
      expect(METIERS_URGENCIA.has(s.slug), s.slug).toBe(true)
      expect(URGENCIA_NO_TEXTO.test(s.urgencyText), `${s.slug} : « ${s.urgencyText} »`).toBe(true)
    }
  })

  it('lot 1 : chaque page métier x ville d’un métier d’urgence affiche « 24 horas » et « 7 dias » sous le titre, comme le titre et la description (24/7) l’annoncent', () => {
    const fautives: string[] = []
    for (const c of getAllPageCombos()) {
      if (!METIERS_URGENCIA.has(c.service.slug)) continue
      const intro = c.city.serviceCityOverrides?.[c.service.slug]?.intro ?? c.service.heroSubtitle.replace(/\{city\}/g, c.city.name)
      const visivel = intro + fraseUrgenciasEncabecado(intro, c.service.slug)
      if (!/24 ?h|24 horas/i.test(visivel) || !/7 dias|7\/7/i.test(visivel)) fautives.push(c.slug)
    }
    expect(fautives).toEqual([])
  })

  it('lot 1 : lastmod du lot 1 sur les seules URL des métiers d’urgence (servicos et hubs), date du lot 0 ailleurs ; pages d’Águeda : date des pages de concelho', () => {
    const { servicos, hubs, cidades } = sitemapsPt(BASE)
    for (const c of getAllPageCombos()) {
      const entree = servicos.find((u) => u.url === `${BASE}/pt/servicos/${c.slug}/`)
      // Pages qui lient une page de district : date d'apparition des liens dans le distrito de la ville (Porto : 22 ou 23/10/2026 ;
      // Braga et Aveiro : DATA_ZONA_DISTRITOS) ; pages métier x ville d’un concelho qui a des pages de service propres
      // (Águeda, 21/10/2026) : leur date, ou celle des liens de district si elle est plus récente ; poda-arvores : FAQ corrigée.
      // Métier isolamento-termico : prix réel et zone du capoto dans sa FAQ (27 et 28/10/2026), sur ses 22 pages.
      // Ponte de Lima (06/12/2026) : couverte par les pages de district en tant que ville (pas par son distrito) ; ses pages
      // naissent le jour de son ajout (DATA_PONTE_DE_LIMA). Viana do Castelo (15/12/2026) : son distrito entre dans la zone ;
      // ses pages naissent ce jour-là, et celles de Ponte de Lima, sa voisine, la lient (DATA_VIANA_DO_CASTELO).
      const ligados = servicosDistritoLigados(c.service.slug, c.city).map((s) => s.slug)
      const ligacoes = ligados.length ? dataLigacoesGrelhaConcelho(c.city.slug, ligados) : ''
      // Liens de district propres à la page (poda-arvores-agueda → limpeza de telhados, 28/10/2026) : jour de leur ajout.
      const override = c.city.serviceCityOverrides?.[c.service.slug]
      const proprias = servicosDistritoRelacionados(override?.servicosDistrito, c.city).length ? (override?.dataServicosDistrito ?? '') : ''
      const maxi = (...d: string[]) => d.filter(Boolean).sort((a, b) => a.localeCompare(b)).at(-1)
      const abertura = ['ponte-de-lima', 'viana-do-castelo'].includes(c.city.slug) ? DATA_VIANA_DO_CASTELO : ''
      const antes = c.service.slug === 'isolamento-termico' ? maxi(DATA_PRECO_CAPOTO, DATA_ZONA_DISTRITOS)
        : SERVICOS_CONCELHO.some((s) => s.cidade === c.city.slug) ? maxi(DATA_PAGINAS_AGUEDA, ligacoes, proprias)
          : maxi(ligacoes || (c.service.slug === 'poda-arvores' ? DATA_CORRECOES_FAQ
            : METIERS_URGENCIA.has(c.service.slug) ? DATA_FASE_3_LOT_1 : DATA_FASE_3), proprias)
      const attendue = maxi(antes ?? '', abertura)
      // Chantiers réels publiés sur la page (data/seo/local-proof.json) : la date du plus récent l'emporte.
      // Titre, H1 ou JSON-LD changés par l'audit SEO de décembre 2026 : sa date l'emporte (comAuditoriaSeo) ; puis réponse
      // « Quanto custa… » sans prix sans source (comPrecosSemFonte, tous les métiers sauf isolamento-termico) ; puis
      // introduction dont un fait sur la ville a été corrigé (comFactosCidades).
      const caminho = `/pt/servicos/${c.slug}/`
      expect(entree?.lastModified, c.slug).toBe(comFactosCidades(caminho, comPrecosSemFonte(caminho, comAuditoriaSeo(caminho, comChantiersGrelha(c.service.slug, c.city.slug, attendue ?? '')))))
      // Grille du distrito do Porto : lien et ancre inchangés par l’extension de la zone, date gardée.
      if (ligacoes && c.city.distrito === 'Porto') expect(ligacoes, c.slug).not.toBe(DATA_ZONA_DISTRITOS)
    }
    for (const s of SERVICES) {
      const entree = hubs.find((u) => u.url === `${BASE}/pt/perto-de-mim/${s.slug}/`)
      // Hubs liés à des pages de district : date des liens de la plus récente (titres changés avec la zone, 28/10/2026) ; hubs
      // poda-arvores et faz-tudo : FAQ corrigée le 21/10/2026 ; hub isolamento-termico : prix réel et zone du capoto.
      const ligados = servicosDistritoLigados(s.slug)
      const attendue = s.slug === 'isolamento-termico' ? [DATA_PRECO_CAPOTO, DATA_ZONA_DISTRITOS].sort((a, b) => a.localeCompare(b)).at(-1)
        : ligados.length ? dataLigacoesServicos(ligados)
          : ['poda-arvores', 'faz-tudo'].includes(s.slug) ? DATA_CORRECOES_FAQ
            : METIERS_URGENCIA.has(s.slug) ? DATA_FASE_3_LOT_1 : DATA_FASE_3
      // Photos des travaux de l'équipe affichées sur le hub (fotos_equipa) : date de mise en production de la plus récente.
      // Liens vers Ponte de Lima (DATA_PONTE_DE_LIMA), puis vers Viana do Castelo (DATA_VIANA_DO_CASTELO), ajoutés à tous les
      // hubs : la plus récente l'emporte.
      const avecPonteDeLima = [attendue ?? '', DATA_PONTE_DE_LIMA, DATA_VIANA_DO_CASTELO].sort((a, b) => a.localeCompare(b)).at(-1) ?? ''
      // Puis l'audit SEO de décembre 2026 (hub estores-portoes : palier « , 24h » de son titre), puis la réponse « Quanto
      // custa… » sans prix sans source (comPrecosSemFonte, tous les hubs sauf isolamento-termico).
      const caminho = `/pt/perto-de-mim/${s.slug}/`
      expect(entree?.lastModified, s.slug).toBe(comPrecosSemFonte(caminho, comAuditoriaSeo(caminho, comFotosEquipa(caminho, avecPonteDeLima))))
    }
    // Pages ville des distritos couverts par les pages de district (les 22 depuis le 28/10/2026) : elles les lient (carte
    // « Serviços disponíveis ») ; Águeda : la plus récente de cette date et de celle de ses pages de concelho.
    const villesConcelho = new Set(SERVICOS_CONCELHO.map((s) => s.cidade))
    for (const city of CITIES) {
      const entree = cidades.find((u) => u.url === `${BASE}/pt/cidade/${city.slug}/`)
      const doDistrito = SERVICOS_DISTRITO.filter((s) => cobreDistrito(s, city.distrito) || s.concelhos.includes(city.slug)).map((s) => s.slug)
      const ligacoes = doDistrito.length ? dataLigacoesConcelho(city.slug, doDistrito) : ''
      // Page ville d'Águeda : aussi ses sections réécrites avec la base géographique (DATA_CIDADE_AGUEDA_LOCALIDADES).
      const propres = city.slug === 'agueda' ? [DATA_PAGINAS_AGUEDA, DATA_CIDADE_AGUEDA_LOCALIDADES] : [DATA_PAGINAS_AGUEDA]
      const attendue = villesConcelho.has(city.slug) ? [...propres, ligacoes].sort((a, b) => a.localeCompare(b)).at(-1) : ligacoes || DATA_FASE_3
      // Ponte de Lima et Viana do Castelo : pages ville créées le jour de leur ajout, puis Viana do Castelo ajoutée aux villes
      // voisines de Ponte de Lima (DATA_VIANA_DO_CASTELO) ; résumé des cartes de district à quatre distritos le même jour.
      // Porto, Maia, Trofa, Póvoa de Varzim : titre et H1 changés par l'audit SEO de décembre 2026 (comAuditoriaSeo). Toutes :
      // bloc des guides de prix sans fourchette (comPrecosSemFonte) ; puis faits corrigés de la fiche (comFactosCidades).
      const caminho = `/pt/cidade/${city.slug}/`
      expect(entree?.lastModified, city.slug).toBe(comFactosCidades(caminho, comPrecosSemFonte(caminho, comAuditoriaSeo(caminho, ['ponte-de-lima', 'viana-do-castelo'].includes(city.slug) ? DATA_VIANA_DO_CASTELO : attendue ?? ''))))
    }
    // /pt/cidade/ liste toutes les villes : un lien de plus le jour de l'ajout de Ponte de Lima, puis de Viana do Castelo.
    expect(cidades.find((u) => u.url === `${BASE}/pt/cidade/`)?.lastModified).toBe([DATA_FASE_3, DATA_PONTE_DE_LIMA, DATA_VIANA_DO_CASTELO].sort((a, b) => a.localeCompare(b)).at(-1))
    expect(DATAS_PT.servicos).toBe(DATA_FASE_3)
    expect(DATA_FASE_3_LOT_1 >= DATA_FASE_3).toBe(true)
    // Les deux constantes peuvent être égales (fusion le même jour) : la règle se vérifie à part.
    expect(dataLote1('canalizador', '2026-01-01')).toBe(DATA_FASE_3_LOT_1)
    expect(dataLote1('metier-inexistente', '2026-01-01')).toBe('2026-01-01')
  })

  it('chaque description garde un appel à l’action (WhatsApp / orçamento) ; le téléphone, quand il tient, est le numéro portugais', () => {
    expect(descriptions.filter(([, d]) => !/WhatsApp|orçamento/i.test(d))).toEqual([])
    // Le numéro n'entre que dans la variante longue de la phrase de contact (métiers et villes aux noms courts).
    const avecTelefone = descriptions.filter(([, d]) => d.includes('+351'))
    expect(avecTelefone.length).toBeGreaterThan(descriptions.length / 4)
    expect(avecTelefone.filter(([, d]) => !d.includes('+351 912 014 971'))).toEqual([])
    expect(descriptions.filter(([, d]) => /\+33/.test(d))).toEqual([])
  })

  it('titres de blog : la marque une seule fois, 65 caractères au plus', () => {
    for (const article of BLOG_ARTICLES) {
      const t = tituloBlog(article.metaTitle, article.title)
      if (typeof t === 'string') {
        expect(t).not.toMatch(/vitfix/i)
        expect(t.length + SUFIXO_MARCA.length).toBeLessThanOrEqual(TITULO_MAX)
      } else {
        expect(t.absolute.length).toBeLessThanOrEqual(TITULO_MAX)
        expect((t.absolute.match(/vitfix/gi) ?? []).length).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('1.4 / 1.5 métadonnées exportées par les routes de la grille et les hubs', () => {
  const params = (slug: string) => ({ params: Promise.resolve({ slug }) })

  it.each([
    ['servicos', 'canalizador-porto'],
    ['perto-de-mim', 'eletricista'],
    ['cidade', 'porto'],
  ] as Array<[keyof typeof ROUTES_GRILLE, string]>)('/pt/%s/%s/ : titre sans marque, canonical seule (aucun hreflang), Open Graph pt_PT', async (dossier, slug) => {
    const route = (await ROUTES_GRILLE[dossier]()) as unknown as {
      generateMetadata: (args: { params: Promise<{ slug: string }> }) => Promise<Metadata>
    }
    const metadata = await route.generateMetadata(params(slug))
    expect(typeof metadata.title).toBe('string')
    expect(metadata.title).not.toMatch(/vitfix/i)
    expect(String(metadata.title).length + SUFIXO_MARCA.length).toBeLessThanOrEqual(TITULO_MAX)
    expect(metadata.alternates).toEqual({ canonical: `https://vitfix.io/pt/${dossier}/${slug}/` })
    expect(metadata.openGraph).toMatchObject({ locale: 'pt_PT', siteName: 'VITFIX', title: metadata.title })
    expect(String(metadata.description).length).toBeLessThanOrEqual(DESCRICAO_MAX)
  })

  it.each(Object.keys(HUBS) as Array<keyof typeof HUBS>)('hub /pt/%s/ : titre sans marque, canonical seule', async (dossier) => {
    const { metadata } = (await HUBS[dossier]()) as unknown as { metadata: Metadata }
    expect(typeof metadata.title).toBe('string')
    expect(metadata.title).not.toMatch(/vitfix/i)
    expect(String(metadata.title).length + SUFIXO_MARCA.length).toBeLessThanOrEqual(TITULO_MAX)
    expect(metadata.alternates).toEqual({ canonical: `https://vitfix.io/pt/${dossier}/` })
  })

  it.each(Object.keys(PAGES_STATIQUES) as Array<keyof typeof PAGES_STATIQUES>)('%s : titre string sans marque (≤ 56 + « | VITFIX »), /pt/ titre absolu à une marque ; description ≤ 155', async (page) => {
    const module_ = (await PAGES_STATIQUES[page]()) as unknown as { metadata?: Metadata; generateMetadata?: () => Promise<Metadata> }
    const metadata = module_.metadata ?? (await module_.generateMetadata!())
    if (page === '/pt/') {
      // Le template « %s | VITFIX » de app/pt/layout.tsx ne vaut pas pour la page de son propre segment : /pt/ écrit la
      // marque elle-même (jusqu'à l'audit SEO de décembre 2026, son titre sortait sans elle).
      const { absolute } = metadata.title as { absolute: string }
      expect(absolute.length).toBeLessThanOrEqual(TITULO_MAX)
      expect(absolute.match(/vitfix/gi)).toHaveLength(1)
    } else {
      expect(typeof metadata.title).toBe('string')
      expect(metadata.title).not.toMatch(/vitfix/i)
      expect(String(metadata.title).length + SUFIXO_MARCA.length).toBeLessThanOrEqual(TITULO_MAX)
    }
    if (metadata.description) expect(metadata.description.length).toBeLessThanOrEqual(DESCRICAO_MAX)
  })

  it('/pt/empresa/<slug>/ (fiche existante) : titre sans marque, canonical seule (aucun hreflang : /fr/artisan/ n’en émet pas en retour)', async () => {
    // La route lit la fiche en base (slug inconnu : 404 ; canonical vers son adresse publique) : Supabase simulé, société
    // PT trouvée. Sans ce double, le cas ne passait que parce que le job Vitest n'a pas de variables Supabase (lecture
    // « indisponible »).
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://exemple.supabase.co')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'cle-anon-de-test')
    const societePt = { id: '4f0b7c1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b', slug: 'exemplo', language: 'pt', legal_form: 'Lda' }
    const lecture = vi.fn(async () => ({ ok: true, status: 200, json: async () => [societePt] }))
    vi.stubGlobal('fetch', lecture)
    try {
      const { generateMetadata } = await import('@/app/pt/empresa/[slug]/page')
      const metadata = await generateMetadata({ params: Promise.resolve({ slug: 'exemplo' }) })
      expect(lecture).toHaveBeenCalledOnce()
      expect(metadata.title).not.toMatch(/vitfix/i)
      expect(metadata.alternates).toEqual({ canonical: 'https://vitfix.io/pt/empresa/exemplo/' })
    } finally {
      vi.unstubAllEnvs()
      vi.unstubAllGlobals()
    }
  })

  it('/pt/profissional/<id>/ : titre sans marque, canonical seule (aucun hreflang : /fr/artisan/ n’en émet pas en retour)', async () => {
    const { generateMetadata } = await import('@/app/pt/profissional/[id]/page')
    const metadata = await generateMetadata({ params: Promise.resolve({ id: 'exemplo' }) })
    expect(metadata.title).not.toMatch(/vitfix/i)
    expect(metadata.alternates).toEqual({ canonical: 'https://vitfix.io/pt/profissional/exemplo/' })
  })

  it('/pt/pesquisar/ (composant partagé avec /fr/recherche/) : un seul h1 en PT, FR inchangé (h1 visible comme avant la phase 1)', () => {
    const src = readFileSync(join(process.cwd(), 'app', 'fr', 'recherche', 'page.tsx'), 'utf8')
    expect(src).toMatch(/const TituloResultados = siteLocale === 'pt' \? 'h2' : 'h1'/)
    expect((src.match(/<h1\b/g) ?? []).length).toBe(1)
  })

  it('app/pt/layout.tsx : template « %s | VITFIX », x-default sur /fr/ (répond 200, / répond 302)', async () => {
    const { metadata } = (await import('@/app/pt/layout')) as { metadata: Metadata }
    expect(metadata.title).toEqual({ default: 'Profissionais de construção verificados em Portugal', template: '%s | VITFIX' })
    expect(metadata.alternates?.languages).toMatchObject({ 'x-default': 'https://vitfix.io/fr/', 'pt-PT': 'https://vitfix.io/pt/' })
    expect(String(metadata.description).length).toBeLessThanOrEqual(DESCRICAO_MAX)
    // Audit SEO de décembre 2026 : l'aperçu social dit la même zone que la description (plus « Tâmega e Sousa » seul).
    expect(metadata.openGraph?.description).toBe(metadata.description)
    expect(String(metadata.description)).toContain(concelhosDaGrelha('curta'))
  })

  it('aucune page sous app/pt ne déclare x-default sur « / » (302) ni d’hreflang vers /en/, /es/ ou /nl/ hors accueil', () => {
    const fautifs = fichiersSous(join(process.cwd(), 'app', 'pt'))
      .filter((f) => !/[\\/]pt[\\/](page|layout)\.tsx$/.test(f))
      .map((f) => [f, readFileSync(f, 'utf8')] as const)
      .filter(([, src]) => /'x-default':\s*'https:\/\/vitfix\.io\/'/.test(src) || /'(en|es|nl)':\s*'https:\/\/vitfix\.io\/(en|es|nl)\//.test(src))
      .map(([f]) => f.replace(process.cwd(), ''))
    expect(fautifs).toEqual([])
  })
})

describe('1.6 JSON-LD', () => {
  it('Service local : fourni par #business, servi dans la ville, sans Offer, FAQ ni horaires', () => {
    const city = CITIES.find((c) => c.slug === 'porto')!
    const service = SERVICES.find((s) => s.slug === 'canalizador')!
    const url = 'https://vitfix.io/pt/servicos/canalizador-porto/'
    const graphe = grafo(
      noServicoLocal({ url, nome: 'Canalizador em Porto', serviceType: service.name, descricao: descricaoServico(service, city), city }),
      noFilAriane([{ name: 'VITFIX', url: 'https://vitfix.io/pt/' }, { name: 'Canalizador em Porto', url }]),
    )
    expect(graphe['@context']).toBe('https://schema.org')
    expect(graphe['@graph'].map((n) => n['@type'])).toEqual(['Service', 'BreadcrumbList'])
    expect(graphe['@graph'][0]).toMatchObject({
      '@id': `${url}#service`,
      provider: { '@id': ENTITE_PT.id },
      areaServed: { '@type': 'City', name: 'Porto' },
      inLanguage: 'pt-PT',
    })
    expect(JSON.stringify(graphe)).not.toMatch(/offers|openingHours|aggregateRating|FAQPage|HowTo|LocalBusiness|priceRange/)
  })

  it('Service régional (hub métier) : areaServed = les 23 concelhos de la grille ; WebPage rattachée au site et à #business', () => {
    const regional = noServicoRegional({ url: 'https://vitfix.io/pt/perto-de-mim/eletricista/', nome: 'Eletricista perto de mim', serviceType: 'Eletricista', descricao: 'x' })
    expect(regional.areaServed).toHaveLength(CITIES.length)
    expect(regional.provider).toEqual({ '@id': ENTITE_PT.id })
    // Photo des travaux de l'équipe : `image` seulement si une photo est donnée.
    expect(regional).not.toHaveProperty('image')
    const img = 'https://vitfix.io/images/obras/telhado-teste-1440.webp'
    expect(noServicoRegional({ url: 'https://vitfix.io/pt/perto-de-mim/telhador/', nome: 'Telhador perto de mim', serviceType: 'Telhador', descricao: 'x', imagem: img }).image).toBe(img)
    const page = noWebPage({ url: 'https://vitfix.io/pt/cidade/porto/', nome: 'Serviços para casa em Porto' })
    expect(page).toMatchObject({ '@type': 'WebPage', isPartOf: { '@id': 'https://vitfix.io/#website' }, publisher: { '@id': ENTITE_PT.id } })
  })

  it('aucune page sous app/pt n’émet FAQPage, HowTo, LocalBusiness, EmergencyService, AggregateRating ou Review', () => {
    const interdits = /['"]@type['"]\s*:\s*['"](FAQPage|HowTo|LocalBusiness|HomeAndConstructionBusiness|EmergencyService|AggregateRating|Review|Plumber|Electrician)['"]|buildFaqSchema\(|buildBusinessSchema\(|buildHowToSchema\(/
    const fautifs = fichiersSous(join(process.cwd(), 'app', 'pt'))
      .filter((f) => interdits.test(readFileSync(f, 'utf8')))
      .map((f) => f.replace(process.cwd(), ''))
    expect(fautifs).toEqual([])
  })
})

describe('1.1 sitemaps PT', () => {
  const groupes = Object.keys(FICHIERS_SITEMAP_PT) as GroupeSitemapPt[]

  it('/pt/sitemap.xml est un index des 5 fichiers par modèle (servicos, hubs, cidades, blog, paginas)', async () => {
    const { GET } = await import('@/app/pt/sitemap.xml/route')
    const xml = await (await GET()).text()
    expect(xml).toContain('<sitemapindex')
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    expect(locs).toEqual(urlsFichiersSitemapPt(BASE))
    expect(locs).toHaveLength(5)
    expect(locs.map((l) => l.replace(BASE, ''))).toEqual(groupes.map((g) => FICHIERS_SITEMAP_PT[g]))
  })

  it.each(groupes)('/pt/sitemap-%s.xml : autant d’<url> que le code, un lastmod par URL, ni priority ni changefreq', async (groupe) => {
    const { GET } = await ROUTES_SITEMAP[groupe]()
    const reponse = await GET()
    expect(reponse.headers.get('content-type')).toContain('xml')
    const xml = await reponse.text()
    const attendu = sitemapsPt(BASE)[groupe]
    expect((xml.match(/<url>/g) ?? []).length).toBe(attendu.length)
    expect((xml.match(/<lastmod>/g) ?? []).length).toBe(attendu.length)
    expect(xml).not.toContain('<priority>')
    expect(xml).not.toContain('<changefreq>')
    expect(xml).not.toContain('<xhtml:link')
    for (const { url } of attendu.slice(0, 3)) expect(xml).toContain(`<loc>${url}</loc>`)
  })

  it('/sitemap.xml référence 0, 2, 3 et les 6 fichiers PT ; plus /sitemap/1.xml ni l’index /pt/sitemap.xml', async () => {
    const { GET } = await import('@/app/sitemap.xml/route')
    const xml = await (await GET()).text()
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(BASE, ''))
    expect(locs).toEqual(['/sitemap/0.xml', '/sitemap/2.xml', '/sitemap/3.xml', ...groupes.map((g) => FICHIERS_SITEMAP_PT[g])])
  })

  it('lastmod : date propre à chaque article de blog (dateModified sinon datePublished), jamais antidatée avant la création du dépôt', () => {
    const blog = sitemapsPt(BASE).blog
    // Les articles non retouchés partagent leur date de création ; un article modifié porte sa propre date,
    // donc le blog n'a jamais une date unique.
    expect(new Set(blog.map((u) => String(u.lastModified))).size).toBeGreaterThanOrEqual(2)
    for (const article of BLOG_ARTICLES) {
      const entree = blog.find((u) => u.url === `${BASE}/pt/blog/${article.slug}/`)
      expect(entree?.lastModified).toBe(article.dateModified ?? article.datePublished)
      // Phase 3 (lot 0) : aucun article n'est daté avant sa création dans le dépôt (18/03/2026, commit 3c3596aa) ;
      // 24 dates antidatées (depuis le 15/11/2025) ont été ramenées à cette date réelle.
      expect(article.datePublished >= '2026-03-18').toBe(true)
      if (article.dateModified) expect(article.dateModified >= article.datePublished).toBe(true)
    }
    // fuga-agua-como-agir : corrigé le 13/10/2026, puis réécrit sans prix sans source, puis introduction (DATA_FONTES_BLOG).
    expect(BLOG_ARTICLES.find((a) => a.slug === 'fuga-agua-como-agir')?.dateModified).toBe(DATA_FONTES_BLOG)
  })

  it('audit SEO de décembre 2026 : DATA_AUDITORIA_SEO sur 211 pages de la grille, 4 pages ville, 6 pages statiques, un hub et un article de blog, et seulement elles', () => {
    // Comptes et exemples écrits en dur, sans passer par comAuditoriaSeo : une page oubliée ou datée à tort fait échouer le
    // test. Grille, premier lot (145 pages) : les 84 pages des quatre concelhos à article, 17 pages canalizador des autres
    // concelhos du Nord et 44 titres « …, 24h » sans qualificatif (palier ajouté par l'audit). Décisions (66 pages de plus) :
    // 20 ar-condicionado (« Técnicos certificados F-Gás » et « O nosso técnico é certificado » retirés), 16 poda-arvores
    // (« Profissionais certificados » retiré sous le H1, ou titre au nouveau qualificatif), 8 eletricista (« Certificação
    // RECE » ou « Eletricistas certificados » retirés de l'introduction), 11 pedreiro, 8 telhador et 3 isolamento-termico
    // (titre au nouveau qualificatif).
    // Prix sans source retirés ensuite (DATA_PRECOS_SEM_FONTE, plus récente ou égale) : une page de l'audit qui a aussi
    // perdu des prix porte cette date-là. Les pages de l'audit se lisent donc dans comAuditoriaSeo (date vide : la date de
    // l'audit si la page a changé ce jour-là), et leur date dans le sitemap se vérifie à part, page par page. Le simulateur a
    // changé encore après (avantages fiscaux de sa FAQ, DATA_REGRAS_DIREITO), comme /pt/condominio/ (TVA dite récupérable,
    // DATA_ENUNCIADOS_CORRIGIDOS), les pages ville et les introductions dont un fait a été corrigé (comFactosCidades).
    const g = sitemapsPt(BASE)
    const changeesDepuis: Readonly<Record<string, string>> = { '/pt/simulador-orcamento/': DATA_REGRAS_DIREITO, '/pt/condominio/': DATA_ENUNCIADOS_CORRIGIDOS }
    const dateFinale = (c: string) => changeesDepuis[c] ?? comFactosCidades(c, comPrecosSemFonte(c, DATA_AUDITORIA_SEO))
    const datees = (liste: ReturnType<typeof sitemapsPt>['servicos']) => {
      const chemins = liste.map((u) => u.url.replace(BASE, '')).filter((c) => comAuditoriaSeo(c, '') === DATA_AUDITORIA_SEO)
      for (const c of chemins) expect(liste.find((u) => u.url === `${BASE}${c}`)?.lastModified, c).toBe(dateFinale(c))
      return chemins.sort((a, b) => a.localeCompare(b))
    }
    expect(datees(g.servicos)).toHaveLength(211)
    const parMetier = (m: string) => datees(g.servicos).filter((u) => u.startsWith(`/pt/servicos/${m}-`)).length
    expect(['ar-condicionado', 'poda-arvores', 'eletricista', 'pedreiro', 'telhador', 'isolamento-termico'].map(parMetier)).toEqual([24, 24, 12, 16, 12, 14])
    expect(datees(g.servicos).filter((u) => /-(porto|maia|trofa|povoa-de-varzim)\/$/.test(u))).toHaveLength(84)
    expect(datees(g.cidades)).toEqual(['/pt/cidade/maia/', '/pt/cidade/porto/', '/pt/cidade/povoa-de-varzim/', '/pt/cidade/trofa/'])
    expect(datees(g.paginas)).toEqual([
      '/pt/', '/pt/como-funciona/', '/pt/condominio/', '/pt/mapa-do-site/', '/pt/mercados/publicar/', '/pt/simulador-orcamento/',
    ])
    // Article manutencao-alojamento-local-airbnb-portugal : audité ce jour-là, puis réécrit sans prix sans source ; aucun
    // autre article ne porte la date de l'audit.
    expect(BLOG_ARTICLES.find((a) => a.slug === 'manutencao-alojamento-local-airbnb-portugal')?.dateModified).toBe(DATA_PRECOS_SEM_FONTE)
    expect(BLOG_ARTICLES.filter((a) => a.dateModified === DATA_AUDITORIA_SEO && a.dateModified !== (DATA_PRECOS_SEM_FONTE as string))).toEqual([])
    expect(datees(g.hubs)).toEqual(['/pt/perto-de-mim/estores-portoes/'])
    const daAuditoria = (path: string) => datees(g.servicos).includes(path)
    for (const path of ['/pt/servicos/pintor-porto/', '/pt/servicos/canalizador-braga/', '/pt/servicos/pladur-marco-de-canaveses/']) {
      expect(daAuditoria(path), path).toBe(true)
    }
    for (const path of ['/pt/servicos/ar-condicionado-penafiel/', '/pt/servicos/eletricista-braga/', '/pt/servicos/pedreiro-ovar/', '/pt/servicos/poda-arvores-santo-tirso/']) {
      expect(daAuditoria(path), path).toBe(true)
    }
    // Ne datent pas, seuls : « em Marco de Canaveses » au lieu de « no » (pintor), un mot de la FAQ (faz-tudo), le numéro
    // retrouvé dans la description (azulejador de Ponte de Lima).
    for (const path of ['/pt/servicos/eletricista-penafiel/', '/pt/servicos/telhador-matosinhos/', '/pt/servicos/canalizador-ovar/', '/pt/servicos/pintor-marco-de-canaveses/', '/pt/servicos/faz-tudo-penafiel/', '/pt/servicos/azulejador-ponte-de-lima/']) {
      expect(daAuditoria(path), path).toBe(false)
    }
  })

  it('lastmod des pages statiques : pages réécrites en phase 3 datées DATA_FASE_3, /pt/perto-de-mim/ en phase 2, guides et hub des prix à la date du retrait des prix sans source (DATA_PRECOS_SEM_FONTE), les autres en phase 1', () => {
    const paginas = sitemapsPt(BASE).paginas
    const dateDe = (path: string) => paginas.find((u) => u.url === `${BASE}${path}`)?.lastModified
    // Pages dont le contenu visible change dans le lot 0 ou la phase 4 (dont /pt/urgencia/ : délais rétablis).
    // /pt/servicos/ et /pt/mapa-do-site/ lient les pages de district (20 et 23/10/2026) : date des liens de la plus récente.
    const ligacoes = dataLigacoesServicos(SERVICOS_DISTRITO)
    expect(ligacoes >= DATA_LIGACOES_DISTRITO).toBe(true)
    // Ajout de Ponte de Lima (DATA_PONTE_DE_LIMA), puis de Viana do Castelo (DATA_VIANA_DO_CASTELO) : pages qui listent toutes
    // les villes ou disent la zone de la grille.
    const comPonteDeLima = (...d: string[]) => [...d, DATA_PONTE_DE_LIMA, DATA_VIANA_DO_CASTELO].sort((a, b) => a.localeCompare(b)).at(-1)
    expect(dateDe('/pt/servicos/')).toBe(comPonteDeLima(ligacoes))
    // /pt/mapa-do-site/ lie aussi les pages d'Águeda (21/10/2026) : la plus récente des dates.
    // Puis l'audit SEO de décembre 2026, puis les titres d'articles sans prix (comPrecosSemFonte).
    expect(dateDe('/pt/mapa-do-site/')).toBe(comPrecosSemFonte('/pt/mapa-do-site/', comAuditoriaSeo('/pt/mapa-do-site/', comPonteDeLima(ligacoes, DATA_PAGINAS_AGUEDA) ?? '')))
    for (const path of ['/pt/', '/pt/urgencia/', '/pt/torne-se-parceiro/', '/pt/como-funciona/']) {
      expect(dateDe(path), path).toBe(comAuditoriaSeo(path, comPonteDeLima(DATA_FASE_3) ?? ''))
    }
    // Audit SEO de décembre 2026 : contenu changé sur /pt/ (titre, avis fabriqués), /pt/como-funciona/ (étape 02, FAQ),
    // /pt/condominio/ (zone de l'encadré), le plan du site, /pt/mercados/publicar/ et la FAQ de /pt/simulador-orcamento/ ;
    // /pt/servicos/ n'a eu que l'article corrigé (« na sua zona ») et garde sa date. Le plan du site et le simulateur ont
    // ensuite perdu des prix sans source (DATA_PRECOS_SEM_FONTE).
    for (const path of ['/pt/', '/pt/como-funciona/', '/pt/mercados/publicar/']) {
      expect(dateDe(path), path).toBe(DATA_AUDITORIA_SEO)
    }
    expect(dateDe('/pt/mapa-do-site/')).toBe(DATA_PRECOS_SEM_FONTE)
    expect(dateDe('/pt/servicos/')).not.toBe(DATA_AUDITORIA_SEO)
    // Le libellé « Guias de preços » de /pt/servicos/ (lien vers /pt/precos/) ne la date pas.
    expect(dateDe('/pt/servicos/')).not.toBe(DATA_PRECOS_SEM_FONTE)
    // TVA à 6 % et exonération d’IMI dites sous condition ; puis TVA dite récupérable retirée de /pt/condominio/, concelhos et
    // distritos de /pt/especialidades/ comptés sur la grille, règle réelle des avis (pt-regras-direito.test.ts) ; /pt/sobre/,
    // plus d’avis donnés pour acquis (fr-avis-et-chiffres.test.tsx).
    expect(dateDe('/pt/simulador-orcamento/')).toBe(DATA_REGRAS_DIREITO)
    for (const path of ['/pt/avaliacoes/', '/pt/condominio/', '/pt/especialidades/', '/pt/profissionais-verificados/', '/pt/sobre/']) expect(dateDe(path), path).toBe(DATA_ENUNCIADOS_CORRIGIDOS)
    // Guides canalizador et eletricista réécrits en phase 3 ; /pt/precos/pintor/ : prix de façade retirés (décision du
    // propriétaire du 23/10/2026), puis phrase qui situe la page renovação de fachadas dans les trois distritos (28/10/2026) ;
    // /pt/precos/ : carte pintor passée de 9 à 8 services le 23/10/2026. Puis tous les tableaux de prix retirés (décision du
    // 19/12/2026) : la plus récente des deux dates.
    for (const path of ['/pt/precos/canalizador/', '/pt/precos/eletricista/']) {
      expect(dateDe(path), path).toBe(comPrecosSemFonte(path, DATA_FASE_3))
    }
    expect(dateDe('/pt/precos/pintor/')).toBe(comPrecosSemFonte('/pt/precos/pintor/', DATA_ZONA_DISTRITOS))
    expect(dateDe('/pt/precos/')).toBe(comPrecosSemFonte('/pt/precos/', DATA_PRECOS_PINTOR))
    for (const path of ['/pt/precos/', '/pt/precos/canalizador/', '/pt/precos/eletricista/', '/pt/precos/pintor/']) {
      expect(dateDe(path), path).toBe(DATA_PRECOS_SEM_FONTE)
    }
    expect(DATA_PRECOS_PINTOR > DATA_FASE_3).toBe(true)
    expect(dateDe('/pt/perto-de-mim/')).toBe(comPonteDeLima(DATA_FASE_2))
    expect(dateDe('/pt/contacto/')).toBe(comPonteDeLima(DATA_FASE_1))
    expect(dateDe('/pt/pesquisar/')).toBe(DATA_FASE_1)
    expect(DATA_FASE_3 > DATA_FASE_2).toBe(true)
  })

  it('/sitemap/1.xml répond 410 ; /sitemap/0.xml ne contient plus aucune URL /pt/ ni la racine', async () => {
    const { GET } = await import('@/app/sitemap/[id]/route')
    const gone = await GET(new Request(`${BASE}/sitemap/1.xml`), { params: Promise.resolve({ id: '1' }) })
    expect(gone.status).toBe(410)
    const zero = await (await GET(new Request(`${BASE}/sitemap/0.xml`), { params: Promise.resolve({ id: '0' }) })).text()
    expect(zero).not.toContain('/pt/')
    expect(zero).toContain('<loc>' + BASE + '/fr/</loc>')
    // La racine répond 302 (redirection géolocalisée) : jamais dans un sitemap.
    expect(zero).not.toContain('<loc>' + BASE + '/</loc>')
    expect((zero.match(/<url>/g) ?? []).length).toBe(10)
  })
})

describe('1.7 robots.txt', () => {
  it('chaque règle autorise /api/og/ (image sociale) tout en interdisant /api/', async () => {
    const { default: robots } = await import('@/app/robots')
    const { rules, sitemap } = robots()
    const liste = Array.isArray(rules) ? rules : [rules]
    expect(liste.length).toBeGreaterThan(10)
    for (const regle of liste) {
      const allow = Array.isArray(regle.allow) ? regle.allow : [regle.allow]
      const disallow = Array.isArray(regle.disallow) ? regle.disallow : [regle.disallow]
      expect(allow).toContain('/api/og/')
      expect(allow).toContain('/')
      expect(disallow).toContain('/api/')
    }
    expect(String(sitemap)).toMatch(/\/sitemap\.xml$/)
  })
})

describe('1.2 middleware : anciens articles PT en 410 Gone', () => {
  it.each([
    '/pt/blog/poupar-agua-casa/',
    '/pt/blog/certificacao-eletrica/',
    '/pt/blog/seguranca-eletrica-casa',
    '/pt/blog/paineis-solares-portugal/',
    '/pt/blog/como-escolher-tinta/',
    '/pt/blog/preparar-paredes-pintura/',
  ])('%s → 410, X-Robots-Tag noindex, CSP posée', async (chemin) => {
    const { middleware } = await import('@/middleware')
    const reponse = await middleware(new NextRequest(`https://vitfix.io${chemin}`))
    expect(reponse.status).toBe(410)
    expect(reponse.headers.get('x-robots-tag')).toBe('noindex')
    expect(reponse.headers.get('content-security-policy')).toBeTruthy()
  })

  it('un article existant et l’index du blog passent (200)', async () => {
    const { middleware } = await import('@/middleware')
    for (const chemin of ['/pt/blog/humidade-parede-causas-reparacao/', '/pt/blog/']) {
      const reponse = await middleware(new NextRequest(`https://vitfix.io${chemin}`))
      expect(reponse.status).toBe(200)
    }
  })
})
