'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { lireDateLocale } from '@/lib/agenda/dates'
import type { Country } from '@/lib/config/companyTypes'
import { motifDeLaReponse } from '@/lib/documents/messages-refus'
import { montantHorsTaxe } from '@/lib/prix-client'
import { supabase } from '@/lib/supabase'
import type { Artisan, Booking, Service } from '@/lib/types'
import { montantDe, type Expense } from './useComptabilite'

interface EntreeContexteFinancier {
  bookings: Booking[]
  artisan: Artisan
  services: Service[]
  expenses: Expense[]
  annualHT: number
  annualCA: number
  totalExpenses: number
  quarterData: number[]
  currentMonth: number
  currentYear: number
  orgRole?: string
  /** Pays dont Léa applique les règles : celui de la société, ou de la langue de l'écran pour l'artisan. */
  paysFiscal: Country
  locale: string
}

interface StoredTeamMember { id: string; nom: string; prenom?: string; typeContrat?: string; salaireBrutMensuel?: number; coutHoraireTTC?: number; heuresMois?: number }

/** Paie de l'équipe gardée par ce navigateur, s'il en a une. */
function lireLaPaie(idFiche: string | undefined): StoredTeamMember[] {
  if (globalThis.window === undefined) return []
  try {
    return JSON.parse(localStorage.getItem(`fixit_team_payroll_${idFiche}`) || '[]')
  } catch (erreur) {
    console.warn('[compta] paie de l’équipe illisible dans ce navigateur :', erreur)
    return []
  }
}

/** Total des dépenses de chaque catégorie. */
export function totauxParCategorie(expenses: readonly Expense[]): Record<string, number> {
  const totaux: Record<string, number> = {}
  for (const depense of expenses) {
    const categorie = depense.category ?? 'autre'
    totaux[categorie] = (totaux[categorie] || 0) + montantDe(depense)
  }
  return totaux
}

/** Ce que l'écran partagé avec l'artisan donne à lire à Léa : les interventions de l'Agenda et les dépenses saisies. */
export function useContexteFinancier({
  bookings, artisan, services, expenses, annualHT, annualCA, totalExpenses, quarterData, currentMonth, currentYear, orgRole, paysFiscal, locale,
}: EntreeContexteFinancier) {
  // ── Enrichir chaque booking avec clientName et serviceName déjà résolus, et sa part hors taxe
  const allBookingsEnriched = useMemo(() => bookings.map((b) => ({
    ...b,
    price_ht: montantHorsTaxe(b, artisan),
    clientName: b.notes?.match(/Client:\s*([^|.\n]+)/)?.[1]?.trim() || 'Client',
    serviceName: b.services?.name || services.find((s) => s.id === b.service_id)?.name || 'Intervention',
  })), [bookings, services, artisan])
  const teamPayroll = lireLaPaie(artisan?.id)
  return {
    // ── PAYS & FORME JURIDIQUE (verrou fiscalité — ne jamais mélanger FR/PT) ──
    country: paysFiscal,
    locale,
    legalForm: (artisan as { legal_form?: string })?.legal_form || undefined,

    // Statut juridique (micro-entrepreneur ou entreprise)
    orgRole: orgRole || 'artisan',

    // Agrégats (référence rapide)
    annualCA,
    annualCAHT: annualHT,
    completedCount: bookings.filter((b) => b.status === 'completed' && b.booking_date && lireDateLocale(b.booking_date).getFullYear() === currentYear).length,
    tvaCollectee: annualCA - annualHT,
    avgMonthlyCA: annualCA / (currentMonth + 1),
    totalExpenses,
    expenseCategories: totauxParCategorie(expenses),
    quarterData,

    // ── DONNÉES BRUTES COMPLÈTES (pour calculs sur période) ──
    allBookings: allBookingsEnriched,
    allExpenses: expenses,

    // ── ÉQUIPES & PAIE (frais par ouvrier) ──
    teamPayroll,
    masseSalariale: teamPayroll.reduce((s, m) => s + (m.salaireBrutMensuel || 0) * 12, 0),
  }
}

export interface MessageDeLea {
  role: 'user' | 'assistant'
  content: string
}

const TEXTES = {
  fr: {
    sansSession: '🔒 Session expirée. Veuillez vous reconnecter.',
    sessionFinie: '🔒 Session expirée. Reconnectez-vous.',
    tropDeDemandes: '⏳ Trop de requêtes. Patientez un instant.',
    serveur: (code: number) => `❌ Erreur serveur (${code})`,
    sansReponse: "Je n'ai pas pu générer une réponse. Veuillez réessayer.",
    horsLigne: '❌ Erreur de connexion. Vérifiez votre connexion internet et réessayez.',
  },
  pt: {
    sansSession: '🔒 Sessão expirada. Por favor, reconecte-se.',
    sessionFinie: '🔒 Sessão expirada. Reconecte-se.',
    tropDeDemandes: '⏳ Demasiados pedidos. Aguarde um momento.',
    serveur: (code: number) => `❌ Erro do servidor (${code})`,
    sansReponse: 'Não foi possível gerar uma resposta. Tente novamente.',
    horsLigne: '❌ Erro de ligação. Verifique a sua ligação à internet e tente novamente.',
  },
} as const

/**
 * Pourquoi la route refuse. Refus de rôle (403) et société non résolue (409) : elle rend un code stable et un texte
 * français, faute de connaître la langue ; `motifDeLaReponse` le dit dans celle de l'écran.
 */
async function refusEnMots(res: Response, isPt: boolean): Promise<string> {
  const mots = TEXTES[isPt ? 'pt' : 'fr']
  const ditParLeServeur = await motifDeLaReponse(res, isPt)
  if (ditParLeServeur) return ditParLeServeur
  if (res.status === 401) return mots.sessionFinie
  return res.status === 429 ? mots.tropDeDemandes : mots.serveur(res.status)
}

interface EntreeAgentComptable {
  /** Chiffres joints à chaque question. */
  financialContext: object
  locale: string
  /** Appelé peu après chaque réponse : rend le focus au champ. */
  apresReponse?: () => void
}

/** Conversation avec Léa, l'agent comptable (`/api/comptable-ai`) : la même route pour l'artisan et pour la société. */
export function useAgentComptable({ financialContext, locale, apresReponse }: EntreeAgentComptable) {
  const isPt = locale === 'pt'
  const [messages, setMessages] = useState<MessageDeLea[]>([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [chatStarted, setChatStarted] = useState(false)
  const conversation = useRef(0)
  // `isLoading` n'est à jour qu'au rendu suivant : deux clics de suite posaient deux fois la même question.
  const enRoute = useRef(false)

  /** Réponse de Léa, ou ce qui l'a empêchée ; `refus` : rien n'est venu d'elle. */
  const demander = async (texte: string): Promise<{ content: string; refus?: true }> => {
    const mots = TEXTES[isPt ? 'pt' : 'fr']
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) return { content: mots.sansSession, refus: true }
      const res = await fetch('/api/comptable-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          message: texte,
          financialContext,
          conversationHistory: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          locale,
        }),
      })
      if (!res.ok) return { content: await refusEnMots(res, isPt), refus: true }
      const data = await res.json()
      return { content: data.response || mots.sansReponse }
    } catch (erreur) {
      console.warn('[compta] question à Léa en échec :', erreur)
      return { content: mots.horsLigne }
    }
  }

  const sendMessage = async (text: string) => {
    if (!text.trim() || enRoute.current) return
    enRoute.current = true
    const enCours = conversation.current
    setChatStarted(true)
    setMessages((prev) => [...prev, { role: 'user', content: text.trim() }])
    setInputValue('')
    setIsLoading(true)
    const { content, refus } = await demander(text.trim())
    // Une nouvelle conversation a commencé entre-temps : la réponse de l'ancienne n'y a pas sa place.
    if (conversation.current !== enCours) return
    enRoute.current = false
    setMessages((prev) => [...prev, { role: 'assistant', content }])
    setIsLoading(false)
    if (!refus) setTimeout(() => apresReponse?.(), 100)
  }

  const viderLaConversation = () => {
    setMessages([])
    setChatStarted(false)
  }
  /** Repart de zéro, même pendant une réponse. */
  const nouvelleConversation = () => {
    conversation.current += 1
    enRoute.current = false
    setIsLoading(false)
    viderLaConversation()
  }

  return { messages, inputValue, setInputValue, isLoading, chatStarted, sendMessage, viderLaConversation, nouvelleConversation }
}

/** Les questions fréquentes, hors de la conversation, posent la leur par l'événement `lea-ask`. */
export function useQuestionsExternes(sendMessage: (text: string) => Promise<void>): void {
  const derniere = useRef(sendMessage)
  useEffect(() => { derniere.current = sendMessage })
  useEffect(() => {
    const handler = (e: Event) => {
      const { detail } = e as CustomEvent
      if (typeof detail === 'string') void derniere.current(detail)
    }
    window.addEventListener('lea-ask', handler)
    return () => window.removeEventListener('lea-ask', handler)
  }, [])
}
