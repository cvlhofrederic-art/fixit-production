// Sitemaps PT (phase 1 du plan SEO PT, point 1.1 ; phase 2, point 2.2) : source unique des URL PT,
// découpée par modèle pour suivre l'indexation dans Google Search Console sans le plafond de
// 1000 lignes.
//
// Un seul sitemap par URL : les fichiers /pt/sitemap-*.xml sont les seuls à déclarer des URL
// PT (plus de /sitemap/1.xml, plus de lignes PT dans /sitemap/0.xml). /pt/sitemap.xml est
// l'index de ces fichiers, soumis à la propriété GSC `https://vitfix.io/pt/`, et /sitemap.xml
// les référence directement (Google n'accepte pas un index dans un index).
//
// Phase 2 (consolidation, décision 1 option A) : une seule URL par couple métier x ville, le modèle
// servicos. Les 946 pages urgencia et perto-de-mim métier x ville et le hub picheleiro répondent 301
// (middleware.ts, lib/seo/pt-consolidacao.ts) et ne sont plus déclarées ; les 21 hubs métier ont leur propre fichier.
//
// Règles : jamais d'URL noindex (pages juridiques exclues), jamais d'URL redirigée, `lastmod`
// = date réelle de dernière modification significative (lib/seo/pt-datas.ts), jamais la date
// de build ; pas de changefreq ni de priority (ignorés par Google).

import { type SitemapUrl } from './sitemap-helpers'
import { DATAS_PT, DATA_AUDITORIA_SEO, DATA_CIDADE_AGUEDA_LOCALIDADES, DATA_CORRECOES_FAQ, DATA_ENUNCIADOS_CORRIGIDOS, DATA_FACTOS_CIDADES, DATA_FASE_2, DATA_FASE_3, DATA_FASE_3_LOT_1, DATA_FONTES_BLOG, DATA_PAGINAS_AGUEDA, DATA_PONTE_DE_LIMA, DATA_PRECO_CAPOTO, DATA_PRECOS_PINTOR, DATA_PRECOS_SEM_FONTE, DATA_REGRAS_DIREITO, DATA_VIANA_DO_CASTELO, DATA_ZONA_DISTRITOS } from './seo/pt-datas'
import { METIERS_URGENCIA, QUALIFICATIVO_SERVICO, nomeServicoNaCidade, preposicaoEm, tituloServico } from './seo/pt-meta'
import { getAllPageCombos, BLOG_ARTICLES, CITIES, SERVICES, type CityData, type ServiceData } from './data/seo-pages-data'
import { SERVICOS_DISTRITO, cobreLocal, servicosDistritoLigados, servicosDistritoRelacionados, paginasConcelhoDistrito, dataModificacaoDistrito, dataLigacoesGrelha, dataLigacoesServicos, dataChantier } from './data/pt-servicos-distrito'
import { chantiersPara, dataIsoValida, fotosEquipaPara } from './seo/pt-provas-locais'
import { SERVICOS_CONCELHO, dataModificacaoConcelho } from './data/pt-servicos-concelho'

export type GroupeSitemapPt = 'servicos' | 'hubs' | 'cidades' | 'blog' | 'paginas'

/** Fichiers PT, dans l'ordre de l'index. */
export const FICHIERS_SITEMAP_PT: Record<GroupeSitemapPt, string> = {
  servicos: '/pt/sitemap-servicos.xml',
  hubs: '/pt/sitemap-hubs.xml',
  cidades: '/pt/sitemap-cidades.xml',
  blog: '/pt/sitemap-blog.xml',
  paginas: '/pt/sitemap-paginas.xml',
}

/** Pages statiques PT indexables (hors sitemap : les 4 pages juridiques en noindex, /pt/mercados/gerir/). */
export const PAGINAS_ESTATICAS_PT = [
  '/pt/',
  '/pt/pesquisar/',
  '/pt/avaliacoes/',
  '/pt/servicos/',
  '/pt/urgencia/',
  '/pt/perto-de-mim/',
  '/pt/como-funciona/',
  '/pt/torne-se-parceiro/',
  '/pt/profissionais-verificados/',
  '/pt/especialidades/',
  '/pt/condominio/',
  '/pt/simulador-orcamento/',
  '/pt/mercados/publicar/',
  '/pt/mapa-do-site/',
  '/pt/sobre/',
  '/pt/contacto/',
  '/pt/precos/',
  '/pt/precos/canalizador/',
  '/pt/precos/eletricista/',
  '/pt/precos/pintor/',
] as const

/** Pages statiques dont le contenu a changé en phase 2 (hubs de section réécrits) et pas depuis. */
const PAGINAS_FASE_2 = new Set<string>(['/pt/perto-de-mim/'])

/**
 * Pages statiques dont le contenu a changé en phase 3 (lot 0) ou 4 : avis fictifs retirés, liens, plan,
 * disponibilités et temps de réponse rétablis sur /pt/urgencia/.
 */
const PAGINAS_FASE_3 = new Set<string>([
  '/pt/', '/pt/servicos/', '/pt/cidade/', '/pt/urgencia/', '/pt/mapa-do-site/', '/pt/profissionais-verificados/',
  '/pt/torne-se-parceiro/', '/pt/sobre/', '/pt/como-funciona/', '/pt/condominio/', '/pt/especialidades/',
  '/pt/precos/canalizador/', '/pt/precos/eletricista/', '/pt/precos/pintor/',
])

/**
 * Pages statiques modifiées après leur phase, avec leur propre date (prioritaire sur les ensembles ci-dessus) :
 * /pt/precos/pintor/, prix de façade retirés (décision du propriétaire du 23/10/2026), puis phrase qui situe la page
 * renovação de fachadas dans les trois distritos (DATA_ZONA_DISTRITOS) ; /pt/precos/, dont la carte pintor suivait le
 * nombre de lignes du guide (9 → 8 services). Toutes deux prennent ensuite DATA_PRECOS_SEM_FONTE (comPrecosSemFonte).
 * /pt/especialidades/ et FAQ de /pt/simulador-orcamento/ : TVA à 6 % et exonération d'IMI dites sous condition
 * (DATA_REGRAS_DIREITO) ; puis /pt/especialidades/, concelhos et distritos comptés sur la grille, /pt/condominio/, TVA dite
 * récupérable retirée, /pt/avaliacoes/ et /pt/profissionais-verificados/, règle réelle des avis, /pt/sobre/, plus d'avis
 * donnés pour acquis (DATA_ENUNCIADOS_CORRIGIDOS).
 */
const PAGINAS_DATA_PROPRIA: Readonly<Record<string, string>> = {
  '/pt/precos/pintor/': DATA_ZONA_DISTRITOS,
  '/pt/precos/': DATA_PRECOS_PINTOR,
  '/pt/avaliacoes/': DATA_ENUNCIADOS_CORRIGIDOS,
  '/pt/condominio/': DATA_ENUNCIADOS_CORRIGIDOS,
  '/pt/especialidades/': DATA_ENUNCIADOS_CORRIGIDOS,
  '/pt/profissionais-verificados/': DATA_ENUNCIADOS_CORRIGIDOS,
  '/pt/sobre/': DATA_ENUNCIADOS_CORRIGIDOS,
  '/pt/simulador-orcamento/': DATA_REGRAS_DIREITO,
}

/**
 * Pages statiques dont le contenu a changé avec l'audit SEO de décembre 2026 (DATA_AUDITORIA_SEO) : titre et avis fabriqués
 * de /pt/, étape « Compare os profissionais » et réponse de la FAQ de /pt/como-funciona/, libellés du plan du site (« no
 * Porto », « Canalizador e picheleiro » : ses liens en sont l'essentiel), bloc « Em números », témoignage et « avaliações »
 * retirés de /pt/mercados/publicar/, zone de la grille dans l'encadré de /pt/condominio/, « avaliações » à comparer retirées
 * de la FAQ de /pt/simulador-orcamento/ (l'article de blog manutencao-alojamento-local-airbnb-portugal, qui perd ses
 * « avaliações reais », prend la même date par son dateModified). Ailleurs, date inchangée pour une correction d'article
 * seule (« no Porto » au lieu de « em Porto ») ou pour le nom du métier dans une ancre (« Canalizador e picheleiro no
 * Porto ») : /pt/servicos/ (« na sua zona »), hubs métier, pages ville des autres concelhos, /pt/precos/canalizador/, liens
 * de la grille vers les villes voisines et les métiers liés.
 */
const PAGINAS_AUDITORIA_SEO = new Set<string>([
  '/pt/', '/pt/como-funciona/', '/pt/condominio/', '/pt/mapa-do-site/', '/pt/mercados/publicar/', '/pt/simulador-orcamento/',
])

/**
 * Hub métier dont le titre a changé avec les décisions de l'audit SEO de décembre 2026 : palier « , 24h » (« Estores e
 * Portões Automáticos perto de mim, 24h »).
 */
const HUBS_AUDITORIA_SEO = new Set<string>(['/pt/perto-de-mim/estores-portoes/'])

/** Concelho qui prend l'article (« no Porto », « na Maia ») : titre et H1 de ses pages changés par l'audit SEO de décembre 2026. */
const comArtigo = (nome: string): boolean => preposicaoEm(nome) !== 'em'

/**
 * Page métier x ville dont le titre, le H1 ou le nom du JSON-LD ont changé avec l'audit SEO de décembre 2026
 * (DATA_AUDITORIA_SEO) : concelho qui prend l'article, « Canalizador e picheleiro » dans le Nord, titre « …, 24h » sans
 * qualificatif (palier ajouté ce jour-là). Ne comptent pas, seuls, comme une modification significative : la description
 * (le service rendu au lieu de la population, reprise par le `description` du Service JSON-LD), changée sur toutes les pages,
 * et l'article ou le nom du métier dans les liens vers les villes voisines et les métiers liés.
 */
function grelhaAlterada(service: ServiceData, city: CityData): boolean {
  const titulo = tituloServico(service, city)
  return comArtigo(city.name) || nomeServicoNaCidade(service, city) !== service.name || (titulo.endsWith(', 24h') && !titulo.includes(':'))
}

/**
 * Concelhos dont l'introduction eletricista (serviceCityOverrides) disait une certification non prouvée (« Certificação
 * RECE », « Eletricistas certificados »).
 */
const ELETRICISTA_SEM_CERTIFICACAO = new Set<string>([
  'marco-de-canaveses', 'amarante', 'felgueiras', 'paredes', 'porto', 'vila-nova-de-gaia', 'braga', 'maia', 'aveiro',
  'matosinhos',
])

/** Métiers dont le qualificatif de titre répétait le nom du métier (QUALIFICATIVO_SERVICO de lib/seo/pt-meta.ts). */
const QUALIFICATIVOS_REVISTOS = new Set<string>(['pedreiro', 'telhador', 'isolamento-termico', 'poda-arvores'])

/**
 * Page métier x ville changée par les décisions de l'audit SEO de décembre 2026, le même jour (DATA_AUDITORIA_SEO) :
 * ar-condicionado (« Técnicos certificados F-Gás » retiré sous le H1, « O nosso técnico é certificado » de la FAQ),
 * poda-arvores sans introduction propre (« Profissionais certificados » retiré sous le H1), eletricista des concelhos
 * d'ELETRICISTA_SEM_CERTIFICACAO, titre au nouveau qualificatif (« Pedreiro e Alvenaria no Porto: muros e fachadas, 24h »).
 * Ne comptent pas, seuls : une description, « em Marco de Canaveses » au lieu de « no », un mot de la FAQ faz-tudo, ni,
 * sur /pt/servicos/ et les pages ville, le sous-titre raccourci repris dans la carte du métier (deux cartes sur 21 :
 * ar-condicionado et poda-arvores).
 */
function grelhaAlteradaDecisoes(service: ServiceData, city: CityData): boolean {
  if (service.slug === 'ar-condicionado') return true
  if (service.slug === 'poda-arvores' && !city.serviceCityOverrides?.[service.slug]?.intro) return true
  if (service.slug === 'eletricista' && ELETRICISTA_SEM_CERTIFICACAO.has(city.slug)) return true
  return QUALIFICATIVOS_REVISTOS.has(service.slug) && tituloServico(service, city).includes(`: ${QUALIFICATIVO_SERVICO[service.slug]}`)
}

const COMBOS_POR_CAMINHO = new Map<string, ReturnType<typeof getAllPageCombos>[number]>(getAllPageCombos().map((c) => [`/pt/servicos/${c.slug}/`, c]))

/**
 * DATA_AUDITORIA_SEO l'emporte sur une page dont le contenu a changé ce jour-là : page de la grille (grelhaAlterada,
 * grelhaAlteradaDecisoes), page ville d'un concelho qui prend l'article, page statique de PAGINAS_AUDITORIA_SEO, hub de
 * HUBS_AUDITORIA_SEO.
 */
export function comAuditoriaSeo(caminho: string, data: string): string {
  const combo = COMBOS_POR_CAMINHO.get(caminho)
  const city = CITIES.find((c) => caminho === `/pt/cidade/${c.slug}/`)
  const alterada = combo
    ? grelhaAlterada(combo.service, combo.city) || grelhaAlteradaDecisoes(combo.service, combo.city)
    : city ? comArtigo(city.name) : PAGINAS_AUDITORIA_SEO.has(caminho) || HUBS_AUDITORIA_SEO.has(caminho)
  return alterada ? maisRecente([data, DATA_AUDITORIA_SEO]) : data
}

/**
 * Pages statiques dont des prix sans source ont été retirés (DATA_PRECOS_SEM_FONTE) : hub et guides des prix, simulateur,
 * et les deux pages qui listent les titres de tous les articles, dont cinq ont changé (plan du site, index du blog).
 */
const PAGINAS_PRECOS_SEM_FONTE = new Set<string>([
  '/pt/precos/', '/pt/precos/canalizador/', '/pt/precos/eletricista/', '/pt/precos/pintor/', '/pt/simulador-orcamento/',
  '/pt/mapa-do-site/', '/pt/blog/',
])

/** Seul métier dont la réponse « Quanto custa… » garde un prix : le prix réel du capoto (DATA_PRECO_CAPOTO). */
const METIER_PRECO_REAL = 'isolamento-termico'

/**
 * DATA_PRECOS_SEM_FONTE l'emporte sur une page dont des prix sans source ont été retirés ce jour-là : page de la grille et
 * hub d'un métier autre que METIER_PRECO_REAL (réponse « Quanto custa… » de la FAQ ; le hub canalizador affiche à la place
 * la FAQ du picheleiro, app/pt/perto-de-mim/[slug]/page.tsx, et garde sa date), page ville (bloc des guides de prix), page
 * de PAGINAS_PRECOS_SEM_FONTE.
 */
export function comPrecosSemFonte(caminho: string, data: string): string {
  const combo = COMBOS_POR_CAMINHO.get(caminho)
  const hub = SERVICES.find((s) => caminho === `/pt/perto-de-mim/${s.slug}/`)
  let alterada: boolean
  if (combo) alterada = combo.service.slug !== METIER_PRECO_REAL
  else if (hub) alterada = hub.slug !== METIER_PRECO_REAL && hub.slug !== 'canalizador'
  else alterada = CITIES.some((c) => caminho === `/pt/cidade/${c.slug}/`) || PAGINAS_PRECOS_SEM_FONTE.has(caminho)
  return alterada ? maisRecente([data, DATA_PRECOS_SEM_FONTE]) : data
}

/**
 * Pages dont un fait faux ou périmé sur la ville a été corrigé, avec une source (DATA_FACTOS_CIDADES) : fiche de la ville, ou
 * introduction propre à la ville d'une page métier x ville (serviceCityOverrides).
 */
const PAGINAS_FACTOS_CIDADES = new Set<string>([
  ...[
    'marco-de-canaveses', 'penafiel', 'amarante', 'baiao', 'felgueiras', 'lousada', 'pacos-de-ferreira', 'paredes', 'porto',
    'vila-nova-de-gaia', 'braga', 'maia', 'aveiro', 'ovar', 'matosinhos', 'gondomar', 'valongo', 'vila-do-conde', 'santo-tirso',
    'povoa-de-varzim', 'trofa',
  ].map((cidade) => `/pt/cidade/${cidade}/`),
  ...[
    'eletricista-marco-de-canaveses', 'eletricista-penafiel', 'eletricista-amarante', 'eletricista-baiao',
    'eletricista-felgueiras', 'pintor-lousada', 'pintor-paredes', 'eletricista-porto', 'canalizador-porto', 'pintor-porto',
    'pintor-vila-nova-de-gaia', 'eletricista-braga', 'pintor-braga', 'eletricista-maia', 'canalizador-maia', 'pintor-maia',
    'eletricista-vila-do-conde', 'canalizador-trofa',
  ].map((pagina) => `/pt/servicos/${pagina}/`),
])

/** DATA_FACTOS_CIDADES l'emporte sur une page de PAGINAS_FACTOS_CIDADES. */
export function comFactosCidades(caminho: string, data: string): string {
  return PAGINAS_FACTOS_CIDADES.has(caminho) ? maisRecente([data, DATA_FACTOS_CIDADES]) : data
}

/** Pages statiques qui lient les pages de district (section de /pt/servicos/, entrée du plan du site). */
const PAGINAS_LIGACOES_DISTRITO = new Set<string>(['/pt/servicos/', '/pt/mapa-do-site/'])

/**
 * Pages statiques qui listent toutes les villes de la grille (un lien de plus à chaque ville ajoutée) ou disent la zone de la
 * grille dans leur titre, leur description ou leur texte (lib/seo/pt-meta.ts, `concelhosDaGrelha`) : jour du dernier ajout
 * à la grille (Ponte de Lima le 07/12/2026, DATA_PONTE_DE_LIMA ; Viana do Castelo et son distrito le 15/12/2026,
 * DATA_VIANA_DO_CASTELO), si plus récent que leur date (DATA_ZONA_GRELHA). Le hub /pt/cidade/ et les 21 hubs métier aussi
 * (plus bas).
 */
const PAGINAS_ZONA_GRELHA = new Set<string>([
  '/pt/', '/pt/servicos/', '/pt/perto-de-mim/', '/pt/urgencia/', '/pt/mapa-do-site/', '/pt/sobre/', '/pt/torne-se-parceiro/',
  '/pt/como-funciona/', '/pt/condominio/', '/pt/contacto/',
])

/** Villes ajoutées à la grille après sa création, avec le jour de leur ajout : leurs pages métier x ville et ville naissent ce jour-là. */
const ABERTURA_CIDADE: Readonly<Record<string, string>> = { 'ponte-de-lima': DATA_PONTE_DE_LIMA, 'viana-do-castelo': DATA_VIANA_DO_CASTELO }

/**
 * Villes dont toutes les pages (métier x ville et ville) ont changé après leur ajout, avec le jour du changement : Ponte de
 * Lima, dont la section « villes voisines » lie Viana do Castelo depuis son ajout à la grille (DATA_VIANA_DO_CASTELO).
 */
const VIZINHAS_ALTERADAS: Readonly<Record<string, string>> = { 'ponte-de-lima': DATA_VIANA_DO_CASTELO }

/** Concelhos qui ont des pages de service propres (Águeda) : leurs pages métier x ville et leur page ville ont changé avec elles. */
const CIDADES_PAGINAS_CONCELHO = new Set(SERVICOS_CONCELHO.map(s => s.cidade))

/** La plus récente de ces dates (AAAA-MM-JJ), les vides ignorées. */
const maisRecente = (datas: string[]): string => [...datas].filter(Boolean).sort((a, b) => a.localeCompare(b)).at(-1) ?? ''

/** Jour du dernier ajout de villes à la grille (voir PAGINAS_ZONA_GRELHA). */
const DATA_ZONA_GRELHA = maisRecente([DATA_PONTE_DE_LIMA, DATA_VIANA_DO_CASTELO])

/** Date d'une page métier x ville hors Águeda et hors liens de district : FAQ poda-arvores corrigée, sinon lot 1 ou groupe. */
function dataMetier(metier: string, dataGrupo: string): string {
  return metier === 'poda-arvores' ? DATA_CORRECOES_FAQ : dataLote1(metier, dataGrupo)
}

/** Hubs dont la réponse « Quanto custa… » a changé (DATA_CORRECOES_FAQ). */
const HUBS_FAQ_CORRIGIDA = new Set(['poda-arvores', 'faz-tudo'])

/**
 * Date d'un hub métier : liens vers des pages de district (date des liens de la plus récente qu'il lie), sinon FAQ
 * corrigée, sinon lot 1 ou date du groupe.
 */
function dataHub(metier: string): string {
  return maisRecente([dataHubAntes(metier), DATA_ZONA_GRELHA])
}

/**
 * Date d'un hub métier hors ajouts de villes à la grille, qui leur ont donné un lien de plus à tous (Ponte de Lima, puis
 * Viana do Castelo : DATA_ZONA_GRELHA).
 */
function dataHubAntes(metier: string): string {
  const ligados = servicosDistritoLigados(metier)
  if (ligados.length) return dataLigacoesServicos(ligados)
  if (HUBS_FAQ_CORRIGIDA.has(metier)) return DATA_CORRECOES_FAQ
  return dataLote1(metier, DATAS_PT.hubs)
}

/**
 * Métier isolamento-termico : sa réponse « Quanto custa aplicar capoto por m²? » porte le prix réel du capoto
 * (DATA_PRECO_CAPOTO) et la zone de l'équipe (DATA_ZONA_DISTRITOS : « Nos distritos do Porto, Braga e Aveiro »), affichée sur
 * ses pages métier x ville et sur son hub. La date la plus récente l'emporte.
 */
export function comPrecoCapoto(metier: string, data: string): string {
  return metier === 'isolamento-termico' ? maisRecente([data, DATA_PRECO_CAPOTO, DATA_ZONA_DISTRITOS]) : data
}

/**
 * Page métier x ville qui affiche des chantiers réels (data/seo/local-proof.json, 5 au plus, avec leur photo) : la date de
 * mise en production du plus récent affiché (`publicado`, ou `atualizado` pour une photo ou un texte changés) l'emporte. Un
 * chantier sans date de mise en production ne change pas la date de la page.
 */
export function comChantiersGrelha(metier: string, cidade: string, data: string): string {
  return maisRecente([data, ...chantiersPara(metier, cidade).map(dataChantier)])
}

/**
 * Hub métier qui affiche des photos des travaux de l'équipe (data/seo/local-proof.json, clé `fotos_equipa`) : la date de
 * mise en production la plus récente (`publicado`, ou `atualizado` pour une photo ou un texte changés) l'emporte.
 */
export function comFotosEquipa(caminho: string, data: string): string {
  return maisRecente([data, ...fotosEquipaPara(caminho).flatMap((f) => [f.publicado, f.atualizado]).filter((d) => dataIsoValida(d))])
}

/** Lot 1 (phase 3) : date du lot 1 pour une page d'un métier d'urgence, sinon la date du groupe. */
export function dataLote1(metier: string, dataGrupo: string): string {
  return METIERS_URGENCIA.has(metier) ? DATA_FASE_3_LOT_1 : dataGrupo
}

/** Dates d'OUVERTURE des pages concelho de ces services dans ce concelho : les liens pointent alors vers elles. */
function aberturasConcelho(cidade: string, servicos?: string[]): string[] {
  return paginasConcelhoDistrito()
    .filter((p) => p.city.slug === cidade && (!servicos || servicos.includes(p.servico.slug)))
    .map((p) => p.dataAbertura)
}

/**
 * Date d'une page ville qui lie des services de district (tous par défaut ; en pratique ceux qui couvrent son distrito) :
 * la dernière modification de ces liens ou de leur texte (titre et résumé des pages, champ `dataLigacoes`), ou la date
 * d'OUVERTURE de la page concelho vers laquelle le lien pointe désormais. Un chantier ajouté plus tard à une page concelho
 * ouverte ne change pas ces pages : leur lien et son ancre restent les mêmes.
 */
export function dataLigacoesConcelho(cidade: string, servicos?: string[]): string {
  const escolhidos = SERVICOS_DISTRITO.filter((s) => !servicos || servicos.includes(s.slug))
  return maisRecente([dataLigacoesServicos(escolhidos), ...aberturasConcelho(cidade, servicos)])
}

/**
 * Date d'une page métier x ville qui lie ces services de district : le jour où ces liens sont apparus sur les pages de la
 * grille du distrito de la ville, ou de la ville elle-même hors de ces distritos (champ `dataLigacoesGrelha`, le plus récent des
 * services liés), ou la date d'ouverture de la
 * page concelho visée. L'ancre ne reprend que le nom du service et le distrito de la ville : un changement de titre ou de
 * zone des pages de district ne change pas ces pages (celles du distrito do Porto gardent leur date le 28/10/2026). Une page
 * qui ne lie que limpeza de telhados garde sa date quand une autre page de district est publiée.
 */
export function dataLigacoesGrelhaConcelho(cidade: string, servicos: string[]): string {
  const city = CITIES.find((c) => c.slug === cidade)
  const escolhidos = SERVICOS_DISTRITO.filter((s) => servicos.includes(s.slug))
  return maisRecente([city ? dataLigacoesGrelha(escolhidos, city) : '', ...aberturasConcelho(cidade, servicos)])
}

/**
 * Date d'une page métier x ville : la date des liens quand la page lie une page de district (métier lié, distrito couvert par
 * la page) ; à Águeda, la plus récente de cette date et de celle des pages de service du concelho ; sinon correction
 * poda-arvores, lot 1 ou groupe. Les liens de district propres à la page (poda-arvores-agueda, 28/10/2026) l'emportent
 * s'ils sont plus récents. Une ville ajoutée à la grille (ABERTURA_CIDADE, Ponte de Lima, Viana do Castelo) : au plus tôt le
 * jour de son ajout ; une ville de VIZINHAS_ALTERADAS, au plus tôt le jour où ses villes voisines ont changé.
 */
function dataPaginaServico(metier: string, city: CityData): string {
  const ligados = servicosDistritoLigados(metier, city)
  const ligacoes = ligados.length ? dataLigacoesGrelhaConcelho(city.slug, ligados.map((s) => s.slug)) : ''
  const proprias = dataLigacoesDistritoProprias(metier, city)
  if (CIDADES_PAGINAS_CONCELHO.has(city.slug)) return maisRecente([DATA_PAGINAS_AGUEDA, ligacoes, proprias])
  return maisRecente([ligacoes || dataMetier(metier, DATAS_PT.servicos), proprias, ABERTURA_CIDADE[city.slug] ?? '', VIZINHAS_ALTERADAS[city.slug] ?? ''])
}

/**
 * Liens propres à un couple métier x ville vers des pages de district (CityData.serviceCityOverrides[métier].servicosDistrito,
 * ex. poda-arvores-agueda → limpeza de telhados) : jour de leur ajout (`dataServicosDistrito`), ou date d'ouverture de la page
 * concelho visée. Vide sans tels liens.
 */
function dataLigacoesDistritoProprias(metier: string, city: CityData): string {
  const override = city.serviceCityOverrides?.[metier]
  const servicos = servicosDistritoRelacionados(override?.servicosDistrito, city).map((s) => s.slug)
  return servicos.length ? maisRecente([override?.dataServicosDistrito ?? '', ...aberturasConcelho(city.slug, servicos)]) : ''
}

/**
 * Date d'une page statique : /pt/mapa-do-site/ lie les pages de district et celles d'Águeda (la plus récente des dates),
 * /pt/servicos/ les pages de district (date des liens de la plus récente) ; une page de PAGINAS_DATA_PROPRIA, sa date ;
 * sinon la phase qui l'a réécrite. Une page de PAGINAS_ZONA_GRELHA : au plus tôt le jour du dernier ajout à la grille.
 */
function dataPaginaEstatica(path: string): string {
  const data = dataPaginaEstaticaAntes(path)
  return PAGINAS_ZONA_GRELHA.has(path) ? maisRecente([data, DATA_ZONA_GRELHA]) : data
}

/** Date d'une page statique hors ajouts de villes à la grille (voir dataPaginaEstatica). */
function dataPaginaEstaticaAntes(path: string): string {
  const propria = PAGINAS_DATA_PROPRIA[path]
  if (propria) return propria
  const ligacoes = dataLigacoesServicos(SERVICOS_DISTRITO)
  if (path === '/pt/mapa-do-site/') return maisRecente([ligacoes, DATA_PAGINAS_AGUEDA])
  if (PAGINAS_LIGACOES_DISTRITO.has(path)) return ligacoes
  if (PAGINAS_FASE_3.has(path)) return DATA_FASE_3
  return PAGINAS_FASE_2.has(path) ? DATA_FASE_2 : DATAS_PT.paginas
}

/** Sitemaps PT par groupe. */
export function sitemapsPt(baseUrl: string): Record<GroupeSitemapPt, SitemapUrl[]> {
  const url = (path: string, lastModified: string): SitemapUrl => ({ url: `${baseUrl}${path}`, lastModified })

  // Lot 1 (phase 3) : les pages des métiers d'urgence (toutes depuis la décision du 14/10) changent de titre,
  // de description et d'en-tête et portent la date du lot 1 ; un métier retiré de la liste garderait la date du lot 0.
  // Pages de district (lib/data/pt-servicos-distrito.ts) et pages de service d'un concelho (lib/data/pt-servicos-concelho.ts,
  // Águeda) : même fichier que la grille, date propre à chaque page.
  const servicos = [
    // Titre, H1 ou JSON-LD changés par l'audit SEO de décembre 2026 : sa date (comAuditoriaSeo) ; réponse « Quanto custa… »
    // sans prix sans source (comPrecosSemFonte) ; introduction dont un fait a été corrigé (comFactosCidades).
    ...getAllPageCombos().map(combo => {
      const caminho = `/pt/servicos/${combo.slug}/`
      return url(caminho, comFactosCidades(caminho, comPrecosSemFonte(caminho, comAuditoriaSeo(caminho, comChantiersGrelha(combo.service.slug, combo.city.slug, comPrecoCapoto(combo.service.slug, dataPaginaServico(combo.service.slug, combo.city)))))))
    }),
    // Page de district : sa date, ou celle du dernier chantier ajouté ; pages concelho ouvertes par des chantiers réels.
    ...SERVICOS_DISTRITO.map(servico => url(`/pt/servicos/${servico.slug}/`, dataModificacaoDistrito(servico))),
    ...paginasConcelhoDistrito().map(pagina => url(`/pt/servicos/${pagina.slug}/`, pagina.dataModificacao)),
    // Page de service d'un concelho : sa date, ou celle du dernier chantier publié.
    ...SERVICOS_CONCELHO.map(servico => url(`/pt/servicos/${servico.slug}/`, dataModificacaoConcelho(servico))),
  ]

  // Hubs des metiersLigados : liens vers les pages de district ; hubs poda-arvores et faz-tudo : FAQ corrigée ; hub
  // isolamento-termico : prix réel du capoto dans sa réponse « Quanto custa… » ; hub qui affiche des photos des travaux de
  // l'équipe : date de mise en production de la plus récente ; hub estores-portoes : audit SEO de décembre 2026 (titre) ;
  // hubs des autres métiers : réponse « Quanto custa… » sans prix sans source (comPrecosSemFonte).
  const hubs = SERVICES.map((service) => {
    const caminho = `/pt/perto-de-mim/${service.slug}/`
    return url(caminho, comPrecosSemFonte(caminho, comAuditoriaSeo(caminho, comFotosEquipa(caminho, comPrecoCapoto(service.slug, dataHub(service.slug))))))
  })

  // Les pages ville couvertes par des services de district (leur distrito, ou la ville elle-même hors des distritos) les lient
  // (carte « Serviços disponíveis ») : date des liens ; la page ville d'un concelho qui a des pages de service propres (Águeda :
  // freguesias corrigées, section qui les lie) prend la plus récente de cette date et de celle de ses pages (Águeda : aussi sa
  // réécriture avec la base géographique, DATA_CIDADE_AGUEDA_LOCALIDADES) ; celle d'une ville ajoutée à la grille
  // (ABERTURA_CIDADE) ou dont les villes voisines ont changé (VIZINHAS_ALTERADAS), au plus tôt ce jour-là. Le hub /pt/cidade/
  // liste toutes les villes. Toutes les pages ville : bloc des guides de prix sans fourchette (comPrecosSemFonte), puis faits
  // corrigés de la fiche (comFactosCidades).
  const dataCidade = (city: CityData): string => {
    const cobertos = SERVICOS_DISTRITO.filter((s) => cobreLocal(s, city)).map((s) => s.slug)
    const ligacoes = cobertos.length ? dataLigacoesConcelho(city.slug, cobertos) : ''
    const abertura = maisRecente([ABERTURA_CIDADE[city.slug] ?? '', VIZINHAS_ALTERADAS[city.slug] ?? ''])
    if (city.slug === 'agueda') return maisRecente([DATA_PAGINAS_AGUEDA, DATA_CIDADE_AGUEDA_LOCALIDADES, ligacoes, abertura])
    if (CIDADES_PAGINAS_CONCELHO.has(city.slug)) return maisRecente([DATA_PAGINAS_AGUEDA, ligacoes, abertura])
    return maisRecente([ligacoes || DATAS_PT.cidades, abertura])
  }
  const cidades = [url('/pt/cidade/', maisRecente([DATAS_PT.cidades, DATA_ZONA_GRELHA])), ...CITIES.map((city) => {
    const caminho = `/pt/cidade/${city.slug}/`
    return url(caminho, comFactosCidades(caminho, comPrecosSemFonte(caminho, comAuditoriaSeo(caminho, dataCidade(city)))))
  })]

  // Articles : date propre à chaque article (dateModified, sinon datePublished) ; l'index /pt/blog/ porte
  // la date de la phase 1 (title et description changés), puis celle des titres d'articles sans prix (comPrecosSemFonte),
  // puis celle des introductions sourcées (DATA_FONTES_BLOG). Jamais une date unique pour tout le blog.
  const blog = [url('/pt/blog/', maisRecente([comPrecosSemFonte('/pt/blog/', DATAS_PT.blog), DATA_FONTES_BLOG])), ...BLOG_ARTICLES.map(article => url(`/pt/blog/${article.slug}/`, article.dateModified ?? article.datePublished))]

  const paginas = PAGINAS_ESTATICAS_PT.map(path => url(path, comPrecosSemFonte(path, comAuditoriaSeo(path, dataPaginaEstatica(path)))))

  return { servicos, hubs, cidades, blog, paginas }
}

/** Toutes les URL PT indexables (union des fichiers). */
export function getAllPtSitemapUrls(baseUrl: string): SitemapUrl[] {
  const groupes = sitemapsPt(baseUrl)
  return (Object.keys(FICHIERS_SITEMAP_PT) as GroupeSitemapPt[]).flatMap(groupe => groupes[groupe])
}

/** URL absolues des fichiers PT, pour les index. */
export function urlsFichiersSitemapPt(baseUrl: string): string[] {
  return (Object.keys(FICHIERS_SITEMAP_PT) as GroupeSitemapPt[]).map(groupe => `${baseUrl}${FICHIERS_SITEMAP_PT[groupe]}`)
}
