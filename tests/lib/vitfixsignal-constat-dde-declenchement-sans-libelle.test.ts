import { describe, expect, it, vi } from 'vitest'

// Correction du 08/12/2026 : le module du déclenchement ne lève jamais d'erreur à son chargement. Il est importé par
// la page publique du QR code : si un libellé de la liste française changeait un jour, une erreur au chargement
// casserait TOUTE la page de signalement. Libellé introuvable : liste vide, donc aucune proposition. La garde qui
// signale ce changement reste tests/lib/vitfixsignal-constat-dde-declenchement.test.ts (libellés exacts attendus).

vi.mock('@/lib/coproprietaire/textes', () => ({
  TYPES_PROBLEME: { fr: ['Ascenseur', 'Fuite d’eau (nouveau libellé)', 'Sinistre (dégât des eaux, incendie)'], pt: [] },
}))

describe('proposition du constat dégât des eaux : libellé du formulaire introuvable', () => {
  it('le module se charge sans erreur ; le libellé introuvable ne déclenche rien, l’autre reste', async () => {
    const { TYPES_CONSTAT_DDE, proposerConstatDde } = await import('@/lib/vitfixsignal/constat-dde/declenchement')
    expect([...TYPES_CONSTAT_DDE]).toEqual(['Sinistre (dégât des eaux, incendie)'])
    const contexte = { langue: 'fr', lieu: 'logement', active: true }
    expect(proposerConstatDde({ ...contexte, type: 'Fuite d’eau (nouveau libellé)' })).toBe(false)
    expect(proposerConstatDde({ ...contexte, type: 'Plomberie (fuite, colonne, robinetterie)' })).toBe(false)
    expect(proposerConstatDde({ ...contexte, type: 'Sinistre (dégât des eaux, incendie)' })).toBe(true)
  })
})
