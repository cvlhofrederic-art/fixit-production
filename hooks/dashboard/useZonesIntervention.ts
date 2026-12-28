'use client'

import { useEffect, useRef, useState } from 'react'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { supabase } from '@/lib/supabase'
import type { Annonce } from './annonce'
import { apresLEnvoi, suivreLEnvoi } from './envoisDuProfil'

/** Colonne `intervention_zones` de la fiche. */
export interface ZonesIntervention {
  regions: string[]
  departments: string[]
  cities: string[]
}
export type GenreDeZone = keyof ZonesIntervention

const AUCUNE: ZonesIntervention = { regions: [], departments: [], cities: [] }
/** Zones gardées sur le poste avant qu'elles ne le soient sur la fiche ; la copie sert encore quand la fiche ne se lit pas. */
const CLE_LOCALE = 'vitfix_intervention_zones'

const liste = (valeur: unknown): string[] => (Array.isArray(valeur) ? [...new Set(valeur.filter((zone) => typeof zone === 'string'))] : [])

function zonesDe(valeur: unknown): ZonesIntervention {
  const { regions, departments, cities } = (valeur ?? {}) as Partial<Record<GenreDeZone, unknown>>
  return { regions: liste(regions), departments: liste(departments), cities: liste(cities) }
}

function zonesDuPoste(): ZonesIntervention {
  try {
    const { regions, depts, cities } = JSON.parse(localStorage.getItem(CLE_LOCALE) ?? '{}')
    return { regions: liste(regions), departments: liste(depts), cities: liste(cities) }
  } catch (erreur) {
    console.warn('[zones] zones gardées sur ce poste illisibles :', erreur)
    return AUCUNE
  }
}

function garderSurLePoste({ regions, departments, cities }: ZonesIntervention): void {
  try {
    localStorage.setItem(CLE_LOCALE, JSON.stringify({ regions, depts: departments, cities }))
  } catch (erreur) {
    // Poste sans place : la fiche, elle, reçoit les zones.
    console.warn('[zones] zones non gardées sur ce poste :', erreur)
  }
}

/** Null : fiche sans zones. Undefined : fiche illisible (droits, réseau). */
async function zonesDeLaFiche(ficheId: string): Promise<ZonesIntervention | null | undefined> {
  try {
    const { data, error } = await supabase
      .from('profiles_artisan')
      .select('intervention_zones')
      .eq('id', ficheId)
      .single()
    if (error) return undefined
    const zones = data?.intervention_zones
    return zones && [zones.regions, zones.departments, zones.cities].some(Array.isArray) ? zonesDe(zones) : null
  } catch (erreur) {
    console.warn('[zones] fiche illisible :', erreur)
    return undefined
  }
}

async function envoyerLesZones(zones: ZonesIntervention, isPt: boolean): Promise<Annonce> {
  try {
    const token = (await supabase.auth.getSession()).data.session?.access_token
    const res = await fetch('/api/artisan-settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ intervention_zones: zones }),
    })
    if (res.ok) return { type: 'success', text: isPt ? 'Zonas de intervenção guardadas' : "Zones d'intervention enregistrées" }
    const body = await res.json().catch(() => ({}))
    return {
      type: 'error', statut: body.code ? undefined : res.status,
      text: messageRefusDocuments({ message: body.error || (isPt ? 'Erro ao guardar' : 'Erreur lors de la sauvegarde'), code: body.code }, isPt),
    }
  } catch (erreur) {
    console.error('[zones] enregistrement impossible :', erreur)
    return { type: 'error', text: isPt ? 'Erro de rede ao guardar' : 'Erreur réseau lors de la sauvegarde' }
  }
}

interface EntreeZones {
  /** Fiche qui reçoit les zones (celle de la société pour un compte invité). */
  artisanId?: string
  /**
   * Compte invité dans une société : zones de la fiche de la société, reçues du serveur avec le tableau de bord
   * (undefined pour tout autre compte). Elles remplacent les zones gardées sur le poste quand la fiche ne se lit pas
   * depuis le navigateur (fiche non publique) : celles du poste, communes à tous les comptes qui s'y connectent, auraient
   * été écrites sur la fiche de la société.
   */
  zonesDeLaSociete?: unknown
  /**
   * Faux : une fiche sans zones s'ouvre sans zones. La copie du poste est commune à tous les comptes qui s'y connectent :
   * elle proposerait à une société les zones d'une autre. Vrai par défaut, pour l'ancien écran.
   */
  copieDuPoste?: boolean
  isPt: boolean
}

/** Zones d'intervention d'un pro : lecture de la fiche, choix et enregistrement. */
export function useZonesIntervention({ artisanId, zonesDeLaSociete, copieDuPoste = true, isPt }: EntreeZones) {
  // Lu par une référence : un nouvel objet `artisan` (après un autre enregistrement) ne recharge pas la carte par-dessus
  // une sélection en cours.
  const zonesDeLaSocieteRef = useRef(zonesDeLaSociete)
  useEffect(() => { zonesDeLaSocieteRef.current = zonesDeLaSociete }, [zonesDeLaSociete])
  const [zones, setZones] = useState(AUCUNE)
  /** Zones que voient les clients ; null tant que la fiche n'a pas pu être lue. */
  const [enregistrees, setEnregistrees] = useState<ZonesIntervention | null>(null)
  /** Zones montrées à l'ouverture, copie du poste comprise, puis au dernier enregistrement ; null pendant la lecture. */
  const [depart, setDepart] = useState<ZonesIntervention | null>(null)
  const [lectureImpossible, setLectureImpossible] = useState(false)
  const [saving, setSaving] = useState(false)
  const [lecture, setLecture] = useState(0)

  useEffect(() => {
    let annule = false
    void (async () => {
      if (artisanId) await apresLEnvoi(`zones-${artisanId}`)
      const lues = artisanId ? await zonesDeLaFiche(artisanId) : undefined
      if (annule) return
      const recues = zonesDeLaSocieteRef.current
      const deLaSociete = recues === undefined ? undefined : zonesDe(recues)
      const montrees = lues ?? deLaSociete ?? (copieDuPoste ? zonesDuPoste() : AUCUNE)
      setZones(montrees)
      setDepart(montrees)
      const connues = lues ?? deLaSociete ?? (lues === null ? AUCUNE : null)
      setEnregistrees(connues)
      setLectureImpossible(connues === null)
    })()
    return () => { annule = true }
  }, [artisanId, copieDuPoste, lecture])

  const changer = (genre: GenreDeZone, suite: (avant: string[]) => string[]) =>
    setZones((avant) => ({ ...avant, [genre]: suite(avant[genre]) }))

  return {
    zones, enregistrees, depart, lectureImpossible, saving,
    ajouter: (genre: GenreDeZone, nom: string) => changer(genre, (avant) => (avant.includes(nom) ? avant : [...avant, nom])),
    retirer: (genre: GenreDeZone, nom: string) => changer(genre, (avant) => avant.filter((garde) => garde !== nom)),
    vider: () => setZones(AUCUNE),
    enregistrer: async (): Promise<Annonce> => {
      setSaving(true)
      garderSurLePoste(zones)
      const annonce = await suivreLEnvoi(`zones-${artisanId}`, envoyerLesZones(zones, isPt))
      if (annonce.type === 'success') {
        setEnregistrees(zones)
        setDepart(zones)
      }
      setSaving(false)
      return annonce
    },
    relire: () => setLecture((n) => n + 1),
  }
}

export type ZonesDuPro = ReturnType<typeof useZonesIntervention>
