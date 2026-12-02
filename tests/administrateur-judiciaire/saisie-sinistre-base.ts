import type { SaisieSinistre } from '@/lib/administrateur-judiciaire/domain/sinistres'

/**
 * Saisie de sinistre de base pour les tests (données fictives). Les valeurs données en paramètre remplacent celles de la
 * base ; chaque test passe ses propres type, origine, lieu et dommages.
 */
export function saisieSinistreDeBase(surcharge: Partial<SaisieSinistre> = {}): SaisieSinistre {
  return {
    coproprieteId: 'copro-1',
    type: 'Dégât des eaux',
    phase: null,
    dateSurvenance: '2026-10-27',
    dateConnaissance: null,
    dateDeclaration: null,
    dateExpertise: null,
    dateRapport: null,
    dateReglement: null,
    dateCloture: null,
    partiesCommunesLesees: true,
    partiesCommunesResponsables: false,
    origine: '',
    lieu: '',
    dommages: '',
    assurance: { compagnie: null, courtier: null, contrat: null, numeroSinistre: null },
    indemniteImmediateCentimes: 0,
    indemniteImmediateReglee: false,
    indemniteDiffereeCentimes: 0,
    indemniteDiffereeReglee: false,
    causesSupprimees: false,
    reparationsFaites: false,
    ...surcharge,
  }
}
