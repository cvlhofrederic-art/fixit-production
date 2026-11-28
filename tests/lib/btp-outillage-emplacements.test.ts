// tests/lib/btp-outillage-emplacements.test.ts — où se trouve un outil ou un véhicule (règles pures, 28/11/2026).

import { describe, expect, it } from 'vitest'
import {
  DEPOT, champsDe, chantierReel, colonnesDe, contenuDe, emplacementDe, emplacementDemande, emplacementDesChamps,
  emplacementDuChoix, memeEmplacement, pointPourEcran, pointSchema, refusDestination, surLeChantier, valeurChoix,
  type Emplacement,
} from '@/lib/btp/outillage-emplacements'

const CHANTIER = '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a01'
const AUTRE_CHANTIER = '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a02'
const POINT = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01'

interface E { id: string; type: 'outil' | 'vehicule'; chantierId: string | null; pointId: string | null; viaturaId: string | null; surPlaceDepuis: string }
const el = (id: string, type: E['type'], ou: Partial<E> = {}, depuis = '2026-11-20'): E =>
  ({ id, type, chantierId: null, pointId: null, viaturaId: null, surPlaceDepuis: depuis, ...ou })

describe('emplacement d’un élément', () => {
  it('lu des trois champs : dépôt quand aucun n’est rempli ; aller-retour par les colonnes', () => {
    expect(emplacementDe({ chantierId: null, pointId: null, viaturaId: null })).toEqual(DEPOT)
    for (const e of [DEPOT, { type: 'chantier', id: CHANTIER }, { type: 'point', id: POINT }, { type: 'viatura', id: 'v1' }] as Emplacement[]) {
      expect(emplacementDe(champsDe(e))).toEqual(e)
    }
    expect(colonnesDe({ type: 'point', id: POINT })).toEqual({ chantier_id: null, point_id: POINT, viatura_id: null })
    expect(colonnesDe(DEPOT)).toEqual({ chantier_id: null, point_id: null, viatura_id: null })
  })

  it('un seul endroit : deux champs remplis sont refusés', () => {
    expect(emplacementDesChamps({ chantierId: CHANTIER, pointId: POINT })).toBe('plusieurs')
    expect(emplacementDesChamps({ chantierId: null, viaturaId: 'v1' })).toEqual({ type: 'viatura', id: 'v1' })
    expect(emplacementDesChamps({})).toEqual(DEPOT)
  })

  it('même emplacement', () => {
    expect(memeEmplacement(DEPOT, { type: 'depot' })).toBe(true)
    expect(memeEmplacement({ type: 'chantier', id: CHANTIER }, { type: 'chantier', id: CHANTIER })).toBe(true)
    expect(memeEmplacement({ type: 'chantier', id: CHANTIER }, { type: 'point', id: CHANTIER })).toBe(false)
    expect(memeEmplacement(DEPOT, { type: 'chantier', id: CHANTIER })).toBe(false)
  })

  it('un écran d’avant le 28/11 (sans pointId ni viaturaId) ne ramène pas au dépôt ce qui est à un point ou dans un véhicule', () => {
    const auPoint: Emplacement = { type: 'point', id: POINT }
    expect(emplacementDemande({ chantierId: null }, auPoint)).toEqual(auPoint)
    expect(emplacementDemande({ chantierId: null }, { type: 'viatura', id: 'v1' })).toEqual({ type: 'viatura', id: 'v1' })
    // Il peut toujours l'envoyer sur un chantier, et l'écran d'aujourd'hui peut le ramener au dépôt.
    expect(emplacementDemande({ chantierId: CHANTIER }, auPoint)).toEqual({ type: 'chantier', id: CHANTIER })
    expect(emplacementDemande({ chantierId: null, pointId: null, viaturaId: null }, auPoint)).toEqual(DEPOT)
    expect(emplacementDemande({ chantierId: null }, { type: 'chantier', id: CHANTIER })).toEqual(DEPOT)
  })

  it('choix d’un <select> : aller-retour, valeur inconnue refusée', () => {
    for (const e of [DEPOT, { type: 'chantier', id: CHANTIER }, { type: 'point', id: POINT }, { type: 'viatura', id: 'v1' }] as Emplacement[]) {
      expect(emplacementDuChoix(valeurChoix(e))).toEqual(e)
    }
    expect(emplacementDuChoix('')).toBeNull()
    expect(emplacementDuChoix('garage:x')).toBeNull()
    expect(emplacementDuChoix('chantier:')).toBeNull()
  })
})

describe('ce qui est sur un chantier', () => {
  const carrinha = el('v1', 'vehicule', { chantierId: CHANTIER }, '2026-11-25')
  const berbequim = el('o1', 'outil', { viaturaId: 'v1' }, '2026-11-20')
  const martelo = el('o2', 'outil', { viaturaId: 'v1' }, '2026-11-26')
  const betoneira = el('o3', 'outil', { chantierId: CHANTIER })
  const escadote = el('o4', 'outil', { chantierId: AUTRE_CHANTIER })
  const noPonto = el('o5', 'outil', { pointId: POINT })
  const orfao = el('o6', 'outil', { viaturaId: 'disparue' })
  const tous = [carrinha, berbequim, martelo, betoneira, escadote, noPonto, orfao]

  it('les éléments du chantier et les outils rangés dans son véhicule, rien d’autre', () => {
    expect(surLeChantier(tous, CHANTIER).map(e => e.id)).toEqual(['v1', 'o1', 'o2', 'o3'])
    expect(surLeChantier(tous, AUTRE_CHANTIER).map(e => e.id)).toEqual(['o4'])
  })

  it('arrivé sur place : la plus tardive des deux dates (rangé dans le véhicule, véhicule arrivé)', () => {
    const sur = Object.fromEntries(surLeChantier(tous, CHANTIER).map(e => [e.id, e.surPlaceDepuis]))
    expect(sur).toEqual({ v1: '2026-11-25', o1: '2026-11-25', o2: '2026-11-26', o3: '2026-11-20' })
  })

  it('le véhicule part au dépôt : ses outils partent avec lui', () => {
    const auDepot = { ...carrinha, chantierId: null }
    expect(surLeChantier([auDepot, berbequim, martelo, betoneira], CHANTIER).map(e => e.id)).toEqual(['o3'])
    const parId = new Map([auDepot, berbequim].map(e => [e.id, e]))
    expect(chantierReel(berbequim, parId)).toBeNull()
  })

  it('un outil dont le véhicule a disparu du répertoire n’est sur aucun chantier', () => {
    expect(chantierReel(orfao, new Map(tous.map(e => [e.id, e])))).toBeNull()
  })

  it('contenu d’un véhicule : ses outils seulement', () => {
    expect(contenuDe(tous, 'v1').map(e => e.id)).toEqual(['o1', 'o2'])
    expect(contenuDe(tous, 'o3')).toEqual([])
  })
})

describe('destination refusée', () => {
  const carrinha = { id: 'v1', type: 'vehicule' as const }
  it('jamais un véhicule dans un véhicule ; le véhicule de destination doit en être un, au répertoire', () => {
    expect(refusDestination({ type: 'viatura', id: 'v1' }, [{ id: 'o1', type: 'outil' }], carrinha)).toBeNull()
    expect(refusDestination({ type: 'viatura', id: 'v1' }, [{ id: 'v2', type: 'vehicule' }], carrinha)).toBe('viatura_dans_viatura')
    expect(refusDestination({ type: 'viatura', id: 'v1' }, [{ id: 'o1', type: 'outil' }], null)).toBe('viatura_introuvable')
    expect(refusDestination({ type: 'viatura', id: 'o9' }, [{ id: 'o1', type: 'outil' }], { id: 'o9', type: 'outil' })).toBe('viatura_introuvable')
    expect(refusDestination(DEPOT, [{ id: 'v2', type: 'vehicule' }], null)).toBeNull()
  })
})

describe('point nommé', () => {
  it('nom obligatoire (espaces retirés), adresse facultative ; bornes de la migration', () => {
    expect(pointSchema.parse({ nom: '  Armazém de Águeda ', adresse: '  ' })).toEqual({ nom: 'Armazém de Águeda', adresse: null })
    expect(pointSchema.safeParse({ nom: '   ' }).success).toBe(false)
    expect(pointSchema.safeParse({ nom: 'x'.repeat(121) }).success).toBe(false)
    expect(pointSchema.safeParse({ nom: 'X', adresse: 'x'.repeat(301) }).success).toBe(false)
  })

  it('lu en base', () => {
    expect(pointPourEcran({ id: POINT, nom: 'Estaleiro', adresse: '' })).toEqual({ id: POINT, nom: 'Estaleiro', adresse: null })
    expect(pointPourEcran({ id: 1, nom: 'X' })).toBeNull()
  })
})
