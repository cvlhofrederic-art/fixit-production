/** Chantiers décrits pour les écrans qui les montrent sans les modifier (Outillage, planning, agenda). Seules les lectures sont simulées. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr', tables: {} as Record<string, Record<string, unknown>>, clients: [] as unknown[] }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: ({ table }: { table: string }) => ({ items: [], loading: false, error: null, coupee: false, ...etat.tables[table] }),
}))
vi.mock('@/hooks/dashboard/useClients', () => ({ useClients: ({ artisan }: { artisan: unknown }) => ({ clients: artisan ? etat.clients : [] }) }))

import { useObrasDecrites } from '@/components/dashboard/final/commun/useObrasDecrites'
import { ferme, toutOuvrir } from '../helpers/ecran-final'

type Entree = Parameters<typeof useObrasDecrites>[0]

const CHEF = { id: 'm-1', prenom: 'Rui', nom: 'Exemplo', type_compte: 'chef_chantier', actif: true }
/** Fin le lundi 30 novembre : nous sommes le jeudi 3 décembre, et le mardi 1er est férié au Portugal seulement. */
const OBRA = {
  id: 'o-1', titre: 'Obra Alfa', client: 'Cliente Alfa', statut: 'En cours', dateDebut: '2026-11-16', dateFin: '2026-11-30', membres_ids: ['m-1'], created_at: '2026-01-02T09:00:00Z',
}

const lire = (plus: Partial<Entree> = {}, langue = 'pt') => {
  const artisan = { id: 'fiche-1', user_id: 'compte-1', language: langue } as unknown as Entree['artisan']
  return renderHook(() => useObrasDecrites({ artisan, droits: toutOuvrir, documents: [], ...plus })).result.current
}
const chantier = (plus: Partial<Entree> = {}, langue?: string) => lire(plus, langue).chantiers.get('o-1')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 3, 10, 0, 0) })
  etat.locale = 'fr'
  etat.clients = [{ name: 'Cliente Alfa', phone: '910 000 001' }]
  etat.tables = { chantiers: { items: [OBRA] }, membres: { items: [CHEF] }, equipes: { items: [{ nom: 'Equipa Norte', chantierId: 'o-1' }] } }
})
afterEach(() => { vi.useRealTimers() })

describe('chantiers décrits', () => {
  it('numéro, chef, équipe et téléphone du client', () => {
    expect(chantier()).toMatchObject({ numero: 'CH-001', chef: 'Rui Exemplo', equipe: 'Equipa Norte', telephone: '910 000 001' })
  })

  it('le retard suit les jours fériés du pays de la société, pas la langue de l’écran', () => {
    expect(chantier({}, 'pt')).toMatchObject({ enRetard: true, joursPerdus: 2 })
    expect(chantier({}, 'fr')).toMatchObject({ enRetard: true, joursPerdus: 3 })
  })

  it('« aucun chef » se dit seulement si tous les employés sont lus ; un ancien employé ne dirige plus', () => {
    etat.tables.membres = { items: [{ ...CHEF, actif: false }] }
    expect(chantier()?.chef).toBeNull()
    etat.tables.membres = { items: [], coupee: true }
    expect(chantier()?.chef).toBeUndefined()
    etat.tables.membres = { items: [], error: 'refus' }
    expect(chantier()?.chef).toBeUndefined()
    etat.tables.membres = { items: [], loading: true }
    expect(chantier()?.chef).toBeUndefined()
  })

  it('un compte sans les équipes ni les clients : le reste du chantier se lit quand même', () => {
    etat.tables.membres = { items: [] }
    const lu = chantier({ droits: { ouvre: (module) => module === 'chantiers', modifie: (module) => module === 'chantiers' } })
    expect(lu).toMatchObject({ numero: 'CH-001', titre: 'Obra Alfa' })
    expect([lu?.chef, lu?.telephone]).toEqual([undefined, undefined])
  })

  it('liste partielle : les chantiers se montrent, sans numéro', () => {
    const { chantiers, toutesLesObras } = lire({ droits: ferme({ modules: ['chantiers'] }) })
    expect(toutesLesObras).toBe('ferme')
    expect(chantiers.get('o-1')).toMatchObject({ titre: 'Obra Alfa', numero: undefined })
  })
})
