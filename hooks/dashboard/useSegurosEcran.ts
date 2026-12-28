'use client'

import { useMemo } from 'react'
import { useSeguros, type CorpsSeguros, type ResultatSeguros } from '@/components/dashboard/btp/seguros/useSeguros'
import { vueDesSeguros } from '@/lib/btp/seguros-ecran'
import type { RenouvellementSaisi, SeguroSaisi } from '@/lib/btp/seguros-regles'

/** Gestes de l'écran. Un geste réussi, ou refusé parce que l'assurance n'existe plus, relit la liste. */
export interface ActionsSeguros {
  /** Crée l'assurance, ou modifie celle dont l'identifiant est donné. */
  enregistrer: (id: string | undefined, seguro: SeguroSaisi) => Promise<ResultatSeguros>
  renouveler: (id: string, renouvellement: RenouvellementSaisi) => Promise<ResultatSeguros>
  /** Une assurance déjà supprimée ailleurs compte comme supprimée. */
  supprimer: (id: string) => Promise<ResultatSeguros>
}

/** Assurances de la société, rangées pour l'écran, et leurs gestes. Partagé par l'écran actuel et celui du design final. */
export function useSegurosEcran() {
  const { contexte, chargement, erreur, recharger, envoyer } = useSeguros()
  const vue = useMemo(() => contexte && vueDesSeguros(contexte), [contexte])
  const actions = useMemo<ActionsSeguros>(() => {
    const introuvable = (resultat: ResultatSeguros) => !resultat.ok && resultat.code === 'seguro_introuvable'
    const lancer = async (corps: CorpsSeguros) => {
      const resultat = await envoyer(corps)
      if (resultat.ok || introuvable(resultat)) void recharger()
      return resultat
    }
    return {
      enregistrer: (id, seguro) => lancer(id === undefined ? { action: 'creer', seguro } : { action: 'modifier', id, seguro }),
      renouveler: (id, renouvellement) => lancer({ action: 'renouveler', id, ...renouvellement }),
      supprimer: async (id) => {
        const resultat = await lancer({ action: 'supprimer', id })
        return introuvable(resultat) ? { ok: true } : resultat
      },
    }
  }, [envoyer, recharger])
  return { contexte, vue, chargement, erreur, recharger, actions }
}
