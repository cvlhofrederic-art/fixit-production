import {
  ajouterJours,
  dateIsoVersFr,
  ecartJours,
  estDateIsoValide,
  verifierAujourdhui,
} from '@/lib/administrateur-judiciaire/domain/dates'
import {
  limiteACompterDeLaDemande,
  type LimiteACompterDeLaDemande,
  type ObjetDemandeUnMois,
} from '@/lib/administrateur-judiciaire/domain/delai-a-compter-de-la-demande'
import {
  enchainer,
  etatEtape,
  realiserEtape,
  validerEtape,
  type Etape,
  type EtapeTypeProcessus,
  type StatutEtape,
} from '@/lib/administrateur-judiciaire/domain/etapes'
import { creerRattachement, memeRattachement, type FicheLiee, type Rattachement } from '@/lib/administrateur-judiciaire/domain/fiches-liees'

/**
 * Étapes d'un dossier (point 48 du bilan 2) : rattachement, instructions, « à faire le », durées, accusé au demandeur,
 * date de création et origine, règle de suivi « étape automatique non réalisée après N jours », usages du cabinet.
 * Fonctions pures, dates AAAA-MM-JJ, durées en minutes entières (J21), sans écran ni table : la table d'étapes (à la
 * place de la table `taches`) et l'écran relèvent de Frédéric. Complète etapes.ts (PR #566), inchangé : une
 * EtapeDossier est une Etape enrichie, donc etatEtape, realiserEtape, validerEtape, enchainer et
 * suivi-a-faire.depuisEtapes la prennent telle quelle.
 *
 * Gestéam (cartographie, tranches lues) :
 * 🟢 Tranche 35 § Étapes, fiche : « Le » (date, heure) ; Titre ; Étape type ; rattachement Immeuble, Mandat, Entreprise,
 *   Personne ; Demandeur ; Limite ; Instructions (texte). Réalisation : « À faire le » (case Fixe), Durée, Collaborateur,
 *   Fait le, case « Accusé de réalisation au demandeur ». Validation : Collaborateur, « Prévue le » (case Fixe), Durée,
 *   Validée le, Sans objet le, Alerte de sécurité. Programmation : durées estimées / réelles (réalisation, validation),
 *   « En cours depuis », Cumul. Boutons Enchaînement, Dupliquer, Ajouter. Recherche : « Créée par / du … au », « À faire
 *   du … au », « À valider du … au », Limite, Dossier. Les deux cases « Fixe », observées, ne sont pas reprises (J44).
 * 🟢 Tranche 14 § 6 : cinq acteurs (créateur, demandeur, réalisateur, valideur, collaborateur assigné), quatre dates
 *   (création, à faire, à valider, limite).
 * 🟢 Tranche 42 § Étapes du contentieux : « Copie au CS pour info », créée « Automatique » à la date de la mise en
 *   demeure, rattachée au dossier Contentieux (aucun texte lu ne l'impose ; usage du cabinet : décision J24).
 * 🟢 Tranche 43 § 1 : une étape automatique, jamais réalisée (date « 00/00/00 » dans le Flux), reste ouverte depuis des
 *   années ; aucune relance ne l'a soldée. D'où la règle « étape automatique non réalisée après N jours », comptée ici
 *   depuis la création (🔵 : la date vide du Flux n'est pas celle de création, connue par la tranche 42).
 * 🟢 Tranche 38, réglage du suivi : famille Étapes « À faire · Relance d'étape · Dossier (filtre) ».
 *
 * Décisions du 03/11/2026 (registre des décisions juridiques, J20 à J24 ; questions 10 à 15 de la liste) :
 * - J20 : une étape issue d'un « Enchaînement » porte comme créateur le collaborateur qui a déclenché l'enchaînement :
 *   « Créée par » affiche ce collaborateur, jamais « Automatique ». enchainerEtapeDossier reçoit son identifiant
 *   (obligatoire) et crée une étape d'origine « manuelle ». Conséquence : la règle « étape automatique non réalisée après
 *   N jours » ne vise pas l'étape enchaînée ; elle remonte au suivi « à faire » par sa limite (réalisation + délai du
 *   processus), que l'enchaînement fixe toujours. « Automatique » reste réservé aux étapes que le logiciel crée seul
 *   (déclencheur, usage du cabinet : J24).
 * - J21 : les champs Durée sont en minutes (entières, positives ou nulles).
 * - J22 : l'accusé de réalisation part par e-mail quand le demandeur est extérieur (copropriétaire, conseil syndical,
 *   tiers) ; il reste interne (mémo) entre collaborateurs. L'étape porte la nature de son demandeur
 *   (NATURES_DEMANDEUR_ETAPE) et l'accusé décrit son canal (canalAccuseRealisation) ; rien n'est envoyé.
 * - J23 : « En cours depuis » se compte depuis la création de l'étape, jusqu'à sa réalisation ou aujourd'hui
 *   (bilanDurees comptait déjà ainsi : inchangé).
 * - J24 : l'étape automatique « Copie au CS pour info » relève d'un usage du cabinet, pas d'une obligation du contrat de
 *   syndic : réglage activable (UsagesEtapesCabinet, etapeCopieAuCsPourInfo).
 *
 * Décisions du 06/11/2026 (registre des décisions juridiques, J41 et J44 ; anciennes questions du 🔴 n° 11, de
 * la PR #642, et n° 5, question 13 de la liste) :
 * - J41 : l'usage « Copie au CS pour info » est INACTIF par défaut, réglage activable par le cabinet :
 *   USAGES_ETAPES_CABINET_PAR_DEFAUT le désactive ; sans réglage qui l'active (UsagesEtapesCabinet), etapeCopieAuCsPourInfo
 *   ne crée aucune étape. Activé, il crée l'étape comme avant (« Automatique », à la date de la mise en demeure).
 * - J44 : la case « Fixe » de « À faire le » et de « Prévue le » est supprimée : elle n'est plus saisie à la création, ni
 *   programmée, ni recopiée à l'enchaînement. Les dates « À faire le » et « Prévue le » restent, inchangées ; la question
 *   du sens de la case disparaît.
 *
 * J67, R24 (décision du 17/11/2026 ; reste « après la PR #741 », fait le 01/12/2026) : le mois « à compter de la
 * demande » (🟢 L. 1965 art. 8-2, fiche synthétique, et art. 21, al. 7, pièces demandées par le conseil syndical, en
 * vigueur depuis le 01/06/2020, relus sur Légifrance le 01/12/2026 : le texte ne dit ni envoi ni réception) est une règle
 * de GESTION, comptée depuis la date connue la plus tôt, jamais depuis la date de création de l'étape. L'étape née d'une
 * demande porte donc deux dates facultatives, demandeDateeDu (date d'envoi ou date écrite sur la demande) et
 * demandeRecueLe (réception par le cabinet) ; limiteDemandeDeLEtape rend la limite, la base retenue et la justification
 * (delai-a-compter-de-la-demande.ts), sans annoncer de pénalité et sans toucher à la « Limite » de l'étape. 🔵 Absentes,
 * les étapes déjà créées ne changent pas ; l'étape enchaînée ne les recopie pas ; l'objet de la demande (fiche
 * synthétique ou pièces) est donné par l'appelant, l'étape ne le porte pas. Enregistrement des deux dates : à brancher ;
 * affichage de la base retenue : écran à valider par le responsable du projet. Ferme la question n° 9.
 *
 * 🔵 Déduits :
 * - l'origine se lit dans « Créée par » : « Automatique » à la place d'un collaborateur (creeeParId null) ;
 * - la colonne Date de la liste est la date « Le » de création ; le rattachement passe par le Rattachement générique du
 *   point 47 (Immeuble → Copropriété, Mandat → dossier « Mandat de syndic », Personne → Identité, Dossier → type DOSSIER) ;
 * - libellés de statut autres que « À faire » ; pas d'accusé quand le demandeur a lui-même réalisé l'étape ; anomalies de
 *   programmation (avertissements, jamais bloquants) ; réalisateur et valideur vides ou blancs valent « aucun » ; pas de
 *   validation d'une étape sans valideur ou « sans objet » (« Terminée »), ni de seconde validation ;
 * - l'enchaînement garde le dossier et les acteurs (nature du demandeur comprise), remet à zéro la saisie propre à
 *   l'étape (« sans objet », instructions, programmation, durées, case d'accusé) : enchainer recopie toute l'étape
 *   précédente ; instructions et case d'accusé se ressaisissent ensuite (programmerEtape, ou la case au moment de
 *   réaliser) ;
 * - J22 : seul le demandeur « collaborateur » est interne au cabinet, toute autre nature est extérieure ; la case
 *   d'accusé décochée l'emporte, quelle que soit la nature ; l'adresse électronique se résout à l'envoi, hors domaine ;
 * - J24 : l'étape créée par l'usage activé est « Automatique », donc visée par la règle des N jours ; demandeur et
 *   réalisateur fournis par l'appelant (non observés) ;
 * - la règle des N jours s'applique avec ou sans limite, et « Relance d'étape » (tranche 38) en est rapprochée sans
 *   certitude : le suivi reçoit la date de relance, même future, et le réglage y applique l'horizon et le week-end ; N est
 *   plafonné (JOURS_SUIVI_ETAPE_MAX, garde-fou). Heures, agenda et report d'agenda : point 68 ; déclencheur par courrier et
 *   mode de réalisation : point 50 (etapes-courrier.ts) ; modèles par type de dossier : point 49 ;
 * - point 50 : deux champs facultatifs, courrierOrigineId (le courrier qui a fait naître l'étape) et modeRealisation
 *   (🟢 « réalisation par Courrier », tranche 42) ; absents, lus comme null : les étapes déjà créées ne changent pas.
 *   L'étape enchaînée ne les recopie pas (elle naît du geste du collaborateur, J20) ; réalisation, validation et
 *   programmation les gardent.
 * 🔴 Non établi (fiches lues vides, aucun « Effectuer » actionné ; aucun texte) — questions restantes ; les n° 1, 3 à 7,
 *   9 et 11 sont tranchées (J20 à J24, J41, J44 et J67, R24, ci-dessus) :
 * 2. Décision du 30/11/2026 (questions produit, F27) : 30 jours par défaut, en réglage du cabinet seulement (une seule
 *    règle pour tous) ; N n'est jamais affiché comme un délai légal ; un réglage par collaborateur pourra venir plus
 *    tard si le besoin apparaît (JOURS_SUIVI_ETAPE_AUTOMATIQUE, inchangé).
 * 8. Point de départ tranché (J3, J50) : un délai légal ouvert par un courrier part du lendemain de la première
 *    présentation ou de la transmission de l'avis électronique (D. 1967 art. 64 et 64-1), calculé par le module qui
 *    porte ce délai (recouvrement.ts pour les trente jours de L. 1965 art. 19-2), jamais par l'étape : la limite d'une
 *    étape reste un délai « de gestion ». Report au premier jour ouvrable (CPC art. 642) tranché pour ces trente jours
 *    par le référent métier (J67, R41 : deux fins, exigibilité le lendemain de la fin avec report, calculée dans recouvrement.ts) ; la
 *    limite de gestion d'une étape reste sans report. Reste à Frédéric : afficher ou non cette limite légale dans l'étape.
 * 10. Décision du 30/11/2026 (questions produit, F28), suite de J22 : demandeur extérieur sans adresse électronique
 *    connue : aucun envoi automatique ; une alerte « accusé non envoyé : adresse électronique inconnue » et une
 *    proposition de lettre simple, à valider par le collaborateur. Pas d'appel par défaut (il ne laisse pas de trace).
 *    L'appelant dit si l'adresse est connue (canalAccuseRealisation, realiserEtapeDossier) ; sans cette précision,
 *    l'accusé décrit « E-mail », comme avant. Rien n'est envoyé : l'envoi relève de l'écran.
 *
 * Le droit (relevé sur Légifrance le 29/10/2026) :
 * - aucun texte ne régit le rattachement, les instructions, « à faire le », la date de création, l'origine, les durées,
 *   ni la règle des N jours (loi n° 65-557, décret n° 67-223, recherche plein texte) : ce sont des règles de GESTION, et N
 *   un réglage du cabinet, jamais un délai légal ;
 * - accusé au demandeur : aucun article de la loi n° 65-557 ni du décret n° 67-223 n'oblige le syndic ou l'administrateur
 *   provisoire à accuser réception d'une demande ; 🔵 le CRPA (art. L. 112-3) vise l'« administration » au sens de
 *   l'art. L. 100-3, ce qu'ils ne sont pas (déduit, sans jurisprudence lue). L'accusé reste une description, rien n'est
 *   envoyé ;
 * - délais comptés « à compter de la demande » (L. 1965 art. 8-2, fiche synthétique ; art. 21, al. 7, pièces demandées
 *   par le conseil syndical : un mois) : la date de création d'une étape n'est jamais la date de la demande ; le mois se
 *   compte depuis les dates de la demande que porte l'étape (J67, R24, ci-dessus) ;
 * - 🔵 l'enchaînement fixe la limite à « réalisation + délai » : c'est un délai de gestion. Un délai légal ouvert par une
 *   notification part du lendemain de la transmission de l'avis électronique (D. 1967 art. 64, dernier al.) ou de la
 *   première présentation de la lettre recommandée (art. 64-1) : il relève du moteur de délais, pas de ce module ;
 * - 🔵 les durées réelles servent de justificatif du temps passé (contrat type, D. 1967 annexe 1, point 7.2.1 : « au
 *   prorata du temps passé » ; art. 61-1-5 II : acomptes de l'administrateur provisoire sur justification des diligences).
 */

export const ORIGINES_ETAPE = ['manuelle', 'automatique'] as const
export type OrigineEtape = (typeof ORIGINES_ETAPE)[number]
const ORIGINES_ADMISES: ReadonlySet<string> = new Set(ORIGINES_ETAPE)

/**
 * Ce qu'affiche « Créée par » : 🟢 « Automatique » pour une étape créée par le logiciel ; une étape enchaînée affiche le
 * collaborateur qui a déclenché l'enchaînement (J20).
 */
export const LIBELLES_ORIGINE_ETAPE: Record<OrigineEtape, string> = { manuelle: 'Manuelle', automatique: 'Automatique' }

/** Nature du demandeur (J22) : un collaborateur du cabinet, ou un demandeur extérieur. */
export const NATURES_DEMANDEUR_ETAPE = ['collaborateur', 'coproprietaire', 'conseil_syndical', 'tiers'] as const
export type NatureDemandeurEtape = (typeof NATURES_DEMANDEUR_ETAPE)[number]
const NATURES_DEMANDEUR_ADMISES: ReadonlySet<string> = new Set(NATURES_DEMANDEUR_ETAPE)

export const LIBELLES_NATURES_DEMANDEUR_ETAPE: Record<NatureDemandeurEtape, string> = {
  collaborateur: 'Collaborateur du cabinet',
  coproprietaire: 'Copropriétaire',
  conseil_syndical: 'Conseil syndical',
  tiers: 'Tiers',
}

/** Canal de l'accusé de réalisation (J22) ; « lettre simple » : repli sans adresse électronique, à valider (F28). */
export const CANAUX_ACCUSE_REALISATION = ['memo_interne', 'courriel', 'lettre_simple'] as const
export type CanalAccuseRealisation = (typeof CANAUX_ACCUSE_REALISATION)[number]

export const LIBELLES_CANAUX_ACCUSE_REALISATION: Record<CanalAccuseRealisation, string> = {
  memo_interne: 'Mémo interne',
  courriel: 'E-mail',
  lettre_simple: 'Lettre simple (à valider)',
}

/** Décision du 30/11/2026 (questions produit, F28) : alerte d'un accusé sans adresse électronique connue. */
export const ALERTE_ACCUSE_ADRESSE_INCONNUE = 'accusé non envoyé : adresse électronique inconnue'

/**
 * J22 : mémo interne entre collaborateurs ; e-mail vers un demandeur extérieur (copropriétaire, conseil syndical, tiers).
 * Décision du 30/11/2026 (questions produit, F28) : demandeur extérieur dont l'adresse électronique est inconnue
 * (`adresseElectroniqueConnue: false`) : lettre simple, proposée et à valider par le collaborateur ; jamais d'appel.
 * Sans cette précision, l'adresse est tenue pour connue (J22, inchangée).
 */
export const canalAccuseRealisation = (
  nature: NatureDemandeurEtape,
  { adresseElectroniqueConnue = true }: { adresseElectroniqueConnue?: boolean } = {},
): CanalAccuseRealisation => {
  if (nature === 'collaborateur') return 'memo_interne'
  return adresseElectroniqueConnue ? 'courriel' : 'lettre_simple'
}

/**
 * Mode de réalisation d'une étape (point 50) : 🟢 « réalisation par Courrier », seule valeur relevée (tranche 42, étape
 * « Copie au CS pour info ») ; ⚪ les autres valeurs de Gestéam ne sont pas relevées.
 */
export const MODES_REALISATION_ETAPE = ['courrier'] as const
export type ModeRealisationEtape = (typeof MODES_REALISATION_ETAPE)[number]

export const LIBELLES_MODES_REALISATION_ETAPE: Record<ModeRealisationEtape, string> = { courrier: 'Courrier' }

/** 🟢 « À faire » observé ; 🔵 les autres libellés. */
export const LIBELLES_STATUT_ETAPE: Record<StatutEtape, string> = {
  a_faire: 'À faire',
  a_valider: 'À valider',
  validee: 'Validée',
  terminee: 'Terminée',
}

/** Onglet Programmation : durées en minutes entières, positives ou nulles (unité : décision J21). */
export interface DureesEtape {
  realisationEstimee: number | null
  realisationReelle: number | null
  validationEstimee: number | null
  validationReelle: number | null
}

export interface EtapeDossier extends Etape {
  /** Date « Le » de la fiche : création (AAAA-MM-JJ). */
  creeeLe: string
  origine: OrigineEtape
  /** Collaborateur créateur (celui qui enchaîne, pour une étape enchaînée : J20) ; null pour une étape automatique. */
  creeeParId: string | null
  /** Nature du demandeur (demandeurId) : fixe le canal de l'accusé de réalisation (J22). */
  demandeurNature: NatureDemandeurEtape
  /** Dossiers et fiches porteuses de l'étape (point 47). */
  rattachements: Rattachement[]
  instructions: string
  /** « À faire le » (sous-onglet Réalisation ; sans case « Fixe » : J44). */
  aFaireLe: string | null
  /** « Prévue le » (sous-onglet Validation ; sans case « Fixe » : J44). */
  validationPrevueLe: string | null
  /** Case « Accusé de réalisation au demandeur ». */
  accuseAuDemandeur: boolean
  durees: DureesEtape
  /**
   * Courrier qui a fait naître l'étape (point 50, etapes-courrier.ts) ; absent ou null : étape saisie, enchaînée ou
   * instanciée d'une liste de contrôle.
   */
  courrierOrigineId?: string | null
  /** Mode de réalisation (point 50 ; 🟢 « Courrier », tranche 42) ; absent ou null : non précisé. */
  modeRealisation?: ModeRealisationEtape | null
  /**
   * Étape née d'une demande (J67, R24) : date d'envoi de la demande, ou date écrite sur elle (« datée du ») ; absente ou
   * null : non saisie.
   */
  demandeDateeDu?: string | null
  /** Étape née d'une demande (J67, R24) : réception de la demande par le cabinet (« reçue le ») ; absente ou null : non saisie. */
  demandeRecueLe?: string | null
}

export interface SaisieEtapeDossier {
  id: string
  titre: string
  etapeType?: string | null
  creeeLe: string
  origine: OrigineEtape
  /** Obligatoire pour une étape manuelle ; absent ou null pour une étape automatique. */
  creeeParId?: string | null
  demandeurId: string
  /** Collaborateur du cabinet ou demandeur extérieur (J22). */
  demandeurNature: NatureDemandeurEtape
  realisateurId?: string | null
  validateurId?: string | null
  limite?: string | null
  alerteSecurite?: string | null
  rattachements?: readonly Rattachement[]
  instructions?: string
  aFaireLe?: string | null
  validationPrevueLe?: string | null
  accuseAuDemandeur?: boolean
  /** Durées estimées ; les durées réelles se saisissent à la réalisation et à la validation. */
  durees?: { realisationEstimee?: number | null; validationEstimee?: number | null }
  /** Étape née d'une demande (J67, R24) : « datée du » ; absente ou null : non saisie. */
  demandeDateeDu?: string | null
  /** Étape née d'une demande (J67, R24) : « reçue le » ; absente ou null : non saisie. */
  demandeRecueLe?: string | null
}

// ─── Contrôles ──────────────────────────────────────────────────────────────────────────────

const texteObligatoire = (valeur: string | null | undefined, message: string): string => {
  const brut = valeur?.trim() ?? ''
  if (!brut) throw new Error(message)
  return brut
}

const verifierDateFacultative = (valeur: string | null | undefined, quoi: string): void => {
  if (valeur != null && !estDateIsoValide(valeur)) throw new Error(`${quoi} invalide (${valeur}) : AAAA-MM-JJ attendu.`)
}

const verifierDateObligatoire = (valeur: string, quoi: string): void => {
  if (!estDateIsoValide(valeur)) throw new Error(`${quoi} invalide (${valeur}) : AAAA-MM-JJ attendu.`)
}

const verifierDuree = (valeur: number | null | undefined, quoi: string): void => {
  if (valeur != null && (!Number.isInteger(valeur) || valeur < 0))
    throw new Error(`${quoi} invalide (${valeur}) : minutes entières, positives ou nulles, attendues.`)
}

type ChampDateFacultative = 'limite' | 'alerteSecurite' | 'aFaireLe' | 'validationPrevueLe' | 'demandeDateeDu' | 'demandeRecueLe'

const DATES_FACULTATIVES: readonly [ChampDateFacultative, string][] = [
  ['limite', 'Limite'],
  ['alerteSecurite', 'Alerte de sécurité'],
  ['aFaireLe', 'Date « à faire le »'],
  ['validationPrevueLe', 'Date de validation prévue'],
  ['demandeDateeDu', 'Date de la demande'],
  ['demandeRecueLe', 'Date de réception de la demande'],
]

function verifierDatesEtape(saisie: SaisieEtapeDossier): void {
  verifierDateObligatoire(saisie.creeeLe, 'Date de création')
  for (const [champ, quoi] of DATES_FACULTATIVES) verifierDateFacultative(saisie[champ], quoi)
}

/** Créateur retenu : obligatoire pour une étape manuelle ; aucun pour une étape automatique. */
function verifierOrigine(origine: OrigineEtape, creeeParId: string | null | undefined): string | null {
  if (!ORIGINES_ADMISES.has(origine)) throw new Error(`Origine d’étape inconnue : « ${origine} » (manuelle ou automatique attendue).`)
  const createur = creeeParId?.trim() ?? ''
  if (origine === 'automatique') {
    if (createur) throw new Error('Étape automatique : aucun créateur attendu (affichée « Automatique »).')
    return null
  }
  if (!createur) throw new Error('Étape manuelle : créateur attendu.')
  return createur
}

function verifierNatureDemandeur(nature: NatureDemandeurEtape): NatureDemandeurEtape {
  if (!NATURES_DEMANDEUR_ADMISES.has(nature))
    throw new Error(`Nature du demandeur inconnue : « ${nature} » (collaborateur, copropriétaire, conseil syndical ou tiers attendu).`)
  return nature
}

/** Rattachements contrôlés (creerRattachement), sans doublon, dans l'ordre reçu (réutilisé par etapes-courrier.ts, point 50). */
export function rattachementsUniques(rattachements: readonly Rattachement[]): Rattachement[] {
  const retenus: Rattachement[] = []
  for (const r of rattachements) {
    const controle = creerRattachement(r.type, r.id)
    if (!retenus.some((x) => memeRattachement(x, controle))) retenus.push(controle)
  }
  return retenus
}

const dureesVides = (): DureesEtape => ({ realisationEstimee: null, realisationReelle: null, validationEstimee: null, validationReelle: null })

/** Identifiant facultatif (réalisateur, valideur) : espaces retirés ; vide ou blanc = aucun. */
const idFacultatif = (valeur: string | null | undefined): string | null => valeur?.trim() || null

// ─── Création ───────────────────────────────────────────────────────────────────────────────

/** Champs hérités d'Etape : acteurs, limite, alerte ; ni réalisée ni validée. */
function champsEtape(saisie: SaisieEtapeDossier): Etape {
  return {
    id: texteObligatoire(saisie.id, 'Identifiant d’étape attendu.'),
    titre: texteObligatoire(saisie.titre, 'Titre de l’étape attendu.'),
    etapeType: saisie.etapeType ?? null,
    demandeurId: texteObligatoire(saisie.demandeurId, 'Demandeur de l’étape attendu.'),
    realisateurId: idFacultatif(saisie.realisateurId),
    validateurId: idFacultatif(saisie.validateurId),
    limite: saisie.limite ?? null,
    alerteSecurite: saisie.alerteSecurite ?? null,
    faitLe: null,
    valideeLe: null,
    validationSansObjet: false,
    compteRendu: '',
  }
}

/** Programmation saisie à la création : « à faire le », « prévue le », case d'accusé (plus de case « Fixe » : J44). */
function champsProgrammation(saisie: SaisieEtapeDossier): Pick<EtapeDossier, 'aFaireLe' | 'validationPrevueLe' | 'accuseAuDemandeur'> {
  return {
    aFaireLe: saisie.aFaireLe ?? null,
    validationPrevueLe: saisie.validationPrevueLe ?? null,
    accuseAuDemandeur: saisie.accuseAuDemandeur ?? false,
  }
}

/** Dates de la demande (J67, R24) : seules les dates saisies font une clé ; rien de saisi, aucune clé ajoutée. */
function champsDemande(saisie: SaisieEtapeDossier): Pick<EtapeDossier, 'demandeDateeDu' | 'demandeRecueLe'> {
  return {
    ...(saisie.demandeDateeDu == null ? {} : { demandeDateeDu: saisie.demandeDateeDu }),
    ...(saisie.demandeRecueLe == null ? {} : { demandeRecueLe: saisie.demandeRecueLe }),
  }
}

/**
 * Nouvelle étape, à faire. Refus : identifiant, titre ou demandeur vides ; nature du demandeur inconnue ; date
 * invalide ; origine inconnue ; étape manuelle sans créateur ou automatique avec un créateur ; durée non entière ou
 * négative ; rattachement hors référentiel. Réalisateur et valideur vides ou blancs : aucun. La saisie reçue n'est pas
 * modifiée.
 */
export function creerEtapeDossier(saisie: SaisieEtapeDossier): EtapeDossier {
  verifierDatesEtape(saisie)
  const creeeParId = verifierOrigine(saisie.origine, saisie.creeeParId)
  const demandeurNature = verifierNatureDemandeur(saisie.demandeurNature)
  const realisationEstimee = saisie.durees?.realisationEstimee ?? null
  const validationEstimee = saisie.durees?.validationEstimee ?? null
  verifierDuree(realisationEstimee, 'Durée de réalisation estimée')
  verifierDuree(validationEstimee, 'Durée de validation estimée')
  return {
    ...champsEtape(saisie),
    creeeLe: saisie.creeeLe,
    origine: saisie.origine,
    creeeParId,
    demandeurNature,
    rattachements: rattachementsUniques(saisie.rattachements ?? []),
    instructions: (saisie.instructions ?? '').trim(),
    ...champsProgrammation(saisie),
    durees: { ...dureesVides(), realisationEstimee, validationEstimee },
    ...champsDemande(saisie),
  }
}

/**
 * J67, R24 : limite d'une réponse due « dans un délai d'un mois à compter de la demande », lue sur l'étape née de cette
 * demande : la date connue la plus tôt (datée du, sinon reçue le) plus un mois, avec la base retenue et la justification
 * (delai-a-compter-de-la-demande.limiteACompterDeLaDemande). `objet` : ce que la demande vise, donné par l'appelant.
 * Null quand l'étape ne porte aucune des deux dates : la date de création ne les remplace jamais. La « Limite » de
 * l'étape n'est pas modifiée.
 */
export function limiteDemandeDeLEtape(
  etape: Pick<EtapeDossier, 'demandeDateeDu' | 'demandeRecueLe'>,
  objet: ObjetDemandeUnMois,
): LimiteACompterDeLaDemande | null {
  const dateeDu = etape.demandeDateeDu ?? null
  const recueLe = etape.demandeRecueLe ?? null
  if (dateeDu === null && recueLe === null) return null
  return limiteACompterDeLaDemande({ objet, dateeDu, recueLe })
}

// ─── Rattachement et onglet Étapes d'un dossier ─────────────────────────────────────────────

/** Ajoute un rattachement (contrôlé, sans doublon). L'étape reçue n'est pas modifiée. */
export function rattacherEtape(etape: EtapeDossier, rattachement: Rattachement): EtapeDossier {
  return { ...etape, rattachements: rattachementsUniques([...etape.rattachements, rattachement]) }
}

export function detacherEtape(etape: EtapeDossier, rattachement: Rattachement): EtapeDossier {
  const cible = creerRattachement(rattachement.type, rattachement.id)
  return { ...etape, rattachements: etape.rattachements.filter((r) => !memeRattachement(r, cible)) }
}

export interface FicheEtape extends FicheLiee {
  titre: string
  statut: string
}

/**
 * Étapes en fiches liées (colonnes Date · Statut · Titre ; le mandat se lit dans les rattachements), à passer à
 * fiches-liees.fichesLiees pour l'onglet Étapes d'un dossier : date de création, statut en clair au jour donné.
 */
export function etapesEnFichesLiees(etapes: readonly EtapeDossier[], aujourdhui: string): FicheEtape[] {
  verifierAujourdhui(aujourdhui)
  return etapes.map((etape) => ({
    id: etape.id,
    date: etape.creeeLe,
    statut: LIBELLES_STATUT_ETAPE[etatEtape(etape, aujourdhui).statut],
    titre: etape.titre,
    rattachements: [...etape.rattachements],
  }))
}

// ─── Programmation ──────────────────────────────────────────────────────────────────────────

/**
 * Champ absent : inchangé ; null : effacé. Instructions et case d'accusé se saisissent aussi après la création (🟢 tranche
 * 35 : Instructions sur la fiche, case d'accusé au sous-onglet Réalisation), notamment sur une étape enchaînée qui les
 * reçoit vides ; instructions blanches : effacées.
 */
export interface ProgrammationEtape {
  aFaireLe?: string | null
  validationPrevueLe?: string | null
  dureeRealisationEstimee?: number | null
  dureeValidationEstimee?: number | null
  instructions?: string
  accuseAuDemandeur?: boolean
}

/** Champ absent : valeur actuelle ; null est une valeur saisie (effacement), d'où pas de « ?? ». */
function garder<T>(saisi: T | undefined, actuel: T): T {
  if (saisi === undefined) return actuel
  return saisi
}

export function programmerEtape(etape: EtapeDossier, programmation: ProgrammationEtape): EtapeDossier {
  verifierDateFacultative(programmation.aFaireLe, 'Date « à faire le »')
  verifierDateFacultative(programmation.validationPrevueLe, 'Date de validation prévue')
  verifierDuree(programmation.dureeRealisationEstimee, 'Durée de réalisation estimée')
  verifierDuree(programmation.dureeValidationEstimee, 'Durée de validation estimée')
  return {
    ...etape,
    instructions: garder(programmation.instructions?.trim(), etape.instructions),
    accuseAuDemandeur: garder(programmation.accuseAuDemandeur, etape.accuseAuDemandeur),
    aFaireLe: garder(programmation.aFaireLe, etape.aFaireLe),
    validationPrevueLe: garder(programmation.validationPrevueLe, etape.validationPrevueLe),
    durees: {
      ...etape.durees,
      realisationEstimee: garder(programmation.dureeRealisationEstimee, etape.durees.realisationEstimee),
      validationEstimee: garder(programmation.dureeValidationEstimee, etape.durees.validationEstimee),
    },
  }
}

export const ANOMALIES_PROGRAMMATION = [
  'a_faire_avant_creation',
  'a_faire_apres_limite',
  'validation_prevue_avant_a_faire',
  'validation_prevue_sans_validateur',
] as const
export type AnomalieProgrammation = (typeof ANOMALIES_PROGRAMMATION)[number]

export const LIBELLES_ANOMALIES_PROGRAMMATION: Record<AnomalieProgrammation, string> = {
  a_faire_avant_creation: '« À faire le » antérieur à la création de l’étape',
  a_faire_apres_limite: '« À faire le » postérieur à la limite',
  validation_prevue_avant_a_faire: 'Validation prévue avant la date « à faire le »',
  validation_prevue_sans_validateur: 'Validation prévue sans collaborateur pour valider',
}

/** 🔵 Incohérences de programmation : avertissements à afficher, jamais bloquants. */
export function anomaliesProgrammation(etape: EtapeDossier): AnomalieProgrammation[] {
  const { aFaireLe, validationPrevueLe, limite } = etape
  const anomalies: AnomalieProgrammation[] = []
  if (aFaireLe !== null && aFaireLe < etape.creeeLe) anomalies.push('a_faire_avant_creation')
  if (aFaireLe !== null && limite !== null && aFaireLe > limite) anomalies.push('a_faire_apres_limite')
  if (validationPrevueLe !== null && aFaireLe !== null && validationPrevueLe < aFaireLe) anomalies.push('validation_prevue_avant_a_faire')
  if (validationPrevueLe !== null && !etape.validateurId) anomalies.push('validation_prevue_sans_validateur')
  return anomalies
}

// ─── Réalisation, accusé au demandeur, validation ──────────────────────────────────────────

/**
 * Accusé de réalisation : une description pure, adressée au demandeur, avec son canal (J22 : e-mail vers un demandeur
 * extérieur, mémo interne entre collaborateurs ; F28 : lettre simple à valider quand l'adresse électronique est
 * inconnue) ; rien n'est envoyé.
 */
export interface AccuseRealisation {
  etapeId: string
  /** Le demandeur de l'étape. */
  destinataireId: string
  destinataireNature: NatureDemandeurEtape
  canal: CanalAccuseRealisation
  /** F28 : ALERTE_ACCUSE_ADRESSE_INCONNUE quand le demandeur extérieur n'a pas d'adresse électronique connue ; null sinon. */
  alerte: string | null
  /** F28 : la lettre simple n'est qu'une proposition, à valider par le collaborateur ; faux pour les autres canaux. */
  aValider: boolean
  realiseParId: string | null
  titre: string
  faitLe: string
  compteRendu: string
}

/**
 * Case cochée et étape réalisée par un autre que le demandeur (🔵 : on ne s'accuse pas réception à soi-même). F28 : sans
 * adresse électronique connue du demandeur extérieur, l'accusé porte l'alerte et propose une lettre simple à valider.
 */
function accuseDeRealisation(etape: EtapeDossier, adresseElectroniqueConnue: boolean): AccuseRealisation | null {
  if (!etape.accuseAuDemandeur || etape.faitLe === null || etape.demandeurId === etape.realisateurId) return null
  const canal = canalAccuseRealisation(etape.demandeurNature, { adresseElectroniqueConnue })
  const lettreSimple = canal === 'lettre_simple'
  return {
    etapeId: etape.id,
    destinataireId: etape.demandeurId,
    destinataireNature: etape.demandeurNature,
    canal,
    alerte: lettreSimple ? ALERTE_ACCUSE_ADRESSE_INCONNUE : null,
    aValider: lettreSimple,
    realiseParId: etape.realisateurId,
    titre: etape.titre,
    faitLe: etape.faitLe,
    compteRendu: etape.compteRendu,
  }
}

/**
 * Réalise l'étape (etapes.realiserEtape) et note la durée réelle ; produit l'accusé au demandeur si la case est cochée
 * (`accuseAuDemandeur` : la case cochée ou décochée au moment de réaliser, sous-onglet Réalisation ; absente : celle de
 * l'étape). Refus : date invalide, étape déjà réalisée (un second accusé partirait), réalisation antérieure à la création.
 * `adresseElectroniqueDuDemandeurConnue` (F28) : faux quand le demandeur extérieur n'a pas d'adresse électronique
 * connue ; l'accusé porte alors l'alerte et propose une lettre simple à valider ; absent : adresse tenue pour connue.
 */
export function realiserEtapeDossier(
  etape: EtapeDossier,
  {
    date,
    compteRendu,
    dureeReelleMinutes = null,
    accuseAuDemandeur = etape.accuseAuDemandeur,
    adresseElectroniqueDuDemandeurConnue = true,
  }: {
    date: string
    compteRendu: string
    dureeReelleMinutes?: number | null
    accuseAuDemandeur?: boolean
    adresseElectroniqueDuDemandeurConnue?: boolean
  },
): { etape: EtapeDossier; accuse: AccuseRealisation | null } {
  verifierDateObligatoire(date, 'Date de réalisation')
  if (etape.faitLe !== null) throw new Error(`Réalisation refusée : l’étape est déjà réalisée (le ${dateIsoVersFr(etape.faitLe)}).`)
  if (date < etape.creeeLe)
    throw new Error(`Réalisation refusée : le ${dateIsoVersFr(date)} précède la création de l’étape (${dateIsoVersFr(etape.creeeLe)}).`)
  verifierDuree(dureeReelleMinutes, 'Durée de réalisation réelle')
  const faite: EtapeDossier = {
    ...etape,
    ...realiserEtape(etape, { date, compteRendu }),
    accuseAuDemandeur,
    durees: { ...etape.durees, realisationReelle: dureeReelleMinutes },
  }
  return { etape: faite, accuse: accuseDeRealisation(faite, adresseElectroniqueDuDemandeurConnue) }
}

/** Refus de validation : avant la réalisation ou à une date antérieure, sans valideur, « sans objet », déjà validée. */
function verifierValidationPossible(etape: EtapeDossier, date: string): void {
  if (etape.faitLe === null) throw new Error('Validation refusée : l’étape n’est pas encore réalisée.')
  if (date < etape.faitLe)
    throw new Error(`Validation refusée : le ${dateIsoVersFr(date)} précède la réalisation (${dateIsoVersFr(etape.faitLe)}).`)
  if (!etape.validateurId) throw new Error('Validation refusée : aucune validation prévue (pas de collaborateur pour valider).')
  if (etape.validationSansObjet) throw new Error('Validation refusée : la validation de cette étape est « sans objet ».')
  if (etape.valideeLe !== null) throw new Error(`Validation refusée : l’étape est déjà validée (le ${dateIsoVersFr(etape.valideeLe)}).`)
}

/**
 * Valide l'étape (etapes.validerEtape) et note la durée réelle de validation, qui entre dans le cumul du temps passé.
 * Refus : date invalide ou durée invalide, et les cas de verifierValidationPossible : une étape sans valideur ou
 * « sans objet » est « Terminée » (etatEtape) et n'attend aucune validation ; une seconde validation écraserait la
 * première date et sa durée.
 */
export function validerEtapeDossier(
  etape: EtapeDossier,
  { date, dureeReelleMinutes = null }: { date: string; dureeReelleMinutes?: number | null },
): EtapeDossier {
  verifierDateObligatoire(date, 'Date de validation')
  verifierValidationPossible(etape, date)
  verifierDuree(dureeReelleMinutes, 'Durée de validation réelle')
  return { ...etape, ...validerEtape(etape, date), durees: { ...etape.durees, validationReelle: dureeReelleMinutes } }
}

// ─── Durées ─────────────────────────────────────────────────────────────────────────────────

export interface BilanDureesEtape {
  /** De la création à la réalisation, ou à aujourd'hui tant qu'elle est à faire (J23 : depuis la création). */
  enCoursDepuisJours: number
  /** Réel − estimé, en minutes ; null si l'une des deux manque. */
  ecartRealisationMinutes: number | null
  ecartValidationMinutes: number | null
  /** Somme des durées réelles connues ; null si aucune. */
  cumulReelMinutes: number | null
}

const ecartDurees = (estimee: number | null, reelle: number | null): number | null =>
  estimee === null || reelle === null ? null : reelle - estimee

export function bilanDurees(etape: EtapeDossier, aujourdhui: string): BilanDureesEtape {
  verifierAujourdhui(aujourdhui)
  const { realisationEstimee, realisationReelle, validationEstimee, validationReelle } = etape.durees
  const reelles = [realisationReelle, validationReelle].filter((d): d is number => d !== null)
  return {
    enCoursDepuisJours: Math.max(0, ecartJours(etape.creeeLe, etape.faitLe ?? aujourdhui)),
    ecartRealisationMinutes: ecartDurees(realisationEstimee, realisationReelle),
    ecartValidationMinutes: ecartDurees(validationEstimee, validationReelle),
    cumulReelMinutes: reelles.length > 0 ? reelles.reduce((a, b) => a + b, 0) : null,
  }
}

// ─── Enchaînement ───────────────────────────────────────────────────────────────────────────

/**
 * Étape suivante du processus (etapes.enchainer : limite = réalisation + délai, délai de GESTION) ; null en fin de
 * processus. Garde le dossier (rattachements) et les acteurs, nature du demandeur comprise ; la nouvelle étape est créée
 * le `date` (au plus tôt le jour de la réalisation) par `creeeParId`, le collaborateur qui déclenche l'enchaînement
 * (J20 : « Créée par » l'affiche, origine « manuelle », donc hors de la règle des N jours) ; « sans objet » de la
 * validation, instructions, programmation, durées et case d'accusé repartent à zéro au lieu d'être recopiés (à
 * ressaisir par programmerEtape). Le courrier d'origine et le mode de réalisation (point 50) ne sont pas recopiés :
 * l'étape enchaînée ne naît pas du courrier de la précédente ; ni les dates de la demande (J67, R24), pour la même
 * raison. Refus : identifiant ou collaborateur vides, date invalide
 * ou antérieure à la réalisation, étape non réalisée. L'anti-doublon avec les étapes nées d'un courrier :
 * etapes-courrier.enchainerEtapeDossierSansDoublon.
 */
export function enchainerEtapeDossier(
  etape: EtapeDossier,
  processus: EtapeTypeProcessus[],
  { id, date, creeeParId }: { id: string; date: string; creeeParId: string },
): EtapeDossier | null {
  const nouvelId = texteObligatoire(id, 'Identifiant d’étape attendu.')
  const createur = texteObligatoire(
    creeeParId,
    'Enchaînement refusé : collaborateur qui déclenche l’enchaînement attendu (« Créée par », décision J20).',
  )
  verifierDateObligatoire(date, 'Date de création')
  if (etape.faitLe !== null && date < etape.faitLe)
    throw new Error(`Enchaînement refusé : le ${dateIsoVersFr(date)} précède la réalisation (${dateIsoVersFr(etape.faitLe)}).`)
  const suivante = enchainer(etape, processus, { id: nouvelId })
  if (!suivante) return null
  return sansOrigineCourrier({
    ...suivante,
    validationSansObjet: false,
    creeeLe: date,
    origine: 'manuelle',
    creeeParId: createur,
    demandeurNature: etape.demandeurNature,
    rattachements: etape.rattachements.map((r) => ({ ...r })),
    instructions: '',
    aFaireLe: null,
    validationPrevueLe: null,
    accuseAuDemandeur: false,
    durees: dureesVides(),
  })
}

/**
 * Retire courrier d'origine et mode de réalisation (point 50), et les deux dates de la demande (J67, R24) :
 * etapes.enchainer recopie toute l'étape précédente, champs facultatifs compris. Une étape qui ne les porte pas est
 * rendue à l'identique (aucune clé ajoutée).
 */
function sansOrigineCourrier({
  courrierOrigineId: _courrier,
  modeRealisation: _mode,
  demandeDateeDu: _dateeDu,
  demandeRecueLe: _recueLe,
  ...etape
}: EtapeDossier): EtapeDossier {
  return etape
}

/** Résultat de l'enchaînement depuis une étape d'une liste de contrôle (décision du 30/11/2026, F26). */
export interface ResultatEnchainementDeListe {
  /** L'étape enchaînée (enchainerEtapeDossier) ; null en fin de processus, ou quand son type est déjà dans la liste. */
  etape: EtapeDossier | null
  /** Étape du même type déjà présente dans la liste du dossier : citée, rien n'est créé ; null sinon. */
  dejaDansLaListe: EtapeDossier | null
  message: string | null
}

/**
 * Décision du 30/11/2026 (questions produit, F26) : pour une liste de contrôle (modèle d'usage « liste », dont toutes
 * les étapes sont créées d'un coup), le bouton Enchaînement ne crée pas une étape dont le type existe déjà dans la
 * liste du dossier : il la cite. `etapesDeLaListe` : les étapes de la liste du dossier (ListeControleInstanciee.etapes).
 * Type absent de la liste : enchainerEtapeDossier, inchangé (mêmes refus, J20 compris). « En cours depuis » n'est pas
 * touché (J23) : il compte depuis la création, soit le jour où la liste est créée.
 */
export function enchainerEtapeDeListe(
  etape: EtapeDossier,
  processus: EtapeTypeProcessus[],
  saisie: { id: string; date: string; creeeParId: string },
  etapesDeLaListe: readonly EtapeDossier[],
): ResultatEnchainementDeListe {
  const suivante = enchainerEtapeDossier(etape, processus, saisie)
  if (!suivante) return { etape: null, dejaDansLaListe: null, message: null }
  const deja = etapesDeLaListe.find((e) => e.id !== etape.id && e.etapeType !== null && e.etapeType === suivante.etapeType) ?? null
  if (deja === null) return { etape: suivante, dejaDansLaListe: null, message: null }
  return {
    etape: null,
    dejaDansLaListe: deja,
    message: `« ${deja.titre} » existe déjà dans la liste du dossier (étape ${deja.id}, créée le ${dateIsoVersFr(deja.creeeLe)}) : l’enchaînement ne la recrée pas.`,
  }
}

// ─── Étape automatique non réalisée après N jours ──────────────────────────────────────────

/**
 * N par défaut : réglage de GESTION du cabinet, modifiable (comme DELAIS_SUIVI_CONTENTIEUX) ; aucun texte ne le fixe et
 * il ne s'affiche jamais comme un délai légal. Décision du 30/11/2026 (questions produit, F27) : 30 jours gardés par
 * défaut, en réglage du cabinet seulement (une seule règle pour tous) ; un réglage par collaborateur pourra venir plus
 * tard si le besoin apparaît.
 */
export const JOURS_SUIVI_ETAPE_AUTOMATIQUE = 30

/**
 * Plafond de N (🔵 garde-fou VitFix, cent ans de 365 jours) : au-delà, la date de relance sortirait du calendrier
 * AAAA-MM-JJ et la règle s'inverserait. Pour neutraliser la règle, ne pas suivre la nature dans le réglage.
 */
export const JOURS_SUIVI_ETAPE_MAX = 36_500

export function verifierJoursSuiviEtape(jours: number): void {
  if (!Number.isInteger(jours) || jours < 0 || jours > JOURS_SUIVI_ETAPE_MAX)
    throw new Error(`Nombre de jours de suivi invalide (${jours}) : nombre entier de jours entre 0 et ${JOURS_SUIVI_ETAPE_MAX} attendu.`)
}

/** Étape automatique encore à faire : la seule que vise la règle des N jours (jamais une étape enchaînée : J20). */
const automatiqueAFaire = (etape: EtapeDossier, aujourdhui: string): boolean =>
  etape.origine === 'automatique' && etatEtape(etape, aujourdhui).statut === 'a_faire'

/**
 * Date de relance (création + N) d'une étape automatique encore à faire, même future : le suivi « à faire » la reçoit et
 * le réglage y applique l'horizon et la règle du week-end, comme aux autres natures. Null pour une étape manuelle ou
 * réalisée. Refus : relance au-delà du 31/12/9999 (création aberrante).
 */
export function relanceEtapeAutomatique(
  etape: EtapeDossier,
  aujourdhui: string,
  jours: number = JOURS_SUIVI_ETAPE_AUTOMATIQUE,
): string | null {
  verifierAujourdhui(aujourdhui)
  verifierJoursSuiviEtape(jours)
  if (!automatiqueAFaire(etape, aujourdhui)) return null
  const relanceLe = ajouterJours(etape.creeeLe, jours)
  if (!estDateIsoValide(relanceLe))
    throw new Error(`Relance de l’étape ${etape.id} hors calendrier : création le ${dateIsoVersFr(etape.creeeLe)} + ${jours} jours.`)
  return relanceLe
}

/**
 * La fiche : étape automatique encore à faire N jours après sa création (borne incluse), avec ou sans limite, à relancer
 * depuis le `relanceLe`. Null pour une étape manuelle, réalisée, ou trop récente. Décision sur l'écart en jours, et non
 * sur les chaînes de dates.
 */
export function etapeAutomatiqueNonRealisee(
  etape: EtapeDossier,
  aujourdhui: string,
  jours: number = JOURS_SUIVI_ETAPE_AUTOMATIQUE,
): { relanceLe: string; ouverteDepuisJours: number } | null {
  verifierAujourdhui(aujourdhui)
  verifierJoursSuiviEtape(jours)
  if (!automatiqueAFaire(etape, aujourdhui)) return null
  const ouverteDepuisJours = ecartJours(etape.creeeLe, aujourdhui)
  return ouverteDepuisJours >= jours ? { relanceLe: ajouterJours(etape.creeeLe, jours), ouverteDepuisJours } : null
}

// ─── Usages du cabinet (décision J24) ───────────────────────────────────────────────────────

/** Étapes automatiques d'usage : réglages activables du cabinet, jamais une obligation légale ou contractuelle. */
export interface UsagesEtapesCabinet {
  /** « Copie au CS pour info » à la mise en demeure d'un contentieux (🟢 tranche 42) : usage du cabinet (J24). */
  copieAuCsPourInfo: boolean
}

/** Inactif par défaut (décision J41) : le cabinet active l'usage par son réglage. */
export const USAGES_ETAPES_CABINET_PAR_DEFAUT: Readonly<UsagesEtapesCabinet> = { copieAuCsPourInfo: false }

/** 🟢 Titre observé (tranche 42). */
export const TITRE_COPIE_AU_CS_POUR_INFO = 'Copie au CS pour info'

export interface DeclencheurCopieAuCs {
  id: string
  /** Dossier Contentieux de la mise en demeure, auquel l'étape est rattachée. */
  contentieuxId: string
  /** Date de la mise en demeure : date de création de l'étape (tranche 42). */
  miseEnDemeureLe: string
  demandeurId: string
  demandeurNature: NatureDemandeurEtape
  realisateurId?: string | null
  etapeType?: string | null
}

/**
 * Étape automatique « Copie au CS pour info », créée « Automatique » à la date de la mise en demeure et rattachée au
 * dossier Contentieux, si l'usage est actif ; null sinon, et par défaut (J41 : usage inactif sans réglage du cabinet).
 * Mêmes contrôles que creerEtapeDossier ; l'étape relève de la règle des N jours comme toute étape automatique. Sans
 * courrier d'origine ni mode de réalisation : la règle « courrier → étape type » du point 50 (etapes-courrier.ts,
 * regleCopieAuCsPourInfo) en fait le premier cas, à la même étape près de ces deux champs.
 */
export function etapeCopieAuCsPourInfo(
  declencheur: DeclencheurCopieAuCs,
  usages: UsagesEtapesCabinet = USAGES_ETAPES_CABINET_PAR_DEFAUT,
): EtapeDossier | null {
  if (!usages.copieAuCsPourInfo) return null
  return creerEtapeDossier({
    id: declencheur.id,
    titre: TITRE_COPIE_AU_CS_POUR_INFO,
    etapeType: declencheur.etapeType ?? null,
    creeeLe: declencheur.miseEnDemeureLe,
    origine: 'automatique',
    creeeParId: null,
    demandeurId: declencheur.demandeurId,
    demandeurNature: declencheur.demandeurNature,
    realisateurId: declencheur.realisateurId ?? null,
    rattachements: [creerRattachement('Contentieux', declencheur.contentieuxId)],
  })
}
