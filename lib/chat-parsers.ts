// ══════════════ Chat Parser Utilities ══════════════
// Extracted from components/chat/AiChatBot.tsx

import { montantPositif, prestationNommee, prestationPourMotif } from '@/lib/devis-prerempli'

export interface ClientData {
  id: string
  name: string
  email: string
  phone: string
  address: string
  city: string
  postalCode: string
  siret: string
  source: 'auth' | 'booking_notes'
  bookings?: { id: string; date: string; service: string; status: string }[]
}

export interface ServiceItem {
  id: string
  name: string
  price_ht?: number
  price_ttc?: number
  duration_minutes?: number
  virtual?: boolean
  [key: string]: unknown
}

export type Intent = 'create_rdv' | 'create_devis' | 'create_facture' | 'list_rdv' | 'help' | 'unknown'

/**
 * Langue du message, celle de l'interface. Le français est lu comme avant ; le portugais (Fixy en /pt/, repli sans IA)
 * a ses propres règles et n'est jamais essayé sur un message français.
 */
export type LangueMessage = 'fr' | 'pt'

// ══════════════ DATE / TIME / TEXT PARSERS ══════════════

/**
 * AAAA-MM-JJ d'après la date LOCALE. toISOString passait en UTC : une date explicite (minuit local) tombait la veille
 * en France et au Portugal l'été, comme un message envoyé peu après minuit.
 */
function jourLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function dansNJours(base: Date, n: number): string {
  const d = new Date(base)
  d.setDate(d.getDate() + n)
  return jourLocal(d)
}

/** Prochain jour de la semaine donné (0 = dimanche), jamais le jour même. */
function prochainJour(now: Date, jourSemaine: number): string {
  let diff = jourSemaine - now.getDay()
  if (diff <= 0) diff += 7
  return dansNJours(now, diff)
}

function parseDateFr(lower: string, now: Date): string | null {
  // "aujourd'hui"
  if (lower.includes("aujourd'hui") || lower.includes('ajd') || lower.includes('today')) return jourLocal(now)

  // "après-demain" avant "demain", qu'il contient (avant : « après-demain » donnait demain)
  if (lower.includes('après-demain') || lower.includes('apres-demain') || lower.includes('après demain')) return dansNJours(now, 2)

  // "demain"
  if (lower.includes('demain')) return dansNJours(now, 1)

  // Jours de la semaine
  const jours: Record<string, number> = {
    'lundi': 1, 'mardi': 2, 'mercredi': 3, 'jeudi': 4,
    'vendredi': 5, 'samedi': 6, 'dimanche': 0
  }
  for (const [jour, idx] of Object.entries(jours)) {
    if (lower.includes(jour)) return prochainJour(now, idx)
  }

  // Date explicite: "17 mars", "17/03", "17-03-2025"
  const moisNoms: Record<string, number> = {
    'janvier': 0, 'février': 1, 'fevrier': 1, 'mars': 2, 'avril': 3,
    'mai': 4, 'juin': 5, 'juillet': 6, 'août': 7, 'aout': 7,
    'septembre': 8, 'octobre': 9, 'novembre': 10, 'décembre': 11, 'decembre': 11
  }

  // "17 mars" or "17 mars 2025"
  const dateTextMatch = lower.match(/(\d{1,2})\s+(janvier|f[eé]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[eé]cembre)(?:\s+(\d{4}))?/)
  if (dateTextMatch) {
    const day = parseInt(dateTextMatch[1])
    const monthStr = dateTextMatch[2].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const month = moisNoms[monthStr] ?? moisNoms[Object.keys(moisNoms).find(k => k.startsWith(monthStr.slice(0, 3))) || ''] ?? 0
    const year = dateTextMatch[3] ? parseInt(dateTextMatch[3]) : now.getFullYear()
    const d = new Date(year, month, day)
    if (d < now) d.setFullYear(d.getFullYear() + 1)
    return jourLocal(d)
  }

  // "17/03" or "17/03/2025"
  const dateSlashMatch = lower.match(/(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/)
  if (dateSlashMatch) {
    const day = parseInt(dateSlashMatch[1])
    const month = parseInt(dateSlashMatch[2]) - 1
    let year = dateSlashMatch[3] ? parseInt(dateSlashMatch[3]) : now.getFullYear()
    if (year < 100) year += 2000
    return jourLocal(new Date(year, month, day))
  }

  return null
}

// Jours de la semaine en portugais, mot entier (« segunda » ou « segunda-feira »).
const DIAS_PT: ReadonlyArray<[RegExp, number]> = [
  [/(?:^|[^a-zà-ÿ])segunda(?![a-zà-ÿ])/, 1],
  [/(?:^|[^a-zà-ÿ])ter[çc]a(?![a-zà-ÿ])/, 2],
  [/(?:^|[^a-zà-ÿ])quarta(?![a-zà-ÿ])/, 3],
  [/(?:^|[^a-zà-ÿ])quinta(?![a-zà-ÿ])/, 4],
  [/(?:^|[^a-zà-ÿ])sexta(?![a-zà-ÿ])/, 5],
  [/(?:^|[^a-zà-ÿ])s[áa]bado(?![a-zà-ÿ])/, 6],
  [/(?:^|[^a-zà-ÿ])domingo(?![a-zà-ÿ])/, 0],
]
const MESES_PT: Record<string, number> = {
  janeiro: 0, fevereiro: 1, marco: 2, abril: 3, maio: 4, junho: 5,
  julho: 6, agosto: 7, setembro: 8, outubro: 9, novembro: 10, dezembro: 11,
}

/**
 * Jour donné (mois de 0 à 11). Sans année, une date déjà passée (avant aujourd'hui, pas avant l'heure qu'il est)
 * passe à l'année suivante. Jour ou mois impossible (« 31/13 », « 31/04 ») : pas de date.
 */
function dataPt(dia: number, mes: number, ano: number | null, now: Date): string | null {
  if (mes < 0 || mes > 11 || dia < 1 || dia > 31) return null
  const d = new Date(ano ?? now.getFullYear(), mes, dia)
  if (d.getMonth() !== mes) return null
  if (ano === null && d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setFullYear(d.getFullYear() + 1)
  return jourLocal(d)
}

function parseDatePt(lower: string, now: Date): string | null {
  if (/(?:^|[^a-zà-ÿ])hoje(?![a-zà-ÿ])/.test(lower)) return jourLocal(now)
  // « depois de amanhã » avant « amanhã », qu'il contient.
  if (/depois de amanh[ãa]/.test(lower)) return dansNJours(now, 2)
  if (/(?:^|[^a-zà-ÿ])amanh[ãa](?![a-zà-ÿ])/.test(lower)) return dansNJours(now, 1)
  // Date chiffrée avant les jours de la semaine (« 17/03 às 15h, Quinta do Lago » : c'est le 17/03).
  const numerique = /(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?/.exec(lower)
  if (numerique) {
    let ano = numerique[3] ? Number.parseInt(numerique[3], 10) : null
    if (ano !== null && ano < 100) ano += 2000
    const data = dataPt(Number.parseInt(numerique[1], 10), Number.parseInt(numerique[2], 10) - 1, ano, now)
    if (data) return data
  }
  // « 17 de março », « 17 março 2027 »
  const m = /(\d{1,2})\s+(?:de\s+)?(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+(?:de\s+)?(\d{4}))?/.exec(lower)
  if (m) {
    const data = dataPt(Number.parseInt(m[1], 10), MESES_PT[m[2].replace('ç', 'c')], m[3] ? Number.parseInt(m[3], 10) : null, now)
    if (data) return data
  }
  for (const [motif, idx] of DIAS_PT) {
    if (motif.test(lower)) return prochainJour(now, idx)
  }
  return null
}

export function parseDate(text: string, langue: LangueMessage = 'fr'): string | null {
  const lower = text.toLowerCase()
  const now = new Date()
  if (langue !== 'pt') return parseDateFr(lower, now)
  // La morada est retirée d'abord : « Avenida 25 de Abril », « Rua 5 de Outubro » ne sont pas des dates.
  const morada = moradaPtTrecho(lower)
  return parseDatePt(morada ? `${lower.slice(0, morada.inicio)} ${lower.slice(morada.fim)}` : lower, now)
}

export function parseTime(text: string, langue: LangueMessage = 'fr'): string | null {
  const lower = text.toLowerCase()

  // "17h", "17h30", "17H00", "9h", "9h30"
  const hMatch = lower.match(/(\d{1,2})\s*h\s*(\d{0,2})/)
  if (hMatch) {
    const h = parseInt(hMatch[1])
    const m = hMatch[2] ? parseInt(hMatch[2]) : 0
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
  }

  // "17:30"
  const colonMatch = lower.match(/(\d{1,2}):(\d{2})/)
  if (colonMatch) {
    const h = parseInt(colonMatch[1])
    const m = parseInt(colonMatch[2])
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
  }

  if (langue === 'pt') {
    // meio-dia, de manhã (pas « amanhã »), à tarde, à noite
    if (/meio[\s-]dia/.test(lower)) return '12:00'
    if (/(?:^|[^a-zà-ÿ])manh[ãa](?![a-zà-ÿ])/.test(lower)) return '09:00'
    if (/(?:^|[^a-zà-ÿ])tarde(?![a-zà-ÿ])/.test(lower)) return '14:00'
    if (/(?:^|[^a-zà-ÿ])noite(?![a-zà-ÿ])/.test(lower)) return '18:00'
    return null
  }

  // "midi"
  if (lower.includes('midi')) return '12:00'
  // Approximations
  if (lower.includes('matin')) return '09:00'
  if (lower.includes('après-midi') || lower.includes('aprem')) return '14:00'
  if (lower.includes('soir')) return '18:00'

  return null
}

// Mots qui ne sont pas des noms : français comparés par début de mot (comme avant), portugais par mot entier
// (« Sr. Domingos », « Sra. Quintas » restent des noms).
const EXCLUS_NOM_FR = [
  'intervention', 'devis', 'facture', 'rendez', 'demain', 'mardi', 'mercredi',
  'jeudi', 'vendredi', 'samedi', 'dimanche', 'lundi', 'plomberie', 'electricite',
  'motif', 'prix', 'montant', 'service', 'prestation', 'travaux',
]
const EXCLUS_NOM_PT = new Set([
  'intervenção', 'intervencao', 'orçamento', 'orcamento', 'fatura', 'marcação', 'marcacao', 'hoje', 'amanhã', 'amanha',
  'segunda', 'terça', 'terca', 'quarta', 'quinta', 'sexta', 'sábado', 'sabado', 'domingo', 'motivo', 'serviço',
  'servico', 'preço', 'preco', 'valor', 'obra', 'canalização', 'canalizacao', 'eletricidade', 'para', 'com', 'cliente',
  'na', 'no', 'em', 'às', 'as', 'ao', 'à', 'manhã', 'manha', 'tarde', 'noite', 'meio', 'morada', 'rua', 'avenida',
  'travessa', 'largo', 'praça', 'praca', 'estrada', 'alameda',
])
// Particules des noms portugais (« Maria da Silva ») : gardées au milieu, retirées en fin (« Sr. Silva de manhã »).
const PARTICULES_NOM_PT = new Set(['de', 'do', 'da', 'dos', 'das', 'e'])

const NOMS_FR = [
  /(?:madame|mme\.?|mme)\s+([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
  /(?:monsieur|mr\.?|m\.)\s+([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
  /(?:client[e]?|chez)\s+([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
  // "pour le client X Y Z" — match name after "client"
  /(?:pour\s+le\s+client|pour\s+la\s+cliente)\s+([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
  /(?:pour|avec)\s+([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
]
// Portugais : mots entiers seulement (« sr » n'est pas cherché au milieu d'un mot).
const NOMS_PT = [
  /(?:^|[^a-zà-ÿ])(?:senhora|sra\.?)\s+([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
  /(?:^|[^a-zà-ÿ])(?:senhor|sr\.?)\s+([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
  /(?:^|[^a-zà-ÿ])para\s+[oa]\s+cliente\s+([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
  /(?:^|[^a-zà-ÿ])cliente\s+([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
  /(?:^|[^a-zà-ÿ])(?:para|com)\s+(?:[oa]\s+)?([A-ZÀ-Ü][a-zà-ÿ]+(?:\s+[A-ZÀ-Ü][a-zà-ÿ]+)*)/i,
]

export function parseClientName(text: string, langue: LangueMessage = 'fr'): string | null {
  // FR : "Madame X", "Mme X", "Monsieur X", "M. X", "Mr X", "client X", "chez X", noms en plusieurs mots
  // ("Jean Pierre Martin"). PT : "Sra. X", "Senhora X", "Sr. X", "Senhor X", "para o cliente X", "para X", "com X".
  const pt = langue === 'pt'
  const exclu = (mot: string) => (pt ? EXCLUS_NOM_PT.has(mot.toLowerCase()) : EXCLUS_NOM_FR.some(e => mot.toLowerCase().startsWith(e)))

  for (const pat of pt ? NOMS_PT : NOMS_FR) {
    const match = text.match(pat)
    if (match) {
      let name = match[1].trim()
      // Remove trailing common words that got captured
      const nameWords = name.split(/\s+/)
      const cleanWords: string[] = []
      for (const w of nameWords) {
        if (exclu(w)) break
        cleanWords.push(w)
      }
      while (pt && cleanWords.length > 0 && PARTICULES_NOM_PT.has(cleanWords[cleanWords.length - 1].toLowerCase())) {
        cleanWords.pop()
      }
      name = cleanWords.join(' ')
      if (name && (pt || !EXCLUS_NOM_FR.some(e => name.toLowerCase().startsWith(e)))) {
        return name
      }
    }
  }

  return null
}

// « motivo X » / « serviço X » (portugais) : mots qui suivent, jusqu'à « preço », « para », « cliente », « valor »,
// une virgule ou un mot qui n'est pas fait que de lettres. Découpe mot par mot (pas de regex à retour arrière).
const FIN_MOTIVO_PT = new Set(['preço', 'preco', 'para', 'cliente', 'valor'])
function motivoPt(lower: string): string | null {
  const debut = /(?:^|[^a-zà-ÿ])(?:motivo|servi[çc]o)\s/.exec(lower)
  if (!debut) return null
  const mots: string[] = []
  for (const mot of lower.slice(debut.index + debut[0].length).split(/\s+/)) {
    if (!mot) continue
    const virgule = mot.endsWith(',')
    const propre = virgule ? mot.slice(0, -1) : mot
    if (FIN_MOTIVO_PT.has(propre) || !/^[a-zà-ÿ]+$/.test(propre)) break
    mots.push(propre)
    if (virgule) break
  }
  return mots.length > 0 ? mots.join(' ') : null
}

/**
 * Prestation du catalogue que désigne le message, règle de l'ordre de mission (prestationPourMotif,
 * lib/devis-prerempli.ts) : nom entier d'une prestation dans le message, le plus long s'il y en a plusieurs ; sinon
 * celle qui partage le plus de mots identiques avec le motif (« motif X », « motivo X »), à défaut avec le message.
 * Motif sans prestation : prestation virtuelle à son nom. Avant le 18/12/2026 : la première prestation dont un mot de
 * quatre lettres ou plus figurait dans le message, même au milieu d'un autre mot (« pose » dans « dépose »), ou dont
 * le nom contenait le motif ; une autre prestation était posée, avec son prix.
 */
export function parseServiceMatch(text: string, services: ServiceItem[], langue: LangueMessage = 'fr'): ServiceItem | null {
  const lower = text.toLowerCase()

  // First try to extract service from "motif X" pattern (« motivo X » / « serviço X » en portugais)
  let motifText: string | null
  if (langue === 'pt') {
    motifText = motivoPt(lower)
  } else {
    const motifMatch = lower.match(/motif\s+([a-zà-ÿéèêë\s]+?)(?:\s+prix|\s+pour|\s+client|\s*,|\s*$)/i)
    motifText = motifMatch ? motifMatch[1].trim() : null
  }

  const prestation = prestationNommee(text, services) ?? prestationPourMotif(motifText ?? text, services)
  if (prestation) return prestation

  // If motif was found but no matching service, create a virtual service entry
  if (motifText) {
    return { id: `virtual_${Date.now()}`, name: motifText.charAt(0).toUpperCase() + motifText.slice(1), price_ht: 0, price_ttc: 0, virtual: true }
  }

  return null
}

// Heure écrite (« 14h30 », « 14 h 30 », « 9:15 ») : retirée avant de chercher le montant, sans quoi « 14h30 180 € » se
// lirait 30 180 €. Pas une heure : « 1h 80 € », où le nombre suivi de « € » est le montant, ni « lot 2: 12 500 € ».
const HEURE_ECRITE = /\d{1,2}(?:\s?h\s?|:)\d{2}(?!\d|\s{0,3}(?:€|euro))/gi
// Montant à groupes de milliers séparés par une espace, normale, insécable ou fine (« 1 250 », « 12 500,50 »). Lu en
// entier en début de message, juste après une parenthèse ouvrante, un deux-points, un signe égal, un guillemet ou une
// apostrophe (« (1 250 €) », « total:1 250 € »), après une espace ou une virgule qui ne suit pas un chiffre
// (« Dupont, 1 250 € »), ou après un nombre d'au plus quatre chiffres accolé à une lettre ou à un signe
// (« T3 1 250 € », « 12/11 1 250 € »). Sinon, seul le dernier groupe compte, comme avant le 18/12/2026 : après un
// nombre seul (« 06 12 34 56 78 250 € »), une lettre collée au premier groupe (« T2 180 € ») ou une autre ponctuation
// (« [1 250 €] »). Limite connue, en français : un téléphone collé à un signe (« tel:912 345 678 250€ ») se lit
// 345 678 250 (en portugais, telephoneEnVirgule l'écarte).
const MONTANT_GROUPE = /(?:^|[(:=«"']|\D[\s,]|[^\s\d]\d{1,4}\s)(\d{1,3}(?:[ \u00A0\u202F\u2009]\d{3}){1,2}(?:[.,]\d{1,2})?)\s{0,3}(?:€|euro)/i
// Nombre sans espace (« 150 », « 12,50 », « 12.50 », « 1.250,50 », « 1.250.000 ») suivi de « € » ou d'un mot qui
// commence par « euro » (comme avant : « 12 Europa Park 250 € » donne 12). Il ne commence pas juste après un chiffre,
// une barre ou un tiret, ni après une virgule ou un point qui suivent un chiffre : jamais au milieu d'un nombre. Une
// virgule ou un point collés à un mot passent (« Dupont,250€ », « env.250 € »). Une fourchette sans espace ou un
// montant négatif ne donnent aucun montant (« 200-250 € », « -50 € » ; « 1500 - 2000 € » donne 2000). Dans
// « 1 250 € », il ne voit que 250 : parseAmount préfère alors la lecture groupée.
const MONTANT_SIMPLE = /(?:^|[^\d.,/-]|\D[,.])(\d{1,9}(?:[.,]\d{1,3}){0,3})\s{0,3}(?:€|euro)/i

/**
 * Montant dicté (« 150 € », « 150,50€ », « 1 250 euros », « 1.250,50 € »), lu par montantPositif
 * (lib/devis-prerempli.ts) ; aucun sinon. Le premier du message ; pour un même « € », la lecture à groupes de milliers
 * (« 1 250 € » : 1 250 et non 250). En portugais, un téléphone suivi du montant devient d'abord une virgule
 * (telephoneEnVirgule), puis la morada est retirée : son numéro ne s'ajoute pas au montant
 * (« na Rua das Flores 12 250€ »), et un montant collé qui n'est pas celui du message part avec elle (montantDouteux).
 * Avant le 18/12/2026, le séparateur de milliers coupait le nombre : « 1.250 € » et
 * « 1 250 € » donnaient 250 €.
 */
export function parseAmount(text: string, langue: LangueMessage = 'fr'): number | null {
  const texte = langue === 'pt' ? telephoneEnVirgule(text, langue) : text
  const morada = langue === 'pt' ? moradaPtTrecho(texte) : null
  const sansMorada = morada ? `${texte.slice(0, morada.inicio)} ${texte.slice(morada.fim)}` : texte
  const reste = sansMorada.replaceAll(HEURE_ECRITE, ' ').trim()
  const groupe = MONTANT_GROUPE.exec(reste)
  const simple = MONTANT_SIMPLE.exec(reste)
  const fin = (trouve: RegExpExecArray) => trouve.index + trouve[0].length
  const trouve = groupe && (!simple || fin(groupe) <= fin(simple)) ? groupe : simple
  return trouve ? montantPositif(trouve[1]) || null : null
}

// Morada (portugais) : « na Rua das Flores 12 », « morada Avenida da Boavista 100 ». Mots qui suivent le type de voie,
// jusqu'à « às », « hoje », « amanhã », « para », « Sr. », une heure (« 10h »), un montant (« 250€ », « 1.250 euros »,
// « (250 € », « total:250€ ») ou une virgule. Un jour de la semaine ne coupe qu'après un numéro (« Rua das Flores 12
// sexta ») : « Rua da Quinta » reste entière. Découpe mot par mot (pas de regex à retour arrière) ; la position sert à
// retirer la morada avant de chercher la date et le montant. Avant le 18/12/2026, le montant qui suivait le numéro
// entrait dans la morada ; jusqu'au 23/12/2026, un montant collé à un signe ou à un intitulé y entrait encore, et
// parseAmount n'en lisait aucun.
const FIN_MORADA_PT = new Set([
  'às', 'as', 'hoje', 'amanhã', 'amanha', 'depois', 'para', 'com', 'sr', 'sr.', 'sra', 'sra.', 'senhor', 'senhora', 'cliente',
])
const DIA_SEMANA_PT = /^(?:(?:segunda|ter[çc]a|quarta|quinta|sexta)(?:-feira)?|s[áa]bado|domingo)$/
// Montant qui commence au mot lu : « € », ou un nombre suivi de « € » ou de « euro(s) » (« 250€ », « 1.250 euros ») ;
// « Euro » seul n'en est pas un (« Rua do Euro 2004 »). À groupes de milliers (« 1 250 € »), il est lu après un téléphone
// (telephoneEnVirgule), dès le premier mot de l'adresse française (adresseFr) et, dans la morada, s'il est annoncé
// (avantMontant : « Rua das Flores 12 1 250 € », numéro 12, montant 1 250).
const DEBUT_MONTANT = /^(?:€|\d[\d.,]{0,12}\s{0,3}(?:€|euros?(?![a-zà-ÿ])))/i
const DEBUT_MONTANT_GROUPE = /^\d{1,3}(?:[ \u00A0\u202F\u2009]\d{3}){1,2}(?:[.,]\d{1,2})?\s{0,3}(?:€|euros?(?![a-zà-ÿ]))/i
// Ce qui colle devant un montant dans un mot de la morada : « (250 € », « total:250€ », « 12(250 € ». parseAmount ne lit
// aucun montant après un tiret ou une barre collés, ni derrière « € » : le mot reste dans la morada, comme avant
// (« 4700-123 € 250 », « 200-250 € » ; ILLISIBLE : « -250 € », « (€250) »).
const COLLE_AU_MONTANT = /^(\S*?[^\s\d/-])\d[\d.,]{0,12}\s{0,3}(?:€|euros?(?![a-zà-ÿ]))/i
const ILLISIBLE = /^(?:[^\s\d€]+€|[^\s\d€]*[/-]\d)/
// Un montant n'importe où dans un texte (« 480 € », « €480 »).
const UN_MONTANT = /\d[.,]*\s{0,3}(?:€|euros?(?![a-zà-ÿ]))|€\s?\d/i
// Intitulés d'un montant en portugais, et mots qui les introduisent (« no valor de 1 250 € », « por cerca de 250 € »),
// comparés comme INTITULES_MONTANT_FR. Devant le montant, ils ne restent pas au bout de la morada, sauf quand ils
// finissent le nom de la rue, après « do » ou « da » (« Rua do Valor », « Rua da Cerca »).
const INTITULES_MONTANT_PT = new Set([
  '', 'preço', 'preco', 'valor', 'montante', 'total', 'custo', 'aprox', 'aproximadamente', 'cerca', 'de', 'por', 'pelo',
  'ao', 'no', 'num',
])
// Ceux qui introduisent un intitulé (« no valor de », « pelo preço de »), jamais le montant lui-même : juste devant un
// nombre, c'est un numéro de porte (« no 2 350 € » : 350 € ; « do 12 ao 14 250 € » : 250 €).
const SANS_ANNONCE_PT = new Set(['no', 'num', 'ao', 'pelo'])
// Numéro séparé du montant par une ponctuation ou un tiret au plus (« 12: 1 250 € », « 12 - 1 250 € »). Ni un étage
// (« 2º 45 250 € »), ni « / », qui sépare deux numéros de porte (« 12 / 14 250 € »). Limite connue : « 12 - 14 250 € »
// se lit 14 250 €.
const NUMERO_DEVANT = /\d[.:;)]?(?: [(:=~≈|–—-]{1,3})?$/
// Téléphone portugais, portable (91, 92, 93, 96) ou fixe (21 à 29) : neuf chiffres d'un bloc ou groupés comme d'usage
// (« 912345678 », « 912 345 678 », « 912 34 56 78 », « 91 234 56 78 », « 22 123 4567 »), non suivis de « € » ni de
// décimales (« 925 000 000 € » et « 925 133 247,25 € » restent des montants). Téléphone français : « 06 12 34 56 78 »,
// « 0612345678 », « +33 6 12 34 56 78 ».
const TELEPHONE = {
  pt: /(?:^|\D|\+351)((?:9[1236]|2[1-9])(?:\s?\d){7})(?!\d|[.,]\d|\s{0,3}(?:€|euro))/gi,
  fr: /(?:^|\D)((?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4})(?!\d)/g,
}
const GROUPEMENTS_TELEFONE_PT = new Set(['9', '3 3 3', '3 2 2 2', '2 3 2 2', '2 3 4'])
// Indicatif et étiquette juste devant le numéro (« tel. », « +351 ») : ils partent avec lui, et ce qui les sépare de
// l'adresse aussi (SEPARATEURS).
const INDICATIF_PT = /\(?\+351\)?\s?$/
const ETIQUETTE_TELEPHONE = /(?:^|[\s,;(/])(?:t[ée]l|tele[fm]|telefone|t[ée]l[ée]phone|telem[óo]vel|tlm|contacto|portable|mobile)[\s.:(-]{0,4}$/i
// Ponctuation qui sépare l'adresse de la suite, retirée de son bout : « 12: 250 € », « 12 - tel. 912 345 678 250 € ». Une
// barre collée à un mot en fait partie (« pintura c/ 250 € »).
const SEPARATEURS = /(?:\s\/|[\s,:;=~≈|([«–—-]){1,5}$/
// Un NIF, neuf chiffres aussi, garde les siens.
const AVANT_NIF = /(?:nif|contribuinte)\D{0,5}$/i
/**
 * Un téléphone suivi d'un montant, au besoin après un intitulé (montantSuit), devient une virgule, qui clôt l'adresse :
 * sans elle, l'adresse se couperait dans le téléphone et, en portugais, ses derniers chiffres entreraient dans le montant
 * (« na Rua das Flores 12 912 345 678 250 € » se lirait 345 678 250 €). Sinon le texte ne change pas, ni quand deux
 * téléphones possibles, tous deux suivis d'un montant, se chevauchent : le numéro de porte et le début du téléphone
 * peuvent en former un second (« 250 912 345 », suivi de « 678 250 € », dans « Rua das Flores 250 912 345 678 250 € »),
 * et rien ne dit lequel est le bon. Limite : la lecture reste alors celle qu'on aurait sans ce traitement, parfois fausse
 * (« na Rua das Flores 250 912 345 678 250 € » se lit 345 678 250 €).
 */
function telephoneEnVirgule(texte: string, langue: LangueMessage): string {
  const fenetres: { debut: number; fin: number; ambigue: boolean }[] = []
  const recherche = new RegExp(TELEPHONE[langue])
  for (let m = recherche.exec(texte); m; m = recherche.exec(texte)) {
    const numero = m[1]
    const fin = m.index + m[0].length
    const debut = fin - numero.length
    // Reprise au deuxième chiffre du numéro : une fenêtre peut commencer dans la précédente.
    recherche.lastIndex = debut + 1
    const groupement = numero.split(/\s/).map((groupe) => groupe.length).join(' ')
    if (langue === 'pt' && !GROUPEMENTS_TELEFONE_PT.has(groupement)) continue
    if (!montantSuit(texte, fin, langue)) continue
    const precedente = fenetres.at(-1)
    const chevauche = precedente !== undefined && precedente.fin > debut
    if (chevauche) precedente.ambigue = true
    fenetres.push({ debut, fin, ambigue: chevauche })
  }
  let sortie = ''
  let curseur = 0
  for (const { debut, fin } of fenetres.filter((f) => !f.ambigue)) {
    const avant = texte.slice(curseur, debut)
    const adresse = avant.replace(INDICATIF_PT, '').replace(ETIQUETTE_TELEPHONE, '').replace(SEPARATEURS, '')
    // Espace avant la virgule : collée à un code postal suivi de « €250 », elle en ferait un montant (« 75011, € »).
    sortie += `${AVANT_NIF.test(avant) ? texte.slice(curseur, fin) : adresse} , `
    curseur = fin
  }
  return sortie + texte.slice(curseur)
}

/** Mots de la morada, sans les intitulés ni la ponctuation du bout, qui annoncent le montant. */
function sansIntitules(mots: string[]): string[] {
  let n = mots.length
  while (n > 1 && INTITULES_MONTANT_PT.has(noyauMot(mots[n - 1])) && !/^d[ao]s?$/i.test(mots[n - 2])) n--
  return mots.slice(0, n)
}

/**
 * Rien ne dit que le montant collé au début de `reste` est celui du message. Un autre le précède (`mots`) ou le suit
 * (« (50€ de sinal) total 300 € », « desconto:20€ total 230 € ») ; c'est un prix unitaire (« (12€/m2) », « 2x50€ ») ou un
 * téléphone (« :912345678 € 250 ») ; son « € » est celui du nombre suivant (« (12 €250) ») ; aucun intitulé ne l'annonce,
 * et une lettre le touche (« nº12.250€ », « 40m2250€ ») ou un nombre le suit (« lote:3 € 250 », « pintura:250 € 17/03 ») ;
 * parseAmount ne le lit pas (ILLISIBLE). « total: » suffit à dire que c'est lui (« total:250 € sinal 50 € »). Limite
 * connue : « (250 € + IVA 57,50 €) » se lit 57,50 €, comme avant le 23/12/2026.
 */
function montantDouteux(reste: string, mots: string[]): boolean {
  if (DEBUT_MONTANT.test(reste)) return false
  if (ILLISIBLE.test(reste)) return true
  const colle = COLLE_AU_MONTANT.exec(reste)
  if (!colle) return false
  const intitule = noyauMot(colle[1])
  if (intitule === 'total') return false
  const suite = reste.slice(colle[0].length)
  if (/^(?:\d|\s?[/x×*])/i.test(suite) || /[×*]$/.test(colle[1]) || /\d{9}/.test(colle[0])) return true
  const annonce = INTITULES_MONTANT_PT.has(intitule) && !SANS_ANNONCE_PT.has(intitule)
  if (!annonce && (/[a-zà-ÿªº]$/i.test(colle[1]) || /^\s\d/.test(suite))) return true
  return UN_MONTANT.test(suite) || UN_MONTANT.test([...mots, colle[1]].join(' '))
}

/**
 * Ce qui colle devant le montant que porte le mot lu en i, vide s'il commence par lui ; null si le mot n'en porte pas.
 * Un montant à groupes de milliers doit être annoncé : par l'intitulé le plus proche, à défaut par un signe collé ou par
 * le numéro de la morada. Sinon, son premier groupe est un numéro (« Rua das Flores 1 250 € », « bloco 2 350 € »).
 */
function avantMontant(suite: string, i: number, mots: string[]): string | null {
  const reste = suite.slice(i)
  if (DEBUT_MONTANT.test(reste)) return ''
  if (montantDouteux(reste, mots)) return null
  const colle = COLLE_AU_MONTANT.exec(reste)
  if (colle) return colle[1]
  if (!montantEn(suite, i, INTITULES_MONTANT_PT)) return null
  const signe = AVANT_CHIFFRE.exec(reste)?.[0] ?? ''
  const intitule = [...mots.slice(sansIntitules(mots).length), signe].map(noyauMot).filter(Boolean).at(-1)
  const annonce = intitule ? !SANS_ANNONCE_PT.has(intitule) : signe !== '' || NUMERO_DEVANT.test(mots.join(' '))
  return annonce ? signe : null
}

/** Morada arrêtée au montant que porte le mot lu en i ; null si le mot n'en porte pas. */
function moradaAvantMontant(suite: string, i: number, mots: string[]): string | null {
  const colle = avantMontant(suite, i, mots)
  if (colle === null) return null
  // Un mot de l'adresse collé au montant y reste (« 12(250 € ») ; un signe ou un intitulé, non (« total:250€ »).
  return sansIntitules(colle ? [...mots, colle] : mots).join(' ').replace(SEPARATEURS, '')
}

function moradaPtTrecho(text: string): { valor: string; inicio: number; fim: number } | null {
  const debut = /(?:^|[^A-Za-zÀ-ÿ])(?:na|no|em|morada:?)\s+(?=(?:rua|avenida|av\.|travessa|largo|pra[çc]a|estrada|alameda)\s)/i.exec(text)
  if (!debut) return null
  const inicio = debut.index + debut[0].length
  const suite = text.slice(inicio)
  const mots: string[] = []
  let fim = inicio
  for (const m of suite.matchAll(/\S+/g)) {
    const mot = m[0]
    const i = m.index ?? 0
    const virgule = mot.endsWith(',')
    const propre = virgule ? mot.slice(0, -1) : mot
    const bas = propre.toLowerCase()
    const apresNumero = mots.length > 0 && /\d$/.test(mots[mots.length - 1])
    if (FIN_MORADA_PT.has(bas) || /^\d{1,2}h\d{0,2}$/.test(bas) || (apresNumero && DIA_SEMANA_PT.test(bas))) break
    const valor = moradaAvantMontant(suite, i, mots)
    if (valor !== null) return { valor, inicio, fim: inicio + i }
    mots.push(propre)
    fim = inicio + i + propre.length
    if (virgule) break
  }
  return mots.length > 0 ? { valor: mots.join(' ').trim(), inicio, fim } : null
}

// Adresse (français) : « au 12 rue des Lilas », « chez 4 place Bellecour », « adresse 7 bd Voltaire ». Mots qui suivent,
// à partir du numéro, jusqu'à une virgule ou un mot qui commence par « à », « pour », « le », un jour, « demain » ou
// « aujourd » (comme avant), ou jusqu'à un montant : « 250 € », « (180 euros) », « env.250 € », ou à groupes de
// milliers (« 1 250 € ») dès le premier mot. Les intitulés de INTITULES_MONTANT_FR et la ponctuation seule qui
// précèdent le montant, séparés de lui ou collés (« (env.250 € »), ne restent pas au bout de l'adresse. Un départ
// suivi d'un montant (« un devis à 250 € au 12 rue des Lilas ») laisse chercher le suivant. Lecture mot par mot,
// linéaire. Avant le 19/12/2026, le montant qui suivait l'adresse y entrait (« 12 rue des Lilas 250 € »).
const FIN_ADRESSE_FR = /^(?:à|pour|le|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|aujourd)/i
// Intitulés d'un montant, comparés en minuscules sans la ponctuation qui les entoure (« (prix », « env. ») ; le mot vide
// est la ponctuation seule (« : », « - »).
const INTITULES_MONTANT_FR = new Set([
  '', 'prix', 'montant', 'total', 'de', 'un', "d'un", 'd’un', 'environ', "d'environ", 'd’environ', 'env', 'soit',
  'forfait', 'tarif', 'coût', 'cout', 'ttc', 'ht', 'pour', 'à',
])
// Début du mot jusqu'au premier chiffre ou « € » : ce qui peut coller au montant, devant lui. Il est sauté quand c'est
// un intitulé (INTITULES_MONTANT_FR ou _PT) ou de la ponctuation seule (« (env.250 € », « TTC:250€ », « prix=250€ »,
// « ~250 € », que parseAmount lit 250). Derrière un début non vide, un montant à groupes de milliers n'est cherché
// qu'après un intitulé ou l'un des signes de AVANT_GROUPE (« (1 250 € », « ~1 250 € ») ; après une autre ponctuation,
// c'est un complément d'adresse suivi d'un montant (« apt #3 250 € » : l'adresse garde « #3 », parseAmount lit 250).
// Limite connue : une virgule collée en fait un seul nombre (« apt #3,250 € » : parseAmount lit 3 250 et l'adresse
// s'arrête avant « #3 »).
const AVANT_CHIFFRE = /^[^\d€\s]*/
const AVANT_GROUPE = /[(:=«"'~≈]$/
const LETTRE_OU_CHIFFRE = /[a-zà-ÿ\d]/i

/** Un montant commence à la position i, au besoin après un intitulé ou une ponctuation collés devant lui. */
function montantEn(texte: string, i: number, intitules: ReadonlySet<string>): boolean {
  const debut = texte.slice(i)
  const colle = AVANT_CHIFFRE.exec(debut)?.[0] ?? ''
  const noyau = noyauMot(colle)
  if (!intitules.has(noyau)) return false
  const reste = debut.slice(colle.length)
  const groupe = colle === '' || noyau !== '' || AVANT_GROUPE.test(colle)
  return DEBUT_MONTANT.test(reste) || (groupe && DEBUT_MONTANT_GROUPE.test(reste))
}

/**
 * Un montant suit la position i, séparé d'elle par des intitulés et de la ponctuation au plus. En portugais, où la virgule
 * de telephoneEnVirgule change aussi le montant lu, il ne doit pas être douteux.
 */
function montantSuit(texte: string, i: number, langue: LangueMessage): boolean {
  const intitules = langue === 'pt' ? INTITULES_MONTANT_PT : INTITULES_MONTANT_FR
  for (const m of texte.slice(i).matchAll(/\S+/g)) {
    const position = i + (m.index ?? 0)
    if (montantEn(texte, position, intitules)) return langue === 'fr' || !montantDouteux(texte.slice(position), [texte.slice(0, i)])
    if (!intitules.has(noyauMot(m[0]))) return false
  }
  return false
}

/** Mot en minuscules, sans la ponctuation qui l'entoure (« (prix: » donne « prix », « - » donne le mot vide). */
function noyauMot(mot: string): string {
  let debut = 0
  let fin = mot.length
  while (debut < fin && !LETTRE_OU_CHIFFRE.test(mot[debut])) debut++
  while (fin > debut && !LETTRE_OU_CHIFFRE.test(mot[fin - 1])) fin--
  return mot.slice(debut, fin).toLowerCase()
}

/** Adresse qui commence au début de `suite` (un chiffre) ; vide si un montant commence là. */
function adresseFrDepuis(suite: string): string {
  let fin = 0
  let finAvantMontant = 0
  for (const m of suite.matchAll(/\S+/g)) {
    const mot = m[0]
    const i = m.index ?? 0
    if (montantEn(suite, i, INTITULES_MONTANT_FR)) return suite.slice(0, finAvantMontant).trim()
    if (FIN_ADRESSE_FR.test(mot)) break
    const virgule = mot.indexOf(',')
    fin = i + (virgule === -1 ? mot.length : virgule)
    if (virgule !== -1) break
    if (!INTITULES_MONTANT_FR.has(noyauMot(mot))) finAvantMontant = fin
  }
  return suite.slice(0, fin).trim()
}

function adresseFr(text: string): string | null {
  for (const debut of text.matchAll(/(?:au|à|chez|adresse)\s+(?=\d)/gi)) {
    const adresse = adresseFrDepuis(text.slice((debut.index ?? 0) + debut[0].length))
    if (adresse) return adresse
  }
  return null
}

/** Adresse dictée ; un téléphone suivi du montant n'y entre pas (telephoneEnVirgule). */
export function parseAddress(text: string, langue: LangueMessage = 'fr'): string | null {
  const texte = telephoneEnVirgule(text, langue)
  if (langue === 'pt') return moradaPtTrecho(texte)?.valor ?? null
  return adresseFr(texte)
}

// ══════════════ INTENT DETECTION ══════════════

function detectIntentPt(text: string, lower: string): Intent {
  // « as minhas (próximas) marcações », « a minha agenda », « marcações » listent ; « marcação », « marcar »,
  // « agendar », « visita » créent.
  const liste = /(?:pr[óo]xim[ao]s?|minhas)\s+marca[çc](?:[õo]es|[ãa]o)|minha agenda|ver (?:a )?agenda|(?:^|[^a-zà-ÿ])marca[çc][õo]es(?![a-zà-ÿ])/.test(lower)
  if (liste) return 'list_rdv'
  if (/marca[çc][ãa]o|(?:^|[^a-zà-ÿ])(?:marcar|agendar|visita)(?![a-zà-ÿ])/.test(lower)) return 'create_rdv'
  if (/or[çc]amento/.test(lower)) return 'create_devis'
  if (/(?:^|[^a-zà-ÿ])fatura(?![a-zà-ÿ])/.test(lower)) return 'create_facture'
  if (/(?:^|[^a-zà-ÿ])(?:agenda|planeamento|lista)(?![a-zà-ÿ])/.test(lower)) return 'list_rdv'
  if (/(?:^|[^a-zà-ÿ])(?:ajuda|ol[áa]|como|bom dia|boa tarde|o que)(?![a-zà-ÿ])/.test(lower)) return 'help'
  // Une date, une heure et un nom : une marcação
  if (parseDate(text, 'pt') && parseTime(text, 'pt') && parseClientName(text, 'pt')) return 'create_rdv'
  return 'unknown'
}

export function detectIntent(text: string, langue: LangueMessage = 'fr'): Intent {
  const lower = text.toLowerCase()
  if (langue === 'pt') return detectIntentPt(text, lower)

  if (
    lower.includes('rdv') || lower.includes('rendez-vous') || lower.includes('rendez vous') ||
    lower.includes('prend') || lower.includes('programme') || lower.includes('ajoute') ||
    lower.includes('planifie') || lower.includes('met') && (lower.includes('rdv') || lower.includes('rendez'))
  ) {
    return 'create_rdv'
  }

  if (lower.includes('devis') || lower.includes('fait un devis') || lower.includes('faire un devis') || lower.includes('créer un devis') || lower.includes('crée un devis') || lower.includes('cree un devis') || lower.includes('crée le devis') || lower.includes('cree le devis')) {
    return 'create_devis'
  }

  if (lower.includes('facture') || lower.includes('fait une facture') || lower.includes('faire une facture') || lower.includes('créer une facture') || lower.includes('crée une facture')) {
    return 'create_facture'
  }

  if (lower.includes('agenda') || lower.includes('planning') || lower.includes('prochain') || lower.includes('liste')) {
    return 'list_rdv'
  }

  if (lower.includes('aide') || lower.includes('help') || lower.includes('quoi') || lower.includes('comment') || lower.includes('bonjour') || lower.includes('salut')) {
    return 'help'
  }

  // If there's a date + time + name, assume it's a RDV
  if (parseDate(text) && parseTime(text) && parseClientName(text)) {
    return 'create_rdv'
  }

  return 'unknown'
}

// ══════════════ FORMAT HELPERS ══════════════

export function formatDateFr(dateStr: string, fmtLocale: string = 'fr-FR'): string {
  const date = new Date(dateStr + 'T00:00:00')
  return date.toLocaleDateString(fmtLocale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

export function formatRecordingTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

// ══════════════ SIMILARITY (Levenshtein) ══════════════

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length, n = b.length
  if (m === 0) return n
  if (n === 0) return m
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1])
    }
  }
  return dp[m][n]
}

export function normalizeForSearch(str: string): string {
  return str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
}

export function similarity(a: string, b: string): number {
  const na = normalizeForSearch(a), nb = normalizeForSearch(b)
  if (na === nb) return 1
  const maxLen = Math.max(na.length, nb.length)
  if (maxLen === 0) return 1
  return 1 - levenshteinDistance(na, nb) / maxLen
}

// ══════════════ CLIENT MATCHER ══════════════

export function findClientByName(name: string, clients: ClientData[]): ClientData | null {
  if (!name || clients.length === 0) return null
  const searchName = normalizeForSearch(name)

  // 1. Exact match (après normalisation)
  const exact = clients.find(c => normalizeForSearch(c.name) === searchName)
  if (exact) return exact

  // 2. Name contains search (or search contains name)
  const contains = clients.find(c => {
    const cn = normalizeForSearch(c.name)
    return cn.includes(searchName) || searchName.includes(cn)
  })
  if (contains) return contains

  // 3. Partial match — all search words appear in client name
  const searchWords = searchName.split(/\s+/).filter(w => w.length >= 2)
  if (searchWords.length > 0) {
    const partial = clients.find(c => {
      const cn = normalizeForSearch(c.name)
      return searchWords.every(sw => cn.includes(sw))
    })
    if (partial) return partial

    // 4. Last name match (last word)
    const lastName = searchWords[searchWords.length - 1]
    if (lastName.length >= 3) {
      const lastNameMatch = clients.find(c => {
        const cnWords = normalizeForSearch(c.name).split(/\s+/)
        return cnWords.some(w => w === lastName || w.includes(lastName) || lastName.includes(w))
      })
      if (lastNameMatch) return lastNameMatch
    }
  }

  // 5. Similarité Levenshtein >= 80% (tolérance aux déformations vocales)
  let bestMatch: ClientData | null = null
  let bestScore = 0
  for (const c of clients) {
    const score = similarity(name, c.name)
    if (score >= 0.8 && score > bestScore) {
      bestScore = score
      bestMatch = c
    }
    // Vérifier aussi chaque mot individuellement (nom de famille)
    const cWords = normalizeForSearch(c.name).split(/\s+/)
    for (const sw of searchWords) {
      for (const cw of cWords) {
        if (cw.length >= 3 && sw.length >= 3) {
          const wordScore = similarity(sw, cw)
          if (wordScore >= 0.8 && wordScore > bestScore) {
            bestScore = wordScore
            bestMatch = c
          }
        }
      }
    }
  }
  if (bestMatch) return bestMatch

  // 6. Début de mot (mots partiels vocaux : "lep" -> "lepore")
  if (searchWords.length > 0) {
    const prefixMatch = clients.find(c => {
      const cnWords = normalizeForSearch(c.name).split(/\s+/)
      return searchWords.some(sw => sw.length >= 3 && cnWords.some(cw => cw.startsWith(sw)))
    })
    if (prefixMatch) return prefixMatch
  }

  return null
}

// ══════════════ SERVICE/MOTIF MATCHER ══════════════

export function findServiceByVoice(text: string, services: ServiceItem[]): ServiceItem | null {
  if (!text || services.length === 0) return null
  const searchText = normalizeForSearch(text)

  // 1. Correspondance exacte
  const exact = services.find(s => normalizeForSearch(s.name) === searchText)
  if (exact) return exact

  // 2. Contient le mot-clé complet
  const contains = services.find(s => {
    const sn = normalizeForSearch(s.name)
    return sn.includes(searchText) || searchText.includes(sn)
  })
  if (contains) return contains

  // 3. Correspondance sémantique par mots-clés
  const searchWords = searchText.split(/\s+/).filter(w => w.length >= 3)
  if (searchWords.length > 0) {
    // Tous les mots du search trouvés dans le nom du service
    const allWords = services.find(s => {
      const sn = normalizeForSearch(s.name)
      return searchWords.every(sw => sn.includes(sw))
    })
    if (allWords) return allWords

    // Au moins un mot significatif matche
    const anyWord = services.find(s => {
      const sn = normalizeForSearch(s.name)
      return searchWords.some(sw => sn.includes(sw))
    })
    if (anyWord) return anyWord
  }

  // 4. Similarité Levenshtein >= 80%
  let bestMatch: ServiceItem | null = null
  let bestScore = 0
  for (const s of services) {
    // Score global
    const score = similarity(text, s.name)
    if (score >= 0.8 && score > bestScore) {
      bestScore = score
      bestMatch = s
    }
    // Score par mots (ex: "élag" vs "élagage")
    const sWords = normalizeForSearch(s.name).split(/\s+/)
    for (const sw of searchWords) {
      for (const sWord of sWords) {
        if (sWord.length >= 3 && sw.length >= 3) {
          const wordScore = similarity(sw, sWord)
          if (wordScore >= 0.75 && wordScore > bestScore) {
            bestScore = wordScore
            bestMatch = s
          }
        }
      }
    }
  }
  if (bestMatch) return bestMatch

  // 5. Préfixe (mots partiels vocaux : "élag" -> "élagage", "nettoy" -> "nettoyage")
  if (searchWords.length > 0) {
    const prefixMatch = services.find(s => {
      const sWords = normalizeForSearch(s.name).split(/\s+/)
      return searchWords.some(sw => sw.length >= 3 && sWords.some(sWord => sWord.startsWith(sw) || sw.startsWith(sWord)))
    })
    if (prefixMatch) return prefixMatch
  }

  return null
}
