/**
 * Fichier des écritures comptables (FEC) de l'appli des artisans (lib/documents/export-fec.ts).
 * Constat du 28/12/2026 : les ventes venaient des rendez-vous terminés, avec un numéro fabriqué et 20 % de TVA pour tous,
 * sur des lignes de 17 valeurs pour 18 colonnes et des montants à point.
 */
import { describe, expect, it } from 'vitest'
import { fichierFec, type DepenseAExporter, type FactureAExporter } from '@/lib/documents/export-fec'
import { estDocumentEmis } from '@/lib/documents/liste-effective'
import { totalTtcListe, type PersistedDocument } from '@/lib/documents/liste-factures'
import { recettesDesFactures } from '@/lib/documents/recettes-factures'
import { VERSION_RENDU_COMPLET } from '@/lib/version-rendu'

const ligne = (totalHT: number, tvaRate: number) => ({ id: totalHT, description: 'Travaux', qty: 1, unit: 'f', priceHT: totalHT, tvaRate, totalHT })
const facture = (docNumber: string, lines: object[], reste: object = {}) => ({
  docType: 'facture', docNumber, status: 'pending', docDate: '2026-11-05', clientName: 'Client Essai', tvaEnabled: true,
  versionRendu: VERSION_RENDU_COMPLET, lines, ...reste,
}) as FactureAExporter

/** Chaque ligne du fichier, rangée par nom de colonne. */
function lire({ contenu }: { contenu: string }): Record<string, string>[] {
  const [entete, ...lignes] = contenu.split('\n').map((l) => l.split('|'))
  return lignes.map((valeurs) => Object.fromEntries(entete.map((nom, rang) => [nom, valeurs[rang]])))
}
const comptes = (documents: FactureAExporter[], depenses: DepenseAExporter[] = []) =>
  lire(fichierFec(documents, depenses)).map((l) => [l.CompteNum, l.Debit, l.Credit])
const enCentimes = (montant: string) => Number(montant.replace(',', ''))

describe('Export comptable des artisans', () => {
  it('une facture : son numéro, sa date, son client, et sa TVA taux par taux', () => {
    const [prestation, reduite, normale, client] = lire(fichierFec([facture('FAC-2026-014', [ligne(1000, 10), ligne(200, 20)])], []))
    expect(prestation).toEqual({
      JournalCode: 'VE', JournalLib: 'Journal des Ventes', EcritureNum: '000001', EcritureDate: '20261105',
      CompteNum: '706000', CompteLib: 'Prestations de services', CompAuxNum: '', CompAuxLib: '',
      PieceRef: 'FAC-2026-014', PieceDate: '20261105', EcritureLib: 'Facture FAC-2026-014 - Client Essai',
      Debit: '0,00', Credit: '1200,00', EcritureLet: '', DateLet: '', ValidDate: '', Montantdevise: '', Idevise: '',
    })
    expect(reduite).toMatchObject({ CompteNum: '445710', EcritureLib: 'TVA 10 % - Facture FAC-2026-014 - Client Essai', Credit: '100,00' })
    expect(normale).toMatchObject({ CompteNum: '445710', EcritureLib: 'TVA 20 % - Facture FAC-2026-014 - Client Essai', Credit: '40,00' })
    expect(client).toMatchObject({ CompteNum: '411000', CompAuxNum: 'Client Essai', CompAuxLib: 'Client Essai', Debit: '1340,00', Credit: '0,00' })
  })

  it.each([
    ['franchise en base', { tvaEnabled: false }, [['706000', '0,00', '500,00'], ['411000', '500,00', '0,00']]],
    ['autoliquidation', { regimeTva: 'autoliquidation_btp' }, [['706000', '0,00', '500,00'], ['411000', '500,00', '0,00']]],
    ['Portugal, 23 %', { lines: [ligne(500, 23)] }, [['706000', '0,00', '500,00'], ['445710', '0,00', '115,00'], ['411000', '615,00', '0,00']]],
    ['avoir, écrit à l’envers', { factureSubType: 'avoir', lines: [ligne(-500, 20)] }, [['706000', '500,00', '0,00'], ['445710', '100,00', '0,00'], ['411000', '0,00', '600,00']]],
    ['remise de 10 % sur le total', { remiseGlobale: { type: 'pourcentage', valeur: 10 } }, [['706000', '0,00', '450,00'], ['445710', '0,00', '90,00'], ['411000', '540,00', '0,00']]],
  ])('%s', (_cas, reste, attendu) => {
    expect(comptes([facture('F-1', [ligne(500, 20)], reste)])).toEqual(attendu)
  })

  it('les mêmes factures et le même total que « Chiffre d’affaires »', () => {
    const documents = [
      facture('F-1', [ligne(1000, 20)], { status: 'paid' }),
      facture('F-2', [ligne(300, 20)], { factureSubType: 'acompte', parentInvoiceNumber: 'F-1', status: 'paid' }),
      facture('F-3', [ligne(700, 10)], { status: 'cancelled' }),
      facture('F-4', [ligne(-200, 20)], { factureSubType: 'avoir', parentInvoiceNumber: 'F-1' }),
      facture('BR-5', [ligne(90, 20)], { status: 'draft' }),
      facture('DEV-6', [ligne(4000, 20)], { docType: 'devis', status: 'signe' }),
      facture('F-7', [ligne(60.5, 5.5)]),
    ]
    const ecrit = lire(fichierFec(documents, []))
    expect([...new Set(ecrit.map((l) => l.PieceRef))]).toEqual(['F-1', 'F-4', 'F-7'])
    const prestations = ecrit.filter((l) => l.CompteNum === '706000')
    const total = prestations.reduce((somme, l) => somme + enCentimes(l.Credit) - enCentimes(l.Debit), 0)
    expect(total / 100).toBe(recettesDesFactures(documents.filter(estDocumentEmis))!.chiffreAffaires)
  })

  it.each([
    ['au rendu complet', { versionRendu: VERSION_RENDU_COMPLET }, '1440,00'],
    ['d’avant : sans ses matériaux, comme son PDF', { versionRendu: undefined }, '1200,00'],
  ])('un document %s : le total payé par le client est celui de la liste des factures', (_cas, version, ttc) => {
    const document = facture('F-1', [ligne(1000, 20)], { materialLinesEnabled: true, materialLines: [ligne(200, 20)], ...version })
    const client = lire(fichierFec([document], [])).at(-1)!
    expect(client.Debit).toBe(ttc)
    expect(enCentimes(client.Debit) / 100).toBe(totalTtcListe(document as PersistedDocument, 'artisan'))
  })

  it('respecte le format officiel : 18 valeurs, montants à virgule, écritures équilibrées et numérotées sans trou', () => {
    const { contenu, ecritures, ecartees } = fichierFec(
      [
        facture('F-10', [ligne(33.33, 5.5), ligne(66.67, 20)], { docDate: '2026-12-01', clientName: 'Dupont | Fils\n2e étage' }),
        facture('F-9', [ligne(12.35, 10)], { docDate: '2026-12-01' }),
        facture('F-11', [ligne(80, 20)], { docDate: '2026-01-31', clientName: '' }),
      ],
      [{ label: 'Location', amount: 350.5, date: '2026-03-20' }, { label: '', amount: '120.40', date: '2026-02-10' }],
    )
    const lignes = contenu.split('\n')
    lignes.forEach((l) => expect(l.split('|')).toHaveLength(18))
    const ecrit = lire({ contenu })
    ecrit.forEach((l) => {
      expect(l.EcritureDate).toMatch(/^\d{8}$/)
      expect(l.CompteNum).toMatch(/^\d{6}$/)
      expect([l.Debit, l.Credit].filter((m) => /^\d+,\d\d$/.test(m))).toHaveLength(2)
      expect([l.JournalCode, l.EcritureNum, l.CompteLib, l.PieceRef, l.PieceDate, l.EcritureLib].filter(Boolean)).toHaveLength(6)
    })
    const numeros = [...new Set(ecrit.map((l) => l.EcritureNum))]
    expect(numeros).toEqual(['000001', '000002', '000003', '000004', '000005'])
    numeros.forEach((numero) => {
      const ecart = ecrit.filter((l) => l.EcritureNum === numero).reduce((s, l) => s + enCentimes(l.Debit) - enCentimes(l.Credit), 0)
      expect(ecart).toBe(0)
    })
    // Les ventes puis les achats, chacun du plus ancien au plus récent ; F-9 avant F-10.
    expect([...new Set(ecrit.map((l) => l.PieceRef))]).toEqual(['F-11', 'F-9', 'F-10', 'ACH-20260210-000004', 'ACH-20260320-000005'])
    expect(ecrit.find((l) => l.PieceRef === 'F-10')!.EcritureLib).toBe('Facture F-10 - Dupont Fils 2e étage')
    expect({ ecritures, ecartees }).toEqual({ ecritures: 5, ecartees: 0 })
  })

  it('une dépense, montant saisi en chiffres ou en texte', () => {
    expect(comptes([], [{ label: 'Location', amount: '350.5', date: '2026-03-20' }])).toEqual([['606000', '350,50', '0,00'], ['401000', '0,00', '350,50']])
  })

  it('compte à part ce qui n’a ni date ni détail, au lieu de l’écrire faux', () => {
    const { contenu, ...reste } = fichierFec(
      [facture('F-1', [], { totalHT: 900 }), facture('F-2', [ligne(10, 20)], { docDate: '' })],
      [{ label: 'Sans date', amount: 5, date: '' }],
    )
    expect(reste).toEqual({ ecritures: 0, ecartees: 3 })
    expect(contenu.split('\n')).toHaveLength(1)
  })
})
