import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { ajouterJours } from '@/lib/administrateur-judiciaire/domain/dates'
import {
  conversionsStatutsMandats,
  convertirStatutMaquette,
  etatEcheanceDeLaVue,
  estStatutArchive,
  etatEcheanceMission,
  indicateursDeLaVue,
  indicateursMandat,
  indicateursSansStatut,
  INDICATEURS_MANDAT,
  JOURS_ECHEANCE_PROCHE,
  LIBELLES_INDICATEURS_MANDAT,
  lireStatutMandat,
  STATUT_MANDAT_A_LA_CREATION,
} from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import { STATUT_MANDAT } from '@/lib/data/referentiels-gesteam-judiciaire'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décision du 30/11/2026 (questions produit, F30) : un seul champ « statut », limité aux cinq valeurs Gestéam. Un mandat
 * est créé « En gestion » ; les « En cours » déjà enregistrés sont convertis une seule fois ; « Fin de mission proche »,
 * « Prorogation demandée » et « Notification en cours » sont des indicateurs calculés, jamais écrits dans le statut ;
 * toute autre valeur reste signalée inconnue, et le mandat reste suivi. « Fin de mission proche » s'appelait « Échéance
 * proche » jusqu'à la décision du 02/12/2026 (PR 927, point 3) ; l'ancien nom reste celui des statuts de la maquette déjà
 * enregistrés.
 */

const AUJOURDHUI = '2026-06-04' // jeudi

describe('création et conversion des « En cours » (F30)', () => {
  it('un mandat est créé « En gestion », valeur du référentiel, suivie', () => {
    expect(STATUT_MANDAT_A_LA_CREATION).toBe('En gestion')
    expect(STATUT_MANDAT).toContain(STATUT_MANDAT_A_LA_CREATION)
    expect(lireStatutMandat(STATUT_MANDAT_A_LA_CREATION)).toEqual({ etat: 'connu', statut: 'En gestion', suivi: true, enCloture: false })
  })

  it('« En cours » devient « En gestion », aux espaces superflus près', () => {
    expect(convertirStatutMaquette('En cours')).toBe('En gestion')
    expect(convertirStatutMaquette('  En  cours ')).toBe('En gestion')
  })

  it('toute autre valeur est rendue telle quelle : aucune correspondance devinée', () => {
    for (const valeur of [...STATUT_MANDAT, 'Échéance proche', 'Prorogation demandée', 'Notification en cours', 'en cours', 'EN COURS', 'En cours de clôture', '', null, undefined])
      expect(convertirStatutMaquette(valeur)).toBe(valeur)
  })

  it('les autres états de la maquette restent signalés inconnus, et le mandat reste suivi', () => {
    for (const valeur of ['Échéance proche', 'Prorogation demandée', 'Notification en cours'])
      expect(lireStatutMandat(convertirStatutMaquette(valeur))).toEqual({ etat: 'inconnu', valeur, suivi: true, enCloture: false })
  })

  it('la lecture du statut ne change pas : « En cours » non converti reste inconnu et suivi', () => {
    expect(lireStatutMandat('En cours')).toEqual({ etat: 'inconnu', valeur: 'En cours', suivi: true, enCloture: false })
  })

  it('conversion unique : la liste des mandats à convertir est vide une fois la conversion appliquée', () => {
    const mandats = [
      { id: 'M1', statut: 'En cours' },
      { id: 'M2', statut: 'En gestion' },
      { id: 'M3', statut: ' En cours' },
      { id: 'M4', statut: 'Échéance proche' },
      { id: 'M5', statut: 'Archivé' },
      { id: 'M6', statut: null },
      { id: 'M7' },
    ]
    const conversions = conversionsStatutsMandats(mandats)
    expect(conversions).toEqual([
      { mandatId: 'M1', avant: 'En cours', apres: 'En gestion' },
      { mandatId: 'M3', avant: ' En cours', apres: 'En gestion' },
    ])
    const apres = mandats.map((m) => ({ ...m, statut: conversions.find((c) => c.mandatId === m.id)?.apres ?? m.statut }))
    expect(conversionsStatutsMandats(apres)).toEqual([])
    expect(apres.map((m) => m.statut)).toEqual(['En gestion', 'En gestion', 'En gestion', 'Échéance proche', 'Archivé', null, undefined])
  })
})

describe('indicateurs calculés à côté du statut (F30)', () => {
  it('trois indicateurs, dont aucun libellé n’est une valeur du statut', () => {
    expect(INDICATEURS_MANDAT).toEqual(['echeance_proche', 'prorogation_demandee', 'notification_en_cours'])
    expect(LIBELLES_INDICATEURS_MANDAT).toEqual({
      echeance_proche: 'Fin de mission proche',
      prorogation_demandee: 'Prorogation demandée',
      notification_en_cours: 'Notification en cours',
    })
    for (const libelle of Object.values(LIBELLES_INDICATEURS_MANDAT)) expect(lireStatutMandat(libelle).etat).toBe('inconnu')
  })

  it('aucun fait : aucun indicateur', () => {
    expect(indicateursMandat({ echeanceLe: null }, AUJOURDHUI)).toEqual([])
    expect(indicateursMandat({ echeanceLe: '2027-03-12', prorogationDemandeeLe: null, notificationOrdonnance: 'Effectuée' }, AUJOURDHUI)).toEqual([])
  })

  it('« Fin de mission proche » : échéance de la mission dans les 90 jours, jour même compris', () => {
    expect(JOURS_ECHEANCE_PROCHE).toBe(90)
    const proche = (echeanceLe: string | null) => indicateursMandat({ echeanceLe }, AUJOURDHUI).includes('echeance_proche')
    expect(proche('2026-07-22')).toBe(true)
    expect(proche('2026-06-04')).toBe(true)
    expect(proche('2026-09-02')).toBe(true) // 90 jours
    expect(proche('2026-09-03')).toBe(false) // 91 jours
    expect(proche('2027-03-12')).toBe(false)
  })

  it('une échéance dépassée n’est pas « proche »', () => {
    expect(indicateursMandat({ echeanceLe: '2026-06-03' }, AUJOURDHUI)).toEqual([])
    expect(indicateursMandat({ echeanceLe: '2026-05-05' }, AUJOURDHUI)).toEqual([])
  })

  it('« Prorogation demandée » : une demande datée, au plus tard du jour', () => {
    const demandee = (prorogationDemandeeLe: string | null | undefined) =>
      indicateursMandat({ echeanceLe: '2026-05-05', prorogationDemandeeLe }, AUJOURDHUI).includes('prorogation_demandee')
    expect(demandee('2026-04-20')).toBe(true)
    expect(demandee(AUJOURDHUI)).toBe(true)
    expect(demandee('2026-06-05')).toBe(false) // datée du lendemain : pas encore faite
    expect(demandee(null)).toBe(false)
    expect(demandee(undefined)).toBe(false)
  })

  it('« Notification en cours » : état enregistré de la notification de l’ordonnance', () => {
    const enCours = (notificationOrdonnance: string | null | undefined) =>
      indicateursMandat({ echeanceLe: null, notificationOrdonnance }, AUJOURDHUI).includes('notification_en_cours')
    expect(enCours('En cours')).toBe(true)
    expect(enCours(' En  cours ')).toBe(true)
    for (const etat of ['Effectuée', 'À notifier', '', null, undefined]) expect(enCours(etat)).toBe(false)
  })

  it('plusieurs indicateurs à la fois, dans l’ordre du référentiel', () => {
    expect(
      indicateursMandat({ echeanceLe: '2026-07-22', prorogationDemandeeLe: '2026-06-01', notificationOrdonnance: 'En cours' }, AUJOURDHUI),
    ).toEqual(['echeance_proche', 'prorogation_demandee', 'notification_en_cours'])
  })

  it('refuse une date mal formée plutôt que de se taire', () => {
    expect(() => indicateursMandat({ echeanceLe: '22/07/2026' }, AUJOURDHUI)).toThrow(/Échéance de la mission invalide \(22\/07\/2026\)/)
    expect(() => indicateursMandat({ echeanceLe: null, prorogationDemandeeLe: '2026-02-30' }, AUJOURDHUI)).toThrow(/Date de la demande de prorogation invalide/)
    expect(() => indicateursMandat({ echeanceLe: null }, '04/06/2026')).toThrow(/Date du jour invalide/)
  })
})

describe('indicateursDeLaVue — depuis une vue copropriété (dates « JJ/MM/AAAA » ou Date locale)', () => {
  it('copropriété affichée : dates « JJ/MM/AAAA »', () => {
    expect(indicateursDeLaVue({ echeance: '22/07/2026', notifOrdonnance: 'Effectuée' }, AUJOURDHUI)).toEqual(['echeance_proche'])
    expect(indicateursDeLaVue({ echeance: '05/05/2026', prorogationDemandeeLe: '20/04/2026', notifOrdonnance: 'Effectuée' }, AUJOURDHUI)).toEqual([
      'prorogation_demandee',
    ])
    expect(indicateursDeLaVue({ echeance: '28/01/2027', notifOrdonnance: 'En cours' }, AUJOURDHUI)).toEqual(['notification_en_cours'])
    expect(indicateursDeLaVue({ echeance: '12/03/2027', notifOrdonnance: 'Effectuée' }, AUJOURDHUI)).toEqual([])
  })

  it('vue de la base : Date locale', () => {
    expect(
      indicateursDeLaVue({ echeance: new Date(2026, 6, 22), prorogationDemandeeLe: new Date(2026, 3, 20), notifOrdonnance: 'À notifier' }, AUJOURDHUI),
    ).toEqual(['echeance_proche', 'prorogation_demandee'])
  })

  it('date illisible ou absente (copropriété sans mandat : horodatage de création, chaîne vide) : aucun indicateur, sans erreur', () => {
    expect(indicateursDeLaVue({ echeance: '2026-06-01T08:00:00.000Z', notifOrdonnance: '' }, AUJOURDHUI)).toEqual([])
    expect(indicateursDeLaVue({ echeance: '', prorogationDemandeeLe: null }, AUJOURDHUI)).toEqual([])
    expect(indicateursDeLaVue({}, AUJOURDHUI)).toEqual([])
  })
})

describe('mandat « Archivé » : aucun indicateur (décision du 03/12/2026, #927 · c2 A)', () => {
  /** Faits qui fondent les trois indicateurs au jour de AUJOURDHUI. */
  const TROIS_FAITS = { echeanceLe: '2026-07-22', prorogationDemandeeLe: '2026-06-01', notificationOrdonnance: 'En cours' }

  it('« Archivé » : ni « Fin de mission proche », ni « Prorogation demandée », ni « Notification en cours »', () => {
    expect(indicateursMandat({ ...TROIS_FAITS, statut: 'Archivé' }, AUJOURDHUI)).toEqual([])
    expect(indicateursMandat({ ...TROIS_FAITS, statut: '  Archivé ' }, AUJOURDHUI)).toEqual([])
  })

  it('les autres statuts, un statut absent ou inconnu gardent les indicateurs', () => {
    for (const statut of ['Prospect', 'En gestion', 'En clôture', 'En gestion, en clôture', 'archivé', 'Archivée', '', null, undefined])
      expect(indicateursMandat({ ...TROIS_FAITS, statut }, AUJOURDHUI), String(statut)).toEqual([...INDICATEURS_MANDAT])
  })

  it('vue copropriété d’un mandat « Archivé » (dates « JJ/MM/AAAA » ou Date locale) : aucun indicateur', () => {
    const vue = { echeance: '22/07/2026', prorogationDemandeeLe: '20/04/2026', notifOrdonnance: 'En cours' }
    expect(indicateursDeLaVue({ ...vue, statut: 'Archivé' }, AUJOURDHUI)).toEqual([])
    expect(
      indicateursDeLaVue(
        { echeance: new Date(2026, 6, 22), prorogationDemandeeLe: new Date(2026, 3, 20), notifOrdonnance: 'En cours', statut: 'Archivé' },
        AUJOURDHUI,
      ),
    ).toEqual([])
    expect(indicateursDeLaVue({ ...vue, statut: 'En gestion' }, AUJOURDHUI)).toEqual([...INDICATEURS_MANDAT])
  })

  it('une date mal formée reste refusée, même sur un mandat archivé', () => {
    expect(() => indicateursMandat({ echeanceLe: '22/07/2026', statut: 'Archivé' }, AUJOURDHUI)).toThrow(/Échéance de la mission invalide/)
  })

  it('indicateursSansStatut : les faits du mandat sans son statut, base d’indicateursMandat', () => {
    for (const statut of ['Archivé', '  Archivé ', 'En gestion', null, undefined])
      expect(indicateursSansStatut({ ...TROIS_FAITS, statut }, AUJOURDHUI), String(statut)).toEqual([...INDICATEURS_MANDAT])
  })

  it('estStatutArchive : la seule valeur « Archivé » du référentiel, aux espaces près (décision du 07/12/2026, #960 · c2 C)', () => {
    for (const statut of ['Archivé', '  Archivé ']) expect(estStatutArchive(statut), statut).toBe(true)
    for (const statut of ['Prospect', 'En gestion', 'En clôture', 'En gestion, en clôture', 'archivé', 'Archivée', '', null, undefined])
      expect(estStatutArchive(statut), String(statut)).toBe(false)
  })

  it('hors « Archivé », indicateursSansStatut et indicateursMandat disent la même chose ; mêmes dates refusées', () => {
    const faits = [
      { echeanceLe: '2026-07-22' },
      { echeanceLe: '2026-05-05', prorogationDemandeeLe: '2026-04-20' },
      { echeanceLe: '2027-01-28', notificationOrdonnance: ' En  cours ' },
      { echeanceLe: '2027-03-12', prorogationDemandeeLe: '2026-06-05', notificationOrdonnance: 'À notifier' },
      { echeanceLe: null },
    ]
    for (const fait of faits)
      for (const statut of ['Prospect', 'En gestion', 'En clôture', 'Échéance proche', '', null, undefined])
        expect(indicateursSansStatut({ ...fait, statut }, AUJOURDHUI), `${JSON.stringify(fait)} ${String(statut)}`).toEqual(
          indicateursMandat({ ...fait, statut }, AUJOURDHUI),
        )
    expect(() => indicateursSansStatut({ echeanceLe: '22/07/2026', statut: 'Archivé' }, AUJOURDHUI)).toThrow(
      /Échéance de la mission invalide/,
    )
    expect(() => indicateursSansStatut({ echeanceLe: null, prorogationDemandeeLe: '20/04/2026' }, AUJOURDHUI)).toThrow(
      /Date de la demande de prorogation invalide/,
    )
  })
})

describe('couleur de la pastille « Échéance » d’après la seule date (décision du 02/12/2026, PR 927, point 4)', () => {
  it('au-delà de 90 jours : lointaine ; à 90 jours ou moins, jour même compris : proche ; une fois passée : dépassée', () => {
    expect(etatEcheanceMission('2027-03-12', AUJOURDHUI)).toBe('lointaine')
    expect(etatEcheanceMission('2026-09-03', AUJOURDHUI)).toBe('lointaine') // 91 jours
    expect(etatEcheanceMission('2026-09-02', AUJOURDHUI)).toBe('proche') // 90 jours
    expect(etatEcheanceMission('2026-07-22', AUJOURDHUI)).toBe('proche')
    expect(etatEcheanceMission(AUJOURDHUI, AUJOURDHUI)).toBe('proche') // jour même
    expect(etatEcheanceMission('2026-06-03', AUJOURDHUI)).toBe('depassee') // veille
    expect(etatEcheanceMission('2025-01-01', AUJOURDHUI)).toBe('depassee')
  })

  it('« proche » suit exactement la règle de « Fin de mission proche »', () => {
    for (let jours = -3; jours <= 95; jours++) {
      const echeanceLe = ajouterJours(AUJOURDHUI, jours)
      expect(etatEcheanceMission(echeanceLe, AUJOURDHUI) === 'proche', echeanceLe).toBe(
        indicateursMandat({ echeanceLe }, AUJOURDHUI).includes('echeance_proche'),
      )
    }
  })

  it('la seule date compte : ni la demande de prorogation, ni la notification, ni le statut', () => {
    expect(etatEcheanceDeLaVue({ echeance: '05/05/2026', prorogationDemandeeLe: '20/04/2026' }, AUJOURDHUI)).toBe('depassee')
    expect(etatEcheanceDeLaVue({ echeance: '12/03/2027', prorogationDemandeeLe: '20/04/2026' }, AUJOURDHUI)).toBe('lointaine')
    expect(etatEcheanceDeLaVue({ echeance: '28/01/2027', notifOrdonnance: 'En cours' }, AUJOURDHUI)).toBe('lointaine')
    for (const statut of [...STATUT_MANDAT, 'Échéance proche', '', null])
      expect(etatEcheanceDeLaVue({ echeance: '05/05/2026', statut }, AUJOURDHUI), String(statut)).toBe('depassee')
  })

  it('vue : Date locale ou « JJ/MM/AAAA » ; date absente ou illisible : aucun état', () => {
    expect(etatEcheanceDeLaVue({ echeance: new Date(2026, 6, 22) }, AUJOURDHUI)).toBe('proche')
    expect(etatEcheanceDeLaVue({ echeance: '22/07/2026' }, AUJOURDHUI)).toBe('proche')
    expect(etatEcheanceDeLaVue({ echeance: '2026-06-01T08:00:00.000Z' }, AUJOURDHUI)).toBeNull()
    expect(etatEcheanceDeLaVue({ echeance: '' }, AUJOURDHUI)).toBeNull()
    expect(etatEcheanceDeLaVue({}, AUJOURDHUI)).toBeNull()
    expect(etatEcheanceMission(null, AUJOURDHUI)).toBeNull()
  })

  it('refuse une date mal formée plutôt que de se taire', () => {
    expect(() => etatEcheanceMission('22/07/2026', AUJOURDHUI)).toThrow(/Échéance de la mission invalide \(22\/07\/2026\)/)
    expect(() => etatEcheanceMission('2026-07-22', '04/06/2026')).toThrow(/Date du jour invalide/)
  })
})

describe('en-tête de statut-mandat.ts — décision F30', () => {
  const { texte, item } = enTeteDuModule('statut-mandat')

  it('porte la décision : un seul champ, création à « En gestion », conversion unique, indicateurs calculés', () => {
    const decision = item('Décision du 30/11/2026 (questions produit, F30)')
    expect(decision).toMatch(/un seul champ « statut », limité aux cinq valeurs Gestéam/)
    expect(decision).toMatch(/créé « En gestion »/)
    expect(decision).toMatch(/convertis une seule fois en « En gestion »/)
    expect(decision).toMatch(/indicateurs calculés \(indicateursMandat\)/)
    expect(decision).toMatch(/sans y être écrits/)
    expect(decision).toMatch(/la lecture du statut \(lireStatutMandat\) ne change pas/)
  })

  it('porte la décision du 02/12/2026 : nom « Fin de mission proche », règles d’affichage validées', () => {
    const decision = item('Décision du 02/12/2026 (PR 927, points 3 et 4)')
    expect(decision).toMatch(/« Fin de mission proche » sur tous les écrans/)
    expect(decision).toMatch(/90 jours au plus, jour même compris/)
    expect(decision).toMatch(/une échéance dépassée n'est plus « proche »/)
    expect(decision).toMatch(/à partir de la date de la demande, tant que cette date reste enregistrée/)
    expect(decision).toMatch(/tant que l'état de la notification de l'ordonnance est « En cours »/)
    // Ce qui est validé n'est plus dit « à confirmer » dans la décision du 30/11/2026.
    expect(item('Décision du 30/11/2026 (questions produit, F30)')).not.toMatch(/90 jours/)
  })

  it('porte la couleur de la pastille « Échéance » d’après la seule date, faite (décision du 02/12/2026, point 4)', () => {
    const decision = item('Décision du 02/12/2026 (PR 927, points 3 et 4)')
    expect(decision).not.toMatch(/autre PR/)
    expect(decision).toMatch(/pastille « Échéance » de la fiche « Détails » prend sa couleur de la seule date de fin de mission \(etatEcheanceMission\)/)
    expect(decision).toMatch(/verte au-delà de 90 jours, orange à 90 jours ou moins \(jour même compris\), rouge une fois la date passée/)
    expect(decision).toMatch(/ni la demande de prorogation, ni la notification, ni le statut/)
  })

  it('porte la décision du 03/12/2026 : aucun indicateur sur un mandat « Archivé », plus « à confirmer »', () => {
    const decision = item('Décision du 03/12/2026 (#927 · c2 A)')
    expect(decision).toMatch(/mandat « Archivé » n'affiche aucun indicateur/)
    expect(decision).toMatch(/ni « Fin de mission proche », ni « Prorogation demandée », ni « Notification en cours »/)
    expect(decision).toMatch(/les autres statuts ne bornent pas les indicateurs/)
    expect(item('Décision du 30/11/2026 (questions produit, F30)')).not.toMatch(/à confirmer/)
    expect(texte).not.toMatch(/aucun indicateur n'est borné par le statut/)
  })

  it('décision du 03/12/2026 : plus rien de « non tranché » sur un mandat archivé', () => {
    const decision = item('Décision du 03/12/2026 (#927 · c2 A)')
    expect(decision).not.toMatch(/non tranché|n'est pas tranché/)
    expect(decision).not.toMatch(/retiennent un mandat archivé comme avant/)
    expect(texte).not.toMatch(/indicateursSansStatutDeLaVue/)
  })

  it('porte la décision du 07/12/2026 (#960 · c1 B, c2 C, c3 A) : échéance sans couleur, mandat archivé hors des alertes', () => {
    const decision = item('Décision du 07/12/2026 (#960 · c1 B, c2 C, c3 A)')
    expect(decision).toMatch(
      /la pastille « Échéance » de la fiche « Détails » d'un mandat « Archivé » est sans couleur \(fond crème\), quelle que soit la date/,
    )
    expect(decision).toMatch(
      /sort du filtre « Échéance \/ prorogation » et de son nombre, des chiffres « Échéance la plus proche » et « Mission expirée », et de l'alerte/,
    )
    // Réponses du référent métier du 14/12/2026 (#986 · d1 A) : « Demander la prorogation » est retiré de l'écran pour
    // tous les mandats ; seul « Convoquer l'AG » reste masqué sur un mandat archivé (même phrase qu'estMissionSuivie).
    expect(decision).toMatch(
      /son bouton « Convoquer l'AG » ne s'affiche plus \(« Demander la prorogation » est retiré de l'écran pour tous les mandats : réponses du référent métier du 14\/12\/2026, #986 · d1 A\)/,
    )
    expect(decision).not.toMatch(/ses boutons « Demander la prorogation » et « Convoquer l'AG »/)
    expect(decision).toMatch(/Il reste dans « Toutes », dans le filtre de son article et dans le nombre de mandats par article/)
    expect(decision).toMatch(/l'automatisation « Notifier les ordonnances en attente » ne le compte plus, comme le filtre/)
    expect(decision).toMatch(/un mandat « Prospect » garde ses pastilles/)
    expect(decision).toMatch(/estStatutArchive/)
  })

  it('la question du champ distinct n’est plus ouverte', () => {
    expect(texte).not.toMatch(/Faut-il un champ distinct pour le statut Gestéam/)
  })
})
