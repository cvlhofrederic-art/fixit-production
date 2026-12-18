// ── Vitfix Signal : règles de saisie d'un texte (un seul module) ─────────────────────────────────────────────────
//
// Vague de correction du lot 1 (10/12/2026). Les règles qui disent ce qu'un texte saisi peut contenir étaient écrites
// plusieurs fois (commentaire de clôture, textes de diffusion, adresse du cabinet et champs du constat, objet de la
// demande de devis). Elles sont ici, une fois ; les autres modules les composent sans changer ce qu'ils acceptent.
// Module pur et sans dépendance : importé par le navigateur comme par le serveur.

/**
 * Caractères invisibles, source d'une expression régulière à compiler avec le drapeau « u » : caractères de format
 * (Cf : sens d'écriture forcé, espace ou liant sans chasse, BOM, trait d'union conditionnel…), demi-codets isolés (Cs)
 * et autres points de code « ignorables par défaut » (U+034F, U+115F, U+1160, U+3164, U+FFA0, U+180B…), SAUF les
 * sélecteurs de variante U+FE0E et U+FE0F, qui ne servent qu'à l'affichage des émojis. Un caractère à la fois, sans
 * quantificateur : aucun retour arrière. Invisibles, ils peuvent retourner ou masquer un texte montré à quelqu'un
 * d'autre (nom, objet d'un e-mail).
 */
export const SOURCE_INVISIBLES_QR = String.raw`[\p{Cf}\p{Cs}]|(?![\uFE0E\uFE0F])\p{Default_Ignorable_Code_Point}`

const INVISIBLES = new RegExp(SOURCE_INVISIBLES_QR, 'gu')

/** Le texte sans ses caractères invisibles (SOURCE_INVISIBLES_QR) ; rien d'autre n'est changé. */
export const retirerInvisiblesQr = (texte: string): string => texte.replace(INVISIBLES, '')

/**
 * Texte tenu sur une ligne : aucun caractère de contrôle (C0, effacement, C1), ni séparateur de ligne ou de paragraphe
 * Unicode (U+2028, U+2029 : correction du 08/12/2026). Règle de l'adresse du cabinet inscrite au constat, du nom du
 * résident montré à l'invité d'un lien et des champs d'une ligne de la demande de devis.
 */
export const UNE_LIGNE_SANS_CONTROLE_QR = /^[^\u0000-\u001f\u007f-\u009f\u2028\u2029]*$/

/** Texte sur plusieurs lignes : sauts de ligne et tabulations permis, aucun autre caractère de contrôle. */
export const plusieursLignesSansControleQr = (texte: string): boolean => UNE_LIGNE_SANS_CONTROLE_QR.test(texte.replace(/[\t\n\r]/g, ' '))

// ── Coordonnées d'un cabinet montrées au public (relecture juridique de la tâche 16, 10/12/2026) ──────────────────
// Réglages de diffusion du cabinet (signalements_qr_cabinets), relus avant tout affichage : pages de désinscription,
// et information due à la personne invitée par un lien du constat (RGPD, art. 13). Une seule copie de ces règles.

/** Politique recopiée dans un href : https et alphabet sûr seulement (même langage que le CHECK de la base). */
const FORMAT_POLITIQUE = /^https:\/\/[A-Za-z0-9._~:/?#@!$&()*+,;=%-]{4,500}$/
export const politiqueSureQr = (url: string | null | undefined): string | null => (url && FORMAT_POLITIQUE.test(url) ? url : null)

/** Contact du cabinet affiché : même langage que le CHECK signalements_qr_cabinets_diffusion_contact_format. */
const FORMAT_CONTACT = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/
export const contactSurQr = (email: string | null | undefined): string | null => (email && FORMAT_CONTACT.test(email) ? email : null)
