import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { coordonneesDeLaNote } from '@/lib/coordonnees-client'
import { libellePrixCatalogue, prixUniqueDuCatalogue, type PrestationCatalogue } from '@/lib/devis-prerempli'
import { montantHorsTaxe, prestationAuPrixClient } from '@/lib/prix-client'
import { descriptionAvecFourchette, descriptionAvecTexte, parseServiceRange } from '@/lib/service-utils'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'

// ── Types ────────────────────────────────────────────────────────────────────
export type ToolResult = {
  success: boolean
  detail: string
  data?: unknown
}

/** `aujourdhui` : jour de l'utilisateur, « AAAA-MM-JJ » ; sans lui, celui du serveur. */
type ToolExecutor = (params: Record<string, unknown>, artisanId: string, aujourdhui?: string) => Promise<ToolResult>

type ToolDef = {
  description: string
  params: string
  requiresConfirmation: boolean
  execute: ToolExecutor
}

const DAY_NAMES = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']

// ── Validation helpers ───────────────────────────────────────────────────────
const DATE_RE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/

function validateDate(v: unknown): string | null {
  const s = String(v || '')
  return DATE_RE.test(s) ? s : null
}
function validateTime(v: unknown): string | null {
  const s = String(v || '')
  return TIME_RE.test(s) ? s : null
}

// ── Prix du catalogue ────────────────────────────────────────────────────────
// Le catalogue enregistre une fourchette, pas un prix HT et un prix TTC : étiquette [unit:…|min:…|max:…] de la
// description (elle fait foi), minimum dans price_ht, maximum dans price_ttc (hooks/dashboard/useServices.ts).

/**
 * Prix d'une prestation tel que Fixy l'annonce, règle des lignes préremplies (lib/devis-prerempli.ts) : le prix que
 * reprend la ligne d'un devis, sinon la fourchette à chiffrer, sinon « sur devis ».
 */
export function prixAnnonceParFixy(prestation: PrestationCatalogue): string {
  const libelle = libellePrixCatalogue(prestation, montant => `${montant} €`)
  if (!libelle) return 'sur devis'
  return prixUniqueDuCatalogue(prestation) ? libelle : `fourchette ${libelle}, prix à chiffrer`
}

type Fourchette = { min: number; max: number }

/**
 * Fourchette demandée à Fixy (price_min, price_max), bornes remises dans l'ordre ; aucune borne : null. Une seule borne
 * donne un prix unique, sauf avec `deuxBornes` (modification : elle ramènerait une fourchette à un prix unique). Sinon,
 * le motif du refus, affiché dans le chat sur l'action en échec (le modèle ne le reçoit pas) : prix illisible, borne
 * manquante, ou prix sous un autre nom (price_ht, price_ttc, price), qui serait ignoré sans le dire.
 */
function fourchetteDemandee(p: Record<string, unknown>, deuxBornes = false): Fourchette | null | string {
  if (['price', 'price_ht', 'price_ttc'].some(cle => p[cle] !== undefined)) {
    return 'Prix non enregistré : attendu en price_min et price_max (le même montant pour un prix unique).'
  }
  const bornes = [p.price_min, p.price_max].filter(v => v !== undefined && v !== null && v !== '').map(Number)
  if (bornes.length === 0) return null
  if (deuxBornes && bornes.length < 2) return 'Prix non enregistré : donne le minimum et le maximum (le même montant pour un prix unique).'
  if (bornes.some(n => !Number.isFinite(n) || n < 0)) return 'Prix invalide.'
  return { min: Math.min(...bornes), max: Math.max(...bornes) }
}

/**
 * Description et prix modifiés d'une prestation : nouveau texte (étiquettes gardées), nouvelle fourchette (étiquette,
 * qui fait foi, et colonnes), l'unité de l'étiquette gardée.
 */
function prestationModifiee(description: string | null, texte: unknown, fourchette: Fourchette | null): Record<string, unknown> {
  const nouvelle = typeof texte === 'string' ? descriptionAvecTexte(description, texte) : description || ''
  if (!fourchette) return { description: nouvelle }
  const { unit } = parseServiceRange({ description })
  return { description: descriptionAvecFourchette(nouvelle, { unit, ...fourchette }), price_ht: fourchette.min, price_ttc: fourchette.max }
}

/** Fiche du professionnel, pour sa TVA (lib/prix-client.ts). Illisible, l'outil s'arrête : ses montants seraient faux. */
const ficheTva = (artisanId: string) => supabaseAdmin
  .from('profiles_artisan').select('legal_form, language').eq('id', artisanId).single()

// ── Horaires ────────────────────────────────────────────────────────────────

/**
 * Écrit la plage RDV directe d'un jour (la plage « visite » n'est pas pilotée par Fixy) et rend l'erreur de la base, ou
 * null. Un jour peut en avoir plusieurs : la base ne l'empêche pas, et Fixy en ajoutait jusqu'au 22/12/2026. Toutes sont
 * écrites. S'il n'en a pas, elle est créée, fermée le week-end comme par l'agenda, sauf si `valeurs` l'ouvre.
 */
async function ecrirePlageRdv(artisanId: string, jour: number, valeurs: { is_available?: boolean; start_time?: string; end_time?: string }) {
  const { data, error } = await supabaseAdmin.from('availability').update(valeurs)
    .eq('artisan_id', artisanId).eq('day_of_week', jour).or('slot_type.eq.rdv,slot_type.is.null').select('id')
  if (error || data.length > 0) return error
  const creation = await supabaseAdmin.from('availability').insert({
    artisan_id: artisanId, day_of_week: jour, slot_type: 'rdv', is_available: jour >= 1 && jour <= 5,
    start_time: '08:00', end_time: '17:00', ...valeurs,
  })
  return creation.error
}

/** Jours demandés à Fixy : 0 à 6, ou « all » ; aucun si le modèle envoie autre chose (« samedi », une liste). */
function joursDemandes(jour: unknown): number[] {
  if (jour === 'all') return [0, 1, 2, 3, 4, 5, 6]
  return /^[0-6]$/.test(String(jour)) ? [Number(jour)] : []
}

// ── Tool Registry ────────────────────────────────────────────────────────────

export const TOOLS: Record<string, ToolDef> = {

  // ───────────── DISPONIBILITÉS ─────────────

  list_availability: {
    description: 'Afficher les disponibilités actuelles (jours, horaires) — plage RDV directe',
    params: '(aucun)',
    requiresConfirmation: false,
    execute: async (_p, artisanId) => {
      // Fixy AI ne pilote que la plage RDV directe (motifs auto). La plage Visite & devis
      // se gère depuis le dashboard manuellement (peu d'usage AI dessus pour l'instant).
      const { data } = await supabaseAdmin
        .from('availability').select('id, artisan_id, day_of_week, is_available, start_time, end_time, slot_type').eq('artisan_id', artisanId).or('slot_type.eq.rdv,slot_type.is.null').order('day_of_week')
      if (!data || data.length === 0) return { success: true, detail: 'Aucune disponibilité configurée.', data: [] }
      const lines = data.map(a =>
        `${DAY_NAMES[a.day_of_week]}: ${a.is_available ? `${a.start_time?.substring(0, 5)}-${a.end_time?.substring(0, 5)}` : 'FERMÉ'}`
      )
      return { success: true, detail: lines.join('\n'), data }
    },
  },

  set_day_availability: {
    description: 'Activer ou désactiver un jour (ou tous les jours) sur la plage RDV directe. day_of_week: 0=Dimanche..6=Samedi ou "all"',
    params: '{ day_of_week: number|"all", is_available: boolean }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      const days = joursDemandes(p.day_of_week)
      if (days.length === 0) return { success: false, detail: 'Jour non reconnu.' }
      const isAvail = Boolean(p.is_available)

      for (const day of days) {
        const erreur = await ecrirePlageRdv(artisanId, day, { is_available: isAvail })
        if (erreur) return { success: false, detail: `Erreur : ${erreur.message}` }
      }

      const names = days.map(d => DAY_NAMES[d])
      return {
        success: true,
        detail: `${names.length} jour(s) ${isAvail ? 'activé(s)' : 'désactivé(s)'} : ${names.join(', ')}`,
      }
    },
  },

  update_availability_hours: {
    description: 'Modifier les horaires d\'un jour, qui s\'ouvre s\'il était fermé. day_of_week: 0-6 ou "all" (les jours fermés le restent)',
    params: '{ day_of_week: number|"all", start_time?: "HH:MM", end_time?: "HH:MM" }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      const days = joursDemandes(p.day_of_week)
      if (days.length === 0) return { success: false, detail: 'Jour non reconnu.' }
      const updates: Record<string, string> = {}
      if (p.start_time) {
        const t = validateTime(p.start_time)
        if (!t) return { success: false, detail: `Heure de début invalide : "${p.start_time}". Format attendu : HH:MM` }
        updates.start_time = t
      }
      if (p.end_time) {
        const t = validateTime(p.end_time)
        if (!t) return { success: false, detail: `Heure de fin invalide : "${p.end_time}". Format attendu : HH:MM` }
        updates.end_time = t
      }
      if (Object.keys(updates).length === 0) return { success: false, detail: 'Aucun horaire fourni.' }

      const results: string[] = []
      for (const day of days) {
        // « Samedi de 9 h à 12 h » ouvre le samedi ; « tous les jours à 9 h » n'ouvre pas le week-end.
        const erreur = await ecrirePlageRdv(artisanId, day, p.day_of_week === 'all' ? updates : { ...updates, is_available: true })
        if (erreur) return { success: false, detail: `Erreur : ${erreur.message}` }
        results.push(DAY_NAMES[day])
      }
      const timeDesc = [p.start_time && `début ${p.start_time}`, p.end_time && `fin ${p.end_time}`].filter(Boolean).join(', ')
      return { success: true, detail: `Horaires mis à jour (${timeDesc}) pour : ${results.join(', ')}` }
    },
  },

  // ───────────── SERVICES / MOTIFS ─────────────

  list_services: {
    description: 'Afficher tous les services/motifs de l\'artisan',
    params: '(aucun)',
    requiresConfirmation: false,
    execute: async (_p, artisanId) => {
      const { data } = await supabaseAdmin
        .from('services').select('id, artisan_id, name, description, price_ht, price_ttc, duration_minutes, active').eq('artisan_id', artisanId).order('name')
      if (!data || data.length === 0) return { success: true, detail: 'Aucun service configuré.', data: [] }
      const lines = data.map(s =>
        `${s.active ? '✅' : '❌'} ${s.name} — ${prixAnnonceParFixy(s)} — ${s.duration_minutes || 60}min`
      )
      return { success: true, detail: lines.join('\n'), data }
    },
  },

  toggle_service_active: {
    description: 'Activer ou désactiver un service. service_id: UUID ou "all"',
    params: '{ service_id: string|"all", active: boolean }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      const active = Boolean(p.active)
      if (p.service_id === 'all') {
        const { data, error } = await supabaseAdmin
          .from('services').update({ active }).eq('artisan_id', artisanId).select('id')
        if (error) return { success: false, detail: `Erreur : ${error.message}` }
        const count = data?.length || 0
        return { success: true, detail: `${count} service(s) ${active ? 'activé(s)' : 'désactivé(s)'}` }
      }
      const { data, error } = await supabaseAdmin
        .from('services').update({ active }).eq('id', String(p.service_id)).eq('artisan_id', artisanId).select('id')
      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      if (!data?.length) return { success: false, detail: 'Service introuvable.' }
      return { success: true, detail: `Service ${active ? 'activé' : 'désactivé'}` }
    },
  },

  create_service: {
    description: 'Créer un nouveau service/motif. Prix : price_min et price_max égaux pour un prix unique, les deux bornes pour une fourchette, aucun pour « sur devis »',
    params: '{ name: string, duration_minutes?: number, price_min?: number, price_max?: number, description?: string }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      const fourchette = fourchetteDemandee(p)
      if (typeof fourchette === 'string') return { success: false, detail: fourchette }
      const { min, max } = fourchette ?? { min: 0, max: 0 }
      const { data, error } = await supabaseAdmin.from('services').insert({
        artisan_id: artisanId,
        name: String(p.name),
        duration_minutes: Number(p.duration_minutes) || 60,
        price_ht: min,
        price_ttc: max,
        description: descriptionAvecFourchette(typeof p.description === 'string' ? p.description : '', { unit: 'forfait', min, max }),
        active: true,
      }).select().single()
      if (error) return { success: false, detail: `Erreur création : ${error.message}` }
      return { success: true, detail: `Service "${data.name}" créé`, data }
    },
  },

  update_service: {
    description: 'Modifier un service existant (nom, prix, durée). Pour changer le prix : price_min et price_max ensemble, égaux pour un prix unique, 0 et 0 pour « sur devis » ; sans changement de prix, ne les envoie pas',
    params: '{ service_id: string, name?: string, price_min?: number, price_max?: number, duration_minutes?: number, description?: string }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      if (!p.service_id) return { success: false, detail: 'service_id requis.' }
      const fourchette = fourchetteDemandee(p, true)
      if (typeof fourchette === 'string') return { success: false, detail: fourchette }
      const updates: Record<string, unknown> = {}
      if (p.name !== undefined) updates.name = String(p.name)
      if (p.duration_minutes !== undefined) updates.duration_minutes = Number(p.duration_minutes)
      if (fourchette || typeof p.description === 'string') {
        // L'étiquette de la description fait foi : lue sur la prestation avant d'en changer le texte ou le prix.
        const { data: actuelle, error: erreurLecture } = await supabaseAdmin
          .from('services').select('description').eq('id', String(p.service_id)).eq('artisan_id', artisanId).maybeSingle()
        if (erreurLecture) return { success: false, detail: `Erreur : ${erreurLecture.message}` }
        if (!actuelle) return { success: false, detail: 'Service introuvable.' }
        Object.assign(updates, prestationModifiee(actuelle.description, p.description, fourchette))
      }
      if (Object.keys(updates).length === 0) return { success: false, detail: 'Aucun champ à modifier.' }

      const { data, error } = await supabaseAdmin
        .from('services').update(updates).eq('id', String(p.service_id)).eq('artisan_id', artisanId).select('name')
      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      if (!data?.length) return { success: false, detail: 'Service introuvable.' }
      return { success: true, detail: `Service "${data[0].name}" mis à jour (${Object.keys(updates).join(', ')})` }
    },
  },

  delete_service: {
    description: 'Supprimer un service/motif (irréversible)',
    params: '{ service_id: string }',
    requiresConfirmation: true,
    execute: async (p, artisanId) => {
      const { data, error } = await supabaseAdmin
        .from('services').delete().eq('id', String(p.service_id)).eq('artisan_id', artisanId).select('id')
      if (error) return { success: false, detail: `Erreur suppression : ${error.message}` }
      if (!data?.length) return { success: false, detail: 'Service introuvable.' }
      return { success: true, detail: 'Service supprimé' }
    },
  },

  // ───────────── LIAISON SERVICES ↔ JOURS ─────────────

  link_services_to_days: {
    description: 'Lier des services à des jours de disponibilité. day_of_week: 0-6 ou "all". service_ids: liste d\'UUIDs ou "all". mode: "add"|"remove"|"set"',
    params: '{ day_of_week: number|"all", service_ids: string[]|"all", mode: "add"|"remove"|"set" }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      // 1. Read current dayServices from bio marker
      const { data: artisan, error: ficheIllisible } = await supabaseAdmin
        .from('profiles_artisan').select('bio').eq('id', artisanId).single()
      // Sans elle, l'écriture (5) effacerait la présentation et les prestations des autres jours.
      if (ficheIllisible) return { success: false, detail: `Erreur : ${ficheIllisible.message}` }

      let dayServices: Record<string, string[]> = {}
      if (artisan?.bio) {
        const match = artisan.bio.match(/<!--DS:(.*?)-->/)
        if (match) {
          try {
            const parsed = JSON.parse(match[1])
            if (parsed && typeof parsed === 'object') dayServices = parsed
          } catch (e) {
            logger.error('link_services_to_days: corrupted DS marker, starting fresh:', e)
            // Don't lose existing marker — keep dayServices empty and let the new operation create it
          }
        }
      }

      // 2. Resolve "all" for service_ids
      let serviceIds: string[]
      if (p.service_ids === 'all') {
        const { data: allSvc, error } = await supabaseAdmin
          .from('services').select('id').eq('artisan_id', artisanId).eq('active', true)
        if (error) return { success: false, detail: `Erreur : ${error.message}` }
        serviceIds = (allSvc || []).map(s => s.id)
      } else {
        serviceIds = Array.isArray(p.service_ids) ? p.service_ids.map(String) : [String(p.service_ids)]
      }

      // 3. Resolve "all" for days
      let days: number[]
      if (p.day_of_week === 'all') {
        const { data: avail, error } = await supabaseAdmin
          .from('availability').select('day_of_week').eq('artisan_id', artisanId).eq('is_available', true)
        if (error) return { success: false, detail: `Erreur : ${error.message}` }
        days = (avail || []).map(a => a.day_of_week)
      } else {
        days = joursDemandes(p.day_of_week)
      }
      if (days.length === 0) return { success: false, detail: p.day_of_week === 'all' ? 'Aucun jour ouvert.' : 'Jour non reconnu.' }

      // 4. Apply mode
      const mode = String(p.mode || 'set')
      for (const day of days) {
        const key = String(day)
        const current = dayServices[key] || []
        if (mode === 'set') {
          dayServices[key] = [...serviceIds]
        } else if (mode === 'add') {
          dayServices[key] = [...new Set([...current, ...serviceIds])]
        } else if (mode === 'remove') {
          dayServices[key] = current.filter(id => !serviceIds.includes(id))
        }
      }

      // 5. Save back to bio marker
      const cleanBio = (artisan?.bio || '').replace(/\s*<!--DS:[\s\S]*?-->/, '').trim()
      const hasConfig = Object.values(dayServices).some(arr => arr.length > 0)
      const marker = hasConfig ? ` <!--DS:${JSON.stringify(dayServices)}-->` : ''
      const { error } = await supabaseAdmin.from('profiles_artisan').update({ bio: `${cleanBio}${marker}` }).eq('id', artisanId)
      if (error) return { success: false, detail: `Erreur : ${error.message}` }

      return {
        success: true,
        detail: `${serviceIds.length} service(s) ${mode === 'remove' ? 'retiré(s) de' : 'lié(s) à'} ${days.map(d => DAY_NAMES[d]).join(', ')}`,
        data: dayServices,
      }
    },
  },

  // ───────────── RÉSERVATIONS ─────────────

  list_bookings: {
    description: 'Lister les RDV. status: "pending"|"confirmed"|"cancelled"|"completed"|"all". period: "upcoming"|"past"|"today"|"this_week"',
    params: '{ status?: string, period?: string, limit?: number }',
    requiresConfirmation: false,
    execute: async (p, artisanId, today = cleDate(new Date())) => {
      let query = supabaseAdmin
        .from('bookings').select('id, artisan_id, client_id, service_id, booking_date, booking_time, duration_minutes, status, notes, address, price_ht, price_ttc, confirmed_at, created_at, services(name)').eq('artisan_id', artisanId)

      const status = String(p.status || 'all')
      if (status !== 'all') query = query.eq('status', status)

      const period = String(p.period || 'upcoming')
      if (period === 'upcoming') query = query.gte('booking_date', today).order('booking_date')
      else if (period === 'past') query = query.lt('booking_date', today).order('booking_date', { ascending: false })
      else if (period === 'today') query = query.eq('booking_date', today)
      else query = query.order('booking_date', { ascending: false })

      const limit = Math.min(Number(p.limit) || 10, 20)
      query = query.limit(limit)

      const { data } = await query
      if (!data || data.length === 0) return { success: true, detail: 'Aucun RDV trouvé.', data: [] }

      const lines = data.map(b => {
        const client = coordonneesDeLaNote(b.notes).nom || 'Client inconnu'
        const svcName = (b.services as unknown as { name: string } | null)?.name || 'Intervention'
        return `${b.booking_date} à ${(b.booking_time || '').substring(0, 5)} — ${svcName} — ${client} (${b.status})`
      })
      return { success: true, detail: lines.join('\n'), data }
    },
  },

  confirm_booking: {
    description: 'Confirmer un RDV en attente',
    params: '{ booking_id: string }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      const { data, error } = await supabaseAdmin
        .from('bookings')
        .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
        .eq('id', String(p.booking_id)).eq('artisan_id', artisanId).select('id')
      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      if (!data?.length) return { success: false, detail: 'RDV introuvable.' }
      return { success: true, detail: 'RDV confirmé' }
    },
  },

  cancel_booking: {
    description: 'Annuler un RDV (irréversible)',
    params: '{ booking_id: string }',
    requiresConfirmation: true,
    execute: async (p, artisanId) => {
      const { data, error } = await supabaseAdmin
        .from('bookings')
        .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
        .eq('id', String(p.booking_id)).eq('artisan_id', artisanId).select('id')
      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      if (!data?.length) return { success: false, detail: 'RDV introuvable.' }
      return { success: true, detail: 'RDV annulé' }
    },
  },

  reschedule_booking: {
    description: 'Déplacer un RDV à une autre date/heure',
    params: '{ booking_id: string, new_date?: "YYYY-MM-DD", new_time?: "HH:MM" }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      if (!p.booking_id) return { success: false, detail: 'booking_id requis.' }
      const updates: Record<string, string> = {}
      if (p.new_date) {
        const d = validateDate(p.new_date)
        if (!d) return { success: false, detail: `Date invalide : "${p.new_date}". Format attendu : YYYY-MM-DD` }
        updates.booking_date = d
      }
      if (p.new_time) {
        const t = validateTime(p.new_time)
        if (!t) return { success: false, detail: `Heure invalide : "${p.new_time}". Format attendu : HH:MM` }
        updates.booking_time = t
      }
      if (Object.keys(updates).length === 0) return { success: false, detail: 'Aucune nouvelle date/heure fournie.' }

      const { data, error } = await supabaseAdmin
        .from('bookings').update(updates).eq('id', String(p.booking_id)).eq('artisan_id', artisanId).select('id')
      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      if (!data?.length) return { success: false, detail: 'RDV introuvable.' }
      const desc = [updates.booking_date && `le ${updates.booking_date}`, updates.booking_time && `à ${updates.booking_time}`].filter(Boolean).join(' ')
      return { success: true, detail: `RDV déplacé ${desc}` }
    },
  },

  create_rdv: {
    description: 'Créer un nouveau RDV',
    params: '{ client_name: string, date: "YYYY-MM-DD", time: "HH:MM", service_id?: string, address?: string, notes?: string, duration_minutes?: number }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      // Validate date and time
      const date = validateDate(p.date)
      if (!date) return { success: false, detail: `Date invalide : "${p.date}". Format attendu : YYYY-MM-DD` }
      const time = validateTime(p.time)
      if (!time) return { success: false, detail: `Heure invalide : "${p.time}". Format attendu : HH:MM` }
      if (!p.client_name) return { success: false, detail: 'Nom du client requis.' }

      // Validate service_id belongs to artisan (if provided)
      let serviceId: string | null = null
      let priceTTC = 0
      let priceHT = 0
      let duration = Number(p.duration_minutes) || 60
      if (p.service_id) {
        const { data: svc } = await supabaseAdmin
          .from('services').select('id, price_ht, price_ttc, duration_minutes')
          .eq('id', String(p.service_id)).eq('artisan_id', artisanId).single()
        if (svc) {
          const { data: fiche, error: fetchErr } = await ficheTva(artisanId)
          if (fetchErr) return { success: false, detail: `Profil introuvable : ${fetchErr.message}` }
          const prixClient = prestationAuPrixClient(svc, fiche)
          serviceId = svc.id
          priceTTC = prixClient.price_ttc || 0
          priceHT = prixClient.price_ht || 0
          duration = svc.duration_minutes || duration
        }
      }

      // « | » même sans note : il finit le nom, qu'un point (« Mme A. Exemple ») couperait à la lecture.
      const notes = `Client: ${p.client_name} | ${p.notes || ''}`
      const { data, error } = await supabaseAdmin.from('bookings').insert({
        artisan_id: artisanId,
        service_id: serviceId,
        booking_date: date,
        booking_time: time,
        duration_minutes: duration,
        address: p.address ? String(p.address) : 'A definir',
        notes,
        status: 'confirmed',
        confirmed_at: new Date().toISOString(),
        price_ht: priceHT,
        price_ttc: priceTTC,
      }).select().single()
      if (error) return { success: false, detail: `Erreur création RDV : ${error.message}` }
      return { success: true, detail: `RDV créé le ${date} à ${time} avec ${p.client_name}`, data }
    },
  },

  // ───────────── PROFIL ─────────────

  update_profile: {
    description: 'Modifier le profil artisan (bio, company_name, zone_radius_km)',
    params: '{ company_name?: string, bio?: string, zone_radius_km?: number }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      const updates: Record<string, unknown> = {}
      if (p.company_name !== undefined) updates.company_name = String(p.company_name)
      if (p.zone_radius_km !== undefined) updates.zone_radius_km = Number(p.zone_radius_km)
      if (p.bio !== undefined) {
        // Preserve the DS marker if exists
        const { data: current, error: fetchErr } = await supabaseAdmin
          .from('profiles_artisan').select('bio').eq('id', artisanId).single()
        if (fetchErr) return { success: false, detail: `Profil introuvable : ${fetchErr.message}` }
        const dsMatch = current?.bio?.match(/\s*<!--DS:[\s\S]*?-->/)
        const dsMarker = dsMatch ? dsMatch[0] : ''
        updates.bio = String(p.bio) + dsMarker
      }
      if (Object.keys(updates).length === 0) return { success: false, detail: 'Aucun champ à modifier.' }

      const { error } = await supabaseAdmin
        .from('profiles_artisan').update(updates).eq('id', artisanId)
      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      const fields = Object.keys(updates).join(', ')
      return { success: true, detail: `Profil mis à jour (${fields})` }
    },
  },

  // ───────────── CLIENTS ─────────────

  list_clients: {
    description: 'Lister tous les clients de l\'artisan (nom, téléphone, email, nombre de RDV, CA total)',
    params: '{ search?: string }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      const { data: bookings } = await supabaseAdmin
        .from('bookings')
        .select('client_id, booking_date, status, notes, price_ttc')
        .eq('artisan_id', artisanId)
        .not('client_id', 'is', null)
        .order('booking_date', { ascending: false })

      if (!bookings || bookings.length === 0)
        return { success: true, detail: 'Aucun client trouve.', data: [] }

      const byClient = new Map<string, typeof bookings[number][]>()
      for (const b of bookings) {
        if (!b.client_id) continue
        if (!byClient.has(b.client_id)) byClient.set(b.client_id, [])
        byClient.get(b.client_id)!.push(b)
      }

      const clients: { id: string; name: string; email: string; phone: string; bookings_count: number; last_booking: string; total_ca: number }[] = []
      for (const [cId, cBookings] of byClient.entries()) {
        try {
          const { data: { user } } = await supabaseAdmin.auth.admin.getUserById(cId)
          if (!user) continue
          const meta = user.user_metadata || {}
          clients.push({
            id: cId,
            name: meta.full_name || meta.name || user.email?.split('@')[0] || 'Client',
            email: user.email || '',
            phone: meta.phone || '',
            bookings_count: cBookings.length,
            last_booking: cBookings[0]?.booking_date || '',
            total_ca: Math.round(cBookings.filter(b => b.status === 'completed').reduce((s, b) => s + (b.price_ttc || 0), 0) * 100) / 100,
          })
        } catch (clientErr) {
          logger.warn('[fixy-ai] Failed to resolve client:', clientErr instanceof Error ? clientErr.message : clientErr)
        }
      }

      if (p.search) {
        const search = String(p.search).toLowerCase()
        const filtered = clients.filter(c =>
          c.name.toLowerCase().includes(search) || c.email.toLowerCase().includes(search) || (c.phone || '').includes(search)
        )
        if (filtered.length === 0) return { success: true, detail: `Aucun client trouve pour "${p.search}".`, data: [] }
        const lines = filtered.map(c => `${c.name} | ${c.phone || '-'} | ${c.email || '-'} | ${c.bookings_count} RDV | CA: ${c.total_ca}E`)
        return { success: true, detail: lines.join('\n'), data: filtered }
      }

      const lines = clients.map(c => `${c.name} | ${c.phone || '-'} | ${c.email || '-'} | ${c.bookings_count} RDV | CA: ${c.total_ca}E`)
      return { success: true, detail: `${clients.length} client(s) :\n${lines.join('\n')}`, data: clients }
    },
  },

  get_client_details: {
    description: 'Obtenir les details d\'un client (infos, historique RDV, CA total). Chercher par nom.',
    params: '{ client_name: string }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      if (!p.client_name) return { success: false, detail: 'Nom du client requis.' }
      const search = String(p.client_name).toLowerCase()

      const { data: bookings } = await supabaseAdmin
        .from('bookings')
        .select('client_id, booking_date, booking_time, status, notes, price_ttc, services(name)')
        .eq('artisan_id', artisanId)
        .not('client_id', 'is', null)
        .order('booking_date', { ascending: false })

      if (!bookings || bookings.length === 0) return { success: true, detail: 'Aucun client trouve.' }

      const clientIds = [...new Set(bookings.map(b => b.client_id).filter(Boolean))]
      let matchedClient: { id: string; name: string; email: string; phone: string; address: string } | null = null
      let matchedBookings: typeof bookings = []

      for (const cId of clientIds) {
        try {
          const { data: { user } } = await supabaseAdmin.auth.admin.getUserById(cId)
          if (!user) continue
          const meta = user.user_metadata || {}
          const name = meta.full_name || meta.name || user.email?.split('@')[0] || ''
          if (name.toLowerCase().includes(search) || (user.email || '').toLowerCase().includes(search)) {
            matchedClient = { id: cId, name, email: user.email || '', phone: meta.phone || '', address: meta.address || '' }
            matchedBookings = bookings.filter(b => b.client_id === cId)
            break
          }
        } catch (lookupErr) {
          logger.warn('[fixy-ai] Client lookup failed:', lookupErr instanceof Error ? lookupErr.message : lookupErr)
        }
      }

      if (!matchedClient) return { success: true, detail: `Aucun client "${p.client_name}" trouve.` }

      const totalCA = Math.round(matchedBookings.filter(b => b.status === 'completed').reduce((s, b) => s + (b.price_ttc || 0), 0) * 100) / 100
      const rdvLines = matchedBookings.slice(0, 10).map(b =>
        `  ${b.booking_date} ${(b.booking_time || '').substring(0, 5)} — ${(b.services as { name?: string } | null)?.name || 'Intervention'} — ${b.status} — ${b.price_ttc || 0}E`
      )

      const detail = [
        `Nom : ${matchedClient.name}`,
        `Email : ${matchedClient.email || '-'}`,
        `Tel : ${matchedClient.phone || '-'}`,
        `Adresse : ${matchedClient.address || '-'}`,
        `Total RDV : ${matchedBookings.length} | CA total : ${totalCA}E`,
        `\nDerniers RDV :`,
        ...rdvLines,
      ].join('\n')

      return { success: true, detail, data: { client: matchedClient, bookings: matchedBookings, total_ca: totalCA } }
    },
  },

  // ───────────── MESSAGES ─────────────

  list_booking_messages: {
    description: 'Lister les messages d\'un RDV (conversation client-artisan)',
    params: '{ booking_id: string }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      if (!p.booking_id) return { success: false, detail: 'booking_id requis.' }

      const { data: booking } = await supabaseAdmin
        .from('bookings').select('id, artisan_id')
        .eq('id', String(p.booking_id)).eq('artisan_id', artisanId).single()
      if (!booking) return { success: false, detail: 'RDV introuvable ou non autorise.' }

      const { data: messages } = await supabaseAdmin
        .from('booking_messages').select('id, booking_id, sender_id, sender_role, sender_name, content, type, created_at, read_at')
        .eq('booking_id', String(p.booking_id))
        .order('created_at', { ascending: true }).limit(50)

      if (!messages || messages.length === 0)
        return { success: true, detail: 'Aucun message pour ce RDV.', data: [] }

      const lines = messages.map(m =>
        `[${m.sender_role === 'artisan' ? 'Vous' : m.sender_name || 'Client'}] ${(m.content || '').substring(0, 150)}`
      )
      return { success: true, detail: `${messages.length} message(s) :\n${lines.join('\n')}`, data: messages }
    },
  },

  send_booking_message: {
    description: 'Envoyer un message dans la conversation d\'un RDV',
    params: '{ booking_id: string, content: string }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      if (!p.booking_id || !p.content) return { success: false, detail: 'booking_id et content requis.' }

      const { data: booking } = await supabaseAdmin
        .from('bookings').select('id, artisan_id')
        .eq('id', String(p.booking_id)).eq('artisan_id', artisanId).single()
      if (!booking) return { success: false, detail: 'RDV introuvable.' }

      const { data: artisan } = await supabaseAdmin
        .from('profiles_artisan').select('user_id, company_name').eq('id', artisanId).single()

      const { error } = await supabaseAdmin.from('booking_messages').insert({
        booking_id: String(p.booking_id),
        sender_id: artisan?.user_id || artisanId,
        sender_role: 'artisan',
        sender_name: artisan?.company_name || 'Artisan',
        content: String(p.content).trim().substring(0, 2000),
        type: 'text',
      })

      if (error) return { success: false, detail: `Erreur envoi : ${error.message}` }
      return { success: true, detail: `Message envoye : "${String(p.content).substring(0, 80)}..."` }
    },
  },

  // ───────────── DÉTAIL RDV ─────────────

  get_booking_detail: {
    description: 'Obtenir les details complets d\'un RDV (date, heure, service, client, adresse, statut, prix, messages)',
    params: '{ booking_id: string }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      if (!p.booking_id) return { success: false, detail: 'booking_id requis.' }

      const { data: booking } = await supabaseAdmin
        .from('bookings').select('id, artisan_id, client_id, service_id, booking_date, booking_time, duration_minutes, status, notes, address, price_ht, price_ttc, confirmed_at, created_at, services(name, price_ttc)')
        .eq('id', String(p.booking_id)).eq('artisan_id', artisanId).single()
      if (!booking) return { success: false, detail: 'RDV introuvable.' }

      const { count } = await supabaseAdmin
        .from('booking_messages').select('id', { count: 'exact', head: true })
        .eq('booking_id', String(p.booking_id))

      const clientName = coordonneesDeLaNote(booking.notes).nom || 'Client inconnu'

      const detail = [
        `Date : ${booking.booking_date} a ${(booking.booking_time || '').substring(0, 5)}`,
        `Client : ${clientName}`,
        `Service : ${(booking.services as unknown as { name: string; price_ttc: number } | null)?.name || 'Intervention'}`,
        `Adresse : ${booking.address || 'Non definie'}`,
        `Prix TTC : ${booking.price_ttc || 0}E`,
        `Statut : ${booking.status}`,
        `Messages : ${count || 0}`,
        booking.notes ? `Notes : ${booking.notes}` : '',
      ].filter(Boolean).join('\n')

      return { success: true, detail, data: { ...booking, client_name: clientName, messages_count: count || 0 } }
    },
  },

  // ───────────── COMPTABILITÉ ─────────────

  get_revenue_summary: {
    description: 'Obtenir le resume du chiffre d\'affaires (CA HT, TTC, TVA, nombre de RDV termines) pour une periode donnee',
    params: '{ period?: "month"|"quarter"|"year", year?: number, month?: number, quarter?: number }',
    requiresConfirmation: false,
    execute: async (p, artisanId, aujourdhui = cleDate(new Date())) => {
      const jour = dateDeCle(aujourdhui)
      const year = Number(p.year) || jour.getFullYear()
      const period = String(p.period || 'month')

      let query = supabaseAdmin
        .from('bookings')
        .select('booking_date, price_ht, price_ttc, status')
        .eq('artisan_id', artisanId)
        .eq('status', 'completed')

      if (period === 'month') {
        const month = p.month !== undefined ? Number(p.month) : jour.getMonth()
        const startDate = `${year}-${String(month + 1).padStart(2, '0')}-01`
        const endMonth = month === 11 ? 0 : month + 1
        const endYear = month === 11 ? year + 1 : year
        const endDate = `${endYear}-${String(endMonth + 1).padStart(2, '0')}-01`
        query = query.gte('booking_date', startDate).lt('booking_date', endDate)
      } else if (period === 'quarter') {
        const quarter = p.quarter !== undefined ? Number(p.quarter) : Math.floor(jour.getMonth() / 3)
        const startMonth = quarter * 3
        const endMonth = startMonth + 3
        const startDate = `${year}-${String(startMonth + 1).padStart(2, '0')}-01`
        const endDate = endMonth >= 12 ? `${year + 1}-01-01` : `${year}-${String(endMonth + 1).padStart(2, '0')}-01`
        query = query.gte('booking_date', startDate).lt('booking_date', endDate)
      } else {
        query = query.gte('booking_date', `${year}-01-01`).lt('booking_date', `${year + 1}-01-01`)
      }

      const { data } = await query
      if (!data || data.length === 0)
        return { success: true, detail: 'Aucun RDV termine pour cette periode.', data: { ca_ttc: 0, ca_ht: 0, tva: 0, count: 0 } }

      const { data: fiche, error: fetchErr } = await ficheTva(artisanId)
      if (fetchErr) return { success: false, detail: `Profil introuvable : ${fetchErr.message}` }
      const caTTC = data.reduce((s, b) => s + (b.price_ttc || 0), 0)
      const caHT = data.reduce((s, b) => s + montantHorsTaxe(b, fiche), 0)
      const tva = caTTC - caHT
      const summary = {
        ca_ttc: Math.round(caTTC * 100) / 100,
        ca_ht: Math.round(caHT * 100) / 100,
        tva: Math.round(tva * 100) / 100,
        count: data.length,
      }

      const periodLabel = period === 'month' ? 'ce mois' : period === 'quarter' ? 'ce trimestre' : `annee ${year}`
      const detail = [
        `CA TTC (${periodLabel}) : ${summary.ca_ttc.toFixed(2)}E`,
        `CA HT : ${summary.ca_ht.toFixed(2)}E`,
        `TVA collectee : ${summary.tva.toFixed(2)}E`,
        `${summary.count} intervention(s) terminee(s)`,
        `\nNote : les depenses sont stockees localement. Ouvrez la page Comptabilite pour les consulter.`,
      ].join('\n')

      return { success: true, detail, data: summary }
    },
  },

  get_quarterly_data: {
    description: 'Obtenir les donnees trimestrielles pour la declaration URSSAF (CA HT par trimestre, cotisations sociales)',
    params: '{ year?: number }',
    requiresConfirmation: false,
    execute: async (p, artisanId, aujourdhui = cleDate(new Date())) => {
      const year = Number(p.year) || dateDeCle(aujourdhui).getFullYear()

      const { data } = await supabaseAdmin
        .from('bookings')
        .select('booking_date, price_ht, price_ttc, status')
        .eq('artisan_id', artisanId)
        .eq('status', 'completed')
        .gte('booking_date', `${year}-01-01`)
        .lt('booking_date', `${year + 1}-01-01`)

      const { data: fiche, error: fetchErr } = await ficheTva(artisanId)
      if (fetchErr) return { success: false, detail: `Profil introuvable : ${fetchErr.message}` }
      const quarterData = [0, 1, 2, 3].map(q => {
        const qBookings = (data || []).filter(b => {
          const d = new Date(b.booking_date)
          return Math.floor(d.getMonth() / 3) === q
        })
        return qBookings.reduce((s, b) => s + montantHorsTaxe(b, fiche), 0)
      })

      const annualHT = quarterData.reduce((s, v) => s + v, 0)
      const tauxCotisation = 0.212
      const cotisations = annualHT * tauxCotisation
      const quarterLabels = ['T1 (Jan-Mars)', 'T2 (Avr-Juin)', 'T3 (Juil-Sept)', 'T4 (Oct-Dec)']

      const lines = quarterLabels.map((label, i) =>
        `${label} : ${quarterData[i].toFixed(2)}E HT => cotisation : ${(quarterData[i] * tauxCotisation).toFixed(2)}E`
      )

      const detail = [
        `Declaration URSSAF ${year}`,
        ...lines,
        `\nTotal annuel HT : ${annualHT.toFixed(2)}E`,
        `Cotisations sociales (21.2%) : ${cotisations.toFixed(2)}E`,
        annualHT < 77700 ? 'Sous le plafond micro-entreprise (77 700E)' : 'Au-dessus du plafond micro-entreprise !',
      ].join('\n')

      return { success: true, detail, data: { quarterData, annualHT, cotisations, year } }
    },
  },

  // ───────────── INFOS ENTREPRISE ─────────────

  get_company_info: {
    description: 'Obtenir les informations legales de l\'entreprise (SIRET, forme juridique, NAF, adresse)',
    params: '(aucun)',
    requiresConfirmation: false,
    execute: async (_p, artisanId) => {
      const { data: artisan } = await supabaseAdmin
        .from('profiles_artisan')
        .select('company_name, siret, siren, legal_form, naf_code, naf_label, company_address, company_city, company_postal_code, phone, email')
        .eq('id', artisanId).single()

      if (!artisan) return { success: false, detail: 'Profil artisan introuvable.' }
      if (!artisan.siret) return { success: true, detail: 'Aucun SIRET enregistre. Allez dans Parametres pour le renseigner.' }

      const detail = [
        `Entreprise : ${artisan.company_name || '-'}`,
        `SIRET : ${artisan.siret}`,
        artisan.siren ? `SIREN : ${artisan.siren}` : '',
        artisan.legal_form ? `Forme juridique : ${artisan.legal_form}` : '',
        artisan.naf_code ? `Code NAF : ${artisan.naf_code} — ${artisan.naf_label || ''}` : '',
        artisan.company_address ? `Adresse : ${artisan.company_address}` : '',
        artisan.company_city ? `Ville : ${artisan.company_postal_code || ''} ${artisan.company_city}` : '',
        artisan.phone ? `Tel : ${artisan.phone}` : '',
        artisan.email ? `Email : ${artisan.email}` : '',
      ].filter(Boolean).join('\n')

      return { success: true, detail, data: artisan }
    },
  },

  // ───────────── PARAMÈTRES AVANCÉS ─────────────

  update_settings: {
    description: 'Modifier les parametres avances (message de reponse auto, duree blocage auto)',
    params: '{ auto_reply_message?: string, auto_block_duration_minutes?: number }',
    requiresConfirmation: false,
    execute: async (p, artisanId) => {
      const updates: Record<string, unknown> = {}
      if (p.auto_reply_message !== undefined) updates.auto_reply_message = String(p.auto_reply_message)
      if (p.auto_block_duration_minutes !== undefined) updates.auto_block_duration_minutes = Number(p.auto_block_duration_minutes)
      if (Object.keys(updates).length === 0) return { success: false, detail: 'Aucun parametre a modifier.' }

      const { error } = await supabaseAdmin.from('profiles_artisan').update(updates).eq('id', artisanId)
      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      const fields = Object.keys(updates).join(', ')
      return { success: true, detail: `Parametres mis a jour : ${fields}` }
    },
  },

  // ───────────── NAVIGATION ─────────────

  navigate_to: {
    description: 'Naviguer vers une page du dashboard. Pages : home, calendar, motifs, horaires, messages, clients, devis, factures, comptabilite, stats, revenus, materiaux, settings, portfolio, wallet, rapports',
    params: '{ page: string }',
    requiresConfirmation: false,
    execute: async (p) => {
      const validPages = ['home', 'calendar', 'motifs', 'horaires', 'messages', 'clients', 'devis', 'factures', 'comptabilite', 'stats', 'revenus', 'materiaux', 'settings', 'portfolio', 'wallet', 'rapports', 'help']
      const page = String(p.page || 'home')
      if (!validPages.includes(page))
        return { success: false, detail: `Page "${page}" inconnue. Pages valides : ${validPages.join(', ')}` }
      return { success: true, detail: `Navigation vers ${page}`, data: { type: 'navigate', page } }
    },
  },

  // ───────────── ABSENCES / CONGÉS ─────────────

  create_absence: {
    description: 'Créer une absence / congé / indisponibilité sur l\'agenda (vacances, arrêt maladie, formation, etc.)',
    params: '{ start_date: "YYYY-MM-DD", end_date: "YYYY-MM-DD", reason?: "Vacances|Maladie|Formation|Personnel|Autre", label?: "texte libre" }',
    requiresConfirmation: false,
    execute: async (params, artisanId) => {
      const startDate = validateDate(params.start_date)
      const endDate = validateDate(params.end_date)
      if (!startDate) return { success: false, detail: 'start_date invalide (YYYY-MM-DD)' }
      if (!endDate) return { success: false, detail: 'end_date invalide (YYYY-MM-DD)' }
      if (endDate < startDate) return { success: false, detail: 'end_date doit être >= start_date' }

      const { data, error } = await supabaseAdmin
        .from('artisan_absences')
        .insert({
          artisan_id: artisanId,
          start_date: startDate,
          end_date: endDate,
          reason: String(params.reason || 'Autre'),
          label: String(params.label || ''),
          source: 'fixy',
        })
        .select()
        .single()

      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      const startFr = new Date(startDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
      const endFr = new Date(endDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
      return { success: true, detail: `Absence créée du ${startFr} au ${endFr}${params.reason ? ` (${params.reason})` : ''}`, data }
    },
  },

  list_absences: {
    description: 'Lister toutes les absences / congés de l\'artisan',
    params: '{}',
    requiresConfirmation: false,
    execute: async (_params, artisanId) => {
      const { data, error } = await supabaseAdmin
        .from('artisan_absences')
        .select('id, artisan_id, start_date, end_date, reason, label, source, created_at')
        .eq('artisan_id', artisanId)
        .order('start_date')

      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      if (!data || data.length === 0) return { success: true, detail: 'Aucune absence enregistrée', data: [] }

      const lines = data.map((a) => {
        const s = new Date(a.start_date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
        const e = new Date(a.end_date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
        return `- Du ${s} au ${e}${a.reason ? ` (${a.reason})` : ''}${a.label ? ` — ${a.label}` : ''}`
      }).join('\n')
      return { success: true, detail: `${data.length} absence(s) :\n${lines}`, data }
    },
  },

  delete_absence: {
    description: 'Supprimer une absence ⚠️ CONFIRMATION REQUISE',
    params: '{ absence_id: "uuid" }',
    requiresConfirmation: true,
    execute: async (params, artisanId) => {
      const absenceId = String(params.absence_id || '')
      if (!absenceId) return { success: false, detail: 'absence_id requis' }

      const { data, error } = await supabaseAdmin
        .from('artisan_absences')
        .delete()
        .eq('id', absenceId)
        .eq('artisan_id', artisanId)
        .select('id')

      if (error) return { success: false, detail: `Erreur : ${error.message}` }
      if (!data?.length) return { success: false, detail: 'Absence introuvable.' }
      return { success: true, detail: 'Absence supprimée' }
    },
  },

  // ───────────── CLIENT-SIDE ACTIONS ─────────────

  create_devis: {
    description: 'Ouvrir le formulaire de devis pré-rempli (action côté client)',
    params: '{ clientName, clientEmail, clientPhone, clientAddress, clientSiret, service, amount, description }',
    requiresConfirmation: false,
    execute: async (p) => {
      // Not executed server-side, returned as client_action
      return { success: true, detail: 'Ouverture du formulaire devis', data: { type: 'open_devis_form', ...p } }
    },
  },

  create_facture: {
    description: 'Ouvrir le formulaire de facture pré-rempli (action côté client)',
    params: '{ clientName, clientEmail, clientPhone, clientAddress, clientSiret, service, amount, description }',
    requiresConfirmation: false,
    execute: async (p) => {
      return { success: true, detail: 'Ouverture du formulaire facture', data: { type: 'open_facture_form', ...p } }
    },
  },

  create_rapport: {
    description: "Ouvrir le formulaire de rapport d'intervention pré-rempli (action côté client)",
    params: '{ clientName, clientAddress, interventionDate, motif, travaux, materiaux, observations, recommendations, status }',
    requiresConfirmation: false,
    execute: async (p) => {
      return { success: true, detail: "Ouverture du formulaire rapport", data: { type: 'open_rapport_form', ...p } }
    },
  },
}

// ── Build tool descriptions for system prompt ──────────────────────────────
export function buildToolDescriptions(): string {
  return Object.entries(TOOLS).map(([name, t]) =>
    `- **${name}** : ${t.description}${t.requiresConfirmation ? ' ⚠️ CONFIRMATION REQUISE' : ''}\n  Paramètres : ${t.params}`
  ).join('\n')
}
