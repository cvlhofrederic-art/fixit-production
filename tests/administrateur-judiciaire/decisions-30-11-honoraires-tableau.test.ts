import { describe, expect, it } from 'vitest'
import { creerRattachement } from '@/lib/administrateur-judiciaire/domain/fiches-liees'
import { creerElement, type ElementAFacturer, type SaisieElement } from '@/lib/administrateur-judiciaire/domain/honoraires-facturation'
import { soldeHonorairesSinistre } from '@/lib/administrateur-judiciaire/domain/honoraires-sinistre'
import {
  LIBELLES_DEDUCTIONS_HONORAIRES,
  LIBELLE_CUMUL_CONTROLE_COUTS,
  MESSAGE_DEDUCTIONS_NON_DATEES,
  MESSAGE_ELEMENT_SUR_MANDAT_PROSPECT,
  TAUX_REDUCTION_MANDAT_AD_HOC_PCT,
  TYPES_DEDUCTION_HONORAIRES,
  tableauDesHonoraires,
  type FaitsDeductionsMandat,
} from '@/lib/administrateur-judiciaire/domain/honoraires-tableau'
import type { AffectationMandat } from '@/lib/administrateur-judiciaire/domain/suivi-a-faire'
import { commentaireAvant, DECISION, saisie } from './aide-decisions-30-11'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (page des questions produit, section C.1) sur le tableau des honoraires : F1 (tous les mandats
 * gardés, statut du mandat sur chaque ligne, élément sur un mandat « Prospect » signalé), F2 (« Contrôle coûts » chiffré
 * au prix de l'élément, dans un cumul à part) et F4 (déductions dans des colonnes à part). Domaine seul : aucun écran,
 * aucune table. Données fictives.
 */

// ─── C.1 — Tableau des honoraires (F1, F2, F4) ──────────────────────────────────────────────

const creer = (s: Partial<SaisieElement> = {}): ElementAFacturer => creerElement(saisie(s), 'judiciaire')

const affectation = (mandatId: string, statut: string | null, responsableId: string | null = 'col-1'): AffectationMandat => ({
  mandatId,
  cabinetId: 'cab-1',
  responsableId,
  comptableId: null,
  assistantId: null,
  statut,
})

const AFFECTATIONS: AffectationMandat[] = [
  affectation('mandat-gestion', 'En gestion'),
  affectation('mandat-prospect', 'Prospect'),
  affectation('mandat-archive', 'Archivé', 'col-2'),
  affectation('mandat-sans-statut', null, 'col-2'),
]

const OCTOBRE = { du: '2026-10-01', au: '2026-10-31' } as const

describe('F1 — tableau des honoraires : tous les mandats gardés, statut du mandat sur chaque ligne, élément sur un mandat « Prospect » signalé', () => {
  const elements = [
    creer({ id: 'el-gestion' }),
    creer({ id: 'el-prospect-1', mandatId: 'mandat-prospect' }),
    creer({ id: 'el-prospect-2', mandatId: 'mandat-prospect', date: '2026-10-20' }),
    creer({ id: 'el-archive', mandatId: 'mandat-archive' }),
    creer({ id: 'el-sans-statut', mandatId: 'mandat-sans-statut' }),
    creer({ id: 'el-inconnu', mandatId: 'mandat-hors-affectations' }),
  ]

  it('message exact de la décision', () => {
    expect(MESSAGE_ELEMENT_SUR_MANDAT_PROSPECT).toBe(
      'Élément sur un mandat Prospect : vérifier que la désignation est reçue, puis passer le mandat En gestion.',
    )
  })

  it('regroupement Mandat : chaque ligne porte le statut de son mandat ; null quand il n’est pas transmis', () => {
    const tableau = tableauDesHonoraires(elements, AFFECTATIONS, { ...OCTOBRE, regroupement: 'Mandat' })
    expect(tableau.lignes.map((l) => [l.cle, l.statutMandat])).toEqual([
      ['mandat-archive', 'Archivé'],
      ['mandat-gestion', 'En gestion'],
      ['mandat-hors-affectations', null],
      ['mandat-prospect', 'Prospect'],
      ['mandat-sans-statut', null],
    ])
  })

  it('un mandat « Archivé » reste dans le tableau, sans signalement', () => {
    const tableau = tableauDesHonoraires(elements, AFFECTATIONS, { ...OCTOBRE, regroupement: 'Mandat' })
    const archive = tableau.lignes.find((l) => l.cle === 'mandat-archive')
    expect(archive?.parQualification.Facturable.nombre).toBe(1)
    expect(archive?.signalements).toEqual([])
    expect(tableau.signalements.some((s) => s.mandatId === 'mandat-archive')).toBe(false)
  })

  it('un élément sur un mandat « Prospect » est signalé « à vérifier », pas refusé : il reste compté', () => {
    const tableau = tableauDesHonoraires(elements, AFFECTATIONS, { ...OCTOBRE, regroupement: 'Mandat' })
    const prospect = tableau.lignes.find((l) => l.cle === 'mandat-prospect')
    expect(prospect?.parQualification.Facturable.nombre).toBe(2)
    expect(prospect?.signalements).toEqual([
      { nature: 'element_sur_mandat_prospect', niveau: 'a_verifier', mandatId: 'mandat-prospect', elementId: 'el-prospect-1', message: MESSAGE_ELEMENT_SUR_MANDAT_PROSPECT },
      { nature: 'element_sur_mandat_prospect', niveau: 'a_verifier', mandatId: 'mandat-prospect', elementId: 'el-prospect-2', message: MESSAGE_ELEMENT_SUR_MANDAT_PROSPECT },
    ])
    expect(tableau.signalements).toEqual(prospect?.signalements)
    expect(tableau.total.parQualification.Facturable.nombre).toBe(6)
  })

  it('regroupement Responsable : pas de statut sur la ligne (plusieurs mandats), le signalement suit l’élément', () => {
    const tableau = tableauDesHonoraires(elements, AFFECTATIONS, { ...OCTOBRE, regroupement: 'Responsable' })
    expect(tableau.lignes.map((l) => [l.cle, l.statutMandat])).toEqual([
      ['col-1', null],
      ['col-2', null],
      [null, null],
    ])
    expect(tableau.lignes[0].signalements.map((s) => s.elementId)).toEqual(['el-prospect-1', 'el-prospect-2'])
    expect(tableau.lignes[1].signalements).toEqual([])
  })

  it('filtre Collaborateur : la portée reste « tous », le mandat Prospect ou Archivé de son portefeuille est gardé', () => {
    const col1 = tableauDesHonoraires(elements, AFFECTATIONS, { ...OCTOBRE, regroupement: 'Mandat', collaborateurId: 'col-1' })
    expect(col1.lignes.map((l) => l.cle)).toEqual(['mandat-gestion', 'mandat-prospect'])
    const col2 = tableauDesHonoraires(elements, AFFECTATIONS, { ...OCTOBRE, regroupement: 'Mandat', collaborateurId: 'col-2' })
    expect(col2.lignes.map((l) => l.cle)).toEqual(['mandat-archive', 'mandat-sans-statut'])
  })

  it('une valeur de statut hors référentiel ne signale rien ici (anomalie lue par statut-mandat.bilanStatutsMandats)', () => {
    const tableau = tableauDesHonoraires([creer({ id: 'el-x', mandatId: 'm-x' })], [affectation('m-x', 'En cours')], { ...OCTOBRE, regroupement: 'Mandat' })
    expect(tableau.lignes[0].statutMandat).toBeNull()
    expect(tableau.signalements).toEqual([])
  })

  it('en-tête et commentaire : la question est fermée par la décision, sans marque rouge', () => {
    const { texte } = enTeteDuModule('honoraires-tableau')
    expect(texte).toMatch(DECISION(1))
    expect(texte).not.toMatch(/le tableau garde-t-il les éléments des mandats Prospect et Archivé \?/)
    expect(texte).toContain(MESSAGE_ELEMENT_SUR_MANDAT_PROSPECT)
    const commentaire = commentaireAvant('honoraires-tableau', 'function filtreDesMandats')
    expect(commentaire).toMatch(DECISION(1))
    expect(commentaire).not.toMatch(/🔴/)
  })
})

describe('F2 — « Contrôle coûts » chiffré au prix de l’élément, dans un cumul à part ; libellé du cumul', () => {
  it('libellé exact : « valeur indicative, non facturée »', () => {
    expect(LIBELLE_CUMUL_CONTROLE_COUTS).toBe('valeur indicative, non facturée')
  })

  it('le calcul ne change pas : cumul à part, au prix de l’élément, jamais ajouté aux facturables', () => {
    const elements = [creer({ id: 'el-fact' }), creer({ id: 'el-cc', qualification: 'Contrôle coûts', prixUnitaireHtDixMilliemes: 2_500_000 })]
    const { total } = tableauDesHonoraires(elements, AFFECTATIONS, { ...OCTOBRE, regroupement: 'Mandat' })
    expect(total.parQualification['Contrôle coûts']).toEqual({ nombre: 1, htCentimes: 25_000, tvaCentimes: 5_000, ttcCentimes: 30_000 })
    expect(total.parQualification.Facturable).toEqual({ nombre: 1, htCentimes: 100_000, tvaCentimes: 20_000, ttcCentimes: 120_000 })
    expect(total.facturablesParCategorie['Rémunération'].htCentimes).toBe(100_000)
    expect(total.facturablesParEtape['A facturer'].nombre).toBe(1)
    expect(total.deductions.brut).toEqual({ htCentimes: 100_000, ttcCentimes: 120_000 })
  })

  it('en-tête : la question est fermée par la décision', () => {
    const { texte } = enTeteDuModule('honoraires-tableau')
    expect(texte).toMatch(DECISION(2))
    expect(texte).not.toMatch(/Le contrôle des coûts doit-il être valorisé/)
    expect(texte).toContain('« valeur indicative, non facturée »')
  })
})

describe('F4 — déductions dans des colonnes à part (brut, déductions par type, net)', () => {
  const elements = [
    creer({ id: 'el-a1', mandatId: 'mandat-ap' }),
    creer({ id: 'el-a2', mandatId: 'mandat-ap', nature: 'Timbre', tarif: 'Gestion - TIMBRE', prixUnitaireHtDixMilliemes: 50_000 }),
    creer({ id: 'el-b1', mandatId: 'mandat-b' }),
  ]
  const affectations = [affectation('mandat-ap', 'En gestion'), affectation('mandat-b', 'En gestion', 'col-2')]
  const parametres = { ...OCTOBRE, regroupement: 'Mandat' } as const
  const tableau = (deductions: readonly FaitsDeductionsMandat[] = []) => tableauDesHonoraires(elements, affectations, parametres, [], { deductions })
  const nonDatees = (mandatId: string) => ({ nature: 'deductions_non_datees', niveau: 'a_verifier', mandatId, elementId: null, message: MESSAGE_DEDUCTIONS_NON_DATEES })

  it('types de déduction : réduction après un mandat ad hoc, sommes de l’assureur ; taux de 25 % (arrêté du 8 octobre 2015, art. 2)', () => {
    expect(TYPES_DEDUCTION_HONORAIRES).toEqual(['mandat_ad_hoc_precedent', 'assureur'])
    expect(TAUX_REDUCTION_MANDAT_AD_HOC_PCT).toBe(25)
    expect(LIBELLES_DEDUCTIONS_HONORAIRES.mandat_ad_hoc_precedent).toMatch(/25 %/)
    expect(LIBELLES_DEDUCTIONS_HONORAIRES.assureur).toMatch(/assureur/)
  })

  it('sans fait enregistré : aucune déduction, net = brut ; les montants bruts sont ceux d’avant (non-régression)', () => {
    const sans = tableau()
    const ligne = sans.lignes[0]
    expect(ligne.deductions).toEqual({
      brut: { htCentimes: 100_000, ttcCentimes: 120_000 },
      parType: { mandat_ad_hoc_precedent: { htCentimes: 0, ttcCentimes: null }, assureur: { htCentimes: 0, ttcCentimes: 0 } },
      totalHtCentimes: 0,
      netHtCentimes: 100_000,
    })
    const avec = tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: 250_000, nbLots: 40 } }])
    for (const champ of ['parQualification', 'facturablesParEtape', 'facturablesParCategorie', 'facturablesParDestinataire'] as const) {
      expect(avec.lignes[0][champ]).toEqual(sans.lignes[0][champ])
      expect(avec.total[champ]).toEqual(sans.total[champ])
    }
    expect(avec.lignes[0].deductions.brut).toEqual(sans.lignes[0].deductions.brut)
  })

  it('mandat ad hoc précédent « oui », montant HT arrêté par ordonnance : 25 % de ce montant, déduits de la rémunération', () => {
    const t = tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: 250_000, nbLots: 40 } }])
    expect(t.lignes[0].deductions.parType.mandat_ad_hoc_precedent).toEqual({ htCentimes: 62_500, ttcCentimes: null })
    expect(t.lignes[0].deductions.totalHtCentimes).toBe(62_500)
    expect(t.lignes[0].deductions.netHtCentimes).toBe(37_500)
    expect(t.lignes[1].deductions.totalHtCentimes).toBe(0)
    expect(t.total.deductions.parType.mandat_ad_hoc_precedent.htCentimes).toBe(62_500)
    expect(t.total.deductions.brut.htCentimes).toBe(200_000)
    expect(t.total.deductions.netHtCentimes).toBe(137_500)
    expect(t.signalements).toEqual([nonDatees('mandat-ap')])
  })

  it('arrondi au centime, demi au-dessus', () => {
    const t = tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: 150_002, nbLots: 12 } }])
    expect(t.lignes[0].deductions.parType.mandat_ad_hoc_precedent.htCentimes).toBe(37_501)
  })

  it('« non », ou « oui » sans montant arrêté : aucune déduction ; le second cas est signalé (le fait n’est pas enregistré)', () => {
    const non = tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: false } }])
    expect(non.lignes[0].deductions.totalHtCentimes).toBe(0)
    expect(non.signalements).toEqual([])
    const sansMontant = tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: null, nbLots: 40 } }])
    expect(sansMontant.lignes[0].deductions.totalHtCentimes).toBe(0)
    expect(sansMontant.lignes[0].signalements).toEqual([
      expect.objectContaining({ nature: 'mandat_ad_hoc_sans_montant_arrete', niveau: 'a_verifier', mandatId: 'mandat-ap', elementId: null }),
    ])
    expect(sansMontant.signalements[0].message).toMatch(/aucune déduction/)
    expect(sansMontant.signalements[0].message).toMatch(/arrêté du 8 octobre 2015, art\. 2/)
  })

  it('500 lots et plus : la réduction est calculée et marquée « à confirmer » (l’art. 2 vise la rémunération de l’art. 1er)', () => {
    const sous = tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: 600_000, nbLots: 499 } }])
    expect(sous.signalements).toEqual([nonDatees('mandat-ap')])
    const auSeuil = tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: 600_000, nbLots: 500 } }])
    expect(auSeuil.lignes[0].deductions.parType.mandat_ad_hoc_precedent.htCentimes).toBe(150_000)
    expect(auSeuil.signalements).toEqual([
      expect.objectContaining({ nature: 'reduction_mandat_ad_hoc_a_confirmer', niveau: 'a_confirmer', mandatId: 'mandat-ap', elementId: null }),
      nonDatees('mandat-ap'),
    ])
    expect(auSeuil.signalements[0].message).toMatch(/à confirmer/)
  })

  it('sommes de l’assureur : déductions déjà calculées par sinistre (soldeHonorairesSinistre), reportées par mandat', () => {
    const sinistre = creerRattachement('Sinistre', 'sin-7')
    const honorairesSinistre = [
      creerElement(saisie({ id: 'el-s', mandatId: 'mandat-ap', dossier: 'Sinistre', fiche: sinistre, nature: 'Prestations', tarif: 'Sinistre - SINISTRE MESURES CONSERVATOIRES' }), 'judiciaire'),
    ]
    const solde = soldeHonorairesSinistre(honorairesSinistre, 'sin-7', [36_000], 'tarif_administrateur_provisoire')
    expect(solde).toMatchObject({ deductionCentimes: 36_000, deductionHtEquivalentCentimes: 30_000 })
    const t = tableau([
      { mandatId: 'mandat-ap', cadreSinistres: 'tarif_administrateur_provisoire', soldesSinistres: [solde, { deductionCentimes: 12_000, deductionHtEquivalentCentimes: 10_000 }] },
    ])
    expect(t.lignes[0].deductions.parType.assureur).toEqual({ htCentimes: 40_000, ttcCentimes: 48_000 })
    expect(t.lignes[0].deductions.netHtCentimes).toBe(60_000)
  })

  it('assureur : sans équivalent HT (plusieurs taux de TVA), le net HT n’est pas calculé plutôt que faussé', () => {
    const t = tableau([
      { mandatId: 'mandat-ap', cadreSinistres: 'tarif_administrateur_provisoire', soldesSinistres: [{ deductionCentimes: 36_000, deductionHtEquivalentCentimes: null }] },
    ])
    expect(t.lignes[0].deductions.parType.assureur).toEqual({ htCentimes: null, ttcCentimes: 36_000 })
    expect(t.lignes[0].deductions.totalHtCentimes).toBeNull()
    expect(t.lignes[0].deductions.netHtCentimes).toBeNull()
    expect(t.total.deductions.netHtCentimes).toBeNull()
  })

  it('regroupement Responsable : les déductions des mandats de la ligne s’additionnent', () => {
    const t = tableauDesHonoraires(elements, [affectation('mandat-ap', 'En gestion'), affectation('mandat-b', 'En gestion')], { ...OCTOBRE, regroupement: 'Responsable' }, [], {
      deductions: [
        { mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: 100_000, nbLots: 40 } },
        { mandatId: 'mandat-b', cadreSinistres: 'tarif_administrateur_provisoire', soldesSinistres: [{ deductionCentimes: 6_000, deductionHtEquivalentCentimes: 5_000 }] },
      ],
    })
    expect(t.lignes).toHaveLength(1)
    expect(t.lignes[0].deductions).toEqual({
      brut: { htCentimes: 200_000, ttcCentimes: 240_000 },
      parType: { mandat_ad_hoc_precedent: { htCentimes: 25_000, ttcCentimes: null }, assureur: { htCentimes: 5_000, ttcCentimes: 6_000 } },
      totalHtCentimes: 30_000,
      netHtCentimes: 170_000,
    })
  })

  it('frais mis à la charge de l’ancien syndic par une ordonnance : signalés, jamais déduits', () => {
    const t = tableau([{ mandatId: 'mandat-ap', fraisImputesAuSyndic: { ordonnance: 'Ordonnance du 03/09/2026', montantCentimes: 80_000 } }])
    expect(t.lignes[0].deductions.totalHtCentimes).toBe(0)
    expect(t.signalements).toEqual([
      expect.objectContaining({ nature: 'frais_imputes_au_syndic', niveau: 'a_signaler', mandatId: 'mandat-ap', elementId: null }),
    ])
    expect(t.signalements[0].message).toMatch(/Ordonnance du 03\/09\/2026/)
    expect(t.signalements[0].message).toMatch(/L\. 1965 art\. 29-1, II, al\. 2/)
    expect(t.signalements[0].message).toMatch(/800,00/)
  })

  it('refus : mandat cité deux fois, montant invalide, « non » avec un montant, nombre de lots invalide, déduction négative', () => {
    const ok = { precedent: true, montantHtArreteCentimes: 100_000, nbLots: 40 } as const
    expect(() => tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: ok }, { mandatId: 'mandat-ap' }])).toThrow(/deux fois/)
    expect(() => tableau([{ mandatId: ' ' }])).toThrow(/mandat/i)
    expect(() => tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { ...ok, montantHtArreteCentimes: -1 } }])).toThrow(/montant/i)
    expect(() => tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { ...ok, montantHtArreteCentimes: 10.5 } }])).toThrow(/montant/i)
    expect(() => tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { ...ok, nbLots: 0 } }])).toThrow(/lots/i)
    expect(() =>
      tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: false, montantHtArreteCentimes: 100_000 } as never }]),
    ).toThrow(/mandat ad hoc/i)
    expect(() =>
      tableau([{ mandatId: 'mandat-ap', cadreSinistres: 'tarif_administrateur_provisoire', soldesSinistres: [{ deductionCentimes: -5, deductionHtEquivalentCentimes: 0 }] }]),
    ).toThrow(/assureur/i)
  })

  it('refus : équivalent HT de la déduction de l’assureur invalide ; frais imputés sans référence d’ordonnance ou au montant invalide', () => {
    expect(() =>
      tableau([{ mandatId: 'mandat-ap', cadreSinistres: 'tarif_administrateur_provisoire', soldesSinistres: [{ deductionCentimes: 5, deductionHtEquivalentCentimes: -1 }] }]),
    ).toThrow(/équivalent HT/i)
    expect(() => tableau([{ mandatId: 'mandat-ap', fraisImputesAuSyndic: { ordonnance: '  ', montantCentimes: 80_000 } }])).toThrow(/référence de l'ordonnance/)
    expect(() => tableau([{ mandatId: 'mandat-ap', fraisImputesAuSyndic: { ordonnance: 'Ordonnance du 03/09/2026', montantCentimes: -1 } }])).toThrow(/frais imputés au syndic/)
  })

  it('frais imputés au syndic sans montant : « montant non précisé », rien n’est déduit', () => {
    const t = tableau([{ mandatId: 'mandat-ap', fraisImputesAuSyndic: { ordonnance: 'Ordonnance du 03/09/2026', montantCentimes: null } }])
    expect(t.lignes[0].deductions.totalHtCentimes).toBe(0)
    expect(t.signalements[0].message).toMatch(/montant non précisé/)
  })

  it('un mandat sans élément dans la période n’a pas de ligne : ses déductions n’apparaissent pas', () => {
    const t = tableau([{ mandatId: 'mandat-absent', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: 100_000, nbLots: 40 } }])
    expect(t.total.deductions.totalHtCentimes).toBe(0)
  })

  it('en-tête : question fermée ; pénalités du contrat type sans objet ; texte relu', () => {
    const { texte } = enTeteDuModule('honoraires-tableau')
    expect(texte).toMatch(DECISION(4))
    expect(texte).not.toMatch(/doivent-elles figurer au tableau \?/)
    expect(texte).toMatch(/pénalités du contrat type \(points 6\.1 et 6\.2\) : sans objet/)
    expect(texte).toMatch(/arrêté du 8 octobre 2015, art\. 2 \(version en vigueur depuis le 01\/01\/2020, relu sur Légifrance le 02\/12\/2026\)/)
  })
})

describe('F4 — déductions non datées : le net d’une période ne se cumule pas avec celui d’une autre (relecture du 02/12/2026)', () => {
  // Mandat ad hoc arrêté à 4 000 € HT : réduction de 25 %, soit 1 000 € HT, qui ne vaut qu'une fois sur toute la mission.
  const elements = [
    creer({ id: 'el-jan', mandatId: 'mandat-ap', date: '2026-01-15', prixUnitaireHtDixMilliemes: 20_000_000 }),
    creer({ id: 'el-fev', mandatId: 'mandat-ap', date: '2026-02-10', prixUnitaireHtDixMilliemes: 15_000_000 }),
  ]
  const affectations = [affectation('mandat-ap', 'En gestion')]
  const adHoc = { precedent: true, montantHtArreteCentimes: 400_000, nbLots: 40 } as const
  const tableau = (periode: { du: string; au: string }, fait: Omit<FaitsDeductionsMandat, 'mandatId'>) =>
    tableauDesHonoraires(elements, affectations, { ...periode, regroupement: 'Mandat' }, [], { deductions: [{ mandatId: 'mandat-ap', ...fait }] })
  const JANVIER = { du: '2026-01-01', au: '2026-01-31' }
  const FEVRIER = { du: '2026-02-01', au: '2026-02-28' }
  const signalement = { nature: 'deductions_non_datees', niveau: 'a_verifier', mandatId: 'mandat-ap', elementId: null, message: MESSAGE_DEDUCTIONS_NON_DATEES }

  it('message exact : la déduction est reportée en entier, le net ne se cumule pas', () => {
    expect(MESSAGE_DEDUCTIONS_NON_DATEES).toBe(
      "Déductions du mandat non datées : elles sont reportées en entier sur ce tableau, dont la période ne couvre pas toute la mission (ou dont la mission n'est pas précisée). " +
        "Ne pas cumuler ce net avec celui d'une autre période : la même déduction y serait comptée de nouveau.",
    )
  })

  it('deux tableaux mensuels reportent chacun la réduction entière (1 000 € déduits deux fois) : chacun est signalé', () => {
    const janvier = tableau(JANVIER, { mandatAdHocPrecedent: adHoc })
    const fevrier = tableau(FEVRIER, { mandatAdHocPrecedent: adHoc })
    expect(janvier.lignes[0].deductions).toMatchObject({ brut: { htCentimes: 200_000 }, totalHtCentimes: 100_000, netHtCentimes: 100_000 })
    expect(fevrier.lignes[0].deductions).toMatchObject({ brut: { htCentimes: 150_000 }, totalHtCentimes: 100_000, netHtCentimes: 50_000 })
    expect(janvier.lignes[0].signalements).toEqual([signalement])
    expect(fevrier.signalements).toEqual([signalement])
  })

  it('mission terminée, toute dans la période du tableau : la déduction n’y est comptée qu’une fois, pas de signalement', () => {
    const mission = { du: '2026-01-05', au: '2026-02-20' }
    const entier = tableau({ du: '2026-01-01', au: '2026-02-28' }, { mandatAdHocPrecedent: adHoc, periodeMission: mission })
    expect(entier.lignes[0].deductions).toMatchObject({ brut: { htCentimes: 350_000 }, totalHtCentimes: 100_000, netHtCentimes: 250_000 })
    expect(entier.signalements).toEqual([])
    const bornesExactes = tableau(mission, { mandatAdHocPrecedent: adHoc, periodeMission: mission })
    expect(bornesExactes.signalements).toEqual([])
  })

  it('mission en cours (sans date de fin), ou période plus courte que la mission : signalé', () => {
    const enCours = tableau({ du: '2026-01-01', au: '2026-02-28' }, { mandatAdHocPrecedent: adHoc, periodeMission: { du: '2026-01-05', au: null } })
    expect(enCours.signalements).toEqual([signalement])
    const mission = { du: '2026-01-05', au: '2026-02-20' }
    expect(tableau(JANVIER, { mandatAdHocPrecedent: adHoc, periodeMission: mission }).signalements).toEqual([signalement])
    expect(tableau({ du: '2026-01-06', au: '2026-02-28' }, { mandatAdHocPrecedent: adHoc, periodeMission: mission }).signalements).toEqual([signalement])
    expect(tableau({ du: '2026-01-01', au: '2026-02-19' }, { mandatAdHocPrecedent: adHoc, periodeMission: mission }).signalements).toEqual([signalement])
  })

  it('sommes de l’assureur : même report en entier, même signalement', () => {
    const t = tableau(JANVIER, { cadreSinistres: 'tarif_administrateur_provisoire', soldesSinistres: [{ deductionCentimes: 12_000, deductionHtEquivalentCentimes: 10_000 }] })
    expect(t.signalements).toEqual([signalement])
  })

  it('aucune déduction chiffrée (aucun fait, « non », montant non arrêté, déduction nulle) : rien à signaler à ce titre', () => {
    expect(tableau(JANVIER, {}).signalements).toEqual([])
    expect(tableau(JANVIER, { mandatAdHocPrecedent: { precedent: false } }).signalements).toEqual([])
    const sansMontant = tableau(JANVIER, { mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: null, nbLots: 40 } })
    expect(sansMontant.signalements.map((s) => s.nature)).toEqual(['mandat_ad_hoc_sans_montant_arrete'])
    const nulle = tableau(JANVIER, { cadreSinistres: 'tarif_administrateur_provisoire', soldesSinistres: [{ deductionCentimes: 0, deductionHtEquivalentCentimes: 0 }] })
    expect(nulle.signalements).toEqual([])
  })

  it('regroupement Responsable : un signalement par mandat qui porte une déduction', () => {
    const t = tableauDesHonoraires(
      [...elements, creer({ id: 'el-b', mandatId: 'mandat-b', date: '2026-01-20' })],
      [affectation('mandat-ap', 'En gestion'), affectation('mandat-b', 'En gestion')],
      { ...JANVIER, regroupement: 'Responsable' },
      [],
      { deductions: [{ mandatId: 'mandat-ap', mandatAdHocPrecedent: adHoc }, { mandatId: 'mandat-b', mandatAdHocPrecedent: { ...adHoc, montantHtArreteCentimes: 200_000 } }] },
    )
    expect(t.lignes[0].signalements.map((s) => [s.nature, s.mandatId])).toEqual([
      ['deductions_non_datees', 'mandat-ap'],
      ['deductions_non_datees', 'mandat-b'],
    ])
  })

  it('refus : période de mission invalide (date non ISO, fin avant le début)', () => {
    expect(() => tableau(JANVIER, { mandatAdHocPrecedent: adHoc, periodeMission: { du: '05/01/2026', au: null } })).toThrow(/mission/i)
    expect(() => tableau(JANVIER, { mandatAdHocPrecedent: adHoc, periodeMission: { du: '2026-01-05', au: '2026-13-01' } })).toThrow(/mission/i)
    expect(() => tableau(JANVIER, { mandatAdHocPrecedent: adHoc, periodeMission: { du: '2026-02-05', au: '2026-01-05' } })).toThrow(/mission/i)
  })

  it('en-tête : le choix de codage dit le signalement ; la question (dater les faits, ou toute la mission) reste à trancher', () => {
    const { texte } = enTeteDuModule('honoraires-tableau')
    expect(texte).toMatch(/signalement « deductions_non_datees »/)
    expect(texte).toMatch(/ne se cumule pas avec celui d'une autre période/)
  })
})

describe('F4 — sommes de l’assureur à 500 lots et plus : déduction présentée au juge, non imposée (J67, R8 ; relecture du 02/12/2026)', () => {
  const elements = [creer({ id: 'el-a1', mandatId: 'mandat-ap' })]
  const affectations = [affectation('mandat-ap', 'En gestion')]
  const solde = { deductionCentimes: 36_000, deductionHtEquivalentCentimes: 30_000 }
  const tableau = (fait: Omit<FaitsDeductionsMandat, 'mandatId'>) =>
    tableauDesHonoraires(elements, affectations, { ...OCTOBRE, regroupement: 'Mandat' }, [], { deductions: [{ mandatId: 'mandat-ap', ...fait }] })

  it('cadre « rémunération fixée par le juge » (500 lots et plus) : la déduction reste calculée, et elle est signalée', () => {
    const t = tableau({ cadreSinistres: 'remuneration_fixee_par_le_juge', soldesSinistres: [solde] })
    expect(t.lignes[0].deductions.parType.assureur).toEqual({ htCentimes: 30_000, ttcCentimes: 36_000 })
    expect(t.lignes[0].deductions.netHtCentimes).toBe(70_000)
    const presentee = t.signalements.filter((s) => s.nature === 'deduction_assureur_presentee_au_juge')
    expect(presentee).toEqual([expect.objectContaining({ niveau: 'a_signaler', mandatId: 'mandat-ap', elementId: null })])
    expect(presentee[0].message).toMatch(/500 lots et plus/)
    expect(presentee[0].message).toMatch(/présentée au juge, sans être imposée/)
    expect(presentee[0].message).toMatch(/arrêté du 8 octobre 2015, art\. 3/)
    expect(t.signalements.map((s) => s.nature)).toEqual(['deduction_assureur_presentee_au_juge', 'deductions_non_datees'])
  })

  it.each(['tarif_administrateur_provisoire', 'remuneration_fixee_par_le_president', 'regime_inconnu', 'contrat_type_syndic'] as const)(
    'cadre « %s » : pas ce signalement',
    (cadreSinistres) => {
      const t = tableau({ cadreSinistres, soldesSinistres: [solde] })
      expect(t.signalements.some((s) => s.nature === 'deduction_assureur_presentee_au_juge')).toBe(false)
    },
  )

  it('déduction nulle à 500 lots et plus : rien à présenter', () => {
    const t = tableau({ cadreSinistres: 'remuneration_fixee_par_le_juge', soldesSinistres: [{ deductionCentimes: 0, deductionHtEquivalentCentimes: 0 }] })
    expect(t.signalements).toEqual([])
  })

  it('refus : des soldes de sinistres sans le cadre dans lequel ils ont été calculés ; cadre inconnu', () => {
    expect(() => tableau({ soldesSinistres: [solde] })).toThrow(/cadre de rémunération des sinistres attendu/i)
    expect(() => tableau({ cadreSinistres: 'autre' as never, soldesSinistres: [solde] })).toThrow(/cadre/i)
    expect(tableau({ soldesSinistres: [] }).signalements).toEqual([])
  })

  it('en-tête : le renvoi à R8 est écrit', () => {
    const { texte } = enTeteDuModule('honoraires-tableau')
    expect(texte).toMatch(/présentée au juge, sans être imposée \(deduction_assureur_presentee_au_juge ; J67, R8\)/)
  })
})
