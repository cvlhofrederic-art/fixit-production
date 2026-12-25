// Construction du brouillon d'une facture d'acompte à partir d'un parent
// (FACTURE émise ou DEVIS). Source unique partagée par FacturesSection
// (« → Acompte ») et DevisSection (« Facturer → Acompte »).
//
// Met à l'échelle TOUTES les collections monétaires au % (via scaleDocumentLines,
// TVA de chaque ligne conservées), pose factureSubType='acompte' + métadonnées
// (ordre / total / %), et relie l'acompte à son devis source le cas échéant.

import { scaleDocumentLines } from '@/lib/devis-totals'
import { devisLinkFields } from '@/lib/devis-utils'
import { dateDuJourLocale } from '@/lib/documents/date-paiement'

export interface AcompteParams {
  percentage: number
  ordre: number
  total: number
  declencheur: string
}

export function buildAcomptePrefill(
  parent: Record<string, unknown>,
  p: AcompteParams,
): Record<string, unknown> {
  const scaled = scaleDocumentLines(
    parent as unknown as Parameters<typeof scaleDocumentLines>[0],
    p.percentage / 100,
  )
  const docNumber = (parent.docNumber as string | undefined) || ''
  const docTitle = (parent.docTitle as string | undefined) || docNumber
  const isDevis = parent.docType === 'devis'
  // Franchise en base (art. 293 B CGI) : artisan EI/auto/micro non assujetti à
  // la TVA. La mention « TVA exigible à l'encaissement » ne s'applique PAS —
  // sinon l'acompte contredirait la mention 293 B sur le PDF V2.
  const isFranchise = parent.tvaEnabled === false
  return {
    ...scaled,
    // Lien devis source : pour un acompte tiré directement d'un devis, on garde
    // la référence (sourceDevisNumber/Id) ; pour un acompte tiré d'une facture,
    // l'éventuel lien hérité du parent est déjà porté par `...scaled`.
    ...(isDevis ? devisLinkFields(parent as { id?: unknown; docNumber?: unknown }) : {}),
    id: undefined,
    docType: 'facture',
    docNumber: '',
    status: 'brouillon',
    savedAt: undefined,
    sentAt: undefined,
    docDate: dateDuJourLocale(),
    docTitle: `Acompte N°${p.ordre} sur ${p.total} (${p.percentage}%) — ${docTitle}`,
    factureSubType: 'acompte',
    // Escompte du PDF artisan (lib/escompte-pdf.ts) : l'acompte imprime ce que son parent imprime.
    escompteSurPdf: parent.escompteSurPdf === true,
    // L'acompte ne porte PAS l'échéancier du devis parent : ce serait un bloc
    // « Échéancier 50/30/20 » parasite sur la facture d'acompte elle-même (qui
    // EST déjà un acompte). Même remise à zéro que buildAvoirPrefill.
    acomptesEnabled: false,
    acomptes: [],
    acompteOrdre: p.ordre,
    acompteTotal: p.total,
    acomptePourcentage: p.percentage,
    acompteDeFactureId: (parent.id as string | undefined) ?? docNumber,
    parentInvoiceNumber: docNumber,
    notes: `Acompte ${p.percentage}% (N°${p.ordre} sur ${p.total}) sur ${isDevis ? 'devis' : 'facture'} ${docNumber}. ` +
           `Déclencheur : ${p.declencheur}.` +
           (isFranchise
             ? ' TVA non applicable, art. 293 B du CGI.'
             : ' TVA exigible à l\'encaissement (art. 289 CGI + BOFIP-TVA-DECLA-30-10-20).'),
  }
}
