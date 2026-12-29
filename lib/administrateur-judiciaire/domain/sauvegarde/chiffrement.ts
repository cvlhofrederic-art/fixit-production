import { z } from 'zod'

/**
 * Chiffrement du fichier de sauvegarde de la base locale (décision du 16/12/2026 du responsable du projet ; note de
 * sécurité du 20/11/2026, point 5 A). Web Crypto seulement, aucune dépendance :
 * - clé : PBKDF2-HMAC-SHA-256, 600 000 itérations, sel aléatoire de 16 octets, non extractible ;
 * - chiffrement : AES-GCM 256, IV aléatoire de 12 octets ; l'en-tête du fichier (version du schéma, mode, compte, date,
 *   paramètres) est authentifié avec le contenu : le modifier fait échouer le déchiffrement ;
 * - phrase de passe : 12 caractères au minimum, normalisée (NFKC), gardée nulle part. Sans elle, le fichier est
 *   illisible, y compris pour l'éditeur du logiciel : aucune récupération n'existe.
 * Les paramètres sont écrits dans l'en-tête de chaque fichier. À la lecture, la taille puis l'en-tête (Zod) sont
 * contrôlés AVANT toute dérivation de clé.
 */

export const ITERATIONS_PBKDF2 = 600_000
/** Plafond accepté à la lecture : un fichier forgé ne doit pas pouvoir bloquer le poste par une dérivation sans fin. */
const ITERATIONS_MAXIMALES = 10_000_000
export const LONGUEUR_MIN_PHRASE = 12
/** Taille maximale du fichier lu (en caractères) : 50 Mo, très au-dessus d'une base de pilote. */
export const TAILLE_MAX_FICHIER = 50 * 1024 * 1024
export const FORMAT_SAUVEGARDE = 'vitfix-aj-sauvegarde'
export const VERSION_FORMAT_SAUVEGARDE = 1

export type CodeErreurSauvegarde =
  | 'phrase_trop_courte'
  | 'phrase_incorrecte_ou_fichier_altere'
  | 'fichier_trop_volumineux'
  | 'fichier_illisible'
  | 'format_inconnu'
  | 'autre_version'
  | 'autre_compte'
  | 'autre_mode'
  | 'base_non_vide'
  | 'mode_demonstration'
  | 'compte_inconnu'
  | 'donnee_non_prise_en_charge'
  | 'sauvegarde_trop_volumineuse'

/** Message affiché pour chaque refus (aucune donnée de la base n'y figure). */
export const MESSAGES_ERREUR_SAUVEGARDE: Record<CodeErreurSauvegarde, string> = {
  phrase_trop_courte: `La phrase de passe doit compter au moins ${LONGUEUR_MIN_PHRASE} caractères.`,
  phrase_incorrecte_ou_fichier_altere: 'Phrase de passe incorrecte, ou fichier modifié depuis son export.',
  fichier_trop_volumineux: 'Ce fichier est trop volumineux pour être une sauvegarde du module.',
  fichier_illisible: 'Ce fichier n’est pas une sauvegarde lisible (fichier incomplet ou abîmé).',
  format_inconnu: 'Ce fichier n’est pas une sauvegarde du module, ou vient d’une version que ce logiciel ne connaît pas.',
  autre_version: 'Cette sauvegarde a été faite avec une autre version de la base : elle ne peut pas être importée ici.',
  autre_compte: 'Cette sauvegarde a été faite avec un autre compte : elle ne peut pas être importée ici.',
  autre_mode: 'Cette sauvegarde ne correspond pas au mode en cours (données réelles ou démonstration).',
  base_non_vide: 'L’import n’est possible que dans une base vide : cette base contient déjà des données.',
  mode_demonstration: 'La sauvegarde n’existe qu’en mode données réelles.',
  compte_inconnu: 'Le compte n’a pas pu être vérifié : rechargez la page.',
  donnee_non_prise_en_charge: 'La base contient une donnée que la sauvegarde ne sait pas écrire : rien n’a été exporté.',
  sauvegarde_trop_volumineuse:
    'La base est trop volumineuse pour une sauvegarde : le fichier ne pourrait pas être réimporté. Rien n’a été exporté.',
}

export class ErreurSauvegarde extends Error {
  readonly code: CodeErreurSauvegarde

  constructor(code: CodeErreurSauvegarde, detail?: string) {
    super(detail ? `${MESSAGES_ERREUR_SAUVEGARDE[code]} (${detail})` : MESSAGES_ERREUR_SAUVEGARDE[code])
    this.name = 'ErreurSauvegarde'
    this.code = code
  }
}

const base64DeLongueur = (octets: number) =>
  z
    .string()
    .regex(/^[A-Za-z0-9+/]+={0,2}$/)
    .length(Math.ceil(octets / 3) * 4)

const schemaEntete = (iterationsMinimales: number) =>
  z.strictObject({
    format: z.literal(FORMAT_SAUVEGARDE),
    versionFormat: z.literal(VERSION_FORMAT_SAUVEGARDE),
    versionSchema: z.number().int().positive(),
    mode: z.enum(['reel', 'demo']),
    compte: z.string().regex(/^[0-9a-f]{32}$/),
    creeLe: z.iso.datetime(),
    kdf: z.strictObject({
      algorithme: z.literal('PBKDF2'),
      hachage: z.literal('SHA-256'),
      iterations: z.number().int().min(iterationsMinimales).max(ITERATIONS_MAXIMALES),
      sel: base64DeLongueur(16),
    }),
    chiffrement: z.strictObject({
      algorithme: z.literal('AES-GCM'),
      longueurCle: z.literal(256),
      iv: base64DeLongueur(12),
    }),
  })

export type EnteteSauvegarde = z.infer<ReturnType<typeof schemaEntete>>

export interface EnveloppeSauvegarde {
  entete: EnteteSauvegarde
  /** Contenu chiffré, en base64. */
  donnees: string
}

/** Format et version du format, lus seuls pour distinguer « pas une sauvegarde du module » d'un fichier abîmé. */
const schemaReconnaissance = z.object({ entete: z.object({ format: z.unknown(), versionFormat: z.unknown() }) })

function enBase64(octets: Uint8Array): string {
  let binaire = ''
  const PAS = 0x8000
  for (let debut = 0; debut < octets.length; debut += PAS) {
    binaire += String.fromCodePoint(...octets.subarray(debut, debut + PAS))
  }
  return btoa(binaire)
}

function depuisBase64(texte: string): Uint8Array<ArrayBuffer> {
  const binaire = atob(texte)
  const octets = new Uint8Array(binaire.length)
  for (let i = 0; i < binaire.length; i++) octets[i] = binaire.codePointAt(i) ?? 0
  return octets
}

const octetsUtf8 = (texte: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(texte))

/** En-tête en texte canonique (clés triées) : les données authentifiées avec le contenu chiffré. */
const enteteCanonique = (entete: EnteteSauvegarde): string =>
  JSON.stringify({
    chiffrement: { algorithme: entete.chiffrement.algorithme, iv: entete.chiffrement.iv, longueurCle: entete.chiffrement.longueurCle },
    compte: entete.compte,
    creeLe: entete.creeLe,
    format: entete.format,
    kdf: { algorithme: entete.kdf.algorithme, hachage: entete.kdf.hachage, iterations: entete.kdf.iterations, sel: entete.kdf.sel },
    mode: entete.mode,
    versionFormat: entete.versionFormat,
    versionSchema: entete.versionSchema,
  })

function phraseNormalisee(phrase: string): string {
  const normalisee = phrase.normalize('NFKC')
  if (Array.from(normalisee).length < LONGUEUR_MIN_PHRASE) throw new ErreurSauvegarde('phrase_trop_courte')
  return normalisee
}

async function deriverCle(phrase: string, entete: EnteteSauvegarde): Promise<CryptoKey> {
  const matiere = await crypto.subtle.importKey('raw', octetsUtf8(phrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: depuisBase64(entete.kdf.sel), iterations: entete.kdf.iterations },
    matiere,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

const parametresAes = (entete: EnteteSauvegarde): AesGcmParams => ({
  name: 'AES-GCM',
  iv: depuisBase64(entete.chiffrement.iv),
  additionalData: octetsUtf8(enteteCanonique(entete)),
})

export interface DemandeChiffrement {
  clair: string
  phrase: string
  versionSchema: number
  mode: 'reel' | 'demo'
  /** Empreinte du compte (32 caractères hexadécimaux). */
  compte: string
  /** Horodatage ISO de l'export. */
  creeLe: string
  /** Réservé aux tests : la production dérive toujours avec ITERATIONS_PBKDF2. */
  iterations?: number
}

/** Chiffre `clair` et rend le texte du fichier de sauvegarde (en-tête lisible, contenu chiffré). */
export async function chiffrerSauvegarde(demande: DemandeChiffrement): Promise<string> {
  const phrase = phraseNormalisee(demande.phrase)
  const entete: EnteteSauvegarde = {
    format: FORMAT_SAUVEGARDE,
    versionFormat: VERSION_FORMAT_SAUVEGARDE,
    versionSchema: demande.versionSchema,
    mode: demande.mode,
    compte: demande.compte,
    creeLe: demande.creeLe,
    kdf: {
      algorithme: 'PBKDF2',
      hachage: 'SHA-256',
      iterations: demande.iterations ?? ITERATIONS_PBKDF2,
      sel: enBase64(crypto.getRandomValues(new Uint8Array(16))),
    },
    chiffrement: { algorithme: 'AES-GCM', longueurCle: 256, iv: enBase64(crypto.getRandomValues(new Uint8Array(12))) },
  }
  const cle = await deriverCle(phrase, entete)
  const chiffre = await crypto.subtle.encrypt(parametresAes(entete), cle, octetsUtf8(demande.clair))
  const enveloppe: EnveloppeSauvegarde = { entete, donnees: enBase64(new Uint8Array(chiffre)) }
  return JSON.stringify(enveloppe)
}

/**
 * Lit le texte d'un fichier de sauvegarde : taille, JSON, puis en-tête (Zod), sans rien déchiffrer.
 * `iterationsMinimales` est réservé aux tests : la production refuse un fichier dérivé à moins de 600 000 itérations.
 */
export function lireEnveloppe(texte: string, options: { iterationsMinimales?: number } = {}): EnveloppeSauvegarde {
  if (texte.length > TAILLE_MAX_FICHIER) throw new ErreurSauvegarde('fichier_trop_volumineux')
  let brut: unknown
  try {
    brut = JSON.parse(texte)
  } catch {
    throw new ErreurSauvegarde('fichier_illisible')
  }
  const reconnu = schemaReconnaissance.safeParse(brut)
  if (!reconnu.success) throw new ErreurSauvegarde('fichier_illisible')
  if (reconnu.data.entete.format !== FORMAT_SAUVEGARDE || reconnu.data.entete.versionFormat !== VERSION_FORMAT_SAUVEGARDE) {
    throw new ErreurSauvegarde('format_inconnu')
  }
  const enveloppe = z
    .strictObject({
      entete: schemaEntete(options.iterationsMinimales ?? ITERATIONS_PBKDF2),
      donnees: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/),
    })
    .safeParse(brut)
  if (!enveloppe.success) throw new ErreurSauvegarde('fichier_illisible')
  return enveloppe.data
}

/** Déchiffre une enveloppe déjà contrôlée par lireEnveloppe. Mauvaise phrase et fichier modifié ne se distinguent pas. */
export async function dechiffrerSauvegarde(enveloppe: EnveloppeSauvegarde, phrase: string): Promise<string> {
  const cle = await deriverCle(phraseNormalisee(phrase), enveloppe.entete)
  let clair: ArrayBuffer
  try {
    clair = await crypto.subtle.decrypt(parametresAes(enveloppe.entete), cle, depuisBase64(enveloppe.donnees))
  } catch {
    throw new ErreurSauvegarde('phrase_incorrecte_ou_fichier_altere')
  }
  return new TextDecoder().decode(clair)
}
