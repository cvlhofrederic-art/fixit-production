import { useEffect, useState } from 'react'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'

/** Ce que l'éditeur enregistrerait, pour savoir si un devis envoyé a changé depuis son ouverture. */
const contenuDe = (ed: EditeurDevisBtp): string => JSON.stringify(ed.buildPayload())

/**
 * Devis envoyé, rouvert à la saisie : rien ne s'enregistre tout seul (le client a déjà ce document), et quitter sans
 * enregistrer se confirme.
 */
export function useModification(ed: EditeurDevisBtp, ouverte: boolean) {
  const [enregistre, setEnregistre] = useState<string | null>(null)
  // Au premier affichage en saisie, le devis est celui que la base garde.
  const contenu = ouverte ? contenuDe(ed) : null
  if (ouverte && enregistre === null) setEnregistre(contenu)
  const change = ouverte && enregistre !== null && contenu !== enregistre
  useEffect(() => {
    if (!change) return
    const prevenir = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', prevenir)
    return () => window.removeEventListener('beforeunload', prevenir)
  }, [change])
  return { change, noterEnregistre: () => { if (ouverte) setEnregistre(contenuDe(ed)) } }
}
