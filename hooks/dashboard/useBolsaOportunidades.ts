'use client'

import { useEffect, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import { subscribeWithReconnect } from '@/lib/realtime-reconnect'
import { categoriesAdmises, metiersDuCompte } from '@/lib/marches/metiers'
import type { FicheBourse } from '@/lib/marches/types'
import { useAnnoncesMarches } from './useAnnoncesMarches'
import { useCandidaturesMarches } from './useCandidaturesMarches'
import { useFiltresMarches } from './useFiltresMarches'
import { usePreferencesMarches } from './usePreferencesMarches'
import { useRechercheMarches } from './useRechercheMarches'

/** Lignes demandées par l'écran final de la société, annonces et candidatures : le plus que la route accepte. */
export const LIGNES_AU_PLUS = 500

interface EntreeBolsa {
  artisan: FicheBourse | null | undefined
  isSociete: boolean
  isArtisan: boolean
  isPt: boolean
  /** Pays des annonces. */
  pays: string
  /**
   * Écran final de la société : les annonces se lisent en une fois et se filtrent sur place (les indicateurs ne
   * bougent pas avec les filtres, et choisir une catégorie ne redemande rien), et l'écran montre lui-même un échec.
   */
  surPlace?: boolean
}

/** Bourse d'opportunités : annonces, candidatures, préférences et recherche. Écran de l'artisan et écrans de la société. */
export function useBolsaOportunidades({ artisan, isSociete, isArtisan, isPt, pays, surPlace = false }: EntreeBolsa) {
  const ficheId = artisan?.id
  const filtres = useFiltresMarches(ficheId, isArtisan)
  const preferences = usePreferencesMarches(ficheId, isPt)

  const { marches_categories: choisies } = preferences.marchesPrefs
  const { categories, specialite, naf_code: nafCode } = artisan ?? {}
  // Sans tenir compte du filtre du moment. Un texte garde la même valeur quand les préférences sont relues à
  // l'identique : sans lui, chaque relecture ferait tout redemander (boucle, puis refus 429 de la route).
  const signature = JSON.stringify(metiersDuCompte(choisies, { categories, specialite, naf_code: nafCode }))
  const metiers = useMemo<string[]>(() => JSON.parse(signature), [signature])
  const metiersKey = metiers.join(',')
  const admises = useMemo(() => categoriesAdmises(metiers), [metiers])

  const { filterCategory, filterMarcheType, filterRegion, filterDepartments } = filtres
  const annonces = useAnnoncesMarches({
    pays, metiersKey, isArtisan, isPt,
    category: surPlace ? '' : filterCategory,
    marcheType: surPlace ? 'tous' : filterMarcheType,
    parPage: surPlace ? LIGNES_AU_PLUS : undefined,
    muet: surPlace,
  })
  const candidatures = useCandidaturesMarches({ ficheId, isSociete, isPt, parPage: surPlace ? LIGNES_AU_PLUS : undefined, muet: surPlace })

  const { fetchMarches } = annonces
  const { fetchMyBids } = candidatures
  const { fetchMarchesPrefs } = preferences
  useEffect(() => {
    if (surPlace) return
    void fetchMarches()
    void fetchMyBids()
    void fetchMarchesPrefs()
  }, [surPlace, fetchMarches, fetchMyBids, fetchMarchesPrefs])

  // Écran final : les annonces attendent les préférences, qui disent les métiers du compte. Lues plus tôt, elles
  // seraient celles des métiers de la fiche, et l'écran montrerait un instant une liste vide ou tronquée.
  useEffect(() => {
    if (!surPlace) return
    void fetchMyBids()
    void fetchMarchesPrefs()
  }, [surPlace, fetchMyBids, fetchMarchesPrefs])
  const metiersLus = preferences.lecture !== 'en-cours'
  useEffect(() => {
    if (surPlace && metiersLus) void fetchMarches()
  }, [surPlace, metiersLus, fetchMarches])

  const metiersCherches = useMemo(() => (filterCategory ? [filterCategory] : metiers), [filterCategory, metiers])
  const recherche = useRechercheMarches({
    fiche: artisan, pays, isPt, metiers: metiersCherches, region: filterRegion, departments: filterDepartments,
  })

  // Avis en direct : une annonce, une réponse ou un message nouveau.
  const compteId = artisan?.user_id
  useEffect(() => {
    if (!compteId) return
    const channel = supabase
      .channel(`marches_notifs_${compteId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'artisan_notifications',
        filter: `artisan_id=eq.${compteId}`,
      }, (payload) => {
        const { type } = payload.new as { type?: string }
        if (type?.startsWith('marche_')) {
          void fetchMarches()
          void fetchMyBids()
        }
      })
    subscribeWithReconnect(channel, (status, err) => {
      console.error(`[BourseAuxMarches] Realtime ${status}:`, err)
    })
    return () => { void supabase.removeChannel(channel) }
  }, [compteId, fetchMarches, fetchMyBids])

  return { metiers, admises, filtres, annonces, candidatures, preferences, recherche }
}
