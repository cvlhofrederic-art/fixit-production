import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { messageEchecEnregistrement, type TexteDeRepli } from '@/lib/agenda/echec-enregistrement'

/**
 * Écrit `valeur` sur la ligne `id` de `table` depuis le navigateur. Rend true si elle est enregistrée ; sinon affiche le
 * motif (toast traduit) et rend false : l'écran ne change que sur true. Jamais d'exception.
 * `.select('id')` : une mise à jour que la RLS filtre ne renvoie pas d'erreur, seulement aucune ligne. postgrest-js
 * rend une panne du réseau sans la lever, avec `status` 0 (motif « réseau »). Le texte de l'erreur de la base n'est
 * pas repris : l'écran ne montre que des messages traduits.
 */
export async function ecrireEtVerifier({ table, id, valeur, objet, repli, estPt }: {
  table: 'bookings' | 'profiles_artisan'
  id: string
  valeur: Record<string, unknown>
  /** Nom de l'écriture dans le journal du navigateur. */
  objet: string
  repli: TexteDeRepli
  estPt: boolean
}): Promise<boolean> {
  let statut: number | null = null
  try {
    const { data, error, status } = await supabase.from(table).update(valeur).eq('id', id).select('id')
    if (!error && data && data.length > 0) return true
    console.error(`[${objet}] non enregistrée :`, status, error?.message ?? 'aucune ligne modifiée')
    statut = status > 0 ? status : null
  } catch (e) {
    console.error(`[${objet}] écriture impossible :`, e)
  }
  toast.error(messageEchecEnregistrement(statut, {}, estPt, repli))
  return false
}
