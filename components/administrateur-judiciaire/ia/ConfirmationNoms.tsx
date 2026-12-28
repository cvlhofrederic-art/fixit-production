'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { FenetreNomsDouteux } from '@/components/administrateur-judiciaire/ia/FenetreNomsDouteux'
import type { ChoixNoms, Doute } from '@/lib/administrateur-judiciaire/ia/envoi-ia'

interface Demande {
  /** Numéro de la demande : chaque demande ouvre une fenêtre neuve, sans aucun choix fait d'avance. */
  numero: number
  doutes: readonly Doute[]
  discussion: boolean
  terminer: (choix: ChoixNoms | null) => void
}

/** Demande de la coquille ; `discussion` : l'écran a un message auquel revenir (texte du bouton qui ferme la fenêtre). */
export type ConfirmerNoms = (doutes: readonly Doute[], signal?: AbortSignal, discussion?: boolean) => Promise<ChoixNoms | null>

const ContexteConfirmerNoms = createContext<ConfirmerNoms | undefined>(undefined)

/**
 * Fenêtre unique de confirmation des noms douteux (décision du 23/12/2026), montée une fois dans la coquille du module
 * (shell/Shell.tsx). Les écrans qui appellent l'IA lisent sa fonction (`useConfirmerNoms`) et la passent à `posterIA`.
 * Une seule demande à la fois : une seconde demande pendant que la fenêtre est ouverte rend null (rien ne part), elle
 * n'est jamais empilée. Un signal annulé ferme la fenêtre et rend null. Rien n'est gardé ici une fois la fenêtre fermée.
 */
export function ConfirmationNomsProvider({ children }: { children?: ReactNode }) {
  const [demande, setDemande] = useState<Demande | null>(null)
  const enCours = useRef<Demande | null>(null)
  const numeros = useRef(0)
  // Coquille démontée pendant une demande : elle rend null (rien ne part), elle n'attend pas sans fin (contrôle adverse
  // du 23/12/2026).
  useEffect(() => () => enCours.current?.terminer(null), [])

  const confirmer = useCallback<ConfirmerNoms>((doutes, signal, discussion = false) => {
    if (enCours.current !== null || signal?.aborted) return Promise.resolve(null)
    return new Promise<ChoixNoms | null>((resoudre) => {
      numeros.current += 1
      const nouvelle: Demande = {
        numero: numeros.current,
        doutes,
        discussion,
        terminer: (choix) => {
          if (enCours.current !== nouvelle) return
          enCours.current = null
          signal?.removeEventListener('abort', surAnnulation)
          setDemande(null)
          resoudre(choix)
        },
      }
      const surAnnulation = () => nouvelle.terminer(null)
      signal?.addEventListener('abort', surAnnulation, { once: true })
      enCours.current = nouvelle
      setDemande(nouvelle)
    })
  }, [])

  return (
    <ContexteConfirmerNoms.Provider value={confirmer}>
      {children}
      {demande && <FenetreNomsDouteux key={demande.numero} doutes={demande.doutes} discussion={demande.discussion} onTerminer={demande.terminer} />}
    </ContexteConfirmerNoms.Provider>
  )
}

/** Fenêtre de confirmation de la coquille ; absente hors du fournisseur : un mot douteux fait alors refuser l'envoi (S7). */
export function useConfirmerNoms(): ConfirmerNoms | undefined {
  return useContext(ContexteConfirmerNoms)
}
