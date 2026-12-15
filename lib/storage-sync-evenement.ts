/**
 * Événement émis sur la page (globalThis) quand une restauration du miroir user_storage (lib/storage-sync.ts) a
 * rapporté au moins une valeur du serveur dans le navigateur. La restauration écrit sans passer par le setItem
 * intercepté, et l'événement « storage » ne part que vers les autres onglets : un réglage lu du stockage et déjà
 * affiché (design du tableau de bord pro) se relit à celui-ci. Module à part : ses lecteurs n'importent pas le miroir.
 */
export const EVENEMENT_STOCKAGE_RESTAURE = 'vitfix:stockage-restaure'
