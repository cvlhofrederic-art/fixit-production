// ── Vitfix Signal — constat amiable dégât des eaux : textes d'écran ──────────────────────────────────────────────
//
// TOUS LES TEXTES DE CE FICHIER SONT DES PROPOSITIONS (relecture juridique du 07/12/2026, décision R8) : ils restent à
// valider par le référent métier puis par le cabinet avant la mise en ligne, et l'écran qui les porte est un brouillon
// soumis pour accord. Ils reprennent la section 3 de la relecture (carte de confirmation, page d'aide), adaptés au cas
// de l'incendie (texte unique, R2) et à la durée de garde de 30 jours (R5). Corrections du 08/12/2026 après relecture
// indépendante, elles aussi des propositions : durée de garde dite telle qu'elle s'applique (purge à l'ouverture d'une
// page de signalement, navigateur qui peut effacer plus tôt), cabinet « qui gère l'immeuble » (il peut être
// administrateur provisoire et non syndic ; « syndic ou gérant » ne reste que là où c'est la rubrique du modèle),
// avertissement des réponses coupées dans le document, rappel du PDF téléchargé après l'effacement.
// Règles de fond tenues par tests/lib/vitfixsignal-constat-dde-textes.test.ts :
//   - le nom de la convention entre assureurs n'apparaît nulle part, ni aucun seuil : son édition en vigueur n'a pas
//     été lue (relecture, section 7) ;
//   - le délai de déclaration n'est jamais donné comme « vous avez 5 jours ouvrés » (R6) : le délai est celui du
//     contrat, la loi lui fixe un minimum (Code des assurances, art. L. 113-2, lu sur Légifrance le 07/12/2026) ;
//   - aucune promesse d'envoi ; ce que l'outil envoie (lien, invitation, devis) est dit par signaleau/textes.ts ;
//   - {cabinet} est le nom du cabinet, jamais une personne.
// Français seulement : la proposition n'existe pas sur une page en portugais (declenchement.ts).

import { DUREE_CONSTAT_DDE_JOURS } from '@/lib/vitfixsignal/constat-dde/stockage'

export const TEXTES_CONSTAT_DDE = {
  /**
   * Carte de l'écran de confirmation du signalement (types « plomberie » et « dégât des eaux » seulement : depuis le
   * 09/12/2026, l'incendie et les autres sinistres ont leur propre ligne dans la liste et ne voient pas cette carte).
   */
  proposition: {
    titre: 'Dégât des eaux dans votre logement ?',
    texte: 'Vous pouvez préparer un constat amiable dégât des eaux à remettre à votre assureur. Il est facultatif et ne remplace pas votre déclaration.',
    bouton: 'Préparer le constat',
    delai: 'Ce signalement prévient {cabinet}. Il ne remplace pas la déclaration à votre propre assureur : faites-la dès que vous avez connaissance du sinistre. Le délai est celui de votre contrat ; la loi lui impose un minimum de 5 jours ouvrés.',
  },
  /** Carte de la page du QR code quand un constat est resté en cours sur l'appareil. */
  reprise: {
    titre: 'Un constat amiable est en cours sur ce téléphone',
    // Relecture juridique de la tâche 16 (I1) : « sur ce téléphone seulement » était faux avec un lien en cours (les
    // réponses que l'autre partie peut lire sont alors aussi gardées en ligne).
    texte: 'Vos réponses sont enregistrées sur ce téléphone. Elles sont gardées {jours} jours au plus après votre dernière modification ; passé ce délai, elles sont effacées dès que vous rouvrez une page de signalement. Votre navigateur peut aussi les effacer plus tôt. Si vous avez créé un lien pour l’autre partie, celles qu’elle peut lire sont aussi gardées en ligne jusqu’à la fermeture ou l’annulation du lien, et au plus tard jusqu’au lendemain de son expiration.',
    reprendre: 'Reprendre le constat',
    effacer: 'Effacer mes réponses',
  },
  /**
   * Lien de l'autre partie en cours (constat Signal'Eau, tâche 13, arbitrages 5 et 39) : annulé au serveur avant tout
   * effacement du constat, depuis l'outil comme depuis la carte de reprise de la page.
   */
  lienEnCours: {
    // Relecture juridique de la tâche 16 (m2) : l'annulation efface ce qui est gardé en ligne ; après un échec, tout y
    // reste jusqu'à l'échéance (la clé de suivi est perdue avec les réponses). Revue finale de la branche : le lien
    // s'ouvre jusqu'à {echeance}, mais sa ligne n'est supprimée qu'au nettoyage quotidien qui suit, d'où « lendemain ».
    effacement: 'Le lien envoyé pour l’autre partie sera aussi annulé, et les réponses gardées en ligne effacées.',
    annulation: 'Annulation du lien en cours…',
    annulationEchouee: 'Vos réponses sont effacées de ce téléphone, mais le lien n’a pas pu être annulé : il reste utilisable jusqu’au {echeance}, et les réponses envoyées avec lui restent gardées en ligne jusqu’au lendemain de cette date au plus tard.',
  },
  /** Page d'aide, avant les questions. */
  aide: {
    retour: 'Retour à la confirmation',
    retourSignalement: 'Retour au signalement',
    sections: [
      {
        titre: 'Quand déclarer ?',
        paragraphes: [
          'Dès que vous constatez les dégâts. Votre contrat fixe le délai ; il ne peut pas être inférieur à 5 jours ouvrés (Code des assurances, art. L. 113-2). Si le délai est dépassé, déclarez quand même : l’assureur ne peut refuser pour ce seul motif que si votre contrat le prévoit et s’il prouve que le retard lui a causé un préjudice.',
        ],
      },
      {
        titre: 'Le constat amiable',
        paragraphes: [
          'C’est un document facultatif qui décrit le dégât des eaux. Chaque personne concernée le remplit et le signe : vous, votre voisin, votre propriétaire si vous êtes locataire, et {cabinet}, qui gère l’immeuble, si les parties communes sont concernées. Il n’existe pas de modèle officiel : votre assureur peut demander le sien.',
          'Locataire, prévenez aussi votre propriétaire.',
        ],
      },
      {
        titre: 'Votre voisin est absent ?',
        paragraphes: ['Remplissez votre partie et déclarez le sinistre à votre assureur sans attendre. Le constat pourra être complété plus tard.'],
      },
      {
        titre: 'Signature',
        paragraphes: ['Vous pouvez signer à l’écran ou imprimer le document et le signer à la main. Si votre assureur refuse la signature à l’écran, imprimez-le.'],
      },
      {
        titre: 'Qui s’occupe de quoi ?',
        paragraphes: [
          'Chaque personne touchée déclare le sinistre à son propre assureur. Si la fuite vient des parties communes, {cabinet} déclare le sinistre à l’assureur de l’immeuble. Cela ne remplace pas votre propre déclaration.',
        ],
      },
      {
        titre: 'L’outil de constat',
        paragraphes: [
          // Durée de garde et pré-remplissage seulement. Ce que l'outil envoie et ce que le cabinet voit du constat sont
          // écrits par Signal'Eau (signaleau/textes.ts), qui place ses paragraphes avant ceux-ci : les deux de l'ancien
          // outil (« il n'envoie rien », « {cabinet} ne voit pas ce que vous écrivez »), faux depuis le lien et le devis et
          // affichés par aucun écran, sont retirés (tâche 16).
          'Vos réponses restent enregistrées sur ce téléphone, sauf les signatures. Elles sont gardées {jours} jours au plus après votre dernière modification ; passé ce délai, elles sont effacées dès que vous rouvrez une page de signalement. Votre navigateur peut aussi les effacer plus tôt. Vous pouvez les effacer tout de suite avec le bouton « Effacer mes réponses ». Elles peuvent contenir les coordonnées de votre voisin : effacez-les une fois le constat transmis.',
          '{preRempli}',
        ],
      },
    ],
    /** Dernier paragraphe de « L'outil de constat », selon ce qui est réellement pré-rempli. */
    preRempli: {
      immeubleEtCabinet: 'L’adresse de l’immeuble et les coordonnées de {cabinet} sont déjà remplies : vérifiez-les.',
      cabinetSeul: 'Les coordonnées de {cabinet} sont déjà remplies : vérifiez-les.',
    },
    mentionFinale: 'Cet outil est proposé par {cabinet} et réalisé par Vitfix. Il n’est ni édité ni validé par un assureur ou par l’administration. Les informations données sont générales et ne remplacent pas le conseil de votre assureur ou d’un avocat.',
  },
  /** Questions, étape par étape. */
  etapes: {
    progression: 'Étape {n} sur {total}',
    precedent: 'Précédent',
    suivant: 'Suivant',
    retirerReponse: 'Retirer ma réponse',
    facultatif: 'Aucune réponse n’est obligatoire.',
    chargement: 'Chargement du constat…',
  },
  signature: {
    titre: 'Signature de la partie {partie}',
    aide: 'Chaque personne trace sa propre signature, avec le doigt ou la souris. Vous pouvez aussi laisser cette case vide et signer à la main après impression.',
    zone: 'Zone de signature de la partie {partie}',
    effacer: 'Effacer la signature',
    signee: 'Signature tracée.',
    vide: 'Aucune signature tracée.',
  },
  effacement: {
    bouton: 'Effacer mes réponses',
    question: 'Effacer de ce téléphone toutes vos réponses à ce constat et les signatures ? Cette action ne peut pas être annulée.',
    confirmer: 'Oui, effacer',
    annuler: 'Non, garder mes réponses',
    fait: 'Vos réponses ont été effacées de ce téléphone. Si vous avez téléchargé le constat, le fichier PDF reste dans les téléchargements de votre téléphone : supprimez-le vous-même.',
    incomplet: 'Vos réponses n’ont pas pu être effacées de ce téléphone. Effacez les données du site dans les réglages de votre navigateur.',
  },
  document: {
    titre: 'Votre constat',
    intro: 'Le document reprend le modèle de constat amiable en trois exemplaires : un pour chaque partie et un pour le syndic ou le gérant de l’immeuble.',
    enCours: 'Création du document…',
    telecharger: 'Télécharger le constat (PDF)',
    /** Avertissement quand une réponse ne tient pas dans sa case du modèle ; {liste} : les questions concernées. */
    coupes: 'Certaines réponses sont trop longues pour leur case et sont coupées dans le document : {liste}. Raccourcissez-les, ou complétez à la main après impression.',
    transmettre: 'C’est vous qui le transmettez : à votre assureur, à l’autre partie, et à {cabinet} pour l’exemplaire destiné au syndic ou au gérant de l’immeuble. Vous pouvez l’imprimer pour le signer à la main.',
    apresTransmission: 'Une fois le constat transmis, effacez vos réponses de ce téléphone.',
  },
  erreurs: {
    modele: 'Le modèle du constat n’a pas pu être chargé. Vérifiez votre connexion, puis réessayez.',
    creation: 'Le document n’a pas pu être créé. Réessayez ; si le problème continue, effacez la signature tracée à l’écran et signez à la main après impression.',
    enregistrement: 'Vos réponses ne peuvent pas être enregistrées sur ce téléphone : elles seront perdues si vous fermez cette page.',
    reessayer: 'Réessayer',
  },
  /** Fenêtre de réglage du cabinet, dans l'espace (super admin). */
  reglage: {
    bouton: 'Constat dégât des eaux',
    titre: 'Constat amiable dégât des eaux — {cabinet}',
    intro: 'Après un signalement de plomberie ou de dégât des eaux dans un logement, la page de confirmation peut proposer de préparer un constat amiable dégât des eaux. Sans le lien, rien n’est envoyé au cabinet. Seule une demande de devis, si le résident la fait, part à Vitfix. La proposition n’existe que sur les pages en français.',
    chargement: 'Chargement du réglage…',
    indisponible: 'Ce réglage n’est pas encore disponible : la base de données n’a pas reçu sa mise à jour.',
    active: 'Proposition activée le {date}',
    inactive: 'Proposition inactive',
    logoAccorde: 'Logo sur la page du constat : accord enregistré le {date}',
    logoSansAccord: 'Logo sur la page du constat : pas d’accord enregistré',
    adresse: 'Adresse du cabinet inscrite dans la rubrique « syndic » du constat',
    adresseAide: 'Adresse postale du cabinet, sur une ligne. Jamais le nom d’un gestionnaire ni une ligne directe.',
    adresseInvalide: 'L’adresse doit compter entre 10 et 200 caractères.',
    adresseRequise: 'L’adresse du cabinet est nécessaire pour activer la proposition.',
    accordProposition: 'Le cabinet a donné son accord écrit pour proposer le constat sur ses pages de signalement.',
    accordLogo: 'Le cabinet a donné son accord écrit pour que son logo paraisse sur la page du constat (jamais sur le document).',
    accordRequis: 'Cochez l’accord écrit du cabinet avant d’activer.',
    languePt: 'Ce cabinet est en portugais : la proposition ne s’affichera pas sur ses pages.',
    enregistrer: 'Enregistrer',
    activer: 'Activer la proposition',
    suspendre: 'Désactiver la proposition',
    fermer: 'Fermer',
    enregistre: 'Réglage enregistré.',
    rien: 'Aucun changement à enregistrer.',
    activee: 'La proposition est activée.',
    suspendue: 'La proposition est désactivée.',
    erreur: 'Le réglage n’a pas pu être enregistré. Réessayez.',
    refuse: 'Vous n’avez pas le droit de modifier ce réglage.',
    // Couleurs de l'outil et lien d'invitation (plan Signal'Eau du 09/12/2026, tâche 8). Bouton « Couleurs par défaut »,
    // libellé du lien repris du plan ; « au moins 4,5 contre le blanc » et « au moins 3 » : règles du plan. Phrase du lien :
    // « autre partie », jamais « syndic » (relecture juridique du 07/12/2026 : le cabinet peut être administrateur
    // provisoire, et c'est lui qui est invité pour les parties communes).
    couleurPrincipale: 'Couleur principale de l’outil',
    couleurPrincipaleAide: 'Fond des boutons, sous un texte blanc. Vide : couleur de l’outil.',
    couleurAccent: 'Couleur d’accent de l’outil',
    couleurAccentAide: 'Titres, repères et contours, sur fond blanc. Vide : couleur de l’outil.',
    nuancierPrincipale: 'Nuancier de la couleur principale',
    nuancierAccent: 'Nuancier de la couleur d’accent',
    couleursDefaut: 'Couleurs par défaut',
    couleurFormat: 'Couleur non reconnue : saisissez « # » suivi de 6 caractères de 0 à 9 ou de a à f, par exemple #1565c0.',
    couleurPrincipaleIllisible: 'Couleur trop claire pour le texte blanc des boutons : contraste de {ratio}, il faut au moins 4,5 contre le blanc.',
    couleurAccentIllisible: 'Couleur trop claire sur le fond blanc de l’outil : contraste de {ratio}, il faut au moins 3.',
    couleurIllisible: 'Une couleur n’a pas assez de contraste avec le blanc. Choisissez une couleur plus foncée.',
    apercu: 'Aperçu',
    apercuTitre: 'Dégât des eaux : que faire ?',
    apercuBouton: 'Suivant',
    lien: 'Lien pour faire remplir l’autre partie',
    // Relecture juridique de la tâche 16 (I7) : base de l'inscription au registre. Tout ce qui est gardé en ligne (les
    // réponses du résident montrées à l'invité aussi) et quand c'est effacé : la reprise part au téléchargement du
    // constat signé (audit de sécurité du lot 2, M1), l'annulation efface aussi, sinon la purge suit l'expiration.
    lienAide: 'Avec le lien, le service garde en ligne les réponses du résident que l’autre partie peut lire, puis les réponses et la signature de l’autre partie (un voisin, ou le cabinet lui-même pour les parties communes). Les réponses, la signature et le nom du résident sont effacés quand le résident télécharge le constat signé par l’autre partie ou annule le lien. La ligne du lien, avec ce qu’elle contient encore, est supprimée à l’expiration du lien (30 jours), lors de la purge quotidienne qui suit. Le lien demande l’adresse de contact et la politique de confidentialité du cabinet : la page du voisin invité les affiche. À inscrire au registre des traitements, avec le contrat de sous-traitance, avant de l’activer.',
    /** 409 cabinet_incomplet : lien demandé sans adresse de contact ou sans politique (fenêtre « Diffusion d’informations »). */
    lienIncomplet: 'Le lien ne peut pas être activé : le cabinet n’a pas d’adresse de contact ou de politique de confidentialité. Renseignez-les dans « Diffusion d’informations », puis réessayez.',
    migrationRequise: 'Les couleurs et le lien ne sont pas encore disponibles : la base de données n’a pas reçu sa mise à jour. Remettez les couleurs par défaut et décochez le lien pour enregistrer le reste.',
  },
} as const

/** Nombre de jours annoncé à l'écran : celui que le stockage applique. */
export const JOURS_ANNONCES_CONSTAT_DDE = DUREE_CONSTAT_DDE_JOURS
