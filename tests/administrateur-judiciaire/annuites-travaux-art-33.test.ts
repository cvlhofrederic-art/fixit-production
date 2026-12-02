import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  FONDEMENT_ANNUITES_ART_33,
  NOMBRE_ANNUITES_ART_33,
  annuitesArt33,
  creerPaiementParAnnuites,
  exigibiliteDesAnnuites,
  postesDesAnnuites,
  type SaisiePaiementParAnnuites,
} from '@/lib/administrateur-judiciaire/domain/annuites-travaux-art-33'
import { postesHorsInscriptionHypotheque } from '@/lib/administrateur-judiciaire/domain/contentieux-voies-execution'
import { ORIGINES_ECHEANCIER } from '@/lib/administrateur-judiciaire/domain/decompte-contentieux'

/**
 * Décision du 30/11/2026 (questions produit, F45) : le paiement par annuités de L. 1965 art. 33 n'est pas une origine
 * d'échéancier ; il se traite comme des dates d'exigibilité des postes de travaux, une par annuité (annuités égales au
 * dixième ; tout le reste devient exigible à la première mutation entre vifs du lot ; rien pour des travaux imposés par
 * la loi ou un règlement). Une annuité pas encore échue n'est pas due ; échue et impayée, c'est un impayé ordinaire.
 * Données fictives.
 */

const saisie = (surcharge: Partial<SaisiePaiementParAnnuites> = {}): SaisiePaiementParAnnuites => ({
  partCentimes: 1_200_000,
  premiereAnnuiteLe: '2026-07-01',
  accordDonne: false,
  travauxImposes: false,
  ...surcharge,
})

describe('art. 33 — paiement par annuités : création', () => {
  it('dix annuités, fondement L. 1965 art. 33', () => {
    expect(NOMBRE_ANNUITES_ART_33).toBe(10)
    expect(FONDEMENT_ANNUITES_ART_33).toBe('L. 1965 art. 33')
  })

  it('crée le paiement par annuités d’un copropriétaire qui n’a pas donné son accord ; dates facultatives absentes → null', () => {
    expect(creerPaiementParAnnuites(saisie())).toEqual({
      partCentimes: 1_200_000,
      premiereAnnuiteLe: '2026-07-01',
      accordDonne: false,
      travauxImposes: false,
      optionNotifieeLe: null,
      mutationLe: null,
    })
    expect(creerPaiementParAnnuites(saisie({ optionNotifieeLe: '2026-05-12', mutationLe: '2029-03-15' }))).toMatchObject({
      optionNotifieeLe: '2026-05-12',
      mutationLe: '2029-03-15',
    })
  })

  it('refuse les travaux imposés par la loi ou un règlement : l’art. 33 ne s’y applique pas (al. 3)', () => {
    expect(() => creerPaiementParAnnuites(saisie({ travauxImposes: true }))).toThrow(/obligations légales ou réglementaires.*art\. 33, al\. 3/)
  })

  it('refuse le copropriétaire qui a donné son accord à la décision (al. 1)', () => {
    expect(() => creerPaiementParAnnuites(saisie({ accordDonne: true }))).toThrow(/n'ont pas donné leur accord.*art\. 33, al\. 1/)
  })

  it('refuse une part qui n’est pas un entier de centimes, ou trop faible pour dix annuités d’au moins un centime ; refuse une date non ISO', () => {
    expect(() => creerPaiementParAnnuites(saisie({ partCentimes: 12.5 }))).toThrow(/centimes entiers/)
    expect(() => creerPaiementParAnnuites(saisie({ partCentimes: 0 }))).toThrow(/centimes entiers/)
    expect(() => creerPaiementParAnnuites(saisie({ partCentimes: 9 }))).toThrow(/dix annuités/)
    expect(() => creerPaiementParAnnuites(saisie({ premiereAnnuiteLe: '01/07/2026' }))).toThrow(/AAAA-MM-JJ/)
    expect(() => creerPaiementParAnnuites(saisie({ mutationLe: '2029-02-30' }))).toThrow(/AAAA-MM-JJ/)
    expect(() => creerPaiementParAnnuites(saisie({ optionNotifieeLe: 'hier' }))).toThrow(/AAAA-MM-JJ/)
    expect(() => creerPaiementParAnnuites(saisie({ accordDonne: 'non' as never }))).toThrow(/oui ou non/)
  })
})

describe('art. 33 — une date d’exigibilité par annuité', () => {
  it('dix annuités égales au dixième de la part, une par an à compter de la première', () => {
    const annuites = annuitesArt33(creerPaiementParAnnuites(saisie()))
    expect(annuites).toHaveLength(10)
    expect(annuites.map((a) => a.rang)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(annuites.map((a) => a.exigibleLe)).toEqual([
      '2026-07-01',
      '2027-07-01',
      '2028-07-01',
      '2029-07-01',
      '2030-07-01',
      '2031-07-01',
      '2032-07-01',
      '2033-07-01',
      '2034-07-01',
      '2035-07-01',
    ])
    expect(annuites.every((a) => a.montantCentimes === 120_000 && !a.avanceeParLaMutation)).toBe(true)
  })

  it('🔵 part non divisible par dix : le reste va sur la dernière annuité, le total est conservé', () => {
    const annuites = annuitesArt33(creerPaiementParAnnuites(saisie({ partCentimes: 1_000_007 })))
    expect(annuites.slice(0, 9).every((a) => a.montantCentimes === 100_000)).toBe(true)
    expect(annuites[9].montantCentimes).toBe(100_007)
    expect(annuites.reduce((total, a) => total + a.montantCentimes, 0)).toBe(1_000_007)
  })

  it('🔵 première annuité un 29 février : les années sans 29 février, le dernier jour du mois', () => {
    const annuites = annuitesArt33(creerPaiementParAnnuites(saisie({ premiereAnnuiteLe: '2028-02-29' })))
    expect(annuites.slice(0, 5).map((a) => a.exigibleLe)).toEqual(['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29'])
  })

  it('première mutation entre vifs du lot : tout le reste devient exigible ce jour-là (al. 2)', () => {
    const annuites = annuitesArt33(creerPaiementParAnnuites(saisie({ mutationLe: '2029-03-15' })))
    expect(annuites.map((a) => a.exigibleLe)).toEqual([
      '2026-07-01',
      '2027-07-01',
      '2028-07-01',
      '2029-03-15',
      '2029-03-15',
      '2029-03-15',
      '2029-03-15',
      '2029-03-15',
      '2029-03-15',
      '2029-03-15',
    ])
    expect(annuites.map((a) => a.avanceeParLaMutation)).toEqual([false, false, false, true, true, true, true, true, true, true])
    // une annuité déjà échue au jour de la mutation garde sa date
    const leJourMeme = annuitesArt33(creerPaiementParAnnuites(saisie({ mutationLe: '2028-07-01' })))
    expect(leJourMeme[2]).toMatchObject({ exigibleLe: '2028-07-01', avanceeParLaMutation: false })
    expect(leJourMeme[3]).toMatchObject({ exigibleLe: '2028-07-01', avanceeParLaMutation: true })
  })
})

describe('art. 33 — exigibilité au jour donné', () => {
  const paiement = creerPaiementParAnnuites(saisie())

  it('une annuité pas encore échue n’est pas due', () => {
    const avant = exigibiliteDesAnnuites(paiement, '2026-06-30')
    expect(avant.exigibleCentimes).toBe(0)
    expect(avant.nonExigibleCentimes).toBe(1_200_000)
    expect(avant.annuites.every((a) => !a.exigible)).toBe(true)
  })

  it('une annuité est exigible le jour de son échéance ; les suivantes ne le sont pas', () => {
    const leJour = exigibiliteDesAnnuites(paiement, '2026-07-01')
    expect(leJour.exigibleCentimes).toBe(120_000)
    expect(leJour.nonExigibleCentimes).toBe(1_080_000)
    expect(leJour.annuites.map((a) => a.exigible)).toEqual([true, false, false, false, false, false, false, false, false, false])
    expect(exigibiliteDesAnnuites(paiement, '2028-12-31').exigibleCentimes).toBe(360_000)
  })

  it('après la mutation, toute la part est exigible', () => {
    const vendu = creerPaiementParAnnuites(saisie({ mutationLe: '2029-03-15' }))
    expect(exigibiliteDesAnnuites(vendu, '2029-03-14')).toMatchObject({ exigibleCentimes: 360_000, nonExigibleCentimes: 840_000 })
    expect(exigibiliteDesAnnuites(vendu, '2029-03-15')).toMatchObject({ exigibleCentimes: 1_200_000, nonExigibleCentimes: 0 })
  })

  it('refuse une date du jour invalide', () => {
    expect(() => exigibiliteDesAnnuites(paiement, '01/07/2026')).toThrow(/AAAA-MM-JJ/)
  })
})

describe('art. 33 — des dates d’exigibilité de postes de travaux, pas un échéancier', () => {
  it('chaque annuité donne un poste daté (identifiant du poste de travaux + rang), impayé ordinaire une fois échu', () => {
    const postes = postesDesAnnuites(creerPaiementParAnnuites(saisie()), 'travaux-toiture-lot-12')
    expect(postes).toHaveLength(10)
    expect(postes[0]).toEqual({ id: 'travaux-toiture-lot-12:annuite-1', exigibilite: '2026-07-01', montantCentimes: 120_000 })
    expect(postes[9]).toEqual({ id: 'travaux-toiture-lot-12:annuite-10', exigibilite: '2035-07-01', montantCentimes: 120_000 })
    expect(() => postesDesAnnuites(creerPaiementParAnnuites(saisie()), '  ')).toThrow(/poste de travaux/)
    // lus tels quels par les contrôles qui datent un poste : ici, les cinq ans de l'inscription de l'hypothèque (art. 19, al. 4)
    expect(postesHorsInscriptionHypotheque('2032-07-02', postes)).toEqual(['travaux-toiture-lot-12:annuite-1', 'travaux-toiture-lot-12:annuite-2'])
  })

  it('le paiement par annuités n’est pas une origine d’échéancier : ORIGINES_ECHEANCIER est inchangé', () => {
    expect([...ORIGINES_ECHEANCIER]).toEqual(['amiable', 'accord_homologue', 'delais_grace', 'surendettement'])
  })
})

describe('en-tête de annuites-travaux-art-33.ts', () => {
  const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', 'annuites-travaux-art-33.ts'), 'utf8').replaceAll(
    /\r?\n\s*\*\s*/g,
    ' ',
  )

  it('cite la décision, le texte relu et sa date de lecture', () => {
    expect(source).toContain('Décision du 30/11/2026 (questions produit, F45)')
    expect(source).toMatch(/L\. 1965 art\. 33, relu sur Légifrance le 02\/12\/2026 \(version en vigueur depuis le 24\/03\/2012, modifiée par la loi n° 2012-387/)
    expect(source).toMatch(/annuités égales au dixième de cette part/)
    expect(source).toMatch(/première mutation entre vifs du lot de l'intéressé, même si cette mutation est réalisée par voie d'apport en société/)
    expect(source).toMatch(/travaux imposés par le respect d'obligations légales ou réglementaires/)
    expect(source).toMatch(/Ce n'est pas un avis juridique/)
  })

  it('dit ce qui est déduit et ce qui n’est pas fait', () => {
    expect(source).toMatch(/🔵[^🔴]*une annuité par an/u)
    expect(source).toMatch(/🔵[^🔴]*le reste de la division va sur la dernière annuité/u)
    expect(source).toMatch(/🔴[^🔵]*délai de deux mois[^🔵]*n'est pas contrôlé/u)
    expect(source).toMatch(/🔴[^🔵]*charges financières[^🔵]*ne sont pas calculées/u)
    expect(source).toMatch(/🔴[^🔵]*date de la première annuité/u)
    expect(source).not.toMatch(/Frédéric|Hugo/)
  })
})
