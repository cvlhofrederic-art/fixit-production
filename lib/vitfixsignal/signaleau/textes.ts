// ── Vitfix Signal — constat Signal'Eau : textes des écrans du résident ─────────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 12. TOUS SONT DES PROPOSITIONS, à relire avec ceux de l'ancien outil (tâche 16).
// Repris de l'outil Signal'Eau (v2) quand ils tiennent les règles de la relecture juridique du 07/12/2026, sinon
// réécrits ; les explications de l'ancien outil (lib/vitfixsignal/constat-dde/textes.ts, déjà relues) sont reprises
// telles quelles, sauf le bloc « L’outil de constat », dont les premiers paragraphes sont écrits ici pour rester vrais
// quand un lien ou un devis part (l'ancien outil n'en garde que la durée de garde et le pré-remplissage).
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
/**
 * Ce qui est gardé en ligne de la personne invitée, et jusqu'à quand (relecture juridique de la tâche 16, B2). Exact au
 * 10/12/2026 (serveur-liens.ts) : la reprise, envoyée quand le résident télécharge le PDF qui porte la signature reçue
 * (audit de sécurité du lot 2, M1), et l'annulation effacent la réponse ; sinon le lien expire (au plus 30 jours après sa
 * création), plus rien n'en est lu, puis la purge quotidienne des liens expirés la supprime.
 */
const EFFACEMENT_EN_LIGNE = 'En ligne, elles sont effacées dès que cette personne enregistre le constat avec votre signature, ou annule le lien. Sinon, le lien expire le {echeance} : elles ne peuvent plus être lues, puis elles sont supprimées lors du nettoyage quotidien. Cette page ne garde rien sur votre appareil.'

export const TEXTES_SIGNALEAU = {
  /** À la place du lien et du devis, quand la page n'a pas de preuve de signalement valable (absente ou expirée). */
  sansPreuve: 'Pour faire remplir l’autre partie ou demander un devis, déposez d’abord votre signalement sur cette page.',
  /** La même, quand la demande de devis est éteinte pour le service (interrupteur) : seul le lien est proposé. */
  sansPreuveSansDevis: 'Pour faire remplir l’autre partie, déposez d’abord votre signalement sur cette page.',
  /** En-tête de l'outil (v2). */
  entete: {
    nom: 'Constat amiable',
    complement: 'dégât des eaux',
    /**
     * Accompagne le logo du cabinet (au-dessus de l'outil, sur la page) : son seul rôle de fournisseur de l'outil. Rien
     * sur le remplissage, la signature ou la copie, que le lien de l'autre partie rend possibles. Une seule mention pour
     * tous les cas (relecture juridique de la tâche 16, I6) : « ce qui est déclaré » vaut aussi pour les déclarations de
     * l'autre partie, que la personne invitée lit sous ce logo.
     */
    mentionLogo: 'Outil mis à disposition par {cabinet}, qui gère l’immeuble. Son logo n’est ni une signature, ni un accord, ni un avis sur ce qui est déclaré.',
    /** Page de la personne invitée, quand le cabinet n'a pas accordé son logo : elle lit quand même de qui vient l'outil. */
    mentionSansLogo: 'Outil mis à disposition par {cabinet}, qui gère l’immeuble.',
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
        // Tâche 13 : l'outil envoie désormais les réponses, mais seulement sur une demande du résident (lien, invitation,
        // devis). Tâche 16 : une fois le lien créé, il interroge le service de lui-même (suivi), sans aucune réponse.
        'L’outil prépare un document sur votre téléphone. Il n’envoie vos réponses que si vous le demandez : en créant un lien pour l’autre partie, en invitant {cabinet} à remplir sa partie, ou en demandant un devis. Tant qu’un lien est en cours, il vérifie de lui-même si l’autre partie a répondu, sans envoyer vos réponses. C’est vous qui transmettez le document à votre assureur. En copropriété, remettez-en aussi un exemplaire à {cabinet}.',
        // Relecture juridique de la tâche 16 (I1) : avec un lien, les réponses lues par l'autre partie sont aussi en ligne.
        // Correction du tour 1 : ce qui part est dit pour chaque envoi ; la ligne d'un lien expiré n'est supprimée qu'à la
        // purge quotidienne qui suit, d'où « au plus tard jusqu'au lendemain de son expiration ».
        'Avec un lien, seules les réponses que l’autre partie doit lire sont envoyées ; avec une demande de devis, seules celles du formulaire. Les réponses envoyées pour un lien sont gardées en ligne jusqu’à la fermeture ou l’annulation du lien, et au plus tard jusqu’au lendemain de son expiration.',
        // m4 : « Il ne le vérifie pas » suivait la phrase sur l'invitation du cabinet, qui, invité, lit avant de signer.
        '{cabinet} gère l’immeuble : la copropriété peut être concernée par le sinistre. {cabinet} ne voit ce que vous écrivez dans le constat que si vous le lui remettez, ou si vous l’invitez par un lien à remplir sa partie. Dans tous les cas, il ne vérifie pas ce que vous déclarez. Décrivez seulement ce que vous avez constaté vous-même. Si vous ne connaissez pas l’origine de la fuite, laissez la question sans réponse.',
        // Durée de garde et pré-remplissage : paragraphes de l'ancien outil, inchangés.
        ...(ANCIEN_OUTIL?.paragraphes ?? []),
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
    /**
     * Première étape de l'autre partie (v2 : carte « Partager le constat », sans le partage, qui vient avec le lien).
     * Relecture juridique de la tâche 16 (I8) : on peut écrire ce qu'on sait de l'autre partie, comme sur le papier ;
     * chacun signe lui-même. « SansLien » : ni lien en cours, ni lien proposé (réglage du cabinet, preuve du signalement).
     */
    autrePartie: {
      personne: 'Cette partie concerne l’autre personne. Vous pouvez écrire ce que vous savez, la lui faire remplir sur ce téléphone ou par un lien, ou la passer. Dans tous les cas, c’est elle qui signe.',
      personneSansLien: 'Cette partie concerne l’autre personne. Vous pouvez écrire ce que vous savez, la lui faire remplir sur ce téléphone, ou la passer. Dans tous les cas, c’est elle qui signe.',
      cabinet: 'Cette partie concerne {cabinet}, qui gère l’immeuble. Vous pouvez écrire ce que vous savez, l’inviter à la remplir par un lien, ou la passer. Dans tous les cas, c’est {cabinet} qui signe.',
      cabinetSansLien: 'Cette partie concerne {cabinet}, qui gère l’immeuble. Vous pouvez écrire ce que vous savez, ou la passer. Dans tous les cas, c’est {cabinet} qui signe.',
    },
    /**
     * Dernière étape de la partie du résident, quand un lien peut encore être créé (demande du 11/12/2026) : le lien de
     * l'autre partie se crée au récapitulatif, la dernière étape. {bouton} : le libellé du bouton (lien.ouvrir).
     */
    lienEnFin: {
      personne: 'Pour faire remplir sa partie à l’autre personne, sur son téléphone, allez jusqu’à la fin du constat : le lien se crée à la dernière étape, avec le bouton « {bouton} ».',
      cabinet: 'Pour inviter {cabinet} à remplir sa partie, allez jusqu’à la fin du constat : l’invitation se crée à la dernière étape, avec le bouton « {bouton} ».',
    },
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
    // Relecture juridique de la tâche 16 (I5 ; Code des assurances, art. L. 113-2) : « valable 30 jours » ne donne pas
    // 30 jours pour déclarer le sinistre.
    unique: 'Le lien est unique, valable 30 jours, pour une seule personne. Il n’ouvre que ce constat. N’attendez pas sa réponse pour déclarer le sinistre à votre assureur.',
    // Correction du tour 1 de la tâche 14 (arbitrage 41) : avant de signer, la personne invitée relit vos déclarations
    // (page de l'invité, bloc « Ce que {nom} a indiqué ») ; sa signature vaut pour tout le constat. Relecture juridique de
    // la tâche 16 (I2) : dit avant la création ce qui est gardé en ligne, pour qui, jusqu'à quand, et la règle de retrait
    // de la signature. Selon l'invité choisi : le cabinet reçoit un e-mail, et c'est lui qui lit les réponses.
    partage: {
      voisin: 'La personne invitée remplit sa partie sur son téléphone. Avant de signer, elle voit vos réponses, sans votre signature : sa signature vaut pour tout le constat. Ne changez plus vos réponses une fois le lien créé, sauf « Fait à » et « Le » : sinon sa signature ne sera pas reprise. Vos réponses sont gardées en ligne, pour le compte de {cabinet}, jusqu’à la fermeture ou l’annulation du lien, et au plus tard jusqu’au lendemain de son expiration.',
      syndic: '{cabinet} reçoit l’invitation par e-mail. Avant de signer, il voit vos réponses, sans votre signature : sa signature vaut pour tout le constat. Ne changez plus vos réponses une fois l’invitation envoyée, sauf « Fait à » et « Le » : sinon sa signature ne sera pas reprise. Vos réponses sont gardées en ligne jusqu’à la fermeture ou l’annulation du lien, et au plus tard jusqu’au lendemain de son expiration.',
    },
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
    // Relecture juridique de la tâche 16 (I8) : chacun remplit et signe sa partie lui-même.
    envoiSous: 'À l’autre personne, par le moyen de votre choix. Le message est déjà rédigé. Le lien est pour elle : ne remplissez pas et ne signez pas à sa place.',
    messageLibelle: 'Message à envoyer',
    // Relecture juridique de la tâche 16 (I10) : une invitation à remplir une partie, pas l'envoi d'un constat ; la
    // signature reste libre (« Vous pouvez », jamais « Merci de signer »).
    message: 'Bonjour, {nom} prépare un constat amiable pour le dégât des eaux{date}{adresse} et vous propose d’en remplir votre partie. Vous pouvez la remplir et la signer sur votre téléphone, sans rien installer, avec ce lien valable jusqu’au {echeance} : {url}',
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
    // Relecture juridique de la tâche 16 (I3, décision 56) : chacune des trois notes (signatureRetiree,
    // signatureRetireeParVous, signatureAnterieure) dit la cause ; la suite, signerDeNouveau, dit comment faire signer de
    // nouveau, selon le rôle du lien et selon qu'il est encore en cours (noteSignatureARefaire, LienSignalEauQr.tsx).
    signatureRetiree: 'Une réponse du constat a changé après la signature de la partie {partie} : sa signature est retirée du constat.',
    // Audit de sécurité du lot 2 (M2) : la zone qui porte la signature reçue par le lien ne se trace ni ne s'efface ;
    // le résident peut seulement retirer cette signature (l'état de la zone, son bouton, puis la note de l'outil).
    signatureRecue: 'Signature reçue par le lien : elle ne peut pas être modifiée ici.',
    retirerSignature: 'Retirer la signature reçue',
    signatureRetireeParVous: 'Vous avez retiré la signature reçue de la partie {partie}.',
    // Arbitrages 42 et 44 (tâche 14, tour 2) : réponse signée sur des déclarations qui ont changé depuis la création du
    // lien (ou lien d'un brouillon d'avant l'empreinte) ; ses réponses sont copiées, pas sa signature.
    signatureAnterieure: 'La partie {partie} est dans votre constat, sans sa signature : elle a signé une version antérieure du constat, changée depuis la création du lien.',
    /**
     * Suite des trois notes ci-dessus. Lien en cours : il faut l'annuler avant d'en créer un autre, et la première
     * réponse, signature comprise, reste gardée en ligne jusque-là, et au plus tard jusqu'au lendemain de {echeance},
     * la fin du lien (revue finale de la branche : la ligne d'un lien expiré n'est supprimée qu'au nettoyage quotidien
     * qui suit, comme le disent déjà sections et lien.partage). Cabinet invité : une
     * seule invitation par signalement, annulée comprise (refus syndic_deja_invite) : il ne reste que le papier.
     * « SansLien » : le lien a été annulé depuis. « Papier » (correction du tour 1) : aucun nouveau lien ne peut être
     * créé (réglage du cabinet, preuve du signalement) ; sinon la limite du signalement est dite, que l'écran ne connaît
     * pas d'avance (refus trop_de_liens).
     */
    signerDeNouveau: {
      voisin: 'Pour qu’elle signe de nouveau, imprimez le constat, ou annulez ce lien puis créez-en un nouveau (trois liens au plus par signalement). Tant que le lien n’est pas annulé, sa première réponse reste gardée en ligne, jusqu’au lendemain du {echeance} au plus tard.',
      syndic: 'Pour que {cabinet} signe de nouveau, imprimez le constat : une seule invitation par e-mail est possible pour un signalement. Annulez le lien pour effacer sa première réponse, gardée en ligne jusqu’au lendemain du {echeance} au plus tard.',
      voisinSansLien: 'Pour qu’elle signe de nouveau, imprimez le constat, ou créez un nouveau lien depuis le récapitulatif (trois liens au plus par signalement).',
      syndicSansLien: 'Pour que {cabinet} signe de nouveau, imprimez le constat : une seule invitation par e-mail est possible pour un signalement.',
      voisinPapier: 'Pour qu’elle signe de nouveau, imprimez le constat : un nouveau lien n’est plus proposé. Annulez le lien pour effacer sa première réponse, gardée en ligne jusqu’au lendemain du {echeance} au plus tard.',
      voisinSansLienPapier: 'Pour qu’elle signe de nouveau, imprimez le constat : un nouveau lien n’est plus proposé.',
    },
    ferme: 'Le PDF téléchargé porte la partie {partie} et sa signature. Le lien est fermé : la réponse n’est plus gardée en ligne.',
    fermetureEchouee: 'Le lien n’a pas pu être fermé. Réessayez ; sinon, il se fermera seul le {echeance}.',
    fermer: 'Fermer le lien',
    renvoyer: 'Renvoyer le lien',
    annuler: 'Annuler le lien',
    // Relecture juridique de la tâche 16 (m1) : l'annulation efface aussi une réponse déjà reçue.
    annulerQuestion: 'Annuler le lien ? La personne ne pourra plus l’ouvrir. Si elle a déjà répondu, sa réponse sera effacée.',
    /**
     * La même question, que la carte du lien pose d'elle-même quand la signature reçue est retirée ou n'a pas été reprise
     * (décision 56) : ce lien ne sert plus qu'à garder en ligne une réponse à refaire. Jamais d'annulation d'office.
     */
    annulerQuestionSignature: 'Annuler le lien ? La première réponse de la partie {partie}, gardée en ligne, sera effacée. Ce qu’elle a répondu reste dans votre constat.',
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
   * utilisé) et coupure : textes de la v2 (recvErr), avec « la personne qui vous a invité » (relecture juridique de la
   * tâche 16, m5 : le cabinet a reçu son lien par un e-mail de Vitfix Signal, pas d'une personne).
   */
  invite: {
    lecture: 'Ouverture du constat…',
    intro: {
      titre: 'Votre partie du constat amiable',
      demande: 'Une personne qui indique s’appeler {nom} déclare un dégât des eaux{date}{adresse} et vous invite à remplir et à signer la partie {partie} du constat amiable.',
      /** Sous la demande (relecture juridique de la tâche 16, I8) : on n'ouvre pas le lien à la place d'un autre. */
      concerne: 'Remplissez cette page seulement si cette partie vous concerne, ou si vous représentez la personne concernée.',
      /** Carte des informations de l'autre partie utiles à la personne invitée (v2 recvIntro). */
      partieResident: 'Partie {partie}, d’après {nom}',
      resume: { qual: 'Qualité', etage: 'Étage', ass: 'Assureur', contrat: 'N° de contrat' },
      /**
       * Information due à la personne invitée (RGPD, art. 13 ; relecture juridique de la tâche 16, B1 et B2, décisions
       * 57 et 58), complète à elle seule : un paragraphe par élément du tableau, sous le bouton. voisin : finalité et
       * caractère facultatif ; responsable ({cabinet}), sous-traitant et base légale ; destinataire et copie qu'il garde ;
       * effacement en ligne ; puis `droits` ({contact} : l'adresse de contact du cabinet, exigée pour activer le lien ;
       * `droitsSansContact` si elle manque) et le lien `politique` vers sa politique de confidentialité. syndic : le
       * cabinet invité est lui-même le responsable du traitement ; il lit à qui vont ses réponses et quand elles sont
       * effacées.
       */
      information: {
        voisin: [
          'Vos réponses et votre signature servent à établir ce constat amiable, et à rien d’autre. Rien ne vous oblige à répondre.',
          '{cabinet}, qui gère l’immeuble, propose cet outil : il est responsable du traitement de vos données. Vitfix fait fonctionner l’outil pour lui. {cabinet} n’a pas accès à vos réponses par cet outil. Ce traitement repose sur l’intérêt de {cabinet} à aider les occupants de l’immeuble à établir un constat.',
          // Correction du tour 1 : l'outil demande au résident de remettre un exemplaire au cabinet (document.transmettre,
          // sections) : le cabinet est un destinataire. « Par cet outil », plus haut, reste exact : il ne lit rien en ligne.
          'Vos réponses et votre signature sont remises à la personne qui vous a invité. Elle les garde sur son téléphone et dans le constat, qu’elle transmet aux assureurs et, en copropriété, à {cabinet}.',
          EFFACEMENT_EN_LIGNE,
        ],
        syndic: [
          'Vos réponses et votre signature servent à établir ce constat amiable. Elles sont remises à la personne qui a commencé le constat. Elle les garde sur son téléphone et dans le document, qu’elle transmet aux assureurs.',
          EFFACEMENT_EN_LIGNE,
        ],
        // Correction du tour 1 : la limitation du traitement est due aussi (RGPD, art. 13, § 2, b) ; pas la portabilité
        // (art. 20 : elle suppose le consentement ou un contrat, la base est ici l'intérêt légitime).
        droits: 'Vous pouvez demander à {cabinet} l’accès à vos données, leur correction, leur effacement ou la limitation de leur traitement, ou vous opposer à leur traitement : {contact}. Vous pouvez aussi saisir la CNIL (cnil.fr).',
        droitsSansContact: 'Vous pouvez demander à {cabinet} l’accès à vos données, leur correction, leur effacement ou la limitation de leur traitement, ou vous opposer à leur traitement. Vous pouvez aussi saisir la CNIL (cnil.fr).',
        politique: 'Politique de confidentialité de {cabinet}',
      },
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
       * À la place de signature.aide (« laisser cette case vide »). Relecture juridique de la tâche 16 (I4, décision 60) :
       * la signature vaut pour tout le constat ; « Fait à » et « Le », que la personne invitée ne voit pas, sont remplis
       * par le résident (la date par défaut est celle du jour où il a commencé : elle peut précéder la signature) ; en cas
       * de désaccord, ne pas signer ; signer à la main, c'est écrire ses réponses sur le papier (rien ne part sans
       * signature). Selon le rôle du lien : {nom} est le nom indiqué par le résident.
       */
      aideSignature: {
        voisin: 'Votre signature vaut pour tout le constat : ces déclarations et vos réponses. Le lieu et la date du constat sont inscrits par la personne qui vous a invité : la date peut être antérieure à votre signature. Si vous n’êtes pas d’accord avec une déclaration, ne signez pas et dites-le-lui. Pour signer à la main, demandez-lui un constat imprimé : vous y écrirez vos réponses.',
        syndic: 'Votre signature vaut pour tout le constat : ces déclarations et vos réponses. Le lieu et la date du constat sont inscrits par {nom}, qui a commencé ce constat : la date peut être antérieure à votre signature. Si vous n’êtes pas d’accord avec une déclaration, ne signez pas et dites-le-lui. Pour signer à la main, demandez-lui un constat imprimé : vous y écrirez vos réponses.',
      },
      /**
       * Cabinet invité, étape « identité » (relecture juridique de la tâche 16, m6) : il intervient pour le syndicat des
       * copropriétaires ; jamais le nom ni la ligne directe d'un gestionnaire.
       */
      identiteCabinet: 'Inscrivez le syndicat des copropriétaires, représenté par {cabinet}, les coordonnées du cabinet et l’assureur de l’immeuble.',
      signatureRequise: 'Signez avant d’envoyer votre partie.',
      tropLourd: 'Votre partie est trop lourde pour être envoyée, le plus souvent à cause de la signature. Effacez-la, tracez-la de nouveau plus simplement et raccourcissez les textes les plus longs, puis renvoyez : vos réponses sont gardées.',
      /** Signature qui n'est pas l'image de la zone (audit du lot 2, B4) : refusée avant l'envoi, comme la route le ferait. */
      signatureIllisible: 'La signature n’a pas pu être enregistrée. Effacez-la, tracez-la de nouveau, puis renvoyez : vos réponses sont gardées.',
    },
    envoyee: {
      titre: 'Votre partie est envoyée',
      texte: 'Elle n’est pas encore dans le constat : la personne qui vous a invité la reprend, puis enregistre le constat signé. Aucun exemplaire n’est envoyé depuis cette page : demandez-lui une copie.',
      /** Voisin invité seulement (relecture juridique de la tâche 16, I5 ; Code des assurances, art. L. 113-2). */
      assureur: 'Si vous êtes assuré, prévenez aussi votre propre assureur sans attendre : le délai est celui de votre contrat.',
    },
    /** Écrans d'un lien qui ne s'ouvre pas, ou plus ; « Réessayer » sous les trois derniers (débit, coupure, service). */
    erreurs: {
      non_valable: { titre: 'Lien non valable', texte: 'Ce lien est incomplet. Ouvrez de nouveau le lien reçu, en entier, ou demandez-en un nouveau à la personne qui vous a invité.' },
      expire: { titre: 'Ce lien a expiré', texte: 'Il était valable 30 jours. Demandez un nouveau lien à la personne qui vous a invité.' },
      annule: { titre: 'Ce lien a été annulé', texte: 'La personne qui vous a invité l’a annulé. Contactez-la si besoin.' },
      utilise: { titre: 'Ce lien a déjà été utilisé', texte: 'La partie du constat a déjà été remplie avec ce lien.' },
      introuvable: { titre: 'Lien introuvable', texte: 'Vérifiez que le lien est complet, ou demandez-en un nouveau. Un lien expiré peut aussi ne plus être reconnu.' },
      /** Envoi refusé : une réponse est déjà arrivée par ce lien (double appui, autre onglet ou appareil). */
      deja: { titre: 'Votre partie a déjà été envoyée', texte: 'Une réponse est déjà arrivée par ce lien, peut-être depuis un autre onglet ou un autre appareil : elle ne peut pas être remplacée. Pour la corriger, contactez la personne qui vous a invité.' },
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
    },
    envoyer: 'Envoyer la demande',
    envoi: 'Envoi de la demande…',
    retour: 'Annuler',
    envoyee: 'Votre demande de devis a été transmise à Vitfix.',
    aRemplir: 'Ce champ est à remplir.',
    tropLong: 'Ce texte est trop long : {max} caractères au plus.',
    emailInvalide: 'Cette adresse e-mail n’est pas valable.',
    refuse: 'Ce texte contient un retour à la ligne ou un caractère refusé.',
    /** Adresse et dommages, qui s'écrivent sur plusieurs lignes : le retour à la ligne y est permis. */
    refuseLignes: 'Ce texte contient un caractère refusé.',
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
