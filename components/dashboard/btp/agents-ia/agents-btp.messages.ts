import type { AgentBtp, LangueAgentBtp } from '@/lib/btp/agents/agents'

/** Textes d'un agent IA BTP : nom, sous-titre, phrase d'accueil, questions proposées. */
export interface TextesAgentBtp {
  name: string
  title: string
  intro: string
  suggestions: string[]
}

/** Noms des rubriques et des agents dans le menu BTP (mêmes noms que le menu du syndic v54). */
export const RUBRIQUE_AGENTS_IA: Record<LangueAgentBtp, string> = { fr: 'Agents IA', pt: 'Agentes IA' }

/** Textes de chaque agent, en français et en portugais européen. */
export const TEXTES_AGENTS_BTP: Record<LangueAgentBtp, Record<AgentBtp, TextesAgentBtp>> = {
  fr: {
    fixy: {
      name: 'Fixy',
      title: 'Assistant IA de l’entreprise',
      intro: 'Bonjour ! Comment puis-je vous aider sur vos chantiers aujourd’hui ?',
      suggestions: ['Quels chantiers sont en cours ?', 'Qui a pointé cette semaine ?', 'Crée un chantier pour un nouveau client'],
    },
    max: {
      name: 'Max Expert',
      title: 'Expert technique et juridique IA',
      intro: 'Interrogez-moi sur les DTU, les normes, la sécurité de chantier, les garanties et les marchés.',
      suggestions: ['Que couvre la garantie décennale ?', 'Comment déclarer un sous-traitant ?', 'Quelles réserves noter à la réception ?'],
    },
    lea: {
      name: 'Léa',
      title: 'Assistante comptable IA',
      intro: 'On fait le point sur la rentabilité de vos chantiers ?',
      suggestions: ['Quels chantiers dépassent leur budget ?', 'Dépenses du mois par chantier', 'Retenues de garantie à libérer'],
    },
    alfredo: {
      name: 'Alfredo',
      title: 'Agent e-mails IA',
      intro: 'Je rédige vos e-mails aux clients, fournisseurs et sous-traitants.',
      suggestions: ['Relancer un client pour un devis', 'Demander un prix à un fournisseur', 'Convoquer une réunion de chantier'],
    },
    tempo: {
      name: 'Tempo',
      title: 'Planification IA',
      intro: 'J’organise votre planning, vos équipes et vos échéances.',
      suggestions: ['Planning de la semaine', 'Chantiers en retard', 'Qui est sur quel chantier ?'],
    },
  },
  pt: {
    fixy: {
      name: 'Fixy',
      title: 'Assistente IA da empresa',
      intro: 'Olá! Em que posso ajudar nas suas obras hoje?',
      suggestions: ['Que obras estão em curso?', 'Quem registou horas esta semana?', 'Cria uma obra para um novo cliente'],
    },
    max: {
      name: 'Max Expert',
      title: 'Especialista técnico e jurídico IA',
      intro: 'Pergunte-me sobre normas, segurança em obra, licenciamento, garantias e empreitadas.',
      suggestions: ['Que prazo de garantia tem uma obra?', 'Como formalizar uma subempreitada?', 'O que verificar na receção da obra?'],
    },
    lea: {
      name: 'Léa',
      title: 'Assistente contabilística IA',
      intro: 'Vamos ver a rentabilidade das suas obras?',
      suggestions: ['Que obras ultrapassam o orçamento?', 'Despesas do mês por obra', 'Retenções para garantia a libertar'],
    },
    alfredo: {
      name: 'Alfredo',
      title: 'Agente de e-mails IA',
      intro: 'Eu redijo os seus e-mails a clientes, fornecedores e subempreiteiros.',
      suggestions: ['Insistir com um cliente sobre um orçamento', 'Pedir uma cotação a um fornecedor', 'Convocar uma reunião de obra'],
    },
    tempo: {
      name: 'Tempo',
      title: 'Planeamento IA',
      intro: 'Organizo o seu planeamento, as suas equipas e os seus prazos.',
      suggestions: ['Planeamento da semana', 'Obras atrasadas', 'Quem está em cada obra?'],
    },
  },
}

/** Icône de chaque agent dans le menu BTP (émojis, comme les autres entrées du menu). */
export const ICONES_AGENTS_BTP: Record<AgentBtp, string> = {
  fixy: '🤖', max: '🎓', lea: '✨', alfredo: '✉️', tempo: '🕐',
}

/** Mots que l'on tape pour trouver un agent dans la recherche du menu. */
export const MOTS_CLES_AGENTS_BTP: Record<LangueAgentBtp, Record<AgentBtp, string>> = {
  fr: {
    fixy: 'assistant secrétaire secrétariat ia intelligence artificielle chat',
    max: 'expert juridique technique dtu normes droit garanties décennale',
    lea: 'comptable comptabilité rentabilité',
    alfredo: 'e-mails mails courriers rédaction',
    tempo: 'planning planification échéances agenda',
  },
  pt: {
    fixy: 'assistente secretário secretariado ia inteligência artificial chat',
    max: 'especialista jurídico técnico normas direito garantias',
    lea: 'contabilista contabilidade rentabilidade',
    alfredo: 'e-mails correio cartas redação',
    tempo: 'planeamento prazos agenda',
  },
}
