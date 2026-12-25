/**
 * Carnet du logement du client (lib/cil-utils.ts) : fin de garantie et prochain entretien à la date anniversaire
 * (23/12/2026). Les dates passaient par l'heure UTC : quand le passage à l'heure d'été ne tombe pas le même jour d'une
 * année à l'autre, l'anniversaire perdait un jour.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dansLeFuseau } from '../helpers/fuseau'
import { generateCILEntries } from '@/lib/cil-utils'
import type { Booking } from '@/lib/types'

const LIBELLES = { warrantyBiennial: 'Deux ans', warrantyAnnual: 'Un an' }
const carnet = (prestation: string, jour?: string) => generateCILEntries(
  [{ id: 'b1', status: 'completed', booking_date: jour, services: { name: prestation } } as unknown as Booking], LIBELLES,
)[0]

describe('carnet du logement, en France', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.useRealTimers() })

  it('intervention du 29 mars 2026, jour du passage à l’heure d’été : les anniversaires restent le 29 mars', () => {
    expect(carnet('Plomberie', '2026-03-29')).toMatchObject({
      date: '2026-03-29', warranty: { type: 'Deux ans', endDate: '2028-03-29' }, nextMaintenance: '2027-03-29',
    })
    expect(carnet('Peinture', '2026-03-29')).toMatchObject({ warranty: { type: 'Un an', endDate: '2027-03-29' } })
  })

  it('témoin : une date d’automne, inchangée', () => {
    expect(carnet('Peinture', '2026-10-25')).toMatchObject({ warranty: { endDate: '2027-10-25' }, nextMaintenance: '2027-10-25' })
  })

  it('intervention sans date, à 0 h 30 le 1er janvier : la date du jour', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T23:30:00Z') })
    expect(carnet('Peinture')).toMatchObject({ date: '2027-01-01', nextMaintenance: '2028-01-01' })
  })
})

describe('carnet du logement, aux Açores (une heure de retard sur l’heure UTC l’hiver)', () => {
  dansLeFuseau('Atlantic/Azores')

  it('les anniversaires gardent le jour de l’intervention', () => {
    localStorage.clear()
    expect(carnet('Peinture', '2026-12-07')).toMatchObject({ warranty: { endDate: '2027-12-07' }, nextMaintenance: '2027-12-07' })
  })
})
