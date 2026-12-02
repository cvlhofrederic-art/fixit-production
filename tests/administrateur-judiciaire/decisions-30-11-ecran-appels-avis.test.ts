import { describe, expect, it } from 'vitest'
import {
  contenuAvisAppel,
  plafondEmploiFondsRetenu,
  preparerDiffusionAvis,
  type ContenuAvisAppel,
  type ContenuAvisCompte,
  type EmploiFondsEcheance,
  type OptionsContenuAvis,
} from '@/lib/administrateur-judiciaire/domain/avis-appel'
import { NATURES_COMPTE_BANCAIRE, type CompteEncaissement } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import { champsDuContexte, controlerContexteFusion } from '@/lib/administrateur-judiciaire/domain/gabarits-courrier'
import { creerAdresseDatee, creerCompteCoproprietaire, creerIdentite, creerPosition } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { avisDAppel, creerCleRepartition, type EcheanceAppel } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (questions produit, section C.14), thème « écran des appels de fonds », côté avis d'appel.
 * - F115 : sous le total, « financé par le fonds de travaux : … (pour information) », hors du total et seulement si
 *   l'emploi du fonds est autorisé ; le plafond par échéance est celui de la résolution d'affectation ; un réglage du
 *   cabinet ne sert qu'à défaut, avec une alerte.
 * Texte relu sur Légifrance le 02/12/2026 : L. 1965 art. 14-2-1. Données fictives :
 * syndicat « Parc Bois Fictif », lots 1 et 2 (400 et 600 millièmes), comptes cpt-A et cpt-B.
 */

const cle = creerCleRepartition({
  id: 'cle-001',
  coproprieteId: 'copro-bois',
  code: '001',
  libelle: 'Charges communes générales',
  lots: [
    { lotId: 'lot-1', tantiemes: 400 },
    { lotId: 'lot-2', tantiemes: 600 },
  ],
})
const comptes = [
  creerCompteCoproprietaire({ id: 'cpt-A', coproprieteId: 'copro-bois', serie: '1', libelle: 'Copropriétaire A (fictif)' }),
  creerCompteCoproprietaire({ id: 'cpt-B', coproprieteId: 'copro-bois', serie: '2', libelle: 'Copropriétaire B (fictif)' }),
]
const position = (id: string, lotId: string, compteId: string) =>
  creerPosition({ id, identiteId: `i-${compteId}`, lotId, compteId, qualite: 'Copropriétaire', part: { numerateur: 1, denominateur: 1 }, statut: 'En place', dateEntree: '2020-01-01', dateSortie: null })
const positions = [position('p1', 'lot-1', 'cpt-A'), position('p2', 'lot-2', 'cpt-B')]
const echeances: EcheanceAppel[] = [
  { id: 'B-2027-1', coproprieteId: 'copro-bois', cleId: 'cle-001', exigibilite: '2027-01-01', libelle: 'Budget 2027 — provision 1/4', montantCentimes: 100_000, nature: 'budget' },
  { id: '00042-T1', coproprieteId: 'copro-bois', cleId: 'cle-001', exigibilite: '2027-01-01', libelle: 'Ravalement — appel n° 1 (30 %)', montantCentimes: 30_000, nature: 'travaux' },
]
const avis = avisDAppel({ echeances, cles: [cle], positions, comptes })

const COMPTE_COURANT: CompteEncaissement = {
  designe: true,
  banqueId: 'banque-courant',
  nature: 'courant',
  libelle: NATURES_COMPTE_BANCAIRE.courant.libelle,
  iban: 'FR1420041010050500013M02606',
  auNomDuSyndicat: true,
}
const options = (surcharge: Partial<OptionsContenuAvis> = {}): OptionsContenuAvis => ({
  cles: [cle],
  comptes,
  segmentSyndicat: 'BOIS',
  syndicat: { nom: 'SDC Parc Bois Fictif', adresse: '1 rue de l’Exemple, 75000 Paris' },
  compteEncaissement: COMPTE_COURANT,
  ics: null,
  dateEmission: '2026-12-15',
  reglements: [
    { compteId: 'cpt-A', mode: 'Virement' },
    { compteId: 'cpt-B', mode: 'Virement' },
  ],
  ...surcharge,
})
const compteDe = (contenu: ContenuAvisAppel, compteId: string): ContenuAvisCompte => contenu.parCompte.find((c) => c.compteId === compteId) as ContenuAvisCompte
/** Espaces insécables du format des montants ramenées à l'espace simple. */
const lisible = (texte: string | null | undefined): string | null => (texte == null ? null : texte.replaceAll(/[  ]/g, ' '))
const codesDe = (contenu: ContenuAvisAppel) => contenu.anomalies.map((a) => a.code)

/** Part du fonds de l'opération pour la tranche (100,00 €), affectée par une résolution saisie en forme structurée. */
const emploi: EmploiFondsEcheance = {
  echeanceId: '00042-T1',
  plafondCentimes: 10_000,
  affectation: { objet: 'travaux_hors_ppt', decisionAg: { dateAg: '2026-03-12', numeroResolution: '8' } },
}

describe('F115 — « financé par le fonds de travaux : … (pour information) », sous le total et hors du total', () => {
  it('le libellé de la décision, par compte ; le montant appelé reste la part non financée par le fonds', () => {
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [emploi] }))
    const [a, b] = [compteDe(contenu, 'cpt-A'), compteDe(contenu, 'cpt-B')]
    expect(lisible(a.libelleEmploiFondsTravaux)).toBe('financé par le fonds de travaux : 40,00 € (pour information)')
    expect(lisible(b.libelleEmploiFondsTravaux)).toBe('financé par le fonds de travaux : 60,00 € (pour information)')
    expect([a.emploiFondsTravauxCentimes, b.emploiFondsTravauxCentimes]).toEqual([4_000, 6_000])
    // Hors du total : appelé et à payer sont ceux de l'avis sans emploi du fonds.
    const sansEmploi = contenuAvisAppel(avis, options())
    expect([a.totalAppeleCentimes, a.totalAPayerCentimes]).toEqual([compteDe(sansEmploi, 'cpt-A').totalAppeleCentimes, compteDe(sansEmploi, 'cpt-A').totalAPayerCentimes])
    expect(a.totalAppeleCentimes).toBe(52_000)
    expect(compteDe(sansEmploi, 'cpt-A').libelleEmploiFondsTravaux).toBeNull()
    expect(codesDe(contenu)).toEqual([])
  })

  it('seulement si l’emploi du fonds est autorisé : refusé, il bloque l’avis et rien n’est porté pour information', () => {
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [{ ...emploi, affectation: { objet: 'charges_courantes' } }] }))
    expect(contenu.anomalies).toContainEqual(expect.objectContaining({ code: 'emploi_fonds_non_autorise', gravite: 'bloquant' }))
    for (const compte of contenu.parCompte) {
      expect(compte.emploiFondsTravaux).toEqual([])
      expect(compte.emploiFondsTravauxCentimes).toBe(0)
      expect(compte.libelleEmploiFondsTravaux).toBeNull()
    }
  })

  it('champ de fusion de l’avis : le libellé de la décision, connu du gabarit de l’avis d’appel', () => {
    const adresse = (id: string) =>
      creerAdresseDatee({ id, lignes: ['1 rue Fictive'], codePostal: '75000', ville: 'Paris', pays: 'France', usage: null, du: '2020-01-01', au: null, communiqueeLe: null })
    const identites = ['cpt-A', 'cpt-B'].map((c) =>
      creerIdentite({ id: `i-${c}`, nature: 'physique', civilite: 'Madame', nom: `Titulaire ${c}`, prenom: 'Fictive', telecoms: [], adresses: [adresse(`adr-${c}`)] }),
    )
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [emploi] }))
    const [pourA] = preparerDiffusionAvis(contenu, {
      date: '2026-12-15',
      coproprieteId: 'copro-bois',
      mandatId: 'mandat-1',
      socle: {
        'copropriete.nom': 'Parc Bois Fictif',
        'copropriete.adresse': '1 rue de l’Exemple, 75000 Paris',
        'mandat.fondement': 'L. 1965 art. 29-1',
        'mandat.tribunal': 'Tribunal judiciaire (fictif)',
        'mandat.ordonnance': '2026-03-02',
        'mandat.rg': '26/00001',
      },
      modeles: { electronique: { id: 'mod-email', formeEnvoi: 'Email direct' }, postal: { id: 'mod-postal', formeEnvoi: 'Normal' } },
      identites,
      positions,
      demandesVoiePostale: [],
      communications: [],
    })
    expect(lisible(pourA.valeursFusion['appel.emploiFondsTravaux'] as string)).toBe('financé par le fonds de travaux : 40,00 € (pour information)')
    expect(pourA.valeursFusion['appel.emploiFondsTravauxCentimes']).toBe(4_000)
    expect(controlerContexteFusion('avis_appel_fonds', pourA.valeursFusion)).toMatchObject({ complet: true, inconnus: [] })
    const champ = (cleChamp: string) => champsDuContexte('appel_coproprietaire').find((c) => c.cle === cleChamp)
    expect(champ('appel.emploiFondsTravaux')).toMatchObject({ type: 'texte' })
    expect(champ('appel.emploiFondsTravaux')?.libelle).toMatch(/financé par le fonds de travaux : … \(pour information\).*sous le total.*hors du total.*F115/)
    expect(champ('appel.emploiFondsTravauxCentimes')?.libelle).toBe('Financé par le fonds de travaux (pour information, hors du total)')
  })
})

describe('F115 — plafond par échéance : la résolution d’affectation d’abord, un réglage du cabinet à défaut, avec une alerte', () => {
  const REGLAGE = { plafondParEcheanceCentimes: 8_000 }

  it('sans plafond lu sur la résolution ni réglage : comportement d’avant (part du fonds de l’opération × taux de la tranche), sans alerte', () => {
    expect(plafondEmploiFondsRetenu(emploi)).toEqual({ plafondCentimes: 10_000, source: 'part_operation', emploiCentimes: 10_000, depassementCentimes: 0 })
    expect(plafondEmploiFondsRetenu({ ...emploi, plafondResolutionCentimes: null }, null).source).toBe('part_operation')
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [emploi] }))
    expect(codesDe(contenu)).toEqual([])
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([4_000, 6_000])
  })

  it('plafond lu sur la résolution d’affectation : il est retenu d’abord, le réglage du cabinet est ignoré, aucune alerte', () => {
    const lu = { ...emploi, plafondResolutionCentimes: 12_000 }
    expect(plafondEmploiFondsRetenu(lu, REGLAGE)).toEqual({ plafondCentimes: 12_000, source: 'resolution_affectation', emploiCentimes: 10_000, depassementCentimes: 0 })
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [lu], reglagePlafondEmploiFonds: REGLAGE }))
    expect(codesDe(contenu)).toEqual([])
    // L'information reste la part du fonds retenue pour la tranche : un plafond plus haut n'ajoute rien.
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([4_000, 6_000])
  })

  it('part du fonds au-delà du plafond de la résolution : l’information est bornée au plafond, l’avis est bloqué (à confirmer)', () => {
    const lu = { ...emploi, plafondResolutionCentimes: 8_000 }
    expect(plafondEmploiFondsRetenu(lu)).toEqual({ plafondCentimes: 8_000, source: 'resolution_affectation', emploiCentimes: 8_000, depassementCentimes: 2_000 })
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [lu] }))
    const depassement = contenu.anomalies.filter((a) => a.code === 'emploi_superieur_au_plafond')
    expect(depassement).toEqual([expect.objectContaining({ gravite: 'bloquant', fondement: null })])
    expect(lisible(depassement[0].message)).toMatch(
      /^Ravalement — appel n° 1 \(30 %\) : la part du fonds de travaux retenue pour cette échéance \(100,00 €\) dépasse le plafond de la résolution d'affectation \(80,00 €\).*à confirmer.*F115/,
    )
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([3_200, 4_800])
  })

  it('à défaut de plafond lu sur la résolution : le réglage du cabinet, avec une alerte qui le dit', () => {
    expect(plafondEmploiFondsRetenu(emploi, { plafondParEcheanceCentimes: 15_000 })).toEqual({ plafondCentimes: 15_000, source: 'reglage_cabinet', emploiCentimes: 10_000, depassementCentimes: 0 })
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [emploi], reglagePlafondEmploiFonds: { plafondParEcheanceCentimes: 15_000 } }))
    const alertes = contenu.anomalies.filter((a) => a.code === 'plafond_emploi_reglage_cabinet')
    expect(alertes).toEqual([expect.objectContaining({ gravite: 'avertissement', fondement: null })])
    expect(lisible(alertes[0].message)).toMatch(
      /^Ravalement — appel n° 1 \(30 %\) : plafond d'emploi du fonds de travaux pris sur le réglage du cabinet \(150,00 €\), faute de plafond lu sur la résolution d'affectation.*F115/,
    )
    expect(codesDe(contenu)).toEqual(['plafond_emploi_reglage_cabinet'])
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([4_000, 6_000])
    // Part au-delà du réglage : l'information est bornée au réglage, signalée sans bloquer (un réglage n'est pas une résolution).
    const borne = contenuAvisAppel(avis, options({ emploisFonds: [emploi], reglagePlafondEmploiFonds: REGLAGE }))
    expect(borne.anomalies.map((a) => [a.code, a.gravite])).toEqual([
      ['plafond_emploi_reglage_cabinet', 'avertissement'],
      ['emploi_superieur_au_plafond', 'avertissement'],
    ])
    expect(borne.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([3_200, 4_800])
    expect(lisible(compteDe(borne, 'cpt-A').libelleEmploiFondsTravaux)).toBe('financé par le fonds de travaux : 32,00 € (pour information)')
  })

  it('refuse un plafond de résolution ou un réglage du cabinet qui n’est pas un montant en centimes entiers, positif ou nul', () => {
    expect(() => plafondEmploiFondsRetenu({ ...emploi, plafondResolutionCentimes: -1 })).toThrow(/plafond de la résolution d'affectation.*centimes entiers/)
    expect(() => plafondEmploiFondsRetenu({ ...emploi, plafondResolutionCentimes: 10.5 })).toThrow(/centimes entiers/)
    expect(() => plafondEmploiFondsRetenu(emploi, { plafondParEcheanceCentimes: -5 })).toThrow(/réglage du cabinet.*centimes entiers/)
    expect(() => contenuAvisAppel(avis, options({ emploisFonds: [emploi], reglagePlafondEmploiFonds: { plafondParEcheanceCentimes: Number.NaN } }))).toThrow(/réglage du cabinet/)
    // Plafond nul lu sur la résolution : aucun emploi n'est admis pour la tranche.
    expect(plafondEmploiFondsRetenu({ ...emploi, plafondResolutionCentimes: 0 })).toMatchObject({ plafondCentimes: 0, source: 'resolution_affectation', emploiCentimes: 0, depassementCentimes: 10_000 })
  })

  it('en-tête : la question n’est plus en 🔴 ; la décision est citée avec le texte relu', () => {
    const { texte, item } = enTeteDuModule('avis-appel')
    const ouvert = texte.slice(texte.indexOf('🔴 Non établi'))
    expect(ouvert).not.toMatch(/figure-t-il sur l'avis pour information/)
    const decision = item('- Décision du 30/11/2026 (questions produit, F115)')
    expect(decision).toMatch(/« financé par le fonds de travaux : … \(pour information\) », hors du total et seulement si l'emploi du fonds est autorisé/)
    expect(decision).toMatch(/plafond par échéance est celui de la résolution d'affectation.*réglage du cabinet ne sert qu'à défaut, avec une alerte/)
    expect(decision).toMatch(/art\. 14-2-1.*relu sur Légifrance le 02\/12\/2026.*ne fixe aucun plafond par échéance/)
    expect(decision).toMatch(/à confirmer/)
  })
})
