import { describe, expect, it } from 'vitest'
import { obligationFondsTravaux, saisieObligationDepuisImmeuble } from '@/lib/administrateur-judiciaire/domain/fonds-travaux'
import {
  DESTINATIONS_IMMEUBLE,
  DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
  creerDonneesFondsTravauxImmeuble,
  lireDonneesFondsTravauxImmeuble,
  resumeDonneesFondsTravauxImmeuble,
  type DonneesFondsTravauxImmeuble,
} from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'

/**
 * Données de l'immeuble lues par l'obligation du fonds de travaux (décision du 30/11/2026, validation de l'écran de
 * trésorerie, point 6 de la PR 758) : destination de l'immeuble, date de réception des travaux de construction, lots de
 * bureaux. Saisies, jamais déduites : ni case « fonds constitué », ni lecture d'un compte bancaire.
 *
 * Le droit — 🟢 texte officiel relu sur Légifrance le 02/12/2026 :
 * - L. 1965 art. 14-2-1, I, al. 1 (version unique, en vigueur depuis le 01/01/2023) : immeuble à destination totale ou
 *   partielle d'habitation ; fonds constitué au terme de dix ans à compter de la réception des travaux de construction.
 *   Aucune dispense (celles de l'ancien art. 14-2 — moins de dix lots à l'unanimité, diagnostic technique global sans
 *   besoin de travaux — et son délai de cinq ans ont disparu le 01/01/2023).
 * - Loi n° 2021-1104 du 22 août 2021, art. 171, VI : entrée en vigueur selon le nombre de « lots à usage de logements,
 *   de bureaux ou de commerces » (plus de 200 : 01/01/2023 ; de 51 à 200 : 01/01/2024 ; 50 au plus : 01/01/2025).
 * 🔵 Déduit : les trois nombres de lots s'additionnent ; l'un d'eux manque, le total est inconnu.
 */

const AUJOURDHUI = '2026-12-02'

const donnees = (surcharge: Partial<DonneesFondsTravauxImmeuble> = {}): DonneesFondsTravauxImmeuble => ({
  destination: 'habitation_totale',
  dateReception: '1975-06-30',
  lotsBureaux: 2,
  ...surcharge,
})

describe('destination de l’immeuble', () => {
  it('trois destinations : habitation en totalité, en partie, aucune', () => {
    expect(Object.entries(DESTINATIONS_IMMEUBLE).map(([cle, d]) => [cle, d.libelle, d.habitation])).toEqual([
      ['habitation_totale', 'Habitation, en totalité', true],
      ['habitation_partielle', 'Habitation, en partie (immeuble mixte)', true],
      ['sans_habitation', 'Aucune habitation (bureaux, commerces, autre destination)', false],
    ])
  })
})

describe('saisie des données de l’immeuble', () => {
  it('saisie complète : gardée telle quelle, trois champs et pas un de plus (aucune case « fonds constitué »)', () => {
    const creees = creerDonneesFondsTravauxImmeuble(donnees(), AUJOURDHUI)
    expect(creees).toEqual({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 2 })
    expect(Object.keys(creees).sort((a, b) => a.localeCompare(b))).toEqual(['dateReception', 'destination', 'lotsBureaux'])
  })

  it('un champ supplémentaire transmis n’est pas enregistré', () => {
    const avecIntrus = { ...donnees(), fondsConstitue: true } as DonneesFondsTravauxImmeuble
    expect(creerDonneesFondsTravauxImmeuble(avecIntrus, AUJOURDHUI)).not.toHaveProperty('fondsConstitue')
  })

  it('chaque champ peut rester non renseigné', () => {
    expect(creerDonneesFondsTravauxImmeuble(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES, AUJOURDHUI)).toEqual({
      destination: null,
      dateReception: null,
      lotsBureaux: null,
    })
  })

  it('destination inconnue : refusée', () => {
    expect(() => creerDonneesFondsTravauxImmeuble(donnees({ destination: 'bureaux' as never }), AUJOURDHUI)).toThrow(
      "Destination de l'immeuble inconnue : « bureaux ».",
    )
  })

  it('date de réception : AAAA-MM-JJ valide, jamais postérieure à aujourd’hui', () => {
    expect(() => creerDonneesFondsTravauxImmeuble(donnees({ dateReception: '30/06/1975' }), AUJOURDHUI)).toThrow(
      'Date de réception des travaux de construction invalide (30/06/1975) : AAAA-MM-JJ attendu.',
    )
    expect(() => creerDonneesFondsTravauxImmeuble(donnees({ dateReception: '2023-02-30' }), AUJOURDHUI)).toThrow(/invalide/)
    expect(() => creerDonneesFondsTravauxImmeuble(donnees({ dateReception: '2026-12-03' }), AUJOURDHUI)).toThrow(
      "Date de réception des travaux de construction (03/12/2026) postérieure à aujourd'hui (02/12/2026).",
    )
    expect(creerDonneesFondsTravauxImmeuble(donnees({ dateReception: AUJOURDHUI }), AUJOURDHUI).dateReception).toBe(AUJOURDHUI)
  })

  it('année à deux chiffres saisie dans un champ de date (« 30/06/75 » = an 75) : refusée comme faute de frappe', () => {
    expect(() => creerDonneesFondsTravauxImmeuble(donnees({ dateReception: '0075-06-30' }), AUJOURDHUI)).toThrow(
      'Réception des travaux de construction datée du 30/06/0075 : année improbable (faute de frappe ?).',
    )
  })

  it('immeuble ancien : une réception du XIXᵉ siècle est admise', () => {
    expect(creerDonneesFondsTravauxImmeuble(donnees({ dateReception: '1880-01-01' }), AUJOURDHUI).dateReception).toBe('1880-01-01')
  })

  it('date du jour invalide : refusée (la comparaison n’aurait pas de sens)', () => {
    expect(() => creerDonneesFondsTravauxImmeuble(donnees(), '02/12/2026')).toThrow(/AAAA-MM-JJ/)
  })

  it('lots de bureaux : entier positif ou nul', () => {
    expect(creerDonneesFondsTravauxImmeuble(donnees({ lotsBureaux: 0 }), AUJOURDHUI).lotsBureaux).toBe(0)
    for (const invalide of [-1, 1.5])
      expect(() => creerDonneesFondsTravauxImmeuble(donnees({ lotsBureaux: invalide }), AUJOURDHUI)).toThrow(
        `Nombre de lots de bureaux invalide (${invalide}) : entier positif ou nul attendu.`,
      )
  })

  it('lots de bureaux : une saisie qui n’est pas un nombre est refusée, et le refus le dit sans jargon (pas de « NaN »)', () => {
    for (const illisible of [Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => creerDonneesFondsTravauxImmeuble(donnees({ lotsBureaux: illisible }), AUJOURDHUI)).toThrow(
        "Nombre de lots de bureaux invalide (la saisie n'est pas un nombre) : entier positif ou nul attendu.",
      )
  })
})

describe('lecture des données enregistrées', () => {
  it('rien d’enregistré : tout est non renseigné', () => {
    expect(lireDonneesFondsTravauxImmeuble(undefined)).toEqual(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
    expect(lireDonneesFondsTravauxImmeuble(null)).toEqual(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
  })

  it('données enregistrées : relues telles quelles', () => {
    expect(lireDonneesFondsTravauxImmeuble(donnees())).toEqual(donnees())
  })

  it('champ illisible : lu comme non renseigné, les autres gardés (l’écran le redemande)', () => {
    expect(lireDonneesFondsTravauxImmeuble({ destination: 'bureaux', dateReception: '1975-06-30', lotsBureaux: 2 })).toEqual(
      donnees({ destination: null }),
    )
    expect(lireDonneesFondsTravauxImmeuble({ destination: 'sans_habitation', dateReception: '30/06/1975', lotsBureaux: '2' })).toEqual({
      destination: 'sans_habitation',
      dateReception: null,
      lotsBureaux: null,
    })
    expect(lireDonneesFondsTravauxImmeuble('texte')).toEqual(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
  })

  it('résumé de ce qui est saisi, champ par champ', () => {
    expect(resumeDonneesFondsTravauxImmeuble(donnees())).toBe(
      'Habitation, en totalité · réception le 30/06/1975 · 2 lots de bureaux',
    )
    expect(resumeDonneesFondsTravauxImmeuble(donnees({ destination: 'sans_habitation', dateReception: null, lotsBureaux: 1 }))).toBe(
      'Aucune habitation (bureaux, commerces, autre destination) · réception non renseignée · 1 lot de bureaux',
    )
    expect(resumeDonneesFondsTravauxImmeuble(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)).toBe(
      'Destination non renseignée · réception non renseignée · lots de bureaux non renseignés',
    )
    expect(resumeDonneesFondsTravauxImmeuble(donnees({ lotsBureaux: 0 }))).toBe(
      'Habitation, en totalité · réception le 30/06/1975 · aucun lot de bureaux',
    )
  })
})

describe('des données de l’immeuble à l’obligation du fonds de travaux', () => {
  const lotsInconnus = { logements: null, commerces: null }

  it('destination : habitation en totalité ou en partie = oui ; aucune habitation = non ; non renseignée = inconnue', () => {
    const lue = (destination: DonneesFondsTravauxImmeuble['destination']) =>
      saisieObligationDepuisImmeuble(donnees({ destination }), lotsInconnus).destinationHabitation
    expect(lue('habitation_totale')).toBe(true)
    expect(lue('habitation_partielle')).toBe(true)
    expect(lue('sans_habitation')).toBe(false)
    expect(lue(null)).toBeNull()
  })

  it('la date de réception passe telle quelle ; aucune année de construction, aucune dispense n’est inventée', () => {
    expect(saisieObligationDepuisImmeuble(donnees(), lotsInconnus)).toEqual({
      destinationHabitation: true,
      dateReception: '1975-06-30',
      nbLotsPrincipaux: null,
    })
  })

  it('lots principaux : logements + bureaux + commerces, seulement quand les trois sont connus', () => {
    expect(saisieObligationDepuisImmeuble(donnees({ lotsBureaux: 2 }), { logements: 30, commerces: 4 }).nbLotsPrincipaux).toBe(36)
    expect(saisieObligationDepuisImmeuble(donnees({ lotsBureaux: 0 }), { logements: 30, commerces: 0 }).nbLotsPrincipaux).toBe(30)
    expect(saisieObligationDepuisImmeuble(donnees({ lotsBureaux: null }), { logements: 30, commerces: 4 }).nbLotsPrincipaux).toBeNull()
    expect(saisieObligationDepuisImmeuble(donnees(), { logements: null, commerces: 4 }).nbLotsPrincipaux).toBeNull()
    expect(saisieObligationDepuisImmeuble(donnees(), { logements: 30, commerces: null }).nbLotsPrincipaux).toBeNull()
  })

  it('rien de saisi : obligation à établir, la destination est demandée', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES, lotsInconnus), AUJOURDHUI)
    expect(obligation.obligatoire).toBeNull()
    expect(obligation.motif).toMatch(/^Destination de l'immeuble à renseigner/)
  })

  it('destination saisie, réception inconnue : obligation à établir, la réception est demandée', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ dateReception: null }), lotsInconnus), AUJOURDHUI)
    expect(obligation.obligatoire).toBeNull()
    expect(obligation.motif).toBe('Date de réception des travaux de construction à renseigner : le fonds est obligatoire 10 ans après.')
  })

  it('aucune habitation : fonds non obligatoire, quelle que soit la réception', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ destination: 'sans_habitation' }), lotsInconnus), AUJOURDHUI)
    expect(obligation).toMatchObject({ obligatoire: false, aConfirmer: false })
  })

  it('habitation, réception de plus de dix ans, lots inconnus : obligatoire, au plus tard depuis le 01/01/2025', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees(), lotsInconnus), AUJOURDHUI)
    expect(obligation).toMatchObject({ obligatoire: true, depuis: '2025-01-01', aConfirmer: true, regime: 'art_14_2_1' })
    expect(obligation.motif).toMatch(/^Fonds de travaux obligatoire au plus tard depuis le 01\/01\/2025/)
  })

  it('habitation, réception de plus de dix ans, 36 lots principaux : obligatoire depuis le 01/01/2025, sans réserve', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees(), { logements: 30, commerces: 4 }), AUJOURDHUI)
    expect(obligation).toMatchObject({ obligatoire: true, depuis: '2025-01-01', aConfirmer: false })
  })

  it('plus de 200 lots principaux, bureaux compris : obligatoire depuis le 01/01/2023', () => {
    const saisie = saisieObligationDepuisImmeuble(donnees({ destination: 'habitation_partielle', lotsBureaux: 21 }), { logements: 170, commerces: 10 })
    expect(saisie.nbLotsPrincipaux).toBe(201)
    expect(obligationFondsTravaux(saisie, AUJOURDHUI)).toMatchObject({ obligatoire: true, depuis: '2023-01-01' })
  })

  it('habitation, réception de moins de dix ans : pas encore obligatoire, date donnée', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ dateReception: '2020-03-10' }), lotsInconnus), AUJOURDHUI)
    expect(obligation).toMatchObject({ obligatoire: false, depuis: '2030-03-10' })
  })
})
