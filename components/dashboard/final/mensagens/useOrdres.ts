import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { enTeteDuCompte } from '@/hooks/dashboard/useMessagerie'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { ORDRES_AU_PLUS } from './limites'
import { lireOrdre, type LigneOrdre, type Ordre } from './ordre'

const PAUSE = 60_000

/** Ordres de service reçus par la société, tous donneurs d'ordre confondus. */
export function useOrdres(compte: string, pays: PaysObra, isPt: boolean) {
  const [lignes, setLignes] = useState<LigneOrdre[]>([])
  const [lecture, setLecture] = useState<EtatLecture>('en cours')
  const derniere = useRef(0)

  /** Rend les lignes lues, ou `null`. Une lecture partie avant une plus récente, ou avant une action, ne s'affiche pas. */
  const relire = useCallback(async (): Promise<LigneOrdre[] | null> => {
    derniere.current += 1
    const numero = derniere.current
    try {
      const res = await fetch(`/api/pro/messagerie?artisan_user_id=${compte}&type=ordre_mission`, { headers: await enTeteDuCompte() })
      const lus: unknown = res.ok ? (await res.json()).ordres : undefined
      if (!Array.isArray(lus)) throw new Error(`ordres de service non lus (${res.status})`)
      if (numero === derniere.current) {
        // La route rend aussi une liste vide quand la base ne répond pas : les ordres déjà connus restent.
        setLignes((avant) => (lus.length === 0 ? avant : lus))
        setLecture('faite')
      }
      return lus
    } catch (e) {
      console.error('[messagerie] ordres de service :', e)
      if (numero === derniere.current) setLecture((avant) => (avant === 'faite' ? avant : 'en échec'))
      return null
    }
  }, [compte])

  useEffect(() => {
    queueMicrotask(() => void relire())
    const minuterie = setInterval(() => { if (!document.hidden) void relire() }, PAUSE)
    return () => clearInterval(minuterie)
  }, [relire])

  /** Montre tout de suite ce que le serveur vient d'enregistrer. */
  const appliquer = useCallback((id: string, ordre: Record<string, unknown>) => {
    derniere.current += 1
    setLignes((avant) => avant.map((ligne) => (ligne.id === id ? { ...ligne, ordre_mission: ordre } : ligne)))
  }, [])

  const ordres = useMemo(() => lignes.map((ligne) => lireOrdre(ligne, pays, isPt)).filter((ordre): ordre is Ordre => ordre !== null), [lignes, pays, isPt])
  return { ordres, lecture, coupes: lignes.length >= ORDRES_AU_PLUS, relire, appliquer }
}

export type OrdresLus = ReturnType<typeof useOrdres>
