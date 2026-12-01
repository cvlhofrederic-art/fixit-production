import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AVERTISSEMENT_GRELE, controlerDelaiDeclaration } from '@/lib/administrateur-judiciaire/domain/declaration-sinistre'
import { creerSinistre, reperesDelaisSinistre, type SaisieSinistre } from '@/lib/administrateur-judiciaire/domain/sinistres'
import { depuisSinistres } from '@/lib/administrateur-judiciaire/domain/suivi-a-faire'
import { TYPE_SINISTRE } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Libellés du domaine des sinistres, repris à part après l'écran de la synthèse (#759) :
 * - point 19 (accord du 30/11/2026) : sous un titre « repère indicatif », la justification du repère ne dit plus « au
 *   plus tard le JJ/MM/AAAA » mais « repère au JJ/MM/AAAA » ; même chose pour la mention du report (catastrophe
 *   naturelle, 30e jour non ouvrable).
 * - point 20 (accord du 30/11/2026) : une seule forme pour citer le code des assurances, « C. assur. art. L. … », au
 *   lieu du mélange avec « C. assur. L. … ».
 * Le suivi « à faire » garde « à déclarer au plus tard le … » : ses dates sont des échéances (J67, R49), non affichées
 * sous un titre « repère indicatif ».
 */

const saisie = (surcharge: Partial<SaisieSinistre> = {}): SaisieSinistre => ({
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
  origine: 'Fuite sur colonne',
  lieu: 'Cage B',
  dommages: 'Plafond du palier',
  assurance: { compagnie: null, courtier: null, contrat: null, numeroSinistre: null },
  indemniteImmediateCentimes: 0,
  indemniteImmediateReglee: false,
  indemniteDiffereeCentimes: 0,
  indemniteDiffereeReglee: false,
  causesSupprimees: false,
  reparationsFaites: false,
  ...surcharge,
})

const fiche = (surcharge: Partial<SaisieSinistre> = {}) => creerSinistre(saisie(surcharge))
const reperes = (surcharge: Partial<SaisieSinistre> = {}, delaiContratJoursOuvres?: number) => {
  const resultat = reperesDelaisSinistre(fiche(surcharge), { delaiContratJoursOuvres })
  if (resultat === null) throw new Error('Repères attendus.')
  return resultat
}

/** Forme abandonnée : « C. assur. » suivi directement de L., R., D. ou A., sans « art. ». */
const FORME_SANS_ART = /C\. assur\. [LRDA]\. ?\d/

describe('#759, point 19 — « repère au JJ/MM/AAAA » dans la justification du repère', () => {
  it('droit commun, minimum légal : « repère au », plus « au plus tard le »', () => {
    expect(reperes().justificationDeclaration).toBe(
      'Connaissance du 27/10/2026 + 5 jours ouvrés, comptés du lendemain hors samedis, dimanches et jours fériés (minimum légal, C. assur. art. L. 113-2, 4°) : repère au 03/11/2026.',
    )
  })

  it('délai du contrat, plus long ou plus court que le minimum légal : même forme', () => {
    expect(reperes({}, 10).justificationDeclaration).toBe(
      'Connaissance du 27/10/2026 + 10 jours ouvrés, comptés du lendemain hors samedis, dimanches et jours fériés (délai du contrat ; C. assur. art. L. 113-2, 4°) : repère au 10/11/2026.',
    )
    expect(reperes({}, 3).justificationDeclaration).toMatch(
      /\(minimum légal, C\. assur\. art\. L\. 113-2, 4°, retenu au lieu des 3 jours ouvrés du contrat\) : repère au 03\/11\/2026\.$/,
    )
  })

  it('aucun type ne garde « au plus tard le » dans la justification de la déclaration', () => {
    for (const type of TYPE_SINISTRE) expect(reperes({ type }).justificationDeclaration).not.toMatch(/au plus tard le/)
  })

  it('la date elle-même ne change pas', () => {
    expect(reperes().declarationAuPlusTard).toBe('2026-11-03')
    expect(reperes({}, 10).declarationAuPlusTard).toBe('2026-11-10')
  })

  it('catastrophe naturelle, 30e jour un samedi : la mention du report dit « le repère reste au »', () => {
    const controle = controlerDelaiDeclaration({ id: 'sin-1', fiche: fiche({ type: 'Catastrophes naturelles' }) }, [], {
      aujourdhui: '2026-12-06',
      datePublicationArrete: '2026-11-05',
    })
    expect(controle.message).toBe(
      'Sinistre non déclaré, repère indicatif du 05/12/2026 dépassé : déclarer sans attendre. Premier jour ouvrable suivant : 07/12/2026 ; report non prévu par le texte : le repère reste au 05/12/2026.',
    )
  })

  it('aucun message du contrôle du délai ne dit « au plus tard le »', () => {
    for (const type of TYPE_SINISTRE)
      for (const dateDeclaration of [null, '2026-10-28', '2026-12-20'])
        expect(
          controlerDelaiDeclaration({ id: 'sin-1', fiche: fiche({ type, dateDeclaration }) }, [], {
            aujourdhui: '2026-12-21',
            datePublicationArrete: '2026-11-05',
          }).message,
        ).not.toMatch(/au plus tard le/)
  })
})

describe('#759, point 20 — une seule forme pour citer le code des assurances : « C. assur. art. L. … »', () => {
  it('justifications et raisons « à confirmer » des repères, pour chaque type', () => {
    for (const type of TYPE_SINISTRE) {
      const r = reperes({ type })
      for (const texte of [r.justificationDeclaration, r.justificationPrescription, r.declarationAConfirmer ?? '', r.prescriptionAConfirmer ?? '', r.avertissement])
        expect(texte).not.toMatch(FORME_SANS_ART)
    }
    expect(reperes().justificationPrescription).toBe('Survenance du 27/10/2026 + 24 mois (C. assur. art. L. 114-1) : au plus tôt le 27/10/2028.')
    expect(reperes({ type: 'Dommages Ouvrage' }).justificationDeclaration).toBe(
      "Connaissance du 27/10/2026, sans délai (clauses types, C. assur. annexe II à l'art. A. 243-1 ; J67, R52) : à déclarer dès la connaissance (C. assur. art. L. 113-2, 4°).",
    )
    expect(reperes({ type: 'Loyers Impayés' })).toMatchObject({
      declarationAConfirmer: 'assurance-crédit possible : seule la police fixe alors le délai (C. assur. art. L. 111-1)',
      prescriptionAConfirmer: "assurance-crédit possible : L. 114-1 ne s'applique alors pas, voir la police (C. assur. art. L. 111-1)",
    })
  })

  it('contrôle du délai : message, avertissement et fondements, pour chaque type', () => {
    for (const type of TYPE_SINISTRE) {
      const controle = controlerDelaiDeclaration({ id: 'sin-1', fiche: fiche({ type }) }, [], { aujourdhui: '2026-11-20' })
      for (const texte of [controle.message, controle.avertissement, ...controle.fondements]) expect(texte).not.toMatch(FORME_SANS_ART)
    }
    expect(AVERTISSEMENT_GRELE).toBe(
      'En cas de grêle, par prudence, envoyer la déclaration dans les quatre jours de la survenance (C. assur. art. L. 123-1 ; application à la multirisque à vérifier sur la police).',
    )
  })

  it('suivi « à faire » : libellés des éléments d’un sinistre, pour chaque type', () => {
    for (const type of TYPE_SINISTRE)
      for (const element of depuisSinistres([{ id: 'S', mandatId: 'M1', libelle: 'Sinistre', fiche: fiche({ type }) }]))
        expect(element.libelle).not.toMatch(FORME_SANS_ART)
    const [aDeclarer, prescription] = depuisSinistres([{ id: 'S', mandatId: 'M1', libelle: 'Sinistre', fiche: fiche() }])
    // Le suivi garde « au plus tard » : ses dates sont des échéances (J67, R49).
    expect(aDeclarer.libelle).toBe(
      'Sinistre — à déclarer au plus tard le 03/11/2026 (minimum légal, C. assur. art. L. 113-2, 4° ; le contrat peut accorder plus)',
    )
    expect(prescription.libelle).toBe(
      'Sinistre — prescription au plus tôt le 27/10/2028 (C. assur. art. L. 114-1 ; peut être repoussée par une interruption, L. 114-2)',
    )
  })

  it('sources du domaine des sinistres et de la fiche : la forme sans « art. » n’y figure plus, commentaires compris', () => {
    const racine = join(__dirname, '..', '..')
    for (const chemin of [
      'lib/administrateur-judiciaire/domain/sinistres.ts',
      'lib/administrateur-judiciaire/domain/declaration-sinistre.ts',
      'lib/administrateur-judiciaire/domain/suivi-a-faire.ts',
      'components/administrateur-judiciaire/modules/technique/sinistres/SyntheseSinistre.tsx',
    ]) {
      const fautives = readFileSync(join(racine, chemin), 'utf8')
        .split('\n')
        .filter((ligne) => FORME_SANS_ART.test(ligne))
      expect(fautives, chemin).toEqual([])
    }
  })
})
