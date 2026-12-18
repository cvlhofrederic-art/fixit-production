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
 * bureaux ; décision du 02/12/2026 (réponse du référent métier, #920 · 2, choix A) : lots de logements, lots de commerces
 * et année de construction. Saisies, jamais déduites : ni case « fonds constitué », ni lecture d'un compte bancaire.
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
  ...DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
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
  it('saisie complète : gardée telle quelle, six champs et pas un de plus (aucune case « fonds constitué »)', () => {
    const complete = donnees({ anneeConstruction: 1974, lotsLogements: 30, lotsCommerces: 4 })
    const creees = creerDonneesFondsTravauxImmeuble(complete, AUJOURDHUI)
    expect(creees).toEqual({
      destination: 'habitation_totale',
      dateReception: '1975-06-30',
      anneeConstruction: 1974,
      lotsLogements: 30,
      lotsBureaux: 2,
      lotsCommerces: 4,
    })
    expect(Object.keys(creees)).toHaveLength(6)
  })

  it('un champ supplémentaire transmis n’est pas enregistré', () => {
    const avecIntrus = { ...donnees(), fondsConstitue: true } as DonneesFondsTravauxImmeuble
    expect(creerDonneesFondsTravauxImmeuble(avecIntrus, AUJOURDHUI)).not.toHaveProperty('fondsConstitue')
  })

  it('chaque champ peut rester non renseigné', () => {
    expect(creerDonneesFondsTravauxImmeuble(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES, AUJOURDHUI)).toEqual({
      destination: null,
      dateReception: null,
      anneeConstruction: null,
      lotsLogements: null,
      lotsBureaux: null,
      lotsCommerces: null,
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

  it.each([
    ['lotsLogements', 'logements'],
    ['lotsBureaux', 'bureaux'],
    ['lotsCommerces', 'commerces'],
  ] as const)('%s : entier positif ou nul ; une saisie qui n’est pas un nombre est refusée sans jargon (pas de « NaN »)', (cle, nom) => {
    expect(creerDonneesFondsTravauxImmeuble(donnees({ [cle]: 0 }), AUJOURDHUI)[cle]).toBe(0)
    for (const invalide of [-1, 1.5])
      expect(() => creerDonneesFondsTravauxImmeuble(donnees({ [cle]: invalide }), AUJOURDHUI)).toThrow(
        `Nombre de lots de ${nom} invalide (${invalide}) : entier positif ou nul attendu.`,
      )
    for (const illisible of [Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => creerDonneesFondsTravauxImmeuble(donnees({ [cle]: illisible }), AUJOURDHUI)).toThrow(
        `Nombre de lots de ${nom} invalide (la saisie n'est pas un nombre) : entier positif ou nul attendu.`,
      )
  })

  // Relecture du 03/12/2026 : sans cette limite, le total des lots devenait infini et l'obligation levait une erreur à l'affichage.
  it.each([
    ['lotsLogements', 'logements'],
    ['lotsBureaux', 'bureaux'],
    ['lotsCommerces', 'commerces'],
  ] as const)('%s : un nombre énorme (au-delà des entiers sûrs) est refusé', (cle, nom) => {
    const dernierAdmis = Number.MAX_SAFE_INTEGER
    const seul = donnees({ lotsBureaux: null, [cle]: dernierAdmis })
    expect(creerDonneesFondsTravauxImmeuble(seul, AUJOURDHUI)[cle]).toBe(dernierAdmis)
    for (const enorme of [dernierAdmis + 1, 1e308])
      expect(() => creerDonneesFondsTravauxImmeuble(donnees({ [cle]: enorme }), AUJOURDHUI)).toThrow(
        `Nombre de lots de ${nom} invalide (${enorme}) : entier positif ou nul attendu.`,
      )
  })

  it('total des lots énorme (chaque nombre est admis, leur somme ne l’est pas) : refusé', () => {
    const dernierAdmis = Number.MAX_SAFE_INTEGER
    const lots = (lotsLogements: number | null, lotsBureaux: number | null, lotsCommerces: number | null) =>
      donnees({ lotsLogements, lotsBureaux, lotsCommerces })
    for (const trop of [lots(dernierAdmis, dernierAdmis, 0), lots(dernierAdmis, 0, 1), lots(null, dernierAdmis, 1)])
      expect(() => creerDonneesFondsTravauxImmeuble(trop, AUJOURDHUI)).toThrow(/^Nombre de lots invalide \(\d+\) : entier positif ou nul attendu\.$/)
    const juste = lots(dernierAdmis - 1, 1, 0)
    expect(creerDonneesFondsTravauxImmeuble(juste, AUJOURDHUI)).toEqual(juste)
  })

  it('année de construction : année entière, au plus l’année en cours (comme l’attend l’obligation du fonds)', () => {
    for (const admise of [2026, 1930, 1880, 1000])
      expect(creerDonneesFondsTravauxImmeuble(donnees({ anneeConstruction: admise }), AUJOURDHUI).anneeConstruction).toBe(admise)
    expect(() => creerDonneesFondsTravauxImmeuble(donnees({ anneeConstruction: 1930.5 }), AUJOURDHUI)).toThrow(
      'Année de construction invalide (1930.5) : année entière attendue.',
    )
    expect(() => creerDonneesFondsTravauxImmeuble(donnees({ anneeConstruction: Number.NaN }), AUJOURDHUI)).toThrow(
      "Année de construction invalide (la saisie n'est pas un nombre) : année entière attendue.",
    )
    expect(() => creerDonneesFondsTravauxImmeuble(donnees({ anneeConstruction: 2027 }), AUJOURDHUI)).toThrow(
      "Année de construction (2027) postérieure à l'année en cours (2026).",
    )
  })

  it('année de construction à deux chiffres (« 75 » pour 1975) : refusée comme faute de frappe, comme la réception', () => {
    for (const improbable of [75, 999, 0, -5])
      expect(() => creerDonneesFondsTravauxImmeuble(donnees({ anneeConstruction: improbable }), AUJOURDHUI)).toThrow(
        `Année de construction (${improbable}) : année improbable (faute de frappe ?).`,
      )
  })

  it('« Habitation, en totalité » avec des lots de bureaux ou de commerces : accepté', () => {
    const mixte = donnees({ lotsLogements: 30, lotsBureaux: 2, lotsCommerces: 4 })
    expect(creerDonneesFondsTravauxImmeuble(mixte, AUJOURDHUI)).toEqual(mixte)
  })

  // Décision du 03/12/2026, point #920 · c2 A : les refus et leurs textes sont gardés, sans comparer les deux dates.
  it('réception plus ancienne que l’année de construction : acceptée, seule la réception sert', () => {
    const croisees = donnees({ dateReception: '1970-06-30', anneeConstruction: 1985 })
    expect(creerDonneesFondsTravauxImmeuble(croisees, AUJOURDHUI)).toEqual(croisees)
    const sansAnnee = donnees({ dateReception: '1970-06-30' })
    expect(obligationFondsTravaux(saisieObligationDepuisImmeuble(croisees), AUJOURDHUI)).toEqual(
      obligationFondsTravaux(saisieObligationDepuisImmeuble(sansAnnee), AUJOURDHUI),
    )
  })
})

describe('lecture des données enregistrées', () => {
  const lire = (valeur: unknown) => lireDonneesFondsTravauxImmeuble(valeur, AUJOURDHUI)

  it('rien d’enregistré : tout est non renseigné', () => {
    expect(lire(undefined)).toEqual(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
    expect(lire(null)).toEqual(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
  })

  it('données enregistrées : relues telles quelles', () => {
    const complete = donnees({ anneeConstruction: 1974, lotsLogements: 30, lotsCommerces: 4 })
    expect(lire(complete)).toEqual(complete)
  })

  it('données enregistrées avec les trois premiers champs seulement : les trois nouveaux sont lus « non renseignés »', () => {
    expect(lire({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 2 })).toEqual(donnees())
  })

  it('champ illisible : lu comme non renseigné, les autres gardés (l’écran le redemande)', () => {
    expect(lire({ destination: 'bureaux', dateReception: '1975-06-30', lotsBureaux: 2 })).toEqual(donnees({ destination: null }))
    expect(
      lire({
        destination: 'sans_habitation',
        dateReception: '30/06/1975',
        anneeConstruction: '1930',
        lotsLogements: -1,
        lotsBureaux: '2',
        lotsCommerces: 1.5,
      }),
    ).toEqual({ ...DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES, destination: 'sans_habitation' })
    expect(lire('texte')).toEqual(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
  })

  it('année de construction enregistrée que l’obligation refuserait (future, improbable) : non renseignée, l’écran ne tombe pas', () => {
    for (const anneeConstruction of [2027, 75, 1930.5]) {
      const lues = lire(donnees({ dateReception: null, anneeConstruction }))
      expect(lues.anneeConstruction).toBeNull()
      expect(() => obligationFondsTravaux(saisieObligationDepuisImmeuble(lues), AUJOURDHUI)).not.toThrow()
    }
  })

  it('nombres de lots énormes enregistrés : lus « non renseignés », l’obligation se calcule et l’écran ne tombe pas', () => {
    const obligation = (lues: DonneesFondsTravauxImmeuble) => obligationFondsTravaux(saisieObligationDepuisImmeuble(lues), AUJOURDHUI)
    const unEnorme = lire(donnees({ lotsLogements: 1e308, lotsBureaux: 1e308, lotsCommerces: 4 }))
    expect(unEnorme).toEqual(donnees({ lotsBureaux: null, lotsCommerces: 4 }))
    expect(obligation(unEnorme)).toMatchObject({ obligatoire: true, depuis: '2025-01-01', aConfirmer: true })
    // Chaque nombre est admis, leur total ne l'est pas : les trois sont redemandés.
    const totalEnorme = lire(donnees({ lotsLogements: Number.MAX_SAFE_INTEGER, lotsBureaux: 1, lotsCommerces: 0 }))
    expect(totalEnorme).toEqual(donnees({ lotsBureaux: null }))
    expect(obligation(totalEnorme)).toMatchObject({ obligatoire: true, depuis: '2025-01-01', aConfirmer: true })
  })

  it('résumé de ce qui est saisi, champ par champ', () => {
    expect(resumeDonneesFondsTravauxImmeuble(donnees({ anneeConstruction: 1974, lotsLogements: 30, lotsCommerces: 4 }))).toBe(
      'Habitation, en totalité · réception le 30/06/1975 · construction en 1974 · 30 lots de logements · 2 lots de bureaux · 4 lots de commerces',
    )
    expect(
      resumeDonneesFondsTravauxImmeuble(
        donnees({ destination: 'sans_habitation', dateReception: null, lotsLogements: 0, lotsBureaux: 1, lotsCommerces: 1 }),
      ),
    ).toBe(
      'Aucune habitation (bureaux, commerces, autre destination) · réception non renseignée · année de construction non renseignée · aucun lot de logements · 1 lot de bureaux · 1 lot de commerces',
    )
    expect(resumeDonneesFondsTravauxImmeuble(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)).toBe(
      'Destination non renseignée · réception non renseignée · année de construction non renseignée · lots de logements non renseignés · lots de bureaux non renseignés · lots de commerces non renseignés',
    )
  })
})

describe('des données de l’immeuble à l’obligation du fonds de travaux', () => {
  it('destination : habitation en totalité ou en partie = oui ; aucune habitation = non ; non renseignée = inconnue', () => {
    const lue = (destination: DonneesFondsTravauxImmeuble['destination']) =>
      saisieObligationDepuisImmeuble(donnees({ destination })).destinationHabitation
    expect(lue('habitation_totale')).toBe(true)
    expect(lue('habitation_partielle')).toBe(true)
    expect(lue('sans_habitation')).toBe(false)
    expect(lue(null)).toBeNull()
  })

  it('la date de réception et l’année de construction passent telles quelles ; aucune dispense n’est inventée', () => {
    expect(saisieObligationDepuisImmeuble(donnees())).toEqual({
      destinationHabitation: true,
      dateReception: '1975-06-30',
      anneeConstruction: null,
      nbLotsPrincipaux: null,
    })
    expect(saisieObligationDepuisImmeuble(donnees({ dateReception: null, anneeConstruction: 1930 }))).toEqual({
      destinationHabitation: true,
      dateReception: null,
      anneeConstruction: 1930,
      nbLotsPrincipaux: null,
    })
  })

  it('lots principaux : logements + bureaux + commerces, seulement quand les trois sont connus', () => {
    const total = (lotsLogements: number | null, lotsBureaux: number | null, lotsCommerces: number | null) =>
      saisieObligationDepuisImmeuble(donnees({ lotsLogements, lotsBureaux, lotsCommerces })).nbLotsPrincipaux
    expect(total(30, 2, 4)).toBe(36)
    expect(total(30, 0, 0)).toBe(30)
    expect(total(0, 0, 0)).toBe(0)
    expect(total(30, null, 4)).toBeNull()
    expect(total(null, 2, 4)).toBeNull()
    expect(total(30, 2, null)).toBeNull()
  })

  it('rien de saisi : obligation à établir, la destination est demandée', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES), AUJOURDHUI)
    expect(obligation.obligatoire).toBeNull()
    // Décision du 02/12/2026 (#920 · 4, choix A, retouche 1) : « destiné à l'habitation », l'usage ne compte pas.
    // Décision du 03/12/2026, point #920 · c4 A, retouche 3 : deux-points attaché à son mot (espace insécable).
    expect(obligation.motif).toBe(
      "Destination de l'immeuble à renseigner\u00a0: le fonds n'est obligatoire que si l'immeuble est, même en partie, destiné à l'habitation.",
    )
  })

  it('destination saisie, réception inconnue : obligation à établir, la réception (ou, à défaut, l’année de construction) est demandée', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ dateReception: null })), AUJOURDHUI)
    expect(obligation.obligatoire).toBeNull()
    // Décision du 03/12/2026, point #920 · c4 A, retouches 2 et 3.
    expect(obligation.motif).toBe(
      'Date de réception des travaux de construction à renseigner (ou, à défaut, année de construction)\u00a0: le fonds est obligatoire 10 ans après la réception.',
    )
  })

  it('réception inconnue, année de construction saisie : obligatoire, réception supposée au 31/12, à confirmer', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ dateReception: null, anneeConstruction: 1930 })), AUJOURDHUI)
    expect(obligation).toMatchObject({ obligatoire: true, depuis: '2025-01-01', aConfirmer: true })
    expect(obligation.motif).toContain("Réception supposée au plus tard le 31/12 de l'année de construction (1930) : à confirmer.")
  })

  it('réception et année de construction saisies : la réception seule est lue', () => {
    const avec = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ dateReception: '2020-03-10', anneeConstruction: 1930 })), AUJOURDHUI)
    const sans = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ dateReception: '2020-03-10' })), AUJOURDHUI)
    expect(avec).toEqual(sans)
  })

  it('aucune habitation : fonds non obligatoire, quelle que soit la réception', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ destination: 'sans_habitation' })), AUJOURDHUI)
    expect(obligation).toMatchObject({ obligatoire: false, aConfirmer: false })
  })

  it('habitation, réception de plus de dix ans, lots inconnus : obligatoire, au plus tard depuis le 01/01/2025', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees()), AUJOURDHUI)
    expect(obligation).toMatchObject({ obligatoire: true, depuis: '2025-01-01', aConfirmer: true, regime: 'art_14_2_1' })
    expect(obligation.motif).toMatch(/^Fonds de travaux obligatoire au plus tard depuis le 01\/01\/2025/)
  })

  it('habitation, réception de plus de dix ans, 36 lots principaux : obligatoire depuis le 01/01/2025, sans réserve', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ lotsLogements: 30, lotsCommerces: 4 })), AUJOURDHUI)
    expect(obligation).toMatchObject({ obligatoire: true, depuis: '2025-01-01', aConfirmer: false })
  })

  it('plus de 200 lots principaux, bureaux compris : obligatoire depuis le 01/01/2023', () => {
    const saisie = saisieObligationDepuisImmeuble(
      donnees({ destination: 'habitation_partielle', lotsLogements: 170, lotsBureaux: 21, lotsCommerces: 10 }),
    )
    expect(saisie.nbLotsPrincipaux).toBe(201)
    expect(obligationFondsTravaux(saisie, AUJOURDHUI)).toMatchObject({ obligatoire: true, depuis: '2023-01-01' })
  })

  it('habitation, réception de moins de dix ans : pas encore obligatoire, date donnée', () => {
    const obligation = obligationFondsTravaux(saisieObligationDepuisImmeuble(donnees({ dateReception: '2020-03-10' })), AUJOURDHUI)
    expect(obligation).toMatchObject({ obligatoire: false, depuis: '2030-03-10' })
  })
})
