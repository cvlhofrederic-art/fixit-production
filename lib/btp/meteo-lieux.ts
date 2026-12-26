// Lieux de devis suivis par la météo (bouton « Importer l'adresse d'un devis »).
//
// Prévisions du lieu d'intervention d'un devis qui n'est pas (encore) un chantier, sans retaper l'adresse. Le devis
// n'est pas modifié ; les lieux suivis restent sur l'appareil (lib/btp/lieu-devis.ts).

import type { Pays } from '@/lib/btp/geocodage'
import {
  COLONNES_LIEU_DEVIS, PREFIXE_CARTE_DEVIS, champsAdresseDuLieu, cleLieuxMeteo, lieuDuDevis, lieuxMeteoValides,
  type LieuDevis, type LieuMeteoDevis,
} from '@/lib/btp/lieu-devis'
import type { LieuDeMeteo } from '@/lib/btp/meteo-positions'
import { lireDocumentsDesChantiers } from '@/lib/documents/societe-client'
import { supabase } from '@/lib/supabase'

export interface DevisChoix { id: string; numero: string | null; client_name: string | null; lieu: LieuDevis }

/** Devis de la fiche (les plus récents d'abord) qui portent un lieu d'intervention, ou à défaut l'adresse du client. */
async function lireLignesDevis(ficheId: string, parLeServeur: boolean): Promise<Array<Record<string, unknown>>> {
  if (parLeServeur) {
    // Compte invité dans la société : la RLS ne lui rend aucun devis de l'entreprise, le serveur les lit pour lui.
    const lu = await lireDocumentsDesChantiers()
    if (!lu.ok) throw new Error(lu.message)
    return lu.valeur.devis.slice(0, 100)
  }
  const base = 'id, numero, client_name, created_at'
  const requete = (colonnes: string) => supabase.from('devis').select(colonnes)
    .eq('artisan_id', ficheId).is('deleted_at', null).order('created_at', { ascending: false }).limit(100)
  let { data, error } = await requete(`${base}, ${COLONNES_LIEU_DEVIS}`)
  // Base sans colonne raw_data (migration 074 absente) : l'ancienne colonne client_address seule (que la
  // synchronisation n'écrit plus : demandée seulement ici).
  if (error) ({ data, error } = await requete(`${base}, client_address`))
  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as Array<Record<string, unknown>>
}

export async function chargerDevisAvecLieu(ficheId: string, parLeServeur = false): Promise<DevisChoix[]> {
  return (await lireLignesDevis(ficheId, parLeServeur)).flatMap(d => {
    const lieu = lieuDuDevis(d)
    if (!lieu || typeof d.id !== 'string') return []
    return [{ id: d.id, numero: typeof d.numero === 'string' ? d.numero : null, client_name: typeof d.client_name === 'string' ? d.client_name : null, lieu }]
  })
}

/** Lieux gardés sur l'appareil ; absents : rien n'y a été gardé, ou il ne se laisse pas lire. */
export function lieuxGardes(ficheId: string): LieuMeteoDevis[] | undefined {
  if (!ficheId) return undefined
  try {
    const garde = localStorage.getItem(cleLieuxMeteo(ficheId))
    return garde === null ? undefined : lieuxMeteoValides(JSON.parse(garde))
  } catch (err) {
    console.warn('[MeteoChantier] lieux de devis illisibles :', err)
    return undefined
  }
}

export function garderLieuxMeteo(ficheId: string, lieux: readonly LieuMeteoDevis[]): void {
  if (!ficheId) return
  try {
    localStorage.setItem(cleLieuxMeteo(ficheId), JSON.stringify(lieux))
  } catch (err) {
    console.warn('[MeteoChantier] lieux de devis non gardés :', err)
  }
}

/** Carte météo d'un lieu de devis, traitée comme un chantier (position, prévisions) sous un identifiant à part. */
export function carteDuLieu(l: LieuMeteoDevis, pays: Pays, isPt?: boolean): LieuDeMeteo {
  const ref = l.numero || (isPt ? 'rascunho' : 'brouillon')
  const devis = `${isPt ? 'Orçamento' : 'Devis'} ${ref}`
  return {
    id: `${PREFIXE_CARTE_DEVIS}${l.devisId}`,
    titre: [devis, l.client].filter(Boolean).join(' · '),
    ...champsAdresseDuLieu(l.lieu, pays),
    statut: 'En attente',
  }
}
