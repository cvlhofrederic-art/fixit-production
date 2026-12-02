import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { creerRattachement } from '@/lib/administrateur-judiciaire/domain/fiches-liees'
import { creerElement, preparerFacture, qualifierElement, type SaisieElement } from '@/lib/administrateur-judiciaire/domain/honoraires-facturation'
import {
  HEURES_A_L_OUVERTURE_SINISTRE,
  cadreRemunerationDuRegime,
  controlerHonorairesSinistre,
  corrigerHeures,
  elementAOuvertureSinistre,
  estJustificatifPourLeJuge,
  soldeHonorairesSinistre,
  type CadreRemunerationSinistre,
  type OuvertureSinistre,
} from '@/lib/administrateur-judiciaire/domain/honoraires-sinistre'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (page des questions produit, section C.1) sur les honoraires de sinistre : F6 (pas de mandats
 * de syndic ordinaire pour le cabinet : rien à développer) et F7 (contrôle des coûts : élément d'une heure à l'ouverture
 * d'un sinistre en administration provisoire, justificatif pour le juge à 500 lots et plus). Domaine seul. Données
 * fictives.
 */

const DECISION = (n: number): RegExp => new RegExp(String.raw`Décision du 30/11/2026 \(questions produit, F${n}\)`)

/** Commentaire qui précède une déclaration du module (ramené sur une ligne). */
function commentaireAvant(module: string, declaration: string): string {
  const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', `${module}.ts`), 'utf8').replaceAll('\r\n', '\n')
  const fin = source.indexOf(declaration)
  if (fin < 0) throw new Error(`${module} : « ${declaration} » introuvable.`)
  return source.slice(source.lastIndexOf('/**', fin), fin).replaceAll(/\n\s*\*\s+/g, ' ')
}

const saisie = (surcharge: Partial<SaisieElement> = {}): SaisieElement => ({
  id: 'el-1',
  coproprieteId: 'copro-bois-fictif',
  mandatId: 'mandat-gestion',
  date: '2026-10-05',
  dossier: 'Gestion',
  nature: 'Honoraires',
  tarif: 'Gestion - HONORAIRES',
  calcul: 'Coût unitaire',
  quantite: 1,
  prixUnitaireHtDixMilliemes: 10_000_000,
  soumisTva: true,
  tauxTvaPct: 20,
  destinataire: 'Syndicat des copropriétaires',
  ...surcharge,
})


// ─── C.1 — Honoraires de sinistre (F6, F7) ──────────────────────────────────────────────────

describe('F6 — pas de mandats de syndic ordinaire pour le cabinet : rien à développer, marque fermée', () => {
  it('honoraires-sinistre.ts : la question est fermée ; R14 reste sans objet ; C. com. art. L. 811-10 relu', () => {
    const { texte } = enTeteDuModule('honoraires-sinistre')
    expect(texte).toMatch(DECISION(6))
    expect(texte).not.toMatch(/Le cabinet gère-t-il dans VitFix des mandats de syndic conventionnels/)
    expect(texte).not.toMatch(/\(question F6,/)
    expect(texte).toMatch(/C\. com\. art\. L\. 811-10 \(version en vigueur depuis le 01\/09\/2024, relu sur Légifrance le 02\/12\/2026\)/)
    expect(texte).toMatch(/R14 \(L1-20\) et R15 \(L1-24\) restent sans objet/)
  })

  it('honoraires-facturation.ts : R15 renvoie à la décision, sans prénom', () => {
    const { texte } = enTeteDuModule('honoraires-facturation')
    expect(texte).toMatch(DECISION(6))
    expect(texte).not.toMatch(/\(question F6,/)
  })

  it('aucun changement de comportement : le contrat type n’est atteint que si l’appelant le choisit', () => {
    expect(cadreRemunerationDuRegime('ap291', 120)).toBe('tarif_administrateur_provisoire')
    expect(cadreRemunerationDuRegime('sj', 120)).toBe('remuneration_fixee_par_le_president')
    expect(cadreRemunerationDuRegime(null, 120)).toBe('regime_inconnu')
    expect(qualifierElement(creerElement(saisie(), 'contrat_type_syndic'), 'Offert', 'contrat_type_syndic').qualification).toBe('Offert')
  })
})

const ouverture = (surcharge: Partial<OuvertureSinistre> = {}): OuvertureSinistre => ({
  elementId: 'el-ouv',
  sinistreId: 'sin-42',
  coproprieteId: 'copro-bois-fictif',
  mandatId: 'mandat-ap',
  dateOuverture: '2026-10-12',
  coutHoraireHtDixMilliemes: 900_000,
  soumisTva: true,
  tauxTvaPct: 20,
  ...surcharge,
})

describe('F7 — contrôle des coûts : élément d’une heure à l’ouverture d’un sinistre, justificatif pour le juge à 500 lots et plus', () => {
  it('seuil : 499 lots, tarif de l’administrateur provisoire ; 500 lots, rémunération fixée par le juge', () => {
    expect(cadreRemunerationDuRegime('ap291', 499)).toBe('tarif_administrateur_provisoire')
    expect(cadreRemunerationDuRegime('ap291', 500)).toBe('remuneration_fixee_par_le_juge')
  })

  it.each([
    ['sous 500 lots (499)', 499],
    ['à 500 lots et plus (500)', 500],
  ])('%s : le signalement ET un élément « Contrôle coûts » d’une heure, jamais facturé', (_cas, nbLots) => {
    const cadre = cadreRemunerationDuRegime('ap291', nbLots)
    const resultat = elementAOuvertureSinistre(ouverture(), cadre)
    expect(resultat.genere).toBe(false)
    if (resultat.genere) return
    expect(resultat.motif).toBe('a_soumettre_au_juge')
    expect(resultat.signalement).toMatch(/juge/)
    expect(resultat.signalement).toMatch(/Contrôle coûts/)
    expect(resultat.elementControleCouts).toEqual({
      id: 'el-ouv',
      coproprieteId: 'copro-bois-fictif',
      mandatId: 'mandat-ap',
      date: '2026-10-12',
      dossier: 'Sinistre',
      fiche: { type: 'Sinistre', id: 'sin-42' },
      nature: 'Prestations',
      tarif: "Sinistre - SINISTRE SUIVI DU DOSSIER AUPRES DE L'ASSUREUR",
      calcul: 'Coût horaire',
      quantite: HEURES_A_L_OUVERTURE_SINISTRE,
      prixUnitaireHtDixMilliemes: 900_000,
      soumisTva: true,
      tauxTvaPct: 20,
      destinataire: 'Syndicat des copropriétaires',
      qualification: 'Contrôle coûts',
      statut: 'A facturer',
    })
  })

  it('l’élément se corrige ensuite et garde sa qualification ; il n’entre dans aucune facture', () => {
    const resultat = elementAOuvertureSinistre(ouverture(), 'tarif_administrateur_provisoire')
    if (resultat.genere || resultat.elementControleCouts === null) throw new Error('élément « Contrôle coûts » attendu')
    const corrige = corrigerHeures(resultat.elementControleCouts, 2.5)
    expect(corrige).toMatchObject({ quantite: 2.5, qualification: 'Contrôle coûts' })
    expect(() =>
      preparerFacture([corrige], {
        id: 'f-1',
        numero: 'F-1',
        date: '2026-11-02',
        mandatId: 'mandat-ap',
        destinataire: 'Syndicat des copropriétaires',
        cadre: { mission: 'judiciaire', mandat: { regime: 'ap291', nbLots: 120 }, ordonnances: [], factures: [] },
      }),
    ).toThrow(/Aucun élément facturable/)
  })

  it('durée, tarif et diligence donnés par l’appelant sont repris ; la déclaration reste exclue sous 500 lots', () => {
    const resultat = elementAOuvertureSinistre(ouverture({ heures: 0.5, diligence: 'deplacement' }), 'tarif_administrateur_provisoire')
    if (resultat.genere) throw new Error('signalement attendu')
    expect(resultat.elementControleCouts).toMatchObject({ quantite: 0.5, tarif: 'Sinistre - SINISTRE VACATIONS DEPLACEMENT SUR LES LIEUX' })
    expect(() => elementAOuvertureSinistre(ouverture({ diligence: 'declaration' }), 'tarif_administrateur_provisoire')).toThrow(/exclue/)
    const declaration = elementAOuvertureSinistre(ouverture({ diligence: 'declaration' }), 'remuneration_fixee_par_le_juge')
    if (declaration.genere) throw new Error('signalement attendu')
    expect(declaration.elementControleCouts).toMatchObject({ qualification: 'Contrôle coûts', tarif: 'Sinistre - Formalités de déclaration du sinistre' })
  })

  it('les contrôles de l’élément restent ceux de creerElement (date, durée, taux)', () => {
    expect(() => elementAOuvertureSinistre(ouverture({ dateOuverture: '12/10/2026' }), 'tarif_administrateur_provisoire')).toThrow(/date/i)
    expect(() => elementAOuvertureSinistre(ouverture({ heures: 0 }), 'remuneration_fixee_par_le_juge')).toThrow(/quantit/i)
  })

  it.each<CadreRemunerationSinistre>(['remuneration_fixee_par_le_president', 'regime_inconnu'])(
    'cadre « %s » (art. 46, 47, 49, régime inconnu) : non visé, le signalement seul',
    (cadre) => {
      const resultat = elementAOuvertureSinistre(ouverture(), cadre)
      if (resultat.genere) throw new Error('signalement attendu')
      expect(resultat.elementControleCouts).toBeNull()
      expect(resultat.signalement).not.toMatch(/Contrôle coûts/)
    },
  )

  it('contrat type de syndic : inchangé, l’élément créé est « A facturer », facturable', () => {
    const resultat = elementAOuvertureSinistre(ouverture(), 'contrat_type_syndic')
    expect(resultat.genere).toBe(true)
    if (!resultat.genere) return
    expect(resultat.element.qualification).toBeUndefined()
  })

  const controleCouts = creerElement(
    saisie({ id: 'el-cc', mandatId: 'mandat-ap', dossier: 'Sinistre', fiche: creerRattachement('Sinistre', 'sin-42'), nature: 'Prestations', tarif: 'Sinistre - SINISTRE MESURES CONSERVATOIRES', qualification: 'Contrôle coûts' }),
    'judiciaire',
  )

  it('à 500 lots et plus : un élément en contrôle des coûts figure dans la liste « à soumettre au juge (justificatif) », comme une pièce', () => {
    const liste = controlerHonorairesSinistre([controleCouts], cadreRemunerationDuRegime('ap291', 500))
    expect(liste).toEqual([expect.objectContaining({ elementId: 'el-cc', nature: 'justificatif_a_soumettre_au_juge' })])
    expect(liste[0].message).toMatch(/à soumettre au juge \(justificatif\)/)
    expect(liste[0].message).toMatch(/pas une anomalie/)
    expect(liste[0].message).toMatch(/arrêté du 8 octobre 2015, art\. 3/)
    expect(estJustificatifPourLeJuge(liste[0])).toBe(true)
  })

  it('sous 500 lots, et dans les autres cadres : un élément en contrôle des coûts n’est pas listé (seule l’absence de fiche)', () => {
    expect(controlerHonorairesSinistre([controleCouts], cadreRemunerationDuRegime('ap291', 499))).toEqual([])
    for (const cadre of ['remuneration_fixee_par_le_president', 'regime_inconnu', 'contrat_type_syndic'] as const)
      expect(controlerHonorairesSinistre([controleCouts], cadre)).toEqual([])
    const sansFiche = { ...controleCouts, id: 'el-cc-sf', fiche: null }
    const liste = controlerHonorairesSinistre([sansFiche], 'remuneration_fixee_par_le_juge')
    expect(liste.map((a) => a.nature)).toEqual(['sans_fiche', 'justificatif_a_soumettre_au_juge'])
    expect(liste.map(estJustificatifPourLeJuge)).toEqual([false, true])
  })

  it('un élément « Offert » n’est pas un justificatif ; le solde ignore toujours le contrôle des coûts', () => {
    const offert = { ...controleCouts, id: 'el-off', qualification: 'Offert' as const }
    expect(controlerHonorairesSinistre([offert], 'remuneration_fixee_par_le_juge')).toEqual([])
    expect(soldeHonorairesSinistre([controleCouts], 'sin-42', [], 'remuneration_fixee_par_le_juge')).toMatchObject({ elementIds: [], totalTtcCentimes: 0, fraisTtcCentimes: 0 })
  })

  it('en-tête : question fermée ; le seuil se compte d’après le règlement de copropriété ou l’état descriptif de division', () => {
    const { texte } = enTeteDuModule('honoraires-sinistre')
    expect(texte).toMatch(DECISION(7))
    expect(texte).not.toMatch(/Un élément en contrôle des coûts doit-il alors être signalé/)
    expect(texte).toMatch(/Cass\. 3e civ\., 4 décembre 2025, n° 23-21\.525/)
    expect(texte).toMatch(/quelle que soit leur consistance/)
    expect(commentaireAvant('honoraires-sinistre', 'export function cadreRemunerationDuRegime')).toMatch(
      /règlement de copropriété ou à l'état descriptif de division, « quelle que soit leur consistance »/,
    )
  })
})
