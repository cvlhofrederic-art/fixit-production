/**
 * Valeurs d'un document artisan écrites en français, traduites sur un PDF artisan portugais
 * (lib/pdf/devis-generator-v2.ts, `locale: 'pt'`), 04/12/2026 :
 * - le délai d'exécution, que le formulaire (components/DevisFactureForm.tsx) enregistre toujours en français
 *   (« 3 jours ouvrés »), et le repli « À convenir » d'un délai vide (lib/pdf/build-v2-input.ts,
 *   lib/pdf/download-saved-devis.ts) ;
 * - l'échéance et le libellé d'acompte et le mode de paiement d'un document créé sur /fr (sur /pt, le formulaire les
 *   enregistre déjà en portugais).
 *
 * Module sans dépendance : le PDF BTP a ses propres traducteurs (lib/pdf/textes-pdf-v3-pt.ts), mais ils tirent le
 * gabarit Method et le générateur V3 entier, que le PDF artisan n'a pas à charger. Une valeur inconnue (texte libre,
 * déjà en portugais) ou absente est rendue telle quelle (absente : chaîne vide).
 */

/** Valeur d'une table de correspondance, sans lire les propriétés héritées (« constructor », « toString »…). */
function correspondance(table: Readonly<Record<string, string>>, valeur: unknown): string {
  const texte = String(valeur ?? '')
  const cle = texte.trim()
  return Object.prototype.hasOwnProperty.call(table, cle) ? table[cle] : texte
}

/** Délai d'exécution (« 3 jours ouvrés », « 1 jour calendaire », « À convenir ») → PT-PT. */
export function delaiArtisanPt(delai: string | null | undefined): string {
  const texte = String(delai ?? '').trim()
  if (texte === 'À convenir') return 'A combinar'
  const m = /^(\d+)\s+jours?\s+(ouvr[ée]s?|calendaires?)$/i.exec(texte)
  if (!m) return texte
  const nombre = Number(m[1])
  const plusieurs = nombre > 1
  if (/^ouvr/i.test(m[2])) return `${nombre} ${plusieurs ? 'dias úteis' : 'dia útil'}`
  return `${nombre} ${plusieurs ? 'dias de calendário' : 'dia de calendário'}`
}

/** Échéances d'acompte du formulaire artisan en français → les libellés du formulaire portugais. */
const ECHEANCES_PT: Readonly<Record<string, string>> = {
  'À la signature': 'Na assinatura',
  'Au démarrage des travaux': 'No início dos trabalhos',
  'À mi-parcours': 'A meio do projeto',
  'À la livraison': 'Na entrega',
}

export function echeanceAcompteArtisanPt(declencheur: string | null | undefined): string {
  return correspondance(ECHEANCES_PT, declencheur)
}

/** Libellé d'acompte par défaut du formulaire français (« Acompte 2 ») → « Adiantamento 2 » ; un autre reste tel quel. */
export function libelleAcompteArtisanPt(libelle: string | null | undefined): string {
  const texte = String(libelle ?? '')
  const m = /^Acompte\s+(\d+)$/i.exec(texte.trim())
  return m ? `Adiantamento ${m[1]}` : texte
}

/**
 * Modes de paiement du formulaire artisan (locales/fr.json, devis.paymentModeOptions) → ceux de locales/pt.json. Le
 * choix « Virement + Chèque » est enregistré « Virement bancaire + Chèque » (transfert + chèque, DevisFactureForm).
 */
const MODES_PAIEMENT_PT: Readonly<Record<string, string>> = {
  'Virement bancaire': 'Transferência bancária',
  'Carte bancaire': 'Cartão bancário',
  'Chèque': 'Cheque',
  'Espèces': 'Numerário',
  'Virement bancaire + Chèque': 'Transferência bancária + Cheque',
}

export function modePaiementArtisanPt(mode: string | null | undefined): string {
  return correspondance(MODES_PAIEMENT_PT, mode)
}
