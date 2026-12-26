// lib/droit-travaux-pt.ts
//
// Règles portugaises des travaux que disent les assistants IA (comptable, Fixy, Léa du syndic, agents BTP) et l'analyse des orçamentos :
// IVA à 6 %, autoliquidação, titre de l'entrepreneur. Écrites une seule fois, pour ne plus diverger d'un outil à l'autre.
// Une règle qu'aucun texte officiel ne confirme ne s'écrit pas ici. Le prompt complet de Max (lib/syndic/prompts/max) les
// reprend aussi, mais aucune route ne l'envoie aujourd'hui.
//
// Textes lus le 23/12/2026 (Portal das Finanças, Diário da República, IMPIC) :
// - 6 % dans un logement : Código do IVA, Lista I, verba 2.27 ; Ofício-Circulado n.º 30135 du 26/09/2012 (habité avant et
//   après les travaux, ou reloué aussitôt après, § 3 ; propriétaire, locataire ou condomínio, § 4 ; équipements fournis,
//   réparés ou entretenus à 23 %, § 5 et 6 ; construction, reconstruction, agrandissements et locaux professionnels exclus,
//   § 7 ; matériaux, § 8 ; mention de la facture, § 10) ; informations vinculativas 16132 du 02/12/2019 (services à l'heure
//   exclus), 27048 du 28/11/2024 (prix convenu d'avance, § 10 ; la liste des maîtres d'ouvrage est indicative, § 11) et 28005
//   du 30/05/2025 (logement habité une partie de l'année admis, § 12 ; vide ou à vendre exclu, § 13 ; seule la facture de
//   l'entrepreneur au maître d'ouvrage, § 16). Ni âge minimal du logement, ni obligation pour son propriétaire d'y résider ;
// - autres verbas : 2.23 (bâtiments en área de reabilitação urbana, sans opération de réhabilitation approuvée depuis la Lei
//   n.º 56/2023 : Ofício-Circulado n.º 25003 du 30/10/2023) et 2.42 (Decreto-Lei n.º 97/2026, de 20 de maio). La 2.37
//   (équipements solaires, éoliens et géothermiques) s'est éteinte le 30/06/2025 ;
// - autoliquidação : Código do IVA, art. 2.º n.º 1 j), 36.º n.º 13 et 57.º n.º 2 (mention des prestataires en franchise) ;
//   Ofício-Circulado n.º 25117 du 24/06/2026 (tout service de construction, empreitada ou non, points 8 et 9 ; prestataire
//   titulaire d'un alvará ou d'un certificado, points 12 et 21, ou établi à l'étranger, titre ou non, point 14 ; client,
//   points 22 à 28) ; Lei n.º 65/2026, de 5 de novembro, pour l'impôt exigible à partir du 01/01/2027 (Declaração de
//   Retificação n.º 39-B/2026/1), et Ofício-Circulado n.º 25132 du 21/12/2026, lu le 26/12 (client exonéré, points 8, 9 c et 30 ;
//   organismes publics, point 18) ;
// - titre : Lei n.º 41/2015, de 3 de junho, art. 3.º k) (construire, réparer, conserver ou démolir un immeuble est une
//   « obra »), 17.º n.º 3 (numéro à indiquer), 23.º à 25.º (alvará ou certificado, sans montant minimal ni durée limitée) et
//   29.º (le maître d'ouvrage vérifie le titre quand la câmara municipal ne contrôle pas les travaux) ; Portaria
//   n.º 212/2022, de 23 de agosto (classe 1 : 200 000 €) ; foire aux questions de l'IMPIC, VII-7. L'entretien courant d'une
//   chaudière ou d'un climatiseur n'est pas une « obra » (information 16132, § 23), mais aucun texte en vigueur ne tranche son
//   autoliquidação ; celui des ascenseurs relève d'une inscription à la DGEG (Lei n.º 65/2013), qui ne demande aucun titre de l'IMPIC.

/** Plus grande obra privée que permet un certificado : 20 % de la classe 1 (art. 25.º), en euros sans IVA. */
export const LIMITE_CERTIFICADO_PT = 40_000

/** IVA des travaux sur le continent, une règle par phrase. */
export const REGRAS_IVA_OBRAS_PT: readonly string[] = [
  '6% nas empreitadas (preço combinado antes da obra) de remodelação, reparação ou conservação de uma casa ou de um prédio usado como habitação antes e depois da obra, sem idade mínima, mesmo em segunda habitação, casa arrendada ou partes comuns de um condomínio (verba 2.27 da Lista I do Código do IVA). Só na fatura do empreiteiro ao dono da obra (proprietário, inquilino, condomínio, etc.), que pode ser um particular: os 6% não exigem que o cliente seja sujeito passivo de IVA. Entre empreiteiros (subempreitada), 23%, em regra em autoliquidação',
  'Materiais incluídos numa obra da verba 2.27: 6% se não passarem de 20% do valor total; acima disso, todos a 23% e separados da mão de obra na fatura (com um preço global na fatura, tudo paga 23%)',
  '6% também na reabilitação de edifícios em área de reabilitação urbana (verba 2.23) e na construção ou reabilitação de habitação para venda ou arrendamento dentro dos limites do Decreto-Lei n.º 97/2026 (verba 2.42)',
  '23% nos outros casos (se nenhuma outra verba da Lista I se aplicar), por exemplo: construção nova, reconstrução e ampliações; lojas, escritórios e outros imóveis usados numa atividade profissional, comercial, industrial ou de serviços; casas à venda ou vazias antes ou depois da obra (exceto se estavam habitadas e são arrendadas de novo logo a seguir); serviços à hora sem preço combinado; limpeza, espaços verdes e piscinas; fornecimento de elevadores, aquecimento, ar condicionado ou cozinhas; reparação ou manutenção de elevadores e de outros equipamentos',
]

/** Les mêmes règles à la suite, pour les prompts. */
export const IVA_OBRAS_PT = REGRAS_IVA_OBRAS_PT.join('. ')

/** Autoliquidação des travaux entre professionnels : règle en vigueur et règle du 01/01/2027. */
export const AUTOLIQUIDACAO_IVA_PT =
  'nos serviços de construção civil em imóveis (construção, remodelação, reparação, manutenção, conservação ou demolição), mesmo fora de uma empreitada ou subempreitada, o prestador com alvará ou certificado do IMPIC fatura sem IVA (é uma obrigação, não uma opção), com a menção «IVA - autoliquidação», e é o cliente que liquida o imposto. O cliente tem de ser sujeito passivo de IVA em Portugal com direito à dedução, total ou parcial (nas empreitadas da verba 2.42, qualquer sujeito passivo); se o IVA for exigível a partir de 1 de janeiro de 2027, basta ser sujeito passivo, mesmo sem direito à dedução (Lei n.º 65/2026). Nunca com clientes particulares; um empresário em nome individual, uma autarquia ou outro organismo público tem de informar o prestador de que a obra se destina, pelo menos em parte, a uma atividade sujeita a IVA. Sem alvará nem certificado do IMPIC, o prestador estabelecido em Portugal liquida o IVA na fatura. Um prestador isento pelo artigo 53.º usa sempre a menção «IVA - regime de isenção»'

/** Titre de l'entrepreneur pour des travaux privés. */
export const TITULO_EMPREITEIRO_PT =
  'título do IMPIC obrigatório em qualquer obra num imóvel, seja qual for o valor, para quem está estabelecido em Portugal (Lei n.º 41/2015): certificado de empreiteiro até 40 000 € sem IVA, alvará acima desse valor, conforme a classe. É do empreiteiro, não de cada obra, e é ele que o pede ao IMPIC, não à câmara municipal. Não tem prazo de validade, e o número consta obrigatoriamente dos contratos, documentos contabilísticos, publicidade e correspondência'

/**
 * Rappel envoyé juste avant la question du professionnel. Le prompt de l'assistant comptable (3 000 mots) dit déjà l'essentiel de
 * ces règles, trop loin de la question pour être suivi : essais réels du 25/12/2026, « aucun titre » pour une obra de 3 000 €,
 * pas d'autoliquidação avec un hôtel. Le texte se règle à l'essai, chaque question posée plusieurs fois. L'ordre compte : le
 * statut du professionnel, puis celui qui reçoit la facture (un sous-traitant facture l'entrepreneur, pas l'habitant). Client
 * exonéré : IVA sur la facture jusqu'au 31/12/2026 (Ofício-Circulado n.º 25117, point 23 b), hors verba 2.42), autoliquidação ensuite.
 */
export const LEMBRETE_OBRAS_PT = `[Lembrete interno, a não citar:
- Qualquer obra num imóvel, mesmo pequena, exige um título do IMPIC: até 40 000 € sem IVA, basta o certificado de empreiteiro; acima disso, é preciso o alvará. Quem não tem nenhum dos dois não a pode fazer: tem primeiro de obter o título do IMPIC. A manutenção corrente de uma caldeira ou de um ar condicionado não é uma obra.
- Se o profissional não disse se tem o título, nunca afirmes que o tem ou que não o tem.
- O título não muda a taxa de IVA.
- Se o profissional disse que está isento pelo artigo 53.º: a fatura leva sempre a menção «IVA - regime de isenção», nunca autoliquidação.
- Se não está isento, o que conta é quem recebe a fatura da obra:
  · empresa (hotel, loja, escritório, empreiteiro geral), com ou sem subempreitada: com o título, a autoliquidação é obrigatória, não é uma opção; sem o título, a fatura leva IVA;
  · cliente isento de IVA (clínica, escola privada): a fatura leva IVA até 31 de dezembro de 2026; depois, autoliquidação como para uma empresa;
  · particular: a fatura leva IVA, nunca autoliquidação.]`

/**
 * Le même rappel, taux compris, pour Max et Léa du logiciel BTP (lib/btp/agents), dont le prompt ne dit la règle qu'une fois. Réglé à
 * l'essai le 26/12/2026, règles ajoutées à la conversation depuis la page. Sans le taux : 23 % pour l'appartement où vit un couple.
 * Sans « particular ou condomínio » en tête des taux : 23 % pour le bureau d'une entreprise, autoliquidação oubliée. Sans calcul
 * demandé d'abord : 6 % avec 40 % de matériaux. Mêmes réserves que REGRAS_IVA_OBRAS_PT, car l'IA suit le texte le plus proche.
 * À placer AVANT la question : après elle, l'IA de secours répondait au rappel quand la question parlait d'autre chose.
 */
export const LEMBRETE_OBRAS_COM_TAXA_PT = LEMBRETE_OBRAS_PT.replace(/\]$/, ` Taxa para um particular ou um condomínio de habitação:
    – remodelação, reparação ou conservação de uma casa usada como habitação antes e depois da obra (nem vazia, nem à venda), ou das partes comuns do condomínio, com preço combinado antes da obra: calcula primeiro a percentagem dos materiais no valor total. Até 20%, tudo a 6%; acima de 20%, mão de obra a 6% e materiais a 23%, separados na fatura;
    – reabilitação de um prédio em área de reabilitação urbana (verba 2.23): 6%, seja qual for o peso dos materiais;
    – restantes obras, como a de uma casa vazia ou à venda antes ou depois da obra (exceto se estava habitada e é arrendada de novo logo a seguir): 23%, salvo se outra verba da Lista I se aplicar, como a 2.42.]`)
