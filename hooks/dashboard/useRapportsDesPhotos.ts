'use client'

import { useEffect, useRef, useState } from 'react'
import type { LectureRapports } from '@/hooks/dashboard/useRapports'
import { avecCeuxDeLaBase, photosDu, rangerLaPhoto, type RapportDesPhotos } from '@/lib/photos-chantier'
import { cleRapports, estEnBase, rapportDeLaBase, type LigneRapportEnBase } from '@/lib/rapports-intervention'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

/** Rapports en ligne, et si le serveur a coupé leur liste ; null si personne n'est connecté ou si le serveur refuse. */
async function lireEnLigne(): Promise<{ enLigne: RapportDesPhotos[]; coupee: boolean } | null> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) return null
  const reponse = await fetch('/api/btp?table=rapports', { headers: { Authorization: `Bearer ${session.access_token}` } })
  if (!reponse.ok) return null
  const lu = await reponse.json() as { rapports?: LigneRapportEnBase[]; plafondsAtteints?: { rapports?: number } }
  return { enLigne: (lu.rapports || []).map(rapportDeLaBase), coupee: lu.plafondsAtteints?.rapports !== undefined }
}

function etatDe(lu: Awaited<ReturnType<typeof lireEnLigne>>): LectureRapports {
  if (!lu) return 'en échec'
  return lu.coupee ? 'incomplète' : 'faite'
}

/** Société BTP : photos d'un rapport en base, enregistrées par /api/btp (le serveur vérifie le propriétaire). */
async function enregistrerPhotosDuRapport(id: string, photos: string[]): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const reponse = await fetch('/api/btp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ table: 'rapports_btp', action: 'update', id, data: { photos } }),
    })
    if (reponse.ok) return true
    console.error(`[btp] photos du rapport refusées (${reponse.status})`)
  } catch (erreur) {
    console.error('[btp] photos du rapport : écriture en ligne impossible :', erreur)
  }
  return false
}

/**
 * Société BTP : chaque rapport en base dont la liste de photos change (le rapport choisi, et celui que la photo quitte) est
 * enregistré ; faux si l'un d'eux ne l'a pas été (constat donnees-btp-13, relecture adverse du 16/11/2026). Avant, seul le
 * rapport choisi était écrit : l'écran, qui relit la base, pouvait montrer la photo encore dans l'ancien. Un rapport encore
 * seulement sur l'appareil (identifiant local) n'est pas envoyé.
 */
async function enregistrerEnLigne(avant: readonly RapportDesPhotos[], apres: readonly RapportDesPhotos[]): Promise<boolean> {
  const photosAvant = new Map(avant.map((r) => [r.id, JSON.stringify(photosDu(r))]))
  const modifies = apres.filter((r) => estEnBase(r.id) && photosAvant.get(r.id) !== JSON.stringify(photosDu(r)))
  const resultats = await Promise.all(modifies.map((r) => enregistrerPhotosDuRapport(r.id, photosDu(r))))
  return !resultats.includes(false)
}

/** Artisan : seul le rapport choisi part vers la base, sans en attendre l'issue ; le navigateur reste sa référence. */
function envoyerSansSuivi(rapports: readonly RapportDesPhotos[], rapportId: string | null): void {
  if (!rapportId || rapportId.startsWith('rap_')) return
  const choisi = rapports.find(({ id }) => id === rapportId)
  if (choisi) void supabase.from('rapports_btp').update({ photos: photosDu(choisi) }).eq('id', rapportId).then(() => {})
}

interface EntreeRapports {
  artisan: Artisan
  /** Société BTP : les liens s'enregistrent par /api/btp. L'artisan garde l'écriture directe d'avant. */
  societe: boolean
}

export interface RapportsDesPhotos {
  /** Ceux de l'appareil tout de suite, puis ceux de la base, qui l'emportent. */
  rapports: RapportDesPhotos[]
  /** Lecture des rapports en ligne ; en échec aussi quand personne n'est connecté. */
  lecture: LectureRapports
  /**
   * Range une photo dans un rapport de l'appareil, ou la retire de tous. Rend ce qui reste à attendre : vrai une fois la
   * base à jour ; null si les rapports de l'appareil n'ont pas pu être lus ou écrits.
   */
  ranger: (photoId: string, rapportId: string | null) => Promise<boolean> | null
  /**
   * Même geste pour une société, d'après la base relue : la copie de l'appareil peut être plus ancienne, et lui ferait
   * perdre des photos reliées ailleurs. Un rapport absent de l'appareil n'est pas modifié, et cela se dit.
   */
  relier: (photoId: string, rapportId: string | null) => Promise<IssueLien>
}

/** « gardé ici » : la copie en ligne n'a pas suivi. « absent » : rapport pas encore sur l'appareil. « impossible » : stockage plein ou bloqué. */
export type IssueLien = 'fait' | 'gardé ici' | 'absent' | 'impossible'

/** Rapports de chantier vus depuis les photos : ceux que l'on peut choisir, et le lien d'une photo avec l'un d'eux. */
export function useRapportsDesPhotos({ artisan, societe }: EntreeRapports): RapportsDesPhotos {
  const [rapports, setRapports] = useState<RapportDesPhotos[]>([])
  const [lecture, setLecture] = useState<LectureRapports>('en cours')
  /** Photo → rapport : liens gardés sur l'appareil, que le geste suivant renvoie en ligne. */
  const enAttente = useRef<ReadonlyMap<string, string | null>>(new Map())

  useEffect(() => {
    if (!artisan?.id) return
    try {
      const lus: unknown = JSON.parse(localStorage.getItem(cleRapports(artisan.id)) || '[]')
      setRapports(Array.isArray(lus) ? lus.filter((r: RapportDesPhotos | null) => r?.id) : [])
    } catch { setRapports([]) }
    void (async () => {
      try {
        const lu = await lireEnLigne()
        if (lu) setRapports((avant) => avecCeuxDeLaBase(avant, lu.enLigne))
        setLecture(etatDe(lu))
      } catch {
        // Réseau coupé : les rapports de l'appareil restent affichés.
        setLecture('en échec')
      }
    })()
  }, [artisan?.id])

  const ranger: RapportsDesPhotos['ranger'] = (photoId, rapportId) => {
    if (!artisan?.id) return null
    try {
      const avant: RapportDesPhotos[] = JSON.parse(localStorage.getItem(cleRapports(artisan.id)) || '[]')
      const apres = rangerLaPhoto(avant, photoId, rapportId)
      localStorage.setItem(cleRapports(artisan.id), JSON.stringify(apres))
      setRapports(apres)
      if (societe) return enregistrerEnLigne(avant, apres)
      envoyerSansSuivi(apres, rapportId)
      return Promise.resolve(true)
    } catch (erreur) {
      console.error('[photos] lien avec un rapport :', erreur)
      return null
    }
  }

  const relier: RapportsDesPhotos['relier'] = async (photoId, rapportId) => {
    const liens = new Map(enAttente.current).set(photoId, rapportId)
    // Relus avant d'écrire : un collègue ou un autre onglet a pu y ranger des photos depuis l'ouverture de l'écran.
    const lu = await lireEnLigne().catch(() => null)
    const enBase = lu?.enLigne ?? rapports.filter(({ id }) => estEnBase(id))
    let avant: RapportDesPhotos[]
    let apres: RapportDesPhotos[]
    let modifies: Map<string, string[]>
    try {
      const surLAppareil: Array<RapportDesPhotos | null> = JSON.parse(localStorage.getItem(cleRapports(artisan.id)) || '[]')
      avant = avecCeuxDeLaBase(surLAppareil.filter((r) => r?.id) as RapportDesPhotos[], enBase)
      apres = [...liens].reduce((liste, [photo, rapport]) => rangerLaPhoto(liste, photo, rapport), avant)
      modifies = new Map(apres.filter((r, i) => photosDu(r).length !== photosDu(avant[i]).length).map((r) => [r.id, photosDu(r)]))
      const concernes = rapportId ? [rapportId, ...modifies.keys()] : [...modifies.keys()]
      if (concernes.some((id) => !surLAppareil.some((r) => r?.id === id))) return 'absent'
      const aEcrire = surLAppareil.map((r) => (r && modifies.has(r.id) ? { ...r, linkedPhotoIds: modifies.get(r.id) } : r))
      localStorage.setItem(cleRapports(artisan.id), JSON.stringify(aEcrire))
    } catch (erreur) {
      console.error('[photos] lien avec un rapport :', erreur)
      return 'impossible'
    }
    setRapports(apres)
    // Base illisible : y écrire la liste d'ici pourrait effacer des photos reliées ailleurs.
    const enLigne = lu ? await enregistrerEnLigne(avant, apres) : ![...modifies.keys()].some(estEnBase)
    enAttente.current = enLigne ? new Map() : liens
    return enLigne ? 'fait' : 'gardé ici'
  }

  return { rapports, lecture, ranger, relier }
}
