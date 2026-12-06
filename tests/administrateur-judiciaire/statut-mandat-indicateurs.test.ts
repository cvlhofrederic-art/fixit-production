import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import {
  conversionsStatutsMandats,
  convertirStatutMaquette,
  indicateursDeLaVue,
  indicateursMandat,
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
    expect(decision).toMatch(/couleur de l'échéance d'après la seule date : autre PR/)
    // Ce qui est validé n'est plus dit « à confirmer » dans la décision du 30/11/2026.
    expect(item('Décision du 30/11/2026 (questions produit, F30)')).not.toMatch(/90 jours/)
  })

  it('la question du champ distinct n’est plus ouverte', () => {
    expect(texte).not.toMatch(/Faut-il un champ distinct pour le statut Gestéam/)
  })
})
