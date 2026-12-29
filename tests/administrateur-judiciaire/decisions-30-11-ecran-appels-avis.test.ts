import { describe, expect, it } from 'vitest'
import {
  contenuAvisAppel,
  plafondEmploiFondsRetenu,
  preparerDiffusionAvis,
  type ContenuAvisAppel,
  type EmploiFondsEcheance,
} from '@/lib/administrateur-judiciaire/domain/avis-appel'
import { champsDuContexte, controlerContexteFusion } from '@/lib/administrateur-judiciaire/domain/gabarits-courrier'
import { creerAdresseDatee, creerIdentite } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { enTeteDuModule } from './en-tete-module'
import { avis, compteDe, options, positions } from './fixtures-avis-appel-bois'

/**
 * Décisions du 30/11/2026 (questions produit, section C.14), thème « écran des appels de fonds », côté avis d'appel.
 * - F115 : sous le total, « financé par le fonds de travaux : … (pour information) », hors du total et seulement si
 *   l'emploi du fonds est autorisé ; le plafond par échéance est celui de la résolution d'affectation ; un réglage du
 *   cabinet ne sert qu'à défaut, avec une alerte.
 * Texte relu sur Légifrance le 02/12/2026 : L. 1965 art. 14-2-1. Données fictives :
 * syndicat « Parc Bois Fictif », lots 1 et 2 (400 et 600 millièmes), comptes cpt-A et cpt-B.
 */

/** Espaces insécables du format des montants ramenées à l'espace simple. */
const lisible = (texte: string | null | undefined): string | null => (texte == null ? null : texte.replaceAll(/[  ]/g, ' '))
const codesDe = (contenu: ContenuAvisAppel) => contenu.anomalies.map((a) => a.code)

/** Part du fonds de l'opération pour la tranche (100,00 €), affectée par une résolution saisie en forme structurée. */
const emploi: EmploiFondsEcheance = {
  echeanceId: '00042-T1',
  plafondCentimes: 10_000,
  affectation: { objet: 'travaux_hors_ppt', decisionAg: { dateAg: '2026-03-12', numeroResolution: '8' } },
}

/** Les deux autres actes qui affectent le fonds : ordonnance du juge (art. 29-14, 2°), décision de l'administrateur provisoire. */
const ORDONNANCE: EmploiFondsEcheance['affectation'] = {
  objet: 'redressement_29_14',
  autorisationJuge: { juridiction: 'Tribunal judiciaire (fictif)', date: '2026-03-02', numero: '26/00001' },
}
const DECISION_AP: EmploiFondsEcheance['affectation'] = {
  objet: 'travaux_hors_ppt',
  decisionAg: {
    forme: 'decision_administrateur_provisoire',
    ordonnance: { juridiction: 'Tribunal judiciaire (fictif)', date: '2026-03-02', numero: '26/00001' },
    pouvoirsAgConfies: true,
    decision: { date: '2026-10-02', numeroRegistre: '3' },
    avisOuUrgence: { nature: 'avis_conseil_syndical', date: '2026-09-25' },
  },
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
  const REGLAGE = { plafondParTrancheCentimes: 8_000 }

  it('sans plafond lu sur la résolution ni réglage : comportement d’avant (part du fonds de l’opération × taux de la tranche), sans alerte', () => {
    expect(plafondEmploiFondsRetenu(emploi)).toEqual({ plafondCentimes: 10_000, source: 'part_operation', depassementCentimes: 0 })
    expect(plafondEmploiFondsRetenu({ ...emploi, plafondResolutionCentimes: null }, null).source).toBe('part_operation')
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [emploi] }))
    expect(codesDe(contenu)).toEqual([])
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([4_000, 6_000])
  })

  it('plafond lu sur la résolution d’affectation : il est retenu d’abord, le réglage du cabinet est ignoré, aucune alerte', () => {
    const lu = { ...emploi, plafondResolutionCentimes: 12_000 }
    expect(plafondEmploiFondsRetenu(lu, REGLAGE)).toEqual({ plafondCentimes: 12_000, source: 'resolution_affectation', depassementCentimes: 0 })
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [lu], reglagePlafondEmploiFonds: REGLAGE }))
    expect(codesDe(contenu)).toEqual([])
    // L'information reste la part du fonds retenue pour la tranche : un plafond plus haut n'ajoute rien.
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([4_000, 6_000])
  })

  it('part du fonds au-delà du plafond de la résolution : l’avis est bloqué, l’information reste la part réellement financée', () => {
    const lu = { ...emploi, plafondResolutionCentimes: 8_000 }
    expect(plafondEmploiFondsRetenu(lu)).toEqual({ plafondCentimes: 8_000, source: 'resolution_affectation', depassementCentimes: 2_000 })
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [lu] }))
    const depassement = contenu.anomalies.filter((a) => a.code === 'emploi_superieur_au_plafond')
    expect(depassement).toEqual([expect.objectContaining({ gravite: 'bloquant', fondement: null })])
    expect(lisible(depassement[0].message)).toMatch(
      /^Ravalement — appel n° 1 \(30 %\) : la part du fonds de travaux retenue pour cette échéance \(100,00 €\) dépasse le plafond de la résolution d'affectation \(80,00 €\).*part entière/,
    )
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([4_000, 6_000])
  })

  it('à défaut de plafond lu sur la résolution : le réglage du cabinet, avec une alerte qui le dit', () => {
    expect(plafondEmploiFondsRetenu(emploi, { plafondParTrancheCentimes: 15_000 })).toEqual({ plafondCentimes: 15_000, source: 'reglage_cabinet', depassementCentimes: 0 })
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [emploi], reglagePlafondEmploiFonds: { plafondParTrancheCentimes: 15_000 } }))
    const alertes = contenu.anomalies.filter((a) => a.code === 'plafond_emploi_reglage_cabinet')
    expect(alertes).toEqual([expect.objectContaining({ gravite: 'avertissement', fondement: null })])
    expect(lisible(alertes[0].message)).toMatch(
      /^Ravalement — appel n° 1 \(30 %\) : plafond d'emploi du fonds de travaux pris sur le réglage du cabinet \(150,00 €\), faute de plafond lu sur la résolution d'affectation/,
    )
    expect(codesDe(contenu)).toEqual(['plafond_emploi_reglage_cabinet'])
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([4_000, 6_000])
  })

  it('part au-delà du réglage du cabinet : signalée sans bloquer, et l’avis n’affiche jamais moins que ce que le fonds finance', () => {
    const contenu = contenuAvisAppel(avis, options({ emploisFonds: [emploi], reglagePlafondEmploiFonds: REGLAGE }))
    expect(contenu.anomalies.map((a) => [a.code, a.gravite])).toEqual([
      ['plafond_emploi_reglage_cabinet', 'avertissement'],
      ['emploi_superieur_au_plafond', 'avertissement'],
    ])
    // Le montant appelé a été calculé avec 100 € payés par le fonds : 40 € pour le compte A, et non 32 € (40 % de 80 €).
    expect(lisible(compteDe(contenu, 'cpt-A').libelleEmploiFondsTravaux)).toBe('financé par le fonds de travaux : 40,00 € (pour information)')
    expect(contenu.parCompte.map((c) => c.emploiFondsTravauxCentimes)).toEqual([4_000, 6_000])
    expect(lisible(contenu.anomalies[1].message)).toMatch(/\(100,00 €\) dépasse le plafond du réglage du cabinet \(80,00 €\).*part entière/)
    expect(contenu.anomalies[1].message).not.toMatch(/blocage/)
  })

  it('les alertes nomment l’acte qui affecte le fonds : résolution, ordonnance du juge ou décision de l’administrateur provisoire', () => {
    const cas: [EmploiFondsEcheance['affectation'], string][] = [
      [emploi.affectation, "la résolution d'affectation"],
      [ORDONNANCE, "l'ordonnance du juge"],
      [DECISION_AP, "la décision de l'administrateur provisoire"],
    ]
    for (const [affectation, acte] of cas) {
      const duReglage = contenuAvisAppel(avis, options({ emploisFonds: [{ ...emploi, affectation }], reglagePlafondEmploiFonds: { plafondParTrancheCentimes: 15_000 } }))
      expect(codesDe(duReglage)).toEqual(['plafond_emploi_reglage_cabinet'])
      expect(duReglage.anomalies[0].message).toContain('faute de plafond lu sur ' + acte + " : l'y lire et le saisir")
      const depasse = contenuAvisAppel(avis, options({ emploisFonds: [{ ...emploi, affectation, plafondResolutionCentimes: 8_000 }] }))
      expect(codesDe(depasse)).toEqual(['emploi_superieur_au_plafond'])
      expect(depasse.anomalies[0].message).toContain('dépasse le plafond de ' + acte + ' (')
      expect(() => plafondEmploiFondsRetenu({ ...emploi, affectation, plafondResolutionCentimes: -1 })).toThrow('plafond de ' + acte + ' invalide')
    }
  })

  it('emploi du fonds refusé : le refus seul est signalé, sans alerte de plafond', () => {
    const refuse: EmploiFondsEcheance = { ...emploi, affectation: { objet: 'charges_courantes' } }
    const avecReglage = contenuAvisAppel(avis, options({ emploisFonds: [refuse], reglagePlafondEmploiFonds: REGLAGE }))
    expect(codesDe(avecReglage)).toEqual(['emploi_fonds_non_autorise'])
    const avecPlafond = contenuAvisAppel(avis, options({ emploisFonds: [{ ...refuse, plafondResolutionCentimes: 8_000 }] }))
    expect(codesDe(avecPlafond)).toEqual(['emploi_fonds_non_autorise'])
    // Un plafond mal saisi reste refusé, que l'emploi soit autorisé ou non.
    expect(() => contenuAvisAppel(avis, options({ emploisFonds: [{ ...refuse, plafondResolutionCentimes: -1 }] }))).toThrow(/centimes entiers/)
  })

  it('refuse un plafond de résolution ou un réglage du cabinet qui n’est pas un montant en centimes entiers, positif ou nul', () => {
    expect(() => plafondEmploiFondsRetenu({ ...emploi, plafondResolutionCentimes: -1 })).toThrow(/plafond de la résolution d'affectation.*centimes entiers/)
    expect(() => plafondEmploiFondsRetenu({ ...emploi, plafondResolutionCentimes: 10.5 })).toThrow(/centimes entiers/)
    expect(() => plafondEmploiFondsRetenu(emploi, { plafondParTrancheCentimes: -5 })).toThrow(/réglage du cabinet.*centimes entiers/)
    expect(() => contenuAvisAppel(avis, options({ emploisFonds: [emploi], reglagePlafondEmploiFonds: { plafondParTrancheCentimes: Number.NaN } }))).toThrow(/réglage du cabinet/)
    // Plafond nul lu sur la résolution : aucun emploi n'est admis pour la tranche.
    expect(plafondEmploiFondsRetenu({ ...emploi, plafondResolutionCentimes: 0 })).toEqual({ plafondCentimes: 0, source: 'resolution_affectation', depassementCentimes: 10_000 })
  })

  it('en-tête : la question n’est plus en 🔴 ; la décision est citée avec le texte relu', () => {
    const { texte, item } = enTeteDuModule('avis-appel')
    const ouvert = texte.slice(texte.indexOf('🔴 Non établi'))
    expect(ouvert).not.toMatch(/figure-t-il sur l'avis pour information/)
    const decision = item('- Décision du 30/11/2026 (questions produit, F115)')
    expect(decision).toMatch(/« financé par le fonds de travaux : … \(pour information\) », hors du total et seulement si l'emploi du fonds est autorisé/)
    expect(decision).toMatch(/plafond par échéance est celui de la résolution d'affectation.*réglage du cabinet ne sert qu'à défaut, avec une alerte/)
    expect(decision).toMatch(/art\. 14-2-1.*relu sur Légifrance le 02\/12\/2026.*ne fixe aucun plafond par échéance/)
    expect(decision).toMatch(/à confirmer : .*part entière.*jamais réduite au plafond/)
    // Décision du 02/12/2026, #928 · 4 A : le total de la tranche est comparé au plafond (decision-02-12-plafond-fonds-tranche.test.ts).
    expect(decision).toMatch(/Forme du réglage, lieu de saisie et contrôle par tranche : décision du 02\/12\/2026, #928 · 4 A, ci-dessous/)
  })
})

describe('Décision du 03/12/2026, point #928 · c4 B — messages du plafond : ce qu’il faut corriger, rien d’autre', () => {
  const ECHEANCE = 'Ravalement — appel n° 1 (30 %)'
  const FIN_DEPASSEMENT = "l'avis porte la part entière, avec laquelle le montant appelé a été calculé ; corriger la part du fonds de l'opération ou le plafond."
  const ACTES: [EmploiFondsEcheance['affectation'], string][] = [
    [emploi.affectation, "la résolution d'affectation"],
    [ORDONNANCE, "l'ordonnance du juge"],
    [DECISION_AP, "la décision de l'administrateur provisoire"],
  ]
  /** Aucun reste de la question (« à confirmer »), ni le numéro interne de la décision, ni sa date. */
  const sansReferenceInterne = (message: string) => {
    expect(message).not.toMatch(/à confirmer|blocage|F115|questions produit|décision du 30\/11\/2026/)
    expect(message).not.toMatch(/[;:,\s]\.$|\.\.$|\)\.$/)
  }

  it('plafond de l’acte d’affectation dépassé (avis bloqué) : le message finit par ce qu’il faut corriger', () => {
    for (const [affectation, acte] of ACTES) {
      const contenu = contenuAvisAppel(avis, options({ emploisFonds: [{ ...emploi, affectation, plafondResolutionCentimes: 8_000 }] }))
      const [message] = contenu.anomalies.filter((a) => a.code === 'emploi_superieur_au_plafond').map((a) => lisible(a.message) ?? '')
      expect(message).toBe(`${ECHEANCE} : la part du fonds de travaux retenue pour cette échéance (100,00 €) dépasse le plafond de ${acte} (80,00 €) : ${FIN_DEPASSEMENT}`)
      sansReferenceInterne(message)
    }
  })

  it('réglage du cabinet : l’alerte et le dépassement, sans parenthèse de décision', () => {
    for (const [affectation, acte] of ACTES) {
      const contenu = contenuAvisAppel(avis, options({ emploisFonds: [{ ...emploi, affectation }], reglagePlafondEmploiFonds: { plafondParTrancheCentimes: 8_000 } }))
      const messages = contenu.anomalies.map((a) => lisible(a.message) ?? '')
      expect(messages).toEqual([
        `${ECHEANCE} : plafond d'emploi du fonds de travaux pris sur le réglage du cabinet (80,00 €), faute de plafond lu sur ${acte} : l'y lire et le saisir.`,
        `${ECHEANCE} : la part du fonds de travaux retenue pour cette échéance (100,00 €) dépasse le plafond du réglage du cabinet (80,00 €) : ${FIN_DEPASSEMENT}`,
      ])
      messages.forEach(sansReferenceInterne)
    }
  })
})
