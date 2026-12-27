'use client'

import { useMemo } from 'react'
import type { ProductLine } from '@/lib/devis-types'
import { ligneTvaHorsClassique } from '@/lib/devis-btp-affichage'
import { montantNetLigne } from '@/lib/remise-commerciale'
import { buildDocumentLines } from '@/lib/devis-totals'
import { sumMoney, round2, assertInvoiceInvariant } from '@/lib/money'
import { computeTva } from '@/lib/tva-calculator'
import * as Sentry from '@sentry/nextjs'
import type { LanguesDevis, RegimeDevis, LignesDevis } from './types'

/** Totaux du document : sous-total, remise, ventilation de la TVA, total ; lignes vues par la remise sur le total. */
export function useTotauxDevis({ lignes, regimeTva, paysTva }: {
  lignes: LignesDevis; regimeTva: RegimeDevis['regimeTva']; paysTva: LanguesDevis['paysTva']
}) {
  const { lines, materialLines, fraisLines, customTables, materialLinesEnabled, fraisLinesEnabled, remiseGlobale } = lignes
  const totaux = useMemo(() => {
    // Source unique de vérité : `buildDocumentLines` (lib/devis-totals.ts)
    // applique le filtrage des sections masquées (materialLinesEnabled /
    // fraisLinesEnabled === false) et l'aplatissement customTables. Tout
    // autre site (PDF, dashboard, API sync) passe par le même helper —
    // aucune divergence possible entre RÉSUMÉ affiché et total persisté.
    const allLines = buildDocumentLines({
      lines, materialLines, fraisLines, customTables,
      materialLinesEnabled, fraisLinesEnabled, remiseGlobale,
    }) as typeof lines
    // Montant d'une ligne : quantité × prix arrondi par ligne (norme BOFiP
    // BOI-TVA-DECLA-30-20-20 §50), remise de la ligne déduite.
    const montantLigne = (l: ProductLine) => montantNetLigne(l.qty || 0, l.priceHT || 0, l.remise)
    // Sous-total via centimes entiers (sumMoney), avant la remise commerciale globale.
    const subTotalBrut = sumMoney(allLines.map(montantLigne))
    // Portugal : une ligne vide (sans désignation ni montant, au taux par défaut 23 %) ne fait pas apparaître
    // « IVA 23 % 0,00 € » à côté des vrais taux (6 % d'une rénovation, 20 % d'un document d'avant), comme le PDF
    // téléchargé depuis la liste (lib/pdf/download-saved-devis.ts) ; un document encore vide garde sa ligne à 23 %.
    // France : calcul inchangé.
    const ligneVide = (l: ProductLine) => !(l.description || '').trim() && montantLigne(l) === 0
    const lignesTva = paysTva === 'pt' && allLines.some(l => !ligneVide(l)) ? allLines.filter(l => !ligneVide(l)) : allLines

    // Source unique de vérité : lib/tva-calculator.ts
    // En franchise/autoliquidation, la TVA est forcée à 0 (override silencieux
    // des tvaRate ligne par ligne) et le total est égal au HT. Les mentions
    // légales et le label de total final ("TOTAL NET" vs "TOTAL TTC") sont
    // également décidés par computeTva(). La remise globale y est répartie
    // entre les taux avant la TVA ; les lignes de déduction d'acompte
    // (horsRemise) restent hors de sa base.
    const tva = computeTva({
      regime: regimeTva,
      lines: lignesTva.map(l => ({
        totalHT: montantLigne(l),
        tvaRate: l.tvaRate || 0,
        horsRemise: l.horsRemise === true,
      })),
      remiseGlobale: remiseGlobale,
    })
    const remise = tva.remiseHT
    const totalHT = round2(subTotalBrut - remise)
    const tvaBreakdown = tva.breakdown
    const tvaEntries = tvaBreakdown.map(b => [b.rate, b.amount] as [number, number])
    const totalTva = tva.totalTVA
    const totalTTC = tva.totalTTC

    // Invariant fiscal — log Sentry si drift > 0,01 € (régime classique uniquement,
    // les autres régimes ont totalTva=0 par définition).
    if (regimeTva === 'classique' && !tva.invariantOk) {
      const inv = assertInvoiceInvariant(totalHT, totalTva, totalTTC)
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[BTP totaux] invariant cassé', { totalHT, totalTva, totalTTC, delta: inv.delta })
      }
      try {
        Sentry.captureMessage('invoice-invariant-broken-btp', {
          level: 'warning',
          extra: { totalHT, totalTva, totalTTC, delta: inv.delta, tvaBreakdownCount: tvaBreakdown.length },
        })
      } catch { /* Sentry indisponible — pas bloquant */ }
    }

    // Lignes vues par le champ de la remise globale (conversions, saisie « en € TTC »), montants nets des
    // remises de ligne : la base d'une remise active, donc les déductions d'acompte d'une facture de solde
    // hors remise même avant qu'une remise soit posée (sinon la base changerait à la première frappe).
    const lignesRemise = (buildDocumentLines({
      lines, materialLines, fraisLines, customTables,
      materialLinesEnabled, fraisLinesEnabled, remiseGlobale,
    }, { deductionsHorsRemise: true }) as typeof lines)
      .map(l => ({ totalHT: montantLigne(l), tvaRate: l.tvaRate || 0, horsRemise: l.horsRemise === true }))
    // Base de la remise globale : les travaux, sans les déductions d'acompte d'une facture de solde.
    const baseRemise = tva.baseRemiseHT
    return { subTotalBrut, remise, totalHT, tvaEntries, tvaBreakdown, totalTva, totalTTC, totalLabel: tva.totalLabel, lignesRemise, baseRemise }
  }, [lines, materialLines, fraisLines, materialLinesEnabled, fraisLinesEnabled, customTables, regimeTva, remiseGlobale, paysTva])
  // Autoliquidation ou franchise : pas de taux à afficher dans le résumé (il montrait « TVA 20 % » à 0,00 €)
  const ligneTvaResume = ligneTvaHorsClassique(regimeTva)

  return {
    totaux, ligneTvaResume,
  }
}
