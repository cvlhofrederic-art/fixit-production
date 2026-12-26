/**
 * Publication des prestations d'une société BTP sur sa fiche publique (table `services`), pour le module Prestations
 * (hooks/dashboard/usePrestationsBtp.ts). Seules les prestations y vont : les matériaux et les frais divers restent dans le
 * catalogue interne, jamais écrits en base. Un échec du réseau ou de la base ne lève pas : il est écrit dans la console, et
 * le catalogue reste enregistré.
 */

import {
  prendreServicePublie, rangerServicesParNom, type LigneServicePublie, type ServicesParNom,
} from '@/lib/btp/catalogue-prestations'
import { prestationToServicePayload, type PrestationItem } from '@/lib/btp/prestations'
import { supabase } from '@/lib/supabase'

/**
 * Services déjà publiés par ce module pour la fiche, par nom (lib/btp/catalogue-prestations.ts) ; null si la lecture
 * échoue (rien n'est alors publié).
 */
async function lireServicesPublies(artisanId: string): Promise<ServicesParNom | null> {
  try {
    const { data, error } = await supabase.from('services').select('id, name, description, duration_minutes').eq('artisan_id', artisanId)
    if (error) { console.warn('[prestations] lecture des services publiés impossible', error); return null }
    return rangerServicesParNom((data || []) as LigneServicePublie[])
  } catch (e) {
    console.warn('[prestations] lecture des services publiés impossible', e)
    return null
  }
}

/**
 * Crée le service d'une prestation, ou met à jour celui qu'elle a déjà. Rend son identifiant : celui d'avant si la mise à
 * jour échoue, null si rien n'a été créé.
 */
export async function publierPrestation(p: PrestationItem, artisanId: string): Promise<string | null> {
  if (p.type !== 'prest') return null
  const payload = prestationToServicePayload(p, artisanId)
  try {
    if (p.supabase_id) {
      const { data, error } = await supabase.from('services').update(payload).eq('id', p.supabase_id).select('id').single()
      if (error) { console.warn('[prestations] supabase update failed', error); return p.supabase_id }
      return data?.id || p.supabase_id
    }
    const { data, error } = await supabase.from('services').insert(payload).select('id').single()
    if (error) { console.warn('[prestations] supabase insert failed', error); return null }
    return data?.id || null
  } catch (e) {
    console.warn('[prestations] supabase sync threw', e)
    return p.supabase_id || null
  }
}

/**
 * Rattrapage au chargement d'une prestation qui n'a pas d'identifiant de service : un service du même nom déjà
 * publié par ce module pour la fiche, et relié à aucun autre élément du catalogue (`pris`, complété ici), est repris
 * tel quel au lieu d'être créé une seconde fois sur la fiche publique (constat stockage-local-miroir-5) ; sinon la
 * prestation est publiée comme avant. Un service créé ailleurs n'est jamais repris.
 */
async function publierSansDoublon(p: PrestationItem, artisanId: string, publies: ServicesParNom, pris: Set<string>): Promise<string | null> {
  if (p.type !== 'prest') return null
  return prendreServicePublie(publies, p.name, pris) ?? publierPrestation(p, artisanId)
}

/** Retire un service publié ; vrai si la base l'a accepté. */
export async function retirerServicePublie(supabaseId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('services').delete().eq('id', supabaseId)
    if (error) { console.warn('[prestations] supabase delete failed', error); return false }
    return true
  } catch (e) {
    console.warn('[prestations] supabase delete threw', e)
    return false
  }
}

export interface RattrapagePublication {
  artisanId: string
  /** Catalogue trouvé au chargement. */
  catalogue: readonly PrestationItem[]
  /** Prestations de ce catalogue sans identifiant de service. */
  aPublier: readonly PrestationItem[]
  /** Faux dès que l'élément a quitté la liste affichée. */
  encoreAffiche: (p: PrestationItem) => boolean
  /** Note l'identifiant du service, à l'écran et dans le catalogue enregistré. */
  relier: (p: PrestationItem, supabaseId: string) => void
}

/**
 * Publie, l'une après l'autre, les prestations d'un catalogue qui ne sont pas encore sur la fiche publique. Un élément
 * retiré pendant la publication (retrait de l'exemple, suppression) n'est plus publié ; s'il l'a été pendant son retrait,
 * son service est retiré aussitôt. Chaque service est relié à son élément dès qu'il est publié (écran et catalogue
 * enregistré, relu au moment d'écrire : la restauration depuis le serveur a pu le remplacer) : un retrait ou une
 * modification faits pendant la suite de la publication le voient, et le suppriment ou le mettent à jour au lieu d'en
 * laisser un orphelin sur la fiche publique.
 */
export async function rattraperPublication({ artisanId, catalogue, aPublier, encoreAffiche, relier }: RattrapagePublication): Promise<void> {
  const publies = await lireServicesPublies(artisanId)
  if (!publies) return
  const pris = new Set(catalogue.map((p) => p.supabase_id).filter((id): id is string => !!id))
  for (const p of aPublier) {
    if (!encoreAffiche(p)) continue
    const supabaseId = await publierSansDoublon(p, artisanId, publies, pris)
    if (!supabaseId) continue
    if (encoreAffiche(p)) relier(p, supabaseId)
    else await retirerServicePublie(supabaseId)
  }
}
