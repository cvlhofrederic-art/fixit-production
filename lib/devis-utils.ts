// ═══════════════════════════════════════════════
// HELPERS for DevisFactureForm
// Extracted from components/DevisFactureForm.tsx
// ═══════════════════════════════════════════════

import type { ProductLine } from '@/lib/devis-types'
import { UNITE_VALUES } from '@/lib/devis-types'
import type { Locale } from '@/lib/i18n/config'

/**
 * Identité STABLE d'un document (UUID v4). Générée une seule fois à la création
 * d'un devis/facture, immuable de brouillon → émis. Sert de clé d'upsert serveur
 * (onConflict='id', cf. app/api/devis/sync/route.ts) ET de clé localStorage.
 * Le format DOIT être un UUID valide (le schéma Zod `devisSyncSchema` le valide),
 * y compris le fallback pour les WebViews Capacitor anciens sans crypto.randomUUID.
 * Conséquence : un brouillon n'a PAS de numéro (numéro légal tiré de
 * next_doc_number UNIQUEMENT à la validation) et deux brouillons ne peuvent
 * jamais s'écraser via un numéro réémis.
 */
export function stableDocId(): string {
  // WebCrypto uniquement (PRNG fort) : crypto.randomUUID en priorité, sinon
  // construction d'un UUID v4 via crypto.getRandomValues (dispo bien plus
  // largement, y compris WebViews Capacitor anciens). Aucun Math.random.
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const b = crypto.getRandomValues(new Uint8Array(16))
      b[6] = (b[6] & 0x0f) | 0x40 // version 4
      b[8] = (b[8] & 0x3f) | 0x80 // variant RFC 4122
      const h = Array.from(b, (x) => x.toString(16).padStart(2, '0'))
      return `${h[0]}${h[1]}${h[2]}${h[3]}-${h[4]}${h[5]}-${h[6]}${h[7]}-${h[8]}${h[9]}-${h[10]}${h[11]}${h[12]}${h[13]}${h[14]}${h[15]}`
    }
  } catch { /* environnement sans WebCrypto (très improbable) : fallback ci-dessous */ }
  // Dernier recours : horodatage + compteur de module (unicité intra-session).
  // Pas de Math.random (PRNG faible). Cas quasi-mort : tout WebView cible a WebCrypto.
  _idFallbackCounter = (_idFallbackCounter + 1) % 0xffffff
  const t = Date.now().toString(16).padStart(12, '0').slice(-12)
  const c = _idFallbackCounter.toString(16).padStart(6, '0')
  return `${t.slice(0, 8)}-${t.slice(8, 12)}-4${c.slice(0, 3)}-8${c.slice(3, 6)}-${t.slice(0, 8)}${c.slice(0, 4)}`
}
let _idFallbackCounter = 0

/**
 * Vrai si `id` est un identifiant de document CANONIQUE — un UUID, tel que
 * généré par stableDocId(). Les documents LEGACY (créés avant la refonte
 * stableDocId) portent un `id` horodaté `Date.now()` (ex "1779539827817") ou
 * vide : ce ne sont PAS des id canoniques et doivent être identifiés par leur
 * `docNumber` côté sync.
 *
 * /api/devis/sync s'en sert pour (a) choisir la clé d'upsert — UUID →
 * onConflict='id', sinon → numero — et (b) ne JAMAIS écrire une valeur non-UUID
 * dans la colonne `uuid` de la DB (sinon Postgres 22P02). Sans ce garde, le
 * schéma Zod `devisSyncSchema` rejetait ces id legacy → sync de TOUS les docs
 * legacy refusée côté client (« Document invalide — sync refusée :
 * doc.id: id doit être un UUID valide »).
 *
 * Regex UUID générique 8-4-4-4-12 (toutes versions) : couvre crypto.randomUUID
 * (v4) ET le fallback v4 de stableDocId, et correspond à ce que le type `uuid`
 * PostgreSQL accepte.
 */
export function isStableDocId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
}

/**
 * Vrai si `id` est un identifiant HISTORIQUE de document : l'horodatage `Date.now()` des documents créés avant
 * stableDocId(), que la conversion d'un devis en facture et le duplicata (hors société BTP) donnaient jusqu'au
 * 19/12/2026. La synchro les retrouve par leur numéro ; la copie du navigateur enregistrée en base (raw_data.id)
 * le porte.
 */
export function isLegacyDocId(id: unknown): id is string {
  return typeof id === 'string' && /^\d{10,16}$/.test(id)
}

/**
 * Clé d'identité d'un document pour dédup / match / suppression côté UI :
 * `id` stable en priorité (un brouillon n'a PAS de numéro), fallback `docNumber`
 * pour les docs legacy sans id. Chaîne vide seulement si aucun des deux (ne
 * devrait pas arriver : tout doc créé après la refonte porte un id stable).
 */
export function docIdentityKey(
  d: { id?: string | null; docNumber?: string | null } | null | undefined,
): string {
  const num = (d?.docNumber as string) || ''
  // Numéro DÉFINITIF (DEV-/FACT-/AC-/AV-…, tout sauf brouillon BR-) → identité
  // par NUMÉRO. Un même document émis présent à la fois en cache localStorage
  // (id legacy horodaté non-UUID, cf. #352) ET en base (UUID) ne doit pas
  // apparaître en double : la dédup par id les voyait différents (incident
  // doublons factures 2026-06-05). Le numéro légal est unique par série/artisan.
  if (num && !/^BR-/i.test(num)) return num
  // Brouillon (BR- ou sans numéro légal) : identité par id stable, repli numéro.
  return (d?.id as string) || num || ''
}

/** Options de fusion des listes de documents (dedupeDocsByIdentity). */
export interface OptionsFusionDocuments {
  /**
   * Sociétés BTP : deux documents d'identifiants stables (UUID) différents sont deux documents, même s'ils portent le
   * même numéro définitif (par exemple un numéro attribué hors connexion par le navigateur, puis le même par le
   * serveur) : les deux restent. Sans l'option (artisan) : fusion d'origine, le numéro définitif fait l'identité.
   */
  conserverIdsDistincts?: boolean
}

/**
 * Options de fusion selon le rôle du compte (orgRole du tableau de bord, ou app_metadata.role) : l'option BTP n'est
 * donnée qu'au rôle pro_societe (audit des fondations BTP du 11/11/2026, constat documents-cycle-1).
 */
export function optionsFusionPourRole(role: string | null | undefined): OptionsFusionDocuments | undefined {
  return role === 'pro_societe' ? { conserverIdsDistincts: true } : undefined
}

type DocumentIdentifiable = { id?: string | null; docNumber?: string | null; status?: string | null }

/** Numéro définitif d'un document (tout sauf brouillon BR-), ou ''. */
const numeroDefinitif = (d: DocumentIdentifiable | null | undefined): string => {
  const n = (d?.docNumber as string) || ''
  return n && !/^BR-/i.test(n) ? n : ''
}

/**
 * Même document, pour les actions d'une liste (statut, case à cocher, suppression). Option conserverIdsDistincts
 * (sociétés BTP) : deux identifiants stables (UUID) différents désignent deux documents, même au même numéro, comme
 * dans la fusion. Sans l'option : identité d'origine (docIdentityKey : le numéro définitif fait l'identité).
 */
export function memeDocument(
  a: DocumentIdentifiable | null | undefined,
  b: DocumentIdentifiable | null | undefined,
  options?: OptionsFusionDocuments,
): boolean {
  if (options?.conserverIdsDistincts === true && isStableDocId(a?.id) && isStableDocId(b?.id)) return a?.id === b?.id
  const cle = docIdentityKey(a)
  return Boolean(cle) && cle === docIdentityKey(b)
}

/**
 * Sociétés BTP : un AUTRE document de `documents`, non annulé, porte-t-il le même numéro définitif que `doc` ? Après la
 * fusion BTP, deux documents distincts peuvent porter le même numéro ; une action que le serveur rattache au seul numéro
 * (annulation, devis accepté ou refusé) toucherait alors l'autre document en base (relecture adverse du lot
 * numérotation, 16/11/2026). Un document annulé ne compte pas : le serveur refuse déjà toute action sur lui.
 */
export function numeroPorteParUnAutreDocument(doc: DocumentIdentifiable, documents: readonly DocumentIdentifiable[]): boolean {
  const numero = numeroDefinitif(doc)
  if (!numero) return false
  return documents.some(d =>
    d !== doc &&
    numeroDefinitif(d) === numero &&
    !(d.id && d.id === doc.id) &&
    d.status !== 'cancelled' && d.status !== 'annule',
  )
}

/** Brouillon (statut vide, 'brouillon' ou 'draft'), au sens du filtre des documents émis (isEmittedDoc, lib/document-sync.ts). */
const estBrouillon = (d: unknown): boolean => {
  const statut = (d as DocumentIdentifiable | null)?.status || ''
  return !statut || statut === 'brouillon' || statut === 'draft'
}

type VersionDeBrouillon = {
  status?: string | null; savedAt?: string | null; versionBrouillon?: number | null; chantierId?: string | null
}

/** Numéro de version d'un brouillon ; sa date d'enregistrement s'il date d'avant ce numéro (27/12/2026), 0 sans date. */
export const numeroDeVersion = (d: unknown): number => {
  const { versionBrouillon, savedAt } = (d ?? {}) as VersionDeBrouillon
  return versionBrouillon || Date.parse(savedAt ?? '') || 0
}

/** Brouillon tel que la base l'a rendu : « draft » est son mot. Écrit ici, il est « brouillon » ; un duplicata n'a pas d'état. */
export const brouillonDeLaBase = (d: unknown): boolean => ((d ?? {}) as VersionDeBrouillon).status === 'draft'

/**
 * Numéro de la version qui remplace celles-ci : l'heure de l'appareil, ou une seconde après elles quand cette heure retarde.
 * Deux appareils n'ont pas la même, et la leur se corrige : une version tirée d'une autre a toujours un numéro plus grand.
 */
export const versionSuivante = (...remplacees: unknown[]): number => Math.max(Date.now(), ...remplacees.map((d) => numeroDeVersion(d) + 1000))

/**
 * La copie de ce navigateur est-elle plus récente que la base ? Seul un numéro plus grand le dit : à numéro égal, la base peut
 * connaître un autre chantier ; sans numéro, la date de deux appareils ne dit pas quelle version est tirée de l'autre.
 */
const devanceLaBase = (copie: unknown, base: unknown): boolean => ((copie as VersionDeBrouillon).versionBrouillon || 0) > numeroDeVersion(base)

/**
 * Option BTP : de deux versions du même document, celle qui reste. L'entrante, sauf :
 *  - un brouillon face au document ÉMIS de même identifiant. L'émission est sans retour (le serveur refuse le passage d'émis
 *    à brouillon) : un brouillon en base face à la copie émise du navigateur est une émission dont l'enregistrement a échoué.
 *    Le remplacer effaçait du navigateur le document émis (numéro consommé, PDF peut-être remis au client), et le renvoi des
 *    avoirs restés hors base ne le retrouvait plus (relecture du 09/12/2026) ;
 *  - un brouillon face à une version plus récente de lui-même. Page rechargée en pleine saisie, ou réseau coupé : la dernière
 *    frappe n'existe que dans ce navigateur, et la version de la base la remplaçait. À l'inverse, la vieille copie de ce
 *    navigateur revenait dans la liste après la version d'un autre appareil.
 */
const versionGardee = <T>(entrant: T, enPlace: T): T => {
  const id = (entrant as DocumentIdentifiable | null)?.id
  if (!id || id !== (enPlace as DocumentIdentifiable | null)?.id || !estBrouillon(entrant)) return entrant
  if (!estBrouillon(enPlace)) return enPlace
  if (brouillonDeLaBase(entrant)) {
    if (brouillonDeLaBase(enPlace) || !devanceLaBase(enPlace, entrant)) return entrant
    // L'écran Chantiers rattache un devis en base, sans passer par l'éditeur : la copie gardée l'en détacherait une fois rouverte.
    const { chantierId } = entrant as VersionDeBrouillon
    return chantierId ? { ...enPlace, chantierId } : enPlace
  }
  const reste = brouillonDeLaBase(enPlace) ? !devanceLaBase(entrant, enPlace) : numeroDeVersion(enPlace) > numeroDeVersion(entrant)
  if (reste) return enPlace
  // La même version, relue dans ce navigateur : le chantier que la liste tient de la base remplace celui de la copie. Une
  // copie sans chantier n'en envoie aucun : elle laisse à la base le sien, qui a pu changer depuis.
  const { chantierId } = enPlace as VersionDeBrouillon
  const memeVersion = numeroDeVersion(enPlace) === numeroDeVersion(entrant)
  return memeVersion && chantierId && (entrant as VersionDeBrouillon).chantierId ? { ...entrant, chantierId } : entrant
}

/**
 * Fusionne deux listes de documents par identité stable (docIdentityKey) :
 * `incoming` prime sur `existing` à clé égale, l'ordre de `existing` est
 * préservé, et les entrées de `incoming` absentes sont ajoutées. Les docs sans
 * identité ne sont jamais fusionnés (clé de repli unique). Mutualise la dédup
 * du merge cloud (dashboard) ET du refresh localStorage des listes V5.
 * Option `conserverIdsDistincts` (sociétés BTP) : voir OptionsFusionDocuments ; un brouillon n'y remplace jamais le
 * document émis de même identifiant, ni une version plus récente de lui-même (versionGardee).
 */
export function dedupeDocsByIdentity<T>(existing: T[], incoming: T[], options?: OptionsFusionDocuments): T[] {
  // Deux docs sont le MÊME document s'ils partagent un id stable OU un numéro
  // DÉFINITIF (DEV-/FACT-/AC-/AV-). Couvre les deux cas de fusion :
  //  - brouillon → émis : même id, le numéro légal est attribué à la validation ;
  //  - cache localStorage (id legacy horodaté non-UUID, cf. #352) vs DB (UUID) :
  //    même numéro légal → évite les DOUBLONS (incident 2026-06-05).
  // `incoming` prime à identité égale ; l'ordre d'`existing` est préservé ; les
  // docs sans identité (ni id ni numéro définitif) ne fusionnent jamais.
  const result: T[] = []
  const byId = new Map<string, number>()
  const byNum = new Map<string, number>()
  // Option BTP : tous les emplacements de chaque numéro définitif (deux documents distincts peuvent le porter).
  const conserverIdsDistincts = options?.conserverIdsDistincts === true
  const emplacementsParNumero = new Map<string, number[]>()
  const idOf = (d: T): string => ((d as { id?: string | null })?.id as string) || ''
  const numOf = (d: T): string => {
    const n = ((d as { docNumber?: string | null })?.docNumber as string) || ''
    return n && !/^BR-/i.test(n) ? n : ''
  }
  // Emplacement du document qui porte déjà ce numéro définitif, ou -1.
  // Sans l'option : le dernier document de ce numéro (fusion d'origine).
  // Option BTP : un document d'identifiant stable ne rejoint jamais un document d'un AUTRE identifiant stable (deux
  // documents distincts, gardés tous les deux) ; une copie à identifiant historique (non UUID) ou sans identifiant
  // rejoint le document de ce numéro s'il est seul (doublons du 05/06/2026), sinon elle reste à part plutôt que d'en
  // remplacer un au hasard.
  const parNumero = (num: string, id: string): number => {
    if (!num) return -1
    if (!conserverIdsDistincts) return byNum.has(num) ? byNum.get(num)! : -1
    const candidats = (emplacementsParNumero.get(num) ?? []).filter(i => numOf(result[i]) === num)
    if (!isStableDocId(id)) return candidats.length === 1 ? candidats[0] : -1
    const memeDocument = candidats.find(i => {
      const autre = idOf(result[i])
      return !isStableDocId(autre) || autre === id
    })
    return memeDocument ?? -1
  }
  const upsert = (d: T) => {
    const id = idOf(d)
    const num = numOf(d)
    let idx = id && byId.has(id) ? byId.get(id)! : parNumero(num, id)
    if (idx >= 0) {
      // incoming prime à identité égale, sauf (option BTP) un brouillon face au document émis ou à une version plus récente
      result[idx] = conserverIdsDistincts ? versionGardee(d, result[idx]) : d
    } else {
      idx = result.length
      result.push(d)
    }
    if (id) byId.set(id, idx)
    if (num) {
      byNum.set(num, idx)
      const emplacements = emplacementsParNumero.get(num) ?? []
      if (!emplacements.includes(idx)) emplacements.push(idx)
      emplacementsParNumero.set(num, emplacements)
    }
  }
  for (const d of existing) upsert(d)
  for (const d of incoming) upsert(d)
  return result
}

/**
 * Extrait un entier comparable depuis un docNumber type "DEV-2026-003" ou "FACT-2026-012".
 * Permet le tri "du plus récent émis au plus ancien émis" basé sur le numéro de séquence
 * (et non sur created_at, qui peut être trompé par un document recréé tardivement).
 *
 * Les docs sans numéro valide (brouillons "BR-1779..." ou autres) reçoivent MAX_SAFE_INTEGER
 * et apparaissent en tête d'une liste triée descendante (action requise).
 */
export const getDocSeq = (doc: { docNumber?: string }): number => {
  const m = (doc.docNumber || '').match(/-(\d{4})-(\d+)$/)
  if (!m) return Number.MAX_SAFE_INTEGER
  return parseInt(m[1], 10) * 1000000 + parseInt(m[2], 10)
}

/**
 * Horodatage de récence d'un document (ms epoch) pour le tri « du plus récent au
 * plus ancien ». Basé sur l'émission réelle : sentAt → savedAt → docDate.
 *
 * À utiliser à la place de getDocSeq pour TRIER quand des séries indépendantes
 * coexistent : AC- (acomptes) a son propre compteur repartant à 1, donc comparer
 * la séquence AC-2026-002 (2) à FACT-2026-017 (17) est faux — l'acompte récent
 * se retrouvait en bas de liste. getDocSeq reste utile en départage (même date).
 */
export const getDocTime = (doc: { sentAt?: string; savedAt?: string; docDate?: string }): number => {
  const ts = doc.sentAt || doc.savedAt || doc.docDate || ''
  const t = ts ? Date.parse(ts) : NaN
  return Number.isFinite(t) ? t : 0
}

/** Extrait le préfixe de série d'un numéro de doc (ex: 'FACT', 'AC', 'AV', 'BR', 'DEV').
 *  Retourne '' si le format `<PREFIX>-<YEAR>-<SEQ>` n'est pas reconnu. */
export const getDocSeries = (doc: { docNumber?: string }): string => {
  const m = (doc.docNumber || '').match(/^([A-Z]+)-\d{4}-\d+$/)
  return m ? m[1] : ''
}

/**
 * Comparator « du plus récent au plus ancien » pour les listes Devis/Factures.
 *
 * Au sein d'une **même série** (FACT vs FACT, AC vs AC, …) : `getDocSeq` DESC.
 * Les numéros d'une même série sont émis dans l'ordre, donc le seq DESC
 * correspond à l'attente utilisateur (FACT-2026-004 au-dessus de FACT-2026-003).
 *
 * Entre **séries différentes** (AC vs FACT) : `getDocTime` DESC puis seq tiebreak.
 * Évite qu'un acompte récent AC-2026-002 (séq 2) ne tombe sous une vieille
 * FACT-2026-017 (séq 17) — les compteurs étant indépendants par série.
 */
export const compareDocsForList = (
  a: { docNumber?: string; sentAt?: string; savedAt?: string; docDate?: string },
  b: { docNumber?: string; sentAt?: string; savedAt?: string; docDate?: string },
): number => {
  const seriesA = getDocSeries(a)
  const seriesB = getDocSeries(b)
  if (seriesA && seriesA === seriesB) {
    return getDocSeq(b) - getDocSeq(a)
  }
  return getDocTime(b) - getDocTime(a) || getDocSeq(b) - getDocSeq(a)
}

/** Convertit la valeur stockée en affichage PDF lisible (m2→m², m3→m³) */
export const formatUnitForPdf = (unit: string, customUnit?: string): string => {
  if (unit === 'autre') return customUnit || 'u'
  if (unit === 'm2' || unit === 'm²') return 'm²'
  if (unit === 'm3' || unit === 'm³') return 'm³'
  return unit || 'u'
}

/** Résout l'unité effective d'une ligne (gère 'autre' + rétrocompat anciens formats) */
export const resolveLineUnit = (line: ProductLine): string => {
  if (line.unit === 'autre') return line.customUnit || 'u'
  return line.unit || 'u'
}

/** Pour le select : si la valeur existante n'est pas dans la liste, traiter comme 'autre' */
export const getSelectValue = (line: ProductLine): string => {
  const legacyMap: Record<string, string> = {
    'm²': 'm2', 'm³': 'm3', 'forfait': 'f', 'tonne': 't',
  }
  const mapped = legacyMap[line.unit] || line.unit
  if (UNITE_VALUES.has(mapped)) return mapped
  return 'autre'
}

/**
 * Normalise un nom (personne ou entreprise) ALL CAPS en Title Case lisible.
 * Cas typique : data SIRENE qui renvoie "FREDERIC NEIVA CARVALHO" → "Frédéric Neiva Carvalho".
 * (Les accents ne peuvent pas être restaurés à partir d'une chaîne sans accents : voir
 *  `restoreCommonAccents` ci-dessous pour les substitutions sûres FR/PT.)
 *
 * Préserve les acronymes courts (≤ 3 caractères : "JCB", "JF", "SAS", "EURL"…).
 * Conserve la casse si la chaîne n'est PAS toute en majuscules (déjà bien formatée).
 */
export function titleCaseName(name: string): string {
  if (!name) return name
  // Si déjà mixte (pas tout en majuscules) → on ne touche pas
  if (name !== name.toUpperCase()) return name
  const lowerWords = new Set(['de', 'da', 'do', 'du', 'des', 'le', 'la', 'les', 'l', 'el', 'en', 'et', 'au', 'aux', 'sur', 'von', 'van'])
  const keepUpper = new Set(['SARL', 'EURL', 'SAS', 'SASU', 'SA', 'SCI', 'SCM', 'EI', 'AE', 'EI/AE', 'LDA', 'SA.', 'BTP', 'TP', 'JC', 'JCB', 'JF', 'JM', 'JP', 'JL'])
  return name.split(/(\s+|-|,\s*)/g).map((part, idx) => {
    const t = part.trim()
    if (!t || /^[\s,-]+$/.test(part)) return part
    // Acronymes courts (≤3 lettres) ou listés → garder UPPER
    if (keepUpper.has(t) || (t.length <= 2 && /^[A-Z]+$/.test(t))) return t
    const lo = t.toLowerCase()
    if (idx > 0 && lowerWords.has(lo)) return lo
    return restoreCommonAccents(lo.charAt(0).toUpperCase() + lo.slice(1))
  }).join('')
}

/**
 * Restaure quelques accents FR/PT courants pour les prénoms et villes.
 * Ne couvre pas tous les cas — c'est un best-effort sur les noms les plus fréquents.
 * Préfère extension à la liste plutôt que dictionnaire complet (perf + simplicité).
 */
function restoreCommonAccents(s: string): string {
  const map: Record<string, string> = {
    'Frederic': 'Frédéric', 'Frederique': 'Frédérique', 'Stephane': 'Stéphane', 'Stephanie': 'Stéphanie',
    'Helene': 'Hélène', 'Andre': 'André', 'Andrea': 'Andrea', 'Cedric': 'Cédric', 'Jerome': 'Jérôme',
    'Jeremie': 'Jérémie', 'Jeremy': 'Jérémy', 'Mathieu': 'Mathieu', 'Matheo': 'Mathéo',
    'Theo': 'Théo', 'Theodore': 'Théodore', 'Therese': 'Thérèse', 'Sebastien': 'Sébastien',
    'Bartelemy': 'Barthélémy', 'Genevieve': 'Geneviève', 'Eleonore': 'Éléonore', 'Edouard': 'Édouard',
    'Eric': 'Éric', 'Elise': 'Élise', 'Elodie': 'Élodie', 'Emile': 'Émile', 'Emilie': 'Émilie',
    'Emmanuelle': 'Emmanuelle', 'Etienne': 'Étienne',
    // Villes FR courantes
    'Marseille': 'Marseille', 'Lyon': 'Lyon', 'Bedoule': 'Bédoule',
    // PT courants
    'Joao': 'João', 'Antonio': 'António', 'Joaquim': 'Joaquim', 'Sao': 'São',
  }
  return map[s] || s
}

/** Normalise une adresse ALL CAPS (API BAN) en Title Case */
export function titleCaseAddress(addr: string): string {
  if (!addr) return addr
  if (addr !== addr.toUpperCase()) return addr
  const lowerWords = new Set(['de', 'du', 'des', 'le', 'la', 'les', 'l', 'en', 'et', 'au', 'aux', 'sur'])
  const abbrMap: Record<string, string> = {
    'RES': 'Rés.', 'RESIDENCE': 'Résidence', 'BAT': 'Bât.', 'BATIMENT': 'Bâtiment',
    'AV': 'Av.', 'AVENUE': 'Avenue', 'BD': 'Bd', 'BOULEVARD': 'Boulevard',
    'RUE': 'Rue', 'IMPASSE': 'Impasse', 'ALLEE': 'Allée', 'CHEMIN': 'Chemin',
    'PLACE': 'Place', 'ROUTE': 'Route', 'COURS': 'Cours', 'CEDEX': 'Cedex',
  }
  // Capitalise un mot simple (ex: "EGLISE" → "Eglise"). Préserve l'accent si présent.
  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
  // Capitalise un mot composé avec tirets (ex: "AIX-EN-PROVENCE" → "Aix-en-Provence")
  // Les particules courantes (en, sur, le, la, ...) restent en minuscules à l'intérieur.
  const capitalizeHyphenated = (s: string) => s.split('-').map((seg, i) => {
    if (!seg) return seg
    const lo = seg.toLowerCase()
    if (i > 0 && lowerWords.has(lo)) return lo
    return capitalize(seg)
  }).join('-')
  return addr.split(/(\s+|,\s*)/g).map((part, idx) => {
    const t = part.trim()
    if (!t || /^[\s,]+$/.test(part)) return part
    if (/^\d{5}$/.test(t)) return t
    if (abbrMap[t]) return abbrMap[t]
    // Particule avec apostrophe : L'…, D' (typographique ' ou droite '). La particule
    // en minuscule, le mot qui suit capitalisé. Ex: "L'ÉGLISE" → "l'Église", "D'AIX" → "d'Aix".
    const apoMatch = t.match(/^([LD])(['’])(.+)$/i)
    if (apoMatch) {
      const [, particle, , rest] = apoMatch
      return `${particle.toLowerCase()}’${capitalizeHyphenated(rest)}`
    }
    const lo = t.toLowerCase()
    if (idx > 0 && lowerWords.has(lo)) return lo
    // Mots composés avec tirets (Aix-en-Provence, Saint-Étienne)
    if (t.includes('-')) return capitalizeHyphenated(t)
    return capitalize(t)
  }).join('')
}

/**
 * Forme juridique (abréviation, libellé INSEE ou Kbis en toutes lettres, choix
 * du formulaire BTP) → code interne. SASU → 'sas' : il n'existe ni code ni
 * libellé SASU. Société anonyme, française ou portugaise → 'sa'. Forme sans
 * code (SNC, SCI…, Lda, ENI…) → 'ei'.
 */
export function mapLegalFormToCode(legalForm: string): string {
  if (!legalForm) return 'ei'
  // Sans accents, majuscules ni points : « Société à responsabilité limitée »,
  // « SOCIETE A RESPONSABILITE LIMITEE » et « S.A.R.L. » se lisent pareil.
  const lower = legalForm
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
  if (lower.includes('auto-entrepreneur') || lower.includes('micro-entrepreneur')) return 'ae'
  if (lower.includes('sarl') && !lower.includes('eurl')) return 'sarl'
  if (lower.includes('eurl')) return 'eurl'
  if (lower.includes('sas') && !lower.includes('sasu')) return 'sas'
  if (lower.includes('sasu')) return 'sas'
  if (lower.includes('entreprise individuelle') || lower.includes('entrepreneur individuel')) return 'ei'
  if (lower.includes('personne physique')) return 'ei'
  if (lower.includes('sarl')) return 'sarl'
  if (lower.includes('sas')) return 'sas'
  // Formes en toutes lettres. L'EIRL (« entrepreneur individuel à responsabilité
  // limitée ») est déjà sortie en 'ei' ci-dessus.
  if (lower.includes('entreprise unipersonnelle a responsabilite limitee')) return 'eurl'
  if (/actions? simplifiee/.test(lower)) return 'sas'
  if (lower.includes('responsabilite limitee')) return 'sarl'
  // « SA » en mot entier (« SA à directoire », choix « SA » du formulaire BTP),
  // « société anonyme », « à forme anonyme », « sociedade anónima ».
  if (/\bsa\b/.test(lower) || /anonym|anonima/.test(lower)) return 'sa'
  return 'ei'
}

/** Map internal code back to display label (locale-aware) */
export function getStatusLabel(code: string, t?: (key: string, fallback?: string) => string): string {
  if (t) {
    const translated = t(`devis.statusLabels.${code}`)
    if (translated !== `devis.statusLabels.${code}`) return translated
  }
  const labels: Record<string, string> = {
    'ei': 'Entreprise Individuelle (EI)',
    'ae': 'Auto-Entrepreneur',
    'eurl': 'EURL',
    'sarl': 'SARL',
    'sas': 'SAS',
    'eni': 'Empresário em Nome Individual (ENI)',
    'unipessoal': 'Unipessoal Lda.',
    'lda': 'Sociedade por Quotas (Lda.)',
    'sa': 'Sociedade Anónima (SA)',
    // Autres formes portugaises reconnues (codeFormeJuridique, lib/formes-juridiques-portugaises.ts) : BTP, artisan sur /pt
    'eirl_pt': 'Estabelecimento Individual de Responsabilidade Limitada (EIRL)',
    'snc_pt': 'Sociedade em Nome Coletivo',
    'comandita': 'Sociedade em Comandita',
    'cooperativa': 'Cooperativa',
  }
  return labels[code] || code
}

/** Get company statuses for current locale */
export function getCompanyStatuses(locale: Locale): Array<{ value: string; label: string }> {
  if (locale === 'pt') {
    return [
      { value: 'eni', label: 'Empresário em Nome Individual (ENI)' },
      { value: 'unipessoal', label: 'Unipessoal Lda.' },
      { value: 'lda', label: 'Sociedade por Quotas (Lda.)' },
      { value: 'sa', label: 'Sociedade Anónima (SA)' },
    ]
  }
  return [
    { value: 'ei', label: 'Entreprise Individuelle (EI)' },
    { value: 'ae', label: 'Auto-Entrepreneur' },
    { value: 'eurl', label: 'EURL' },
    { value: 'sarl', label: 'SARL' },
    { value: 'sas', label: 'SAS' },
    { value: 'sa', label: 'Société anonyme (SA)' },
  ]
}

/** Check if status is a société-type (needing capital, RCS etc.) */
export function isSocieteStatus(status: string, locale: Locale): boolean {
  // Unipessoal Lda. : société par quotas à associé unique, capital social exigé (art. 171.º du Código das Sociedades
  // Comerciais), comme la mention d'identification qui l'imprime déjà.
  if (locale === 'pt') return ['lda', 'unipessoal', 'sa'].includes(status)
  return ['sarl', 'eurl', 'sas', 'sa'].includes(status)
}

/** Check if status is AE/EI equivalent (VAT exempt by default) */
export function isSmallBusinessStatus(status: string, locale: Locale): boolean {
  if (locale === 'pt') return ['eni'].includes(status)
  return ['ae', 'ei'].includes(status)
}

/**
 * Régime TVA effectif d'un document V2 (artisan) — audit 2026-06-10, Vague 4.
 * Un flag explicite `tvaEnabled` (boolean) est TOUJOURS respecté (un
 * auto-entrepreneur peut légitimement être assujetti après dépassement du
 * seuil 293 B). Pour un doc legacy SANS flag, on infère depuis companyStatus :
 * EI / auto-entrepreneur (FR) et ENI (PT) sont en franchise par défaut —
 * l'ancien défaut « TVA applicable » rendait des PDF non conformes à
 * l'art. 293 B CGI pour ces statuts. Sans companyStatus non plus, on conserve
 * le comportement historique (TVA activée).
 */
export function resolveTvaEnabledV2(
  doc: { tvaEnabled?: unknown; companyStatus?: unknown },
): boolean {
  if (typeof doc.tvaEnabled === 'boolean') return doc.tvaEnabled
  const status = String(doc.companyStatus || '')
  if (!status) return true
  return !(isSmallBusinessStatus(status, 'fr') || isSmallBusinessStatus(status, 'pt'))
}

/**
 * Champs de liaison devis → facture (méthode pro 2026). Une facture issue d'un
 * devis garde la référence du devis source (`sourceDevisNumber`/`sourceDevisId`)
 * pour la traçabilité et la reprise de l'échéancier d'acomptes (50/30/20) côté
 * facture. Renvoie {} si aucun devis source (création directe).
 */
export function devisLinkFields(
  devis: { id?: unknown; docNumber?: unknown } | null | undefined,
): { sourceDevisId?: string; sourceDevisNumber?: string } {
  if (!devis || typeof devis !== 'object') return {}
  const out: { sourceDevisId?: string; sourceDevisNumber?: string } = {}
  if (devis.id) out.sourceDevisId = String(devis.id)
  if (devis.docNumber) out.sourceDevisNumber = String(devis.docNumber)
  return out
}
