// @vitest-environment node
// Fixy et le catalogue des prestations (app/api/fixy-ai/tools.ts et route.ts), règle du 18/12/2026 (« fait au mieux » de
// Frédéric). Le catalogue enregistre une fourchette : étiquette [unit:…|min:…|max:…] de la description (elle fait foi),
// minimum dans price_ht, maximum dans price_ttc. Fixy la lisait comme un prix HT et un prix TTC : sa liste et sa consigne
// montraient le maximum comme « le prix », « mets le prix à 80 € » écrivait 66,67 et 80 dans les colonnes sans
// l'étiquette (l'écran Prestations et les devis préremplis gardaient l'ancien prix), une description changée effaçait
// l'étiquette, et le prix du catalogue recopié dans amount passait pour un montant TTC dicté.
// Base et modèle simulés, données fictives.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { etat, type Ligne } from '../helpers/base-memoire-pointage'
import { coordonneesDeLaNote } from '@/lib/coordonnees-client'
import { libellePrixCatalogue, prixUniqueDuCatalogue } from '@/lib/devis-prerempli'

const ia = vi.hoisted(() => ({
  messages: [] as Array<{ role: string; content: string }>,
  reponse: { response: 'ok', actions: [] } as Record<string, unknown>,
}))

vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/base-memoire-pointage')).supabaseMemoire }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/auth-helpers', async (io) => {
  const base = await import('../helpers/base-memoire-pointage')
  return (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => base.etat.user)
})
vi.mock('@/lib/ai/relais', () => ({
  iaTexteDisponible: vi.fn(async () => true),
  appelerIA: vi.fn(async (params: { messages: Array<{ role: string; content: string }> }) => {
    ia.messages = params.messages
    return { choices: [{ message: { content: JSON.stringify(ia.reponse) } }] }
  }),
}))
vi.mock('@/lib/pending-confirmations', () => ({ storePendingConfirmation: vi.fn(), consumePendingConfirmation: vi.fn() }))

const { TOOLS } = await import('@/app/api/fixy-ai/tools')
const { POST } = await import('@/app/api/fixy-ai/route')

const FICHE = '6d1e2f3a-4b5c-4d6e-8f7a-8b9c0d1e2f01'
const AUTRE_FICHE = '6d1e2f3a-4b5c-4d6e-8f7a-8b9c0d1e2f02'
const ARTISAN = { id: '6d1e2f3a-4b5c-4d6e-8f7a-8b9c0d1e2f03', email: 'artisan@x.example', app_metadata: { role: 'artisan' } }

const prestation = (id: string, name: string, description: string, prixHt: number, prixTtc: number, artisanId = FICHE): Ligne => ({
  id, artisan_id: artisanId, name, description, price_ht: prixHt, price_ttc: prixTtc, duration_minutes: 60, active: true,
})
const ligne = (id: string) => etat.tables.services.find(s => s.id === id) as Ligne
const euros = (montant: number) => `${montant} €`

/** Message envoyé à Fixy ; rend ce que la route répond au navigateur. */
async function demander(message: string, context: Record<string, unknown> = {}, locale = 'fr') {
  const res = await POST(new NextRequest('https://vitfix.io/api/fixy-ai', {
    method: 'POST',
    headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, artisan_id: FICHE, context, locale }),
  }))
  expect(res.status).toBe(200)
  return await res.json() as {
    response: string
    actions_executed: Array<{ result: string }>
    client_actions: Array<{ type: string }>
    pending_confirmation: { description: string } | null
  }
}

/** Consigne reçue par le modèle quand le navigateur envoie ce contexte. */
async function consigne(context: Record<string, unknown>): Promise<string> {
  await demander('Quels sont mes prix ?', context)
  return ia.messages[0]?.content ?? ''
}

beforeEach(() => {
  etat.tables = {
    profiles_artisan: [{ id: FICHE, user_id: ARTISAN.id }],
    services: [
      prestation('s-unique', 'Débouchage', 'Évier ou WC [unit:forfait|min:120|max:120] [scope:mo]', 120, 120),
      prestation('s-fourchette', 'Élagage d’arbres', 'Arbres de plus de 5 m [unit:forfait|min:150|max:600] [scope:mo]', 150, 600),
      prestation('s-sur-devis', 'Recherche de fuite', '[unit:forfait|min:0|max:0] [scope:mo]', 0, 0),
      // Colonnes changées par l'ancien update_service sans l'étiquette : l'écran Prestations affiche 90 €.
      prestation('s-ecart', 'Plomberie', '[unit:heure|min:90|max:90] [scope:mo]', 66.67, 80),
      prestation('s-materiau', 'Câble 2,5 mm²', 'Rouleau [unit:forfait|min:0|max:0] [scope:mat] [cost:12|margin:30]', 0, 0),
      prestation('s-crochets', 'Pose de carrelage', 'Pose [hors fourniture] [unit:m2|min:30|max:40] [scope:mo]', 30, 40),
      prestation('s-autre', 'Débouchage', '[unit:forfait|min:50|max:50]', 50, 50, AUTRE_FICHE),
    ],
  }
  etat.user = ARTISAN
  etat.ecritures = []
  etat.tablesAbsentes = new Set()
  etat.colonnesAbsentes.clear()
  etat.pannes.clear()
  ia.messages = []
  ia.reponse = { response: 'ok', actions: [] }
})

describe('list_services : le prix que la ligne reprend, sinon la fourchette à chiffrer', () => {
  it('prix unique, fourchette, sur devis, et l’étiquette plutôt que les colonnes', async () => {
    const { success, detail } = await TOOLS.list_services.execute({}, FICHE)
    expect(success).toBe(true)
    expect(detail).toContain('✅ Débouchage — 120 € — 60min')
    expect(detail).toContain('✅ Élagage d’arbres — fourchette 150 € – 600 €, prix à chiffrer — 60min')
    expect(detail).toContain('✅ Recherche de fuite — sur devis — 60min')
    expect(detail).toContain('✅ Plomberie — 90 € — 60min')
  })
})

describe('create_service : étiquette et colonnes écrites comme l’écran des prestations', () => {
  it.each<[string, Record<string, unknown>, string, number, number]>([
    ['prix unique', { name: 'Détartrage', price_min: 90, price_max: 90 }, '[unit:forfait|min:90|max:90]', 90, 90],
    ['une seule borne dictée : prix unique', { name: 'Tonte', price_max: 45 }, '[unit:forfait|min:45|max:45]', 45, 45],
    ['fourchette, avec une description', { name: 'Taille de haies', price_min: 150, price_max: 600, description: 'Haies de plus de 2 m' },
      'Haies de plus de 2 m [unit:forfait|min:150|max:600]', 150, 600],
    ['bornes dans le désordre : remises dans l’ordre', { name: 'Ravalement', price_min: 120, price_max: 80 }, '[unit:forfait|min:80|max:120]', 80, 120],
    ['aucun prix : sur devis', { name: 'Diagnostic' }, '[unit:forfait|min:0|max:0]', 0, 0],
  ])('%s', async (_cas, params, description, prixHt, prixTtc) => {
    const { success } = await TOOLS.create_service.execute(params, FICHE)
    expect(success).toBe(true)
    const creee = etat.tables.services.find(s => s.name === params.name) as Ligne
    expect(creee).toMatchObject({ artisan_id: FICHE, description, price_ht: prixHt, price_ttc: prixTtc })
  })

  it.each<[string, Record<string, unknown>]>([
    ['prix illisible', { name: 'Tonte', price_min: 'quatre-vingts' }],
    // Ancien appel : il créait une prestation « sur devis » sans le dire.
    ['prix sous les anciens noms', { name: 'Tonte', price_ht: 66.67, price_ttc: 80 }],
  ])('%s : refusé avec un message, rien n’est écrit', async (_cas, params) => {
    const { success, detail } = await TOOLS.create_service.execute(params, FICHE)
    expect(success).toBe(false)
    expect(detail).toMatch(/^Prix/)
    expect(etat.ecritures).toEqual([])
  })
})

describe('update_service : le prix demandé partout (étiquette et colonnes)', () => {
  it('« mets le prix à 80 € » sur une fourchette : prix unique 80 €, texte et autres étiquettes gardés', async () => {
    const { success } = await TOOLS.update_service.execute({ service_id: 's-fourchette', price_min: 80, price_max: 80 }, FICHE)
    expect(success).toBe(true)
    const modifiee = ligne('s-fourchette')
    expect(modifiee).toMatchObject({
      description: 'Arbres de plus de 5 m [unit:forfait|min:80|max:80] [scope:mo]', price_ht: 80, price_ttc: 80,
    })
    // Ce que reprennent les devis préremplis et les menus des formulaires.
    expect(prixUniqueDuCatalogue(modifiee)).toBe(80)
    expect(libellePrixCatalogue(modifiee, euros)).toBe('80 €')
  })

  it('fourchette demandée : ses deux bornes, l’unité gardée', async () => {
    await TOOLS.update_service.execute({ service_id: 's-ecart', price_min: 70, price_max: 110 }, FICHE)
    expect(ligne('s-ecart')).toMatchObject({ description: '[unit:heure|min:70|max:110] [scope:mo]', price_ht: 70, price_ttc: 110 })
  })

  it('« sur devis » : les deux bornes à 0', async () => {
    await TOOLS.update_service.execute({ service_id: 's-unique', price_min: 0, price_max: 0 }, FICHE)
    expect(ligne('s-unique')).toMatchObject({ description: 'Évier ou WC [unit:forfait|min:0|max:0] [scope:mo]', price_ht: 0, price_ttc: 0 })
  })

  it('description seule : le nouveau texte, la fourchette et les étiquettes du matériau gardées', async () => {
    await TOOLS.update_service.execute({ service_id: 's-materiau', description: 'Rouleau de 100 m' }, FICHE)
    expect(ligne('s-materiau')).toMatchObject({
      description: 'Rouleau de 100 m [unit:forfait|min:0|max:0] [scope:mat] [cost:12|margin:30]', price_ht: 0, price_ttc: 0,
    })
  })

  it('description à crochets de l’artisan : remplacée avec son texte, les étiquettes du catalogue gardées', async () => {
    await TOOLS.update_service.execute({ service_id: 's-crochets', description: 'Pose fourniture comprise' }, FICHE)
    expect(ligne('s-crochets').description).toBe('Pose fourniture comprise [unit:m2|min:30|max:40] [scope:mo]')
  })

  it('description nulle : ignorée (elle devenait « null »), rien n’est écrit', async () => {
    const { success } = await TOOLS.update_service.execute({ service_id: 's-unique', description: null }, FICHE)
    expect(success).toBe(false)
    expect(etat.ecritures).toEqual([])
  })

  it('nom seul : la description et les prix ne bougent pas', async () => {
    await TOOLS.update_service.execute({ service_id: 's-unique', name: 'Débouchage évier' }, FICHE)
    expect(ligne('s-unique')).toMatchObject({
      name: 'Débouchage évier', description: 'Évier ou WC [unit:forfait|min:120|max:120] [scope:mo]', price_ht: 120, price_ttc: 120,
    })
  })

  it.each<[string, Record<string, unknown>]>([
    // Ancien appel : seul le nom était écrit, le prix ignoré sans le dire.
    ['prix sous les anciens noms', { service_id: 's-fourchette', name: 'Élagage', price_ht: 66.67, price_ttc: 80 }],
    ['une seule borne (elle ramènerait la fourchette à un prix unique)', { service_id: 's-fourchette', price_min: 60 }],
    ['prix illisible', { service_id: 's-fourchette', price_min: 'soixante', price_max: 90 }],
  ])('%s : refusé avec un message, rien n’est écrit', async (_cas, params) => {
    const { success, detail } = await TOOLS.update_service.execute(params, FICHE)
    expect(success).toBe(false)
    expect(detail).toMatch(/^Prix/)
    expect(etat.ecritures).toEqual([])
  })

  it('lecture de la prestation en échec : l’erreur est rendue, rien n’est écrit', async () => {
    etat.pannes.set('services', 1)
    const { success, detail } = await TOOLS.update_service.execute({ service_id: 's-fourchette', price_min: 80, price_max: 80 }, FICHE)
    expect(success).toBe(false)
    expect(detail).toContain('statement timeout')
    expect(etat.ecritures).toEqual([])
  })

  it('prestation d’une autre fiche : refusée, rien n’est écrit', async () => {
    const { success } = await TOOLS.update_service.execute({ service_id: 's-autre', price_min: 10, price_max: 10 }, FICHE)
    expect(success).toBe(false)
    expect(ligne('s-autre')).toMatchObject({ description: '[unit:forfait|min:50|max:50]', price_ht: 50, price_ttc: 50 })
    expect(etat.ecritures).toEqual([])
  })
})

describe('consigne de Fixy : prix des prestations et montant dicté', () => {
  it('annonce chaque prestation à son prix lu dans l’étiquette, comme list_services', async () => {
    const services = etat.tables.services.filter(s => s.artisan_id === FICHE)
      .map(({ id, name, active, price_ht, price_ttc, duration_minutes, description }) => ({ id, name, active, price_ht, price_ttc, duration_minutes, description }))
    const prompt = await consigne({ services })
    expect(prompt).toContain('- ID:s-unique | Débouchage | ACTIF | 120 € | 60min')
    expect(prompt).toContain('- ID:s-fourchette | Élagage d’arbres | ACTIF | fourchette 150 € – 600 €, prix à chiffrer | 60min')
    expect(prompt).toContain('- ID:s-sur-devis | Recherche de fuite | ACTIF | sur devis | 60min')
    expect(prompt).toContain('- ID:s-ecart | Plomberie | ACTIF | 90 € | 60min')
  })

  it('navigateur d’avant (sans la description) : bornes lues dans les colonnes', async () => {
    const prompt = await consigne({ services: [{ id: 's-x', name: 'Taille', active: true, price_ht: 150, price_ttc: 600, duration_minutes: 30 }] })
    expect(prompt).toContain('- ID:s-x | Taille | ACTIF | fourchette 150 € – 600 €, prix à chiffrer | 30min')
  })

  it('le prix du catalogue n’est jamais un montant dicté ; les prix se modifient par price_min et price_max', async () => {
    const prompt = await consigne({})
    expect(prompt).toContain('ne le mets jamais dans amount')
    expect(prompt).toContain('motif à prix unique : ne le demande pas')
    // Renommage ou durée seuls : aucune borne envoyée (0 et 0 passeraient la prestation en « sur devis »).
    expect(prompt).toContain('sans changement de prix, ne les envoie pas')
    expect(prompt).toContain('"tool": "update_service", "params": { "service_id": "...", "price_min": 80, "price_max": 80 }')
    expect(prompt).not.toMatch(/price_ht|price_ttc/)
  })
})

// Un rendez-vous porte les montants que lit le client, TVA comprise chez un professionnel qui la facture (23/12/2026,
// lib/prix-client.ts). Fixy y recopiait le catalogue, saisi hors taxe, et comptait le bas de l'estimation comme son
// montant hors taxe.
describe('TVA du professionnel : rendez-vous créé et chiffre d’affaires', () => {
  const RDV = { client_name: 'Marie Exemple', date: '2026-12-16', time: '09:30', service_id: 's-fourchette' }
  const terminee = (price_ht: number, price_ttc: number): Ligne => ({
    id: 'b1', artisan_id: FICHE, status: 'completed', booking_date: '2026-12-16', price_ht, price_ttc,
  })
  const ANNEE = { period: 'year', year: 2026 }

  it.each([
    ['sans TVA', { legal_form: 'EI', language: 'fr' }, 150, 600],
    ['société en France', { legal_form: 'SARL', language: 'fr' }, 180, 720],
    ['société au Portugal', { legal_form: 'Sociedade por Quotas (Lda.)', language: 'pt' }, 184.5, 738],
  ])('create_rdv, %s : le prix que lit le client', async (_cas, forme, price_ht, price_ttc) => {
    Object.assign(etat.tables.profiles_artisan[0], forme)
    const { success } = await TOOLS.create_rdv.execute(RDV, FICHE)
    expect(success).toBe(true)
    expect(etat.tables.bookings).toEqual([expect.objectContaining({ service_id: 's-fourchette', price_ht, price_ttc })])
  })

  it.each([
    ['sans TVA, prestation au seul maximum', { legal_form: 'EI', language: 'fr' }, 0, 180, 180],
    ['société en France', { legal_form: 'SARL', language: 'fr' }, 120, 180, 150],
    ['société au Portugal', { legal_form: 'Sociedade por Quotas (Lda.)', language: 'pt' }, 123, 184.5, 150],
  ])('chiffre d’affaires hors taxe, %s', async (_cas, forme, price_ht, price_ttc, horsTaxe) => {
    Object.assign(etat.tables.profiles_artisan[0], forme)
    etat.tables.bookings = [terminee(price_ht, price_ttc)]
    const annee = await TOOLS.get_revenue_summary.execute(ANNEE, FICHE)
    expect(annee.data).toEqual({ ca_ttc: price_ttc, ca_ht: horsTaxe, tva: price_ttc - horsTaxe, count: 1 })
    const trimestres = await TOOLS.get_quarterly_data.execute(ANNEE, FICHE)
    expect((trimestres.data as { annualHT: number }).annualHT).toBeCloseTo(horsTaxe, 10)
  })

  // Sans la fiche, le régime est inconnu : un montant faux serait enregistré ou annoncé.
  it.each([
    ['create_rdv', RDV],
    ['get_revenue_summary', ANNEE],
    ['get_quarterly_data', ANNEE],
  ])('%s, fiche illisible : l’erreur est rendue, rien n’est écrit', async (outil, params) => {
    etat.tables.bookings = [terminee(120, 180)]
    etat.pannes.set('profiles_artisan', 1)
    const { success, detail } = await TOOLS[outil].execute(params, FICHE)
    expect(success).toBe(false)
    expect(detail).toContain('statement timeout')
    expect(etat.ecritures).toEqual([])
  })
})

// Chaque jour a deux plages depuis le 30/04/2026, « rdv » et « visite » : la lecture du jour en trouvait deux, échouait sans
// le dire, et Fixy ajoutait une plage ouverte (week-end compris) au lieu de changer l'heure demandée (relevé du 22/12/2026).
describe('horaires : seule la plage RDV du jour change', () => {
  const plage = (jour: number, slot_type: string, is_available: boolean): Ligne => ({
    id: `${slot_type}-${jour}`, artisan_id: FICHE, day_of_week: jour, slot_type, is_available, start_time: '08:00', end_time: '17:30',
  })

  it('« commence à 9 h tous les jours » : heures RDV changées, rien d’ajouté, le week-end reste fermé', async () => {
    const semaine = [0, 1, 2, 3, 4, 5, 6].flatMap(jour => [plage(jour, 'rdv', jour >= 1 && jour <= 5), plage(jour, 'visite', false)])
    etat.tables.availability = semaine.map(p => ({ ...p }))
    const { success } = await TOOLS.update_availability_hours.execute({ day_of_week: 'all', start_time: '09:00' }, FICHE)
    expect(success).toBe(true)
    expect(etat.tables.availability).toEqual(semaine.map(p => (p.slot_type === 'rdv' ? { ...p, start_time: '09:00' } : p)))
  })

  it('« samedi de 9 h à 12 h », samedi fermé : sa plage RDV s’ouvre à ces heures, la plage « visite » ne bouge pas', async () => {
    etat.tables.availability = [plage(6, 'rdv', false), plage(6, 'visite', false)]
    await TOOLS.update_availability_hours.execute({ day_of_week: 6, start_time: '09:00', end_time: '12:00' }, FICHE)
    expect(etat.tables.availability).toEqual([
      { ...plage(6, 'rdv', true), start_time: '09:00', end_time: '12:00' },
      plage(6, 'visite', false),
    ])
  })

  it('jour sans plage RDV : elle est créée, la plage « visite » ne bouge pas', async () => {
    etat.tables.availability = [plage(1, 'visite', false)]
    await TOOLS.update_availability_hours.execute({ day_of_week: 1, start_time: '09:00' }, FICHE)
    expect(etat.tables.availability).toEqual([
      plage(1, 'visite', false),
      expect.objectContaining({ artisan_id: FICHE, day_of_week: 1, slot_type: 'rdv', is_available: true, start_time: '09:00' }),
    ])
  })

  // Les plages déjà ajoutées par ce défaut : aucune contrainte de la base n'empêche deux plages RDV le même jour.
  it.each<[string, () => ReturnType<typeof TOOLS.list_availability.execute>, Ligne]>([
    ['« ferme le samedi »', () => TOOLS.set_day_availability.execute({ day_of_week: 6, is_available: false }, FICHE), { is_available: false }],
    ['« samedi à 9 h »', () => TOOLS.update_availability_hours.execute({ day_of_week: 6, start_time: '09:00' }, FICHE), { start_time: '09:00' }],
  ])('%s, jour aux plages RDV en double : toutes changent, aucune ne s’ajoute', async (_cas, demander, change) => {
    const samedi = [plage(6, 'rdv', true), { ...plage(6, 'rdv', true), id: 'rdv-6-bis' }]
    etat.tables.availability = [...samedi.map(p => ({ ...p })), plage(6, 'visite', false)]
    expect((await demander()).success).toBe(true)
    expect(etat.tables.availability).toEqual([...samedi.map(p => ({ ...p, ...change })), plage(6, 'visite', false)])
  })

  it('« ouvre le lundi », jour sans plage RDV : elle est créée de 8 h à 17 h', async () => {
    etat.tables.availability = [plage(1, 'visite', false)]
    await TOOLS.set_day_availability.execute({ day_of_week: 1, is_available: true }, FICHE)
    expect(etat.tables.availability).toEqual([
      plage(1, 'visite', false),
      expect.objectContaining({ artisan_id: FICHE, day_of_week: 1, slot_type: 'rdv', is_available: true, start_time: '08:00', end_time: '17:00' }),
    ])
  })

  it('« commence à 9 h tous les jours », aucune plage : la semaine est créée, week-end fermé, comme par l’agenda', async () => {
    etat.tables.availability = []
    await TOOLS.update_availability_hours.execute({ day_of_week: 'all', start_time: '09:00' }, FICHE)
    expect(etat.tables.availability).toEqual([0, 1, 2, 3, 4, 5, 6].map(jour => expect.objectContaining({
      day_of_week: jour, slot_type: 'rdv', is_available: jour >= 1 && jour <= 5, start_time: '09:00', end_time: '17:00',
    })))
  })

  // « Du lundi au vendredi » ou « samedi » envoyés tels quels : une réussite était annoncée sans rien écrire ; sans jour,
  // le dimanche s'ouvrait.
  it.each([[[1, 2, 3, 4, 5]], ['samedi'], [7], [null], ['']])('jour non reconnu (%j) : refusé, rien n’est écrit', async (jour) => {
    etat.tables.availability = [plage(0, 'rdv', false)]
    for (const outil of [TOOLS.set_day_availability, TOOLS.update_availability_hours]) {
      const { success, detail } = await outil.execute({ day_of_week: jour, is_available: true, start_time: '09:00' }, FICHE)
      expect({ success, detail }).toEqual({ success: false, detail: 'Jour non reconnu.' })
    }
    expect(etat.ecritures).toEqual([])
  })

  it.each([
    ['ouvrir un jour', () => TOOLS.set_day_availability.execute({ day_of_week: 6, is_available: true }, FICHE)],
    ['changer ses heures', () => TOOLS.update_availability_hours.execute({ day_of_week: 6, start_time: '09:00' }, FICHE)],
  ])('%s, base en échec : l’erreur est rendue, rien n’est écrit', async (_cas, demander) => {
    etat.tables.availability = [plage(6, 'rdv', false)]
    etat.pannes.set('availability', 1)
    const { success, detail } = await demander()
    expect(success).toBe(false)
    expect(detail).toContain('statement timeout')
    expect(etat.tables.availability).toEqual([plage(6, 'rdv', false)])
  })
})

// Les prestations d'un jour sont rangées à la fin de la présentation. L'échec de la lecture n'était pas regardé : Fixy
// réécrivait une présentation vide et le seul jour demandé, puis annonçait une réussite (relevé du 23/12/2026).
describe('link_services_to_days : rien d’effacé, rien d’annoncé à tort', () => {
  const presentation = () => etat.tables.profiles_artisan[0].bio
  const lier = (params: Record<string, unknown> = {}) =>
    TOOLS.link_services_to_days.execute({ day_of_week: 3, service_ids: ['s-fourchette'], mode: 'set', ...params }, FICHE)

  beforeEach(() => {
    etat.tables.profiles_artisan = [{ id: FICHE, user_id: ARTISAN.id, bio: 'Élagage et jardins. <!--DS:{"2":["s-unique"]}-->' }]
    etat.tables.availability = [{ id: 'rdv-1', artisan_id: FICHE, day_of_week: 1, slot_type: 'rdv', is_available: true }]
  })

  it('« le mercredi, seulement l’élagage » : la présentation et les autres jours restent', async () => {
    expect((await lier()).success).toBe(true)
    expect(presentation()).toBe('Élagage et jardins. <!--DS:{"2":["s-unique"],"3":["s-fourchette"]}-->')
  })

  it.each<[string, Record<string, unknown>]>([
    ['profiles_artisan', {}],
    ['services', { service_ids: 'all' }],
    ['availability', { day_of_week: 'all' }],
  ])('%s illisible : l’erreur est rendue, rien n’est écrit', async (table, params) => {
    etat.pannes.set(table, 1)
    const { success, detail } = await lier(params)
    expect(success).toBe(false)
    expect(detail).toContain('statement timeout')
    expect(etat.ecritures).toEqual([])
  })

  it('écriture refusée : l’erreur est rendue', async () => {
    etat.colonnesAbsentes.add('profiles_artisan.bio')
    expect((await lier()).success).toBe(false)
  })

  it.each([['samedi', 'Jour non reconnu.'], [null, 'Jour non reconnu.'], ['all', 'Aucun jour ouvert.']])('jour « %s », aucun jour ouvert : refusé, rien n’est écrit', async (jour, motif) => {
    etat.tables.availability = []
    expect(await lier({ day_of_week: jour })).toEqual({ success: false, detail: motif })
    expect(etat.ecritures).toEqual([])
  })
})

// Relevé du 23/12/2026 : un identifiant recopié de travers ne touchait aucune ligne, et Fixy annonçait « C'est fait ».
describe('prestation, rendez-vous ou absence : écrit sur sa fiche, refusé si l’identifiant est inconnu', () => {
  const lignesDe = (artisanId: string, id: string) => ({
    services: prestation(id, 'Tonte', '', 40, 40, artisanId),
    bookings: { id, artisan_id: artisanId, status: 'pending', booking_date: '2027-01-05', booking_time: '10:00' },
    artisan_absences: { id, artisan_id: artisanId, start_date: '2027-01-05', end_date: '2027-01-06' },
  })
  const CAS: Array<[outil: string, table: keyof ReturnType<typeof lignesDe>, cle: string, params: Record<string, unknown>, apres: Ligne | null, introuvable: string]> = [
    ['toggle_service_active', 'services', 'service_id', { active: false }, { active: false }, 'Service introuvable.'],
    ['update_service', 'services', 'service_id', { name: 'Tonte fine' }, { name: 'Tonte fine' }, 'Service introuvable.'],
    ['delete_service', 'services', 'service_id', {}, null, 'Service introuvable.'],
    ['confirm_booking', 'bookings', 'booking_id', {}, { status: 'confirmed' }, 'RDV introuvable.'],
    ['cancel_booking', 'bookings', 'booking_id', {}, { status: 'cancelled' }, 'RDV introuvable.'],
    ['reschedule_booking', 'bookings', 'booking_id', { new_time: '14:00' }, { booking_time: '14:00' }, 'RDV introuvable.'],
    ['delete_absence', 'artisan_absences', 'absence_id', {}, null, 'Absence introuvable.'],
  ]

  it.each(CAS)('%s', async (outil, table, cle, params, apres, introuvable) => {
    const autre = lignesDe(AUTRE_FICHE, 'autre')[table]
    etat.tables[table] = [lignesDe(FICHE, 'sienne')[table], { ...autre }]

    for (const id of ['autre', 'inconnu', undefined]) {
      expect(await TOOLS[outil].execute({ ...params, [cle]: id }, FICHE)).toMatchObject({ success: false })
    }
    expect(await TOOLS[outil].execute({ ...params, [cle]: 'autre' }, FICHE)).toEqual({ success: false, detail: introuvable })
    // Sur cette fin de message, la route et la fenêtre de Fixy font relire l'écran, qui montre encore la cible.
    expect(introuvable).toMatch(/ introuvable\.$/)
    expect(etat.tables[table]).toEqual([lignesDe(FICHE, 'sienne')[table], autre])

    expect(await TOOLS[outil].execute({ ...params, [cle]: 'sienne' }, FICHE)).toMatchObject({ success: true })
    expect(etat.tables[table]).toEqual(apres ? [expect.objectContaining({ id: 'sienne', ...apres }), autre] : [autre])
  })

  // Restée à l'écran, la cible faisait échouer chaque nouvel essai jusqu'au rechargement de la page.
  it.each(CAS.filter(([outil]) => !TOOLS[outil].requiresConfirmation))('%s, cible supprimée ailleurs entre-temps : l’échec est dit, l’écran se met à jour', async (outil, table, cle, params) => {
    etat.tables[table] = []
    ia.reponse = { response: 'C’est fait ✅', actions: [{ tool: outil, params: { ...params, [cle]: 'supprimee' } }] }
    const { response, client_actions } = await demander('fais-le')
    expect(response).toMatch(/^❌ Ce qui est marqué ✗/)
    expect(client_actions).toEqual([{ type: 'refresh_data' }])
  })

  it('« désactive tous mes motifs », base en panne : l’échec est rendu', async () => {
    etat.pannes.set('services', 1)
    expect(await TOOLS.toggle_service_active.execute({ service_id: 'all', active: false }, FICHE)).toMatchObject({ success: false })
    expect(etat.tables.services.every(s => s.active)).toBe(true)
  })
})

// « M. Exemple » était rendu « M » : le nom s'arrêtait au premier point.
it.each([
  ['fiche publique', 'Client: M. Exemple | Tel: 0600000000 | Email: - | Portail vert', 'M. Exemple'],
  ['créé par Fixy', 'Client: M. Exemple', 'M. Exemple'],
  ['sans note', null, 'Client inconnu'],
])('rendez-vous lu par Fixy, %s : le nom entier du client', async (_cas, notes, nom) => {
  etat.tables.bookings = [{ id: 'rdv', artisan_id: FICHE, status: 'confirmed', booking_date: '2099-01-05', booking_time: '10:00:00', notes }]
  expect((await TOOLS.list_bookings.execute({}, FICHE)).detail).toBe(`2099-01-05 à 10:00 — Intervention — ${nom} (confirmed)`)
  expect((await TOOLS.get_booking_detail.execute({ booking_id: 'rdv' }, FICHE)).detail).toContain(`\nClient : ${nom}\n`)
})

it.each([
  ['Mme A. Exemple', ''],
  ['Exemple S.A.', 'Portail vert'],
])('rendez-vous créé par Fixy pour « %s », note « %s » : le nom relu en entier', async (client_name, notes) => {
  etat.tables.bookings = []
  await TOOLS.create_rdv.execute({ client_name, notes, date: '2099-01-05', time: '10:00' }, FICHE)
  expect((await TOOLS.list_bookings.execute({}, FICHE)).detail).toBe(`2099-01-05 à 10:00 — Intervention — ${client_name} (confirmed)`)
  expect(coordonneesDeLaNote(etat.tables.bookings[0].notes as string).reste).toBe(notes)
})

// Relevé du 23/12/2026 : sans phrase du modèle, la question citait l'outil (« Exécuter delete_service »), sans dire quoi.
describe('action à confirmer : la question nomme ce qui sera supprimé ou annulé', () => {
  const CONTEXTE = {
    services: [{ id: 'x-0', name: 'Tonte' }, { id: 'x-1', name: 'Débouchage' }],
    bookings: [{ id: 'x-1', booking_date: '2026-12-24', booking_time: '10:00:00', service_name: 'Débouchage', client_name: 'Exemple', status: 'confirmed' }],
    absences: [{ id: 'x-1', start_date: '2026-12-28', end_date: '2027-01-02' }],
  }
  const QUESTIONS: Array<[locale: string, outil: string, cle: string, connue: string, inconnue: string]> = [
    ['fr', 'delete_service', 'service_id', 'Supprimer le motif « Débouchage »', 'Supprimer un motif que je ne retrouve pas dans ta liste'],
    ['fr', 'cancel_booking', 'booking_id', 'Annuler le RDV du 24 décembre à 10:00 (Débouchage, Exemple)', 'Annuler un RDV que je ne retrouve pas dans ton agenda'],
    ['fr', 'delete_absence', 'absence_id', 'Supprimer l’absence du 28 décembre au 2 janvier', 'Supprimer une absence que je ne retrouve pas dans ton agenda'],
    ['pt', 'delete_service', 'service_id', 'Eliminar o serviço «Débouchage»', 'Eliminar um serviço que não encontro na sua lista'],
    ['pt', 'cancel_booking', 'booking_id', 'Cancelar a marcação de 24 de dezembro às 10:00 (Débouchage, Exemple)', 'Cancelar uma marcação que não encontro na sua agenda'],
    ['pt', 'delete_absence', 'absence_id', 'Eliminar a ausência de 28 de dezembro a 2 de janeiro', 'Eliminar uma ausência que não encontro na sua agenda'],
  ]

  // Rangée parmi les actions faites, la suppression passait pour faite dans la phrase du modèle.
  it.each(QUESTIONS)('%s, %s', async (locale, outil, cle, connue, inconnue) => {
    for (const [id, question] of [['x-1', connue], ['x-9', inconnue], [undefined, inconnue]]) {
      ia.reponse = { response: 'C’est fait ✅', actions: [{ tool: outil, params: { [cle]: id } }] }
      const { response, pending_confirmation } = await demander('supprime-le', CONTEXTE, locale)
      expect(pending_confirmation?.description).toBe(question)
      expect(response).toBe(`⚠️ ${question}`)
    }
  })

  it.each([
    ['une autre action', 'cancel_booking', { booking_id: 'x-1' }],
    ['la même action, sur une autre prestation', 'delete_service', { service_id: 'x-0' }],
  ])('%s attend déjà sa réponse : la suppression rangée parmi les actions faites n’est pas annoncée', async (_cas, tool, params) => {
    ia.reponse = {
      response: 'Débouchage supprimé ✅ Tu confirmes la suite ?',
      actions: [{ tool: 'delete_service', params: { service_id: 'x-1' } }],
      pending_confirmation: { tool, params, description: 'La suite' },
    }
    expect((await demander('supprime le débouchage, puis la suite', CONTEXTE)).response).toBe('⚠️ La suite')
  })

  it('la même suppression, rangée aussi parmi les actions faites : la phrase du modèle reste', async () => {
    const suppression = { tool: 'delete_service', params: { service_id: 'x-1' } }
    const response = 'Tu confirmes la suppression ? Et pour le RDV, quel jour ?'
    ia.reponse = { response, actions: [suppression], pending_confirmation: { ...suppression, description: 'Supprimer le débouchage' } }
    expect((await demander('supprime le débouchage et déplace le RDV', CONTEXTE)).response).toBe(response)
  })

  it('tous les outils à confirmer ont leur question', () => {
    const outils = Object.entries(TOOLS).filter(([, outil]) => outil.requiresConfirmation).map(([nom]) => nom)
    expect(outils.sort()).toEqual([...new Set(QUESTIONS.map(([, outil]) => outil))].sort())
  })

  it('le modèle ne dit rien : la question, pas « Action effectuée »', async () => {
    ia.reponse = { pending_confirmation: { tool: 'delete_service', params: { service_id: 'x-1' } } }
    expect((await demander('supprime le débouchage', CONTEXTE)).response).toBe('⚠️ Supprimer le motif « Débouchage »')
    expect((await demander('elimina o serviço', CONTEXTE, 'pt')).response).toBe('⚠️ Eliminar o serviço «Débouchage»')
  })

  it('le modèle pose la question : sa phrase, telle quelle', async () => {
    ia.reponse = {
      response: 'Tu veux vraiment supprimer le débouchage ?',
      pending_confirmation: { tool: 'delete_service', params: { service_id: 'x-1' }, description: 'Supprimer le débouchage' },
    }
    const { response, pending_confirmation } = await demander('supprime le débouchage', CONTEXTE)
    expect(response).toBe('Tu veux vraiment supprimer le débouchage ?')
    expect(pending_confirmation?.description).toBe('Supprimer le débouchage')
  })
})

// Le modèle rédige sa phrase avant l'exécution des actions : « C'est fait » restait affiché quand l'une d'elles échouait,
// et seule une petite pastille ✗ le démentait (relevé du 23/12/2026).
describe('réponse de Fixy : un échec est dit, jamais « C’est fait »', () => {
  const FERMER_SAMEDI = { tool: 'set_day_availability', params: { day_of_week: 6, is_available: false } }
  const PRIX_INCONNU = { tool: 'update_service', params: { service_id: 's-autre', price_min: 80, price_max: 80 } }

  beforeEach(() => {
    etat.tables.availability = [{ id: 'rdv-6', artisan_id: FICHE, day_of_week: 6, slot_type: 'rdv', is_available: true }]
  })

  it('actions réussies : la phrase du modèle, telle quelle', async () => {
    ia.reponse = { response: 'C’est fait, le samedi est fermé ✅', actions: [FERMER_SAMEDI] }
    const { response, client_actions } = await demander('ferme le samedi')
    expect(response).toBe('C’est fait, le samedi est fermé ✅')
    expect(client_actions).toEqual([{ type: 'refresh_data' }])
  })

  it.each([
    ['fr', '❌ Ce qui est marqué ✗ n’a pas abouti. Réessaie, ou reformule ta demande.'],
    ['pt', '❌ O que está marcado com ✗ não foi concluído. Tente novamente ou reformule o pedido.'],
  ])('base en panne (%s) : l’échec est dit, sans le texte de la base', async (locale, phrase) => {
    etat.pannes.set('availability', 1)
    ia.reponse = { response: 'C’est fait, le samedi est fermé ✅', actions: [FERMER_SAMEDI] }
    const { response, actions_executed, client_actions } = await demander('ferme le samedi', {}, locale)
    expect(response).toBe(phrase)
    expect(actions_executed.map(a => a.result)).toEqual(['error'])
    expect(client_actions).toEqual([])
  })

  it('une action réussie sur deux : l’échec est dit, et l’écran se met à jour', async () => {
    ia.reponse = { response: 'Samedi fermé et prix changé ✅', actions: [FERMER_SAMEDI, PRIX_INCONNU] }
    const { response, actions_executed, client_actions } = await demander('ferme le samedi et mets la plomberie à 80 €')
    expect(response).toMatch(/^❌ Ce qui est marqué ✗/)
    expect(actions_executed.map(a => a.result)).toEqual(['success', 'error'])
    expect(client_actions).toEqual([{ type: 'refresh_data' }])
  })

  it('un échec et une suppression à confirmer : l’échec, puis la question qui attend une réponse', async () => {
    ia.reponse = {
      response: 'Prix changé ✅ Tu veux vraiment supprimer le débouchage ?',
      actions: [PRIX_INCONNU],
      pending_confirmation: { tool: 'delete_service', params: { service_id: 's-unique' }, description: 'Supprimer la prestation « Débouchage »' },
    }
    const { response } = await demander('mets la plomberie à 80 € et supprime le débouchage')
    expect(response).toMatch(/^❌ Ce qui est marqué ✗[^\n]+\n\n⚠️ Supprimer la prestation « Débouchage »$/)
  })
})
