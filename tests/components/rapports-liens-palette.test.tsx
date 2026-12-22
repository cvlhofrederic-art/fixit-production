/**
 * Rapports d'intervention, ligne du tableau (RapportTableRow) : les liens « Lié au devis » et « Liée à la facture »
 * prenaient le jaune #FFD600 de la palette V22 (var(--v22-yellow)), illisible sur fond blanc, dans les deux designs.
 * La ligne posait `const isV5 = false` au lieu de suivre l'écran (RapportsSection : V5 pour l'artisan et la société).
 * Défaut antérieur relevé au banc du 18/12/2026. Données fictives.
 * Puis, décision de Frédéric du 18/12/2026 : en Rétro, l'orangé #F57C00 de la palette V5 ne faisait que 2,7:1 sur
 * blanc ; les liens prennent l'ambre foncé #8A6000 (5,6:1). Le nouveau design garde son accent (--tv-primary, l'encre).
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

/** Rapport de contraste WCAG d'une couleur #RRGGBB sur fond blanc. */
function contrasteSurBlanc(hex: string): number {
  const canal = (debut: number) => {
    const c = Number.parseInt(hex.slice(debut, debut + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5)
  return 1.05 / (luminance + 0.05)
}

describe('rapports : liens vers le devis et la facture', () => {
  it.each(['artisan', 'pro_societe'])('%s : accent du nouveau design ; en Rétro, au moins 4,5:1 sur blanc, pas le jaune V22', (orgRole) => {
    monter(orgRole)
    for (const lien of [screen.getByText(/Lié au devis/), screen.getByText(/Liée à la facture/)]) {
      const [, variable, retro] = /^var\((--tv-primary), (#[0-9A-Fa-f]{6})\)$/.exec(lien.style.color) ?? []
      expect(variable).toBe('--tv-primary')
      expect(contrasteSurBlanc(retro)).toBeGreaterThanOrEqual(4.5)
    }
  })
})
