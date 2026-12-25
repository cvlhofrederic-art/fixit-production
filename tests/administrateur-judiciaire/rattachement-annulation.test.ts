import { describe, expect, it } from 'vitest'
import {
  citationsDesTables,
  identifiantsSuivis,
  planifierAnnulation,
  refusAnnulation,
  type CompteRattache,
  type EntreeAnnulation,
  type PositionRattachee,
} from '@/lib/administrateur-judiciaire/domain/annulation-rattachement'
import { suivreEcheances, type EcheanceAppelSuivie } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import { creerCompteCoproprietaire, creerPosition, type Position } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import type { CleRepartition } from '@/lib/administrateur-judiciaire/domain/repartition-appels'

/**
 * Annulation d'un rattachement fait par erreur à l'écran « Lots & copropriétaires » (décision du 22/12/2026, point
 * 1043 · Q26, choix A). N'est annulable qu'un rattachement né de cet écran (marque posée à la création), tant que rien ne
 * s'appuie sur la position ni sur son compte ; dans le doute, refus avec un motif. Le compte n'est retiré que si CE
 * rattachement l'a créé et que plus rien ne l'utilise ; la personne reste toujours. Un essai par référence. Données
 * fictives.
 */

const CREE_LE = '2026-12-19T09:00:00.000Z'
const SUIVI = { createdAt: CREE_LE, updatedAt: CREE_LE }

const position = (id: string, lotId: string, compteId: string, surcharge: Partial<PositionRattachee> = {}): PositionRattachee => ({
  ...creerPosition({
    id,
    identiteId: 'i3',
    lotId,
    compteId,
    qualite: 'Copropriétaire',
    part: { numerateur: 1, denominateur: 1 },
    statut: 'En place',
    dateEntree: '2026-12-01',
    dateSortie: null,
  }),
  ...SUIVI,
  rattachement: { compteCree: true },
  ...surcharge,
})
const compte = (surcharge: Partial<CompteRattache> = {}): CompteRattache => ({
  ...creerCompteCoproprietaire({ id: 'c3', coproprieteId: 'C1', serie: '00003', libelle: 'Personne 3' }),
  ...SUIVI,
  ...surcharge,
})
/** Compte déjà tenu par la personne avant le rattachement, né de la reprise de sa fiche F3, sans solde. */
const compteRepris = (surcharge: Partial<CompteRattache> = {}): CompteRattache =>
  compte({ createdAt: '2026-11-01T09:00:00.000Z', updatedAt: '2026-11-01T09:00:00.000Z', reprise: { coproprietaireId: 'F3', soldeDuCentimes: 0 }, ...surcharge })

const cle = (id: string, lotIds: string[]): CleRepartition => ({
  id,
  coproprieteId: 'C1',
  code: id,
  libelle: `Clé ${id}`,
  lots: lotIds.map((lotId) => ({ lotId, tantiemes: 100 })),
  totalTantiemes: 100 * lotIds.length,
})
const echeance = (exigibilite: string, surcharge: Partial<EcheanceAppelSuivie> = {}, cleId = 'K1'): EcheanceAppelSuivie => ({
  ...suivreEcheances([{ id: `A-${exigibilite}`, coproprieteId: 'C1', cleId, exigibilite, libelle: 'Provisions', montantCentimes: 100_000, nature: 'budget' }])[0],
  ...surcharge,
})
const piece = (compteMouvemente: string) => ({ traitement: { mouvements: [{ compte: '512' }, { compte: compteMouvemente }] } })

/** Personne 3 rattachée au lot 3, compte 00003 créé par ce rattachement ; rien d'autre. */
const entree = (surcharge: Partial<EntreeAnnulation> = {}): EntreeAnnulation => {
  const laPosition = surcharge.position ?? position('p3', 'L3', 'c3')
  return {
    position: laPosition,
    compte: compte(),
    positions: [laPosition],
    cles: [cle('K1', ['L1', 'L2', 'L3']), cle('K2', ['L1', 'L2'])],
    echeances: [],
    pieces: [],
    citations: new Map(),
    ...surcharge,
  }
}
const brut = (texte: string | null) => texte?.replaceAll('\u00A0', ' ') ?? null
const refus = (surcharge: Partial<EntreeAnnulation>) => {
  const motif = refusAnnulation(entree(surcharge))
  // Le plan lève le même refus, mot pour mot.
  if (motif !== null) expect(() => planifierAnnulation(entree(surcharge))).toThrow(motif)
  return brut(motif)
}

describe('ce qui est retiré', () => {
  it('compte créé par ce rattachement, que rien n’utilise : la position et le compte', () => {
    expect(refusAnnulation(entree())).toBeNull()
    expect(planifierAnnulation(entree())).toEqual({ positionId: 'p3', compteId: 'c3' })
  })

  it('compte repris (déjà tenu par la personne) : la position seule, le compte reste', () => {
    const repris = position('p3', 'L3', 'c3', { rattachement: { compteCree: false } })
    expect(planifierAnnulation(entree({ position: repris, compte: compteRepris() }))).toEqual({ positionId: 'p3', compteId: null })
    // Même si plus aucune autre position ne le porte : ce rattachement ne l'a pas créé.
    expect(planifierAnnulation(entree({ position: repris, compte: compteRepris(), positions: [repris] }))).toEqual({ positionId: 'p3', compteId: null })
  })

  it('compte créé par ce rattachement, repris depuis pour un autre lot : la position seule', () => {
    const autre: Position = position('p1', 'L1', 'c3', { rattachement: { compteCree: false } })
    expect(planifierAnnulation(entree({ positions: [position('p3', 'L3', 'c3'), autre] }))).toEqual({ positionId: 'p3', compteId: null })
  })
})

describe('seul un rattachement de cet écran s’annule', () => {
  it.each([
    ['position de la reprise des fiches, de l’import ou d’avant cette marque', undefined],
    ['marque nulle', null],
  ])('%s : refus', (_cas, rattachement) => {
    expect(refus({ position: position('p3', 'L3', 'c3', { rattachement }) })).toBe('Ce copropriétaire ne vient pas d’un rattachement fait à cet écran : il ne se retire pas ici.')
  })

  it('position modifiée depuis : refus', () => {
    expect(refus({ position: position('p3', 'L3', 'c3', { dateSortie: '2026-12-10', updatedAt: '2026-12-20T09:00:00.000Z' }) })).toBe(
      'Ce rattachement a été modifié depuis son enregistrement.',
    )
  })

  it('compte introuvable : refus', () => {
    expect(refus({ compte: null })).toBe('Compte copropriétaire introuvable.')
  })
})

describe('un appel déjà écrit a pu utiliser la position', () => {
  const ECRIT = { statut: 'Appelé' as const, traitementId: 'T1' }

  it('exigible le jour de l’entrée ou après, sur une clé qui contient le lot : refus', () => {
    expect(refus({ echeances: [echeance('2026-12-01', ECRIT)] })).toBe('Un appel déjà écrit, exigible le 01/12/2026, porte sur ce lot.')
    // Le plus récent est nommé.
    expect(refus({ echeances: [echeance('2027-01-01', ECRIT), echeance('2027-04-01', ECRIT)] })).toContain('exigible le 01/04/2027')
  })

  it('écrit puis annulé : refus aussi (la pièce et son écriture contraire restent)', () => {
    expect(refus({ echeances: [echeance('2027-01-01', { statut: 'Annulé', traitementId: 'T1' })] })).toContain('exigible le 01/01/2027')
  })

  it('clé introuvable : refus, faute de savoir', () => {
    expect(refus({ echeances: [echeance('2027-01-01', ECRIT, 'K9')] })).toContain('exigible le 01/01/2027')
  })

  it('exigible avant l’entrée, sur une clé sans le lot, ou jamais écrit : pas de refus', () => {
    const echeances = [
      echeance('2026-11-30', ECRIT),
      echeance('2027-01-01', ECRIT, 'K2'),
      echeance('2027-04-01'),
      // Appelée à 0 € sans écriture, ou annulée avant tout appel : aucun compte touché, comme pour le verrou d'une clé.
      echeance('2027-07-01', { statut: 'Appelé', traitementId: null }),
      echeance('2027-10-01', { statut: 'Annulé', traitementId: null }),
    ]
    expect(refusAnnulation(entree({ echeances }))).toBeNull()
  })
})

describe('le compte porte déjà quelque chose', () => {
  it('écriture du journal des traitements : le compte y est nommé par sa série', () => {
    const attendu = 'Une écriture porte déjà sur le compte 00003.'
    expect(refus({ pieces: [piece('ACAC.45000.00003.0')] })).toBe(attendu)
    // Créances douteuses et sous-compte du 450.
    expect(refus({ pieces: [piece('ACAC.45900.00003.0')] })).toBe(attendu)
    expect(refus({ pieces: [piece('ACAC.450-1.00003.0')] })).toBe(attendu)
    // Autre série, ou même série d'un compte fournisseur : pas de refus.
    expect(refusAnnulation(entree({ pieces: [piece('ACAC.45000.00001.0'), piece('ACAC.40100.00003.0')] }))).toBeNull()
  })

  it('dette reprise de l’ancienne fiche : refus ; avoir aussi ; sans solde : non', () => {
    const repris = position('p3', 'L3', 'c3', { rattachement: { compteCree: false } })
    const avecSolde = (soldeDuCentimes: number) => ({ position: repris, compte: compteRepris({ reprise: { coproprietaireId: 'F3', soldeDuCentimes } }) })
    expect(refus(avecSolde(12_345))).toBe('Le compte 00003 porte un solde repris de l’ancienne fiche.')
    expect(refus(avecSolde(-500))).toBe('Le compte 00003 porte un solde repris de l’ancienne fiche.')
    expect(refusAnnulation(entree(avecSolde(0)))).toBeNull()
  })

  it('compte créé puis modifié (règlement, mandat de prélèvement…) : refus ; sans objet si le compte reste', () => {
    const modifie = compte({ updatedAt: '2026-12-20T09:00:00.000Z' })
    expect(refus({ compte: modifie })).toBe('Le compte 00003 a été modifié depuis ce rattachement.')
    expect(refusAnnulation(entree({ compte: modifie, positions: [position('p3', 'L3', 'c3'), position('p1', 'L1', 'c3')] }))).toBeNull()
  })
})

describe('une ligne d’une autre table cite la position, le compte, l’ancienne fiche ou la personne', () => {
  /** Refus quand `table` contient `ligne`, d'après la lecture de la base. */
  const refusSiCite = (table: string, ligne: unknown, laPosition = position('p3', 'L3', 'c3'), leCompte = compte()) =>
    refus({
      position: laPosition,
      compte: leCompte,
      citations: citationsDesTables([[table, [{ id: 'x', montant: 1, note: null }, ligne]]], 'C1', [identifiantsSuivis(laPosition, leCompte)]),
    })

  it.each([
    ['encaissements', { id: 'E1', coproprieteId: 'C1', compteId: 'c3' }, 'Un encaissement porte déjà sur le compte 00003.'],
    ['documents', { id: 'D1', entiteType: 'position', entiteId: 'p3' }, 'Une autre donnée enregistrée s’appuie déjà sur ce rattachement ou sur le compte 00003.'],
    ['courriers', { id: 'CO1', coproprieteId: 'C1', personneId: 'i3' }, 'Un courrier vise déjà cette personne.'],
    ['courriers', { id: 'CO1', coproprieteId: null, personneId: 'i3' }, 'Un courrier vise déjà cette personne.'],
    ['tableAVenir', { id: 'Z1', lignes: [{ detail: { compte: 'c3' } }] }, 'Une autre donnée enregistrée s’appuie déjà sur ce rattachement ou sur le compte 00003.'],
    ['tableAVenir', { id: 'Z1', parCompte: { c3: 100 } }, 'Une autre donnée enregistrée s’appuie déjà sur ce rattachement ou sur le compte 00003.'],
  ])('%s %j : refus', (table, ligne, attendu) => {
    expect(refusSiCite(table, ligne)).toBe(attendu)
  })

  it('compte repris : la relance et l’écriture bancaire tenues sur l’ancienne fiche', () => {
    const repris = position('p3', 'L3', 'c3', { rattachement: { compteCree: false } })
    expect(refusSiCite('impayes', { id: 'I1', coproprietaireId: 'F3', statut: 'relance1:2026-12-05' }, repris, compteRepris())).toBe('Une relance porte déjà sur le compte 00003.')
    expect(refusSiCite('ecritures', { id: 'EC1', compte: '450-F3' }, repris, compteRepris())).toBe('Une écriture porte déjà sur le compte 00003.')
  })

  it('courrier de la même personne pour un autre syndicat, ou ligne sans lien : pas de refus', () => {
    expect(refusSiCite('courriers', { id: 'CO1', coproprieteId: 'C2', personneId: 'i3' })).toBeNull()
    expect(refusSiCite('encaissements', { id: 'E1', coproprieteId: 'C1', compteId: 'c1', dates: [new Date(0)], vide: undefined })).toBeNull()
  })

  it('un seul passage pour plusieurs rattachements : chaque identifiant garde ses propres tables', () => {
    const [p3, p1] = [position('p3', 'L3', 'c3'), position('p1', 'L1', 'c1', { identiteId: 'i1' })]
    const c1 = compte({ id: 'c1', serie: '00001' })
    const citations = citationsDesTables(
      [
        ['encaissements', [{ id: 'E1', compteId: 'c1' }]],
        ['impayes', [{ id: 'I1', coproprietaireId: 'F9' }]],
      ],
      'C1',
      [identifiantsSuivis(p3, compte()), identifiantsSuivis(p1, c1)],
    )
    expect(refusAnnulation(entree({ position: p3, positions: [p3, p1], citations }))).toBeNull()
    expect(refusAnnulation(entree({ position: p1, compte: c1, positions: [p3, p1], citations }))).toBe('Un encaissement porte déjà sur le compte 00001.')
  })
})
