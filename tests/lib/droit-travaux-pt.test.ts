// @vitest-environment node
// tests/lib/droit-travaux-pt.test.ts
//
// Règles portugaises des travaux (lib/droit-travaux-pt.ts) : IVA à 6 %, autoliquidação, titre de l'entrepreneur. L'assistant
// comptable, Fixy, l'analyse des orçamentos et les agents du syndic en répétaient de fausses : 6 % réservé aux logements de
// « mais de 2 anos » (ou « >30 anos ») en résidence principale, alvará exigé à partir de 16 750 €, organisme disparu (InCI).
// Garde : aucune ne revient dans le code des outils. Les pages publiques ont leur propre garde (lib/data, lib/seo, app/pt).

import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import {
  AUTOLIQUIDACAO_IVA_PT, IVA_OBRAS_PT, LEMBRETE_OBRAS_COM_TAXA_PT, LEMBRETE_OBRAS_PT, LIMITE_CERTIFICADO_PT, REGRAS_IVA_OBRAS_PT, TITULO_EMPREITEIRO_PT,
} from '@/lib/droit-travaux-pt'
import { buildLeaSystemPromptFR } from '@/lib/syndic/prompts/lea/system-prompt-fr'
import { buildLeaSystemPromptPT } from '@/lib/syndic/prompts/lea/system-prompt-pt'
import { buildMaxSystemPromptFR, type MaxPromptContext } from '@/lib/syndic/prompts/max/system-prompt-fr'
import { buildMaxSystemPromptPT } from '@/lib/syndic/prompts/max/system-prompt-pt'
import { REGRAS_FALSAS_OBRAS_PT, regrasFalsasEm } from '../helpers/regras-falsas-obras-pt'

/** Code des outils : routes, bibliothèques et écrans, sans les données ni le référencement des pages publiques. */
const DOSSIERS = ['app/api', 'components', 'hooks', 'lib']
const PAGES_PUBLIQUES = /^lib\/(?:data|seo)\//

const fichiers = DOSSIERS.flatMap(dossier =>
  readdirSync(dossier, { recursive: true, encoding: 'utf8' })
    .map(f => `${dossier}/${f.replaceAll('\\', '/')}`)
    .filter(f => /\.(?:tsx?|json)$/.test(f) && !PAGES_PUBLIQUES.test(f)))

describe('règles fausses retirées', () => {
  it('aucune dans le code des outils', () => {
    expect(fichiers.length).toBeGreaterThan(500)
    expect(fichiers.flatMap(f => regrasFalsasEm(readFileSync(f, 'utf8')).map(nom => `${f} : ${nom}`))).toEqual([])
  })

  it('aucune dans les textes communs', () => {
    expect(regrasFalsasEm([IVA_OBRAS_PT, AUTOLIQUIDACAO_IVA_PT, TITULO_EMPREITEIRO_PT, LEMBRETE_OBRAS_COM_TAXA_PT].join('\n'))).toEqual([])
  })

  it.each(REGRAS_FALSAS_OBRAS_PT.flatMap(([nom, , frases]) => frases.map(frase => [nom, frase])))('garde, %s : reconnaît « %s »', (nom, frase) => {
    expect(regrasFalsasEm(frase)).toContain(nom)
  })

  it.each([
    'const LARGEUR_MAX = 16750', 'Chiffre d’affaires : 16 750 €', 'lng: 41.16750', 'verba 2.26: cooperativas de habitação e construção',
    'CAE 55: restauração, alojamento e similares', 'verba 2.42: IVA a 6% na venda para habitação própria e permanente', 'Garantia de mais de 2 anos',
    'Faturas com IVA emitidas há 12 anos ou mais', 'IVA 6% reabilitação urbana em ARU (verba 2.23)', 'Redução de 13% nos custos de manutenção',
    'Cobranças do mês: 16 750 €', 'A limpeza das partes comuns não precisa de alvará',
  ])('garde : laisse passer « %s »', frase => {
    expect(regrasFalsasEm(frase)).toEqual([])
  })
})

describe('IVA des travaux (Lista I du Código do IVA)', () => {
  const [habitacao, materiais, outrasVerbas, taxaNormal] = REGRAS_IVA_OBRAS_PT

  it('verba 2.27 : prix convenu, logement habité avant et après, sans âge minimal, résidence secondaire, location et condomínio compris', () => {
    expect(habitacao).toMatch(/^6% nas empreitadas \(preço combinado antes da obra\) de remodelação, reparação ou conservação .*usado como habitação antes e depois da obra, sem idade mínima/)
    expect(habitacao).toContain('mesmo em segunda habitação, casa arrendada ou partes comuns de um condomínio')
    expect(habitacao).toContain('verba 2.27 da Lista I do Código do IVA')
  })

  // Liste ouverte : occupant à titre gratuit, association… (informations vinculativas 28005, § 8, et 27048, § 11 et 13).
  it('verba 2.27 : seulement sur la facture adressée au maître d’ouvrage ; une sous-traitance reste à 23 %', () => {
    expect(habitacao).toContain('Só na fatura do empreiteiro ao dono da obra (proprietário, inquilino, condomínio, etc.)')
    expect(habitacao).toContain('Entre empreiteiros (subempreitada), 23%, em regra em autoliquidação')
  })

  // Essai réel du 23/12/2026 : Léa réservait les 6 % aux clients assujettis, condition de la seule autoliquidação.
  it('verba 2.27 : le client peut être un particulier', () => {
    expect(habitacao).toContain('que pode ser um particular: os 6% não exigem que o cliente seja sujeito passivo de IVA')
  })

  it('matériaux : 6 % jusqu’à 20 % du total ; au-delà, tous à 23 % et séparés de la main-d’œuvre sur la facture', () => {
    expect(materiais).toContain('Materiais incluídos numa obra da verba 2.27: 6% se não passarem de 20% do valor total')
    expect(materiais).toContain('acima disso, todos a 23% e separados da mão de obra na fatura')
    expect(materiais).toContain('com um preço global na fatura, tudo paga 23%')
  })

  it('autres verbas : ARU (2.23) et logements sous plafonds (2.42)', () => {
    expect(outrasVerbas).toContain('área de reabilitação urbana (verba 2.23)')
    expect(outrasVerbas).toContain('dentro dos limites do Decreto-Lei n.º 97/2026 (verba 2.42)')
  })

  // La réserve se ferme avant la liste : « salvo outra verba: construção nova… » se lisait à l'envers.
  it.each([
    'construção nova, reconstrução e ampliações',
    'lojas, escritórios e outros imóveis usados numa atividade profissional, comercial, industrial ou de serviços',
    'casas à venda ou vazias antes ou depois da obra (exceto se estavam habitadas e são arrendadas de novo logo a seguir)',
    'serviços à hora sem preço combinado',
    'limpeza, espaços verdes e piscinas',
    'fornecimento de elevadores, aquecimento, ar condicionado ou cozinhas',
    'reparação ou manutenção de elevadores e de outros equipamentos',
  ])('taux normal : %s', cas => {
    expect(taxaNormal).toMatch(/^23% nos outros casos \(se nenhuma outra verba da Lista I se aplicar\), por exemplo: construção nova/)
    expect(taxaNormal.split(': ')[1].split('; ')).toContain(cas)
  })
})

describe('autoliquidação et titre de l’entrepreneur', () => {
  it('autoliquidação : tout service de construction, prestataire titré, mention légale, règle élargie au 1er janvier 2027', () => {
    expect(AUTOLIQUIDACAO_IVA_PT).toMatch(/^nos serviços de construção civil em imóveis .*, mesmo fora de uma empreitada ou subempreitada, /)
    expect(AUTOLIQUIDACAO_IVA_PT).toContain('o prestador com alvará ou certificado do IMPIC fatura sem IVA (é uma obrigação, não uma opção), com a menção «IVA - autoliquidação»')
    expect(AUTOLIQUIDACAO_IVA_PT).toContain('O cliente tem de ser sujeito passivo de IVA em Portugal com direito à dedução, total ou parcial (nas empreitadas da verba 2.42, qualquer sujeito passivo)')
    expect(AUTOLIQUIDACAO_IVA_PT).toContain('exigível a partir de 1 de janeiro de 2027, basta ser sujeito passivo, mesmo sem direito à dedução (Lei n.º 65/2026)')
  })

  it('autoliquidação : ni particulier, ni travaux hors de l’activité d’un indépendant ou d’une commune ; prestataire sans titre ou en franchise', () => {
    // Ofício-Circulado n.º 25117, points 24 et 25 (personnes physiques), 27 et 28 (État, communes, organismes publics).
    expect(AUTOLIQUIDACAO_IVA_PT).toContain('Nunca com clientes particulares; um empresário em nome individual, uma autarquia ou outro organismo público tem de informar o prestador de que a obra se destina, pelo menos em parte, a uma atividade sujeita a IVA.')
    // Établi à l'étranger : le client liquide l'impôt, avec ou sans titre (Ofício-Circulado n.º 25117, point 14).
    expect(AUTOLIQUIDACAO_IVA_PT).toContain('Sem alvará nem certificado do IMPIC, o prestador estabelecido em Portugal liquida o IVA na fatura.')
    expect(AUTOLIQUIDACAO_IVA_PT).toContain('Um prestador isento pelo artigo 53.º usa sempre a menção «IVA - regime de isenção»')
  })

  it('titre : exigé quel que soit le prix, certificado jusqu’à 40 000 € sans IVA, alvará au-delà, sans durée limitée', () => {
    expect(TITULO_EMPREITEIRO_PT).toContain('título do IMPIC obrigatório em qualquer obra num imóvel, seja qual for o valor, para quem está estabelecido em Portugal')
    expect(TITULO_EMPREITEIRO_PT).toContain('certificado de empreiteiro até 40 000 € sem IVA, alvará acima desse valor')
    expect(TITULO_EMPREITEIRO_PT).toContain('Não tem prazo de validade, e o número consta obrigatoriamente dos contratos, documentos contabilísticos, publicidade e correspondência')
    expect(LIMITE_CERTIFICADO_PT).toBe(40_000)
  })

  // Essai réel du 23/12/2026 : Léa envoyait demander l'alvará à la câmara municipal, chantier par chantier.
  it('titre : celui de l’entrepreneur, délivré par l’IMPIC', () => {
    expect(TITULO_EMPREITEIRO_PT).toContain('É do empreiteiro, não de cada obra, e é ele que o pede ao IMPIC, não à câmara municipal.')
  })
})

// Rappel posé avant la question (assistant comptable) : une règle inversée, un seuil faux ou une ligne perdue doit se voir ici.
describe('rappel court des règles', () => {
  const linhas = LEMBRETE_OBRAS_PT.split('\n')

  it('titre : exigé pour toute obra, même seuil que la règle longue, jamais supposé', () => {
    expect(linhas[0]).toBe('[Lembrete interno, a não citar:')
    expect(linhas[1]).toContain('Qualquer obra num imóvel, mesmo pequena, exige um título do IMPIC')
    expect(linhas[1]).toContain(`até ${LIMITE_CERTIFICADO_PT / 1000} 000 € sem IVA, basta o certificado de empreiteiro; acima disso, é preciso o alvará`)
    expect(linhas[1]).toContain('Quem não tem nenhum dos dois não a pode fazer: tem primeiro de obter o título do IMPIC.')
    expect(linhas[1]).toContain('A manutenção corrente de uma caldeira ou de um ar condicionado não é uma obra.')
    expect(linhas[2]).toBe('- Se o profissional não disse se tem o título, nunca afirmes que o tem ou que não o tem.')
    expect(linhas[3]).toBe('- O título não muda a taxa de IVA.')
  })

  it('facture : le professionnel exonéré d’abord, puis celui qui reçoit la facture', () => {
    expect(linhas.slice(4)).toEqual([
      '- Se o profissional disse que está isento pelo artigo 53.º: a fatura leva sempre a menção «IVA - regime de isenção», nunca autoliquidação.',
      '- Se não está isento, o que conta é quem recebe a fatura da obra:',
      '  · empresa (hotel, loja, escritório, empreiteiro geral), com ou sem subempreitada: com o título, a autoliquidação é obrigatória, não é uma opção; sem o título, a fatura leva IVA;',
      '  · cliente isento de IVA (clínica, escola privada): a fatura leva IVA até 31 de dezembro de 2026; depois, autoliquidação como para uma empresa;',
      '  · particular: a fatura leva IVA, nunca autoliquidação.]',
    ])
  })

  it('avec le taux (agents du logiciel BTP) : même rappel, le taux avec le cas du particulier', () => {
    expect(LEMBRETE_OBRAS_COM_TAXA_PT.split('\n')).toEqual([
      ...linhas.slice(0, -1),
      '  · particular: a fatura leva IVA, nunca autoliquidação. Taxa para um particular ou um condomínio de habitação:',
      '    – remodelação, reparação ou conservação de uma casa usada como habitação antes e depois da obra (nem vazia, nem à venda), ou das partes comuns do condomínio, com preço combinado antes da obra: calcula primeiro a percentagem dos materiais no valor total. Até 20%, tudo a 6%; acima de 20%, mão de obra a 6% e materiais a 23%, separados na fatura;',
      '    – reabilitação de um prédio em área de reabilitação urbana (verba 2.23): 6%, seja qual for o peso dos materiais;',
      '    – restantes obras, como a de uma casa vazia ou à venda antes ou depois da obra (exceto se estava habitada e é arrendada de novo logo a seguir): 23%, salvo se outra verba da Lista I se aplicar, como a 2.42.]',
    ])
  })
})

describe('agents du syndic', () => {
  const CONTEXTE_MAX = {} as MaxPromptContext

  it('Léa : IVA des travaux de l’immeuble selon la règle commune', () => {
    const prompt = buildLeaSystemPromptPT({})
    expect(prompt).toContain(`Obras no prédio: ${IVA_OBRAS_PT}.`)
    expect(regrasFalsasEm(prompt)).toEqual([])
  })

  it('Max : même règle, et titre de l’IMPIC à vérifier (alvará ou certificado)', () => {
    const prompt = buildMaxSystemPromptPT(CONTEXTE_MAX, 'syndic')
    expect(prompt).toContain('alvará ou certificado do IMPIC')
    expect(prompt).toContain(`IVA das obras no prédio : ${IVA_OBRAS_PT}`)
    expect(regrasFalsasEm(prompt)).toEqual([])
  })

  it('en français : aucune règle portugaise', () => {
    for (const prompt of [buildLeaSystemPromptFR({}), buildMaxSystemPromptFR(CONTEXTE_MAX, 'syndic')]) {
      expect(prompt).not.toMatch(/IMPIC|verba 2\.|Lista I/)
    }
  })
})
