import type { Metadata } from 'next'
import SimuladorOrcamentoClient from './SimuladorOrcamentoClient'

// Phase 1 SEO PT : marque une fois (template du layout), x-default sur la page FR (comme elle le déclare).
export const metadata: Metadata = {
  title: 'Simulador de orçamento grátis para as suas obras',
  description: 'Descreva as suas obras e peça um orçamento grátis: canalização, eletricidade, pintura, serralharia, telhado, jardinagem e mais. Sem compromisso.',
  alternates: {
    canonical: 'https://vitfix.io/pt/simulador-orcamento/',
    languages: {
      'pt-PT': 'https://vitfix.io/pt/simulador-orcamento/',
      'fr-FR': 'https://vitfix.io/fr/simulateur-devis/',
      'x-default': 'https://vitfix.io/fr/simulateur-devis/',
    },
  },
  openGraph: {
    title: 'Simulador de Orçamento Grátis : VITFIX',
    description: 'Descreva as suas obras e peça um orçamento grátis, sem compromisso.',
    url: 'https://vitfix.io/pt/simulador-orcamento/',
    siteName: 'VITFIX',
    locale: 'pt_PT',
    type: 'website',
    images: [{ url: 'https://vitfix.io/api/og/?locale=pt', width: 1200, height: 630 }],
  },
}

// Réponses de prix sans fourchette (décision du propriétaire du 19/12/2026 : aucun prix sans source).
const FAQ_SIMULADOR = [
  {
    question: 'Quanto custa um canalizador em Portugal?',
    answer: 'O preço depende do tipo de intervenção (fuga, torneira, instalação completa, remodelação da casa de banho), do tempo de trabalho e da urgência. Na VITFIX, o orçamento é gratuito e detalhado, antes de qualquer trabalho.',
  },
  {
    question: 'Quanto custa remodelar uma casa de banho?',
    answer: 'O custo depende da área, do estado atual e dos materiais e acabamentos escolhidos. O profissional avalia a obra e apresenta um orçamento detalhado e gratuito.',
  },
  {
    question: 'Como encontrar um profissional barato e fiável?',
    answer: 'Na VITFIX, todos os profissionais são verificados (NIF, seguro RC, qualificações). Compare perfis e tarifas antes de reservar. O orçamento é sempre grátis.',
  },
  {
    question: 'Existem apoios do Estado para obras em casa?',
    answer: 'Sim. Em Portugal existem vários apoios: IVA a 6% em certas obras de remodelação e de reabilitação urbana, Fundo Ambiental para eficiência energética, programas municipais de reabilitação e, em certos casos, isenção de IMI para imóveis reabilitados.',
  },
  {
    question: 'O orçamento é mesmo gratuito?',
    answer: 'Sim, o orçamento através da VITFIX é 100% gratuito e sem compromisso. O profissional avalia o trabalho e apresenta o orçamento detalhado antes de qualquer obra.',
  },
]

export default function SimuladorOrcamentoPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: 'Simulador de Orçamento : VITFIX Portugal',
        url: 'https://vitfix.io/pt/simulador-orcamento/',
        description: 'Descreva as suas obras e peça um orçamento grátis em Portugal, sem compromisso.',
        inLanguage: 'pt-PT',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'VITFIX', item: 'https://vitfix.io/pt/' },
          { '@type': 'ListItem', position: 2, name: 'Simulador de Orçamento', item: 'https://vitfix.io/pt/simulador-orcamento/' },
        ],
      },
      // Phase 1 SEO PT : plus de FAQPage (résultat enrichi retiré par Google) ; la FAQ reste visible.
    ],
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SimuladorOrcamentoClient />

      {/* FAQ Section */}
      <section className="py-16 bg-white">
        <div className="max-w-3xl mx-auto px-4">
          <h2 className="font-display text-2xl font-bold text-dark text-center mb-8">
            Perguntas frequentes sobre orçamentos
          </h2>
          <div className="space-y-4">
            {FAQ_SIMULADOR.map((faq, i) => (
              <details key={i} className="group bg-warm-gray rounded-xl border border-border/50">
                <summary className="flex items-center justify-between p-5 cursor-pointer font-display font-bold text-dark text-sm">
                  {faq.question}
                  <span className="text-yellow group-open:rotate-45 transition-transform text-lg">+</span>
                </summary>
                <div className="px-5 pb-5 text-sm text-text-muted leading-relaxed">
                  {faq.answer}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
