import './fuseau-paris'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  acteExpressEtatFrais,
  MODELES_ACTES_EXPRESS,
  type MandatActeExpress,
} from '@/lib/administrateur-judiciaire/domain/actes/actes-express'
import { composerAideMemoireAudience, composerRapportJuge } from '@/lib/administrateur-judiciaire/domain/actes/dossier-juge'
import { FICHES_REGIMES } from '@/lib/administrateur-judiciaire/domain/fondements'
import { planifierMandat } from '@/lib/administrateur-judiciaire/domain/planification-mandat'
import { controlerPaiementRemuneration, creerReglementFournisseur } from '@/lib/administrateur-judiciaire/domain/reglements-fournisseurs'
import { executerCas, type CasOracle } from './oracle'

/**
 * « Taxation » quitte les actes, le plan d'un mandat et la fiche du régime (suite de #1001 · c1 et #1016 · c3 ; écrans :
 * textes-sans-taxation-ecrans.test.tsx). Base : C. com. art. R. 814-27 (rémunération « fixée » par le président de la
 * juridiction) et D. 1967 art. 61-1-5 (acomptes « fixés », rémunération « arrêtée » par le président du tribunal
 * judiciaire). Actes attendus mot pour mot. Ce n'est pas un avis juridique.
 */

const mandat = (surcharge: Partial<MandatActeExpress> = {}): MandatActeExpress => ({
  nom: 'Résidence du Parc Bois Fictif',
  adresse: '1 rue des Exemples, 00000 Villefictive',
  fondement: 'Syndic judiciaire (art. 46)',
  tribunal: 'Tribunal judiciaire de Villefictive',
  ordonnance: '02/03/2026',
  rg: '26/00001',
  echeance: '02/03/2027',
  dureeMois: 12,
  motif: 'carence',
  ...surcharge,
})

const FONDEMENTS = ['Syndic judiciaire (art. 46)', 'Administrateur provisoire (art. 47)', 'Administration provisoire (art. 29-1)', 'Mandat ad hoc', '']

describe('État de frais et honoraires (acte)', () => {
  it.each(FONDEMENTS)('« %s » : titre et phrase de fin, mot pour mot', (fondement) => {
    const lignes = acteExpressEtatFrais(mandat({ fondement })).body.split('\n')
    expect(lignes[5]).toBe('ÉTAT DE FRAIS ET HONORAIRES · SOUMIS AU PRÉSIDENT DU TRIBUNAL')
    expect(lignes).toContain(
      'État soumis au Président du Tribunal judiciaire de Villefictive pour la fixation de la rémunération (RG 26/00001).',
    )
    expect(lignes.join('\n')).not.toMatch(/taxation/i)
  })

  it('aucun acte du catalogue ne dit « taxation »', () => {
    for (const modele of Object.values(MODELES_ACTES_EXPRESS)) {
      const acte = modele.fn(mandat())
      expect(`${modele.label}\n${acte.title}\n${acte.body}`).not.toMatch(/taxation/i)
    }
  })
})

describe('Rapport au juge', () => {
  const cas = (JSON.parse(readFileSync(join(__dirname, 'fixtures', 'actes.json'), 'utf8')) as CasOracle[]).filter(
    (c) => c.fn === 'composerRapportJuge',
  )

  it('les cas de la fixture sont trouvés', () => {
    expect(cas.length).toBeGreaterThan(0)
  })

  // Aucun barème affirmé : celui de l'arrêté du 8 octobre 2015 ne vaut que pour l'art. 29-1 et le mandataire ad hoc, or
  // la phrase est la même sous tous les régimes (Cass. 2e civ., 28 mars 2019, n° 18-14.364 ; texte-remuneration-mandat.ts).
  it.each(cas.map((c) => [c.id, c] as const))('%s : dernière phrase, mot pour mot', (_id, c) => {
    const lignes = executerCas({ composerRapportJuge }, c) as unknown[]
    expect(lignes.at(-1)).toBe(
      'Non couvert par ce rapport, faute de données enregistrées : comptes bancaires et rapprochements, procédures en cours, sinistres, honoraires et frais (rémunération à établir séparément).',
    )
    expect(JSON.stringify(lignes)).not.toMatch(/taxation/i)
  })
})

describe('Aide-mémoire d’audience', () => {
  const cas = (JSON.parse(readFileSync(join(__dirname, 'fixtures', 'actes.json'), 'utf8')) as CasOracle[]).filter(
    (c) => c.fn === 'composerAideMemoireAudience',
  )

  it('les cas de la fixture sont trouvés', () => {
    expect(cas.length).toBeGreaterThan(0)
  })

  // Réponse du référent métier du 28/12/2026 (#1111 · 9 A) : plus de « au barème applicable », même raison que le rapport.
  it.each(cas.map((c) => [c.id, c] as const))('%s : dernière demande au juge, mot pour mot', (_id, c) => {
    const lignes = executerCas({ composerAideMemoireAudience }, c) as unknown[]
    expect(lignes.at(-1)).toEqual({ li: 'Honoraires et frais : état à soumettre séparément.' })
    expect(JSON.stringify(lignes)).not.toMatch(/barème/i)
  })
})

describe('Plan d’un nouveau mandat et fiche du régime', () => {
  it.each([
    ['art. 46 décret du 17 mars 1967 (carence)', "Soumettre l'état de frais au président du tribunal"],
    ['art. 47 décret du 17 mars 1967 (syndicat dépourvu de syndic)', "Soumettre l'état de frais au président du tribunal"],
    ['art. 29-1 loi du 10 juillet 1965 (copropriété en difficulté)', "Soumettre l'état de frais et de rémunération au juge"],
  ])('%s : « %s »', (fondement, libelle) => {
    const plan = planifierMandat({ ordonnance: '02/03/2026', duree: '12', fondement })
    if ('erreur' in plan) throw new Error(plan.erreur)
    expect(plan.taches.map((tache) => tache.label)).toContain(libelle)
    expect(JSON.stringify(plan)).not.toMatch(/taxation/i)
  })

  it('syndic judiciaire : « Rémunération fixée par le président du tribunal »', () => {
    expect(FICHES_REGIMES.sj.pouvoirs).toEqual([
      'Tous les pouvoirs du syndic (art. 18 à 18-2)',
      "L'AG et le conseil syndical conservent leurs pouvoirs",
      'Rémunération fixée par le président du tribunal',
    ])
    expect(JSON.stringify(FICHES_REGIMES)).not.toMatch(/taxation/i)
  })
})

describe('Règlements du cabinet : « ordonnance de taxe » reste (mot de l’art. 714 du CPC, à garder d’après le cahier des suites)', () => {
  const reglement = (numero: string) =>
    creerReglementFournisseur(
      {
        id: 'h-taxe',
        coproprieteId: 'copro-fictive',
        mandatId: 'm-1',
        banqueId: 'b-courant',
        contrepartie512: 'FICT.51200.00001.0',
        beneficiaire: {
          type: 'administrateur_provisoire',
          cabinetId: 'cab-1',
          auxiliaire401: 'C0001',
          base: { nature: 'ordonnance', objet: 'taxe', juridiction: 'Tribunal judiciaire de Villefictive', date: '2027-03-01', numero },
        },
        factureId: 'f-taxe',
        echeance: '2027-03-31',
        libelle: 'Rémunération du cabinet (fictive)',
        montantCentimes: 150_000,
        mode: 'Virement',
        iban: 'FR76 3000 6000 0112 3456 7890 189',
      },
      { segmentSyndicat: 'FICT' },
    )

  it('refus au-delà du montant fixé', () => {
    const [refus] = controlerPaiementRemuneration(reglement('RG 27/00007'), { montantFixeCentimes: 100_000, reglements: [] })
    expect(refus.message).toContain(
      "la rémunération du cabinet sur l'ordonnance de taxe n° RG 27/00007 du 01/03/2027 (Tribunal judiciaire de Villefictive), qui arrête toute la rémunération",
    )
  })

  it('ordonnance incomplète', () => {
    expect(() => reglement(' ')).toThrow(
      "Base de la rémunération : ordonnance d'acompte, de taxe ou de désignation à citer (juridiction, date, n°)",
    )
  })
})
