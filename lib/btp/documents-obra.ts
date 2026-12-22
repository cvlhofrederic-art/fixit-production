// ═══════════════════════════════════════════════════════════════════════════════
// DOCUMENTS D'UNE OBRA POUR L'ÉQUIPE, ET FICHE OBRA DE L'APPLI VITFIX EQUIPA (18/12/2026)
//
// Demande de Frédéric du 18/12/2026 : « dans Obras il doit pouvoir cliquer dessus avoir accès aux documents
// instructifs envoyés par la direction (matériaux à acheter, planning par jour avec étapes, PDF sur les matériaux et
// comment les utiliser etc.) ».
//
// La direction (tout compte qui modifie les obras : gérant, co-gérant, secrétaire, ou compte en Complet sur Obras)
// dépose dans une obra des PDF et des photos, rangés par catégorie. Les salariés affectés à l'obra les ouvrent dans
// l'appli Vitfix Equipa (fiche Obra, /api/btp/equipa/obra), en lecture seule, avec le planning jour par jour tiré du
// Gantt (lib/btp/planning-obra.ts).
//
// Les fichiers vont dans un seau PRIVÉ (`documents-obra`), à plat sous `{société}/{obra}_{document}.{ext}` (comme les
// contas : le relevé des fichiers à la suppression du compte ne liste pas un dossier par obra) ; ils ne sont
// jamais servis par une adresse durable : chaque ouverture demande au serveur une adresse signée de 10 minutes, après
// contrôle du droit. La table `documents_obra_btp` n'a aucune politique RLS : seul le serveur la lit.
//
// Module pur, sans import ni API arrivée après Safari 15.0 : l'appli Vitfix Equipa l'importe (iPhone dès iOS 15.0,
// cible ES2020 ; liste des API écartées dans tests/lib/btp-documents-obra.test.ts).
// ═══════════════════════════════════════════════════════════════════════════════

/** Seau Supabase Storage (privé) des documents d'obra. */
export const SEAU_DOCUMENTS_OBRA = 'documents-obra'

/** Table des documents (migration 20261218_documents_obra_btp.sql). */
export const TABLE_DOCUMENTS_OBRA = 'documents_obra_btp'

/** Taille maximale d'un fichier : 10 Mio (même plafond que le seau). */
export const TAILLE_MAX_DOCUMENT_OBRA = 10 * 1024 * 1024

/** Durée de validité de l'adresse signée d'un document ouvert (secondes). */
export const DUREE_URL_DOCUMENT_OBRA_S = 10 * 60

/** Types de fichier acceptés, avec leur extension de rangement. */
export const TYPES_DOCUMENT_OBRA: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** Catégories, dans l'ordre où l'appli et le site les montrent. */
export const CATEGORIES_DOCUMENT_OBRA = ['materiais', 'planeamento', 'fichas_tecnicas', 'outro'] as const
export type CategorieDocumentObra = typeof CATEGORIES_DOCUMENT_OBRA[number]

export const LIBELLES_CATEGORIE_OBRA: Readonly<Record<CategorieDocumentObra, { pt: string; fr: string }>> = {
  materiais: { pt: 'Materiais a comprar', fr: 'Matériaux à acheter' },
  planeamento: { pt: 'Planeamento', fr: 'Planning' },
  fichas_tecnicas: { pt: 'Fichas técnicas e modo de utilização', fr: 'Fiches techniques et mode d’emploi' },
  outro: { pt: 'Outros documentos', fr: 'Autres documents' },
}

export const estCategorieDocumentObra = (valeur: unknown): valeur is CategorieDocumentObra =>
  typeof valeur === 'string' && (CATEGORIES_DOCUMENT_OBRA as readonly string[]).indexOf(valeur) !== -1

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function estUuidObra(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && FORMAT_UUID.test(valeur)
}

// Caractères de contrôle et de mise en forme invisibles (sens d'écriture, espaces de largeur nulle).
const INVISIBLES = /[\p{Cc}\p{Cf}]/gu

/** Longueur maximale d'un titre saisi (la base en accepte 160). */
export const TITRE_MAX_OBRA = 120

/**
 * Titre saisi, nettoyé : sans caractère invisible ni espace en trop. null s'il est trop long ou s'il contenait un
 * caractère invisible (refusé plutôt que corrigé en silence) ; '' s'il est vide.
 */
export function titreSaisiObra(valeur: unknown): string | null {
  if (valeur === undefined || valeur === null) return ''
  if (typeof valeur !== 'string') return null
  if (new RegExp(INVISIBLES.source, 'u').test(valeur)) return null
  const titre = valeur.replace(/\s+/g, ' ').trim()
  return titre.length > TITRE_MAX_OBRA ? null : titre
}

/**
 * Titre d'un document déposé sans titre : le nom du fichier sans son extension (« Ficha técnica cimento »), plus
 * parlant pour l'équipe que le nom de la catégorie ; la catégorie si le nom ne dit rien.
 */
export function titreParDefautObra(nomFichier: string, categorie: CategorieDocumentObra, isPt: boolean): string {
  const sansExtension = nomFichier.replace(/\.[a-z0-9]{1,5}$/i, '')
  const propre = sansExtension.replace(INVISIBLES, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TITRE_MAX_OBRA).trim()
  return propre || LIBELLES_CATEGORIE_OBRA[categorie][isPt ? 'pt' : 'fr']
}

/** Extension de rangement d'un type de fichier accepté, ou undefined. */
export const extensionDocumentObra = (typeMime: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(TYPES_DOCUMENT_OBRA, typeMime) ? TYPES_DOCUMENT_OBRA[typeMime] : undefined

/** Chemin de rangement d'un document dans le seau : `{société}/{obra}_{document}.{ext}`. */
export function cheminDocumentObra(societeId: string, chantierId: string, documentId: string, extension: string): string {
  if (![societeId, chantierId, documentId].every(estUuidObra)) throw new Error('identifiant de chemin invalide')
  if (!Object.keys(TYPES_DOCUMENT_OBRA).some(type => TYPES_DOCUMENT_OBRA[type] === extension)) throw new Error('extension invalide')
  return `${societeId}/${chantierId}_${documentId}.${extension}`
}

/** Le chemin relu en base est-il bien rangé sous cette société et cette obra ? (garde avant toute signature ou retrait) */
export function cheminDeLObra(chemin: unknown, societeId: string, chantierId: string): boolean {
  if (typeof chemin !== 'string' || chemin.indexOf('..') !== -1 || chemin.indexOf('\\') !== -1) return false
  const morceaux = chemin.split('/')
  if (morceaux.length !== 2 || morceaux[0] !== societeId || !estUuidObra(chantierId)) return false
  const [obra, reste, ...trop] = morceaux[1].split('_')
  return trop.length === 0 && obra === chantierId && /^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i.test(reste ?? '')
}

/** Ligne de la table, telle que la base la rend. */
export interface LigneDocumentObra {
  id: string
  owner_id: string
  chantier_id: string
  categorie: string
  titre: string
  chemin: string
  nom_fichier: string
  type_mime: string
  taille: number
  depose_par: string
  created_at: string
}

/** Ce que l'écran et l'appli reçoivent d'un document : jamais le chemin de stockage, la société ni qui l'a déposé. */
export interface DocumentObraEcran {
  id: string
  chantierId: string
  categorie: CategorieDocumentObra
  titre: string
  nomFichier: string
  typeMime: string
  taille: number
  /** Date du dépôt (ISO). */
  creeLe: string
}

export function documentObraPourEcran(ligne: LigneDocumentObra): DocumentObraEcran {
  return {
    id: ligne.id,
    chantierId: ligne.chantier_id,
    categorie: estCategorieDocumentObra(ligne.categorie) ? ligne.categorie : 'outro',
    titre: ligne.titre,
    nomFichier: ligne.nom_fichier,
    typeMime: ligne.type_mime,
    taille: Number(ligne.taille) || 0,
    creeLe: ligne.created_at,
  }
}

/** Ordre d'affichage : les catégories dans l'ordre de CATEGORIES_DOCUMENT_OBRA, puis le dépôt le plus récent d'abord. */
export function comparerDocumentsObra(a: DocumentObraEcran, b: DocumentObraEcran): number {
  const ordre = (CATEGORIES_DOCUMENT_OBRA as readonly string[]).indexOf(a.categorie) - (CATEGORIES_DOCUMENT_OBRA as readonly string[]).indexOf(b.categorie)
  if (ordre !== 0) return ordre
  return b.creeLe.localeCompare(a.creeLe)
}

/** Taille lisible d'un document : B, KB, MB en portugais ; o, Ko, Mo en français ; virgule décimale (comme tailleLisible). */
export function tailleDocumentObra(octets: number, isPt: boolean): string {
  if (octets < 1024) return `${octets} ${isPt ? 'B' : 'o'}`
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} ${isPt ? 'KB' : 'Ko'}`
  return `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')} ${isPt ? 'MB' : 'Mo'}`
}

/** Documents rangés par catégorie, dans l'ordre de CATEGORIES_DOCUMENT_OBRA ; une catégorie vide n'apparaît pas. */
export function documentsParCategorie(documents: readonly DocumentObraEcran[]): Array<{ categorie: CategorieDocumentObra; documents: DocumentObraEcran[] }> {
  const tries = documents.slice().sort(comparerDocumentsObra)
  return CATEGORIES_DOCUMENT_OBRA
    .map(categorie => ({ categorie, documents: tries.filter(d => d.categorie === categorie) }))
    .filter(groupe => groupe.documents.length > 0)
}

// ── Fiche Obra de l'appli Vitfix Equipa (GET /api/btp/equipa/obra) ───────────────────────────────────────────────

/** Une étape du Gantt telle que l'appli la reçoit : ni devis, ni ligne de devis, ni couleur, ni montant. */
export interface TachePlanning {
  id: string
  nom: string
  /** Premier et dernier jour de l'étape (« AAAA-MM-JJ »). */
  debut: string
  fin: string
  /** Horaire de l'étape (« HH:MM »), chaque jour ; null pour une étape sans horaire (créée avant le 28/11/2026). */
  heureDebut: string | null
  heureFin: string | null
  /** Responsable saisi dans le Gantt (texte libre), '' s'il n'y en a pas. */
  responsable: string
  /** Avancement en pour cent (0 à 99 : une étape terminée n'est plus envoyée). */
  avancement: number
}

/** Un jour de travail de l'obra et les étapes prévues ce jour-là. */
export interface JourPlanning {
  /** « AAAA-MM-JJ » */
  jour: string
  taches: TachePlanning[]
}

/** L'obra telle que l'appli la reçoit : de quoi la retrouver, rien d'autre (ni client, ni montant, ni description). */
export interface ObraEquipa {
  id: string
  titre: string
  adresse: string
  /** Position de l'obra pour « Abrir no mapa », null si elle n'est pas connue ou pas valable. */
  latitude: number | null
  longitude: number | null
  dateDebut: string | null
  dateFin: string | null
}

/** Réponse de GET /api/btp/equipa/obra. */
export interface FicheObraEquipa {
  obra: ObraEquipa
  /** Aujourd'hui (« AAAA-MM-JJ »), dans le fuseau du téléphone. */
  aujourdhui: string
  /** Nombre de jours couverts par le planning, aujourd'hui compris. */
  horizonJours: number
  /** Jours de travail de l'obra qui ont au moins une étape, dans l'ordre. */
  planning: JourPlanning[]
  documents: DocumentObraEcran[]
  /** Faux tant que la migration 20261218 n'est pas appliquée : aucun document ne peut encore exister. */
  documentsDisponibles: boolean
}

/** Réponse de GET /api/btp/documents-obra/[id] : l'adresse signée du document. */
export interface LienDocumentObra {
  url: string
  expiresInSeconds: number
  nom: string
  typeMime: string
}
