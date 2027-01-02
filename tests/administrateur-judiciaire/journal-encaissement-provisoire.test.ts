import { describe, expect, it } from 'vitest'
import type { JournalEncaissement } from '@/lib/administrateur-judiciaire/domain/encaissements-pieces'
import { journalEncaissementProvisoire } from '@/lib/administrateur-judiciaire/domain/journal-encaissement-provisoire'

/**
 * PROVISOIRE : attend la réponse du référent métier (qenc-04). Décision du 17/12/2026 du responsable du projet : en
 * attendant, l'option A proposée (numérotation du cabinet dans Gestéam) dans une seule fonction. Données fictives
 * (segment « ACAC »). Ce n'est pas un avis comptable.
 */

const SEGMENT = 'ACAC'
const journal = (code: string, banqueId: string, nn: string): JournalEncaissement => ({ code, banqueId, compteEncaissement: `${SEGMENT}.512${nn}.00000.0` })

describe('Numérotation 512 et journal provisoires des encaissements (qenc-04, option A)', () => {
  it('premier compte courant : ACAC.51200.00000.0, journal B1', () => {
    expect(journalEncaissementProvisoire({ banqueId: 'b1', nature: 'courant' }, SEGMENT, [])).toEqual({
      propose: true,
      dejaUtilise: false,
      journal: { code: 'B1', banqueId: 'b1', compteEncaissement: 'ACAC.51200.00000.0' },
    })
  })

  it('compte qui a déjà reçu un paiement : son journal est repris tel quel (figé après le premier paiement)', () => {
    const ecrits = [journal('BA', 'b1', '07')]
    const attendu = { propose: true, dejaUtilise: true, journal: { code: 'BA', banqueId: 'b1', compteEncaissement: 'ACAC.51207.00000.0' } }
    expect(journalEncaissementProvisoire({ banqueId: 'b1', nature: 'courant' }, SEGMENT, ecrits)).toEqual(attendu)
    // Même hors numérotation, ou si la nature de la fiche a changé depuis : le journal écrit fait foi.
    expect(journalEncaissementProvisoire({ banqueId: 'b1', nature: 'caisse_depots' }, SEGMENT, ecrits)).toEqual(attendu)
    // Copie : le journal rendu n'est pas celui de l'encaissement lu.
    const rendu = journalEncaissementProvisoire({ banqueId: 'b1', nature: 'courant' }, SEGMENT, ecrits)
    expect(rendu.propose && rendu.journal).not.toBe(ecrits[0])
  })

  it('second compte courant : le suivant libre, numéros et codes des comptes clos jamais redonnés', () => {
    expect(journalEncaissementProvisoire({ banqueId: 'b2', nature: 'courant' }, SEGMENT, [journal('B1', 'b-clos', '00')])).toEqual({
      propose: true,
      dejaUtilise: false,
      journal: { code: 'B2', banqueId: 'b2', compteEncaissement: 'ACAC.51201.00000.0' },
    })
    expect(journalEncaissementProvisoire({ banqueId: 'b4', nature: 'courant' }, SEGMENT, [journal('B1', 'b-clos', '00'), journal('B3', 'b3', '02')])).toEqual({
      propose: true,
      dejaUtilise: false,
      journal: { code: 'B2', banqueId: 'b4', compteEncaissement: 'ACAC.51201.00000.0' },
    })
  })

  it('compte à la Caisse des dépôts : refusé avec un message clair', () => {
    expect(journalEncaissementProvisoire({ banqueId: 'b-cdc', nature: 'caisse_depots' }, SEGMENT, [])).toEqual({
      propose: false,
      motif: 'Compte à la Caisse des dépôts : numéro de compte 512 et code de journal pas encore arrêtés pour cette nature de compte. Encaissement impossible pour l’instant.',
    })
  })

  it('neuf journaux B1 à B9 déjà pris : refusé, aucun code n’est inventé au-delà de B9', () => {
    const ecrits = Array.from({ length: 9 }, (_, rang) => journal(`B${rang + 1}`, `b-clos-${rang}`, String(rang).padStart(2, '0')))
    expect(journalEncaissementProvisoire({ banqueId: 'b-neuf', nature: 'courant' }, SEGMENT, ecrits)).toEqual({
      propose: false,
      motif: 'Plus aucun numéro de compte 512 ni code de journal libre (B1 à B9) pour un compte courant de ce syndicat. Encaissement impossible pour l’instant.',
    })
  })

  it('sous-compte du centralisateur du cabinet : nature sans numérotation, refusée (le blocage enc-04 du mode est à part : encaissements-vue.compteQuiRecoit)', () => {
    expect(journalEncaissementProvisoire({ banqueId: 'b-sc', nature: 'sous_compte_centralisateur' }, SEGMENT, [])).toEqual({
      propose: false,
      motif:
        'Sous-compte du compte centralisateur du cabinet : numéro de compte 512 et code de journal pas encore arrêtés pour cette nature de compte. Encaissement impossible pour l’instant.',
    })
  })
})
