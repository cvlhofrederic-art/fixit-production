// Messages des refus d'accès aux documents d'une société, en français et en portugais européen.
//
// Un seul endroit pour les deux côtés : le serveur rend un `code` stable accompagné du texte français (une route
// n'a pas de langue), et le navigateur affiche la langue de l'écran — un salarié d'une société portugaise doit
// lire le sien, sur le modèle de `messageFicheSocieteAbsente`.
//
// Ce fichier n'importe rien : il est lu par une route serveur comme par du code du navigateur.

export type CodeRefusDocuments =
  | 'societe_non_resolue'
  | 'fiche_societe_absente'
  | 'fiche_societe_multiple'
  | 'aucun_droit'
  | 'aucun_droit_comptabilite'
  | 'aucun_droit_fiche'
  | 'aucun_droit_liaison'
  | 'devis_deja_rattache'
  | 'aucun_droit_paiement'
  | 'aucun_droit_agenda'
  | 'aucun_droit_horaires'
  | 'droits_equipe_illisibles'
  | 'formulaire_perime'
  | 'lecture_impossible'
  | 'perimetre_illisible'
  | 'reseau_indisponible'
  | 'session_expiree'
  | 'trop_de_requetes'
  | 'date_paiement_invalide'
  | 'facture_non_payable'
  | 'paiement_non_enregistre'
  | 'aucun_droit_modification'
  | 'document_introuvable'
  | 'document_non_enregistre'
  | 'document_deja_annule'
  | 'annulation_statut_refuse'
  | 'annulation_impossible'
  | 'numero_autre_document'
  | 'brouillon_deja_emis'
  | 'suppression_impossible'

export const MESSAGES_REFUS_DOCUMENTS: Record<CodeRefusDocuments, { fr: string; pt: string }> = {
  societe_non_resolue: {
    fr: "Votre compte n'est rattaché à aucune société active. Demandez au gérant de vérifier votre accès.",
    pt: 'A sua conta não está associada a nenhuma empresa ativa. Peça ao gerente para verificar o seu acesso.',
  },
  fiche_societe_absente: {
    fr: 'La fiche de la société est introuvable. Le gérant doit la compléter avant que vous puissiez accéder aux documents.',
    pt: 'A ficha da empresa não foi encontrada. O gerente tem de a preencher antes de poder aceder aos documentos.',
  },
  fiche_societe_multiple: {
    fr: "Plusieurs fiches existent pour cette société. Le gérant doit n'en garder qu'une avant que les documents soient accessibles.",
    pt: 'Existem várias fichas para esta empresa. O gerente tem de manter apenas uma antes de os documentos ficarem acessíveis.',
  },
  aucun_droit: {
    fr: "Votre rôle dans l'entreprise ne donne pas accès aux devis et aux factures.",
    pt: 'A sua função na empresa não dá acesso a orçamentos e faturas.',
  },
  // Distinct d'`aucun_droit` : celui-ci parle des devis et des factures, et afficherait le mauvais motif sur
  // l'écran du Comptable IA.
  aucun_droit_comptabilite: {
    fr: "Votre rôle dans l'entreprise ne donne pas accès à la comptabilité.",
    pt: 'A sua função na empresa não dá acesso à contabilidade.',
  },
  // « Mon profil », logo, modes de paiement d'un compte invité : la fiche est celle de la société (lib/btp/fiche-societe.ts).
  aucun_droit_fiche: {
    fr: "Votre rôle dans l'entreprise ne permet pas de modifier la fiche de la société.",
    pt: 'A sua função na empresa não permite alterar a ficha da empresa.',
  },
  // Lecture des modes de paiement (IBAN) : réservée à qui les modifie ou imprime des documents.
  aucun_droit_paiement: {
    fr: "Votre rôle dans l'entreprise ne donne pas accès aux modes de paiement de la société.",
    pt: 'A sua função na empresa não dá acesso aos modos de pagamento da empresa.',
  },
  // Écran Comptes utilisateurs du gérant : droits de l'équipe illisibles (panne, 503). Une liste sans ses dérogations
  // aurait ouvert « Modifier » sur les défauts du rôle, et l'enregistrement aurait effacé les autres (28/11/2026).
  droits_equipe_illisibles: {
    fr: "Les droits de l'équipe n'ont pas pu être lus pour le moment. Réessayez dans un instant.",
    pt: 'Não foi possível ler as permissões da equipa neste momento. Tente novamente dentro de instantes.',
  },
  // Mon profil d'un compte invité ouvert avant sa correction : un formulaire vide qui effacerait la fiche de la société.
  formulaire_perime: {
    fr: "Le formulaire n'est plus à jour : rechargez la page, puis enregistrez de nouveau.",
    pt: 'O formulário já não está atualizado: recarregue a página e guarde novamente.',
  },
  // « Lier un devis » de l'écran Chantiers : il faut écrire les devis et les chantiers (app/api/pro/documents/chantiers).
  aucun_droit_liaison: {
    fr: "Votre rôle dans l'entreprise ne permet pas de lier un devis à un chantier.",
    pt: 'A sua função na empresa não permite associar um orçamento a uma obra.',
  },
  // Obra créée depuis un devis (écran Obras) : un devis rattaché entre-temps à une autre obra y reste (seulementSiLibre).
  devis_deja_rattache: {
    fr: 'Ce devis est déjà lié à un autre chantier : il y reste lié.',
    pt: 'Este orçamento já está associado a outra obra e continua associado a ela.',
  },
  // Absences de l'agenda d'un compte invité : module Agenda (calendar) en Complet (app/api/artisan-absences).
  aucun_droit_agenda: {
    fr: "Votre rôle dans l'entreprise ne permet pas de modifier l'agenda de la société.",
    pt: 'A sua função na empresa não permite alterar a agenda da empresa.',
  },
  // Horaires d'un compte invité : module Horaires en Complet (app/api/availability, app/api/availability-services).
  aucun_droit_horaires: {
    fr: "Votre rôle dans l'entreprise ne permet pas de modifier les horaires de la société.",
    pt: 'A sua função na empresa não permite alterar os horários da empresa.',
  },
  lecture_impossible: {
    fr: 'Les documents de la société sont momentanément illisibles. Réessayez dans un instant.',
    pt: 'Os documentos da empresa estão momentaneamente indisponíveis. Tente novamente dentro de instantes.',
  },
  // Panne de lecture de la ligne d'équipe ou des droits du compte (503) : ni un refus, ni un retrait (28/11/2026).
  perimetre_illisible: {
    fr: "Votre accès à la société n'a pas pu être vérifié pour le moment. Réessayez dans un instant.",
    pt: 'Não foi possível verificar o seu acesso à empresa neste momento. Tente novamente dentro de instantes.',
  },
  // Échecs vus du navigateur (lib/documents/societe-client.ts) : aucune réponse lisible du serveur, session expirée.
  reseau_indisponible: {
    fr: 'Connexion au serveur impossible. Vérifiez votre réseau et réessayez.',
    pt: 'Não foi possível ligar ao servidor. Verifique a sua ligação à rede e tente novamente.',
  },
  session_expiree: {
    fr: 'Session expirée. Reconnectez-vous.',
    pt: 'A sessão expirou. Inicie sessão novamente.',
  },
  // Limite de débit d'une route (429) : le texte de rateLimitResponse est en anglais, et sans code.
  trop_de_requetes: {
    fr: 'Trop de demandes en peu de temps. Patientez une minute, puis réessayez.',
    pt: 'Demasiados pedidos em pouco tempo. Aguarde um minuto e tente novamente.',
  },
  // Fenêtre « Payée » de la liste des factures BTP (01/12/2026) : jour de paiement refusé par /api/pro/documents/etat.
  date_paiement_invalide: {
    fr: "Date de paiement invalide : choisissez aujourd'hui ou un jour passé.",
    pt: 'Data de pagamento inválida: escolha hoje ou um dia anterior.',
  },
  // Facture annulée, remboursée ou encore en brouillon : elle ne peut pas passer « payée ».
  facture_non_payable: {
    fr: 'Ce document est annulé, remboursé ou encore en brouillon : il ne peut pas être marqué payé.',
    pt: 'Este documento está anulado, reembolsado ou ainda em rascunho: não pode ser marcado como pago.',
  },
  paiement_non_enregistre: {
    fr: "Le paiement n'a pas été enregistré. Réessayez.",
    pt: 'O pagamento não foi registado. Tente novamente.',
  },
  // proprietairePourEcriture : rôle sans droit d'écriture sur le document (statut, annulation, conservation, paiement).
  aucun_droit_modification: {
    fr: "Votre rôle dans l'entreprise ne permet pas de modifier ce document.",
    pt: 'A sua função na empresa não permite alterar este documento.',
  },
  // /api/pro/documents/etat : aucune ligne de la société sous cet identifiant (document resté dans le navigateur).
  document_introuvable: {
    fr: 'Document introuvable dans votre entreprise.',
    pt: 'Documento não encontrado na sua empresa.',
  },
  // Annulation d'un devis ou d'une facture (/api/document-cancel, fenêtre DocumentCancelModal) : ces refus
  // s'affichaient en anglais (« Document not found », « Document already cancelled »…), sur /fr comme sur /pt.
  // Aucune ligne en base sous ce numéro : le document est resté dans le navigateur, ou son envoi au serveur, fait
  // sans attendre juste après l'émission, n'est pas encore arrivé.
  document_non_enregistre: {
    fr: "Ce document n'est pas encore enregistré en ligne : rien n'a été annulé. Réessayez dans un instant ; si le message revient, contactez le support.",
    pt: 'Este documento ainda não está registado online: nada foi anulado. Tente novamente dentro de instantes; se a mensagem voltar, contacte o suporte.',
  },
  document_deja_annule: {
    fr: 'Ce document est déjà annulé. Rechargez la page pour voir son état à jour.',
    pt: 'Este documento já está anulado. Recarregue a página para ver o estado atualizado.',
  },
  // Statut sans annulation possible : devis refusé ou expiré, facture remboursée (canTransition, lib/validation.ts).
  annulation_statut_refuse: {
    fr: 'Ce document ne peut plus être annulé dans son état actuel.',
    pt: 'Este documento já não pode ser anulado no estado atual.',
  },
  annulation_impossible: {
    fr: "L'annulation n'a pas pu être enregistrée. Réessayez dans un instant.",
    pt: 'Não foi possível registar a anulação. Tente novamente dentro de instantes.',
  },
  // La ligne trouvée en base sous ce numéro est un AUTRE document que celui de la liste (identifiant différent) :
  // numéro en double, rien n'est annulé.
  numero_autre_document: {
    fr: "Un autre document enregistré en ligne porte ce numéro : rien n'a été annulé. Contactez le support.",
    pt: 'Outro documento registado online tem este número: nada foi anulado. Contacte o suporte.',
  },
  // Corbeille d'un brouillon de la liste que la base garde émis (devis « envoyé » sans numéro écrit « sent » par
  // « Enregistrer brouillon », liste restée ouverte pendant son émission ailleurs) : rien n'est supprimé.
  // /api/pro/documents/etat pour un salarié invité, useDocumentCancel pour le titulaire.
  brouillon_deja_emis: {
    fr: "Ce document n'est plus un brouillon en ligne : il n'a pas été supprimé. Rechargez la page pour voir son état à jour.",
    pt: 'Este documento já não é um rascunho online: não foi eliminado. Recarregue a página para ver o estado atualizado.',
  },
  // Suppression d'un brouillon qui a échoué en base (/api/pro/documents/etat) : rien n'est supprimé.
  suppression_impossible: {
    fr: 'La suppression a échoué. Réessayez.',
    pt: 'A eliminação falhou. Tente novamente.',
  },
}

/** Texte français d'un refus : ce que les routes renvoient à côté du code. */
export function messageRefusFr(code: CodeRefusDocuments): string {
  return MESSAGES_REFUS_DOCUMENTS[code].fr
}

/**
 * Message à afficher : traduit si le code est connu, sinon le texte rendu par le serveur (une route plus récente
 * que ce fichier doit rester lisible).
 */
export function messageRefusDocuments(refus: { message: string; code?: string }, estPt: boolean): string {
  const connu = refus.code ? MESSAGES_REFUS_DOCUMENTS[refus.code as CodeRefusDocuments] : undefined
  if (!connu) return refus.message
  return estPt ? connu.pt : connu.fr
}

/** Ce que la phrase écrit entre `debut`, placé en tête, et `fin` ; '' si elle n'a pas cette forme. */
const entre = (phrase: string, debut: string, fin: string): string =>
  phrase.startsWith(debut) && phrase.includes(fin) ? phrase.slice(debut.length, phrase.indexOf(fin)) : ''

const REFUS_ENREGISTREMENT_PT = {
  email: 'Indique um e-mail válido para o cliente.',
  factureAIndiquer: 'Indique o número da fatura anulada por esta nota de crédito: a nota de crédito não foi guardada no servidor.',
  pasUneFacture: (document: string) => `${document} é uma nota de crédito, não uma fatura: a nota de crédito não foi guardada no servidor.`,
  factureAbsente: (numero: string) => `A fatura ${numero}, anulada por esta nota de crédito, não está guardada no servidor: a nota de crédito não foi guardada.`,
}

/**
 * Raison d'un devis ou d'une facture refusés par /api/devis/sync, dite en portugais avec le numéro qu'elle cite : la
 * route l'écrit en français, sans code. '' pour une raison inconnue (anglais, nom de champ technique) : l'écran garde
 * sa propre consigne.
 */
export function refusEnregistrementEnPortugais(raison: string): string {
  if (raison.includes('clientEmail')) return REFUS_ENREGISTREMENT_PT.email
  if (raison.startsWith('Renseignez la facture annulée par cet avoir')) return REFUS_ENREGISTREMENT_PT.factureAIndiquer
  const avoir = entre(raison, '', ' est un avoir, pas une facture')
  if (avoir) return REFUS_ENREGISTREMENT_PT.pasUneFacture(avoir === 'Ce document' ? 'Este documento' : avoir)
  const absente = entre(raison, 'La facture ', " annulée par cet avoir n'est pas enregistrée")
  return absente && REFUS_ENREGISTREMENT_PT.factureAbsente(absente)
}

/**
 * Motif d'une réponse en échec dans la langue de l'écran ; '' quand elle n'en porte pas (l'écran garde alors son propre
 * message). 403 (rôle) et 409 (société non résolue) ; 503 seulement pour la panne de lecture des droits d'un compte
 * invité, reconnue à son code `perimetre_illisible` (28/11/2026) : un autre 503 garde le message de l'écran, pour
 * l'artisan comme pour le gérant.
 */
export async function motifDeLaReponse(res: Response, estPt: boolean): Promise<string> {
  if (res.status !== 403 && res.status !== 409 && res.status !== 503) return ''
  const corps = await res.json().catch(() => null) as { error?: string; code?: string } | null
  if (!corps || (res.status === 503 && corps.code !== 'perimetre_illisible')) return ''
  return messageRefusDocuments({ message: corps.error || '', code: corps.code }, estPt)
}
