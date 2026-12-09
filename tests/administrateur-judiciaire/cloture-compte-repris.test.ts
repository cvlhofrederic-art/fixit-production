import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { comptesLisibles, consigneClotureCompte } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import type { Banque, Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import {
  NATURES_COMPTE_BANCAIRE,
  consigneClotureCompteRepris,
  type NatureCompteBancaire,
} from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'

/**
 * Confirmation « Clôturer le compte » d'un compte repris de l'ancien syndic ou administrateur (décision du 02/12/2026,
 * page « Suites du 01/12 », #912 · 6, réponse A du référent métier) : clôturé, le compte sort des contrôles et son rappel
 * « à solder ou à clôturer » (#912) disparaît, même s'il garde un solde. La confirmation rappelle donc de virer le solde
 * avant de clôturer, sans bloquer la clôture, dans les mots des rappels de #912 (domain/comptes-bancaires.ts) : compte
 * qui tenait le fonds de travaux, vérification d'abord (#912 point 3) ; découvert, à régulariser (#912 point 9 et b1).
 * Les autres comptes gardent l'avertissement de #857 · 5 (aucune consigne propre ici).
 * Relecture du 06/12/2026 : la consigne ne vaut que là où le rappel de #912 est lancé, pour un compte repris au solde
 * d'ouverture saisi et lisible (solde connu). Sans lui, le solde affiché ne reprend que les lignes de relevé importées :
 * réponses du référent métier du 07/12/2026 (#959 · c3, choix C), la confirmation le dit, et dit comment l'avoir.
 */

const SANS_SOLDE_OUVERTURE =
  'Solde d’ouverture absent ou illisible : le solde affiché ne reprend que les relevés importés. Saisir le solde d’ouverture ou vérifier qu’aucun relevé ne manque.'

// Apostrophe courbe, comme dans « qu’aucun » (réponses du référent métier du 07/12/2026, #959 · c4 (2)).
const VIRER_FONDS =
  'Vérifier s’il reste le compte séparé du fonds de travaux ; sinon, virer son solde sur le nouveau compte séparé du fonds avant de clôturer.'

const repris = (soldeCentimes: number | null, tenaitFondsTravaux = false) =>
  consigneClotureCompteRepris({ nature: 'repris_ancien_gestionnaire', soldeCentimes, tenaitFondsTravaux })

describe('Confirmation « Clôturer le compte » : consigne d’un compte repris (#912 · 6, choix A)', () => {
  it('solde positif : virer le solde sur le compte du mandat avant de clôturer', () => {
    expect(repris(150_000)).toBe('Virer le solde sur le compte du mandat avant de clôturer.')
    expect(repris(1)).toBe('Virer le solde sur le compte du mandat avant de clôturer.')
  })

  it('compte qui tenait le fonds de travaux : vérifier d’abord s’il reste le compte séparé du fonds (#912 point 3)', () => {
    expect(repris(800_000, true)).toBe(
      VIRER_FONDS,
    )
  })

  it('découvert : rien à virer, le régulariser avant de clôturer', () => {
    expect(repris(-12_050)).toBe('Régulariser le découvert avant de clôturer.')
  })

  // Réponses du référent métier du 07/12/2026, #959 · c2, choix B : même fin que les trois autres phrases, sans
  // « sinon, le clôturer » ; le rappel du panneau garde le texte de #912 b1 (rappel-compte-repris-vue.test.ts).
  it('découvert d’un compte qui tenait le fonds de travaux : régulariser, puis vérifier le compte séparé du fonds, avant de clôturer (#959 · c2)', () => {
    expect(repris(-12_050, true)).toBe(
      'Régulariser le découvert, puis vérifier s’il reste le compte séparé du fonds de travaux avant de clôturer.',
    )
  })

  it('solde nul ou inconnu : aucune consigne (la confirmation n’affiche alors aucun avertissement de solde)', () => {
    for (const tenait of [false, true]) {
      expect(repris(0, tenait)).toBeNull()
      expect(repris(null, tenait)).toBeNull()
    }
  })

  it('tout autre compte : aucune consigne propre, quel que soit son solde', () => {
    const autres = (Object.keys(NATURES_COMPTE_BANCAIRE) as NatureCompteBancaire[]).filter((nature) => nature !== 'repris_ancien_gestionnaire')
    expect(autres.length).toBeGreaterThan(0)
    for (const nature of autres)
      for (const soldeCentimes of [150_000, -12_050, 0, null])
        expect(consigneClotureCompteRepris({ nature, soldeCentimes, tenaitFondsTravaux: false })).toBeNull()
  })
})

type EcritureSolde = Pick<Ecriture, 'compte' | 'montant' | 'sens' | 'date'>
const ecriture = (montant: number, sens: 'debit' | 'credit'): EcritureSolde => ({ compte: '512-B2', montant, sens, date: new Date(2026, 4, 10) })
const banque = (surcharge: Partial<Banque> = {}): Banque => ({
  id: 'B2',
  createdAt: '2026-05-01T08:00:00.000Z',
  updatedAt: '2026-05-01T08:00:00.000Z',
  createdBy: null,
  updatedBy: null,
  coproprieteId: 'C1',
  nature: 'repris_ancien_gestionnaire',
  libelle: 'Ancien compte',
  iban: null,
  actif: true,
  ...surcharge,
})
const ouverture = (centimes: number) => ({ soldeOuvertureCentimes: centimes, soldeOuvertureAu: '2026-05-01' })
/** Solde du tableau des comptes et consigne de la confirmation, pour le compte tel que la vue l'affiche. */
const confirmation = (surcharge: Partial<Banque>, ecritures: EcritureSolde[] = []) => {
  const [compte] = comptesLisibles([banque(surcharge)], ecritures)
  return { solde: compte.soldeCentimes, consigne: consigneClotureCompte(compte) }
}

describe('Confirmation « Clôturer le compte » : la consigne lit le solde connu, comme le rappel de #912', () => {
  it('solde d’ouverture saisi : consigne selon le solde du tableau (solde d’ouverture plus les lignes importées après son jour)', () => {
    expect(confirmation(ouverture(150_000))).toEqual({ solde: 150_000, consigne: 'Virer le solde sur le compte du mandat avant de clôturer.' })
    // Ouvert à zéro, puis une ligne importée après : le compte garde un solde, comme au rappel.
    expect(confirmation(ouverture(0), [ecriture(200, 'debit')])).toEqual({
      solde: 20_000,
      consigne: 'Virer le solde sur le compte du mandat avant de clôturer.',
    })
    expect(confirmation(ouverture(-12_050)).consigne).toBe('Régulariser le découvert avant de clôturer.')
    expect(confirmation({ tenaitFondsTravaux: true, ...ouverture(800_000) }).consigne).toBe(
      VIRER_FONDS,
    )
  })

  // Réponses du référent métier du 07/12/2026, #959 · c3, choix C : le solde affiché n'est pas le vrai solde du compte ;
  // la phrase le dit et dit comment l'avoir, sans consigne de virer ni de régulariser (le rappel n'est pas lancé).
  it('sans solde d’ouverture : solde des seules lignes importées, la consigne dit que le solde d’ouverture manque (#959 · c3)', () => {
    expect(confirmation({}, [ecriture(450, 'debit')])).toEqual({ solde: 45_000, consigne: SANS_SOLDE_OUVERTURE })
    // Lignes au débit : aucun découvert annoncé, le vrai solde n'est pas connu.
    expect(confirmation({}, [ecriture(120.5, 'credit')])).toEqual({ solde: -12_050, consigne: SANS_SOLDE_OUVERTURE })
    expect(confirmation({ tenaitFondsTravaux: true }, [ecriture(450, 'debit')])).toEqual({ solde: 45_000, consigne: SANS_SOLDE_OUVERTURE })
  })

  it('solde d’ouverture illisible (sans date ou mal formé) : même phrase (#959 · c3)', () => {
    for (const illisible of [{ soldeOuvertureCentimes: 100_000 }, { soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '01/05/2026' }])
      expect(confirmation(illisible, [ecriture(450, 'debit')])).toEqual({ solde: 45_000, consigne: SANS_SOLDE_OUVERTURE })
  })

  it('sans solde d’ouverture, sans ligne importée ou avec des lignes qui font 0 € : aucune consigne (aucun avertissement de solde)', () => {
    expect(confirmation({})).toEqual({ solde: null, consigne: null })
    expect(confirmation({}, [ecriture(450, 'debit'), ecriture(450, 'credit')])).toEqual({ solde: 0, consigne: null })
  })

  it('autre compte, avec ou sans solde d’ouverture : aucune consigne propre', () => {
    expect(confirmation({ nature: 'courant', ...ouverture(150_000) })).toEqual({ solde: 150_000, consigne: null })
    expect(confirmation({ nature: 'courant' }, [ecriture(450, 'debit')])).toEqual({ solde: 45_000, consigne: null })
  })

  it('compte repris clôturé, sans solde d’ouverture : aucune consigne', () => {
    expect(confirmation({ actif: false }, [ecriture(450, 'debit')])).toEqual({ solde: 45_000, consigne: null })
  })
})

/**
 * Réponses du référent métier du 07/12/2026, #959 · c4 (2), proposition validée : dans la confirmation, l’apostrophe de
 * « s'il » était droite, celle de « qu’aucun » courbe ; tout est mis en courbe.
 */
describe('Confirmation « Clôturer le compte » : apostrophes courbes dans toutes les consignes (#959 · c4 (2))', () => {
  it('aucune apostrophe droite, quel que soit le cas du compte', () => {
    const consignes = [
      repris(150_000),
      repris(800_000, true),
      repris(-12_050),
      repris(-12_050, true),
      confirmation({}, [ecriture(450, 'debit')]).consigne,
      confirmation({ tenaitFondsTravaux: true, ...ouverture(800_000) }).consigne,
    ]
    for (const consigne of consignes) {
      expect(consigne).not.toBeNull()
      expect(consigne).not.toContain("'")
    }
  })
})
