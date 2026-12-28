import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { ResultatSeguros } from '@/components/dashboard/btp/seguros/useSeguros'
import { messageDuRefus } from './textes'

/** Ce que devient une fenêtre à la réponse du serveur : fermée si c'est fait, ou si l'assurance n'existe plus ; sinon elle garde la saisie et dit pourquoi. */
export function useSuiteDeLEnvoi(fini: () => void, isPt: boolean) {
  const [refus, setRefus] = useState('')
  const affichee = useRef(false)
  useEffect(() => {
    affichee.current = true
    return () => { affichee.current = false }
  }, [])
  const conclure = (resultat: ResultatSeguros, annonce: string) => {
    if (resultat.ok) toast.success(annonce)
    else {
      const raison = messageDuRefus(resultat.code, isPt)
      // Écran quitté pendant l'envoi : la fenêtre n'est plus là pour le dire.
      if (affichee.current && resultat.code !== 'seguro_introuvable') {
        setRefus(raison)
        return
      }
      toast.error(raison)
    }
    fini()
  }
  return { refus, effacerLeRefus: () => setRefus(''), conclure }
}
