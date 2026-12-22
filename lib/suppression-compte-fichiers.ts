// Fichiers d'un compte dans Supabase Storage, effacés avec lui par DELETE /api/user/delete-account (RGPD art. 17 ;
// exigence de Google Play pour l'appli Vitfix Pro, https://support.google.com/googleplay/android-developer/answer/13327111).
// Module serveur (client service role) : jamais importé par un composant.
//
// Deux temps, calés sur ceux de la route :
// 1. releverFichiersDuCompte, AVANT toute suppression et en lecture seule : la liste des objets du compte. Un échec du
//    stockage rend { ok: false } et la route refuse la suppression sans rien effacer. retirerFichiersDesignesAilleurs
//    (lecture seule de la base) retire ensuite des fichiers à vérifier ceux qu'une autre fiche désigne encore.
// 2. effacerFichiersReleves, APRÈS la suppression du compte (auth) : seau par seau, par lots, dans le plafond d'appels.
//    Un lot en échec ne remet rien en cause : ses chemins restent, la route répond 207, les journalise et les signale au
//    support par e-mail (restesFichiers : une liste de chaînes par catégorie, reprise telle quelle par
//    lib/suppression-compte-signalement.ts ; Sentry la garderait lisible, mais ne la reçoit pas depuis le Worker).
//
// Ce qui est effacé : seulement les objets rangés sous un dossier qui appartient au compte, où n'écrivent que le serveur,
// pour lui, et sa propre session ; jamais d'après une adresse lue dans une colonne :
// - {compte}/… à la racine des trois seaux de dépôt : pièces d'inscription (/api/pro/register/finalize*, depuis le
//   28/10/2026) et dépôts directs que les règles d'accès du stockage permettent sous l'uid de la session (migration 044) ;
// - {racine}/{compte}/… pour chaque racine « sans propriétaire » de /api/upload, qui insère lui-même le compte de la
//   session en deuxième segment (depuis le 28/10/2026) ;
// - wallet/{compte ou fiche}/… et portfolio/{compte ou fiche}/… (Conformité, Références chantiers) : /api/upload n'y
//   accepte que le compte connecté ou sa fiche ;
// - pour la fiche du compte : artisan-photos/{fiche}/… (photos de chantier, /api/artisan-photos, celles qu'un salarié a
//   prises pour sa société comprises : elles sont à la société) et profile-photos/{profiles|logos}/{fiche}/… (photo de
//   profil et logo, /api/save-logo, depuis la mise en production de ce correctif) ;
// - suivi GPS (seau tracking) : l'index du compte, proprietaires/{compte}/{jeton}, que /api/tracking/update écrit avant
//   chaque session (lib/tracking/session-suivi.ts), et chaque session {jeton}.json qu'il désigne et dont le contenu, écrit
//   par le serveur (artisan_user_id), dit qu'elle est au compte, quel que soit son âge. Les sessions des autres comptes
//   ne sont jamais lues. Une session écrite avant l'index n'a pas d'entrée : rien ne la rattache au compte, elle reste
//   (relevé du 27/11/2026 : le seau tracking de la production est vide ; depuis le 18/03/2026, l'espace mobile appelle la
//   route sans jeton de session et reçoit 401). L'entrée d'une session qui reste (non vérifiée, lot refusé, plafond)
//   reste avec elle : c'est par elle que le support la retrouve (docs/conformite/sentry-alerts.md, alerte 8).
// - documents des salariés d'une société BTP (seau documents-salaries, {société}/…, 04/12/2026) : avec le compte de la
//   société seulement, jamais avec celui d'un salarié.
// - justificatifs des contas d'une société BTP (seau contas-btp, {société}/{conta}_…, 04/12/2026) : de même, avec le
//   compte de la société seulement.
// - documents d'obra pour l'équipe d'une société BTP (seau documents-obra, {société}/{obra}_…, 18/12/2026) : de même.
// Jamais les racines syndic-* (données des cabinets), ni un autre seau (seaux des syndics, mission-reports).
//
// Ce que la route n'efface jamais, mais SIGNALE au support (aVerifier : réponse 207, e-mail au support) : un
// fichier hors de ces dossiers que désigne une colonne du compte (logo_url, profile_photo_url, kbis_url… de sa fiche,
// références du portfolio, user_metadata). Une colonne ne prouve pas que le fichier est à lui : le navigateur écrit
// logo_url, profile_photo_url et user_metadata (toutes les colonnes avant le garde du 23/10/2026), un compte pourrait y
// mettre l'adresse du fichier d'un autre. Le support ne l'efface qu'après avoir vérifié que rien
// d'autre ne le désigne (docs/conformite/sentry-alerts.md, alerte 8). Ne sont signalés que des objets qui existent, au
// format des noms du stockage (jamais une valeur quelconque d'une colonne), hors des fichiers de la société d'un
// sous-compte (`protegees`) et de ceux qu'une autre fiche désigne par la même adresse. Ce sont surtout les fichiers
// enregistrés avant que le serveur ne les range sous le dossier du compte (dépôts de /api/upload et pièces d'inscription
// avant le 28/10/2026, photo de profil et logo de /api/save-logo avant la mise en production de ce correctif).
//
// Sous-compte d'une société BTP SANS fiche à lui (salarié, co-gérant invité) : ses dépôts profile-photos/{profiles|logos}/
// {compte}/… ne sont pas parcourus (quand il change le logo ou la photo de la SOCIÉTÉ par /api/upload, le fichier est
// rangé sous son compte mais c'est la fiche de la société qui le désigne). Pour tout sous-compte, aucun chemin que
// désigne une fiche de sa société (`protegees`) n'est effacé ni signalé. Un sous-compte qui a SA fiche écrit sur elle,
// jamais sur celle de la société (lib/btp/fiche-societe.ts) : ces dossiers sont les siens.
//
// Plafond : au plus PLAFOND_APPELS_STOCKAGE appels au stockage par suppression (le Worker Cloudflare limite le nombre de
// sous-requêtes d'une requête : 50 en offre gratuite, au moins 1 000 en offre payante ; la route en fait déjà une
// quarantaine à la base). Le relevé s'arrête avant RESERVE_EFFACEMENT appels de la fin, gardés pour l'effacement ;
// au-delà, ce qui n'a pas été parcouru, vérifié ou effacé est signalé (207, journal).

import type { SupabaseClient } from '@supabase/supabase-js'
import { DOSSIERS_PROPRIETAIRE, DOSSIERS_RACINE, SEAUX_DEPOT, estRacineSyndic } from '@/lib/storage/dossiers-depot'
import { BUCKET_IMAGES_ARTISAN, DOSSIER_IMAGE_ARTISAN } from '@/lib/storage/images-artisan'
import { SEAU_DOCUMENTS, cheminStockage } from '@/lib/storage/liens-stockage'
import { originesSupabase } from '@/lib/security/safe-url'
import { StoragePathError, assertStoragePath, safeSegment } from '@/lib/security/storage-path'
import { TRACKING_TOKEN_PATTERN } from '@/lib/security/tracking-token'
import { BUCKET_SUIVI, CHAMP_PROPRIETAIRE_SUIVI, DOSSIER_INDEX_SUIVI, cheminSessionSuivi } from '@/lib/tracking/session-suivi'
import { SEAU_DOCUMENTS_SALARIES } from '@/lib/btp/documents-salaries'
import { SEAU_CONTAS } from '@/lib/btp/contas'
import { SEAU_DOCUMENTS_OBRA } from '@/lib/btp/documents-obra'

/** Appels au stockage d'une suppression, relevé et effacement réunis. */
export const PLAFOND_APPELS_STOCKAGE = 300
/** Appels gardés pour l'effacement : de quoi effacer 5 000 fichiers par lots de 100. */
export const RESERVE_EFFACEMENT = 50
/** Entrées par appel de listage : la valeur par défaut du stockage, qu'il respecte sans faute. */
export const TAILLE_PAGE_LISTE = 100
/** Chemins par appel d'effacement (le stockage en refuse plus de 1 000). */
export const TAILLE_LOT_EFFACEMENT = 100
/** Niveaux de sous-dossiers parcourus sous un dossier du compte (/api/upload en crée au plus trois). */
export const PROFONDEUR_MAX = 5
/** Appels au stockage menés en même temps (un Worker ouvre six connexions sortantes à la fois). */
export const LISTAGES_SIMULTANES = 4
/** Entrées écrites au journal par catégorie, au plus (le nombre total y figure toujours). */
export const CHEMINS_JOURNAL_MAX = 100
/**
 * Octets d'une liste du journal au plus (JSON, avant la mention de la coupure) : Sentry limite chaque donnée
 * complémentaire (extra) à 16 ko et l'ensemble à 256 ko (https://develop.sentry.dev/sdk/data-model/event-payloads/,
 * « Variable Size ») ; chaque catégorie est une donnée à elle (restesFichiers).
 */
export const TAILLE_LISTE_JOURNAL_MAX = 15_000

const SEAU_PHOTOS = 'artisan-photos'
const SCHEMA_URL = /^[a-z][a-z0-9+.-]*:/i
/** Segment d'un nom au format du stockage (celui de lib/security/storage-path.ts) : ni adresse e-mail, ni texte libre. */
const SEGMENT_STOCKAGE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const LONGUEUR_CHEMIN_MAX = 1024
/**
 * Colonnes de la fiche où une AUTRE fiche peut désigner le même fichier (retirerFichiersDesignesAilleurs) : celles du
 * schéma de production (relevé du 28/11/2026, tests/helpers/colonnes-profiles-artisan.ts), id_document_verso_url
 * comprise. Jamais id_document_url ni portfolio_photos, des migrations mais absentes de la production : PostgREST refuse
 * tout le filtre pour une seule colonne inconnue (42703), le recoupement échouerait à chaque fois et chaque fichier
 * resterait à vérifier.
 */
export const COLONNES_RECOUPEES = ['logo_url', 'profile_photo_url', 'kbis_url', 'insurance_url', 'id_document_verso_url'] as const

export type ClientStockage = Pick<SupabaseClient, 'storage'>
export type ClientBase = Pick<SupabaseClient, 'from'>

export interface CompteFichiers {
  userId: string
  /** Fiche du compte (profiles_artisan.id), lue avant toute suppression ; null sans fiche. */
  ficheId: string | null
  /** Sous-compte d'une société BTP (app_metadata.company_id différent du compte) : ce qui est à la société reste. */
  sousCompteSociete: boolean
}

export interface DossierDuCompte {
  seau: string
  /** Chemin du dossier dans le seau, sans « / » final. */
  dossier: string
}

/**
 * Valeur d'une colonne du compte qui peut désigner un fichier ; seauDuCheminNu : seau d'un chemin nu (null : URL
 * seulement) ; source : la colonne, écrite au journal avec le fichier signalé.
 */
export interface ReferenceFichier {
  valeur: unknown
  seauDuCheminNu: string | null
  source: string
}

/** Compteur d'appels au stockage, partagé par le relevé et l'effacement d'une même suppression. */
export interface BudgetStockage {
  plafond: number
  reserve: number
  utilises: number
}

/** Fichier désigné par une colonne du compte, hors de ses dossiers : signalé au support, jamais effacé par la route. */
export interface FichierAVerifier {
  seau: string
  chemin: string
  /** Colonnes du compte qui le désignent. */
  colonnes: Set<string>
}

export interface ReleveFichiers {
  /** Chemins à effacer, par seau. */
  aEffacer: Map<string, Set<string>>
  /** Fichiers à vérifier par le support, par « seau/chemin ». */
  aVerifier: Map<string, FichierAVerifier>
  /** « seau/dossier/ » non parcourus (plafond d'appels, profondeur) : ce qu'ils contiennent reste. */
  nonParcourus: string[]
  /** Noms d'objets refusés par le contrôle des chemins, comptés par dossier parent (« seau/dossier/ ») : jamais effacés. */
  nomsRefuses: Map<string, number>
  /**
   * Sessions de suivi du compte (son index) non vérifiées, « tracking/{jeton}.json » : elles restent, avec leur entrée
   * d'index (retirée de aEffacer).
   */
  suiviNonVerifie: string[]
}

export type ResultatReleve =
  | { ok: true; releve: ReleveFichiers }
  | { ok: false; seau: string; operation: 'list' | 'download'; statut: string | null }

export interface OptionsReleve {
  /** Colonnes du compte qui désignent des fichiers (referencesDuCompte) : signalées si hors de ses dossiers. */
  references?: ReadonlyArray<ReferenceFichier>
  /** Chemins à ne jamais effacer ni signaler, par seau (cheminsDesignesParFiches des fiches de la société). */
  protegees?: ReadonlyMap<string, ReadonlySet<string>>
}

export interface BilanEffacement {
  /** Fichiers effacés (lots acceptés par le stockage ; un objet déjà absent compte comme parti). */
  effaces: number
  /**
   * « seau/chemin » d'un lot que le stockage a refusé, et l'entrée d'index de chaque session de suivi d'un tel lot
   * (jamais essayée : elle reste avec sa session).
   */
  enEchec: string[]
  /** « seau/chemin » laissés faute d'appels (plafond atteint), entrées d'index de ces sessions comprises. */
  horsPlafond: string[]
}

/**
 * Contexte du journal d'erreur, mis tel quel dans le contexte de l'alerte de la route (lib/logger.ts le passe à
 * scope.setExtras : une clé, une donnée complémentaire de Sentry). À plat, pour arriver entier dans Sentry, qui normalise
 * event.extra à la profondeur 3 (@sentry/core, prepareEvent : normalizeDepth) : un nombre ou une liste de chaînes par
 * clé, jamais un objet. Nombres, chemins (seau/chemin), colonnes et dossiers, jamais une adresse ni un nom.
 */
export interface JournalRestes {
  /** Éléments restés dans le stockage (voir RestesFichiers.restants). */
  fichiersRestants: number
  fichiersEnEchec?: string[]
  fichiersHorsPlafond?: string[]
  /** « seau/chemin (colonne, colonne) » : fichiers hors des dossiers du compte que désignaient ses colonnes. */
  fichiersAVerifier?: string[]
  /** « seau/dossier/ » non parcourus. */
  fichiersDossiersNonParcourus?: string[]
  fichiersNomsRefusesNombre?: number
  /** « seau/dossier/ » qui contiennent un nom refusé par le contrôle des chemins. */
  fichiersNomsRefusesDossiers?: string[]
  /** « tracking/{jeton}.json » non vérifiées. */
  fichiersSessionsSuiviNonVerifiees?: string[]
}

export interface RestesFichiers {
  /**
   * Éléments restés dans le stockage : un dossier non parcouru compte pour un, une session de suivi non vérifiée pour
   * deux (elle et son entrée d'index, gardée).
   */
  restants: number
  journal: JournalRestes
}

type ErreurStockage = { message?: unknown; statusCode?: unknown; status?: unknown; originalError?: unknown }
type EntreeListe = { name?: unknown; id?: unknown }
type Tache = DossierDuCompte & { racine: string; profondeur: number; offset: number }
type EchecReleve = Extract<ResultatReleve, { ok: false }>

export function creerBudgetStockage(plafond = PLAFOND_APPELS_STOCKAGE, reserve = RESERVE_EFFACEMENT): BudgetStockage {
  return { plafond, reserve, utilises: 0 }
}

const peutRelever = (budget: BudgetStockage) => budget.utilises < budget.plafond - budget.reserve
const peutEffacer = (budget: BudgetStockage) => budget.utilises < budget.plafond

const messageDe = (erreur: ErreurStockage | null | undefined) => (typeof erreur?.message === 'string' ? erreur.message : '')
/** Seau absent (jamais créé) : rien à y effacer. Les versions récentes du stockage rendent alors une liste vide. */
const seauAbsent = (erreur: ErreurStockage) => /bucket not found/i.test(messageDe(erreur))
const objetAbsent = (erreur: ErreurStockage) =>
  /not found/i.test(messageDe(erreur)) || String(erreur.statusCode ?? '') === '404' || erreur.status === 404
/** Réponse du stockage que storage-js garde dans originalError (StorageUnknownError). */
type ReponseStockage = { status?: unknown; json?: () => Promise<unknown> }
const reponseDe = (erreur: ErreurStockage | null | undefined): ReponseStockage | null =>
  (erreur?.originalError && typeof erreur.originalError === 'object' ? erreur.originalError as ReponseStockage : null)
function statutDe(erreur: ErreurStockage | null | undefined): string | null {
  if (erreur?.statusCode !== undefined && erreur.statusCode !== null) return String(erreur.statusCode)
  if (typeof erreur?.status === 'number') return String(erreur.status)
  const statut = reponseDe(erreur)?.status
  return typeof statut === 'number' ? String(statut) : null
}
/**
 * L'objet téléchargé est-il absent ? Forme des versions de storage-js qui décodent l'erreur (« Object not found »,
 * statusCode 404) ou, avec la 2.95.3 du dépôt, StorageUnknownError (message « {} », sans statut) dont originalError est
 * la réponse du stockage : absent si elle est en 404, ou en 400 avec le corps d'un objet introuvable (statusCode « 404 »
 * ou error « not_found »). Le stockage répond aussi 400 à d'autres erreurs (droits) : sans ce corps, l'objet n'est pas
 * dit absent, et le relevé échoue plutôt que d'effacer l'entrée d'une session peut-être présente.
 */
async function telechargementAbsent(erreur: ErreurStockage): Promise<boolean> {
  if (objetAbsent(erreur)) return true
  const reponse = reponseDe(erreur)
  if (reponse?.status === 404) return true
  if (reponse?.status !== 400 || typeof reponse.json !== 'function') return false
  try {
    const corps = await reponse.json() as { statusCode?: unknown; error?: unknown } | null
    return String(corps?.statusCode ?? '') === '404' || corps?.error === 'not_found'
  } catch {
    return false // corps illisible : rien ne prouve que l'objet est absent
  }
}
/** Le stockage rend un dossier avec un identifiant nul (le type de storage-js le dit pourtant toujours rempli). */
const estDossier = (entree: EntreeListe) => entree.id === null || entree.id === undefined

function ajouter(carte: Map<string, Set<string>>, seau: string, chemin: string): void {
  const chemins = carte.get(seau) ?? new Set<string>()
  chemins.add(chemin)
  carte.set(seau, chemins)
}

/** Le chemin est-il sous le dossier `racine`, sans remontée ni caractère interdit ? */
function cheminSur(chemin: string, racine?: string): boolean {
  try {
    assertStoragePath(chemin, racine)
    return true
  } catch (erreur) {
    if (erreur instanceof StoragePathError) return false
    throw erreur
  }
}

/** Chemin au format des noms que le stockage et nos routes produisent : un dossier au moins, segments sûrs. */
function cheminAuFormatDuStockage(chemin: string): boolean {
  const segments = chemin.split('/')
  return chemin.length <= LONGUEUR_CHEMIN_MAX && segments.length >= 2
    && segments.every((segment) => SEGMENT_STOCKAGE.test(segment) && !segment.includes('..'))
}

/** Traite chaque élément, `limite` à la fois au plus, dans l'ordre de la liste. */
async function enParallele<T>(elements: readonly T[], limite: number, traiter: (element: T) => Promise<void>): Promise<void> {
  let suivant = 0
  const travailleur = async () => {
    while (suivant < elements.length) {
      const element = elements[suivant]
      suivant += 1
      await traiter(element)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limite, elements.length) }, travailleur))
}

/**
 * Dossiers qui appartiennent au compte, seau par seau : ceux où seul le serveur écrit pour lui (voir l'en-tête), index
 * du suivi GPS compris. Les racines viennent de lib/storage/dossiers-depot.ts, partagé avec /api/upload : une racine
 * ajoutée à l'envoi est aussitôt couverte ici. Lève StoragePathError si un identifiant n'est pas un segment de chemin sûr.
 */
export function dossiersDuCompte(compte: CompteFichiers): DossierDuCompte[] {
  const userId = safeSegment(compte.userId)
  const ficheId = compte.ficheId === null ? null : safeSegment(compte.ficheId)
  const proprietaires = [...new Set([userId, ...(ficheId ? [ficheId] : [])])]
  const racinesImages = Object.values(DOSSIER_IMAGE_ARTISAN)
  // Sous-compte sans fiche : le logo et la photo de la société qu'il dépose par /api/upload sont rangés sous son compte,
  // désignés par la fiche de la société (champs logo_url et profile_photo_url) ; ils restent à la société. Avec sa
  // fiche, il n'écrit que sur elle : ces dépôts sont les siens.
  const imagesDeLaSociete = compte.sousCompteSociete && ficheId === null
  const dossiers: DossierDuCompte[] = []
  for (const seau of SEAUX_DEPOT) {
    dossiers.push({ seau, dossier: userId })
    for (const racine of DOSSIERS_RACINE) {
      if (estRacineSyndic(racine)) continue
      if (DOSSIERS_PROPRIETAIRE.includes(racine)) {
        for (const id of proprietaires) dossiers.push({ seau, dossier: `${racine}/${id}` })
        continue
      }
      if (imagesDeLaSociete && seau === BUCKET_IMAGES_ARTISAN && racinesImages.includes(racine)) continue
      dossiers.push({ seau, dossier: `${racine}/${userId}` })
    }
  }
  if (ficheId) {
    dossiers.push({ seau: SEAU_PHOTOS, dossier: ficheId })
    for (const racine of racinesImages) dossiers.push({ seau: BUCKET_IMAGES_ARTISAN, dossier: `${racine}/${ficheId}` })
  }
  dossiers.push({ seau: BUCKET_SUIVI, dossier: `${DOSSIER_INDEX_SUIVI}/${userId}` })
  // Documents des salariés d'une société BTP (fiches de paie, contrat…, 04/12/2026), rangés par le serveur seul sous
  // {société}/{fiche employé}/… : effacés avec le compte de la société, comme leurs lignes (owner_id ON DELETE CASCADE).
  // Jamais avec un sous-compte : les documents d'un salarié sont ceux de son employeur. Seau absent (migration
  // 20261204 non appliquée) : rien à relever, sans échec (seauAbsent).
  if (!compte.sousCompteSociete) dossiers.push({ seau: SEAU_DOCUMENTS_SALARIES, dossier: userId })
  // Justificatifs des contas (talões, faturas, recibos de l'équipe, 04/12/2026), {société}/{conta}_… : même règle. Un
  // employé qui supprime son compte n'efface pas les pièces comptables de son employeur. Seau absent (migration
  // 20261204c non appliquée) : rien à relever.
  if (!compte.sousCompteSociete) dossiers.push({ seau: SEAU_CONTAS, dossier: userId })
  // Documents d'obra pour l'équipe (listes de matériaux, plannings, fiches techniques, 18/12/2026), {société}/{obra}_… :
  // même règle. Seau absent (migration 20261218 non appliquée) : rien à relever.
  if (!compte.sousCompteSociete) dossiers.push({ seau: SEAU_DOCUMENTS_OBRA, dossier: userId })
  const vus = new Set<string>()
  return dossiers.filter(({ seau, dossier }) => {
    const cle = `${seau}/${dossier}`
    if (vus.has(cle)) return false
    vus.add(cle)
    return true
  })
}

/** Colonnes de profiles_artisan qui désignent un fichier, et le seau d'un chemin nu (null : seules les URL comptent). */
export const COLONNES_FICHIERS_FICHE: ReadonlyArray<{ colonne: string; seauDuCheminNu: string | null }> = [
  { colonne: 'logo_url', seauDuCheminNu: null },
  { colonne: 'profile_photo_url', seauDuCheminNu: null },
  { colonne: 'kbis_url', seauDuCheminNu: SEAU_DOCUMENTS },
  { colonne: 'insurance_url', seauDuCheminNu: SEAU_DOCUMENTS },
  { colonne: 'id_document_url', seauDuCheminNu: SEAU_DOCUMENTS },
  { colonne: 'id_document_verso_url', seauDuCheminNu: SEAU_DOCUMENTS },
]

/**
 * Valeurs qui désignent un fichier du compte, avec leur colonne : colonnes de fichiers de sa fiche (lue en select('*'),
 * une colonne absente en production est simplement absente), références du portfolio, photo de profil d'un particulier
 * (user_metadata).
 */
export function referencesDuCompte(fiche: Record<string, unknown> | null, userMetadata?: unknown): ReferenceFichier[] {
  const references: ReferenceFichier[] = []
  if (fiche) {
    for (const { colonne, seauDuCheminNu } of COLONNES_FICHIERS_FICHE) {
      references.push({ valeur: fiche[colonne], seauDuCheminNu, source: colonne })
    }
    if (Array.isArray(fiche.portfolio_photos)) {
      for (const photo of fiche.portfolio_photos as unknown[]) {
        const url = photo !== null && typeof photo === 'object' ? (photo as Record<string, unknown>).url : undefined
        references.push({ valeur: url, seauDuCheminNu: null, source: 'portfolio_photos' })
      }
    }
  }
  if (userMetadata !== null && typeof userMetadata === 'object') {
    references.push({
      valeur: (userMetadata as Record<string, unknown>).profile_photo_url,
      seauDuCheminNu: null,
      source: 'user_metadata.profile_photo_url',
    })
  }
  return references
}

/** Fichier désigné par une valeur : URL du stockage du projet dans un seau de dépôt, ou chemin nu du seau prévu. */
function fichierDesigne(reference: ReferenceFichier): { seau: string; chemin: string } | null {
  if (typeof reference.valeur !== 'string') return null
  const brute = reference.valeur.trim()
  if (!brute) return null
  if (!SCHEMA_URL.test(brute)) return reference.seauDuCheminNu ? { seau: reference.seauDuCheminNu, chemin: brute } : null
  for (const seau of SEAUX_DEPOT) {
    const chemin = cheminStockage(brute, seau)
    if (chemin) return { seau, chemin }
  }
  return null
}

/**
 * Chemins que désignent ces fiches (celles de la société d'un sous-compte), par seau : jamais effacés ni signalés avec
 * le compte. Un chemin nu est protégé dans les trois seaux, par prudence.
 */
export function cheminsDesignesParFiches(fiches: ReadonlyArray<Record<string, unknown>>): Map<string, Set<string>> {
  const designes = new Map<string, Set<string>>()
  for (const fiche of fiches) {
    for (const reference of referencesDuCompte(fiche)) {
      if (typeof reference.valeur === 'string' && reference.valeur.trim() && !SCHEMA_URL.test(reference.valeur.trim())) {
        for (const seau of SEAUX_DEPOT) ajouter(designes, seau, reference.valeur.trim())
        continue
      }
      const fichier = fichierDesigne(reference)
      if (fichier) ajouter(designes, fichier.seau, fichier.chemin)
    }
  }
  return designes
}

/** Parcourt les dossiers du compte, sous-dossiers et pages compris, dans le budget du relevé. */
async function parcourirDossiers(
  client: ClientStockage,
  dossiers: readonly DossierDuCompte[],
  budget: BudgetStockage,
  protegees: ReadonlyMap<string, ReadonlySet<string>>,
  releve: ReleveFichiers,
): Promise<EchecReleve | null> {
  let echec: EchecReleve | null = null
  let vague: Tache[] = dossiers.map((d) => ({ ...d, racine: d.dossier, profondeur: 0, offset: 0 }))
  while (vague.length > 0 && !echec) {
    const suivante: Tache[] = []
    await enParallele(vague, LISTAGES_SIMULTANES, async (tache) => {
      if (echec) return
      if (!peutRelever(budget)) {
        releve.nonParcourus.push(`${tache.seau}/${tache.dossier}/`)
        return
      }
      budget.utilises += 1
      let reponse: { data: unknown; error: ErreurStockage | null }
      try {
        reponse = await client.storage.from(tache.seau)
          .list(tache.dossier, { limit: TAILLE_PAGE_LISTE, offset: tache.offset, sortBy: { column: 'name', order: 'asc' } })
      } catch {
        echec = { ok: false, seau: tache.seau, operation: 'list', statut: null }
        return
      }
      if (reponse.error) {
        if (!seauAbsent(reponse.error)) echec = { ok: false, seau: tache.seau, operation: 'list', statut: statutDe(reponse.error) }
        return
      }
      const entrees = (Array.isArray(reponse.data) ? reponse.data : []) as EntreeListe[]
      for (const entree of entrees) {
        const chemin = `${tache.dossier}/${typeof entree.name === 'string' ? entree.name : ''}`
        if (!cheminSur(chemin, tache.racine)) {
          // Le nom n'est jamais écrit : seul son dossier parent, construit ici, va au journal.
          const parent = `${tache.seau}/${tache.dossier}/`
          releve.nomsRefuses.set(parent, (releve.nomsRefuses.get(parent) ?? 0) + 1)
          continue
        }
        if (estDossier(entree)) {
          if (tache.profondeur + 1 > PROFONDEUR_MAX) releve.nonParcourus.push(`${tache.seau}/${chemin}/`)
          else suivante.push({ seau: tache.seau, dossier: chemin, racine: tache.racine, profondeur: tache.profondeur + 1, offset: 0 })
          continue
        }
        if (protegees.get(tache.seau)?.has(chemin)) continue
        ajouter(releve.aEffacer, tache.seau, chemin)
      }
      // Page pleine : la suite du même dossier (les dossiers comptent dans la page).
      if (entrees.length >= TAILLE_PAGE_LISTE) suivante.push({ ...tache, offset: tache.offset + TAILLE_PAGE_LISTE })
    })
    vague = suivante
  }
  return echec
}

/**
 * Sessions de suivi que désigne l'index du compte (ses entrées, relevées avec ses dossiers) : chacune est lue et
 * retenue si son contenu, écrit par le serveur, la dit au compte. Une session absente n'a plus que son entrée, effacée ;
 * une session reprise par un autre compte (jeton rejoué après l'arrêt de la sienne) n'est pas à lui : seule son entrée
 * part ; une session illisible, ou non lue faute d'appels, reste et est signalée, avec son entrée d'index : retirée de
 * aEffacer, elle la rattache encore au compte (au-delà des entrées écrites au journal, plus rien d'autre ne le ferait).
 */
async function releverSessionsSuivi(
  client: ClientStockage, userId: string, budget: BudgetStockage, releve: ReleveFichiers,
): Promise<EchecReleve | null> {
  const prefixe = `${DOSSIER_INDEX_SUIVI}/${userId}/`
  const entrees = releve.aEffacer.get(BUCKET_SUIVI)
  const jetons = [...(entrees ?? [])]
    .filter((chemin) => chemin.startsWith(prefixe))
    .map((chemin) => chemin.slice(prefixe.length))
    .filter((nom) => TRACKING_TOKEN_PATTERN.test(nom))
    .sort((a, b) => a.localeCompare(b))
  const nonVerifiee = (jeton: string, session: string) => {
    releve.suiviNonVerifie.push(`${BUCKET_SUIVI}/${session}`)
    entrees?.delete(`${prefixe}${jeton}`)
  }
  let echec: EchecReleve | null = null
  await enParallele(jetons, LISTAGES_SIMULTANES, async (jeton) => {
    if (echec) return
    const session = cheminSessionSuivi(jeton)
    if (!peutRelever(budget)) {
      nonVerifiee(jeton, session)
      return
    }
    budget.utilises += 1
    let reponse: { data: { text: () => Promise<string> } | null; error: ErreurStockage | null }
    try {
      reponse = await client.storage.from(BUCKET_SUIVI).download(session)
    } catch {
      echec = { ok: false, seau: BUCKET_SUIVI, operation: 'download', statut: null }
      return
    }
    if (reponse.error || !reponse.data) {
      if (reponse.error && !(await telechargementAbsent(reponse.error))) {
        echec = { ok: false, seau: BUCKET_SUIVI, operation: 'download', statut: statutDe(reponse.error) }
      }
      return // session déjà effacée : seule son entrée d'index reste
    }
    let proprietaire: unknown
    try {
      proprietaire = (JSON.parse(await reponse.data.text()) as Record<string, unknown>)[CHAMP_PROPRIETAIRE_SUIVI]
    } catch {
      nonVerifiee(jeton, session) // illisible : rien ne prouve qu'elle est au compte
      return
    }
    if (proprietaire === userId) ajouter(releve.aEffacer, BUCKET_SUIVI, session)
  })
  return echec
}

/** L'objet existe-t-il ? null : pas vérifiable (plafond atteint, erreur du stockage). */
async function objetExiste(client: ClientStockage, seau: string, chemin: string, budget: BudgetStockage): Promise<boolean | null> {
  if (!peutRelever(budget)) return null
  budget.utilises += 1
  const coupure = chemin.lastIndexOf('/')
  const nom = chemin.slice(coupure + 1)
  try {
    const { data, error } = await client.storage.from(seau)
      .list(chemin.slice(0, coupure), { limit: TAILLE_PAGE_LISTE, offset: 0, search: nom })
    if (error) return seauAbsent(error) ? false : null
    return ((Array.isArray(data) ? data : []) as EntreeListe[]).some((entree) => entree.name === nom && !estDossier(entree))
  } catch {
    return null
  }
}

/**
 * Fichiers que désignent les colonnes du compte hors de ses dossiers : à vérifier par le support, jamais effacés. Seuls
 * restent ceux au format des noms du stockage, hors des chemins protégés, qui existent (ou dont l'existence n'a pas pu
 * être vérifiée : signalés par prudence).
 */
async function releverReferences(
  client: ClientStockage,
  dossiers: readonly DossierDuCompte[],
  references: ReadonlyArray<ReferenceFichier>,
  protegees: ReadonlyMap<string, ReadonlySet<string>>,
  budget: BudgetStockage,
  releve: ReleveFichiers,
): Promise<void> {
  const candidats = new Map<string, FichierAVerifier>()
  for (const reference of references) {
    const fichier = fichierDesigne(reference)
    if (!fichier || !cheminAuFormatDuStockage(fichier.chemin)) continue
    // Sous ses dossiers : effacé par le parcours (ou signalé avec son dossier s'il n'a pas été parcouru).
    if (dossiers.some((d) => d.seau === fichier.seau && fichier.chemin.startsWith(`${d.dossier}/`))) continue
    if (protegees.get(fichier.seau)?.has(fichier.chemin)) continue
    const cle = `${fichier.seau}/${fichier.chemin}`
    const candidat = candidats.get(cle) ?? { ...fichier, colonnes: new Set<string>() }
    candidat.colonnes.add(reference.source)
    candidats.set(cle, candidat)
  }
  await enParallele([...candidats.entries()], LISTAGES_SIMULTANES, async ([cle, candidat]) => {
    if (await objetExiste(client, candidat.seau, candidat.chemin, budget) === false) return
    releve.aVerifier.set(cle, candidat)
  })
}

/**
 * Relevé des fichiers du compte, AVANT toute suppression et en lecture seule : ses dossiers d'abord (index du suivi GPS
 * compris), puis les sessions de suivi que désigne son index, puis les fichiers à vérifier que désignent ses colonnes.
 * { ok: false } au premier échec du stockage (seau absent mis à part) : la route refuse alors la suppression.
 */
export async function releverFichiersDuCompte(
  client: ClientStockage,
  compte: CompteFichiers,
  budget: BudgetStockage,
  options: OptionsReleve = {},
): Promise<ResultatReleve> {
  const dossiers = dossiersDuCompte(compte)
  const protegees = options.protegees ?? new Map<string, ReadonlySet<string>>()
  const releve: ReleveFichiers = {
    aEffacer: new Map(), aVerifier: new Map(), nonParcourus: [], nomsRefuses: new Map(), suiviNonVerifie: [],
  }

  const echecDossiers = await parcourirDossiers(client, dossiers, budget, protegees, releve)
  if (echecDossiers) return echecDossiers
  const echecSuivi = await releverSessionsSuivi(client, compte.userId, budget, releve)
  if (echecSuivi) return echecSuivi
  await releverReferences(client, dossiers, options.references ?? [], protegees, budget, releve)
  return { ok: true, releve }
}

/** Le fichier est-il désigné, par la même adresse, par une fiche autre que `ficheId` ? null : pas vérifiable. */
async function designeParUneAutreFiche(client: ClientBase, fichier: FichierAVerifier, ficheId: string | null): Promise<boolean | null> {
  const [origine] = originesSupabase()
  // Chemin nu (pièces depuis le 28/10/2026) et URL publique (logo, photo) : les deux formes que les routes écrivent.
  // Chemin au format du stockage et origine du projet : aucun guillemet ni séparateur du filtre.
  const formes = [fichier.chemin, ...(origine ? [`${origine}/storage/v1/object/public/${fichier.seau}/${fichier.chemin}`] : [])]
  const filtre = COLONNES_RECOUPEES.flatMap((colonne) => formes.map((forme) => `${colonne}.eq."${forme}"`)).join(',')
  try {
    let requete = client.from('profiles_artisan').select('id').or(filtre)
    if (ficheId) requete = requete.neq('id', ficheId)
    const { data, error } = await requete.limit(1)
    if (error || !Array.isArray(data)) return null
    return data.length > 0
  } catch {
    return null
  }
}

/**
 * Retire des fichiers à vérifier ceux qu'une autre fiche désigne encore par la même adresse : ils ne sont pas au compte,
 * ou plus seulement à lui, et le support n'a pas à les effacer. Lecture seule de la base, une requête par fichier, AVANT
 * toute suppression ; une lecture en échec laisse le fichier à vérifier (le support recoupe à la main, alerte 8 de
 * docs/conformite/sentry-alerts.md, qui couvre aussi les autres comptes et les autres tables).
 */
export async function retirerFichiersDesignesAilleurs(client: ClientBase, releve: ReleveFichiers, ficheId: string | null): Promise<void> {
  for (const [cle, fichier] of [...releve.aVerifier]) {
    if (await designeParUneAutreFiche(client, fichier, ficheId)) releve.aVerifier.delete(cle)
  }
}

/** Nombre de fichiers relevés à effacer. */
export function nombreAEffacer(releve: ReleveFichiers): number {
  let total = 0
  for (const chemins of releve.aEffacer.values()) total += chemins.size
  return total
}

type SortReste = 'enEchec' | 'horsPlafond'

/**
 * Efface ces chemins d'un seau par lots de TAILLE_LOT_EFFACEMENT, tant que le budget le permet ; un lot refusé ou levé
 * n'arrête pas les suivants. Rend les chemins restés, avec leur sort, déjà portés au bilan.
 */
async function effacerParLots(
  client: ClientStockage, seau: string, chemins: readonly string[], budget: BudgetStockage, bilan: BilanEffacement,
): Promise<Map<string, SortReste>> {
  const restes = new Map<string, SortReste>()
  for (let debut = 0; debut < chemins.length; debut += TAILLE_LOT_EFFACEMENT) {
    const lot = chemins.slice(debut, debut + TAILLE_LOT_EFFACEMENT)
    let sort: SortReste | null = null
    if (peutEffacer(budget)) {
      budget.utilises += 1
      try {
        const { error } = await client.storage.from(seau).remove(lot)
        if (error) sort = 'enEchec'
      } catch {
        sort = 'enEchec'
      }
    } else {
      sort = 'horsPlafond'
    }
    if (sort === null) {
      bilan.effaces += lot.length
      continue
    }
    for (const chemin of lot) restes.set(chemin, sort)
    bilan[sort].push(...lot.map((c) => `${seau}/${c}`))
  }
  return restes
}

/**
 * Effacement des fichiers relevés, APRÈS la suppression du compte : seau par seau, par lots de TAILLE_LOT_EFFACEMENT,
 * tant que le budget le permet. Un lot refusé ou levé n'arrête pas les suivants ; ses chemins sont rendus en échec.
 * Suivi GPS : les sessions d'abord, puis les entrées d'index ; l'entrée d'une session restée (lot refusé, plafond)
 * n'est pas essayée et suit le sort de sa session au bilan : elle la rattache encore au compte.
 */
export async function effacerFichiersReleves(
  client: ClientStockage, releve: ReleveFichiers, budget: BudgetStockage,
): Promise<BilanEffacement> {
  const bilan: BilanEffacement = { effaces: 0, enEchec: [], horsPlafond: [] }
  // Ordre fixe des seaux (dépôts, puis suivi GPS) et des chemins : des lots qui ne dépendent pas de l'ordre du relevé.
  const ordre = [...SEAUX_DEPOT, BUCKET_SUIVI]
  const rang = (seau: string) => (ordre.includes(seau) ? ordre.indexOf(seau) : ordre.length)
  const seaux = [...releve.aEffacer.keys()].sort((a, b) => rang(a) - rang(b) || a.localeCompare(b))
  for (const seau of seaux) {
    const chemins = [...(releve.aEffacer.get(seau) ?? [])].sort((a, b) => a.localeCompare(b))
    if (seau !== BUCKET_SUIVI) {
      await effacerParLots(client, seau, chemins, budget, bilan)
      continue
    }
    // Sessions {jeton}.json à la racine du seau, entrées d'index sous proprietaires/{compte}/.
    const sessionsRestees = await effacerParLots(client, seau, chemins.filter((c) => !c.includes('/')), budget, bilan)
    const entrees: string[] = []
    for (const entree of chemins.filter((c) => c.includes('/'))) {
      const sort = sessionsRestees.get(`${entree.slice(entree.lastIndexOf('/') + 1)}.json`)
      if (sort) bilan[sort].push(`${seau}/${entree}`)
      else entrees.push(entree)
    }
    await effacerParLots(client, seau, entrees, budget, bilan)
  }
  return bilan
}

const ENCODEUR = new TextEncoder()
const octetsJson = (valeur: unknown): number => ENCODEUR.encode(JSON.stringify(valeur)).length

/**
 * Liste du journal : les premières entrées, CHEMINS_JOURNAL_MAX au plus et TAILLE_LISTE_JOURNAL_MAX octets au plus (en
 * JSON) ; coupée, elle finit par « … et N de plus, non listés » (le support les retrouve par la requête de lecture de
 * docs/conformite/sentry-alerts.md).
 */
function listeJournal(entrees: readonly string[]): string[] {
  const liste: string[] = []
  let taille = 2 // crochets
  for (const entree of entrees) {
    const place = octetsJson(entree) + 1 // virgule
    if (liste.length === CHEMINS_JOURNAL_MAX || taille + place > TAILLE_LISTE_JOURNAL_MAX) break
    liste.push(entree)
    taille += place
  }
  const reste = entrees.length - liste.length
  return reste > 0 ? [...liste, `… et ${reste} de plus, non listés`] : liste
}

/**
 * Ce qui reste dans le stockage après l'effacement, pour la réponse 207 et le journal d'erreur ; null : rien. Chaque
 * catégorie donne de quoi agir au support : chemins, colonnes qui désignent un fichier à vérifier, dossiers (non
 * parcourus, parents des noms refusés), sessions de suivi non vérifiées. Journal à plat (JournalRestes) : chaque
 * catégorie est une liste de chaînes, sous sa propre clé.
 */
export function restesFichiers(releve: ReleveFichiers, bilan: BilanEffacement): RestesFichiers | null {
  const parOrdre = (a: string, b: string) => a.localeCompare(b)
  // « seau/chemin (colonne, colonne) » : un nom du stockage n'a ni espace ni parenthèse (cheminAuFormatDuStockage).
  const aVerifier = [...releve.aVerifier.values()]
    .map((fichier) => `${fichier.seau}/${fichier.chemin} (${[...fichier.colonnes].sort(parOrdre).join(', ')})`)
    .sort(parOrdre)
  const nomsRefuses = [...releve.nomsRefuses.values()].reduce((total, nombre) => total + nombre, 0)
  const suivi = [...releve.suiviNonVerifie].sort(parOrdre)
  const nonParcourus = [...releve.nonParcourus].sort(parOrdre)
  // Un dossier non parcouru compte pour un : son contenu n'est pas connu, une réponse 207 ne dit jamais 0. Une session
  // non vérifiée compte pour deux : elle et son entrée d'index, gardée.
  const restants = bilan.enEchec.length + bilan.horsPlafond.length + aVerifier.length + nomsRefuses + suivi.length * 2
    + nonParcourus.length
  if (restants === 0) return null
  return {
    restants,
    journal: {
      fichiersRestants: restants,
      ...(bilan.enEchec.length > 0 ? { fichiersEnEchec: listeJournal([...bilan.enEchec].sort(parOrdre)) } : {}),
      ...(bilan.horsPlafond.length > 0 ? { fichiersHorsPlafond: listeJournal([...bilan.horsPlafond].sort(parOrdre)) } : {}),
      ...(aVerifier.length > 0 ? { fichiersAVerifier: listeJournal(aVerifier) } : {}),
      ...(nonParcourus.length > 0 ? { fichiersDossiersNonParcourus: listeJournal(nonParcourus) } : {}),
      ...(nomsRefuses > 0 ? {
        fichiersNomsRefusesNombre: nomsRefuses,
        fichiersNomsRefusesDossiers: listeJournal([...releve.nomsRefuses.keys()].sort(parOrdre)),
      } : {}),
      ...(suivi.length > 0 ? { fichiersSessionsSuiviNonVerifiees: listeJournal(suivi) } : {}),
    },
  }
}
