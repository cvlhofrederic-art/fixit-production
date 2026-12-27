'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import type { CandidatureRecue, OffrePubliee, SaisieDeLOffre } from '@/lib/marches/recrutement'
import type { EtatLecture } from '@/lib/marches/types'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

/** Réponse d'une société à un candidat. */
export type DecisionRecrutement = 'accepted' | 'rejected'
/** Lecture qui n'a pas abouti : ce compte n'y a pas droit, ou le serveur n'a pas répondu. */
export type LectureRatee = Extract<EtatLecture, 'refus' | 'echec'>

interface EntreeRecrutement {
  artisan: Artisan
  isPt: boolean
  /**
   * Les annonces ne se lisent pas. Stable d'un rendu à l'autre. Absent (écran final) : `lecture` le dit, et une relecture
   * ratée garde les annonces déjà lues.
   */
  surEchec?: () => void
}

const texteDuRefus = async (reponse: Response): Promise<string> => {
  const { error } = await reponse.json() as { error?: string }
  return error ?? ''
}

/** Annonces de sous-traitance de la société, leurs candidatures, la réponse à un candidat et la publication. */
export function useRecrutement({ artisan, isPt, surEchec }: EntreeRecrutement) {
  const ficheId = artisan?.id
  const [offers, setOffers] = useState<OffrePubliee[]>([])
  const [loading, setLoading] = useState(true)
  const [lecture, setLecture] = useState<EtatLecture>('en-cours')

  // Écran final : une réponse en retard n'efface pas la dernière.
  const demande = useRef(0)

  /** Relit les annonces ; faux si le serveur ne les rend pas. */
  const loadOffers = useCallback(async (): Promise<boolean> => {
    if (!ficheId) return false
    demande.current += 1
    const rang = demande.current
    setLoading(true)
    try {
      // Route réservée au compte lui-même (ses offres, tous statuts confondus) : jeton requis.
      const res = await fetchAuthentifie(`/api/marches/sous-traitance?btp_company_id=${ficheId}`)
      if (!res.ok) throw new Error(`Annonces non lues (${res.status})`)
      const data = await res.json()
      if (surEchec || rang === demande.current) {
        setOffers(data.offers || [])
        setLecture('ok')
      }
      return true
    } catch (raison) {
      console.warn('[recrutement] annonces non lues :', raison)
      setLecture((avant) => (avant === 'ok' && !surEchec ? avant : 'echec'))
      if (surEchec) {
        setOffers([])
        surEchec()
      }
      return false
    } finally {
      setLoading(false)
    }
  }, [ficheId, surEchec])

  useEffect(() => { void loadOffers() }, [loadOffers])

  /** Un candidat est accepté : l'annonce est attribuée, même si la relecture qui suit échoue. */
  const attribuer = useCallback((offreId: string) => {
    setOffers((avant) => avant.map((offre) => (offre?.id === offreId ? { ...offre, status: 'awarded' } : offre)))
  }, [])

  /** Candidatures d'une annonce, ou pourquoi elles ne se lisent pas. */
  const lireCandidatures = useCallback(async (offreId: string): Promise<CandidatureRecue[] | LectureRatee> => {
    try {
      const res = await fetchAuthentifie(`/api/marches/sous-traitance?btp_company_id=${ficheId}&offer_id=${offreId}`)
      if (!res.ok) return res.status === 403 ? 'refus' : 'echec'
      const data = await res.json()
      return data.candidatures || []
    } catch (raison) {
      console.warn('[recrutement] candidatures non lues :', raison)
      return 'echec'
    }
  }, [ficheId])

  /** Accepte ou refuse un candidat ; `null` une fois enregistré, sinon la phrase du refus. */
  const repondre = useCallback(async (offreId: string, candidatureId: string, status: DecisionRecrutement): Promise<string | null> => {
    try {
      const res = await fetchAuthentifie(`/api/marches/${offreId}/candidature/${candidatureId}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      return res.ok ? null : await texteDuRefus(res)
    } catch (raison) {
      console.warn('[recrutement] réponse non enregistrée :', raison)
      return ''
    }
  }, [])

  /** Publie une annonce ; `null` une fois publiée, sinon la phrase du refus. Sans `pays`, le serveur le déduit du code postal. */
  const publier = async (saisie: SaisieDeLOffre, pays?: 'FR' | 'PT'): Promise<string | null> => {
    try {
      const session = (await supabase.auth.getSession()).data.session
      if (!session) return isPt ? 'Sessão não iniciada' : 'Non connecté'
      const { data: profile } = await supabase.from('profiles_artisan').select('company_name, email, phone').eq('id', artisan.id).single()
      const nom = profile?.company_name || artisan.company_name || 'Entreprise BTP'
      const res = await fetchAuthentifie('/api/marches/sous-traitance', {
        method: 'POST',
        body: JSON.stringify({
          btp_company_id: artisan.id,
          btp_company_name: nom,
          publisher_user_id: session.user.id,
          publisher_name: nom,
          publisher_email: profile?.email || artisan.email || session.user.email,
          publisher_phone: profile?.phone || artisan.phone || undefined,
          ...champsDeLOffre(saisie),
          photos: [],
          pays,
        }),
      })
      if (res.ok) return null
      return await texteDuRefus(res) || (isPt ? 'Erro do servidor' : 'Erreur serveur')
    } catch (e: unknown) {
      if (e instanceof Error) return e.message
      return isPt ? 'Erro ao publicar' : 'Erreur lors de la publication'
    }
  }

  return { offers, loading, lecture, loadOffers, lireCandidatures, repondre, attribuer, publier }
}

/** Une ligne laissée vide ne part pas. */
const champsDeLOffre = (saisie: SaisieDeLOffre) => ({
  title: saisie.title,
  description: saisie.description,
  category: saisie.category,
  mission_type: saisie.mission_type,
  location_city: saisie.location_city,
  location_postal: saisie.location_postal || undefined,
  location_address: saisie.location_address || undefined,
  budget_min: saisie.budget_min ? Number.parseFloat(saisie.budget_min) : undefined,
  budget_max: saisie.budget_max ? Number.parseFloat(saisie.budget_max) : undefined,
  start_date: saisie.start_date || undefined,
  duration_text: saisie.duration_text || undefined,
  deadline: saisie.deadline,
  urgency: saisie.urgency,
  nb_intervenants_souhaite: saisie.nb_intervenants_souhaite ? Number.parseInt(saisie.nb_intervenants_souhaite) : undefined,
  require_rc_pro: saisie.require_rc_pro,
  require_decennale: saisie.require_decennale,
  require_qualibat: saisie.require_qualibat,
})
