// Messages des codes rendus par /api/btp/documents-obra et /api/btp/documents-obra/[id] (18/12/2026), dans la langue de
// l'écran. Ce qui est propre aux documents d'obra d'abord ; puis les refus du périmètre d'un compte invité
// (lib/documents/messages-refus.ts) ; enfin les codes communs aux documents des salariés (fichier, format, réseau…),
// dont le texte vaut aussi ici. Un code inconnu (débit dépassé, erreur du serveur) donne le message par défaut.

import { MESSAGES_REFUS_DOCUMENTS, type CodeRefusDocuments } from '@/lib/documents/messages-refus'
import { messageDocumentsSalaries } from '@/lib/btp/espace-salarie'

const CHANTIER_INTROUVABLE = { fr: 'Chantier introuvable : il a peut-être été supprimé.', pt: 'Obra não encontrada: pode ter sido eliminada.' }
const DOCUMENT_INTROUVABLE = { fr: 'Document introuvable : il a peut-être été retiré.', pt: 'Documento não encontrado: pode ter sido removido.' }

const MESSAGES: Readonly<Record<string, { fr: string; pt: string }>> = {
  acces_refuse: {
    fr: 'Seuls les comptes qui modifient les chantiers gèrent leurs documents pour l’équipe.',
    pt: 'Só as contas que editam as obras gerem os documentos para a equipa.',
  },
  migration_requise: {
    fr: 'Les documents pour l’équipe ne sont pas encore activés sur le serveur.',
    pt: 'Os documentos para a equipa ainda não estão ativados no servidor.',
  },
  obra_invalide: CHANTIER_INTROUVABLE,
  obra_introuvable: CHANTIER_INTROUVABLE,
  document_invalide: DOCUMENT_INTROUVABLE,
  introuvable: DOCUMENT_INTROUVABLE,
  envoi_trop_lourd: { fr: 'Fichier trop lourd : 10 Mo au maximum.', pt: 'Ficheiro demasiado grande: 10 MB no máximo.' },
  formulaire_invalide: { fr: 'Informations du document incomplètes ou invalides.', pt: 'Informações do documento incompletas ou inválidas.' },
  trop_de_demandes: { fr: 'Trop de demandes : patientez une minute puis réessayez.', pt: 'Demasiados pedidos: aguarde um minuto e tente novamente.' },
}

const possede = (table: object, cle: string): boolean => Object.prototype.hasOwnProperty.call(table, cle)

export function messageDocumentsObra(code: string | null | undefined, isPt: boolean): string {
  if (code && possede(MESSAGES, code)) return MESSAGES[code][isPt ? 'pt' : 'fr']
  if (code && possede(MESSAGES_REFUS_DOCUMENTS, code)) return MESSAGES_REFUS_DOCUMENTS[code as CodeRefusDocuments][isPt ? 'pt' : 'fr']
  return messageDocumentsSalaries(code, isPt)
}
