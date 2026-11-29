// @vitest-environment node
// tests/api/btp-agenda.test.ts — GET et POST /api/btp/agenda (agendas de la société BTP, 29/11/2026).
//
// Base simulée en mémoire partagée avec les tests du pointage (tests/helpers/base-memoire-pointage.ts) : société A
// (gérant, ouvrier Paul) et société B, qui ne doit jamais apparaître. Société et droits résolus par le VRAI code
// (lirePerimetreBtp, matrice de lib/permissions.ts). Données fictives.

import { randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { C_SOC_B, C_VILLA, GERANT_A, OUVRIER_PAUL, SOC_A, SOC_B, U_PAUL, donnees, etat, type Ligne } from '../helpers/base-memoire-pointage'

vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/base-memoire-pointage')).supabaseMemoire }))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/auth-helpers', async (original) => {
  const base = await import('../helpers/base-memoire-pointage')
  return { ...(await original<typeof import('@/lib/auth-helpers')>()), getAuthUser: vi.fn(async () => base.etat.user) }
})

const { GET, POST } = await import('@/app/api/btp/agenda/route')

const AG_A = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01'
const AG_A_RETIRE = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c02'
const AG_B = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c03'
const EV_A = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e01'
const EV_B = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e02'
const SECRETAIRE = { id: randomUUID(), email: 'tatiana@a.example', app_metadata: { role: 'pro_societe', pro_team_role: 'SECRETAIRE', company_id: SOC_A } }

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- réponse JSON lue par les tests
const lire = async (du = '2026-12-14', au = '2026-12-20') => {
  const res = await GET(new NextRequest(`https://vitfix.io/api/btp/agenda?du=${du}&au=${au}`, { headers: { Authorization: 'Bearer tok' } }))
  return { status: res.status, json: await res.json() as Json }
}
const envoyer = async (corps: Record<string, unknown>) => {
  const res = await POST(new NextRequest('https://vitfix.io/api/btp/agenda', {
    method: 'POST', headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
  }))
  return { status: res.status, json: await res.json() as Json }
}
const evenement = (champs: Record<string, unknown> = {}) => ({
  agendaId: AG_A, type: 'rdv_telephone', titre: 'Rappeler le client', date: '2026-12-16', heureDebut: '14:00',
  telephone: '0600000000', rappelMinutes: 10, ...champs,
})
const ecrituresAgenda = () => etat.ecritures.filter(e => e.table === 'agendas_btp' || e.table === 'evenements_agenda_btp')

beforeEach(() => {
  donnees()
  const t = etat.tables
  const villa = t.chantiers_btp.find(c => c.id === C_VILLA) as Ligne
  Object.assign(villa, { date_debut: '2026-12-01', date_fin: '2026-12-18' })
  Object.assign(t.chantiers_btp.find(c => c.id === C_SOC_B) as Ligne, { date_debut: '2026-12-01', date_fin: '2026-12-15' })
  t.pro_team_members.push({ id: 'membre-secretaire', company_id: SOC_A, user_id: SECRETAIRE.id, email: SECRETAIRE.email, role: 'SECRETAIRE', is_active: true })
  t.pro_role_permissions = []
  t.agendas_btp = [
    { id: AG_A, owner_id: SOC_A, nom: 'Agenda du gérant', couleur: '#2563EB', position: 0, archive_le: null, created_at: '2026-11-01T00:00:00Z' },
    { id: AG_A_RETIRE, owner_id: SOC_A, nom: 'Ancien', couleur: '#16A34A', position: 1, archive_le: '2026-11-20T00:00:00Z', created_at: '2026-11-01T00:00:00Z' },
    { id: AG_B, owner_id: SOC_B, nom: 'Agenda B', couleur: '#9333EA', position: 0, archive_le: null, created_at: '2026-11-01T00:00:00Z' },
  ]
  t.evenements_agenda_btp = [
    { id: EV_A, owner_id: SOC_A, agenda_id: AG_A, type: 'reunion', titre: 'Réunion de chantier', date: '2026-12-16', heure_debut: '09:00:00', statut: 'prevu' },
    { id: randomUUID(), owner_id: SOC_A, agenda_id: AG_A_RETIRE, type: 'reunion', titre: 'Agenda retiré', date: '2026-12-16', heure_debut: '10:00:00', statut: 'prevu' },
    { id: randomUUID(), owner_id: SOC_A, agenda_id: AG_A, type: 'reunion', titre: 'Hors période', date: '2027-01-16', heure_debut: '10:00:00', statut: 'prevu' },
    { id: EV_B, owner_id: SOC_B, agenda_id: AG_B, type: 'reunion', titre: 'Événement B', date: '2026-12-16', heure_debut: '09:00:00', statut: 'prevu' },
  ]
  etat.user = GERANT_A
  etat.tablesAbsentes = new Set()
  etat.ecritures = []
})

describe('GET /api/btp/agenda', () => {
  it('rend au gérant les agendas actifs, les événements de la période et les chantiers de SA société', async () => {
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json).toMatchObject({ disponible: true, ecriture: true })
    expect(json.agendas.map((a: Json) => a.id)).toEqual([AG_A])
    expect(json.evenements.map((e: Json) => e.titre)).toEqual(['Réunion de chantier'])
    expect(json.evenements[0]).toMatchObject({ heureDebut: '09:00', type: 'reunion' })
    const villa = json.chantiers.find((c: Json) => c.chantierId === C_VILLA)
    expect(villa).toMatchObject({ dateFin: '2026-12-18', client: 'Mme X' })
    expect(json.chantiers.some((c: Json) => c.chantierId === C_SOC_B)).toBe(false)
  })

  it('ferme l’agenda à l’ouvrier (module calendar fermé par défaut)', async () => {
    etat.user = OUVRIER_PAUL
    expect((await lire()).status).toBe(403)
  })

  it('ouvre en lecture seule à un employé à qui le gérant donne l’agenda en lecture, sans les chantiers', async () => {
    etat.user = OUVRIER_PAUL
    const membre = etat.tables.pro_team_members.find(m => m.user_id === U_PAUL) as Ligne
    etat.tables.pro_role_permissions = [{ member_id: membre.id, company_id: SOC_A, module_id: 'calendar', access_level: 'READ' }]
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json).toMatchObject({ disponible: true, ecriture: false, chantiers: [] })
    expect((await envoyer({ action: 'creer', evenement: evenement() })).status).toBe(403)
  })

  it('dit « non disponible » tant que la migration n’est pas appliquée, sans cacher les chantiers', async () => {
    etat.tablesAbsentes = new Set(['agendas_btp', 'evenements_agenda_btp'])
    const { status, json } = await lire()
    expect(status).toBe(200)
    expect(json).toMatchObject({ disponible: false, ecriture: false, agendas: [], evenements: [] })
    expect(json.chantiers.length).toBeGreaterThan(0)
    expect((await envoyer({ action: 'creer', evenement: evenement() })).json.error).toBe('migration_requise')
  })

  it('refuse une période invalide ou trop longue', async () => {
    expect((await lire('2026-12-20', '2026-12-14')).status).toBe(400)
    expect((await lire('2026-02-31', '2026-03-01')).status).toBe(400)
    expect((await lire('2026-01-01', '2028-01-01')).status).toBe(400)
  })
})

describe('POST /api/btp/agenda', () => {
  it('crée un rendez-vous téléphonique dans l’agenda choisi, au nom de la société', async () => {
    const { status, json } = await envoyer({ action: 'creer', evenement: evenement({ adresse: '1 rue inutile' }) })
    expect(status).toBe(201)
    expect(json.evenement).toMatchObject({ type: 'rdv_telephone', telephone: '0600000000', adresse: null, rappelMinutes: 10, agendaId: AG_A })
    const ligne = etat.tables.evenements_agenda_btp.find(e => e.titre === 'Rappeler le client') as Ligne
    expect(ligne).toMatchObject({ owner_id: SOC_A, cree_par: SOC_A })
  })

  it('crée l’agenda de la société au premier événement quand il n’y en a aucun', async () => {
    etat.tables.agendas_btp = []
    const { status, json } = await envoyer({ action: 'creer', evenement: evenement({ agendaId: null }), isPt: true })
    expect(status).toBe(201)
    const agendas = etat.tables.agendas_btp
    expect(agendas).toHaveLength(1)
    expect(agendas[0]).toMatchObject({ owner_id: SOC_A, nom: 'Agenda da empresa' })
    expect(json.evenement.agendaId).toBe(agendas[0].id)
  })

  it('laisse la secrétaire (accès complet) créer un agenda de plus', async () => {
    etat.user = SECRETAIRE
    const { status, json } = await envoyer({ action: 'creer_agenda', agenda: { nom: 'Commercial', couleur: '#16A34A' } })
    expect(status).toBe(201)
    expect(json.agenda).toMatchObject({ nom: 'Commercial', position: 1 })
    expect(etat.tables.agendas_btp.find(a => a.nom === 'Commercial')).toMatchObject({ owner_id: SOC_A })
  })

  it('ne touche jamais à la société B : agenda, événement, chantier', async () => {
    expect((await envoyer({ action: 'creer', evenement: evenement({ agendaId: AG_B }) })).json.error).toBe('agenda_inconnu')
    expect((await envoyer({ action: 'creer', evenement: evenement({ chantierId: C_SOC_B }) })).json.error).toBe('chantier_inconnu')
    expect((await envoyer({ action: 'modifier', id: EV_B, evenement: evenement() })).status).toBe(404)
    expect((await envoyer({ action: 'supprimer', id: EV_B })).status).toBe(404)
    expect((await envoyer({ action: 'statut', id: EV_B, statut: 'annule' })).status).toBe(404)
    expect((await envoyer({ action: 'retirer_agenda', id: AG_B })).status).toBe(404)
    expect(etat.tables.evenements_agenda_btp.find(e => e.id === EV_B)).toMatchObject({ titre: 'Événement B', statut: 'prevu' })
    expect(etat.tables.agendas_btp.find(a => a.id === AG_B)).toMatchObject({ archive_le: null })
  })

  it('refuse un événement dans un agenda retiré', async () => {
    expect((await envoyer({ action: 'creer', evenement: evenement({ agendaId: AG_A_RETIRE }) })).json.error).toBe('agenda_inconnu')
  })

  it('marque fait, puis supprime un événement de la société', async () => {
    const fait = await envoyer({ action: 'statut', id: EV_A, statut: 'fait' })
    expect(fait.json.evenement.statut).toBe('fait')
    expect((await envoyer({ action: 'supprimer', id: EV_A })).status).toBe(200)
    expect(etat.tables.evenements_agenda_btp.some(e => e.id === EV_A)).toBe(false)
  })

  it('valide la saisie avant toute écriture', async () => {
    const { status } = await envoyer({ action: 'creer', evenement: evenement({ heureDebut: '14:00', heureFin: '13:00' }) })
    expect(status).toBe(400)
    expect(ecrituresAgenda()).toHaveLength(0)
  })

  it('ne modifie pas un agenda de la société B, ni avec un employé d’une autre société', async () => {
    expect((await envoyer({ action: 'modifier_agenda', id: AG_B, agenda: { nom: 'Pris', couleur: '#16A34A' } })).status).toBe(404)
    expect(etat.tables.agendas_btp.find(a => a.id === AG_B)).toMatchObject({ nom: 'Agenda B' })
    const membreB = etat.tables.membres_btp.find(m => m.owner_id === SOC_B) as Ligne
    const r = await envoyer({ action: 'modifier_agenda', id: AG_A, agenda: { nom: 'Gérant', couleur: '#16A34A', membreId: membreB.id } })
    expect(r.json.error).toBe('employe_inconnu')
  })

  it('droits du compte illisibles (panne) : 503 à réessayer, jamais un agenda vide', async () => {
    etat.user = SECRETAIRE
    etat.pannes.set('pro_team_members', 10)
    const { status, json } = await lire()
    expect(status).toBe(503)
    expect(json.error).toBe('equipe_illisible')
  })
})
