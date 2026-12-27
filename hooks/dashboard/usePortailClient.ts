'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { FicheClient } from '@/lib/base-clients'
import {
  clientsDesObras, clientsSansFiche, ficheDUnClientDeChantier, ficheLisible, type ClientDesObras, type ObraDUnClient,
} from '@/lib/btp/portail-client'
import { nomNormalise } from '@/lib/rentabilite/ca-chantier'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'

const LISTE_ILLISIBLE = {
  fr: 'Liste des clients illisible : les clients des chantiers n’y ont pas été ajoutés.',
  pt: 'Lista de clientes ilegível: os clientes das obras não foram acrescentados.',
} as const
const COPIE_REFUSEE = {
  fr: "Ce navigateur n'a pas pu enregistrer (stockage plein ou bloqué) : les clients des chantiers n'ont pas été ajoutés à la Base clients.",
  pt: 'Este navegador não conseguiu guardar (armazenamento cheio ou bloqueado): os clientes das obras não foram acrescentados à Base de clientes.',
} as const

/** Ce que le compte peut faire de la Base clients : y ajouter les clients des chantiers, la lire, ou ni l'un ni l'autre. */
export type AccesALaBase = 'copier' | 'lire' | 'fermee'

interface EntreePortailClient<O extends ObraDUnClient> {
  /** Fiche de la société : la Base clients est rangée à son nom dans le navigateur. Vide tant qu'elle n'est pas connue. */
  artisanId: string
  /** Chantiers lus ; aucun pendant la lecture. */
  obras: readonly O[]
  isPt: boolean
  /**
   * Design final : selon les droits du compte. Deux écritures du même nom y sont le même client, une liste abîmée ne se
   * réécrit pas, et la copie se refait quand le compte est restauré. Absent, comme dans l'écran actuel : tout compte copie,
   * une fois par nombre de clients, noms comparés tels qu'ils sont écrits.
   */
  base?: AccesALaBase
}

interface PortailClient<O extends ObraDUnClient> {
  /** Chaque client des chantiers, dans leur ordre. */
  clients: ClientDesObras<O>[]
  /** Fiches saisies à la main, avec `base` ; null si elles ne se lisent pas, ou pas encore. */
  fiches: readonly FicheClient[] | null
}

const cleDesFiches = (artisanId: string): string => `fixit_manual_clients_${artisanId}`

/** La liste telle qu'elle est enregistrée ; null si elle est illisible, ou si ce n'est pas une liste. */
function listeEnregistree(artisanId: string): unknown[] | null {
  try {
    const lue: unknown = JSON.parse(localStorage.getItem(cleDesFiches(artisanId)) || '[]')
    return Array.isArray(lue) ? lue : null
  } catch {
    return null
  }
}

/** Ajoute à la suite les clients qui n'ont pas de fiche ; la liste est relue à l'instant, le reste n'y change pas. */
function copierLesClients(artisanId: string, clients: readonly ClientDesObras[], isPt: boolean): void {
  const langue = isPt ? 'pt' : 'fr'
  const liste = listeEnregistree(artisanId)
  // Un même message, plutôt qu'un de plus à chaque nouvelle lecture des chantiers.
  if (!liste) return void toast.error(LISTE_ILLISIBLE[langue], { id: 'portail-client' })
  const nouveaux = clientsSansFiche(clients, liste.flatMap(ficheLisible), nomNormalise)
  if (nouveaux.length === 0) return
  try {
    localStorage.setItem(cleDesFiches(artisanId), JSON.stringify([...liste, ...nouveaux.map((client) => ficheDUnClientDeChantier(client, isPt))]))
  } catch (error_) {
    console.error('[portail client] copie des clients refusée par le navigateur :', error_)
    toast.error(COPIE_REFUSEE[langue], { id: 'portail-client' })
  }
}

/**
 * Portail du client (?p=portail_client) : les clients des chantiers, et leur copie dans la Base clients, où les devis les
 * retrouvent. Cet écran est le seul à la faire.
 */
export function usePortailClient<O extends ObraDUnClient>({ artisanId, obras, isPt, base }: EntreePortailClient<O>): PortailClient<O> {
  const designFinal = base !== undefined
  const clients = useMemo(() => clientsDesObras(obras, designFinal ? nomNormalise : undefined), [obras, designFinal])
  const [fiches, setFiches] = useState<readonly FicheClient[] | null>(null)

  useEffect(() => {
    if (designFinal || clients.length === 0 || !artisanId) return
    let fichesLues: FicheClient[]
    try {
      fichesLues = JSON.parse(localStorage.getItem(cleDesFiches(artisanId)) || '[]')
    } catch {
      // Liste illisible : la réécrire avec les seuls clients des chantiers effacerait les autres. Elle reste telle quelle.
      toast.error(LISTE_ILLISIBLE[isPt ? 'pt' : 'fr'])
      return
    }
    const nouveaux = clientsSansFiche(clients, fichesLues)
    if (nouveaux.length > 0) localStorage.setItem(cleDesFiches(artisanId), JSON.stringify([...fichesLues, ...nouveaux.map((client) => ficheDUnClientDeChantier(client, isPt))]))
  }, [clients.length, artisanId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!base || base === 'fermee' || !artisanId) return
    const relire = () => setFiches(listeEnregistree(artisanId)?.flatMap(ficheLisible) ?? null)
    const copierPuisRelire = () => {
      if (base === 'copier' && clients.length > 0) copierLesClients(artisanId, clients, isPt)
      relire()
    }
    copierPuisRelire()
    // La restauration du compte remplace la liste du navigateur : la copie qu'elle vient d'effacer se refait.
    globalThis.addEventListener(EVENEMENT_STOCKAGE_RESTAURE, copierPuisRelire)
    // Un autre onglet a pu y supprimer un client : on le relit, sans le remettre.
    globalThis.addEventListener('storage', relire)
    return () => {
      globalThis.removeEventListener(EVENEMENT_STOCKAGE_RESTAURE, copierPuisRelire)
      globalThis.removeEventListener('storage', relire)
    }
  }, [base, artisanId, clients, isPt])

  return { clients, fiches }
}
