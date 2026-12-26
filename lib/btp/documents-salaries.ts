// ═══════════════════════════════════════════════════════════════════════════════
// DOCUMENTS DES SALARIÉS D'UNE SOCIÉTÉ BTP (04/12/2026)
//
// Demande de Frédéric du 04/12/2026 : « côté employés, quand c'est eux qui se connectent, ils doivent avoir accès à tout
// ce qui les concerne : fiches de paie, contrat de travail, droits, etc. »
//
// Le gérant (ou tout compte en Complet sur le module Équipes : co-gérant, secrétaire) dépose dans la fiche de chaque
// employé (membres_btp) ses fiches de paie, son contrat, ses avenants et ses attestations. L'employé connecté les lit
// dans « Mon espace salarié », et lui seul : son compte est relié à SA fiche par l'adresse e-mail (membreDuCompte, la
// règle du pointage). Il peut aussi envoyer un justificatif (absence, arrêt de travail) à son employeur.
//
// Complément du 04/12/2026 (« tout ce qui les concerne niveau documentation de l'entreprise, téléchargeable en un
// clic ») : la gestion dépose aussi des DOCUMENTS DE L'ENTREPRISE (règlement intérieur, sécurité, notes de service,
// convention collective), une seule fois pour tous : ligne sans fiche (membre_id vide), lue par tout salarié de la société.
//
// Les fichiers vont dans un seau PRIVÉ (`documents-salaries`), sous `{société}/{fiche employé}/{document}.{ext}`
// (`{société}/entreprise/…` pour un document de l'entreprise) ; ils
// ne sont jamais servis par une adresse durable : chaque ouverture demande au serveur une adresse signée de 10 minutes,
// après contrôle du droit. La table `documents_salaries_btp` n'a aucune politique RLS : seul le serveur la lit.
//
// Module pur : aucun accès à la base ni au stockage, lisible par le navigateur comme par les routes.
// ═══════════════════════════════════════════════════════════════════════════════

import { z } from 'zod'

/** Seau Supabase Storage (privé) des documents des salariés. */
export const SEAU_DOCUMENTS_SALARIES = 'documents-salaries'

/** Table des documents (migration 20261204_documents_salaries_btp.sql). */
export const TABLE_DOCUMENTS_SALARIES = 'documents_salaries_btp'

/** Taille maximale d'un fichier : 10 Mio (même plafond que le seau). */
export const TAILLE_MAX_DOCUMENT = 10 * 1024 * 1024

/** Durée de validité de l'adresse signée d'un document ouvert (secondes). */
export const DUREE_URL_DOCUMENT_S = 10 * 60

/** Types de fichier acceptés, avec leur extension de rangement. */
export const TYPES_DOCUMENT: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export const CATEGORIES_DOCUMENT = [
  'fiche_paie', 'contrat', 'avenant', 'attestation', 'sante', 'formation', 'justificatif', 'autre',
  'reglement', 'securite', 'note_service', 'convention',
] as const
export type CategorieDocument = typeof CATEGORIES_DOCUMENT[number]

/** Catégories qu'un employé peut envoyer lui-même à son employeur. */
export const CATEGORIES_DU_SALARIE: ReadonlySet<CategorieDocument> = new Set(['justificatif'])

/** Catégories qu'un document de l'entreprise (pour tous les salariés) peut prendre. */
export const CATEGORIES_ENTREPRISE: readonly CategorieDocument[] = ['reglement', 'securite', 'note_service', 'convention', 'autre']

/** Catégories que la gestion dépose dans la fiche d'un salarié (le justificatif est l'envoi du salarié). */
export const CATEGORIES_FICHE: readonly CategorieDocument[] = ['fiche_paie', 'contrat', 'avenant', 'attestation', 'sante', 'formation', 'autre']

/** Dossier et valeur de « membre » qui désignent les documents de l'entreprise (aucune fiche). */
export const DOSSIER_ENTREPRISE = 'entreprise'

/** Fiche employé (identifiant) ou documents de l'entreprise. */
export const estCibleDocuments = (valeur: unknown): valeur is string => valeur === DOSSIER_ENTREPRISE || estUuid(valeur)

/** Fiche visée par une cible : null pour les documents de l'entreprise. */
export const ficheDeLaCible = (cible: string): string | null => (cible === DOSSIER_ENTREPRISE ? null : cible)

export const LIBELLES_CATEGORIE: Readonly<Record<CategorieDocument, { fr: string; pt: string }>> = {
  fiche_paie: { fr: 'Fiche de paie', pt: 'Recibo de vencimento' },
  contrat: { fr: 'Contrat de travail', pt: 'Contrato de trabalho' },
  avenant: { fr: 'Avenant au contrat', pt: 'Adenda ao contrato' },
  attestation: { fr: 'Attestation de l’employeur', pt: 'Declaração da entidade empregadora' },
  sante: { fr: 'Médecine du travail', pt: 'Medicina do trabalho' },
  formation: { fr: 'Formation et habilitations', pt: 'Formação e certificados' },
  justificatif: { fr: 'Justificatif (absence, arrêt de travail…)', pt: 'Justificativo (falta, baixa médica…)' },
  autre: { fr: 'Autre document', pt: 'Outro documento' },
  reglement: { fr: 'Règlement intérieur', pt: 'Regulamento interno' },
  securite: { fr: 'Sécurité et consignes', pt: 'Segurança e instruções' },
  note_service: { fr: 'Note de service', pt: 'Comunicação interna' },
  convention: { fr: 'Convention collective', pt: 'Convenção coletiva' },
}

/** Rubriques de l'écran : chaque catégorie y est rangée une fois. */
export const RUBRIQUES_DOCUMENTS: ReadonlyArray<{ id: string; categories: readonly CategorieDocument[]; fr: string; pt: string }> = [
  { id: 'paie', categories: ['fiche_paie'], fr: 'Fiches de paie', pt: 'Recibos de vencimento' },
  { id: 'contrat', categories: ['contrat', 'avenant'], fr: 'Contrat de travail', pt: 'Contrato de trabalho' },
  { id: 'autres', categories: ['attestation', 'sante', 'formation', 'autre'], fr: 'Attestations et autres documents', pt: 'Declarações e outros documentos' },
  { id: 'envoyes', categories: ['justificatif'], fr: 'Justificatifs envoyés', pt: 'Justificativos enviados' },
]

export const estCategorieDocument = (valeur: unknown): valeur is CategorieDocument =>
  typeof valeur === 'string' && (CATEGORIES_DOCUMENT as readonly string[]).includes(valeur)

export function estUuid(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valeur)
}

// Caractères de contrôle et de mise en forme invisibles (sens d'écriture, espaces de largeur nulle) : refusés dans un
// titre, retirés d'un nom de fichier.
const INVISIBLES = /[\p{Cc}\p{Cf}]/gu

/** Mois de paie « AAAA-MM » → premier jour du mois (« AAAA-MM-01 »), ou null s'il est impossible. */
export function periodeDuMois(mois: unknown): string | null {
  if (typeof mois !== 'string') return null
  const m = /^(\d{4})-(\d{2})$/.exec(mois.trim())
  if (!m) return null
  const annee = Number(m[1])
  const numero = Number(m[2])
  if (annee < 2000 || annee > 2100 || numero < 1 || numero > 12) return null
  return `${m[1]}-${m[2]}-01`
}

/** Informations d'un dépôt, lues dans le formulaire envoyé (le fichier est contrôlé à part). */
export const depotSchema = z.object({
  /** Identifiant de la fiche, ou « entreprise » pour un document de l'entreprise. */
  membreId: z.string().refine(estCibleDocuments, 'membre_invalide'),
  categorie: z.enum(CATEGORIES_DOCUMENT),
  titre: z.string().trim().max(120).refine(t => !new RegExp(INVISIBLES.source, 'u').test(t), 'titre_invalide').optional(),
  mois: z.string().optional(),
})
export type DepotSaisi = z.infer<typeof depotSchema>

/** Titre affiché d'un document : celui saisi, sinon la catégorie (et le mois d'une fiche de paie). */
export function titreParDefaut(categorie: CategorieDocument, periode: string | null, isPt: boolean): string {
  const libelle = LIBELLES_CATEGORIE[categorie][isPt ? 'pt' : 'fr']
  if (!periode) return libelle
  return `${libelle} — ${moisLisible(periode, isPt)}`
}

const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const MOIS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** Mois précédent celui de `date`, « AAAA-MM » : la fiche de paie qu'on dépose au début d'un mois est celle du mois écoulé. */
export function moisPrecedent(date: Date = new Date()): string {
  const d = new Date(date.getFullYear(), date.getMonth() - 1, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Morceau de nom d'archive sûr sur tous les systèmes (« Mes_documents_Ana_Costa_2026-12-04 »). */
export function morceauDeNom(texte: string): string {
  return texte.normalize('NFC').replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]+/gu, '').trim().replace(/\s+/g, '_').slice(0, 60)
}

/** « 2026-11-01 » ou « 2026-11 » → « novembre 2026 » / « novembro de 2026 » ; la valeur telle quelle si illisible. */
export function moisLisible(periode: string, isPt: boolean): string {
  const m = /^(\d{4})-(\d{2})/.exec(periode)
  if (!m) return periode
  const nom = (isPt ? MOIS_PT : MOIS_FR)[Number(m[2]) - 1]
  if (!nom) return periode
  return isPt ? `${nom} de ${m[1]}` : `${nom} ${m[1]}`
}

/** Nom de fichier gardé pour l'affichage et le téléchargement : sans chemin ni caractère invisible, 200 caractères. */
export function nomFichierPropre(nom: unknown, extension: string): string {
  const brut = typeof nom === 'string' ? nom : ''
  const sansChemin = brut.split(/[\\/]/).pop() ?? ''
  const propre = sansChemin.replace(INVISIBLES, '').replace(/\s+/g, ' ').trim().slice(0, 200)
  return propre || `document.${extension}`
}

/**
 * Chemin de rangement d'un document dans le seau : `{société}/{fiche employé}/{document}.{ext}`, ou
 * `{société}/entreprise/{document}.{ext}` pour un document de l'entreprise (membreId null).
 */
export function cheminDuDocument(societeId: string, membreId: string | null, documentId: string, extension: string): string {
  if (![societeId, documentId].every(estUuid) || (membreId !== null && !estUuid(membreId))) throw new Error('identifiant de chemin invalide')
  if (!Object.values(TYPES_DOCUMENT).includes(extension)) throw new Error('extension invalide')
  return `${societeId}/${membreId ?? DOSSIER_ENTREPRISE}/${documentId}.${extension}`
}

/** Le chemin relu en base est-il bien rangé sous cette société et cette fiche (ou l'entreprise) ? (garde avant toute signature) */
export function cheminDeLaFiche(chemin: unknown, societeId: string, membreId: string | null): boolean {
  if (typeof chemin !== 'string' || chemin.includes('..') || chemin.includes('\\')) return false
  const morceaux = chemin.split('/')
  return morceaux.length === 3 && morceaux[0] === societeId && morceaux[1] === (membreId ?? DOSSIER_ENTREPRISE)
    && /^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i.test(morceaux[2])
}

/** Ligne de la table, telle que la base la rend. */
export interface LigneDocumentSalarie {
  id: string
  owner_id: string
  /** Null : document de l'entreprise, pour tous ses salariés. */
  membre_id: string | null
  categorie: string
  titre: string
  periode: string | null
  chemin: string
  nom_fichier: string
  type_mime: string
  taille: number
  depose_par: string
  depose_par_salarie: boolean
  consulte_le: string | null
  created_at: string
}

/** Ce que l'écran reçoit d'un document : jamais le chemin de stockage ni le compte qui l'a déposé. */
export interface DocumentSalarieEcran {
  id: string
  /** Null : document de l'entreprise, pour tous ses salariés. */
  membreId: string | null
  categorie: CategorieDocument
  titre: string
  periode: string | null
  nomFichier: string
  typeMime: string
  taille: number
  deposeParSalarie: boolean
  consulteLe: string | null
  creeLe: string
}

export function documentPourEcran(ligne: LigneDocumentSalarie): DocumentSalarieEcran {
  return {
    id: ligne.id,
    membreId: ligne.membre_id,
    categorie: estCategorieDocument(ligne.categorie) ? ligne.categorie : 'autre',
    titre: ligne.titre,
    periode: ligne.periode ? ligne.periode.slice(0, 10) : null,
    nomFichier: ligne.nom_fichier,
    typeMime: ligne.type_mime,
    taille: Number(ligne.taille) || 0,
    deposeParSalarie: ligne.depose_par_salarie === true,
    consulteLe: ligne.consulte_le,
    creeLe: ligne.created_at,
  }
}

/** Ordre d'affichage : la période la plus récente d'abord (fiches de paie), puis le dépôt le plus récent. */
export function comparerDocuments(a: DocumentSalarieEcran, b: DocumentSalarieEcran): number {
  const pa = a.periode ?? ''
  const pb = b.periode ?? ''
  if (pa !== pb) return pb.localeCompare(pa)
  return b.creeLe.localeCompare(a.creeLe)
}

/**
 * Qui peut retirer un document : la gestion (Complet sur Équipes) n'importe lequel de la société ; l'employé seulement
 * un justificatif qu'il a envoyé lui-même, à tout moment (aucun état « reçu » ou « classé » n'existe encore) ; tout ce
 * que la gestion dépose reste : c'est la pièce de l'employeur.
 */
export function peutRetirer(document: Pick<LigneDocumentSalarie, 'depose_par' | 'depose_par_salarie'>, compte: { gestion: boolean; userId: string }): boolean {
  if (compte.gestion) return true
  return document.depose_par_salarie === true && document.depose_par === compte.userId
}

/** Extension d'un type de fichier accepté (« pdf », « jpg »…), « pdf » par défaut. */
export const extensionDuType = (typeMime: string): string =>
  Object.prototype.hasOwnProperty.call(TYPES_DOCUMENT, typeMime) ? TYPES_DOCUMENT[typeMime] : 'pdf'

// Caractères refusés dans un nom de fichier Windows ; « / » rangerait le fichier dans un sous-dossier de l'archive.
const INTERDITS_NOM = /[\\/:*?"<>|]+/g

/**
 * Nom d'un document dans l'archive « Tout télécharger » : son titre et son extension, sûr sur Windows, macOS et Android,
 * unique dans son dossier (« (2) », « (3) »… ; Windows et macOS ne distinguent pas les majuscules).
 */
export function nomDansArchive(document: Pick<DocumentSalarieEcran, 'titre' | 'typeMime'>, dejaPris: Set<string>): string {
  const base = document.titre.replace(INVISIBLES, '').replace(INTERDITS_NOM, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'document'
  const extension = extensionDuType(document.typeMime)
  let candidat = `${base}.${extension}`
  for (let n = 2; dejaPris.has(candidat.toLowerCase()); n++) candidat = `${base} (${n}).${extension}`
  dejaPris.add(candidat.toLowerCase())
  return candidat
}

/** Dossier d'un document dans l'archive : sa rubrique de l'écran, ou « Documents de l'entreprise ». */
export function dossierDansArchive(document: Pick<DocumentSalarieEcran, 'categorie' | 'membreId'>, isPt: boolean): string {
  if (document.membreId === null) return isPt ? 'Documentos da empresa' : 'Documents de l’entreprise'
  const rubrique = RUBRIQUES_DOCUMENTS.find(r => r.categories.includes(document.categorie))
  return rubrique ? (isPt ? rubrique.pt : rubrique.fr) : (isPt ? 'Outros documentos' : 'Autres documents')
}

/** Un pointage, réduit à ce qui compte ses heures. */
export interface PointageHeures {
  date: string
  heures_travaillees?: number | string | null
  heure_depart?: string | null
}

export interface HeuresDuMois {
  /** « AAAA-MM » */
  mois: string
  heures: number
  jours: number
  /** Pointages encore ouverts (sans heure de départ) : leurs heures ne sont pas encore comptées. */
  ouverts: number
}

/** Heures pointées, mois par mois, du plus récent au plus ancien (heures arrondies au centième). */
export function heuresParMois(pointages: readonly PointageHeures[]): HeuresDuMois[] {
  const parMois = new Map<string, { heures: number; jours: Set<string>; ouverts: number }>()
  for (const p of pointages) {
    if (typeof p.date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(p.date)) continue
    const mois = p.date.slice(0, 7)
    const cumul = parMois.get(mois) ?? { heures: 0, jours: new Set<string>(), ouverts: 0 }
    cumul.jours.add(p.date.slice(0, 10))
    if (!p.heure_depart) cumul.ouverts += 1
    else cumul.heures += Math.max(0, Number(p.heures_travaillees) || 0)
    parMois.set(mois, cumul)
  }
  return [...parMois.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([mois, c]) => ({ mois, heures: Math.round(c.heures * 100) / 100, jours: c.jours.size, ouverts: c.ouverts }))
}

/** Taille lisible (« 245 Ko », « 1,2 Mo »). */
export function tailleLisible(octets: number, isPt: boolean): string {
  if (octets < 1024) return `${octets} ${isPt ? 'B' : 'o'}`
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} ${isPt ? 'KB' : 'Ko'}`
  return `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')} ${isPt ? 'MB' : 'Mo'}`
}
