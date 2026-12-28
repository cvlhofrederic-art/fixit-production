import { describe, expect, it } from 'vitest'
import {
  calculerMajoriteAG,
  membresPourEntier,
  membresSaisisCoherents,
  type TypeMajorite,
  type VoteAssemblee,
} from '@/lib/administrateur-judiciaire/domain/majorites-ag'
import { creerResolution, voterResolution } from '@/lib/administrateur-judiciaire/domain/resolutions-ag'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décision du 02/12/2026 (page « Décisions du 30/11 », point #927 · 2, réponse A) : le calculateur de majorité reçoit,
 * en plus du vote, la case « travaux du f de l'art. 25 », le nombre total de copropriétaires (membres du syndicat) et le
 * nombre de copropriétaires présents, représentés ou ayant voté par correspondance. Avec ces données, il conclut là où
 * la décision F20 (#927) lui faisait énoncer la condition ; sans elles, il garde le comportement de #927.
 *
 * Règles reprises de majorites-ag.ts et resolutions-ag.ts (textes relus sur Légifrance le 02/12/2026), rien d'autre :
 * - L. 1965 art. 25-1, al. 2 : sous le tiers des voix, la nouvelle assemblée à la majorité de l'art. 24 vaut pour les
 *   seuls travaux du f de l'art. 25 ;
 * - L. 1965 art. 26 : majorité des membres du syndicat (en nombre) représentant au moins les deux tiers des voix ;
 * - L. 1965 art. 26-1 : au moins la moitié des membres présents, représentés ou ayant voté par correspondance, et au
 *   moins le tiers des voix de tous les copropriétaires, pour le second vote immédiat à la majorité de l'art. 25.
 */

const vote = (surcharge: Partial<VoteAssemblee> = {}): VoteAssemblee => ({
  voixTotales: 10_000,
  membresTotaux: 40,
  pour: 0,
  contre: 0,
  abstention: 0,
  membresPour: 0,
  ...surcharge,
})

const TEXTE_927_SOUS_LE_TIERS =
  "Moins du tiers des voix : pas de second vote immédiat. Pour les seuls travaux du f de l'art. 25 (économies d'énergie, réduction des émissions de gaz à effet de serre), une nouvelle assemblée, convoquée dans les trois mois sur un projet identique, peut statuer à la majorité de l'art. 24."
// Même typographie que les textes voisins de majorites-ag.ts (textes de la maquette et de #927) : espace ordinaire avant
// « : », pour que la phrase commune aux deux états de la case reste identique.
const TEXTE_TRAVAUX_F =
  "Moins du tiers des voix : pas de second vote immédiat. Travaux du f de l'art. 25 : une nouvelle assemblée, convoquée dans les trois mois sur un projet identique, peut statuer à la majorité de l'art. 24."
const TEXTE_ACQUIS =
  "Au moins la moitié des membres présents, représentés ou ayant voté par correspondance et le tiers des voix de tous les copropriétaires : second vote immédiat à la majorité de l'art. 25, sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1)."
const NON_REUNIES = "Conditions de l'art. 26-1 non réunies."

describe('art. 25-1 — case « travaux du f de l’art. 25 »', () => {
  it('sous le tiers, case cochée : le calculateur conclut, la nouvelle assemblée est ouverte (pas de second vote immédiat)', () => {
    expect(calculerMajoriteAG(vote({ pour: 3_000, contre: 6_000 }), 'art25', { travauxArt25f: true }).passerelle).toEqual({
      article: 'art25-1',
      possible: false,
      detail: TEXTE_TRAVAUX_F,
    })
  })

  it('sous le tiers, case non cochée ou absente : texte de #927 (la condition est énoncée)', () => {
    for (const donnees of [undefined, {}, { travauxArt25f: false }])
      expect(calculerMajoriteAG(vote({ pour: 3_000, contre: 6_000 }), 'art25', donnees).passerelle?.detail).toBe(TEXTE_927_SOUS_LE_TIERS)
  })

  it('case cochée ou non : même première phrase, même typographie que les textes voisins (aucune espace insécable)', () => {
    const v = vote({ pour: 3_000, contre: 6_000 })
    const [coche, nonCoche] = [true, false].map((travauxArt25f) => calculerMajoriteAG(v, 'art25', { travauxArt25f }).passerelle?.detail ?? '')
    const premierePhrase = (texte: string) => texte.slice(0, texte.indexOf('.') + 1)
    expect(premierePhrase(coche)).toBe('Moins du tiers des voix : pas de second vote immédiat.')
    expect(premierePhrase(coche)).toBe(premierePhrase(nonCoche))
    for (const texte of [coche, nonCoche]) expect(texte).not.toMatch(/\u00A0/)
  })

  it('au moins le tiers, ou décision adoptée : la case ne change rien', () => {
    for (const v of [vote({ pour: 3_334, contre: 6_000 }), vote({ pour: 5_001 })])
      expect(calculerMajoriteAG(v, 'art25', { travauxArt25f: true })).toEqual(calculerMajoriteAG(v, 'art25'))
  })

  it('art. 24, art. 26 et unanimité : la case ne change rien', () => {
    for (const majorite of ['art24', 'art26', 'unanimite'] as TypeMajorite[])
      for (const v of [vote({ pour: 3_000, contre: 6_000, membresPour: 5 }), vote({ pour: 7_000, membresPour: 30 })])
        expect(calculerMajoriteAG(v, majorite, { travauxArt25f: true }), majorite).toEqual(calculerMajoriteAG(v, majorite))
  })

  it('même règle que le module des résolutions : nouvelle assemblée annoncée là où il l’ouvre', () => {
    const travaux = creerResolution({ id: 'R1', agId: 'AG', numero: 1, intitule: 'Isolation des façades', majorite: 'art25', travauxArt25f: true })
    for (const pour of [0, 2_000, 3_333, 3_334, 5_000, 5_001, 10_000]) {
      const v = vote({ pour, contre: 10_000 - pour })
      const { passerelle } = calculerMajoriteAG(v, 'art25', { travauxArt25f: true })
      expect(passerelle?.detail === TEXTE_TRAVAUX_F, `pour ${pour}`).toBe(voterResolution(travaux, v).suite?.code === 'nouvelle_ag_trois_mois')
    }
  })
})

describe('art. 26-1 — nombre de membres présents, représentés ou ayant voté par correspondance', () => {
  const passerelle = (v: VoteAssemblee, membresVotants: number | null | undefined) => {
    const { passerelle: p } = calculerMajoriteAG(v, 'art26', { membresVotants })
    if (!p) throw new Error('Passerelle attendue')
    return p
  }

  it('total connu : 12 pour sur 24 votants, second vote acquis ; sur 25 votants, conditions non réunies', () => {
    expect(passerelle(vote({ pour: 4_000, contre: 2_000, membresPour: 12 }), 24)).toEqual({ article: 'art26-1', possible: true, detail: TEXTE_ACQUIS })
    expect(passerelle(vote({ pour: 4_000, contre: 2_000, membresPour: 12 }), 25)).toEqual({ article: 'art26-1', possible: false, detail: NON_REUNIES })
  })

  it('total inconnu (copropriétaires enregistrés seulement) : les votants suffisent pour conclure', () => {
    const v = vote({ pour: 4_000, contre: 4_000, membresTotaux: 3, membresEnregistres: true, membresPour: 2 })
    expect(passerelle(v, 4)).toEqual({ article: 'art26-1', possible: true, detail: TEXTE_ACQUIS })
    // Plus de votants que de copropriétaires enregistrés : la liste est incomplète, le nombre reste valable.
    expect(passerelle(v, 5)).toEqual({ article: 'art26-1', possible: false, detail: NON_REUNIES })
  })

  it('sous le tiers des voix, ou aucun copropriétaire pour : conditions non réunies, quels que soient les votants', () => {
    expect(passerelle(vote({ pour: 3_000, contre: 1_000, membresPour: 21 }), 21)).toEqual({ article: 'art26-1', possible: false, detail: NON_REUNIES })
    expect(passerelle(vote({ pour: 4_000, contre: 1_000, membresPour: 0 }), 1)).toEqual({ article: 'art26-1', possible: false, detail: NON_REUNIES })
  })

  it('nombre absent, ou incohérent (non entier, moins que les copropriétaires pour, plus que le total connu) : comportement de #927', () => {
    const v = vote({ pour: 4_000, contre: 2_000, membresPour: 12 })
    const texte927 = passerelle(v, undefined)
    expect(texte927.detail).toMatch(/\(24 au plus\) : à vérifier sur la feuille de présence\.$/)
    for (const votants of [null, 11, 24.5, 41, Number.NaN, -1]) expect(passerelle(v, votants), String(votants)).toEqual(texte927)
  })

  it('les votants ne changent pas le résultat du premier vote (art. 26 : majorité de tous les membres du syndicat)', () => {
    for (const v of [vote({ pour: 7_000, membresPour: 21 }), vote({ pour: 7_000, membresPour: 20 }), vote({ pour: 6_000, membresPour: 30 })]) {
      const sans = calculerMajoriteAG(v, 'art26')
      const avec = calculerMajoriteAG(v, 'art26', { membresVotants: 30 })
      expect({ adopte: avec.adopte, detail: avec.detail }).toEqual({ adopte: sans.adopte, detail: sans.detail })
    }
  })

  it('même règle que le module des résolutions, pour tout nombre de votants possible : jamais « à vérifier »', () => {
    const resolution = creerResolution({ id: 'R3', agId: 'AG', numero: 3, intitule: 'Vente d’une loge', majorite: 'art26' })
    for (const pour of [0, 2_000, 3_333, 3_334, 4_000, 5_000, 6_666, 6_667, 10_000])
      for (const membresPour of [0, 1, 12, 19, 20, 21, 40])
        for (let votants = Math.max(membresPour, 1); votants <= 40; votants++) {
          const v = vote({ pour, contre: 10_000 - pour, membresPour })
          const { adopte, passerelle: p } = calculerMajoriteAG(v, 'art26', { membresVotants: votants })
          const repere = `pour ${pour}, membres pour ${membresPour}, votants ${votants}`
          const suite = voterResolution(resolution, v, { membresVotants: votants }).suite?.code ?? null
          if (adopte) expect(p, repere).toBeUndefined()
          else {
            expect(p?.possible, repere).toBe(suite === 'second_vote_immediat')
            expect(p?.detail, repere).toBe(p?.possible ? TEXTE_ACQUIS : NON_REUNIES)
          }
        }
  })
})

/**
 * Contrôle juridique de la branche (L. 1965 art. 26, al. 1 : « majorité des membres du syndicat ») : sans le nombre
 * total, l'écran ne connaît que les fiches des copropriétaires enregistrés (membresEnregistres), plus ou moins nombreuses
 * que les membres du syndicat (une fiche ne vaut pas un membre : décision du 08/12/2026). La décision gardait #927 dans
 * ce cas (« Adoptée » compté sur eux) ; la règle la plus prudente est retenue, et soumise au référent métier : « Rejetée »
 * quand c'est sûr, sinon pas de conclusion (aVerifier).
 */
describe('art. 26 sans nombre total (copropriétaires enregistrés seulement) : jamais « Adoptée »', () => {
  const enregistres = (surcharge: Partial<VoteAssemblee>) => vote({ membresEnregistres: true, ...surcharge })

  it('deux tiers des voix et majorité des enregistrés : résultat à vérifier, condition énoncée, sans passerelle', () => {
    const r = calculerMajoriteAG(enregistres({ pour: 7_000, contre: 1_000, membresTotaux: 3, membresPour: 2 }), 'art26')
    expect(r).toMatchObject({
      majorite: 'art26',
      adopte: false,
      aVerifier: true,
      voixExprimees: 8_000,
      detail:
        'Membres pour 2 : majorité en nombre atteinte si le syndicat compte 3 copropriétaires au plus (nombre total à saisir) · voix pour 7\u00a0000 sur 10\u00a0000 : 70.0 % (deux tiers requis).',
    })
    expect(r.passerelle).toBeUndefined()
  })

  it('nombre de copropriétaires enregistrés inconnu (0), ou un seul copropriétaire pour : même règle', () => {
    expect(calculerMajoriteAG(enregistres({ pour: 7_000, membresTotaux: 0, membresPour: 3 }), 'art26')).toMatchObject({
      adopte: false,
      aVerifier: true,
      detail: expect.stringMatching(/^Membres pour 3 : majorité en nombre atteinte si le syndicat compte 5 copropriétaires au plus \(nombre total à saisir\) · /),
    })
    expect(calculerMajoriteAG(enregistres({ pour: 7_000, membresTotaux: 1, membresPour: 1 }), 'art26').detail).toMatch(
      /^Membres pour 1 : majorité en nombre atteinte si le syndicat compte 1 copropriétaire au plus \(nombre total à saisir\) · /,
    )
  })

  it('« Rejetée » reste conclu quand il est sûr : deux tiers des voix manqués, ou aucun copropriétaire pour', () => {
    // Décision du 08/12/2026 (vérification de droit) : une fiche ne vaut pas un membre. Sans la majorité des fiches, avec
    // les deux tiers des voix, le résultat n'est plus « Rejetée » mais « À vérifier » (tests suivants).
    const pourDesDeuxTiers = calculerMajoriteAG(enregistres({ pour: 7_000, membresTotaux: 40, membresPour: 20 }), 'art26')
    expect(pourDesDeuxTiers).toMatchObject({ adopte: false, aVerifier: true })
    // Aucun copropriétaire pour : pas de majorité des membres, quel que soit leur nombre ; « sur 40 » n'est plus affiché
    // (40 fiches ne sont pas 40 membres).
    for (const membresPour of [0, null]) {
      const r = calculerMajoriteAG(enregistres({ pour: 7_000, membresTotaux: 40, membresPour }), 'art26')
      expect(r).toMatchObject({
        adopte: false,
        detail: 'Membres pour 0 (majorité en nombre non atteinte) · voix pour 7\u00a0000 sur 10\u00a0000 : 70.0 % (deux tiers requis).',
        passerelle: { article: 'art26-1', possible: false, detail: NON_REUNIES },
      })
      expect(r.aVerifier, String(membresPour)).toBeUndefined()
    }
    // Deux tiers des voix manqués : rejet sûr, passerelle comme avant ; la majorité des seuls enregistrés n'est pas
    // présentée comme celle des membres du syndicat.
    const r = calculerMajoriteAG(enregistres({ pour: 6_666, contre: 3_334, membresTotaux: 3, membresPour: 3 }), 'art26')
    expect(r).toMatchObject({
      adopte: false,
      detail:
        'Membres pour 3 : majorité en nombre atteinte si le syndicat compte 5 copropriétaires au plus (nombre total à saisir) · voix pour 6\u00a0666 sur 10\u00a0000 : 66.7 % (deux tiers requis).',
      passerelle: { article: 'art26-1' },
    })
    expect(r.aVerifier).toBeUndefined()
  })

  /**
   * Décision du 08/12/2026 (vérification de droit, Q9 et Q10) : une fiche ne vaut pas un membre. La liste compte une
   * fiche par personne et par lot, sans regroupement : une personne à plusieurs lots, ou les membres d'une indivision,
   * ont plusieurs fiches. Sans le total, « Rejetée » n'est sûr que sous les deux tiers des voix ; dès les deux tiers,
   * « À vérifier », que les copropriétaires pour aient ou non la majorité des fiches.
   */
  it('10 fiches, 4 pour, deux tiers des voix, sans total : à vérifier, sans passerelle ni « sur 10 »', () => {
    const r = calculerMajoriteAG(enregistres({ pour: 7_000, contre: 1_000, membresTotaux: 10, membresPour: 4 }), 'art26')
    expect(r).toMatchObject({
      majorite: 'art26',
      adopte: false,
      aVerifier: true,
      detail:
        'Membres pour 4 : majorité en nombre atteinte si le syndicat compte 7 copropriétaires au plus (nombre total à saisir) · voix pour 7\u00a0000 sur 10\u00a0000 : 70.0 % (deux tiers requis).',
    })
    // Aucune passerelle de l'art. 26-1 affirmée : elle suppose un rejet établi.
    expect(r.passerelle).toBeUndefined()
    expect(r.detail).not.toMatch(/sur 10 /)
    // Les 10 fiches sont celles de 6 membres (une personne à plusieurs lots, une indivision) : 4 pour sur 6, adoptée.
    expect(calculerMajoriteAG(vote({ pour: 7_000, contre: 1_000, membresTotaux: 6, membresPour: 4 }), 'art26').adopte).toBe(true)
  })

  it('sans total, sous les deux tiers des voix : « Rejetée », passerelle de l’art. 26-1 gardée', () => {
    const r = calculerMajoriteAG(enregistres({ pour: 4_000, contre: 2_000, membresTotaux: 10, membresPour: 4 }), 'art26')
    expect(r).toMatchObject({
      adopte: false,
      detail:
        'Membres pour 4 : majorité en nombre atteinte si le syndicat compte 7 copropriétaires au plus (nombre total à saisir) · voix pour 4\u00a0000 sur 10\u00a0000 : 40.0 % (deux tiers requis).',
      passerelle: {
        article: 'art26-1',
        possible: false,
        detail:
          "Tiers des voix de tous les copropriétaires atteint. Second vote immédiat à la majorité de l'art. 25, sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1), si le nombre de copropriétaires pour (4) atteint la moitié des membres présents, représentés ou ayant voté par correspondance (8 au plus) : à vérifier sur la feuille de présence.",
      },
    })
    expect(r.aVerifier).toBeUndefined()
    // Sous le tiers des voix : conditions de l'art. 26-1 non réunies.
    expect(calculerMajoriteAG(enregistres({ pour: 3_000, contre: 2_000, membresTotaux: 10, membresPour: 4 }), 'art26').passerelle).toEqual({
      article: 'art26-1',
      possible: false,
      detail: NON_REUNIES,
    })
  })

  it('présents saisis, sans total : « À vérifier » dès les deux tiers, sans passerelle ; sous les deux tiers, l’art. 26-1 conclut', () => {
    // Deux tiers des voix : ni passerelle acquise (6 ou 8 présents), ni « non réunies » (20 présents). L'art. 26-1
    // suppose le rejet, qui n'est pas établi sans le total.
    const deuxTiers = enregistres({ pour: 7_000, contre: 1_000, membresTotaux: 10, membresPour: 4 })
    for (const membresVotants of [6, 8, 20]) {
      const r = calculerMajoriteAG(deuxTiers, 'art26', { membresVotants })
      expect(r, `${membresVotants} présents`).toMatchObject({ adopte: false, aVerifier: true })
      expect(r.passerelle, `${membresVotants} présents`).toBeUndefined()
    }
    // Sous les deux tiers des voix : rejet sûr, et les présents saisis font conclure l'art. 26-1, comme avant.
    const sousLesDeuxTiers = enregistres({ pour: 4_000, contre: 2_000, membresTotaux: 10, membresPour: 4 })
    expect(calculerMajoriteAG(sousLesDeuxTiers, 'art26', { membresVotants: 6 }).passerelle).toEqual({
      article: 'art26-1',
      possible: true,
      detail: TEXTE_ACQUIS,
    })
    expect(calculerMajoriteAG(sousLesDeuxTiers, 'art26', { membresVotants: 20 }).passerelle).toEqual({
      article: 'art26-1',
      possible: false,
      detail: NON_REUNIES,
    })
  })

  it('sans total, quelle que soit la liste des fiches : « Rejetée » sous les deux tiers, « À vérifier » dès les deux tiers, jamais « Adoptée »', () => {
    for (const membresTotaux of [0, 1, 3, 10, 40])
      for (const membresPour of [0, 1, 4, 5, 6, 20, 40])
        for (const pour of [0, 3_333, 3_334, 6_666, 6_667, 10_000]) {
          const r = calculerMajoriteAG(enregistres({ pour, contre: 10_000 - pour, membresTotaux, membresPour }), 'art26')
          const repere = `fiches ${membresTotaux}, membres pour ${membresPour}, pour ${pour}`
          const aVerifier = membresPour > 0 && pour >= 6_667
          expect(r.adopte, repere).toBe(false)
          expect(r.aVerifier ?? false, repere).toBe(aVerifier)
          expect(r.passerelle === undefined, repere).toBe(aVerifier)
          // Le nombre de fiches n'est jamais présenté comme un nombre de membres.
          expect(r.detail, repere).not.toMatch(/^Membres pour \S+ sur /)
        }
  })

  it('total saisi : deux tiers des voix tout juste atteints, adoptée si la majorité en nombre est atteinte', () => {
    // 6 000 voix sur 9 000 : exactement les deux tiers (« au moins » les deux tiers : l'égalité suffit).
    const r = calculerMajoriteAG(vote({ voixTotales: 9_000, pour: 6_000, contre: 3_000, membresTotaux: 10, membresPour: 6 }), 'art26')
    expect(r).toMatchObject({
      adopte: true,
      detail: 'Membres pour 6 sur 10 (majorité en nombre atteinte) · voix pour 6\u00a0000 sur 9\u00a0000 : 66.7 % (deux tiers requis).',
    })
    expect(r.aVerifier).toBeUndefined()
    expect(calculerMajoriteAG(vote({ voixTotales: 9_000, pour: 5_999, contre: 3_001, membresTotaux: 10, membresPour: 6 }), 'art26').adopte).toBe(false)
  })

  it('total saisi : la moitié pile des membres n’est pas la majorité en nombre (non adoptée)', () => {
    const r = calculerMajoriteAG(vote({ voixTotales: 9_000, pour: 9_000, membresTotaux: 10, membresPour: 5 }), 'art26')
    expect(r).toMatchObject({
      adopte: false,
      detail: 'Membres pour 5 sur 10 (majorité en nombre non atteinte) · voix pour 9\u00a0000 sur 9\u00a0000 : 100.0 % (deux tiers requis).',
    })
    expect(r.aVerifier).toBeUndefined()
    expect(calculerMajoriteAG(vote({ voixTotales: 9_000, pour: 9_000, membresTotaux: 10, membresPour: 6 }), 'art26').adopte).toBe(true)
  })

  it('nombre total connu : le calculateur conclut, jamais « à vérifier » (module des résolutions inchangé)', () => {
    for (const pour of [0, 3_334, 6_666, 6_667, 10_000])
      for (const membresPour of [0, 1, 20, 21, 40]) {
        const r = calculerMajoriteAG(vote({ pour, contre: 10_000 - pour, membresPour }), 'art26')
        expect(r.aVerifier, `pour ${pour}, membres pour ${membresPour}`).toBeUndefined()
        expect(r.adopte, `pour ${pour}, membres pour ${membresPour}`).toBe(membresPour > 20 && pour >= 6_667)
      }
  })

  it('hors de l’art. 26 : rien ne change', () => {
    for (const majorite of ['art24', 'art25', 'unanimite'] as TypeMajorite[]) {
      const v = vote({ pour: 7_000, contre: 1_000, membresTotaux: 3, membresPour: 2 })
      expect(calculerMajoriteAG({ ...v, membresEnregistres: true }, majorite), majorite).toEqual(calculerMajoriteAG(v, majorite))
    }
  })
})

describe('nombres de copropriétaires saisis : cohérence', () => {
  it('rien de saisi pour le total et les présents : cohérent si le nombre de copropriétaires pour est entier', () => {
    for (const membresPour of [0, 1, 12])
      expect(membresSaisisCoherents({ membresPour, membresSyndicat: null, membresVotants: null }), `${membresPour}`).toBe(true)
  })

  // Réponses du référent métier du 14/12/2026 (#987 · d3 A) : nombre entier exigé, même sans total ; avant, sans total ni
  // présents, le nombre de copropriétaires pour n'était pas contrôlé (12,5 était « cohérent »).
  it('copropriétaires pour non entier ou négatif : incohérent, même sans total ni présents (#987 · d3 A)', () => {
    for (const membresPour of [0.3, 1.5, 12.5, -1, Number.NaN])
      expect(membresSaisisCoherents({ membresPour, membresSyndicat: null, membresVotants: null }), `${membresPour}`).toBe(false)
  })

  it('membresPourEntier : entier positif ou nul (#987 · d3 A)', () => {
    for (const membresPour of [0, 1, 12]) expect(membresPourEntier(membresPour), `${membresPour}`).toBe(true)
    for (const membresPour of [0.3, 1.5, 12.5, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(membresPourEntier(membresPour), `${membresPour}`).toBe(false)
  })

  it('cohérents : entiers, copropriétaires pour ≤ présents, représentés ou votants par correspondance ≤ total', () => {
    for (const [membresPour, membresSyndicat, membresVotants] of [
      [12, 40, 24],
      [12, 40, null],
      [12, null, 24],
      [12, 12, 12],
      [0, 1, 0],
      [0, 40, null],
    ] as const)
      expect(membresSaisisCoherents({ membresPour, membresSyndicat, membresVotants }), `${membresPour} / ${membresSyndicat} / ${membresVotants}`).toBe(true)
  })

  it('incohérents : un nombre non entier ou négatif, plus de pour que de votants ou que le total, plus de votants que le total', () => {
    for (const [membresPour, membresSyndicat, membresVotants] of [
      [12, 40, 41],
      [12, 10, null],
      [12, null, 10],
      [12, 40, 10],
      [12, 40.5, null],
      [12, null, 24.5],
      [12.5, 40, null],
      [12, -1, null],
      [-1, null, 3],
      [12, Number.NaN, null],
      [12, null, Number.NaN],
    ] as const)
      expect(membresSaisisCoherents({ membresPour, membresSyndicat, membresVotants }), `${membresPour} / ${membresSyndicat} / ${membresVotants}`).toBe(false)
  })

  it('incohérent : un total de 0 copropriétaire (un syndicat compte des membres)', () => {
    for (const membresVotants of [0, null])
      expect(membresSaisisCoherents({ membresPour: 0, membresSyndicat: 0, membresVotants }), `0 / 0 / ${membresVotants}`).toBe(false)
  })
})

describe('en-tête de majorites-ag.ts', () => {
  const { texte } = enTeteDuModule('majorites-ag')

  it('porte la décision du 02/12/2026 (#927 · 2, réponse A) et ce que le calculateur fait sans les données', () => {
    expect(texte).toMatch(/Décision du 02\/12\/2026 \(page « Décisions du 30\/11 », point #927 · 2, réponse A\)/)
    expect(texte).toMatch(/travaux du f de l'art\. 25/)
    expect(texte).toMatch(/présents, représentés ou ayant voté par correspondance/)
    expect(texte).toMatch(/sans elles, comportement de la décision F20/)
    // La limite de F20 ne vaut plus que sans les données.
    expect(texte).not.toMatch(/Limite : le calculateur ne reçoit ni la nature de la décision/)
  })

  it('porte les corrections du contrôle juridique : art. 26 sans nombre total, rappel du D. 1967 art. 19-1', () => {
    expect(texte).toMatch(/L\. 1965 art\. 26, al\. 1/)
    expect(texte).toMatch(/aVerifier/)
    expect(texte).toMatch(/sans nouveau second vote de l'art\. 25-1/)
    // Le défaut « Adoptée peut être faux » de #927 n'est plus décrit comme présent.
    expect(texte).not.toMatch(/« Adoptée » peut être faux ;/)
  })

  it('porte la décision du 08/12/2026 (vérification de droit) : une fiche ne vaut pas un membre', () => {
    expect(texte).toMatch(/Décision du 08\/12\/2026 \(vérification de droit\)/)
    expect(texte).toMatch(/une fiche ne vaut pas un membre/i)
    expect(texte).toMatch(/sans le total, deux tiers des voix atteints : « À vérifier »/i)
    // Faux dès qu'une personne a plusieurs fiches (plusieurs lots, indivision).
    expect(texte).not.toMatch(/compte au moins les copropriétaires enregistrés/)
    expect(texte).not.toMatch(/sans leur majorité, la majorité en nombre reste « non atteinte »/)
    // La liste n'est pas seulement « incomplète » : le syndicat peut compter plus ou moins de membres que de fiches.
    expect(texte).not.toMatch(/liste peut-être incomplète/)
    expect(texte).toMatch(/plus ou moins de membres que de fiches/)
  })
})
