import { ajouterJours, dateIsoVersFr as dateFr, estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'
import type {
  FormeEnvoiCourrier,
  StatutCourrier,
} from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Courrier, support de la preuve de notification (intégration Gestéam, T30). Fonctions pures.
 * Aucun routeur n'est intégré : on modélise ce que VitFix doit SAVOIR d'un envoi (dépôt, première présentation ou
 * transmission de l'avis électronique, retrait, référence de diffusion).
 *
 * Décision J1 (08/10/2026) : la notification par lettre recommandée est acquise à la PREMIÈRE PRÉSENTATION du pli par
 * La Poste, qu'il ait été retiré ou non. La date de retrait (signature de l'avis de réception) reste une information de
 * suivi.
 * Décision J3 (08/10/2026) : les trente jours de L. 1965 art. 19-2 partent aussi du lendemain de la première présentation
 * de la mise en demeure, « même règle que J1, et la même fonction de domaine » : departDelaiNotification, lue par
 * statut-assemblee.ts (délai de l'art. 42) et par recouvrement.ts (exigibilité anticipée).
 *
 * Décisions du 11/11/2026 (registre des décisions juridiques : J50, « Oui, calcul électronique » ; notes
 * decisions-1111 (questions du 11/11/2026) et j50-textes.md, textes lus sur Légifrance le 11/11/2026) :
 * - depuis le 25/12/2025 (décret du 22/12/2025, JORF du 24/12/2025, texte n° 119), la notification se fait par voie
 *   électronique de principe, par lettre recommandée électronique (LRE, CPCE art. R. 53 à R. 53-4) ou par le procédé
 *   d'un prestataire de services de confiance qualifié (D. 1967 art. 64, 1° et 2° ; art. 64-5 à 64-9) ; la lettre
 *   recommandée avec avis de réception (LRAR) est l'exception, pour qui a demandé la voie postale (art. 64-1) ;
 * - le MODE DE NOTIFICATION (modeNotification : lrar, lre, prestataire_qualifie) est un champ propre à VitFix, fixé à la
 *   création du courrier comme la forme d'envoi ; la liste Gestéam des formes d'envoi n'a ni LRE ni prestataire qualifié,
 *   et FORME_ENVOI_COURRIER ne change pas ; sans mode saisi (courriers d'avant J50, lus comme null), la forme « AR » vaut
 *   LRAR et toute autre forme ne vaut pas notification ; LRAR en forme « AR » seulement, envoi électronique dans une
 *   autre forme que « AR » (sinon : refus à la création, mode incohérent à la lecture) ;
 * - une notification électronique est acquise à la TRANSMISSION DE L'AVIS électronique par le prestataire
 *   (dateAvisElectronique ; D. 1967 art. 64, dernier al.), que le contenu soit téléchargé ou non ; ni la date du dépôt, ni
 *   celle du téléchargement. Où la lire dépend du mode (relecture du 14/11/2026 : les art. 64-5 à 64-9 ne visent que le
 *   procédé du 2°) : procédé du prestataire qualifié, sur son justificatif de transmission (art. 64-5 ; l'avis porte
 *   lui-même cette date : art. 64-6, 4°), le rappel envoyé après 48 heures ne la repousse pas (art. 64-7) ; LRE, sur
 *   l'information du destinataire de CPCE art. R. 53-3, I (🔵 interprétation), un second avis ne la repousse pas (même
 *   règle, 🔵) ; une date antérieure à celle déjà saisie la corrige ; une date postérieure est refusée, sauf correction
 *   motivée (motifCorrection : date saisie par erreur, par exemple celle du dépôt), dont l'avertissement est à tracer ;
 * - la remise contre émargement, le courriel simple, le SMS, la lettre simple et l'extranet ne valent pas notification
 *   du procès-verbal (art. 64 et 64-3) : refus inchangé.
 * 🔵 Pour une LRE, « l'avis » est lu comme l'information du destinataire de CPCE art. R. 53-3, I (interprétation).
 * Suite, décision du 17/11/2026 (J57) (notes du 17/11/2026, section « Suite », numéro de registre proposé) :
 * une LRE, ou un envoi par le procédé d'un prestataire qualifié, refusé ou non réclamé fait quand même courir le délai,
 * du lendemain de la transmission de l'avis électronique ; l'acceptation, le refus ou la non-réclamation sont sans effet
 * (D. 1967 art. 64, dernier al., relu sur Légifrance le 17/11/2026 ; même logique que la LRAR non retirée, Cass. 3e civ.,
 * 16/04/2026, n° 24-18.842). Seule dateAvisElectronique compte (etatNotificationCourrier, inchangé) ; un défaut de
 * transmission de l'avis, lui, ne fait pas courir le délai : aucune date d'avis n'est saisie sans justificatif.
 * Décision du 30/11/2026 (questions produit, F12) : (1) à la création du courrier, un choix entre trois modes (LRAR, LRE,
 * prestataire qualifié), proposé d'après la voie du destinataire (proposerModeNotification : voie postale demandée,
 * LRAR ; sinon électronique ; relecture : date antérieure au 25/12/2025 (voie nulle) : LRAR, à confirmer, sauf accord
 * exprès à la voie électronique, comme le dit voie-notification.ts ; voie non calculée par l'appelant : électronique,
 * avec la vérification à faire), puis figé : la couche d'enregistrement refuse de le changer (repoCourriers) ; (2) la date
 * de transmission de l'avis électronique s'enregistre avec sa pièce justificative obligatoire (justificatif du
 * prestataire qualifié, D. 1967 art. 64-5 ; pour une LRE, l'information du destinataire, CPCE art. R. 53-3, I),
 * seulement après le contrôle de cette date (controlerAvisElectronique, puis enregistrerAvisElectronique,
 * db/courriers.ts, seul à l'écrire). D. 1967 art. 64, 64-1 et 64-5 relus sur Légifrance le 02/12/2026. Écrans (choix du
 * mode, saisie de l'avis) : non faits, après une maquette validée par le référent métier.
 */

/** Mode de notification d'un courrier (J50) : liste propre à VitFix, pas une forme d'envoi Gestéam. */
export const MODES_NOTIFICATION = ['lrar', 'lre', 'prestataire_qualifie'] as const
export type ModeNotification = (typeof MODES_NOTIFICATION)[number]

/** LRE (D. 1967 art. 64, 1°) ou procédé d'un prestataire de services de confiance qualifié (art. 64, 2°). */
export const estModeElectronique = (mode: ModeNotification | null): boolean => mode === 'lre' || mode === 'prestataire_qualifie'

/** Proposition du mode de notification à la création d'un courrier (décision du 30/11/2026, questions produit, F12). */
export interface PropositionModeNotification {
  /** Voie du destinataire retenue pour la proposition. */
  famille: 'postale' | 'electronique'
  /** Modes proposés d'abord : LRAR pour la voie postale ; LRE ou prestataire qualifié pour la voie électronique. */
  modesProposes: readonly ModeNotification[]
  /** Les trois modes restent au choix du collaborateur ; le mode choisi est ensuite figé. */
  modes: readonly ModeNotification[]
  motif: string
  /** Ce qui reste à vérifier avant de retenir le mode proposé ; null : rien. */
  aConfirmer: string | null
}

const MODES_ELECTRONIQUES: readonly ModeNotification[] = ['lre', 'prestataire_qualifie']

/** Voie du destinataire, telle que voieDeNotification la rend (voie-notification.ts), lue sans dépendance. */
export interface VoiePourModeNotification {
  /** null : date antérieure au 25/12/2025, voie non calculée (régime antérieur). */
  voie: 'electronique' | 'postale' | null
  aConfirmer?: string | null
}

/**
 * Décision du 30/11/2026 (questions produit, F12) : à la création du courrier, le mode est proposé d'après la voie du
 * destinataire (résultat de voieDeNotification, voie-notification.ts, lu sans dépendance) : voie postale demandée, LRAR
 * (D. 1967 art. 64-1) ; sinon, voie électronique (art. 64 : LRE ou procédé d'un prestataire qualifié). Relecture : une
 * voie nulle est une date antérieure au 25/12/2025, où la règle était la lettre recommandée avec avis de réception, sauf
 * accord exprès à la voie électronique (voie-notification.ts) : la LRAR est proposée, avec son « à confirmer » ; la voie
 * électronique n'y est jamais proposée par défaut. Voie non calculée par l'appelant (rien de fourni) : électronique, voie
 * de principe, avec la vérification à faire. Ce n'est qu'une proposition : le choix reste entre les trois modes, cohérent
 * avec la forme d'envoi du modèle (preparerCourrier), puis il est figé.
 */
export function proposerModeNotification(voie: VoiePourModeNotification | null | undefined): PropositionModeNotification {
  if (voie?.voie === 'postale')
    return {
      famille: 'postale',
      modesProposes: ['lrar'],
      modes: MODES_NOTIFICATION,
      motif: 'Voie postale demandée par le destinataire : lettre recommandée avec avis de réception proposée (D. 1967 art. 64-1).',
      aConfirmer: null,
    }
  if (voie != null && voie.voie === null)
    return {
      famille: 'postale',
      modesProposes: ['lrar'],
      modes: MODES_NOTIFICATION,
      motif:
        'Date antérieure au 25/12/2025 : lettre recommandée avec avis de réception proposée, sauf accord exprès du destinataire à la voie électronique (D. 1967 art. 64 à 64-4, rédaction antérieure au décret du 22/12/2025).',
      aConfirmer:
        voie.aConfirmer?.trim() ||
        "Avant le 25/12/2025 : lettre recommandée avec avis de réception, sauf accord exprès du destinataire à la voie électronique ; vérifier si cet accord exprès est enregistré avant de retenir un mode électronique.",
    }
  return {
    famille: 'electronique',
    modesProposes: MODES_ELECTRONIQUES,
    modes: MODES_NOTIFICATION,
    motif:
      'Aucune demande de voie postale en vigueur : voie électronique proposée, par lettre recommandée électronique ou par le procédé d’un prestataire de services de confiance qualifié (D. 1967 art. 64).',
    aConfirmer:
      voie == null
        ? "Voie du destinataire non calculée : vérifier qu'aucune demande de voie postale n'est en vigueur à la date de l'envoi (D. 1967 art. 64-1) avant de retenir un mode électronique."
        : null,
  }
}

export interface CourrierSuivi {
  formeEnvoi: FormeEnvoiCourrier
  dateDepot: string | null
  /** Absente sur les courriers écrits avant J1 : lue comme null. */
  datePremierePresentation?: string | null
  dateAccuseReception: string | null
  /** Mode de notification (J50) ; absent sur les courriers écrits avant J50 : lu comme null. */
  modeNotification?: ModeNotification | null
  /** Transmission de l'avis électronique par le prestataire (J50) ; absente avant J50 : lue comme null. */
  dateAvisElectronique?: string | null
}

/**
 * Mode de notification d'un courrier (J50) : le mode saisi, s'il est cohérent avec la forme d'envoi (LRAR en « AR »
 * seulement, envoi électronique hors « AR ») ; sans mode saisi, « AR » vaut LRAR ; null : le courrier ne vaut pas
 * notification.
 */
export function modeNotificationCourrier(courrier: { formeEnvoi: string; modeNotification?: ModeNotification | null }): ModeNotification | null {
  const mode = courrier.modeNotification ?? null
  const enAr = courrier.formeEnvoi === 'AR'
  if (mode === null) return enAr ? 'lrar' : null
  return (mode === 'lrar') === enAr ? mode : null
}

type DatesNotification = Pick<CourrierSuivi, 'datePremierePresentation' | 'dateAvisElectronique'>

/** Événement qui notifie, selon le mode : première présentation (LRAR, J1) ou transmission de l'avis (J50) ; null : non saisi. */
const evenementDuMode = (courrier: DatesNotification, mode: ModeNotification): string | null =>
  (mode === 'lrar' ? courrier.datePremierePresentation : courrier.dateAvisElectronique) || null

/**
 * État d'un courrier au regard de la notification :
 * - `non_envoye` : pas encore déposé ;
 * - `sans_valeur_de_notification` : envoyé, mais ni en AR ni par un mode électronique (J50) ;
 * - `envoye_non_notifie` : déposé, première présentation (AR) ou transmission de l'avis (électronique) pas encore connue ;
 * - `notifie` : AR présenté (retiré ou non), ou avis électronique transmis (téléchargé ou non).
 */
export type EtatNotificationCourrier = 'non_envoye' | 'sans_valeur_de_notification' | 'envoye_non_notifie' | 'notifie'

export function etatNotificationCourrier(courrier: CourrierSuivi): EtatNotificationCourrier {
  if (!courrier.dateDepot) return 'non_envoye'
  const mode = modeNotificationCourrier(courrier)
  if (mode === null) return 'sans_valeur_de_notification'
  return evenementDuMode(courrier, mode) ? 'notifie' : 'envoye_non_notifie'
}

/** Courrier lu pour un point de départ : ses dates de suivi, son mode et sa forme d'envoi (CourrierSuivi, ou le courrier enregistré). */
export type CourrierDepartDelai = DatesNotification & Pick<CourrierSuivi, 'dateDepot' | 'modeNotification'> & { formeEnvoi: string }

/**
 * Point de départ d'un délai que fait courir une notification ou une mise en demeure (J1, J3, J50) :
 * - `calculable` : le lendemain de l'événement (`pointDeDepart`, jour 0 du délai, J1), soit la première présentation du pli,
 *   retiré ou non (LRAR, D. 1967 art. 64-1, al. 2), soit la transmission de l'avis électronique, téléchargé ou non (LRE ou
 *   prestataire qualifié, art. 64, dernier al.) ; jamais le dépôt, le retrait, le téléchargement, ni le jour où une étape
 *   est enregistrée ;
 * - `non_calculable` : courrier sans valeur de notification (ni LRAR ni envoi électronique, J50), date de l'événement non
 *   saisie, ou avis électronique saisi avant le dépôt (pas une preuve, comme à la saisie : controlerAvisElectronique).
 * Une seule fonction pour le délai de contestation de l'AG (statut-assemblee.ts, J1 et J50) et pour les trente jours de
 * L. 1965 art. 19-2 (recouvrement.ts) : J3 le demande (« même règle que J1, et la même fonction de domaine »).
 */
export type DepartDelaiNotification =
  | { etat: 'calculable'; mode: ModeNotification; evenement: string; pointDeDepart: string }
  | { etat: 'non_calculable'; cause: 'sans_valeur_de_notification'; mode: null }
  | { etat: 'non_calculable'; cause: 'evenement_a_saisir'; mode: ModeNotification }
  | { etat: 'non_calculable'; cause: 'avis_avant_depot'; mode: Exclude<ModeNotification, 'lrar'>; evenement: string; depot: string }

export function departDelaiNotification(courrier: CourrierDepartDelai): DepartDelaiNotification {
  const mode = modeNotificationCourrier(courrier)
  if (mode === null) return { etat: 'non_calculable', cause: 'sans_valeur_de_notification', mode }
  const evenement = evenementDuMode(courrier, mode)
  if (evenement === null) return { etat: 'non_calculable', cause: 'evenement_a_saisir', mode }
  const depot = courrier.dateDepot
  if (mode !== 'lrar' && depot && evenement < depot) return { etat: 'non_calculable', cause: 'avis_avant_depot', mode, evenement, depot }
  return { etat: 'calculable', mode, evenement, pointDeDepart: ajouterJours(evenement, 1) }
}

const verifierDateIso = (libelle: string, valeur: string) => {
  if (!estDateIsoValide(valeur)) throw new Error(`${libelle} invalide : « ${valeur} » (attendu AAAA-MM-JJ).`)
}

/** Mode saisi à la création : dans la liste, et cohérent avec la forme d'envoi du modèle (J50). */
function verifierModeNotification(formeEnvoi: FormeEnvoiCourrier, mode: ModeNotification | null): void {
  if (mode === null) return
  if (!(MODES_NOTIFICATION as readonly string[]).includes(mode))
    throw new Error(`Mode de notification inconnu : « ${mode} » (lrar, lre ou prestataire_qualifie attendu).`)
  if (mode === 'lrar' && formeEnvoi !== 'AR')
    throw new Error(`Mode « lrar » refusé : la forme d'envoi du modèle est « ${formeEnvoi} », pas « AR » (D. 1967 art. 64-1).`)
  if (mode !== 'lrar' && formeEnvoi === 'AR')
    throw new Error(`Mode « ${mode} » refusé : la forme d'envoi du modèle est « AR », un envoi postal (D. 1967 art. 64).`)
}

/**
 * Données d'un nouveau courrier : la forme d'envoi est COPIÉE du modèle, et ne suivra plus ses changements ; le mode de
 * notification (J50) est fixé à la création.
 */
export function preparerCourrier(
  modele: { id: string; formeEnvoi: FormeEnvoiCourrier },
  saisie: {
    objet: string
    coproprieteId?: string | null
    mandatId?: string | null
    personneId?: string | null
    entrepriseId?: string | null
    modeNotification?: ModeNotification | null
  },
): {
  modeleId: string
  formeEnvoi: FormeEnvoiCourrier
  modeNotification: ModeNotification | null
  statut: StatutCourrier
  objet: string
  coproprieteId: string | null
  mandatId: string | null
  personneId: string | null
  entrepriseId: string | null
  dateDepot: null
  datePremierePresentation: null
  dateAvisElectronique: null
  dateAccuseReception: null
  referenceDiffusion: null
} {
  const modeNotification = saisie.modeNotification ?? null
  verifierModeNotification(modele.formeEnvoi, modeNotification)
  return {
    modeleId: modele.id,
    formeEnvoi: modele.formeEnvoi,
    modeNotification,
    statut: 'Préparation',
    objet: saisie.objet,
    coproprieteId: saisie.coproprieteId ?? null,
    mandatId: saisie.mandatId ?? null,
    personneId: saisie.personneId ?? null,
    entrepriseId: saisie.entrepriseId ?? null,
    dateDepot: null,
    datePremierePresentation: null,
    dateAvisElectronique: null,
    dateAccuseReception: null,
    referenceDiffusion: null,
  }
}

/** Contrôle d'un dépôt (date ISO). */
export function controlerDepot(dateDepot: string): void {
  verifierDateIso('Date de dépôt', dateDepot)
}

/** Un événement de suivi postal ne s'enregistre que sur un AR déjà déposé, et jamais avant le dépôt. */
function controlerEvenementPostal(courrier: CourrierSuivi, libelle: string, date: string): void {
  verifierDateIso(`Date ${libelle}`, date)
  if (courrier.formeEnvoi !== 'AR')
    throw new Error(`Date ${libelle} refusée : le courrier est envoyé en « ${courrier.formeEnvoi} », pas en AR.`)
  if (!courrier.dateDepot) throw new Error(`Date ${libelle} refusée : le dépôt du courrier n'est pas enregistré.`)
  if (date < courrier.dateDepot)
    throw new Error(`La date ${libelle} (${date}) ne peut pas précéder le dépôt (${courrier.dateDepot}).`)
}

/**
 * Contrôle de la date de première présentation (J1). Seule la PREMIÈRE compte : une date postérieure à celle déjà
 * saisie est refusée (une représentation ne repousse pas le délai) ; une date antérieure la corrige.
 */
export function controlerPremierePresentation(courrier: CourrierSuivi, datePresentation: string): void {
  controlerEvenementPostal(courrier, 'de première présentation', datePresentation)
  const dejaSaisie = courrier.datePremierePresentation ?? null
  if (dejaSaisie && datePresentation > dejaSaisie)
    throw new Error(
      `Seule la première présentation fait courir le délai : ${dejaSaisie} est déjà saisie, ${datePresentation} est postérieure.`,
    )
  if (courrier.dateAccuseReception && datePresentation > courrier.dateAccuseReception)
    throw new Error(
      `La première présentation (${datePresentation}) ne peut pas suivre le retrait du pli (${courrier.dateAccuseReception}).`,
    )
}

/** Pourquoi une date d'avis plus tardive ne repousse pas le délai, selon le mode (relecture du 14/11/2026). */
const AVIS_PLUS_TARDIF: Readonly<Record<'lre' | 'prestataire_qualifie', { regle: string; verification: string }>> = {
  // LRE (D. 1967 art. 64, 1°) : les art. 64-5 à 64-9 ne visent que le prestataire qualifié ; règle lue par analogie (🔵)
  lre: {
    regle: "seule l'information du destinataire fait courir le délai, un nouvel avis ne la repousse pas (CPCE art. R. 53-3, I ; interprétation, 🔵)",
    verification: "vérifier sur la preuve de l'information du destinataire (CPCE art. R. 53-3, I ; interprétation) qu'il ne s'agit pas d'un second avis, sans effet sur le point de départ",
  },
  // procédé du prestataire qualifié (art. 64, 2°) : art. 64-5 (justificatif de transmission) et 64-7 (rappel sans effet)
  prestataire_qualifie: {
    regle: 'seule la transmission de l\'avis fait courir le délai, le rappel envoyé après 48 heures est sans effet (D. 1967 art. 64-7)',
    verification:
      "vérifier sur le justificatif de transmission (D. 1967 art. 64-5) qu'il ne s'agit pas du rappel envoyé après 48 heures, sans effet sur le point de départ (art. 64-7)",
  },
}

/**
 * Contrôle de la date de transmission de l'avis électronique (J50 ; D. 1967 art. 64, dernier al.) : envoi électronique
 * (LRE ou prestataire qualifié) déjà déposé, avis jamais avant le dépôt. Une date antérieure à celle déjà saisie la
 * corrige. Une date POSTÉRIEURE est refusée sans motif (le rappel du prestataire qualifié est sans effet, art. 64-7 ;
 * pour la LRE, même règle par interprétation, CPCE art. R. 53-3, I) ; avec un motif (`motifCorrection` : date saisie par
 * erreur, par exemple celle du dépôt), elle est admise et la fonction renvoie l'avertissement à tracer avec la
 * correction (relecture du 14/11/2026 : une date saisie trop tôt doit pouvoir être corrigée, sinon le délai finit trop
 * tôt). Renvoie la liste des avertissements, vide sans correction.
 */
export function controlerAvisElectronique(
  courrier: CourrierSuivi,
  dateAvis: string,
  { motifCorrection = null }: { motifCorrection?: string | null } = {},
): string[] {
  verifierDateIso("Date de transmission de l'avis électronique", dateAvis)
  const mode = modeNotificationCourrier(courrier)
  if (mode !== 'lre' && mode !== 'prestataire_qualifie')
    throw new Error(
      "Date de transmission de l'avis refusée : le courrier n'est pas une notification électronique (LRE ou prestataire qualifié, D. 1967 art. 64).",
    )
  if (!courrier.dateDepot) throw new Error("Date de transmission de l'avis refusée : le dépôt de l'envoi électronique n'est pas enregistré.")
  if (dateAvis < courrier.dateDepot)
    throw new Error(`La transmission de l'avis (${dateAvis}) ne peut pas précéder le dépôt (${courrier.dateDepot}).`)
  const dejaSaisie = courrier.dateAvisElectronique ?? null
  if (!dejaSaisie || dateAvis <= dejaSaisie) return []
  const motif = motifCorrection?.trim() || null
  if (motif === null)
    throw new Error(
      `Date de transmission de l'avis du ${dateFr(dateAvis)} postérieure à celle déjà saisie (${dateFr(dejaSaisie)}) : ${AVIS_PLUS_TARDIF[mode].regle}. Pour corriger une date saisie par erreur (par exemple celle du dépôt), donner le motif de la correction.`,
    )
  return [
    `Date de transmission de l'avis corrigée du ${dateFr(dejaSaisie)} au ${dateFr(dateAvis)} (motif : ${motif}) : ${AVIS_PLUS_TARDIF[mode].verification}.`,
  ]
}

/** Contrôle de l'accusé de réception (retrait du pli) : AR déposé, présenté, retrait non antérieur à la présentation. */
export function controlerAccuseReception(courrier: CourrierSuivi, dateAccuseReception: string): void {
  controlerEvenementPostal(courrier, "d'accusé de réception", dateAccuseReception)
  const presentation = courrier.datePremierePresentation ?? null
  if (!presentation)
    throw new Error("Accusé de réception refusé : saisir d'abord la date de première présentation du pli.")
  if (dateAccuseReception < presentation)
    throw new Error(
      `L'accusé de réception (${dateAccuseReception}) ne peut pas précéder la première présentation (${presentation}).`,
    )
}
