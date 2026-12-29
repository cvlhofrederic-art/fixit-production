// « Mon espace salarié » (société BTP, 04/12/2026) : ce que l'écran reçoit de GET /api/btp/espace-salarie, les libellés
// de la fiche et les messages des refus des routes des documents. Module pur, partagé par la route et l'écran.

import type { DocumentSalarieEcran, HeuresDuMois } from '@/lib/btp/documents-salaries'

export interface FicheSalarieEcran {
  /** Identifiant de SA fiche (membres_btp) : il y envoie ses justificatifs. */
  id: string
  prenom: string
  nom: string
  /** Rôle de la fiche (ouvrier, chef_chantier…), saisi par le gérant dans Équipes. */
  typeCompte: string
  /** Poste libre saisi dans Équipes (« Pedreiro », « Maçon »…). */
  rolePerso: string
  typeContrat: string
  heuresHebdo: number | null
  /** Catégorie professionnelle du compte (Contas de utilizadores › Categoria profissional). */
  categorie: string
}

export interface EspaceSalarie {
  /** Le compte est-il relié à une fiche employé de la société (par son adresse e-mail) ? */
  rattachement: 'relie' | 'aucun' | 'ambigu'
  /** Adresse du compte : c'est elle que le gérant doit inscrire sur la fiche pour la relier. */
  email: string
  societe: { nom: string; pays: 'PT' | 'FR' | null }
  fiche: FicheSalarieEcran | null
  documents: DocumentSalarieEcran[]
  /** Documents de l'entreprise, pour tous ses salariés (règlement intérieur, sécurité, notes de service…). */
  documentsEntreprise: DocumentSalarieEcran[]
  /** Faux tant que la migration 20261204 n'est pas appliquée. */
  documentsDisponibles: boolean
  /** Heures pointées des 12 derniers mois, du plus récent au plus ancien. */
  heures: HeuresDuMois[]
}

const ROLES: Readonly<Record<string, { fr: string; pt: string }>> = {
  ouvrier: { fr: 'Ouvrier', pt: 'Operário' },
  chef_chantier: { fr: 'Chef de chantier', pt: 'Encarregado' },
  conducteur_travaux: { fr: 'Conducteur de travaux', pt: 'Diretor de obra' },
  secretaire: { fr: 'Secrétaire', pt: 'Administrativo(a)' },
  gerant: { fr: 'Gérant', pt: 'Gerente' },
}

const CONTRATS: Readonly<Record<string, { fr: string; pt: string }>> = {
  cdi: { fr: 'CDI (durée indéterminée)', pt: 'Contrato sem termo' },
  cdd: { fr: 'CDD (durée déterminée)', pt: 'Contrato a termo' },
  interim: { fr: 'Intérim', pt: 'Trabalho temporário' },
  apprenti: { fr: 'Apprentissage', pt: 'Aprendizagem' },
  stage: { fr: 'Stage', pt: 'Estágio' },
  independant: { fr: 'Indépendant', pt: 'Prestação de serviços' },
}

const libelle = (table: Readonly<Record<string, { fr: string; pt: string }>>, cle: string, isPt: boolean): string =>
  Object.prototype.hasOwnProperty.call(table, cle) ? table[cle][isPt ? 'pt' : 'fr'] : ''

export const libelleRole = (cle: string, isPt: boolean): string => libelle(ROLES, cle, isPt)
export const libelleContrat = (cle: string, isPt: boolean): string => libelle(CONTRATS, cle, isPt)

/** Messages des codes rendus par /api/btp/documents-salaries et /api/btp/espace-salarie. */
const MESSAGES: Readonly<Record<string, { fr: string; pt: string }>> = {
  non_authentifie: { fr: 'Votre session a expiré : reconnectez-vous.', pt: 'A sua sessão expirou: volte a iniciar sessão.' },
  reserve_btp: { fr: 'Réservé aux sociétés du BTP.', pt: 'Reservado às empresas de construção.' },
  reserve_salaries: { fr: 'Cet espace est celui des employés de la société.', pt: 'Esta área é a dos trabalhadores da empresa.' },
  acces_refuse: { fr: 'Vous n’avez pas accès aux documents des employés.', pt: 'Não tem acesso aos documentos dos trabalhadores.' },
  perimetre_illisible: { fr: 'Vos droits n’ont pas pu être lus. Réessayez dans quelques secondes.', pt: 'Não foi possível ler as suas permissões. Tente novamente dentro de alguns segundos.' },
  societe_non_resolue: { fr: 'Votre compte n’est plus rattaché à une société active.', pt: 'A sua conta já não está associada a uma empresa ativa.' },
  migration_requise: { fr: 'Les documents des employés ne sont pas encore activés sur le serveur.', pt: 'Os documentos dos trabalhadores ainda não estão ativados no servidor.' },
  fiche_non_reliee: { fr: 'Votre compte n’est pas encore relié à votre fiche employé.', pt: 'A sua conta ainda não está associada à sua ficha de trabalhador.' },
  introuvable: { fr: 'Document introuvable : il a peut-être été retiré.', pt: 'Documento não encontrado: pode ter sido removido.' },
  categorie_reservee: { fr: 'Vous pouvez envoyer uniquement un justificatif.', pt: 'Só pode enviar um justificativo.' },
  retrait_refuse: { fr: 'Ce document ne peut être retiré que par votre employeur.', pt: 'Este documento só pode ser removido pela entidade empregadora.' },
  depot_reserve: { fr: 'Seul votre employeur dépose les documents de l’entreprise.', pt: 'Só a entidade empregadora adiciona os documentos da empresa.' },
  telechargement_impossible: { fr: 'Téléchargement impossible. Vérifiez le réseau et réessayez.', pt: 'Não foi possível descarregar. Verifique a rede e tente novamente.' },
  mois_requis: { fr: 'Indiquez le mois de la fiche de paie.', pt: 'Indique o mês do recibo de vencimento.' },
  fichier_manquant: { fr: 'Choisissez un fichier.', pt: 'Escolha um ficheiro.' },
  fichier_vide: { fr: 'Le fichier est vide.', pt: 'O ficheiro está vazio.' },
  fichier_trop_lourd: { fr: 'Fichier trop lourd : 10 Mo au maximum.', pt: 'Ficheiro demasiado grande: 10 MB no máximo.' },
  type_refuse: { fr: 'Format refusé : PDF, JPEG, PNG ou WEBP seulement.', pt: 'Formato recusado: apenas PDF, JPEG, PNG ou WEBP.' },
  saisie_invalide: { fr: 'Informations du document incomplètes ou invalides.', pt: 'Informações do documento incompletas ou inválidas.' },
  reseau: { fr: 'Connexion impossible. Vérifiez le réseau et réessayez.', pt: 'Sem ligação. Verifique a rede e tente novamente.' },
}

const MESSAGE_PAR_DEFAUT = { fr: 'Une erreur est survenue. Réessayez.', pt: 'Ocorreu um erro. Tente novamente.' }

export function messageDocumentsSalaries(code: string | null | undefined, isPt: boolean): string {
  const message = code && Object.prototype.hasOwnProperty.call(MESSAGES, code) ? MESSAGES[code] : MESSAGE_PAR_DEFAUT
  return message[isPt ? 'pt' : 'fr']
}
