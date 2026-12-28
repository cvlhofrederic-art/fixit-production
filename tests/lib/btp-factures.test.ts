/** Factures d'une société BTP telles que les montre leur liste : type, état, échéance imprimée, reste à recevoir, acompte à émettre (lib/btp/factures.ts). */
import { describe, expect, it } from 'vitest'
import {
  documentsLisibles, echeanceImprimee, echeancierDe, estBrouillon, recapitulerAcompte, suivreFactures, type Facture,
} from '@/lib/btp/factures'
import { genreFacture } from '@/lib/btp/genre-facture'
import { facturationDuPainel, type FacturePainel } from '@/lib/btp/painel'
import { acompte, avoir, facture } from '../helpers/documents-btp'

const AUJOURDHUI = new Date(2026, 11, 23)
const lire = (doc: FacturePainel) => doc as Facture
const suivre = (documents: FacturePainel[]) => suivreFactures(documents.map(lire), facturationDuPainel(documents).ouvertes, AUJOURDHUI)
const etats = (documents: FacturePainel[]) => Object.fromEntries(suivre(documents).map(({ doc, etat }) => [doc.docNumber, etat]))
const jour = (date: Date | null) => date && [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')

describe('type d’une facture', () => {
  it.each(['acompte', 'situation', 'avoir'])('le sous-type enregistré décide : %s, même si le titre dit autre chose', (factureSubType) => {
    expect(genreFacture(lire(facture('FACT-1', 100, { factureSubType, docTitle: 'Facture de solde' })))).toBe(factureSubType)
  })
  it('« standard » est une facture, même avec un titre ou un numéro d’acompte', () => {
    expect(genreFacture(lire(facture('AC-1', 100, { factureSubType: 'standard', docTitle: 'Acompte n° 1' })))).toBe('facture')
  })
  it.each([
    ['AV-2025-001', '', 'avoir'], ['NC 2025/001', '', 'avoir'], ['F-1', 'Nota de crédito 4', 'avoir'],
    ['AC-2025-002', '', 'acompte'], ['AD-2025-002', '', 'acompte'], ['F-2', 'Facture d\'acompte', 'acompte'], ['F-2', 'Fatura de adiantamento', 'acompte'],
    ['SIT-2025-1', '', 'situation'], ['F-3', 'Situação n.º 2', 'situation'], ['F-4', 'Fatura de saldo', 'solde'], ['F-4', 'Solde du chantier', 'solde'],
    ['FACT-2025-1', 'Installation d\'un solde de tout compte', 'facture'], ['FACT-2025-2', '', 'facture'],
  ])('document ancien sans sous-type, numéro « %s », titre « %s » : %s', (docNumber, docTitle, genre) => {
    expect(genreFacture(lire(facture(docNumber, 100, { docTitle })))).toBe(genre)
  })
  it.each([
    ['Facture de solde — Rénovation du hall', 'solde'], ['Fatura de saldo — Remodelação do átrio', 'solde'], ['Facture de solde', 'solde'],
    ['Installation d’un solde de tout compte', 'facture'], ['Solde de peinture', 'facture'],
  ])('facture de solde créée d’un devis : « standard » avec son titre « %s » : %s', (docTitle, genre) => {
    expect(genreFacture(lire(facture('FACT-1', 100, { factureSubType: 'standard', docTitle })))).toBe(genre)
  })
  it('ancien avoir enregistré comme type de document', () => {
    expect(genreFacture(lire(facture('X-1', -100, { docType: 'avoir' })))).toBe('avoir')
  })
})

describe('échéance imprimée sur le PDF', () => {
  const echeance = (plus: Record<string, unknown>) => jour(echeanceImprimee(lire(facture('F-1', 100, { docDate: '2026-11-10', ...plus }))))
  it('un jour, un délai en jours, trente jours sans rien d’écrit', () => {
    expect(echeance({ paymentDelay: '2026-12-01' })).toBe('2026-12-1')
    expect(echeance({ paymentDelay: '45 jours' })).toBe('2026-12-25')
    expect(echeance({})).toBe('2026-12-10')
    expect(echeance({ paymentDue: '2026-12-02' })).toBe('2026-12-2')
  })
  it('comptant à réception : le jour de la facture', () => {
    expect(echeance({ paymentDelay: 'Comptant à réception' })).toBe('2026-11-10')
    expect(echeance({ paymentDelay: 'Pronto pagamento' })).toBe('2026-11-10')
  })
  it('un délai que le PDF recopie tel quel n’a pas de date, une facture sans date non plus', () => {
    expect(echeance({ paymentDelay: 'À convenir avec le client' })).toBeNull()
    expect(echeance({ docDate: 'hier' })).toBeNull()
  })
})

describe('état d’une facture', () => {
  it('en retard le lendemain de l’échéance, pas le jour même', () => {
    expect(etats([
      facture('HIER', 100, { paymentDelay: '2026-12-22' }), facture('JOUR', 100, { paymentDelay: '2026-12-23' }),
      facture('COMPTANT', 100, { docDate: '2026-12-22', paymentDelay: 'Comptant à réception' }), facture('LIBRE', 100, { docDate: '2020-01-01', paymentDelay: 'À convenir' }),
    ])).toEqual({ HIER: 'enRetard', JOUR: 'emise', COMPTANT: 'enRetard', LIBRE: 'emise' })
  })
  it('statuts du navigateur, de la base et d’anciennes versions', () => {
    expect(etats([
      facture('A', 1, { status: 'brouillon' }), facture('B', 1, { status: 'draft' }), facture('C', 1, { status: '' }), facture('D', 1, { status: 'paid' }),
      facture('E', 1, { status: 'payee' }), facture('F', 1, { status: 'payé' }), facture('G', 1, { status: 'refunded' }), facture('H', 1, { status: 'remboursé' }),
      facture('I', 1, { status: 'overdue', paymentDelay: '2027-01-10' }), facture('J', 1, { status: 'pending', paymentDelay: '2027-01-10' }),
    ])).toEqual({ A: 'brouillon', B: 'brouillon', C: 'brouillon', D: 'payee', E: 'payee', F: 'payee', G: 'remboursee', H: 'remboursee', I: 'enRetard', J: 'emise' })
  })
  it('un numéro de brouillon, ou aucun numéro, reste un brouillon même marqué envoyé', () => {
    expect(estBrouillon(lire(facture('BR-2026-1', 1, { status: 'pending' })))).toBe(true)
    expect(estBrouillon(lire(facture('', 1, { status: 'envoye' })))).toBe(true)
    expect(estBrouillon(lire(facture('FACT-1', 1, { status: 'envoye' })))).toBe(false)
  })
  it('échue mais soldée par un avoir ou par ses acomptes : elle n’est pas en retard', () => {
    expect(etats([
      facture('F-1', 100, { paymentDelay: '2026-12-01' }), avoir('AV-1', 100, 'F-1'),
      facture('F-2', 200, { paymentDelay: '2026-12-01' }), acompte('AC-2', 200, 'F-2', { status: 'paid' }),
    ])).toMatchObject({ 'F-1': 'emise', 'F-2': 'emise' })
  })
  it('un avoir n’attend aucun paiement', () => {
    expect(suivre([avoir('AV-1', 100, 'F-0', { paymentDelay: '2026-12-01' })])[0]).toMatchObject({ etat: 'emise', reste: 0 })
  })
})

describe('reste à recevoir', () => {
  const restes = (documents: FacturePainel[]) => Object.fromEntries(suivre(documents).map(({ doc, reste }) => [doc.docNumber, reste]))
  it('celui du tableau de bord : avoirs et acomptes payés déduits', () => {
    const documents = [
      facture('F-1', 1000), acompte('AC-1', 300, 'F-1', { status: 'paid' }), avoir('AV-1', 200, 'F-1'), facture('F-2', 400, { status: 'paid' }), facture('BR-3', 50, { status: 'brouillon' }),
    ]
    expect(restes(documents)).toEqual({ 'F-1': 500, 'AC-1': 0, 'AV-1': 0, 'F-2': 0, 'BR-3': 0 })
    expect(facturationDuPainel(documents).reste).toBe(500)
  })
  it('envoyée sans numéro, ou ancien avoir écrit en positif : rien à recevoir', () => {
    expect(restes([facture('', 100), facture('AV-2025-001', 100)])).toEqual({ '': 0, 'AV-2025-001': 0 })
  })
  it('un acompte sur facture attend sa part, jamais plus que le reste de la facture', () => {
    expect(restes([facture('F-1', 1000), acompte('AC-1', 300, 'F-1')])).toEqual({ 'F-1': 1000, 'AC-1': 300 })
    expect(restes([facture('F-1', 1000), avoir('AV-1', 900, 'F-1'), acompte('AC-1', 300, 'F-1')])).toMatchObject({ 'F-1': 100, 'AC-1': 100 })
    expect(restes([facture('F-1', 1000), acompte('AC-1', 300, 'F-1'), avoir('AV-1', 300, 'AC-1')])).toMatchObject({ 'AC-1': 0 })
  })
})

describe('la liste', () => {
  it('émise le jour écrit sur la facture, même si son e-mail part plus tard ou si elle est enregistrée autour de minuit', () => {
    const emises = suivre([facture('F-1', 1, { docDate: '2026-12-02', sentAt: '2026-12-20T09:00:00Z' }), facture('F-2', 1, { docDate: '2026-12-02', sentAt: '2026-12-01T23:30:00Z' }), facture('F-3', 1, { docDate: '' })])
    expect(emises.map(({ doc, emiseLe }) => [doc.docNumber, jour(emiseLe)])).toEqual([['F-2', '2026-12-2'], ['F-1', '2026-12-2'], ['F-3', null]])
  })
  it('brouillons d’abord, puis du plus récent au plus ancien ; un même jour, le plus grand numéro d’abord', () => {
    const liste = suivre([
      facture('FACT-2026-009', 1, { docDate: '2026-12-02' }), facture('FACT-2026-010', 1, { docDate: '2026-12-02' }),
      facture('FACT-2026-011', 1, { docDate: '2026-12-05' }), facture('BR-1', 1, { status: 'brouillon', docDate: '2025-01-01' }),
    ])
    expect(liste.map(({ doc }) => doc.docNumber)).toEqual(['BR-1', 'FACT-2026-011', 'FACT-2026-010', 'FACT-2026-009'])
  })
  it('une facture antidatée garde la place de son numéro ; deux séries se mêlent par date', () => {
    const liste = suivre([
      facture('FT-2026-001', 1, { docDate: '2026-12-01' }), facture('FT-2026-003', 1, { docDate: '2026-11-15' }), facture('FT-2026-002', 1, { docDate: '2026-12-11' }),
      facture('AD-2026-007', 1, { docDate: '2026-12-05' }), facture('AD-2026-006', 1, { docDate: '2026-12-12' }),
    ])
    expect(liste.map(({ doc }) => doc.docNumber)).toEqual(['AD-2026-007', 'AD-2026-006', 'FT-2026-003', 'FT-2026-002', 'FT-2026-001'])
  })
  it('la première facture de l’année, antidatée en décembre, reste au-dessus de celles de l’année d’avant', () => {
    const liste = suivre([facture('FT-2026-015', 1, { docDate: '2026-12-31' }), facture('FT-2027-001', 1, { docDate: '2026-12-30' })])
    expect(liste.map(({ doc }) => doc.docNumber)).toEqual(['FT-2027-001', 'FT-2026-015'])
  })
  it('acomptes payés sur ceux émis, et facture de chaque acompte', () => {
    const liste = suivre([
      facture('F-1', 1000), acompte('AC-1', 300, 'F-1', { status: 'paid', paidAt: '2026-12-09' }), acompte('AC-2', 200, 'F-1'), acompte('AC-3', 100, 'DEV-1'),
    ])
    const lue = (numero: string) => liste.find(({ doc }) => doc.docNumber === numero)
    expect(lue('F-1')).toMatchObject({ acomptes: { total: 2, payes: 1 }, factureDeLAcompte: null })
    expect(lue('AC-1')).toMatchObject({ factureDeLAcompte: 'F-1' })
    expect(jour(lue('AC-1')?.payeeLe ?? null)).toBe('2026-12-9')
    expect(lue('AC-3')?.factureDeLAcompte).toBeNull()
  })
})

describe('acompte à émettre', () => {
  it('base, déjà émis (avoirs déduits), cet acompte et reste', () => {
    const base = lire(facture('F-1', 1000))
    const premier = lire(acompte('AC-1', 300, 'F-1')), second = lire(acompte('AC-2', 200, 'F-1'))
    const factures = [base, premier, second, lire(avoir('AV-1', 200, 'AC-2'))]
    expect(recapitulerAcompte(base, [premier, second], factures, 33.33)).toEqual({ base: 1000, dejaEmis: 300, cetAcompte: 333.3, reste: 366.7 })
    expect(recapitulerAcompte(base, [premier], factures, 80).reste).toBe(-100)
    // Le pourcentage s'applique à la facture entière, comme sur l'acompte émis : un avoir sur elle n'y change rien.
    expect(recapitulerAcompte(base, [], [base, lire(avoir('AV-2', 400, 'F-1'))], 30)).toMatchObject({ base: 1000, cetAcompte: 300 })
  })
  it('échéancier du devis, dans l’ordre, sans étape vide', () => {
    const acomptes = [
      { id: 'b', ordre: 2, pourcentage: 60, declencheur: '', label: 'À la fin' }, { id: 'a', ordre: 1, pourcentage: 40, declencheur: ' Au début ', label: 'x' },
      { id: 'c', ordre: 3, pourcentage: 0, declencheur: 'Jamais', label: '' }, null,
    ]
    expect(echeancierDe(lire(facture('F-1', 1, { acomptes })))).toEqual([
      { ordre: 1, pourcentage: 40, declencheur: 'Au début' }, { ordre: 2, pourcentage: 60, declencheur: 'À la fin' },
    ])
    expect(echeancierDe(lire(facture('F-1', 1, { acomptes: 'abîmé' })))).toEqual([])
  })
})

describe('documents abîmés', () => {
  it('lignes vides écartées, textes réparés, document sain gardé tel quel', () => {
    const sain = facture('F-1', 100, { paidAt: null })
    const lus = documentsLisibles([null, undefined, 'texte', sain, { type: 'facture', docNumber: 12, clientName: { nom: 'x' }, docTitle: 7 }])
    expect(lus).toHaveLength(2)
    expect(lus[0]).toBe(sain)
    expect(lus[1]).toMatchObject({ docType: 'facture', docNumber: '12', clientName: '', docTitle: '7' })
  })
  it('aucun champ : elle se lit, comme un brouillon sans nom', () => {
    expect(suivre(documentsLisibles([{ docNumber: null, client: { nom: 'x' } }]))[0]).toMatchObject({ etat: 'brouillon', client: '', travaux: '', reste: 0 })
  })
})
