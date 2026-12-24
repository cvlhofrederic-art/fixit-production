// Titres et descriptions des pages PT (phase 1 du plan SEO PT, point 1.4).
//
// Règles : la marque apparaît une seule fois (ajoutée par le template `%s | VITFIX` de
// app/pt/layout.tsx), le titre fait 35 à 65 caractères marque comprise, la description
// 120 à 155 caractères avec un fait réel de la page (grille : le service rendu et le distrito, qui saute quand il
// prendrait la place du numéro ; pages ville : distrito, nombre de services et contact ; freguesias si la place reste).
// Aucune donnée inventée : seules les données de lib/data/seo-pages-data.ts sont utilisées.

import { CITIES, type CityData, type ServiceData } from '@/lib/data/seo-pages-data'
import { TELEFONE_PT_TEXTE } from './entite-pt'
import { emConcelho, preposicaoEm } from './pt-artigos'

// Articles des concelhos (« no Porto », « na Maia ») : module sans données, importable par un composant client.
export { concelhoComArtigo, concelhoInicioFrase, deConcelho, emConcelho, preposicaoEm, substituirCidade } from './pt-artigos'

export const MARCA = 'VITFIX'
export const SUFIXO_MARCA = ` | ${MARCA}`
export const TITULO_MAX = 65
export const DESCRICAO_MAX = 155

/** Retire une marque déjà présente en fin de titre (« … | VITFIX », « … | VITFIX Portugal »). */
export function semMarca(titulo: string): string {
  return titulo.replace(/\s*[|:·\-–—]\s*VITFIX(\s+Portugal)?\s*$/i, '').trim()
}

/** Coupe une chaîne à `max` caractères sur une limite de mot. */
export function cortar(texto: string, max: number): string {
  if (texto.length <= max) return texto
  const corte = texto.slice(0, max + 1)
  const ultimoEspaco = corte.lastIndexOf(' ')
  return (ultimoEspaco > max * 0.6 ? corte.slice(0, ultimoEspaco) : texto.slice(0, max)).replace(/[\s,;:·\-–]+$/, '')
}

/**
 * Titre sans marque (le template l'ajoute) : `base: qualificativo` si le tout tient en 65
 * caractères marque comprise, sinon `base` seul.
 */
export function titulo(base: string, qualificativo?: string | string[]): string {
  const limpo = semMarca(base)
  // Plusieurs qualificatifs : du plus complet au plus court, le premier qui tient est retenu.
  const candidatos = (Array.isArray(qualificativo) ? qualificativo : [qualificativo]).filter((q): q is string => Boolean(q))
  for (const q of candidatos) {
    const completo = `${limpo}: ${q}`
    if (completo.length + SUFIXO_MARCA.length <= TITULO_MAX) return completo
  }
  return limpo.length + SUFIXO_MARCA.length <= TITULO_MAX ? limpo : cortar(limpo, TITULO_MAX - SUFIXO_MARCA.length)
}

/**
 * Titre d'article de blog : le `metaTitle` rédactionnel sans sa marque si le template tient,
 * sinon le titre visible (h1), sinon le `metaTitle` coupé sans template (`absolute`).
 */
export function tituloBlog(metaTitle: string, tituloVisivel: string): string | { absolute: string } {
  const candidatos = [semMarca(metaTitle), semMarca(tituloVisivel)]
  for (const c of candidatos) {
    if (c.length + SUFIXO_MARCA.length <= TITULO_MAX) return c
  }
  return { absolute: cortar(candidatos[0], TITULO_MAX) }
}

/** Rubrique d'un article en toutes lettres (« canalizacao » → « Canalização ») : index du blog et cartes des pages ville et métier x ville. */
export const categoryLabelPT = (cat: string) => {
  switch (cat) {
    case 'eletricidade': return 'Eletricidade'
    case 'canalizacao': return 'Canalização'
    case 'pintura': return 'Pintura'
    case 'pladur': return 'Pladur'
    case 'obras': return 'Obras'
    case 'isolamento': return 'Isolamento'
    case 'impermeabilizacao': return 'Impermeabilização'
    case 'desentupimento': return 'Desentupimento'
    case 'manutencao': return 'Manutenção'
    default: return cat
  }
}

/**
 * Assemble des parties par priorité décroissante sans dépasser 155 caractères. Une partie
 * donnée sous forme de tableau est une liste de variantes, de la plus longue à la plus
 * courte : la première qui tient est retenue (ex. phrase de contact complète, puis abrégée).
 */
export function descricao(partes: Array<string | string[]>, max = DESCRICAO_MAX): string {
  let resultado = ''
  for (const parte of partes) {
    const variantes = (Array.isArray(parte) ? parte : [parte]).map((v) => v.trim()).filter(Boolean)
    for (const v of variantes) {
      const candidato = resultado ? `${resultado} ${v}` : v
      if (candidato.length <= max) {
        resultado = candidato
        break
      }
    }
    if (!resultado && variantes[0]) resultado = cortar(variantes[0], max)
  }
  return resultado
}

/** « do Porto » (toponyme avec article), « de Braga », « de Aveiro » : le nom officiel est « Distrito do Porto ». */
export function nomeDistrito(distrito: string): string {
  return distrito === 'Porto' ? 'do Porto' : `de ${distrito}`
}

/** « Porto », « Porto e Braga », « Porto, Braga e Aveiro ». */
export function enumerar(nomes: readonly string[]): string {
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : (nomes[0] ?? '')
}

/**
 * Zone d'une page de district, dite en clair : « distrito do Porto », ou « distritos do Porto, Braga e Aveiro » (zone de
 * l'équipe confirmée le 28/10/2026). Les distritos seulement, jamais la liste de leurs concelhos (keyword stuffing).
 */
export function zonaDistritos(distritos: readonly string[]): string {
  if (distritos.length <= 1) return `distrito ${nomeDistrito(distritos[0] ?? '')}`
  const [primeiro, ...resto] = distritos
  return `distritos ${enumerar([nomeDistrito(primeiro), ...resto])}`
}

/** « no distrito do Porto », « nos distritos do Porto, Braga e Aveiro ». */
export const nosDistritos = (distritos: readonly string[]) => `${distritos.length > 1 ? 'nos' : 'no'} ${zonaDistritos(distritos)}`

/** « do distrito do Porto », « dos distritos do Porto, Braga e Aveiro ». */
export const dosDistritos = (distritos: readonly string[]) => `${distritos.length > 1 ? 'dos' : 'do'} ${zonaDistritos(distritos)}`

/**
 * Distritos de la grille PT, dits par leur nom sans la liste de leurs concelhos : la zone de l'équipe (DISTRITOS_EQUIPA de
 * lib/data/pt-servicos-distrito.ts, test). Viana do Castelo depuis le 15/12/2026, quand tout le distrito y est entré et
 * que le concelho de Viana do Castelo a rejoint Ponte de Lima dans la grille ; de 06 au 15/12/2026, Ponte de Lima était
 * nommé seul (« e em Ponte de Lima »). Une ville de CITIES hors de ces distritos serait nommée une à une.
 */
export const DISTRITOS_GRELHA: readonly string[] = ['Porto', 'Braga', 'Aveiro', 'Viana do Castelo']

const cidadesForaDistritos = () => CITIES.filter((c) => !DISTRITOS_GRELHA.includes(c.distrito)).map((c) => c.name)

/**
 * Zone de la grille dite en clair, calculée sur CITIES, à précéder de « em » : « 24 concelhos dos distritos do Porto, Braga,
 * Aveiro e Viana do Castelo » ; forme courte : « 24 concelhos do Porto, Braga, Aveiro e Viana do Castelo » (du 06 au
 * 15/12/2026 : « 22 concelhos dos distritos do Porto, Braga e Aveiro e em Ponte de Lima »). Une ville hors des distritos
 * s'ajouterait en fin (« e em … »).
 */
export function concelhosDaGrelha(forma: 'longa' | 'curta' = 'longa'): string {
  const dentro = CITIES.filter((c) => DISTRITOS_GRELHA.includes(c.distrito)).length
  const fora = cidadesForaDistritos()
  const zona = forma === 'longa' ? dosDistritos(DISTRITOS_GRELHA) : `do ${enumerar(DISTRITOS_GRELHA)}`
  return `${dentro} concelhos ${zona}${fora.length ? ` e em ${enumerar(fora)}` : ''}`
}

/** Zone courte des titres : « Porto, Braga, Aveiro e Viana do Castelo » (distritos, puis villes hors distritos). */
export const zonaGrelhaCurta = (): string => enumerar([...DISTRITOS_GRELHA, ...cidadesForaDistritos()])

/**
 * Titre « <nome><complemento> <cidade> » (complemento : « em », « urgente em », « perto de mim em ») :
 * le nom de la ville n'est jamais coupé. Si l'ensemble dépasse 65 caractères marque comprise, le
 * qualificatif saute, puis le nom du métier perd ses derniers mots (« Estores e Portões Automáticos »
 * → « Estores e Portões »). Sans cette règle, 32 titres finissaient en « em Marco de | VITFIX ».
 */
export function tituloComCidade(nome: string, complemento: string, cidade: string, qualificativo?: string | string[]): string {
  const fim = ` ${complemento} ${cidade}`
  const completo = titulo(`${nome}${fim}`, qualificativo)
  if (completo.includes(fim)) return completo
  const maxNome = TITULO_MAX - SUFIXO_MARCA.length - fim.length
  const curto = cortar(nome, maxNome).replace(/\s+(e|de|do|da|dos|das)$/i, '')
  return `${curto}${fim}`
}

/**
 * Qualificatif court par métier, tiré des libellés existants (metaTitle, metaDesc, heroSubtitle, features de
 * lib/data/seo-pages-data.ts), pour le titre et la description : jamais un mot du nom du métier, au singulier ou au pluriel
 * (« Poda e Abate de Árvores no Porto: remoção de cepos, 24h » et non « …: poda e abate, 24h »). Avant l'audit SEO de décembre
 * 2026, 38 titres répétaient ainsi le métier ; la description avait déjà sa propre table, fondue ici.
 */
export const QUALIFICATIVO_SERVICO: Record<string, string> = {
  eletricista: 'avarias, quadros e tomadas',
  canalizador: 'fugas e entupimentos',
  pintor: 'interior e exterior',
  pladur: 'divisórias e isolamento',
  'obras-remodelacao': 'casas e apartamentos',
  'isolamento-termico': 'sistema ETICS',
  impermeabilizacao: 'telhados, terraços e caves',
  desentupimento: 'canos e esgotos',
  'faz-tudo': 'pequenas reparações',
  serralheiro: 'portas e fechaduras',
  telhador: 'reparação de telhas',
  vidraceiro: 'vidros e janelas',
  azulejador: 'azulejos e ladrilhos',
  pedreiro: 'muros e fachadas',
  'ar-condicionado': 'instalação e manutenção',
  carpinteiro: 'móveis, portas e janelas',
  jardineiro: 'jardins e relva',
  'limpeza-espacos': 'despejo de casas',
  'poda-arvores': 'remoção de cepos',
  'limpeza-condominio': 'partes comuns',
  'estores-portoes': 'reparação e instalação',
}

// Lot 1 SEO PT (14/10/2026) : urgências dans les balises de toutes les spécialités. Service SOS 24 h / 7 j
// confirmé par écrit par le propriétaire le 13/10/2026 ; le 14/10 il a tranché : « tu peux garder le mot clef
// urgências sur toutes les spécialités ». Garde-fou de cohérence (test pt-phase-1-hygiene) : le texte d'urgence
// de chaque métier (urgencyText, lib/data/seo-pages-data.ts) annonce une intervention urgente, immédiate, 24h
// ou le jour même (URGENCIA_NO_TEXTO) ; les huit textes qui décrivaient un service planifié ou « rapide » ont
// été réécrits depuis leur propre liste « quando chamar ». La liste reste explicite : un métier à retirer, c'est
// une ligne ici.
export const URGENCIA_NO_TEXTO = /urg[êe]n|imediat|próprio dia|disponível 24 ?h/i

export const METIERS_URGENCIA = new Set<string>([
  'eletricista', 'canalizador', 'desentupimento', 'serralheiro', 'telhador', 'vidraceiro', 'impermeabilizacao',
  'pedreiro', 'ar-condicionado', 'carpinteiro', 'faz-tudo', 'jardineiro', 'poda-arvores', 'estores-portoes',
  'pintor', 'pladur', 'obras-remodelacao', 'isolamento-termico', 'azulejador', 'limpeza-espacos', 'limpeza-condominio',
])

/** Phrase courte des descriptions (« 24/7 » est la forme courante au Portugal ; « 24h/7 » ne l'est pas). */
export const URGENCIAS_TEXTO = 'Urgências 24/7.'

/**
 * Phrase visible sous le titre (pages métier x ville) et dans l'intro des hubs : le même service, en toutes lettres.
 * « Atendimento » : c'est le contact (téléphone, WhatsApp) qui est assuré 24 h / 7 j, comme le propriétaire l'a
 * confirmé (« je réponds toujours au téléphone ») ; l'intervention suit, selon le métier et l'urgence.
 */
export const URGENCIAS_FRASE = 'Urgências: atendimento 24 horas por dia, 7 dias por semana.'

/**
 * Phrase à ajouter après l'intro visible d'un métier de METIERS_URGENCIA, pour que la page dise en clair ce que
 * le titre (« 24h ») et la description (« Urgências 24/7 ») annoncent. Seulement « Atendimento 7 dias por semana »
 * si l'intro dit déjà « 24 horas » (rien si elle dit aussi « 7 dias ») ;
 * sans « 7 dias por semana » si l'intro le dit déjà ; « Atendimento » seul si l'intro emploie
 * déjà le mot. Au final, chaque page d'un métier d'urgence affiche « 24 horas » et « 7 dias » (test
 * pt-phase-1-hygiene).
 */
export function fraseUrgenciasEncabecado(intro: string, metier: string): string {
  if (!METIERS_URGENCIA.has(metier)) return ''
  const semana = /7 dias|7\/7/i.test(intro)
  if (/24 ?h|24 horas/i.test(intro)) return semana ? '' : ' Atendimento 7 dias por semana.'
  const sujeito = /urg[êe]nci/i.test(intro) ? 'Atendimento' : 'Urgências: atendimento'
  return ` ${sujeito} 24 horas por dia${semana ? '' : ', 7 dias por semana'}.`
}

const urgencias = (metier: string) => (METIERS_URGENCIA.has(metier) ? URGENCIAS_TEXTO : '')

// Phrase de contact, de la plus longue à la plus courte : la première qui tient est retenue. Sans variante
// courte, 52 descriptions perdaient tout appel à l'action. Les métiers d'urgence (tous, depuis le 14/10) ont une
// variante de plus, à numéro seul, parce que « Urgências 24/7. » prend la place du site : le numéro est dans les
// 549 descriptions (513 avant l'audit SEO de décembre 2026), pages ville et hubs compris ; le distrito saute quand il en
// prendrait la place (descricaoServico) ; compte exact dans tests/seo/pt-phase-1-hygiene.
// Un métier retiré de METIERS_URGENCIA retrouverait exactement ses variantes d'avant.
const CONTACTO = [
  `Orçamento grátis pelo site, WhatsApp ou telefone ${TELEFONE_PT_TEXTE}.`,
  'Orçamento grátis pelo site ou WhatsApp.',
  'Orçamento grátis.',
]
const CONTACTO_URGENCIA = [CONTACTO[0], `Orçamento grátis: WhatsApp ou ${TELEFONE_PT_TEXTE}.`, CONTACTO[1], CONTACTO[2]]
const contacto = (metier: string) => (METIERS_URGENCIA.has(metier) ? CONTACTO_URGENCIA : CONTACTO)

/**
 * « Bonfim; Campanhã; Paranhos; Ramalde; Aldoar, Foz do Douro e Nevogilde, entre outras » : les cinq premières freguesias, sous
 * leur nom officiel ou celui de la junta (Vila das Aves). Point-virgule entre elles dès qu'un de ces noms contient une virgule,
 * sinon « Foz do Douro e Nevogilde » passerait pour une freguesia de plus. Valongo n'en a que cinq, sans
 * virgule : toutes sont citées, « …, Campo e Sobrado ».
 */
export function exemplosFreguesias(city: Pick<CityData, 'freguesias'>): string {
  const nomes = city.freguesias.slice(0, 5)
  if (nomes.length === city.freguesias.length) return enumerar(nomes)
  return `${nomes.join(nomes.some((nome) => nome.includes(',')) ? '; ' : ', ')}, entre outras`
}

function freguesiasTexto(city: CityData): string {
  const lista = city.freguesias.slice(0, 3).join(', ')
  return lista ? `Freguesias: ${lista}.` : ''
}

// Faits réels des descriptions de la grille : le service rendu (QUALIFICATIVO_SERVICO) et le distrito
// (lib/data/seo-pages-data.ts) ; trois noms de freguesias seulement si la place reste après la phrase de contact.
// Jamais « N freguesias » : la liste de `city.freguesias` est officielle, mais la phrase promettrait que chacune est
// couverte. Jusqu'à l'audit SEO de décembre 2026, la description donnait la population (« 231 800
// habitantes ») : un chiffre qui n'aide pas la personne qui cherche un profissional, remplacé par ce qu'il fait.

/**
 * Distritos du Nord où « picheleiro » se dit pour canalizador, comme l'écrit la FAQ des pages canalizador (« No Norte de
 * Portugal (e especialmente no Tâmega e Sousa), "picheleiro" é… ») ; l'audit SEO de décembre 2026 relevait que le mot
 * manquait au titre, au H1 et à la description. Ceux des pages canalizador de ces distritos disent les deux mots ; le
 * distrito de Aveiro (région Centro) garde « Canalizador ».
 */
export const DISTRITOS_PICHELEIRO: readonly string[] = ['Porto', 'Braga', 'Viana do Castelo']

/** « Canalizador e picheleiro » dans les distritos de DISTRITOS_PICHELEIRO, sinon le nom du métier. */
export function nomeServicoNaCidade(service: Pick<ServiceData, 'slug' | 'name'>, city: Pick<CityData, 'distrito'>): string {
  return service.slug === 'canalizador' && DISTRITOS_PICHELEIRO.includes(city.distrito) ? `${service.name} e picheleiro` : service.name
}

export function tituloServico(service: ServiceData, city: CityData): string {
  // Lot 1 : « Eletricista em Penafiel: avarias, quadros e tomadas, 24h » pour les métiers d'urgence (requêtes
  // « eletricista 24h », « urgente ») ; si la place manque, « urgências 24h » seul, puis « , 24h » sans qualificatif
  // (« Canalizador e picheleiro em Marco de Canaveses, 24h » : depuis l'audit SEO de décembre 2026, où « picheleiro » faisait
  // perdre « urgências 24h » à cinq titres canalizador), puis le qualificatif seul.
  // Préposition du concelho (« no Porto », « na Maia », « em Penafiel ») et « Canalizador e picheleiro » dans le Nord.
  const q = QUALIFICATIVO_SERVICO[service.slug]
  const comCidade = (qualificativos?: string | string[]) =>
    tituloComCidade(nomeServicoNaCidade(service, city), preposicaoEm(city.name), city.name, qualificativos)
  if (!METIERS_URGENCIA.has(service.slug)) return comCidade(q)
  const com24h = comCidade([q ? `${q}, 24h` : 'urgências 24h', 'urgências 24h'])
  if (com24h.includes('24h')) return com24h
  const so24h = `${comCidade()}, 24h`
  return so24h.length + SUFIXO_MARCA.length <= TITULO_MAX ? so24h : comCidade(q)
}

export function descricaoServico(service: ServiceData, city: CityData): string {
  // « Canalizador e picheleiro no Porto: fugas e entupimentos. », « Pintor em Ovar (distrito de Aveiro): interior e
  // exterior. » : le distrito seulement quand il ne porte pas le nom de la ville, et seulement s'il laisse la place au
  // numéro de téléphone (sans cette règle, dix pages le perdaient : six de Ponte de Lima, au distrito long, et quatre pages
  // estores-portoes de villes au nom long ; audit SEO de décembre 2026).
  const servico = QUALIFICATIVO_SERVICO[service.slug]
  const distritos = city.distrito === city.name ? [''] : [` (distrito ${nomeDistrito(city.distrito)})`, '']
  const opcoes = distritos.map((distrito) =>
    descricao([
      `${nomeServicoNaCidade(service, city)} ${emConcelho(city.name)}${distrito}${servico ? `: ${servico}` : ''}.`,
      urgencias(service.slug),
      contacto(service.slug),
      freguesiasTexto(city),
    ]),
  )
  return opcoes.find((d) => d.includes(TELEFONE_PT_TEXTE)) ?? opcoes[0]
}

// Pages de district (lib/data/pt-servicos-distrito.ts, gel A0 levé le 20/10/2026 pour trois services) : titre
// rédigé, sans « 24h » (service planifié, pas d'urgence), description = résumé des prestations confirmées puis
// la phrase de contact la plus longue qui tient.

export function tituloServicoDistrito(servico: { titulo: string }): string {
  return titulo(servico.titulo)
}

export function descricaoServicoDistrito(servico: { resumo: string }): string {
  return descricao([servico.resumo, [`Orçamento grátis: ${TELEFONE_PT_TEXTE}.`, ...CONTACTO.slice(1)]])
}

/** Page concelho d'un service de district : le nom du concelho n'est jamais coupé, le fait réel est le nombre de chantiers. */
export function tituloConcelhoDistrito(pagina: { servico: { nome: string }; city: { name: string }; chantiers: unknown[] }): string {
  return tituloComCidade(pagina.servico.nome, preposicaoEm(pagina.city.name), pagina.city.name, pagina.chantiers.length > 1 ? 'trabalhos realizados' : undefined)
}

export function descricaoConcelhoDistrito(pagina: { servico: { nome: string }; city: { name: string }; chantiers: unknown[] }): string {
  const n = pagina.chantiers.length
  const trabalhos = n > 1 ? `${n} trabalhos documentados` : 'um trabalho documentado'
  return descricao([
    `${pagina.servico.nome} ${emConcelho(pagina.city.name)}: ${trabalhos} da equipa VITFIX no concelho.`,
    [`Orçamento grátis por WhatsApp ou telefone: ${TELEFONE_PT_TEXTE}.`, `Orçamento grátis: ${TELEFONE_PT_TEXTE}.`, ...CONTACTO.slice(1)],
  ])
}

// Pages d'un service pour un concelho qui forme toute sa zone (lib/data/pt-servicos-concelho.ts, Águeda, demande du
// propriétaire du 21/10/2026) : titre rédigé, sans « 24h » ni « preço » (service planifié, aucun prix publié),
// description = résumé des prestations confirmées puis la phrase de contact la plus longue qui tient. Même règle que les
// pages de district : des alias, pas une copie.
export const tituloServicoConcelho = tituloServicoDistrito
export const descricaoServicoConcelho = descricaoServicoDistrito

// Phase 2 SEO PT : plus de pages urgencia ni perto-de-mim métier x ville (308 vers servicos) ; les
// hubs métier /pt/perto-de-mim/{metier}/ sont les seules pages « perto de mim » restantes.

export function tituloPertoDeMim(nome: string, metier = ''): string {
  // Les 22 premiers concelhos relèvent des distritos do Porto, de Braga et de Aveiro (Aveiro et Águeda sont dans
  // la Região Centro) : pas de « Norte ». Titres indexés : ni Ponte de Lima (06/12/2026) ni le distrito de Viana do Castelo
  // (15/12/2026) n'y entrent, ils dépasseraient 65 caractères ; la description dit la zone complète.
  const zona = 'Porto, Braga e Aveiro'
  if (!METIERS_URGENCIA.has(metier)) return titulo(`${nome} perto de mim`, zona)
  const comZona = titulo(`${nome} perto de mim`, [`${zona}, 24h`, 'urgências 24h', zona])
  // Palier « , 24h » des titres de la grille quand aucun qualificatif avec « 24h » ne tient (il passe avant la zone seule) :
  // « Estores e Portões Automáticos perto de mim, 24h », seul hub sans « 24h » jusqu'aux décisions de l'audit SEO de
  // décembre 2026.
  const so24h = `${semMarca(`${nome} perto de mim`)}, 24h`
  return comZona.includes('24h') || so24h.length + SUFIXO_MARCA.length > TITULO_MAX ? comZona : so24h
}

export function descricaoPertoDeMim(nome: string, metier = ''): string {
  // Zone de la grille, de la plus complète à la plus courte : la première qui laisse la place au numéro de téléphone dans
  // la phrase de contact est retenue (les 21 hubs le portent depuis l'ajout de Ponte de Lima, 06/12/2026) ; sinon la plus
  // complète.
  const opcoes = [
    `${nome} perto de si em ${concelhosDaGrelha()}.`,
    `${nome} perto de si em ${concelhosDaGrelha('curta')}.`,
    `${nome} perto de si: ${zonaGrelhaCurta()}.`,
  ].map((zona) => descricao([zona, urgencias(metier), contacto(metier)]))
  return opcoes.find((d) => d.includes(TELEFONE_PT_TEXTE)) ?? opcoes[0]
}

export function tituloCidade(city: CityData): string {
  return titulo(`Serviços para casa ${emConcelho(city.name)}`, 'eletricista, canalizador, pintor')
}

export function descricaoCidade(city: CityData, numeroServicos: number): string {
  // Depuis l'audit SEO de décembre 2026 : les services et le numéro de téléphone (variantes de contact des métiers d'urgence,
  // comme la grille) au lieu de la population, qui n'aide pas la personne qui cherche un profissional.
  return descricao([
    `Profissionais ${emConcelho(city.name)} (distrito ${nomeDistrito(city.distrito)}): ${numeroServicos} serviços, de eletricista a telhador.`,
    CONTACTO_URGENCIA,
    freguesiasTexto(city),
  ])
}
