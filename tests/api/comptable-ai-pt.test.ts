// @vitest-environment node
// tests/api/comptable-ai-pt.test.ts — valeurs fiscales portugaises de Léa (app/api/comptable-ai/route.ts).
//
// Vérifiées le 17/11/2026 sur les textes officiels (Portal das Finanças, diplômes publiés par l'AT, gov.pt), voir
// lib/fiscalite-pt.ts. Le prompt envoyé à l'IA et les réponses de secours ne portent plus les valeurs périmées
// (IAS de 2024 donné pour 2025, mínimo de existência de 2024, retenção na fonte à 25 % « regra geral », dispense sous
// 12 500 €, barème de l'IRS « 2025 » faux, IRS Jovem en « art.º 2.º-B », PEC encore dû) et suivent l'année en cours.
// Seuls `fetch` (Groq) et la base sont simulés ; la base absente fait échouer l'enrichissement, sans effet sur le prompt.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { GROQ_MODEL_FALLBACK, GROQ_MODEL_PRIMARY, WORKERS_AI_MODELES } from '@/lib/constants'
import { AUTOLIQUIDACAO_IVA_PT, IVA_OBRAS_PT, LEMBRETE_OBRAS_PT, REGRAS_IVA_OBRAS_PT, TITULO_EMPREITEIRO_PT } from '@/lib/droit-travaux-pt'
import {
  erreurFournisseur,
  installerFetchIA,
  installerWorkersAI,
  poserCles,
  reponseOpenAI,
  retirerWorkersAI,
  sortieWorkersAI,
  versGroq,
} from '../helpers/faux-fournisseurs-ia'
import { regrasFalsasEm } from '../helpers/regras-falsas-obras-pt'

vi.mock('@/lib/env', async () => (await import('../helpers/faux-fournisseurs-ia')).envAvecWorkersAI())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/auth-helpers', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth-helpers')>()),
  getAuthUser: vi.fn(async () => ({ id: 'u-pro', app_metadata: { role: 'artisan' } })),
}))
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: { from: () => { throw new Error('base absente du test') } },
}))

const { POST: comptableAi } = await import('@/app/api/comptable-ai/route')

const requete = (corps: unknown) =>
  new NextRequest('http://localhost/api/comptable-ai', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer jeton' },
    body: JSON.stringify(corps),
  })

/** Espaces insécables (milliers en pt-PT) ramenées à des espaces, pour comparer le texte. */
const lisible = (texte: string) => texte.replaceAll(' ', ' ').replaceAll(' ', ' ')

/** Messages envoyés à Groq pour cette demande, dans l'ordre. */
async function messagesEnvoyes(corps: Record<string, unknown>): Promise<Array<{ role: string; content: string }>> {
  const appels = installerFetchIA(() => reponseOpenAI('Resposta de teste.'))
  const reponse = await comptableAi(requete(corps))
  expect(reponse.status).toBe(200)
  const messages = (versGroq(appels)[0]?.corps.messages ?? []) as Array<{ role: string; content: string }>
  expect(messages.length).toBeGreaterThan(0)
  return messages
}

/** Prompt envoyé à Groq pour cette demande (tous les messages, dont le message système). */
const promptEnvoye = async (corps: Record<string, unknown>) =>
  lisible((await messagesEnvoyes(corps)).map(m => m.content).join('\n'))

/** Réponse de secours (aucune IA configurée), en portugais sauf mention contraire. */
async function reponseDeSecours(message: string, contexte: Record<string, unknown> = {}, locale = 'pt'): Promise<string> {
  remettreCles()
  retirerWorkersAI()
  remettreCles = poserCles({ groq: false, claude: false })
  const corps = (await (await comptableAi(requete({ message, locale, financialContext: { annualCAHT: 20_000, totalExpenses: 2_000, ...contexte } }))).json()) as { response: string; fallback?: boolean }
  expect(corps.fallback).toBe(true)
  return lisible(corps.response)
}

const INDEPENDENTE_PT = { annualCAHT: 20_000, annualCA: 24_600, totalExpenses: 2_000, quarterData: [5_000, 5_000, 5_000, 5_000] }

/** Prompt d'une société BTP portugaise (pays PT) appelée avec la langue fr, selon sa forme juridique. */
const promptSocietePtEnFrancais = (legalForm: string) => promptEnvoye({
  message: 'Bonjour', locale: 'fr',
  financialContext: { country: 'PT', orgRole: 'pro_societe', legalForm, annualCAHT: 120_000, totalExpenses: 40_000 },
})

/** Prompt d'un artisan portugais (pays PT) appelé avec la langue fr ; forme juridique facultative. */
const promptArtisanPtEnFrancais = (legalForm?: string) =>
  promptEnvoye({ message: 'Bonjour', locale: 'fr', financialContext: { country: 'PT', orgRole: 'artisan', legalForm, ...INDEPENDENTE_PT } })

/** Valeurs périmées qui ne doivent plus revenir dans les textes portugais de Léa. */
const PERIMEES = ['509,26', '24 444', '28 009', '11 480', '12 500', '(~25%)', 'regra geral', 'art.º 2.º-B', 'escalões 2025', 'Até 8 059', 'pagamento especial por conta (PEC)']

let remettreCles: () => void

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-17T12:00:00Z'))
  remettreCles = poserCles()
})

afterEach(() => {
  remettreCles()
  retirerWorkersAI()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Léa en portugais (locale pt) : prompt de l’IA', () => {
  it('valeurs vérifiées le 17/11/2026, aucune valeur périmée', async () => {
    const prompt = await promptEnvoye({ message: 'Quanto IRS vou pagar?', locale: 'pt', financialContext: INDEPENDENTE_PT })

    expect(prompt).toContain('IAS 2026: **537,13 €/mês**')
    expect(prompt).toContain('Contribuição mínima: **20 €/mês**, mesmo sem rendimentos ou quando a contribuição apurada é inferior a 20 €')
    expect(prompt).toContain('inferior a 4 × IAS** (2 148,52 €/mês em 2026)')
    expect(prompt).toContain('No regime geral, a Segurança Social reconhece-a oficiosamente')
    expect(prompt).toContain('taxas gerais 2026 (art.º 68.º CIRS, sobre o rendimento coletável)')
    expect(prompt).toContain('Até 8 342 €: **12,2%** | Mais de 8 342 € até 12 587 €: **15,2%**')
    expect(prompt).toContain('Mais de 86 634 €: **48%**.')
    expect(prompt).toContain('**23%** nas atividades profissionais da tabela do art.º 151.º; **11,5%** nas outras prestações de serviços')
    expect(prompt).toContain('se previr faturar menos de **15 000 €** no ano')
    expect(prompt).toContain('**Mínimo de existência 2026 (art.º 70.º CIRS):** valor de referência de **12 880 €**')
    expect(prompt).toContain('**IRS Jovem (art.º 12.º-B CIRS, redação do OE 2025):**')
    expect(prompt).toContain('**75%** do 2.º ao 4.º, **50%** do 5.º ao 7.º e **25%** do 8.º ao 10.º ano')
    expect(prompt).toContain('**55 × IAS** (29 542,15 € em 2026)')
    expect(prompt).toContain('**Mínimo de existência 2026 (art.º 70.º CIRS):** 12 880 €, abatimento para rendimentos baixos predominantemente de trabalho dependente, pensões ou atividades da tabela do art.º 151.º (exceto o código 15).')
    expect(prompt).toContain('feita pelo cliente que tem ou deve ter contabilidade organizada. Dispensa (art.º 101.º-B)')
    expect(prompt).toContain('Deixam de ser obrigatórios quando o contribuinte verifica')
    expect(prompt).toContain('IRS retido na fonte (~23%, hipótese tabela 151.º)')
    expect(prompt).toContain('REFERENCIAL TÉCNICO CONSTRUÇÃO PT 2026')
    for (const perimee of PERIMEES) expect(prompt).not.toContain(perimee)
  })

  it('l’année suivante : titres de l’année, chaque valeur annuelle garde l’année dont elle vient', async () => {
    vi.setSystemTime(new Date('2027-03-02T12:00:00Z'))
    const prompt = await promptEnvoye({ message: 'Olá', locale: 'pt', financialContext: INDEPENDENTE_PT })

    expect(prompt).toContain('REFERENCIAL TÉCNICO CONSTRUÇÃO PT 2027')
    expect(prompt).toContain('legislação portuguesa 2027')
    expect(prompt).toContain('IAS 2026: **537,13 €/mês**')
    expect(prompt).toContain('**Mínimo de existência 2026 (art.º 70.º CIRS):**')
    expect(prompt).toContain('taxas gerais 2026 (art.º 68.º CIRS')
    expect(prompt).not.toContain('PT 2026')
  })
})

describe('Léa, professionnel portugais sur l’interface française (pays PT)', () => {
  it('société : titre du référentiel de l’année, PEC supprimé depuis 2022', async () => {
    const prompt = await promptSocietePtEnFrancais('Sociedade por Quotas (Lda)')

    expect(prompt).toContain('REFERENCIAL FISCAL EMPRESA BTP 2026 (PT)')
    expect(prompt).toContain('pagamentos por conta (le pagamento especial por conta, PEC, est supprimé depuis 2022')
    expect(prompt).toContain('coef 0,75 (activités de la tabela do art.º 151.º), 0,35 (autres prestações de serviços) ou 0,15 (vendas)')
    expect(prompt).not.toContain('derrama + pagamento especial por conta (PEC)')
  })

  it('indépendant : retenção na fonte à 23 % et dispense sous 15 000 €', async () => {
    const prompt = await promptArtisanPtEnFrancais()

    expect(prompt).toContain('REFERENCIAL TÉCNICO CONSTRUÇÃO PT 2026 (Independente)')
    expect(prompt).toContain('IRS retido na fonte (~23%, hipótese tabela 151.º)')
    expect(prompt).toContain('Coeficiente (hipótese tabela 151.º): 0.75')
    expect(prompt).toContain('**Retenção na fonte (cat. B, art.º 101.º CIRS):** 23% (atividades da tabela do art.º 151.º) ou 11,5% (outras prestações de serviços)')
    expect(prompt).toContain('Dispensa (art.º 101.º-B) se previr faturar menos de 15 000 € no ano')
    expect(prompt).toContain('0,75 (atividades da tabela do art.º 151.º), 0,35 (outras prestações de serviços), 0,15 (vendas de mercadorias e produtos)')
    for (const perimee of PERIMEES) expect(prompt).not.toContain(perimee)
  })
})

describe('Léa en portugais : réponses de secours (IA indisponible)', () => {
  it('IRS : retenção à 23 %, dispense sous 15 000 €, barème de 2026', async () => {
    const reponse = await reponseDeSecours('Qual é a retenção de IRS?')

    expect(reponse).toContain('IRS — Trabalhadores Independentes (Portugal 2026)')
    expect(reponse).toContain('Retenção na fonte (art.º 101.º CIRS): **23%** nas atividades da tabela do art.º 151.º (11,5% nas outras prestações de serviços)')
    expect(reponse).toContain('só quando o cliente tem ou deve ter contabilidade organizada')
    expect(reponse).toContain('IRS estimado retido (23%, se atividade da tabela do art.º 151.º)')
    expect(reponse).toContain('se previr faturar menos de 15 000 € no ano')
    expect(reponse).toContain('**Taxas gerais do IRS 2026 (art.º 68.º CIRS, sobre o rendimento coletável):**\n- Até 8 342 €: 12,2%\n')
    expect(reponse).toContain('- Mais de 86 634 €: 48%')
    expect(reponse).toContain('0,35 nas outras prestações de serviços e 0,15 nas vendas de mercadorias e produtos')
    for (const perimee of PERIMEES) expect(reponse).not.toContain(perimee)
    expect(reponse).not.toContain('**25%**')
  })

  it('résultat net : IRS estimé à 23 %, hypothèse dite ; titres de l’année', async () => {
    expect(await reponseDeSecours('Qual é o meu resultado líquido?')).toContain('IRS retido (est. 23%, atividades da tabela do art.º 151.º)')
    expect(await reponseDeSecours('Segurança Social')).toContain('Contribuições Segurança Social 2026 (Portugal)')
    expect(await reponseDeSecours('Olá')).toContain('Léa — Contabilista IA BTP Portugal 2026')
  })

  it('« resultado » passe avant les contributions et l’IRS que la question nomme aussi', async () => {
    // Boutons « Resultado líquido real » et « Este mês » de l'écran (ComptabiliteSection) : ils recevaient le texte sur la Segurança Social.
    for (const pergunta of [
      'Qual é o meu resultado líquido real depois de todas as despesas, contribuições SS e IRS? Faz o cálculo completo.',
      'Resultado líquido do mês em curso: receitas menos despesas menos contribuições?',
    ]) expect(await reponseDeSecours(pergunta)).toContain('Resultado líquido estimado 2026')
  })

  it('« resultado », « lucro » et « net » laissent la place à l’IRS et à l’IVA nommés d’abord', async () => {
    expect(await reponseDeSecours('O IRS paga-se sobre o lucro ou sobre a faturação?')).toContain('IRS — Trabalhadores Independentes (Portugal 2026)')
    expect(await reponseDeSecours('O IRS é calculado sobre o lucro líquido?')).toContain('IRS — Trabalhadores Independentes (Portugal 2026)')
    expect(await reponseDeSecours('O IVA entra no resultado líquido?')).toContain('IVA Portugal 2026')
    expect(await reponseDeSecours('Que taxa de IVA na fatura da net?')).toContain('IVA Portugal 2026')
    expect(await reponseDeSecours('Qual foi o meu lucro este ano?')).toContain('Resultado líquido estimado 2026')
    expect(await reponseDeSecours('Posso deduzir a internet do gabinete?')).toContain('Léa — Contabilista IA BTP Portugal 2026')
  })

  it('Groq rend une réponse vide et Workers AI échoue : message en portugais', async () => {
    installerFetchIA(() => reponseOpenAI('', GROQ_MODEL_PRIMARY, 'length'))
    installerWorkersAI(() => { throw new Error('3040: Capacity temporarily exceeded') })
    const reponse = await comptableAi(requete({ message: 'IRS?', locale: 'pt', financialContext: INDEPENDENTE_PT }))
    const { response } = (await reponse.json()) as { response: string }

    expect(response).toContain('Não foi possível gerar uma resposta. Tente novamente.')
  })
})

describe('Léa en français : réponses de secours (IA indisponible)', () => {
  const demander = (message: string, orgRole: string) => reponseDeSecours(message, { orgRole }, 'fr')
  const compteVide = { annualCAHT: 0, annualCA: 0, totalExpenses: 0 }

  it('« Bénéfice net réel » et « Ce mois » : le résultat net, pas les cotisations citées ensuite', async () => {
    // Boutons de l'écran (ComptabiliteSection) : ils recevaient le texte sur l'URSSAF (artisan) ou les charges sociales (société).
    expect(await demander('Quel est mon bénéfice net réel après toutes les charges, cotisations URSSAF et impôt ? Fais le calcul complet.', 'artisan')).toContain('Résultat net estimé')
    for (const orgRole of ['artisan', 'pro_societe']) {
      expect(await demander('Résultat net du mois en cours : revenus moins charges moins cotisations ?', orgRole)).toContain('Résultat net estimé')
    }
  })

  it('une question sur les cotisations garde sa réponse, même si elle cite le bénéfice net', async () => {
    expect(await demander('L’URSSAF se calcule sur le chiffre d’affaires ou sur le bénéfice net ?', 'artisan')).toContain('Cotisations URSSAF 2026')
    expect(await demander('Quelles cotisations pour le gérant ?', 'pro_societe')).toContain('Charges sociales — Entreprise BTP 2026')
  })

  it('compte sans chiffre d’affaires : 0 €, aucune CFE retirée', async () => {
    for (const [orgRole, resultat] of [['artisan', '= Résultat net : 0,00 €'], ['pro_societe', '= Résultat net après IS : 0,00 €']]) {
      const reponse = await reponseDeSecours('Quel est mon bénéfice net réel ?', { orgRole, ...compteVide }, 'fr')
      expect(reponse).toContain('CFE (estimation) : **0 €**')
      expect(reponse).toContain(resultat)
    }
    expect(await demander('Quel est mon bénéfice net réel ?', 'artisan')).toContain('CFE (estimation) : **200 €**')
    expect(await demander('Quel est mon bénéfice net réel ?', 'pro_societe')).toContain('CFE (estimation) : **500 €**')
  })

  it('compte sans chiffre d’affaires : même règle dans les chiffres donnés à l’IA', async () => {
    expect(await promptEnvoye({ message: 'Bonjour', locale: 'fr', financialContext: compteVide })).toMatch(/Résultat net estimé +: 0,00 €/)
  })

  it('« net » en mot entier : une question de TVA sur un robinet garde sa réponse', async () => {
    expect(await demander('Quelle TVA pour un remplacement de robinet ?', 'artisan')).toContain('TVA BTP 2026')
    for (const question of ['Quelle est ma marge nette ?', 'Quels sont mes revenus nets ?']) {
      expect(await demander(question, 'artisan')).toContain('Résultat net estimé')
    }
  })
})

// Segurança Social (29/11/2026) : l'ENI et le titulaire d'EIRL cotisent à 25,2 % (Código dos Regimes Contributivos,
// Lei n.º 110/2009, art.º 168.º n.º 4), le trabalhador independente à 21,4 % (n.º 1), sur le même rendimento relevante
// (70 %). Léa donnait 21,4 % à l'ENI ; le moteur de rentabilité BTP est passé à 25,2 % par la PR #892.
// Rendimento relevante des trimestres de 5 000 € : 3 500 € → 882 € à 25,2 %, 749 € à 21,4 % ; année de 20 000 € :
// 14 000 € → 3 528 € à 25,2 %, 2 996 € à 21,4 %.
describe('Léa : Segurança Social de l’ENI et du titulaire d’EIRL à 25,2 %, de l’indépendant à 21,4 %', () => {
  const REGRA_PT = '**Empresário em nome individual (ENI) e titular de EIRL:** taxa **25,2%** sobre o rendimento relevante (art.º 168.º n.º 4 CRCSPSS), e não 21,4%.'
  const REFERENCIAL_PT = '**Seg. Social:** 21,4% para o trabalhador independente (art.º 168.º n.º 1 CRCSPSS); 25,2% para o empresário em nome individual (ENI) e o titular de EIRL (art.º 168.º n.º 4), × 70% rendimento serviços'

  describe('prompt portugais (locale pt), celui de l’écran sur /pt', () => {
    for (const [cas, legalForm, rotulo] of [
      ['ENI en toutes lettres', 'Empresário em Nome Individual (ENI)', '25,2%, ENI'],
      ['ENI, libellé français de l’inscription', 'ENI (Empresário em Nome Individual)', '25,2%, ENI'],
      ['EIRL en toutes lettres', 'Estabelecimento Individual de Responsabilidade Limitada', '25,2%, titular de EIRL'],
      ['EIRL seul', 'EIRL', '25,2%, titular de EIRL'],
      ['E.I.R.L. avec points', 'E.I.R.L.', '25,2%, titular de EIRL'],
      ['clé eni de companyTypes', 'eni', '25,2%, ENI'],
      ['clé eirl_pt de companyTypes', 'eirl_pt', '25,2%, titular de EIRL'],
      ['« Empresária » seule', 'Empresária', '25,2%, ENI'],
    ] as const) {
      it(`${cas} : estimation et trimestres à 25,2 %`, async () => {
        const prompt = await promptEnvoye({ message: 'Quanto pago de Segurança Social?', locale: 'pt', financialContext: { ...INDEPENDENTE_PT, legalForm } })

        expect(prompt).toContain(`Seg. Social estimada (${rotulo})     : 3528,00 €`)
        expect(prompt).toContain('T1: Faturação s/IVA 5000,00 € → SS estimada 882,00 €')
        expect(prompt).not.toContain('Seg. Social estimada (21,4%)')
        expect(prompt).not.toContain('SS estimada 749,00 €')
        expect(prompt).toContain(REGRA_PT)
        expect(prompt).toContain(REFERENCIAL_PT)
      })
    }

    it('trabalhador independente (aucune forme, ou une forme qui n’est ni ENI ni EIRL) : 21,4 %, les deux taux dits', async () => {
      // La Lda (cas réel d'une société BTP sur /pt) : texte de l'estimation inchangé par cette correction. Le prompt pt
      // ne distingue pas encore la société de l'indépendant (orgRole ignoré) : défaut connu, traité à part.
      for (const legalForm of [undefined, 'Trabalhador independente', 'Sociedade por Quotas (Lda.)', 'Sociedade Unipessoal por Quotas', 'Empresarial']) {
        const prompt = await promptEnvoye({ message: 'Quanto pago de Segurança Social?', locale: 'pt', financialContext: { ...INDEPENDENTE_PT, legalForm } })

        expect(prompt).toContain('Seg. Social estimada (21,4%)     : 2996,00 €')
        expect(prompt).toContain('T1: Faturação s/IVA 5000,00 € → SS estimada 749,00 €')
        expect(prompt).toContain('Taxa: **21,4%** sobre o **rendimento relevante** = 70% das prestações de serviços (regime independente, art.º 168.º n.º 1 CRCSPSS).')
        expect(prompt).toContain(REGRA_PT)
        expect(prompt).toContain(REFERENCIAL_PT)
      }
    })
  })

  // L'écran (ComptabiliteSection) dérive le pays de la langue : seul un appel direct de l'API atteint ces branches.
  describe('appel de l’API avec le pays PT et la langue fr (aucun écran ne l’envoie)', () => {
    it('société BTP ENI : dirigeant à 25,2 %, référentiel et verrou pays à 25,2 %, l’indépendant à 21,4 %', async () => {
      const prompt = await promptSocietePtEnFrancais('ENI (Empresário em Nome Individual)')

      expect(prompt).toContain('Gerente                   : ENI (Seg. Social 25,2%)')
      expect(prompt).toContain('  - ENI e titular de EIRL: 25,2% do rendimento relevante (Seg. Social, art.º 168.º n.º 4 CRCSPSS)')
      expect(prompt).toContain('  - Trabalhador independente: 21,4% do rendimento relevante (art.º 168.º n.º 1)')
      expect(prompt).toContain('└ Contribuição Segurança Social : 25,2% du rendimento relevante (art.º 168.º n.º 4 CRCSPSS), comme le titular de EIRL ; 21,4% = trabalhador independente simple (n.º 1)')
      expect(prompt).not.toContain('21.4%')
      expect(prompt).not.toContain('21,4% base contributiva')
    })

    it('société BTP : titulaire d’EIRL à 25,2 % ; Lda toujours à la TSU de 23,75 %', async () => {
      const eirl = await promptSocietePtEnFrancais('EIRL (Portugal)')
      expect(eirl).toContain('Gerente                   : Titular de EIRL (Seg. Social 25,2%)')

      const lda = await promptSocietePtEnFrancais('Sociedade por Quotas (Lda)')
      expect(lda).toContain('Gerente                   : Gerente Lda (TSU 23.75%)')
    })

    it('artisan ENI : estimation et trimestres à 25,2 % ; sans forme, 21,4 %', async () => {
      const eni = await promptArtisanPtEnFrancais('Empresário em Nome Individual (ENI)')
      expect(eni).toContain('Seg. Social (25,2%, ENI)          : 3 528,00 €')
      expect(eni).toContain('T1 : Faturação s/IVA 5 000,00 € → SS estimada 882,00 €')
      expect(eni).toContain('**Seg. Social:** 21,4% para o trabalhador independente (art.º 168.º n.º 1 CRCSPSS); 25,2% para o empresário em nome individual (ENI) e o titular de EIRL (art.º 168.º n.º 4), sobre o rendimento relevante (70% serviços)')

      const independente = await promptArtisanPtEnFrancais()
      expect(independente).toContain('Seg. Social (21,4%)          : 2 996,00 €')
      expect(independente).toContain('T1 : Faturação s/IVA 5 000,00 € → SS estimada 749,00 €')
    })
  })

  describe('réponses de secours (IA indisponible)', () => {
    it('ENI : taux, total et résultat à 25,2 % ; tableau des formes', async () => {
      const ss = await reponseDeSecours('Segurança Social', { legalForm: 'Empresário em Nome Individual (ENI)' })
      expect(ss).toContain('Taxa SS (ENI): **25,2%**')
      expect(ss).toContain('**Total SS estimado: 3 528,00 €**')
      expect(ss).toContain('Taxas: 21,4% para o trabalhador independente (art.º 168.º n.º 1 CRCSPSS); 25,2% para o empresário em nome individual (ENI) e o titular de EIRL (art.º 168.º n.º 4).')

      expect(await reponseDeSecours('Qual é o meu resultado líquido?', { legalForm: 'EIRL' })).toContain('− Seg. Social (~25,2%, titular de EIRL): **3 528,00 €**')
      expect(await reponseDeSecours('Qual o melhor estatuto jurídico?')).toContain('| **ENI** | Ilimitado | SS 25,2% + IRS real | Moderada |')
    })

    it('trabalhador independente : 21,4 %, inchangé', async () => {
      const ss = await reponseDeSecours('Segurança Social')
      expect(ss).toContain('Taxa SS (trabalhador independente): **21,4%**')
      expect(ss).toContain('**Total SS estimado: 2 996,00 €**')
      expect(await reponseDeSecours('Qual é o meu resultado líquido?')).toContain('− Seg. Social (~21,4%): **2 996,00 €**')
    })
  })
})

// IVA des travaux et autoliquidação (23/12/2026) : Léa réservait le taux de 6 % aux logements de « mais de 2 anos » (ou
// « >30 anos ») en résidence principale, sous la verba 2.23, l'étendait aux équipements d'énergie, et limitait
// l'autoliquidação aux sous-traitances, avec une mention de facture fausse. Règles et textes : lib/droit-travaux-pt.ts.
describe('Léa en portugais : IVA des travaux et autoliquidação', () => {
  // Essai réel du 23/12/2026 : sans la règle, elle inventait un seuil de 5 000 € et supposait l'entreprise sans titre.
  const SEM_SUPOR_TITULO = 'Se a resposta depender deste título e não souberes se o profissional o tem, não suponhas: responde para os dois casos, com e sem título.'

  it('prompt de l’écran (/pt) : verbas 2.27, 2.23 et 2.42, fin de la 2.37, facture et déclaration périodique', async () => {
    const prompt = await promptEnvoye({ message: 'Que taxa de IVA aplico nesta obra?', locale: 'pt', financialContext: INDEPENDENTE_PT })

    expect(prompt).toContain(`**IVA nas obras:** ${IVA_OBRAS_PT}.`)
    expect(prompt).toContain('«Taxa reduzida ao abrigo da verba 2.27 da Lista I anexa ao CIVA»')
    expect(prompt).toContain('a verba 2.37 terminou a 30 de junho de 2025')
    expect(prompt).toContain(`**Autoliquidação IVA (art.º 2.º n.º 1 alínea j) CIVA):** ${AUTOLIQUIDACAO_IVA_PT}.`)
    expect(prompt).toContain(`- **Título de empreiteiro:** ${TITULO_EMPREITEIRO_PT}. ${SEM_SUPOR_TITULO}\n`)
    expect(prompt).toContain('o prestador indica só a base, no campo 8 do quadro 6; o cliente indica a base no campo 1 ou 3 e o imposto no campo 2 ou 4, deduz nos campos 20 a 24 se tiver direito e repete a base no campo 102 do quadro 6-A.')
    expect(prompt).toContain('na habitação com preço limitado (verba 2.42), nas condições do ponto 2️⃣; 23% nas outras, salvo outra verba da Lista I\n')
    expect(regrasFalsasEm(prompt)).toEqual([])
  })

  it.each([
    ['société', () => promptSocietePtEnFrancais('Sociedade por Quotas (Lda)')],
    ['indépendant', () => promptArtisanPtEnFrancais()],
  ])('appel de l’API avec le pays PT et la langue fr, %s : même règle', async (_cas, envoyer) => {
    const prompt = await envoyer()
    expect(prompt).toContain(IVA_OBRAS_PT)
    expect(prompt).toContain(AUTOLIQUIDACAO_IVA_PT)
    expect(prompt).toContain(`**Título de empreiteiro:** ${TITULO_EMPREITEIRO_PT}. ${SEM_SUPOR_TITULO}`)
    expect(regrasFalsasEm(prompt)).toEqual([])
  })

  // Essai réel du 25/12/2026 : ces règles étaient dans le prompt, loin de la question, et Léa ne les suivait pas (« aucun titre »
  // pour une peinture de 3 000 €, autoliquidação au choix). Le contenu du rappel est gardé dans tests/lib/droit-travaux-pt.test.ts.
  it('écran /pt : rappel des règles juste avant la question, sans toucher à la conversation', async () => {
    const messages = await messagesEnvoyes({
      message: 'Preciso de alvará para pintar uma sala?', locale: 'pt', financialContext: INDEPENDENTE_PT,
      conversationHistory: [{ role: 'user', content: 'Quanto IRS vou pagar?' }, { role: 'assistant', content: 'Depende.' }],
    })

    expect(messages.slice(1)).toEqual([
      { role: 'user', content: 'Quanto IRS vou pagar?' },
      { role: 'assistant', content: 'Depende.' },
      { role: 'user', content: `${LEMBRETE_OBRAS_PT}\n\nPreciso de alvará para pintar uma sala?` },
    ])
  })

  it('réponse de secours : une ligne par règle, restauration seule à 13 %, autoliquidação', async () => {
    const reponse = await reponseDeSecours('Que taxa de IVA aplico?')

    for (const regra of REGRAS_IVA_OBRAS_PT) expect(reponse).toContain(`\n- ${regra}\n`)
    expect(reponse).toContain('**13%** taxa intermédia (restauração)')
    expect(reponse).toContain(`**Autoliquidação IVA (art.º 2.º n.º 1 al. j) CIVA):** ${AUTOLIQUIDACAO_IVA_PT}.`)
    expect(regrasFalsasEm(reponse)).toEqual([])
  })
})

// Essais du 26/12/2026 : les réponses fausses sur la TVA des travaux venaient de Groq, une fois la minute du modèle principal
// entamée ; aucune de Gemma 4.
describe('Léa : IA de secours quand le quota du modèle principal est atteint', () => {
  /** Modèles essayés, dans l'ordre, chez Groq puis chez Workers AI, et texte rendu à l'écran. */
  async function modelesEssayes(locale: string) {
    const relais = installerWorkersAI(() => sortieWorkersAI('Réponse du relais.'))
    const appels = installerFetchIA(() => erreurFournisseur(429, 'rate_limit_exceeded'))
    const reponse = await comptableAi(requete({ message: 'IVA?', locale, financialContext: INDEPENDENTE_PT }))
    const { response } = (await reponse.json()) as { response: string }
    return { groq: versGroq(appels).map(a => a.corps.model), relais: relais.map(a => a.modele), response }
  }

  it('écran /pt : Workers AI répond aussitôt, jamais le petit modèle de Groq', async () => {
    const { groq, relais, response } = await modelesEssayes('pt')

    expect(groq).toEqual([GROQ_MODEL_PRIMARY])
    expect(relais).toEqual([WORKERS_AI_MODELES[0]])
    expect(response).toContain('Réponse du relais.')
  })

  // Mesuré en ligne le 26/12/2026 avec un délai de 55 s : Cloudflare coupe la requête entre 32 et 37 s (erreur 1102, page 503).
  it('écran /pt : Workers AI trop lent, texte de secours rendu avant la coupure de Cloudflare', async () => {
    vi.useFakeTimers()
    installerFetchIA(() => erreurFournisseur(429, 'rate_limit_exceeded'))
    const relais = installerWorkersAI(() => new Promise(() => {}))

    const attente = comptableAi(requete({ message: 'Despesas do mês por categoria', locale: 'pt', financialContext: INDEPENDENTE_PT }))
    await vi.waitFor(() => expect(relais).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(29_000)
    const corps = (await (await attente).json()) as { response: string; fallback?: boolean }

    expect(corps.fallback).toBe(true)
    // En portugais, et d'après la question seule : le rappel, lui, parle d'IVA.
    expect(corps.response).toContain('Léa — Contabilista IA BTP Portugal')
  })

  it('en français : le petit modèle de Groq reste essayé avant Workers AI', async () => {
    const { groq, relais } = await modelesEssayes('fr')

    expect(groq).toEqual([GROQ_MODEL_PRIMARY, GROQ_MODEL_FALLBACK])
    expect(relais).toEqual([WORKERS_AI_MODELES[0]])
  })
})

// Garde : le prompt des pros français ne bouge pas (ni l'année de sa législation, ni aucun texte portugais ajouté).
describe('Léa : la franchise de TVA suit les factures, pas le seul chiffre d’affaires', () => {
  // 10 000 € : sous le seuil des deux pays ; 60 000 € : au-dessus. L'écran joint `factureLaTva` (hooks/dashboard/useAgentComptable.ts).
  const question = (locale: 'fr' | 'pt', pays: 'FR' | 'PT', annualCAHT: number, factureLaTva?: boolean) => promptEnvoye({
    message: 'TVA ?', locale, financialContext: { country: pays, orgRole: 'artisan', annualCAHT, quarterData: [annualCAHT, 0, 0, 0], factureLaTva },
  })

  it('artisan français', async () => {
    expect(await question('fr', 'FR', 10_000)).toMatch(/Franchise TVA +: ✅ Sous le seuil franchise TVA/)
    expect(await question('fr', 'FR', 10_000, false)).toMatch(/Franchise TVA +: ✅ Sous le seuil franchise TVA/)
    expect(await question('fr', 'FR', 60_000, false)).toMatch(/Franchise TVA +: ⚠️ DÉPASSE/)
    for (const ca of [10_000, 60_000]) {
      expect(await question('fr', 'FR', ca, true)).toMatch(/Franchise TVA +: ❌ Non : ses factures sont déjà au régime réel de TVA\n/)
    }
  })

  it.each(['pt', 'fr'] as const)('artisan portugais, écran en %s', async (locale) => {
    expect(await question(locale, 'PT', 10_000, false)).toMatch(/Isenção IVA \(art\.53\.º(?: CIVA)?\) +: ✅ Abaixo do limite/)
    const prompt = await question(locale, 'PT', 10_000, true)
    expect(prompt).toMatch(/Isenção IVA \(art\.53\.º(?: CIVA)?\) +: ❌ Não: as faturas já estão no regime normal de IVA/)
    expect(prompt).not.toContain('✅ Abaixo do limite')
  })

  it('écran /pt : la declaração periódica est due dès qu’il facture l’IVA', async () => {
    expect(await question('pt', 'PT', 10_000, false)).not.toContain('Declaração IVA: até 20 maio')
    expect(await question('pt', 'PT', 10_000, true)).toContain('Declaração IVA: até 20 maio')
  })

  it('société portugaise en janvier, sans facture encore : jamais « abaixo do limite »', async () => {
    for (const locale of ['pt', 'fr'] as const) {
      const prompt = await promptEnvoye({ message: 'IVA?', locale, financialContext: { country: 'PT', orgRole: 'pro_societe', legalForm: 'Lda', annualCAHT: 0, factureLaTva: true } })
      expect(prompt).not.toContain('Abaixo do limite')
    }
  })

  it('réponses de secours', async () => {
    const reponse = (locale: 'fr' | 'pt', factureLaTva: boolean) =>
      reponseDeSecours(locale === 'pt' ? 'Que taxa de IVA?' : 'Quelle TVA ?', { orgRole: 'artisan', annualCAHT: 10_000, factureLaTva }, locale)
    expect(await reponse('fr', false)).toContain('TVA non applicable (art. 293B CGI)')
    const francaise = await reponse('fr', true)
    expect(francaise).toContain('Vos factures sont déjà au **régime réel de TVA**')
    expect(francaise).not.toContain('TVA non applicable')
    expect(await reponse('pt', false)).toContain('✅ Abaixo do limite')
    expect(await reponse('pt', true)).toContain('❌ Não: as faturas já estão no regime normal de IVA')
  })
})

describe('Léa : les recettes sont les factures, ou les interventions s’il n’y a aucune facture', () => {
  const vente = { status: 'completed', booking_date: '2026-11-02', clientName: 'Marie Essai', serviceName: 'Facture FACT-2026-004 · Salle de bain', price_ht: 1000, price_ttc: 1200 }

  it.each([
    ['fr', 'FR', "TOUTES LES RECETTES : factures émises, ou interventions terminées s'il n'y a aucune facture", '(Aucune recette enregistrée)'],
    ['fr', 'PT', 'TODAS AS RECEITAS: faturas emitidas, ou intervenções concluídas se não houver nenhuma fatura', '(Nenhuma receita registada)'],
    ['pt', 'PT', 'TODAS AS RECEITAS: faturas emitidas, ou intervenções concluídas se não houver nenhuma fatura', '(Nenhuma receita registada)'],
  ] as const)('écran en %s, pays %s', async (locale, country, titre, vide) => {
    const lu = (allBookings: unknown[]) => promptEnvoye({ message: 'CA ?', locale, financialContext: { country, orgRole: 'artisan', annualCAHT: 1000, annualCA: 1200, allBookings } })
    const avec = await lu([vente])
    expect(avec).toContain(titre)
    expect(avec).toMatch(/2026-11-02 \| Facture FACT-2026-004 · Salle de bain \| Client[e]?: Marie Essai \| .*1 ?000,00 € .*200,00 € .*1 ?200,00 €/)
    expect(avec).not.toContain(vide)
    expect(await lu([])).toContain(vide)
  })
})

describe('Léa en français : prompt inchangé', () => {
  const ABSENTS_FR = ['legislação portuguesa', 'REFERENCIAL', 'IAS 20', 'Mínimo de existência', 'Retenção na fonte', 'pagamento especial por conta', 'CRCSPSS', '25,2%', '21,4%', 'verba 2.', 'IMPIC']

  for (const [cas, financialContext] of [
    ['artisan', { orgRole: 'artisan', annualCAHT: 30_000, totalExpenses: 5_000 }],
    ['société', { orgRole: 'pro_societe', legalForm: 'SARL', annualCAHT: 200_000, totalExpenses: 80_000 }],
    // EIRL française : aucun taux portugais (la détection de l'ENI et de l'EIRL ne joue que pour un pro portugais).
    ['société EIRL', { orgRole: 'pro_societe', legalForm: 'EIRL', annualCAHT: 200_000, totalExpenses: 80_000 }],
    ['artisan EIRL', { orgRole: 'artisan', legalForm: 'Entreprise individuelle à responsabilité limitée (EIRL)', annualCAHT: 30_000, totalExpenses: 5_000 }],
  ] as const) {
    it(`${cas} : « législation française 2026 », y compris l’année suivante, aucun texte portugais`, async () => {
      for (const date of ['2026-11-17T12:00:00Z', '2027-03-02T12:00:00Z']) {
        vi.setSystemTime(new Date(date))
        const prompt = await promptEnvoye({ message: 'Bonjour', locale: 'fr', financialContext })
        expect(prompt).toContain('conforme à la **législation française 2026**')
        expect(prompt).toContain('Reste **à jour avec la législation française 2026**')
        for (const absent of ABSENTS_FR) expect(prompt).not.toContain(absent)
      }
    })
  }
})
