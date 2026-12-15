// ── Vitfix Signal — constat amiable dégât des eaux : chargement du code de l'outil ───────────────────────────────
//
// Relecture juridique du 07/12/2026, condition 14 : si le code de l'outil n'était chargé qu'au clic, la requête de son
// fichier révélerait l'ouverture de l'outil aux journaux du réseau de diffusion, rapprochable du signalement par l'heure.
// Tout ce dont l'outil a besoin est donc chargé DÈS QUE LA PROPOSITION S'AFFICHE, que la personne clique ou non : le
// code de l'écran, pdf-lib et le modèle du constat. Ensuite, l'outil n'émet plus aucune requête.
// Ce sont des fichiers statiques du site : aucune de ces requêtes ne porte de donnée.

import { chargerModeleConstatDde } from '@/lib/vitfixsignal/constat-dde/modele'

/**
 * Code de l'écran de l'outil (fichier à part : il ne pèse pas sur la page du QR code tant qu'il n'est pas proposé) :
 * les écrans Signal'Eau depuis le plan du 09/12/2026 (tâche 12).
 */
export const chargerOutilConstatDde = () => import('@/components/vitfixsignal/signaleau/OutilSignalEauQr')

/**
 * Charge d'avance l'écran de l'outil, pdf-lib et le modèle. Vrai si tout est prêt ; faux si un chargement a échoué
 * (réseau coupé) : rien à annoncer à ce moment-là, l'outil réessaie et l'annonce s'il est ouvert. Ne lève jamais.
 */
export function prechargerConstatDde(): Promise<boolean> {
  return Promise.all([chargerOutilConstatDde(), import('pdf-lib'), chargerModeleConstatDde()]).then(() => true, () => false)
}
