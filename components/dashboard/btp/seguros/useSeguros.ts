'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ContexteSeguros, RenouvellementSaisi, SeguroSaisi } from '@/lib/btp/seguros-regles'
// Mêmes en-têtes et même fuseau que le pointage : « aujourd'hui » est le jour du téléphone (Portugal ou France).
import { enTetes, fuseauDuTelephone } from '../pointage/useContextePointage'

// Données de l'écran Seguros pour le compte connecté (GET /api/btp/seguros) et envois (POST).

export type CorpsSeguros =
  | { action: 'creer'; seguro: SeguroSaisi }
  | { action: 'modifier'; id: string; seguro: SeguroSaisi }
  | ({ action: 'renouveler'; id: string } & RenouvellementSaisi)
  | { action: 'supprimer'; id: string }

export type ResultatSeguros = { ok: true } | { ok: false; code: string; status: number }
export type EnvoyerSeguros = (corps: CorpsSeguros) => Promise<ResultatSeguros>

const URL_SEGUROS = '/api/btp/seguros'

export function useSeguros() {
  const [contexte, setContexte] = useState<ContexteSeguros | null>(null)
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState<string | null>(null)
  const fuseau = useMemo(fuseauDuTelephone, [])
  const monte = useRef(true)
  // Deux lectures peuvent se croiser : la plus ancienne ne connaît pas le dernier changement, elle ne doit pas l'effacer.
  const derniereLecture = useRef(0)

  const recharger = useCallback(async (): Promise<void> => {
    const lecture = ++derniereLecture.current
    const utile = () => monte.current && lecture === derniereLecture.current
    try {
      const res = await fetch(`${URL_SEGUROS}?fuseau=${encodeURIComponent(fuseau)}`, { headers: await enTetes(), cache: 'no-store' })
      const corps = await res.json().catch(() => null) as (ContexteSeguros & { error?: string }) | null
      if (!utile()) return
      if (!res.ok || !corps) {
        setErreur(res.status === 403 ? (corps?.error ?? 'acces_refuse') : 'chargement')
        return
      }
      setContexte(corps)
      setErreur(null)
    } catch (err) {
      console.warn('[btp/seguros] chargement impossible :', err instanceof Error ? err.message : err)
      if (utile()) setErreur('reseau')
    } finally {
      if (utile()) setChargement(false)
    }
  }, [fuseau])

  const envoyer = useCallback<EnvoyerSeguros>(async (corps) => {
    try {
      const res = await fetch(URL_SEGUROS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await enTetes()) },
        body: JSON.stringify(corps),
      })
      if (res.ok) return { ok: true }
      const reponse = await res.json().catch(() => null) as { error?: unknown } | null
      return { ok: false, code: typeof reponse?.error === 'string' ? reponse.error : 'erreur', status: res.status }
    } catch (err) {
      console.warn('[btp/seguros] envoi impossible :', err instanceof Error ? err.message : err)
      return { ok: false, code: 'reseau', status: 0 }
    }
  }, [])

  useEffect(() => {
    monte.current = true
    void recharger()
    return () => { monte.current = false }
  }, [recharger])

  return { contexte, chargement, erreur, recharger, envoyer }
}
