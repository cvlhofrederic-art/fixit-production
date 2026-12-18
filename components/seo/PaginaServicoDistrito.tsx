import Link from 'next/link'
import { CITIES } from '@/lib/data/seo-pages-data'
import { chantiersExibidosDistrito, dosZonaServico, nosZonaServico, paginasConcelhoDistrito, rotuloZonaServico, type ServicoDistrito } from '@/lib/data/pt-servicos-distrito'
import { PHONE_PT } from '@/lib/constants'
import { descricaoServicoDistrito, emConcelho } from '@/lib/seo/pt-meta'
import { noServicoDistrito } from '@/lib/seo/pt-schemas'
import { cleChantier, prazoDistritoPara, precosPara } from '@/lib/seo/pt-provas-locais'
import { BotoesContacto, CabecalhoServico, SeccaoPreco, TITULO_SECCAO, complementoPreco, detalhesChantier, fraseChantier, migalhasServicos } from './servico-distrito-partilhado'
import FotoObra from './FotoObra'
import { imagemPrincipalChantiers } from '@/lib/seo/fotos-obras'

// Page de service à l'échelle du district (/pt/servicos/{slug}/, lib/data/pt-servicos-distrito.ts). Même
// langage visuel que les pages métier x ville (app/pt/servicos/[slug]/page.tsx). Blocs de données réelles
// (#chantiers, #prazos, #precos) rendus seulement quand data/seo/local-proof.json les contient (règle 0.2) ;
// JSON-LD : Service fourni par #business sur les distritos de la page, fil d'Ariane ; pas de FAQPage (FAQ visible seulement).
// La zone (distritos do Porto, Braga e Aveiro depuis le 28/10/2026, concelho de Ponte de Lima du 06 au 15/12/2026, distrito de
// Viana do Castelo entier depuis) est dite en clair, jamais par une liste de concelhos des distritos.

const tituloSeccao = TITULO_SECCAO

export default function PaginaServicoDistrito({ servico }: Readonly<{ servico: ServicoDistrito }>) {
  const urlPagina = `https://vitfix.io/pt/servicos/${servico.slug}/`
  const { distritos } = servico
  // Pastille du haut : « Porto, Braga, Aveiro e Viana do Castelo », comme le H1 (« nos distritos do Porto, Braga, Aveiro e
  // Viana do Castelo ») ; le titre, indexé, garde « Porto, Braga e Aveiro ».
  const rotuloZona = rotuloZonaServico(servico)
  // Chantiers documentés de toute la zone : les 6 plus récents, plus le plus récent de chaque concelho dont la page est
  // ouverte ; chaque page concelho n'est liée que depuis une carte de chantier réel, jamais depuis une liste de villes.
  const chantiers = chantiersExibidosDistrito(servico)
  const concelhosAbertos = paginasConcelhoDistrito().filter((p) => p.servico.slug === servico.slug)
  const paginaDoConcelho = (cidade: string) => concelhosAbertos.find((p) => p.city.slug === cidade)
  const precos = precosPara(servico.slug)
  const prazo = prazoDistritoPara(distritos, servico.slug, servico.concelhos)
  const nomeCidade = (slug: string) => CITIES.find((c) => c.slug === slug)?.name ?? slug
  const waHref = `https://wa.me/${PHONE_PT.replace('+', '')}?text=${encodeURIComponent(`${servico.mensagemWhatsapp} ${servico.mensagemLocal} em `)}`

  // Fonds alternés calculés sur les sections réellement rendues (deux sont conditionnelles) : section blanche,
  // cartes grises, et inversement, comme sur app/pt/servicos/[slug]/page.tsx.
  const seccoes = ['servicos', ...(chantiers.length ? ['chantiers'] : []), 'preco', 'metodo', 'quando', ...(servico.aviso ? ['fibrocimento'] : []), 'zona', 'relacionados', 'perguntas', 'cta']
  const branca = (id: string) => seccoes.indexOf(id) % 2 === 1
  const fundo = (id: string) => (branca(id) ? ' bg-white' : '')
  const cartao = (id: string) => (branca(id) ? 'bg-warm-gray' : 'bg-white')

  return (
    <div className="min-h-screen bg-warm-gray">
      {/* ── JSON-LD ET HERO ── */}
      <CabecalhoServico
        noServico={noServicoDistrito({
          url: urlPagina,
          nome: servico.h1,
          serviceType: servico.tipoServico,
          descricao: descricaoServicoDistrito(servico),
          distritos,
          concelhos: CITIES.filter((c) => servico.concelhos.includes(c.slug)),
          imagem: imagemPrincipalChantiers(chantiers),
        })}
        migalhas={migalhasServicos({ name: servico.nome, url: urlPagina })}
        icon={servico.icon}
        selo={`${servico.nome} · ${rotuloZona}`}
        titulo={servico.h1}
        intro={servico.intro}
        waHref={waHref}
        selos={['Equipa VITFIX', 'Orçamento grátis', 'Atendimento telefónico 7 dias por semana']}
        prazo={prazo}
      />

      {/* ── PRESTATIONS (confirmées par le propriétaire) ── */}
      <section id="servicos" className={`py-12 md:py-16${fundo('servicos')}`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className={`${tituloSeccao} mb-6`}>O que fazemos</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {servico.prestacoes.map((p) => (
              <article key={p.titulo} className={`p-6 rounded-2xl ${cartao('servicos')} border border-border/40`}>
                <h3 className="font-display text-lg font-bold text-dark mb-2">{p.titulo}</h3>
                <p className="text-[0.93rem] text-dark/80 leading-relaxed">{p.texto}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── CHANTIERS RÉELS (data/seo/local-proof.json) ── */}
      {chantiers.length > 0 && (
        <section id="chantiers" className={`py-12 md:py-16${fundo('chantiers')}`}>
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className={`${tituloSeccao} mb-2`}>Trabalhos realizados {nosZonaServico(servico)}</h2>
            <p className="text-text-muted text-sm mb-6 max-w-2xl">Intervenções reais da equipa na zona.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {chantiers.map((c, i) => (
                <article key={cleChantier(c)} className={`rounded-2xl ${cartao('chantiers')} border border-border/40 overflow-hidden`}>
                  {/* Photo réelle du chantier, au-dessus du texte qui la situe et la décrit (lib/seo/fotos-obras.ts). */}
                  {c.foto && c.foto_alt && <FotoObra foto={c.foto} alt={c.foto_alt} />}
                  <div className="p-5 flex gap-4">
                    <span className="shrink-0 w-9 h-9 rounded-lg bg-yellow/15 flex items-center justify-center text-base font-bold text-dark">{i + 1}</span>
                    <div className="text-sm text-dark/85 leading-relaxed space-y-1">
                      <p className="font-semibold text-dark">{fraseChantier(c, nomeCidade(c.cidade))}</p>
                      {detalhesChantier(c).map((d) => (
                        <p key={d.rotulo}><span className="font-semibold">{d.rotulo}:</span> {d.texto}</p>
                      ))}
                      {paginaDoConcelho(c.cidade) && (
                        <Link href={`/pt/servicos/${paginaDoConcelho(c.cidade)?.slug}/`} className="inline-block text-yellow font-semibold hover:underline">
                          {servico.nome} {emConcelho(nomeCidade(c.cidade))}
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── PRIX : facteurs toujours visibles ; fourchettes réelles seulement si fournies ── */}
      <SeccaoPreco titulo={servico.titulos.preco} servico={servico} precos={precos} prazo={prazo} fundo={fundo('preco')} cartao={cartao('preco')} />

      {/* ── MÉTHODE (séquence réelle du travail) ── */}
      <section id="metodo" className={`py-12 md:py-16${fundo('metodo')}`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className={`${tituloSeccao} mb-6`}>{servico.titulos.metodo}</h2>
          <ol className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {servico.metodo.map((p, i) => (
              <li key={p.titulo} className={`p-5 rounded-2xl ${cartao('metodo')} border border-border/40 flex gap-4`}>
                <span className="shrink-0 w-9 h-9 rounded-lg bg-yellow/15 flex items-center justify-center text-base font-bold text-dark">{i + 1}</span>
                <div>
                  <h3 className="font-display font-bold text-dark mb-1">{p.titulo}</h3>
                  <p className="text-sm text-dark/80 leading-relaxed">{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── QUAND NETTOYER ── */}
      <section id="quando" className={`py-12 md:py-16${fundo('quando')}`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className={`${tituloSeccao} mb-4`}>{servico.titulos.sinais}</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
            {servico.sinais.map((s) => (
              <li key={s} className={`flex items-start gap-3 p-4 ${cartao('quando')} rounded-xl border border-border/50 text-[0.93rem] text-dark leading-relaxed`}>
                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-yellow/15 flex items-center justify-center text-yellow text-sm font-bold mt-0.5">!</span>
                <span>{s}</span>
              </li>
            ))}
          </ul>
          <p className="text-dark/85 leading-relaxed max-w-3xl">{servico.frequencia}</p>
        </div>
      </section>

      {/* ── AVERTISSEMENT FIBROCIMENTO ── */}
      {servico.aviso && (
        <section id="fibrocimento" className={`py-12 md:py-16${fundo('fibrocimento')}`}>
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className={`p-6 md:p-8 rounded-2xl ${cartao('fibrocimento')} border border-border/40`}>
              <h2 className="font-display text-xl font-bold text-dark mb-3">{servico.aviso.titulo}</h2>
              <p className="text-[0.95rem] text-dark/85 leading-relaxed max-w-3xl">{servico.aviso.texto}</p>
            </div>
          </div>
        </section>
      )}

      {/* ── ZONE ── */}
      <section id="zona" className={`py-12 md:py-16${fundo('zona')}`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className={`${tituloSeccao} mb-3`}>Onde trabalhamos</h2>
          {/* Zone, délai et prix confirmés par le propriétaire le 28/10/2026, zone étendue au distrito de Viana do Castelo le
              15/12/2026 (journal SEO PT) : tous les concelhos des distritos, visite dans le délai de local-proof.json
              partout, mêmes prix partout. */}
          <p className="text-text-muted max-w-3xl mb-6">
            A equipa parte de Marco de Canaveses e trabalha em todos os concelhos {dosZonaServico(servico)}{prazo?.visita_horas_max ? `, com visita em ${prazo.visita_horas_max} horas, no máximo, em qualquer um deles` : ''}. O preço não depende do concelho. No pedido de orçamento, diga-nos o concelho e a freguesia.
          </p>
          {/* Ce qui change d'un endroit à l'autre de la zone (faits sourcés, lib/data/pt-servicos-distrito.ts), sans liste de
              concelhos. Grille et cartes reprises de « O que fazemos » (une colonne, deux dès md) ; ajouts : un intertitre h3
              (la section a déjà son h2) et des titres de cartes en h4, au style des h3 de « O que fazemos ». */}
          {servico.condicoesLocais && (
            <div id="condicoes" className="mb-6">
              <h3 className="font-display text-xl font-bold text-dark mb-2">{servico.condicoesLocais.titulo}</h3>
              <p className="text-text-muted max-w-3xl mb-4">{servico.condicoesLocais.intro}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {servico.condicoesLocais.zonas.map((z) => (
                  <article key={z.titulo} className={`p-6 rounded-2xl ${cartao('zona')} border border-border/40`}>
                    <h4 className="font-display text-lg font-bold text-dark mb-2">{z.titulo}</h4>
                    <p className="text-[0.93rem] text-dark/80 leading-relaxed">{z.texto}</p>
                  </article>
                ))}
              </div>
            </div>
          )}
          <Link
            href="/pt/cidade/"
            className="inline-flex items-center gap-2 p-4 rounded-xl border border-border/50 hover:border-yellow hover:bg-yellow/5 transition-all group"
          >
            <span className="text-xl">📍</span>
            <span className="font-semibold text-dark group-hover:text-yellow transition-colors">Outros serviços VITFIX, por concelho</span>
          </Link>
        </div>
      </section>

      {/* ── LIENS (services voisins, guides) ── */}
      <section id="relacionados" className={`py-12 md:py-16${fundo('relacionados')}`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className={`${tituloSeccao} mb-6`}>{servico.titulos.ligacoes}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {servico.ligacoes.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={`p-5 ${cartao('relacionados')} rounded-2xl border border-border/50 hover:border-yellow hover:shadow-md transition-all group`}
              >
                <span className="font-display font-bold text-dark group-hover:text-yellow transition-colors">{l.titulo}</span>
                <span className="block text-sm text-text-muted mt-1">{l.texto}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ visible (sans FAQPage : résultat enrichi retiré par Google le 07/05/2026) ── */}
      <section id="perguntas" className={`py-14 md:py-18${fundo('perguntas')}`}>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-8">Perguntas frequentes</h2>
          <div className="space-y-4">
            {servico.faqs.map((faq) => (
              <details key={faq.pergunta} className={`group rounded-2xl border border-border/50 ${cartao('perguntas')} overflow-hidden`}>
                <summary className="flex items-center justify-between gap-4 p-5 cursor-pointer list-none font-display font-bold text-dark hover:text-yellow transition select-none">
                  <span className="text-[0.95rem]">{faq.pergunta}</span>
                  <span className="flex-shrink-0 w-6 h-6 rounded-full bg-yellow/15 flex items-center justify-center text-yellow text-sm font-bold group-open:rotate-45 transition-transform">+</span>
                </summary>
                <div className="px-5 pb-5 text-[0.93rem] text-dark/80 leading-relaxed">{faq.resposta}{complementoPreco(faq, precos, servico)}</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA FINAL ── */}
      <section className={`py-16 md:py-20${fundo('cta')}`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2.2rem)] font-extrabold tracking-tight mb-4">
            {servico.titulos.ctaFinal}
          </h2>
          <p className="text-text-muted mb-8 max-w-md mx-auto">Grátis e sem compromisso, em qualquer concelho onde trabalhamos.</p>
          <BotoesContacto waHref={waHref} variante="fim" />
        </div>
      </section>
    </div>
  )
}
