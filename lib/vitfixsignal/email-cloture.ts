// ── E-mail de clôture d'un signalement, au déclarant (décision du 07/12/2026) ───────────────────────────────
//
// Module serveur (il importe Resend par email.ts). Quand un signalement passe à « terminee » ou à « annulee », le
// déclarant est informé de la suite donnée à SON signalement, si le gestionnaire l'a demandé (case de l'écran) :
//   - « terminee » : le signalement est traité ; « annulee » : il est « clôturé sans intervention » (décision du
//     07/12/2026 : le déclarant ne lit jamais « classé sans suite », mot des écrans du gestionnaire), dit sans reproche
//     (un doublon ou une erreur sont cités comme exemples, jamais comme la raison de CE signalement) ;
//   - langue du signalement (FR ou PT), présentation de l'accusé de réception (email.ts) : logo du cabinet en pièce
//     jointe en ligne, copropriété, numéro, ligne de la politique de confidentialité du cabinet s'il en a une ;
//   - le NUMÉRO est le fil conducteur du premier e-mail à la clôture (décision du 07/12/2026) : numeroSignalementQr(id),
//     écrit « n° 5F2C9A1E » (« n.º » en portugais) dans l'objet comme dans le corps, exactement comme dans l'accusé de
//     réception. Un signalement rattaché garde SON numéro ; le corps dit à quel numéro il était rattaché ;
//   - plusieurs signalements de la même boîte clôturés par la même demande : UN message (serveur-cloture.ts), dont le
//     corps cite les autres numéros ;
//   - commentaire du gestionnaire : texte simple, échappé, retours à la ligne gardés, sous son intitulé ;
//   - ni bouton ni adresse de réponse (le déclarant n'a pas de compte) : si le problème revient (ou, pour un
//     signalement clôturé sans intervention, s'il persiste), il refait un signalement par le QR code.
// Ce message est la suite du signalement, finalité annoncée au dépôt (« recontacter le déclarant ») : ce n'est ni une
// diffusion d'informations sur l'immeuble ni de la prospection. Il ne porte donc ni lien de désinscription de la
// diffusion, ni publicité ; son seul lien possible est la politique de confidentialité du cabinet.
// Il ne reprend ni la description, ni le nom, ni le téléphone du déclarant : rien d'autre que ce qui identifie le
// signalement (numéro, copropriété, type, date du dépôt).
// Textes portugais proposés, à relire (H4), comme ceux de l'accusé.

import { sendEmail, type EmailResult } from '@/lib/email'
import { remplir } from '@/lib/coproprietaire/textes'
import { dateHeureParis } from '@/lib/vitfixsignal/affichage'
import { parLangue } from '@/lib/vitfixsignal/bilingue'
import type { StatutClotureQr } from '@/lib/vitfixsignal/cloture'
import {
  TEXTES_CONFIRMATION_QR, blocDescription, cadreEmailQr, echapperHtml, ligne, ligneInformationConfirmationQr, pieceJointeLogoQr,
  rangeeLogoEmailQr, type PolitiqueCabinetQr,
} from '@/lib/vitfixsignal/email'
import { numeroSignalementQr, type LangueSignalementQr, type LogoEmailCabinetQr, type SignalementQr } from '@/lib/vitfixsignal/types'

/** Textes propres à un statut de clôture. */
export interface TextesStatutClotureQr {
  sujet: string
  titre: string
  introduction: string
  explication: string
  /** Dernière phrase : comment signaler de nouveau (« revient » ; clôturé sans intervention : « persiste ou revient »). */
  revenir: string
}

export interface TextesClotureQr {
  terminee: TextesStatutClotureQr
  annulee: TextesStatutClotureQr
  recapitulatif: string
  rattache: string
  /** « n° {numero} » : la graphie du numéro, celle de l'objet. */
  numero: string
  /** Conjonction de la liste des numéros (« n° A, n° B et n° C »). */
  et: string
  /** Un autre signalement de la même boîte clôturé par la même demande ; plusieurs. */
  autreSignalement: string
  autresSignalements: string
  commentaire: string
}

/**
 * Textes de l'e-mail de clôture. Les libellés communs (Bonjour, Numéro, Copropriété, « ne répondez pas »…) sont ceux
 * de l'accusé de réception (TEXTES_CONFIRMATION_QR) : le déclarant retrouve les mêmes mots.
 */
export const TEXTES_CLOTURE_QR: Record<LangueSignalementQr, TextesClotureQr> = parLangue<TextesClotureQr>({
  terminee: parLangue<TextesStatutClotureQr>({
    sujet: {
      fr: 'Votre signalement n° {numero} est traité — {copropriete}',
      pt: 'A sua ocorrência n.º {numero} foi tratada — {copropriete}',
    },
    titre: { fr: 'Votre signalement est traité', pt: 'A sua ocorrência foi tratada' },
    introduction: {
      fr: 'Votre signalement n° {numero} pour la copropriété {copropriete} a été traité.',
      pt: 'A sua ocorrência n.º {numero} relativa ao condomínio {copropriete} foi tratada.',
    },
    explication: { fr: 'Il est maintenant clôturé.', pt: 'Está agora encerrada.' },
    revenir: {
      fr: 'Si le problème revient, vous pouvez déposer un nouveau signalement en scannant le QR code affiché dans l’immeuble.',
      pt: 'Se o problema voltar, pode registar uma nova ocorrência lendo o código QR afixado no prédio.',
    },
  }),
  annulee: parLangue<TextesStatutClotureQr>({
    sujet: {
      fr: 'Votre signalement n° {numero} est clôturé sans intervention — {copropriete}',
      pt: 'A sua ocorrência n.º {numero} foi encerrada sem intervenção — {copropriete}',
    },
    titre: { fr: 'Votre signalement est clôturé sans intervention', pt: 'A sua ocorrência foi encerrada sem intervenção' },
    introduction: {
      fr: 'Votre signalement n° {numero} pour la copropriété {copropriete} a été clôturé sans intervention.',
      pt: 'A sua ocorrência n.º {numero} relativa ao condomínio {copropriete} foi encerrada sem intervenção.',
    },
    // Sans reproche : des exemples, pas la raison de ce signalement ; et un remerciement.
    explication: {
      fr: 'C’est le cas, par exemple, quand le même problème a déjà été signalé par une autre personne ou quand un signalement a été enregistré par erreur. Merci d’avoir pris le temps de le signaler.',
      pt: 'É o caso, por exemplo, quando o mesmo problema já foi comunicado por outra pessoa ou quando uma ocorrência foi registada por engano. Obrigado por ter dedicado tempo a comunicá-la.',
    },
    // Rien n'a été fait : le problème peut être encore là.
    revenir: {
      fr: 'Si le problème persiste ou revient, vous pouvez déposer un nouveau signalement en scannant le QR code affiché dans l’immeuble.',
      pt: 'Se o problema persistir ou voltar, pode registar uma nova ocorrência lendo o código QR afixado no prédio.',
    },
  }),
  recapitulatif: { fr: 'Votre signalement', pt: 'A sua ocorrência' },
  rattache: {
    fr: 'Votre signalement était rattaché au n° {numero}, qui porte sur le même problème.',
    pt: 'A sua ocorrência estava associada à ocorrência n.º {numero}, relativa ao mesmo problema.',
  },
  numero: { fr: 'n° {numero}', pt: 'n.º {numero}' },
  et: { fr: 'et', pt: 'e' },
  autreSignalement: {
    fr: 'Ce message vaut aussi pour votre signalement {numeros}, clôturé en même temps.',
    pt: 'Esta mensagem aplica-se também à sua ocorrência {numeros}, encerrada ao mesmo tempo.',
  },
  autresSignalements: {
    fr: 'Ce message vaut aussi pour vos signalements {numeros}, clôturés en même temps.',
    pt: 'Esta mensagem aplica-se também às suas ocorrências {numeros}, encerradas ao mesmo tempo.',
  },
  commentaire: { fr: 'Message de l’administrateur de la copropriété', pt: 'Mensagem do administrador do condomínio' },
})

/** Objet : « Votre signalement n° 5F2C9A1E est traité — Parc Bois Fictif » (texte brut, pas de HTML). */
export function sujetClotureQr(numero: string, nomCopropriete: string, statut: StatutClotureQr, langue: LangueSignalementQr): string {
  return remplir(TEXTES_CLOTURE_QR[langue][statut].sujet, { numero, copropriete: nomCopropriete })
}

/** « n° A, n° B et n° C » (« n.º A e n.º B ») : la graphie de l'objet pour chaque numéro. */
function listeNumeros(numeros: readonly string[], t: TextesClotureQr): string {
  const ecrits = numeros.map((numero) => remplir(t.numero, { numero }))
  return ecrits.length < 2 ? ecrits.join('') : `${ecrits.slice(0, -1).join(', ')} ${t.et} ${ecrits.at(-1)}`
}

export interface ParametresClotureQr {
  copropriete: { nom: string }
  /** Le signalement clôturé ; sa langue est celle de la page publique du dépôt. */
  signalement: SignalementQr
  /** Statut de clôture qui vient d'être écrit (le gabarit ne lit pas signalement.statut). */
  statut: StatutClotureQr
  /**
   * Autres signalements de la même boîte clôturés par la même demande : ce message vaut pour eux aussi, leurs numéros
   * sont cités dans le corps (l'objet garde le numéro de `signalement`).
   */
  autresSignalementsIds?: readonly string[]
  /** Commentaire du gestionnaire, déjà nettoyé (nettoyerCommentaireClotureQr) ; absent ou vide : aucun bloc. */
  commentaire?: string | null
  /** Politique du cabinet (politiqueCabinetDeCoproprieteQr) : présente et bien formée, la ligne d'information et son lien. */
  politique?: PolitiqueCabinetQr | null
  /** Logo du cabinet (lireLogoEmailDeCoproprieteQr) : pièce jointe en ligne ; absent ou null : message sans image. */
  logo?: LogoEmailCabinetQr | null
}

/**
 * E-mail de clôture. Tout ce qui vient de la base ou du gestionnaire est échappé ; le commentaire est échappé PUIS ses
 * retours à la ligne deviennent <br/>. Aucun lien hors la politique du cabinet, aucune image hors son logo (cid).
 */
export function templateClotureQr({
  copropriete, signalement: s, statut, autresSignalementsIds = [], commentaire = null, politique = null, logo = null,
}: ParametresClotureQr): { subject: string; html: string } {
  const e = echapperHtml
  const t = TEXTES_CLOTURE_QR[s.langue]
  const commun = TEXTES_CONFIRMATION_QR[s.langue]
  const duStatut = t[statut]
  const numero = numeroSignalementQr(s.id)
  const paragraphe = (texte: string, marge = '0 0 14px') => `<p style="margin:${marge};font-size:15px;line-height:1.55;color:#0D0D0D;">${texte}</p>`
  const intertitre = (texte: string) => `<p style="margin:24px 0 6px;font-size:13px;font-weight:700;color:#555555;">${texte}</p>`
  const lignes = [
    ligne(commun.numero, `<strong>${e(numero)}</strong>`),
    ligne(commun.copropriete, e(copropriete.nom)),
    ligne(commun.type, e(s.typeIntervention)),
    ligne(commun.deposeLe, `${e(dateHeureParis(s.creeLe, s.langue))} ${commun.heureParis}`),
  ].join('')
  const rattache = s.signalementLieId
    ? `
          ${paragraphe(e(remplir(t.rattache, { numero: numeroSignalementQr(s.signalementLieId) })), '12px 0 0')}`
    : ''
  const autresNumeros = [...new Set(autresSignalementsIds.map((id) => numeroSignalementQr(id)))].filter((n) => n !== numero)
  const modeleAutres = autresNumeros.length === 1 ? t.autreSignalement : t.autresSignalements
  const autres = autresNumeros.length > 0
    ? `
          ${paragraphe(e(remplir(modeleAutres, { numeros: listeNumeros(autresNumeros, t) })), '12px 0 0')}`
    : ''
  const message = commentaire
    ? `
          ${blocDescription(e(t.commentaire), e(commentaire).replace(/\r?\n/g, '<br/>'))}`
    : ''

  const corps = `${paragraphe(commun.bonjour)}
          ${paragraphe(remplir(e(duStatut.introduction), { copropriete: `<strong>${e(copropriete.nom)}</strong>`, numero: `<strong>${e(numero)}</strong>` }), '0 0 4px')}
          ${paragraphe(e(duStatut.explication), '12px 0 0')}${rattache}${autres}${message}
          ${intertitre(e(t.recapitulatif))}
          <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${lignes}</table>
          ${paragraphe(e(duStatut.revenir), '20px 0 0')}
          <p style="margin:24px 0 0;font-size:13px;color:#555555;">${commun.pasDeReponse}<br/>${commun.pasVous}</p>${ligneInformationConfirmationQr(commun, politique)}`
  const html = cadreEmailQr({
    langue: s.langue, titreHtml: e(duStatut.titre), corpsHtml: corps, piedHtml: commun.piedDePage, ...(logo ? { logoHtml: rangeeLogoEmailQr(logo) } : {}),
  })
  return { subject: sujetClotureQr(numero, copropriete.nom, statut, s.langue), html }
}

/**
 * Envoie l'e-mail de clôture à la seule adresse du déclarant : ni adresse de réponse, ni copie. Envoi unitaire
 * (le logo est une pièce jointe en ligne, que l'envoi par lot ne porte pas). Rend le résultat du service tel quel.
 */
export async function envoyerClotureQr(p: ParametresClotureQr): Promise<EmailResult> {
  const { subject, html } = templateClotureQr(p)
  return sendEmail({
    to: [p.signalement.email],
    subject,
    html,
    tags: [{ name: 'type', value: 'vitfixsignal-cloture' }],
    ...(p.logo ? { attachments: [pieceJointeLogoQr(p.logo)] } : {}),
  })
}
