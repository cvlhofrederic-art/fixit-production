// tests/seo/pt-sinais-confianca.test.tsx
//
// Audit SEO de décembre 2026, marché portugais (règle 0.2 : aucune donnée inventée). Ni l'accueil /pt/, ni
// /pt/mercados/publicar/, ni /pt/como-funciona/, ni la FAQ de /pt/simulador-orcamento/, ni l'article de blog
// manutencao-alojamento-local-airbnb-portugal, ni les pages Porto en anglais, français, néerlandais et espagnol (sitemap 3)
// n'affichent plus d'avis fabriqués (« Telmo C. … Avaliação verificada »), de note (« 4.9 / 5 », « 127 avaliações », « 127
// verified reviews »), de compteurs (« 2 300 avaliações », « 2 800+ », « 48k obras », « Plus de 120 artisans vérifiés »),
// d'avis d'autres clients affirmés (« Expat-Reviewed », « évalués par d'autres investisseurs », « avaliações de outros
// clientes », « Compare perfis, avaliações e tarifas ») ni de clientèle affirmée (« Des dizaines de propriétaires
// français », « Many of our clients are… », « nos clients français », « onze Nederlandse klanten »). Le simulateur,
// l'article et la description de partage de /pt/profissionais-verificados/ ne parlent plus d'aucune avaliação (« avaliações
// reais » y promettait des avis qui n'existent pas) ; la carte « Avaliações reais » de /pt/como-funciona/, qui énonce la règle
// (seul un client qui a réservé laisse une avaliação), reste. La rangée de badges des pages de service anglaises, qui
// portait la note, n'est plus rendue vide. Les délais de réponse annoncés
// (« Resposta em 2h », « < 30 min », « within 1 hour ») restent : le propriétaire a confirmé le 13/10/2026 qu'ils sont réels
// et demandé de les garder (docs/seo/journal-pt.md). L'accueil FR (marché PACA) n'est pas couvert ici.

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

// next.config.ts déclare trailingSlash: true ; next/link lit cette variable pour normaliser les href rendus.
vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/',
  notFound: () => { throw new Error('notFound') },
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}))

class IntersectionObserverFactice {
  observe() { /* rendu de test : aucune intersection */ }
  unobserve() { /* idem */ }
  disconnect() { /* idem */ }
}
vi.stubGlobal('IntersectionObserver', IntersectionObserverFactice)

// Le simulateur (composant client) n'est pas l'objet de ces tests : seule la FAQ de sa page est lue.
vi.mock('@/app/pt/simulador-orcamento/SimuladorOrcamentoClient', () => ({ default: () => null }))

import HomePage from '@/app/(commun)/page'
import PublierMarcheClient from '@/app/fr/marches/publier/PublierMarcheClient'
import InvestorPageTemplate from '@/components/investor/InvestorPageTemplate'
import NlHubPage from '@/app/nl/page'
import EsHubPage from '@/app/es/page'
import EnServicePage from '@/app/en/[slug]/page'
import EnHomePage from '@/app/en/page'
import EnEmergencyPage from '@/app/en/emergency-home-repair-porto/page'
import ComoFuncionaPage from '@/app/pt/como-funciona/page'
import SimuladorOrcamentoPage from '@/app/pt/simulador-orcamento/page'
import { metadata as metadataVerificados } from '@/app/pt/profissionais-verificados/page'
import TorneSeParceiroPage from '@/app/pt/torne-se-parceiro/page'
import EspecialidadesPage from '@/app/pt/especialidades/page'
import { metadata as metadataPublicar } from '@/app/pt/mercados/publicar/page'
import { LanguageProvider } from '@/lib/i18n/context'
import { FR_INVESTOR_PAGES, NL_INVESTOR_PAGES, ES_INVESTOR_PAGES } from '@/lib/data/investor-pages-data'
import { getAllEnServiceSlugs } from '@/lib/data/en-services-data'
import { BLOG_ARTICLES, CITIES, SERVICES } from '@/lib/data/seo-pages-data'
import { metadata as metadataPlombierPorto } from '@/app/fr/plombier-porto/page'
import { metadata as metadataElectricienPorto } from '@/app/fr/electricien-porto/page'
import { metadata as metadataTravauxPorto } from '@/app/fr/travaux-appartement-porto/page'
import { metadata as metadataEntretienPorto } from '@/app/fr/entretien-appartement-porto/page'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Ce qu'aucune de ces pages ne doit plus afficher.
const INVENTES: Array<[string, RegExp]> = [
  ['avis « vérifié » fabriqué', /Avalia[çc][ãa]o verificada|✔ Verificado/],
  ['auteurs d’avis fabriqués', /Telmo C\.|Léo M\.|Fátima M\.|Maria Lourenço/],
  ['note moyenne', /4[.,]9 ?(\/|·|⭐)|4\.9 \/ 5|Nota média/],
  ['nombre d’avis', /\b127\b[^.\d]{0,25}(reviews|avis|avaliações|beoordelingen|valoraciones)\b|2 ?300 avalia/],
  ['compteurs', /\b2\s?800\+|\b48 ?k\b|milhares de (clientes|utilizadores)|\b(plus de|meer dan|más de|more than) 120\b/i],
  ['avis d’autres clients affirmés', /reviewed by other|Rated by other|Expat-Reviewed|évalués par d.autres|beoordeeld door andere|asegurados y valorados|avaliações de outros clientes|perfis e avaliações|perfis, avaliações/],
  // Clientèle affirmée, par langue, puis chiffrée : « Many of our clients are… », « nos clients français », « onze
  // Nederlandse en Belgische klanten », « nuestros clientes españoles », « pelos nossos clientes franceses », « A maioria dos
  // nossos clientes… », « Des dizaines de propriétaires… ». Ni « Avaliações dos nossos clientes » (titre de section) ni
  // « onze klantenservice » ne sont visés.
  ['clientèle affirmée', /\bour (\w+ ){0,3}(clients|customers)\b/i],
  ['clientèle affirmée', /\bnos (\p{L}+ )?clients\b|\bnotre clientèle/iu],
  ['clientèle affirmée', /\bonze (\p{L}+ (en \p{L}+ )?)?(klanten|cliënten|opdrachtgevers)\b/iu],
  ['clientèle affirmée', /\bnuestr(os (\p{L}+ )?clientes\b|a clientela)/iu],
  ['clientèle affirmée', /\b(maioria|muitos|dezenas|centenas) d(os nossos|e) (clientes|proprietários)/iu],
  ['clientèle affirmée', /\b(os|aos|pelos) nossos (\p{L}+ )?clientes\b|\bnossa clientela|\bmilhares de (proprietários|famílias|investidores)/iu],
  ['clientèle affirmée', /\b(dizaines|centaines) de propriétaires|\b(tientallen|honderden) (nederlandse|eigenaren|tevreden)|\b(decenas|cientos) de propietarios|\b(dozens|hundreds) of (expats|owners|clients|customers)/iu],
]

function inventes(texte: string): string[] {
  return INVENTES.filter(([, motif]) => motif.test(texte)).map(([nom]) => nom)
}

describe('sinais de confiança PT : rien d’inventé (audit SEO de décembre 2026)', () => {
  it('accueil /pt/ : ni avis, ni note, ni compteur ; délai confirmé gardé ; renvoi vers /pt/avaliacoes/ et carte pro dite « Exemplo ilustrativo »', () => {
    const { container } = render(
      <LanguageProvider initialLocale="pt">
        <HomePage />
      </LanguageProvider>,
    )
    const texte = container.textContent ?? ''
    expect(inventes(texte)).toEqual([])
    expect(texte).toContain('Não publicamos avaliações fabricadas.')
    expect(container.querySelector('a[href="/pt/avaliacoes/"]')).not.toBeNull()
    expect(texte).toContain('Exemplo ilustrativo')
    expect(texte).toContain('Profissionais verificados · Resposta em 2h')
  })

  it('/pt/mercados/publicar/ : plus de bloc « Em números » ni de témoignage', () => {
    const texte = render(<PublierMarcheClient isPt />).container.textContent ?? ''
    expect(inventes(texte)).toEqual([])
    expect(texte).not.toContain('Em números')
    expect(texte).not.toContain('O que dizem')
    // Sous le H1 : « profissionais verificados » (vérification réelle) au lieu de « certificados ». Le formulaire garde
    // « QualiBAT certificado » parmi ses filtres : seule la formule retirée est visée.
    expect(texte).toContain('profissionais verificados próximos de si')
    expect(texte).not.toContain('profissionais certificados')
    // Le bloc de garantie, réel, reste, comme le délai confirmé le 13/10/2026.
    expect(texte).toContain('Resposta < 2h')
    expect(texte).toContain('100% seguro e gratuito')
  })

  it('/pt/como-funciona/ : plus d’« avaliações de outros clientes », aucune n’étant encore publiée', () => {
    const texte = render(<ComoFuncionaPage />).container.textContent ?? ''
    expect(inventes(texte)).toEqual([])
    expect(texte).toContain('Consulte os perfis verificados e os preços.')
  })

  it('FAQ de /pt/simulador-orcamento/, article de blog manutencao-alojamento-local-airbnb-portugal et description de partage de /pt/profissionais-verificados/ : plus aucune « avaliação » promise, aucune n’étant encore publiée', () => {
    const texte = render(<SimuladorOrcamentoPage />).container.textContent ?? ''
    expect(inventes(texte)).toEqual([])
    expect(texte).not.toMatch(/avalia[çc][õo]es/i)
    expect(texte).toContain('Compare perfis e tarifas antes de reservar.')
    const artigo = BLOG_ARTICLES.find((a) => a.slug === 'manutencao-alojamento-local-airbnb-portugal')
    const corpo = [artigo?.intro, ...(artigo?.sections ?? []).map((s) => `${s.heading} ${s.content}`)].join(' ')
    expect(inventes(corpo)).toEqual([])
    expect(corpo).not.toMatch(/avalia[çc][õo]es/i)
    // Décisions de l'audit : ni chiffres de marché sans source (33 %, 15.000 imóveis, ocupação, preço por noite, estrelas), ni
    // coût en pourcentage de la receita, ni « alvará atualizado », tableau de bord multi-imóveis ou « Mensalidade previsível ».
    expect(corpo).not.toMatch(/33%|15\.000|65-75%|4,8 estrelas|15-25%|€2\.200|€4\.900|alvará atualizado|dashboard|Mensalidade/)
    expect(corpo).toContain('Profissionais verificados (identidade, qualificações e seguro RC)')
    expect(corpo).toContain('Resposta rápida para urgências: menos de 2 horas no Porto e arredores.')
    expect(String(metadataVerificados.openGraph?.description)).not.toMatch(/avalia[çc][õo]es/i)
  })

  it('décisions de l’audit : ni certification ni « excelência » non prouvées (accueil /pt/, grille, /pt/especialidades/, partage de /pt/mercados/publicar/), « Recomendado » au lieu de « O mais popular » ; accueil FR inchangé', () => {
    const accueil = render(
      <LanguageProvider initialLocale="pt">
        <HomePage />
      </LanguageProvider>,
    ).container.textContent ?? ''
    // Bloc des garanties : l'assurance, le registre commercial et le RGPD, réels, restent.
    expect(accueil).not.toMatch(/Qualidade Certificada|Profissionais de Excelência|CERTIFICAÇÕES|O mais popular|certificados e segurados/)
    expect(accueil).toContain('SEGUROS E CONFORMIDADE')
    for (const garantia of ['Seguros & RC Profissional', 'Registo Comercial', 'Conformidade com o RGPD']) expect(accueil).toContain(garantia)
    expect(accueil).toContain('verificados e segurados')
    expect(accueil).toContain('Recomendado')
    const accueilFr = render(
      <LanguageProvider initialLocale="fr">
        <HomePage />
      </LanguageProvider>,
    ).container.textContent ?? ''
    for (const texte of ['CERTIFICATIONS & PARTENAIRES', 'Qualibat', 'Artisan du Goût', 'Le plus populaire', 'Proof of Work', 'RGPD Conforme']) expect(accueilFr).toContain(texte)
    const parceiro = render(<TorneSeParceiroPage />).container.textContent ?? ''
    expect(parceiro).not.toMatch(/Mais popular/i)
    expect(parceiro).toContain('Recomendado')
    const especialidades = render(<EspecialidadesPage />).container.textContent ?? ''
    expect(especialidades).not.toMatch(/certificad|alvará válido/i)
    expect(especialidades).toContain('processo camarário')
    expect(String(metadataPublicar.openGraph?.description)).not.toMatch(/certificad/)
    // Grille : sous-titre du H1 de chaque métier, introduction propre à une ville (serviceCityOverrides), FAQ ar-condicionado
    // et réponse faz-tudo reformulée ; titre et description de chaque métier, publiés par /llms-full.txt, et textes d'urgence.
    // « RECE » en mot entier et sensible à la casse : « oferece » ou « aparece » ne sont pas visés.
    const fazTudo = SERVICES.find((s) => s.slug === 'faz-tudo')?.faqs[2]?.answer ?? ''
    expect(fazTudo).toContain('profissional da especialidade')
    const textosGrelha = [
      ...SERVICES.flatMap((s) => [s.heroSubtitle, s.metaTitle, s.metaDesc, s.urgency.metaTitle, s.urgency.metaDesc, s.urgency.heroSubtitle]),
      ...CITIES.flatMap((c) => Object.values(c.serviceCityOverrides ?? {}).map((o) => o.intro ?? '')),
      ...(SERVICES.find((s) => s.slug === 'ar-condicionado')?.faqs ?? []).map((f) => f.answer),
      fazTudo,
    ]
    expect(textosGrelha.filter((t) => /certificad|F-Gás/i.test(t) || /\bRECE\b/.test(t))).toEqual([])
  })

  it('pages Porto FR, NL et ES (gabarit commun) et accueils NL et ES : plus de note, de nombre d’avis, d’avis d’autres investisseurs ni de clientèle affirmée, délai confirmé gardé', () => {
    const pages = [...FR_INVESTOR_PAGES, ...NL_INVESTOR_PAGES, ...ES_INVESTOR_PAGES]
    expect(pages.length).toBeGreaterThan(10)
    const fautives = pages
      .map((page) => [page.slug, inventes(render(<InvestorPageTemplate page={page} />).container.textContent ?? '')] as const)
      .filter(([, trouves]) => trouves.length)
    expect(fautives).toEqual([])
    const nl = render(<NlHubPage />).container.textContent ?? ''
    const es = render(<EsHubPage />).container.textContent ?? ''
    expect([inventes(nl), inventes(es)]).toEqual([[], []])
    expect(nl).toContain('Reactie < 30 min')
    expect(es).toContain('Respuesta < 30 min')
  })

  it('pages anglaises (accueil, urgence Porto et services) : plus de « 4.9/5 from 127 reviews », de « 127 verified reviews », d’avis d’expatriés ni de clientèle affirmée (« Many of our clients are… », « Most of our international clients… »), délai confirmé gardé', async () => {
    const accueil = render(<EnHomePage />).container.textContent ?? ''
    expect(inventes(accueil)).toEqual([])
    const urgence = render(<EnEmergencyPage />).container.textContent ?? ''
    expect(inventes(urgence)).toEqual([])
    expect(urgence).not.toContain('Trusted by expats')
    expect(urgence).toContain('respond within 1 hour')
    const slugs = getAllEnServiceSlugs()
    expect(slugs.length).toBeGreaterThan(3)
    const fautives: Array<[string, string[]]> = []
    const rangeesVides: string[] = []
    for (const slug of slugs) {
      const { container } = render(await EnServicePage({ params: Promise.resolve({ slug }) }))
      const trouves = inventes(container.textContent ?? '')
      if (trouves.length) fautives.push([slug, trouves])
      if (container.querySelector('div.flex.flex-wrap.gap-2.mb-4:empty')) rangeesVides.push(slug)
    }
    expect(fautives).toEqual([])
    expect(rangeesVides).toEqual([])
  })

  it('images de partage : ni « certificados » ni « Certified » dans les sous-titres par défaut PT et EN (pages Porto EN, NL et ES), sous-titre « vérifiés » sur les pages Porto FR', () => {
    // app/api/og/route.tsx n'exporte que GET : ses sous-titres par défaut se lisent dans le fichier. Le défaut FR, qui sert
    // tout le marché français, ne change pas : les quatre pages Porto FR passent leur propre sous-titre.
    const og = readFileSync(join(process.cwd(), 'app/api/og/route.tsx'), 'utf8')
    expect(og).toContain("defSub: 'Profissionais verificados e segurados, perto de si.'")
    expect(og).toContain("defSub: 'Verified, insured professionals near you.'")
    expect(og).not.toMatch(/Profissionais certificados|Certified, insured/)
    for (const metadata of [metadataPlombierPorto, metadataElectricienPorto, metadataTravauxPorto, metadataEntretienPorto]) {
      const url = new URL(String((metadata.openGraph?.images as Array<{ url: string }>)[0].url))
      expect(url.searchParams.get('subtitle')).toBe('Artisans vérifiés et assurés, à Porto.')
      expect(url.searchParams.get('locale')).toBe('fr')
    }
  })
})
