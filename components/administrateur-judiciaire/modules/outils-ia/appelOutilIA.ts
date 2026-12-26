'use client'

import type { CSSProperties } from 'react'
import { MESSAGE_IA_NON_ACTIVEE, fermerNiveauIA, niveauIAOuvert } from '@/components/administrateur-judiciaire/ia/niveau-ia-ouvert'
import { CODE_IA_NON_ACTIVEE, NIVEAU_IA_PAR_FONCTION, type NiveauIA } from '@/lib/administrateur-judiciaire/autorisation-ia'
import {
  TAILLE_MAX_FICHIER_FACTURE,
  normaliserFactureExtraite,
  type FactureExtraite,
  type TypeFichierFacture,
} from '@/lib/administrateur-judiciaire/ia/outils'
import {
  EnvoiAnnule,
  ErreurPreparationLocale,
  posterIA,
  precisionEnvoiRefuse,
  type Confirmer,
} from '@/lib/administrateur-judiciaire/ia/envoi-ia'

/**
 * Appels des outils IA de la succursale (Claude, par la couche d'envoi ia/envoi-ia.ts) depuis les écrans :
 * Analyse de devis & factures, Rédaction de PV, Saisie de factures. Les noms connus de la base locale sont remplacés
 * par des pseudonymes dans le navigateur avant l'envoi (décision du 18/12/2026) et rétablis dans le résultat rendu ; la
 * pièce entière d'une facture part telle quelle. Les fonctions rejettent en cas d'échec (ErreurOutilIA) : l'écran
 * affiche un toast et aucun résultat fictif. Mots douteux (décision du 23/12/2026) : `confirmer` (fenêtre de la
 * coquille) demande à chaque envoi, sans mémoire ; « Revenir au message » rejette EnvoiAnnule, sans toast d'échec.
 *
 * IA par cabinet, en deux niveaux (décision du 18/12/2026) : le projet de PV demande le niveau « texte », la lecture
 * de factures et l'analyse de devis le niveau « pièces ». Niveau fermé : RIEN ne part (rejet avant l'envoi, premier
 * contrôle de `appeler` ; tout traitement ajouté, pseudonymes compris, vient après lui).
 */

/** Bouton désactivé pendant l'appel (la feuille de style n'a pas de règle .btn:disabled). */
export const STYLE_BOUTON_ATTENTE: CSSProperties = { opacity: 0.6, cursor: 'wait' }

export interface DemandeAnalyseDevis {
  tache: 'analyse-devis'
  texte: string
  dateDuJour: string
}

export interface DemandeRedactionPv {
  tache: 'redaction-pv'
  copropriete: string
  resolutions: string[]
  dateDuJour: string
  contexte: Record<string, unknown>
}

export interface DemandeSaisieFacture {
  tache: 'saisie-facture'
  /** Fichier en data URL base64 (PDF, PNG, JPEG ou WebP, 4 Mo au plus). */
  fichier: string
  nomFichier: string
  /** Copropriétés de la base (nom, adresse) pour reconnaître celle de la facture. */
  coproprietes: Array<{ nom: string; adresse?: string }>
}

/**
 * Échec d'un outil IA : statut HTTP (0 : rien n'est revenu du serveur) et code d'erreur renvoyé par la route, ou
 * « reseau » (injoignable), « preparation_locale » (pseudonymes impossibles à poser, ou envoi refusé par le contrôle
 * final : rien n'a été envoyé). La précision d'un envoi refusé cite les mots en cause : champ privé, hors du message.
 * Pour le code ia_non_activee, le niveau d'IA fermé (il choisit la phrase affichée).
 */
export class ErreurOutilIA extends Error {
  readonly #precision: string

  constructor(
    readonly statut: number,
    readonly code: string | null,
    readonly niveau?: NiveauIA,
    precision = '',
  ) {
    super(`Outil IA indisponible (HTTP ${statut}${code ? `, ${code}` : ''})`)
    this.name = 'ErreurOutilIA'
    this.#precision = precision
  }

  /** Suite du message d'échec quand le contrôle final a refusé l'envoi (« Rien n'a été envoyé… ») ; vide sinon. */
  get precision(): string {
    return this.#precision
  }
}

async function appeler(
  demande: DemandeAnalyseDevis | DemandeRedactionPv | DemandeSaisieFacture,
  signal?: AbortSignal,
  confirmer?: Confirmer,
): Promise<{ donnees: Record<string, unknown>; retablir: (texte: string) => string }> {
  const niveau = NIVEAU_IA_PAR_FONCTION[demande.tache]
  if (!niveauIAOuvert(niveau)) throw new ErreurOutilIA(403, CODE_IA_NON_ACTIVEE, niveau)
  let reponse: Awaited<ReturnType<typeof posterIA>>
  try {
    reponse = await posterIA('outils', { ...demande }, { signal, confirmer })
  } catch (erreur) {
    if (signal?.aborted || erreur instanceof EnvoiAnnule) throw erreur
    // L'erreur locale ne porte aucun nom (message fixe) ; elle n'est pas une panne de réseau.
    throw new ErreurOutilIA(0, erreur instanceof ErreurPreparationLocale ? 'preparation_locale' : 'reseau', undefined, precisionEnvoiRefuse(erreur))
  }
  const { statut, donnees, retablir } = reponse
  if (statut < 200 || statut > 299 || !donnees) {
    const code = typeof donnees?.error === 'string' ? donnees.error : null
    if (statut !== 403 || code !== CODE_IA_NON_ACTIVEE) throw new ErreurOutilIA(statut, code)
    // Drapeau de la page périmé : niveau fermé dans la page, pour que l'essai suivant ne reposte pas la demande.
    fermerNiveauIA(niveau)
    throw new ErreurOutilIA(403, code, niveau)
  }
  return { donnees, retablir }
}

/** Analyse de devis ou projet de PV : texte Markdown rédigé par l'IA. */
export async function demanderTexteOutilIA(
  demande: DemandeAnalyseDevis | DemandeRedactionPv,
  signal?: AbortSignal,
  confirmer?: Confirmer,
): Promise<string> {
  const { donnees, retablir } = await appeler(demande, signal, confirmer)
  if (typeof donnees.text !== 'string' || !donnees.text.trim()) throw new ErreurOutilIA(502, 'reponse_vide')
  return retablir(donnees.text)
}

/** Facture fournisseur lue par l'IA (vision). */
export async function lireFactureIA(demande: DemandeSaisieFacture, signal?: AbortSignal, confirmer?: Confirmer): Promise<FactureExtraite> {
  const { donnees, retablir } = await appeler(demande, signal, confirmer)
  const facture = normaliserFactureExtraite(donnees.facture)
  if (!facture) throw new ErreurOutilIA(502, 'reponse_invalide')
  // Vrais noms rétablis dans chaque texte lu (le nom du fichier a pu donner un pseudonyme au modèle).
  const retablie = Object.entries(facture).map(([champ, valeur]) => [champ, typeof valeur === 'string' ? retablir(valeur) : valeur])
  return Object.fromEntries(retablie) as FactureExtraite
}

/** Texte du toast d'échec, selon la réponse de la route. */
export function messageErreurOutilIA(erreur: unknown): string {
  if (erreur instanceof ErreurOutilIA) {
    if (erreur.code === 'lecture_fichier') return 'Le fichier n’a pas pu être lu sur cet appareil.'
    if (erreur.code === CODE_IA_NON_ACTIVEE) return MESSAGE_IA_NON_ACTIVEE[erreur.niveau ?? 'texte']
    if (erreur.statut === 0 && erreur.code !== 'preparation_locale') return 'Connexion impossible : vérifiez le réseau, puis réessayez.'
    if (erreur.statut === 401) return 'Session expirée : reconnectez-vous pour utiliser l’assistant IA.'
    if (erreur.statut === 429) return 'Trop de demandes en peu de temps : réessayez dans une minute.'
    if (erreur.code === 'fichier_trop_volumineux') {
      return `Fichier trop volumineux (${TAILLE_MAX_FICHIER_FACTURE / (1024 * 1024)} Mo maximum).`
    }
    if (erreur.code === 'format_non_pris_en_charge') return 'Format non pris en charge : PDF, PNG, JPEG ou WebP.'
    if (erreur.code === 'reponse_invalide') return 'La facture n’a pas pu être lue : vérifiez la qualité du fichier, puis réessayez.'
    if (erreur.code === 'fichier_illisible') return 'Fichier illisible ou corrompu : exportez-le à nouveau (PDF, PNG, JPEG ou WebP).'
    if (erreur.statut === 413) return 'Document trop volumineux pour l’assistant IA.'
    if (erreur.precision) return `L’assistant IA est momentanément indisponible.${erreur.precision}`
  }
  return 'L’assistant IA est momentanément indisponible. Réessayez dans un instant.'
}

/** Contenu d'un fichier en data URL base64, avec le type reconnu (le navigateur peut ne pas en fournir). */
export function lireFichierDataUrl(fichier: Blob, type: TypeFichierFacture): Promise<string> {
  return new Promise((resoudre, rejeter) => {
    const lecteur = new FileReader()
    lecteur.onload = () => {
      const resultat = typeof lecteur.result === 'string' ? lecteur.result : ''
      const virgule = resultat.indexOf(',')
      if (virgule < 0) rejeter(new ErreurOutilIA(0, 'lecture_fichier'))
      else resoudre(`data:${type};base64,${resultat.slice(virgule + 1)}`)
    }
    lecteur.onerror = () => rejeter(new ErreurOutilIA(0, 'lecture_fichier'))
    lecteur.readAsDataURL(fichier)
  })
}
