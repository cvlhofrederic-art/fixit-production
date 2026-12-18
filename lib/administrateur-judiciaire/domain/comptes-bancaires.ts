import { citerFondement } from '@/lib/administrateur-judiciaire/domain/fondements'
import { refLoi1965 } from '@/lib/administrateur-judiciaire/domain/delais-legaux'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'

/**
 * Comptes bancaires d'un mandat (décision D-BANQUE du 27/10/2026). Fonctions pures, montants en CENTIMES ENTIERS,
 * sans écran.
 *
 * La décision — la tenue des comptes est un CHOIX DU CABINET, remplaçable MANDAT PAR MANDAT, pour s'adapter au régime
 * qu'il applique comme administrateur judiciaire. VitFix n'impose aucun schéma : il contrôle que les comptes ouverts
 * correspondent au mode retenu.
 *
 * Gestéam — un mandat porte plusieurs sous-comptes 512 (banque, regroupement, avance travaux, fonds travaux,
 * placements, CDC travaux, comptes repris de l'ancien syndic ou de l'ancien AJ) et le cabinet un compte centralisateur
 * `0000.51200…` (tranches 25 et 29). Les comptes en banque et à la Caisse des dépôts coexistent donc.
 *
 * Le droit, seul invariant appliqué ici : le fonds de travaux est déposé sur un compte séparé (L. 1965 art. 18, II, al. 4,
 * lu sur Légifrance le 30/10/2026, version en vigueur depuis le 11/04/2024 : compte séparé rémunéré au nom du syndicat, sans fusion ni compensation), jamais
 * confondu avec la trésorerie courante ; l'art. 14-2-1 fixe l'objet du fonds, pas son compte (voir fonds-travaux.ts, J4).
 *
 * Décisions du 03/11/2026 (registre des décisions juridiques, J37 ; question 23 de la liste) :
 * - J37 : dans la pratique du cabinet, le compte de l'administrateur provisoire est un compte à la Caisse des dépôts, pas
 *   un compte centralisateur du cabinet. La pratique est consignée (MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE, mode
 *   « caisse_depots »), sans rien imposer : D-BANQUE n'est pas remise en cause, le réglage du cabinet garde son défaut et
 *   chaque mandat son choix. Le fonds de travaux reste sur un compte distinct (L. 1965 art. 18, II, al. 4, lu sur
 *   Légifrance le 30/10/2026 : compte séparé rémunéré, sans fusion ni compensation) : à la Caisse des dépôts aussi, sans
 *   IBAN propre, il exige son compte de nature « fonds_travaux » (anomalie fonds_travaux_manquant).
 *
 * Décisions du 17/11/2026 (registre des décisions juridiques, J67 et J71 ; recommandations validées en bloc) :
 * - J67, R94 : le fondement probable du dépôt à la Caisse des dépôts des fonds de l'administrateur provisoire est C. com.
 *   R. 814-41 (lu sur Légifrance le 17/11/2026, en vigueur depuis le 27/03/2007) : dans les mandats « en matière
 *   civile », les administrateurs judiciaires déposent à la Caisse des dépôts, sur un compte ouvert à leur nom, dès
 *   réception, tous les fonds reçus. Que l'administration provisoire de copropriété soit une mission « en matière
 *   civile » est déduit, à confirmer (C. com. R. 811-28-2 range ces actes dans le stage de la spécialité commerciale
 *   (note du point 72)). L. 1965 art. 29-3, V présuppose ce dépôt (aucune exécution sur ces sommes) : le dépôt n'est
 *   pas présenté comme imposé par la loi de 1965, et la pratique du cabinet (J37) reste un réglage. Aucun changement de
 *   comportement.
 * - J67, R95 : un compte à la Caisse des dépôts ne remplit probablement pas, à la lettre, l'obligation d'un compte séparé
 *   « au nom du syndicat » (L. 1965 art. 18, II, al. 3) : le compte de R. 814-41 est ouvert au nom de l'administrateur.
 *   Rien n'est imposé ni bloqué : une information accompagne les comptes actifs à la Caisse des dépôts
 *   (informationsComptesMandat). Question à poser à un juriste ou au CNAJMJ.
 * - J71 (placement du fonds de travaux) : un compte de placement au nom du syndicat peut être réservé au fonds
 *   (reserveAuFondsTravaux) ; il tient alors le fonds, comme le compte séparé du fonds ou le compte repris qui le tenait
 *   (estCompteDuFondsTravaux, lu par virement-interne.ts et fonds-detenus.ts). Enregistrement de la marque : à brancher.
 *
 * Suite de la décision du 30/11/2026 (validation de l'écran de trésorerie, point 6 de la PR 758 : l'obligation du fonds
 * de travaux se lit des données saisies de l'immeuble, et le contrôle « fonds de travaux à ouvrir » est alors lancé) :
 * - le contrôle lit la même définition que J71 (estCompteDuFondsTravaux) : un compte actif qui tient le fonds suffit,
 *   compte séparé du fonds ou placement réservé au fonds ; sans cela, l'écran montrait un placement « réservé au fonds »
 *   et demandait en même temps d'ouvrir un compte séparé ;
 * - provisoire, à faire trancher par le référent métier : le compte repris qui tenait le fonds, tant qu'il est actif,
 *   est lu de la même façon (il tient le fonds, J71) ; une fois clôturé, le compte du fonds est de nouveau à ouvrir ;
 * - inchangé : le contrôle « même IBAN qu'un autre compte » ne porte que sur le compte de nature « fonds_travaux ».
 *
 * Décision du 22/11/2026 (page « Appels de fonds », point 3, ap-03) : l'avis lit le mode réglé (choix du mandat, à défaut
 * réglage du cabinet) avant toute diffusion, au lieu d'un ordre fixe entre natures. Chaque mode désigne la nature du
 * compte qui reçoit les règlements des copropriétaires (natureEncaissement) ; compteEncaissement retient le seul compte
 * actif de cette nature, ou dit pourquoi aucun ne peut l'être (absent, sans IBAN valide, ambigu, IBAN d'un compte du
 * fonds de travaux, mode illisible), sans repli sur une autre nature. À valider : « compte en banque et Caisse des
 * dépôts » fait recevoir les règlements par le compte en banque (la Caisse des dépôts garde le dépôt) ; seul le compte
 * courant est tenu pour un compte au nom du syndicat (auNomDuSyndicat), le titulaire d'un compte à la Caisse des dépôts
 * (R95 ci-dessus) ou d'un sous-compte du centralisateur n'étant pas établi.
 *
 * Réponse du référent métier du 28/11/2026 (p858-07, #858 · 7 de la page du 28/11, choix A) : « Refuser une seconde fiche
 * active du même IBAN, avec un message. » Un IBAN désigne un seul compte : deux fiches actives pour le même compte sont
 * presque toujours une erreur de saisie (verifierIbanSansAutreFicheActive, appelé à l'enregistrement d'une fiche). Une
 * fiche clôturée puis recréée reste possible. Les contrôles qui lisent deux fiches actives d'un même IBAN
 * (compteEncaissement, anomalie fonds_travaux_confondu) restent : des fiches écrites avant ce refus peuvent encore exister.
 *
 * 🔴 Non établi : l'articulation entre le compte au nom de l'administrateur (C. com. R. 814-41) et le compte séparé au nom
 *    du syndicat (L. 1965 art. 18, II, al. 3) : aucun texte lu ne dit si l'une cède devant l'autre ; l'intitulé exact des
 *    comptes ouverts par la Caisse des dépôts (au nom de l'administrateur « ès qualités » ?) n'est pas vérifié. D'ici là,
 *    aucun mode n'est présenté comme imposé par la loi.
 */

const FONDEMENT_FONDS_TRAVAUX = citerFondement(refLoi1965('18, II, al. 4'))

/** Nature d'un compte bancaire : décide des contrôles applicables (comme `Compte.nature` chez Gestéam). */
export const NATURES_COMPTE_BANCAIRE = {
  courant: { libelle: 'Compte courant au nom du syndicat' },
  fonds_travaux: { libelle: 'Compte séparé du fonds de travaux' },
  avance_travaux: { libelle: 'Avance de trésorerie pour travaux' },
  placement: { libelle: 'Compte de placement' },
  caisse_depots: { libelle: 'Compte à la Caisse des dépôts' },
  sous_compte_centralisateur: { libelle: 'Sous-compte du compte centralisateur du cabinet' },
  repris_ancien_gestionnaire: { libelle: "Compte repris de l'ancien syndic ou administrateur" },
} as const satisfies Record<string, { libelle: string }>
export type NatureCompteBancaire = keyof typeof NATURES_COMPTE_BANCAIRE

/** Marques d'un compte qui disent s'il tient le fonds de travaux (L. 1965 art. 18, II, al. 4). */
export interface MarquesFondsTravaux {
  nature: NatureCompteBancaire
  /** Compte repris de l'ancien gestionnaire qui tenait le fonds : ses sommes restent au fonds. Réservé à cette nature. */
  tenaitFondsTravaux?: boolean
  /** J71 : compte de placement au nom du syndicat, réservé au fonds de travaux. Réservé à la nature « placement ». */
  reserveAuFondsTravaux?: boolean
}

/** Compte qui tient le fonds de travaux : compte séparé du fonds, compte repris qui le tenait, placement réservé au fonds (J71). */
export const estCompteDuFondsTravaux = (c: MarquesFondsTravaux): boolean =>
  c.nature === 'fonds_travaux' ||
  (c.nature === 'repris_ancien_gestionnaire' && c.tenaitFondsTravaux === true) ||
  (c.nature === 'placement' && c.reserveAuFondsTravaux === true)

/** Refuse une marque du fonds de travaux portée par un compte d'une autre nature ; `nom` désigne le compte. */
export function verifierMarquesFondsTravaux(c: MarquesFondsTravaux, nom: string): void {
  if (c.tenaitFondsTravaux && c.nature !== 'repris_ancien_gestionnaire')
    throw new Error(`${nom} : seul un compte repris de l'ancien gestionnaire porte la mention « tenait le fonds de travaux ».`)
  if (c.reserveAuFondsTravaux && c.nature !== 'placement')
    throw new Error(`${nom} : seul un compte de placement porte la mention « réservé au fonds de travaux » (J71).`)
}

/**
 * Modes de tenue proposés au cabinet ; le fonds de travaux s'ajoute toujours à part, quel que soit le mode.
 * natureEncaissement (ap-03) : nature du compte qui reçoit les règlements des copropriétaires, une des natures requises.
 */
export const MODES_TENUE_COMPTES = {
  compte_separe_syndicat: {
    libelle: 'Compte séparé au nom du syndicat',
    naturesRequises: ['courant'],
    natureEncaissement: 'courant',
  },
  caisse_depots: {
    libelle: 'Compte à la Caisse des dépôts',
    naturesRequises: ['caisse_depots'],
    natureEncaissement: 'caisse_depots',
  },
  banque_et_caisse_depots: {
    libelle: 'Compte en banque et dépôt à la Caisse des dépôts',
    naturesRequises: ['courant', 'caisse_depots'],
    // À valider (ap-03) : le compte en banque reçoit les règlements, la Caisse des dépôts garde le dépôt.
    natureEncaissement: 'courant',
  },
  centralisateur_cabinet: {
    libelle: 'Compte centralisateur du cabinet, sous-compte par mandat',
    naturesRequises: ['sous_compte_centralisateur'],
    natureEncaissement: 'sous_compte_centralisateur',
  },
} as const satisfies Record<string, { libelle: string; naturesRequises: readonly NatureCompteBancaire[]; natureEncaissement: NatureCompteBancaire }>
export type ModeTenueComptes = keyof typeof MODES_TENUE_COMPTES

/**
 * Pratique du cabinet pour le compte de l'administrateur provisoire (décision J37) : un compte à la Caisse des dépôts,
 * pas le compte centralisateur. Proposée, jamais imposée (D-BANQUE) : le fonds de travaux s'y ajoute à part.
 */
export const MODE_COMPTES_ADMINISTRATEUR_PROVISOIRE = 'caisse_depots' as const satisfies ModeTenueComptes

const verifierMode = (mode: string): ModeTenueComptes => {
  if (!Object.hasOwn(MODES_TENUE_COMPTES, mode)) throw new Error(`Mode de tenue inconnu : « ${mode} ».`)
  return mode as ModeTenueComptes
}

/** Réglage du cabinet : mode appliqué aux mandats qui ne choisissent pas le leur. */
export interface ReglagesComptesCabinet {
  modeParDefaut: ModeTenueComptes
}

export function creerReglagesComptesCabinet(saisie: Partial<ReglagesComptesCabinet>): ReglagesComptesCabinet {
  return { modeParDefaut: verifierMode(saisie.modeParDefaut ?? 'compte_separe_syndicat') }
}

export interface ModeResolu {
  mode: ModeTenueComptes
  origine: 'cabinet' | 'mandat'
}

/** Mode applicable à un mandat : son propre choix s'il en a un, sinon celui du cabinet. */
export function resoudreModeComptes(
  cabinet: ReglagesComptesCabinet,
  choixMandat: ModeTenueComptes | null | undefined,
): ModeResolu {
  if (choixMandat == null) return { mode: cabinet.modeParDefaut, origine: 'cabinet' }
  return { mode: verifierMode(choixMandat), origine: 'mandat' }
}

/** Mode lu pour un mandat (ap-03) : résolu, ou l'erreur de lecture gardée comme donnée, jamais un mode par défaut. */
export type ModeComptesLu = { resolu: ModeResolu; erreur: null } | { resolu: null; erreur: string }

/** resoudreModeComptes sans exception : un choix de mandat inconnu donne l'erreur, à porter par l'avis. */
export function lireModeComptes(cabinet: ReglagesComptesCabinet, choixMandat: ModeTenueComptes | null | undefined): ModeComptesLu {
  try {
    return { resolu: resoudreModeComptes(cabinet, choixMandat), erreur: null }
  } catch (erreur) {
    return { resolu: null, erreur: erreur instanceof Error ? erreur.message : String(erreur) }
  }
}

const normaliserIban = (iban: string): string => iban.replace(/\s+/g, '').toUpperCase()

/** Contrôle de format et de clé (ISO 13616, modulo 97). Ne dit rien de l'existence du compte. */
export function validerIban(iban: string): boolean {
  const brut = normaliserIban(iban)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(brut)) return false
  const chiffres = (brut.slice(4) + brut.slice(0, 4)).replace(/[A-Z]/g, (lettre) => String(lettre.charCodeAt(0) - 55))
  let reste = 0
  for (const chiffre of chiffres) reste = (reste * 10 + Number(chiffre)) % 97
  return reste === 1
}

/** Fiche de compte de la copropriété lue pour refuser un IBAN en double (champs de la table « banques »). */
export interface FicheCompteIban {
  id: string
  iban?: string | null
  /** Compte clôturé = false ; absent = actif. */
  actif?: boolean
  libelle?: string | null
  /** Absente pour un compte écrit avant D-BANQUE. */
  nature?: NatureCompteBancaire
}

/** Nom d'une fiche cité dans un refus : son libellé, à défaut le libellé de sa nature ; null sans l'un ni l'autre. */
function nomDeLaFiche(fiche: FicheCompteIban): string | null {
  const libelle = (fiche.libelle ?? '').trim()
  if (libelle !== '') return libelle
  return fiche.nature !== undefined && Object.hasOwn(NATURES_COMPTE_BANCAIRE, fiche.nature) ? NATURES_COMPTE_BANCAIRE[fiche.nature].libelle : null
}

/**
 * Autre fiche active de la copropriété qui porte déjà l'IBAN saisi, et le fait refuser ; undefined : IBAN admis (règle et
 * cas jamais refusés : verifierIbanSansAutreFicheActive).
 */
export function autreFicheActiveDuMemeIban<F extends FicheCompteIban>(iban: string | null, fiches: readonly F[], idModifie: string | null = null): F | undefined {
  const saisi = normaliserIban(iban ?? '')
  if (saisi === '') return undefined
  const modifiee = idModifie === null ? undefined : fiches.find((fiche) => fiche.id === idModifie)
  if (modifiee && (modifiee.actif === false || normaliserIban(modifiee.iban ?? '') === saisi)) return undefined
  return fiches.find((fiche) => fiche.id !== idModifie && fiche.actif !== false && normaliserIban(fiche.iban ?? '') === saisi)
}

/**
 * Réponse du référent métier du 28/11/2026 (p858-07, choix A) : refuse, par une erreur, l'IBAN saisi pour une fiche
 * active quand une autre fiche active de la copropriété le porte déjà. Les IBAN sont comparés normalisés (sans espace,
 * en majuscules), comme partout dans ce module. `fiches` : les fiches de la copropriété, actives et clôturées ;
 * `idModifie` : la fiche en cours de modification (null : création).
 * Jamais refusé : une saisie sans IBAN (compte sans IBAN propre) ; un IBAN que seules des fiches clôturées portent (fiche
 * clôturée puis recréée) ; la modification d'une fiche clôturée (elle n'est pas active, et rien ne la rouvre).
 * 🔵 Choix déduit, à valider : une fiche active dont l'IBAN ne change pas reste modifiable, même si une autre fiche
 * active le porte déjà (fiches écrites avant ce refus) ; seul le changement d'IBAN est refusé.
 * Retour de la relecture du 28/11/2026 : la fin du message dépend du geste. À la création, « Modifier ce compte, ou le
 * clôturer avant de créer une nouvelle fiche. » ; à la modification, on ne crée rien et « ce compte » pourrait désigner
 * la fiche modifiée : le message dit de saisir un autre IBAN pour elle, ou de clôturer d'abord l'autre fiche, nommée
 * (🔵 texte proposé, à valider).
 */
export function verifierIbanSansAutreFicheActive(iban: string | null, fiches: readonly FicheCompteIban[], idModifie: string | null = null): void {
  const autre = autreFicheActiveDuMemeIban(iban, fiches, idModifie)
  if (!autre) return
  const nom = nomDeLaFiche(autre),
    autreCompte = nom === null ? 'l’autre compte' : `« ${nom} »`,
    quoiFaire =
      idModifie === null
        ? 'Modifier ce compte, ou le clôturer avant de créer une nouvelle fiche.'
        : `Saisir un autre IBAN pour le compte modifié, ou clôturer d’abord ${autreCompte}.`
  throw new Error(
    `IBAN déjà enregistré sur un autre compte actif de la copropriété${nom === null ? '' : ` (« ${nom} »)`} : un IBAN désigne un seul compte. ${quoiFaire}`,
  )
}

/** Compte du syndicat lu pour désigner celui qui reçoit les règlements (champs de la table « banques »). */
export interface CompteCandidatEncaissement {
  id: string
  /** Absent pour un compte écrit avant D-BANQUE : il n'est jamais retenu. */
  nature?: NatureCompteBancaire
  iban?: string | null
  /** Compte clôturé = false ; absent = actif. */
  actif?: boolean
  tenaitFondsTravaux?: boolean
  reserveAuFondsTravaux?: boolean
  /** Intitulé exact du compte, tel que la banque le porte (décision du 26/11/2026, #828 q3). */
  intitule?: string | null
}

/**
 * Compte qui reçoit les règlements des copropriétaires (ap-03) : désigné, avec son IBAN compact, son titulaire établi
 * ou non comme le syndicat et, s'il est enregistré, son intitulé exact, ou non désigné, avec le motif.
 */
export type CompteEncaissement =
  | {
      designe: true
      banqueId: string
      nature: NatureCompteBancaire
      libelle: string
      iban: string
      auNomDuSyndicat: boolean
      /** Intitulé exact enregistré du compte ; absent quand il n'est pas renseigné. */
      intitule?: string
    }
  | { designe: false; motif: string }

const nonDesigne = (motif: string): CompteEncaissement => ({ designe: false, motif })

/** Message cité en milieu de phrase (motif d'une anomalie) : minuscule initiale, sans point final. */
export function enMilieuDePhrase(message: string): string {
  const texte = message.trim().replace(/\.$/, '')
  return texte.charAt(0).toLowerCase() + texte.slice(1)
}

/** Compte qui tient le fonds de travaux ; un compte sans nature (écrit avant D-BANQUE) n'en tient pas. */
const tientLeFonds = (c: CompteCandidatEncaissement): boolean => c.nature !== undefined && estCompteDuFondsTravaux({ ...c, nature: c.nature })

/**
 * Désigne le compte qui reçoit les règlements selon le mode lu (ap-03) : le seul compte actif de la nature que le mode
 * fait recevoir, jamais un compte du fonds de travaux. Aucun repli sur une autre nature. Non désigné, avec le motif :
 * mode illisible (l'erreur citée) ; aucun compte actif de cette nature ; plusieurs IBAN distincts, ou un compte sans
 * IBAN à côté d'un autre (deux fiches d'un même IBAN sont un seul compte, la plus petite référence est retenue) ; IBAN
 * absent ou invalide ; IBAN d'un compte qui tient le fonds de travaux, même clôturé (le fonds reste sur son compte
 * séparé, L. 1965 art. 18, II, al. 4 : les règlements courants n'y sont pas dirigés).
 */
export function compteEncaissement(mode: ModeComptesLu, comptes: readonly CompteCandidatEncaissement[]): CompteEncaissement {
  if (mode.resolu === null) return nonDesigne(enMilieuDePhrase(mode.erreur))
  const { libelle: libelleMode, natureEncaissement } = MODES_TENUE_COMPTES[verifierMode(mode.resolu.mode)]
  const libelle = NATURES_COMPTE_BANCAIRE[natureEncaissement].libelle
  const candidats = comptes
    .filter((c) => c.actif !== false && c.nature === natureEncaissement && !tientLeFonds(c))
    .sort((a, b) => a.id.localeCompare(b.id))
  if (candidats.length === 0) return nonDesigne(`aucun compte actif « ${libelle} », compte qui reçoit les règlements dans le mode « ${libelleMode} »`)
  const ibans = new Set(candidats.map((c) => normaliserIban(c.iban ?? '')))
  if (ibans.size > 1) return nonDesigne(`${ibans.size} comptes actifs « ${libelle} » : un seul doit recevoir les règlements`)
  const [compte] = candidats
  if (!compte.iban || !validerIban(compte.iban)) return nonDesigne(`« ${libelle} » sans IBAN valide`)
  const iban = normaliserIban(compte.iban)
  if (comptes.some((c) => tientLeFonds(c) && normaliserIban(c.iban ?? '') === iban))
    return nonDesigne(`l'IBAN du compte « ${libelle} » est celui d'un compte qui tient le fonds de travaux`)
  const intitule = compte.intitule?.trim()
  return {
    designe: true,
    banqueId: compte.id,
    nature: natureEncaissement,
    libelle,
    iban,
    auNomDuSyndicat: natureEncaissement === 'courant',
    ...(intitule ? { intitule } : {}),
  }
}

/** Compte bancaire d'un mandat, tel que le contrôle le lit. */
export interface CompteBancaireMandat {
  nature: NatureCompteBancaire
  /** Null pour un compte sans IBAN propre (Caisse des dépôts non renseignée, sous-compte centralisateur). */
  iban: string | null
  actif: boolean
  /** Solde connu du compte ; null : non connu ici, le rappel d'un compte repris n'est pas lancé pour lui. */
  soldeCentimes: number | null
  /** Nom saisi du compte, en tête du rappel ; absent ou vide : le rappel commence par la nature. */
  nom?: string
  /**
   * Marques du fonds de travaux (MarquesFondsTravaux) ; absentes : le compte ne tient le fonds que par sa nature. La
   * première donne aussi au compte repris qui tenait le fonds son rappel propre.
   */
  tenaitFondsTravaux?: boolean
  reserveAuFondsTravaux?: boolean
}

export interface ContexteComptesMandat {
  mode: ModeTenueComptes
  /** La copropriété est dotée d'un fonds de travaux. */
  fondsTravaux: boolean
  comptes: CompteBancaireMandat[]
}

export type CodeAnomalieComptes =
  | 'nature_manquante'
  | 'fonds_travaux_manquant'
  | 'fonds_travaux_confondu'
  | 'iban_invalide'
  | 'compte_repris_a_solder'
  | 'compte_repris_a_cloturer'

export interface AnomalieComptes {
  code: CodeAnomalieComptes
  /** « bloquant » : règle de droit ou mode du cabinet non respecté ; « alerte » : rappel de gestion. */
  gravite: 'bloquant' | 'alerte'
  message: string
  /** Texte cité, null pour une règle de gestion ou un choix du cabinet. */
  fondement: string | null
}

/**
 * Rappel d'un compte repris encore ouvert : alerte de gestion, sans texte cité ni délai, une par compte repris actif au
 * solde connu. Décision du référent métier du 28/11/2026 (PR 848, point 6, choix A) : l'écran le lance de nouveau pour un
 * compte repris actif dont le solde d'ouverture est saisi (comptes-bancaires-vue.ts passe au contrôle le solde connu du
 * compte). Textes affichés, décisions du 02/12/2026 (page « Suites du 01/12 », #912, choix A) : nom du compte en tête et
 * solde (1), « ancien syndic ou administrateur » (2), compte qui tenait le fonds de travaux (3), soldé mais ouvert (8), à
 * découvert (9). Pour un compte qui tenait le fonds, la vérification du point 3 précède aussi la clôture des points 8 et
 * 9 ; le découvert, lui, est à régulariser dans tous les cas (deux textes acceptés, décision du 03/12/2026, #912 point
 * b1, choix A). Savoir s'il peut rester le compte séparé du fonds est une question de droit, à confirmer par un juriste.
 * Textes lus sur Légifrance le 28/11/2026 et relus le 01/12/2026 (versions en vigueur à cette date) ; ce n'est pas un
 * avis juridique :
 * - 🟢 L. 1965 art. 18-2 (en vigueur depuis le 11/04/2024, modifié par la loi n° 2024-322 du 9 avril 2024, art. 55) :
 *   l'ancien syndic remet au nouveau, dans les quinze jours de la cessation de ses fonctions, la situation de trésorerie,
 *   les références des comptes bancaires du syndicat et les coordonnées de la banque ; dans le mois, les documents et
 *   archives ; dans les deux mois suivant l'expiration de ce délai, l'état des comptes des copropriétaires et celui des
 *   comptes du syndicat, après apurement et clôture (des comptes tenus, pas d'un compte en banque). Dernier alinéa (le
 *   troisième), mots du texte relus le 01/12/2026 : après « mise en demeure restée infructueuse », le syndic
 *   nouvellement désigné ou le président du conseil syndical peut demander au président du tribunal judiciaire
 *   « statuant en référé » (et non selon la procédure accélérée au fond) d'ordonner sous astreinte la remise des pièces
 *   « mentionnés aux deux premiers alinéas », ainsi que « le versement des intérêts provisionnels dus à compter de la
 *   mise en demeure », sans préjudice d'une provision sur dommages et intérêts. Le mot « fonds » n'y figure pas : rien
 *   sur le virement d'un solde, ni sur la clôture d'un compte bancaire ;
 * - 🟢 D. 1967 art. 62-6 (en vigueur depuis le 01/09/2004, décret n° 2004-479 du 27 mai 2004, art. 36) : l'ancien syndic
 *   est tenu, à l'égard de l'administrateur provisoire, des obligations de l'art. 18-2 ;
 * - 🟢 D. 1967 art. 47 (en vigueur depuis le 04/07/2020, décret n° 2020-834 du 2 juillet 2020, art. 39) :
 *   l'administrateur provisoire désigné faute de syndic est chargé, dans les délais fixés par l'ordonnance, de se faire
 *   remettre les références des comptes bancaires du syndicat, les coordonnées de la banque et l'ensemble des documents
 *   et archives ; le texte ne fixe lui-même aucun délai, et ne parle ni de fonds ni de solde ;
 * - 🟢 L. 1965 art. 29-1, I (en vigueur depuis le 11/04/2024, loi n° 2024-322, art. 18) : le mandat du syndic cesse de
 *   plein droit à la désignation de l'administrateur provisoire ; aucun des art. 29-1 à 29-15 ne traite du solde ni de
 *   la clôture d'un compte bancaire (l'art. 29-3, V ne vise que les sommes versées à la Caisse des dépôts, voir J67 en
 *   tête de fichier) ;
 * - 🟢 L. 1965 art. 18, II (en vigueur depuis le 11/04/2024, loi n° 2024-322, art. 34 et 38) : le compte séparé est
 *   ouvert au nom du syndicat, dans l'établissement choisi par le syndic, l'assemblée pouvant en choisir un autre à la
 *   majorité de l'art. 25 ; rien sur son sort au changement de syndic ;
 * - 🔵 déduit : aucun texte lu n'impose de virer le solde du compte tenu par l'ancien gestionnaire ni de le clôturer, et
 *   aucun ne fixe de délai pour le faire ; un compte séparé ouvert au nom du syndicat peut être conservé. Solder puis
 *   clôturer est donc une pratique de gestion : le rappel ne cite aucun texte (fondement null) et n'annonce aucun délai ;
 * - 🔴 non établi : pour un administrateur judiciaire, le dépôt à la Caisse des dépôts des fonds reçus (C. com.
 *   R. 814-41, lu le 17/11/2026, J67 en tête de fichier ; non relu ici) pourrait fonder le virement du solde ; son
 *   application à l'administration provisoire d'une copropriété reste à confirmer : le rappel ne le cite pas.
 */
function rappelCompteRepris(c: CompteBancaireMandat): AnomalieComptes | null {
  if (c.nature !== 'repris_ancien_gestionnaire' || c.soldeCentimes === null) return null
  // Apostrophes courbes dans tout le rappel, nature du compte comprise (réponses du référent métier du 07/12/2026,
  // #959 · c4 (2)) ; le nom saisi pour le compte (c.nom) reste tel qu'il a été saisi.
  const nature = apostrophesCourbes(NATURES_COMPTE_BANCAIRE.repris_ancien_gestionnaire.libelle)
  const nom = c.nom?.trim()
  const compte = nom ? `${nom} : ${nature.charAt(0).toLowerCase()}${nature.slice(1)}` : nature
  // Séparateur des milliers visible dans la police du texte, U+00A0 de formatEurosCentimes (décision du 02/12/2026, #909 · 5).
  const montant = formatEurosCentimes(c.soldeCentimes / 100)
  return {
    code: c.soldeCentimes === 0 ? 'compte_repris_a_cloturer' : 'compte_repris_a_solder',
    gravite: 'alerte',
    message: `${compte} ${etatEtConsigne(c.soldeCentimes, montant, c.tenaitFondsTravaux === true)}`,
    fondement: null,
  }
}

/**
 * Apostrophes droites passées en courbes, comme dans les textes de l'écran (« qu’aucun ») : réponses du référent métier
 * du 07/12/2026, #959 · c4 (2), proposition validée (dans « s'il », l'apostrophe était droite, au rappel comme à la
 * confirmation « Clôturer le compte » ; tout en courbe). Pour le libellé de la nature cité dans le rappel, écrit ailleurs
 * (tableau, formulaire, bandeaux) tel quel.
 */
const apostrophesCourbes = (texte: string): string => texte.replaceAll("'", '’')

/**
 * Consigne propre à un compte repris qui tenait le fonds de travaux (#912 point 3), la même au rappel (etatEtConsigne)
 * et à la confirmation « Clôturer le compte » (consigneClotureCompteRepris), sauf pour le découvert (constantes suivantes).
 * Apostrophe courbe (#959 · c4 (2)).
 */
const VERIFIER_FONDS_TENU = 'Vérifier s’il reste le compte séparé du fonds de travaux ; sinon,'
/**
 * Rappel d'un compte repris à découvert qui tenait le fonds de travaux : texte de #912 b1, accepté le 03/12/2026 ;
 * apostrophe courbe (#959 · c4 (2)).
 */
const DECOUVERT_FONDS_TENU = 'Régulariser le découvert, puis vérifier s’il reste le compte séparé du fonds de travaux ; sinon, le clôturer.'
/**
 * Même cas, confirmation « Clôturer le compte » : réponses du référent métier du 07/12/2026, #959 · c2, choix B. Même fin
 * « avant de clôturer » que les autres consignes de la confirmation, sans redire « le clôturer » ; le rappel garde le
 * texte de #912 b1. Phrase arrêtée mot pour mot.
 */
const DECOUVERT_FONDS_TENU_CLOTURE =
  'Régulariser le découvert, puis vérifier s’il reste le compte séparé du fonds de travaux avant de clôturer.'

/** État du compte repris et ce qui reste à faire, selon son solde et selon qu'il tenait le fonds de travaux. */
function etatEtConsigne(soldeCentimes: number, montant: string, tenaitFonds: boolean): string {
  const avecFonds = (etat: string, sinon: string): string => `${etat}, qui tenait le fonds de travaux. ${VERIFIER_FONDS_TENU} ${sinon}`
  if (soldeCentimes === 0) return tenaitFonds ? avecFonds('soldé', 'le clôturer.') : 'soldé. Le clôturer.'
  if (soldeCentimes < 0) {
    const etat = `à découvert (${montant})`
    return tenaitFonds ? `${etat}, qui tenait le fonds de travaux. ${DECOUVERT_FONDS_TENU}` : `${etat}. Régulariser le découvert puis le clôturer.`
  }
  const etat = `non soldé (${montant})`
  return tenaitFonds
    ? avecFonds(etat, 'virer son solde sur le nouveau compte séparé du fonds puis le clôturer.')
    : `${etat}. Virer le solde sur le compte du mandat puis le clôturer.`
}

/**
 * Consigne de la confirmation « Clôturer le compte » d'un compte repris de l'ancien syndic ou administrateur au solde
 * connu non nul ; null pour tout autre compte, et pour un solde nul ou inconnu (null) : la confirmation garde alors
 * l'avertissement de #857 · 5 s'il y a lieu. Décision du 02/12/2026 (page « Suites du 01/12 », #912 · 6, réponse A du
 * référent métier) : clôturé, le compte sort des contrôles et son rappel (rappelCompteRepris) disparaît, même s'il garde
 * un solde ; la confirmation rappelle donc de virer le solde avant de clôturer, sans bloquer la clôture, au lieu de
 * « Vérifier qu'aucun relevé ne manque » (#857 · 5), qui reste pour les autres comptes. Mêmes consignes que le rappel
 * (etatEtConsigne), « avant de clôturer » au lieu de « puis le clôturer » : compte qui tenait le fonds de travaux,
 * vérification d'abord (#912 point 3) ; découvert, rien à virer, à régulariser dans tous les cas (#912 points 9 et b1) ;
 * découvert d'un compte qui tenait le fonds, « avant de clôturer » aussi, au lieu de « sinon, le clôturer » du rappel
 * (réponses du référent métier du 07/12/2026, #959 · c2, choix B).
 * Le solde lu est le solde connu, celui même que lit le rappel (CompteBancaireMandat.soldeCentimes) : la vue le passe
 * pour un compte repris actif au solde d'ouverture saisi et lisible, null sinon (comptes-bancaires-vue.ts,
 * consigneClotureCompte). Relecture du 06/12/2026 : sans solde d'ouverture, le solde affiché ne reprend que les lignes de
 * relevé importées et le rappel n'est pas lancé ; aucune consigne de virer ni de régulariser n'est donnée ici. La vue
 * affiche alors sa propre phrase (réponses du référent métier du 07/12/2026, #959 · c3, choix C).
 */
export function consigneClotureCompteRepris(
  compte: Pick<CompteBancaireMandat, 'nature' | 'soldeCentimes' | 'tenaitFondsTravaux'>,
): string | null {
  const { nature, soldeCentimes } = compte
  if (nature !== 'repris_ancien_gestionnaire' || soldeCentimes === null || soldeCentimes === 0) return null
  const tenaitFonds = compte.tenaitFondsTravaux === true
  if (soldeCentimes < 0) return tenaitFonds ? DECOUVERT_FONDS_TENU_CLOTURE : 'Régulariser le découvert avant de clôturer.'
  return tenaitFonds
    ? `${VERIFIER_FONDS_TENU} virer son solde sur le nouveau compte séparé du fonds avant de clôturer.`
    : 'Virer le solde sur le compte du mandat avant de clôturer.'
}

/**
 * Contrôle les comptes ouverts d'un mandat contre le mode retenu. Seuls les comptes actifs comptent ; l'ordre des
 * anomalies suit celui des contrôles (mode, fonds de travaux, IBAN, comptes repris).
 * Copropriété dotée d'un fonds : aucun compte à ouvrir dès qu'un compte actif tient le fonds (estCompteDuFondsTravaux).
 */
export function controlerComptesMandat(contexte: ContexteComptesMandat): AnomalieComptes[] {
  const { libelle: libelleMode, naturesRequises } = MODES_TENUE_COMPTES[verifierMode(contexte.mode)]
  const actifs = contexte.comptes.filter((c) => c.actif)
  const anomalies: AnomalieComptes[] = []

  for (const nature of naturesRequises)
    if (!actifs.some((c) => c.nature === nature))
      anomalies.push({
        code: 'nature_manquante',
        gravite: 'bloquant',
        message: `${NATURES_COMPTE_BANCAIRE[nature].libelle} : compte à ouvrir, requis par le mode retenu (${libelleMode}).`,
        fondement: null,
      })

  if (contexte.fondsTravaux && !actifs.some(estCompteDuFondsTravaux))
    anomalies.push({
      code: 'fonds_travaux_manquant',
      gravite: 'bloquant',
      message: 'Fonds de travaux : ouvrir un compte séparé, distinct de la trésorerie courante.',
      fondement: FONDEMENT_FONDS_TRAVAUX,
    })
  const fonds = actifs.filter((c) => c.nature === 'fonds_travaux')
  const ibansAutres = new Set(
    actifs.filter((c) => c.nature !== 'fonds_travaux' && c.iban).map((c) => normaliserIban(c.iban as string)),
  )
  if (fonds.some((c) => c.iban && ibansAutres.has(normaliserIban(c.iban))))
    anomalies.push({
      code: 'fonds_travaux_confondu',
      gravite: 'bloquant',
      message: "Fonds de travaux : même IBAN qu'un autre compte du mandat. Le fonds doit être déposé sur un compte séparé.",
      fondement: FONDEMENT_FONDS_TRAVAUX,
    })

  for (const c of actifs)
    if (c.iban && !validerIban(c.iban))
      anomalies.push({
        code: 'iban_invalide',
        gravite: 'bloquant',
        message: `${NATURES_COMPTE_BANCAIRE[c.nature].libelle} : IBAN invalide (format ou clé).`,
        fondement: null,
      })

  for (const c of actifs) {
    const rappel = rappelCompteRepris(c)
    if (rappel) anomalies.push(rappel)
  }

  return anomalies
}

/** Information sans blocage sur les comptes d'un mandat (J67, R95). */
export interface InformationComptes {
  code: 'caisse_depots_articulation_non_etablie'
  message: string
  fondement: string
}

/**
 * J67, R95 — informations, jamais bloquantes, sur les comptes actifs d'un mandat : une seule, dès qu'un compte actif est
 * à la Caisse des dépôts, ouvert au nom de l'administrateur (C. com. R. 814-41), alors que la loi demande un compte séparé
 * au nom du syndicat (L. 1965 art. 18, II, al. 3) ; aucun texte lu ne règle cette articulation.
 */
export function informationsComptesMandat(comptes: readonly Pick<CompteBancaireMandat, 'nature' | 'actif'>[]): InformationComptes[] {
  if (!comptes.some((c) => c.actif && c.nature === 'caisse_depots')) return []
  return [
    {
      code: 'caisse_depots_articulation_non_etablie',
      message:
        "Compte à la Caisse des dépôts : compte au nom de l'administrateur (C. com. R. 814-41) ; compte séparé au nom du syndicat (L. 1965 art. 18, II, al. 3) : articulation non établie. Information seulement, à faire préciser par un juriste ou le CNAJMJ.",
      fondement: 'C. com. R. 814-41 ; L. 1965 art. 18, II, al. 3',
    },
  ]
}
