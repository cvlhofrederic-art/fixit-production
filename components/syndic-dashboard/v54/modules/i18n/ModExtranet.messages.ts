import { defineMessages } from '@/lib/syndic/v54/i18n'

/**
 * Textes de l'écran « Extranet Condóminos » / « Extranet copropriétaires ».
 * Droit français : le syndic professionnel propose un accès en ligne sécurisé aux documents
 * dématérialisés de la copropriété (loi du 10 juillet 1965, art. 18 I), dont la liste minimale
 * est fixée par le décret n° 2019-502 du 23 mai 2019. L'adresse donnée aux résidents porte la langue de l'écran.
 */
interface ExtranetTextes {
  titre: string
  chapeau: string
  ajouter: string
  onglets: { coproprietaires: (n: number) => string; demandes: (n: number) => string }
  kpi: { coproprietaires: string; acces: string; solde: string; retard: string }
  vide: { titre: string; desc: string; action: string }
  colonnes: { nom: string; email: string; telephone: string; lot: string; solde: string; acces: string }
  actif: string
  inactif: string
  /** Accès au portail (syndic connecté) : invitation par e-mail, puis accès actif quand le résident a ouvert son espace. */
  acces: {
    activer: string
    invite: string
    renvoyer: string
    deja: string
    emailManquant: string
    invitationEnvoyee: (email: string) => string
    erreur: string
    /** Messages par code d'erreur de l'API (les autres codes tombent sur `toasts.reessayerPlusTard`). */
    erreurs: Record<'email_manquant' | 'email_invalide' | 'compte_autre_role' | 'email_non_envoye' | 'deja_actif' | 'migration_requise' | 'not_found' | 'unauthorized', string>
  }
  /** `sansImmeuble` : syndic connecté sans immeuble actif, la page des résidents refuserait toute demande. */
  portail: { titre: string; texte: string; sansImmeuble: string; urlAria: string; copier: string }
  formulaire: {
    titre: string
    nom: string
    nomPlaceholder: string
    email: string
    emailPlaceholder: string
    telephone: string
    telephonePlaceholder: string
    lot: string
    lotPlaceholder: string
    immeuble: string
    immeublePlaceholder: string
    notes: string
    annuler: string
    ajouter: string
  }
  erreurs: { nom: string; email: string }
  toasts: {
    ajoute: string
    erreurAjout: string
    reessayerPlusTard: string
    lienCopie: string
    urlCopiee: string
    /** Copie refusée par le navigateur ou presse-papiers indisponible (toast d'erreur). */
    copieImpossible: string
    copierManuellement: string
  }
}

export const EXTRANET_MESSAGES = defineMessages<ExtranetTextes>({
  'pt-PT': {
    titre: 'Extranet Condóminos',
    chapeau: 'Registo · Acesso ao portal · Pedidos de intervenção',
    ajouter: '+ Condómino',
    onglets: {
      coproprietaires: (n) => `Condóminos (${n})`,
      demandes: (n) => `Pedidos de intervenção (${n})`,
    },
    kpi: { coproprietaires: 'Condóminos', acces: 'Acessos ativos', solde: 'Saldo global', retard: 'Em atraso' },
    vide: { titre: 'Registo vazio', desc: 'Adicione os seus condóminos para lhes dar acesso ao portal', action: '+ Primeiro condómino' },
    colonnes: { nom: 'Nome', email: 'Email', telephone: 'Telefone', lot: 'Fração', solde: 'Saldo', acces: 'Acesso' },
    actif: 'Ativo',
    inactif: 'Inativo',
    acces: {
      activer: 'Ativar acesso',
      invite: 'Convite enviado',
      renvoyer: 'Reenviar',
      deja: 'Acesso ativado',
      emailManquant: 'Indique primeiro o email do condómino',
      invitationEnvoyee: (email) => `Link pessoal enviado para ${email}, válido por 7 dias`,
      erreur: 'Não foi possível ativar o acesso',
      erreurs: {
        email_manquant: 'Indique primeiro o email do condómino.',
        email_invalide: 'O email deste condómino não é válido.',
        compte_autre_role: 'Este email já tem uma conta Vitfix de outro tipo (cliente, profissional…). Peça outro email ao condómino.',
        email_non_envoye: 'O email não foi enviado. Tente novamente dentro de alguns minutos.',
        deja_actif: 'Este condómino já abriu o seu espaço.',
        migration_requise: 'Portal ainda não ativado nesta base de dados.',
        not_found: 'Condómino não encontrado.',
        unauthorized: 'Sessão expirada. Inicie sessão novamente.',
      },
    },
    portail: {
      titre: 'Portal Condóminos',
      texte: 'Endereço completo a dar aos residentes: sem conta, reportam-lhe um problema, que chega ao seu Canal de Comunicações. Devem escrever o nome do edifício tal como consta em « Edifícios ». A área pessoal (quotas, atas de AG e documentos) é distinta: abre-se condómino a condómino, com o botão « Ativar acesso ».',
      sansImmeuble: 'O endereço a dar aparecerá aqui assim que tiver um edifício ativo em « Edifícios ».',
      urlAria: 'URL do portal',
      copier: 'Copiar',
    },
    formulaire: {
      titre: 'Adicionar condómino',
      nom: 'Nome',
      nomPlaceholder: 'Nome completo',
      email: 'Email',
      emailPlaceholder: 'condomino@example.com',
      telephone: 'Telefone',
      telephonePlaceholder: '+351 …',
      lot: 'Fração',
      lotPlaceholder: 'Apt 12',
      immeuble: 'Edifício',
      immeublePlaceholder: 'Residência…',
      notes: 'Notas',
      annuler: 'Cancelar',
      ajouter: 'Adicionar',
    },
    erreurs: { nom: 'O nome é obrigatório.', email: 'Email inválido.' },
    toasts: {
      ajoute: 'Condómino adicionado',
      erreurAjout: 'Erro ao adicionar',
      reessayerPlusTard: 'Tente novamente mais tarde',
      lienCopie: 'Link copiado',
      urlCopiee: 'URL do portal copiado para o clipboard',
      copieImpossible: 'Não foi possível copiar o link',
      copierManuellement: 'Selecione o URL do portal e copie-o manualmente',
    },
  },
  'fr-FR': {
    titre: 'Extranet copropriétaires',
    chapeau: "Liste des copropriétaires · Accès à l'extranet (décret n° 2019-502) · Demandes d'intervention",
    ajouter: '+ Copropriétaire',
    onglets: {
      coproprietaires: (n) => `Copropriétaires (${n})`,
      demandes: (n) => `Demandes d'intervention (${n})`,
    },
    kpi: { coproprietaires: 'Copropriétaires', acces: 'Accès actifs', solde: 'Solde global', retard: 'En retard' },
    vide: { titre: 'Aucun copropriétaire inscrit', desc: "Ajoutez vos copropriétaires pour leur ouvrir l'accès à l'extranet", action: '+ Premier copropriétaire' },
    colonnes: { nom: 'Nom', email: 'E-mail', telephone: 'Téléphone', lot: 'Lot', solde: 'Solde', acces: 'Accès' },
    actif: 'Actif',
    inactif: 'Inactif',
    acces: {
      activer: "Activer l'accès",
      invite: 'Invitation envoyée',
      renvoyer: 'Renvoyer',
      deja: 'Accès activé',
      emailManquant: "Renseignez d'abord l'e-mail du copropriétaire",
      invitationEnvoyee: (email) => `Lien personnel envoyé à ${email}, valable 7 jours`,
      erreur: "Impossible d'activer l'accès",
      erreurs: {
        email_manquant: "Renseignez d'abord l'e-mail du copropriétaire.",
        email_invalide: "L'e-mail de ce copropriétaire n'est pas valide.",
        compte_autre_role: "Cet e-mail a déjà un compte Vitfix d'un autre type (client, professionnel…). Demandez une autre adresse au copropriétaire.",
        email_non_envoye: "L'e-mail n'est pas parti. Réessayez dans quelques minutes.",
        deja_actif: 'Ce copropriétaire a déjà ouvert son espace.',
        migration_requise: 'Portail pas encore activé sur cette base de données.',
        not_found: 'Copropriétaire introuvable.',
        unauthorized: 'Session expirée. Veuillez vous reconnecter.',
      },
    },
    portail: {
      titre: 'Portail copropriétaires',
      texte: "Adresse à donner en entier aux résidents : sans compte, ils vous signalent un problème, qui arrive dans votre Canal de communication. Ils doivent écrire le nom de l'immeuble tel qu'il figure dans « Immeubles ». L'espace personnel (appels de fonds, PV d'AG et documents de la copropriété) est distinct : il s'ouvre copropriétaire par copropriétaire, avec le bouton « Activer l'accès » (accès en ligne sécurisé que le syndic professionnel doit proposer, sauf décision contraire de l'AG : art. 18 de la loi du 10 juillet 1965 et décret n° 2019-502 du 23 mai 2019).",
      sansImmeuble: "L'adresse à donner s'affichera ici dès que vous aurez un immeuble actif dans « Immeubles ».",
      urlAria: "URL de l'extranet",
      copier: 'Copier',
    },
    formulaire: {
      titre: 'Ajouter un copropriétaire',
      nom: 'Nom',
      nomPlaceholder: 'Nom complet',
      email: 'E-mail',
      emailPlaceholder: 'prenom.nom@example.com',
      telephone: 'Téléphone',
      telephonePlaceholder: '06 12 34 56 78',
      lot: 'Lot',
      lotPlaceholder: 'Lot 12',
      immeuble: 'Immeuble',
      immeublePlaceholder: 'Résidence…',
      notes: 'Notes',
      annuler: 'Annuler',
      ajouter: 'Ajouter',
    },
    erreurs: { nom: 'Le nom est obligatoire.', email: 'E-mail invalide.' },
    toasts: {
      ajoute: 'Copropriétaire ajouté',
      erreurAjout: "Erreur lors de l'ajout",
      reessayerPlusTard: 'Veuillez réessayer plus tard',
      lienCopie: 'Lien copié',
      urlCopiee: "URL de l'extranet copiée dans le presse-papiers",
      copieImpossible: 'Impossible de copier le lien',
      copierManuellement: "Sélectionnez l'URL de l'extranet et copiez-la manuellement",
    },
  },
})
