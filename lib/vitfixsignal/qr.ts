// ── QR code d'une copropriété : matrice, SVG, PNG et affiche PDF ──────────────
//
// La matrice vient de la bibliothèque `qrcode` (déjà utilisée pour les factures PT) ; le rendu SVG est
// fait en React (un seul <path>), sans HTML injecté. Le PNG et l'affiche A4 (jsPDF) ne tournent que
// dans le navigateur (canvas) et ne sont chargés qu'au clic. Depuis le 11/11/2026 : toutes les affiches d'un import en
// un seul PDF (affichesPdfQr, une page par copropriété, même mise en page).
// Depuis le 13/11/2026 (demande du référent métier) : logo du cabinet de la copropriété, quand il en a un (OptionsAfficheQr.logo, PNG
// lu par la route publique du logo) : posé dans une zone BLANCHE sous le bandeau noir (un logo sombre y reste
// lisible), au-dessus du nom de la copropriété, centré, proportions gardées, dans un cadre de 80 × 20 mm ; le reste de la
// page descend de la hauteur du logo (+ 2 mm), l'adresse du lien et le pied de page restent en place (place du logo
// inchangée le 02/12/2026).
// Décision du 02/12/2026 (maquettes validées par le référent métier) : affiche PRINCIPALE aux couleurs du site : bandeau noir de
// 42 mm (même surface qu'avant), logo en texte « VIT » jaune + « FIX » et « Signal » blancs, titre blanc, QR code noir sur
// blanc dans un cadre jaune (marge de silence de 4 modules), textes #0D0D0D / #333333 / #555555. Texte corrigé : « … reçoit
// votre signalement par e-mail. », puis une ligne sur le danger immédiat (112). Helvetica : Montserrat demanderait d'incorporer
// la police au PDF. L'affiche n'existe qu'en français (aucune version portugaise).

export interface MatriceQr {
  /** Nombre de modules par côté. */
  taille: number
  /** Modules sombres, ligne par ligne (taille × taille). */
  sombres: boolean[]
}

/** Matrice du QR code (correction d'erreur M : lisible même partiellement abîmé une fois imprimé). */
export async function matriceQr(texte: string): Promise<MatriceQr> {
  const QRCode = (await import('qrcode')).default
  const code = QRCode.create(texte, { errorCorrectionLevel: 'M' })
  const { size, data } = code.modules
  return { taille: size, sombres: Array.from(data as ArrayLike<number>, (v) => v === 1) }
}

/** Côté du dessin SVG (modules + marge de chaque côté), dans l'unité du viewBox. */
export const coteSvgQr = (matrice: MatriceQr, marge = 2): number => matrice.taille + 2 * marge

/** Un carré par module sombre : « M3 2h1v1h-1z… », à placer dans un <path> du viewBox 0 0 côté côté. */
export function cheminSvgQr(matrice: MatriceQr, marge = 2): string {
  const carres: string[] = []
  for (let y = 0; y < matrice.taille; y++) {
    for (let x = 0; x < matrice.taille; x++) {
      if (matrice.sombres[y * matrice.taille + x]) carres.push(`M${x + marge} ${y + marge}h1v1h-1z`)
    }
  }
  return carres.join('')
}

/** PNG (data URL) du QR code, navigateur seulement ; null sans canvas (tests, serveur). */
export function pngQr(matrice: MatriceQr, pixelsParModule = 16, marge = 4): string | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  const cote = (matrice.taille + 2 * marge) * pixelsParModule
  canvas.width = cote
  canvas.height = cote
  const contexte = canvas.getContext('2d')
  if (!contexte) return null
  contexte.fillStyle = '#FFFFFF'
  contexte.fillRect(0, 0, cote, cote)
  contexte.fillStyle = '#0D0D0D'
  for (let y = 0; y < matrice.taille; y++) {
    for (let x = 0; x < matrice.taille; x++) {
      if (matrice.sombres[y * matrice.taille + x]) {
        contexte.fillRect((x + marge) * pixelsParModule, (y + marge) * pixelsParModule, pixelsParModule, pixelsParModule)
      }
    }
  }
  return canvas.toDataURL('image/png')
}

/** « parc-bois-fictif » : nom de fichier sûr tiré du nom de la copropriété. */
export function nomFichierQr(nom: string): string {
  const base = nom.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return base || 'copropriete'
}

/** Déclenche le téléchargement d'un fichier (data URL ou Blob) dans le navigateur. */
export function telechargerFichier(nomFichier: string, contenu: Blob | string): void {
  if (typeof document === 'undefined') return
  const url = typeof contenu === 'string' ? contenu : URL.createObjectURL(contenu)
  const lien = document.createElement('a')
  lien.href = url
  lien.download = nomFichier
  lien.rel = 'noopener'
  document.body.appendChild(lien)
  lien.click()
  lien.remove()
  if (typeof contenu !== 'string') setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export interface AfficheQr {
  nom: string
  adresse: string
  url: string
  matrice: MatriceQr
}

/** Une copropriété dont on veut l'affiche ; la matrice du QR code est calculée au moment de l'impression. */
export type ElementAfficheQr = Omit<AfficheQr, 'matrice'>

/** Logo du cabinet pour l'affiche : le PNG (revérifié, lu par la route publique du logo) et sa taille en pixels. */
export interface LogoAfficheQr {
  png: Uint8Array
  largeur: number
  hauteur: number
}

export interface OptionsAfficheQr {
  /** Logo du cabinet de la copropriété ; absent ou null : l'affiche d'avant, à l'identique. */
  logo?: LogoAfficheQr | null
}

/**
 * Cadre du logo sur l'affiche (mm) : largeur et hauteur maximales, haut du logo (6 mm sous le bandeau de 42 mm), espace
 * ajouté sous le logo au décalage du reste de la page.
 */
export const CADRE_LOGO_AFFICHE_QR = { largeur: 80, hauteur: 20, haut: 48, espace: 2 } as const
/** Alias jsPDF du logo : sur toutes les pages d'un même PDF, l'image n'est incorporée qu'une fois. */
const ALIAS_LOGO_AFFICHE_QR = 'logo-cabinet'

/** Taille du logo sur l'affiche (mm) : la plus grande qui tient dans le cadre, proportions gardées. */
export function tailleLogoAfficheQr(logo: Pick<LogoAfficheQr, 'largeur' | 'hauteur'>): { largeur: number; hauteur: number } {
  const echelle = Math.min(CADRE_LOGO_AFFICHE_QR.largeur / logo.largeur, CADRE_LOGO_AFFICHE_QR.hauteur / logo.hauteur)
  return { largeur: logo.largeur * echelle, hauteur: logo.hauteur * echelle }
}

type DocumentPdf = InstanceType<typeof import('jspdf').jsPDF>

/**
 * Affiche A4 à imprimer et poser dans la copropriété : bandeau, nom de la copropriété, consigne, QR code,
 * adresse du lien. Police Helvetica (caractères latins, apostrophes droites).
 */
export async function affichePdfQr(affiche: AfficheQr, options: OptionsAfficheQr = {}): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  dessinerAfficheQr(pdf, affiche, options.logo ?? null)
  return pdf.output('blob')
}

/**
 * Toutes les affiches d'une liste (après un import) : UN PDF, une page par copropriété, même mise en page que
 * affichePdfQr. jsPDF et qrcode chargés à l'appel (clic) ; pages produites l'une après l'autre, avancement à chacune.
 */
export async function affichesPdfQr(
  liste: readonly ElementAfficheQr[], onAvancement?: (fait: number, total: number) => void, options: OptionsAfficheQr = {},
): Promise<Blob> {
  if (liste.length === 0) throw new RangeError('aucune affiche à préparer')
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  for (const [i, element] of liste.entries()) {
    if (i > 0) pdf.addPage()
    dessinerAfficheQr(pdf, { ...element, matrice: await matriceQr(element.url) }, options.logo ?? null)
    onAvancement?.(i + 1, liste.length)
  }
  return pdf.output('blob')
}

/** Texte de l'affiche, sous le QR code (décision du 02/12/2026 : « par e-mail », plus de « immédiatement »). */
export const TEXTES_AFFICHE_QR = {
  scannez: "Scannez ce QR code avec l'appareil photo de votre téléphone",
  explication:
    "Décrivez le problème (fuite, panne, ascenseur, parties communes...) et laissez vos coordonnées : l'administrateur de la copropriété reçoit votre signalement par e-mail.",
  danger: 'En cas de danger immédiat (incendie, gaz, personne en danger), appelez le 112.',
} as const

/** Logo en texte centré sur la page : « VIT » jaune, « FIX » et « Signal » blancs (à poser sur le bandeau noir). */
function dessinerLogoTexteQr(pdf: DocumentPdf, centre: number, y: number): void {
  const taille = 20
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(taille)
  const ecart = 0.3 * taille * 0.3528
  const largeurVit = pdf.getTextWidth('VIT')
  const largeurFix = pdf.getTextWidth('FIX')
  const x = centre - (largeurVit + largeurFix + ecart + pdf.getTextWidth('Signal')) / 2
  pdf.setTextColor(255, 214, 0)
  pdf.text('VIT', x, y)
  pdf.setTextColor(255, 255, 255)
  pdf.text('FIX', x + largeurVit, y)
  pdf.text('Signal', x + largeurVit + largeurFix + ecart, y)
}

/** Largeur du nom et de l'adresse sur l'affiche (mm). */
const LARGEUR_TEXTE_AFFICHE_QR = 180
/** Interligne de jsPDF (1,15) pour une taille en points, en mm. */
const interligneMm = (taille: number): number => taille * 1.15 * (25.4 / 72)

/**
 * Texte long de l'affiche (décision du 03/12/2026) : la plus grande des tailles proposées où il tient sur lignesMax, sinon
 * la plus petite. La police et la taille retenues restent posées dans le document.
 */
function mesurerTexteAfficheQr(pdf: DocumentPdf, texte: string, tailles: readonly number[], lignesMax: number): { lignes: number; taille: number } {
  let mesure = { lignes: 1, taille: tailles[0] }
  for (const taille of tailles) {
    pdf.setFontSize(taille)
    const lignes: string[] = pdf.splitTextToSize(texte, LARGEUR_TEXTE_AFFICHE_QR)
    mesure = { lignes: lignes.length, taille }
    if (lignes.length <= lignesMax) break
  }
  return mesure
}

/** Côté du QR code (mm) : 105, réduit seulement si un nom et une adresse très longs poussent le texte du bas sur le lien. */
const COTE_QR_AFFICHE = { normal: 105, mini: 75, basMaxi: 262 } as const

/** Une affiche sur la page courante du document ; le logo du cabinet, s'il y en a un, sous le bandeau. */
function dessinerAfficheQr(pdf: DocumentPdf, affiche: AfficheQr, logo: LogoAfficheQr | null): void {
  const largeur = 210
  const centre = largeur / 2

  pdf.setFillColor(13, 13, 13)
  pdf.rect(0, 0, largeur, 42, 'F')
  dessinerLogoTexteQr(pdf, centre, 16)
  pdf.setTextColor(255, 255, 255)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(24)
  pdf.text('Un problème dans la copropriété ?', centre, 30, { align: 'center' })

  // Zone blanche du logo : tout ce qui suit descend d'autant ; sans logo, rien ne change (décalage nul, aucun appel).
  let decalage = 0
  if (logo) {
    const taille = tailleLogoAfficheQr(logo)
    pdf.addImage(logo.png, 'PNG', centre - taille.largeur / 2, CADRE_LOGO_AFFICHE_QR.haut, taille.largeur, taille.hauteur, ALIAS_LOGO_AFFICHE_QR, 'FAST')
    decalage = taille.hauteur + CADRE_LOGO_AFFICHE_QR.espace
  }

  // Un nom ou une adresse longs descendent ce qui suit ; une ligne de nom, deux d'adresse : mise en page d'origine.
  pdf.setTextColor(13, 13, 13)
  const nom = mesurerTexteAfficheQr(pdf, affiche.nom, [22, 18, 15], 2)
  pdf.text(affiche.nom, centre, 60 + decalage, { align: 'center', maxWidth: LARGEUR_TEXTE_AFFICHE_QR })
  decalage += (nom.lignes - 1) * interligneMm(nom.taille)
  if (affiche.adresse) {
    pdf.setFont('helvetica', 'normal')
    pdf.setTextColor(85, 85, 85)
    const adresse = mesurerTexteAfficheQr(pdf, affiche.adresse, [13, 10], 2)
    pdf.text(affiche.adresse, centre, 70 + decalage, { align: 'center', maxWidth: LARGEUR_TEXTE_AFFICHE_QR })
    decalage += Math.max(0, adresse.lignes - 2) * interligneMm(adresse.taille)
  }

  const yQr = 80 + decalage
  const depassement = Math.max(0, yQr + COTE_QR_AFFICHE.normal + 39 - COTE_QR_AFFICHE.basMaxi)
  const coteQr = Math.max(COTE_QR_AFFICHE.mini, COTE_QR_AFFICHE.normal - depassement)
  // Cadre jaune de 2,2 mm autour du QR code noir sur blanc (marge de silence de 4 modules dans l'image).
  pdf.setFillColor(255, 214, 0)
  pdf.roundedRect(centre - coteQr / 2, yQr, coteQr, coteQr, 5, 5, 'F')
  const png = pngQr(affiche.matrice, 16, 4)
  if (png) pdf.addImage(png, 'PNG', centre - coteQr / 2 + 2.2, yQr + 2.2, coteQr - 4.4, coteQr - 4.4)

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(16)
  pdf.setTextColor(13, 13, 13)
  pdf.text(TEXTES_AFFICHE_QR.scannez, centre, yQr + coteQr + 14, { align: 'center', maxWidth: 180 })
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(12.5)
  pdf.setTextColor(51, 51, 51)
  pdf.text(TEXTES_AFFICHE_QR.explication, centre, yQr + coteQr + 24, { align: 'center', maxWidth: 170 })
  pdf.setFont('helvetica', 'bold')
  pdf.setTextColor(13, 13, 13)
  pdf.text(TEXTES_AFFICHE_QR.danger, centre, yQr + coteQr + 39, { align: 'center', maxWidth: 170 })

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10)
  pdf.setTextColor(85, 85, 85)
  pdf.text(affiche.url, centre, 272, { align: 'center' })
  pdf.setFontSize(9)
  pdf.text('Vitfix Signal', centre, 284, { align: 'center' })
}
