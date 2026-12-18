// « Mes droits » de l'espace salarié BTP (04/12/2026) : règles générales du droit du travail du pays de la société, chacune
// avec son article. Le Portugal et la France sont deux droits distincts : deux contenus séparés, jamais l'un calqué sur
// l'autre, chacun dans la langue de son pays.
//
// Chaque règle a été vérifiée le 04/12/2026 sur le texte officiel en vigueur :
//   Portugal : Código do Trabalho (Lei n.º 7/2009), texte consolidé du Diário da República (dernière modification
//              listée : Lei n.º 32/2025 ; Lei n.º 13/2023 pour les art. 106.º, 107.º, 141.º et 268.º) ; Lei n.º 98/2009
//              (acidentes de trabalho) ; Lei n.º 102/2009 (segurança e saúde no trabalho).
//   France   : Code du travail (code.travail.gouv.fr, Légifrance), Code de la sécurité sociale (Légifrance), mémento
//              des congés de la caisse CIBTP Île-de-France 2026-2027.
// Écartés faute de texte : une durée de conservation des recibos au Portugal ; un droit direct du salarié français à
// consulter le décompte de ses heures (L3171-2 le réserve au CSE). Aucun montant de convention collective (panier,
// trajet, subsídio de refeição) : ils dépendent de la convention et de la région.
// Toute modification passe par la même vérification : un droit faux affiché à un salarié est pire que pas de droit.

export interface RegleDroit { texte: string; source: string }
export interface RubriqueDroits { titre: string; regles: readonly RegleDroit[] }
export interface DroitsDuPays {
  avertissement: string
  rubriques: readonly RubriqueDroits[]
  contactTitre: string
  liens: ReadonlyArray<{ libelle: string; url: string }>
}

const CT = 'Código do Trabalho'

const DROITS_PT: DroitsDuPays = {
  avertissement:
    'Regras gerais do Código do Trabalho (Lei n.º 7/2009), verificadas a 04/12/2026 no texto consolidado do Diário da '
    + 'República. O seu contrato ou a convenção coletiva do setor podem prever condições mais favoráveis. Para uma dúvida '
    + 'sobre a sua situação, fale com a empresa ou contacte a ACT.',
  rubriques: [
    {
      titre: 'Tempo de trabalho e descanso',
      regles: [
        { texte: 'O período normal de trabalho não pode exceder 8 horas por dia nem 40 horas por semana.', source: `${CT}, art. 203.º, n.º 1` },
        { texte: 'Tem direito a, pelo menos, um dia de descanso por semana.', source: `${CT}, art. 232.º, n.º 1` },
        {
          texte: 'Trabalho suplementar, até 100 horas por ano: acréscimo de 25 % na 1.ª hora e de 37,5 % nas horas seguintes em dia útil; '
            + '50 % por hora em dia de descanso ou feriado. Acima de 100 horas por ano: 50 %, 75 % e 100 %.',
          source: `${CT}, art. 268.º, n.os 1 e 2`,
        },
        { texte: 'O empregador mantém o registo dos tempos de trabalho e conserva-o durante 5 anos.', source: `${CT}, art. 202.º, n.º 4` },
        {
          texte: 'Feriados obrigatórios: 1 de janeiro, Sexta-Feira Santa, Domingo de Páscoa, 25 de abril, 1 de maio, Corpo de Deus, '
            + '10 de junho, 15 de agosto, 5 de outubro, 1 de novembro, 1, 8 e 25 de dezembro.',
          source: `${CT}, art. 234.º, n.º 1`,
        },
      ],
    },
    {
      titre: 'Férias e subsídios',
      regles: [
        { texte: 'Tem direito a, pelo menos, 22 dias úteis de férias por ano, que se vencem a 1 de janeiro.', source: `${CT}, arts. 237.º, n.º 1, e 238.º, n.º 1` },
        {
          texte: 'No ano de admissão: 2 dias úteis por cada mês de duração do contrato, até 20 dias, gozados após 6 meses completos. '
            + 'Contrato com duração inferior a 6 meses: 2 dias úteis por cada mês completo.',
          source: `${CT}, art. 239.º, n.os 1 e 4`,
        },
        {
          texte: 'Subsídio de férias: a retribuição base e as outras prestações ligadas ao modo específico de execução do trabalho, '
            + 'correspondentes à duração mínima das férias; pago antes do início das férias, salvo acordo escrito em contrário.',
          source: `${CT}, art. 264.º, n.os 2 e 3`,
        },
        {
          texte: 'Subsídio de Natal: valor igual a um mês de retribuição, pago até 15 de dezembro; proporcional no ano de admissão, '
            + 'de cessação ou de suspensão do contrato.',
          source: `${CT}, art. 263.º`,
        },
      ],
    },
    {
      titre: 'Recibo de vencimento e contrato',
      regles: [
        {
          texte: 'Até ao pagamento, o empregador entrega-lhe um documento com a identificação do empregador, o seu nome completo, '
            + 'o número de segurança social, a categoria profissional, a retribuição base e as demais prestações, o período a que '
            + 'respeitam, os descontos e o montante líquido a receber.',
          source: `${CT}, art. 276.º, n.º 3`,
        },
        { texte: 'O recibo indica também a seguradora de acidentes de trabalho.', source: 'Lei n.º 98/2009, art. 177.º, n.º 2' },
        {
          texte: 'O empregador informa-o por escrito dos elementos essenciais do contrato até ao 7.º dia após o início da sua '
            + 'execução, e dos restantes no prazo de um mês.',
          source: `${CT}, arts. 106.º e 107.º, n.º 4`,
        },
        { texte: 'O contrato a termo é obrigatoriamente escrito e indica o motivo justificativo.', source: `${CT}, art. 141.º, n.º 1` },
      ],
    },
    {
      titre: 'Segurança, saúde e formação',
      regles: [
        { texte: 'O empregador é obrigado a ter seguro de acidentes de trabalho.', source: 'Lei n.º 98/2009, art. 79.º, n.º 1' },
        {
          texte: 'Exame de saúde de admissão antes do início do trabalho (ou nos 15 dias seguintes, se a admissão for urgente); '
            + 'exames periódicos de 2 em 2 anos, e todos os anos para os menores de 18 anos e os maiores de 50 anos.',
          source: 'Lei n.º 102/2009, art. 108.º, n.º 3',
        },
        {
          texte: 'Pelo menos 40 horas de formação contínua por ano (proporcionais num contrato a termo de 3 meses ou mais).',
          source: `${CT}, art. 131.º, n.º 2`,
        },
      ],
    },
  ],
  contactTitre: 'Onde se informar',
  liens: [
    { libelle: 'Código do Trabalho — Diário da República (texto consolidado)', url: 'https://diariodarepublica.pt/dr/legislacao-consolidada/lei/2009-34546475' },
    { libelle: 'ACT — Autoridade para as Condições do Trabalho', url: 'https://www.act.gov.pt/' },
  ],
}

const DROITS_FR: DroitsDuPays = {
  avertissement:
    'Règles générales du Code du travail, vérifiées le 04/12/2026 sur le texte en vigueur. La convention collective du '
    + 'BTP ou votre contrat peuvent prévoir mieux. Pour une question sur votre situation, parlez-en à votre employeur ou '
    + 'consultez le Code du travail numérique.',
  rubriques: [
    {
      titre: 'Durée du travail et repos',
      regles: [
        { texte: 'Durée légale : 35 heures par semaine.', source: 'Code du travail, art. L3121-27' },
        {
          texte: 'Heures supplémentaires, à défaut d’accord : +25 % pour les 8 premières heures de la semaine, +50 % au-delà.',
          source: 'Code du travail, art. L3121-36',
        },
        {
          texte: 'Repos quotidien : 11 heures consécutives au moins. Repos hebdomadaire : 24 heures consécutives, plus les 11 heures '
            + 'du repos quotidien.',
          source: 'Code du travail, art. L3131-1 et L3132-2',
        },
        {
          texte: 'Si vous ne travaillez pas selon l’horaire collectif, vos heures sont décomptées chaque jour et récapitulées chaque '
            + 'semaine, et un document mensuel annexé au bulletin de paie en fait état.',
          source: 'Code du travail, art. D3171-8 et D3171-12',
        },
        {
          texte: 'Jours fériés : 1er janvier, lundi de Pâques, 1er mai, 8 mai, Ascension, lundi de Pentecôte, 14 juillet, Assomption, '
            + 'Toussaint, 11 novembre, 25 décembre. Le 1er mai est férié et chômé.',
          source: 'Code du travail, art. L3133-1 et L3133-4',
        },
      ],
    },
    {
      titre: 'Congés payés',
      regles: [
        { texte: '2,5 jours ouvrables par mois de travail effectif, soit 30 jours ouvrables par an au plus.', source: 'Code du travail, art. L3141-3' },
        {
          texte: 'Dans le BTP, l’indemnité de congés payés est versée par la caisse de congés payés du BTP (CIBTP) dont relève '
            + 'l’entreprise.',
          source: 'Code du travail, art. L3141-32 et D3141-12',
        },
        {
          texte: 'Règles de la caisse : les congés s’acquièrent du 1er avril au 31 mars et se prennent du 1er mai au 30 avril.',
          source: 'Mémento des congés CIBTP 2026-2027',
        },
        {
          texte: 'Un arrêt maladie d’origine non professionnelle ouvre aussi des congés : 2 jours ouvrables par mois, 24 au plus par an.',
          source: 'Code du travail, art. L3141-5 et L3141-5-1 (loi n° 2024-364)',
        },
      ],
    },
    {
      titre: 'Bulletin de paie et contrat',
      regles: [
        {
          texte: 'Un bulletin de paie vous est remis à chaque paie. Il peut l’être sous forme électronique, sauf si vous vous y opposez.',
          source: 'Code du travail, art. L3243-2',
        },
        { texte: 'L’employeur conserve un double de vos bulletins pendant 5 ans.', source: 'Code du travail, art. L3243-4' },
        {
          texte: 'Bulletin électronique : il reste disponible pendant 50 ans ou jusqu’à vos 75 ans, selon le choix de l’employeur.',
          source: 'Code du travail, art. D3243-8',
        },
        {
          texte: 'CDD : contrat écrit, qui indique son motif, transmis au plus tard dans les 2 jours ouvrables suivant l’embauche.',
          source: 'Code du travail, art. L1242-12 et L1242-13',
        },
        {
          texte: 'Les informations essentielles de votre contrat vous sont remises par écrit dans les 7 jours calendaires suivant '
            + 'l’embauche, les autres dans le mois.',
          source: 'Code du travail, art. L1221-5-1, R1221-34 et R1221-35',
        },
      ],
    },
    {
      titre: 'Santé et protection',
      regles: [
        { texte: 'Visite d’information et de prévention dans les 3 mois de la prise de poste.', source: 'Code du travail, art. R4624-10' },
        { texte: 'Complémentaire santé collective : l’employeur en paie au moins la moitié.', source: 'Code de la sécurité sociale, art. L911-7, III' },
      ],
    },
  ],
  contactTitre: 'Où se renseigner',
  liens: [
    { libelle: 'Code du travail numérique (ministère du Travail)', url: 'https://code.travail.gouv.fr/' },
    { libelle: 'Code du travail — Légifrance', url: 'https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006072050/' },
  ],
}

/** Droits du salarié selon le pays de la société (Portugal ou France). */
export function droitsDuPays(pays: 'PT' | 'FR'): DroitsDuPays {
  return pays === 'PT' ? DROITS_PT : DROITS_FR
}
