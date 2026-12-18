// Notes du devis d'une société BTP prérempli depuis un ordre de mission (lib/btp/notes-ordre-de-mission.ts), 03/12/2026 :
// visibles par le client sur le PDF, dans la langue des documents de la société, date souhaitée en jj/mm/aaaa. Avant :
// « Mission : … / Lieu d'intervention : … / Date souhaitée : sábado, 20 de dezembro de 2026 » mêlant les deux langues.
// Données fictives.
import { describe, expect, it } from 'vitest'
import { notesOrdreDeMission } from '@/lib/btp/notes-ordre-de-mission'

const MISSION = { titre: 'Fuite toiture', description: 'Infiltration sous la toiture', adresse: '1 rue Exemple, Porto', date_souhaitee: '2026-12-20' }

describe('notes d\'un ordre de mission', () => {
  it('français : objet, lieu, date souhaitée en jj/mm/aaaa', () => {
    expect(notesOrdreDeMission(MISSION, 'fr')).toBe('Mission : Infiltration sous la toiture\nLieu d\'intervention : 1 rue Exemple, Porto\nDate souhaitée : 20/12/2026')
  })

  it('portugais', () => {
    expect(notesOrdreDeMission(MISSION, 'pt')).toBe('Missão: Infiltration sous la toiture\nLocal de intervenção: 1 rue Exemple, Porto\nData pretendida: 20/12/2026')
  })

  it('sans adresse ni date : la mission seule ; titre à défaut de description', () => {
    expect(notesOrdreDeMission({ titre: 'Fuite toiture' }, 'pt')).toBe('Missão: Fuite toiture')
    expect(notesOrdreDeMission({ titre: 'Fuite toiture', date_souhaitee: 'pas une date' }, 'fr')).toBe('Mission : Fuite toiture')
  })
})
