import { useEffect, useMemo, useState } from 'react'
import type { AnalysesDce } from '@/hooks/dashboard/useAnalyseDce'
import { lireAnalyses, type AnalyseDce, type AnalyseLue } from '@/lib/btp/analyse-dce'
import { LARGEUR_TELEPHONE } from '../commun/largeurs'

export interface ChoixDAnalyse {
  /** De la plus récente à la plus ancienne. */
  liste: AnalyseLue[]
  ouverte: AnalyseLue | undefined
  ouvrir: (id: string) => void
  /** Réponse reçue ici : elle se lit même si son enregistrement a échoué. */
  garder: (analyse: AnalyseDce) => void
}

/** Entre deux lectures d'une liste où une analyse attend sa réponse. */
const RELECTURE_MS = 20_000

/** Analyse montrée à côté de la liste. Sur grand écran, la dernière terminée est ouverte d'office. */
export function useChoixDAnalyse({ analyses, enCours, relire }: Pick<AnalysesDce, 'analyses' | 'enCours' | 'relire'>): ChoixDAnalyse {
  const [choisie, setChoisie] = useState<string>()
  const [recue, setRecue] = useState<AnalyseDce>()
  const [doffice] = useState(() => window.innerWidth > LARGEUR_TELEPHONE)
  const [maintenant, setMaintenant] = useState(() => Date.now())
  const liste = useMemo(() => {
    const aJour = analyses.map((analyse) => (recue && analyse?.id === recue.id && analyse.status === 'pending' ? recue : analyse))
    return lireAnalyses(aJour, maintenant)
  }, [analyses, recue, maintenant])
  // Lancée avant de quitter l'écran, ou par un collègue : sa réponse s'enregistre sans prévenir, elle resterait « en cours » ici.
  const ailleurs = !enCours && liste.some(({ etat }) => etat === 'enCours')
  useEffect(() => {
    if (!ailleurs) return
    const minuterie = setInterval(() => {
      setMaintenant(Date.now())
      void relire()
    }, RELECTURE_MS)
    return () => clearInterval(minuterie)
  }, [ailleurs, relire])
  const parDefaut = doffice ? liste.find(({ etat }) => etat === 'terminee') : undefined
  return { liste, ouverte: liste.find(({ id }) => id === choisie) ?? parDefaut, ouvrir: setChoisie, garder: setRecue }
}
