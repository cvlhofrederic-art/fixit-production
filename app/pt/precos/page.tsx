import type { Metadata } from 'next'
import Link from 'next/link'
import { PHONE_PT } from '@/lib/constants'

// Phase 1 SEO PT : marque une fois (template du layout).
export const metadata: Metadata = {
  title: 'Quanto custa um canalizador, eletricista ou pintor?',
  description: 'O que faz variar o preço de um canalizador, de um eletricista ou de um pintor no Porto e no Tâmega e Sousa, e como pedir um orçamento grátis.',
  openGraph: {
    title: 'Guias de preços: serviços para a sua casa | VITFIX',
    description: 'O que faz variar o preço de canalização, eletricidade e pintura, e orçamento grátis com profissionais verificados na região do Tâmega e Sousa.',
    siteName: 'VITFIX',
    locale: 'pt_PT',
    type: 'website',
    images: [{ url: 'https://vitfix.io/api/og/?locale=pt', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
  },
  alternates: {
    canonical: 'https://vitfix.io/pt/precos/',
  },
}

const PRICE_GUIDES = [
  {
    slug: 'canalizador',
    name: 'Canalizador',
    icon: '🛁',
    description: 'Reparação de torneiras, desentupimentos, fugas de água, substituição de banheira por base de duche e mais.',
  },
  {
    slug: 'eletricista',
    name: 'Eletricista',
    icon: '⚡',
    description: 'Instalação de tomadas, quadros elétricos, disjuntores, certificação elétrica, ar condicionado e painéis solares.',
  },
  {
    slug: 'pintor',
    name: 'Pintor',
    icon: '🎨',
    description: 'Pintura interior e exterior, tratamento anti-humidade, lacagem de portas, estuque e massa de acabamento.',
  },
]

export default function PrecosHubPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: 'Guias de preços VITFIX',
        description: 'O que faz variar o preço dos serviços de canalização, eletricidade e pintura na região do Tâmega e Sousa.',
        url: 'https://vitfix.io/pt/precos/',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'VITFIX', item: 'https://vitfix.io/pt/' },
          { '@type': 'ListItem', position: 2, name: 'Preços', item: 'https://vitfix.io/pt/precos/' },
        ],
      },
    ],
  }

  return (
    <div className="min-h-screen bg-warm-gray">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* -- HERO -- */}
      <section className="pt-16 pb-12 md:pt-20 md:pb-16" style={{ background: 'linear-gradient(135deg, rgba(255,214,0,0.08) 0%, #fff 40%, #F5F3EF 100%)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label="Trilho de navegação" className="mb-6 text-sm text-text-muted">
            <Link href="/pt/" className="hover:text-yellow transition">VITFIX</Link>
            <span className="mx-2">/</span>
            <span className="text-dark font-medium">Preços</span>
          </nav>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-yellow/10 border border-yellow/25 text-sm font-semibold mb-4">
            <span>💰</span>
            <span className="text-dark">Guias de preços</span>
          </div>

          <h1 className="font-display text-[clamp(2rem,4.5vw,3.2rem)] font-extrabold tracking-tight leading-[1.1] text-dark mb-4">
            Quanto Custa um Serviço para a Sua Casa?
          </h1>
          <p className="text-lg text-text-muted max-w-2xl leading-relaxed">
            Saiba o que faz variar o preço de um serviço de canalização, eletricidade ou pintura em Marco de Canaveses, Penafiel, Amarante e toda a região do Tâmega e Sousa, e peça um orçamento grátis.
          </p>
        </div>
      </section>

      {/* -- PRICE GUIDES GRID -- */}
      <section className="py-14 md:py-18">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-3">
            Guias de preços por serviço
          </h2>
          <p className="text-text-muted mb-8 max-w-2xl">
            Selecione um serviço para ver o que conta no preço e como pedir um orçamento.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {PRICE_GUIDES.map(guide => (
              <Link
                key={guide.slug}
                href={`/pt/precos/${guide.slug}/`}
                className="group p-6 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all"
              >
                <span className="text-4xl block mb-4">{guide.icon}</span>
                <h3 className="font-display text-xl font-bold text-dark group-hover:text-yellow transition-colors mb-2">
                  Preços de {guide.name.toLowerCase()}
                </h3>
                <p className="text-sm text-text-muted leading-relaxed mb-4">
                  {guide.description}
                </p>
                <div className="mt-4 pt-4 border-t border-border/30 flex items-center justify-between">
                  <span className="text-sm font-semibold text-yellow">Ver o guia</span>
                  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" className="text-yellow"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* -- PRICE FACTORS -- */}
      <section className="py-14 md:py-18 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 mb-3">
            <span className="text-2xl">📋</span>
            <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight text-dark">
              Como se define o preço
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-8">
            <div>
              <h3 className="font-display font-bold text-dark mb-3">Porque não há preços de tabela?</h3>
              <p className="text-text-muted leading-relaxed mb-4">
                Cada trabalho é diferente: a mesma reparação pode custar mais ou menos conforme o estado da casa, o acesso e os materiais. Por isso estes guias não dão preços de tabela: explicam o que faz variar o preço.
              </p>
              <p className="text-text-muted leading-relaxed">
                O profissional avalia o trabalho e apresenta um orçamento gratuito e detalhado, antes de qualquer intervenção.
              </p>
            </div>
            <div>
              <h3 className="font-display font-bold text-dark mb-3">O que influencia o preço final?</h3>
              <ul className="space-y-3">
                {[
                  'Complexidade e duração do trabalho',
                  'Materiais e peças necessárias',
                  'Urgência da intervenção (fora de horário)',
                  'Acessibilidade do local',
                  'Deslocação (distância do profissional)',
                  'Necessidade de equipamento especializado',
                ].map((item, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-yellow/15 flex items-center justify-center text-yellow text-sm font-bold mt-0.5">✓</span>
                    <span className="text-[0.93rem] text-dark leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* -- REGION CONTEXT -- */}
      <section className="py-14 md:py-18">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 mb-3">
            <span className="text-2xl">📍</span>
            <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight text-dark">
              Na região do Tâmega e Sousa
            </h2>
          </div>
          <p className="text-text-muted mb-8 max-w-2xl">
            Em Marco de Canaveses, Penafiel, Amarante, Baião e nos concelhos vizinhos, o orçamento é grátis e sem compromisso.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { city: 'Marco de Canaveses', icon: '🏘️' },
              { city: 'Penafiel', icon: '🏘️' },
              { city: 'Amarante', icon: '🏘️' },
              { city: 'Baião', icon: '🏘️' },
            ].map(item => (
              <div key={item.city} className="p-5 bg-white rounded-2xl border border-border/50 text-center">
                <span className="text-2xl block mb-2">{item.icon}</span>
                <span className="font-display font-bold text-dark">{item.city}</span>
                <span className="block text-xs text-text-muted mt-1">Orçamento grátis</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* -- CTA -- */}
      <section className="py-16 md:py-20 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2.2rem)] font-extrabold tracking-tight mb-4">
            Peça um orçamento grátis e sem compromisso
          </h2>
          <p className="text-text-muted mb-8 max-w-md mx-auto">
            Cada trabalho tem o seu preço. Para um orçamento exato, contacte um dos nossos profissionais verificados.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/pt/pesquisar/"
              className="inline-flex items-center gap-2 bg-yellow text-dark font-display font-bold rounded-full px-8 py-4 text-base hover:bg-yellow-light hover:-translate-y-0.5 transition-all shadow-[0_6px_20px_rgba(255,214,0,0.3)]"
            >
              Pedir orçamento grátis
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </Link>
            <a
              href={`tel:${PHONE_PT}`}
              className="inline-flex items-center gap-2 bg-dark text-white font-display font-bold rounded-full px-8 py-4 text-base hover:bg-dark/90 hover:-translate-y-0.5 transition-all"
            >
              📞 Ligar +351 912 014 971
            </a>
            <a
              href={`https://wa.me/${PHONE_PT.replace('+', '')}?text=${encodeURIComponent('Olá VITFIX, gostaria de pedir um orçamento.')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-[#25D366] text-white font-display font-bold rounded-full px-8 py-4 text-base hover:bg-[#20ba59] transition-all"
            >
              💬 WhatsApp
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}
