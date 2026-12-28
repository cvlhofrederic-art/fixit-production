/** Relecture du montant payé d'une dépense de chantier (lib/btp/saisie-depense-obra) : ce que la saisie a écrit dans sa note. */
import { describe, expect, it } from 'vitest'
import { depenseSaisie, lirePaiement, modesIva } from '@/lib/btp/saisie-depense-obra'

describe('montant payé d’une dépense', () => {
  it.each([...modesIva('PT'), ...modesIva('FR')].map((mode) => [mode.fr, mode] as const))('« %s » : relu tel qu’il a été écrit, dans les deux langues', (_nom, mode) => {
    for (const isPt of [true, false]) {
      const { notes } = depenseSaisie({ libelle: '', categorie: 'materiaux', montant: '1.234,50', date: '2027-01-29', mode }, isPt)
      expect(lirePaiement(notes)).toEqual(mode.cle === '0' ? undefined : { paye: 1_234.5, mode })
    }
  })

  it.each([undefined, null, 12, '', 'payé en liquide', 'Montant payé (autre chose) : 12,00 €', 'Montant payé (TTC, TVA 20 %) : douze'])('%j : rien', (notes) => {
    expect(lirePaiement(notes)).toBeUndefined()
  })
})
