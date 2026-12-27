/**
 * Redimensionnement d'une image dans le navigateur avant envoi (photo de profil, logo d'artisan) : 512 px de côté
 * au plus, encodée en WebP quand le navigateur sait l'écrire (PNG sinon, transparence conservée). Lot 3 de
 * l'analyse Sentry du 28/10/2026 : un logo envoyé tel quel pesait jusqu'à 500 Ko de base64 ; redimensionné, il
 * pèse quelques dizaines de Ko dans Storage, les PDF et la fiche publique.
 *
 * Si le navigateur ne sait ni décoder ni encoder l'image, la data: URL du fichier d'origine est renvoyée : l'envoi
 * reste possible et la route /api/save-logo contrôle le format réel.
 */
export const COTE_MAX_IMAGE_ARTISAN = 512
export const QUALITE_WEBP = 0.9
/** Au-delà, le décodage est abandonné et le fichier d'origine est envoyé tel quel. */
export const DELAI_DECODAGE_MS = 10_000

function avecDelai<T>(promesse: Promise<T>, delaiMs: number): Promise<T> {
  return new Promise<T>((resoudre, rejeter) => {
    const minuteur = setTimeout(() => rejeter(new Error(`décodage abandonné après ${delaiMs} ms`)), delaiMs)
    promesse.then(
      (valeur) => { clearTimeout(minuteur); resoudre(valeur) },
      (erreur: unknown) => { clearTimeout(minuteur); rejeter(erreur) },
    )
  })
}

export interface Dimensions {
  largeur: number
  hauteur: number
}

/** Dimensions cibles : rapport conservé, plus grand côté ramené à `coteMax` au plus, jamais agrandi. */
export function calculerDimensions(largeur: number, hauteur: number, coteMax: number = COTE_MAX_IMAGE_ARTISAN): Dimensions {
  if (!(largeur > 0) || !(hauteur > 0) || !(coteMax > 0)) return { largeur: 0, hauteur: 0 }
  const plusGrand = Math.max(largeur, hauteur)
  if (plusGrand <= coteMax) return { largeur: Math.round(largeur), hauteur: Math.round(hauteur) }
  const ratio = coteMax / plusGrand
  return {
    largeur: Math.max(1, Math.round(largeur * ratio)),
    hauteur: Math.max(1, Math.round(hauteur * ratio)),
  }
}

function lireEnDataUrl(fichier: Blob): Promise<string> {
  return new Promise((resoudre, rejeter) => {
    const lecteur = new FileReader()
    lecteur.onload = () => resoudre(String(lecteur.result ?? ''))
    lecteur.onerror = () => rejeter(lecteur.error ?? new Error('lecture du fichier impossible'))
    lecteur.readAsDataURL(fichier)
  })
}

interface SourceImage {
  source: CanvasImageSource
  largeur: number
  hauteur: number
  liberer: () => void
}

/**
 * Image décodée, orientation EXIF appliquée : une photo de téléphone prise en portrait est enregistrée couchée, avec
 * une étiquette « tourner de 90° » que le canvas perdrait. Vérifié le 06/12/2026 dans Chromium 156 : avec ou sans
 * l'option, et par <img>, la photo est redressée. L'option est demandée explicitement pour les autres moteurs ; un
 * navigateur qui ne la connaît pas refuse l'appel (TypeError) et l'image passe par <img>, qui redresse aussi
 * (image-orientation: from-image, comportement par défaut depuis 2020). Une image illisible échoue comme avant.
 */
async function chargerSource(fichier: Blob): Promise<SourceImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(fichier, { imageOrientation: 'from-image' })
      return { source: bitmap, largeur: bitmap.width, hauteur: bitmap.height, liberer: () => bitmap.close() }
    } catch (erreur) {
      if (!(erreur instanceof TypeError)) throw erreur
    }
  }
  const url = URL.createObjectURL(fichier)
  const image = await new Promise<HTMLImageElement>((resoudre, rejeter) => {
    const img = new Image()
    img.onload = () => resoudre(img)
    img.onerror = () => rejeter(new Error('image illisible'))
    img.src = url
  })
  return { source: image, largeur: image.naturalWidth, hauteur: image.naturalHeight, liberer: () => URL.revokeObjectURL(url) }
}

function canvasVersBlob(canvas: HTMLCanvasElement, type: string, qualite?: number): Promise<Blob | null> {
  return new Promise((resoudre) => canvas.toBlob(resoudre, type, qualite))
}

export interface ImageRedimensionnee {
  /** data: URL (format demandé, ou PNG si le navigateur ne sait pas l'écrire ; format d'origine si non redimensionnée). */
  dataUrl: string
  redimensionnee: boolean
  /**
   * L'image écrite, quand elle est redimensionnée : à envoyer telle quelle. Relire `dataUrl` par fetch() échoue en
   * production, la CSP n'autorisant pas `data:` dans connect-src (justificatifs des contas BTP, 04/12/2026).
   */
  blob?: Blob
}

/**
 * Format d'écriture. WebP par défaut (logos : transparence conservée). JPEG pour une photo : tous les navigateurs
 * savent l'écrire, alors que Safari rend un PNG, plusieurs fois plus lourd, quand on lui demande du WebP.
 */
export interface EncodageImage {
  type: 'image/webp' | 'image/jpeg'
  qualite: number
}

const ENCODAGE_WEBP: EncodageImage = { type: 'image/webp', qualite: QUALITE_WEBP }

export async function redimensionnerImage(
  fichier: Blob,
  coteMax: number = COTE_MAX_IMAGE_ARTISAN,
  delaiMs: number = DELAI_DECODAGE_MS,
  encodage: EncodageImage = ENCODAGE_WEBP,
): Promise<ImageRedimensionnee> {
  try {
    const { source, largeur, hauteur, liberer } = await avecDelai(chargerSource(fichier), delaiMs)
    try {
      const cible = calculerDimensions(largeur, hauteur, coteMax)
      if (cible.largeur === 0) throw new Error('dimensions nulles')
      const canvas = document.createElement('canvas')
      canvas.width = cible.largeur
      canvas.height = cible.hauteur
      const contexte = canvas.getContext('2d')
      if (!contexte) throw new Error('canvas 2d indisponible')
      // Le JPEG n'a pas de transparence : fond blanc plutôt que noir sous une image détourée.
      if (encodage.type === 'image/jpeg') {
        contexte.fillStyle = '#ffffff'
        contexte.fillRect(0, 0, cible.largeur, cible.hauteur)
      }
      contexte.drawImage(source, 0, 0, cible.largeur, cible.hauteur)
      let blob = await canvasVersBlob(canvas, encodage.type, encodage.qualite)
      // Navigateur sans encodeur pour ce format (WebP sous Safari) : il renvoie un PNG ou null.
      if (blob?.type !== encodage.type) blob = await canvasVersBlob(canvas, 'image/png')
      if (!blob) throw new Error('encodage impossible')
      return { dataUrl: await lireEnDataUrl(blob), redimensionnee: true, blob }
    } finally {
      liberer()
    }
  } catch {
    return { dataUrl: await lireEnDataUrl(fichier), redimensionnee: false }
  }
}
