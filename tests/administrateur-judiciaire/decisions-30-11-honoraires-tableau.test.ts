import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { creerRattachement } from '@/lib/administrateur-judiciaire/domain/fiches-liees'
import { creerElement, type ElementAFacturer, type SaisieElement } from '@/lib/administrateur-judiciaire/domain/honoraires-facturation'
import { soldeHonorairesSinistre } from '@/lib/administrateur-judiciaire/domain/honoraires-sinistre'
import {
  LIBELLES_DEDUCTIONS_HONORAIRES,
  LIBELLE_CUMUL_CONTROLE_COUTS,
  MESSAGE_ELEMENT_SUR_MANDAT_PROSPECT,
  TAUX_REDUCTION_MANDAT_AD_HOC_PCT,
  TYPES_DEDUCTION_HONORAIRES,
  tableauDesHonoraires,
  type FaitsDeductionsMandat,
} from '@/lib/administrateur-judiciaire/domain/honoraires-tableau'
import type { AffectationMandat } from '@/lib/administrateur-judiciaire/domain/suivi-a-faire'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décisions du 30/11/2026 (page des questions produit, section C.1) sur le tableau des honoraires : F1 (tous les mandats
 * gardés, statut du mandat sur chaque ligne, élément sur un mandat « Prospect » signalé), F2 (« Contrôle coûts » chiffré
 * au prix de l'élément, dans un cumul à part) et F4 (déductions dans des colonnes à part). Domaine seul : aucun écran,
 * aucune table. Données fictives.
 */

const DECISION = (n: number): RegExp => new RegExp(String.raw`Décision du 30/11/2026 \(questions produit, F${n}\)`)

/** Commentaire qui précède une déclaration du module (ramené sur une ligne). */
function commentaireAvant(module: string, declaration: string): string {
  const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', `${module}.ts`), 'utf8').replaceAll('\r\n', '\n')
  const fin = source.indexOf(declaration)
  if (fin < 0) throw new Error(`${module} : « ${declaration} » introuvable.`)
  return source.slice(source.lastIndexOf('/**', fin), fin).replaceAll(/\n\s*\*\s+/g, ' ')
}

// ─── C.1 — Tableau des honoraires (F1, F2, F4) ──────────────────────────────────────────────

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
    expect(t.signalements).toEqual([])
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
    expect(sous.signalements).toEqual([])
    const auSeuil = tableau([{ mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: 600_000, nbLots: 500 } }])
    expect(auSeuil.lignes[0].deductions.parType.mandat_ad_hoc_precedent.htCentimes).toBe(150_000)
    expect(auSeuil.signalements).toEqual([
      expect.objectContaining({ nature: 'reduction_mandat_ad_hoc_a_confirmer', niveau: 'a_confirmer', mandatId: 'mandat-ap', elementId: null }),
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
    const t = tableau([{ mandatId: 'mandat-ap', soldesSinistres: [solde, { deductionCentimes: 12_000, deductionHtEquivalentCentimes: 10_000 }] }])
    expect(t.lignes[0].deductions.parType.assureur).toEqual({ htCentimes: 40_000, ttcCentimes: 48_000 })
    expect(t.lignes[0].deductions.netHtCentimes).toBe(60_000)
  })

  it('assureur : sans équivalent HT (plusieurs taux de TVA), le net HT n’est pas calculé plutôt que faussé', () => {
    const t = tableau([{ mandatId: 'mandat-ap', soldesSinistres: [{ deductionCentimes: 36_000, deductionHtEquivalentCentimes: null }] }])
    expect(t.lignes[0].deductions.parType.assureur).toEqual({ htCentimes: null, ttcCentimes: 36_000 })
    expect(t.lignes[0].deductions.totalHtCentimes).toBeNull()
    expect(t.lignes[0].deductions.netHtCentimes).toBeNull()
    expect(t.total.deductions.netHtCentimes).toBeNull()
  })

  it('regroupement Responsable : les déductions des mandats de la ligne s’additionnent', () => {
    const t = tableauDesHonoraires(elements, [affectation('mandat-ap', 'En gestion'), affectation('mandat-b', 'En gestion')], { ...OCTOBRE, regroupement: 'Responsable' }, [], {
      deductions: [
        { mandatId: 'mandat-ap', mandatAdHocPrecedent: { precedent: true, montantHtArreteCentimes: 100_000, nbLots: 40 } },
        { mandatId: 'mandat-b', soldesSinistres: [{ deductionCentimes: 6_000, deductionHtEquivalentCentimes: 5_000 }] },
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
    expect(() => tableau([{ mandatId: 'mandat-ap', soldesSinistres: [{ deductionCentimes: -5, deductionHtEquivalentCentimes: 0 }] }])).toThrow(/assureur/i)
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
