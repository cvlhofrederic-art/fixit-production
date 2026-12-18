/**
 * Pipeline commercial (PipelineSection), défaut antérieur relevé au banc du 18/12/2026 : l'étape d'un devis ne lisait
 * que la signature électronique et le statut français 'envoye', et toute facture tombait dans « Facturé ». Un devis
 * envoyé lu depuis la base ('sent'), ou accepté sans signature électronique ('accepted', 'accepte'), restait donc
 * dans « À envoyer », et la colonne « Payé » restait vide. Statuts lus comme le badge et le filtre de la liste des
 * devis (français du navigateur, anglais de la base) ; « Payé » selon estPayee. Données fictives.
 * Suites de la relecture adverse : une ligne de la base sans raw_data (donc sans savedAt) ne paraît qu'une fois, et un
 * brouillon lu en base ('draft') suit la règle des brouillons du navigateur.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { Artisan, SavedDocument } from '@/lib/types'

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr' }))

import PipelineSection from '@/components/dashboard/PipelineSection'

afterEach(cleanup)

const ARTISAN = { id: 'art-1' } as unknown as Artisan

const doc = (numero: string, docType: 'devis' | 'facture', status: string, client: string, extra: Partial<SavedDocument> = {}): SavedDocument => ({
  id: numero.toLowerCase(), docType, docNumber: numero, status, clientName: client,
  savedAt: '2026-12-01T10:00:00Z', lines: [{ description: 'Prestation', totalHT: 100 }], ...extra,
})

function monter(documents: SavedDocument[]) {
  render(<PipelineSection artisan={ARTISAN} orgRole="artisan" navigateTo={vi.fn()} savedDocuments={documents} />)
}

/** Clients des cartes de la colonne dont l'en-tête porte ce libellé. */
function clientsDe(libelle: string): string[] {
  const entete = screen.getByText(libelle, { selector: '.v5-kb-col-t span' })
  const colonne = entete.closest('.v5-kb-col') as HTMLElement
  return Array.from(colonne.querySelectorAll('.v5-kb-nm'), e => e.textContent ?? '')
}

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
