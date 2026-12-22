// Traduction des échecs en messages pour le salarié : jamais un code brut (« chantier_non_affecte »), ni le
// français ou l'anglais d'une réponse du serveur (« Non autorisé », « Too many requests »), ni un statut HTTP.
//
// Module pur (aucune variable de build, aucun appel réseau) : il est couvert par tests/mobile/app-equipe-erreurs.test.ts.
// Les refus de /api/btp/pointage portent un code stable que le tableau de bord traduit déjà
// (components/dashboard/btp/pointage/textes.ts, messageErreurPointage) : une seule traduction, partagée.
import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js'
import { messageErreurPointage } from '@/components/dashboard/btp/pointage/textes'
import type { Langue } from './textes'

/** Échec d'un appel à vitfix.io : statut HTTP, et code (ou message) renvoyé par la route. */
export class ErreurApi extends Error {
  constructor(
    readonly statut: number,
    readonly code: string,
  ) {
    super(code)
    this.name = 'ErreurApi'
  }
}

/** Le téléphone n'a pas pu joindre le serveur (pas de réseau, coupure, délai dépassé). */
export class ErreurReseau extends Error {
  constructor() {
    super('reseau')
    this.name = 'ErreurReseau'
  }
}

/** La session n'est plus valable : il faut se reconnecter. */
export const STATUT_SESSION = 401

/** Codes de refus de /api/btp/pointage que messageErreurPointage sait dire (app/api/btp/pointage/route.ts). */
const CODES_POINTAGE = new Set([
  'chantier_non_affecte',
  'pointage_auto_desactive',
  'chantier_sans_position',
  'fiche_absente',
  'fiche_ambigue',
  'aucun_pointage_en_cours',
  'pointage_different',
])

const MESSAGES = {
  sansReseau: {
    pt: 'Sem ligação. Verifique a rede e tente de novo.',
    fr: 'Pas de connexion. Vérifiez le réseau et réessayez.',
  },
  sessionExpiree: {
    pt: 'A sua sessão terminou. Entre de novo.',
    fr: 'Votre session a expiré. Reconnectez-vous.',
  },
  sansAcces: {
    pt: 'Esta conta não tem acesso ao registo de horas. Fale com o seu responsável.',
    fr: 'Ce compte n’a pas accès au pointage. Parlez-en à votre responsable.',
  },
  tropDeDemandes: {
    pt: 'Demasiados pedidos seguidos. Aguarde um minuto e tente de novo.',
    fr: 'Trop de demandes d’affilée. Attendez une minute et réessayez.',
  },
  serviceIndisponible: {
    pt: 'O serviço não está disponível de momento. Tente de novo dentro de instantes.',
    fr: 'Le service est momentanément indisponible. Réessayez dans un instant.',
  },
  chargementImpossible: {
    pt: 'Não foi possível carregar. Tente de novo.',
    fr: 'Chargement impossible. Réessayez.',
  },
  identifiantsRefuses: {
    pt: 'E-mail ou palavra-passe incorretos.',
    fr: 'E-mail ou mot de passe incorrect.',
  },
  tropDeTentatives: {
    pt: 'Demasiadas tentativas. Aguarde alguns minutos antes de tentar de novo.',
    fr: 'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
  },
  // {titre} : remplacé par documentRetire. Espaces insécables : un guillemet ne reste pas seul en bout de ligne.
  documentRetire: {
    pt: 'O documento «\u00a0{titre}\u00a0» já não está disponível.',
    fr: 'Le document «\u00a0{titre}\u00a0» n’est plus disponible.',
  },
} as const satisfies Record<string, Record<Langue, string>>

/** Ce que l'écran doit faire de l'échec : l'afficher, ou renvoyer le salarié à la connexion. */
export interface EchecLisible {
  message: string
  /** Vrai si la session n'est plus valable : l'écran propose de se reconnecter. */
  reconnexion: boolean
}

/**
 * Message pour un échec de /api/btp/pointage. `action` : « chargement » (lecture de l'écran), « pointage »
 * (enregistrement d'une entrée ou d'une sortie), dont le message par défaut diffère, ou « obra » (fiche d'une obra
 * et ouverture de ses documents, /api/btp/equipa/obra et /api/btp/documents-obra/{id}).
 */
export function echecApi(cause: unknown, action: 'chargement' | 'pointage' | 'obra', langue: Langue): EchecLisible {
  const isPt = langue === 'pt'
  if (cause instanceof ErreurReseau) return { message: MESSAGES.sansReseau[langue], reconnexion: false }
  if (cause instanceof ErreurApi) {
    if (CODES_POINTAGE.has(cause.code)) return { message: messageErreurPointage(cause.code, isPt), reconnexion: false }
    if (cause.statut === STATUT_SESSION) return { message: MESSAGES.sessionExpiree[langue], reconnexion: true }
    if (cause.statut === 403) return { message: MESSAGES.sansAcces[langue], reconnexion: false }
    if (cause.statut === 429) return { message: MESSAGES.tropDeDemandes[langue], reconnexion: false }
    if (cause.statut >= 500) return { message: MESSAGES.serviceIndisponible[langue], reconnexion: false }
  }
  // Toute autre cause (réponse inattendue, refus sans code connu) : le message par défaut de l'action.
  return {
    message: action === 'pointage' ? messageErreurPointage('', isPt) : MESSAGES.chargementImpossible[langue],
    reconnexion: false,
  }
}

/**
 * Fiche Obra : document retiré par la direction (GET /api/btp/documents-obra/{id} en 404 « introuvable »). Le message se
 * dit sous ce document, puis prend sa place dans la fiche relue sans lui, sous le document d'avant : il le nomme donc,
 * son titre (texte libre de la direction) repris tel quel, sans motif « $ » interprété.
 */
export function documentRetire(titre: string, langue: Langue): EchecLisible {
  return { message: MESSAGES.documentRetire[langue].replace('{titre}', () => titre), reconnexion: false }
}

/**
 * Message pour un échec de connexion. Une panne réseau (AuthRetryableFetchError, statut 0) ne doit pas se dire
 * « mot de passe incorrect » : le salarié changerait un mot de passe juste. Seul un refus des identifiants le dit.
 */
export function echecConnexion(erreur: unknown, langue: Langue): string {
  if (isAuthRetryableFetchError(erreur)) return MESSAGES.sansReseau[langue]
  if (isAuthApiError(erreur)) {
    if (erreur.status === 429) return MESSAGES.tropDeTentatives[langue]
    if (erreur.status >= 500) return MESSAGES.serviceIndisponible[langue]
    return MESSAGES.identifiantsRefuses[langue]
  }
  return MESSAGES.sansReseau[langue]
}

/** Vrai si l'erreur de lecture de la session vient du réseau (et non d'une session révoquée). */
export function erreurDeReseau(erreur: unknown): boolean {
  return isAuthRetryableFetchError(erreur)
}

/** Message « sans réseau », pour les écrans qui n'ont pas d'autre cause à dire. */
export function messageSansReseau(langue: Langue): string {
  return MESSAGES.sansReseau[langue]
}
