'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'
import { demandeDAnalyse, dossierVide, type AnalyseDce, type SaisieDossier } from '@/lib/btp/analyse-dce'
import type { Country } from '@/lib/config/companyTypes'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import { useListeLue } from './useListeLue'

export interface EntreeAnalyseDce {
  /** Fiche de la société : clé des anciennes analyses gardées dans le navigateur. */
  userId: string
  /** Compte : clé de cache commune aux écrans BTP (donnees-btp-15). */
  authUserId?: string
  /** Pays de la société, proposé pour l'appel d'offres. */
  pays: Country
  /** Nom donné à l'intitulé d'un lot dans la demande : la route lit « intitule », l'écran actuel envoie « designation ». */
  champDuLot?: 'intitule' | 'designation'
}

export interface LancementDAnalyse {
  /** Dossier à envoyer, à la place de la saisie. */
  dossier?: SaisieDossier
  /** Appelé dès que l'analyse est enregistrée « en cours », avant l'envoi. */
  creee?: (analyse: AnalyseDce) => void
}

export interface AnalysesDce {
  /** Toutes les analyses, dans l'ordre du serveur. */
  analyses: AnalyseDce[]
  /** Première lecture en cours. */
  enLecture: boolean
  /** Faux tant que la liste est inconnue : avant la première réponse, ou après une lecture en échec sans rien à montrer. */
  lue: boolean
  /** Le serveur n'a rendu que les plus récentes. */
  coupee: boolean
  /** Demande de nouveau la liste au serveur. */
  relire: () => Promise<unknown>
  /** Dossier en cours de saisie, gardé après l'envoi. */
  saisie: SaisieDossier
  setSaisie: Dispatch<SetStateAction<SaisieDossier>>
  /** Une analyse lancée d'ici attend sa réponse. */
  enCours: boolean
  /**
   * Enregistre l'analyse, envoie le dossier, puis enregistre la réponse ou la raison de l'échec. Rend l'analyse finie, en
   * erreur ou non, même si ce dernier enregistrement a été refusé (raison déjà affichée). Null : rien n'est parti.
   */
  lancer: (lancement?: LancementDAnalyse) => Promise<AnalyseDce | null>
}

/** Demande l'analyse. Rend ce qu'il faut enregistrer, y compris en cas de panne. */
async function demander(dossier: SaisieDossier, champDuLot: 'intitule' | 'designation'): Promise<Pick<AnalyseDce, 'result' | 'status'>> {
  try {
    const { supabase } = await import('@/lib/supabase')
    const { data } = await supabase.auth.getSession()
    const jeton = data?.session?.access_token
    const res = await fetch('/api/dce-analyse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) },
      body: JSON.stringify(demandeDAnalyse(dossier, champDuLot)),
    })
    const json = await res.json()
    if (res.ok && json.analysis) return { result: json.analysis, status: 'done' }
    return { result: { error: json.error || 'Erreur inconnue' }, status: 'error' }
  } catch (raison) {
    console.error('[analyse DCE] demande en échec :', raison)
    return { result: { error: String(raison) }, status: 'error' }
  }
}

/** Analyses d'appels d'offres : liste, dossier saisi, envoi. Partagé par l'écran actuel et par le design final. */
export function useAnalyseDce({ userId, authUserId, pays, champDuLot = 'intitule' }: EntreeAnalyseDce): AnalysesDce {
  const lecture = useBTPData<AnalyseDce>({ table: 'dce_analyses', artisanId: userId, userId: authUserId || userId })
  const { items: analyses, loading, coupee, refresh: relire, add, update } = lecture
  const lue = useListeLue(lecture)
  const [saisie, setSaisie] = useState(() => dossierVide(pays))
  const [enCours, setEnCours] = useState(false)

  const lancer = async ({ dossier = saisie, creee }: LancementDAnalyse = {}) => {
    const { titre, country, projectType, description } = dossier
    if (!titre.trim() || !description.trim()) return null
    setEnCours(true)
    const analyse = await add({ titre, country, projectType, status: 'pending' })
    if (!analyse) {
      setEnCours(false)
      return null
    }
    creee?.(analyse)
    const reponse = await demander(dossier, champDuLot)
    await update(analyse.id, reponse)
    setEnCours(false)
    return { ...analyse, ...reponse }
  }

  return { analyses, enLecture: loading, lue, coupee, relire, saisie, setSaisie, enCours, lancer }
}
