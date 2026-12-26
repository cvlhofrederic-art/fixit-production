// tests/api/pro-messagerie.test.ts
//
// /api/pro/messagerie — côté prestataire (tableaux de bord Artisan ET BTP).
// Démo : le super admin impersonne 'artisan' ou 'pro_societe' (même user id que le
// syndic donneur d'ordre). On vérifie :
//   - PATCH : contrôle de propriété de l'ordre (IDOR), message système au nom du
//     prestataire avec metadata.cote = 'artisan', enchaînement des statuts, suivi de la
//     mission syndic liée ;
//   - POST : sender_id forcé, metadata.cote = 'artisan', documents (devis / rapport /
//     facture) réservés aux conversations Pro ;
//   - GET : messages d'une conversation seulement si elle appartient au prestataire.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

type Filtre = [string, string, unknown]
type Appel = {
  table: string
  op: 'select' | 'insert' | 'update'
  colonnes?: string
  payload?: Record<string, unknown>
  filtres: Filtre[]
  /** order(col, { ascending }) : [col, croissant] */
  tri?: [string, boolean]
  limite?: number
}
type Reponse = { data: unknown; error: unknown }

const h = vi.hoisted(() => {
  const appels: Appel[] = []
  const etat = {
    user: null as null | { id: string; email: string; app_metadata: Record<string, unknown> },
    repondre: (_a: Appel): Reponse => ({ data: null, error: null }),
  }
  const from = (table: string) => {
    const appel: Appel = { table, op: 'select', filtres: [] }
    appels.push(appel)
    const b: Record<string, unknown> = {}
    b.select = (cols?: string) => { if (appel.op === 'select') appel.colonnes = cols; return b }
    b.insert = (p: Record<string, unknown>) => { appel.op = 'insert'; appel.payload = p; return b }
    b.update = (p: Record<string, unknown>) => { appel.op = 'update'; appel.payload = p; return b }
    for (const m of ['eq', 'neq', 'in', 'or']) b[m] = (col: string, val: unknown) => { appel.filtres.push([m, col, val]); return b }
    b.order = (col: string, opts?: { ascending?: boolean }) => { appel.tri = [col, opts?.ascending !== false]; return b }
    b.limit = (n: number) => { appel.limite = n; return b }
    b.single = () => Promise.resolve(etat.repondre(appel))
    b.maybeSingle = () => Promise.resolve(etat.repondre(appel))
    b.then = (ok: (v: Reponse) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(etat.repondre(appel)).then(ok, ko)
    return b
  }
  return { appels, etat, from }
})

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn(), addBreadcrumb: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => true),
  getClientIP: vi.fn(() => '127.0.0.1'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/auth-helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth-helpers')>()),
  getAuthUser: vi.fn(async () => h.etat.user),
  getUserRole: vi.fn((u: { app_metadata?: { role?: string } }) => u?.app_metadata?.role || ''),
}))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (t: string) => h.from(t) } }))

const { GET, POST, PATCH } = await import('@/app/api/pro/messagerie/route')

// Compte unique de la démo : super admin qui impersonne le prestataire
const MOI = '389c1c99-49f3-41d9-8bb3-e19ecbfb3dd4'
const AUTRE_ARTISAN = '44444444-4444-4444-8444-444444444444'
const CONV = '55555555-5555-4555-8555-555555555555'
const MSG = '66666666-6666-4666-8666-666666666666'
const MISSION_SYNDIC = '77777777-7777-4777-8777-777777777777'
const SIGNALEMENT = '88888888-8888-4888-8888-888888888888'

const impersonne = (role: string) => {
  h.etat.user = { id: MOI, email: 'frederic@example.com', app_metadata: { role, _admin_override: true, _original_role: 'super_admin' } }
}

const requete = (method: 'GET' | 'POST' | 'PATCH', corps?: unknown, url = 'https://vitfix.io/api/pro/messagerie') =>
  new NextRequest(url, {
    method,
    headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
    ...(corps !== undefined ? { body: JSON.stringify(corps) } : {}),
  })

const appelsSur = (table: string, op?: Appel['op']) => h.appels.filter(a => a.table === table && (!op || a.op === op))
const filtre = (a: Appel, col: string) => a.filtres.find(([, c]) => c === col)?.[2]

// Ordre de mission tel qu'écrit à la validation dans le Syndic v54
const ordre = (statut: string, artisanConv = MOI) => ({
  id: MSG,
  conversation_id: CONV,
  sender_id: MOI,
  type: 'ordre_mission',
  content: 'Fuite colonne EF',
  ordre_mission: {
    titre: 'Plomberie', adresse: '12 rue Paradis, Marseille', date_souhaitee: '2026-10-13',
    description: 'Fuite colonne EF', urgence: 'normale', statut,
    mission_id: null, signalement_id: SIGNALEMENT, syndic_mission_id: MISSION_SYNDIC,
  },
  metadata: { cote: 'donneur_ordre' },
  conversations: { artisan_id: artisanConv, contact_id: MOI, contact_name: 'Cabinet Frédéric' },
})

// Mission syndic du cabinet telle qu'en base (vérifiée avant toute mise à jour par PATCH)
const MISSION_EN_BASE = { id: MISSION_SYNDIC, signalement_id: SIGNALEMENT }
const PROFIL_ARTISAN = 'profil-artisan-1'
const BOOKING = '12121212-1212-4121-8121-121212121212'

/** Base où l'ordre est lu, sa mission existe dans le cabinet et le prestataire a une fiche artisan. */
const repondeur = (o: unknown, autres: (a: Appel) => Reponse | undefined = () => undefined) => (a: Appel): Reponse => {
  const r = autres(a)
  if (r) return r
  if (a.table === 'conversation_messages' && a.op === 'select') return { data: o, error: null }
  if (a.table === 'syndic_missions' && a.op === 'select') return { data: MISSION_EN_BASE, error: null }
  if (a.table === 'profiles_artisan' && a.op === 'select') return { data: { id: PROFIL_ARTISAN }, error: null }
  return { data: null, error: null }
}

beforeEach(() => {
  h.appels.length = 0
  h.etat.repondre = () => ({ data: null, error: null })
  impersonne('artisan')
})

describe('PATCH /api/pro/messagerie — ordre de mission', () => {
  for (const role of ['artisan', 'pro_societe']) {
    it(`${role} (super admin impersonné, même compte que le syndic) : accepte → message système cote 'artisan' + mission syndic acceptée`, async () => {
      impersonne(role)
      h.etat.repondre = repondeur(ordre('en_attente'))

      const res = await PATCH(requete('PATCH', {
        message_id: MSG, action: 'accepte', artisan_user_id: MOI, artisan_name: 'Plomberie Fred', arrival_time: '09:30', duration_hours: '2',
      }))
      expect(res.status).toBe(200)

      const majOrdre = appelsSur('conversation_messages', 'update')[0]
      expect(majOrdre.payload?.ordre_mission).toMatchObject({ statut: 'accepte', arrival_time: '09:30', duration_minutes: 120, syndic_mission_id: MISSION_SYNDIC })

      const systeme = appelsSur('conversation_messages', 'insert')[0]
      expect(systeme.payload).toMatchObject({
        conversation_id: CONV, sender_id: MOI, type: 'system',
        metadata: { cote: 'artisan', ordre_message_id: MSG, statut: 'accepte' },
      })
      expect(String(systeme.payload?.content)).toContain('Mission acceptée')

      const mission = appelsSur('syndic_missions', 'update')[0]
      expect(mission.payload).toMatchObject({ statut: 'acceptee' })
      expect(filtre(mission, 'id')).toBe(MISSION_SYNDIC)
      expect(filtre(mission, 'cabinet_id')).toBe(MOI)
    })
  }

  // Réponse type d'une base où le signalement du cabinet existe
  const avecSignalement = (statut: string) => repondeur(ordre(statut), a =>
    a.table === 'syndic_signalements' && a.op === 'update' ? { data: { id: SIGNALEMENT }, error: null } : undefined)

  it('accepte : la demande du copropriétaire suit (acceptee) et le fil de la demande reprend le message d’acceptation', async () => {
    h.etat.repondre = avecSignalement('en_attente')
    const res = await PATCH(requete('PATCH', { message_id: MSG, action: 'accepte', artisan_name: 'Plomberie Fred', arrival_time: '09:30' }))
    expect(res.status).toBe(200)

    const sig = appelsSur('syndic_signalements', 'update')[0]
    expect(sig.payload).toMatchObject({ statut: 'acceptee' })
    expect(sig.payload).not.toHaveProperty('artisan_assigne')
    expect(filtre(sig, 'id')).toBe(SIGNALEMENT)
    expect(filtre(sig, 'cabinet_id')).toBe(MOI)

    const suivi = appelsSur('syndic_signalement_messages', 'insert')[0]
    expect(suivi.payload).toMatchObject({ signalement_id: SIGNALEMENT, auteur: 'Plomberie Fred', role: 'system' })
    expect(String(suivi.payload?.texte)).toContain('Mission acceptée — Plomberie Fred sera sur place')
  })

  it('démarrer / terminer : la demande passe en_cours puis terminee, avec une ligne dans son fil', async () => {
    h.etat.repondre = avecSignalement('accepte')
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'en_cours', artisan_name: 'Plomberie Fred' }))).status).toBe(200)
    expect(appelsSur('syndic_signalements', 'update')[0].payload).toMatchObject({ statut: 'en_cours' })
    expect(appelsSur('syndic_signalement_messages', 'insert')[0].payload).toMatchObject({ texte: "Plomberie Fred a démarré l'intervention." })

    h.appels.length = 0
    h.etat.repondre = avecSignalement('en_cours')
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'termine', artisan_name: 'Plomberie Fred' }))).status).toBe(200)
    expect(appelsSur('syndic_signalements', 'update')[0].payload).toMatchObject({ statut: 'terminee' })
    expect(appelsSur('syndic_signalement_messages', 'insert')[0].payload).toMatchObject({ texte: "Plomberie Fred a terminé l'intervention." })
  })

  it('refus : mission annulée, demande remise en attente sans prestataire (le syndic peut la confier à nouveau)', async () => {
    h.etat.repondre = avecSignalement('en_attente')
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'refuse', artisan_name: 'Plomberie Fred' }))).status).toBe(200)

    const mission = appelsSur('syndic_missions', 'update')[0]
    expect(mission.payload).toMatchObject({ statut: 'annulee' })
    expect(filtre(mission, 'cabinet_id')).toBe(MOI)

    const sig = appelsSur('syndic_signalements', 'update')[0]
    expect(sig.payload).toMatchObject({ statut: 'en_attente', artisan_assigne: null })
    expect(filtre(sig, 'cabinet_id')).toBe(MOI)
    expect(String(appelsSur('syndic_signalement_messages', 'insert')[0].payload?.texte)).toContain('a décliné la mission')
  })

  it("signalement absent du cabinet de la conversation : aucune ligne ajoutée à son fil", async () => {
    h.etat.repondre = repondeur(ordre('accepte'))
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'en_cours' }))).status).toBe(200)
    expect(appelsSur('syndic_signalements', 'update')).toHaveLength(1)
    expect(appelsSur('syndic_signalement_messages')).toHaveLength(0)
  })

  it('ordre sans références syndic (assign-mission historique) : ni mission ni demande touchées', async () => {
    const sansRefs = ordre('en_attente')
    sansRefs.ordre_mission = { ...sansRefs.ordre_mission, signalement_id: undefined as unknown as string, syndic_mission_id: undefined as unknown as string }
    h.etat.repondre = repondeur(sansRefs)
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'refuse' }))).status).toBe(200)
    expect(appelsSur('syndic_missions')).toHaveLength(0)
    expect(appelsSur('syndic_signalements')).toHaveLength(0)
  })

  it("ordre de l'Administrateur judiciaire (mission sans signalement) : la mission suit chaque étape, aucune demande touchée", async () => {
    // Ordre tel que livré depuis l'Administrateur judiciaire : ni signalement_id, origine et numéro d'ordre de service.
    const ordreAJ = (statut: string) => {
      const o = ordre(statut)
      const { signalement_id: _sansSignalement, ...json } = o.ordre_mission
      return { ...o, ordre_mission: { ...json, origine: 'administrateur_judiciaire', reference_aj: 'OS-2026-051' } }
    }
    const sansSignalement = (statut: string) =>
      repondeur(ordreAJ(statut), a => (a.table === 'syndic_missions' && a.op === 'select' ? { data: { id: MISSION_SYNDIC, signalement_id: null }, error: null } : undefined))
    for (const [statut, action, attendu] of [['en_attente', 'accepte', 'acceptee'], ['accepte', 'en_cours', 'en_cours'], ['en_cours', 'termine', 'terminee'], ['en_attente', 'refuse', 'annulee']]) {
      h.appels.length = 0
      h.etat.repondre = sansSignalement(statut)
      const res = await PATCH(requete('PATCH', { message_id: MSG, action, artisan_name: 'Frédéric Multiservice', arrival_time: '09:30' }))
      expect(res.status).toBe(200)
      const mission = appelsSur('syndic_missions', 'update')[0]
      expect(mission.payload).toMatchObject({ statut: attendu })
      expect(filtre(mission, 'id')).toBe(MISSION_SYNDIC)
      expect(filtre(mission, 'cabinet_id')).toBe(MOI)
      expect(appelsSur('syndic_signalements')).toHaveLength(0)
      expect(appelsSur('syndic_signalement_messages')).toHaveLength(0)
      // Origine et numéro conservés sur l'ordre mis à jour.
      expect(appelsSur('conversation_messages', 'update')[0].payload?.ordre_mission).toMatchObject({ statut: action, origine: 'administrateur_judiciaire', reference_aj: 'OS-2026-051' })
    }
  })

  it('références vérifiées en base : mission lue dans le cabinet de la conversation', async () => {
    h.etat.repondre = avecSignalement('en_attente')
    await PATCH(requete('PATCH', { message_id: MSG, action: 'accepte', arrival_time: '09:30' }))
    const lecture = appelsSur('syndic_missions', 'select')[0]
    expect(filtre(lecture, 'id')).toBe(MISSION_SYNDIC)
    expect(filtre(lecture, 'cabinet_id')).toBe(MOI)
  })

  it("mission absente du cabinet de la conversation : identifiants du JSON ignorés (ni mission, ni demande)", async () => {
    h.etat.repondre = repondeur(ordre('en_attente'), a => (a.table === 'syndic_missions' && a.op === 'select' ? { data: null, error: null } : undefined))
    const res = await PATCH(requete('PATCH', { message_id: MSG, action: 'accepte', arrival_time: '09:30' }))
    expect(res.status).toBe(200)
    expect(appelsSur('syndic_missions', 'update')).toHaveLength(0)
    expect(appelsSur('syndic_signalements')).toHaveLength(0)
    expect(appelsSur('syndic_signalement_messages')).toHaveLength(0)
    // L'ordre lui-même avance quand même (message système écrit).
    expect(appelsSur('conversation_messages', 'insert')).toHaveLength(1)
  })

  it('signalement du JSON différent de celui de la mission : identifiants ignorés', async () => {
    h.etat.repondre = repondeur(ordre('en_attente'), a =>
      a.table === 'syndic_missions' && a.op === 'select' ? { data: { id: MISSION_SYNDIC, signalement_id: '99999999-9999-4999-8999-999999999999' }, error: null } : undefined)
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'refuse' }))).status).toBe(200)
    expect(appelsSur('syndic_missions', 'update')).toHaveLength(0)
    expect(appelsSur('syndic_signalements')).toHaveLength(0)
  })

  it('lecture de la mission en erreur : identifiants ignorés, ordre traité', async () => {
    h.etat.repondre = repondeur(ordre('accepte'), a => (a.table === 'syndic_missions' && a.op === 'select' ? { data: null, error: { message: 'boom' } } : undefined))
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'en_cours' }))).status).toBe(200)
    expect(appelsSur('syndic_missions', 'update')).toHaveLength(0)
    expect(appelsSur('syndic_signalements')).toHaveLength(0)
  })

  const avecBooking = (statut: string) => {
    const o = ordre(statut)
    o.ordre_mission = { ...o.ordre_mission, mission_id: BOOKING as unknown as null }
    return o
  }

  it('accepte : booking de l’agenda mis à jour, filtré sur la fiche artisan du prestataire connecté', async () => {
    h.etat.repondre = repondeur(avecBooking('en_attente'))
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'accepte', arrival_time: '10:15', duration_hours: '1.5' }))).status).toBe(200)
    const profil = appelsSur('profiles_artisan', 'select')[0]
    expect(filtre(profil, 'user_id')).toBe(MOI)
    const booking = appelsSur('bookings', 'update')[0]
    expect(booking.payload).toMatchObject({ status: 'confirmed', statut: 'confirme', booking_time: '10:15', intervention_time: '10:15', duration_minutes: 90 })
    expect(filtre(booking, 'id')).toBe(BOOKING)
    expect(filtre(booking, 'artisan_id')).toBe(PROFIL_ARTISAN)
  })

  it('refus : booking annulé, filtré sur la fiche artisan', async () => {
    h.etat.repondre = repondeur(avecBooking('en_attente'))
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'refuse' }))).status).toBe(200)
    const booking = appelsSur('bookings', 'update')[0]
    expect(booking.payload).toEqual({ status: 'cancelled', statut: 'annule' })
    expect(filtre(booking, 'artisan_id')).toBe(PROFIL_ARTISAN)
  })

  it('prestataire sans fiche artisan : booking jamais touché', async () => {
    h.etat.repondre = repondeur(avecBooking('en_attente'), a => (a.table === 'profiles_artisan' ? { data: null, error: null } : undefined))
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'accepte', arrival_time: '09:00' }))).status).toBe(200)
    expect(appelsSur('bookings')).toHaveLength(0)
  })

  it("IDOR : l'ordre d'un AUTRE prestataire → 404, rien n'est modifié", async () => {
    h.etat.repondre = repondeur(ordre('en_attente', AUTRE_ARTISAN))
    const res = await PATCH(requete('PATCH', { message_id: MSG, action: 'refuse' }))
    expect(res.status).toBe(404)
    expect(h.appels.filter(a => a.op !== 'select')).toHaveLength(0)
  })

  // Relecture du 26/11/2026 : `societe` vaut null pour un artisan, et null === null laissait passer une conversation
  // sans prestataire (compte supprimé) : le refus d'un ordre de mission y annulait la mission du syndic.
  it('IDOR : conversation sans prestataire (artisan_id vide) → 404, rien n’est modifié', async () => {
    h.etat.repondre = repondeur(ordre('en_attente', null as unknown as string))
    const res = await PATCH(requete('PATCH', { message_id: MSG, action: 'refuse' }))
    expect(res.status).toBe(404)
    expect(h.appels.filter(a => a.op !== 'select')).toHaveLength(0)
  })

  it('artisan_user_id du corps différent du compte connecté → 403', async () => {
    const res = await PATCH(requete('PATCH', { message_id: MSG, action: 'accepte', artisan_user_id: AUTRE_ARTISAN }))
    expect(res.status).toBe(403)
    expect(h.appels).toHaveLength(0)
  })

  it('enchaînement des statuts : un ordre déjà accepté ne se ré-accepte pas (409, pas de 2e message)', async () => {
    h.etat.repondre = repondeur(ordre('accepte'))
    const res = await PATCH(requete('PATCH', { message_id: MSG, action: 'accepte', arrival_time: '09:00' }))
    expect(res.status).toBe(409)
    expect(h.appels.filter(a => a.op !== 'select')).toHaveLength(0)
  })

  it('démarrer puis terminer : statuts suivis sur la mission syndic ; refus → mission annulée', async () => {
    h.etat.repondre = repondeur(ordre('accepte'))
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'en_cours' }))).status).toBe(200)
    expect(appelsSur('syndic_missions', 'update')[0].payload).toMatchObject({ statut: 'en_cours' })
    expect(appelsSur('conversation_messages', 'insert')[0].payload).toMatchObject({ sender_id: MOI, metadata: { cote: 'artisan' } })

    h.appels.length = 0
    h.etat.repondre = repondeur(ordre('en_cours'))
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'termine' }))).status).toBe(200)
    expect(appelsSur('syndic_missions', 'update')[0].payload).toMatchObject({ statut: 'terminee' })

    h.appels.length = 0
    h.etat.repondre = repondeur(ordre('en_attente'))
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'refuse' }))).status).toBe(200)
    expect(appelsSur('syndic_missions', 'update')[0].payload).toMatchObject({ statut: 'annulee' })
    expect(appelsSur('conversation_messages', 'insert')[0].payload).toMatchObject({ metadata: { cote: 'artisan', statut: 'refuse' } })
  })

  it('corps invalide → 400 ; super admin non impersonné → 403 (rôle pro requis)', async () => {
    expect((await PATCH(requete('PATCH', { message_id: 'pas-un-uuid', action: 'accepte' }))).status).toBe(400)
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'valider' }))).status).toBe(400)
    h.etat.user = { id: MOI, email: 'frederic@example.com', app_metadata: { role: 'super_admin' } }
    expect((await PATCH(requete('PATCH', { message_id: MSG, action: 'accepte' }))).status).toBe(403)
  })
})

describe('POST /api/pro/messagerie — message du prestataire', () => {
  it('limite de débit : 30 messages / minute par compte, comme dans le fil du rendez-vous ; au-delà rien n’est écrit', async () => {
    const { checkRateLimit } = await import('@/lib/rate-limit')
    vi.mocked(checkRateLimit).mockResolvedValueOnce(false)
    const res = await POST(requete('POST', { artisan_user_id: MOI, contact_id: MOI, contact_type: 'pro', content: 'x' }))
    expect(res.status).toBe(429)
    expect(checkRateLimit).toHaveBeenLastCalledWith(`pro_msg_post_${MOI}`, 30, 60_000)
    expect(h.appels).toHaveLength(0)
  })

  const convPro = (a: Appel): Reponse => {
    if (a.table === 'conversations' && a.op === 'select') return { data: { id: CONV, contact_type: 'pro' }, error: null }
    if (a.table === 'conversation_messages' && a.op === 'insert') return { data: { id: 'nouveau', ...a.payload }, error: null }
    return { data: null, error: null }
  }

  it("réponse texte : sender_id forcé au compte connecté et metadata.cote = 'artisan'", async () => {
    h.etat.repondre = convPro
    const res = await POST(requete('POST', {
      artisan_user_id: MOI, contact_id: MOI, contact_type: 'pro', content: 'Je passe demain', type: 'text',
      sender_id: '99999999-9999-4999-8999-999999999999',
    }))
    expect(res.status).toBe(200)
    const insert = appelsSur('conversation_messages', 'insert')[0]
    expect(insert.payload).toMatchObject({ conversation_id: CONV, sender_id: MOI, type: 'text', content: 'Je passe demain', metadata: { cote: 'artisan' } })
    // Plus de notification « message entrant » fabriquée par le prestataire
    expect(appelsSur('artisan_notifications')).toHaveLength(0)
  })

  it("côté imposé : un corps qui annonce cote 'donneur_ordre' est refusé (400), rien n'est écrit", async () => {
    h.etat.repondre = convPro
    const res = await POST(requete('POST', {
      artisan_user_id: MOI, contact_id: MOI, contact_type: 'pro', content: 'Ordre du syndic', type: 'text',
      metadata: { cote: 'donneur_ordre' },
    }))
    expect(res.status).toBe(400)
    expect(appelsSur('conversation_messages', 'insert')).toHaveLength(0)
  })

  it('document : message text, metadata.document conservé (montant arrondi au centime)', async () => {
    h.etat.repondre = convPro
    const document = { type: 'devis', reference: 'D-2026-014', montant_ttc: 640.004, description: 'Remplacement colonne EF', date: '2026-10-12' }
    const res = await POST(requete('POST', {
      artisan_user_id: MOI, contact_id: MOI, contact_type: 'pro', type: 'text',
      content: '📄 Devis D-2026-014 — 640,00 € TTC — Remplacement colonne EF',
      metadata: { cote: 'artisan', document },
    }))
    expect(res.status).toBe(200)
    const insert = appelsSur('conversation_messages', 'insert')[0]
    expect(insert.payload).toMatchObject({
      type: 'text', sender_id: MOI,
      content: '📄 Devis D-2026-014 — 640,00 € TTC — Remplacement colonne EF',
      metadata: { cote: 'artisan', document: { ...document, montant_ttc: 640 } },
    })
  })

  it('conversation cherchée par type (une paire peut avoir une conversation particulier ET pro) : la plus ancienne du type demandé', async () => {
    h.etat.repondre = convPro
    await POST(requete('POST', { artisan_user_id: MOI, contact_id: MOI, contact_type: 'pro', content: 'Bien reçu' }))
    const recherche = appelsSur('conversations', 'select')[0]
    expect(filtre(recherche, 'artisan_id')).toBe(MOI)
    expect(filtre(recherche, 'contact_id')).toBe(MOI)
    expect(filtre(recherche, 'contact_type')).toBe('pro')
    expect(appelsSur('conversations', 'insert')).toHaveLength(0)

    h.appels.length = 0
    await POST(requete('POST', { artisan_user_id: MOI, contact_id: AUTRE_ARTISAN, content: 'Bonjour' }))
    expect(filtre(appelsSur('conversations', 'select')[0], 'contact_type')).toBe('particulier')
  })

  it("pas de conversation Pro existante avec ce contact → 404 : le prestataire ne crée pas de conversation Pro", async () => {
    h.etat.repondre = () => ({ data: null, error: null })
    const res = await POST(requete('POST', { artisan_user_id: MOI, contact_id: AUTRE_ARTISAN, contact_type: 'pro', content: 'Bonjour' }))
    expect(res.status).toBe(404)
    expect(appelsSur('conversations', 'insert')).toHaveLength(0)
    expect(appelsSur('conversation_messages', 'insert')).toHaveLength(0)
  })

  it('particulier sans conversation : elle est créée (flux inchangé)', async () => {
    h.etat.repondre = a => {
      if (a.table === 'profiles_artisan') return { data: [{ id: PROFIL_ARTISAN, company_name: 'Plomberie Fred' }], error: null }
      if (a.table === 'bookings') return { data: [{ id: BOOKING, artisan_id: PROFIL_ARTISAN, status: 'confirmed' }], error: null }
      if (a.table === 'conversations' && a.op === 'insert') return { data: { id: 'conv-part', contact_type: 'particulier' }, error: null }
      if (a.table === 'conversation_messages' && a.op === 'insert') return { data: { id: 'nouveau' }, error: null }
      return { data: null, error: null }
    }
    const res = await POST(requete('POST', { artisan_user_id: MOI, contact_id: AUTRE_ARTISAN, content: 'Bonjour' }))
    expect(res.status).toBe(200)
    expect(appelsSur('conversations', 'insert')[0].payload).toMatchObject({ artisan_id: MOI, contact_id: AUTRE_ARTISAN, contact_type: 'particulier' })
    expect(appelsSur('conversation_messages', 'insert')[0].payload).toMatchObject({ conversation_id: 'conv-part', sender_id: MOI })
  })

  it('erreur de lecture de la conversation → 500 journalisé, aucune conversation créée', async () => {
    h.etat.repondre = a => (a.table === 'conversations' && a.op === 'select' ? { data: null, error: { message: 'boom' } } : { data: null, error: null })
    const res = await POST(requete('POST', { artisan_user_id: MOI, contact_id: MOI, contact_type: 'pro', content: 'x' }))
    expect(res.status).toBe(500)
    expect(h.appels.filter(a => a.op !== 'select')).toHaveLength(0)
  })

  it('document sans texte : le résumé lisible est construit côté serveur', async () => {
    h.etat.repondre = convPro
    await POST(requete('POST', {
      artisan_user_id: MOI, contact_id: MOI, contact_type: 'pro',
      metadata: { document: { type: 'rapport', reference: 'R-7', description: 'Colonne remplacée', date: '2026-10-12' } },
    }))
    expect(appelsSur('conversation_messages', 'insert')[0].payload?.content).toBe("📝 Rapport d'intervention R-7 — Colonne remplacée")
  })

  it("document vers une conversation qui n'est pas Pro → 404, aucune conversation créée", async () => {
    h.etat.repondre = a => (a.table === 'conversations' && a.op === 'select' ? { data: { id: CONV, contact_type: 'particulier' }, error: null } : { data: null, error: null })
    const res = await POST(requete('POST', {
      artisan_user_id: MOI, contact_id: MOI, contact_type: 'pro',
      metadata: { document: { type: 'facture', reference: 'F-1', montant_ttc: 10, description: 'x', date: '2026-10-12' } },
    }))
    expect(res.status).toBe(404)
    expect(h.appels.filter(a => a.op !== 'select')).toHaveLength(0)
  })

  it("refuse un ordre de mission, un côté 'donneur_ordre' ou un document invalide (400)", async () => {
    h.etat.repondre = convPro
    const base = { artisan_user_id: MOI, contact_id: MOI, contact_type: 'pro', content: 'x' }
    expect((await POST(requete('POST', { ...base, type: 'ordre_mission' }))).status).toBe(400)
    expect((await POST(requete('POST', { ...base, metadata: { cote: 'donneur_ordre' } }))).status).toBe(400)
    expect((await POST(requete('POST', { ...base, metadata: { document: { type: 'devis', reference: 'D', montant_ttc: -1, description: 'x', date: '2026-10-12' } } }))).status).toBe(400)
    expect(appelsSur('conversation_messages', 'insert')).toHaveLength(0)
  })

  it('artisan_user_id différent du compte connecté → 403', async () => {
    const res = await POST(requete('POST', { artisan_user_id: AUTRE_ARTISAN, contact_id: MOI, content: 'x' }))
    expect(res.status).toBe(403)
  })
})

// 26/12/2026 : une réponse écrite depuis l'écran Messages à un client particulier n'était rangée que dans la Messagerie
// (`conversation_messages`). Son espace, lui, n'affiche que les messages de ses rendez-vous (`booking_messages`) : elle
// s'affichait comme envoyée chez le professionnel et n'arrivait jamais.
describe('POST /api/pro/messagerie — réponse à un client particulier', () => {
  const CLIENT = '99999999-9999-4999-8999-999999999999'
  const ANCIEN_RDV = '13131313-1313-4131-8131-131313131313'
  type Etat = { rendezVous?: Array<Record<string, unknown>>; fil?: Array<Record<string, unknown>>; panne?: (a: Appel) => boolean }
  const base = ({
    rendezVous = [
      { id: BOOKING, artisan_id: PROFIL_ARTISAN, status: 'confirmed' },
      { id: ANCIEN_RDV, artisan_id: PROFIL_ARTISAN, status: 'completed' },
    ],
    fil = [], panne = () => false,
  }: Etat = {}) => (a: Appel): Reponse => {
    if (panne(a)) return { data: null, error: { message: 'panne' } }
    if (a.table === 'profiles_artisan') return { data: [{ id: PROFIL_ARTISAN, company_name: 'Plomberie Fred' }], error: null }
    if (a.table === 'bookings') return { data: rendezVous, error: null }
    if (a.table === 'conversations' && a.op === 'select') return { data: { id: CONV, contact_type: 'particulier' }, error: null }
    if (a.table === 'conversation_messages' && a.op === 'select') return { data: fil, error: null }
    if (a.table === 'conversation_messages' && a.op === 'insert') return { data: { id: 'nouveau', ...a.payload }, error: null }
    return { data: null, error: null }
  }
  const repondreAuClient = () =>
    POST(requete('POST', { artisan_user_id: MOI, contact_id: CLIENT, contact_type: 'particulier', content: ' Je passe demain ', type: 'text' }))
  const remis = () => appelsSur('booking_messages', 'insert').map(a => a.payload)

  it('remise dans les messages de son rendez-vous, au nom de la société, puis gardée dans la conversation', async () => {
    h.etat.repondre = base()
    expect((await repondreAuClient()).status).toBe(200)
    expect(remis()).toEqual([{
      booking_id: BOOKING, sender_id: MOI, sender_role: 'artisan', sender_name: 'Plomberie Fred', content: 'Je passe demain', type: 'text',
    }])
    expect(appelsSur('conversation_messages', 'insert').map(a => a.payload)).toEqual([
      expect.objectContaining({ conversation_id: CONV, content: 'Je passe demain', metadata: { cote: 'artisan', booking_id: BOOKING } }),
    ])
    const lus = appelsSur('bookings', 'select')[0]
    expect(filtre(lus, 'client_id')).toBe(CLIENT)
    expect(filtre(lus, 'artisan_id')).toEqual([PROFIL_ARTISAN])
  })

  it('le rendez-vous du dernier échange, pas le plus récent', async () => {
    h.etat.repondre = base({ fil: [{ metadata: null }, { metadata: { booking_id: ANCIEN_RDV } }, { metadata: { booking_id: BOOKING } }] })
    await repondreAuClient()
    expect(remis()).toEqual([expect.objectContaining({ booking_id: ANCIEN_RDV })])
  })

  it('jamais dans un rendez-vous annulé, que le client ne voit plus, ni dans celui d’un autre', async () => {
    h.etat.repondre = base({
      rendezVous: [{ id: BOOKING, artisan_id: PROFIL_ARTISAN, status: 'cancelled' }, { id: ANCIEN_RDV, artisan_id: PROFIL_ARTISAN, status: null }],
      fil: [{ metadata: { booking_id: 'rendez-vous-d-un-autre' } }, { metadata: { booking_id: BOOKING } }],
    })
    await repondreAuClient()
    expect(remis()).toEqual([expect.objectContaining({ booking_id: ANCIEN_RDV })])
  })

  it.each([
    ['aucun rendez-vous', []],
    ['que des rendez-vous annulés', [{ id: BOOKING, artisan_id: PROFIL_ARTISAN, status: 'cancelled' }]],
  ])('%s : 409, rien n’est écrit ni affiché comme envoyé', async (_cas, rendezVous) => {
    h.etat.repondre = base({ rendezVous })
    const res = await repondreAuClient()
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'client_sans_rendez_vous' })
    expect(h.appels.filter(a => a.op !== 'select')).toEqual([])
  })

  it.each([
    ['rendez-vous illisibles', (a: Appel) => a.table === 'bookings'],
    ['fil illisible', (a: Appel) => a.table === 'conversation_messages' && a.op === 'select'],
    ['remise refusée', (a: Appel) => a.table === 'booking_messages'],
  ])('%s : 500, le message n’est pas gardé comme envoyé', async (_cas, panne) => {
    h.etat.repondre = base({ panne })
    expect((await repondreAuClient()).status).toBe(500)
    expect(appelsSur('conversation_messages', 'insert')).toEqual([])
  })

  it('conversation Pro : rien dans les rendez-vous, comme avant', async () => {
    h.etat.repondre = a => (a.table === 'conversations' ? { data: { id: CONV, contact_type: 'pro' }, error: null } : base()(a))
    const res = await POST(requete('POST', { artisan_user_id: MOI, contact_id: CLIENT, contact_type: 'pro', content: 'Bonjour' }))
    expect(res.status).toBe(200)
    expect(appelsSur('bookings')).toEqual([])
    expect(remis()).toEqual([])
  })
})

describe('GET /api/pro/messagerie — messages d\'une conversation', () => {
  const url = `https://vitfix.io/api/pro/messagerie?artisan_user_id=${MOI}&conversation_id=${CONV}`

  it("conversation d'un autre prestataire → 404, aucun message lu ni marqué lu", async () => {
    h.etat.repondre = () => ({ data: null, error: null })
    const res = await GET(requete('GET', undefined, url))
    expect(res.status).toBe(404)
    expect(appelsSur('conversation_messages')).toHaveLength(0)
    const controle = appelsSur('conversations', 'select')[0]
    expect(filtre(controle, 'id')).toBe(CONV)
    expect(filtre(controle, 'artisan_id')).toBe(MOI)
  })

  it('limite de débit GET : 240 requêtes / minute par compte (liste 8 s + fil 5 s + cloche)', async () => {
    const { checkRateLimit } = await import('@/lib/rate-limit')
    vi.mocked(checkRateLimit).mockClear()
    await GET(requete('GET', undefined, `https://vitfix.io/api/pro/messagerie?artisan_user_id=${MOI}&contact_type=pro`))
    expect(checkRateLimit).toHaveBeenCalledWith(`pro_msg_${MOI}`, 240, 60_000)
  })

  it('les 200 messages les plus RÉCENTS, renvoyés dans l’ordre chronologique', async () => {
    const m = (id: string, at: string) => ({ ...ordre('en_attente'), id, created_at: at })
    h.etat.repondre = a => {
      if (a.table === 'conversations' && a.op === 'select') return { data: { id: CONV }, error: null }
      // La base répond dans l'ordre demandé (décroissant).
      if (a.table === 'conversation_messages' && a.op === 'select') {
        return { data: [m('m3', '2026-10-12T10:00:00Z'), m('m2', '2026-10-12T09:00:00Z'), m('m1', '2026-10-12T08:00:00Z')], error: null }
      }
      return { data: null, error: null }
    }
    const res = await GET(requete('GET', undefined, url))
    expect(res.status).toBe(200)
    expect((await res.json()).messages.map((x: { id: string }) => x.id)).toEqual(['m1', 'm2', 'm3'])
    const lecture = appelsSur('conversation_messages', 'select')[0]
    expect(lecture.tri).toEqual(['created_at', false])
    expect(lecture.limite).toBe(200)
  })

  it('sa propre conversation → 200 avec les messages', async () => {
    h.etat.repondre = a => {
      if (a.table === 'conversations' && a.op === 'select') return { data: { id: CONV }, error: null }
      if (a.table === 'conversation_messages' && a.op === 'select') return { data: [ordre('en_attente')], error: null }
      return { data: null, error: null }
    }
    const res = await GET(requete('GET', undefined, url))
    expect(res.status).toBe(200)
    expect((await res.json()).messages).toHaveLength(1)
  })
})

// ═══ Compte invité dans une société BTP (26/11/2026) ═══
// L'écran envoie la société (artisan.user_id) ; la route exigeait le compte connecté : 403 partout, liste vide.
describe('Messagerie d’un compte invité dans une société BTP', () => {
  const SOCIETE = AUTRE_ARTISAN
  let compteur = 0
  /** Compte invité neuf (resolveCompanyId garde 60 s la société d'un compte) et ses lectures d'équipe. */
  const invite = (role: string, autres: (a: Appel) => Reponse | undefined = () => undefined, derogations: unknown[] = []) => {
    compteur += 1
    const id = `00000000-0000-4000-9400-${String(compteur).padStart(12, '0')}`
    h.etat.user = { id, email: 'equipa@exemple.test', app_metadata: { role: 'pro_societe', pro_team_role: role, company_id: SOCIETE } }
    h.etat.repondre = (a) => {
      if (a.table === 'pro_team_members') return { data: { id: `membre-${id}`, company_id: SOCIETE }, error: null }
      if (a.table === 'pro_role_permissions') return { data: derogations, error: null }
      return autres(a) ?? { data: null, error: null }
    }
    return id
  }
  const lireConversations = (artisanUserId: string) =>
    GET(requete('GET', undefined, `https://vitfix.io/api/pro/messagerie?artisan_user_id=${artisanUserId}`))

  it('la secrétaire lit les conversations de la société', async () => {
    invite('SECRETAIRE')
    const res = await lireConversations(SOCIETE)
    expect(res.status).toBe(200)
    expect(filtre(appelsSur('conversations', 'select')[0], 'artisan_id')).toBe(SOCIETE)
  })

  it('jamais celles d’une autre société', async () => {
    invite('SECRETAIRE')
    expect((await lireConversations(MOI)).status).toBe(403)
    expect(appelsSur('conversations')).toHaveLength(0)
  })

  it('un salarié de terrain (messagerie fermée) : 403', async () => {
    invite('OUVRIER')
    expect((await lireConversations(SOCIETE)).status).toBe(403)
  })

  // Le fil de la société mêle les messages de plusieurs comptes (gérant, co-gérant, secrétaire) : seuls ceux du contact
  // passent « lus » à l'ouverture, sinon le contact verrait ✓✓ sur un message qu'il n'a pas lu.
  // Une seule écriture, filtrée en base : les messages du côté prestataire ne passent jamais « lus », et les relire
  // tous à chaque ouverture du fil (toutes les 5 s) ramenait l'historique entier de la société.
  const MARQUAGE_DU_CONTACT = ['or', 'metadata->>cote.is.null,metadata->>cote.neq.artisan', undefined]
  const ouvrirLeFil = (artisanUserId: string) =>
    GET(requete('GET', undefined, `https://vitfix.io/api/pro/messagerie?artisan_user_id=${artisanUserId}&conversation_id=${CONV}`))
  const filExistant = (a: Appel): Reponse | undefined =>
    a.table === 'conversations' && a.op === 'select' ? { data: { id: CONV }, error: null } : undefined

  it('ouvrir un fil ne marque « lus » que les messages du contact, pas ceux d’un collègue', async () => {
    const id = invite('SECRETAIRE', filExistant)
    const res = await ouvrirLeFil(SOCIETE)
    expect(res.status).toBe(200)
    const lus = appelsSur('conversation_messages', 'update')
    expect(lus).toHaveLength(1)
    expect(lus[0].payload).toEqual({ read: true })
    expect(lus[0].filtres).toEqual([
      ['eq', 'conversation_id', CONV], ['eq', 'read', false],
      ['neq', 'sender_id', SOCIETE], ['neq', 'sender_id', id], MARQUAGE_DU_CONTACT,
    ])
    // Aucune lecture des messages non lus pour les marquer : seule la lecture du fil (200 derniers) reste.
    expect(appelsSur('conversation_messages', 'select')).toHaveLength(1)
    expect(appelsSur('conversations', 'update')[0].payload).toEqual({ unread_count: 0 })
  })

  it('gérant titulaire : la même écriture filtrée, sans écarter un second compte', async () => {
    impersonne('pro_societe')
    h.etat.repondre = (a) => filExistant(a) ?? { data: null, error: null }
    expect((await ouvrirLeFil(MOI)).status).toBe(200)
    const [lus] = appelsSur('conversation_messages', 'update')
    expect(lus.filtres).toEqual([['eq', 'conversation_id', CONV], ['eq', 'read', false], ['neq', 'sender_id', MOI], MARQUAGE_DU_CONTACT])
  })

  // Relecture du 26/11/2026 : en lecture seule, ouvrir le fil écrivait (messages lus, compteur remis à 0) et retirait
  // la pastille au gérant et à la secrétaire, qui seuls peuvent répondre.
  it('messagerie en lecture seule (READ) : ouvrir un fil ne marque rien « lu » et garde le compteur', async () => {
    invite('OUVRIER', filExistant, [{ module_id: 'messages', access_level: 'READ' }])
    const res = await ouvrirLeFil(SOCIETE)
    expect(res.status).toBe(200)
    expect(appelsSur('conversation_messages', 'select')).toHaveLength(1)
    expect(appelsSur('conversation_messages', 'update')).toHaveLength(0)
    expect(appelsSur('conversations', 'update')).toHaveLength(0)
  })

  it('artisan : le marquage « lu » garde la requête d’origine', async () => {
    impersonne('artisan')
    h.etat.repondre = (a) => (a.table === 'conversations' && a.op === 'select' ? { data: { id: CONV }, error: null } : { data: [], error: null })
    await GET(requete('GET', undefined, `https://vitfix.io/api/pro/messagerie?artisan_user_id=${MOI}&conversation_id=${CONV}`))
    const [lus] = appelsSur('conversation_messages', 'update')
    expect(lus.filtres).toEqual([['eq', 'conversation_id', CONV], ['neq', 'sender_id', MOI], ['eq', 'read', false]])
  })

  it('messagerie en lecture seule (dérogation READ) : il lit, il n’envoie pas', async () => {
    invite('OUVRIER', () => undefined, [{ module_id: 'messages', access_level: 'READ' }])
    expect((await lireConversations(SOCIETE)).status).toBe(200)
    const envoi = await POST(requete('POST', { artisan_user_id: SOCIETE, contact_id: MOI, contact_type: 'pro', content: 'Olá' }))
    expect(envoi.status).toBe(403)
    expect(appelsSur('conversation_messages', 'insert')).toHaveLength(0)
  })

  it('le co-gérant répond au nom de la société : son compte en expéditeur, le côté du prestataire', async () => {
    const id = invite('GERANT', (a) => {
      if (a.table === 'conversations' && a.op === 'select') return { data: { id: CONV, contact_type: 'pro' }, error: null }
      if (a.table === 'conversation_messages' && a.op === 'insert') return { data: { id: 'nouveau', ...a.payload }, error: null }
      return undefined
    })
    const res = await POST(requete('POST', { artisan_user_id: SOCIETE, contact_id: MOI, contact_type: 'pro', content: 'Bem recebido' }))
    expect(res.status).toBe(200)
    expect(filtre(appelsSur('conversations', 'select')[0], 'artisan_id')).toBe(SOCIETE)
    expect(appelsSur('conversation_messages', 'insert')[0].payload).toMatchObject({ sender_id: id, metadata: { cote: 'artisan' } })
  })
})

// ═══ Droits d'un compte invité illisibles (panne, 28/11/2026) ═══
// Ligne d'équipe illisible : la société n'était pas résolue et la messagerie répondait « Accès non autorisé » (403),
// ou « introuvable » (404) pour un ordre de mission de la société. Dérogations illisibles : les défauts du rôle
// s'appliquaient seuls, et la messagerie que le gérant avait fermée à la secrétaire se rouvrait (200). Désormais
// 503 `perimetre_illisible`, à réessayer, et rien n'est lu ni écrit dans la messagerie de la société.
describe('Messagerie d’un compte invité : droits illisibles (panne)', () => {
  const SOCIETE = AUTRE_ARTISAN
  const PANNE = { code: '57014', message: 'canceling statement due to statement timeout' }
  let compteur = 0
  /**
   * Secrétaire invitée sous un compte neuf (resolveCompanyId garde 60 s une société lue), à qui le gérant a fermé la
   * messagerie (dérogation NONE) ; toute lecture de `enPanne` échoue (délai dépassé).
   */
  const secretaireEnPanne = (enPanne: 'pro_team_members' | 'pro_role_permissions', autres: (a: Appel) => Reponse | undefined = () => undefined) => {
    compteur += 1
    const id = `00000000-0000-4000-9500-${String(compteur).padStart(12, '0')}`
    h.etat.user = { id, email: 'secretaria@exemple.test', app_metadata: { role: 'pro_societe', pro_team_role: 'SECRETAIRE', company_id: SOCIETE } }
    h.etat.repondre = (a) => {
      if (a.table === enPanne && a.op === 'select') return { data: null, error: PANNE }
      if (a.table === 'pro_team_members') return { data: { id: `membre-${id}`, company_id: SOCIETE }, error: null }
      if (a.table === 'pro_role_permissions') return { data: [{ module_id: 'messages', access_level: 'NONE' }], error: null }
      return autres(a) ?? { data: null, error: null }
    }
  }
  const attendrePanne = async (res: Response) => {
    expect(res.status).toBe(503)
    expect(res.headers.get('Retry-After')).toBe('5')
    expect(await res.json()).toEqual({ error: expect.stringMatching(/pas pu être vérifié/), code: 'perimetre_illisible' })
  }
  const ecritures = () => h.appels.filter(a => a.op !== 'select')

  it('GET, ligne d’équipe illisible : 503 à réessayer, pas « Accès non autorisé », aucune conversation lue', async () => {
    secretaireEnPanne('pro_team_members')
    await attendrePanne(await GET(requete('GET', undefined, `https://vitfix.io/api/pro/messagerie?artisan_user_id=${SOCIETE}`)))
    expect(appelsSur('conversations')).toHaveLength(0)
    expect(ecritures()).toHaveLength(0)
  })

  it('GET, dérogations illisibles : 503, la messagerie fermée par le gérant ne se rouvre pas (défauts du rôle)', async () => {
    secretaireEnPanne('pro_role_permissions', a => (a.table === 'conversations' ? { data: [{ id: CONV }], error: null } : undefined))
    await attendrePanne(await GET(requete('GET', undefined, `https://vitfix.io/api/pro/messagerie?artisan_user_id=${SOCIETE}`)))
    expect(appelsSur('conversations')).toHaveLength(0)
    expect(appelsSur('pro_role_permissions', 'select')).toHaveLength(1)
  })

  it('POST, ligne d’équipe illisible : 503, aucun message écrit', async () => {
    secretaireEnPanne('pro_team_members', a =>
      a.table === 'conversations' && a.op === 'select' ? { data: { id: CONV, contact_type: 'pro' }, error: null } : undefined)
    await attendrePanne(await POST(requete('POST', { artisan_user_id: SOCIETE, contact_id: MOI, contact_type: 'pro', content: 'Bem recebido' })))
    expect(appelsSur('conversations')).toHaveLength(0)
    expect(ecritures()).toHaveLength(0)
  })

  it.each([
    ['sans artisan_user_id (« introuvable » avant)', {}],
    ['au nom de la société (« Accès non autorisé » avant)', { artisan_user_id: SOCIETE }],
  ])('PATCH d’un ordre de mission de la société, %s : 503, ni ordre, ni mission, ni message touchés', async (_cas, sur) => {
    secretaireEnPanne('pro_team_members', a =>
      a.table === 'conversation_messages' && a.op === 'select' ? { data: ordre('en_attente', SOCIETE), error: null } : undefined)
    await attendrePanne(await PATCH(requete('PATCH', { message_id: MSG, action: 'accepte', arrival_time: '09:30', ...sur })))
    expect(appelsSur('conversation_messages')).toHaveLength(0)
    expect(ecritures()).toHaveLength(0)
  })
})

