// @vitest-environment node
// tests/lib/syndic-ordres-module-judiciaire.test.ts — marque et filtres des ordres de service du module judiciaire
// (décision du 18/12/2026 : ces ordres sont écartés des lecteurs de l'espace Syndic).

import { describe, it, expect } from 'vitest'
import {
  FILTRE_MESSAGES_HORS_MODULE, FILTRE_MISSIONS_HORS_MODULE, MARQUE_ORDRE_JUDICIAIRE, estMarqueReservee, estMissionDuModule,
} from '@/lib/syndic/ordres-module-judiciaire'
import { ORIGINE_ADMINISTRATEUR_JUDICIAIRE } from '@/lib/administrateur-judiciaire/ordres-prestataire'

describe('marque des ordres du module judiciaire', () => {
  it('une seule valeur, partagée avec le module', () => {
    expect(MARQUE_ORDRE_JUDICIAIRE).toBe('administrateur_judiciaire')
    expect(ORIGINE_ADMINISTRATEUR_JUDICIAIRE).toBe(MARQUE_ORDRE_JUDICIAIRE)
  })

  it('les deux filtres sont des constantes, mot pour mot, et gardent les valeurs NULL', () => {
    expect(FILTRE_MISSIONS_HORS_MODULE).toBe('demandeur_role.is.null,demandeur_role.neq.administrateur_judiciaire')
    expect(FILTRE_MESSAGES_HORS_MODULE).toBe('metadata->>origine.is.null,metadata->>origine.neq.administrateur_judiciaire')
  })

  it('estMarqueReservee : la marque, même avec des espaces ou des majuscules', () => {
    for (const v of ['administrateur_judiciaire', '  administrateur_judiciaire ', 'Administrateur_Judiciaire', 'ADMINISTRATEUR_JUDICIAIRE\n']) {
      expect(estMarqueReservee(v), JSON.stringify(v)).toBe(true)
    }
    for (const v of ['coproprio', 'locataire', 'technicien', 'administrateur', 'administrateur_judiciaire_2', '', null, undefined, 12, {}]) {
      expect(estMarqueReservee(v), JSON.stringify(v)).toBe(false)
    }
  })

  it('estMissionDuModule : égalité exacte avec la marque', () => {
    expect(estMissionDuModule({ demandeur_role: 'administrateur_judiciaire' })).toBe(true)
    expect(estMissionDuModule({ demandeur_role: 'coproprio' })).toBe(false)
    expect(estMissionDuModule({ demandeur_role: null })).toBe(false)
    expect(estMissionDuModule({})).toBe(false)
  })
})
