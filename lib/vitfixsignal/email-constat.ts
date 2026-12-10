// ── Vitfix Signal — constat Signal'Eau : invitation du syndic par e-mail ───────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 4. Module serveur (il importe Resend par email.ts). Quand la fuite vient des
// parties communes, le résident qui a rempli la partie A du constat invite le syndic : l'e-mail part aux adresses de
// réception de la copropriété (lib/vitfixsignal/constat-dde/serveur-liens.ts les choisit), avec le lien de la partie B
// (/<identifiant>/constat/<jeton>/). Le lien n'est jamais rendu au résident : seul cet e-mail le porte.
// Ce que l'e-mail contient, et rien d'autre (décision du 10/12/2026) : nom du cabinet, nom de la copropriété, numéro du
// signalement, nom du résident, lien, date d'expiration (jj/mm/aaaa, heure de Paris), et la phrase qui dit que la fuite
// vient des parties communes et que le syndic remplit la partie B au nom du syndicat des copropriétaires et signe.
// Aucune réponse du constat (ni adresse, ni téléphone, ni assureur, ni dommages). Français seul (le constat n'existe
// qu'en français). Tout ce qui vient de la base ou du résident est échappé. Vouvoiement, formule d'appel « Madame,
// Monsieur, » et formule de politesse finale (relecture du 10/12/2026), sans remerciement. Le cabinet « gère
// l'immeuble » : jamais appelé « syndic » (il peut être administrateur provisoire, relecture juridique du 07/12/2026).
// Envoi : un message par adresse (envoyerParLotQr : personne ne voit les autres adresses, aucun texte du service
// d'e-mail ni adresse au journal) ; ni adresse de réponse, ni pièce jointe, ni image.

import type { EmailResult } from '@/lib/email'
import { logger } from '@/lib/logger'
import { cadreEmailQr, echapperHtml, envoyerParLotQr, resumeErreurEnvoiQr } from '@/lib/vitfixsignal/email'

export interface ParametresInvitationSyndicConstatQr {
  cabinetNom: string
  coproprieteNom: string
  /** Numéro du signalement tel que le cabinet le lit (numeroSignalementQr). */
  numeroSignalement: string
  /** Nom que le résident a donné dans le constat. */
  createurNom: string
  /** https://vitfix.io/<identifiant>/constat/<jeton>/ (urlConstatCabinetQr). */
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

/**
 * Invitation du syndic. Objet : « Constat amiable dégât des eaux à compléter – signalement <numéro> » (texte brut).
 * Corps : qui l'envoie (le résident, pour quel signalement et quelle copropriété, au cabinet qui gère l'immeuble),
 * parties communes, partie B au nom du syndicat des copropriétaires et signature, bouton du lien, date d'expiration,
 * formule de politesse. Seul lien : le bouton.
 */
export function templateInvitationSyndicConstatQr(p: ParametresInvitationSyndicConstatQr): { subject: string; html: string } {
  const e = echapperHtml
  const paragraphe = (texte: string, marge = '0 0 14px') => `<p style="margin:${marge};font-size:15px;line-height:1.55;color:#0D0D0D;">${texte}</p>`
  const corps = `${paragraphe('Madame, Monsieur,')}
          ${paragraphe(`<strong>${e(p.createurNom)}</strong> a rempli la partie A d’un constat amiable dégât des eaux pour le signalement n° ${e(p.numeroSignalement)} (copropriété <strong>${e(p.coproprieteNom)}</strong>) et l’envoie à <strong>${e(p.cabinetNom)}</strong>, qui gère l’immeuble.`)}
          ${paragraphe('La fuite vient des parties communes. Vous êtes invité à remplir la partie B au nom du syndicat des copropriétaires et à signer le constat.')}
          <p style="margin:20px 0;">
            <a href="${e(p.lien)}" style="display:inline-block;background:#FFD600;color:#0D0D0D;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">Remplir la partie B</a>
          </p>
          ${paragraphe(`Ce lien expire le ${e(jourParisJjMmAaaa(p.expireLe))}.`)}
          ${paragraphe('Veuillez agréer, Madame, Monsieur, nos salutations distinguées.', '0')}`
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
