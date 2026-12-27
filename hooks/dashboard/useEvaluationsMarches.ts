'use client'

import { useCallback, useState } from 'react'
import { appelDuCompte, envoiJson } from '@/lib/marches/appel-du-compte'
import type { EvaluationMarche } from '@/lib/marches/types'

/** Évaluations des missions gagnées : celle que laisse l'entreprise, et celle du donneur d'ordre. */
export function useEvaluationsMarches(ficheId: string | undefined, isSociete: boolean) {
  const [receivedEval, setReceivedEval] = useState<Record<string, EvaluationMarche>>({})

  /** Rend la réponse du serveur ; à l'appelant de lire un refus. */
  const envoyerEvaluation = (marcheId: string, candidatureId: string, rating: number, comment: string): Promise<Response> =>
    appelDuCompte(isSociete, `/api/marches/${marcheId}/evaluation`, envoiJson({
      candidature_id: candidatureId,
      evaluator_type: 'artisan',
      note_globale: rating,
      commentaire: comment || undefined,
    }))

  /** Écran d'origine : lève si le serveur refuse. */
  const submitEvaluation = async (marcheId: string, candidatureId: string, rating: number, comment: string) => {
    const res = await envoyerEvaluation(marcheId, candidatureId, rating, comment)
    if (!res.ok) throw new Error('Evaluation failed')
  }

  const loadReceivedEvaluation = useCallback(async (marcheId: string) => {
    try {
      const res = await appelDuCompte(isSociete, `/api/marches/${marcheId}/evaluation?artisan_id=${ficheId}&type=from_publisher`)
      if (!res.ok) return
      const data = await res.json()
      // Société BTP : la route rend la liste des évaluations des candidatures du compte (evaluations) ; celle du
      // donneur d'ordre y est prise, et son commentaire (commentaire) passé sous le nom que lit la vue (comment).
      if (isSociete) {
        const recue = (data.evaluations as EvaluationMarche[] | undefined)?.find(e => e.evaluator_type === 'publisher')
        if (recue) setReceivedEval(prev => ({ ...prev, [marcheId]: { ...recue, comment: recue.commentaire } }))
      } else if (data.evaluation) {
        setReceivedEval(prev => ({ ...prev, [marcheId]: data.evaluation }))
      }
    } catch {
      // Évaluation non lue : l'écran garde « en attente ».
    }
  }, [ficheId, isSociete])

  return { receivedEval, envoyerEvaluation, submitEvaluation, loadReceivedEvaluation }
}
