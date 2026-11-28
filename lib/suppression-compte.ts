/**
 * Suppression du compte, exigence de Google Play pour l'appli Vitfix Pro (décision de Frédéric du 26/11/2026,
 * https://support.google.com/googleplay/android-developer/answer/13327111) : un lien facile à trouver dans l'appli et
 * une page web publique qui explique la marche à suivre.
 *
 * - Les liens « Supprimer mon compte » (réglages de l'espace mobile, carte Sécurité de « Mon profil », profil de
 *   l'espace particulier) mènent à la page « Mes données » (components/legal/MesDonneesRgpd.tsx), où la suppression se
 *   confirme ; session requise. Elle n'y aboutit que pour un compte ouvert à la suppression en ligne
 *   (suppressionEnLigneOuverte, ci-dessous).
 * - La page publique (components/legal/SuppressionCompte.tsx), lisible sans connexion, y renvoie.
 *
 * Deux langues, comme l'espace pro : le portugais pour une session en portugais, le français sinon (l'espace pro n'est
 * servi qu'en /fr et /pt ; le middleware renvoie les autres langues sous /pt).
 */

export type LangueSuppression = 'fr' | 'pt'

/** Langue des liens et de la page : portugais pour « pt », français pour toute autre langue. */
export function langueSuppression(locale: string | null | undefined): LangueSuppression {
  return locale === 'pt' ? 'pt' : 'fr'
}

/**
 * La page « Mes données » envoie-t-elle la demande de suppression de ce compte, avec la confirmation que la route
 * DELETE /api/user/delete-account exige ? Oui pour tout compte (particulier, artisan, société BTP et ses salariés,
 * autres comptes pro), qui reçoit alors la réponse de la route et ses refus (devis ou factures à conserver, référence
 * restante, compte AJ Signalement géré par son cabinet). Non pour :
 * - un administrateur en « vue en tant que » (app_metadata._original_role) : ce n'est pas son compte ;
 * - un syndic (rôles « syndic… ») et le super admin : la suppression emporterait la comptabilité des copropriétés, que le
 *   contrôle des documents de la route ne couvre pas encore (décision C16 du 17/11/2026, à traiter dans un lot à part).
 * Pour ceux-là, la demande part sans confirmation, et la route applique elle-même la même règle (depuis la mise en
 * production de ce correctif) : elle les refuse avant toute lecture ou écriture, confirmation ou non (403
 * suppression_en_ligne_fermee), rien n'est effacé. `role` : app_metadata.role (chaîne vide sans rôle) ; `vueEnTantQue` :
 * app_metadata._original_role présent. Ouverte aux sociétés BTP le 15/11/2026, puis à tous ces comptes par la mise en
 * production de ce correctif (décision du 26/11/2026), avec le lien « Supprimer mon compte » de l'appli Vitfix Pro :
 * Google Play exige que la suppression aboutisse depuis l'appli, où arrivent artisans et particuliers.
 */
export function suppressionEnLigneOuverte(role: string, vueEnTantQue: boolean): boolean {
  if (vueEnTantQue) return false
  return !role.startsWith('syndic') && role !== 'super_admin'
}

/** Page « Mes données » : export et suppression du compte, connexion requise. */
export const CHEMIN_MES_DONNEES: Readonly<Record<LangueSuppression, string>> = {
  fr: '/fr/confidentialite/mes-donnees/',
  pt: '/pt/privacidade/meus-dados/',
}

/** Page publique de suppression du compte (adresse à donner à Google Play). */
export const CHEMIN_PAGE_SUPPRESSION: Readonly<Record<LangueSuppression, string>> = {
  fr: '/fr/confidentialite/suppression-compte/',
  pt: '/pt/privacidade/eliminar-conta/',
}

/** Politique de confidentialité de la même langue. */
export const CHEMIN_POLITIQUE_CONFIDENTIALITE: Readonly<Record<LangueSuppression, string>> = {
  fr: '/fr/confidentialite/',
  pt: '/pt/privacidade/',
}

/** Libellé du lien, identique au bouton de la page « Mes données » (rgpd.deleteButton de locales/fr.json et pt.json). */
export const LIBELLE_SUPPRIMER_MON_COMPTE: Readonly<Record<LangueSuppression, string>> = {
  fr: 'Supprimer mon compte',
  pt: 'Eliminar a minha conta',
}

/**
 * Mot à taper sur la page « Mes données » pour confirmer la suppression, tel que l'annonce rgpd.deleteConfirmPrompt
 * de chaque langue (« Tapez SUPPRIMER… », « Escreva ELIMINAR… », « Type DELETE… »).
 */
export const MOT_CONFIRMATION_SUPPRESSION = {
  fr: 'SUPPRIMER',
  pt: 'ELIMINAR',
  en: 'DELETE',
} as const
