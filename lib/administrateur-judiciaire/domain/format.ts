import { dateIsoVersFr, dateVersIso } from '@/lib/administrateur-judiciaire/domain/dates'

/**
 * Formateurs d'affichage. Montants : textes d'Intl fr-FR (U+00A0 avant « € »), à ceci près que le séparateur des
 * milliers est SEPARATEUR_MILLIERS (U+00A0) et non l'espace fine insécable U+202F d'Intl : ne pas les retaper à la main.
 */

/**
 * Séparateur des milliers de tous les montants du module (décision du 02/12/2026, #909 · 5, choix A) : l'espace
 * insécable U+00A0, comme les montants des arrêtés (décision du 26/11/2026, rb-c02 A). L'espace fine U+202F d'Intl ne
 * se voyait presque plus dans la police du module (Manrope 13 px : 1,3 px, contre 2,6 px pour U+00A0 et 0,2 à 1,1 px
 * entre deux chiffres) : « -1 840,00 € » se lisait « -1840,00 € ». Insécable : un montant ne se coupe jamais en fin de
 * ligne.
 */
export const SEPARATEUR_MILLIERS = '\u00a0'

const EUROS = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const EUROS_CENTIMES = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })

/**
 * Texte d'Intl, séparateur des milliers remplacé par SEPARATEUR_MILLIERS. Un montant nul une fois arrondi s'écrit sans
 * signe : Intl écrit « -0 € » pour un zéro changé de signe et pour -0,30 €.
 */
const avecSeparateurMilliers = (format: Intl.NumberFormat, valeur: number): string => {
  const texte = format
    .formatToParts(valeur)
    .map((partie) => (partie.type === 'group' ? SEPARATEUR_MILLIERS : partie.value))
    .join('')
  return /[1-9∞]/.test(texte) ? texte : texte.replace(/^[-−]/, '')
}

/** Montant en euros sans décimales (totaux, budgets). */
export const formatEuros = (montant: number): string => avecSeparateurMilliers(EUROS, montant)

/** Montant en euros avec centimes (soldes des copropriétaires). */
export const formatEurosCentimes = (montant: number): string => avecSeparateurMilliers(EUROS_CENTIMES, montant)

/**
 * Nombre fr-FR d'Intl (options d'Intl.NumberFormat), séparateur des milliers SEPARATEUR_MILLIERS : pour les montants
 * écrits sans formatEuros, qui gardent leur propre unité (« 520 k€ », anomalies d'une facture lue).
 */
export const formatNombre = (valeur: number, options?: Intl.NumberFormatOptions): string =>
  avecSeparateurMilliers(new Intl.NumberFormat('fr-FR', options), valeur)

/** Date (objet ou chaîne) → « JJ/MM/AAAA » ; chaîne vide si absente ou invalide. */
export const formatDateFr = (valeur: Date | string | number | null | undefined): string => {
  if (!valeur) return ''
  const date = valeur instanceof Date ? valeur : new Date(valeur)
  return isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)
}

/** Pourcentage de `valeur` sur `total`, borné entre 0 et 100 (0 si total nul). */
export const pourcentageBorne = (valeur: number, total: number): number =>
  total > 0 ? Math.min(100, Math.max(0, (valeur / total) * 100)) : 0

/** Pourcentage arrondi à l'entier, sans borne (0 si total nul) — sondages, doléances. */
export const pourcentageArrondi = (part: number, total: number): number => (total ? Math.round((part / total) * 100) : 0)

export interface Tantiemes {
  numerateur: number
  denominateur: number
}

/**
 * « numérateur/dénominateur », ou « · » si absent. Séparateur des milliers SEPARATEUR_MILLIERS, celui des montants :
 * « 308/10 000 » (réponses du référent métier du 09/12/2026, #990 · c4).
 */
export const formatTantiemes = (tantiemes: Tantiemes | null | undefined): string =>
  tantiemes?.denominateur
    ? `${formatNombre(tantiemes.numerateur)}/${formatNombre(tantiemes.denominateur)}`
    : '·'

/**
 * Nombre entier de quatre chiffres ou plus, d'un bloc (« 10000 ») ou groupé par une espace (« 10 000 »). Une virgule ou un point
 * n'en fait une décimale que collé à un chiffre : « 10000. » et « 5200, » sont groupés, « 1.2345 » ne l'est pas.
 */
const ENTIER_A_GROUPER = /(?<!\d|\d[,.])(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d{4,})(?!\d|[,.]\d)/g

/**
 * Tantièmes écrits en texte (démonstration, fiche saisie : « 308/10000 », « 10 000 », « relevés ») mis en forme à
 * l'affichage : chaque nombre entier de quatre chiffres ou plus prend le séparateur SEPARATEUR_MILLIERS ; le reste du
 * texte est gardé. Le texte enregistré ne change pas (réponses du référent métier du 09/12/2026, #990 · c4).
 */
export const formatTantiemesTexte = (texte: string): string =>
  texte.replaceAll(ENTIER_A_GROUPER, (nombre) => formatNombre(Number(nombre.replaceAll(/\D/g, ''))))

/** Date locale → « JJ/MM/AAAA », ou « · » si absente. */
export const formatDateOuPoint = (valeur: Date | null | undefined): string => {
  const iso = dateVersIso(valeur ?? null)
  return iso ? dateIsoVersFr(iso) : '·'
}

// Doublons exacts de formatEuros dans la maquette (index de recherche, réponses et courriels de Fixy).
export const formatEurosIndexRecherche = formatEuros
export const formatEurosReponseFixy = formatEuros
export const formatEurosCourrielFixy = formatEuros

/** Secondes → « HH:MM:SS » (valeurs négatives ramenées à 0). */
export const formatDureeHms = (secondes: number): string => {
  const s = Math.max(0, secondes | 0)
  const heures = (s / 3600) | 0
  const minutes = ((s % 3600) / 60) | 0
  const reste = s % 60
  return [heures, minutes, reste].map((n) => String(n).padStart(2, '0')).join(':')
}

/** Minutes → « 2 h 05 » ou « 45 min ». */
export const formatDureeMinutes = (minutesTotales: number): string => {
  const m = minutesTotales | 0
  const heures = (m / 60) | 0
  const minutes = m % 60
  return heures > 0 ? heures + ' h ' + String(minutes).padStart(2, '0') : minutes + ' min'
}

/** N° de lot qui commence déjà par « Lot » ou « Lots » (toute casse, collé au n° ou non), pas par un autre mot. */
const DEJA_PREFIXE_LOT = /^lots?(?!\p{L})/iu

/** « Lot <n°> » ; un n° déjà écrit « Lot … » ou « Lots … » (lots de la démonstration, listes importées) n'est pas préfixé une seconde fois. */
export const libelleLot = (numero: string): string => (DEJA_PREFIXE_LOT.test(numero) ? numero : `Lot ${numero}`)

/** Le même dans une phrase : « lot <n°> », sans redoubler le mot d'un n° déjà écrit « Lot … » (décision du 02/12/2026, #917 point 3). */
export const lotDansUnePhrase = (numero: string): string => (DEJA_PREFIXE_LOT.test(numero) ? numero : `lot ${numero}`)
