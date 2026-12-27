/** Une seule TVA par facture, la même pour Comptabilité & Fiscalité et pour Comptabilité intelligente (design final). */
import { describe, expect, it } from 'vitest'
import { taxeAPayer } from '@/components/dashboard/final/contabilidade-ia/fiscalite'
import { compte, totalDesVentes, ventesDe } from '@/lib/btp/contabilidade'
import type { Facture } from '@/lib/btp/factures'
import { facturationDuPainel } from '@/lib/btp/painel'
import { avoir, facture } from '../helpers/documents-btp'

type Pays = 'FR' | 'PT'
const lignes = (...lines: object[]) => ({ docDate: '2030-01-31', lines })
const sansLigne = { docDate: '2030-01-31', lines: undefined }

const ventes = (documents: readonly unknown[], pays: Pays) => ventesDe(documents as Facture[], facturationDuPainel(documents as never), pays)
/** TVA facturée en 2030, lue par chacun des deux écrans ; null : inconnue. */
function lesDeux(documents: readonly unknown[], pays: Pays) {
  const autre = taxeAPayer({ documents: documents as Facture[], depenses: [], annee: 2030, pays })
  return [totalDesVentes(ventes(documents, pays).filter(compte)).tva, autre === 'incomplète' ? null : autre]
}

describe('même TVA dans les deux comptabilités', () => {
  // Attendus calculés à la main : montant × taux, taux par taux.
  const cas: [string, object, number | null, number | null][] = [
    ['ligne sans taux : taux normal du pays', facture('F-1', 0, lignes({ totalHT: 1000 })), 200, 230],
    ['plusieurs taux, dont un nul', facture('F-1', 0, lignes({ totalHT: 1000, tvaRate: 20 }, { totalHT: 200, tvaRate: 5.5 }, { totalHT: 50, tvaRate: 0 })), 211, 211],
    ['anciens noms des champs', facture('F-1', 0, lignes({ total_ht: 1000, tva_rate: 10 }, { total: 100, tva_rate: 6 })), 106, 106],
    ['montant et taux écrits en texte', facture('F-1', 0, lignes({ totalHT: '100', tvaRate: '10' })), 10, 10],
    ['matériaux, frais et corps d’état', facture('F-1', 0, {
      ...lignes({ totalHT: 100, tvaRate: 10 }), materialLines: [{ totalHT: 200, tvaRate: 20 }], fraisAnnexes: [{ total_ht: 50, tva_rate: 20 }], customTables: [{ id: 't', lines: [{ totalHT: 300, tvaRate: 6 }] }],
    }), 78, 78],
    ['remise de 10 %', facture('F-1', 0, { ...lignes({ totalHT: 1000, tvaRate: 20 }), remiseGlobale: { type: 'pourcentage', valeur: 10 } }), 180, 180],
    ['franchise', facture('F-1', 0, { ...lignes({ totalHT: 1000, tvaRate: 20 }), tvaEnabled: false }), 0, 0],
    ['autoliquidation', facture('F-1', 0, { ...lignes({ totalHT: 1000, tvaRate: 20 }), autoliquidationBTP: true }), 0, 0],
    ['total seul : inconnue', facture('F-1', 0, { ...sansLigne, totalHT: 500 }), null, null],
    ['total seul en centimes : inconnue', facture('F-1', 0, { ...sansLigne, total_ht_cents: 50000 }), null, null],
    ['total seul, en franchise : aucune', facture('F-1', 0, { ...sansLigne, totalHT: 500, tvaEnabled: false }), 0, 0],
    ['ni ligne ni total', facture('F-1', 0, sansLigne), 0, 0],
    ['avoir', avoir('NC-1', 100, 'F-9', lignes({ totalHT: -100, tvaRate: 20 })), -20, -20],
  ]
  it.each(cas)('%s', (_nom, document, enFrance, auPortugal) => {
    expect(lesDeux([document], 'FR')).toEqual([enFrance, enFrance])
    expect(lesDeux([document], 'PT')).toEqual([auPortugal, auPortugal])
  })

  it('une seule facture sans TVA connue : le hors taxe reste, ni TVA ni TTC inventés', () => {
    const lues = ventes([facture('F-1', 0, lignes({ totalHT: 1000, tvaRate: 20 })), facture('F-2', 0, { ...sansLigne, totalHT: 500 })], 'FR')
    expect(totalDesVentes(lues)).toEqual({ ht: 1500, tva: null, ttc: null, sansTva: 1 })
    expect(lues[1]).toMatchObject({ ht: 500, tva: null, ttc: null, taux: [] })
  })
})
