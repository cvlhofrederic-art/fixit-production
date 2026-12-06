// Justificatifs des contas BTP (photos, PDF) : contrôle d'un fichier envoyé et dépôt dans le seau privé contas-btp.
// Module serveur (client service role), partagé par app/api/btp/contas et app/api/btp/contas/[id]/fichiers.

import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { DUREE_CACHE_DEPOT } from '@/lib/storage/dossiers-depot'
import { typeDocument } from '@/lib/ai/relais'
import {
  SEAU_CONTAS,
  TABLE_FICHIERS_CONTAS,
  TAILLE_MAX_FICHIER_CONTA,
  TYPES_FICHIER_CONTA,
  cheminDuFichier,
  type LigneFichierConta,
} from '@/lib/btp/contas'
// Même nettoyage du nom que les documents des salariés (sans chemin ni caractère invisible, 200 caractères).
import { nomFichierPropre } from '@/lib/btp/documents-salaries'
import { MigrationRequise, refusContas, retirerDuSeau, tableAbsente } from '@/lib/btp/contas-serveur'

/** Fichier envoyé, contrôlé : type réel lu dans ses premiers octets (le nom et le type annoncés peuvent mentir). */
export interface FichierControle {
  octets: Uint8Array
  type: string
  extension: string
  nom: string
  taille: number
}

export async function controlerFichierConta(fichier: File): Promise<FichierControle | NextResponse> {
  if (fichier.size === 0) return refusContas(400, 'fichier_vide')
  if (fichier.size > TAILLE_MAX_FICHIER_CONTA) return refusContas(413, 'fichier_trop_lourd')
  const octets = new Uint8Array(await fichier.arrayBuffer())
  const type = typeDocument(octets.subarray(0, 16))
  const extension = type ? TYPES_FICHIER_CONTA[type] : undefined
  if (!type || !extension) return refusContas(415, 'type_refuse')
  return { octets, type, extension, nom: nomFichierPropre(fichier.name, extension), taille: fichier.size }
}

/**
 * Dépose les fichiers d'une conta dans le seau puis les enregistre. En cas d'échec, ce qui a été déposé est retiré et
 * l'erreur remonte (MigrationRequise : seau ou table absents, la migration 20261204c n'est pas appliquée).
 */
export async function deposerFichiersConta(societeId: string, contaId: string, fichiers: readonly FichierControle[]): Promise<LigneFichierConta[]> {
  const deposes: string[] = []
  const lignes: Array<Omit<LigneFichierConta, 'created_at'>> = []
  try {
    for (const f of fichiers) {
      const id = crypto.randomUUID()
      const chemin = cheminDuFichier(societeId, contaId, id, f.extension)
      const { error } = await supabaseAdmin.storage
        .from(SEAU_CONTAS)
        .upload(chemin, f.octets, { contentType: f.type, upsert: false, cacheControl: DUREE_CACHE_DEPOT })
      if (error) {
        if (/bucket not found/i.test(error.message)) throw new MigrationRequise()
        throw new Error(`dépôt du justificatif : ${error.message}`)
      }
      deposes.push(chemin)
      lignes.push({ id, conta_id: contaId, owner_id: societeId, chemin, nom_fichier: f.nom, type_mime: f.type, taille: f.taille })
    }
    if (lignes.length === 0) return []
    const { data, error } = await supabaseAdmin.from(TABLE_FICHIERS_CONTAS).insert(lignes).select('*')
    if (tableAbsente(error)) throw new MigrationRequise()
    if (error) throw new Error(`enregistrement des justificatifs : ${error.message}`)
    return (data ?? []) as LigneFichierConta[]
  } catch (err) {
    await retirerDuSeau(societeId, contaId, deposes)
    throw err
  }
}
