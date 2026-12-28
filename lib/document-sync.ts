import * as Sentry from '@sentry/nextjs'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import type { LangueMessages } from '@/lib/btp/erreurs-base-btp'
import { dedupeDocsByIdentity, type OptionsFusionDocuments } from '@/lib/devis-utils'
import { refusEnregistrementEnPortugais } from '@/lib/documents/messages-refus'

// Sync a saved document (devis or facture) to Supabase via server-side API.
// Pattern Pro SaaS 2026 : POST vers /api/devis/sync (Cloudflare Worker)
// avec Authorization Bearer, validation Zod côté serveur, supabaseAdmin
// pour bypass RLS de manière contrôlée, idempotency naturelle via
// (numero, artisan_user_id).
//
// Refonte 2026-05-12 (plan magical-mapping-karp) :
//   - syncDocumentToSupabase retourne désormais un SyncResult discriminé
//     {ok: true, ...} | {ok: false, status, body, kind} au lieu de throw.
//   - Auto-refresh préventif du token si expires_at < 60s.
//   - Retry 1× sur 401 après refreshSession forcé.
//   - Retry exponentiel sur 5xx (3 tentatives, 1s/4s/16s).
//   - Toast contextuel selon kind : auth | conflict | forbidden | network | server.

export type SyncResult =
  | { ok: true; id?: string; numero?: string }
  | { ok: false; status: number; body: string; kind: SyncErrorKind }

export type SyncErrorKind =
  | 'no-session'
  | 'auth'              // 401 — token expiré ou invalide après refresh
  | 'forbidden'         // 403 — ownership ou compte inactif
  | 'conflict'          // 409 — transition de statut interdite (même doc)
  | 'numero-collision'  // 409 — DEUX docs distincts se disputent le même numéro
  | 'validation'        // 400 — payload invalide
  | 'server'            // 5xx
  | 'network'           // fetch throw

// Refresh préventif : si la session expire dans < 60s, on essaie un refresh
// avant de poser le header Authorization. Sans throw — on retombe sur l'ancien
// token si refresh KO (le serveur tranchera).
async function ensureFreshSession(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return null

  const expiresAt = session.expires_at ?? 0 // unix seconds
  const nowSec = Math.floor(Date.now() / 1000)
  const secondsLeft = expiresAt - nowSec

  if (secondsLeft < 60) {
    const { data, error } = await supabase.auth.refreshSession()
    if (!error && data.session?.access_token) {
      return data.session.access_token
    }
  }

  return session.access_token
}

async function postSync(token: string, body: unknown): Promise<{ status: number; text: string }> {
  const res = await fetch('/api/devis/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })
  const text = await res.text().catch(() => '')
  return { status: res.status, text }
}

function classifyStatus(status: number): SyncErrorKind {
  if (status === 401) return 'auth'
  if (status === 403) return 'forbidden'
  if (status === 409) return 'conflict'
  if (status === 400) return 'validation'
  if (status >= 500) return 'server'
  return 'server'
}

export async function syncDocumentToSupabase(
  doc: Record<string, unknown>,
  artisanId: string,
  options: { creationSeulement?: boolean } = {},
): Promise<SyncResult> {
  const docType: 'devis' | 'facture' = doc.docType === 'facture' ? 'facture' : 'devis'
  // Identité : id UUID stable (brouillon / nouveau modèle) OU numero (legacy
  // émis). Un brouillon n'a pas de numéro → on exige au moins l'id pour
  // pouvoir synchroniser (le serveur upsert onConflict='id').
  const id = (doc.id as string) || ''
  const numero = (doc.docNumber as string) || ''
  if (!id && !numero) {
    return { ok: false, status: 0, body: 'missing id and docNumber', kind: 'validation' }
  }

  let token = await ensureFreshSession()
  if (!token) {
    return { ok: false, status: 401, body: 'no active session', kind: 'no-session' }
  }

  // `creationSeulement` : renvoi d'un document resté dans le navigateur, jamais réécrit s'il est déjà enregistré.
  const payload = options.creationSeulement ? { docType, artisanId, doc, creationSeulement: true } : { docType, artisanId, doc }

  // Tentative 1
  let res: { status: number; text: string }
  try {
    res = await postSync(token, payload)
  } catch (err) {
    return {
      ok: false,
      status: 0,
      body: err instanceof Error ? err.message : String(err),
      kind: 'network',
    }
  }

  // Retry 1× sur 401 après refresh forcé
  if (res.status === 401) {
    const { data, error } = await supabase.auth.refreshSession()
    if (!error && data.session?.access_token) {
      token = data.session.access_token
      try {
        res = await postSync(token, payload)
      } catch (err) {
        return {
          ok: false,
          status: 0,
          body: err instanceof Error ? err.message : String(err),
          kind: 'network',
        }
      }
    }
  }

  // Retry exponentiel sur 5xx (3 tentatives total : déjà 1 faite + 2 retries)
  let attempt = 0
  while (res.status >= 500 && res.status < 600 && attempt < 2) {
    const delay = attempt === 0 ? 1_000 : 4_000
    await new Promise(r => setTimeout(r, delay))
    try {
      res = await postSync(token, payload)
    } catch (err) {
      return {
        ok: false,
        status: 0,
        body: err instanceof Error ? err.message : String(err),
        kind: 'network',
      }
    }
    attempt++
  }

  if (res.status >= 200 && res.status < 300) {
    let parsed: Record<string, unknown> = {}
    try { parsed = JSON.parse(res.text) as Record<string, unknown> } catch { /* tolère text vide */ }
    return {
      ok: true,
      id: parsed.id as string | undefined,
      numero: parsed.numero as string | undefined,
    }
  }

  // 409 : on raffine conflict (transition interdite du même doc) vs
  // numero-collision (deux docs distincts, même numéro légal) en lisant le body.
  // Le serveur renvoie `{ error: 'numero_collision' }` dans ce dernier cas.
  let kind = classifyStatus(res.status)
  if (res.status === 409 && /numero_collision/.test(res.text)) {
    kind = 'numero-collision'
  }

  return {
    ok: false,
    status: res.status,
    body: res.text.slice(0, 500),
    kind,
  }
}

// Wrapper safe : remplace le pattern `.catch(() => {})` aux call sites
// (DevisFactureForm.tsx + DevisFactureFormBTP.tsx). Sentry capture + toast
// contextuel selon le kind d'erreur.
//
// Anti-spam toast : 1 seul toast par 30s par kind (auth/conflict/forbidden
// sont rares mais on évite les rafales si la session expire pendant une
// edit lourde).
const _lastToastByKind = new Map<SyncErrorKind, number>()
const SYNC_TOAST_THROTTLE_MS = 30_000

function shouldToast(kind: SyncErrorKind): boolean {
  const now = Date.now()
  const last = _lastToastByKind.get(kind) ?? 0
  if (now - last < SYNC_TOAST_THROTTLE_MS) return false
  _lastToastByKind.set(kind, now)
  return true
}

/**
 * Texte d'un refus du serveur pour l'utilisateur : le champ `error` de la réponse JSON (par exemple la facture
 * introuvable d'un avoir), sinon le début du corps brut, comme avant.
 */
export function messageDuRefus(body: string): string {
  let erreur: unknown
  try {
    erreur = (JSON.parse(body) as { error?: unknown } | null)?.error
  } catch {
    return body.slice(0, 120)
  }
  return typeof erreur === 'string' && erreur.trim() ? erreur.slice(0, 200) : body.slice(0, 120)
}

interface TexteDEchec { titre: string; detail: string }

/**
 * Échec annoncé dans la langue de l'écran pour une société BTP (27/12/2026 : il restait en français sur /pt). En
 * français, et pour l'artisan, les textes d'origine. Le portugais ne promet aucun nouvel essai : seul un avoir émis est
 * renvoyé, au chargement suivant (renvoyerAvoirsHorsBase).
 */
const ECHECS: Readonly<Record<Exclude<SyncErrorKind, 'no-session'>, Readonly<Record<LangueMessages, TexteDEchec>>>> = {
  auth: {
    fr: { titre: 'Session expirée — reconnecte-toi pour synchroniser', detail: 'Tes données restent en sécurité localement.' },
    pt: { titre: 'Sessão expirada: o documento não foi guardado no servidor', detail: 'Os seus dados continuam guardados neste navegador. Inicie sessão novamente.' },
  },
  conflict: {
    fr: { titre: 'Conflit de statut sur ce document', detail: 'Rafraîchis la page pour récupérer la dernière version.' },
    pt: { titre: 'Conflito de estado neste documento', detail: 'Recarregue a página para ver a versão mais recente.' },
  },
  // Un AUTRE document du compte porte déjà ce numéro (réponse réservée aux sociétés BTP) : le document refusé
  // reste tel quel dans ce navigateur, jamais renuméroté ; celui qui porte le numéro n'est pas modifié.
  'numero-collision': {
    fr: {
      titre: 'Numéro déjà utilisé par un autre document de votre compte',
      detail: 'Ce document n\'a pas été enregistré sur le serveur : il reste dans ce navigateur, avec son numéro. Le document qui porte déjà ce numéro n\'a pas été modifié.',
    },
    pt: {
      titre: 'Número já utilizado por outro documento da sua conta',
      detail: 'Este documento não foi guardado no servidor: continua neste navegador, com o mesmo número. O documento que já tem esse número não foi alterado.',
    },
  },
  forbidden: {
    fr: { titre: 'Accès refusé pour la synchronisation', detail: 'Vérifie que ton compte est actif (ou contacte le gérant).' },
    pt: { titre: 'Acesso recusado: o documento não foi guardado no servidor', detail: 'Verifique se a sua conta está ativa ou contacte o gerente.' },
  },
  validation: {
    fr: { titre: 'Document invalide — sync refusée', detail: 'Vérifie les champs obligatoires.' },
    pt: { titre: 'Documento recusado pelo servidor', detail: 'Verifique os campos obrigatórios.' },
  },
  network: {
    fr: { titre: 'Réseau indisponible — document sauvé localement', detail: 'Réessai automatique au prochain login.' },
    pt: { titre: 'Sem ligação: o documento pode não ter chegado ao servidor', detail: 'Continua guardado neste navegador.' },
  },
  server: {
    fr: { titre: 'Sync DB échouée — document sauvé localement', detail: 'Réessai au prochain login.' },
    pt: { titre: 'O servidor não guardou o documento', detail: 'Continua guardado neste navegador.' },
  },
}

function toastForKind(kind: SyncErrorKind, status: number, body: string, langue: LangueMessages): void {
  const { titre, detail } = ECHECS[kind === 'no-session' ? 'auth' : kind][langue]
  if (kind === 'no-session' || kind === 'auth') {
    // Le toast.action permet à l'utilisateur de réagir directement (reconnexion).
    toast.error(titre, {
      description: detail,
      action: {
        label: langue === 'pt' ? 'Iniciar sessão' : 'Se reconnecter',
        onClick: () => {
          const locale = typeof window !== 'undefined'
            ? (window.location.pathname.split('/')[1] || 'fr')
            : 'fr'
          window.location.href = `/${locale}/auth/login`
        },
      },
    })
    return
  }
  let description = detail
  if (kind === 'validation') {
    const raison = messageDuRefus(body)
    description = (langue === 'pt' ? refusEnregistrementEnPortugais(raison) : raison) || detail
  } else if (kind === 'server') {
    description = `${langue === 'pt' ? 'Código' : 'Code'} ${status || '?'}. ${detail}`
  }
  toast.error(titre, { description })
}

/**
 * `langue` : celle de l'écran, donnée par une société BTP pour lire un échec dans cette langue ; l'artisan ne la donne pas.
 * Rend vrai quand la base a reçu le document.
 */
export async function syncDocumentSafe(doc: Record<string, unknown>, artisanId: string, langue: LangueMessages = 'fr'): Promise<boolean> {
  try {
    // Collision de numéro (numero-collision, réponse réservée aux sociétés BTP) : un AUTRE document du compte porte
    // déjà ce numéro. Le document refusé n'est JAMAIS renuméroté (il a pu être remis au client avec ce numéro) : il
    // reste tel quel en mémoire et dans le navigateur, et le message ci-dessous le dit (audit du 11/11/2026, constat
    // api-coeur-11). L'ancienne renumérotation automatique ne s'est jamais déclenchée : le serveur ne répondait jamais
    // numero_collision.
    const result = await syncDocumentToSupabase(doc, artisanId)

    if (result.ok) return true

    const numero = (doc.docNumber as string) || '(sans numero)'
    const docType = (doc.docType as string) || 'devis'

    Sentry.captureException(new Error(`devis-sync ${result.kind} ${result.status}: ${result.body.slice(0, 200)}`), {
      tags: {
        feature: 'devis-sync',
        stage: 'client-fetch',
        doc_type: docType,
        sync_kind: result.kind,
        http_status: String(result.status),
      },
      extra: { numero, artisan_id: artisanId, body: result.body.slice(0, 500) },
    })

    if (shouldToast(result.kind)) {
      toastForKind(result.kind, result.status, result.body, langue)
    }
  } catch (err: unknown) {
    // Ne devrait pas arriver — syncDocumentToSupabase ne throw plus, mais
    // belt-and-suspenders pour les bugs futurs.
    Sentry.captureException(err, {
      tags: { feature: 'devis-sync', stage: 'client-fetch-unexpected' },
    })
  }
  return false
}

// Fetch documents from Supabase factures + devis tables for the authenticated user.
// Returns an array de document objects shaped to match the localStorage format.
//
// Si la colonne raw_data est presente (migration 074), on retourne le payload
// complet du formulaire — l'utilisateur retrouve l'integralite de son devis
// (corps d'etat BTP, etapes, mediator, notes, etc.) sur n'importe quel
// appareil. Sinon on retombe sur les champs sommaire (comportement legacy).
// `lignesFournies` : lignes déjà lues ailleurs, à mettre en forme au lieu d'interroger la base depuis le
// navigateur. Sert aux sous-comptes d'une société BTP, dont la RLS de `devis` et `factures` ne laisse rien
// passer : leurs lignes arrivent par GET /api/pro/documents (lib/documents/societe-client.ts). La mise en forme
// reste celle-ci, et une seule, pour que la fusion du tableau de bord reconnaisse un même document d'où qu'il vienne.
// `surEchec` : appelé quand une table n'a pas pu être lue. La liste rendue est alors vide ou incomplète.
export async function fetchDocumentsFromSupabase(
  lignesFournies?: { devis: Array<Record<string, unknown>>; factures: Array<Record<string, unknown>> },
  surEchec?: () => void,
): Promise<Record<string, unknown>[]> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    surEchec?.()
    return []
  }

  const SELECT_FIELDS_FULL = 'id,numero,client_name,status,chantier_id,created_at,total_ht_cents,raw_data'
  const SELECT_FIELDS_LEGACY = 'id,numero,client_name,status,chantier_id,created_at,total_ht_cents'

  const fetchTable = async (table: 'factures' | 'devis'): Promise<Array<Record<string, unknown>>> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const baseQuery = supabase.from(table) as any
    // deleted_at appliqué aux 2 tables : migration 078 l'a ajouté à devis ET factures
    // (conformité loi anti-fraude TVA — soft-delete uniquement, hard-DELETE bloqué par RLS)
    const q = baseQuery.select(SELECT_FIELDS_FULL).eq('artisan_user_id', user.id).is('deleted_at', null)
    let result = await q
    if (result.error && /column .*raw_data.* does not exist/i.test(result.error.message || '')) {
      const q2 = baseQuery.select(SELECT_FIELDS_LEGACY).eq('artisan_user_id', user.id).is('deleted_at', null)
      result = await q2
    }
    if (result.error) {
      console.error(`[document-sync] Failed to fetch ${table}:`, result.error.message)
      surEchec?.()
      return []
    }
    return (result.data as Array<Record<string, unknown>>) || []
  }

  const [facData, devData] = lignesFournies
    ? [lignesFournies.factures, lignesFournies.devis]
    : await Promise.all([fetchTable('factures'), fetchTable('devis')])

  const merge = (
    type: 'devis' | 'facture',
    rows: Array<Record<string, unknown>>
  ): Record<string, unknown>[] =>
    rows.map((r) => {
      const raw = (r.raw_data as Record<string, unknown> | null) || null
      if (raw && typeof raw === 'object') {
        return {
          ...raw,
          // id canonique DB (placé APRÈS ...raw pour primer sur un éventuel id
          // local) → le client adopte l'identité stable au hydrate (dédup
          // cross-device + upsert onConflict='id' côté serveur).
          id: r.id as string,
          docType: type,
          docNumber: (r.numero as string) || (raw.docNumber as string) || null,
          status: (r.status as string) || (raw.status as string),
          chantierId: (r.chantier_id as string) || (raw.chantierId as string) || null,
          docDate: (raw.docDate as string) || ((r.created_at as string) || '').slice(0, 10),
          _fromSupabase: true,
        }
      }
      return {
        id: r.id,
        docType: type,
        docNumber: r.numero,
        clientName: r.client_name,
        docDate: r.created_at ? (r.created_at as string).slice(0, 10) : '',
        status: r.status,
        chantierId: r.chantier_id,
        totalHT: r.total_ht_cents != null ? (r.total_ht_cents as number) / 100 : 0,
        _fromSupabase: true,
      }
    })

  return [...merge('facture', facData), ...merge('devis', devData)]
}

// Un document est ÉMIS (et non un brouillon) dès que son statut n'est ni
// 'brouillon' (FR) ni 'draft' (enum DB) ni vide. Filtre canonique, aligné sur
// DevisFactureForm (`isEmitted = !!st && st !== 'brouillon' && st !== 'draft'`).
function isEmittedDoc(doc: Record<string, unknown>): boolean {
  const st = (doc.status as string) || ''
  return !!st && st !== 'brouillon' && st !== 'draft'
}

// Hydrate le cache localStorage des documents ÉMIS à partir de la liste fusionnée
// (DB + local) affichée par le dashboard. Deux objectifs :
//   1. Le fallback de numérotation localStorage (localFallbackDocNumber) calcule
//      max(seq)+1 sur `fixit_documents_<artisanId>`. Sur un device neuf qui n'a
//      jamais vu les docs DB, ce cache est vide → le fallback redémarre à -001 →
//      collision avec un numéro déjà émis en base (cause racine du bug « doc qui
//      disparaît »). En hydratant le cache, max(seq)+1 reste correct même si le
//      RPC de numérotation échoue momentanément.
//   2. Cohérence du cache entre ordinateurs (le local reflète la base).
//
// Invariants :
//   - DÉDUP par identité (dedupeDocsByIdentity) : un doc DB et son jumeau local
//     (id legacy horodaté vs UUID, même numéro légal) ne doublent jamais
//     (incident factures 2026-06-05).
//   - Seuls les documents ÉMIS sont écrits ici ; les brouillons restent dans
//     `fixit_drafts_<artisanId>` (non touché).
//   - No-op si aucun doc émis dans la liste fusionnée : on n'écrase pas un cache
//     émis existant par un tableau vide.
//   - `artisanId` DOIT être la même clé que celle lue par la branche dashboard
//     appelante (profil `artisanData.id` en chemin normal ; `user.id` en chemin
//     admin/sans-profil).
//   - `options` : celles de la fusion qui a produit la liste (sociétés BTP : deux
//     documents distincts au même numéro restent tous les deux dans le cache).
export function persistEmittedDocsToCache(
  artisanId: string,
  mergedDocs: Array<Record<string, unknown>>,
  options?: OptionsFusionDocuments,
): void {
  if (typeof localStorage === 'undefined' || !artisanId) return
  try {
    // Dédup défensive (la liste est déjà censée l'être côté dashboard, mais on
    // réapplique l'invariant pour ne jamais persister de doublon).
    const deduped = dedupeDocsByIdentity<Record<string, unknown>>([], mergedDocs, options)
    const emitted = deduped.filter(isEmittedDoc)
    if (emitted.length === 0) return // ne pas clobberer le cache émis avec []
    localStorage.setItem(`fixit_documents_${artisanId}`, JSON.stringify(emitted))
  } catch {
    /* private browsing / quota : best-effort, ne bloque jamais le rendu */
  }
}

/**
 * Fusion des documents de la base dans la liste du tableau de bord (la base prime à identité égale), puis
 * réécriture du cache des documents émis du navigateur avec la même fusion. Options : optionsFusionPourRole (sociétés
 * BTP : deux documents distincts au même numéro restent tous les deux, dans la liste et dans le cache, au lieu que
 * l'un efface l'autre — audit des fondations BTP du 11/11/2026, constat documents-cycle-1 ; et le brouillon plus récent
 * de ce navigateur passe devant la base). Sans option : inchangé.
 */
export function fusionnerDocumentsDeLaBase<T>(
  artisanId: string,
  liste: T[],
  documentsBase: T[],
  options?: OptionsFusionDocuments,
): T[] {
  const fusion = dedupeDocsByIdentity(liste, documentsBase, options)
  persistEmittedDocsToCache(artisanId, fusion as Array<Record<string, unknown>>, options)
  return fusion
}

// One-time import of all localStorage documents for an artisan into Supabase.
// Returns the count of documents processed.
export async function importLocalStorageDocsToSupabase(artisanId: string): Promise<number> {
  let count = 0
  for (const key of [
    `fixit_documents_${artisanId}`,
    `fixit_drafts_${artisanId}`,
  ]) {
    try {
      const docs = JSON.parse(localStorage.getItem(key) || '[]')
      for (const doc of docs) {
        const result = await syncDocumentToSupabase(doc, artisanId)
        if (result.ok) count++
      }
    } catch {
      // Ignore corrupt localStorage entries
    }
  }
  return count
}

/**
 * Avoirs émis restés dans ce navigateur et absents de la base. Jusqu'au 09/12/2026, le serveur ne recevait pas le lien
 * d'un avoir vers sa facture et la base refusait tout avoir de montant négatif sans ce lien : chaque avoir BTP échouait
 * (erreur 500) et ne vivait que dans le navigateur, alors que le message d'échec promettait un réessai au prochain
 * login, qui n'existait pas. Le serveur retrouve désormais la facture par son numéro ; le tableau de bord d'une société
 * BTP (seule à émettre des avoirs, par « → Avoir ») rattrape ces avoirs avec `renvoyerAvoirsHorsBase`.
 *
 * Lu dans `fixit_documents_<artisanId>` AVANT la fusion avec la base, qui réécrit ce cache (la base y l'emporte à
 * identité égale). Retenus : avoirs émis, non annulés, dont le numéro manque dans la liste lue, un par numéro. Une liste
 * lue incomplète (table en erreur, plafond de lignes) ne fait rien réécrire : le renvoi est en « création seulement ».
 */
export function avoirsEmisHorsBase(
  artisanId: string,
  documentsBase: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  if (typeof localStorage === 'undefined' || !artisanId) return []
  let locaux: unknown
  try {
    locaux = JSON.parse(localStorage.getItem(`fixit_documents_${artisanId}`) || '[]')
  } catch (err) {
    console.warn('[document-sync] avoirs du navigateur illisibles : aucun renvoi', err)
    return []
  }
  if (!Array.isArray(locaux)) return []
  const numerosEnBase = new Set(
    documentsBase.map((d) => d.docNumber).filter((n): n is string => typeof n === 'string' && n !== ''),
  )
  const dejaPris = new Set<string>()
  const avoirs: Array<Record<string, unknown>> = []
  for (const doc of locaux.filter(estAvoirEmis)) {
    const numero = doc.docNumber
    if (numerosEnBase.has(numero) || dejaPris.has(numero)) continue
    dejaPris.add(numero)
    avoirs.push(doc)
  }
  return avoirs
}

/** Avoir émis (numéro légal, statut émis), non annulé. */
function estAvoirEmis(element: unknown): element is Record<string, unknown> & { docNumber: string } {
  if (!element || typeof element !== 'object') return false
  const doc = element as Record<string, unknown>
  return doc.docType === 'facture' && doc.factureSubType === 'avoir'
    && typeof doc.docNumber === 'string' && doc.docNumber !== ''
    && isEmittedDoc(doc) && !/annul|cancel/i.test(String(doc.status))
}

/**
 * Renvoie au serveur les avoirs relevés par `avoirsEmisHorsBase`, en « création seulement » (un document déjà
 * enregistré n'est jamais réécrit), sous la fiche de la société (`ficheId`). Un refus ne gêne pas l'utilisateur
 * (l'avoir reste dans son navigateur, comme avant) : il est signalé à Sentry, et le renvoi se refait au chargement
 * suivant. Renvoie le nombre d'avoirs acceptés par le serveur.
 */
export async function renvoyerAvoirsHorsBase(
  avoirs: Array<Record<string, unknown>>,
  ficheId: string,
  envoyer: (doc: Record<string, unknown>, ficheId: string) => Promise<SyncResult> =
    (doc, fiche) => syncDocumentToSupabase(doc, fiche, { creationSeulement: true }),
): Promise<number> {
  let acceptes = 0
  for (const doc of avoirs) {
    let resultat: SyncResult
    try {
      resultat = await envoyer(doc, ficheId)
    } catch (err) {
      // Session illisible (verrou d'authentification abandonné, réseau) : avoir suivant ; nouvel essai au chargement suivant.
      Sentry.captureException(err, { tags: { feature: 'devis-sync', stage: 'renvoi-avoirs' }, extra: { numero: doc.docNumber } })
      continue
    }
    if (resultat.ok) {
      acceptes++
      continue
    }
    Sentry.captureMessage(`devis-sync avoir hors base non renvoyé : ${resultat.kind} ${resultat.status}`, {
      level: 'warning',
      tags: { feature: 'devis-sync', stage: 'renvoi-avoirs', sync_kind: resultat.kind },
      extra: { numero: doc.docNumber, body: resultat.body.slice(0, 300) },
    })
  }
  return acceptes
}
