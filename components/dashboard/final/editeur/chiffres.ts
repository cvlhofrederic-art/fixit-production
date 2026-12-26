// Montants et textes que l'éditeur répète : indicateurs, résumé, aperçu, barre du bas.
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { echeanceImprimee, type Facture } from '@/lib/btp/factures'
import { formatDelaiExecution } from '@/lib/devis-btp-libelles'
import { compte } from '../commun/formats'

/** Le mot de la langue de l'écran. */
export const mot = (isPt: boolean, pt: string, fr: string): string => (isPt ? pt : fr)

/** Sans TVA facturée (autoliquidation, franchise), le total n'est pas « toutes taxes comprises ». */
export function libelleDuTotal({ regimeTva }: Pick<EditeurDevisBtp, 'regimeTva'>, isPt: boolean): string {
  if (regimeTva !== 'classique') return isPt ? 'Total sem IVA' : 'Total net'
  return isPt ? 'Total com IVA' : 'Total TTC'
}

/** Date limite : fin de validité d'un devis, échéance d'une facture ; nulle si elle ne se calcule pas. */
export function dateLimite(ed: Pick<EditeurDevisBtp, 'docType' | 'docDate' | 'docValidity' | 'paymentDelay' | 'factureSubType'>): Date | null {
  if (!dateValide(ed.docDate)) return null
  if (ed.docType !== 'devis') return ed.factureSubType === 'avoir' ? null : echeanceImprimee({ docDate: ed.docDate, paymentDelay: ed.paymentDelay } as Facture)
  if (Number.isNaN(ed.docValidity) || ed.docValidity <= 0) return null
  const emission = dateDeCle(ed.docDate)
  return new Date(emission.getFullYear(), emission.getMonth(), emission.getDate() + ed.docValidity)
}

/** « 05/06/2030 » pour « 2030-06-05 » ; une date écrite autrement reste telle quelle. */
export const dateLue = (date: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('/') : date)

/** « 1 point manquant », « 3 points manquants ». */
export const pointsManquants = (n: number, isPt: boolean): string => (
  isPt ? compte(n, 'ponto em falta', 'pontos em falta', true) : compte(n, 'point manquant', 'points manquants', false)
)

/** Délai d'exécution avec son unité. Le PDF portugais écrit « dias de calendário » : « dias corridos » est brésilien. */
export const delaiEcrit = (nombre: number, unite: string, enPortugais: boolean): string => (
  formatDelaiExecution(nombre, unite, enPortugais ? 'pt' : 'fr').replace(/corridos?$/, 'de calendário')
)

/** Au téléphone, un long montant de la barre du bas rapetisse au lieu de passer sous les boutons ; ailleurs, la taille de la feuille (19 px). */
export const tailleDuTotalDuBas = (total: string): string | undefined => (total.length > 9 ? `clamp(10px, ${Math.round(420 / total.length) / 10}vw, 19px)` : undefined)
