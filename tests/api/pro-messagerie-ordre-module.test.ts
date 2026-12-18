// @vitest-environment node
// tests/api/pro-messagerie-ordre-module.test.ts — garde du parcours du prestataire (décision du 18/12/2026).
//
// Les ordres de service du module judiciaire sont écartés des lecteurs de l'espace Syndic par leur marque. Le
// prestataire, lui, ne lit jamais cette marque : PATCH /api/pro/messagerie doit continuer à faire avancer un ordre du
// module (accepter, démarrer, terminer) et la mission marquée qui le porte. Ce test est vert sans changement de code ;
// il rougirait si le filtre de l'espace Syndic était posé sur ce parcours. L'état est lu dans les tables après chaque
// appel (le test existant pro-messagerie.test.ts ne vérifie que les appels).

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxPostgrest } from '../helpers/faux-postgrest'
import { COLONNES_PROFILES_ARTISAN, creerFauxPostgrest } from '../helpers/faux-postgrest'
import { CABINET, COLONNES_SYNDIC_MISSIONS, ID_MODULE, ID_NULLE, MARQUE, missionsDuJeu } from '../helpers/jeu-ordres-module'

const h = vi.hoisted(() => ({ base: null as FauxPostgrest | null }))
const PRESTATAIRE = 'c0000000-0000-4000-8000-000000000001'
const CONVERSATION = 'c0000000-0000-4000-8000-000000000002'
const ORDRE = 'c0000000-0000-4000-8000-000000000003'

type Ligne = Record<string, unknown>
type Reponse = { data: Ligne | null; error: unknown }
interface Requete { select: (colonnes?: string, options?: unknown) => Requete; single: () => Promise<Reponse> }

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn(), addBreadcrumb: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => true),
  getClientIP: vi.fn(() => '127.0.0.1'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/auth-helpers', async (orig) => ({
  ...(await orig<object>()),
  getAuthUser: vi.fn(async () => ({ id: PRESTATAIRE, email: 'contact@plomberie-des-quais.exemple', app_metadata: { role: 'artisan' }, user_metadata: {} })),
  getUserRole: vi.fn(() => 'artisan'),
}))
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: {
    // Le faux PostgREST ne lit pas les relations imbriquées : la lecture « message + sa conversation » de la route est
    // servie par une lecture simple du message, complétée par la ligne de la conversation.
    from: (table: string) => {
      const base = h.base as FauxPostgrest
      const requete = base.from(table) as Requete
      const { select, single } = requete
      requete.select = (colonnes, options) => {
        if (!colonnes?.includes('conversations!inner')) return select(colonnes, options)
        select('*')
        requete.single = async () => {
          const r = await single()
          if (r.data) r.data.conversations = base.tables.conversations.find((c) => c.id === r.data?.conversation_id) ?? null
          return r
        }
        return requete
      }
      return requete
    },
  },
}))

const { PATCH } = await import('@/app/api/pro/messagerie/route')

const base = () => h.base as FauxPostgrest
const mission = (id: string) => base().tables.syndic_missions.find((m) => m.id === id) as Ligne
const messageOrdre = () => base().tables.conversation_messages.find((m) => m.id === ORDRE) as Ligne & { ordre_mission: Ligne }
const messagesSysteme = () => base().tables.conversation_messages.filter((m) => m.type === 'system')

async function agir(action: string) {
  const res = await PATCH(new NextRequest('https://vitfix.test/api/pro/messagerie', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message_id: ORDRE, action, artisan_user_id: PRESTATAIRE, artisan_name: 'Plomberie des Quais' }),
  }))
  return res.status
}

beforeEach(() => {
  h.base = creerFauxPostgrest({
    syndic_missions: COLONNES_SYNDIC_MISSIONS,
    conversations: new Set(['id', 'artisan_id', 'contact_id', 'contact_type', 'contact_name']),
    conversation_messages: new Set(['id', 'conversation_id', 'sender_id', 'type', 'content', 'metadata', 'ordre_mission', 'created_at']),
    syndic_signalements: new Set(['id', 'cabinet_id', 'statut', 'artisan_assigne', 'updated_at']),
    syndic_signalement_messages: new Set(['signalement_id', 'auteur', 'role', 'texte']),
    profiles_artisan: COLONNES_PROFILES_ARTISAN,
    bookings: new Set(['id', 'artisan_id', 'status', 'statut', 'booking_time', 'intervention_time', 'duration_minutes']),
  })
  base().tables.syndic_missions.push(...missionsDuJeu())
  base().tables.conversations.push({ id: CONVERSATION, artisan_id: PRESTATAIRE, contact_id: CABINET, contact_type: 'pro', contact_name: 'Cabinet de démonstration' })
  base().tables.conversation_messages.push({
    id: ORDRE, conversation_id: CONVERSATION, sender_id: 'u-gestion', type: 'ordre_mission', content: 'Remplacement de la minuterie du hall',
    metadata: { cote: 'donneur_ordre', syndic_mission_id: ID_MODULE, origine: MARQUE, reference_aj: 'OS-2026-901' },
    ordre_mission: {
      titre: 'Remplacement de la minuterie du hall', adresse: 'Résidence Les Tilleuls — Lot 27', date_souhaitee: '2026-12-22',
      description: 'Remplacement de la minuterie du hall', urgence: 'urgente', statut: 'en_attente', mission_id: null,
      syndic_mission_id: ID_MODULE, origine: MARQUE, reference_aj: 'OS-2026-901',
    },
    created_at: '2026-12-18T09:00:00Z',
  })
})

describe('PATCH /api/pro/messagerie — ordre du module judiciaire, côté prestataire', () => {
  it('accepter, démarrer, terminer : la mission marquée suit, le message d’ordre aussi, un message système à chaque étape', async () => {
    expect(mission(ID_MODULE).demandeur_role).toBe(MARQUE)

    expect(await agir('accepte')).toBe(200)
    expect(mission(ID_MODULE).statut).toBe('acceptee')
    expect(messageOrdre().ordre_mission.statut).toBe('accepte')
    expect(messagesSysteme()).toHaveLength(1)
    expect(messagesSysteme()[0]).toMatchObject({
      conversation_id: CONVERSATION, sender_id: PRESTATAIRE, metadata: { cote: 'artisan', ordre_message_id: ORDRE, statut: 'accepte' },
    })

    expect(await agir('en_cours')).toBe(200)
    expect(mission(ID_MODULE).statut).toBe('en_cours')
    expect(messageOrdre().ordre_mission.statut).toBe('en_cours')

    expect(await agir('termine')).toBe(200)
    expect(mission(ID_MODULE).statut).toBe('terminee')
    expect(messageOrdre().ordre_mission.statut).toBe('termine')
    expect(messagesSysteme().map((m) => (m.metadata as Ligne).statut)).toEqual(['accepte', 'en_cours', 'termine'])

    // La marque et les autres missions du cabinet ne bougent pas.
    expect(mission(ID_MODULE).demandeur_role).toBe(MARQUE)
    expect(mission(ID_NULLE).statut).toBe('en_attente')
    expect(base().requetes.filter((r) => r.erreur)).toEqual([])
  })
})
