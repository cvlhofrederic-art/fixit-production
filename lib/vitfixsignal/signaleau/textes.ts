// ── Vitfix Signal — constat Signal'Eau : textes des écrans du résident ─────────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 12. TOUS SONT DES PROPOSITIONS, à relire avec ceux de l'ancien outil (tâche 16).
// Repris de l'outil Signal'Eau (v2) quand ils tiennent les règles de la relecture juridique du 07/12/2026, sinon
// réécrits ; les explications de l'ancien outil (lib/vitfixsignal/constat-dde/textes.ts, déjà relues) sont reprises
// telles quelles, sauf le bloc « L’outil de constat », réécrit pour rester vrai quand un lien ou un devis part.
// Règles tenues par tests/components/vitfixsignal/signaleau-outil.test.tsx :
//   - « 5 jours ouvrés » n'est jamais le délai : seulement le minimum que la loi impose au contrat (R6) ;
//   - le cabinet « gère l'immeuble » ; « syndic » ne reste que dans « syndic ou gérant » (rubrique du modèle) ;
//   - « {cabinet} ne voit pas ce que vous écrivez » est reformulé : le cabinet voit les réponses quand le résident l'invite
//     par un lien à remplir sa partie (parties communes) ; l'information due (RGPD, art. 13) doit le dire ;
//   - ni le nom de la convention entre assureurs, ni seuil en euros ; {cabinet} est le nom du cabinet, jamais une personne.
// Les textes de l'ancien outil affichés par ces écrans passent tous par ici (aide, etapes, signature, effacement,
// document, erreurs) : les gardes du test valent pour eux aussi, et les écrans n'importent rien d'autre. Écrits pour
// l'ancien outil, deux ne tenaient plus quand un lien ou un devis part (correction du 10/12/2026) : la mention du logo
// (« {cabinet} ne remplit pas le constat, ne le signe pas et n'en reçoit pas copie ») et « rien n'a été envoyé ».
// Pas de texte de l'écran « guide » de la v2 (délais affirmatifs, convention nommée), ni de ses modes déclaration et
// contestation, ni de son rappel d'agenda.

import { TEXTES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'

const TC = TEXTES_CONSTAT_DDE
const AIDE = TC.aide
const TITRE_OUTIL = 'L’outil de constat'
const ANCIEN_OUTIL = AIDE.sections.find((s) => s.titre === TITRE_OUTIL)

export const TEXTES_SIGNALEAU = {
  /** À la place du lien et du devis, quand la page n'a pas de preuve de signalement valable (absente ou expirée). */
  sansPreuve: 'Pour faire remplir l’autre partie ou demander un devis, déposez d’abord votre signalement sur cette page.',
  /** En-tête de l'outil (v2). */
  entete: {
    nom: 'Constat amiable',
    complement: 'dégât des eaux',
    /**
     * Accompagne le logo du cabinet (au-dessus de l'outil, sur la page) : son seul rôle de fournisseur de l'outil. Rien
     * sur le remplissage, la signature ou la copie, que le lien de l'autre partie rend possibles.
     */
    mentionLogo: 'Outil mis à disposition par {cabinet}, qui gère l’immeuble. Son logo ne vaut ni accord ni avis sur ce que vous déclarez.',
  },
  /** Ancien outil : retour à la page, pré-remplissage annoncé, mention de bas de page. */
  aide: {
    retour: AIDE.retour,
    retourSignalement: AIDE.retourSignalement,
    preRempli: AIDE.preRempli,
    mentionFinale: AIDE.mentionFinale,
  },
  /** Écran d'accueil : « D'où vient l'eau ? » (v2). */
  accueil: {
    titre: 'Dégât des eaux :',
    titreAccent: 'que faire ?',
    intro: 'Les bons gestes, puis le constat avec la bonne personne',
    enCours: 'Vous avez un constat en cours',
    enCoursDate: 'Vous avez un constat en cours (dégât du {date})',
    reprendre: 'Reprendre mon constat',
    etapesTitre: 'Les étapes principales',
    etapes: [
      { titre: 'Arrêtez l’eau et protégez-vous', texte: 'Fermez le robinet d’arrivée d’eau. Coupez l’électricité si l’eau touche des prises ou des lampes.' },
      // v2 : « Le voisin, le syndic ou le gardien » ; le cabinet peut être administrateur provisoire.
      { titre: 'Prévenez les bonnes personnes', texte: 'Votre voisin, {cabinet}, qui gère l’immeuble, et votre propriétaire si vous êtes locataire.' },
      { titre: 'Prenez des photos', texte: 'Gardez les objets abîmés jusqu’au passage de l’expert.' },
      { titre: 'Remplissez le constat amiable', texte: 'Un seul constat, signé par les deux parties.' },
      // v2 : « Déclarez à votre assureur sous 5 jours ouvrés » (formule affirmative écartée, R6).
      {
        titre: 'Déclarez le sinistre à votre assureur',
        texte: 'Faites-le dès que vous constatez les dégâts. Le délai est celui de votre contrat ; la loi lui impose un minimum de 5 jours ouvrés.',
      },
    ],
    origineTitre: 'D’où vient l’eau ?',
  },
  /** Origine choisie alors qu'un constat est en cours (fenêtre de la v2, dans la page). */
  nouveau: {
    titre: 'Un constat est déjà en cours',
    question: 'Que voulez-vous faire ?',
    continuer: 'Continuer le constat en cours',
    commencer: 'Commencer un nouveau constat',
    avertissement: 'Un nouveau constat efface les réponses du constat en cours.',
    annuler: 'Annuler',
  },
  /** Explications : celles de l'ancien outil, bloc « L’outil de constat » réécrit. */
  sections: [
    ...AIDE.sections.filter((s) => s.titre !== TITRE_OUTIL),
    {
      titre: TITRE_OUTIL,
      paragraphes: [
        // Tâche 13 : l'outil envoie désormais, mais seulement sur une action du résident (lien, invitation, devis).
        'L’outil prépare un document sur votre téléphone. Il n’envoie rien sans une action de votre part : créer un lien pour l’autre partie, inviter {cabinet} à remplir sa partie, ou demander un devis. C’est vous qui transmettez le document à votre assureur. En copropriété, remettez-en aussi un exemplaire à {cabinet}.',
        'Si vous choisissez de faire remplir l’autre partie par un lien, ou de demander un devis, les réponses nécessaires sont envoyées à ce moment-là, et seulement à ce moment-là.',
        '{cabinet} gère l’immeuble : la copropriété peut être concernée par le sinistre. {cabinet} ne voit ce que vous écrivez dans le constat que si vous le lui remettez, ou si vous l’invitez par un lien à remplir sa partie. Il ne le vérifie pas. Décrivez seulement ce que vous avez constaté vous-même. Si vous ne connaissez pas l’origine de la fuite, laissez la question sans réponse.',
        // Durée de garde et pré-remplissage : paragraphes de l'ancien outil, inchangés.
        ...(ANCIEN_OUTIL?.paragraphes.slice(2) ?? []),
      ],
    },
  ],
  /** Étapes des questions (navigation de l'ancien outil, puis textes de la v2). */
  etapes: {
    progression: TC.etapes.progression,
    precedent: TC.etapes.precedent,
    suivant: TC.etapes.suivant,
    retirerReponse: TC.etapes.retirerReponse,
    facultatif: TC.etapes.facultatif,
    navigation: 'Étapes du constat',
    aller: 'Aller à l’étape {n} : {titre}',
    /** Première étape de l'autre partie (v2 : carte « Partager le constat », sans le partage, qui vient avec le lien). */
    autrePartie: 'Cette partie concerne {qui}. Vous pouvez la passer : elle pourra être complétée plus tard.',
    autrePersonne: 'l’autre personne',
    cabinet: '{cabinet}, qui gère l’immeuble',
    passer: 'Passer à l’étape {n}',
  },
  champ: {
    /** Texte libre qui commence par une image collée (data URL) : refusé par les routes des liens. */
    imageRefusee: 'Ce champ n’accepte que du texte : une image ne peut pas y être collée.',
  },
  /** Zones de signature (SignatureConstatDdeQr, reprise de l'ancien outil, affiche ces textes-là). */
  signature: TC.signature,
  /** Sous chaque zone de signature, selon l'origine (v2) ; chacun trace la sienne. */
  signatures: {
    voisin: { A: 'Vous signez ici.', B: 'Votre voisin signe ici.' },
    chezmoi: { A: 'Votre voisin signe ici.', B: 'Vous signez ici.' },
    // v2 : « Le syndic signe ici, ou sur son téléphone grâce au lien. »
    communes: { A: 'Vous signez ici.', B: '{cabinet} signe sa partie lui-même : ne signez pas à sa place.' },
  },
  recap: {
    modifier: 'Modifier',
    vide: 'Rien de renseigné.',
    oui: 'Oui',
  },
  effacement: TC.effacement,
  /** Document : textes de l'ancien outil, sauf « prêt » (fin.pret). */
  document: {
    titre: TC.document.titre,
    intro: TC.document.intro,
    enCours: TC.document.enCours,
    telecharger: TC.document.telecharger,
    coupes: TC.document.coupes,
    transmettre: TC.document.transmettre,
    apresTransmission: TC.document.apresTransmission,
  },
  erreurs: TC.erreurs,
  /** Fin du récapitulatif : le document. */
  fin: {
    creer: 'Créer le PDF',
    imprimer: 'Imprimer pour signer à la main',
    /** Ancien outil : « … rien n'a été envoyé », faux quand un lien ou un devis est parti. */
    pret: 'Le document est prêt, sur votre téléphone.',
    pretSansSignature: 'Le document est prêt, sans signature : imprimez-le, puis chaque partie le signe à la main.',
    /** Réponse coupée dont la question n'est plus à l'écran (réponses changées depuis) : jamais son identifiant. */
    coupeSansTitre: 'une réponse',
  },
  /**
   * Lien de l'autre partie (tâche 13, v2 écrans « lien » et « lienShare »). {partie} : la lettre de la partie invitée ;
   * {cabinet} : le nom du cabinet, invité seulement quand la fuite vient des parties communes.
   */
  lien: {
    ouvrir: 'Faire remplir l’autre partie',
    question: 'Qui va remplir la partie {partie} ?',
    voisin: 'Le voisin, ou l’autre personne concernée',
    cabinet: '{cabinet}, qui gère l’immeuble',
    unique: 'Le lien est unique, valable 30 jours, pour une seule personne. Il n’ouvre que ce constat.',
    // Correction du tour 1 de la tâche 14 (arbitrage 41) : avant de signer, la personne invitée relit vos déclarations
    // (page de l'invité, bloc « Ce que {nom} a indiqué ») ; sa signature porte sur tout le constat.
    partage: 'La personne invitée remplit sa partie sur son téléphone. Avant de signer, elle voit vos réponses, sans votre signature : sa signature portera sur l’ensemble du constat.',
    appareil: 'Gardez ce téléphone et ce navigateur : la réponse ne pourra être reprise dans votre constat que depuis eux.',
    nomRequis: 'Indiquez d’abord votre nom dans votre partie : il est montré à la personne invitée.',
    /**
     * Adresse web dans une réponse que la personne invitée verrait (audit de sécurité du lot 2, B5) : refusée avant tout
     * envoi. {questions} : les réponses à corriger, « étape : question », entre guillemets.
     */
    adresseWebRefusee: 'Une adresse de site web ne peut pas être envoyée avec le lien. Retirez-la de {questions}, puis réessayez.',
    creer: 'Créer le lien',
    inviter: 'Envoyer l’invitation à {cabinet}',
    creation: 'Envoi en cours…',
    retour: 'Annuler',
    envoiTitre: 'Envoyez le lien',
    envoiSous: 'À l’autre personne, par le moyen de votre choix. Le message est déjà rédigé.',
    messageLibelle: 'Message à envoyer',
    message: 'Bonjour, {nom} vous envoie le constat amiable du dégât des eaux{date}{adresse}. Merci de remplir votre partie et de signer sur votre téléphone, sans rien installer, avec ce lien valable jusqu’au {echeance} : {url}',
    messageDate: ' du {date}',
    messageAdresse: ' ({adresse})',
    sujet: 'Constat amiable dégât des eaux à remplir',
    sms: 'SMS',
    whatsapp: 'WhatsApp',
    email: 'E-mail',
    copier: 'Copier le message',
    copie: 'Message copié.',
    copieImpossible: 'La copie n’a pas fonctionné : sélectionnez le message, puis copiez-le.',
    partager: 'Envoyer avec une autre appli',
    partageImpossible: 'Le partage n’a pas fonctionné : utilisez un autre moyen ci-dessus.',
    termine: 'Terminé',
    adresseIndisponible: 'Le lien ne peut pas être préparé depuis cette page.',
    invitationEnvoyee: 'Invitation envoyée par e-mail à {cabinet}.',
    suiviTitre: 'Lien de la partie {partie}',
    dates: 'Lien créé le {cree}, valable jusqu’au {echeance}.',
    enAttente: 'En attente de la réponse.',
    repondu: 'Réponse reçue : la partie {partie} est remplie et signée.',
    avantEcheance: 'Reprenez-la avant le {echeance} : passé cette date, le lien ne s’ouvre plus et la réponse ne peut plus être lue.',
    reprendre: 'Reprendre la partie {partie}',
    lecture: 'Lecture de la réponse…',
    // Correction du tour 1 (arbitrage 38), étendue par l'arbitrage 40 (tâche 14, tour 1), bornée par l'arbitrage 43
    // (tour 2) : la personne invitée a signé le constat tel qu'elle l'a lu ; une réponse changée après la copie, parmi
    // celles qu'elle a lues ou données (projectionPourLien, liens.ts), retire sa signature importée ; « Fait à » et « Le »
    // ne lui sont pas montrés et peuvent changer. signatureRetiree, affichée par l'outil sur chaque écran, le dit.
    // Audit de sécurité du lot 2 (M1) : le lien se ferme (et la réponse s'efface du serveur) au téléchargement du PDF
    // signé, plus à sa création. « Sans changer ses réponses ni les vôtres » est retiré : la phrase contredisait la suite
    // (« Fait à » et « Le » peuvent changer), qui dit la règle.
    copiee: 'La partie {partie} est dans votre constat, avec sa signature. Créez le PDF, puis téléchargez-le : le lien sera fermé à ce moment-là. Sa signature porte sur le constat tel qu’elle l’a lu : si vous changez une réponse qu’elle a lue ou donnée, sa signature sera retirée. « Fait à » et « Le » peuvent changer.',
    signatureRetiree: 'Une réponse du constat a changé après la signature de la partie {partie} : sa signature est retirée du constat. Elle devra signer à nouveau, sur papier ou par un nouveau lien.',
    // Audit de sécurité du lot 2 (M2) : la zone qui porte la signature reçue par le lien ne se trace ni ne s'efface ;
    // le résident peut seulement retirer cette signature (l'état de la zone, son bouton, puis la note de l'outil).
    signatureRecue: 'Signature reçue par le lien : elle ne peut pas être modifiée ici.',
    retirerSignature: 'Retirer la signature reçue',
    signatureRetireeParVous: 'Vous avez retiré la signature reçue de la partie {partie}. Elle devra signer à nouveau, sur papier ou par un nouveau lien.',
    // Arbitrages 42 et 44 (tâche 14, tour 2) : réponse signée sur des déclarations qui ont changé depuis la création du
    // lien (ou lien d'un brouillon d'avant l'empreinte) ; ses réponses sont copiées, pas sa signature.
    signatureAnterieure: 'La partie {partie} est dans votre constat, sans sa signature : elle a signé une version antérieure du constat, changée depuis la création du lien. Elle doit signer à nouveau, sur papier ou par un nouveau lien.',
    ferme: 'Le PDF téléchargé porte la partie {partie} et sa signature. Le lien est fermé : la réponse n’est plus gardée en ligne.',
    fermetureEchouee: 'Le lien n’a pas pu être fermé. Réessayez ; sinon, il se fermera seul le {echeance}.',
    fermer: 'Fermer le lien',
    renvoyer: 'Renvoyer le lien',
    annuler: 'Annuler le lien',
    annulerQuestion: 'Annuler le lien ? La personne ne pourra plus ouvrir le constat avec ce lien.',
    annulerConfirmer: 'Annuler le lien',
    annulerGarder: 'Garder le lien',
    annulation: 'Annulation en cours…',
    annule: 'Le lien est annulé.',
    expire: 'Le lien a expiré : il ne s’ouvre plus.',
    introuvable: 'Ce lien n’est plus disponible.',
    repris: 'La réponse a déjà été reprise : le lien est fermé.',
    /**
     * Ajouté aux questions « Effacer mes réponses » et « Commencer un nouveau constat » quand un lien est en cours ;
     * textes communs avec la carte de reprise de la page du QR code (TEXTES_CONSTAT_DDE.lienEnCours).
     */
    effacementAnnule: TC.lienEnCours.effacement,
    annulationEchouee: TC.lienEnCours.annulationEchouee,
  },
  /**
   * Page de la personne invitée par un lien (tâche 14, v2 écrans « recv ») : le voisin, ou le cabinet qui gère l'immeuble
   * (parties communes). {nom} : le nom que le résident a indiqué en créant le lien, jamais vérifié : ce qu'il a rempli
   * est présenté comme indiqué par lui, jamais comme un fait (« Une personne qui indique s’appeler {nom} déclare… »,
   * « d’après {nom} », « Ce que {nom} a indiqué » ; correction du tour 1 de la tâche 14) ; {partie} : une lettre ;
   * {date} et {adresse} : lien.messageDate et lien.messageAdresse remplis, ou vides. Liens finis (expiré, annulé,
   * utilisé) et coupure : textes de la v2 (recvErr).
   */
  invite: {
    lecture: 'Ouverture du constat…',
    intro: {
      titre: 'Votre partie du constat amiable',
      demande: 'Une personne qui indique s’appeler {nom} déclare un dégât des eaux{date}{adresse} et vous invite à remplir et à signer la partie {partie} du constat amiable.',
      /** Carte des informations de l'autre partie utiles à la personne invitée (v2 recvIntro). */
      partieResident: 'Partie {partie}, d’après {nom}',
      resume: { qual: 'Qualité', etage: 'Étage', ass: 'Assureur', contrat: 'N° de contrat' },
      /**
       * Information de la personne invitée : l'information complète (RGPD, art. 13) est pour la tâche 16. Exacte au
       * 10/12/2026 (serveur-liens.ts) : la réponse n'est lue que par le suivi du résident ; la reprise, envoyée après la
       * création du PDF signé avec elle, et l'annulation (« Effacer mes réponses » et « nouveau constat » comprises)
       * l'effacent ; sinon le lien expire (au plus 30 jours après sa création : DUREE_LIEN_CONSTAT_JOURS, contrainte de la
       * base), plus rien n'en est lu, puis la purge quotidienne des liens expirés le supprime (route du cron des purges).
       */
      information: 'Vos réponses et votre signature ne servent qu’à ce constat. Elles sont effacées quand la personne qui vous a envoyé ce lien crée le constat signé avec elles ou annule le lien. Sinon, le lien expire le {echeance} : elles ne sont plus lisibles, puis sont supprimées lors du nettoyage quotidien. Cette page ne garde rien sur votre appareil.',
      commencer: 'Voir et remplir ma partie',
    },
    etapes: {
      /** Bouton de gauche de la première étape : retour à la présentation (v2 : « Précédent »). */
      retour: 'Retour',
      envoyer: 'Envoyer ma partie',
      envoi: 'Envoi en cours…',
      /**
       * Bloc ouvert au-dessus de la signature (arbitrage 41) : tout ce que le résident a rempli hors la partie invitée,
       * étape par étape, en libellés neutres.
       */
      declarations: 'Ce que {nom} a indiqué',
      /**
       * À la place de signature.aide (« laisser cette case vide ») : texte de l'arbitrage 41, puis la signature à la main
       * (tâche 14, tour 2). Selon le rôle du lien : le cabinet a reçu l'invitation par e-mail, pas d'une personne ; {nom}
       * est le nom indiqué par le résident.
       */
      aideSignature: {
        voisin: 'Votre signature figurera sur l’ensemble du constat, avec ces déclarations. Pour signer plutôt à la main, demandez à la personne qui vous a envoyé ce lien d’imprimer le constat.',
        syndic: 'Votre signature figurera sur l’ensemble du constat, avec ces déclarations. Pour signer plutôt à la main, demandez à {nom}, qui a commencé ce constat, de l’imprimer.',
      },
      signatureRequise: 'Signez avant d’envoyer votre partie.',
      tropLourd: 'Votre partie est trop lourde pour être envoyée, le plus souvent à cause de la signature. Effacez-la, tracez-la de nouveau plus simplement et raccourcissez les textes les plus longs, puis renvoyez : vos réponses sont gardées.',
      /** Signature qui n'est pas l'image de la zone (audit du lot 2, B4) : refusée avant l'envoi, comme la route le ferait. */
      signatureIllisible: 'La signature n’a pas pu être enregistrée. Effacez-la, tracez-la de nouveau, puis renvoyez : vos réponses sont gardées.',
    },
    envoyee: {
      titre: 'Votre partie est envoyée',
      texte: 'Elle n’est pas encore dans le constat : la personne qui vous a envoyé ce lien la reprend, puis crée le constat signé. Aucun exemplaire n’est envoyé depuis cette page : demandez-lui une copie.',
    },
    /** Écrans d'un lien qui ne s'ouvre pas, ou plus ; « Réessayer » sous les trois derniers (débit, coupure, service). */
    erreurs: {
      non_valable: { titre: 'Lien non valable', texte: 'Ce lien est incomplet. Ouvrez de nouveau le lien reçu, en entier, ou demandez-en un nouveau à la personne qui vous l’a envoyé.' },
      expire: { titre: 'Ce lien a expiré', texte: 'Il était valable 30 jours. Demandez un nouveau lien à la personne qui vous l’a envoyé.' },
      annule: { titre: 'Ce lien a été annulé', texte: 'La personne qui vous l’a envoyé l’a annulé. Contactez-la si besoin.' },
      utilise: { titre: 'Ce lien a déjà été utilisé', texte: 'La partie du constat a déjà été remplie avec ce lien.' },
      introuvable: { titre: 'Lien introuvable', texte: 'Vérifiez que le lien est complet, ou demandez-en un nouveau. Un lien expiré peut aussi ne plus être reconnu.' },
      /** Envoi refusé : une réponse est déjà arrivée par ce lien (double appui, autre onglet ou appareil). */
      deja: { titre: 'Votre partie a déjà été envoyée', texte: 'Une réponse est déjà arrivée par ce lien, peut-être depuis un autre onglet ou un autre appareil : elle ne peut pas être remplacée. Pour la corriger, contactez la personne qui vous a envoyé le lien.' },
      debit: { titre: 'Trop de demandes', texte: 'Trop de demandes depuis cette connexion. Patientez quelques minutes, puis réessayez.' },
      reseau: { titre: 'Pas de connexion', texte: 'Le constat ne peut pas s’ouvrir sans Internet. Réessayez dans un instant.' },
      serveur: { titre: 'Constat indisponible', texte: 'Le service ne répond pas. Réessayez dans quelques minutes.' },
    },
    reessayer: 'Réessayer',
  },
  /** Demande de devis (tâche 13) : transmise à Vitfix, jamais au cabinet. */
  devis: {
    ouvrir: 'Demander un devis',
    titre: 'Demander un devis de réparation',
    intro: 'Pour les dommages indiqués dans votre partie, vous pouvez demander un devis de réparation.',
    destinataire: 'La demande est transmise à Vitfix, et non à {cabinet}. Seules les informations ci-dessous sont envoyées : vérifiez-les et complétez-les.',
    champs: {
      nom: 'Nom et prénom',
      telephone: 'Téléphone',
      email: 'Adresse e-mail (facultatif)',
      adresse: 'Adresse des dommages',
      dommages: 'Dommages à réparer',
      assureur: 'Assureur (facultatif)',
      contrat: 'N° de contrat (facultatif)',
    },
    envoyer: 'Envoyer la demande',
    envoi: 'Envoi de la demande…',
    retour: 'Annuler',
    envoyee: 'Votre demande de devis a été transmise à Vitfix.',
    aRemplir: 'Ce champ est à remplir.',
    tropLong: 'Ce texte est trop long : {max} caractères au plus.',
    emailInvalide: 'Cette adresse e-mail n’est pas valable.',
    refuse: 'Ce texte contient un retour à la ligne ou un caractère refusé.',
  },
  /** Échecs d'un envoi (lien, suivi, devis) : phrases fixes, jamais le texte du serveur. Un code par clé (api-liens.ts). */
  erreursEnvoi: {
    preuve_invalide: 'Votre signalement n’a pas pu être vérifié. Déposez un nouveau signalement sur cette page, puis réessayez.',
    lien_inactif: 'Le lien n’est plus proposé pour cet immeuble. Vous pouvez imprimer le constat pour le faire signer à la main.',
    role_refuse: 'Ce choix n’est pas possible pour ce constat.',
    trop_de_liens: 'Le nombre de liens pour ce signalement est atteint. Vous pouvez imprimer le constat pour le faire signer à la main.',
    plafond_liens: 'Le nombre de liens est atteint pour aujourd’hui. Réessayez demain, ou imprimez le constat pour le faire signer à la main.',
    plafond_syndic: 'Trop d’invitations ont été envoyées à {cabinet} dans l’heure. Réessayez plus tard.',
    syndic_deja_invite: 'Une invitation à {cabinet} est déjà enregistrée pour ce signalement.',
    syndic_injoignable: '{cabinet} ne peut pas recevoir l’invitation par e-mail. Faites remplir la partie par une autre personne avec un lien, ou imprimez le constat pour le faire signer à la main.',
    reessayer: 'Une demande est déjà en cours. Patientez quelques secondes, puis réessayez.',
    migration_requise: 'Ce service n’est pas encore disponible. Réessayez plus tard.',
    trop_lourd: 'Vos réponses sont trop longues pour être envoyées. Raccourcissez les textes les plus longs, puis réessayez.',
    envoi_impossible: 'L’envoi n’a pas abouti. Réessayez dans quelques minutes.',
    plafond_devis: 'Le nombre de demandes de devis est limité par jour. Réessayez demain.',
    image_refusee: 'Une réponse contient une image : seul du texte peut être envoyé. Retirez-la, puis réessayez.',
    debit: 'Trop de demandes depuis cette connexion. Patientez quelques minutes, puis réessayez.',
    reseau: 'Pas de connexion. Vérifiez votre réseau, puis réessayez.',
    invalide: 'Une réponse n’a pas été acceptée. Vérifiez vos réponses, puis réessayez.',
    introuvable: 'Ce lien n’est plus disponible.',
    expire: 'Le lien a expiré : il ne s’ouvre plus.',
    annule: 'Le lien est annulé.',
    utilise: 'Ce lien a déjà servi.',
    indisponible: 'Ce service est momentanément indisponible. Réessayez plus tard, ou imprimez le constat.',
    serveur: 'Le service ne répond pas. Réessayez dans quelques minutes.',
  },
} as const
