// « Validation automatique des RDV » (`profiles_artisan.auto_accept`) écrite depuis le navigateur par le titulaire de
// la fiche, artisan ou gérant : tableau de bord (hooks/dashboard/useAvailability.ts : Mon profil, Horaires d'une société
// BTP) et écran mobile des artisans (app/(commun)/pro/mobile/page.tsx, onglet Compte, que l'appli Vitfix Pro affiche).
//
// Les deux écrans basculaient l'interrupteur avant d'écrire, sans lire le résultat : un refus de la base, une ligne
// filtrée par la RLS ou une coupure du réseau le laissaient basculé sans que rien soit enregistré, et sans un mot.
// Corrigé le 06/12/2026, d'abord dans le tableau de bord (#967), puis dans l'écran mobile avec cette écriture commune :
// l'écran ne bascule qu'une fois la valeur enregistrée, et un échec se dit dans sa langue.

import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { messageEchecEnregistrement, type TexteDeRepli } from '@/lib/agenda/echec-enregistrement'

/** Repli de l'interrupteur, le même pour le titulaire de la fiche et pour un compte invité (useAvailability). */
export const ECHEC_VALIDATION_AUTO: TexteDeRepli = {
  fr: 'Enregistrement impossible.',
  pt: 'Não foi possível guardar.',
}

/**
 * Écrit la valeur sur la fiche `fiche`. Rend true si elle est enregistrée ; sinon affiche le motif (toast traduit) et
 * rend false : l'écran ne bascule l'interrupteur que sur true. Jamais d'exception.
 * `.select('id')` : une mise à jour que la RLS filtre ne renvoie pas d'erreur, seulement aucune ligne. postgrest-js
 * rend une panne du réseau sans la lever, avec `status` 0 (motif « réseau »). Le texte de l'erreur de la base n'est
 * pas repris : l'écran ne montre que des messages traduits.
 */
export async function enregistrerValidationAuto(fiche: string, valeur: boolean, estPt: boolean): Promise<boolean> {
  let statut: number | null = null
  try {
    const { data, error, status } = await supabase.from('profiles_artisan').update({ auto_accept: valeur }).eq('id', fiche).select('id')
    if (!error && data && data.length > 0) return true
    console.error('[validation automatique] non enregistrée :', status, error?.message ?? 'aucune ligne modifiée')
    statut = status > 0 ? status : null
  } catch (e) {
    console.error('[validation automatique] écriture impossible :', e)
  }
  toast.error(messageEchecEnregistrement(statut, {}, estPt, ECHEC_VALIDATION_AUTO))
  return false
}
