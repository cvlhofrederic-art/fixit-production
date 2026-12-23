/**
 * Agendas BTP (29/11/2026) — règles pures, partagées par la route /api/btp/agenda, l'écran Agenda de la société, les
 * rappels et Fixy. Demande de Frédéric du 28/11/2026 : plusieurs agendas (le gérant en a plusieurs), des réunions et
 * des rendez-vous physiques ou téléphoniques qu'on distingue sur le même agenda, le début et la fin des chantiers, des
 * rappels, un chronogramme des fins de chantier, et Fixy qui répond à « quels sont mes rendez-vous aujourd'hui »
 * selon ce que c'est.
 *
 * Aucune lecture ni écriture ici : des types, des schémas de saisie et des calculs sur des dates « AAAA-MM-JJ »
 * lues en heure LOCALE (jamais toISOString, qui donne la veille à 0 h en France).
 */

import { z } from 'zod'
import { cleDate, dateDeCle, dateValide, joursEntre } from '@/lib/agenda/dates'
import { avancementSelonStatut, calendrierDeLaFiche, joursOuvresEntre, libelleJoursTravail, obraEnRetard } from '@/lib/btp/calendrier-obra'
import { jourSuivant } from '@/lib/btp/equipe-par-jour'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { coordonneesDeLaNote } from '@/lib/coordonnees-client'

export { cleDate, dateDeCle, dateValide, joursEntre }

export const TYPES_EVENEMENT = ['reunion', 'rdv_physique', 'rdv_telephone', 'autre'] as const
export type TypeEvenement = typeof TYPES_EVENEMENT[number]

export const STATUTS_EVENEMENT = ['prevu', 'fait', 'annule'] as const
export type StatutEvenement = typeof STATUTS_EVENEMENT[number]

export const LIMITES_AGENDA = {
  nom: 60, titre: 120, interlocuteur: 120, telephone: 40, adresse: 300, notes: 1000,
  rappelMax: 10080, agendas: 30, evenementsLus: 3000, joursLus: 400,
} as const

/** Couleurs proposées pour un agenda (contraste lisible sur fond clair, comme les pastilles du tableau de bord). */
export const COULEURS_AGENDA = ['#2563EB', '#16A34A', '#9333EA', '#EA580C', '#DB2777', '#0891B2', '#CA8A04', '#475569'] as const

/** Rappel proposé à la création, selon le type : un appel se prépare peu, un déplacement plus tôt. */
export const RAPPEL_PAR_DEFAUT: Record<TypeEvenement, number | null> = {
  rdv_telephone: 10,
  rdv_physique: 60,
  reunion: 30,
  autre: null,
}

/** Choix du menu « Rappel » (minutes avant le début ; null = aucun). */
export const OPTIONS_RAPPEL: readonly (number | null)[] = [null, 0, 5, 10, 15, 30, 60, 120, 1440]

/** Statuts de chantier dont la fin ne compte plus (chronogramme, rappels). */
export const STATUTS_CHANTIER_CLOS: ReadonlySet<string> = new Set(['Terminé', 'Annulé'])

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/

const texteFacultatif = (max: number) => z.string().trim().max(max).nullish().transform(v => v || null)

export const agendaSchema = z.object({
  nom: z.string().trim().min(1).max(LIMITES_AGENDA.nom),
  couleur: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  membreId: z.string().uuid().nullable().optional().transform(v => v ?? null),
})
export type AgendaSaisi = z.infer<typeof agendaSchema>

export const evenementSchema = z.object({
  /** Agenda de l'événement ; absent : le premier agenda de la société (créé s'il n'y en a aucun). */
  agendaId: z.string().uuid().nullable().optional().transform(v => v ?? null),
  type: z.enum(TYPES_EVENEMENT),
  titre: z.string().trim().min(1).max(LIMITES_AGENDA.titre),
  date: z.string().refine(dateValide, 'date invalide'),
  journeeEntiere: z.boolean().optional().transform(v => v === true),
  heureDebut: z.string().regex(HEURE).nullish().transform(v => v ?? null),
  heureFin: z.string().regex(HEURE).nullish().transform(v => v ?? null),
  interlocuteur: texteFacultatif(LIMITES_AGENDA.interlocuteur),
  telephone: texteFacultatif(LIMITES_AGENDA.telephone),
  adresse: texteFacultatif(LIMITES_AGENDA.adresse),
  chantierId: z.string().uuid().nullish().transform(v => v ?? null),
  notes: texteFacultatif(LIMITES_AGENDA.notes),
  rappelMinutes: z.number().int().min(0).max(LIMITES_AGENDA.rappelMax).nullish().transform(v => v ?? null),
  statut: z.enum(STATUTS_EVENEMENT).optional().transform(v => v ?? 'prevu'),
}).superRefine((e, ctx) => {
  if (e.journeeEntiere) return
  if (!e.heureDebut) ctx.addIssue({ code: 'custom', path: ['heureDebut'], message: 'heure de début requise' })
  else if (e.heureFin && e.heureFin <= e.heureDebut) ctx.addIssue({ code: 'custom', path: ['heureFin'], message: 'fin avant le début' })
})
export type EvenementSaisi = z.infer<typeof evenementSchema>

export interface AgendaEcran {
  id: string
  nom: string
  couleur: string
  membreId: string | null
  position: number
}

export interface EvenementEcran {
  id: string
  agendaId: string
  type: TypeEvenement
  titre: string
  date: string
  journeeEntiere: boolean
  heureDebut: string | null
  heureFin: string | null
  interlocuteur: string | null
  telephone: string | null
  adresse: string | null
  chantierId: string | null
  notes: string | null
  rappelMinutes: number | null
  statut: StatutEvenement
}

/** Début et fin d'un chantier, lus dans chantiers_btp (jamais recopiés dans l'agenda). */
export interface JalonChantier {
  chantierId: string
  titre: string
  client: string | null
  adresse: string | null
  dateDebut: string | null
  dateFin: string | null
  statut: string | null
  /**
   * Pays (fériés) et semaine de travail de l'obra (chantiers_btp.code_postal, jours_travail) : le retard et l'avancement
   * du chronogramme se comptent en jours de travail, comme dans Obras (30/11/2026).
   */
  codePostal?: string | null
  joursTravail?: unknown
}

/** Ce que GET /api/btp/agenda rend à l'écran. */
export interface ContexteAgenda {
  /** Faux tant que la migration 20261129 n'est pas appliquée : l'écran le dit et n'écrit rien. */
  disponible: boolean
  ecriture: boolean
  agendas: AgendaEcran[]
  evenements: EvenementEcran[]
  chantiers: JalonChantier[]
}

type Ligne = Record<string, unknown>
const texte = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null)
const heureCourte = (v: unknown): string | null => {
  const t = texte(v)
  return t && /^\d{2}:\d{2}/.test(t) ? t.slice(0, 5) : null
}

export function agendaPourEcran(l: Ligne): AgendaEcran | null {
  const id = texte(l.id)
  const nom = texte(l.nom)
  if (!id || !nom) return null
  const couleur = typeof l.couleur === 'string' && /^#[0-9A-Fa-f]{6}$/.test(l.couleur) ? l.couleur : COULEURS_AGENDA[0]
  return { id, nom, couleur, membreId: texte(l.membre_id), position: typeof l.position === 'number' ? l.position : 0 }
}

export function evenementPourEcran(l: Ligne): EvenementEcran | null {
  const id = texte(l.id)
  const agendaId = texte(l.agenda_id)
  const titre = texte(l.titre)
  const date = texte(l.date)?.slice(0, 10) ?? null
  if (!id || !agendaId || !titre || !date || !dateValide(date)) return null
  const type = (TYPES_EVENEMENT as readonly string[]).includes(String(l.type)) ? l.type as TypeEvenement : 'autre'
  const statut = (STATUTS_EVENEMENT as readonly string[]).includes(String(l.statut)) ? l.statut as StatutEvenement : 'prevu'
  return {
    id, agendaId, type, titre, date,
    journeeEntiere: l.journee_entiere === true,
    heureDebut: heureCourte(l.heure_debut),
    heureFin: heureCourte(l.heure_fin),
    interlocuteur: texte(l.interlocuteur),
    telephone: texte(l.telephone),
    adresse: texte(l.adresse),
    chantierId: texte(l.chantier_id),
    notes: texte(l.notes),
    rappelMinutes: typeof l.rappel_minutes === 'number' ? l.rappel_minutes : null,
    statut,
  }
}

/** Colonnes écrites en base pour un événement saisi (owner_id, agenda_id et cree_par ajoutés par la route). */
export function colonnesEvenement(e: EvenementSaisi): Ligne {
  return {
    type: e.type,
    titre: e.titre,
    date: e.date,
    journee_entiere: e.journeeEntiere,
    heure_debut: e.journeeEntiere ? null : e.heureDebut,
    heure_fin: e.journeeEntiere ? null : e.heureFin,
    interlocuteur: e.interlocuteur,
    // Le téléphone est gardé pour tous les types (numéro du contact) ; l'adresse n'a pas de sens pour un appel.
    telephone: e.telephone,
    adresse: e.type === 'rdv_telephone' ? null : e.adresse,
    chantier_id: e.chantierId,
    notes: e.notes,
    rappel_minutes: e.rappelMinutes,
    statut: e.statut,
  }
}

export function jalonPourEcran(l: Ligne, avecClient: boolean): JalonChantier | null {
  const chantierId = texte(l.id)
  if (!chantierId) return null
  const jour = (v: unknown) => {
    const t = texte(v)?.slice(0, 10) ?? null
    return t && dateValide(t) ? t : null
  }
  const dateDebut = jour(l.date_debut)
  const dateFin = jour(l.date_fin)
  if (!dateDebut && !dateFin) return null
  const adresse = [texte(l.adresse), texte(l.ville)].filter(Boolean).join(', ') || null
  return {
    chantierId,
    titre: texte(l.titre) ?? '—',
    client: avecClient ? texte(l.client) : null,
    adresse,
    dateDebut,
    dateFin,
    statut: texte(l.statut),
    codePostal: texte(l.code_postal),
    joursTravail: l.jours_travail ?? undefined,
  }
}

// ── Dates locales ────────────────────────────────────────────────────────────

/** Instant du début d'un événement, en heure locale ; journée entière : 8 h. */
export function debutEvenement(e: Pick<EvenementEcran, 'date' | 'heureDebut' | 'journeeEntiere'>): Date {
  const [a, m, j] = e.date.split('-').map(Number)
  const [h, min] = (e.journeeEntiere || !e.heureDebut ? '08:00' : e.heureDebut).split(':').map(Number)
  return new Date(a, m - 1, j, h, min, 0, 0)
}

/** Instant du rappel d'un événement prévu ; null sans rappel ou s'il est annulé ou fait. */
export function instantRappel(e: EvenementEcran): Date | null {
  if (e.rappelMinutes === null || e.statut !== 'prevu') return null
  return new Date(debutEvenement(e).getTime() - e.rappelMinutes * 60_000)
}

// ── Libellés ─────────────────────────────────────────────────────────────────

const LIBELLES_TYPE: Record<TypeEvenement, { fr: string; pt: string; icone: string }> = {
  reunion: { fr: 'Réunion', pt: 'Reunião', icone: '👥' },
  rdv_physique: { fr: 'Rendez-vous sur place', pt: 'Reunião presencial', icone: '📍' },
  rdv_telephone: { fr: 'Rendez-vous téléphonique', pt: 'Chamada telefónica', icone: '📞' },
  autre: { fr: 'Autre', pt: 'Outro', icone: '🗓️' },
}

export const libelleType = (type: TypeEvenement, isPt: boolean) => LIBELLES_TYPE[type][isPt ? 'pt' : 'fr']
export const iconeType = (type: TypeEvenement) => LIBELLES_TYPE[type].icone

export function libelleRappel(minutes: number | null, isPt: boolean): string {
  if (minutes === null) return isPt ? 'Sem lembrete' : 'Aucun rappel'
  if (minutes === 0) return isPt ? 'À hora' : 'À l’heure'
  if (minutes < 60) return isPt ? `${minutes} min antes` : `${minutes} min avant`
  if (minutes === 1440) return isPt ? 'Na véspera' : 'La veille'
  if (minutes % 60 === 0) return isPt ? `${minutes / 60} h antes` : `${minutes / 60} h avant`
  return isPt ? `${minutes} min antes` : `${minutes} min avant`
}

// ── Ce qui figure dans une journée ──────────────────────────────────────────

/** Réservation client (table bookings) telle que l'agenda la lit. */
export interface ReservationAgenda {
  id: string
  booking_date?: string | null
  booking_time?: string | null
  duration_minutes?: number | null
  status?: string | null
  address?: string | null
  notes?: string | null
  price_ttc?: number | null
  services?: { name?: string | null } | null
}

export type ElementAgenda =
  | { genre: 'evenement'; cle: string; heure: string | null; evenement: EvenementEcran; agenda: AgendaEcran | null }
  | { genre: 'reservation'; cle: string; heure: string | null; reservation: ReservationAgenda }
  | { genre: 'debut_chantier' | 'fin_chantier'; cle: string; heure: null; jalon: JalonChantier }

/** Nom du client d'une réservation (porté par ses notes : « Client: … | Tél: … »). */
export function clientDeReservation(r: Pick<ReservationAgenda, 'notes'>): string | null {
  return coordonneesDeLaNote(r.notes).nom || null
}

export function telephoneDeReservation(r: Pick<ReservationAgenda, 'notes'>): string | null {
  return r.notes?.match(/T[ée]l(?:[ée]phone)?:\s*([^|\n]+)/i)?.[1]?.trim() || null
}

export interface SourcesJournee {
  evenements: readonly EvenementEcran[]
  agendas: readonly AgendaEcran[]
  /** Agendas masqués à l'écran (leurs événements ne figurent pas) ; vide = tous affichés. */
  agendasMasques?: ReadonlySet<string>
  reservations?: readonly ReservationAgenda[]
  chantiers?: readonly JalonChantier[]
  /** Faux : les débuts et fins de chantier ne figurent pas (calque « Chantiers » décoché). */
  avecChantiers?: boolean
  /** Faux : les réservations clients ne figurent pas. */
  avecReservations?: boolean
  /** Vrai : garde les événements annulés (l'écran les montre barrés ; Fixy et les rappels les écartent). */
  avecAnnules?: boolean
}

/**
 * Ce qui figure le jour donné, dans l'ordre de la journée : d'abord ce qui n'a pas d'heure (journée entière, début et
 * fin de chantier), puis par heure de début.
 */
export function elementsDuJour(date: string, s: SourcesJournee): ElementAgenda[] {
  const parId = new Map(s.agendas.map(a => [a.id, a]))
  const elements: ElementAgenda[] = []
  for (const e of s.evenements) {
    if (e.date !== date) continue
    if (s.agendasMasques?.has(e.agendaId)) continue
    if (e.statut === 'annule' && !s.avecAnnules) continue
    elements.push({ genre: 'evenement', cle: `e:${e.id}`, heure: e.journeeEntiere ? null : e.heureDebut, evenement: e, agenda: parId.get(e.agendaId) ?? null })
  }
  if (s.avecReservations !== false) {
    for (const r of s.reservations ?? []) {
      if (r.booking_date !== date || r.status === 'cancelled') continue
      elements.push({ genre: 'reservation', cle: `r:${r.id}`, heure: heureCourte(r.booking_time), reservation: r })
    }
  }
  if (s.avecChantiers !== false) {
    for (const c of s.chantiers ?? []) {
      if (c.statut === 'Annulé') continue
      if (c.dateDebut === date) elements.push({ genre: 'debut_chantier', cle: `d:${c.chantierId}`, heure: null, jalon: c })
      if (c.dateFin === date) elements.push({ genre: 'fin_chantier', cle: `f:${c.chantierId}`, heure: null, jalon: c })
    }
  }
  return elements.sort((x, y) => {
    if (x.heure === y.heure) return 0
    if (x.heure === null) return -1
    if (y.heure === null) return 1
    return x.heure < y.heure ? -1 : 1
  })
}

/** Heure pleine (« 09:00 ») où ranger un élément dans la grille horaire ; null s'il n'a pas d'heure. */
export const heurePleine = (heure: string | null): string | null => (heure ? `${heure.slice(0, 2)}:00` : null)

/** Personne ou chose concernée, en quelques mots, pour la case du mois et la bulle. */
export function interlocuteurElement(el: ElementAgenda, isPt: boolean): string {
  switch (el.genre) {
    case 'evenement': return el.evenement.interlocuteur || el.evenement.titre
    case 'reservation': return clientDeReservation(el.reservation) || (isPt ? 'Cliente' : 'Client')
    default: return el.jalon.titre
  }
}

// ── Ce que Fixy lit ─────────────────────────────────────────────────────────

/**
 * Une ligne par élément du jour, qui dit ce que c'est : réunion, rendez-vous sur place (avec l'adresse), rendez-vous
 * téléphonique (avec le numéro), réservation d'un client, début ou fin de chantier. Fixy reprend ces lignes telles
 * quelles : il ne devine ni le type ni l'heure.
 */
/**
 * Champ saisi par une personne (employé, client) remis sur une seule ligne et coupé, avant d'entrer dans un prompt ou
 * une notification : un retour à la ligne ne doit pas pouvoir y faire passer de fausses « règles » (relecture du
 * 29/11/2026), et un texte long ne doit pas noyer le reste.
 */
export function surUneLigne(valeur: string | null | undefined, max = 80): string {
  // Espaces (retours \u00e0 la ligne, U+2028/2029 compris) et caract\u00e8res de contr\u00f4le (\p{Cc}) : une espace.
  const t = (valeur ?? '').replace(/[\s\p{Cc}]+/gu, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

export function lignesDuJour(elements: readonly ElementAgenda[], isPt: boolean): string[] {
  const c = surUneLigne
  return elements.map(el => {
    const heure = el.heure ?? (isPt ? 'dia todo' : 'journée')
    switch (el.genre) {
      case 'evenement': {
        const e = el.evenement
        const fin = e.heureFin && !e.journeeEntiere ? `–${e.heureFin}` : ''
        const morceaux = [`${heure}${fin}`, `${libelleType(e.type, isPt)} : ${c(e.titre)}`]
        if (e.interlocuteur) morceaux.push(isPt ? `com ${c(e.interlocuteur, 60)}` : `avec ${c(e.interlocuteur, 60)}`)
        if (e.type === 'rdv_telephone' && e.telephone) morceaux.push(isPt ? `ligar para ${c(e.telephone, 30)}` : `appeler le ${c(e.telephone, 30)}`)
        if (e.type !== 'rdv_telephone' && e.adresse) morceaux.push(isPt ? `em ${c(e.adresse)}` : `à ${c(e.adresse)}`)
        if (el.agenda) morceaux.push(`agenda « ${c(el.agenda.nom, 60)} »`)
        if (e.statut === 'fait') morceaux.push(isPt ? 'já feito' : 'déjà fait')
        return `- ${morceaux.join(' · ')}`
      }
      case 'reservation': {
        const r = el.reservation
        const client = clientDeReservation(r)
        const morceaux = [heure, `${isPt ? 'Marcação de cliente' : 'Réservation client'} : ${c(r.services?.name, 60) || (isPt ? 'intervenção' : 'intervention')}`]
        // L'adresse d'une réservation, texte libre saisi par le client, n'entre pas dans le prompt (relecture du
        // 29/11/2026) : la fiche de la réservation la montre.
        if (client) morceaux.push(c(client, 40))
        if (r.status === 'pending') morceaux.push(isPt ? 'por confirmar' : 'à confirmer')
        return `- ${morceaux.join(' · ')}`
      }
      case 'debut_chantier':
      case 'fin_chantier': {
        const quoi = el.genre === 'debut_chantier' ? (isPt ? 'Início da obra' : 'Début du chantier') : (isPt ? 'Fim da obra' : 'Fin du chantier')
        const j = el.jalon
        const morceaux = [heure, `${quoi} : ${c(j.titre)}`]
        if (j.client) morceaux.push(c(j.client, 60))
        if (j.adresse) morceaux.push(isPt ? `em ${c(j.adresse)}` : `à ${c(j.adresse)}`)
        return `- ${morceaux.join(' · ')}`
      }
    }
  })
}

// ── Chronogramme des fins de chantier ───────────────────────────────────────

export interface LigneChronogramme {
  jalon: JalonChantier
  /** Jours de calendrier avant la fin prévue (négatif : dépassée) : « Termina amanhã », « Faltam 5 dias », tri. */
  joursRestants: number
  /** En retard : au moins un jour de travail perdu après la fin (obraEnRetard, la règle d'Obras, du Gantt et de l'accueil). */
  enRetard: boolean
  /** Jours de travail perdus depuis la fin prévue, aujourd'hui compris (0 tant qu'aucun n'est perdu). */
  joursRetard: number
  /**
   * Avancement de 0 à 1, en jours de travail écoulés (avancementSelonStatut : 0 pour une obra en attente) ; null sans
   * date de début.
   */
  avancement: number | null
}

/**
 * Chantiers en attente ou en cours qui ont une fin prévue, de la fin la plus proche (ou la plus dépassée) à la plus
 * lointaine. Les chantiers terminés ou annulés n'y figurent pas.
 */
export function chronogrammeFins(
  chantiers: readonly JalonChantier[], aujourdhui: string, paysParDefaut: PaysObra | null = null,
): LigneChronogramme[] {
  return chantiers
    .filter((c): c is JalonChantier & { dateFin: string } => !!c.dateFin && !STATUTS_CHANTIER_CLOS.has(c.statut ?? ''))
    .map(c => {
      // Calendrier de l'obra (pays de son code postal, sinon de la langue de l'écran ; semaine de travail) : 30/11/2026.
      const ouvre = calendrierDeLaFiche(c, paysParDefaut)
      const joursRestants = joursEntre(aujourdhui, c.dateFin)
      const enRetard = obraEnRetard(c.dateFin, aujourdhui, ouvre)
      const joursRetard = enRetard ? joursOuvresEntre(jourSuivant(c.dateFin), aujourdhui, ouvre) : 0
      const avancement = c.dateDebut ? avancementSelonStatut(c.statut, c.dateDebut, c.dateFin, aujourdhui, ouvre) / 100 : null
      return { jalon: c, joursRestants, enRetard, joursRetard, avancement }
    })
    .sort((a, b) => a.joursRestants - b.joursRestants)
}

/**
 * Échéance d'une obra : avant la fin, en jours de calendrier (« Termina amanhã », « Faltam 5 dias ») ; après, avec
 * `retard` (ligne du chronogramme), en jours de travail perdus (« Atrasada 2 dias úteis »), ou « Data de fim
 * ultrapassada » tant qu'aucun n'est perdu (week-end chômé après une fin le vendredi). Sans `retard` : jours de
 * calendrier, comme avant le 30/11/2026.
 */
export function libelleEcheance(joursRestants: number, isPt: boolean, retard?: { jours: number; parDefaut: boolean }): string {
  if (joursRestants === 0) return isPt ? 'Termina hoje' : 'Se termine aujourd’hui'
  if (joursRestants === 1) return isPt ? 'Termina amanhã' : 'Se termine demain'
  if (joursRestants > 1) return isPt ? `Faltam ${joursRestants} dias` : `Encore ${joursRestants} jours`
  if (retard) {
    if (retard.jours <= 0) return isPt ? 'Data de fim ultrapassada' : 'Date de fin passée'
    const duree = libelleJoursTravail(retard.jours, retard.parDefaut, isPt)
    return isPt ? `Atrasada ${duree}` : `En retard de ${duree}`
  }
  const n = -joursRestants
  return isPt ? `Atrasada ${n} dia${n > 1 ? 's' : ''}` : `En retard de ${n} jour${n > 1 ? 's' : ''}`
}

// ── Périodes affichées ──────────────────────────────────────────────────────

export type VueAgenda = 'day' | 'week' | 'month'

const plusJours = (cle: string, n: number) => {
  const d = dateDeCle(cle)
  d.setDate(d.getDate() + n)
  return cleDate(d)
}

/** Lundi de la semaine de cette date. */
export function lundiDe(cle: string): string {
  const jour = dateDeCle(cle).getDay()
  return plusJours(cle, jour === 0 ? -6 : 1 - jour)
}

/** Les sept jours (lundi → dimanche) de la semaine de cette date. */
export const joursDeLaSemaine = (cle: string): string[] => Array.from({ length: 7 }, (_, i) => plusJours(lundiDe(cle), i))

/** Les 42 cases (six semaines, du lundi) de la grille du mois de cette date. */
export function grilleDuMois(cle: string): string[] {
  const premier = `${cle.slice(0, 7)}-01`
  const debut = lundiDe(premier)
  return Array.from({ length: 42 }, (_, i) => plusJours(debut, i))
}

/** Période suivante (sens 1) ou précédente (sens -1). */
export function decalerPeriode(vue: VueAgenda, cle: string, sens: 1 | -1): string {
  if (vue === 'day') return plusJours(cle, sens)
  if (vue === 'week') return plusJours(cle, 7 * sens)
  const d = dateDeCle(`${cle.slice(0, 7)}-01`)
  d.setMonth(d.getMonth() + sens)
  return cleDate(d)
}

/** Premier et dernier jour affichés. */
export function plageAffichee(vue: VueAgenda, cle: string): { du: string; au: string } {
  if (vue === 'day') return { du: cle, au: cle }
  if (vue === 'week') { const j = joursDeLaSemaine(cle); return { du: j[0], au: j[6] } }
  const g = grilleDuMois(cle)
  return { du: g[0], au: g[41] }
}

/**
 * Heures pleines de la grille : celles des horaires d'ouverture, étendues pour qu'aucun élément ne tombe hors de la
 * grille (un rendez-vous à 7 h 30 quand la grille commence à 8 h).
 */
export function heuresDeLaGrille(base: readonly string[], heures: readonly (string | null)[]): string[] {
  const nombres = [...base, ...heures.filter((h): h is string => !!h)].map(h => Number(h.slice(0, 2))).filter(n => Number.isInteger(n) && n >= 0 && n <= 23)
  if (nombres.length === 0) return Array.from({ length: 10 }, (_, i) => `${String(8 + i).padStart(2, '0')}:00`)
  const min = Math.min(...nombres)
  const max = Math.max(...nombres)
  return Array.from({ length: max - min + 1 }, (_, i) => `${String(min + i).padStart(2, '0')}:00`)
}

/** Ajoute n jours à une date « AAAA-MM-JJ ». */
export const ajouterJours = plusJours
