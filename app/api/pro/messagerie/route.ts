import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import type { User } from '@supabase/supabase-js'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { lirePerimetreBtp, niveauSur } from '@/lib/btp/perimetre-compte'
import { PerimetreIllisible, reponsePerimetreIllisible, societeNonResolue } from '@/lib/btp/titulaire-documents'
import { proMessagerieActionSchema, proMessagerieSchema, validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { resumeDocumentPro } from '@/lib/messagerie-pro'
import { remettreAuClient, rendezVousDuFil } from '@/lib/messagerie-rendez-vous'
import { round2 } from '@/lib/money'

const PRO_ROLES = ['artisan', 'pro_societe', 'pro_conciergerie', 'pro_gestionnaire']

/**
 * Compte invité dans une société BTP (co-gérant, secrétaire…) : la messagerie de SA société, dont les conversations
 * sont rangées sous l'identifiant du compte titulaire (`conversations.artisan_id`). L'écran l'envoie déjà
 * (MessagerieArtisan : `artisan.user_id`), mais la route exigeait le compte connecté : 403 partout, liste vide sans
 * message. Rendue seulement si le module messages le permet (lecture : READ ou FULL ; envoi, ordres de mission et
 * marquage « lu » à l'ouverture d'un fil : FULL, `ecriture`). null pour tout autre compte — artisan, gérant
 * titulaire —, qui garde le contrôle d'origine.
 * Les messages qu'il envoie portent SON identifiant (`sender_id`) et le côté du prestataire (`metadata.cote`).
 */
async function accesMessagerieSociete(user: User): Promise<{ societeId: string; ecriture: boolean } | null> {
  if (getUserRole(user) !== 'pro_societe') return null
  const perimetre = await lirePerimetreBtp(user, supabaseAdmin)
  // Droits illisibles (panne) : ni « accès non autorisé », ni la messagerie du compte seul ; la route répond 503.
  if (perimetre.illisible) throw new PerimetreIllisible()
  if (perimetre.titulaire || societeNonResolue(user, perimetre)) return null
  const niveau = niveauSur(perimetre, 'messages')
  return niveau === 'NONE' ? null : { societeId: perimetre.societeId, ecriture: niveau === 'FULL' }
}

async function societeDeLaMessagerie(user: User, ecriture: boolean): Promise<string | null> {
  const acces = await accesMessagerieSociete(user)
  return acces && (acces.ecriture || !ecriture) ? acces.societeId : null
}

/** Messages renvoyés pour une conversation (les plus récents). */
const MESSAGES_MAX = 200

// Actions possibles selon le statut courant d'un ordre de mission
const TRANSITIONS_ORDRE: Record<string, string[]> = {
  en_attente: ['accepte', 'refuse'],
  accepte: ['en_cours'],
  en_cours: ['termine'],
}

// Statut de la mission syndic (syndic_missions, CHECK en_attente | acceptee | en_cours |
// terminee | annulee) suivi par l'ordre de mission du prestataire. Un refus annule la
// mission : le syndic en confie une nouvelle à un autre prestataire.
const STATUT_MISSION_SYNDIC: Record<string, string> = {
  accepte: 'acceptee',
  en_cours: 'en_cours',
  termine: 'terminee',
  refuse: 'annulee',
}

// Statut du signalement copropriétaire (syndic_signalements, même CHECK) — lu par l'onglet
// Demandes du Canal v54 et par « Mes signalements » côté copropriétaire. Un refus remet la
// demande « en attente » (sans prestataire) pour que le syndic puisse la confier à nouveau.
const STATUT_SIGNALEMENT: Record<string, string> = {
  accepte: 'acceptee',
  en_cours: 'en_cours',
  termine: 'terminee',
  refuse: 'en_attente',
}

// Ligne ajoutée au fil de la demande (syndic_signalement_messages, role 'system') ; pour
// une acceptation, le texte du message système de la conversation est repris.
const SUIVI_SIGNALEMENT: Record<string, (nom: string) => string> = {
  en_cours: nom => `${nom} a démarré l'intervention.`,
  termine: nom => `${nom} a terminé l'intervention.`,
  refuse: nom => `${nom} a décliné la mission — demande à confier à un autre prestataire.`,
}

/**
 * Références syndic d'un ordre de mission, vérifiées en base : la mission (syndic_missions) doit
 * appartenir au cabinet `cabinetId` (contact_id de la conversation) et porter le même signalement que
 * le JSON de l'ordre. Sinon (mission absente, autre cabinet, autre signalement, lecture en erreur), les
 * identifiants sont ignorés — un signalement n'est jamais suivi sans sa mission vérifiée.
 */
async function referencesVerifiees(
  ordre: Record<string, unknown>,
  cabinetId: string | undefined,
): Promise<{ syndicMissionId: string | null; signalementId: string | null }> {
  const aucune = { syndicMissionId: null, signalementId: null }
  const missionId = typeof ordre.syndic_mission_id === 'string' && ordre.syndic_mission_id ? ordre.syndic_mission_id : null
  const signalementJson = typeof ordre.signalement_id === 'string' && ordre.signalement_id ? ordre.signalement_id : null
  if (!missionId || !cabinetId) return aucune

  const { data, error } = await supabaseAdmin
    .from('syndic_missions')
    .select('id, signalement_id')
    .eq('id', missionId)
    .eq('cabinet_id', cabinetId)
    .maybeSingle()
  if (error) {
    logger.error('[messagerie] lecture syndic_missions (ordre) error:', error)
    return aucune
  }
  const mission = data as { id: string; signalement_id: string | null } | null
  if (!mission) {
    logger.warn('[messagerie] ordre de mission : mission absente du cabinet, références ignorées', { missionId })
    return aucune
  }
  if ((mission.signalement_id ?? null) !== signalementJson) {
    logger.warn('[messagerie] ordre de mission : signalement différent de la mission, références ignorées', { missionId })
    return aucune
  }
  return { syndicMissionId: mission.id, signalementId: mission.signalement_id ?? null }
}

/**
 * Marque lus les messages du contact quand le prestataire ouvre le fil.
 *
 * Société BTP : ses messages partent de plusieurs comptes (gérant, co-gérant, secrétaire) ; écarter le seul compte de
 * la société marquait « lus » ceux d'un collègue, que le contact n'avait pas lus (✓✓ à tort). Les messages du côté
 * prestataire portent `metadata.cote = 'artisan'` (POST) : ils sont écartés, quel que soit leur expéditeur. Une seule
 * écriture, filtrée en base : ces messages-là ne passent jamais « lus », et les relire tous à chaque ouverture du fil
 * (toutes les 5 s) ramenait l'historique entier de la société, coupé à 1000 lignes sans tri. Les autres comptes gardent
 * la requête d'origine.
 */
async function marquerLusLesMessagesDuContact(user: User, conversationId: string, artisanUserId: string): Promise<void> {
  if (getUserRole(user) !== 'pro_societe') {
    await supabaseAdmin
      .from('conversation_messages')
      .update({ read: true })
      .eq('conversation_id', conversationId)
      .neq('sender_id', artisanUserId)
      .eq('read', false)
    return
  }
  let requete = supabaseAdmin
    .from('conversation_messages')
    .update({ read: true })
    .eq('conversation_id', conversationId)
    .eq('read', false)
    .neq('sender_id', artisanUserId)
  if (user.id !== artisanUserId) requete = requete.neq('sender_id', user.id)
  // Un message du contact peut n'avoir aucun côté : `is.null` le garde (une simple négation l'écarterait).
  const { error } = await requete.or('metadata->>cote.is.null,metadata->>cote.neq.artisan')
  if (error) logger.warn('[messagerie] messages du contact non marqués lus', { code: error.code })
}

// ═══ GET — Liste des conversations ou messages d'une conversation ═══
export async function GET(req: NextRequest) {
  try {
    // ── Auth obligatoire ──
    const user = await getAuthUser(req)
    if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

    // 240/min : la Messagerie (liste 8 s + fil 5 s) et la cloche du tableau de bord interrogent cette route ensemble.
    if (!(await checkRateLimit(`pro_msg_${user.id}`, 240, 60_000))) return rateLimitResponse()

    const role = getUserRole(user)
    if (!PRO_ROLES.includes(role)) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
    }

    const url = new URL(req.url)
    const artisanUserId = url.searchParams.get('artisan_user_id')
    const conversationId = url.searchParams.get('conversation_id')
    const contactType = url.searchParams.get('contact_type') // 'particulier' | 'pro'

    if (!artisanUserId) {
      return NextResponse.json({ error: 'artisan_user_id requis' }, { status: 400 })
    }

    // ── IDOR check : l'utilisateur ne peut accéder qu'à ses propres conversations (ou à celles de SA société) ──
    const accesSociete = artisanUserId === user.id ? null : await accesMessagerieSociete(user)
    if (artisanUserId !== user.id && artisanUserId !== accesSociete?.societeId) {
      return NextResponse.json({ error: 'Accès non autorisé' }, { status: 403 })
    }

    const msgType = url.searchParams.get('type')

    // Mode 0 : Tous les ordres de mission de l'artisan (2 requêtes séquentielles, plus fiable que jointure)
    if (msgType === 'ordre_mission') {
      // 1. Récupérer toutes les conversations pro de cet artisan
      const { data: convs, error: convErr } = await supabaseAdmin
        .from('conversations')
        .select('id, artisan_id, contact_id, contact_type, contact_name')
        .eq('artisan_id', artisanUserId)
        .eq('contact_type', 'pro')

      if (convErr) {
        logger.error('[messagerie] GET ordres_mission convs error:', convErr)
        return NextResponse.json({ ordres: [] })
      }

      if (!convs || convs.length === 0) {
        return NextResponse.json({ ordres: [] })
      }

      const convIds = convs.map((c: { id: string }) => c.id)
      const convMap: Record<string, Record<string, unknown>> = {}
      convs.forEach((c: { id: string; [key: string]: unknown }) => { convMap[c.id] = c })

      // 2. Récupérer tous les messages ordre_mission de ces conversations
      const { data: msgs, error: msgsErr } = await supabaseAdmin
        .from('conversation_messages')
        .select('id, conversation_id, sender_id, type, content, ordre_mission, read, created_at')
        .in('conversation_id', convIds)
        .eq('type', 'ordre_mission')
        .order('created_at', { ascending: false })
        .limit(100)

      if (msgsErr) {
        logger.error('[messagerie] GET ordres_mission msgs error:', msgsErr)
        return NextResponse.json({ ordres: [] })
      }

      // Enrichir chaque message avec les infos de sa conversation
      const ordres = (msgs || []).map((m: { conversation_id: string; [key: string]: unknown }) => ({
        ...m,
        conversations: convMap[m.conversation_id] || { contact_name: 'Syndic', contact_type: 'pro' },
      }))

      return NextResponse.json({ ordres })
    }

    // Mode 1 : Liste des conversations (pour l'onglet)
    if (!conversationId) {
      let query = supabaseAdmin
        .from('conversations')
        .select('id, artisan_id, contact_id, contact_type, contact_name, contact_avatar, last_message_at, last_message_preview, unread_count, created_at')
        .eq('artisan_id', artisanUserId)
        .order('last_message_at', { ascending: false })
        .limit(50)

      if (contactType) {
        query = query.eq('contact_type', contactType)
      }

      const { data, error } = await query

      if (error) {
        logger.error('[messagerie] GET conversations error:', error)
        return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
      }

      return NextResponse.json({ conversations: data || [] })
    }

    // Mode 2 : Messages d'une conversation + mark as read
    // ── IDOR check : la conversation doit appartenir au prestataire connecté ──
    const { data: convProprietaire, error: convOwnErr } = await supabaseAdmin
      .from('conversations')
      .select('id')
      .eq('id', conversationId)
      .eq('artisan_id', artisanUserId)
      .maybeSingle()

    if (convOwnErr) {
      logger.error('[messagerie] GET conversation ownership error:', convOwnErr)
      return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
    }
    if (!convProprietaire) {
      return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })
    }

    // Les 200 messages les PLUS RÉCENTS (tri décroissant + limite), remis ensuite dans l'ordre
    // chronologique : avec un tri croissant, une longue conversation n'affichait que ses 200 premiers.
    const { data: recents, error } = await supabaseAdmin
      .from('conversation_messages')
      .select('id, conversation_id, sender_id, type, content, metadata, ordre_mission, read, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(MESSAGES_MAX)

    if (error) {
      logger.error('[messagerie] GET messages error:', error)
      return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
    }

    // Ouvrir le fil ne vaut lecture pour la société que chez qui peut y répondre. Un compte en lecture seule (messages
    // READ) consulte sans rien écrire : marquer lus les messages du contact retirait la pastille au gérant et à la
    // secrétaire, seuls à pouvoir lui répondre, et le contact voyait ✓✓ sans que personne ne lui ait répondu.
    if (artisanUserId === user.id || accesSociete?.ecriture === true) {
      // Marquer les messages non lus comme lus (ceux envoyés par le contact)
      await marquerLusLesMessagesDuContact(user, conversationId, artisanUserId)

      // Remettre le compteur unread à 0
      await supabaseAdmin
        .from('conversations')
        .update({ unread_count: 0 })
        .eq('id', conversationId)
        .eq('artisan_id', artisanUserId)
    }

    const messages = [...(recents || [])].reverse()
    return NextResponse.json({ messages })
  } catch (err) {
    if (err instanceof PerimetreIllisible) return reponsePerimetreIllisible()
    logger.error('[pro/messagerie/GET] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ═══ POST — Envoyer un message ou créer une conversation ═══
export async function POST(req: NextRequest) {
  try {
    // ── Auth obligatoire ──
    const user = await getAuthUser(req)
    if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

    const role = getUserRole(user)
    if (!PRO_ROLES.includes(role)) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
    }
    // Un message part aussi chez le client, dans son rendez-vous : même limite que là-bas (/api/booking-messages).
    if (!(await checkRateLimit(`pro_msg_post_${user.id}`, 30, 60_000))) return rateLimitResponse()

    const body = await req.json()
    const validation = validateBody(proMessagerieSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: 'Donn\u00e9es invalides', details: validation.error }, { status: 400 })
    }
    const { artisan_user_id, contact_id, contact_type, contact_name, content, type, metadata } = validation.data

    // ── IDOR check : l'utilisateur ne peut envoyer que depuis son propre compte (ou celui de SA société) ──
    if (artisan_user_id !== user.id && artisan_user_id !== await societeDeLaMessagerie(user, true)) {
      return NextResponse.json({ error: 'Accès non autorisé' }, { status: 403 })
    }

    // Document (devis / rapport / facture) : uniquement dans une conversation Pro existante
    const document = metadata?.document
      ? {
          ...metadata.document,
          ...(metadata.document.montant_ttc !== undefined
            ? { montant_ttc: round2(metadata.document.montant_ttc) }
            : {}),
        }
      : undefined

    // 1. Trouver ou créer la conversation — du type demandé (la paire prestataire / contact
    //    peut avoir une conversation « particulier » ET une « pro », notamment quand le syndic
    //    et le prestataire sont le même compte) ; la plus ancienne, comme la livraison des
    //    ordres de mission (lib/syndic/livraison-mission.ts).
    const { data: convTrouvee, error: convFindErr } = await supabaseAdmin
      .from('conversations')
      .select('id, contact_type')
      .eq('artisan_id', artisan_user_id)
      .eq('contact_id', contact_id)
      .eq('contact_type', contact_type || 'particulier')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()
    if (convFindErr) {
      logger.error('[messagerie] find conversation error:', convFindErr)
      return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
    }
    let conv = convTrouvee

    if (document && conv?.contact_type !== 'pro') {
      return NextResponse.json({ error: 'Conversation Pro introuvable' }, { status: 404 })
    }

    // Conversation « pro » (donneur d'ordre : syndic, gestionnaire…) : jamais créée par le prestataire
    // vers un contact_id arbitraire — elle naît de l'ordre de mission (lib/syndic/livraison-mission.ts),
    // le prestataire y répond seulement. Les conversations avec un particulier restent créées ici.
    if (!conv && contact_type === 'pro') {
      return NextResponse.json({ error: 'Conversation Pro introuvable' }, { status: 404 })
    }

    // Client particulier : la réponse lui est remise dans les messages de son rendez-vous, les seuls qu'il voit. Sans
    // rendez-vous, rien ne peut l'être : le professionnel l'apprend, au lieu de voir envoyé un message que personne ne lira.
    const rendezVous = contact_type === 'pro'
      ? null
      : await rendezVousDuFil({ artisanUserId: artisan_user_id, clientId: contact_id, conversationId: conv?.id })
    if (contact_type !== 'pro' && !rendezVous) {
      return NextResponse.json({ error: 'Ce client n’a aucun rendez-vous avec vous', code: 'client_sans_rendez_vous' }, { status: 409 })
    }

    if (!conv) {
      const { data: newConv, error: convErr } = await supabaseAdmin
        .from('conversations')
        .insert({
          artisan_id: artisan_user_id,
          contact_id,
          contact_type: contact_type || 'particulier',
          contact_name: contact_name || 'Contact',
        })
        .select('id, contact_type')
        .single()

      if (convErr) {
        logger.error('[messagerie] create conversation error:', convErr)
        return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
      }
      conv = newConv
    }

    // 2. Insérer le message — toujours au nom du prestataire connecté (sender_id du corps
    //    ignoré : il permettait d'écrire au nom du contact). metadata.cote = 'artisan' :
    //    le syndic et le prestataire peuvent partager le même compte (cf. lib/messagerie-pro.ts).
    const contenu = content?.trim() || (document ? resumeDocumentPro(document) : '')
    if (rendezVous) {
      await remettreAuClient(rendezVous, { expediteur: user.id, type, contenu, pieceJointe: metadata?.url })
    }
    const msgPayload: Record<string, unknown> = {
      conversation_id: conv.id,
      sender_id: user.id,
      type: type || 'text',
      content: contenu,
      metadata: {
        ...(metadata || {}),
        ...(document ? { document } : {}),
        ...(rendezVous ? { booking_id: rendezVous.id } : {}),
        cote: 'artisan',
      },
    }

    const { data: msg, error: msgErr } = await supabaseAdmin
      .from('conversation_messages')
      .insert(msgPayload)
      .select('*')
      .single()

    if (msgErr) {
      logger.error('[messagerie] insert message error:', msgErr)
      return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
    }

    return NextResponse.json({ message: msg, conversation_id: conv.id })
  } catch (err) {
    if (err instanceof PerimetreIllisible) return reponsePerimetreIllisible()
    logger.error('[pro/messagerie/POST] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ═══ PATCH — Mettre à jour un ordre de mission (accepter/refuser) ═══
export async function PATCH(req: NextRequest) {
  try {
    // ── Auth obligatoire ──
    const user = await getAuthUser(req)
    if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

    const role = getUserRole(user)
    if (!PRO_ROLES.includes(role)) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
    }

    const body = await req.json()
    const validation = validateBody(proMessagerieActionSchema, body)
    if (!validation.success) {
      return NextResponse.json({ error: 'Données invalides', details: validation.error }, { status: 400 })
    }
    const { message_id, action, artisan_user_id, artisan_name: rawArtisanName, arrival_time: rawArrivalTime, duration_hours } = validation.data

    // Sanitise user-controlled strings to prevent log injection
    const artisan_name = typeof rawArtisanName === 'string'
      ? rawArtisanName.replace(/[\n\r\t]/g, '').slice(0, 100)
      : undefined
    const arrival_time = typeof rawArrivalTime === 'string' && /^\d{1,2}:\d{2}$/.test(rawArrivalTime)
      ? rawArrivalTime
      : undefined

    // ── IDOR check : l'utilisateur ne peut modifier que ses propres ordres (ou ceux de SA société) ──
    const societe = await societeDeLaMessagerie(user, true)
    if (artisan_user_id && artisan_user_id !== user.id && artisan_user_id !== societe) {
      return NextResponse.json({ error: 'Accès non autorisé' }, { status: 403 })
    }

    // Récupérer le message
    const { data: msg, error: fetchErr } = await supabaseAdmin
      .from('conversation_messages')
      .select('*, conversations!inner(artisan_id, contact_id, contact_name)')
      .eq('id', message_id)
      .eq('type', 'ordre_mission')
      .single()

    if (fetchErr || !msg) {
      return NextResponse.json({ error: 'Message ordre de mission introuvable' }, { status: 404 })
    }

    // ── IDOR check : l'ordre doit appartenir à une conversation DU prestataire connecté ──
    // (sans ce contrôle, n'importe quel compte pro pouvait accepter / refuser l'ordre d'un
    // autre artisan en connaissant l'id du message). Même réponse que « introuvable ».
    const convRel = msg.conversations as { artisan_id?: string; contact_id?: string } | Array<{ artisan_id?: string; contact_id?: string }> | null
    const conversation = Array.isArray(convRel) ? convRel[0] : convRel
    // Une conversation sans prestataire (artisan_id vide) n'appartient à personne : `societe` vaut null pour tout compte
    // qui n'est pas un sous-compte, et null === null l'aurait laissée passer.
    if (!conversation?.artisan_id || (conversation.artisan_id !== user.id && conversation.artisan_id !== societe)) {
      return NextResponse.json({ error: 'Message ordre de mission introuvable' }, { status: 404 })
    }

    // ── Enchaînement des statuts : en_attente → accepte | refuse ; accepte → en_cours ; en_cours → termine ──
    // (un double clic ne crée plus deux messages « a accepté »)
    const statutActuel: string = msg.ordre_mission?.statut || 'en_attente'
    if (!(TRANSITIONS_ORDRE[statutActuel] || []).includes(action)) {
      return NextResponse.json({ error: "Action impossible dans l'état actuel de l'ordre de mission" }, { status: 409 })
    }

    // Mettre à jour le statut (+ heure d'arrivée + durée si accepte)
    const durationMin = duration_hours ? Math.round(parseFloat(String(duration_hours)) * 60) : null
    const updatedOrdre = {
      ...msg.ordre_mission,
      statut: action,
      ...(action === 'accepte' && arrival_time ? { arrival_time } : {}),
      ...(action === 'accepte' && durationMin ? { duration_minutes: durationMin } : {}),
    }

    const { error: updateErr } = await supabaseAdmin
      .from('conversation_messages')
      .update({ ordre_mission: updatedOrdre })
      .eq('id', message_id)

    if (updateErr) {
      logger.error('[messagerie] update ordre error:', updateErr)
      return NextResponse.json({ error: 'Une erreur interne est survenue' }, { status: 500 })
    }

    // Insérer un message système pour informer
    const actionLabels: Record<string, string> = {
      accepte: 'a accepté',
      refuse: 'a refusé',
      en_cours: 'a démarré',
      termine: 'a terminé',
    }

    const displayName = artisan_name || 'L\'artisan'
    let systemContent = `${displayName} ${actionLabels[action]} l'ordre de mission "${updatedOrdre.titre || ''}"`

    // Si accepté avec heure d'arrivée → message enrichi
    if (action === 'accepte' && arrival_time) {
      const dateStr = updatedOrdre.date_souhaitee
        ? new Date(updatedOrdre.date_souhaitee + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
        : ''
      const durationLabel = durationMin
        ? ` (durée estimée : ${durationMin >= 60 ? `${Math.floor(durationMin / 60)}h${durationMin % 60 > 0 ? String(durationMin % 60).padStart(2, '0') : ''}` : `${durationMin} min`})`
        : ''
      systemContent = `✅ Mission acceptée — ${displayName} sera sur place ${dateStr ? `le ${dateStr} ` : ''}à ${arrival_time}${durationLabel}`
    }

    // Écrit côté prestataire : cote 'artisan' (le donneur d'ordre peut être le même compte)
    const { error: systemErr } = await supabaseAdmin
      .from('conversation_messages')
      .insert({
        conversation_id: msg.conversation_id,
        sender_id: user.id,
        type: 'system',
        content: systemContent,
        metadata: { cote: 'artisan', ordre_message_id: message_id, statut: action },
      })
    if (systemErr) logger.error('[messagerie] insert system message error:', systemErr)

    // ── Mission syndic et demande du copropriétaire liées (ordre validé depuis le Syndic v54) ──
    // Les identifiants du JSON ordre_mission ne sont pas pris pour argent comptant : la mission doit
    // appartenir au cabinet du donneur d'ordre de CETTE conversation (contact_id) et porter le même
    // signalement ; sinon ils sont ignorés (ni mission, ni demande du copropriétaire touchées).
    const statutMissionSyndic = STATUT_MISSION_SYNDIC[action]
    const { syndicMissionId, signalementId } = await referencesVerifiees(updatedOrdre, conversation.contact_id)
    if (statutMissionSyndic && syndicMissionId && conversation.contact_id) {
      const { error: missionErr } = await supabaseAdmin
        .from('syndic_missions')
        .update({ statut: statutMissionSyndic, updated_at: new Date().toISOString() })
        .eq('id', syndicMissionId)
        .eq('cabinet_id', conversation.contact_id)
      if (missionErr) logger.error('[messagerie] update syndic_missions statut error:', missionErr)
    }

    const statutSignalement = STATUT_SIGNALEMENT[action]
    if (statutSignalement && signalementId && conversation.contact_id) {
      const { data: sigMaj, error: sigErr } = await supabaseAdmin
        .from('syndic_signalements')
        .update({
          statut: statutSignalement,
          ...(action === 'refuse' ? { artisan_assigne: null } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', signalementId)
        .eq('cabinet_id', conversation.contact_id)
        .select('id')
        .maybeSingle()
      if (sigErr) {
        logger.error('[messagerie] update syndic_signalements statut error:', sigErr)
      } else if (sigMaj) {
        const { error: suiviErr } = await supabaseAdmin
          .from('syndic_signalement_messages')
          .insert({
            signalement_id: signalementId,
            auteur: displayName,
            role: 'system',
            // Acceptation : même texte que dans la conversation (heure d'arrivée, durée)
            texte: action === 'accepte' ? systemContent : SUIVI_SIGNALEMENT[action](displayName),
          })
        if (suiviErr) logger.error('[messagerie] insert syndic_signalement_messages error:', suiviErr)
      }
    }

    // ── Booking de l'agenda (ordre_mission.mission_id) : accepté → date bloquée ; refusé → annulé ──
    // Seulement un booking DU prestataire connecté (bookings.artisan_id = sa fiche profiles_artisan).
    const bookingId = typeof updatedOrdre.mission_id === 'string' && updatedOrdre.mission_id ? updatedOrdre.mission_id : null
    if (bookingId && (action === 'accepte' || action === 'refuse')) {
      // Fiche du prestataire de la conversation : celle du compte connecté, ou de SA société pour un compte invité.
      const { data: profil, error: profilErr } = await supabaseAdmin
        .from('profiles_artisan')
        .select('id')
        .eq('user_id', conversation.artisan_id ?? user.id)
        .maybeSingle()
      const profilId = (profil as { id?: string } | null)?.id ?? null
      if (profilErr) {
        logger.error('[messagerie] lecture profiles_artisan (booking) error:', profilErr)
      } else if (!profilId) {
        logger.warn('[messagerie] booking ignoré : prestataire sans fiche profiles_artisan', { bookingId })
      } else {
        const bookingUpdate: Record<string, string | number> = action === 'refuse'
          ? { status: 'cancelled', statut: 'annule' }
          : { status: 'confirmed', statut: 'confirme' }
        if (action === 'accepte' && arrival_time) {
          bookingUpdate.booking_time = arrival_time
          bookingUpdate.intervention_time = arrival_time
        }
        if (action === 'accepte' && durationMin) {
          bookingUpdate.duration_minutes = durationMin
        }
        const { error: bookingErr } = await supabaseAdmin
          .from('bookings')
          .update(bookingUpdate)
          .eq('id', bookingId)
          .eq('artisan_id', profilId)
        if (bookingErr) logger.error('[messagerie] update booking error:', bookingErr)
      }
    }

    return NextResponse.json({ success: true, ordre_mission: updatedOrdre })
  } catch (err) {
    if (err instanceof PerimetreIllisible) return reponsePerimetreIllisible()
    logger.error('[pro/messagerie/PATCH] Unexpected error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
