/**
 * Écran Horaires de l'artisan : sans plage « Visite & devis » ouverte, les prestations à valider se réservent sur les
 * plages « RDV directe » (depuis le 22/12/2026) ; l'écran ne le disait pas. La société BTP n'a qu'une plage par jour.
 */
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import HorairesSection from '@/components/dashboard/HorairesSection'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'

const PHRASES = {
  fr: 'Tant qu’aucune plage Visite & devis n’est ouverte, vos motifs manuels se réservent sur vos plages RDV directe.',
  pt: 'Enquanto nenhum período de visita & orçamento estiver aberto, os serviços com validação manual são reservados nos períodos de marcação direta.',
}

function texteAffiche(locale: 'fr' | 'pt', orgRole: 'artisan' | 'pro_societe') {
  const rien = () => {}
  render(
    <LanguageProvider initialLocale={locale}>
      <HorairesSection
        artisan={{} as Artisan} services={[]} availability={[]} dayServices={{}} autoAccept={false} savingAvail={false} orgRole={orgRole}
        toggleAutoAccept={rien} toggleDayAvailability={rien} updateAvailabilityTime={rien} toggleDayService={rien}
        DAY_NAMES={['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']}
      />
    </LanguageProvider>,
  )
  return document.body.textContent
}

describe.each(['fr', 'pt'] as const)('écran Horaires sous la locale %s', (locale) => {
  it('artisan : dit où se réservent ses prestations à valider', () => {
    expect(texteAffiche(locale, 'artisan')).toContain(PHRASES[locale])
  })

  it('société BTP, une seule plage par jour : aucune mention', () => {
    expect(texteAffiche(locale, 'pro_societe')).not.toContain(PHRASES[locale])
  })
})
