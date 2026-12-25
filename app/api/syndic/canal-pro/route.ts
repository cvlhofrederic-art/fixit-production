// décision du 18/12/2026 : ordres du module judiciaire écartés
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser, isSyndicRole, resolveCabinetId } from '@/lib/auth-helpers'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { syndicCanalProMessageSchema, validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { compterNonLuMemeCompte } from '@/lib/syndic/livraison-mission'
import { coteDuMessage, documentDuMessage, statutOrdre } from '@/lib/syndic/messagerie-pro'
import {
  FILTRE_MESSAGES_HORS_MODULE, MARQUE_ORDRE_JUDICIAIRE, messagesHorsModule, type MarqueDuModule,
} from '@/lib/syndic/ordres-module-judiciaire'

// ── /api/syndic/canal-pro — Canal de communication v54, onglet « Professionnels » ──
// Conversations « pro » (tables conversations / conversation_messages) dont le cabinet est le donneur
// d'ordre (contact_id = cabinet) avec l'un de SES prestataires (artisan_id = artisan_user_id d'une fiche
// syndic_artisans du cabinet), avec leurs messages : ordres de mission et leur statut, réponses et
// documents du prestataire (devis, rapport, facture). POST : réponse du syndic dans une telle conversation.
// Accès service role → filtre cabinet explicite sur chaque requête.
// Les ordres de service du module judiciaire passent par la même conversation (même cabinet, même prestataire) :
// le GET ne les montre pas, ni leur fil (règle : messagesHorsModule). Le POST ne change pas.

const MESSAGES_PAR_CONVERSATION = 80
const MARQUES_MAX = 5000
const APERCU_MAX = 120 // même longueur que l'aperçu tenu par la base
const ERREUR_INTERNE = 'Une erreur interne est survenue'

interface ConversationLigne {
  id: string
  artisan_id: string
  contact_id: string
  contact_name: string | null
  last_message_at: string | null
  last_message_preview: string | null
  created_at: string | null
}

interface MessageLigne {
  id: string
  conversation_id: string
  sender_id: string | null
  type: string | null
  content: string | null
  metadata: unknown
  ordre_mission: unknown
  created_at: string
}

interface FichePrestataire {
  artisan_user_id: string
  nom: string | null
  prenom: string | null
  nom_famille: string | null
  metier: string | null
}

/** Fiches prestataires du cabinet ayant un compte Vitfix ; null si la lecture échoue. */
async function fichesPrestataires(cabinetId: string): Promise<FichePrestataire[] | null> {
  const { data, error } = await supabaseAdmin
    .from('syndic_artisans')
    .select('artisan_user_id, nom, prenom, nom_famille, metier')
    .eq('cabinet_id', cabinetId)
  if (error) {
    logger.error('[canal-pro] syndic_artisans', { message: error.message })
    return null
  }
  return ((data || []) as Array<Omit<FichePrestataire, 'artisan_user_id'> & { artisan_user_id: string | null }>)
    .filter((a): a is FichePrestataire => typeof a.artisan_user_id === 'string' && a.artisan_user_id.length > 0)
}

const texte = (v: unknown): string => (typeof v === 'string' ? v : '')

function ordreDuMessage(m: MessageLigne) {
  if (m.type !== 'ordre_mission' || typeof m.ordre_mission !== 'object' || m.ordre_mission === null) return null
  const o = m.ordre_mission as Record<string, unknown>
  return {
    titre: texte(o.titre),
    adresse: texte(o.adresse),
    dateSouhaitee: texte(o.date_souhaitee),
    description: texte(o.description),
    urgence: texte(o.urgence) || 'normale',
    statut: statutOrdre(o),
    heureArrivee: texte(o.arrival_time),
    signalementId: texte(o.signalement_id),
    syndicMissionId: texte(o.syndic_mission_id),
  }
}

function versMessage(m: MessageLigne, artisanId: string) {
  return {
    id: m.id,
    type: m.type || 'text',
    contenu: m.content || '',
    creeLe: m.created_at,
    cote: coteDuMessage(m, artisanId),
    ordreMission: ordreDuMessage(m),
    document: documentDuMessage(m.metadata),
  }
}

// ═══ GET — conversations prestataires du cabinet ═══
export async function GET(request: NextRequest) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`syndic_canal_pro_get_${ip}`, 120, 60_000))) return rateLimitResponse()

  const user = await getAuthUser(request)
  if (!user || !isSyndicRole(user)) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const cabinetId = await resolveCabinetId(user, supabaseAdmin)
  if (!cabinetId) return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })

  try {
    // Prestataires DU cabinet (fiches syndic_artisans avec un compte Vitfix) : seules leurs conversations
    // sont listées. Une conversation « pro » d'un autre compte vers le cabinet n'en fait pas partie.
    const fiches = await fichesPrestataires(cabinetId)
    if (fiches === null) return NextResponse.json({ error: ERREUR_INTERNE }, { status: 500 })
    const prestataireIds = [...new Set(fiches.map((a) => a.artisan_user_id))]
    if (prestataireIds.length === 0) return noStore({ conversations: [] })

    const { data: convData, error: convErr } = await supabaseAdmin
      .from('conversations')
      .select('id, artisan_id, contact_id, contact_name, last_message_at, last_message_preview, created_at')
      .eq('contact_id', cabinetId)
      .eq('contact_type', 'pro')
      .in('artisan_id', prestataireIds)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .limit(50)
    if (convErr) {
      logger.error('[canal-pro/GET] conversations', { message: convErr.message })
      return NextResponse.json({ error: ERREUR_INTERNE }, { status: 500 })
    }
    const convs = (convData || []) as ConversationLigne[]
    if (convs.length === 0) return noStore({ conversations: [] })

    const convIds = convs.map((c) => c.id)
    const artisanIds = [...new Set(convs.map((c) => c.artisan_id).filter(Boolean))]

    // Noms des prestataires : fiche du cabinet d'abord, raison sociale du compte artisan à défaut.
    const noms = new Map<string, { nom: string; metier: string }>()
    for (const a of fiches) {
      const nom = a.nom?.trim() || [a.prenom, a.nom_famille].filter(Boolean).join(' ').trim()
      if (nom && !noms.has(a.artisan_user_id)) noms.set(a.artisan_user_id, { nom, metier: a.metier || '' })
    }
    const sansNom = artisanIds.filter((id) => !noms.has(id))
    if (sansNom.length > 0) {
      const { data: profils, error: profErr } = await supabaseAdmin.from('profiles_artisan').select('user_id, company_name').in('user_id', sansNom)
      if (profErr) logger.warn('[canal-pro/GET] profiles_artisan', { message: profErr.message })
      for (const p of (profils || []) as Array<{ user_id: string; company_name: string | null }>) {
        if (p.company_name?.trim()) noms.set(p.user_id, { nom: p.company_name.trim(), metier: '' })
      }
    }

    // Messages écrits par le module judiciaire dans ces conversations, lus sans fenêtre : ils disent quels messages
    // du prestataire appartiennent au fil d'un ordre du module, et quel rendez-vous est celui d'un ordre du module
    // (son chat est recopié ici sans marque). Lecture en erreur → 500, jamais d'affichage sans filtre.
    const { data: marqueData, error: marqueErr } = await supabaseAdmin
      .from('conversation_messages')
      .select('id, conversation_id, type, created_at, ordre_mission')
      .in('conversation_id', convIds)
      .eq('metadata->>origine', MARQUE_ORDRE_JUDICIAIRE)
      .order('created_at', { ascending: false })
      .limit(MARQUES_MAX)
    if (marqueErr) {
      logger.error('[canal-pro/GET] marques du module', { message: marqueErr.message })
      return NextResponse.json({ error: ERREUR_INTERNE }, { status: 500 })
    }
    const marques = (marqueData || []) as Array<{ id: string; conversation_id: string; type: string | null; created_at: string; ordre_mission: unknown }>
    // Plafond atteint : les marques les plus anciennes ne sont pas lues. Le doute ferme (voir messagesHorsModule) :
    // toutes les conversations sont alors traitées comme partagées.
    const marquesCompletes = marques.length < MARQUES_MAX
    if (!marquesCompletes) logger.warn('[canal-pro/GET] marques du module : limite atteinte, affichage restreint', { limite: MARQUES_MAX })
    const marquesParConversation = new Map<string, MarqueDuModule[]>()
    for (const m of marques) {
      const o = typeof m.ordre_mission === 'object' && m.ordre_mission !== null ? (m.ordre_mission as Record<string, unknown>) : {}
      const marque = { id: m.id, type: m.type, created_at: m.created_at, rendezVousId: texte(o.mission_id) || null }
      const liste = marquesParConversation.get(m.conversation_id)
      if (liste) liste.push(marque)
      else marquesParConversation.set(m.conversation_id, [marque])
    }

    // Messages (les plus récents d'abord, puis remis dans l'ordre chronologique par conversation). Les messages du
    // module sont écartés à la requête, avant la limite : la fenêtre ne compte que des messages sans marque.
    const limiteGlobale = Math.min(convIds.length * MESSAGES_PAR_CONVERSATION, 2000)
    const { data: msgData, error: msgErr } = await supabaseAdmin
      .from('conversation_messages')
      .select('id, conversation_id, sender_id, type, content, metadata, ordre_mission, created_at')
      .in('conversation_id', convIds)
      .or(FILTRE_MESSAGES_HORS_MODULE)
      .order('created_at', { ascending: false })
      .limit(limiteGlobale)
    if (msgErr) {
      logger.error('[canal-pro/GET] messages', { message: msgErr.message })
      return NextResponse.json({ error: ERREUR_INTERNE }, { status: 500 })
    }
    const lus = (msgData || []) as MessageLigne[]
    const lectureTronquee = lus.length >= limiteGlobale
    const parConversation = new Map<string, MessageLigne[]>()
    const lusParConversation = new Map<string, number>()
    for (const m of lus) {
      lusParConversation.set(m.conversation_id, (lusParConversation.get(m.conversation_id) ?? 0) + 1)
      const liste = parConversation.get(m.conversation_id) ?? []
      if (liste.length < MESSAGES_PAR_CONVERSATION) liste.push(m)
      parConversation.set(m.conversation_id, liste)
    }

    const listees = convs.flatMap((c) => {
      const fenetre = (parConversation.get(c.id) ?? []).slice().reverse()
      const marquesConv = marquesParConversation.get(c.id) ?? []
      const partagee = marquesConv.length > 0 || !marquesCompletes
      const gardes = partagee ? messagesHorsModule(fenetre, marquesConv, c.artisan_id, marquesCompletes) : fenetre
      // Conversation qui ne porte que le module : retirée seulement si tous ses messages sans marque ont été lus.
      const toutLu = (lusParConversation.get(c.id) ?? 0) < MESSAGES_PAR_CONVERSATION && !lectureTronquee
      if (partagee && gardes.length === 0 && toutLu) return []

      const messages = gardes.map((m) => versMessage(m, c.artisan_id))
      const dernierOrdre = [...messages].reverse().find((m) => m.ordreMission)
      const prestataire = noms.get(c.artisan_id) ?? { nom: 'Prestataire', metier: '' }
      // Conversation partagée : l'activité et l'aperçu tenus par la base suivent aussi les messages du module ;
      // ils sont recalculés sur le dernier message gardé.
      const dernier = gardes.at(-1)
      const derniereActivite = partagee ? dernier?.created_at ?? c.created_at : c.last_message_at || c.created_at
      return [{
        tri: partagee ? derniereActivite : c.last_message_at,
        conversation: {
          id: c.id,
          artisanUserId: c.artisan_id,
          prestataire,
          derniereActivite,
          apercu: partagee ? (dernier?.content || '').substring(0, APERCU_MAX) : c.last_message_preview || '',
          ordre: dernierOrdre?.ordreMission ? { ...dernierOrdre.ordreMission, messageId: dernierOrdre.id } : null,
          messages,
        },
      }]
    })
    // Même ordre que la lecture (activité décroissante, sans activité en dernier), sur l'activité recalculée.
    const rang = (d: string | null) => (d ? Date.parse(d) : Number.NEGATIVE_INFINITY)
    const comparer = (a: number, b: number) => (a === b ? 0 : a < b ? 1 : -1)
    const conversations = listees.sort((a, b) => comparer(rang(a.tri), rang(b.tri))).map((l) => l.conversation)
    return noStore({ conversations })
  } catch (e) {
    logger.error('[canal-pro/GET] exception', undefined, e)
    return NextResponse.json({ error: ERREUR_INTERNE }, { status: 500 })
  }
}

// ═══ POST — réponse du syndic au prestataire ═══
export async function POST(request: NextRequest) {
  const ip = getClientIP(request)
  if (!(await checkRateLimit(`syndic_canal_pro_post_${ip}`, 30, 60_000))) return rateLimitResponse()

  const user = await getAuthUser(request)
  if (!user || !isSyndicRole(user)) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const body: unknown = await request.json().catch(() => null)
  const validation = validateBody(syndicCanalProMessageSchema, body)
  if (!validation.success) {
    return NextResponse.json({ error: 'Données invalides', details: validation.error }, { status: 400 })
  }
  const { conversation_id, content } = validation.data

  const cabinetId = await resolveCabinetId(user, supabaseAdmin)
  if (!cabinetId) return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })

  try {
    const { data: conv, error: convErr } = await supabaseAdmin
      .from('conversations')
      .select('id, artisan_id, contact_id, contact_name')
      .eq('id', conversation_id)
      .eq('contact_id', cabinetId)
      .eq('contact_type', 'pro')
      .maybeSingle()
    if (convErr) {
      logger.error('[canal-pro/POST] conversation', { message: convErr.message })
      return NextResponse.json({ error: ERREUR_INTERNE }, { status: 500 })
    }
    const conversation = conv as Pick<ConversationLigne, 'id' | 'artisan_id' | 'contact_id' | 'contact_name'> | null
    if (!conversation) return NextResponse.json({ error: 'conversation_introuvable' }, { status: 404 })

    // Seulement avec un prestataire du cabinet (même périmètre que la liste GET).
    const { data: fiche, error: ficheErr } = await supabaseAdmin
      .from('syndic_artisans')
      .select('id')
      .eq('cabinet_id', cabinetId)
      .eq('artisan_user_id', conversation.artisan_id)
      .limit(1)
      .maybeSingle()
    if (ficheErr) {
      logger.error('[canal-pro/POST] syndic_artisans', { message: ficheErr.message })
      return NextResponse.json({ error: ERREUR_INTERNE }, { status: 500 })
    }
    if (!fiche) return NextResponse.json({ error: 'conversation_introuvable' }, { status: 404 })

    const { data: msg, error: msgErr } = await supabaseAdmin
      .from('conversation_messages')
      .insert({
        conversation_id: conversation.id,
        sender_id: user.id,
        type: 'text',
        content,
        metadata: { cote: 'donneur_ordre' },
      })
      .select('id, conversation_id, sender_id, type, content, metadata, ordre_mission, created_at')
      .single()
    if (msgErr || !msg) {
      logger.error('[canal-pro/POST] insertion message', { message: msgErr?.message })
      return NextResponse.json({ error: ERREUR_INTERNE }, { status: 500 })
    }

    // Même compte des deux côtés (démo) : le trigger ne compte pas ce message comme non lu.
    if (conversation.artisan_id === user.id) await compterNonLuMemeCompte(supabaseAdmin, conversation.id)

    // Notification in-app du prestataire (aucun e-mail / SMS).
    const nom = conversation.contact_name || (user.user_metadata?.full_name as string | undefined) || 'votre donneur d’ordre'
    const { error: notifErr } = await supabaseAdmin.from('artisan_notifications').insert({
      artisan_id: conversation.artisan_id,
      type: 'message',
      title: `Nouveau message de ${nom}`,
      body: content.substring(0, 100),
      read: false,
      data_json: { conversation_id: conversation.id, contact_id: cabinetId, contact_type: 'pro', message_type: 'text' },
    })
    if (notifErr) logger.warn('[canal-pro/POST] notification', { message: notifErr.message })

    return NextResponse.json({ message: versMessage(msg as MessageLigne, conversation.artisan_id) })
  } catch (e) {
    logger.error('[canal-pro/POST] exception', undefined, e)
    return NextResponse.json({ error: ERREUR_INTERNE }, { status: 500 })
  }
}

function noStore(body: unknown) {
  const res = NextResponse.json(body)
  res.headers.set('Cache-Control', 'private, no-store')
  return res
}
