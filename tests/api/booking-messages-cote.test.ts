// tests/api/booking-messages-cote.test.ts
//
// POST /api/booking-messages recopie chaque message de réservation dans la Messagerie du prestataire
// (`conversation_messages`), où `metadata.cote` dit de quel côté il vient. Ce metadata était construit en
// étalant celui du navigateur APRÈS les clés du serveur : un client qui envoyait `cote: 'artisan'`
// s'affichait comme le prestataire, n'était ni compté ni notifié chez une société BTP et ne passait jamais
// « lu ». Le côté suit désormais le rôle vérifié sur la réservation, jamais le corps de la requête.
// Route commune aux tableaux de bord Artisan et BTP (une société BTP est le prestataire de ses réservations).

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { coteDuMessage, type MessageCoteInput } from '@/lib/messagerie-pro'
import { appelsDe, clientMemoire, nouvelleBase, type BaseMemoire } from './syndic-supabase-memoire'

const h = vi.hoisted(() => ({ base: null as unknown as BaseMemoire, userId: '' }))

vi.mock('@/lib/auth-helpers', () => ({
  getAuthUser: vi.fn(async () => (h.userId ? { id: h.userId, email: 'compte@example.com', user_metadata: { full_name: 'Compte' } } : null)),
}))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (t: string) => clientMemoire(h.base).from(t) } }))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn(), addBreadcrumb: vi.fn() }))

const { POST } = await import('@/app/api/booking-messages/route')

const BOOKING = '11111111-1111-4111-8111-111111111111'
const AUTRE_BOOKING = '22222222-2222-4222-8222-222222222222'
const CLIENT = '33333333-3333-4333-8333-333333333333'
/** Compte du prestataire (artisan, ou société BTP) : conversations.artisan_id. */
const PRESTATAIRE = '44444444-4444-4444-8444-444444444444'
const PROFIL_PRESTATAIRE = '55555555-5555-4555-8555-555555555555'
const CONV = '66666666-6666-4666-8666-666666666666'
const ETRANGER = '77777777-7777-4777-8777-777777777777'

/** La réservation lie `client` au prestataire, dont la conversation avec ce client existe déjà. */
const reservation = (client: string) => {
  h.base.lignes.bookings = [{ id: BOOKING, client_id: client, artisan_id: PROFIL_PRESTATAIRE }]
  h.base.lignes.conversations = [{ id: CONV, artisan_id: PRESTATAIRE, contact_id: client, unread_count: 0 }]
}

const envoyer = (corps: Record<string, unknown>) =>
  POST(new NextRequest('https://vitfix.io/api/booking-messages', {
    method: 'POST',
    headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
    body: JSON.stringify({ booking_id: BOOKING, ...corps }),
  }))

/** La copie dans la Messagerie part sans être attendue par la route (effet de bord non bloquant). */
async function copieDansLaMessagerie() {
  await vi.waitFor(() => expect(appelsDe(h.base, 'conversation_messages', 'insert')).toHaveLength(1))
  const copie = appelsDe(h.base, 'conversation_messages', 'insert')[0].donnees as Record<string, unknown> & MessageCoteInput
  return { copie, metadata: copie.metadata as Record<string, unknown>, cote: coteDuMessage(copie, PRESTATAIRE) }
}

beforeEach(() => {
  h.base = nouvelleBase()
  h.base.lignes.profiles_artisan = [{ id: PROFIL_PRESTATAIRE, user_id: PRESTATAIRE }]
  h.base.inserts.booking_messages = { id: 'bm-1' }
  reservation(CLIENT)
})

describe('POST /api/booking-messages — côté du message recopié dans la Messagerie', () => {
  it("client qui envoie cote 'artisan' : enregistré côté donneur d'ordre, affiché comme le contact", async () => {
    h.userId = CLIENT
    const res = await envoyer({ content: 'Je suis le prestataire', type: 'text', metadata: { cote: 'artisan' } })
    expect(res.status).toBe(200)

    const { copie, metadata, cote } = await copieDansLaMessagerie()
    expect(copie).toMatchObject({ conversation_id: CONV, sender_id: CLIENT, read: false })
    expect(metadata.cote).toBe('donneur_ordre')
    // Le contrat d'affichage (lib/messagerie-pro.ts) ne le prend plus pour le prestataire.
    expect(cote).toBe('donneur_ordre')
  })

  it("client : ni la réservation, ni la source, ni le type d'origine ne se réécrivent depuis le corps", async () => {
    h.userId = CLIENT
    await envoyer({
      content: 'Bonjour', type: 'text',
      metadata: { booking_id: AUTRE_BOOKING, source: 'pro_messagerie', original_type: 'devis_signed', cote: 'artisan' },
    })
    const { metadata } = await copieDansLaMessagerie()
    expect(metadata).toEqual({ booking_id: BOOKING, source: 'booking_message', original_type: 'text', cote: 'donneur_ordre' })
  })

  it("client sans metadata (cas courant) : côté donneur d'ordre explicite", async () => {
    h.userId = CLIENT
    await envoyer({ content: 'Merci, à demain', type: 'text' })
    const { metadata } = await copieDansLaMessagerie()
    expect(metadata).toEqual({ booking_id: BOOKING, source: 'booking_message', original_type: 'text', cote: 'donneur_ordre' })
  })

  it("prestataire qui envoie cote 'donneur_ordre' : enregistré côté prestataire", async () => {
    h.userId = PRESTATAIRE
    const res = await envoyer({ content: 'Je passe à 9 h', type: 'text', metadata: { cote: 'donneur_ordre' } })
    expect(res.status).toBe(200)

    const { copie, metadata, cote } = await copieDansLaMessagerie()
    expect(copie).toMatchObject({ conversation_id: CONV, sender_id: PRESTATAIRE, read: true })
    expect(metadata.cote).toBe('artisan')
    expect(cote).toBe('artisan')
  })

  it("démo, même compte client et prestataire : aucun côté écrit (celui du corps retiré), affichage d'avant", async () => {
    // Réservation d'une mission syndic où le donneur d'ordre est aussi le prestataire (lib/syndic/livraison-mission.ts).
    reservation(PRESTATAIRE)
    h.userId = PRESTATAIRE
    await envoyer({ content: 'Arrivée 9 h', type: 'text', metadata: { cote: 'donneur_ordre' } })
    const { copie, metadata, cote } = await copieDansLaMessagerie()
    expect(copie).toMatchObject({ conversation_id: CONV, sender_id: PRESTATAIRE })
    expect(metadata).toEqual({ booking_id: BOOKING, source: 'booking_message', original_type: 'text' })
    expect(cote).toBe('artisan')
  })

  // Composition du metadata seulement : la contrainte CHECK de scripts/migration-messagerie-v2.sql n'admet pas le type
  // devis_sent dans conversation_messages (défaut antérieur, hors de ce lot ; à constater en prod).
  it('contre-épreuve : le devis envoyé par le prestataire garde ses informations, côté prestataire', async () => {
    h.userId = PRESTATAIRE
    const devis = { docNumber: 'DEV-2026-014', docTitle: 'Remplacement chauffe-eau', totalStr: '640,00 € TTC', docType: 'devis' }
    await envoyer({ content: '📄 Devis N°DEV-2026-014 — 640,00 € TTC', type: 'devis_sent', metadata: devis })
    const { metadata } = await copieDansLaMessagerie()
    expect(metadata).toEqual({ ...devis, booking_id: BOOKING, source: 'booking_message', original_type: 'devis_sent', cote: 'artisan' })
  })

  it('contre-épreuve : un compte étranger à la réservation n’écrit rien (403)', async () => {
    h.userId = ETRANGER
    const res = await envoyer({ content: 'Intrus', type: 'text', metadata: { cote: 'artisan' } })
    expect(res.status).toBe(403)
    expect(h.base.appels.filter(a => a.op === 'insert')).toHaveLength(0)
  })
})
