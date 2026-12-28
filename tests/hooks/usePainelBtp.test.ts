// tests/hooks/usePainelBtp.test.ts
//
// Données et calculs du tableau de bord BTP pro (hooks/dashboard/usePainelBtp.ts), partagés par l'écran actuel et par le
// design final. Les règles ont leurs tests (tests/lib/btp-accueil.test.ts), l'écran actuel aussi
// (tests/components/home-section-btp.test.tsx) : ici, ce que le hook rassemble et ce qu'il ne calcule pas hors société.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  enLecture: '' as string,
  vide: [] as unknown[],
  appels: [] as Array<{ table: string; artisanId: string; orgRole: string }>,
}))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: (options: { table: string; artisanId: string; orgRole: string }) => {
    etat.appels.push(options)
    return { items: etat.tables[options.table] ?? etat.vide, loading: etat.enLecture === options.table }
  },
}))
vi.mock('@/components/dashboard/btp/seguros/useSegurosAccueil', () => ({
  useSegurosAccueil: (actif: boolean) => (actif ? { seguros: [] } : null),
}))

import { usePainelBtp, type EntreePainelBtp } from '@/hooks/dashboard/usePainelBtp'

const artisan = { id: 'fiche-1', user_id: 'compte-1' } as EntreePainelBtp['artisan']
const demandes = [{ id: 'd1', notes: 'Client: Ana' }, { id: 'd2', notes: 'Client: Rui' }] as EntreePainelBtp['demandes']
const documents = [
  { docType: 'devis', status: 'brouillon', clientName: 'Rui' },
  { docType: 'devis', status: 'brouillon', clientName: 'Eva' },
  { docType: 'devis', status: 'brouillon', clientName: 'Gil' },
] as EntreePainelBtp['documents']

const lire = (orgRole = 'pro_societe', plus: Partial<EntreePainelBtp> = {}) =>
  renderHook(() => usePainelBtp({ artisan, orgRole, demandes, documents, pays: 'PT', ...plus })).result.current

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10, 0) })
  etat.enLecture = ''
  etat.appels = []
  etat.tables = {
    chantiers: [
      { id: 'c1', client: 'Ana', statut: 'En cours', dateDebut: '2026-12-01', dateFin: '2026-12-11' },
      { id: 'c2', client: 'Rui', statut: 'En attente', dateDebut: '2027-01-04', dateFin: '2027-01-29' },
      { id: 'c3', client: 'Ana', statut: 'Terminé', dateDebut: '2026-10-01', dateFin: '2026-10-30' },
    ],
    membres: [{ id: 'm1', actif: true }, { id: 'm2', actif: false }, { id: 'm3' }],
    depenses: [{ id: 'x1', amount: 10.5 }, { id: 'x2', amount: '4.5' }, { id: 'x3' }],
    situations: [{ id: 's1', statut: 'validée' }, { id: 's2', statut: 'payée' }, { id: 's3', statut: 'brouillon' }],
  }
  localStorage.setItem('fixit_messagerie_convs_fiche-1', JSON.stringify([{ unread_count: 2, client_name: 'Ana' }]))
  localStorage.setItem('fixit_wallet_fiche-1', JSON.stringify({ alvara: { expiryDate: '2026-12-20' }, seguro: { expiryDate: '2028-01-01' } }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('usePainelBtp', () => {
  it('société : listes du compte principal, chiffres et alertes au complet', () => {
    const painel = lire()
    expect(etat.appels.every(a => a.artisanId === 'compte-1' && a.orgRole === 'pro_societe')).toBe(true)
    expect(painel.obrasEnCours.map(o => o.id)).toEqual(['c1'])
    expect(painel.obrasEnAttente.map(o => o.id)).toEqual(['c2'])
    expect(painel.membresActifs.map(m => m.id)).toEqual(['m1', 'm3'])
    expect(painel).toMatchObject({ totalDepenses: 15, situationsValidees: 2, nombreDeClients: 2, enLecture: false })
    expect(painel.alertes.messages).toEqual({ nombre: 2, de: 'Ana' })
    expect(painel.alertes.enRetard.map(o => o.id)).toEqual(['c1'])
    expect(painel.alertes.terminesSansFacture.map(o => o.id)).toEqual(['c3'])
    // Aucun plafond ici : chaque écran choisit combien il en montre.
    expect(painel.alertes.devisBrouillon).toHaveLength(3)
    expect(painel.alertes.demandesSansDevis.map(d => d.id)).toEqual(['d1'])
    expect(painel.alertes.conformite.map(d => [d.cle, d.expire])).toEqual([['alvara', true]])
    expect(painel.contexteSeguros).toEqual({ seguros: [] })
  })

  it('une liste encore en lecture : l’écran le sait', () => {
    for (const table of ['chantiers', 'membres', 'depenses', 'situations']) {
      etat.enLecture = table
      expect(lire().enLecture, table).toBe(true)
    }
  })

  it('jours fériés du pays demandé : le 8 décembre ne compte pas au Portugal', () => {
    vi.setSystemTime(new Date(2026, 11, 8, 10, 0))
    const obra = { id: 'c1', titre: '', client: '', statut: 'En cours', budget: '', equipe: '', dateDebut: '2026-11-02', dateFin: '2026-12-07' }
    expect(lire('pro_societe', { pays: 'PT' }).enRetard(obra)).toBe(false)
    expect(lire('pro_societe', { pays: 'FR' }).enRetard(obra)).toBe(true)
  })

  it('stockage illisible : signalé dans la console, les autres alertes restent', () => {
    const avertir = vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem('fixit_messagerie_convs_fiche-1', '{')
    const { alertes } = lire()
    expect(alertes.messages).toBeNull()
    expect(alertes.enRetard).toHaveLength(1)
    expect(avertir).toHaveBeenCalledWith(expect.stringContaining('fixit_messagerie_convs_fiche-1'), expect.any(Error))
  })

  it('entrée nulle dans les conversations gardées : l’erreur est journalisée, les autres alertes restent', () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem('fixit_messagerie_convs_fiche-1', '[null]')
    const { alertes } = lire()
    expect(alertes.conformite).toHaveLength(1)
    expect(alertes.enRetard).toHaveLength(1)
    expect(erreur).toHaveBeenCalledWith(expect.stringContaining('messages'), expect.any(Error))
  })

  it('artisan : les listes sont lues comme avant, aucune alerte ni chiffre de société', () => {
    const painel = lire('artisan')
    expect(new Set(etat.appels.map(a => a.table))).toEqual(new Set(['chantiers', 'membres', 'depenses', 'situations']))
    expect(painel.alertes).toEqual({ messages: null, enRetard: [], terminesSansFacture: [], devisBrouillon: [], demandesSansDevis: [], conformite: [] })
    expect([painel.obrasEnCours, painel.obrasEnAttente, painel.membresActifs]).toEqual([[], [], []])
    expect(painel.totalDepenses).toBe(0)
    expect(painel.contexteSeguros).toBeNull()
  })
})
