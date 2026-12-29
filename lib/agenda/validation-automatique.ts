// « Validation automatique des RDV » (`profiles_artisan.auto_accept`) écrite depuis le navigateur par le titulaire de
// la fiche, artisan ou gérant : tableau de bord (hooks/dashboard/useAvailability.ts : Mon profil, Horaires d'une société
// BTP) et écran mobile des artisans (app/(commun)/pro/mobile/page.tsx, onglet Compte, que l'appli Vitfix Pro affiche).
//
// Les deux écrans basculaient l'interrupteur avant d'écrire, sans lire le résultat : un refus de la base, une ligne
// filtrée par la RLS ou une coupure du réseau le laissaient basculé sans que rien soit enregistré, et sans un mot.
// Corrigé le 06/12/2026, d'abord dans le tableau de bord (#967), puis dans l'écran mobile avec cette écriture commune :
// l'écran ne bascule qu'une fois la valeur enregistrée, et un échec se dit dans sa langue.

import { ecrireEtVerifier } from '@/lib/agenda/ecriture-verifiee'
import type { TexteDeRepli } from '@/lib/agenda/echec-enregistrement'

/** Repli de l'interrupteur, le même pour le titulaire de la fiche et pour un compte invité (useAvailability). */
export const ECHEC_VALIDATION_AUTO: TexteDeRepli = {
  fr: 'Enregistrement impossible.',
  pt: 'Não foi possível guardar.',
}

/**
 * Écrit la valeur sur la fiche `fiche`. Rend true si elle est enregistrée ; sinon affiche le motif et rend false :
 * l'écran ne bascule l'interrupteur que sur true (lib/agenda/ecriture-verifiee.ts).
 */
export async function enregistrerValidationAuto(fiche: string, valeur: boolean, estPt: boolean): Promise<boolean> {
  return ecrireEtVerifier({
    table: 'profiles_artisan', id: fiche, valeur: { auto_accept: valeur }, objet: 'validation automatique', repli: ECHEC_VALIDATION_AUTO, estPt,
  })
}
