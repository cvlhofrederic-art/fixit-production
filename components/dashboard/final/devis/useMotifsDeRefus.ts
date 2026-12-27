'use client'

import { useEffect, useState } from 'react'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

/** Motifs de refus, par numéro de devis. */
export type Motifs = ReadonlyMap<string, string>

const AUCUN: Motifs = new Map()
/** Numéros demandés d'un coup : au-delà, l'adresse de la requête devient trop longue. */
const PAR_LECTURE = 100

async function lireLesMotifs(compte: string, numeros: readonly string[]): Promise<Motifs> {
  const paquets = Array.from({ length: Math.ceil(numeros.length / PAR_LECTURE) }, (_, i) => numeros.slice(i * PAR_LECTURE, (i + 1) * PAR_LECTURE))
  const reponses = await Promise.all(paquets.map((paquet) =>
    supabase.from('devis').select('numero, client_response_reason').eq('artisan_user_id', compte).in('numero', paquet)))
  // Colonne absente (42703), refus ou coupure : l'écran se passe des motifs, sans moitié de liste ni message.
  if (reponses.some(({ error }) => error)) return AUCUN
  const lignes = reponses.flatMap(({ data }) => (data ?? []) as Array<{ numero?: unknown; client_response_reason?: unknown }>)
  return new Map(lignes.flatMap(({ numero, client_response_reason: motif }) =>
    (typeof numero === 'string' && typeof motif === 'string' && motif.trim() !== '' ? [[numero, motif.trim()] as const] : [])))
}

/**
 * Pourquoi les clients ont refusé : la base le garde avec le refus, la liste des devis ne le rend pas. Pour le seul titulaire
 * du compte, qui lit ses devis directement ; un compte invité n'a pas ce droit.
 */
export function useMotifsDeRefus(artisan: Artisan, numerosRefuses: readonly string[]): Motifs {
  const [motifs, setMotifs] = useState<Motifs>(AUCUN)
  const compte = estSousCompteSociete(artisan) ? '' : artisan.user_id ?? ''
  const demandes = JSON.stringify([...numerosRefuses].sort((a, b) => a.localeCompare(b)))
  useEffect(() => {
    const numeros = JSON.parse(demandes) as string[]
    if (compte === '' || numeros.length === 0) return
    let affiche = true
    lireLesMotifs(compte, numeros).then((lus) => { if (affiche) setMotifs(lus) }, (error_: unknown) => console.warn('[devis] motifs de refus non lus', error_))
    return () => { affiche = false }
  }, [compte, demandes])
  return motifs
}
