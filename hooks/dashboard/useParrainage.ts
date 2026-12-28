// Parrainage : lecture des chiffres et des entreprises invitées, création du code, copie du lien et messages à envoyer.
// Partagé par l'écran actuel (tous les métiers) et par celui du design final (société BTP).

import { useCallback, useEffect, useState } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { safeOpen } from '@/lib/security/safe-url'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'

export interface ReferralStats {
  referral_code: string | null
  referral_link: string | null
  credit_mois_gratuits: number
  total_parrainages_reussis: number
  stats: { total: number; inscrits: number; enVerification: number; valides: number }
}

export interface HistoryItem {
  id: string
  filleul_name: string
  date_inscription: string | null
  date_recompense: string | null
  statut: { label: string; color: string; detail?: string }
  mois_offerts: number
}

/** Réponse du serveur : reçue, absente parce que ce compte n'a pas de fiche à lui (compte invité), ou en échec. */
export type LectureParrainage = 'lue' | 'sans fiche' | 'en panne'

const lectureDe = ({ ok, status }: Response): LectureParrainage => {
  if (ok) return 'lue'
  return status === 404 ? 'sans fiche' : 'en panne'
}

/** Messages prêts à envoyer : d'une entreprise à une autre, ou d'un professionnel à un collègue. */
function messagesDe(lien: string, isSociete: boolean, isPt: boolean): { whatsapp: string; sms: string } {
  if (isPt) {
    return isSociete ? {
      whatsapp: `Olá,\nUsamos o VITFIX Pro para gerir as nossas obras, orçamentos e faturas.\nCom este link, após a 1.ª mensalidade paga, o 2.º mês é oferecido:\n${lien}\n(Nós também ganhamos 1 mês assim que se subscrever 😊)`,
      sms: `Vitfix Pro: gestão de obras e orçamentos. Após a 1.ª mensalidade, o 2.º mês é oferecido: ${lien}`,
    } : {
      whatsapp: `Olá! Uso o VITFIX para os meus orçamentos, obras e faturas.\nCom este link, após pagares o 1.º mês, o 2.º é grátis:\n${lien}\n(Eu também ganho 1 mês se te subscreveres 😄)`,
      sms: `Junta-te ao VITFIX: após pagares o 1.º mês, o 2.º é grátis: ${lien}`,
    }
  }
  return isSociete ? {
    whatsapp: `Bonjour,\nNous utilisons VITFIX Pro pour gérer nos chantiers, devis et factures.\nAvec ce lien, après le 1er mois payé, le 2ᵉ mois est offert :\n${lien}\n(Nous recevons aussi 1 mois dès que vous vous abonnez 😊)`,
    sms: `Vitfix Pro — gestion chantiers & devis BTP. Après le 1er mois payé, le 2ᵉ est offert : ${lien}`,
  } : {
    whatsapp: `Salut ! J'utilise VITFIX pour mes devis, chantiers et factures.\nAvec ce lien, une fois ton 1er mois payé, ton 2ᵉ mois est offert :\n${lien}\n(Je gagne aussi 1 mois si tu t'abonnes 😄)`,
    sms: `Rejoins VITFIX : 1er mois payé, 2ᵉ mois offert ${lien}`,
  }
}

/** `isSociete` : le lien s'adresse à une autre entreprise, les messages vouvoient. */
export function useParrainage({ isSociete }: { isSociete: boolean }) {
  const isPt = useLocale() === 'pt'
  const [stats, setStats] = useState<ReferralStats | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [lectures, setLectures] = useState<{ stats: LectureParrainage; history: LectureParrainage }>({ stats: 'en panne', history: 'en panne' })
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  // Les routes du parrainage exigent le jeton de la session (getAuthUser ne lit que l'en-tête Authorization) : tous les
  // rôles l'envoient, l'artisan aussi depuis le 18/12/2026 (sans jeton, ses appels répondaient 401, aucun lien affiché).

  const fetchData = useCallback(async () => {
    const lues: typeof lectures = { stats: 'en panne', history: 'en panne' }
    try {
      const [statsRes, historyRes] = await Promise.all([
        fetchAuthentifie('/api/referral/stats'),
        fetchAuthentifie('/api/referral/history'),
      ])
      let statsData: ReferralStats | null = null
      if (statsRes.ok) {
        statsData = await statsRes.json()
        setStats(statsData)
      }
      lues.stats = lectureDe(statsRes)
      if (historyRes.ok) {
        const data = await historyRes.json()
        setHistory(data.history || [])
      }
      lues.history = lectureDe(historyRes)

      // Auto-generate referral code if none exists
      if (statsData && !statsData.referral_code) {
        try {
          const genRes = await fetchAuthentifie('/api/referral/generate-code', { method: 'POST' })
          if (genRes.ok) {
            // Re-fetch stats to get the new code & link
            const refreshRes = await fetchAuthentifie('/api/referral/stats')
            if (refreshRes.ok) setStats(await refreshRes.json())
          }
        } catch {
          console.error('[parrainage] auto-generate code failed')
        }
      }
    } catch (err) {
      console.error('[parrainage] fetch error:', err)
    } finally {
      // Ce qui a déjà été lu reste montré, même si une relecture échoue.
      setLectures((avant) => ({
        stats: avant.stats === 'lue' ? 'lue' : lues.stats,
        history: avant.history === 'lue' ? 'lue' : lues.history,
      }))
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const lien = stats?.referral_link
  const messages = lien ? messagesDe(lien, isSociete, isPt) : null

  const direCopie = () => {
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  /** Écran actuel : dit « Copié » dès le clic, sans attendre le navigateur. */
  const copyLink = () => {
    if (!lien) return
    void navigator.clipboard.writeText(lien)
    direCopie()
  }

  /** Ne dit « Copié » que si le navigateur a copié ; faux s'il refuse. */
  const copier = async (): Promise<boolean> => {
    if (!lien) return false
    try {
      await navigator.clipboard.writeText(lien)
    } catch (err) {
      console.warn('[parrainage] copie impossible :', err)
      return false
    }
    direCopie()
    return true
  }

  /** Vrai si WhatsApp s'ouvre dans un nouvel onglet, message prêt. */
  const shareWhatsApp = (): boolean => messages !== null
    && safeOpen(`https://wa.me/?text=${encodeURIComponent(messages.whatsapp)}`, { allowedOrigins: ['https://wa.me'] })

  const shareSMS = () => {
    if (messages) window.open(`sms:?body=${encodeURIComponent(messages.sms)}`, '_blank')
  }

  return { stats, history, lectures, loading, relire: fetchData, copied, copyLink, copier, messages, shareWhatsApp, shareSMS }
}
