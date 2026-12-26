import { useCallback, useEffect, useRef, useState } from 'react'
import { useBTPData, type OptionsModification } from '@/lib/hooks/use-btp-data'
import { tachesLisibles, type SousTache } from '@/lib/btp/taches-gantt'

export interface ChantierPlanifie {
  id: string; titre: string; client: string; dateDebut: string
  dateFin: string; statut: string; equipe: string
  sousTaches?: SousTache[]
  /** Pays (fériés) et semaine de travail de l'obra : calendrier commun à Obras (lib/btp/calendrier-obra.ts). */
  codePostal?: string; joursTravail?: unknown
}

/** Délai de regroupement des écritures : un curseur qu'on fait glisser change de valeur à chaque pas. */
const DELAI_ENREGISTREMENT_MS = 600

/**
 * Listes de sous-tâches dont l'écriture n'est pas encore revenue (envoi puis relecture), par compte et par chantier
 * (relecture adverse du 15/11/2026). Un retour sur le Gantt pendant ce temps reprend la copie en mémoire des chantiers,
 * encore à l'état d'avant : l'ancien avancement s'affichait, puis était réécrit à la modification suivante.
 */
const _listesEnEnvoi = new Map<string, SousTache[]>()

/**
 * Chantiers et tâches du Planning Gantt, partagés par l'écran actuel et celui du design final.
 *
 * `userId` : fiche société (clés du navigateur, dont gantt_subtasks_) ; `authUserId` : compte, clé de cache commune aux
 * écrans BTP (constat donnees-btp-15).
 */
export function usePlanningObras({ userId, authUserId }: { userId: string; authUserId?: string }) {
  const SUBTASKS_KEY = `gantt_subtasks_${userId}`
  const compte = authUserId || userId
  const { items: chantiers, loading, error, coupee, update, refresh } = useBTPData<ChantierPlanifie>({ table: 'chantiers', artisanId: userId, userId: compte })

  const [sousTaches, setSousTaches] = useState<SousTache[]>(() => {
    try { return tachesLisibles(JSON.parse(localStorage.getItem(SUBTASKS_KEY) || '[]')) } catch { return [] }
  })

  // ── Enregistrement en base (constat donnees-btp-8) ──
  // Par le hook (modification partielle de sous_taches) : sa copie en mémoire des chantiers suit l'écriture, et un
  // échec est annoncé. Avant, l'écriture directe laissait cette copie à l'ancien état, qui revenait au retour sur la
  // page puis était réécrit. Écritures regroupées, pour les seuls chantiers dont la liste a changé (la route accepte
  // 30 écritures par minute) ; celles en attente partent quand on quitte la page.
  const sousTachesRef = useRef(sousTaches)
  const updateRef = useRef(update)
  const aEnregistrer = useRef(new Set<string>())
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => { sousTachesRef.current = sousTaches }, [sousTaches])
  useEffect(() => { updateRef.current = update }, [update])

  const enregistrerEnAttente = useCallback((options?: OptionsModification) => {
    if (minuterie.current) clearTimeout(minuterie.current)
    minuterie.current = null
    const ids = [...aEnregistrer.current]
    aEnregistrer.current.clear()
    for (const cid of ids) {
      const liste = sousTachesRef.current.filter(st => st.chantierId === cid)
      const cle = `${compte}/${cid}`
      _listesEnEnvoi.set(cle, liste)
      void updateRef.current(cid, { sousTaches: liste }, options).finally(() => {
        if (_listesEnEnvoi.get(cle) === liste) _listesEnEnvoi.delete(cle)
      })
    }
  }, [compte])
  useEffect(() => () => enregistrerEnAttente(), [enregistrerEnAttente])

  // Rechargement, onglet fermé, passage à une autre application : la page ne se démonte pas. Les écritures en attente
  // partent tout de suite, en keepalive (la requête aboutit même si la page se ferme) ; avant, la modification restait
  // dans le navigateur et la base l'emportait au chargement suivant (relecture adverse du 15/11/2026).
  useEffect(() => {
    const envoyerAvantDePartir = () => { if (aEnregistrer.current.size > 0) enregistrerEnAttente({ keepalive: true }) }
    const siPageCachee = () => { if (document.visibilityState === 'hidden') envoyerAvantDePartir() }
    window.addEventListener('pagehide', envoyerAvantDePartir)
    document.addEventListener('visibilitychange', siPageCachee)
    return () => {
      window.removeEventListener('pagehide', envoyerAvantDePartir)
      document.removeEventListener('visibilitychange', siPageCachee)
    }
  }, [enregistrerEnAttente])

  // One-shot merge: once chantiers load from Supabase, pull their embedded sous_taches.
  // Supabase wins per chantier; localStorage items for unknown chantiers are kept.
  // Une liste en cours d'envoi l'emporte sur la copie en mémoire, encore à l'état d'avant l'écriture.
  const sbMergedRef = useRef(false)
  useEffect(() => {
    if (sbMergedRef.current || chantiers.length === 0) return
    const sbItems: SousTache[] = chantiers.flatMap(c => _listesEnEnvoi.get(`${compte}/${c.id}`) ?? tachesLisibles(c.sousTaches))
    if (sbItems.length === 0) return
    sbMergedRef.current = true
    setSousTaches(prev => {
      const sbChantierIds = new Set(sbItems.map(st => st.chantierId))
      const lsOnly = prev.filter(st => !sbChantierIds.has(st.chantierId))
      return [...sbItems, ...lsOnly]
    })
  }, [chantiers, compte])

  // Persist sous-taches: localStorage (comme avant) + base, chantier par chantier, pour ceux dont la liste change
  const saveST = (d: SousTache[]) => {
    // Liste du rendu dont part la modification (d en est tiré) : la copie de sousTachesRef n'est mise à jour qu'après
    // l'affichage, et un changement fait juste après la fusion du montage la trouvait encore vide (tous les chantiers
    // réécrits).
    const avant = sousTaches
    setSousTaches(d)
    sousTachesRef.current = d
    localStorage.setItem(SUBTASKS_KEY, JSON.stringify(d))
    const listeDe = (liste: SousTache[], cid: string) => JSON.stringify(liste.filter(st => st.chantierId === cid))
    for (const c of chantiers) {
      // Une liste vidée (dernière sous-tâche supprimée) est écrite elle aussi : [] en base.
      if (listeDe(avant, c.id) !== listeDe(d, c.id)) aEnregistrer.current.add(c.id)
    }
    if (aEnregistrer.current.size === 0) return
    if (minuterie.current) clearTimeout(minuterie.current)
    minuterie.current = setTimeout(() => enregistrerEnAttente(), DELAI_ENREGISTREMENT_MS)
  }

  return {
    chantiers, loading, error, coupee, sousTaches, relire: refresh,
    ajouter: (tache: SousTache) => saveST([...sousTaches, tache]),
    avancer: (id: string, avancement: number) => saveST(sousTaches.map(st => st.id === id ? { ...st, avancement } : st)),
    supprimer: (id: string) => saveST(sousTaches.filter(st => st.id !== id)),
  }
}
