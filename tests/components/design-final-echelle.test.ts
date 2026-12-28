/** Calculs d'une frise du temps du design final : période montrée, place d'un jour, week-ends et jours fériés. */
import { describe, expect, it } from 'vitest'
import { dateDeCle } from '@/lib/agenda/dates'
import {
  echelleDesMois, echelleDesSemaines, enStyle, estUnWeekEnd, jourDecale, numeroDeSemaine, periodesChomees, placeDans, type JourChome,
} from '@/components/dashboard/final/commun/echelle'

const jour = dateDeCle
const cle = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours()].join('-')

describe('période montrée', () => {
  it('en mois : du premier au dernier, avec un minimum, en passant l’année', () => {
    const { debut, jours, mois } = echelleDesMois(jour('2030-11-20'), jour('2031-02-03'), 3)
    expect([cle(debut), jours, mois.map(cle)]).toEqual(['2030-11-1-0', 120, ['2030-11-1-0', '2030-12-1-0', '2031-1-1-0', '2031-2-1-0']])
    expect(echelleDesMois(jour('2030-11-20'), jour('2030-11-25'), 3).mois).toHaveLength(3)
  })
  it('en semaines : du lundi de la première à la dernière, même quand elle finit un dimanche', () => {
    const { debut, jours, semaines } = echelleDesSemaines(jour('2030-01-02'), jour('2030-01-20'), 1)
    expect([cle(debut), jours, semaines]).toEqual(['2029-12-31-0', 21, expect.any(Array)])
    expect(semaines).toHaveLength(3)
    expect(echelleDesSemaines(jour('2030-01-02'), jour('2030-01-21'), 1).semaines).toHaveLength(4)
    expect(echelleDesSemaines(jour('2030-01-02'), jour('2030-01-03'), 4).jours).toBe(28)
  })
  it('le changement d’heure ne décale aucun jour', () => {
    expect(cle(jourDecale(jour('2030-03-30'), 2))).toBe('2030-4-1-0')
    expect(cle(jourDecale(jour('2030-10-26'), 2))).toBe('2030-10-28-0')
    expect(echelleDesMois(jour('2030-03-01'), jour('2030-03-02'), 1).jours).toBe(31)
  })
})

it('numéro ISO d’une semaine, d’après son lundi', () => {
  expect(['2029-12-31', '2030-12-23', '2030-12-30', '2026-12-28', '2027-01-04'].map((lundi) => numeroDeSemaine(jour(lundi)))).toEqual([1, 52, 1, 53, 1])
})

describe('place d’un instant', () => {
  const echelle = { debut: jour('2030-01-07'), jours: 10 }
  it('compte l’heure, et s’arrête aux bords', () => {
    expect([placeDans(echelle, jour('2030-01-07')), placeDans(echelle, new Date(2030, 0, 8, 12)), placeDans(echelle, jour('2030-01-01')), placeDans(echelle, jour('2030-03-01'))]).toEqual([0, 15, 0, 100])
  })
  it('s’écrit avec trois décimales', () => expect(enStyle(100 / 3)).toBe('33.333%'))
})

describe('jours chômés', () => {
  const feries = new Set(['2030-01-09', '2030-01-11'])
  const chome = (date: Date): JourChome | undefined => {
    if (feries.has(cle(date).split('-').slice(0, 3).map((n) => n.padStart(2, '0')).join('-'))) return 'ferie'
    return estUnWeekEnd(date) ? 'repos' : undefined
  }
  it('un week-end tient en un morceau, un jour férié garde le sien même s’il le touche', () => {
    expect(periodesChomees({ debut: jour('2030-01-07'), jours: 14 }, chome).map(({ debut, jours, ferie }) => [debut.getDate(), jours, ferie])).toEqual([[9, 1, true], [11, 1, true], [12, 2, false], [19, 2, false]])
  })
  it('une semaine sans travail se coupe au lundi', () => {
    expect(periodesChomees({ debut: jour('2030-01-07'), jours: 14 }, () => 'repos').map(({ jours }) => jours)).toEqual([7, 7])
  })
  it('sans jour chômé, rien', () => expect(periodesChomees({ debut: jour('2030-01-07'), jours: 5 }, () => undefined)).toEqual([]))
})
