/**
 * Étapes du guide de démarrage de l'Aide (hooks/dashboard/useGuideDemarrage) : « à compléter » ne s'annonce que si la liste a
 * été lue en entier et qu'elle est vraiment vide. Seules les réponses du serveur et le navigateur sont simulés.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const h = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>, enLecture: [] as string[], enEchec: [] as string[], coupees: [] as string[],
  reponses: {} as Record<string, unknown>, refus: [] as string[], demandes: [] as string[], fiche: { data: null as unknown, error: null as unknown }, sauvegarde: null as unknown,
}))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: ({ table }: { table: string }) => ({
    items: h.tables[table] ?? [], loading: h.enLecture.includes(table), error: h.enEchec.includes(table) ? 'Erreur' : null, coupee: h.coupees.includes(table), refresh: vi.fn(),
  }),
}))
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: async (adresse: string) => {
    const route = adresse.split('?', 1)[0]
    h.demandes.push(adresse)
    const corps = h.reponses[route]
    const refusee = h.refus.includes(route)
    return { ok: !refusee, status: refusee ? 500 : 200, json: async () => corps }
  },
}))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'jeton-essai' }))
vi.mock('@/lib/supabase', () => ({
  supabase: { from: (table: string) => { h.demandes.push(table); return { select: () => ({ eq: () => ({ single: async () => h.fiche }) }) } } },
}))

import { useGuideDemarrage, type EntreeGuide } from '@/hooks/dashboard/useGuideDemarrage'

const PAIEMENT = '/api/artisan-payment-info', COMPTES = '/api/pro/team', CLIENTS = '/api/artisan-clients'
const CLE_CLIENTS = 'fixit_manual_clients_fiche-1', CLE_CATALOGUE = 'fixit_prestations_btp_v5_fiche-1'
const COMPLETE = {
  id: 'fiche-1', user_id: 'compte-1', email: 'essai@example.test', phone: '1', bio: 'Présentation', rcs_number: 'R1', ape_code: 'A1', share_capital: '1',
  tva_intra: 'T1', insurance_number: 'P1', mediator_name: 'M',
}
const DEVIS = { id: 'd1', docType: 'devis', docNumber: 'DEV-1', status: 'envoye' }
const VIREMENT = { paiement_modes: [{ type: 'virement', iban: 'XX00', actif: true }] }
const FICHE_REMPLIE = { data: { intervention_zones: { cities: ['Ville'] }, conditions_intervention: { visite: 'gratuite' } }, error: null }
const prestation = (max: unknown, type = 'prest') => ({ id: 1, name: 'Pose', type, price: { min: 0, max } })
const EN_PANNE = { members: [{ role: 'OUVRIER' }] }
const INCONNUES = { profil: 'inconnu', equipe: 'inconnu', catalogue: 'inconnu', devis: 'inconnu', chantier: 'inconnu' }

const droits = (...fermes: string[]) => ({ ouvre: (ecran: string) => !fermes.includes(ecran), modifie: (module: string) => !fermes.includes(module) })
const garder = (cle: string, liste: unknown) => localStorage.setItem(cle, JSON.stringify(liste))
const lire = async (plus: Partial<Record<keyof EntreeGuide, unknown>> = {}) => {
  const entree = { artisan: COMPLETE, droits: droits(), documents: [DEVIS], lectureDocuments: 'faite', relireDocuments: vi.fn(), ...plus } as unknown as EntreeGuide
  const vue = renderHook((recue: EntreeGuide) => useGuideDemarrage(recue), { initialProps: entree })
  await act(async () => { await new Promise((fini) => { setTimeout(fini, 0) }) })
  return { etats: vue.result.current, vue, entree }
}

beforeEach(() => {
  localStorage.clear()
  Object.assign(h, {
    tables: { membres: [{ id: 'm1', type_compte: 'ouvrier' }], chantiers: [{ id: 'o1' }] }, enLecture: [], enEchec: [], coupees: [], refus: [], demandes: [], fiche: FICHE_REMPLIE,
    reponses: { [PAIEMENT]: VIREMENT, [COMPTES]: { members: [{ role: 'GERANT' }, { role: 'OUVRIER' }] }, [CLIENTS]: { clients: [] } }, sauvegarde: { entries: {} },
  })
  garder(CLE_CLIENTS, [{ id: 'c1', name: 'Client' }])
  garder(CLE_CATALOGUE, [prestation(10)])
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: h.sauvegarde !== null, status: h.sauvegarde === null ? 500 : 200, json: async () => h.sauvegarde })))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Guide de démarrage : état des étapes', () => {
  it('société qui a tout fait : cinq étapes faites', async () => {
    const { etats } = await lire()
    expect(etats).toEqual({ profil: 'fait', equipe: 'fait', catalogue: 'fait', devis: 'fait', chantier: 'fait' })
  })

  it('société toute neuve, listes lues et vides : cinq étapes à compléter', async () => {
    localStorage.clear()
    Object.assign(h, { tables: {}, reponses: { [PAIEMENT]: {}, [COMPTES]: { members: [{ role: 'GERANT' }] }, [CLIENTS]: { clients: [] } } })
    const { etats } = await lire({ documents: [] })
    expect(new Set(Object.values(etats))).toEqual(new Set(['à compléter']))
  })

  it('compte qui n\'ouvre rien : aucun état ; profil, comptes, clients et catalogue ne sont pas demandés', async () => {
    const { etats } = await lire({ droits: { ouvre: () => false, modifie: () => false } })
    expect(etats).toEqual(INCONNUES)
    expect(h.demandes).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('serveur en panne : aucun état, jamais « à compléter »', async () => {
    localStorage.clear()
    Object.assign(h, { tables: {}, enEchec: ['membres', 'chantiers'], refus: [PAIEMENT, COMPTES, CLIENTS], sauvegarde: null })
    const { etats } = await lire({ documents: [], lectureDocuments: 'en échec' })
    expect(etats).toEqual(INCONNUES)
    expect(console.warn).toHaveBeenCalled()
  })

  it('réponses qui ne sont pas des listes : aucun état', async () => {
    localStorage.clear()
    Object.assign(h, { tables: { chantiers: [{ id: 'o1' }] }, reponses: { [PAIEMENT]: null, [COMPTES]: { members: 'x' }, [CLIENTS]: {} } })
    const { etats } = await lire({ droits: droits('equipes') })
    expect(etats).toEqual({ ...INCONNUES, devis: 'fait', chantier: 'fait' })
  })

  it('pendant les lectures : aucun état ; ils arrivent ensuite', async () => {
    Object.assign(h, { tables: {}, enLecture: ['membres', 'chantiers'] })
    const { result } = renderHook(() => useGuideDemarrage({ artisan: COMPLETE, droits: droits(), documents: [], lectureDocuments: 'en cours', relireDocuments: vi.fn() } as unknown as EntreeGuide))
    expect(result.current).toEqual(INCONNUES)
    await act(async () => { await new Promise((fini) => { setTimeout(fini, 0) }) })
    expect(result.current).toMatchObject({ profil: 'fait', catalogue: 'fait', devis: 'inconnu', chantier: 'inconnu' })
  })
})

describe('Guide de démarrage : profil', () => {
  it('une seule rubrique vide suffit : à compléter', async () => {
    const { etats } = await lire({ artisan: { ...COMPLETE, mediator_name: '' } })
    expect(etats.profil).toBe('à compléter')
  })

  it('zones ou conditions refusées par la base, ou profil en lecture seule : aucun état', async () => {
    h.fiche = { ...FICHE_REMPLIE, error: { message: 'refus' } }
    expect((await lire()).etats.profil).toBe('inconnu')
    h.fiche = FICHE_REMPLIE
    expect((await lire({ droits: droits('settings') })).etats.profil).toBe('inconnu')
  })

  it('compte invité qui n\'a reçu que l\'en-tête de la fiche : ses champs absents ne sont pas vides', async () => {
    const enTete = { id: 'compte-2', user_id: 'compte-1', company_name: 'Société Exemple', logo_url: null, language: 'fr', legal_form: 'SARL', fiche_societe_id: 'fiche-1' }
    expect((await lire({ artisan: enTete })).etats.profil).toBe('inconnu')
  })

  it('compte invité : zones et conditions de sa société, sans lire la fiche en base', async () => {
    const invite = { ...COMPLETE, fiche_societe_id: 'fiche-1', id: 'compte-2', intervention_zones: { regions: ['Région'] }, conditions_intervention: { rapport_assurance: true } }
    expect((await lire({ artisan: invite })).etats.profil).toBe('fait')
    expect(h.demandes).not.toContain('profiles_artisan')
    expect((await lire({ artisan: { ...invite, intervention_zones: null } })).etats.profil).toBe('à compléter')
  })
})

describe('Guide de démarrage : équipe', () => {
  const equipe = async (membres: unknown[], comptes: unknown, fermes: string[] = []) => {
    Object.assign(h, { tables: { membres } })
    h.reponses[COMPTES] = comptes
    h.refus = comptes === EN_PANNE ? [COMPTES] : []
    return (await lire({ droits: droits(...fermes) })).etats.equipe
  }
  it('le gérant seul, son compte et sa fiche d\'employé : à compléter', async () => {
    expect(await equipe([{ id: 'm1', type_compte: 'gerant' }, null], { members: [{ role: 'GERANT' }, null, {}] })).toBe('à compléter')
  })
  it('une autre personne d\'un côté ou de l\'autre suffit, même si l\'autre liste manque', async () => {
    expect(await equipe([], { members: [{ role: 'COMPTABLE' }] })).toBe('fait')
    expect(await equipe([{ id: 'm2', type_compte: 'chef_chantier' }], EN_PANNE)).toBe('fait')
  })
  it('personne dans la liste lue, l\'autre fermée ou en panne : on ne sait pas', async () => {
    expect(await equipe([], EN_PANNE)).toBe('inconnu')
    expect(await equipe([], { members: [] }, ['gestion_comptes'])).toBe('inconnu')
    expect(await equipe([{ id: 'm2', type_compte: 'ouvrier' }], { members: [{ role: 'GERANT' }] }, ['equipes'])).toBe('inconnu')
  })
})

describe('Guide de démarrage : clients et catalogue', () => {
  const catalogue = async (clients: unknown, prestations: unknown) => {
    localStorage.clear()
    if (clients !== undefined) garder(CLE_CLIENTS, clients)
    if (prestations !== undefined) garder(CLE_CATALOGUE, prestations)
    return (await lire()).etats.catalogue
  }
  it('il faut un client et une prestation avec un prix ; un matériau n\'en est pas une', async () => {
    expect(await catalogue([], [prestation(10)])).toBe('à compléter')
    expect(await catalogue([{ id: 'c1' }], [])).toBe('à compléter')
    expect(await catalogue([{ id: 'c1' }], [prestation(0), prestation('x'), prestation(10, 'mat'), null, { type: 'prest', price: null }])).toBe('à compléter')
    expect(await catalogue([{ id: 'c1' }], [{ ...prestation(0), price: { min: 5, max: 0 } }])).toBe('fait')
  })
  it('un client qui a un compte compte aussi', async () => {
    h.reponses[CLIENTS] = { clients: [{ id: 'u1' }] }
    expect(await catalogue([], [prestation(10)])).toBe('fait')
  })
  it('nouvel appareil : la sauvegarde en ligne répond à la place du navigateur ; muette, on ne sait pas', async () => {
    h.sauvegarde = { entries: { [CLE_CLIENTS]: [{ id: 'c1' }], [CLE_CATALOGUE]: [prestation(10)] } }
    expect(await catalogue(undefined, undefined)).toBe('fait')
    h.sauvegarde = null
    expect(await catalogue(undefined, undefined)).toBe('inconnu')
  })
  it('compte invité : ses listes à lui ne disent rien de celles de la société, et ne sont pas demandées', async () => {
    expect((await lire({ artisan: { ...COMPLETE, id: 'compte-2', fiche_societe_id: 'fiche-1' } })).etats.catalogue).toBe('inconnu')
    expect(fetch).not.toHaveBeenCalled()
    expect(h.demandes.some((adresse) => adresse.startsWith(CLIENTS))).toBe(false)
  })
  it('un module fermé : on ne sait pas', async () => {
    expect((await lire({ droits: droits('motifs') })).etats.catalogue).toBe('inconnu')
    expect((await lire({ droits: droits('clients') })).etats.catalogue).toBe('inconnu')
  })
})

describe('Guide de démarrage : devis et chantiers', () => {
  it('un brouillon, une facture ou une ligne abîmée n\'est pas un devis émis', async () => {
    const autres = [{ ...DEVIS, status: 'brouillon' }, { ...DEVIS, docNumber: 'BR-1' }, { ...DEVIS, docType: 'facture' }, null, 'x']
    expect((await lire({ documents: autres })).etats.devis).toBe('à compléter')
    expect((await lire({ documents: [...autres, DEVIS] })).etats.devis).toBe('fait')
  })
  it('base en panne : la copie du navigateur ne suffit pas ; devis fermés : aucun état', async () => {
    const { vue, entree } = await lire({ lectureDocuments: 'en cours' })
    vue.rerender({ ...entree, lectureDocuments: 'en échec' })
    expect(vue.result.current.devis).toBe('inconnu')
    vue.rerender({ ...entree, lectureDocuments: 'faite' })
    expect(vue.result.current.devis).toBe('fait')
    expect((await lire({ droits: droits('devis') })).etats.devis).toBe('inconnu')
  })
  it('compte invité : une liste sans devis ne prouve rien, la page la vide pendant une relecture', async () => {
    const invite = { ...COMPLETE, id: 'compte-2', fiche_societe_id: 'fiche-1' }
    expect((await lire({ artisan: invite, documents: [] })).etats.devis).toBe('inconnu')
    expect((await lire({ artisan: invite })).etats.devis).toBe('fait')
  })
  it('chantiers : liste vide, coupée, en panne ou fermée', async () => {
    h.tables = { chantiers: [null] }
    expect((await lire()).etats.chantier).toBe('à compléter')
    h.tables = { chantiers: [{ id: 'o1' }] }
    h.coupees = ['chantiers']
    expect((await lire()).etats.chantier).toBe('inconnu')
    h.coupees = []
    expect((await lire({ droits: droits('chantiers') })).etats.chantier).toBe('inconnu')
  })
})
