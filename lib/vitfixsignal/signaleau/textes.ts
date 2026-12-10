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
        'L’outil prépare un document sur votre téléphone. Il n’envoie rien de lui-même : ni à votre assureur, ni à {cabinet}, ni à Vitfix. C’est vous qui transmettez le document. En copropriété, remettez-en aussi un exemplaire à {cabinet}.',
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
} as const
