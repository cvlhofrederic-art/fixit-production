/**
 * Rapports d'intervention, ligne du tableau (RapportTableRow) : les liens « Lié au devis » et « Liée à la facture »
 * prenaient le jaune #FFD600 de la palette V22 (var(--v22-yellow)), illisible sur fond blanc, dans les deux designs.
 * La ligne posait `const isV5 = false` au lieu de suivre l'écran (RapportsSection : V5 pour l'artisan et la société).
 * Défaut antérieur relevé au banc du 18/12/2026. Données fictives.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr' }))

import RapportTableRow from '@/components/dashboard/rapports/RapportTableRow'

afterEach(cleanup)

const RAPPORT = {
  id: 'r1', rapportNumber: 'RAP-2026-001', createdAt: '2026-12-01T10:00:00Z', linkedBookingId: null, refDevisFact: '',
  artisanName: 'Artisan Exemple', artisanAddress: '', artisanPhone: '', artisanEmail: '', artisanSiret: '', artisanInsurance: '',
  clientName: 'Mme Exemple', clientPhone: '', clientEmail: '', clientAddress: '',
  interventionDate: '2026-12-01', startTime: '09:00', endTime: '11:00', siteAddress: '', motif: 'Fuite sous évier',
  travaux: [], materiaux: [], observations: '', recommendations: '', status: 'termine' as const,
  linkedDevisRef: 'DEV-2026-001', linkedFactureRef: 'FACT-2026-001',
}

function monter(orgRole: string) {
  render(
    <table><tbody>
      <RapportTableRow
        rapport={RAPPORT} orgRole={orgRole} dateFmtLocale="fr-FR" pdfLoading={null}
        onEdit={vi.fn()} onDelete={vi.fn()} onGeneratePDF={vi.fn()} onMarkSent={vi.fn()} onNavigate={vi.fn()}
      />
    </tbody></table>,
  )
}

describe('rapports : liens vers le devis et la facture', () => {
  it.each(['artisan', 'pro_societe'])('%s : couleur primaire de l’écran (V5), pas le jaune V22', (orgRole) => {
    monter(orgRole)
    for (const lien of [screen.getByText(/Lié au devis/), screen.getByText(/Liée à la facture/)]) {
      expect(lien.style.color).toBe('var(--tv-primary, #F57C00)')
    }
  })
})
