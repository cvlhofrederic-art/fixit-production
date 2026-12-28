import { CONFIRMATION_ARRIVEE_MS, CONFIRMATION_DEPART_MS, RAYON_MAX_M, RAYON_MIN_M } from '@/lib/btp/pointage-geo'
import type { Country } from '@/lib/config/companyTypes'
import { CONTACT_EMAIL } from '@/lib/constants'

export interface Question {
  question: string
  reponse: string
}

export interface PourQui {
  isPt: boolean
  /** Pays de la société : le DC4 est un formulaire français. */
  pays: Country
  /** Ce compte peut parler à Fixy. */
  fixy: boolean
}

const ARRIVEE = CONFIRMATION_ARRIVEE_MS / 1000
const DEPART = CONFIRMATION_DEPART_MS / 1000

const SOUS_TRAITANCE_PT: Readonly<Record<Country, Question>> = {
  FR: {
    question: 'Como preencher um formulário DC4?',
    reponse: 'Em Subempreitadas, separador Subempreiteiros, carregue em «Novo subempreiteiro» e preencha a empresa, a obra, o lote e o montante. O botão «Ficha» descarrega um ficheiro de texto com os elementos do DC4, para assinar.',
  },
  PT: {
    question: 'Como registar um subempreiteiro?',
    reponse: 'Em Subempreitadas, separador Subempreiteiros, carregue em «Novo subempreiteiro» e preencha a empresa, a obra, o lote e o montante. O botão «Ficha» descarrega um ficheiro de texto com a ficha de subempreitada, para assinar.',
  },
}

const SOUS_TRAITANCE_FR: Readonly<Record<Country, Question>> = {
  FR: {
    question: 'Comment remplir un formulaire DC4\u00a0?',
    reponse: "Dans Sous-traitance, onglet Sous-traitants, cliquez sur «\u00a0Nouveau sous-traitant\u00a0» et renseignez l'entreprise, le chantier, le lot et le montant. Le bouton «\u00a0Fiche\u00a0» télécharge un fichier texte qui reprend les éléments du DC4, à signer.",
  },
  PT: {
    question: 'Comment enregistrer un sous-traitant\u00a0?',
    reponse: "Dans Sous-traitance, onglet Sous-traitants, cliquez sur «\u00a0Nouveau sous-traitant\u00a0» et renseignez l'entreprise, le chantier, le lot et le montant. Le bouton «\u00a0Fiche\u00a0» télécharge un fichier texte, la fiche de sous-traitance à signer.",
  },
}

const enPortugais = ({ pays, fixy }: PourQui): Question[] => [
  {
    question: 'Como funcionam os autos de medição?',
    reponse: 'Em Autos de medição, carregue em «Novo auto de medição», escolha a obra e crie o auto. Adicione as rubricas com a quantidade, a unidade, o preço unitário e a percentagem de avanço (com o cursor): o montante é calculado automaticamente. O auto passa pelos estados rascunho, enviado, validado e pago, que muda nos botões do auto. Os autos validados e pagos entram na Rentabilidade e no Painel. A retenção para garantia não é calculada no auto: regista-se à parte no módulo Retenções para garantia.',
  },
  {
    question: 'Como funciona o registo de horas por GPS?',
    reponse: `Em Registo de horas, separador Atribuições, o gerente ativa o registo para a empresa, depois de confirmar que os trabalhadores foram informados, e envia aos colaboradores a ligação de registo de ponto. Cada obra tem um raio de registo (de ${RAYON_MIN_M} a ${RAYON_MAX_M} m, definido na ficha da obra). A chegada é confirmada após ${ARRIVEE} segundos dentro do raio e a saída após ${DEPART} segundos fora da zona. Cada registo indica o método: Auto (GPS), No local ou Manual. Os registos anómalos ficam a verificar ou a regularizar.`,
  },
  {
    question: 'Como gerir uma subempreitada?',
    reponse: 'Em Subempreitadas, separador Subempreiteiros, registe a empresa, aprove-a e descarregue a ficha. Os separadores de análise IA, memória descritiva e lista de verificação ajudam a preparar a proposta. Cada subempreitada aparece também em Contratos, com o estado «Ativo» quando é aprovada. Para encontrar novos subempreiteiros, publique um anúncio em Recrutar subempreiteiros.',
  },
  SOUS_TRAITANCE_PT[pays],
  {
    question: 'Como é calculada a rentabilidade?',
    reponse: 'Em Rentabilidade, defina primeiro os custos horários de cada função. A mão de obra de cada obra é calculada com as horas registadas multiplicadas por essas taxas; somam-se as despesas registadas na obra. As receitas consideradas são o maior valor entre os autos validados ou pagos, as faturas e o valor indicado na ficha da obra. Ao lucro da obra é ainda descontada uma parte dos encargos fixos da empresa. Cada obra mostra a margem, o limiar de rentabilidade e um simulador «E se...».',
  },
  {
    question: 'Como contactar o suporte?',
    reponse: `Escreva para ${CONTACT_EMAIL} ou carregue em «Abrir pedido de suporte»: o e-mail abre já com o assunto preenchido. Indique a empresa, o módulo e, se possível, uma captura de ecrã.${fixy ? ' Para dúvidas rápidas sobre as suas obras, pode também falar com o Fixy, o assistente IA da empresa.' : ''}`,
  },
]

const enFrancais = ({ pays, fixy }: PourQui): Question[] => [
  {
    question: 'Comment fonctionnent les situations de travaux\u00a0?',
    reponse: "Dans Situations de travaux, cliquez sur «\u00a0Nouvelle situation de travaux\u00a0», choisissez le chantier et créez la situation. Ajoutez les postes avec la quantité, l'unité, le prix unitaire et le pourcentage d'avancement (avec le curseur)\u00a0: le montant est calculé automatiquement. La situation passe par les statuts brouillon, envoyée, validée et payée, qui se changent avec les boutons de la situation. Les situations validées et payées entrent dans la Rentabilité et le Tableau de bord. La retenue de garantie n'est pas calculée dans la situation\u00a0: elle s'enregistre à part dans le module Retenues de garantie.",
  },
  {
    question: 'Comment fonctionne le pointage par GPS\u00a0?',
    reponse: `Dans Pointage des heures, onglet Affectations, le gérant active le pointage pour l'entreprise, après avoir confirmé que les salariés ont été informés, et envoie aux collaborateurs le lien de pointage. Chaque chantier a un rayon de pointage (de ${RAYON_MIN_M} à ${RAYON_MAX_M}\u00a0m, défini dans la fiche du chantier). L'arrivée est confirmée après ${ARRIVEE} secondes dans le rayon et le départ après ${DEPART} secondes hors de la zone. Chaque pointage indique la méthode\u00a0: Auto (GPS), Sur place ou Manuel. Les pointages anormaux restent à vérifier ou à régulariser.`,
  },
  {
    question: 'Comment gérer une sous-traitance\u00a0?',
    reponse: "Dans Sous-traitance, onglet Sous-traitants, enregistrez l'entreprise, approuvez-la et téléchargez sa fiche. Les onglets analyse IA, mémoire technique et liste de contrôle aident à préparer l'offre. Chaque sous-traitance apparaît aussi dans Contrats, au statut «\u00a0Actif\u00a0» une fois approuvée. Pour trouver de nouveaux sous-traitants, publiez une annonce dans Recruter des sous-traitants.",
  },
  SOUS_TRAITANCE_FR[pays],
  {
    question: 'Comment la rentabilité est-elle calculée\u00a0?',
    reponse: "Dans Rentabilité, définissez d'abord les coûts horaires de chaque fonction. La main-d'œuvre de chaque chantier est calculée avec les heures pointées multipliées par ces taux\u00a0; on y ajoute les dépenses enregistrées sur le chantier. Les recettes retenues sont la valeur la plus élevée entre les situations validées ou payées, les factures et le montant indiqué dans la fiche du chantier. Une part des charges fixes de l'entreprise est aussi déduite du bénéfice du chantier. Chaque chantier affiche la marge, le seuil de rentabilité et un simulateur «\u00a0Et si...\u00a0».",
  },
  {
    question: 'Comment contacter le support\u00a0?',
    reponse: `Écrivez à ${CONTACT_EMAIL} ou cliquez sur «\u00a0Ouvrir une demande de support\u00a0»\u00a0: l'e-mail s'ouvre avec l'objet déjà rempli. Indiquez l'entreprise, le module et si possible une capture d'écran.${fixy ? " Pour les questions rapides sur vos chantiers, vous pouvez aussi parler à Fixy, l'assistant IA de l'entreprise." : ''}`,
  },
]

/** Questions fréquentes. Les durées et les rayons viennent du pointage lui-même, pour rester vrais s'il change. */
export const questionsFrequentes = (qui: PourQui): Question[] => (qui.isPt ? enPortugais : enFrancais)(qui)
