import { describe, expect, it } from 'vitest'
import { calculerMajoriteAG, type VoteAssemblee } from '@/lib/administrateur-judiciaire/domain/majorites-ag'
import { creerResolution, voterResolution } from '@/lib/administrateur-judiciaire/domain/resolutions-ag'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décision du 30/11/2026 (questions produit, F20) : le calculateur de majorités affiché à l'écran suit la règle du
 * module des résolutions (resolutions-ag.ts). Textes relus sur Légifrance le 02/12/2026 :
 * - L. 1965 art. 25-1 (loi n° 2024-322, en vigueur depuis le 11/04/2024) : al. 1, au moins le tiers des voix de tous les
 *   copropriétaires, second vote immédiat à la majorité de l'art. 24 ; al. 2, sous le tiers, une nouvelle assemblée
 *   convoquée dans les trois mois sur un projet identique statue à la majorité de l'art. 24 pour les SEULS travaux du f
 *   de l'art. 25 (économies d'énergie, réduction des émissions de gaz à effet de serre).
 * - L. 1965 art. 26-1 (ordonnance n° 2019-1101, en vigueur depuis le 01/06/2020) : la moitié se compte sur les membres
 *   présents, représentés ou ayant voté par correspondance ; le tiers, sur les voix de tous les copropriétaires.
 * Le calculateur ne connaît ni la nature de la décision ni le nombre de membres présents, représentés ou ayant voté par
 * correspondance : il énonce la condition quand il ne peut pas conclure.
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

const passerelle = (v: VoteAssemblee, majorite: 'art25' | 'art26') => {
  const { passerelle: p } = calculerMajoriteAG(v, majorite)
  if (!p) throw new Error('Passerelle attendue')
  return p
}

describe('art. 25-1 — passerelle de l’art. 25', () => {
  it('au moins le tiers des voix : second vote immédiat à la majorité de l’art. 24 (texte inchangé)', () => {
    expect(passerelle(vote({ pour: 3_334, contre: 1_000 }), 'art25')).toEqual({
      article: 'art25-1',
      possible: true,
      detail: "Au moins le tiers des voix : second vote immédiat à la majorité de l'art. 24.",
    })
  })

  it('sous le tiers : aucun second vote, et la nouvelle assemblée n’est annoncée que pour les travaux du f de l’art. 25', () => {
    const p = passerelle(vote({ pour: 3_333, contre: 6_000 }), 'art25')
    expect(p).toEqual({
      article: 'art25-1',
      possible: false,
      detail:
        "Moins du tiers des voix : pas de second vote immédiat. Pour les seuls travaux du f de l'art. 25 (économies d'énergie, réduction des émissions de gaz à effet de serre), une nouvelle assemblée, convoquée dans les trois mois sur un projet identique, peut statuer à la majorité de l'art. 24.",
    })
    // L'ancien texte de la maquette annonçait la nouvelle assemblée pour toute décision.
    expect(p.detail).not.toMatch(/^Moins du tiers des voix : nouvelle assemblée/)
  })

  it('décision adoptée : pas de passerelle', () => {
    expect(calculerMajoriteAG(vote({ pour: 5_001 }), 'art25').passerelle).toBeUndefined()
  })
})

describe('art. 26-1 — passerelle de l’art. 26', () => {
  it('moitié de tous les copropriétaires et tiers des voix : la moitié des membres présents, représentés ou votant par correspondance est acquise', () => {
    // 20 pour sur 40 copropriétaires : au moins la moitié de ceux qui ont pris part au vote, quel que soit leur nombre.
    expect(passerelle(vote({ pour: 4_000, contre: 4_000, membresPour: 20 }), 'art26')).toEqual({
      article: 'art26-1',
      possible: true,
      detail:
        "Au moins la moitié des membres présents, représentés ou ayant voté par correspondance et le tiers des voix de tous les copropriétaires : second vote immédiat à la majorité de l'art. 25, sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1).",
    })
  })

  it('tiers des voix atteint, moitié de tous les copropriétaires non atteinte : la condition est énoncée, rien n’est affirmé', () => {
    // 12 pour sur 40 : la moitié est atteinte si 24 membres au plus ont pris part au vote ; le calculateur l'ignore.
    const p = passerelle(vote({ pour: 4_000, contre: 2_000, membresPour: 12 }), 'art26')
    expect(p).toEqual({
      article: 'art26-1',
      possible: false,
      detail:
        "Tiers des voix de tous les copropriétaires atteint. Second vote immédiat à la majorité de l'art. 25, sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1), si le nombre de copropriétaires pour (12) atteint la moitié des membres présents, représentés ou ayant voté par correspondance (24 au plus) : à vérifier sur la feuille de présence.",
    })
    expect(p.detail).not.toMatch(/non réunies/)
  })

  it('copropriétaires enregistrés seulement (liste peut-être incomplète) : jamais « acquis », la condition est énoncée', () => {
    // 2 pour sur 3 enregistrés, dans un syndicat qui peut en compter plus : avec 20 votants, la moitié n'est pas atteinte.
    expect(passerelle(vote({ pour: 4_000, contre: 4_000, membresTotaux: 3, membresPour: 2, membresEnregistres: true }), 'art26')).toEqual({
      article: 'art26-1',
      possible: false,
      detail:
        "Tiers des voix de tous les copropriétaires atteint. Second vote immédiat à la majorité de l'art. 25, sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1), si le nombre de copropriétaires pour (2) atteint la moitié des membres présents, représentés ou ayant voté par correspondance (4 au plus) : à vérifier sur la feuille de présence.",
    })
    for (const membresPour of [1, 20, 40])
      for (const pour of [3_334, 5_000, 6_666])
        expect(passerelle(vote({ pour, membresPour, membresEnregistres: true }), 'art26'), `${membresPour} / ${pour}`).toMatchObject({
          possible: false,
          detail: expect.stringMatching(/à vérifier sur la feuille de présence\.$/),
        })
    // Le reste ne change pas : sous le tiers des voix, ou sans copropriétaire pour, conditions non réunies.
    for (const v of [vote({ pour: 3_000, membresPour: 21, membresEnregistres: true }), vote({ pour: 4_000, membresPour: 0, membresEnregistres: true })])
      expect(passerelle(v, 'art26').detail).toBe("Conditions de l'art. 26-1 non réunies.")
  })

  it('nombre de copropriétaires inconnu (0) : jamais « acquis », la condition est énoncée', () => {
    expect(passerelle(vote({ voixTotales: 900, membresTotaux: 0, pour: 300, abstention: 600, membresPour: 3 }), 'art26')).toMatchObject({
      possible: false,
      detail: expect.stringMatching(/si le nombre de copropriétaires pour \(3\) atteint la moitié .*\(6 au plus\) : à vérifier/),
    })
  })

  it('sous le tiers des voix, ou aucun copropriétaire pour : conditions non réunies', () => {
    const nonReunies = { article: 'art26-1', possible: false, detail: "Conditions de l'art. 26-1 non réunies." }
    expect(passerelle(vote({ pour: 3_000, contre: 1_000, membresPour: 21 }), 'art26')).toEqual(nonReunies)
    expect(passerelle(vote({ pour: 4_000, contre: 1_000, membresPour: 0 }), 'art26')).toEqual(nonReunies)
    expect(passerelle(vote({ voixTotales: 0, membresTotaux: 0, membresPour: null }), 'art26')).toEqual(nonReunies)
  })

  it('décision adoptée : pas de passerelle', () => {
    expect(calculerMajoriteAG(vote({ pour: 6_700, membresPour: 21 }), 'art26').passerelle).toBeUndefined()
  })

  it('D. 1967 art. 19-1 : le second vote de l’art. 26-1 ne rouvre pas l’art. 25-1, le texte le dit (contrôle juridique de la branche)', () => {
    // Sans ce rappel, le second vote calculé en « Majorité absolue · art. 25 » afficherait, au-dessus du tiers, un second
    // vote de l'art. 25-1 que l'art. 19-1 exclut pour une décision de l'art. 26.
    const rappel = /[Ss]econd vote immédiat à la majorité de l'art\. 25, sans nouveau second vote de l'art\. 25-1 \(D\. 1967 art\. 19-1\)/
    for (const v of [vote({ pour: 4_000, contre: 4_000, membresPour: 20 }), vote({ pour: 4_000, contre: 2_000, membresPour: 12 })])
      expect(passerelle(v, 'art26').detail).toMatch(rappel)
    // Conditions non réunies : pas de second vote, rien à rappeler.
    expect(passerelle(vote({ pour: 3_000, contre: 1_000, membresPour: 21 }), 'art26').detail).toBe("Conditions de l'art. 26-1 non réunies.")
  })
})

describe('même règle que le module des résolutions (resolutions-ag.ts)', () => {
  const voix = [0, 2_000, 3_333, 3_334, 4_000, 5_000, 5_001, 6_666, 6_667, 10_000]
  const membres = [0, 1, 12, 19, 20, 21, 40]

  it('art. 25 : second vote immédiat pour les mêmes votes ; sous le tiers, nouvelle assemblée pour les seuls travaux du f', () => {
    const ordinaire = creerResolution({ id: 'R1', agId: 'AG', numero: 1, intitule: 'Désignation du syndic', majorite: 'art25' })
    const travaux = creerResolution({ ...ordinaire, id: 'R2', numero: 2, intitule: 'Isolation des façades', travauxArt25f: true })
    for (const pour of voix) {
      const v = vote({ pour, contre: 10_000 - pour })
      const { adopte, passerelle: p } = calculerMajoriteAG(v, 'art25')
      const suite = voterResolution(ordinaire, v).suite
      expect(p?.possible ?? false, `pour ${pour}`).toBe(suite?.code === 'second_vote_immediat')
      if (!adopte && !p?.possible) {
        expect(suite, `pour ${pour}`).toBeNull()
        expect(voterResolution(travaux, v).suite?.code, `pour ${pour}`).toBe('nouvelle_ag_trois_mois')
        expect(p?.detail).toMatch(/Pour les seuls travaux du f de l'art\. 25/)
      }
    }
  })

  it('art. 26 : « acquis » pour tout nombre de votants ; condition énoncée là où le module des résolutions exige ce nombre', () => {
    const resolution = creerResolution({ id: 'R3', agId: 'AG', numero: 3, intitule: 'Vente d’une loge', majorite: 'art26' })
    for (const pour of voix)
      for (const membresPour of membres) {
        const v = vote({ pour, contre: 10_000 - pour, membresPour })
        const { adopte, passerelle: p } = calculerMajoriteAG(v, 'art26')
        const repere = `pour ${pour}, membres pour ${membresPour}`
        if (adopte) {
          expect(p, repere).toBeUndefined()
          continue
        }
        // Nombres de votants à essayer : au moins un votant, jamais moins que les copropriétaires pour.
        const suites = [Math.max(membresPour, 1), 2 * membresPour, 2 * membresPour + 1, 40]
          .filter((votants) => votants >= Math.max(membresPour, 1) && votants <= 40)
          .map((votants) => voterResolution(resolution, v, { membresVotants: votants }).suite?.code ?? null)
        if (p?.possible) expect(new Set(suites), repere).toEqual(new Set(['second_vote_immediat']))
        else if (p?.detail === "Conditions de l'art. 26-1 non réunies.") expect(new Set(suites), repere).toEqual(new Set([null]))
        else {
          // Le résultat dépend du nombre de votants : sans lui, le module des résolutions refuse de conclure.
          expect(p?.detail, repere).toMatch(/à vérifier sur la feuille de présence/)
          expect(() => voterResolution(resolution, v), repere).toThrow(/nombre de membres présents, représentés ou ayant voté par correspondance requis/)
          expect(new Set(suites), repere).toEqual(new Set(['second_vote_immediat', null]))
        }
      }
  })
})

describe('en-tête de majorites-ag.ts', () => {
  const { texte } = enTeteDuModule('majorites-ag')

  it('porte la décision et ne dit plus que les textes des deux passerelles sont ceux de la maquette', () => {
    expect(texte).toMatch(/Décision du 30\/11\/2026 \(questions produit, F20\)/)
    expect(texte).toMatch(/resolutions-ag\.ts/)
    expect(texte).toMatch(/sauf ceux des passerelles des art\. 25-1 et 26-1/)
    expect(texte).toMatch(/relus sur Légifrance le 02\/12\/2026/)
    expect(texte).toMatch(/copropriétaires enregistrés/)
  })
})
