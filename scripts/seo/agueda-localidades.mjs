#!/usr/bin/env node
// Base géographique du concelho d'Águeda (demande du propriétaire du 06/12/2026) : fusionne les instantanés de
// docs/seo/agueda-localidades/fontes/ en un seul fichier, data/seo/agueda-localidades.json.
//
// Sources, par ordre de confiance pour le rattachement à une freguesia :
//   camara     pages des freguesias du site de la Câmara Municipal (rubrique « Lugares ») : liste officielle des lugares ;
//   ctt        désignations postales des CTT (premier et dernier code) : le bloc du premier code indique la freguesia
//              historique dans les zones rurales ;
//   osm        OpenStreetMap : coordonnées et freguesia actuelle (polygones CAOP importés dans OSM, 15 freguesias depuis
//              la Lei n.º 25-A/2025) ;
//   wikipedia  section « Lugares » des articles de freguesia ;
//   pedido     liste du propriétaire (cahier du 06/12/2026) : jamais comptée comme confirmation indépendante.
// Une localité est « verified » quand au moins deux familles de sources indépendantes la placent dans la même freguesia
// et qu'aucune ne la place ailleurs. Câmara et Wikipédia forment une seule famille : les sections « Lugares » de la
// Wikipédia reprennent souvent la liste de la Câmara (mêmes noms, dans le même ordre, pour la plupart des freguesias). Les CTT
// comptent par le bloc de leur code (bloc déduit de l'ensemble des désignations rurales, donc preuve de voisinage postal,
// pas rattachement officiel), OSM par le polygone de la freguesia actuelle. Les homonymes de freguesias différentes restent des localités distinctes ; un lieu à
// cheval sur deux freguesias (même désignation postale, même lieu cité par les deux) reste une seule localité avec
// `other_historical_parishes`.
//
// Usage : node scripts/seo/agueda-localidades.mjs [--verifier]
//   --verifier : n'écrit rien, échoue si le fichier versionné diffère de ce que les sources produisent.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const FONTES = path.join(RAIZ, 'docs/seo/agueda-localidades/fontes')
const SAIDA = path.join(RAIZ, 'data/seo/agueda-localidades.json')
const ler = (nome) => JSON.parse(fs.readFileSync(path.join(FONTES, nome), 'utf8'))

const camara = ler('camara-municipal-lugares.json')
const ctt = ler('ctt-designacoes-postais.json')
const osm = ler('osm-lugares.json')
const wikipedia = ler('wikipedia-lugares.json')
const pedido = ler('pedido-2026-12-06.json')

// ── Freguesias ──────────────────────────────────────────────────────────────
const HISTORICAS = [
  'Agadão', 'Aguada de Baixo', 'Aguada de Cima', 'Águeda', 'Barrô', 'Belazaima do Chão', 'Borralha', 'Castanheira do Vouga',
  'Espinhel', 'Fermentelos', 'Lamas do Vouga', 'Macieira de Alcoba', 'Macinhata do Vouga', 'Óis da Ribeira', 'Préstimo',
  'Recardães', 'Segadães', 'Travassô', 'Trofa', 'Valongo do Vouga',
]
// Uniões en vigueur après la Lei n.º 25-A/2025 (les trois autres uniões de 2013 ont été séparées).
const UNIOES = {
  'Recardães e Espinhel': ['Recardães', 'Espinhel'],
  'Trofa, Segadães e Lamas do Vouga': ['Trofa', 'Segadães', 'Lamas do Vouga'],
  'Travassô e Óis da Ribeira': ['Travassô', 'Óis da Ribeira'],
  'Préstimo e Macieira de Alcoba': ['Préstimo', 'Macieira de Alcoba'],
}
const atualDe = (h) => Object.entries(UNIOES).find(([, c]) => c.includes(h))?.[0] ?? h
const ATUAIS = [...new Set(HISTORICAS.map(atualDe))]
const NOMES_OFICIAIS_UNIOES = Object.fromEntries(Object.keys(UNIOES).map((u) => [u, `União das Freguesias de ${u}`]))

// ── Noms ────────────────────────────────────────────────────────────────────
const semAcentos = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const slugify = (s) => semAcentos(s).toLowerCase().replace(/['´’`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
// Variantes d'écriture d'un même lieu entre les sources (clé normalisée → clé retenue).
const ALIAS = {
  'cabeca cao': 'cabeco cao', 'vale sobreirinho': 'vale sobreirinhos', chousinha: 'chouzinha', 'quinta serrascosa': 'serrascosa',
  'mesa vouga': 'mesa', moutedo: 'moitedo', lanheses: 'lanhezes', insua: 'insuas', corsa: 'corca', agualdalte: 'aguadalte',
  'povoa laceira': 'povoa laceiras', povinho: 'povinha', barrosinhas: 'barrosinha', lavagadas: 'santa rita', luvegadas: 'santa rita',
  'luvegadas santa rita': 'santa rita', lamas: 'lamas vouga', valongo: 'valongo vouga', 'bairro agueiro': 'agueiro',
}
// Un nom générique d'une source qui couvre plusieurs localités des autres (la source est rattachée à chacune).
const GRUPOS = { crasto: ['crasto alem', 'crasto sao jorge'], jafafe: ['jafafe baixo', 'jafafe cima'], serem: ['serem baixo', 'serem cima'] }
function chave(nome) {
  let s = semAcentos(nome).toLowerCase().replace(/\((parte|cidade)\)/g, ' ').replace(/[()]/g, ' ').replace(/['´’`-]/g, ' ').replace(/\bs\.\s*/g, 'sao ')
  s = s.split(/\s+/).filter((w) => w && !['de', 'do', 'da', 'dos', 'das', 'd', 'e'].includes(w)).join(' ')
  return ALIAS[s] ?? s
}

// Lieux cités dans deux freguesias pour un même lieu (preuve notée) : une seule localité.
const PARTILHADOS = {
  'povoa sao domingos': { principal: 'Aguada de Cima', outras: ['Belazaima do Chão'], prova: 'listé par les pages de la Câmara des deux freguesias ; une seule désignation CTT, de 3750-060 à 3750-365' },
  'povoa vale trigo': { principal: 'Aguada de Cima', outras: ['Belazaima do Chão'], prova: 'listé par les pages de la Câmara des deux freguesias ; une seule désignation CTT, de 3750-061 à 3750-364' },
  corca: { principal: 'Belazaima do Chão', outras: ['Aguada de Cima'], prova: 'listé par les pages de la Câmara des deux freguesias ; CTT 3750-365 (bloc de Belazaima) ; nœud OSM côté Aguada de Cima' },
  'vale grou': { principal: 'Aguada de Cima', outras: ['Aguada de Baixo'], prova: 'listé par les pages de la Câmara des deux freguesias ; CTT 3750-064 (bloc d’Aguada de Cima)' },
  'carvalhal portela': { principal: 'Valongo do Vouga', outras: ['Macinhata do Vouga'], prova: 'Câmara : Valongo do Vouga, et « (parte) » à Macinhata do Vouga ; OSM à Valongo ; CTT 3750-583 à 3750-597' },
  sardao: { principal: 'Águeda', outras: ['Recardães'], prova: 'Câmara : Águeda, et « parte do Sardão » à Recardães ; CTT 3750-318 à 3750-871' },
  randam: { principal: 'Recardães', outras: ['Águeda'], prova: 'Câmara : Recardães ; Wikipédia : Águeda ; une désignation CTT sur les deux blocs (3750-331 à 3750-725)' },
  paredes: { principal: 'Águeda', outras: ['Recardães'], prova: 'Câmara : Águeda ; une désignation CTT sur les deux blocs (3750-314 à 3750-712)' },
  vascos: { principal: 'Espinhel', outras: ['Recardães'], prova: 'Câmara : Espinhel ; une désignation CTT sur les deux blocs (3750-407 à 3750-713)' },
  pedacaes: { principal: 'Lamas do Vouga', outras: ['Trofa'], prova: 'Câmara : Lamas do Vouga ; une désignation CTT sur les deux blocs (3750-552 à 3750-774)' },
  junqueiro: { principal: 'Préstimo', outras: ['Valongo do Vouga'], prova: 'Câmara : Préstimo ; une désignation CTT sur les deux blocs (3750-676 à 3750-875) ; nœud OSM à Valongo do Vouga' },
  casarao: { principal: 'Borralha', outras: ['Aguada de Cima'], prova: 'listé par les pages de la Câmara des deux freguesias ; le Parque Empresarial do Casarão touche les deux (OSM)' },
  'raso paredes': { principal: 'Recardães', outras: ['Águeda'], prova: 'un nœud OSM dans chaque freguesia ; CTT 3750-170 (codes de la ville)' },
}

// ── Blocs de codes postaux CTT 3750-xxx par freguesia historique (déduits des désignations rurales) ──
const BLOCOS = [
  [1, 29, 'Agadão'], [30, 39, 'Aguada de Baixo'], [40, 79, 'Aguada de Cima'], [300, 339, 'Águeda'], [350, 359, 'Barrô'],
  [360, 369, 'Belazaima do Chão'], [370, 389, 'Castanheira do Vouga'], [400, 409, 'Espinhel'], [420, 499, 'Fermentelos'],
  [550, 559, 'Lamas do Vouga'], [560, 569, 'Macieira de Alcoba'], [580, 609, 'Macinhata do Vouga'], [650, 659, 'Óis da Ribeira'],
  [670, 709, 'Préstimo'], [710, 729, 'Recardães'], [740, 749, 'Segadães'], [750, 759, 'Travassô'], [770, 799, 'Trofa'],
  [800, 849, 'Valongo do Vouga'], [850, 859, 'Borralha'],
]
function blocoDe(cp) {
  const m = /^3750-(\d{3})$/.exec(cp)
  if (!m) return null
  const n = Number(m[1])
  return BLOCOS.find(([a, b]) => n >= a && n <= b)?.[2] ?? null
}

// ── Construction ────────────────────────────────────────────────────────────
const TIPO_OSM = { city: 'city', town: 'town', village: 'village', hamlet: 'hamlet', locality: 'locality', suburb: 'suburb', quarter: 'quarter', neighbourhood: 'neighbourhood', industrial: 'industrial' }
const registos = [] // { key, hist, outras, nomes:{fonte:nome}, fontes:Set, conflitos (forts), notas (faibles) }
const avisos = []
// Uniões de 2013 à 2025 (séparées par la Lei n.º 25-A/2025) : une source qui place un lieu dans l'autre freguesia de
// l'ancienne união se trompe probablement de rattachement plutôt que de lieu.
const UNIOES_2013 = [['Águeda', 'Borralha'], ['Barrô', 'Aguada de Baixo'], ['Belazaima do Chão', 'Castanheira do Vouga', 'Agadão']]
const mesmaUniao2013 = (a, b) => UNIOES_2013.some((u) => u.includes(a) && u.includes(b))

function criar(key, hist, nome, fonte) {
  const p = PARTILHADOS[key]
  const r = { key, hist: p ? p.principal : hist, outras: p ? p.outras : [], nomes: {}, fontes: new Set(), apoio: new Map(), conflitos: [], notas: [], prova: p?.prova }
  registos.push(r)
  juntar(r, fonte, nome, hist)
  return r
}
function juntar(r, fonte, nome, hist) {
  r.nomes[fonte] = r.nomes[fonte] ?? nome
  r.fontes.add(fonte)
  if (hist) r.apoio.set(fonte, hist)
}
const procurar = (key, histPossiveis) => registos.filter((r) => r.key === key && histPossiveis.some((h) => h === r.hist || r.outras.includes(h)))

// 1. Câmara : une localité par (lugar, freguesia), sauf lieux partagés.
for (const [hist, f] of Object.entries(camara.freguesias)) {
  for (const nome of f.lugares) {
    const key = chave(nome)
    if (GRUPOS[key]) { for (const k of GRUPOS[key]) { const alvo = procurar(k, [hist])[0] ?? criar(k, hist, null, 'camara'); juntar(alvo, 'camara', alvo.nomes.camara ?? null, hist) } continue }
    const existente = procurar(key, [hist])[0] ?? (PARTILHADOS[key] ? registos.find((r) => r.key === key) : undefined)
    if (existente) juntar(existente, 'camara', nome, hist)
    else criar(key, hist, nome, 'camara')
  }
}
// 2. Wikipédia. Les lieux marqués « (lugar extinto) » ne sont pas des localités actuelles : écartés, listés.
const extintos = []
for (const [hist, f] of Object.entries(wikipedia.freguesias)) {
  for (const nome of f.lugares) {
    if (/\(lugar extinto\)/i.test(nome)) { extintos.push(`${nome.replace(/\s*\(lugar extinto\)/i, '')} (${hist})`); continue }
    const key = chave(nome)
    if (GRUPOS[key]) continue
    const r = procurar(key, [hist])[0]
    if (r) { juntar(r, 'wikipedia', nome, hist); continue }
    const outro = registos.find((x) => x.key === key)
    if (!outro) { criar(key, hist, nome, 'wikipedia'); continue }
    if (mesmaUniao2013(hist, outro.hist)) {
      // Même union de 2013 à 2025 : rattachement de l'époque, pas un autre lieu.
      outro.notas.push(`Wikipédia le range à ${hist} (même union de freguesias de 2013 à 2025)`)
      avisos.push(`Wikipédia place « ${nome} » à ${hist}, la Câmara à ${outro.hist} (même union 2013-2025 : note)`)
    } else {
      // Autre freguesia : homonyme possible, gardé à part et à vérifier.
      const n = criar(key, hist, nome, 'wikipedia')
      n.conflitos.push(`seulement Wikipédia ; homonyme possible de ${nomePreferido(outro)} (${outro.hist})`)
      avisos.push(`Wikipédia place « ${nome} » à ${hist}, la Câmara à ${outro.hist} : localité distincte, à vérifier`)
    }
  }
}
// 3. CTT : le bloc du premier code départage les homonymes.
for (const d of ctt.designacoes) {
  const key = chave(d.nome)
  if (/^zona industrial/i.test(d.nome)) continue // traitées avec les zones d'activités
  const blocoMin = blocoDe(d.cpMin)
  const blocoMax = blocoDe(d.cpMax)
  const candidatos = registos.filter((r) => r.key === key)
  const noBloco = (c) => c.hist === blocoMin || c.outras.includes(blocoMin)
  // Un seul candidat sans désignation postale : c'est lui, même si le bloc diffère (les codes postaux ne suivent pas
  // toujours les limites de freguesia). Un candidat qui a déjà sa désignation : la seconde est un homonyme.
  let r = candidatos.find(noBloco) ?? (candidatos.length === 1 && !candidatos[0].fontes.has('ctt') ? candidatos[0] : undefined)
  if (!r && candidatos.length > 1) avisos.push(`CTT « ${d.nome} » ${d.cpMin} : homonymes sans bloc correspondant`)
  if (!r) r = criar(key, blocoMin, d.nome, 'ctt')
  else juntar(r, 'ctt', d.nome, blocoMin)
  r.cp = [d.cpMin, d.cpMax]
  const blocos = [...new Set([blocoMin, blocoMax].filter(Boolean))]
  if (blocos.length && !blocos.some((b) => b === r.hist || r.outras.includes(b))) {
    const texto = `codes postaux ${d.cpMin}${d.cpMax !== d.cpMin ? ' à ' + d.cpMax : ''} dans le bloc de ${blocos.join(' / ')}`
    // Faible quand une autre source indépendante confirme la freguesia (ou même union actuelle) ; fort sinon.
    const confirmado = ['camara', 'osm', 'wikipedia'].some((f) => r.fontes.has(f))
    if (confirmado || blocos.some((b) => atualDe(b) === atualDe(r.hist))) r.notas.push(`CTT : ${texto}`)
    else r.conflitos.push(`CTT : ${texto}`)
  }
}
// 4. OSM : coordonnées et freguesia actuelle.
const ZONAS = []
for (const l of osm.lugares) {
  if (l.tipo === 'industrial') { ZONAS.push(l); continue }
  const key = chave(l.nome)
  const histPossiveis = l.freguesias.flatMap((a) => UNIOES[a] ?? [a])
  const alvos = GRUPOS[key] ? GRUPOS[key].flatMap((k) => procurar(k, histPossiveis)) : procurar(key, histPossiveis)
  if (alvos.length === 0) {
    const atual = l.freguesias[0]
    const hist = UNIOES[atual] ? null : atual
    const r = criar(key, hist, l.nome, 'osm')
    r.atualOsm = atual
    r.coord = l
    if (!hist) r.conflitos.push(`freguesia historique inconnue (OSM : ${atual})`)
    continue
  }
  for (const r of alvos) {
    juntar(r, 'osm', GRUPOS[key] ? r.nomes.osm ?? null : l.nome, null)
    r.osmAtual = l.freguesias
    if (!r.coord) r.coord = { ...l, aproximada: Boolean(GRUPOS[key]) }
    if (!l.freguesias.includes(atualDe(r.hist)) && !r.outras.some((o) => l.freguesias.includes(atualDe(o)))) r.conflitos.push(`OSM : ${l.freguesias.join(' / ')}`)
  }
}
// 4 bis. Lieux connus du seul OSM dans une union actuelle : freguesia historique déduite du lugar le plus proche dont la
// freguesia historique est établie (à vérifier).
const distanciaKm = (a, b) => {
  const r = Math.PI / 180
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r)
  const y = (b.lat - a.lat) * r
  return Math.sqrt(x * x + y * y) * 6371
}
for (const r of registos.filter((x) => !x.hist && x.atualOsm && UNIOES[x.atualOsm])) {
  const vizinhos = registos.filter((x) => x.hist && x.coord && !x.coord.aproximada && UNIOES[r.atualOsm].includes(x.hist) && x.fontes.has('camara'))
  const maisProximo = vizinhos.map((x) => ({ x, d: distanciaKm(r.coord, x.coord) })).sort((a, b) => a.d - b.d)[0]
  if (!maisProximo) continue
  r.hist = maisProximo.x.hist
  r.conflitos = r.conflitos.filter((c) => !c.startsWith('freguesia historique inconnue'))
  r.conflitos.push(`freguesia historique déduite du lugar le plus proche (${nomePreferido(maisProximo.x)}, à ${maisProximo.d.toFixed(1).replace('.', ',')} km)`)
}

// 4 ter. Siège de freguesia : la page de la Câmara porte son nom (elle ne le répète pas toujours dans « Lugares »).
for (const h of HISTORICAS) {
  const r = registos.find((x) => x.key === chave(h) && x.hist === h)
  if (r && !r.fontes.has('camara')) { juntar(r, 'camara', h, h); r.notas.push('siège de la freguesia : nom de sa page sur le site de la Câmara') }
}

// 5. Liste du propriétaire.
const pedidoAusentes = []
const pedidoDivergentes = []
for (const [setor, nomes] of Object.entries(pedido.freguesias)) {
  for (const nome of nomes) {
    const key = chave(nome)
    const r = setor === 'a rattacher' ? registos.find((x) => x.key === key) : procurar(key, [setor])[0]
    if (r) { juntar(r, 'pedido', nome, null); continue }
    const outro = registos.find((x) => x.key === key)
    if (outro) { juntar(outro, 'pedido', nome, null); pedidoDivergentes.push(`${nome} : la liste dit ${setor}, les sources disent ${outro.hist}`) }
    else { pedidoAusentes.push(`${nome} (${setor})`); const n = criar(key, setor === 'a rattacher' ? null : setor, nome, 'pedido'); n.conflitos.push('seulement dans la liste du propriétaire') }
  }
}

// ── Zones d'activités économiques (OSM + désignations postales « Zona Industrial ») ──
const ZONAS_DEF = [
  { nome: 'Zona Industrial da Giesteira', aliases: ['Espaço de Atividades Económicas da Giesteira'], osm: /Giesteira/, ctt: 'Zona Industrial da Giesteira', hist: 'Águeda' },
  { nome: 'Zona Industrial EN 1 Norte', aliases: ['Espaço de Atividades Económicas EN1 Norte'], osm: /EN1 Norte/, ctt: 'Zona Industrial En 1 Norte', hist: 'Águeda' },
  { nome: 'Zona Industrial EN 1 Sul', aliases: ['Espaço de Atividades Económicas EN1 Sul'], osm: /EN1 Sul/, ctt: 'Zona Industrial En 1 Sul', hist: 'Barrô' },
  {
    nome: 'Parque Empresarial do Casarão', aliases: ['PEC'], osm: /Casarão/, ctt: null, hist: 'Borralha',
    documentos: [
      'https://apambiente.pt/sites/default/files/_SNIAMB_Avaliacao_Gestao_Ambiental/AAE/Declaracoes_ambientais/DA%20AAE433%20PP%20Parque%20Empresarial%20do%20Casar%C3%A3o.pdf',
      'https://www.cm-agueda.pt/cmagueda/uploads/writer_file/document/9101/hasta_publica_programa_procedimento.pdf',
    ],
  },
  { nome: 'Espaço de Atividades Económicas de Fermentelos', aliases: [], osm: /de Fermentelos/, ctt: null, hist: 'Fermentelos' },
  { nome: 'Espaço de Atividades Económicas de Travassô', aliases: [], osm: /de Travassô/, ctt: null, hist: 'Travassô' },
]
const zonas = []
for (const z of ZONAS_DEF) {
  const ways = ZONAS.filter((l) => z.osm.test(l.nome))
  const d = z.ctt ? ctt.designacoes.find((x) => x.nome === z.ctt) : null
  const freguesiasOsm = [...new Set(ways.flatMap((w) => w.freguesias))]
  const fontes = [ways.length ? 'osm' : null, d ? 'ctt' : null, z.documentos ? 'documentos' : null, pedido.zonas_industriais.some((n) => chave(n) === chave(z.nome)) ? 'pedido' : null].filter(Boolean)
  zonas.push({
    nome: z.nome, aliases: z.aliases, hist: z.hist, cp: d ? [d.cpMin, d.cpMax] : null, coord: ways[0] ?? null, documentos: z.documentos,
    outrasAtuais: freguesiasOsm.filter((f) => f !== atualDe(z.hist)), fontes, osmIds: ways.map((w) => w.osm),
  })
}
const zonasSemNome = ZONAS.filter((l) => !ZONAS_DEF.some((z) => z.osm.test(l.nome)))

// ── Sortie ─────────────────────────────────────────────────────────────────
const TIPOS_SEDE = { Águeda: 'city' }
function nomePreferido(r) {
  const n = r.nomes.camara ?? r.nomes.ctt ?? r.nomes.osm ?? r.nomes.wikipedia ?? r.nomes.pedido
  return n.replace(/(^|\s)S\.\s*/g, '$1São ') // « S. Tiago » s'affiche « São Tiago » (l'abréviation reste un alias)
}
const INDEPENDENTES = ['camara', 'ctt', 'osm', 'wikipedia']
// Familles de sources (voir l'en-tête) : Câmara et Wikipédia ne comptent que pour une.
const FAMILIA = { camara: 'listas', wikipedia: 'listas', ctt: 'ctt', osm: 'osm' }
function familiasConcordantes(r) {
  const familias = new Set()
  for (const f of INDEPENDENTES) {
    if (!r.fontes.has(f)) continue
    if (f === 'osm') { if ((r.osmAtual ?? [r.atualOsm]).includes(atualDe(r.hist)) || r.outras.some((o) => (r.osmAtual ?? []).includes(atualDe(o)))) familias.add(FAMILIA[f]) }
    else if (f === 'ctt') { const b = blocoDe(r.cp?.[0] ?? ''); if (b === r.hist || r.outras.includes(b)) familias.add(FAMILIA[f]) }
    else familias.add(FAMILIA[f])
  }
  return familias
}
function verificado(r) {
  if (!r.hist || r.conflitos.length) return false
  return familiasConcordantes(r).size >= 2
}
function motivoAVerificar(r) {
  if (r.conflitos.length) return r.conflitos.join(' ; ')
  const familias = familiasConcordantes(r)
  const presentes = INDEPENDENTES.filter((f) => r.fontes.has(f))
  const partes = [
    r.fontes.has('camara') && r.fontes.has('wikipedia') && familias.size === 1 && familias.has('listas')
      ? 'Câmara et Wikipédia seulement (liste de la Wikipédia probablement reprise de la Câmara)'
      : presentes.length <= 1 ? 'une seule source' : 'une seule source concordante',
  ]
  if (r.fontes.has('ctt') && !familias.has('ctt')) partes.push('code postal hors du bloc de la freguesia (CTT non compté)')
  if (r.fontes.has('osm') && !familias.has('osm')) partes.push('nœud OSM hors de la freguesia (OSM non compté)')
  return partes.join(' ; ')
}
// Ordre du fichier indépendant de la version d'ICU de Node (la CI et ce poste n'ont pas la même) : nom sans accents en
// minuscules, puis points de code.
const semAcentosMin = (s) => semAcentos(s).toLowerCase()
const ordemTexto = (a, b) => {
  const x = semAcentosMin(a), y = semAcentosMin(b)
  if (x !== y) return x < y ? -1 : 1
  if (a === b) return 0
  return a < b ? -1 : 1
}

const COMUM = { municipality: 'Águeda', district: 'Aveiro' }
const localidades = []
const slugs = new Map()
function reservarSlug(base, sufixo) {
  let s = base
  if (slugs.has(s)) s = `${base}-${sufixo}`
  let i = 2
  while (slugs.has(s)) s = `${base}-${sufixo}-${i++}`
  slugs.set(s, true)
  return s
}

// Concelho et freguesias.
const DESAMBIGUACAO_FREGUESIA = { aliases: ['Trofa (Águeda)', 'Trofa de Águeda'], nota: 'Ne pas confondre avec le município da Trofa (distrito do Porto)' }
localidades.push({ ...COMUM, slug: 'concelho-agueda', name: 'Águeda', aliases: ['Agueda', 'Concelho de Águeda', 'Município de Águeda'], type: 'municipality', current_parish: null, historical_parish: null, postal_codes: null, latitude: 40.5747, longitude: -8.4404, source: ['lei-25-a-2025', 'ine'], verified: true, seo_page_url: '/pt/cidade/agueda/' })
for (const a of ATUAIS) {
  const uniao = UNIOES[a]
  localidades.push({
    ...COMUM, slug: reservarSlug(`freguesia-${slugify(a)}`, 'agueda'), name: a,
    aliases: [...(uniao ? [NOMES_OFICIAIS_UNIOES[a]] : []), ...(semAcentos(a) !== a ? [semAcentos(a)] : [])], type: 'parish', current_parish: a, historical_parish: uniao ? null : a,
    ...(uniao ? { former_parishes: uniao } : {}), postal_codes: null, latitude: null, longitude: null,
    source: ['lei-25-a-2025', 'osm'], verified: true, seo_page_url: null,
  })
}
for (const [u, comp] of Object.entries(UNIOES)) {
  for (const h of comp) {
    const desamb = h === 'Trofa' ? DESAMBIGUACAO_FREGUESIA : null
    localidades.push({
      ...COMUM, slug: reservarSlug(`antiga-freguesia-${slugify(h)}`, 'agueda'), name: h,
      aliases: [...new Set([...(desamb?.aliases ?? []), ...(semAcentos(h) !== h ? [semAcentos(h)] : [])])],
      type: 'former_parish', current_parish: u, historical_parish: h, postal_codes: null, latitude: null, longitude: null,
      source: ['lei-25-a-2025', 'camara'], verified: true, ...(desamb ? { note: `${desamb.nota}.` } : {}), seo_page_url: null,
    })
  }
}

// Lugares. Homonymes : le slug nu revient à la localité la mieux établie (vérifiée, puis la plus de sources), les
// autres prennent le nom de leur freguesia historique.
const ordenados = [...registos].sort((a, b) => ordemTexto(a.hist ?? '~', b.hist ?? '~') || ordemTexto(nomePreferido(a), nomePreferido(b)))
const ordemSlug = [...registos].sort((a, b) => Number(verificado(b)) - Number(verificado(a)) || b.fontes.size - a.fontes.size)
// Trofa de Águeda ≠ município da Trofa (distrito do Porto) : slug et alias explicites.
const DESAMBIGUACAO = { trofa: { slug: 'trofa-agueda', aliases: ['Trofa (Águeda)', 'Trofa de Águeda'], nota: 'Ne pas confondre avec le município da Trofa (distrito do Porto)' } }
const slugDe = new Map(ordemSlug.map((r) => [r, DESAMBIGUACAO[r.key] && r.hist === 'Trofa' ? reservarSlug(DESAMBIGUACAO[r.key].slug, 'lugar') : reservarSlug(slugify(nomePreferido(r).replace(/\s*\(parte\)$/, '')), slugify(r.hist ?? r.atualOsm ?? 'agueda'))]))
for (const r of ordenados) {
  const name = nomePreferido(r).replace(/\s*\(parte\)$/, '')
  const aliases = [...new Set(Object.values(r.nomes).filter(Boolean).map((n) => n.replace(/\s*\(parte\)$/, '')))].filter((n) => n !== name)
  if (semAcentos(name) !== name) aliases.push(semAcentos(name))
  const desamb = DESAMBIGUACAO[r.key] && r.hist === 'Trofa' ? DESAMBIGUACAO[r.key] : null
  if (desamb) { aliases.push(...desamb.aliases); r.notas.push(desamb.nota) }
  const tipo = TIPOS_SEDE[name] && r.hist === name ? TIPOS_SEDE[name] : r.coord ? TIPO_OSM[r.coord.tipo] ?? 'place' : /^Bairro /.test(name) ? 'neighbourhood' : 'place'
  const atual = r.hist ? atualDe(r.hist) : r.atualOsm ?? null
  const v = verificado(r)
  localidades.push({
    ...COMUM,
    slug: slugDe.get(r),
    name,
    aliases: [...new Set(aliases)].filter((a) => a !== name),
    type: tipo,
    type_source: r.coord ? 'osm' : 'default',
    current_parish: atual,
    historical_parish: r.hist ?? null,
    ...(r.outras.length ? { other_historical_parishes: r.outras, other_current_parishes: [...new Set(r.outras.map(atualDe))].filter((x) => x !== atual) } : {}),
    postal_codes: r.cp ? [...new Set(r.cp)] : null,
    latitude: r.coord?.lat ?? null,
    longitude: r.coord?.lon ?? null,
    ...(r.coord?.aproximada ? { coordinates_note: `nœud OSM « ${r.coord.nome} », commun à plusieurs lugares` } : {}),
    source: INDEPENDENTES.concat('pedido').filter((f) => r.fontes.has(f)),
    verified: v,
    ...(!v ? { to_verify: motivoAVerificar(r) } : {}),
    ...(r.prova || r.notas.length ? { note: [r.prova ? `Lieu à cheval : ${r.prova}` : null, ...r.notas].filter(Boolean).join(' ; ') + '.' } : {}),
    seo_page_url: null,
  })
}
// Zones d'activités.
for (const z of zonas) {
  localidades.push({
    ...COMUM, slug: reservarSlug(slugify(z.nome), 'agueda'), name: z.nome, aliases: z.aliases, type: 'industrial_area', type_source: 'osm',
    current_parish: atualDe(z.hist), historical_parish: z.hist, ...(z.outrasAtuais.length ? { other_current_parishes: z.outrasAtuais } : {}),
    postal_codes: z.cp ? [...new Set(z.cp)] : null, latitude: z.coord?.lat ?? null, longitude: z.coord?.lon ?? null,
    source: z.fontes, ...(z.documentos ? { references: z.documentos } : {}),
    verified: z.fontes.filter((f) => f !== 'pedido').length >= 2, ...(z.fontes.filter((f) => f !== 'pedido').length < 2 ? { to_verify: 'une seule source (OSM)' } : {}),
    ...(z.outrasAtuais.length ? { note: `Le polygone OSM touche aussi ${z.outrasAtuais.join(', ')} ; freguesia principale retenue : ${atualDe(z.hist)}.` } : {}),
    seo_page_url: null,
  })
}

const documento = {
  $comment: 'Généré par scripts/seo/agueda-localidades.mjs à partir de docs/seo/agueda-localidades/fontes/ (ne pas éditer à la main). Aucune page par localité : les localités servent à vérifier les chantiers réels et le texte des pages du concelho (docs/seo/agueda-localidades/README.md).',
  municipality: 'Águeda',
  municipality_code: '0101',
  district: 'Aveiro',
  country: 'Portugal',
  country_code: 'PT',
  sources: {
    'lei-25-a-2025': 'Lei n.º 25-A/2025 (freguesias en vigueur depuis les autárquicas de 2025)',
    ine: 'INE, Censos 2021',
    camara: `${camara.fonte} (${camara.consultado})`,
    ctt: `${ctt.fonte} (${ctt.consultado})`,
    osm: `${osm.fonte} (${osm.consultado}) ; ${osm.licenca}`,
    wikipedia: `${wikipedia.fonte} (${wikipedia.consultado})`,
    pedido: `${pedido.fonte}`,
    documentos: 'Documents officiels qui nomment une zone d’activités (Agência Portuguesa do Ambiente, Câmara Municipal) : liens dans `references` de la zone (consultés le 06/12/2026)',
  },
  license_note: 'Coordonnées et rattachements OSM : © OpenStreetMap contributors, ODbL 1.0 ; ce fichier, base dérivée, est diffusé sous la même licence.',
  seo_pages: ['/pt/cidade/agueda/', '/pt/servicos/limpeza-de-terrenos-agueda/', '/pt/servicos/terraplanagem-agueda/', '/pt/servicos/poda-arvores-agueda/'],
  localities: localidades,
  excluded: {
    extinct_places: extintos,
    unnamed_or_outside_industrial_areas: zonasSemNome.map((z) => `${z.nome} [${z.freguesias.join(', ')}] ${z.osm}`),
  },
}
const json = JSON.stringify(documento, null, 1) + '\n'

if (process.argv.includes('--verifier')) {
  const atual = fs.existsSync(SAIDA) ? fs.readFileSync(SAIDA, 'utf8').replace(/\r\n/g, '\n') : ''
  if (atual !== json) { console.error('data/seo/agueda-localidades.json ne correspond pas aux sources : relancer node scripts/seo/agueda-localidades.mjs'); process.exit(1) }
  console.log('agueda-localidades.json à jour')
} else {
  fs.writeFileSync(SAIDA, json)
  const lug = localidades.filter((l) => !['municipality', 'parish', 'former_parish'].includes(l.type))
  const porTipo = lug.reduce((acc, l) => ({ ...acc, [l.type]: (acc[l.type] ?? 0) + 1 }), {})
  console.log(`localités : ${localidades.length} (dont ${lug.length} lieux) ; vérifiées ${lug.filter((l) => l.verified).length} ; à vérifier ${lug.filter((l) => !l.verified).length}`)
  console.log('par type :', porTipo)
  console.log('avec code postal :', lug.filter((l) => l.postal_codes).length, '; avec coordonnées :', lug.filter((l) => l.latitude).length)
  console.log('\nAVERTISSEMENTS :\n' + avisos.join('\n'))
  console.log('\nLIEUX DISPARUS (écartés) :\n' + extintos.join('\n'))
  console.log('\nNOTES :\n' + lug.filter((l) => l.note && !l.note.startsWith('Lieu à cheval')).map((l) => `${l.name} (${l.historical_parish}) : ${l.note}`).join('\n'))
  console.log('\nLISTE DU PROPRIÉTAIRE, divergences :\n' + pedidoDivergentes.join('\n'))
  console.log('\nLISTE DU PROPRIÉTAIRE, absents des sources :\n' + pedidoAusentes.join('\n'))
  console.log('\nZONES SANS NOM PROPRE (non reprises) :\n' + zonasSemNome.map((z) => `${z.nome} [${z.freguesias.join(', ')}] ${z.osm}`).join('\n'))
  console.log('\nÀ VÉRIFIER :\n' + lug.filter((l) => !l.verified).map((l) => `${l.name} (${l.historical_parish ?? l.current_parish}) : ${l.to_verify} [${l.source.join(',')}]`).join('\n'))
}
