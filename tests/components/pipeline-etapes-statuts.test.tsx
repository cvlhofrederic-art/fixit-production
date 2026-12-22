/**
 * Pipeline commercial (PipelineSection), défaut antérieur relevé au banc du 18/12/2026 : l'étape d'un devis ne lisait
 * que la signature électronique et le statut français 'envoye', et toute facture tombait dans « Facturé ». Un devis
 * envoyé lu depuis la base ('sent'), ou accepté sans signature électronique ('accepted', 'accepte'), restait donc
 * dans « À envoyer », et la colonne « Payé » restait vide. Statuts lus comme le badge et le filtre de la liste des
 * devis (français du navigateur, anglais de la base) ; « Payé » selon estPayee. Données fictives.
 * Suites de la relecture adverse : une ligne de la base sans raw_data (donc sans savedAt) ne paraît qu'une fois, et un
 * brouillon lu en base ('draft') suit la règle des brouillons du navigateur.
 * Décisions de Frédéric du 18/12/2026 : devis annulés, refusés ou expirés et factures annulées ou remboursées masqués ;
 * acomptes émis sur une facture comptés une seule fois, avec elle.
 * Relecture adverse du 18/12/2026 : « Payé » compte l'argent que ces acomptes ont encaissé, comme les Statistiques
 * (chiffresDesFactures) ; la facture ne reste dans « Situation / Facture » que pour son reste.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { Artisan, SavedDocument } from '@/lib/types'

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr' }))

import PipelineSection from '@/components/dashboard/PipelineSection'

afterEach(cleanup)

const ARTISAN = { id: 'art-1' } as unknown as Artisan

// Acomptes et avoirs : sous-type et document parent, que SavedDocument ne déclare pas (lus par liste-effective).
type Extra = Partial<SavedDocument> & { factureSubType?: string; parentInvoiceNumber?: string }
const doc = (numero: string, docType: 'devis' | 'facture', status: string, client: string, extra: Extra = {}): SavedDocument => ({
  id: numero.toLowerCase(), docType, docNumber: numero, status, clientName: client,
  savedAt: '2026-12-01T10:00:00Z', lines: [{ description: 'Prestation', totalHT: 100 }], ...extra,
})

function monter(documents: SavedDocument[]) {
  render(<PipelineSection artisan={ARTISAN} orgRole="artisan" navigateTo={vi.fn()} savedDocuments={documents} />)
}

/** Textes d'un champ des cartes de la colonne dont l'en-tête porte ce libellé. */
function champDes(libelle: string, selecteur: string): string[] {
  const entete = screen.getByText(libelle, { selector: '.v5-kb-col-t span' })
  const colonne = entete.closest('.v5-kb-col') as HTMLElement
  return Array.from(colonne.querySelectorAll(selecteur), e => e.textContent ?? '')
}
/** Clients des cartes de la colonne. */
const clientsDe = (libelle: string) => champDes(libelle, '.v5-kb-nm')
/** Montants des cartes de la colonne. */
const montantsDe = (libelle: string) => champDes(libelle, '.v5-kb-amt')

describe('pipeline commercial : étape de chaque document', () => {
  it('devis envoyé, statut de la base (sent) comme du navigateur (envoye) : « Envoyé »', () => {
    monter([
      doc('DEV-2026-001', 'devis', 'sent', 'Client lu en base'),
      doc('DEV-2026-002', 'devis', 'envoye', 'Client du navigateur'),
    ])
    expect(clientsDe('Envoyé')).toEqual(['Client lu en base', 'Client du navigateur'])
    expect(clientsDe('À envoyer')).toEqual([])
  })

  it('devis accepté ou signé sans signature électronique : « Commande signée »', () => {
    monter([
      doc('DEV-2026-003', 'devis', 'accepted', 'Accepté en base'),
      doc('DEV-2026-004', 'devis', 'accepte', 'Accepté au navigateur'),
      doc('DEV-2026-005', 'devis', 'signed', 'Signé en base'),
      doc('DEV-2026-006', 'devis', 'signe', 'Signé au navigateur'),
    ])
    expect(clientsDe('Commande signée')).toEqual(['Accepté en base', 'Accepté au navigateur', 'Signé en base', 'Signé au navigateur'])
    expect(clientsDe('À envoyer')).toEqual([])
  })

  it('facture payée (paid, payee) : « Payé » ; facture émise non payée : « Situation / Facture »', () => {
    monter([
      doc('FACT-2026-001', 'facture', 'paid', 'Payée en base'),
      doc('FACT-2026-002', 'facture', 'payee', 'Payée au navigateur'),
      doc('FACT-2026-003', 'facture', 'envoye', 'Facture à encaisser'),
    ])
    expect(clientsDe('Payé')).toEqual(['Payée en base', 'Payée au navigateur'])
    expect(clientsDe('Situation / Facture')).toEqual(['Facture à encaisser'])
  })

  it('inchangé : brouillon dans « À envoyer », devis signé électroniquement dans « Commande signée »', () => {
    monter([
      doc('DEV-2026-007', 'devis', 'brouillon', 'Brouillon'),
      doc('DEV-2026-008', 'devis', 'envoye', 'Signé en ligne', { signatureData: 'data:image/png;base64,AAAA' }),
    ])
    expect(clientsDe('À envoyer')).toEqual(['Brouillon'])
    expect(clientsDe('Commande signée')).toEqual(['Signé en ligne'])
    expect(clientsDe('Envoyé')).toEqual([])
  })

  it('ligne de la base sans raw_data (sans savedAt), émise : une seule carte, dans sa colonne', () => {
    monter([
      doc('DEV-2026-009', 'devis', 'sent', 'Ancien envoyé', { savedAt: undefined }),
      doc('DEV-2026-010', 'devis', 'accepted', 'Ancien accepté', { savedAt: undefined }),
    ])
    expect(clientsDe('Envoyé')).toEqual(['Ancien envoyé'])
    expect(clientsDe('Commande signée')).toEqual(['Ancien accepté'])
    expect(clientsDe('À envoyer')).toEqual([])
  })

  it('brouillons lus en base (draft) : le devis dans « À envoyer », la facture ni dans « Facturé » ni dans le total', () => {
    monter([
      doc('DEV-2026-011', 'devis', 'draft', 'Devis brouillon en base'),
      doc('BR-2026-001', 'facture', 'draft', 'Facture brouillon en base'),
    ])
    expect(clientsDe('À envoyer')).toEqual(['Devis brouillon en base'])
    expect(clientsDe('Situation / Facture')).toEqual([])
    expect(screen.getByText(/^Suivi des opportunités/).textContent).toBe('Suivi des opportunités — 100 € HT')
  })
})

/** Total de l'en-tête, formaté comme l'écran (espace fine des milliers). */
const totalAffiche = (montant: number) => `Suivi des opportunités — ${montant.toLocaleString('fr-FR')} € HT`
const lignesDe = (totalHT: number) => [{ description: 'Prestation', totalHT }]
/** Montant d'une carte, formaté comme l'écran. */
const euros = (montant: number) => `${montant.toLocaleString('fr-FR')} €`

describe('pipeline commercial : documents clos et acomptes masqués (18/12/2026)', () => {
  it('devis annulé, refusé ou expiré (navigateur et base) : dans aucune colonne ni dans le total', () => {
    monter([
      doc('DEV-2026-012', 'devis', 'annule', 'Annulé au navigateur'),
      doc('DEV-2026-013', 'devis', 'cancelled', 'Annulé en base'),
      doc('DEV-2026-014', 'devis', 'refuse', 'Refusé au navigateur'),
      doc('DEV-2026-015', 'devis', 'rejected', 'Refusé en base'),
      doc('DEV-2026-016', 'devis', 'expired', 'Expiré en base'),
      doc('DEV-2026-017', 'devis', 'cancelled', 'Annulé sans raw_data', { savedAt: undefined }),
      doc('DEV-2026-018', 'devis', 'envoye', 'Témoin envoyé'),
    ])
    expect(clientsDe('À envoyer')).toEqual([])
    expect(clientsDe('Envoyé')).toEqual(['Témoin envoyé'])
    expect(screen.getByText(/^Suivi des opportunités/).textContent).toBe(totalAffiche(100))
  })

  it('facture annulée ou remboursée, avoir d’une facture annulée : ni « Facturé » ni « Payé »', () => {
    monter([
      doc('FACT-2026-004', 'facture', 'cancelled', 'Annulée en base'),
      doc('FACT-2026-005', 'facture', 'annule', 'Annulée au navigateur'),
      doc('AV-2026-001', 'facture', 'envoye', 'Avoir de la facture annulée',
        { factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2026-004', lines: lignesDe(-100) }),
      doc('FACT-2026-006', 'facture', 'refunded', 'Remboursée'),
      doc('FACT-2026-007', 'facture', 'envoye', 'Témoin à encaisser'),
    ])
    expect(clientsDe('Situation / Facture')).toEqual(['Témoin à encaisser'])
    expect(clientsDe('Payé')).toEqual([])
    expect(screen.getByText(/^Suivi des opportunités/).textContent).toBe(totalAffiche(100))
  })

  it('facture soldée par ses acomptes : une seule carte dans « Payé » ; l’acompte émis sur un devis reste', () => {
    monter([
      doc('FACT-2026-010', 'facture', 'paid', 'SCI Les Tilleuls', { lines: lignesDe(10000) }),
      doc('AC-2026-001', 'facture', 'paid', 'Acompte 1 de la facture',
        { factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2026-010', lines: lignesDe(3000) }),
      doc('AC-2026-002', 'facture', 'paid', 'Acompte 2 de la facture',
        { factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2026-010', lines: lignesDe(7000) }),
      doc('AC-2026-003', 'facture', 'paid', 'Acompte sur devis',
        { factureSubType: 'acompte', parentInvoiceNumber: 'DEV-2026-030', lines: lignesDe(300) }),
    ])
    expect(clientsDe('Payé')).toEqual(['SCI Les Tilleuls', 'Acompte sur devis'])
    expect(montantsDe('Payé')).toEqual([euros(10000), euros(300)])
    expect(screen.getByText(/^Suivi des opportunités/).textContent).toBe(totalAffiche(10300))
  })

  it('facture non marquée payée que ses acomptes payés soldent : dans « Payé », comme dans les Statistiques', () => {
    monter([
      doc('FACT-2026-020', 'facture', 'envoye', 'SCI Les Acacias', { lines: lignesDe(10000) }),
      doc('AC-2026-010', 'facture', 'paid', 'Acompte 30 %',
        { factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2026-020', lines: lignesDe(3000) }),
      doc('AC-2026-011', 'facture', 'paid', 'Acompte 70 %',
        { factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2026-020', lines: lignesDe(7000) }),
    ])
    expect(clientsDe('Situation / Facture')).toEqual([])
    expect(clientsDe('Payé')).toEqual(['SCI Les Acacias'])
    expect(montantsDe('Payé')).toEqual([euros(10000)])
    expect(screen.getByText(/^Suivi des opportunités/).textContent).toBe(totalAffiche(10000))
  })

  it('facture réglée en partie par ses acomptes : l’encaissé dans « Payé », le reste dans « Situation / Facture »', () => {
    monter([
      doc('FACT-2026-021', 'facture', 'envoye', 'SCI Les Oliviers', { lines: lignesDe(10000) }),
      doc('AC-2026-012', 'facture', 'paid', 'Acompte payé',
        { factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2026-021', lines: lignesDe(3000) }),
      doc('AC-2026-013', 'facture', 'envoye', 'Acompte à encaisser',
        { factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2026-021', lines: lignesDe(7000) }),
    ])
    expect(clientsDe('Payé')).toEqual(['SCI Les Oliviers'])
    expect(montantsDe('Payé')).toEqual([euros(3000)])
    expect(clientsDe('Situation / Facture')).toEqual(['SCI Les Oliviers'])
    expect(montantsDe('Situation / Facture')).toEqual([euros(7000)])
    expect(screen.getByText(/^Suivi des opportunités/).textContent).toBe(totalAffiche(10000))
  })
})
