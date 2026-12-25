// tests/lib/syndic-livraison-mission.test.ts
//
// Livraison d'une mission au compte Vitfix d'un prestataire (partagée par assign-mission et
// demandes/valider) : booking seulement avec une fiche artisan, conversation « pro » trouvée ou créée,
// ordre de mission marqué côté donneur d'ordre avec ses références, notification avec conversation_id,
// non-lu compté quand donneur d'ordre et prestataire sont le même compte (démo).

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { appelsDe, clientMemoire, nouvelleBase, type BaseMemoire } from '../api/syndic-supabase-memoire'
import { creerFauxPostgrest } from '../helpers/faux-postgrest'
import { CABINET as CABINET_DU_JEU, COLONNES_SYNDIC_MISSIONS, ID_COPRO, ID_MODULE, missionsDuJeu } from '../helpers/jeu-ordres-module'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))

const { livrerMission, localisationSignalement, prioriteMissionSyndic, estBookingMissionSyndic, retirerMissionNonLivree } = await import('@/lib/syndic/livraison-mission')

const ARTISAN = 'artisan-user'
const CABINET = 'cabinet-user'

let base: BaseMemoire
const sb = () => clientMemoire(base) as unknown as SupabaseClient

const mission = (over: Record<string, unknown> = {}) => ({
  artisanUserId: ARTISAN,
  cabinetId: CABINET,
  contactId: CABINET,
  contactName: 'Cabinet VitFix',
  senderId: CABINET,
  senderName: 'Frédéric',
  titre: 'Plomberie',
  description: "Fuite d'eau",
  adresse: 'Résidence Le Prado, lot 12',
  dateIntervention: '2026-10-13',
  priorite: 'normale',
  urgence: 'normale' as const,
  references: { signalement_id: 'sig-1', syndic_mission_id: 'mis-1' },
  ...over,
})

beforeEach(() => { base = nouvelleBase() })

describe('livrerMission', () => {
  it('sans fiche profiles_artisan : pas de booking, conversation « pro » créée, ordre + notification', async () => {
    base.inserts.conversations = { id: 'conv-neuve' }
    base.inserts.conversation_messages = { id: 'msg-ordre' }
    const r = await livrerMission(sb(), mission())
    expect(r).toEqual({ bookingId: null, conversationId: 'conv-neuve', messageId: 'msg-ordre', ordreEnvoye: true, notificationEnvoyee: true })
    expect(appelsDe(base, 'bookings')).toHaveLength(0)

    expect(appelsDe(base, 'conversations', 'insert')[0].donnees).toEqual({ artisan_id: ARTISAN, contact_id: CABINET, contact_type: 'pro', contact_name: 'Cabinet VitFix' })

    const ordre = appelsDe(base, 'conversation_messages', 'insert')[0].donnees as Record<string, unknown>
    expect(ordre).toMatchObject({
      conversation_id: 'conv-neuve',
      sender_id: CABINET,
      type: 'ordre_mission',
      metadata: { cote: 'donneur_ordre', signalement_id: 'sig-1', syndic_mission_id: 'mis-1' },
    })
    expect(ordre.ordre_mission).toMatchObject({
      titre: 'Plomberie', adresse: 'Résidence Le Prado, lot 12', date_souhaitee: '2026-10-13', statut: 'en_attente',
      urgence: 'normale', mission_id: null, signalement_id: 'sig-1', syndic_mission_id: 'mis-1',
    })

    const notif = appelsDe(base, 'artisan_notifications', 'insert')[0].donnees as Record<string, unknown>
    expect(notif).toMatchObject({ artisan_id: ARTISAN, type: 'new_mission', read: false })
    expect(notif.data_json).toMatchObject({ conversation_id: 'conv-neuve', message_id: 'msg-ordre', contact_type: 'pro', signalement_id: 'sig-1', syndic_mission_id: 'mis-1' })

    expect(appelsDe(base, 'syndic_messages', 'insert')[0].donnees).toMatchObject({ cabinet_id: CABINET, artisan_user_id: ARTISAN, sender_role: 'syndic' })
  })

  it('avec fiche artisan : booking sur son agenda, référencé par l’ordre de mission', async () => {
    base.lignes.profiles_artisan = [{ id: 'profil-1', user_id: ARTISAN }]
    base.inserts.bookings = { id: 'booking-1' }
    base.lignes.conversations = [{ id: 'conv-existante', artisan_id: ARTISAN, contact_id: CABINET, contact_type: 'pro' }]
    const r = await livrerMission(sb(), mission())
    expect(r.bookingId).toBe('booking-1')
    expect(appelsDe(base, 'bookings', 'insert')[0].donnees).toMatchObject({ artisan_id: 'profil-1', client_id: CABINET, booking_date: '2026-10-13' })
    // Conversation existante reprise (pas de doublon).
    expect(appelsDe(base, 'conversations', 'insert')).toHaveLength(0)
    expect(r.conversationId).toBe('conv-existante')
    const ordre = appelsDe(base, 'conversation_messages', 'insert')[0].donnees as { ordre_mission: Record<string, unknown> }
    expect(ordre.ordre_mission.mission_id).toBe('booking-1')
    // Notes reconnues comme mission syndic (pas de rappel e-mail J-1 au « client » = donneur d'ordre).
    const { notes } = appelsDe(base, 'bookings', 'insert')[0].donnees as { notes: string }
    expect(estBookingMissionSyndic(notes)).toBe(true)
  })

  it('estBookingMissionSyndic : notes « [Mission Syndic] … » seulement', () => {
    expect(estBookingMissionSyndic('[Mission Syndic] Plomberie\nFuite')).toBe(true)
    expect(estBookingMissionSyndic('  [Mission Syndic] Plomberie')).toBe(true)
    expect(estBookingMissionSyndic('Client absent le matin')).toBe(false)
    expect(estBookingMissionSyndic(null)).toBe(false)
    expect(estBookingMissionSyndic(undefined)).toBe(false)
  })

  it('même compte des deux côtés : le message est compté non lu pour le prestataire', async () => {
    base.lignes.conversations = [{ id: 'conv-demo', artisan_id: CABINET, contact_id: CABINET, contact_type: 'pro', unread_count: 2 }]
    await livrerMission(sb(), mission({ artisanUserId: CABINET }))
    const majs = appelsDe(base, 'conversations', 'update').map((a) => a.donnees)
    expect(majs).toContainEqual({ unread_count: 3 })
  })

  it('comptes distincts : unread_count laissé au trigger', async () => {
    base.lignes.conversations = [{ id: 'conv-1', artisan_id: ARTISAN, contact_id: CABINET, contact_type: 'pro', unread_count: 0 }]
    await livrerMission(sb(), mission())
    const majs = appelsDe(base, 'conversations', 'update').map((a) => a.donnees as Record<string, unknown>)
    expect(majs.some((d) => 'unread_count' in d)).toBe(false)
  })

  it('échec de la notification : signalé dans le résultat, le reste est livré', async () => {
    base.erreurs['artisan_notifications.insert'] = { message: 'fk violation' }
    const r = await livrerMission(sb(), mission())
    expect(r.ordreEnvoye).toBe(true)
    expect(r.notificationEnvoyee).toBe(false)
  })

  it('ordre de l’Administrateur judiciaire : origine et numéro sur l’ordre, ses métadonnées et la notification, sans signalement', async () => {
    base.inserts.conversation_messages = { id: 'msg-ordre' }
    const marque = { origine: 'administrateur_judiciaire' as const, reference_aj: 'OS-2026-051' }
    await livrerMission(sb(), mission({ references: { syndic_mission_id: 'mis-aj' }, marque }))
    const ordre = appelsDe(base, 'conversation_messages', 'insert')[0].donnees as Record<string, Record<string, unknown>>
    expect(ordre.metadata).toEqual({ cote: 'donneur_ordre', syndic_mission_id: 'mis-aj', ...marque })
    expect(ordre.ordre_mission).toMatchObject({ statut: 'en_attente', syndic_mission_id: 'mis-aj', ...marque })
    expect(ordre.ordre_mission).not.toHaveProperty('signalement_id')
    const notif = appelsDe(base, 'artisan_notifications', 'insert')[0].donnees as { data_json: Record<string, unknown> }
    expect(notif.data_json).toMatchObject({ syndic_mission_id: 'mis-aj', ...marque })
  })

  it("le côté de l'ordre ne se change pas par ses références : cote 'donneur_ordre' écrit en dernier", async () => {
    base.inserts.conversation_messages = { id: 'msg-ordre' }
    const references = { syndic_mission_id: 'mis-1', cote: 'artisan' }
    await livrerMission(sb(), mission({ references }))
    const ordre = appelsDe(base, 'conversation_messages', 'insert')[0].donnees as Record<string, Record<string, unknown>>
    expect(ordre.metadata).toEqual({ syndic_mission_id: 'mis-1', cote: 'donneur_ordre' })
  })

  it('ordre du Syndic v54 (sans marque) : aucune origine écrite', async () => {
    await livrerMission(sb(), mission())
    const ordre = appelsDe(base, 'conversation_messages', 'insert')[0].donnees as Record<string, Record<string, unknown>>
    expect(ordre.metadata).not.toHaveProperty('origine')
    expect(ordre.ordre_mission).not.toHaveProperty('origine')
  })
})

describe('retirerMissionNonLivree', () => {
  it('supprime la mission du cabinet et annule le booking posé', async () => {
    await retirerMissionNonLivree(sb(), 'mis-1', CABINET, 'booking-1', 'test')
    const [suppression] = appelsDe(base, 'syndic_missions', 'delete')
    expect(suppression.eq).toEqual([['id', 'mis-1'], ['cabinet_id', CABINET]])
    expect(appelsDe(base, 'syndic_missions', 'update')).toHaveLength(0)
    const [booking] = appelsDe(base, 'bookings', 'update')
    expect(booking.donnees).toEqual({ status: 'cancelled', statut: 'annule' })
    expect(booking.eq).toEqual([['id', 'booking-1']])
  })

  it('suppression refusée : la mission est annulée (toujours dans le cabinet) ; sans booking, rien d’autre', async () => {
    base.erreurs['syndic_missions.delete'] = { message: 'fk' }
    await retirerMissionNonLivree(sb(), 'mis-1', CABINET, null, 'test')
    const [annulation] = appelsDe(base, 'syndic_missions', 'update')
    expect(annulation.donnees).toMatchObject({ statut: 'annulee' })
    expect(annulation.eq).toEqual([['id', 'mis-1'], ['cabinet_id', CABINET]])
    expect(appelsDe(base, 'bookings')).toHaveLength(0)
  })
})

describe('helpers', () => {
  it('prioriteMissionSyndic : uniquement les valeurs du CHECK syndic_missions', () => {
    expect(prioriteMissionSyndic('urgente')).toBe('urgente')
    expect(prioriteMissionSyndic('planifiee')).toBe('planifiee')
    expect(prioriteMissionSyndic('haute')).toBe('normale')
    expect(prioriteMissionSyndic('basse')).toBe('normale')
    expect(prioriteMissionSyndic(null)).toBe('normale')
  })

  it('localisationSignalement : lot privatif ou parties communes', () => {
    expect(localisationSignalement({ immeuble_nom: 'Le Prado', batiment: 'A', etage: '3', num_lot: '12', est_partie_commune: false, zone_signalee: null }))
      .toBe('Le Prado, bât. A, étage 3, lot 12')
    expect(localisationSignalement({ immeuble_nom: 'Le Prado', batiment: null, etage: null, num_lot: null, est_partie_commune: true, zone_signalee: 'Hall' }))
      .toBe('Le Prado, parties communes : Hall')
  })
})

// Décision du 18/12/2026 : un ordre du module judiciaire n'est plus recopié dans l'ancien canal syndic_messages, que
// lit l'ancien tableau de bord de l'espace Syndic. Le prestataire le reçoit toujours par les trois autres voies.
describe('livrerMission — ordre du module judiciaire et ancien canal', () => {
  const marque = { origine: 'administrateur_judiciaire' as const, reference_aj: 'OS-2026-901' }

  it('avec une marque d’origine : aucune écriture dans syndic_messages ; rendez-vous, conversation, ordre et notification livrés', async () => {
    base.lignes.profiles_artisan = [{ id: 'profil-1', user_id: ARTISAN }]
    base.inserts.bookings = { id: 'booking-1' }
    base.inserts.conversations = { id: 'conv-neuve' }
    base.inserts.conversation_messages = { id: 'msg-ordre' }
    const r = await livrerMission(sb(), mission({ references: { syndic_mission_id: 'mis-901' }, marque }))
    expect(r).toEqual({ bookingId: 'booking-1', conversationId: 'conv-neuve', messageId: 'msg-ordre', ordreEnvoye: true, notificationEnvoyee: true })
    expect(appelsDe(base, 'syndic_messages')).toHaveLength(0)
    expect(appelsDe(base, 'bookings', 'insert')).toHaveLength(1)
    expect(appelsDe(base, 'conversations', 'insert')).toHaveLength(1)
    expect((appelsDe(base, 'conversation_messages', 'insert')[0].donnees as { type: string }).type).toBe('ordre_mission')
    expect(appelsDe(base, 'artisan_notifications', 'insert')).toHaveLength(1)
  })

  it('sans marque : la copie dans syndic_messages reste écrite', async () => {
    await livrerMission(sb(), mission())
    expect(appelsDe(base, 'syndic_messages', 'insert')).toHaveLength(1)
  })
})

// Garde : retirerMissionNonLivree sert aussi la route du module. Elle ne doit pas porter le filtre qui écarte les
// ordres du module des lecteurs de l'espace Syndic, sinon un ordre du module non livré resterait en base.
describe('retirerMissionNonLivree — ordre du module judiciaire', () => {
  it('supprime la mission marquée, et elle seule', async () => {
    const faux = creerFauxPostgrest({ syndic_missions: COLONNES_SYNDIC_MISSIONS, bookings: new Set(['id', 'status', 'statut']) })
    faux.tables.syndic_missions.push(...missionsDuJeu())
    await retirerMissionNonLivree({ from: faux.from } as unknown as SupabaseClient, ID_MODULE, CABINET_DU_JEU, null, 'essai')
    expect(faux.tables.syndic_missions.map((l) => l.id)).not.toContain(ID_MODULE)
    expect(faux.tables.syndic_missions).toHaveLength(3)
    expect(faux.tables.syndic_missions.map((l) => l.id)).toContain(ID_COPRO)
  })
})
