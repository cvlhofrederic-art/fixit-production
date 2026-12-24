import { defineMessages } from '@/lib/syndic/v54/i18n'

interface DefinicoesTextes {
  titre: string
  chapeau: string
  abonnement: {
    titre: string
    essai: string
    restant: string
    pastille: string
    choisir: string
    formules: string
  }
  agentEmail: {
    titre: string
    sousTitre: string
    /** Boutons de connexion, un par fournisseur (noms de marque, identiques FR / PT). */
    connecterMicrosoft: string
    connecterGmail: string
    connexionEchec: string
    integrationEnCours: string
  }
  profil: {
    titre: string
    nom: string
    role: string
    signature: string
    dessiner: string
    dessinerToast: string
    aucuneTitre: string
    aucuneTexte: string
    enregistrer: string
  }
  cabinet: {
    titre: string
    nom: string
    nomValeur: string
    email: string
    emailValeur: string
    adresse: string
    adressePlaceholder: string
    logo: string
    importerLogo: string
    importerLogoToast: string
  }
  notifications: { titre: string; liste: ReadonlyArray<readonly [string, boolean]> }
}

export const DEFINICOES_MESSAGES = defineMessages<DefinicoesTextes>({
  'pt-PT': {
    titre: 'Definições',
    chapeau: 'Conta, perfil, gabinete e notificações',
    abonnement: {
      titre: 'Subscrição',
      essai: 'Teste gratuito',
      restant: '30 dias restantes · Acesso completo',
      pastille: 'TRIAL',
      choisir: 'Escolher uma subscrição → a partir de 49 €/mês',
      formules: 'Planos a partir de 49 €/mês — em breve',
    },
    agentEmail: {
      titre: 'Agente Email Fixy',
      sousTitre: 'Ligue a sua caixa de email (Outlook / Microsoft 365 ou Gmail) para que o Fixy analise automaticamente os seus emails: urgências, tipos de pedidos, sugestões de ações.',
      connecterMicrosoft: 'Outlook / Microsoft 365',
      connecterGmail: 'Gmail / Google Workspace',
      connexionEchec: 'Ligação da caixa de email impossível',
      integrationEnCours: 'Integração da caixa de email em desenvolvimento',
    },
    profil: {
      titre: 'O Meu Perfil',
      nom: 'Super Admin VitFix',
      role: 'Administrador',
      signature: 'A minha assinatura digital',
      dessiner: 'Desenhar a minha assinatura',
      dessinerToast: 'Desenhar assinatura',
      aucuneTitre: 'Nenhuma assinatura configurada',
      aucuneTexte: 'Os PDFs gerados não terão assinatura.',
      enregistrer: 'Guardar assinatura',
    },
    cabinet: {
      titre: 'O Meu Gabinete',
      nom: 'Nome do gabinete',
      nomValeur: 'VitFix Admin',
      email: 'Email',
      // Adresse fictive de démonstration : aucune adresse réelle n'est montrée aux visiteurs.
      emailValeur: 'contacto@example.com',
      adresse: 'Morada do gabinete',
      adressePlaceholder: 'Ex: Rua das Flores 123, 1000-001 Lisboa',
      logo: 'Logo do gabinete',
      importerLogo: 'Carregar logo (PNG/JPG/WebP, max 2 MB)',
      importerLogoToast: 'Carregar logo',
    },
    notifications: {
      titre: 'Notificações',
      liste: [
        ['Alertas Seguro RC expirado', true],
        ['Controlos regulamentares iminentes', true],
        ['Novas missões criadas', true],
        ['Sinalizações de condóminos', false],
        ['Resumo semanal', true],
      ],
    },
  },
  'fr-FR': {
    titre: 'Paramètres',
    chapeau: 'Compte, profil, cabinet et notifications',
    abonnement: {
      titre: 'Abonnement',
      essai: 'Essai gratuit',
      restant: '30 jours restants · Accès complet',
      pastille: 'ESSAI',
      choisir: 'Choisir un abonnement → à partir de 49 €/mois',
      formules: 'Formules à partir de 49 €/mois — bientôt disponibles',
    },
    agentEmail: {
      titre: 'Agent e-mail Fixy',
      sousTitre: "Connectez votre boîte e-mail (Outlook / Microsoft 365 ou Gmail) pour que Fixy analyse automatiquement vos e-mails : urgences, types de demandes, suggestions d'actions.",
      connecterMicrosoft: 'Outlook / Microsoft 365',
      connecterGmail: 'Gmail / Google Workspace',
      connexionEchec: 'Connexion de la boîte e-mail impossible',
      integrationEnCours: 'Connexion de la boîte e-mail en cours de développement',
    },
    profil: {
      titre: 'Mon profil',
      nom: 'Super Admin VitFix',
      role: 'Administrateur',
      signature: 'Ma signature numérique',
      dessiner: 'Dessiner ma signature',
      dessinerToast: 'Dessiner la signature',
      aucuneTitre: 'Aucune signature configurée',
      aucuneTexte: 'Les PDF générés ne comporteront pas de signature.',
      enregistrer: 'Enregistrer la signature',
    },
    cabinet: {
      titre: 'Mon cabinet',
      nom: 'Nom du cabinet',
      nomValeur: 'Cabinet VitFix',
      email: 'E-mail',
      // Adresse fictive de démonstration : aucune adresse réelle n'est montrée aux visiteurs.
      emailValeur: 'contact@example.com',
      adresse: 'Adresse du cabinet',
      adressePlaceholder: 'Ex. : 42 rue de la République, 13002 Marseille',
      logo: 'Logo du cabinet',
      importerLogo: 'Importer le logo (PNG/JPG/WebP, 2 Mo max.)',
      importerLogoToast: 'Importer le logo',
    },
    notifications: {
      titre: 'Notifications',
      liste: [
        ["Alertes d'expiration de l'assurance RC Pro", true],
        ['Contrôles réglementaires imminents', true],
        ['Nouvelles missions créées', true],
        ['Signalements des copropriétaires', false],
        ['Synthèse hebdomadaire', true],
      ],
    },
  },
})
