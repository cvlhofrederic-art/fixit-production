import { DEMO_COPROPRIETAIRES } from '@/components/administrateur-judiciaire/data/coproprietaires'
import { DEMO_COPROPRIETES, type CoproprieteDemo } from '@/components/administrateur-judiciaire/data/coproprietes'
import { DEMO_NOTIFICATIONS } from '@/components/administrateur-judiciaire/data/notifications'
import { DEMO_OBLIGATIONS } from '@/components/administrateur-judiciaire/data/obligations'
import { DEMO_PRESTATAIRES } from '@/components/administrateur-judiciaire/data/prestataires'
import { DEMO_TACHES } from '@/components/administrateur-judiciaire/data/taches'
import { PREFIXE_BASE_REELLE } from '@/lib/administrateur-judiciaire/db/base-active'
import { genererId } from '@/lib/administrateur-judiciaire/db/ids'
import {
  repoBanques,
  repoCoproprietaires,
  repoCoproprietes,
  repoEcheances,
  repoLots,
  repoMandats,
  repoNotifications,
  repoPrestataires,
  repoTaches,
} from '@/lib/administrateur-judiciaire/db/repositories'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { dateFrVersDate } from '@/lib/administrateur-judiciaire/domain/dates'
import type { Tantiemes } from '@/lib/administrateur-judiciaire/domain/format'
import { DATE_DEMO_ISO, lireModeStocke } from '@/lib/administrateur-judiciaire/mode'

/** Remplissage de la base locale avec le jeu de démonstration, au premier lancement en mode démo. */

/**
 * Rien de la démonstration ne s'écrit en mode réel (mode relu dans le stockage), ni dans une base de données réelles,
 * quel que soit le mode enregistré : un autre onglet peut changer la clé de mode entre le chargement de la page et son
 * rechargement, et rien ne permettrait ensuite de retirer la démonstration d'une base réelle (décision du 16/12/2026).
 */
const demonstrationInterdite = (): boolean => lireModeStocke() === 'reel' || ajDb.name.startsWith(PREFIXE_BASE_REELLE)

/** Auteur des écritures du seed. */
const ACTEUR_SEED_DEMO: string | null = null

/**
 * Compte bancaire fictif de la copropriété de démonstration par défaut (Le Clos des Vignes), décision du 26/11/2026
 * (PR 799, rb-07 A) : sans lui, l'import d'un relevé et « Nouvel arrêté » restent bloqués faute de compte. IBAN fictif
 * de clé valide, déjà publié comme exemple de test ; les autres copropriétés n'ont pas de compte. Ajouté par
 * ajouterCompteBancaireDemo, hors du jeu de démonstration de la maquette (initialiserBaseDemo), dont les tests
 * d'oracle figent les tables et le journal.
 */
export const COMPTE_BANCAIRE_DEMO = {
  id: 'B-DEMO-C2',
  coproprieteId: 'C2',
  nature: 'courant',
  libelle: 'Compte principal',
  iban: 'FR7630006000011234567890189',
  bic: null,
  etablissement: null,
  actif: true,
} as const

/** Auteur porté par le journal d'activité et par `updatedBy` pour la mise à jour des anciens mandats de démonstration. */
export const ACTEUR_MISE_A_JOUR_DEMO = 'VitFix · mise à jour de la démonstration (décision du 30/11/2026)'

/**
 * États que le jeu de démonstration écrivait avant la décision du 30/11/2026 (questions produit, F30), par identifiant de
 * copropriété : un mandat de démonstration qui les porte encore n'a pas été modifié (mettreAJourMandatsDemo).
 */
const ANCIENS_ETATS_DEMO: ReadonlyMap<string, { statut: string; pill: string }> = new Map([
  ['C1', { statut: 'En cours', pill: 'sage' }],
  ['C2', { statut: 'Échéance proche', pill: 'amber' }],
  ['C3', { statut: 'Prorogation demandée', pill: 'rust' }],
  ['C4', { statut: 'Notification en cours', pill: 'gold' }],
])

/**
 * Instant de référence de la démonstration : 9 h, heure LOCALE, le jour de démonstration (chaîne sans fuseau).
 * Repli des dates de mandat et de tâche illisibles, base des anciennetés « il y a … » des notifications.
 */
export const INSTANT_REFERENCE_DEMO = new Date(`${DATE_DEMO_ISO}T09:00:00`)

/**
 * Date d'une notification de démonstration d'après son ancienneté (« il y a 8 min », « il y a 2 h », « il y a 3 j »,
 * « hier »). Tout autre texte renvoie l'instant de référence lui-même (même instance).
 */
export function dateDepuisAncienneteDemo(anciennete: string): Date {
  const minutes = anciennete.match(/il y a (\d+) min/)
  if (minutes) return new Date(INSTANT_REFERENCE_DEMO.getTime() - Number(minutes[1]) * 6e4)
  const heures = anciennete.match(/il y a (\d+) h/)
  if (heures) return new Date(INSTANT_REFERENCE_DEMO.getTime() - Number(heures[1]) * 36e5)
  const jours = anciennete.match(/il y a (\d+) j/)
  return jours
    ? new Date(INSTANT_REFERENCE_DEMO.getTime() - Number(jours[1]) * 864e5)
    : anciennete === 'hier'
      ? new Date(INSTANT_REFERENCE_DEMO.getTime() - 864e5)
      : INSTANT_REFERENCE_DEMO
}

/**
 * Tantièmes « numérateur/dénominateur » des lots de démonstration ; partie illisible ou absente → 0
 * (différent de parserTantiemes de l'import, qui a d'autres règles).
 */
export function decomposerTantiemesDemo(texte: string): Tantiemes {
  const [numerateur, denominateur] = texte.split('/').map(Number)
  return {
    numerateur: numerateur || 0,
    denominateur: denominateur || 0,
  }
}

/**
 * Insère le jeu de démonstration, séquentiellement, via les repositories (une entrée de journal par création).
 * Ne fait rien en mode réel, dans une base de données réelles (demonstrationInterdite) ou si la base contient déjà des
 * copropriétés.
 *
 * Correctif d'un défaut hérité de la maquette : le contrôle de la base vide et toutes les insertions forment une seule
 * transaction. Un seed interrompu (onglet fermé ou rechargé, erreur d'écriture) est entièrement annulé, donc refait au
 * lancement suivant ; auparavant, les premières insertions restaient et la démonstration demeurait partielle (le
 * contrôle « base déjà remplie » empêchait toute reprise). Un second onglet attend la fin de la transaction.
 * Mêmes données, mêmes identifiants et même journal d'activité qu'avant.
 */
async function peuplerBaseDemo(): Promise<void> {
  if (demonstrationInterdite()) return
  await ajDb.transaction('rw', ajDb.tables, async () => {
    if ((await ajDb.coproprietes.count()) === 0) await insererJeuDemo()
  })
}

/**
 * Ce que la décision du 30/11/2026 (questions produit, F30) fixe dans un mandat de démonstration : statut, couleur, et
 * date de la demande de prorogation, qui est un champ daté et non un statut.
 */
const etatMandatDemo = (copro: CoproprieteDemo) => ({
  statut: copro.statut,
  pill: copro.pill,
  ...(copro.prorogationDemandeeLe ? { prorogationDemandeeLe: dateFrVersDate(copro.prorogationDemandeeLe) } : {}),
})

/** Insertions du jeu de démonstration (appelée dans la transaction de peuplerBaseDemo, sur une base sans copropriété). */
async function insererJeuDemo(): Promise<void> {
  const idsParNomCopro = new Map<string, string>()
  for (const copro of DEMO_COPROPRIETES) {
    await repoCoproprietes.create(
      {
        code: copro.code,
        nom: copro.nom,
        adresse: copro.adresse,
        nbLots: copro.lots,
        budget: copro.budget,
        depense: copro.depense,
        impayes: copro.impayes,
        fondsTravaux: copro.fondsTravaux,
      },
      {
        id: copro.id,
        actor: ACTEUR_SEED_DEMO,
      },
    )
    idsParNomCopro.set(copro.nom, copro.id)
    await repoMandats.create(
      {
        coproprieteId: copro.id,
        fondement: copro.fondement,
        motif: copro.motif,
        tribunal: copro.tribunal,
        rg: copro.rg,
        ordonnance: dateFrVersDate(copro.ordonnance) || INSTANT_REFERENCE_DEMO,
        dureeMois: copro.dureeMois,
        echeance: dateFrVersDate(copro.echeance) || INSTANT_REFERENCE_DEMO,
        notifOrdonnance: copro.notifOrdonnance,
        ...etatMandatDemo(copro),
      },
      {
        actor: ACTEUR_SEED_DEMO,
      },
    )
  }
  for (const coproprietaire of DEMO_COPROPRIETAIRES) {
    const coproprieteId = idsParNomCopro.get(coproprietaire.copro)
    if (!coproprieteId) continue
    const lot = await repoLots.create(
      {
        coproprieteId,
        numero: coproprietaire.lot,
        tantiemes: decomposerTantiemesDemo(coproprietaire.tantiemes),
      },
      {
        id: genererId(),
        actor: ACTEUR_SEED_DEMO,
      },
    )
    await repoCoproprietaires.create(
      {
        lotId: lot.id,
        nom: coproprietaire.nom,
        tel: coproprietaire.tel,
        mail: coproprietaire.mail,
        solde: coproprietaire.solde,
        statut: coproprietaire.statut,
      },
      {
        id: coproprietaire.id,
        actor: ACTEUR_SEED_DEMO,
      },
    )
  }
  for (const prestataire of DEMO_PRESTATAIRES)
    await repoPrestataires.create(
      {
        nom: prestataire.nom,
        metier: prestataire.metier,
        ville: prestataire.ville,
        siret: prestataire.siret,
        decennale: prestataire.decennale === 'Oui',
        note: Number(String(prestataire.note).replace(',', '.')),
        interventions: prestataire.interventions,
        statut: prestataire.statut,
        pill: prestataire.pill,
      },
      {
        id: prestataire.id,
        actor: ACTEUR_SEED_DEMO,
      },
    )
  for (const obligation of DEMO_OBLIGATIONS) {
    const coproprieteId = idsParNomCopro.get(obligation.copro) || null
    // Obligation retenue seulement si sa copropriété est retrouvée par son nom ; date null si elle n'est pas
    // « JJ/MM/AAAA » (« En continu »).
    if (coproprieteId)
      await repoEcheances.create(
        {
          coproprieteId,
          objet: obligation.objet,
          base: obligation.base,
          date: dateFrVersDate(obligation.date),
          statut: obligation.statut,
        },
        {
          id: obligation.id,
          actor: ACTEUR_SEED_DEMO,
        },
      )
  }
  for (const notification of DEMO_NOTIFICATIONS)
    await repoNotifications.create(
      {
        kind: notification.kind,
        titre: notification.title,
        description: notification.desc,
        date: dateDepuisAncienneteDemo(notification.time),
        lu: false,
        coproprieteId: null,
      },
      {
        id: notification.id,
        actor: ACTEUR_SEED_DEMO,
      },
    )
  for (const tache of DEMO_TACHES)
    await repoTaches.create(
      {
        libelle: tache.title,
        due: dateFrVersDate(tache.due) || INSTANT_REFERENCE_DEMO,
        assigneId: null,
      },
      {
        id: tache.id,
        actor: ACTEUR_SEED_DEMO,
      },
    )
}

/**
 * Ajoute le compte bancaire fictif à la copropriété de démonstration par défaut (rb-07 A, décision du 26/11/2026) : en
 * mode démonstration seulement, si la copropriété existe et n'a encore aucun compte (actif ou clôturé). Idempotent :
 * une base de démonstration déjà remplie reçoit le compte une seule fois, un compte clôturé ou créé à la main n'est
 * jamais doublé. Une écriture au journal d'activité, comme toute création de compte.
 */
export async function ajouterCompteBancaireDemo(): Promise<void> {
  if (demonstrationInterdite()) return
  await ajDb.transaction('rw', ajDb.tables, async () => {
    if (!(await ajDb.coproprietes.get(COMPTE_BANCAIRE_DEMO.coproprieteId))) return
    if ((await ajDb.banques.where('coproprieteId').equals(COMPTE_BANCAIRE_DEMO.coproprieteId).count()) > 0) return
    await repoBanques.create({ ...COMPTE_BANCAIRE_DEMO }, { id: COMPTE_BANCAIRE_DEMO.id, actor: ACTEUR_SEED_DEMO })
  })
}

/**
 * Base de démonstration remplie avant la décision du 30/11/2026 (questions produit, F30) : le jeu de démonstration n'est
 * inséré que dans une base vide, un navigateur qui l'avait déjà ouvert garderait donc les anciens états, affichés deux
 * fois (statut et indicateur). Les mandats de démonstration restés inchangés reçoivent le statut, la couleur et la date de
 * demande de prorogation du jeu actuel. En mode démonstration seulement ; un mandat dont le statut, la couleur ou la
 * demande de prorogation a été modifié est laissé tel quel. Idempotent : un mandat à jour ne porte plus l'ancien état.
 * Une entrée au journal d'activité par mandat, sous l'auteur ACTEUR_MISE_A_JOUR_DEMO.
 */
export async function mettreAJourMandatsDemo(): Promise<void> {
  if (demonstrationInterdite()) return
  await ajDb.transaction('rw', [ajDb.mandats, ajDb.activityLog], async () => {
    for (const copro of DEMO_COPROPRIETES) {
      const ancien = ANCIENS_ETATS_DEMO.get(copro.id)
      const mandats = await ajDb.mandats.where('coproprieteId').equals(copro.id).toArray()
      const inchanges = mandats.filter(
        (mandat) => mandat.statut === ancien?.statut && mandat.pill === ancien.pill && !mandat.prorogationDemandeeLe,
      )
      for (const mandat of inchanges) await repoMandats.update(mandat.id, etatMandatDemo(copro), { actor: ACTEUR_MISE_A_JOUR_DEMO })
    }
  })
}

/** Auteur porté par le journal d'activité et par `updatedBy` pour la mise à jour des textes de démonstration des Tilleuls. */
export const ACTEUR_MISE_A_JOUR_PROROGATION_DEMO = 'VitFix · mise à jour de la démonstration (décision du 02/12/2026, #927 · 5 A)'

/** Tâche de démonstration des Tilleuls, telle que le jeu l'écrivait avant la décision du 02/12/2026 (#927 · 5 A). */
const ANCIENNE_TACHE_PROROGATION_DEMO = { id: 't03', libelle: 'Déposer la requête en prorogation de mission' }

/** Notification de démonstration des Tilleuls, telle que le jeu l'écrivait avant la décision du 02/12/2026 (#927 · 5 A). */
const ANCIENNE_NOTIFICATION_PROROGATION_DEMO = {
  id: 'n07',
  titre: 'Prorogation à demander',
  description: 'Les Tilleuls · mission art. 29-1 expirée le 05/05 · requête au TJ',
}

/**
 * Base de démonstration remplie avant la décision du 02/12/2026 (#927 · 5, réponse A du référent métier) : la demande de
 * prorogation des Tilleuls est datée du 20/04/2026, mais la tâche t03 (« Déposer la requête en prorogation de mission »)
 * et la notification n07 (« Prorogation à demander ») disaient la requête non déposée. Elles reçoivent les textes du jeu
 * actuel (DEMO_TACHES, DEMO_NOTIFICATIONS) : libellé de la tâche ; titre et description de la notification. En mode
 * démonstration seulement ; une tâche ou une notification dont le texte n'est plus l'ancien (modifiée par l'utilisateur,
 * ou déjà à jour) est laissée telle quelle ; échéance, date et état « lu » ne changent pas. Une entrée au journal
 * d'activité par élément mis à jour, sous l'auteur ACTEUR_MISE_A_JOUR_PROROGATION_DEMO.
 */
export async function mettreAJourProrogationDemo(): Promise<void> {
  if (demonstrationInterdite()) return
  const tache = DEMO_TACHES.find((candidate) => candidate.id === ANCIENNE_TACHE_PROROGATION_DEMO.id)
  const notification = DEMO_NOTIFICATIONS.find((candidate) => candidate.id === ANCIENNE_NOTIFICATION_PROROGATION_DEMO.id)
  await ajDb.transaction('rw', [ajDb.taches, ajDb.notifications, ajDb.activityLog], async () => {
    const tacheEnregistree = await ajDb.taches.get(ANCIENNE_TACHE_PROROGATION_DEMO.id)
    if (tache && tacheEnregistree?.libelle === ANCIENNE_TACHE_PROROGATION_DEMO.libelle)
      await repoTaches.update(tacheEnregistree.id, { libelle: tache.title }, { actor: ACTEUR_MISE_A_JOUR_PROROGATION_DEMO })
    const notificationEnregistree = await ajDb.notifications.get(ANCIENNE_NOTIFICATION_PROROGATION_DEMO.id)
    if (
      notification &&
      notificationEnregistree?.titre === ANCIENNE_NOTIFICATION_PROROGATION_DEMO.titre &&
      notificationEnregistree.description === ANCIENNE_NOTIFICATION_PROROGATION_DEMO.description
    )
      await repoNotifications.update(
        notificationEnregistree.id,
        { titre: notification.title, description: notification.desc },
        { actor: ACTEUR_MISE_A_JOUR_PROROGATION_DEMO },
      )
  })
}

/** Auteur porté par le journal d'activité et par `updatedBy` pour la mise à jour de la notification des honoraires des Tilleuls. */
export const ACTEUR_MISE_A_JOUR_HONORAIRES_DEMO = 'VitFix · mise à jour de la démonstration (suite de #1001 · c1)'

/** Notification de démonstration des Tilleuls, telle que le jeu l'écrivait avant le retrait de « taxation » (suite de #1001 · c1). */
const ANCIENNE_NOTIFICATION_HONORAIRES_DEMO = {
  id: 'n03',
  titre: 'Honoraires taxés',
  description: 'Les Tilleuls · état de frais 2025 taxé par le juge (14\u00A0400\u00A0€)',
}

/**
 * Base de démonstration remplie avant le retrait de « taxation » (suite de #1001 · c1) : la cloche lit le jeu actuel, mais
 * l'assistant reçoit la notification enregistrée (ia/contexte-agent.ts). Comme mettreAJourProrogationDemo : titre et
 * description du jeu actuel, en mode démonstration seulement et si l'ancien texte est intact ; une entrée au journal
 * d'activité.
 */
export async function mettreAJourHonorairesDemo(): Promise<void> {
  if (demonstrationInterdite()) return
  const ancienne = ANCIENNE_NOTIFICATION_HONORAIRES_DEMO
  const notification = DEMO_NOTIFICATIONS.find((candidate) => candidate.id === ancienne.id)
  await ajDb.transaction('rw', [ajDb.notifications, ajDb.activityLog], async () => {
    const enregistree = await ajDb.notifications.get(ancienne.id)
    if (!notification || enregistree?.titre !== ancienne.titre || enregistree.description !== ancienne.description) return
    await repoNotifications.update(
      ancienne.id,
      { titre: notification.title, description: notification.desc },
      { actor: ACTEUR_MISE_A_JOUR_HONORAIRES_DEMO },
    )
  })
}

/** Initialisation en cours (partagée par les appels concurrents). */
let initialisationEnCours: Promise<void> | null = null

/**
 * Remplit la base locale avec la démonstration si nécessaire. Deux appels concurrents (double effet du StrictMode de
 * développement) partagent la même exécution : sans cela, tous deux verraient une base vide et dupliqueraient les lots
 * (identifiants aléatoires). Un appel ultérieur refait la vérification, comme dans la maquette.
 */
export function initialiserBaseDemo(): Promise<void> {
  if (!initialisationEnCours)
    initialisationEnCours = peuplerBaseDemo().finally(() => {
      initialisationEnCours = null
    })
  return initialisationEnCours
}
