import type { Metadata } from 'next'
import { ogImageMeta } from '@/lib/og'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { CITIES, SERVICES, BLOG_ARTICLES } from '@/lib/data/seo-pages-data'
import { SERVICOS_DISTRITO, cobreLocal, lugarServicoNaCidade, resumoNaCidade, urlServicoDistrito } from '@/lib/data/pt-servicos-distrito'
import { SERVICOS_CONCELHO } from '@/lib/data/pt-servicos-concelho'
import { PHONE_PT } from '@/lib/constants'
import { tituloCidade, descricaoCidade, nomeDistrito, emConcelho, deConcelho, concelhoComArtigo, concelhoInicioFrase, substituirCidade, nomeServicoNaCidade } from '@/lib/seo/pt-meta'
import { grafo, noFilAriane, noWebPage } from '@/lib/seo/pt-schemas'
import { CitySpecialtySection } from '@/components/seo/CitySpecialtySection'
import { CityChallengesSection } from '@/components/seo/CityChallengesSection'
import { CityLandmarksSection } from '@/components/seo/CityLandmarksSection'
import { NotableFreguesiasSection } from '@/components/seo/NotableFreguesiasSection'

// ── Pages statiques : 22 villes (lib/data/seo-pages-data.ts) ──
export function generateStaticParams() {
  return CITIES.map(c => ({ slug: c.slug }))
}

// ── Métadonnées (phase 1 SEO PT) : marque une fois, description propre à la ville, pas
// d'alternate hreflang (aucune page FR équivalente).
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const city = CITIES.find(c => c.slug === slug)
  if (!city) return {}

  const title = tituloCidade(city)
  const description = descricaoCidade(city, SERVICES.length)

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: 'VITFIX',
      locale: 'pt_PT',
      type: 'website',
      images: ogImageMeta({ title, locale: 'pt' }),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
    alternates: {
      canonical: `https://vitfix.io/pt/cidade/${slug}/`,
    },
  }
}

// ── Page Component ──
export default async function CityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const city = CITIES.find(c => c.slug === slug)
  if (!city) notFound()

  const nearbyCities = city.nearby
    .map(ns => CITIES.find(c => c.slug === ns))
    .filter((c): c is typeof CITIES[number] => !!c)
  // Pages de service propres à ce concelho (lib/data/pt-servicos-concelho.ts) : liées depuis la page ville.
  const servicosConcelho = SERVICOS_CONCELHO.filter(s => s.cidade === city.slug)

  // JSON-LD (phase 1 SEO PT) : WebPage + fil d'Ariane. Plus de LocalBusiness par ville
  // (aucun établissement dans la ville) : l'entité unique est le nœud #business du layout.
  const urlPagina = `https://vitfix.io/pt/cidade/${slug}/`
  const jsonLd = grafo(
    noWebPage({ url: urlPagina, nome: `Serviços para casa ${emConcelho(city.name)}`, descricao: descricaoCidade(city, SERVICES.length) }),
    noFilAriane([
      { name: 'VITFIX', url: 'https://vitfix.io/pt/' },
      { name: 'Cidades', url: 'https://vitfix.io/pt/cidade/' },
      { name: city.name, url: urlPagina },
    ]),
  )

  return (
    <div className="min-h-screen bg-warm-gray">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* ── HERO ── */}
      <section className="pt-16 pb-12 md:pt-20 md:pb-16" style={{ background: 'linear-gradient(135deg, rgba(255,214,0,0.08) 0%, #fff 40%, #F5F3EF 100%)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label="Breadcrumb" className="mb-6 text-sm text-text-muted">
            <Link href="/pt/" className="hover:text-yellow transition">VITFIX</Link>
            <span className="mx-2">/</span>
            <Link href="/pt/cidade/" className="hover:text-yellow transition">Cidades</Link>
            <span className="mx-2">/</span>
            <span className="text-dark font-medium">{city.name}</span>
          </nav>

          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-yellow/10 border border-yellow/25 text-sm font-semibold mb-5">
            <span className="text-lg">📍</span>
            <span className="text-dark">{city.name} · Distrito {nomeDistrito(city.distrito)}</span>
          </div>

          <h1 className="font-display text-[clamp(2rem,4.5vw,3.2rem)] font-extrabold tracking-tight leading-[1.1] text-dark mb-4">
            Serviços para Casa {emConcelho(city.name)}
          </h1>
          <p className="text-lg text-text-muted max-w-2xl mb-8 leading-relaxed">
            Encontre profissionais verificados para todas as necessidades da sua casa {emConcelho(city.name)} ({city.population.toLocaleString('pt-PT')} habitantes). Orçamento grátis e intervenção rápida.
          </p>

          <div className="flex flex-wrap gap-3 mb-10">
            <Link
              href="/pt/pesquisar/"
              className="inline-flex items-center gap-2 bg-yellow text-dark font-display font-bold rounded-full px-7 py-3 text-[0.95rem] hover:bg-yellow-light hover:-translate-y-0.5 transition-all shadow-[0_6px_20px_rgba(255,214,0,0.3)]"
            >
              Encontrar profissional {emConcelho(city.name)}
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </Link>
            <a
              href={`tel:${PHONE_PT}`}
              className="inline-flex items-center gap-2 bg-dark text-white font-display font-bold rounded-full px-7 py-3 text-[0.95rem] hover:bg-dark/90 hover:-translate-y-0.5 transition-all"
            >
              📞 Ligar +351 912 014 971
            </a>
            <a
              href={`https://wa.me/${PHONE_PT.replace('+', '')}?text=${encodeURIComponent(`Olá VITFIX, preciso de um profissional ${emConcelho(city.name)}.`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-[#25D366] text-white font-display font-bold rounded-full px-7 py-3 text-[0.95rem] hover:bg-[#20ba59] transition-all"
            >
              💬 WhatsApp
            </a>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-muted">
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Profissionais verificados</span>
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Orçamento grátis</span>
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Serviço 7/7</span>
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Resposta rápida</span>
          </div>
        </div>
      </section>

      {/* ── ALL SERVICES IN THIS CITY ── */}
      <section className="py-14 md:py-18">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-3">
            Serviços disponíveis {emConcelho(city.name)}
          </h2>
          <p className="text-text-muted mb-8 max-w-2xl">
            A VITFIX oferece profissionais qualificados {emConcelho(city.name)} para as seguintes especialidades:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Services de district (lib/data/pt-servicos-distrito.ts), dans les villes de leurs distritos (Porto, Braga, Aveiro
                depuis le 28/10/2026, Viana do Castelo depuis le 15/12/2026) et de leurs concelhos hors distritos (Ponte de Lima du
                06 au 15/12/2026) : page concelho si des chantiers
                réels l'ont ouverte, sinon la page de district, qui couvre ce concelho ; le titre de la carte nomme le distrito de
                la ville, ou la ville quand la page ne couvre pas tout son distrito. */}
            {SERVICOS_DISTRITO.filter(sd => cobreLocal(sd, city)).map(sd => {
              const href = urlServicoDistrito(sd, city.slug)
              return (
                <Link
                  key={sd.slug}
                  href={href}
                  className="p-6 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <span className="text-3xl">{sd.icon}</span>
                    <h3 className="font-display font-bold text-lg text-dark group-hover:text-yellow transition-colors">
                      {href === `/pt/servicos/${sd.slug}/` ? `${sd.nome} ${lugarServicoNaCidade(sd, city)}` : `${sd.nome} ${emConcelho(city.name)}`}
                    </h3>
                  </div>
                  <p className="text-text-muted text-sm leading-relaxed mb-4">{resumoNaCidade(sd, city)}</p>
                  <div className="flex flex-wrap gap-2">
                    {sd.prestacoes.slice(0, 3).map(p => (
                      <span key={p.titulo} className="text-xs px-2.5 py-1 rounded-full bg-yellow/10 border border-yellow/25 text-dark">
                        {p.titulo}
                      </span>
                    ))}
                  </div>
                  <div className="mt-4">
                    <span className="text-yellow font-semibold text-sm">Ver mais →</span>
                  </div>
                </Link>
              )
            })}
            {SERVICES.map(service => (
              <Link
                key={service.slug}
                href={`/pt/servicos/${service.slug}-${city.slug}/`}
                className="p-6 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group"
              >
                <div className="flex items-center gap-3 mb-3">
                  <span className="text-3xl">{service.icon}</span>
                  <h3 className="font-display font-bold text-lg text-dark group-hover:text-yellow transition-colors">
                    {nomeServicoNaCidade(service, city)} {emConcelho(city.name)}
                  </h3>
                </div>
                <p className="text-text-muted text-sm leading-relaxed mb-4">{substituirCidade(service.heroSubtitle, city.name)}</p>
                <div className="flex flex-wrap gap-2">
                  {service.features.slice(0, 3).map((f, i) => (
                    <span key={i} className="text-xs px-2.5 py-1 rounded-full bg-yellow/10 border border-yellow/25 text-dark">
                      {f}
                    </span>
                  ))}
                </div>
                <div className="mt-4">
                  <span className="text-yellow font-semibold text-sm">Ver mais →</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── SERVIÇOS PRÓPRIOS DESTE CONCELHO (lib/data/pt-servicos-concelho.ts) ── */}
      {servicosConcelho.length > 0 && (
        <section className="pb-14 md:pb-18">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-3">
              Limpeza e preparação de terrenos {emConcelho(city.name)}
            </h2>
            <p className="text-text-muted mb-8 max-w-2xl">
              Trabalhos feitos pela equipa VITFIX em todo o concelho {deConcelho(city.name)}.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {servicosConcelho.map(s => (
                <Link
                  key={s.slug}
                  href={`/pt/servicos/${s.slug}/`}
                  className="p-6 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <span className="text-3xl">{s.icon}</span>
                    <h3 className="font-display font-bold text-lg text-dark group-hover:text-yellow transition-colors">{s.h1}</h3>
                  </div>
                  <p className="text-text-muted text-sm leading-relaxed">{s.resumo}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── URGENCY SERVICES ── */}
      <section className="py-14 md:py-18 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 mb-3">
            <span className="text-2xl">🚨</span>
            <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight text-dark">
              Urgências {emConcelho(city.name)}
            </h2>
          </div>
          <p className="text-text-muted mb-6 max-w-2xl">
            Precisa de um profissional urgente {emConcelho(city.name)}? Os nossos técnicos estão disponíveis para intervenções de emergência.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {SERVICES.slice(0, 6).map(service => (
              <Link
                key={service.slug}
                href={`/pt/servicos/${service.slug}-${city.slug}/#urgencia`}
                className="p-4 rounded-xl border border-red-200 bg-red-50/50 hover:border-red-400 hover:shadow-sm transition-all group text-center"
              >
                <span className="text-2xl block mb-2">{service.icon}</span>
                <span className="font-display font-bold text-sm text-dark group-hover:text-red-600 transition-colors">{nomeServicoNaCidade(service, city)}</span>
                <span className="block text-xs text-red-500 font-semibold mt-1">Urgente →</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── PRICE GUIDES ── */}
      <section className="py-14 md:py-18">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 mb-3">
            <span className="text-2xl">💰</span>
            <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight text-dark">
              Tabela de preços {emConcelho(city.name)}
            </h2>
          </div>
          <p className="text-text-muted mb-6 max-w-2xl">
            Consulte os preços de referência para os principais serviços na região.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { slug: 'canalizador', name: 'Canalizador', icon: '🚿', range: '30 - 2500€' },
              { slug: 'eletricista', name: 'Eletricista', icon: '⚡', range: '30 - 1200€' },
              { slug: 'pintor', name: 'Pintor', icon: '🎨', range: '5 - 1500€' },
            ].map(guide => (
              <Link
                key={guide.slug}
                href={`/pt/precos/${guide.slug}/`}
                className="p-5 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group"
              >
                <span className="text-3xl block mb-3">{guide.icon}</span>
                <h3 className="font-display font-bold text-dark group-hover:text-yellow transition-colors mb-1">Preços {guide.name}</h3>
                <span className="text-sm text-text-muted block mb-2">Faixa: {guide.range}</span>
                <span className="text-yellow font-semibold text-sm">Ver tabela →</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── SPECIALTY (anti-thin-content, conditional) ── */}
      <CitySpecialtySection city={city} />

      {/* ── CLIMATE / CONSTRUCTION CHALLENGES (anti-thin-content, conditional) ── */}
      <CityChallengesSection city={city} />

      {/* ── LANDMARKS (anti-thin-content, conditional) ── */}
      <CityLandmarksSection city={city} />

      {/* ── FREGUESIAS (enriched if notableFreguesias present, fallback to flat list) ── */}
      <NotableFreguesiasSection city={city} />

      {/* ── ABOUT FALLBACK (only if no specialty enrichment) ── */}
      {!city.specialty ? (
        <section className="py-12 md:py-16 bg-white">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="rounded-2xl p-6 md:p-8" style={{ background: 'linear-gradient(135deg, rgba(255,214,0,0.06) 0%, rgba(255,214,0,0.12) 100%)' }}>
              <h3 className="font-display font-bold text-dark mb-2">Sobre {concelhoComArtigo(city.name)}</h3>
              <p className="text-text-muted text-sm leading-relaxed">
                {concelhoInicioFrase(city.name)} é um concelho do distrito {nomeDistrito(city.distrito)} com uma população de {city.population.toLocaleString('pt-PT')} habitantes.
                A VITFIX oferece serviços de eletricidade, canalização, pintura e pladur em todo o concelho,
                incluindo todas as freguesias. Todos os nossos profissionais são verificados e oferecem orçamento gratuito.
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* ── NEARBY CITIES ── */}
      {nearbyCities.length > 0 && (
        <section className="py-14 md:py-18">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-6">
              Cidades próximas {deConcelho(city.name)}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {nearbyCities.map(nc => (
                <Link
                  key={nc.slug}
                  href={`/pt/cidade/${nc.slug}/`}
                  className="p-5 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group text-center"
                >
                  <span className="text-2xl block mb-2">📍</span>
                  <span className="font-display font-bold text-dark group-hover:text-yellow transition-colors">{nc.name}</span>
                  <span className="block text-xs text-text-muted mt-1">{nc.population.toLocaleString('pt-PT')} habitantes</span>
                  <div className="mt-3 flex flex-wrap justify-center gap-1">
                    {SERVICES.map(s => (
                      <span key={s.slug} className="text-sm" title={s.name}>{s.icon}</span>
                    ))}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── RELATED BLOG ARTICLES ── */}
      {BLOG_ARTICLES.length > 0 && (
        <section className="py-14 md:py-18 bg-white">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-6">
              Artigos úteis para a sua casa
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {BLOG_ARTICLES.slice(0, 6).map(article => (
                <Link
                  key={article.slug}
                  href={`/pt/blog/${article.slug}/`}
                  className="p-5 rounded-2xl border border-border/50 hover:border-yellow hover:shadow-sm transition-all group"
                >
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-lg">{article.icon}</span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-yellow">{article.category}</span>
                  </div>
                  <h3 className="font-display font-bold text-dark group-hover:text-yellow transition-colors mb-2 text-[0.93rem]">{article.title}</h3>
                  <p className="text-sm text-text-muted line-clamp-2 leading-relaxed">{article.intro}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── BOTTOM CTA ── */}
      <section className="py-16 md:py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2.2rem)] font-extrabold tracking-tight mb-4">
            Precisa de um profissional {emConcelho(city.name)}?
          </h2>
          <p className="text-text-muted mb-8 max-w-md mx-auto">
            Contacte-nos diretamente. Resposta rápida, orçamento gratuito, sem compromisso.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <a
              href={`https://wa.me/${PHONE_PT.replace('+', '')}?text=${encodeURIComponent(`Olá VITFIX, preciso de um profissional ${emConcelho(city.name)}.`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-[#25D366] text-white font-display font-bold rounded-full px-7 py-4 text-base hover:bg-[#20ba59] hover:-translate-y-0.5 transition-all shadow-[0_6px_20px_rgba(37,211,102,0.3)]"
            >
              💬 WhatsApp, Resposta imediata
            </a>
            <a
              href={`tel:${PHONE_PT}`}
              className="inline-flex items-center gap-2 bg-dark text-white font-display font-bold rounded-full px-7 py-4 text-base hover:bg-dark/90 hover:-translate-y-0.5 transition-all"
            >
              📞 Ligar +351 912 014 971
            </a>
            <Link
              href="/pt/pesquisar/"
              className="inline-flex items-center gap-2 bg-yellow text-dark font-display font-bold rounded-full px-7 py-4 text-base hover:bg-yellow-light hover:-translate-y-0.5 transition-all shadow-[0_6px_20px_rgba(255,214,0,0.3)]"
            >
              Encontrar profissional
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </Link>
          </div>
          <p className="text-xs text-text-muted mt-4">
            Atendimento 7 dias por semana. Resposta em 20 a 45 minutos.
          </p>
        </div>
      </section>
    </div>
  )
}
