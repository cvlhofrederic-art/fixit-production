import { cleDate, dateValide, joursEntre } from '@/lib/agenda/dates'
import { METIER_CPV_MAP } from '@/lib/marches-cpv-mapping'
import { CATEGORIES } from './categories'
import type { AnnonceMarche, AnnonceTrouvee } from './types'

/** D'où vient une annonce : marché public trouvé par la recherche, sous-traitance d'une société, client direct. */
export type GenreAnnonce = 'pub' | 'sub' | 'cli'

/** Annonce prête à montrer. Une donnée absente ou illisible vaut une chaîne vide ou `null`, jamais un faux zéro. */
export interface AnnonceLue {
  id: string
  genre: GenreAnnonce
  titre: string
  description: string
  /** Identifiant de `CATEGORIES`, vide si la catégorie n'est pas connue. */
  categorie: string
  annonceur: string
  /** Sorte d'annonceur : particulier, syndic, entreprise… Vide pour un marché public. */
  publieur: string
  ville: string
  budgetMin: number | null
  budgetMax: number | null
  /** « AAAA-MM-JJ » */
  limite: string
  /** Jours qui restent, 0 le dernier jour, négatif ensuite. */
  jours: number | null
  publiee: string
  /** Jours écoulés depuis la publication. */
  age: number | null
  /** Adresse de l'annonce sur son site d'origine. */
  lien: string
  /** BASE.gov ne publie que des contrats déjà signés : à consulter, pas une offre à laquelle répondre. */
  contratSigne: boolean
  decennale: boolean
  /** Autres exigences, sous leur nom de métier : RC Pro, RGE, Qualibat. */
  exigences: string[]
  /** Candidatures reçues et places, pour une annonce de Vitfix. */
  places: { recues: number; total: number } | null
  urgence: string
  mode: string
  photos: string[]
  /** Note de la recherche publique, sur 100. */
  note: number | null
  /** Résumé écrit par l'IA pendant la recherche. */
  resume: string
  metiers: string[]
}

/** Au-delà, une annonce publiée n'est plus « nouvelle ». */
const JOURS_NOUVELLE = 2
/** En dessous, le délai est urgent, dernier jour compris. */
export const JOURS_URGENTS = 3
const PLACES_PAR_DEFAUT = 5

/** Mots que la recherche automatique écrit quand la source ne dit rien : ils ne sont pas une donnée. */
const REMPLISSAGE = new Set(['Non précisé', 'Source publique'])
export const texteDe = (valeur: string | null | undefined): string => {
  const texte = typeof valeur === 'string' ? valeur.trim() : ''
  return REMPLISSAGE.has(texte) ? '' : texte
}

/** Un montant nul ou illisible est un budget non donné. */
export const montantDe = (valeur: number | null | undefined): number | null => {
  const montant = Number(valeur)
  return Number.isFinite(montant) && montant > 0 ? montant : null
}

/** Jour local d'une date ou d'un horodatage ; vide si la valeur n'est pas une date. */
export function jourDe(valeur: string | null | undefined): string {
  if (typeof valeur !== 'string' || !valeur) return ''
  // « 2030-02-31 » n'existe pas : le navigateur en ferait le 3 mars.
  if (/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return dateValide(valeur) ? valeur : ''
  const date = new Date(valeur)
  return Number.isNaN(date.getTime()) ? '' : cleDate(date)
}

/** Seulement une vraie adresse de site : le texte vient d'une source extérieure. */
export const lienDe = (valeur: string | null | undefined): string => (typeof valeur === 'string' && /^https?:\/\//i.test(valeur.trim()) ? valeur.trim() : '')

const IDENTIFIANTS = new Set(CATEGORIES.map(({ id }) => id))
const METIERS = Object.entries(METIER_CPV_MAP)

/** Catégorie connue de l'écran. La recherche hebdomadaire range ses annonces sous des noms de métier (« plombier »). */
export function categorieConnue(categorie: string | null | undefined): string {
  const nom = texteDe(categorie).toLowerCase()
  if (IDENTIFIANTS.has(nom)) return nom
  const metier = METIERS.find(([cle, { categoryIds }]) => cle === nom || categoryIds.includes(nom))
  return metier?.[1].categoryIds.find((id) => IDENTIFIANTS.has(id)) ?? ''
}

const estPublique = ({ source, source_type: type }: AnnonceMarche): boolean => Boolean(source) || (type ?? '').startsWith('scan_')

function genreDe(annonce: AnnonceMarche): GenreAnnonce {
  if (annonce.source_type === 'btp_sous_traitance') return 'sub'
  return estPublique(annonce) ? 'pub' : 'cli'
}

/** « base-gov-pt », « base_gov », « scan_base_gov » : la source ne donne que des contrats (type=contratos). */
const estUnContratSigne = (source: string): boolean => /base[-_.]?gov/i.test(source)

/** La recherche hebdomadaire ajoute sa note et l'adresse d'origine à la fin de la description. */
const NOTE_DE_LA_RECHERCHE = '📊 Score: '
const LIEN_DE_LA_RECHERCHE = '🔗 '
function separerLaRecherche(description: string): { texte: string; note: number | null; lien: string } {
  const debut = description.lastIndexOf(NOTE_DE_LA_RECHERCHE)
  if (debut < 0) return { texte: description, note: null, lien: '' }
  const ajout = description.slice(debut + NOTE_DE_LA_RECHERCHE.length)
  const lien = ajout.lastIndexOf(LIEN_DE_LA_RECHERCHE)
  return {
    texte: description.slice(0, debut).trim(),
    note: montantDe(Number.parseInt(ajout)),
    lien: lien < 0 ? '' : lienDe(ajout.slice(lien + LIEN_DE_LA_RECHERCHE.length)),
  }
}

const ecart = (de: string, a: string): number | null => (de && a ? joursEntre(de, a) : null)

function villeDe({ location_city: ville, concelho }: AnnonceMarche): string {
  const [lieu, commune] = [texteDe(ville), texteDe(concelho)]
  return commune && commune.toLowerCase() !== lieu.toLowerCase() ? [lieu, commune].filter(Boolean).join(', ') : lieu
}

function placesDe(genre: GenreAnnonce, { candidatures_count: recues, max_candidatures: total }: AnnonceMarche): AnnonceLue['places'] {
  return genre === 'pub' ? null : { recues: Number(recues) || 0, total: Number(total) || PLACES_PAR_DEFAUT }
}

/** Annonce de la base. `aujourdhui` : « AAAA-MM-JJ ». */
export function lireAnnonce(annonce: AnnonceMarche, aujourdhui: string): AnnonceLue {
  const genre = genreDe(annonce)
  const { texte, note, lien } = separerLaRecherche(texteDe(annonce.description))
  const limite = jourDe(annonce.deadline)
  const publiee = jourDe(annonce.created_at)
  const societe = genre === 'sub' ? texteDe(annonce.btp_company_name) : ''
  return {
    id: annonce.id, genre,
    titre: texteDe(annonce.title), description: texte, categorie: categorieConnue(annonce.category),
    annonceur: societe || texteDe(annonce.publisher_name) || texteDe(annonce.acheteur), publieur: genre === 'pub' ? '' : texteDe(annonce.publisher_type), ville: villeDe(annonce),
    budgetMin: montantDe(annonce.budget_min), budgetMax: montantDe(annonce.budget_max),
    limite, jours: ecart(aujourdhui, limite), publiee, age: ecart(publiee, aujourdhui),
    lien: lienDe(annonce.url_source) || lien,
    contratSigne: estUnContratSigne(annonce.source ?? '') || estUnContratSigne(annonce.source_type ?? ''),
    decennale: annonce.require_decennale === true,
    exigences: [annonce.require_rc_pro && 'RC Pro', annonce.require_rge && 'RGE', annonce.require_qualibat && 'Qualibat'].filter((nom) => typeof nom === 'string'),
    places: placesDe(genre, annonce),
    urgence: annonce.urgency ?? '', mode: annonce.preferred_work_mode ?? '',
    photos: Array.isArray(annonce.photos) ? annonce.photos.map(lienDe).filter(Boolean) : [],
    note, resume: '', metiers: [],
  }
}

/** Annonce rendue à l'instant par la recherche publique, pas encore dans la base. */
export function lireTrouvee(trouvee: AnnonceTrouvee, rang: number, aujourdhui: string): AnnonceLue {
  const { source, scoring } = trouvee
  const limite = jourDe(trouvee.deadline)
  const publiee = jourDe(trouvee.publishedAt)
  return {
    id: `recherche-${rang}`, genre: 'pub',
    titre: texteDe(trouvee.title), description: texteDe(trouvee.description), categorie: categorieConnue(scoring?.matchedMetiers?.[0]),
    annonceur: texteDe(trouvee.buyer), publieur: '', ville: texteDe(trouvee.location),
    budgetMin: montantDe(trouvee.budgetMin), budgetMax: montantDe(trouvee.budgetMax),
    limite, jours: ecart(aujourdhui, limite), publiee, age: ecart(publiee, aujourdhui),
    lien: lienDe(trouvee.sourceUrl), contratSigne: estUnContratSigne(source ?? ''),
    decennale: false, exigences: [], places: null, urgence: '', mode: '', photos: [],
    note: montantDe(scoring?.scoreTotal ?? trouvee.scoreTotal), resume: texteDe(trouvee.aiSummary),
    metiers: scoring?.matchedMetiers ?? [],
  }
}

const enUneLigne = (texte: string): string => texte.toLowerCase().split(/\s/).filter(Boolean).join(' ')

/** Même intitulé, et pas deux annonceurs différents : « Travaux de peinture » peut être l'annonce de deux communes. */
const estLaMeme = (a: AnnonceLue, b: AnnonceLue): boolean =>
  a.titre !== '' && enUneLigne(a.titre) === enUneLigne(b.titre) && (!a.annonceur || !b.annonceur || enUneLigne(a.annonceur) === enUneLigne(b.annonceur))

/** Les annonces de la base, puis celles de la recherche qui n'y sont pas déjà. */
export const reunir = (annonces: readonly AnnonceLue[], trouvees: readonly AnnonceLue[]): AnnonceLue[] =>
  [...annonces, ...trouvees.filter((trouvee) => !annonces.some((annonce) => annonce.genre === 'pub' && estLaMeme(annonce, trouvee)))]

/** Vrai si l'annonce relève de cette catégorie, y compris par un autre des métiers que la recherche lui a trouvés. */
export const estDansLaCategorie = ({ categorie, metiers }: AnnonceLue, id: string): boolean =>
  categorie === id || metiers.some((metier) => METIER_CPV_MAP[metier]?.categoryIds.includes(id))

export const estExpiree = ({ jours }: AnnonceLue): boolean => jours !== null && jours < 0
export const estUrgente = ({ jours, contratSigne }: AnnonceLue): boolean => !contratSigne && jours !== null && jours >= 0 && jours <= JOURS_URGENTS
export const estComplete = ({ places }: AnnonceLue): boolean => places !== null && places.recues >= places.total
/** Le montant qui résume le budget : le plus haut donné. */
export const budgetDe = ({ budgetMin, budgetMax }: AnnonceLue): number | null => budgetMax ?? budgetMin

/** Publiée il y a deux jours au plus, encore ouverte, sans candidature de la société. */
export const estNouvelle = (annonce: AnnonceLue, candidatees: ReadonlySet<string>): boolean =>
  !annonce.contratSigne && !estExpiree(annonce) && annonce.age !== null && annonce.age <= JOURS_NOUVELLE && !candidatees.has(annonce.id)

const plusRecenteDAbord = (a: AnnonceLue, b: AnnonceLue): number => b.publiee.localeCompare(a.publiee)

/** Les marchés publics, puis les annonces privées : les plus récentes d'abord, les expirées en dernier. */
export function rangerAnnonces(annonces: readonly AnnonceLue[]): { publiques: AnnonceLue[]; privees: AnnonceLue[] } {
  return {
    publiques: annonces.filter(({ genre }) => genre === 'pub').sort(plusRecenteDAbord),
    privees: annonces.filter(({ genre }) => genre !== 'pub').sort((a, b) => Number(estExpiree(a)) - Number(estExpiree(b)) || plusRecenteDAbord(a, b)),
  }
}

export interface BilanBourse {
  /** Encore ouvertes, le délai le plus proche d'abord ; sans délai, à la fin. */
  disponibles: AnnonceLue[]
  nouvelles: AnnonceLue[]
  urgentes: AnnonceLue[]
  /** Annonces ouvertes qui donnent un budget, du plus bas au plus haut. */
  avecBudget: { annonce: AnnonceLue; budget: number }[]
}

export function bilanDeLaBourse(annonces: readonly AnnonceLue[], candidatees: ReadonlySet<string>): BilanBourse {
  const disponibles = annonces.filter((annonce) => !estExpiree(annonce) && !annonce.contratSigne)
    .sort((a, b) => (a.jours ?? Infinity) - (b.jours ?? Infinity) || 0)
  const avecBudget = disponibles.map((annonce) => ({ annonce, budget: budgetDe(annonce) }))
    .filter((ligne): ligne is { annonce: AnnonceLue; budget: number } => ligne.budget !== null)
    .sort((a, b) => a.budget - b.budget)
  return { disponibles, nouvelles: disponibles.filter((annonce) => estNouvelle(annonce, candidatees)), urgentes: disponibles.filter(estUrgente), avecBudget }
}
