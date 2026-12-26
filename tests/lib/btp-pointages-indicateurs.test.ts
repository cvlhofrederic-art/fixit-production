import { describe, expect, it } from 'vitest'
import {
  aRegulariser, complets, coutParChantier, dernierJourPointe, derniersJoursPointes, entre, etatDuPointage, heuresDe, heuresParChantier,
  heuresParJour, journeesDu, periodeLue, pointagesSuivis, semaineParPersonne, type PersonneSuivie,
} from '@/lib/btp/pointages-indicateurs'
import { NOTE_A_REGULARISER, NOTE_DEPART_APRES_COUPURE, NOTE_DOUBLON } from '@/lib/btp/pointage-regles'

// Mercredi ; la semaine va du 9 au 15.
const JOUR = '2030-12-11'
const LUNDI = '2030-12-09'
const PERSONNES: readonly PersonneSuivie[] = [
  { id: 'm1', nom: 'Ana Reis', attendue: true, coutHeure: 20 },
  { id: 'm2', nom: 'Rui Lopes', attendue: true, coutHeure: null },
  { id: 'm3', nom: 'Homonyme', attendue: true, coutHeure: 10 },
  { id: 'm4', nom: 'Homonyme', attendue: true, coutHeure: 30 },
]

let numero = 0
const ligne = (champs: Record<string, unknown> = {}) => ({
  id: `p${numero++}`, employe: 'Ana Reis', membreId: 'm1', chantierId: 'c1', chantier: 'Villa', date: JOUR,
  heureArrivee: '08:00:00', heureDepart: '17:00:00', pauseMinutes: 60, heuresTravaillees: 8, mode: 'geo_auto', notes: '', ...champs,
})
const suivis = (...lignes: Record<string, unknown>[]) => pointagesSuivis(lignes.map(ligne), PERSONNES)

describe('lecture des pointages', () => {
  it('garde l’heure et la minute, la pause et la méthode', () => {
    expect(suivis({})[0]).toMatchObject({ personne: 'm1', arrivee: '08:00', depart: '17:00', pause: 60, heures: 8, methode: 'geo_auto' })
  })

  it('une ligne abîmée reste lisible', () => {
    const [abimee] = suivis({ employe: null, membreId: 4, chantierId: undefined, chantier: {}, date: '2030-02-31', heureArrivee: 8, heureDepart: null, pauseMinutes: null, heuresTravaillees: Number.NaN, mode: 'autre', notes: null })
    expect(abimee).toMatchObject({ nom: '', personne: 'nom:', chantierId: '', chantier: '', date: '', arrivee: '', depart: '', pause: null, heures: 0, methode: 'manuel', notes: '' })
  })

  it('un pointage au nom seul retrouve la fiche de ce nom, sans la casse', () => {
    expect(suivis({ membreId: '', employe: ' ana reis ' })[0].personne).toBe('m1')
  })

  it('un nom porté par deux fiches n’en choisit aucune', () => {
    expect(suivis({ membreId: '', employe: 'Homonyme' })[0].personne).toBe('nom:homonyme')
  })

  it('range du plus récent au plus ancien, puis par nom et par heure', () => {
    const rangees = suivis({ id: 'a', date: '2030-12-10' }, { id: 'b', employe: 'Rui Lopes' }, { id: 'c', heureArrivee: '13:00' }, { id: 'd' })
    expect(rangees.map(({ id }) => id)).toEqual(['d', 'c', 'b', 'a'])
  })
})

describe('liste coupée par le serveur', () => {
  const lus = () => suivis({ date: '2030-12-02' }, { date: '2030-12-05' }, { date: '' })

  it('entière, elle ne laisse aucun doute', () => {
    expect(complets(lus(), false)).toBeNull()
    expect(periodeLue('2000-01-01', null)).toBe(true)
  })

  it('coupée, son jour le plus ancien peut être incomplet', () => {
    const depuis = complets(lus(), true)
    expect([depuis, periodeLue('2030-12-02', depuis), periodeLue('2030-12-03', depuis)]).toEqual(['2030-12-02', false, true])
  })
})

describe('jours et semaines', () => {
  it('le dernier jour pointé ne dépasse pas aujourd’hui', () => {
    expect(dernierJourPointe(suivis({ date: '2030-12-10' }, { date: '2030-12-12' }, { date: 'abc' }), JOUR)).toBe('2030-12-10')
  })

  it('sans pointage, pas de dernier jour', () => {
    expect(dernierJourPointe([], JOUR)).toBeNull()
  })

  it('compte les heures du lundi au dimanche', () => {
    const pointages = suivis({ date: '2030-12-08' }, { date: LUNDI, heuresTravaillees: 7.5 }, { heuresTravaillees: 4 }, { heuresTravaillees: 3 }, { date: '2030-12-15', heuresTravaillees: 1 }, { date: '2030-12-16' })
    expect(heuresParJour(pointages, LUNDI)).toEqual([7.5, 0, 7, 0, 0, 0, 1])
  })

  it('une période compte ses deux bornes', () => {
    expect(entre(suivis({ date: LUNDI }, { date: '2030-12-15' }, { date: '2030-12-16' }), LUNDI, '2030-12-15')).toHaveLength(2)
  })

  it('une somme de décimales reste au centième', () => {
    expect(heuresDe(suivis({ heuresTravaillees: 0.1 }, { heuresTravaillees: 0.2 }))).toBe(0.3)
  })

  it('résume la semaine de chacun ; deux homonymes ne se confondent pas', () => {
    const pointages = suivis({ employe: 'Homonyme', membreId: 'm4', heuresTravaillees: 2 }, { employe: 'Homonyme', membreId: 'm3', heuresTravaillees: 5 }, { date: LUNDI })
    expect(semaineParPersonne(pointages, LUNDI).map(({ personne, jours, total }) => [personne, jours[0], jours[2], total])).toEqual([
      ['m1', 8, 0, 8], ['m4', 0, 2, 2], ['m3', 0, 5, 5],
    ])
  })

  it('les derniers jours pointés sont distincts, passés et lus en entier', () => {
    const pointages = suivis({ date: '2030-12-01' }, { date: '2030-12-02' }, { date: '2030-12-02' }, { date: '2030-12-10' }, {}, { date: '2030-12-12' })
    expect(derniersJoursPointes(pointages, 2, JOUR, null)).toEqual(['2030-12-10', JOUR])
    expect(derniersJoursPointes(pointages, 10, JOUR, '2030-12-01')).toEqual(['2030-12-02', '2030-12-10', JOUR])
  })
})

describe('journée de chacun', () => {
  it('réunit les pointages d’une personne, du premier au dernier', () => {
    const [journee, ...reste] = journeesDu(suivis({ heureArrivee: '13:00', chantierId: 'c2', heuresTravaillees: 4 }, { heuresTravaillees: 3.5 }), JOUR, ({ chantier }) => chantier)
    expect(reste).toHaveLength(0)
    expect([journee.pointages.map(({ chantierId }) => chantierId), journee.heures]).toEqual([['c1', 'c2'], 7.5])
  })

  it('se range par chantier puis par nom', () => {
    const pointages = suivis({ employe: 'Zoe', membreId: 'z' }, { employe: 'Rui Lopes', membreId: 'm2', chantier: 'Atelier' }, {})
    expect(journeesDu(pointages, JOUR, ({ chantier }) => chantier).map(({ nom }) => nom)).toEqual(['Rui Lopes', 'Ana Reis', 'Zoe'])
  })
})

describe('chantiers', () => {
  it('additionne les heures de chaque chantier, le plus gros d’abord, sans ceux à zéro heure', () => {
    const pointages = suivis({ heuresTravaillees: 3 }, { chantierId: 'c2', heuresTravaillees: 9 }, { heuresTravaillees: 4 }, { chantierId: 'c3', heuresTravaillees: 0 })
    expect(heuresParChantier(pointages).map(({ cle, heures }) => [cle, heures])).toEqual([['c2', 9], ['c1', 7]])
  })

  it('sans fiche, un chantier se reconnaît à son nom', () => {
    expect(heuresParChantier(suivis({ chantierId: '', chantier: 'Toit' }, { chantierId: '', chantier: 'toit ' }))[0]).toMatchObject({ cle: 'nom:toit', heures: 16 })
  })

  it('le coût compte les heures de chacun à son prix ; une personne sans coût connu reste à part', () => {
    const [chantier] = coutParChantier(suivis({}, { employe: 'Rui Lopes', membreId: 'm2', heuresTravaillees: 5 }), PERSONNES)
    expect([chantier.heures, chantier.cout, chantier.heuresSansCout]).toEqual([13, 160, 5])
  })

  it('un chantier sans aucun coût connu n’est pas gratuit, et vient en dernier', () => {
    const couts = coutParChantier(suivis({ chantierId: 'c2', membreId: 'm2', heuresTravaillees: 90 }, { heuresTravaillees: 1 }), PERSONNES)
    expect(couts.map(({ cle, cout }) => [cle, cout])).toEqual([['c1', 20], ['c2', null]])
  })
})

describe('état d’un pointage', () => {
  it.each([
    ['fermé avec des heures', {}, 'conforme'],
    ['fermé sans heures ni remarque', { heuresTravaillees: 0 }, null],
    ['ouvert aujourd’hui', { heureDepart: '', heuresTravaillees: 0 }, 'en_cours'],
    ['resté ouvert un jour précédent', { heureDepart: '', heuresTravaillees: 0, date: '2030-12-10' }, 'a_regulariser'],
    ['refermé par le serveur', { heuresTravaillees: 0, notes: NOTE_A_REGULARISER }, 'a_regulariser'],
    ['en double', { heuresTravaillees: 0, notes: NOTE_DOUBLON }, 'a_regulariser'],
    ['terminé après une coupure du GPS', { notes: NOTE_DEPART_APRES_COUPURE }, 'a_verifier'],
  ])('%s', (_, champs, etat) => {
    expect(etatDuPointage(suivis(champs)[0], JOUR)).toBe(etat)
  })

  it('sans date lisible, un pointage ouvert n’est ni en cours ni en retard', () => {
    expect(etatDuPointage(suivis({ heureDepart: '', date: 'illisible' })[0], JOUR)).toBeNull()
  })

  it('compte les sorties à régulariser', () => {
    expect(aRegulariser(suivis({}, { heureDepart: '' }, { heureDepart: '', date: LUNDI }), JOUR)).toHaveLength(1)
  })
})
