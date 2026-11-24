// Textes de l'application, en portugais du Portugal et en français. Les salariés de VITFIX CONSTRUÇÕES sont
// portugais : le portugais est la langue par défaut, le français n'est servi qu'à un téléphone réglé en français.
// Portugais européen, pas brésilien : « registo » et non « registro », « telemóvel » et non « celular »,
// « obra » pour un chantier, « encarregado » pour un chef de chantier.
export type Langue = 'pt' | 'fr'

/** Langue du téléphone, portugais par défaut. */
export function langueDuTelephone(): Langue {
  try {
    const demandees = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : []
    for (const demandee of demandees) {
      const code = String(demandee).toLowerCase()
      if (code.startsWith('pt')) return 'pt'
      if (code.startsWith('fr')) return 'fr'
    }
  } catch {
    // Navigateur sans navigator.languages : portugais.
  }
  return 'pt'
}

const TEXTES = {
  // Connexion
  titreConnexion: { pt: 'Vitfix Equipa', fr: 'Vitfix Équipe' },
  sousTitreConnexion: { pt: 'Registo de horas da sua obra', fr: 'Pointage de vos heures de chantier' },
  champEmail: { pt: 'E-mail', fr: 'E-mail' },
  champMotDePasse: { pt: 'Palavra-passe', fr: 'Mot de passe' },
  boutonEntrer: { pt: 'Entrar', fr: 'Se connecter' },
  connexionEnCours: { pt: 'A entrar...', fr: 'Connexion...' },
  motDePasseOublie: { pt: 'Esqueci-me da palavra-passe', fr: 'Mot de passe oublié' },
  identifiantsRefuses: { pt: 'E-mail ou palavra-passe incorretos.', fr: 'E-mail ou mot de passe incorrect.' },
  sansReseau: { pt: 'Sem ligação. Verifique a rede e tente de novo.', fr: 'Pas de connexion. Vérifiez le réseau et réessayez.' },
  aideCompte: {
    pt: 'A sua conta é criada pelo seu responsável. Não há inscrição nesta aplicação.',
    fr: 'Votre compte est créé par votre responsable. Il n’y a pas d’inscription dans cette application.',
  },
  confidentialite: { pt: 'Privacidade', fr: 'Confidentialité' },

  // Pointage
  titrePointage: { pt: 'Registo de horas', fr: 'Pointage' },
  enCoursDepuis: { pt: 'A trabalhar desde', fr: 'Au travail depuis' },
  boutonArrivee: { pt: 'Registar entrada', fr: 'Pointer l’arrivée' },
  boutonDepart: { pt: 'Registar saída', fr: 'Pointer le départ' },
  envoiEnCours: { pt: 'A registar...', fr: 'Enregistrement...' },
  surPlace: { pt: 'Está na obra', fr: 'Vous êtes sur le chantier' },
  aucunChantier: {
    pt: 'Não tem obras atribuídas. O seu responsável atribui-lhe as obras no Vitfix.',
    fr: 'Aucun chantier ne vous est affecté. Votre responsable vous les attribue dans Vitfix.',
  },
  pasRelie: {
    pt: 'A sua conta ainda não está ligada à sua ficha de funcionário. Avise o seu responsável.',
    fr: 'Votre compte n’est pas encore relié à votre fiche salarié. Prévenez votre responsable.',
  },
  rattachementAmbigu: {
    pt: 'Existem duas fichas de funcionário com o seu e-mail. O seu responsável deve apagar uma.',
    fr: 'Deux fiches salarié portent votre e-mail. Votre responsable doit en supprimer une.',
  },
  positionRefusee: {
    pt: 'Sem localização: escolha a obra na lista e registe à mão.',
    fr: 'Sans position : choisissez le chantier dans la liste et pointez à la main.',
  },
  positionAttente: { pt: 'A procurar a sua localização...', fr: 'Recherche de votre position...' },
  oublies: { pt: 'Saídas não registadas, a regularizar com o seu responsável', fr: 'Départs non pointés, à régulariser avec votre responsable' },
  historique: { pt: 'Últimos dias', fr: 'Derniers jours' },
  heures: { pt: 'h', fr: 'h' },
  rafraichir: { pt: 'Atualizar', fr: 'Actualiser' },
  deconnexion: { pt: 'Sair', fr: 'Se déconnecter' },
  chargement: { pt: 'A carregar...', fr: 'Chargement...' },
  erreurChargement: { pt: 'Não foi possível carregar. Tente de novo.', fr: 'Chargement impossible. Réessayez.' },

  // Chantiers
  titreChantiers: { pt: 'As minhas obras', fr: 'Mes chantiers' },
  ongletPointage: { pt: 'Horas', fr: 'Heures' },
  ongletChantiers: { pt: 'Obras', fr: 'Chantiers' },
} as const satisfies Record<string, Record<Langue, string>>

export type CleTexte = keyof typeof TEXTES

/** Texte dans la langue donnée. */
export function texte(cle: CleTexte, langue: Langue): string {
  return TEXTES[cle][langue]
}
