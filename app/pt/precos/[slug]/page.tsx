import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { PHONE_PT } from '@/lib/constants'
import { CITIES } from '@/lib/data/seo-pages-data'
import { emConcelho, nomeServicoNaCidade } from '@/lib/seo/pt-meta'

// ── Données des guides : ce qui fait varier le prix, sans tableau (aucun prix sans source, décision du 19/12/2026) ──

interface PriceGuideData {
  slug: string
  name: string
  icon: string
  intro: string
  factors: string[]
  regionContext: string
  faqs: { question: string; answer: string }[]
  relatedCities: { name: string; slug: string }[]
  // Cartes « Artigos relacionados » : `label` = titre affiché, `slug` = article
  // publié de BLOG_ARTICLES (lib/data/seo-pages-data.ts) ; null = hub /pt/blog/
  // quand aucun article publié ne traite le sujet.
  relatedBlogs: { label: string; slug: string | null }[]
}

const PRICE_GUIDES: Record<string, PriceGuideData> = {
  canalizador: {
    slug: 'canalizador',
    name: 'Canalizador',
    icon: '\uD83D\uDEBF',
    intro: 'O preço de um serviço de canalização na região do Tâmega e Sousa depende do tipo de intervenção. Desde uma simples reparação de torneira até à substituição completa de uma banheira por base de duche, explicamos o que faz variar o orçamento dos profissionais verificados na zona de Marco de Canaveses, Penafiel e Amarante.',
    factors: [
      'Tipo de intervenção (reparação vs. substituição completa)',
      'Urgência do serviço (intervenções fora de horário custam mais)',
      'Necessidade de pesquisa de fuga oculta com equipamento especializado',
      'Material e peças a substituir (torneira básica vs. premium)',
      'Acessibilidade das canalizações (paredes, pavimentos)',
      'Deslocação do profissional até ao local',
    ],
    regionContext: 'Cada intervenção é diferente: um desentupimento simples não se compara com uma pesquisa de fuga oculta com equipamento especializado. Por isso este guia não dá preços de tabela: o profissional avalia o trabalho e apresenta um orçamento gratuito e detalhado antes de começar.',
    faqs: [
      {
        question: 'Quanto custa chamar um canalizador para uma urgência?',
        answer: 'Depende da gravidade (fuga de água, rotura), do trabalho a fazer e do horário: fora do horário normal (à noite ou ao fim de semana), uma intervenção urgente custa mais. Peça o orçamento antes da intervenção.',
      },
      {
        question: 'O diagnóstico é cobrado mesmo se não fizer a reparação?',
        answer: 'Depende do profissional: a deslocação e o diagnóstico podem ter um custo, que muitos profissionais da VITFIX incluem no orçamento final caso o cliente aceite a reparação. Confirme-o ao marcar a visita.',
      },
      {
        question: 'Quanto custa substituir uma banheira por um poliban?',
        answer: 'O preço depende dos materiais escolhidos (base de duche, resguardo, revestimentos) e da complexidade da instalação. Inclui, em regra, a remoção da banheira, a preparação do espaço, a instalação da base de duche, a torneira e os revestimentos. O orçamento é gratuito e detalhado.',
      },
      {
        question: 'Com que frequência devo fazer a revisão do esquentador?',
        answer: 'Recomenda-se uma revisão anual do esquentador. Esta revisão inclui a limpeza, a verificação de segurança e o ajuste da combustão. Um esquentador bem mantido dura mais tempo e consome menos gás.',
      },
    ],
    relatedCities: [
      { name: 'Marco de Canaveses', slug: 'marco-de-canaveses' },
      { name: 'Penafiel', slug: 'penafiel' },
      { name: 'Amarante', slug: 'amarante' },
    ],
    relatedBlogs: [
      { label: 'como desentupir canos', slug: 'cano-entupido-como-resolver' },
      { label: 'poupar agua casa', slug: null },
      { label: 'sinais fuga agua', slug: 'fuga-agua-como-agir' },
    ],
  },

  eletricista: {
    slug: 'eletricista',
    name: 'Eletricista',
    icon: '\u26A1',
    intro: 'O preço dos serviços elétricos na região do Tâmega e Sousa depende da complexidade da intervenção. Desde a substituição de uma tomada até à instalação de painéis solares, explicamos o que faz variar o orçamento dos eletricistas verificados em Marco de Canaveses, Penafiel e Amarante.',
    factors: [
      'Complexidade da instalação elétrica existente',
      'Necessidade de certificação ou relatório técnico',
      'Tipo de equipamento a instalar (básico vs. premium)',
      'Extensão da cablagem necessária',
      'Conformidade com normas de segurança em vigor',
      'Acesso ao quadro elétrico e canalizações técnicas',
    ],
    // Plus de certification électrique dite obligatoire pour vendre ou louer : affirmation sans source, retirée comme sur les
    // pages Porto par l'audit SEO de décembre 2026 (règle 0.2), ici et dans la FAQ.
    regionContext: 'O preço de um trabalho elétrico depende da dimensão e do estado da instalação. Como qualquer outro trabalho, é orçamentado gratuitamente e sem compromisso.',
    faqs: [
      {
        question: 'Quanto custa trocar o quadro elétrico de uma casa?',
        answer: 'O preço da substituição de um quadro elétrico depende do número de circuitos, da necessidade de cablagem adicional e do tipo de disjuntores instalados. Inclui geralmente os materiais e a mão de obra. O orçamento é gratuito e detalhado.',
      },
      {
        question: 'Quanto custa instalar ar condicionado?',
        answer: 'O preço da instalação varia consoante o tipo de equipamento (split, multi-split), a localização da unidade exterior e a necessidade de furações ou cablagem adicional. O orçamento é gratuito e distingue a instalação do equipamento.',
      },
      {
        question: 'Vale a pena instalar painéis solares na região?',
        answer: 'A região do Tâmega e Sousa tem boa exposição solar; o retorno do investimento depende do consumo da casa e da potência instalada, e deve constar do orçamento, com o preço da instalação.',
      },
    ],
    relatedCities: [
      { name: 'Marco de Canaveses', slug: 'marco-de-canaveses' },
      { name: 'Penafiel', slug: 'penafiel' },
      { name: 'Amarante', slug: 'amarante' },
    ],
    relatedBlogs: [
      { label: 'seguranca eletrica casa', slug: null },
      { label: 'certificacao eletrica', slug: null },
      { label: 'paineis solares portugal', slug: null },
    ],
  },

  pintor: {
    slug: 'pintor',
    name: 'Pintor',
    icon: '\uD83C\uDFA8',
    intro: 'O preço de uma pintura na região do Tâmega e Sousa varia consoante a área, o tipo de superfície e os acabamentos escolhidos. Explicamos o que faz variar o orçamento dos pintores profissionais verificados em Marco de Canaveses, Penafiel e Amarante.',
    // Aucun prix (décision du propriétaire du 19/12/2026, après celle du 23/10/2026 sur la façade, « Pas de prix, devis ») :
    // la peinture de façade est chiffrée sur devis après visite, page /pt/servicos/renovacao-de-fachadas/ (voir regionContext).
    factors: [
      'Área total a pintar (m\u00B2)',
      'Estado das paredes (necessidade de preparação ou reparação)',
      'Tipo de tinta escolhida (acrílica, esmalte, epoxy)',
      'Número de demãos necessárias',
      'Trabalho em altura (andaimes para fachadas)',
      'Tratamentos adicionais (anti-humidade, impermeabilização)',
    ],
    regionContext: 'A pintura de um apartamento depende da área, do estado das paredes e do número de demãos. A pintura de fachadas exteriores não tem preço de tabela: depende da área, do acesso (andaime ou acesso por corda), do estado do reboco e das infiltrações. A equipa VITFIX faz uma visita e envia um orçamento gratuito (página Renovação de fachadas, nos distritos do Porto, Braga e Aveiro).',
    faqs: [
      {
        question: 'Quanto custa pintar um apartamento T2?',
        answer: 'O preço da pintura completa de um apartamento T2 (sala, quartos, cozinha, casa de banho e corredores) depende da área, do estado das superfícies e da tinta escolhida. Inclui, em regra, a preparação das superfícies, a aplicação de primário e duas demãos de tinta; o tratamento de humidades e as reparações estruturais são orçamentados à parte.',
      },
      {
        question: 'A tinta está incluída no preço?',
        answer: 'Depende do profissional. Alguns pintores incluem a tinta no orçamento, enquanto outros cobram separadamente. Na VITFIX, recomendamos pedir um orçamento detalhado que discrimine mão de obra e materiais.',
      },
      {
        question: 'Quanto tempo demora a pintar uma divisão?',
        answer: 'A pintura de uma divisão de 12-15m\u00B2 demora geralmente 1 a 2 dias, incluindo a preparação (proteção do chão, fita de pintor) e duas demãos. O tempo pode aumentar se for necessário reparar fissuras, aplicar massa corrida ou tratar humidades.',
      },
      {
        question: 'Como tratar a humidade antes de pintar?',
        answer: 'O tratamento anti-humidade antes da pintura inclui a limpeza do bolor, a aplicação de produto anti-fungos, a impermeabilização e a pintura final com tinta anti-humidade; o preço depende da área e do estado da parede. É essencial tratar a causa da humidade (infiltração, condensação) antes de pintar.',
      },
    ],
    relatedCities: [
      { name: 'Marco de Canaveses', slug: 'marco-de-canaveses' },
      { name: 'Penafiel', slug: 'penafiel' },
      { name: 'Amarante', slug: 'amarante' },
    ],
    relatedBlogs: [
      { label: 'como escolher tinta', slug: null },
      { label: 'preparar paredes pintura', slug: null },
      { label: 'humidade paredes solucoes', slug: 'humidade-parede-causas-reparacao' },
    ],
  },
}

const VALID_SLUGS = ['canalizador', 'eletricista', 'pintor'] as const

// ── Static params ──
export function generateStaticParams() {
  return VALID_SLUGS.map(slug => ({ slug }))
}

// ── Dynamic SEO metadata ──
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const guide = PRICE_GUIDES[slug]
  if (!guide) return {}

  // Phase 1 SEO PT : marque une fois (template du layout).
  const title = `Preço de um ${guide.name.toLowerCase()}: o que conta no orçamento`
  const description = `O que faz variar o preço de um ${guide.name.toLowerCase()} na região do Porto e do Tâmega e Sousa, e como pedir um orçamento grátis e detalhado, sem compromisso.`

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: 'VITFIX',
      locale: 'pt_PT',
      type: 'website',
      images: [{ url: 'https://vitfix.io/api/og/?locale=pt', width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
    alternates: {
      canonical: `https://vitfix.io/pt/precos/${slug}/`,
    },
  }
}

// ── Page Component ──
export default async function PrecosServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const guide = PRICE_GUIDES[slug]
  if (!guide) notFound()

  // Schema.org BreadcrumbList (phase 1 SEO PT : plus de FAQPage, résultat enrichi retiré par Google)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'VITFIX', item: 'https://vitfix.io/pt/' },
          { '@type': 'ListItem', position: 2, name: 'Preços', item: 'https://vitfix.io/pt/precos/' },
          { '@type': 'ListItem', position: 3, name: `Preços ${guide.name}`, item: `https://vitfix.io/pt/precos/${slug}/` },
        ],
      },
    ],
  }

  return (
    <div className="min-h-screen bg-warm-gray">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* -- HERO -- */}
      <section className="relative overflow-hidden pt-16 pb-14 md:pt-20 md:pb-18" style={{ background: 'linear-gradient(135deg, rgba(255,214,0,0.08) 0%, #fff 40%, #F5F3EF 100%)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Breadcrumb */}
          <nav aria-label="Trilho de navegação" className="mb-6 text-sm text-text-muted">
            <Link href="/pt/" className="hover:text-yellow transition">VITFIX</Link>
            <span className="mx-2">/</span>
            <Link href="/pt/precos/" className="hover:text-yellow transition">Preços</Link>
            <span className="mx-2">/</span>
            <span className="text-dark font-medium">Preços {guide.name}</span>
          </nav>

          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-yellow/10 border border-yellow/25 text-sm font-semibold mb-5">
            <span className="text-lg">{guide.icon}</span>
            <span className="text-dark">{guide.name} · Orçamento grátis</span>
          </div>

          <h1 className="font-display text-[clamp(2rem,4.5vw,3.2rem)] font-extrabold tracking-tight leading-[1.1] text-dark mb-4">
            Preço de um {guide.name.toLowerCase()}: o que conta no orçamento
          </h1>
          <p className="text-lg text-text-muted max-w-2xl mb-8 leading-relaxed">
            {guide.intro}
          </p>

          {/* CTAs */}
          <div className="flex flex-wrap gap-3 mb-10">
            <Link
              href="/pt/pesquisar/"
              className="inline-flex items-center gap-2 bg-yellow text-dark font-display font-bold rounded-full px-7 py-3 text-[0.95rem] hover:bg-yellow-light hover:-translate-y-0.5 transition-all shadow-[0_6px_20px_rgba(255,214,0,0.3)]"
            >
              Pedir orçamento grátis
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </Link>
            <a
              href={`tel:${PHONE_PT}`}
              className="inline-flex items-center gap-2 bg-dark text-white rounded-full font-bold px-7 py-3 text-[0.95rem] hover:bg-dark/90 hover:-translate-y-0.5 transition-all"
            >
              <span className="text-lg">📞</span>
              Ligar +351 912 014 971
            </a>
            <a
              href={`https://wa.me/${PHONE_PT.replace('+', '')}?text=${encodeURIComponent('Olá VITFIX, gostaria de pedir um orçamento')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 border-[1.5px] border-dark text-dark rounded-full font-medium px-7 py-3 text-[0.95rem] bg-transparent hover:bg-dark hover:text-white transition-all"
            >
              <span className="text-lg">💬</span>
              WhatsApp
            </a>
          </div>

          {/* Trust indicators */}
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-muted">
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Profissionais verificados</span>
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Orçamento grátis</span>
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Sem compromisso</span>
          </div>
        </div>
      </section>

      {/* -- FACTORS AFFECTING PRICE -- */}
      <section className="py-14 md:py-18 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-3">
            Fatores que influenciam o preço
          </h2>
          <p className="text-text-muted mb-8 max-w-2xl">
            O preço final de um serviço de {guide.name.toLowerCase()} depende de vários fatores. Conheça os principais para entender melhor os orçamentos que recebe.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {guide.factors.map((factor, i) => (
              <div key={i} className="flex items-start gap-3 p-4 bg-warm-gray rounded-xl border border-border/50">
                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-yellow/15 flex items-center justify-center text-yellow text-sm font-bold mt-0.5">✓</span>
                <span className="text-[0.93rem] text-dark leading-relaxed">{factor}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* -- REGION CONTEXT -- */}
      <section className="py-14 md:py-18">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 mb-3">
            <span className="text-2xl">📍</span>
            <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight text-dark">
              Orçamento na região do Tâmega e Sousa
            </h2>
          </div>
          <div className="p-6 md:p-8 bg-white rounded-2xl border border-border/50 mt-6">
            <p className="text-[0.95rem] text-dark leading-relaxed">
              {guide.regionContext}
            </p>
          </div>

          {/* City links */}
          <div className="mt-8">
            <h3 className="font-display text-xl font-bold mb-4">
              {guide.name} nas principais cidades
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {guide.relatedCities.map(city => (
                <Link
                  key={city.slug}
                  href={`/pt/servicos/${guide.slug}-${city.slug}/`}
                  className="flex items-center gap-3 p-4 rounded-xl border border-border/50 hover:border-yellow hover:bg-yellow/5 transition-all group"
                >
                  <span className="text-xl">{guide.icon}</span>
                  <div>
                    <span className="font-semibold text-dark group-hover:text-yellow transition-colors">{nomeServicoNaCidade(guide, CITIES.find((c) => c.slug === city.slug) ?? { distrito: '' })} {emConcelho(city.name)}</span>
                    <span className="block text-xs text-text-muted">Ver profissionais</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* -- URGENCY CTA -- */}
      <section className="py-12 md:py-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-2xl p-8 md:p-12 text-center" style={{ background: 'linear-gradient(135deg, #FFF8E1 0%, #FFF3E0 50%, #FFE0B2 100%)' }}>
            <div className="absolute top-0 right-0 w-40 h-40 bg-yellow/10 rounded-full -translate-y-1/2 translate-x-1/2" />
            <div className="relative">
              <span className="text-4xl mb-4 block">💰</span>
              <h3 className="font-display text-xl md:text-2xl font-bold text-dark mb-3">
                Quer saber o preço do seu trabalho?
              </h3>
              <p className="text-text-muted mb-6 max-w-lg mx-auto leading-relaxed">
                Cada trabalho é diferente. Para um orçamento personalizado, gratuito e sem compromisso, contacte um dos nossos profissionais verificados.
              </p>
              <Link
                href="/pt/pesquisar/"
                className="inline-flex items-center gap-2 bg-dark text-white font-display font-bold rounded-full px-8 py-3.5 text-[0.95rem] hover:bg-mid transition-all"
              >
                Encontrar {guide.name.toLowerCase()} agora
                <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* -- FAQ -- */}
      <section className="py-14 md:py-18 bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-3">
            Perguntas frequentes, Preços {guide.name}
          </h2>
          <p className="text-text-muted mb-8">
            Respostas às dúvidas mais comuns sobre os preços de serviços de {guide.name.toLowerCase()}.
          </p>
          <div className="space-y-4">
            {guide.faqs.map((faq, i) => (
              <details key={i} className="group rounded-2xl border border-border/50 bg-warm-gray overflow-hidden">
                <summary className="flex items-center justify-between gap-4 p-5 cursor-pointer list-none font-display font-bold text-dark hover:text-yellow transition select-none">
                  <span className="text-[0.95rem]">{faq.question}</span>
                  <span className="flex-shrink-0 w-6 h-6 rounded-full bg-yellow/15 flex items-center justify-center text-yellow text-sm font-bold group-open:rotate-45 transition-transform">+</span>
                </summary>
                <div className="px-5 pb-5 text-[0.93rem] text-dark/80 leading-relaxed">
                  {faq.answer}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* -- RELATED BLOG -- */}
      <section className="py-14 md:py-18">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-6">
            Artigos relacionados
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {guide.relatedBlogs.map(blog => (
              <Link
                key={blog.label}
                href={blog.slug ? `/pt/blog/${blog.slug}/` : '/pt/blog/'}
                className="p-5 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-sm transition-all group"
              >
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-lg">{guide.icon}</span>
                  <span className="text-xs font-semibold uppercase tracking-wider text-yellow">Guia</span>
                </div>
                <h3 className="font-display font-bold text-dark group-hover:text-yellow transition-colors mb-2 capitalize">
                  {blog.label}
                </h3>
                <p className="text-sm text-text-muted">Ler artigo completo</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* -- OTHER PRICE GUIDES -- */}
      <section className="py-14 md:py-18 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-6">
            Outros guias de preços
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {VALID_SLUGS.filter(s => s !== slug).map(otherSlug => {
              const other = PRICE_GUIDES[otherSlug]
              return (
                <Link
                  key={otherSlug}
                  href={`/pt/precos/${otherSlug}/`}
                  className="p-6 bg-warm-gray rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group text-center"
                >
                  <span className="text-3xl block mb-3">{other.icon}</span>
                  <span className="font-display font-bold text-dark group-hover:text-yellow transition-colors">Preços {other.name}</span>
                  <span className="block text-sm text-text-muted mt-1">Ver o guia</span>
                </Link>
              )
            })}
          </div>
        </div>
      </section>

      {/* -- BOTTOM CTA -- */}
      <section className="py-16 md:py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2.2rem)] font-extrabold tracking-tight mb-4">
            Precisa de um {guide.name.toLowerCase()} na região?
          </h2>
          <p className="text-text-muted mb-8 max-w-md mx-auto">
            Encontre profissionais verificados perto de si em poucos cliques. Orçamento grátis, sem compromisso.
          </p>
          <Link
            href="/pt/pesquisar/"
            className="inline-flex items-center gap-2 bg-yellow text-dark font-display font-bold rounded-full px-8 py-4 text-base hover:bg-yellow-light hover:-translate-y-0.5 transition-all shadow-[0_6px_20px_rgba(255,214,0,0.3)]"
          >
            Encontrar {guide.name.toLowerCase()} agora
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          </Link>
        </div>
      </section>
    </div>
  )
}
