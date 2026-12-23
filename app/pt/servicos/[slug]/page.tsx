import type { Metadata } from 'next'
import { ogImageMeta } from '@/lib/og'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getAllPageCombos, getPageCombo, SERVICES, BLOG_ARTICLES, type ServiceData } from '@/lib/data/seo-pages-data'
import { METIERS_LIGADOS } from '@/lib/data/pt-metiers-ligados'
import { lugarServicoNaCidade, paginaConcelhoDistrito, paginasConcelhoDistrito, servicosDistritoLigados, servicosDistritoRelacionados, urlServicoDistrito } from '@/lib/data/pt-servicos-distrito'
import PaginaConcelhoServicoDistrito from '@/components/seo/PaginaConcelhoServicoDistrito'
import { BotoesContacto } from '@/components/seo/servico-distrito-partilhado'
import { servicosConcelhoLigados } from '@/lib/data/pt-servicos-concelho'
import { PHONE_PT } from '@/lib/constants'
import { categoryLabelPT, tituloServico, descricaoServico, fraseUrgenciasEncabecado, tituloConcelhoDistrito, descricaoConcelhoDistrito, emConcelho, deConcelho, nomeServicoNaCidade, substituirCidade } from '@/lib/seo/pt-meta'
import { grafo, noFilAriane, noServicoLocal } from '@/lib/seo/pt-schemas'
import { serialiserJsonLd } from '@/lib/seo/json-ld'
import { avisPara, chantiersPara, cleChantier, mesPorExtenso, metodoPara, prazoPara, precoPara } from '@/lib/seo/pt-provas-locais'

import { nomeEmFrase, pluralizarServico as pluralizar, servicoUrgente, umProfissional } from '@/lib/seo/pt-pluralize'
import { imagemPartilhaChantiers, imagemPrincipalChantiers } from '@/lib/seo/fotos-obras'
import FotoObra from '@/components/seo/FotoObra'
import ServiceFeaturesGrid from '@/components/seo/ServiceFeaturesGrid'
import ProblemsGrid from '@/components/seo/ProblemsGrid'

// ── Pages statiques : 21 métiers × 22 villes (lib/data/seo-pages-data.ts), plus les pages concelho des services de
// district ouvertes par des chantiers réels (lib/data/pt-servicos-distrito.ts, aucune tant qu'il n'y en a pas) ──
export function generateStaticParams() {
  return [...getAllPageCombos().map(p => ({ slug: p.slug })), ...paginasConcelhoDistrito().map(p => ({ slug: p.slug }))]
}

// ── Métadonnées (phase 1 SEO PT) : marque une fois (template du layout), description propre
// à la page (service rendu, distrito), pas d'alternate hreflang : aucune page FR équivalente.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const combo = getPageCombo(slug)
  const concelho = combo ? undefined : paginaConcelhoDistrito(slug)
  if (!combo && !concelho) return {}

  const title = combo ? tituloServico(combo.service, combo.city) : tituloConcelhoDistrito(concelho!)
  const description = combo ? descricaoServico(combo.service, combo.city) : descricaoConcelhoDistrito(concelho!)

  // Page avec la photo d'un chantier réel (page concelho, ou page métier x ville qui affiche ses chantiers) : c'est elle
  // l'image de partage et la vignette proposée à Google, pas la bannière générique (lib/seo/fotos-obras.ts).
  const chantiersDaPagina = combo ? chantiersPara(combo.service.slug, combo.city.slug) : concelho!.chantiers
  const images = imagemPartilhaChantiers(chantiersDaPagina) ?? ogImageMeta({ title, locale: 'pt' })

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: 'VITFIX',
      locale: 'pt_PT',
      type: 'website',
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
    alternates: {
      canonical: `https://vitfix.io/pt/servicos/${slug}/`,
    },
  }
}

// ── Page Component ──
export default async function ServiceCityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const combo = getPageCombo(slug)
  if (!combo) {
    const concelho = paginaConcelhoDistrito(slug)
    if (!concelho) notFound()
    return <PaginaConcelhoServicoDistrito pagina={concelho} />
  }

  const { service, city, nearbyCities } = combo
  // « no Porto », « na Maia », « em Penafiel » (lib/seo/pt-meta.ts).
  const replaceCity = (text: string) => substituirCidade(text, city.name)
  // « Canalizador e picheleiro no Porto » dans les distritos où le mot est courant (lib/seo/pt-meta.ts).
  const heroTitle = replaceCity(service.heroTitle).replace(service.name, nomeServicoNaCidade(service, city))
  const overrideIntro = city.serviceCityOverrides?.[service.slug]?.intro
  const heroSubtitle = overrideIntro ?? replaceCity(service.heroSubtitle)
  // Lot 1 SEO PT (14/10/2026) : urgências sous le titre pour les métiers d'urgence (METIERS_URGENCIA), sauf si
  // l'intro le dit déjà.
  const fraseUrgencias = fraseUrgenciasEncabecado(heroSubtitle, service.slug)
  const chantiers = chantiersPara(service.slug, city.slug)
  const prazo = prazoPara(city.slug, service.slug)
  const preco = precoPara(service.slug)
  const metodo = metodoPara(service.slug)
  const avis = avisPara(service.slug, city.slug)
  const ligados = METIERS_LIGADOS[service.slug] ?? []
  const otherServices = ligados.map(slug => SERVICES.find(s => s.slug === slug)).filter((s): s is ServiceData => Boolean(s))
  // Pages de district liées à ce métier qui couvrent la ville (ex. telhador → limpeza de telhados ; distritos do Porto, Braga
  // et Aveiro depuis le 28/10/2026, distrito de Viana do Castelo depuis le 15/12/2026).
  const paginasDistrito = servicosDistritoLigados(service.slug, city)
  // Pages de service propres à ce concelho et liées à ce métier (ex. jardineiro em Águeda → limpeza de terrenos em Águeda).
  const paginasConcelho = servicosConcelhoLigados(service.slug, city.slug)
  // Sections locales vérifiées de ce métier dans cette ville (CityData.serviceCityOverrides), quand elles existent,
  // avec leurs sources et les réponses de FAQ propres à la ville.
  const localOverride = city.serviceCityOverrides?.[service.slug]
  // Pages de district liées en plus par ce seul couple métier x ville (ex. poda-arvores-agueda → limpeza de telhados), dans
  // « Serviços relacionados ».
  const distritoRelacionados = servicosDistritoRelacionados(localOverride?.servicosDistrito, city)
  const secoesLocais = localOverride?.secoes ?? []
  const fontesLocais = localOverride?.fontes ?? []
  const respostaFaq = (question: string, answer: string) => localOverride?.respostas?.[question] ?? replaceCity(answer)
  // Page présentée comme le travail de l'équipe VITFIX (décision du propriétaire, poda-arvores-agueda) : « Equipa VITFIX »
  // et boutons WhatsApp / téléphone communs aux pages de district, au lieu de « profissionais verificados » et /pt/pesquisar/.
  const equipa = Boolean(localOverride?.equipaPropria)
  const waEquipa = `https://wa.me/${PHONE_PT.replace('+', '')}?text=${encodeURIComponent(`Olá! Preciso de ${nomeEmFrase(service.name)} ${emConcelho(city.name)}. Podem ajudar?`)}`
  const relatedArticles = BLOG_ARTICLES.filter(a => a.relatedServices.includes(service.slug)).slice(0, 3)

  // JSON-LD (phase 1 SEO PT) : un `Service` fourni par l'entité unique (#business, components/common/CoquilleRacine.tsx)
  // et servi dans la ville, plus le fil d'Ariane. Plus de LocalBusiness par ville (adresse et
  // horaires fictifs), ni d'OfferCatalog à prix fixe, ni de FAQPage (résultat enrichi retiré).
  const urlPagina = `https://vitfix.io/pt/servicos/${slug}/`
  const jsonLd = grafo(
    noServicoLocal({
      url: urlPagina,
      nome: `${nomeServicoNaCidade(service, city)} ${emConcelho(city.name)}`,
      serviceType: service.name,
      descricao: descricaoServico(service, city),
      city,
      imagem: imagemPrincipalChantiers(chantiers),
    }),
    noFilAriane([
      { name: 'VITFIX', url: 'https://vitfix.io/pt/' },
      { name: 'Serviços', url: 'https://vitfix.io/pt/servicos/' },
      { name: `${nomeServicoNaCidade(service, city)} ${emConcelho(city.name)}`, url: urlPagina },
    ]),
  )

  return (
    <div className="min-h-screen bg-warm-gray">
      {/* JSON-LD structured data */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serialiserJsonLd(jsonLd) }} />

      {/* ── HERO ── */}
      <section className="relative overflow-hidden pt-16 pb-14 md:pt-20 md:pb-18" style={{ background: 'linear-gradient(135deg, rgba(255,214,0,0.08) 0%, #fff 40%, #F5F3EF 100%)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Breadcrumb */}
          <nav aria-label="Trilho de navegação" className="mb-6 text-sm text-text-muted">
            <Link href="/pt/" className="hover:text-yellow transition">VITFIX</Link>
            <span className="mx-2">/</span>
            <Link href="/pt/servicos/" className="hover:text-yellow transition">Serviços</Link>
            <span className="mx-2">/</span>
            <span className="text-dark font-medium">{nomeServicoNaCidade(service, city)} {emConcelho(city.name)}</span>
          </nav>

          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-yellow/10 border border-yellow/25 text-sm font-semibold mb-5">
            <span className="text-lg">{service.icon}</span>
            <span className="text-dark">{service.name} · {city.distrito}</span>
          </div>

          <h1 className="font-display text-[clamp(2rem,4.5vw,3.2rem)] font-extrabold tracking-tight leading-[1.1] text-dark mb-4">
            {heroTitle}
          </h1>
          <p className="text-lg text-text-muted max-w-2xl mb-8 leading-relaxed">
            {heroSubtitle}{fraseUrgencias}
          </p>

          {/* CTAs */}
          {equipa ? <BotoesContacto waHref={waEquipa} variante="topo" /> : (
          <div className="flex flex-wrap gap-3 mb-10">
            <Link
              href="/pt/pesquisar/"
              className="inline-flex items-center gap-2 bg-yellow text-dark font-display font-bold rounded-full px-7 py-3 text-[0.95rem] hover:bg-yellow-light hover:-translate-y-0.5 transition-all shadow-[0_6px_20px_rgba(255,214,0,0.3)]"
            >
              Pedir orçamento grátis
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </Link>
            <a
              href={`https://wa.me/${PHONE_PT.replace('+', '')}?text=${encodeURIComponent(`Olá! Preciso de ${umProfissional(service.name)} ${emConcelho(city.name)}. Podem ajudar?`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-[#25D366] text-white font-medium rounded-full px-7 py-3 text-[0.95rem] hover:bg-[#20ba59] hover:-translate-y-0.5 transition-all shadow-[0_6px_20px_rgba(37,211,102,0.3)]"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              WhatsApp
            </a>
            <a
              href={`tel:${PHONE_PT}`}
              className="inline-flex items-center gap-2 border-[1.5px] border-dark text-dark rounded-full font-medium px-7 py-3 text-[0.95rem] bg-transparent hover:bg-dark hover:text-white transition-all"
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 8V5z"/></svg>
              Ligar agora
            </a>
          </div>
          )}

          {/* Trust indicators */}
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-muted">
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> {equipa ? 'Equipa VITFIX' : 'Profissionais verificados'}</span>
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Orçamento grátis</span>
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Serviço 7 dias por semana</span>
            <span className="flex items-center gap-1.5"><span className="text-yellow">✓</span> Resposta rápida</span>
          </div>
        </div>
      </section>

      {/* ── FEATURES ── */}
      <ServiceFeaturesGrid
        title={`Os nossos serviços de ${nomeEmFrase(service.name)} ${emConcelho(city.name)}`}
        features={localOverride?.features ?? service.features}
      />

      {/* ── PROBLEMS WE SOLVE ── */}
      <ProblemsGrid
        title={`Problemas que resolvemos ${emConcelho(city.name)}`}
        intro={equipa
          ? `A equipa VITFIX trata destes problemas de ${nomeEmFrase(service.name)} em todo o concelho ${deConcelho(city.name)}.`
          : `Os nossos ${pluralizar(service.name)} têm experiência em resolver os problemas mais comuns na região.`}
        problems={service.problemsWeSolve}
        serviceIcon={service.icon}
      />

      {/* ── CONTENU LOCAL VÉRIFIÉ (CityData.serviceCityOverrides[métier].secoes) : faits propres à ce concelho. ── */}
      {secoesLocais.length > 0 && (
        <section id="local" className="py-12 md:py-16">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            {secoesLocais.map(secao => (
              <div key={secao.titulo} className="max-w-3xl">
                <h2 className="font-display text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold tracking-tight text-dark mb-4">{secao.titulo}</h2>
                {secao.paragrafos.map(p => (
                  <p key={p.slice(0, 40)} className="text-dark/85 leading-relaxed mb-3">{p}</p>
                ))}
              </div>
            ))}
            {fontesLocais.length > 0 && (
              <div className="text-sm text-text-muted max-w-3xl">
                <p className="font-semibold text-dark/80 mb-1">Fontes</p>
                <ul className="space-y-1">
                  {fontesLocais.map(f => (
                    <li key={f.url}>
                      <a href={f.url} target="_blank" rel="noopener noreferrer" className="underline decoration-yellow underline-offset-2 hover:text-dark">{f.nome}</a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── DONNÉES RÉELLES (phase 3 SEO PT, gabarit 3.2) : chantiers, délais, prix, méthode, avis.
          Rendus uniquement quand data/seo/local-proof.json contient la donnée (règle 0.2). Les 66 blocs
          « Intervenções recentes » codés en dur ont été retirés : c'étaient des chaînes statiques. ── */}
      {chantiers.length > 0 && (
        <section id="chantiers" className="py-12 md:py-16">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold tracking-tight text-dark mb-2">
              Trabalhos de {nomeEmFrase(service.name)} realizados {emConcelho(city.name)}
            </h2>
            <p className="text-text-muted text-sm mb-6 max-w-2xl">Intervenções reais dos últimos meses no concelho.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {chantiers.map((c, i) => (
                <article key={cleChantier(c)} className="rounded-2xl bg-white border border-border/40 overflow-hidden">
                  {/* Photo réelle du chantier, au-dessus du texte qui la situe (lib/seo/fotos-obras.ts). */}
                  {c.foto && c.foto_alt && <FotoObra foto={c.foto} alt={c.foto_alt} />}
                  <div className="p-5 flex gap-4">
                    <span className="shrink-0 w-9 h-9 rounded-lg bg-yellow/15 flex items-center justify-center text-base font-bold text-dark">{i + 1}</span>
                    <p className="text-sm text-dark/85 leading-relaxed">
                      {c.tipo}{c.quantidade ? `, ${c.quantidade}` : ''}{c.freguesia ? `, ${c.freguesia}` : ''} · {mesPorExtenso(c.mes)}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {(prazo || preco) && (
        <section className="py-12 md:py-16 bg-white">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 gap-6">
            {prazo && (
              <div id="prazos" className="p-6 rounded-2xl bg-warm-gray border border-border/40">
                <h2 className="font-display text-lg font-bold text-dark mb-2">Prazos constatados {emConcelho(city.name)}</h2>
                <p className="text-sm text-dark/85">Primeira visita em {prazo.visita_dias} dia{prazo.visita_dias > 1 ? 's' : ''}{prazo.intervencao_dias ? `, intervenção em ${prazo.intervencao_dias} dia${prazo.intervencao_dias > 1 ? 's' : ''}` : ''}.</p>
                <p className="text-xs text-text-muted mt-2">Fonte: {prazo.fonte}.</p>
              </div>
            )}
            {preco && (
              <div id="precos" className="p-6 rounded-2xl bg-warm-gray border border-border/40">
                <h2 className="font-display text-lg font-bold text-dark mb-2">Preços praticados: {nomeEmFrase(service.name)}</h2>
                <p className="text-sm text-dark/85">{preco.min.toLocaleString('pt-PT')} a {preco.max.toLocaleString('pt-PT')} € por {preco.unite}{preco.fonte ? ` (${preco.fonte})` : ''}.</p>
                {preco.exemplos && preco.exemplos.length > 0 && (
                  <ul className="mt-2 text-xs text-text-muted space-y-1">
                    {preco.exemplos.slice(0, 3).map((e, i) => (
                      <li key={i}>{e.quantidade ? `${e.quantidade}, ` : ''}{e.montante} €, {mesPorExtenso(e.mes)}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {metodo && (
        <section id="metodo" className="py-12 md:py-16">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold tracking-tight text-dark mb-4">
              Como a VITFIX trabalha: {nomeEmFrase(service.name)}
            </h2>
            <p className="text-dark/85 leading-relaxed max-w-3xl whitespace-pre-line">{metodo}</p>
          </div>
        </section>
      )}

      {avis.length > 0 && (
        <section id="avaliacoes" className="py-12 md:py-16 bg-white">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold tracking-tight text-dark mb-6">
              Avaliações de clientes {emConcelho(city.name)}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {avis.map((a, i) => (
                <blockquote key={i} className="p-5 rounded-2xl bg-warm-gray border border-border/40 text-sm text-dark/85">
                  <p className="mb-2">{'★'.repeat(a.nota)}</p>
                  <p className="leading-relaxed">{a.texto}</p>
                  <footer className="text-xs text-text-muted mt-3">{a.autor ? `${a.autor}, ` : ''}{mesPorExtenso(a.mes)}</footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── URGÊNCIA EM {VILLE} (phase 2 SEO PT, point 2.2) : bloc ancré #urgencia qui reprend ce qui était propre
          au modèle urgencia (quand appeler, premiers gestes) ; les anciennes pages /pt/urgencia/ y redirigent.
          Disponibilités et temps de réponse affichés sur confirmation écrite du propriétaire (13/10/2026). ── */}
      <section id="urgencia" className="py-12 md:py-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-2xl p-8 md:p-12" style={{ background: 'linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%)' }}>
            {/* Decorative circles */}
            <div className="absolute top-0 right-0 w-56 h-56 bg-yellow/8 rounded-full -translate-y-1/3 translate-x-1/3 pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-32 h-32 bg-yellow/5 rounded-full translate-y-1/2 -translate-x-1/3 pointer-events-none" />
            <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">⚠️</span>
                  <span className="text-yellow font-bold text-sm uppercase tracking-wider">Urgência {emConcelho(city.name)}</span>
                </div>
                <h3 className="font-display text-xl md:text-2xl font-bold text-white mb-2">
                  Precisa de {servicoUrgente(service.name)} {emConcelho(city.name)}?
                </h3>
                <p className="text-white/70 max-w-lg leading-relaxed text-[0.93rem]">{replaceCity(service.urgencyText)}</p>
                <p className="mt-2 text-[0.85rem]"><Link href="/pt/urgencia/" className="text-yellow hover:underline">Todos os serviços de urgência</Link></p>
                {service.urgency.whenToCall.length > 0 && (
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg text-[0.9rem]">
                    <div>
                      <p className="text-yellow font-semibold mb-1">Quando chamar</p>
                      <ul className="space-y-1 text-white/70">
                        {service.urgency.whenToCall.slice(0, 4).map((item, i) => (
                          <li key={i} className="flex items-start gap-2"><span className="text-yellow">•</span><span>{replaceCity(item)}</span></li>
                        ))}
                      </ul>
                    </div>
                    {service.urgency.immediateSteps.length > 0 && (
                      <div>
                        <p className="text-yellow font-semibold mb-1">Enquanto espera</p>
                        <ul className="space-y-1 text-white/70">
                          {service.urgency.immediateSteps.slice(0, 4).map((item, i) => (
                            <li key={i} className="flex items-start gap-2"><span className="text-yellow">•</span><span>{replaceCity(item)}</span></li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="flex flex-col sm:flex-row md:flex-col gap-3 flex-shrink-0">
                <a
                  href={`https://wa.me/${PHONE_PT.replace('+', '')}?text=${encodeURIComponent(`URGÊNCIA! Preciso de ${servicoUrgente(service.name)} ${emConcelho(city.name)}. Podem vir rapidamente?`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 bg-[#25D366] text-white font-display font-bold rounded-full px-7 py-3.5 text-[0.95rem] hover:bg-[#20ba59] hover:-translate-y-0.5 transition-all shadow-[0_6px_24px_rgba(37,211,102,0.4)] whitespace-nowrap"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                  WhatsApp: resposta rápida
                </a>
                <a
                  href={`tel:${PHONE_PT}`}
                  className="inline-flex items-center justify-center gap-2 bg-yellow text-dark font-display font-bold rounded-full px-7 py-3.5 text-[0.95rem] hover:bg-yellow-light hover:-translate-y-0.5 transition-all whitespace-nowrap"
                >
                  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 8V5z"/></svg>
                  +351 912 014 971
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── COVERAGE AREA ── */}
      <section className="py-14 md:py-18 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-3">
            Zona de atuação: {city.name}
          </h2>
          {/* Phase 3 SEO PT : freguesias en prose (plus de liste en bloc, interdit 3.2 du plan) ; phase 4 : liens vers la page
              ville et le hub métier (gabarit 3.2 « Liens »). */}
          <p className="text-text-muted mb-6">
            {equipa ? 'A equipa VITFIX trabalha' : `Os nossos ${pluralizar(service.name)} atuam`} {emConcelho(city.name)} ({city.population.toLocaleString('pt-PT')} habitantes), nas freguesias de {city.freguesias.slice(0, 5).join(', ')}{city.freguesias.length > 5 ? ', entre outras' : ''}.
          </p>
          <div className="flex flex-wrap gap-3 mb-12">
            <Link
              href={`/pt/cidade/${city.slug}/`}
              className="inline-flex items-center gap-2 p-4 rounded-xl border border-border/50 hover:border-yellow hover:bg-yellow/5 transition-all group"
            >
              <span className="text-xl">📍</span>
              <span className="font-semibold text-dark group-hover:text-yellow transition-colors">Todos os serviços {emConcelho(city.name)}</span>
            </Link>
            <Link
              href={`/pt/perto-de-mim/${service.slug}/`}
              className="inline-flex items-center gap-2 p-4 rounded-xl border border-border/50 hover:border-yellow hover:bg-yellow/5 transition-all group"
            >
              <span className="text-xl">{service.icon}</span>
              <span className="font-semibold text-dark group-hover:text-yellow transition-colors">{service.name} noutros concelhos</span>
            </Link>
            {paginasDistrito.map(pd => (
              <Link
                key={pd.slug}
                href={urlServicoDistrito(pd, city.slug)}
                className="inline-flex items-center gap-2 p-4 rounded-xl border border-border/50 hover:border-yellow hover:bg-yellow/5 transition-all group"
              >
                <span className="text-xl">{pd.icon}</span>
                <span className="font-semibold text-dark group-hover:text-yellow transition-colors">{urlServicoDistrito(pd, city.slug) === `/pt/servicos/${pd.slug}/` ? `${pd.nome} ${lugarServicoNaCidade(pd, city)}` : `${pd.nome} ${emConcelho(city.name)}`}</span>
              </Link>
            ))}
          </div>

          {/* Nearby cities (internal links - critical for SEO) */}
          {nearbyCities.length > 0 && (
            <>
              <h3 className="font-display text-xl font-bold mb-4">{service.name} noutros concelhos da zona de atuação</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {nearbyCities.map(nc => (
                  <Link
                    key={nc.slug}
                    href={`/pt/servicos/${service.slug}-${nc.slug}/`}
                    className="flex items-center gap-3 p-4 rounded-xl border border-border/50 hover:border-yellow hover:bg-yellow/5 transition-all group"
                  >
                    <span className="text-xl">{service.icon}</span>
                    <div>
                      <span className="font-semibold text-dark group-hover:text-yellow transition-colors">{nomeServicoNaCidade(service, nc)} {emConcelho(nc.name)}</span>
                      <span className="block text-xs text-text-muted">{nc.population.toLocaleString('pt-PT')} hab.</span>
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* ── OTHER SERVICES IN THIS CITY ── */}
      <section className="py-14 md:py-18">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Phase 4 SEO PT : 2 à 4 métiers réellement liés (lib/data/pt-metiers-ligados.ts), pas les 20 autres. */}
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-6">
            Serviços relacionados {emConcelho(city.name)}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {otherServices.map(os => (
              <Link
                key={os.slug}
                href={`/pt/servicos/${os.slug}-${city.slug}/`}
                className="p-6 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group text-center"
              >
                <span className="text-3xl block mb-3">{os.icon}</span>
                <span className="font-display font-bold text-dark group-hover:text-yellow transition-colors">{nomeServicoNaCidade(os, city)}</span>
                <span className="block text-sm text-text-muted mt-1">{emConcelho(city.name)}</span>
              </Link>
            ))}
            {paginasConcelho.map(pc => (
              <Link
                key={pc.slug}
                href={`/pt/servicos/${pc.slug}/`}
                className="p-6 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group text-center"
              >
                <span className="text-3xl block mb-3">{pc.icon}</span>
                <span className="font-display font-bold text-dark group-hover:text-yellow transition-colors">{pc.nome}</span>
                <span className="block text-sm text-text-muted mt-1">{emConcelho(city.name)}</span>
              </Link>
            ))}
            {/* Page de district : même carte, lieu au nom du distrito (page concelho si des chantiers l'ont ouverte). */}
            {distritoRelacionados.map(pd => {
              const href = urlServicoDistrito(pd, city.slug)
              return (
                <Link
                  key={pd.slug}
                  href={href}
                  className="p-6 bg-white rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group text-center"
                >
                  <span className="text-3xl block mb-3">{pd.icon}</span>
                  <span className="font-display font-bold text-dark group-hover:text-yellow transition-colors">{pd.nome}</span>
                  <span className="block text-sm text-text-muted mt-1">{href === `/pt/servicos/${pd.slug}/` ? lugarServicoNaCidade(pd, city) : emConcelho(city.name)}</span>
                </Link>
              )
            })}
          </div>
        </div>
      </section>

      {/* ── RELATED BLOG ARTICLES ── */}
      {relatedArticles.length > 0 && (
        <section className="py-14 md:py-18 bg-white">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-6">
              Artigos úteis
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {relatedArticles.map(article => (
                <Link
                  key={article.slug}
                  href={`/pt/blog/${article.slug}/`}
                  className="p-5 rounded-2xl border border-border/50 hover:border-yellow hover:shadow-sm transition-all group"
                >
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-lg">{article.icon}</span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-yellow">{categoryLabelPT(article.category)}</span>
                  </div>
                  <h3 className="font-display font-bold text-dark group-hover:text-yellow transition-colors mb-2">{article.title}</h3>
                  <p className="text-sm text-text-muted line-clamp-2 leading-relaxed">{article.intro}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── FAQ ── */}
      <section className="py-14 md:py-18 bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-3">
            Perguntas frequentes: {nomeServicoNaCidade(service, city)} {emConcelho(city.name)}
          </h2>
          <p className="text-text-muted mb-8">
            Respostas às dúvidas mais comuns sobre os nossos serviços de {nomeEmFrase(service.name)}.
          </p>
          <div className="space-y-4">
            {service.faqs.map((faq, i) => (
              <details key={i} className="group rounded-2xl border border-border/50 bg-warm-gray overflow-hidden">
                <summary className="flex items-center justify-between gap-4 p-5 cursor-pointer list-none font-display font-bold text-dark hover:text-yellow transition select-none">
                  <span className="text-[0.95rem]">{replaceCity(faq.question)}</span>
                  <span className="flex-shrink-0 w-6 h-6 rounded-full bg-yellow/15 flex items-center justify-center text-yellow text-sm font-bold group-open:rotate-45 transition-transform">+</span>
                </summary>
                <div className="px-5 pb-5 text-[0.93rem] text-dark/80 leading-relaxed">
                  {respostaFaq(faq.question, faq.answer)}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── BOTTOM CTA ── */}
      <section className="py-16 md:py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2.2rem)] font-extrabold tracking-tight mb-4">
            Precisa de {equipa ? nomeEmFrase(service.name) : umProfissional(service.name)} {emConcelho(city.name)}?
          </h2>
          <p className="text-text-muted mb-8 max-w-md mx-auto">
            {equipa
              ? 'Fotografias por WhatsApp ou uma chamada: o orçamento é grátis e sem compromisso.'
              : 'Encontre profissionais verificados perto de si em poucos cliques. Orçamento grátis, sem compromisso.'}
          </p>
          {equipa ? <BotoesContacto waHref={waEquipa} variante="fim" /> : (
            <Link
              href="/pt/pesquisar/"
              className="inline-flex items-center gap-2 bg-yellow text-dark font-display font-bold rounded-full px-8 py-4 text-base hover:bg-yellow-light hover:-translate-y-0.5 transition-all shadow-[0_6px_20px_rgba(255,214,0,0.3)]"
            >
              Encontrar {umProfissional(service.name).replace('um ', '')} agora
              <svg className="shrink-0" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </Link>
          )}
        </div>
      </section>
    </div>
  )
}
