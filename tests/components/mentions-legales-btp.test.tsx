// Mentions légales relues avant l'envoi, communes aux deux éditeurs BTP : chaque type de document garde les siennes, anciens
// avoirs compris (leur type est « avoir », ni devis ni facture).
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MentionsLegalesBtp } from '@/components/devis/MentionsLegalesBtp'

type Editeur = Parameters<typeof MentionsLegalesBtp>[0]['ed']

const lire = (docType: string, langueDoc: 'fr' | 'pt') => {
  const ed = {
    langueDoc, docType, txDoc: (texte: string) => texte, docValidity: 30, executionDelayDays: 0, executionDelayType: 'ouvres', debutChantierAffiche: '',
    statutJuridique: 'SARL', companyAddress: '', companyRCS: '', companyCapital: '', tvaNumber: '', tvaEnabled: true, totaux: { tvaEntries: [] },
    insuranceType: 'both', insuranceName: '', insuranceNumber: '', insuranceCoverage: '', mediatorName: '', mediatorUrl: '', clientType: 'professionnel',
    clientSiret: '1', paymentMode: 'Virement', paymentDelay: 'Comptant', penaltyRate: '3 ×', recoveryFee: '40 €', escompte: '',
  } as unknown as Editeur
  return render(<MentionsLegalesBtp ed={ed} artisan={null} />).container.textContent ?? ''
}
afterEach(cleanup)

describe.each([
  ['fr', /Ce devis est valable 30 jours/, /Conditions de paiement : Comptant/],
  ['pt', /Este orçamento é válido por 30 dias/, /Condições de pagamento : Comptant/],
] as const)('document en %s', (langue, validite, reglement) => {
  it.each([['devis', true, false], ['facture', false, true], ['avoir', false, false]])('%s : validité %s, conditions de paiement %s', (type, devis, facture) => {
    const texte = lire(type, langue)
    expect(validite.test(texte)).toBe(devis)
    expect(reglement.test(texte)).toBe(facture)
  })
})
