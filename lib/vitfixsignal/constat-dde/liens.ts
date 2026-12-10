// ── Vitfix Signal — constat Signal'Eau : règles des liens d'invitation de l'autre partie ───────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 3. Le résident qui a signalé une fuite remplit sa partie du constat (la A, ou la
// B quand la fuite vient de chez lui), puis crée un lien pour l'autre partie : le voisin (lien transmis par le téléphone
// du résident) ou, fuite venue des parties communes, le syndic (invitation par e-mail). L'invité remplit et signe sa
// partie sans compte ; le résident reprend la réponse avec sa clé de suivi. Table signalements_qr_constat_liens
// (migration 20261209), clé service seule.
// Ce que garde le serveur (conception § 5.2 ; audit de sécurité du lot 2, M3) : l'instantané = ce que l'invité voit du
// constat avant de signer, rien de plus, SANS signature ni photo ni adresse web ; la réponse de l'invité = ses réponses
// et sa signature (un vrai PNG aux dimensions de la zone de signature). Tailles mesurées comme la base : octets
// du texte du jsonb (octet_length(x::text)), qui met une espace après chaque « : » et chaque « , ».
//
// Module pur, partagé par le navigateur et le serveur : bornes, schémas des corps, instantané, mesure de taille.

import { z } from 'zod'
import {
  DENSITE_SIGNATURE_MAX, FORMAT_JETON_LIEN_CONSTAT, FORMAT_PREUVE_CONSTAT_QR, PREUVE_LONGUEUR_MAX, ROLES_LIEN_CONSTAT,
  reponseSignatureOuPhoto, type RoleLienConstatQr,
} from '@/lib/vitfixsignal/constat-dde/formes'
import { UNE_LIGNE_SANS_CONTROLE_QR, retirerInvisiblesQr } from '@/lib/vitfixsignal/regles-saisie'
import {
  etapesDeclareesSignalEau, etapesPartieInvitee, partieAutre, reponsesVisiblesSignalEau, type PartieSignalEau, type ValeursSignalEau,
} from '@/lib/vitfixsignal/signaleau/modele'

// Formes communes (rôles, jeton, signature ou photo) : lib/vitfixsignal/constat-dde/formes.ts, sans dépendance, pour la
// page publique ; rendues ici sous les mêmes noms.
export { FORMAT_JETON_LIEN_CONSTAT, ROLES_LIEN_CONSTAT, reponseSignatureOuPhoto, type RoleLienConstatQr }

/** Validité d'un lien, depuis sa création (contrainte expire_le <= cree_le + 30 jours de la base). */
export const DUREE_LIEN_CONSTAT_JOURS = 30
/** Instantané montré à l'invité : octets du texte du jsonb, au plus (contrainte de la base). */
export const TAILLE_MAX_INSTANTANE = 20_000
/** Réponse de l'invité, signature comprise : octets du texte du jsonb, au plus (contrainte de la base). */
export const TAILLE_MAX_REPONSE = 80_000
/** Liens créés au plus pour un même signalement (annulés et repris compris, jusqu'à leur purge, à l'expiration). */
export const LIENS_MAX_PAR_SIGNALEMENT = 3
/**
 * Plafonds de volume (vague de correction du lot 1, 10/12/2026) : liens créés au plus pour une copropriété sur 24 heures
 * glissantes (tous rôles, annulés et repris compris, comptés en base), et pour tout le service par jour.
 */
export const LIENS_MAX_PAR_COPROPRIETE_JOUR = 30
export const LIENS_MAX_DU_SERVICE_JOUR = 500
/**
 * Invitations du syndic (rôle « syndic », un e-mail chacune) : une par signalement au plus (annulées comprises, jusqu'à
 * leur purge), et cinq par copropriété sur une heure glissante. Le budget d'e-mails des signalements (RG-06 ter) ne les
 * compte pas : sans ces plafonds, chaque preuve de dépôt (valable 30 jours) ferait partir trois e-mails au cabinet.
 */
export const LIENS_SYNDIC_MAX_PAR_SIGNALEMENT = 1
export const LIENS_SYNDIC_MAX_PAR_COPROPRIETE_HEURE = 5
/** Invitations du syndic au plus pour toutes les copropriétés d'un cabinet, par heure (10/12/2026). */
export const LIENS_SYNDIC_MAX_PAR_CABINET_HEURE = 20
/** Nom du résident montré à l'invité (contrainte char_length <= 120 de la base). */
export const CREATEUR_NOM_MAX = 120

const PARTIES_SIGNALEAU = ['A', 'B'] as const satisfies readonly PartieSignalEau[]
/** Actions du résident sur son lien (route de suivi). */
export const ACTIONS_SUIVI_LIEN_CONSTAT = ['lire', 'reprise', 'annuler'] as const

// ── Réponses reçues ──
/** Clé d'une réponse : celles du modèle (s_adr, a_nom, n_infil_t, origin…), minuscules, chiffres et « _ ». */
const FORMAT_CLE_REPONSE = /^[a-z][a-z0-9_]{0,39}$/
const REPONSES_MAX = 200
/** Réponse en texte, au plus (caractères) : l'écran du constat borne ses champs à cette longueur (tâche 12). */
export const TEXTE_REPONSE_MAX = 2_000
const CHOIX_MAX = 20
const CHOIX_LONGUEUR_MAX = 100

/**
 * Moitié isolée d'un caractère hors du plan de base : moitié haute sans moitié basse après elle, ou moitié basse sans
 * moitié haute avant elle (sans retour arrière ni « lookbehind », pour tous les navigateurs).
 */
const DEMI_CARACTERE_ISOLE = /[\ud800-\udbff](?![\udc00-\udfff])|(?:^|[^\ud800-\udbff])[\udc00-\udfff]/

/**
 * Texte que la base peut garder dans un jsonb : ni caractère nul (refusé par PostgreSQL), ni moitié isolée d'un
 * caractère hors du plan de base (JSON invalide pour lui). Sinon la base refuserait la ligne : une erreur 500.
 */
export const texteStockableQr = (texte: string): boolean => !texte.includes('\u0000') && !DEMI_CARACTERE_ISOLE.test(texte)

/**
 * Réponses du résident SANS celles de la partie invitée (clés `a_` ou `b_`) ni rien qui ressemble à une signature ou à
 * une photo. Les réponses reçues ne sont pas modifiées.
 */
function sansPartieInviteeNiImage(valeurs: ValeursSignalEau, partieInvitee: PartieSignalEau): ValeursSignalEau {
  const prefixe = `${partieInvitee.toLowerCase()}_`
  return Object.fromEntries(Object.entries(valeurs).filter(([cle, valeur]) => !cle.startsWith(prefixe) && !reponseSignatureOuPhoto(cle, valeur)))
}

/** Ordre des clés, code par code, sans réglage de langue : même empreinte sur tout appareil. */
const parCle = ([a]: readonly [string, unknown], [b]: readonly [string, unknown]): number => Number(a > b) - Number(a < b)

/**
 * Projection de ce que la personne invitée voit du constat avant de signer (arbitrages 41 à 44) : [clé, réponse] des
 * champs affichés des étapes déclarées (etapesDeclareesSignalEau), sans les réponses de sa partie, sans les réponses
 * vides (règle de la saisie), triés par clé. Seul périmètre du bloc des déclarations de sa page, du retrait de sa
 * signature importée, de l'empreinte du lien et de l'instantané gardé en ligne (instantanePourLien) : « Fait à »,
 * « Le », une réponse masquée, une signature ou une photo n'en font pas partie ; une réponse qui montre ou masque un
 * champ la change.
 */
export function projectionPourLien(valeurs: ValeursSignalEau, partieInvitee: PartieSignalEau): Array<[string, ValeursSignalEau[string]]> {
  const gardees = sansPartieInviteeNiImage(valeurs, partieInvitee)
  return reponsesVisiblesSignalEau(etapesDeclareesSignalEau(partieInvitee, gardees), gardees).sort(parCle)
}

/** Réponses qui ne sont pas des questions, gardées avec la projection : l'origine du dégât et la partie du résident. */
const CLES_HORS_QUESTIONS = ['origin', 'me'] as const

/**
 * Instantané d'un lien : ce qui part au serveur, y est gardé, puis est rendu à la personne invitée. C'est la projection
 * (projectionPourLien : ce qu'elle voit avant de signer, rien de plus), avec l'origine du dégât (`origin` : libellés
 * des étapes, rôle autorisé) et la partie du résident (`me` : la partie invitée est l'autre). Une réponse masquée
 * (adresse du propriétaire après « propriétaire », tiers après « non »…), « Fait à » et « Le » n'y sont jamais (audit
 * de sécurité du lot 2, M3 : minimisation). Même fonction dans le navigateur et sur le serveur ; l'appliquer deux fois
 * ne change rien. Les réponses reçues ne sont pas modifiées.
 */
export function instantanePourLien(valeurs: ValeursSignalEau, partieInvitee: PartieSignalEau): ValeursSignalEau {
  const hors = CLES_HORS_QUESTIONS.flatMap((cle): Array<[string, string]> => {
    const valeur = valeurs[cle]
    return typeof valeur === 'string' && valeur !== '' && !reponseSignatureOuPhoto(cle, valeur) ? [[cle, valeur]] : []
  })
  return Object.fromEntries([...projectionPourLien(valeurs, partieInvitee), ...hors])
}

/**
 * Empreinte de la projection, posée par le navigateur du résident quand la création du lien réussit et comparée à la
 * reprise de la réponse (arbitrages 42 et 44) : le texte canonique lui-même (JSON des paires triées, au plus de l'ordre
 * de l'instantané : TAILLE_MAX_INSTANTANE), calculé sur les réponses du résident, jamais sur l'instantané relu en base.
 */
export const empreintePourLien = (valeurs: ValeursSignalEau, partieInvitee: PartieSignalEau): string =>
  JSON.stringify(projectionPourLien(valeurs, partieInvitee))

/**
 * Ce que couvre la signature importée de la personne invitée a changé entre deux états du constat (arbitrages 40 et
 * 43) : la projection (ce qu'elle a lu), ou les réponses de sa partie telles qu'elle les a envoyées (champs affichés de
 * ses étapes, non vides). « Fait à », « Le » et une réponse masquée qui le reste n'y changent rien.
 */
export function contenuSigneChange(partieInvitee: PartieSignalEau, avant: ValeursSignalEau, apres: ValeursSignalEau): boolean {
  const contenu = (v: ValeursSignalEau): string =>
    JSON.stringify([projectionPourLien(v, partieInvitee), reponsesVisiblesSignalEau(etapesPartieInvitee(partieInvitee, v), v)])
  return contenu(avant) !== contenu(apres)
}

/**
 * Le voisin peut toujours être invité ; le syndic seulement quand la fuite vient des parties communes, où il est la
 * partie B (au nom du syndicat des copropriétaires) : un résident qui se déclare partie B ne peut pas l'inviter.
 */
export function roleLienAutorise(role: RoleLienConstatQr, valeurs: ValeursSignalEau): boolean {
  if (role === 'syndic') return valeurs.origin === 'communes' && partieAutre(valeurs) === 'B'
  return role === 'voisin'
}

// ── Taille, comme la base la mesure ──
const encodeur = new TextEncoder()
const octets = (texte: string): number => encodeur.encode(texte).length
/** Objet ou liste : accolades ou crochets, éléments, et « , » (deux octets) entre deux éléments. */
const enveloppe = (tailles: readonly number[]): number => 2 + tailles.reduce((total, t) => total + t, 0) + 2 * Math.max(0, tailles.length - 1)

/**
 * Octets du texte que PostgreSQL rend pour cette valeur en jsonb (octet_length(x::text), contraintes de taille de la
 * migration 20261209) : JSON en UTF-8, avec une espace après chaque « : » et chaque « , ». Plus strict que
 * JSON.stringify d'un octet par séparateur. Pour les valeurs que ces routes reçoivent (textes, booléens, listes,
 * objets ; null) ; une propriété `undefined` est omise, comme en JSON.
 */
export function tailleJsonEnBaseQr(valeur: unknown): number {
  if (Array.isArray(valeur)) return enveloppe(valeur.map(tailleJsonEnBaseQr))
  if (valeur !== null && typeof valeur === 'object') {
    return enveloppe(Object.entries(valeur)
      .filter(([, v]) => v !== undefined)
      .map(([cle, v]) => octets(JSON.stringify(cle)) + 2 + tailleJsonEnBaseQr(v)))
  }
  return octets(JSON.stringify(valeur) ?? 'null')
}

// ── Schémas des corps ──
/**
 * Texte saisi par le résident ou par l'invité : ses caractères invisibles (regles-saisie.ts) sont retirés AVANT les
 * contrôles de `regle` (longueur comprise) ; c'est le texte nettoyé qui est gardé, montré et envoyé (vague de correction
 * du lot 1, 10/12/2026). Une valeur qui n'est pas un texte est refusée.
 */
export const texteSansInvisiblesQr = <T extends z.ZodType<string, string>>(regle: T) => z.string().transform(retirerInvisiblesQr).pipe(regle)

const texteReponseSchema = (max: number) => texteSansInvisiblesQr(z.string().max(max).refine(texteStockableQr, { message: 'caractère refusé' }))

/**
 * Une ligne de texte saisie (nom, téléphone, assureur…), `max` caractères au plus : caractères invisibles retirés,
 * espaces de bord aussi, puis ni vide, ni saut de ligne, ni caractère de contrôle. Seule copie de cette règle, pour le
 * nom du résident (lien) et pour la demande de devis (devis.ts).
 */
export const texteUneLigneQr = (max: number) => texteSansInvisiblesQr(z.string().trim().min(1).max(max)
  .refine((v) => UNE_LIGNE_SANS_CONTROLE_QR.test(v) && texteStockableQr(v), { message: 'une ligne, sans caractère de contrôle' }))

/** Ce qui fait d'un texte une adresse web cliquable dans un e-mail ou une page : cherché sans tenir compte de la casse. */
const MARQUES_ADRESSE_WEB: readonly string[] = ['://', 'www.']
/** Message du refus d'une adresse web (nom du résident, réponse de l'instantané) : l'écran y reconnaît ce refus. */
export const REFUS_ADRESSE_WEB = 'aucune adresse web'

/** Le texte (déjà sans caractère invisible) ne porte-t-il aucune adresse web ? */
const sansAdresseWeb = (texte: string): boolean => {
  const minuscules = texte.toLowerCase()
  return !MARQUES_ADRESSE_WEB.some((marque) => minuscules.includes(marque))
}

/**
 * Réponses du constat : texte, case cochée, ou liste des réponses d’un champ à plusieurs choix ; ni signature ni photo.
 * Exporté pour l’écran (lecture de l’instantané par la page de l’invité, api-liens.ts).
 */
export const valeursSignalEauSchema = z.record(
  z.string().regex(FORMAT_CLE_REPONSE),
  z.union([texteReponseSchema(TEXTE_REPONSE_MAX), z.boolean(), z.array(texteReponseSchema(CHOIX_LONGUEUR_MAX)).max(CHOIX_MAX)]),
)
  .refine((v) => Object.keys(v).length <= REPONSES_MAX, { message: `${REPONSES_MAX} réponses au plus` })
  .refine((v) => !Object.entries(v).some(([cle, valeur]) => reponseSignatureOuPhoto(cle, valeur)), { message: 'ni signature ni photo' })

/**
 * Instantané reçu à la création d'un lien : les réponses du résident, montrées à l'invité sous l'en-tête du cabinet.
 * Aucun de ses textes (réponse libre, choix d'une liste) ne porte d'adresse web (« :// » ou « www. », quelle que soit la
 * casse, caractères invisibles déjà retirés) : une réponse ne doit pas servir à glisser un lien sous cet en-tête (audit
 * de sécurité du lot 2, B5). Le refus nomme la réponse concernée (chemin `instantane.<clé>`).
 */
const instantaneSchema = valeursSignalEauSchema.superRefine((v, ctx) => {
  for (const [cle, valeur] of Object.entries(v)) {
    const textes = typeof valeur === 'string' ? [valeur] : Array.isArray(valeur) ? valeur : []
    if (!textes.every(sansAdresseWeb)) ctx.addIssue({ code: 'custom', path: [cle], message: REFUS_ADRESSE_WEB })
  }
})

/**
 * Création d'un lien (POST /api/vitfixsignal/constat/liens). `partie` : la partie invitée, forcément l'autre que celle
 * du résident (partieAutre de l'instantané) ; `createurNom` : nom du résident montré à l'invité et écrit dans l'e-mail
 * au syndic, une ligne, sans adresse web (« :// » ou « www. », quelle que soit la casse : un nom n'en porte pas, et il
 * ne doit pas servir à glisser un lien sous l'en-tête du cabinet) ; même refus pour chaque réponse de l'instantané.
 * Textes (nom, réponses) gardés sans leurs caractères invisibles.
 */
export const creationLienSchema = z.strictObject({
  preuve: z.string().max(PREUVE_LONGUEUR_MAX),
  role: z.enum(ROLES_LIEN_CONSTAT),
  partie: z.enum(PARTIES_SIGNALEAU),
  createurNom: texteUneLigneQr(CREATEUR_NOM_MAX).refine(sansAdresseWeb, { message: REFUS_ADRESSE_WEB }),
  instantane: instantaneSchema,
}).superRefine((v, ctx) => {
  if (v.partie !== partieAutre(v.instantane)) {
    ctx.addIssue({ code: 'custom', path: ['partie'], message: 'partie invitée : l’autre partie que celle du résident' })
  }
})
export type CreationLienQr = z.infer<typeof creationLienSchema>

/** Signature tracée au doigt : image PNG en data URL (base64 sans espace). */
const FORMAT_SIGNATURE_PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/
const PREFIXE_SIGNATURE_PNG = 'data:image/png;base64,'

/**
 * Dimensions d'une signature, au plus (pixels). La zone où elle est tracée (SignatureConstatDdeQr) fait 112 px de haut
 * et, au plus, la largeur de l'outil (480 px), multipliés par la densité de l'écran (4 au plus sur un téléphone, bornée
 * par la zone à DENSITE_SIGNATURE_MAX) ; l'image est rognée au tracé, jamais agrandie. Plafond : cette zone à la densité
 * la plus forte, soit 2400 × 560.
 */
export const SIGNATURE_LARGEUR_MAX = 480 * DENSITE_SIGNATURE_MAX
export const SIGNATURE_HAUTEUR_MAX = 112 * DENSITE_SIGNATURE_MAX

/** Les huit octets qui ouvrent tout fichier PNG. */
const ENTETE_PNG: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** Premier bloc d'un PNG : sa longueur (13) puis son nom, « IHDR ». */
const DEBUT_IHDR: readonly number[] = [0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]
/** En-tête et bloc IHDR complet (longueur, nom, 13 octets, contrôle) : 33 octets, soit 44 caractères de base64. */
const BASE64_DEBUT_PNG = 44
/** Types de couleur admis, à 8 bits par canal : gris (0), RVB (2), gris et transparence (4), RVBA (6, celui d'un canvas). */
const COULEURS_PNG_ADMISES: readonly number[] = [0, 2, 4, 6]

/** Entier de quatre octets, poids fort en tête (jamais négatif : pas d'opérateur binaire). */
const entier32 = (o: readonly number[], i: number): number => ((o[i] * 256 + o[i + 1]) * 256 + o[i + 2]) * 256 + o[i + 3]

/**
 * La signature est-elle un vrai PNG, aux dimensions d'une signature tracée dans la zone ? Lu dans ses 33 premiers
 * octets, sans décoder l'image : en-tête PNG, bloc IHDR en premier, largeur et hauteur de 1 pixel au plafond, 8 bits
 * par canal, type de couleur admis, compression et filtre du format, non entrelacé. Audit de sécurité du lot 2, B4 :
 * l'étiquette « image/png » seule laissait passer un autre fichier, ou une image démesurée (bombe de décompression),
 * jusqu'à l'écran et au PDF du résident. Même contrôle sur le serveur (réponse de l'invité) et dans le navigateur
 * (réponse relue au suivi, avant tout affichage). Ne lève jamais.
 */
export function signaturePngAdmiseQr(image: string): boolean {
  if (!FORMAT_SIGNATURE_PNG.test(image)) return false
  const debut = image.slice(PREFIXE_SIGNATURE_PNG.length, PREFIXE_SIGNATURE_PNG.length + BASE64_DEBUT_PNG)
  if (debut.length < BASE64_DEBUT_PNG || debut.includes('=')) return false
  let binaire: string
  try {
    binaire = atob(debut)
  } catch {
    // Base64 illisible : ce n'est pas une image.
    return false
  }
  const o = Array.from(binaire, (c) => c.charCodeAt(0))
  if (!ENTETE_PNG.every((octet, i) => o[i] === octet) || !DEBUT_IHDR.every((octet, i) => o[8 + i] === octet)) return false
  const largeur = entier32(o, 16)
  const hauteur = entier32(o, 20)
  const [profondeur, couleur, compression, filtre, entrelacement] = o.slice(24, 29)
  return largeur >= 1 && largeur <= SIGNATURE_LARGEUR_MAX && hauteur >= 1 && hauteur <= SIGNATURE_HAUTEUR_MAX
    && profondeur === 8 && COULEURS_PNG_ADMISES.includes(couleur) && compression === 0 && filtre === 0 && entrelacement === 0
}

/** Réponse de l'invité : ses réponses et sa signature (la route garde seulement les clés de sa partie). */
export const reponseLienSchema = z.strictObject({
  valeurs: valeursSignalEauSchema,
  signature: z.string().max(TAILLE_MAX_REPONSE).refine(signaturePngAdmiseQr, { message: 'signature : image PNG de la zone de signature' }),
})
export type ReponseLienQr = z.infer<typeof reponseLienSchema>

/**
 * Jeton reçu dans le corps d'une route de l'invité : un texte borné. Sa forme (FORMAT_JETON_LIEN_CONSTAT) est contrôlée
 * par les règles du serveur, qui répondent 404 sans requête à la base (jamais 400 : rien ne distingue un jeton mal formé
 * d'un jeton inconnu).
 */
const jetonRecuSchema = z.string().max(PREUVE_LONGUEUR_MAX)

/**
 * Identifiant du cabinet lu dans le chemin de la page de l'invité (/<identifiant>/constat/) : un texte borné. Comme pour
 * le jeton, sa forme est contrôlée par les règles du serveur (hors forme : 404, sans requête) ; le serveur ne sert un
 * lien qu'à la page de son cabinet (correction du tour 1 de la tâche 14).
 */
const identifiantRecuSchema = z.string().max(100)

/**
 * Lecture d'un lien par l'invité (POST /api/vitfixsignal/constat/liens/lire) : son jeton, lu dans le fragment de
 * l'adresse de sa page, envoyé dans le corps et jamais dans une adresse, et l'identifiant du chemin de cette page.
 */
export const lectureLienSchema = z.strictObject({ jeton: jetonRecuSchema, identifiant: identifiantRecuSchema })

/** Réponse de l'invité (POST /api/vitfixsignal/constat/liens/reponse) : son jeton, l'identifiant du chemin, sa réponse. */
export const reponseInviteLienSchema = z.strictObject({ jeton: jetonRecuSchema, identifiant: identifiantRecuSchema, reponse: reponseLienSchema })

/** Suivi d'un lien par le résident : identifiant de la ligne, clé de suivi, action. */
export const suiviLienSchema = z.strictObject({
  id: z.uuid(),
  suivi: z.string().regex(FORMAT_JETON_LIEN_CONSTAT),
  action: z.enum(ACTIONS_SUIVI_LIEN_CONSTAT),
})
export type SuiviLienQr = z.infer<typeof suiviLienSchema>

/**
 * La preuve de signalement gardée par l'écran vaut-elle encore ? Lit l'expiration (troisième segment, en secondes) sans
 * vérifier la signature : sert à l'affichage seulement, le serveur vérifie. Valable jusqu'à la seconde d'expiration
 * comprise ; `maintenant` en millisecondes (Date.now() par défaut ; illisible → non valable).
 */
export function preuveConstatEncoreValide(preuve: string | null, maintenant: number = Date.now()): boolean {
  if (typeof preuve !== 'string' || !FORMAT_PREUVE_CONSTAT_QR.test(preuve)) return false
  const expireLe = Number(preuve.split('.')[2]) * 1000
  return Number.isFinite(maintenant) && maintenant <= expireLe
}
