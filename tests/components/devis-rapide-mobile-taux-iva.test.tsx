// Devis rapide de l'appli mobile pro (components/pro-mobile/pages/MobileDocumentsSection.tsx), constat du 20/11/2026 :
// le formulaire s'ouvrait à 20 % sur /pt. Il s'ouvre au taux normal du pays : 23 % au Portugal, 20 % en France. Chez un
// artisan sans TVA (entreprise individuelle, forme inconnue), il proposait ce taux d'office : il propose 0 % (23/12/2026).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'

vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import MobileDocumentsSection from '@/components/pro-mobile/pages/MobileDocumentsSection'

function ouvrirDevisRapide(locale: 'fr' | 'pt', forme: string | null, language: string) {
  const setDevisForm = vi.fn()
  const setShowDevisModal = vi.fn()
  render(
    <MobileDocumentsSection
      artisan={{ id: 'art-mobile-iva', legal_form: forme, language }} bookings={[]} services={[]} serviceRanges={{}}
      complianceDocs={[]} locale={locale} dateFmtLocale={locale === 'pt' ? 'pt-PT' : 'fr-FR'} t={(cle) => cle}
      isModuleEnabled={(module) => module === 'devis_rapide'}
      setMotifModal={vi.fn()} setShowDevisModal={setShowDevisModal} setShowComplianceModal={vi.fn()}
      deleteComplianceDoc={vi.fn()} copyComplianceProfile={vi.fn()} complianceCopied={false}
      setDevisForm={setDevisForm} setDevisGenere={vi.fn()} setOcrResult={vi.fn()} setComplianceForm={vi.fn()}
      ocrInputRef={{ current: null }} expiringCount={0}
    />,
  )
  return { setDevisForm, setShowDevisModal }
}

afterEach(() => cleanup())

describe('devis rapide de l\'appli : taux à l\'ouverture', () => {
  it.each([
    ['société sur /pt', 'pt', 'Lda', 'pt', '23'],
    ['société en France', 'fr', 'SARL', 'fr', '20'],
    ['société portugaise, écran français', 'fr', 'Lda', 'pt', '20'],
    ['société française, écran portugais', 'pt', 'SARL', 'fr', '23'],
    ['artisan sans TVA sur /pt', 'pt', 'ENI', 'pt', '0'],
    ['artisan sans TVA en France', 'fr', 'EI', 'fr', '0'],
    ['forme juridique inconnue', 'fr', null, 'fr', '0'],
  ] as const)('%s, par les deux boutons', (_cas, locale, forme, langue, tva) => {
    const { setDevisForm, setShowDevisModal } = ouvrirDevisRapide(locale, forme, langue)
    for (const bouton of [screen.getByText('mob.quickQuote.create'), screen.getByText('📝 proDash.devis.nouveauDevis')]) fireEvent.click(bouton)
    expect(setShowDevisModal).toHaveBeenCalledWith(true)
    const attendu = expect.objectContaining({ tva, validite: '30' })
    expect(setDevisForm.mock.calls).toEqual([[attendu], [attendu]])
  })
})
