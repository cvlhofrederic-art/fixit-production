/** Références de chantier : leur forme, leurs catégories et l'issue d'un ajout. Partagées par l'écran actuel et le design final. */

/** Référence rangée dans le navigateur, la dernière ajoutée en tête. */
export interface ReferenceChantier {
  id: string
  url: string
  title: string
  category: string
  uploadedAt: string
  maitreOuvrage?: string
  montantHT?: string
  corps?: string
}

/** Catégorie d'une nouvelle référence, tant que le compte n'en choisit pas une autre. */
export const CATEGORIE_PAR_DEFAUT = 'Gros œuvre / Maçonnerie'

/** Catégories de la société et de l'artisan : la valeur française est celle qui se range et se compare, dans les deux langues. */
export const CATEGORIES_REFERENCES = [
  'VRD / Terrassement',
  CATEGORIE_PAR_DEFAUT,
  'Charpente / Couverture',
  'Second œuvre',
  'Menuiserie / Serrurerie',
  'Électricité CFO/CFA',
  'Plomberie / CVC',
  'Façade / ITE',
  'Aménagement intérieur',
  'Réhabilitation',
  'Neuf',
  'Autre',
] as const

export type CategorieReference = (typeof CATEGORIES_REFERENCES)[number]

/** Affichage en portugais ; une catégorie d'une autre liste n'y est pas. */
export const CATEGORIES_REFERENCES_PT: Readonly<Record<string, string>> = {
  'VRD / Terrassement': 'Infraestruturas / Terraplanagem',
  'Gros œuvre / Maçonnerie': 'Estrutura / Alvenaria',
  'Charpente / Couverture': 'Estruturas de madeira / Coberturas',
  'Second œuvre': 'Acabamentos',
  'Menuiserie / Serrurerie': 'Carpintaria / Serralharia',
  'Électricité CFO/CFA': 'Eletricidade / Telecomunicações',
  'Plomberie / CVC': 'Canalização / AVAC',
  'Façade / ITE': 'Fachadas / Capoto',
  'Aménagement intérieur': 'Remodelação de interiores',
  'Réhabilitation': 'Reabilitação',
  'Neuf': 'Construção nova',
  'Autre': 'Outro',
}

/** Clé du navigateur : chaque compte a sa propre liste, celui d'un membre de l'équipe compris. */
export const cleReferences = (ficheId: string | undefined): string => `fixit_portfolio_${ficheId}`

/** Titre proposé pour une photo : le nom du fichier, sans son extension ni ses tirets. */
export const titreDuFichier = (nom: string): string => nom.replace(/\.[^.]+$/, '').replaceAll(/[-_]/g, ' ')

// ── Ajout d'une référence ──

/** Au-delà, la route refuse le fichier. */
export const POIDS_MAXIMAL = 10 * 1024 * 1024
/** Images que la route garde et que tout navigateur sait montrer (pas HEIC). */
export const FORMATS_ACCEPTES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

/** Ce qu'est devenu l'ajout : fait, ou pourquoi il ne l'est pas. */
export type IssueReference =
  | 'ajoutée'
  | 'format'
  | 'taille'
  /** Trop d'envois en une minute. */
  | 'cadence'
  | 'session'
  /** Ce compte ne peut pas déposer de photo. */
  | 'interdit'
  | 'serveur'
  | 'réseau'
  /** La photo est arrivée, mais le navigateur n'a pas gardé la référence. */
  | 'non gardée'

/** Ce que le serveur refuserait, vu avant l'envoi ; undefined : le fichier peut partir. */
export function refusDuFichier({ type, size }: Pick<File, 'type' | 'size'>): 'format' | 'taille' | undefined {
  if (!FORMATS_ACCEPTES.includes(type)) return 'format'
  return size > POIDS_MAXIMAL ? 'taille' : undefined
}

const ISSUES: Readonly<Record<number, IssueReference>> = { 400: 'format', 401: 'session', 403: 'interdit', 429: 'cadence' }

/** Issue d'un envoi que le serveur n'a pas gardé, d'après son code : son message n'est écrit qu'en français. */
export const issueDuRefus = (statut: number): IssueReference => ISSUES[statut] ?? 'serveur'
