'use client'

import { useEffect, useState } from 'react'
import { useLiensFrais } from '@/hooks/useLiensFrais'
import { cleReferences, issueDuRefus, type IssueReference, type ReferenceChantier } from '@/lib/references-chantier'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

/** Ce que le compte saisit : le reste vient de l'envoi. */
export type SaisieReference = Omit<ReferenceChantier, 'id' | 'url' | 'uploadedAt'>

interface EntreeReferences {
  artisan: Artisan
  /** Société BTP : les photos s'ouvrent par un lien frais, celui gardé au dépôt cessant de marcher au bout de sept jours. */
  liensFrais: boolean
  /**
   * Vrai : la liste est relue dès qu'elle a pu changer ailleurs (autre onglet, copie du serveur), puis juste avant d'écrire ;
   * une liste illisible n'est jamais remplacée, et ce que le navigateur refuse d'écrire ne s'affiche pas.
   * Faux, comme dans l'écran actuel : la liste lue à l'ouverture est réécrite.
   */
  relire?: boolean
}

export interface ReferencesDuCompte {
  /** La dernière ajoutée en tête. */
  photos: ReferenceChantier[]
  /** Quelque chose est rangé, mais ne se lit pas : ce n'est pas « aucune référence ». */
  illisible: boolean
  lienPhoto: (url: string | undefined) => string | undefined
  uploading: boolean
  /** Envoie la photo, puis range la référence en tête. */
  ajouter: (fichier: File, saisie: SaisieReference) => Promise<IssueReference>
  /** Retire une référence, sans demander confirmation ; le fichier reste sur le serveur. Faux : rien n'a changé. */
  retirer: (id: string) => boolean
}

/** Annonce à l'écran rouvert pendant un envoi : `storage` ne prévient que les autres onglets. */
const EVENEMENT_LISTE_CHANGEE = 'fixit:references-changees'
const ARRIVEES = [EVENEMENT_STOCKAGE_RESTAURE, EVENEMENT_LISTE_CHANGEE, 'storage']

/** Liste rangée dans ce navigateur ; undefined si elle ne se lit pas. */
function lire(cle: string): ReferenceChantier[] | undefined {
  try {
    return JSON.parse(localStorage.getItem(cle) || '[]')
  } catch (error_) {
    console.error('[références] liste illisible :', error_)
    return undefined
  }
}

/** La même, seulement si c'est bien une liste : tout autre contenu (null, objet) compte pour illisible. */
function lireUneListe(cle: string): ReferenceChantier[] | undefined {
  const lue: unknown = lire(cle)
  return Array.isArray(lue) ? lue : undefined
}

async function deposer(fichier: File, ficheId: string): Promise<{ url: string } | { refus: IssueReference }> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const corps = new FormData()
    corps.append('file', fichier)
    corps.append('bucket', 'artisan-documents')
    corps.append('folder', `portfolio/${ficheId}`)
    const entetes: Record<string, string> = session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}
    const reponse = await fetch('/api/upload', { method: 'POST', headers: entetes, body: corps })
    const { url } = await reponse.json() as { url?: string }
    return url ? { url } : { refus: issueDuRefus(reponse.status) }
  } catch (error_) {
    console.error('[références] envoi impossible :', error_)
    return { refus: 'réseau' }
  }
}

/** Références de chantier du compte : la liste, l'ajout avec sa photo et le retrait. Les messages restent à l'écran. */
export function useReferencesChantier({ artisan, liensFrais, relire = false }: EntreeReferences): ReferencesDuCompte {
  const cle = cleReferences(artisan?.id)
  const lireLaListe = relire ? lireUneListe : lire
  const [lue, setLue] = useState<ReferenceChantier[] | undefined>(() => (globalThis.window === undefined ? [] : lireLaListe(cle)))
  const [uploading, setUploading] = useState(false)
  const photos = lue ?? []
  // Une liste abîmée peut contenir un vide : il ne bloque ni l'affichage, ni un retrait.
  const lienPhoto = useLiensFrais(liensFrais, photos.map((p) => p?.url))

  useEffect(() => {
    if (!relire) return
    const relecture = () => setLue(lireUneListe(cle))
    ARRIVEES.forEach((arrivee) => globalThis.addEventListener(arrivee, relecture))
    return () => ARRIVEES.forEach((arrivee) => globalThis.removeEventListener(arrivee, relecture))
  }, [relire, cle])

  /** Faux si la liste ne se lit plus, ou si le navigateur refuse d'écrire. */
  const ecrire = (changer: (liste: ReferenceChantier[]) => ReferenceChantier[]): boolean => {
    const actuelle = relire ? lireUneListe(cle) : photos
    if (!actuelle) return false
    const liste = changer(actuelle)
    // L'écran actuel montre le changement même si le navigateur refuse ensuite de l'écrire.
    if (!relire) setLue(liste)
    try {
      localStorage.setItem(cle, JSON.stringify(liste))
    } catch (error_) {
      console.error('[références] écriture refusée par le navigateur :', error_)
      return false
    }
    setLue(liste)
    if (relire) globalThis.dispatchEvent(new Event(EVENEMENT_LISTE_CHANGEE))
    return true
  }

  const ajouter: ReferencesDuCompte['ajouter'] = async (fichier, saisie) => {
    setUploading(true)
    try {
      const depot = await deposer(fichier, artisan.id)
      if ('refus' in depot) return depot.refus
      const { title, category, ...facultatifs } = saisie
      const reference = { id: Date.now().toString(), url: depot.url, title, category, uploadedAt: new Date().toISOString(), ...facultatifs }
      return ecrire((liste) => [reference, ...liste]) ? 'ajoutée' : 'non gardée'
    } finally {
      setUploading(false)
    }
  }

  return {
    photos, lienPhoto, uploading, ajouter,
    illisible: lue === undefined,
    retirer: (id) => ecrire((liste) => liste.filter((p) => p?.id !== id)),
  }
}
