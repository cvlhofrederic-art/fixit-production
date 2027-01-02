import { Calendar, CalendarDays, CalendarPlus, ClipboardCheck, ClockAlert, Clock, Handshake, HardHat, Lock, Plus, Receipt, Send, ShieldCheck, ShoppingCart, TriangleAlert, Users, type LucideIcon } from 'lucide-react'
import { textesAgentBtp, type TextesAgentBtp } from '@/components/dashboard/btp/agents-ia/agents-btp.messages'
import type { AgentBtp, LangueAgentBtp } from '@/lib/btp/agents/agents'
import type { ChampRefuse } from '@/lib/btp/agents/saisie-chantier'
import { LETTRES_D_UNE_QUESTION } from '@/hooks/dashboard/useConversationAgentBtp'
import type { PanneAgent } from '@/lib/btp/agents/conversations'
import type { Country } from '@/lib/config/companyTypes'
import type { TeinteTuile } from '../commun/Etiquettes'
import { apostropheDroite, compte, nombre } from '../commun/formats'

/**
 * Mots français de la maquette, là où ils diffèrent de la page actuelle. Max garde ceux du logiciel : ses questions suivent
 * le pays de la société, et la maquette ne montre qu'une société portugaise.
 */
const TEXTES_FR: Readonly<Record<Exclude<AgentBtp, 'max'>, Partial<TextesAgentBtp>>> = {
  fixy: { suggestions: ['Quels chantiers sont en cours ?', 'Qui a pointé des heures cette semaine ?', 'Crée un chantier pour un nouveau client'] },
  lea: { intro: 'On regarde la rentabilité de vos chantiers ?', suggestions: ['Quels chantiers dépassent le budget ?', 'Dépenses du mois par chantier', 'Retenues de garantie à libérer'] },
  alfredo: { suggestions: ['Relancer un devis envoyé', 'Demander un prix à un fournisseur', 'Convoquer une réunion de chantier'] },
  tempo: { title: 'Planning IA', intro: "J'organise votre planning, vos équipes et vos délais.", suggestions: ['Planning de la semaine', 'Chantiers en retard', 'Qui est sur chaque chantier ?'] },
}

/** Fixy lit l'agenda : une question que la page actuelle ne propose pas. */
const RENDEZ_VOUS = { fr: "Quels sont mes rendez-vous aujourd'hui ?", pt: 'Quais são as minhas marcações hoje?' }

/** Icône et couleur de chaque question, dans l'ordre. */
const TUILES: Readonly<Record<AgentBtp, ReadonlyArray<readonly [LucideIcon, TeinteTuile]>>> = {
  fixy: [[HardHat, 'a'], [Calendar, 'b'], [Clock, 'y'], [Plus, 'g']],
  max: [[ShieldCheck, 'g'], [Handshake, 't'], [ClipboardCheck, 'v']],
  lea: [[TriangleAlert, 'a'], [Receipt, 'y'], [Lock, 'b']],
  alfredo: [[Send, 'b'], [ShoppingCart, 'a'], [CalendarPlus, 'v']],
  tempo: [[CalendarDays, 'b'], [ClockAlert, 'p'], [Users, 'g']],
}

export interface QuestionProposee {
  question: string
  icone: LucideIcon
  teinte: TeinteTuile
}

export interface PresentationAgent {
  nom: string
  titre: string
  accueil: string
  questions: QuestionProposee[]
}

export function presenterAgent(agent: AgentBtp, langue: LangueAgentBtp, pays?: Country): PresentationAgent {
  const textes = { ...textesAgentBtp(agent, langue, pays), ...(langue === 'fr' && agent !== 'max' && TEXTES_FR[agent]) }
  const [premiere, ...suite] = textes.suggestions
  const questions = agent === 'fixy' ? [premiere, RENDEZ_VOUS[langue], ...suite] : textes.suggestions
  return {
    nom: textes.name,
    titre: apostropheDroite(textes.title),
    accueil: apostropheDroite(textes.intro),
    questions: questions.map((question, i) => {
      const [icone, teinte] = TUILES[agent][i]
      return { question: apostropheDroite(question), icone, teinte }
    }),
  }
}

export const PANNES: Readonly<Record<PanneAgent, Record<LangueAgentBtp, string>>> = {
  limite: {
    fr: 'Trop de questions en peu de temps : attendez une minute, puis reposez votre question.',
    pt: 'Demasiadas perguntas em pouco tempo: aguarde um minuto e volte a perguntar.',
  },
  accès: {
    fr: "Ce compte n'a pas accès aux agents IA, ou sa session a expiré : reconnectez-vous.",
    pt: 'Esta conta não tem acesso aos agentes IA, ou a sessão expirou: inicie sessão novamente.',
  },
  panne: {
    fr: "Désolé, une erreur s'est produite en contactant l'assistant. Veuillez réessayer.",
    pt: 'Desculpe, ocorreu um erro ao contactar o assistente. Tente novamente.',
  },
}

export function questionTropLongue(lettres: number, isPt: boolean): string {
  const limite = nombre(LETTRES_D_UNE_QUESTION)
  return isPt
    ? `A pergunta tem ${compte(lettres, 'carácter', 'caracteres', isPt)}, o máximo é ${limite}: encurte-a antes de a enviar.`
    : `La question fait ${compte(lettres, 'caractère', 'caractères', isPt)}, ${limite} au plus : raccourcissez-la avant de l'envoyer.`
}

const REFUS: Readonly<Record<LangueAgentBtp, { nom: string; ordre: string; dates: string; budget: string; autre: string }>> = {
  fr: {
    nom: 'Indiquez le nom du chantier.',
    ordre: 'La date de fin est avant la date de début.',
    dates: 'Cette date est incomplète ou impossible : corrigez-la ou effacez-la.',
    budget: 'Montant illisible : écrivez un nombre positif, ou effacez-le.',
    autre: "Ce champ n'a pas pu être lu : corrigez-le ou effacez-le.",
  },
  pt: {
    nom: 'Indique o nome da obra.',
    ordre: 'A data de fim é anterior à data de início.',
    dates: 'Esta data está incompleta ou é impossível: corrija-a ou apague-a.',
    budget: 'Valor ilegível: escreva um número positivo, ou apague-o.',
    autre: 'Não foi possível ler este campo: corrija-o ou apague-o.',
  },
}

export function phraseDuRefus({ champ, motif }: ChampRefuse, langue: LangueAgentBtp): string {
  const phrases = REFUS[langue]
  if (motif === 'manque') return phrases.nom
  if (motif === 'ordre') return phrases.ordre
  if (champ === 'budget') return phrases.budget
  return champ === 'dateDebut' || champ === 'dateFin' ? phrases.dates : phrases.autre
}
