// ── Vitfix Signal — constat Signal'Eau : invitation du syndic et demande de devis, par e-mail ───────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 4. Module serveur (il importe Resend par email.ts). Quand la fuite vient des
// parties communes, le résident qui a rempli la partie A du constat invite le syndic : l'e-mail part aux adresses de
// réception de la copropriété (lib/vitfixsignal/constat-dde/serveur-liens.ts les choisit), avec le lien de la partie B
// (/<identifiant>/constat/#<jeton>, jeton après le « # »). Le lien n'est jamais rendu au résident : seul cet e-mail
// le porte.
// Ce que l'e-mail contient, et rien d'autre (décision du 10/12/2026) : nom du cabinet, nom de la copropriété, numéro du
// signalement, nom déclaré par la personne qui invite (personne ne l'a vérifié : l'e-mail le dit, vague de correction du lot 1),
// lien, date d'expiration (jj/mm/aaaa, heure de Paris), ce que cette personne indique (la fuite vient des parties
// communes : jamais donné comme un fait, relecture juridique de la tâche 16, B5) et ce que le destinataire (le cabinet
// qui gère l'immeuble) peut faire sans y être obligé : remplir la partie B au nom du syndicat des copropriétaires et
// signer.
// Aucune réponse du constat (ni adresse, ni téléphone, ni assureur, ni dommages). Français seul (le constat n'existe
// qu'en français). Tout ce qui vient de la base ou du résident est échappé. Vouvoiement, formule d'appel « Madame,
// Monsieur, » et formule de politesse finale (relecture du 10/12/2026), sans remerciement. Le cabinet « gère
// l'immeuble » : jamais appelé « syndic » (il peut être administrateur provisoire, relecture juridique du 07/12/2026).
// Envoi : un message par adresse (envoyerParLotQr : personne ne voit les autres adresses, aucun texte du service
// d'e-mail ni adresse au journal) ; ni adresse de réponse, ni pièce jointe, ni image.
// Ce que le résident a saisi (son nom, les champs de la demande de devis) est écrit sans ses caractères invisibles
// (lib/vitfixsignal/regles-saisie.ts), dans l'objet comme dans le corps.
// Tâche 7 (demande de devis, décisions du 10/12/2026) : un message à l'adresse de contact de la société Vitfix
// (ADRESSE_DEVIS_VITFIX_QR), réponse au résident s'il a donné une adresse e-mail valide (EMAIL_DEVIS_SCHEMA). Objet
// « Demande de devis – dégât des eaux – <ville ou adresse> », sur une ligne. Corps : les seuls champs du formulaire
// (lib/vitfixsignal/constat-dde/devis.ts, sans la preuve) et le numéro du signalement ; ni cabinet, ni copropriété, ni
// donnée de l'autre partie, ni lien, ni pièce jointe. Même ton que l'invitation, sans remerciement.

import { CONTACT_EMAIL } from '@/lib/constants'
import type { EmailResult } from '@/lib/email'
import { logger } from '@/lib/logger'
import { texteSurUneLigne } from '@/lib/sanitize'
import { EMAIL_DEVIS_SCHEMA, type DemandeDevisQr } from '@/lib/vitfixsignal/constat-dde/devis'
import { blocDescription, cadreEmailQr, echapperHtml, envoyerParLotQr, ligne, resumeErreurEnvoiQr } from '@/lib/vitfixsignal/email'
import { retirerInvisiblesQr } from '@/lib/vitfixsignal/regles-saisie'

export interface ParametresInvitationSyndicConstatQr {
  cabinetNom: string
  coproprieteNom: string
  /** Numéro du signalement tel que le cabinet le lit (numeroSignalementQr). */
  numeroSignalement: string
  /** Nom que le résident a donné dans le constat : déclaré, jamais vérifié. */
  createurNom: string
  /** https://vitfix.io/<identifiant>/constat/#<jeton> (urlConstatCabinetQr). */
  lien: string
  expireLe: Date
}

/** Jour civil de Paris au format jj/mm/aaaa (les immeubles sont en France ; le serveur Cloudflare est en UTC). */
const JOUR_PARIS_QR = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' })

function jourParisJjMmAaaa(date: Date): string {
  const parties = JOUR_PARIS_QR.formatToParts(date)
  const partie = (type: Intl.DateTimeFormatPartTypes) => parties.find((p) => p.type === type)?.value ?? ''
  return `${partie('day')}/${partie('month')}/${partie('year')}`
}

/** Paragraphe du corps (contenu déjà échappé). */
const paragraphe = (texte: string, marge = '0 0 14px') => `<p style="margin:${marge};font-size:15px;line-height:1.55;color:#0D0D0D;">${texte}</p>`

/** Texte saisi par le résident, prêt pour le corps : sans caractères invisibles, puis échappé. */
const saisieEchappee = (texte: string): string => echapperHtml(retirerInvisiblesQr(texte))

/** Formule de politesse finale des e-mails du constat (vouvoiement, relecture du 10/12/2026). */
const FORMULE_POLITESSE = 'Veuillez agréer, Madame, Monsieur, nos salutations distinguées.'

/**
 * Invitation du syndic. Objet : « Constat amiable dégât des eaux à compléter – signalement <numéro> » (texte brut).
 * Corps : qui invite (une personne, à partir de quel signalement et pour quelle copropriété, le cabinet qui gère
 * l'immeuble), le nom qu'elle a déclaré (présenté comme tel : personne ne l'a vérifié, il ne commence aucune phrase), ce
 * qu'elle indique (parties communes), ce que le cabinet peut faire (partie B au nom du syndicat des copropriétaires,
 * signature) sans y être obligé, ce qu'il verra et à qui iront ses réponses, bouton du lien, date d'expiration, formule
 * de politesse. Seul lien : le bouton. Relecture juridique de la tâche 16 (B5) : rien de ce que la personne déclare
 * n'est donné comme un fait, et rien du constat n'est envoyé par cet e-mail.
 */
export function templateInvitationSyndicConstatQr(p: ParametresInvitationSyndicConstatQr): { subject: string; html: string } {
  const e = echapperHtml
  const corps = `${paragraphe('Madame, Monsieur,')}
          ${paragraphe(`Une personne a rempli la partie A d’un constat amiable dégât des eaux, à partir du signalement n° ${e(p.numeroSignalement)} (copropriété <strong>${e(p.coproprieteNom)}</strong>). Elle invite <strong>${e(p.cabinetNom)}</strong>, qui gère l’immeuble, à remplir la partie B.`)}
          ${paragraphe(`Nom déclaré par cette personne : <strong>${saisieEchappee(p.createurNom)}</strong>.`)}
          ${paragraphe('Elle indique que la fuite vient des parties communes. Vous pouvez remplir la partie B au nom du syndicat des copropriétaires et signer le constat. Rien ne vous y oblige : vous pouvez aussi lui demander un constat imprimé.')}
          ${paragraphe('Avant de signer, vous verrez ce qu’elle a déclaré. Vos réponses et votre signature lui seront remises.')}
          <p style="margin:20px 0;">
            <a href="${e(p.lien)}" style="display:inline-block;background:#FFD600;color:#0D0D0D;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">Remplir la partie B</a>
          </p>
          ${paragraphe(`Ce lien expire le ${e(jourParisJjMmAaaa(p.expireLe))}.`)}
          ${paragraphe(FORMULE_POLITESSE, '0')}`
  const html = cadreEmailQr({
    langue: 'fr',
    titreHtml: 'Constat amiable à compléter',
    corpsHtml: corps,
    piedHtml: 'Vitfix Signal. Cet e-mail a été envoyé automatiquement.',
  })
  return { subject: `Constat amiable dégât des eaux à compléter – signalement ${p.numeroSignalement}`, html }
}

/**
 * Envoie l'invitation, un message par adresse (un seul appel du service, renvoi un par un si le lot est refusé). Réussite
 * dès qu'un message est parti (le syndic a reçu le lien) ; refus partiel : avertissement fait de nombres seulement.
 * Échec (aucune adresse, ou tout refusé) : `error` fait de nombres, jamais une adresse ni le texte du service. Ne lève
 * jamais.
 */
export async function envoyerInvitationSyndicConstatQr(
  p: ParametresInvitationSyndicConstatQr & { destinataires: readonly string[] },
): Promise<EmailResult> {
  if (p.destinataires.length === 0) return { success: false, error: 'aucun destinataire' }
  const { subject, html } = templateInvitationSyndicConstatQr(p)
  const bilan = await envoyerParLotQr(p.destinataires.map((to) => ({ to, subject, html, tags: [{ name: 'type', value: 'vitfixsignal-constat-syndic' }] })))
  if (bilan.envoyes === 0) return { success: false, error: resumeErreurEnvoiQr(bilan) ?? 'aucun envoi' }
  if (bilan.refuses > 0) logger.warn('[VITFIX SIGNAL] invitation du syndic : une partie des envois refusée', { refuses: bilan.refuses, total: bilan.total })
  return { success: true }
}

// ── Demande de devis adressée à Vitfix (tâche 7) ─────────────────────────────

/** Adresse de contact de la société Vitfix (déjà publique : page et route de contact), qui reçoit les demandes de devis. */
export const ADRESSE_DEVIS_VITFIX_QR = CONTACT_EMAIL

/** Ce que porte l'e-mail : les champs du formulaire, sans la preuve, et le numéro du signalement. */
export type ParametresDemandeDevisQr = Omit<DemandeDevisQr, 'preuve'> & {
  /** Numéro du signalement tel que le cabinet le lit (numeroSignalementQr). */
  numeroSignalement: string
}

const OBJET_DEVIS = 'Demande de devis – dégât des eaux'
/** Longueur maximale du lieu dans l'objet (ville, ou adresse coupée), « … » compris. */
const LIEU_OBJET_DEVIS_MAX = 80
const CODE_POSTAL = /^\d{5}$/
const PONCTUATION_FINALE = new Set([',', ';', ':'])
/**
 * Ville d'une adresse tenue sur une ligne, quand c'est simple et fiable : après la dernière virgule, les mots qui
 * suivent le dernier code postal à cinq chiffres (« 12 rue Fictive, 75000 Paris » → « Paris »). Null sinon (aucun code
 * postal, ou rien qui ressemble à un nom après lui).
 */
function villeDeLAdresse(adresse: string): string | null {
  const mots = (adresse.split(',').at(-1) ?? '').split(' ').filter(Boolean)
  const rang = mots.findLastIndex((mot) => CODE_POSTAL.test(mot))
  const ville = rang < 0 ? '' : mots.slice(rang + 1).join(' ')
  return /\p{L}/u.test(ville) ? ville : null
}

/**
 * Texte de `max` caractères au plus, « … » compris : coupé à la fin d'un mot quand la coupe garde au moins la moitié du
 * texte permis (ponctuation finale retirée), sinon net ; jamais au milieu d'un caractère hors du plan de base.
 */
function couperProprement(texte: string, max: number): string {
  const caracteres = Array.from(texte)
  if (caracteres.length <= max) return texte
  const debut = caracteres.slice(0, max - 1).join('')
  const espace = debut.lastIndexOf(' ')
  let coupe = (espace >= (max - 1) / 2 ? debut.slice(0, espace) : debut).trimEnd()
  while (PONCTUATION_FINALE.has(coupe.slice(-1))) coupe = coupe.slice(0, -1).trimEnd()
  return `${coupe}…`
}

/**
 * Lieu de l'objet : la ville si l'adresse saisie la donne simplement, sinon l'adresse entière ; toujours sur une ligne
 * (sauts de ligne, tabulations et caractères de contrôle deviennent une espace : aucune injection d'en-tête), sans
 * caractère invisible (retirés : ils peuvent retourner ou masquer le texte de l'objet), espaces resserrées,
 * 80 caractères au plus.
 */
export function lieuDemandeDevisQr(adresse: string): string {
  const ligneUnique = retirerInvisiblesQr(texteSurUneLigne(adresse)).split(/\s+/).filter(Boolean).join(' ')
  return couperProprement(villeDeLAdresse(ligneUnique) ?? ligneUnique, LIEU_OBJET_DEVIS_MAX)
}

/** Adresse e-mail du résident si le schéma Zod `email` l'accepte, null sinon : seule celle-ci sert de réponse. */
function adresseReponseDevis(email: string | undefined): string | null {
  return typeof email === 'string' && EMAIL_DEVIS_SCHEMA.safeParse(email).success ? email : null
}

/**
 * Demande de devis. Objet : « Demande de devis – dégât des eaux – <ville ou adresse> » (texte brut, une ligne). Corps :
 * la demande et le numéro du signalement, les coordonnées (e-mail et assureur seulement s'ils sont donnés ; jamais de n° de contrat),
 * les dommages, comment répondre, formule de politesse. Aucun lien, aucune image ; valeurs sans caractères invisibles,
 * échappées. Ne lit que les champs nommés : une propriété en trop (preuve, réponse de l'autre partie) n'y entre jamais.
 */
export function templateDemandeDevisQr(p: ParametresDemandeDevisQr): { subject: string; html: string } {
  const e = saisieEchappee
  const surPlusieursLignes = (texte: string) => e(texte).replace(/\r\n|\r|\n/g, '<br/>')
  const email = adresseReponseDevis(p.email)
  const lignes = [
    ligne('Nom', e(p.nom)),
    ligne('Téléphone', e(p.telephone)),
    email ? ligne('E-mail', e(email)) : '',
    ligne('Adresse', surPlusieursLignes(p.adresse)),
    p.assureur ? ligne('Assureur', e(p.assureur)) : '',
  ].join('')
  const reponse = email
    ? 'Une réponse à cet e-mail est adressée directement au résident.'
    : 'Le résident n’a pas donné d’adresse e-mail : pour lui répondre, utilisez son numéro de téléphone.'
  const corps = `${paragraphe('Madame, Monsieur,')}
          ${paragraphe(`Un résident demande un devis pour réparer les dommages qu’un dégât des eaux a causés chez lui. Il a fait cette demande depuis le constat amiable de Vitfix Signal (signalement n° ${e(p.numeroSignalement)}).`)}
          <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${lignes}</table>
          ${blocDescription('Dommages', surPlusieursLignes(p.dommages))}
          ${paragraphe(reponse, '20px 0 14px')}
          ${paragraphe(FORMULE_POLITESSE, '0')}`
  const html = cadreEmailQr({
    langue: 'fr',
    titreHtml: 'Demande de devis',
    corpsHtml: corps,
    piedHtml: 'Vitfix Signal. Cet e-mail a été envoyé automatiquement.',
  })
  const lieu = lieuDemandeDevisQr(p.adresse)
  return { subject: lieu ? `${OBJET_DEVIS} – ${lieu}` : OBJET_DEVIS, html }
}

/**
 * Envoie la demande à ADRESSE_DEVIS_VITFIX_QR : un message (envoyerParLotQr, jamais sendEmail qui écrit l'erreur brute
 * du service dans la console), réponse au résident si son adresse est valide, ni pièce jointe ni copie. Échec :
 * `error` fait de nombres, jamais une donnée du résident ni le texte du service. Ne lève jamais.
 */
export async function envoyerDemandeDevisQr(p: ParametresDemandeDevisQr): Promise<EmailResult> {
  const { subject, html } = templateDemandeDevisQr(p)
  const replyTo = adresseReponseDevis(p.email)
  const bilan = await envoyerParLotQr([{
    to: ADRESSE_DEVIS_VITFIX_QR, subject, html, ...(replyTo ? { replyTo } : {}), tags: [{ name: 'type', value: 'vitfixsignal-constat-devis' }],
  }])
  if (bilan.envoyes === 0) return { success: false, error: resumeErreurEnvoiQr(bilan) ?? 'aucun envoi' }
  return { success: true }
}
