'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ContexteOutillage, LigneVerifieeSaisie, OutilSaisi } from '@/lib/btp/outillage-regles'
import { champsDe, type ChampsEmplacement, type Emplacement, type PointOutillage, type PointSaisi } from '@/lib/btp/outillage-emplacements'
// Mêmes en-têtes et même fuseau que le pointage : le vendredi est celui du téléphone (Portugal ou France).
import { enTetes, fuseauDuTelephone } from '@/components/dashboard/btp/pointage/useContextePointage'

// Outillage et véhicules : données du compte connecté (GET /api/btp/outillage) et envois (POST). Partagé par l'écran actuel
// et par le design final.

export type CorpsOutillage =
  | { action: 'creer'; outil: OutilSaisi }
  | { action: 'modifier'; id: string; outil: OutilSaisi }
  | { action: 'retirer'; id: string }
  | ({ action: 'deplacer'; ids: string[] } & ChampsEmplacement)
  | { action: 'creer_point'; point: PointSaisi }
  | { action: 'modifier_point'; id: string; point: PointSaisi }
  | { action: 'supprimer_point'; id: string }
  | { action: 'valider'; chantierId: string; lignes: LigneVerifieeSaisie[]; observations: string | null }

/** Réussite : la réponse de la route (nombre d'éléments déplacés, ramenés au dépôt, sortis d'un véhicule…). */
export type ResultatOutillage = { ok: true; reponse: Record<string, unknown> } | { ok: false; code: string; status: number }

export type EnvoyerOutillage = (corps: CorpsOutillage) => Promise<ResultatOutillage>

const URL_OUTILLAGE = '/api/btp/outillage'

/** `lire` à faux : un compte sans accès à l'outillage ne demande rien au serveur, qui refuserait. */
export function useOutillage({ lire = true }: Readonly<{ lire?: boolean }> = {}) {
  const [contexte, setContexte] = useState<ContexteOutillage | null>(null)
  const [chargement, setChargement] = useState(lire)
  const [erreur, setErreur] = useState<string | null>(null)
  const fuseau = useMemo(fuseauDuTelephone, [])
  const monte = useRef(true)

  const recharger = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch(`${URL_OUTILLAGE}?fuseau=${encodeURIComponent(fuseau)}`, { headers: await enTetes(), cache: 'no-store' })
      const corps = await res.json().catch(() => null) as (ContexteOutillage & { error?: string }) | null
      if (!monte.current) return
      if (!res.ok || !corps) {
        setErreur(res.status === 403 ? (corps?.error ?? 'acces_refuse') : 'chargement')
        return
      }
      setContexte(corps)
      setErreur(null)
    } catch (err) {
      console.warn('[btp/outillage] chargement impossible :', err instanceof Error ? err.message : err)
      if (monte.current) setErreur('reseau')
    } finally {
      if (monte.current) setChargement(false)
    }
  }, [fuseau])

  const envoyer = useCallback<EnvoyerOutillage>(async (corps) => {
    try {
      const res = await fetch(URL_OUTILLAGE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await enTetes()) },
        body: JSON.stringify(corps.action === 'valider' ? { ...corps, fuseau } : corps),
      })
      const reponse = await res.json().catch(() => null) as (Record<string, unknown> & { error?: string }) | null
      if (!res.ok) return { ok: false, code: typeof reponse?.error === 'string' ? reponse.error : 'erreur', status: res.status }
      return { ok: true, reponse: reponse ?? {} }
    } catch (err) {
      console.warn('[btp/outillage] envoi impossible :', err instanceof Error ? err.message : err)
      return { ok: false, code: 'reseau', status: 0 }
    }
  }, [fuseau])

  useEffect(() => {
    monte.current = true
    if (lire) void recharger()
    return () => { monte.current = false }
  }, [lire, recharger])

  return { contexte, chargement, erreur, recharger, envoyer }
}

/** Refus d'une vérification qui viennent d'une liste périmée : la relire, puis cocher de nouveau. */
const LISTE_PERIMEE: ReadonlySet<string> = new Set(['liste_changee', 'chantier_non_affecte'])

export interface ActionsOutillage {
  /** Un envoi est en cours : les boutons attendent, un second clic ne part pas (l'action rend alors null). */
  envoi: boolean
  /** Crée l'élément, ou modifie celui dont on donne l'identifiant. */
  enregistrer: (id: string | null, outil: OutilSaisi) => Promise<ResultatOutillage | null>
  /** Retire du répertoire : l'élément reste cité par les vérifications passées. */
  retirer: (id: string) => Promise<ResultatOutillage | null>
  deplacer: (ids: readonly string[], destination: Emplacement) => Promise<ResultatOutillage | null>
  enregistrerPoint: (point: PointOutillage | null, saisi: PointSaisi) => Promise<ResultatOutillage | null>
  supprimerPoint: (id: string) => Promise<ResultatOutillage | null>
  valider: (chantierId: string, lignes: LigneVerifieeSaisie[], observations: string | null) => Promise<ResultatOutillage | null>
}

/** Ce qu'on peut faire du matériel. Chaque réussite relit la liste ; dire le résultat revient à l'écran. */
export function useActionsOutillage({ envoyer, recharger }: Readonly<{ envoyer: EnvoyerOutillage; recharger: () => Promise<void> }>): ActionsOutillage {
  const [envoi, setEnvoi] = useState(false)
  const enCours = useRef(false)

  const lancer = async (corps: CorpsOutillage): Promise<ResultatOutillage | null> => {
    if (enCours.current) return null
    enCours.current = true
    setEnvoi(true)
    const resultat = await envoyer(corps)
    enCours.current = false
    setEnvoi(false)
    if (resultat.ok || (corps.action === 'valider' && LISTE_PERIMEE.has(resultat.code))) void recharger()
    return resultat
  }

  return {
    envoi,
    enregistrer: (id, outil) => lancer(id ? { action: 'modifier', id, outil } : { action: 'creer', outil }),
    retirer: id => lancer({ action: 'retirer', id }),
    deplacer: (ids, destination) => lancer({ action: 'deplacer', ids: [...ids], ...champsDe(destination) }),
    enregistrerPoint: (point, saisi) => lancer(point ? { action: 'modifier_point', id: point.id, point: saisi } : { action: 'creer_point', point: saisi }),
    supprimerPoint: id => lancer({ action: 'supprimer_point', id }),
    valider: (chantierId, lignes, observations) => lancer({ action: 'valider', chantierId, lignes, observations }),
  }
}
