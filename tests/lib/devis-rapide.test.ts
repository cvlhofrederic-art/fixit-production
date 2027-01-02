// Devis rapide de l'appli des artisans (lib/documents/devis-rapide.ts) : le texte que le client reçoit, dans la langue de l'écran.
import { describe, expect, it } from 'vitest'
import { TAUX_DEVIS_RAPIDE, texteDevisRapide, type SaisieDevisRapide } from '@/lib/documents/devis-rapide'
import { remplir } from '@/lib/i18n/remplir'
import { traducteurPour } from '@/lib/i18n/context'
import { tauxTvaParDefaut } from '@/lib/tva-calculator'

const SAISIE: SaisieDevisRapide = { client: 'Alix Essai', service: 'Dépannage', description: '', montantHT: '1250.5', tva: '10', validite: '30' }
const texte = (locale: 'fr' | 'pt', saisie: Partial<SaisieDevisRapide> = {}) => texteDevisRapide({ ...SAISIE, ...saisie }, {
  artisan: 'Atelier Test', locale, dateFmtLocale: locale === 'pt' ? 'pt-PT' : 'fr-FR', t: traducteurPour(locale), maintenant: new Date(2026, 11, 28, 9),
})
const TRAIT = '━━━━━━━━━━━━━━━━━━━━━'

describe('texteDevisRapide', () => {
  it('français : le texte d’avant la traduction, à la lettre', () => {
    expect(texte('fr', { description: 'Fuite' }).split('\n')).toEqual([
      expect.stringMatching(/^📋 DEVIS DEV-\d{6}$/), TRAIT,
      'Artisan : Atelier Test', 'Date : 28/12/2026', "Valide jusqu'au : 27/01/2027", TRAIT,
      'Client : Alix Essai', 'Prestation : Dépannage', 'Détail : Fuite', TRAIT,
      'Montant HT : 1250.50 €', 'TVA (10%) : 125.05 €', 'Total TTC : 1375.55 €', TRAIT,
      'Ce devis est valable 30 jours.', 'Pour accepter, répondez OUI.',
    ])
  })

  it('portugais : mots, taux et montants du Portugal ; sans description, pas de ligne vide', () => {
    expect(texte('pt', { tva: '23' }).split('\n')).toEqual([
      expect.stringMatching(/^📋 ORÇAMENTO DEV-\d{6}$/), TRAIT,
      'Profissional: Atelier Test', 'Data: 28/12/2026', 'Válido até: 27/01/2027', TRAIT,
      'Cliente: Alix Essai', 'Serviço: Dépannage', TRAIT,
      'Valor sem IVA: 1250,50 €', 'IVA (23%): 287,62 €', 'Total com IVA: 1538,12 €', TRAIT,
      'Este orçamento é válido por 30 dias.', 'Para aceitar, responda SIM.',
    ])
  })

  it('ce que l’artisan écrit reste tel quel, même avec des signes de programme', () => {
    expect(texte('pt', { client: '{date} $& {inconnu}', description: '100 $1' })).toMatch(/\nCliente: \{date\} \$& \{inconnu\}\n[^\n]+\nDetalhe: 100 \$1\n/)
  })
})

it('taux proposés : sans TVA, puis ceux du pays, le dernier étant son taux normal', () => {
  for (const pays of ['fr', 'pt'] as const) {
    expect(TAUX_DEVIS_RAPIDE[pays][0][0]).toBe('0')
    expect(TAUX_DEVIS_RAPIDE[pays].at(-1)?.[0]).toBe(String(tauxTvaParDefaut(pays)))
  }
})

it('remplir : valeurs placées, repère sans valeur gardé', () => {
  expect(remplir('{n} de {total}, {autre}', { n: 0, total: 'trois' })).toBe('0 de trois, {autre}')
})
