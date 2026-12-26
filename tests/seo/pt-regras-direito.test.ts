// tests/seo/pt-regras-direito.test.ts
//
// Règles de droit des pages portugaises : titres de l'entrepreneur (alvará, certificado) et TVA à 6 % des travaux dans un
// logement. Quatre articles du blog publiaient des règles fausses : organisme inexistant (« IQC »), classes d'alvará
// décrites comme des types de travaux, assurance au « mínimo legal » inventé, verba 2.24 au lieu de 2.27, logement de « mais
// de 2 anos », seule la part des matériaux au-delà de 20 % à 23 % (écrit d'abord ici, TDD). Une règle s'y publie avec son
// texte, ou ne s'y publie pas (règle 0.2 du plan SEO PT : aucune donnée inventée).
//
// Textes officiels, lus le 23/12/2026 :
// - Lei n.º 41/2015, de 3 de junho, version consolidée du Diário da República, « em vigor » à cette date (dernière
//   modification : Lei n.º 25/2018), https://diariodarepublica.pt/dr/legislacao-consolidada/lei/2015-105270390 : titres des
//   travaux privés (art. 23.º a 25.º, et 6.º n.º 3 et 7.º n.º 3 pour ceux des travaux publics), durée indéterminée, assurance
//   accidents du travail, numéro du titre sur les contrats et la publicité (17.º), entreprises d'un autre État de l'EEE
//   (27.º et 28.º), vérification par le maître d'ouvrage, qui en garde la preuve (29.º), coimas (37.º) ;
// - Portaria n.º 212/2022, de 23 de agosto : plafonds des neuf classes ;
// - IMPIC (https://www.impic.pt) : certificado jusqu'à 40 000 €, « IVA não incluído », soit 20 % du plafond de la classe 1 ;
//   listes publiques du menu « Consultar Empresas Licenciadas » ;
// - Código do IVA, Lista I, verba 2.27 (Portal das Finanças), et Ofício-Circulado n.º 30135, de 26/09/2012, que
//   l'administration applique toujours (informations vinculativas 27048 du 28/11/2024, travaux à prix convenu d'avance,
//   28005 du 30/05/2025, logements vides, et 29260 du 29/01/2026) ; fenêtres : information vinculativa 15421 du 02/09/2019.
//   Autres travaux à 6 % : verbas 2.23 (réhabilitation en ARU) et 2.42 (Decreto-Lei n.º 97/2026, de 20 de maio) ;
// - Estatuto dos Benefícios Fiscais, art. 45.º : exonération d'IMI des immeubles réhabilités, sous conditions.

import { readdirSync, readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { GET } from '@/app/llms-full.txt/route'
import { BLOG_ARTICLES, SERVICES, type BlogArticle } from '@/lib/data/seo-pages-data'
import { DATA_FONTES_BLOG, DATA_REGRAS_DIREITO } from '@/lib/seo/pt-datas'
import { sitemapsPt } from '@/lib/sitemap-pt-pages'

const BASE = 'https://vitfix.io'

const ARTIGO_ALVARA = 'empreiteiro-certificado-portugal-alvara-verificar'
const ARTIGO_IVA = 'iva-6-obras-remodelacao-portugal'
/** Articles qui disent la règle de la TVA à 6 %. */
const ARTIGOS_IVA = [ARTIGO_IVA, 'quanto-custa-remodelar-casa-portugal', 'trocar-caixilharia-preco-portugal']
/** Articles corrigés : les quatre signalés, et deux qui décrivaient mal le titre à demander à l'entrepreneur. */
const ARTIGOS_ALTERADOS = ['canalizador-24-horas-quando-chamar', 'como-escolher-empreiteiro-confianca', ARTIGO_ALVARA, ...ARTIGOS_IVA].sort((a, b) => a.localeCompare(b))
/** Pages hors blog qui annoncent la TVA à 6 % et l’exonération d’IMI. */
const PAGINAS_BENEFICIOS = ['/pt/especialidades/', '/pt/simulador-orcamento/']

/** Code des pages /pt : routes, composants qu’elles affichent, données et traductions. */
const DOSSIERS = ['app/pt', 'components/common', 'components/legal', 'components/seo', 'lib/data', 'lib/seo', 'locales']

/** Règles fausses retirées : aucune ne revient dans ces dossiers ni dans /llms-full.txt. */
const REGRAS_FALSAS: ReadonlyArray<[string, RegExp]> = [
  ['organisme inexistant, remplacé ou qui ne délivre pas de titre', /\bIQC\b|\bInCI\b|Qualidade na Construção|iqc\.pt|AICCOPN[^.\n]*(?:[Aa]lvar|[Cc]ertif)/],
  ['décrets étrangers à l’alvará', /80\/2006|258\/92/],
  ['titre d’avant 2015', /título de registo/i],
  ['obligation « sem exceções »', /alvará, sem exceções/i],
  ['alvará périmé, alors qu’il vaut sans limite de durée', /(?:alvará|certificado (?:do IMPIC|de empreiteiro))[^.\n]*(?:caducad|válido por \d|renovad[oa] (?:a cada|de) \d)|VÁLIDO\/CADUCADO/i],
  ['inscription aux Finanças donnée pour un titre', /alvará ou est(?:á|ar|eja|iver) inscrito na atividade/i],
  ['coimas inventées', /€1\.000 a €10\.000/],
  ['classe décrite comme un type de travaux', /Classe [1-9]: (?!até \d|acima de \d)|classe contra tipo de trabalho|\(Classe \d\), o trabalho é ilegal/i],
  ['alvará confirmé par la câmara municipal en quelques minutes', /alvará válido em \d+ minutos/i],
  ['minimum légal d’assurance inventé', /mínimo legal[^.;\n]*(?:€ ?\d|\d ?(?:€|euros))/i],
  ['sans alvará, pas d’assurance', /não tem cobertura de seguro/],
  ['mauvaise verba du Código do IVA', /verba 2\.24/],
  ['âge minimal du logement', /(?:habitaç|imóve|casa|prédio|edifício)[^.\n]*(?:mais de|pelo menos|no mínimo) (?:2|dois) anos/i],
  ['résidence de son propriétaire exigée', /deve ser para habitação própria/i],
  ['seule la part excédentaire à 23 %', /(?:a parte (?:acima|excedente|que (?:excede|ultrapassa))|o valor que excede|o excedente|os restantes [\d ]+€)[^.\n]*(?:23%|pagam)/i],
  ['facture séparée dite contournement', /para evitar a regra dos 20%/],
]

const artigo = (slug: string): BlogArticle => {
  const a = BLOG_ARTICLES.find((x) => x.slug === slug)
  if (!a) throw new Error(`article absent : ${slug}`)
  return a
}
const textoDe = (a: BlogArticle): string => [a.title, a.metaTitle, a.metaDesc, a.intro, ...a.sections.flatMap((s) => [s.heading, s.content]), a.ctaText].join('\n')
const seccao = (slug: string, heading: string): string => {
  const s = artigo(slug).sections.find((x) => x.heading === heading)
  if (!s) throw new Error(`section absente : ${slug}, ${heading}`)
  return s.content
}
const frasesDe = (texto: string): string[] => texto.split(/(?<=[.;!?])\s+/)

describe('règles fausses retirées', () => {
  it('aucune dans le code des pages /pt ni dans /llms-full.txt', async () => {
    const fichiers = DOSSIERS.flatMap((d) => readdirSync(d, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(?:tsx?|json)$/.test(f)).map((f) => `${d}/${f}`))
    const textos = [...fichiers.map((f) => [f, readFileSync(f, 'utf8')]), ['/llms-full.txt', await (await GET()).text()]]
    expect(textos.flatMap(([origem, texto]) => REGRAS_FALSAS.filter(([, regra]) => regra.test(texto)).map(([nome]) => `${origem} : ${nome}`))).toEqual([])
  })

  it('articles sur la TVA : « habitação própria » n’apparaît que pour dire que la loi ne l’exige pas', () => {
    const frases = ARTIGOS_IVA.flatMap((slug) => frasesDe(textoDe(artigo(slug)))).filter((f) => /habitação própria/i.test(f))
    expect(frases.length).toBeGreaterThan(0)
    for (const f of frases) expect(f).toMatch(/a lei não exige/)
  })
})

describe('alvará et certificado (Lei n.º 41/2015)', () => {
  const texto = textoDe(artigo(ARTIGO_ALVARA))

  it('organisme, titres, durée et coimas, avec les articles de la loi', () => {
    const definicao = seccao(ARTIGO_ALVARA, 'O Que é um Alvará de Construção Civil em Portugal?')
    expect(definicao).toContain('IMPIC (Instituto dos Mercados Públicos, do Imobiliário e da Construção)')
    expect(definicao).toContain('Lei n.º 41/2015, de 3 de junho')
    expect(definicao).toMatch(/certificado de empreiteiro de obras particulares, que chega para obras até 40 000€ sem IVA, ou o alvará/)
    expect(definicao).toContain('por tempo indeterminado')
    expect(definicao).toContain('coima de 2 000€ a 8 350,40€ para uma pessoa singular e de 7 500€ a 100 000€ para uma pessoa coletiva (artigo 37.º)')
    expect(definicao).toMatch(/Espaço Económico Europeu.*registo no IMPIC \(artigo 27\.º\).*livre prestação de serviços \(artigo 28\.º\)/)
  })

  it('classes : les neuf plafonds de la Portaria n.º 212/2022, dans l’ordre', () => {
    const classes = seccao(ARTIGO_ALVARA, 'As 9 Classes de Alvará em Portugal')
    expect(classes).toContain('Portaria n.º 212/2022, de 23 de agosto')
    expect([...classes.matchAll(/Classe (\d): (até|acima de) ([\d ]+)€/g)].map(([, classe, sentido, valor]) => `${classe} ${sentido} ${valor}`)).toEqual([
      '1 até 200 000', '2 até 400 000', '3 até 800 000', '4 até 1 600 000', '5 até 3 200 000', '6 até 6 400 000',
      '7 até 12 500 000', '8 até 19 000 000', '9 acima de 19 000 000',
    ])
  })

  it('vérification sur le site de l’IMPIC par le client, qui en garde la preuve ; assurance exigée et assurance à demander', () => {
    const verificar = seccao(ARTIGO_ALVARA, 'Como Verificar se um Empreiteiro Tem Alvará Válido')
    expect(verificar).toContain('www.impic.pt')
    expect(verificar).toContain('"Consultar Empresas Licenciadas"')
    expect(verificar).toMatch(/cabe-te a ti, dono da obra, .* guardar o comprovativo dessa consulta \(artigo 29\.º\)/)
    // Vitfix vérifie l’alvará pour le client (confirmé par le propriétaire le 23/12/2026) : la promesse ne porte que sur le titre.
    expect(artigo(ARTIGO_ALVARA).ctaText).toMatch(/confirma o alvará ou o certificado no site do IMPIC\. A Vitfix\.io já faz isto por ti\.$/)
    expect(texto).toMatch(/Seguro de acidentes de trabalho: é obrigatório para ter alvará ou certificado \(Lei n\.º 41\/2015, artigos 24\.º e 25\.º\)/)
    expect(texto).toMatch(/Seguro de Responsabilidade Civil: não faz parte dessas condições/)
  })

  it.each(['canalizador-24-horas-quando-chamar', 'como-escolher-empreiteiro-confianca', 'quanto-custa-remodelar-casa-portugal'])('%s : le titre à demander est l’alvará ou le certificado de l’IMPIC', (slug) => {
    expect(textoDe(artigo(slug))).toContain('alvará ou certificado do IMPIC')
  })

  it('titre obligatoire pour qui est établi au Portugal (23.º) : une entreprise de l’EEE peut y travailler occasionnellement sans lui (28.º)', () => {
    expect(seccao('como-escolher-empreiteiro-confianca', 'Critérios essenciais de seleção')).toContain('é obrigatório para quem está estabelecido em Portugal e executa obras para clientes')
  })

  it('description de 120 à 155 caractères, qui nomme l’IMPIC', () => {
    const { metaDesc } = artigo(ARTIGO_ALVARA)
    expect(metaDesc).toContain('IMPIC')
    expect(metaDesc.length).toBeGreaterThanOrEqual(120)
    expect(metaDesc.length).toBeLessThanOrEqual(155)
  })
})

describe('TVA à 6 % (verba 2.27 da Lista I anexa ao Código do IVA)', () => {
  it.each(ARTIGOS_IVA)('%s : la verba citée ; au-delà de 20 % des travaux, tous les matériaux à 23 %', (slug) => {
    const texto = textoDe(artigo(slug))
    expect(texto).toContain('verba 2.27 da Lista I anexa ao Código do IVA')
    expect(texto).toContain('20% do valor total da obra')
    expect(texto).toMatch(/todos os materiais pagam 23%/)
  })

  it('article sur la TVA : exceptions de la verba, usage du logement, prix convenu d’avance, textes de l’administration', () => {
    const lei = seccao(ARTIGO_IVA, 'O que diz a lei sobre o IVA reduzido')
    for (const excecao of ['limpeza', 'espaços verdes', 'piscinas', 'saunas', 'campos de ténis', 'golfe ou minigolfe']) expect(lei, excecao).toContain(excecao)
    const condicoes = seccao(ARTIGO_IVA, 'Condições para beneficiar do IVA de 6%')
    expect(condicoes).toContain('tem de ser usado como habitação quando as obras começam e tem de continuar a sê-lo depois')
    expect(condicoes).toContain('as casas devolutas (vazias) antes ou depois das obras, incluindo as compradas vazias para remodelar')
    expect(condicoes).toContain('Tem de ser uma empreitada, ou seja, uma obra com um preço total combinado à partida')
    expect(condicoes).toContain('Ofício-Circulado n.º 30135, de 26 de setembro de 2012')
  })

  it('travaux hors de la verba 2.27, et les deux autres verbas, sans les confondre', () => {
    const obras = seccao(ARTIGO_IVA, 'Que obras têm direito ao IVA de 6%')
    expect(obras).toMatch(/Ficam também fora da verba 2\.27 as ampliações[^.]*, a reconstrução, a construção nova/)
    expect(obras).toContain('A 2.23 abrange a reabilitação de edifícios em área de reabilitação urbana (ARU)')
    expect(obras).toMatch(/A 2\.42, criada pelo Decreto-Lei n\.º 97\/2026, de 20 de maio, abrange a construção ou a reabilitação de habitação para venda ou arrendamento/)
    expect(obras).not.toMatch(/Não (?:qualificam|têm direito)/)
  })

  it('exemple chiffré : 3 000 € de matériaux sur 10 000 € à 23 %, 7 000 € de main-d’œuvre à 6 %, si la facture les sépare', () => {
    const materiais = seccao(ARTIGO_IVA, 'Materiais: a regra dos 20%')
    expect(materiais).toContain('os 3 000€ de materiais pagam 23% e só os 7 000€ de mão de obra pagam 6%, desde que a fatura separe os dois valores')
    expect(materiais).toContain('se só indicar o preço global, toda a obra paga 23%')
  })

  it('le prix global à éviter est celui de la facture, pas le prix convenu d’avance, que l’empreitada exige', () => {
    expect(seccao(ARTIGO_IVA, 'Erros comuns e como evitá-los')).toContain('aceitar uma fatura só com o preço global quando os materiais passam de 20%')
  })

  it('chauffage et climatisation : jamais parmi les travaux à 6 %', () => {
    const frases = frasesDe(textoDe(artigo(ARTIGO_IVA))).filter((f) => /aquecimento|ar condicionado/i.test(f))
    expect(frases.length).toBeGreaterThan(0)
    for (const f of frases) expect(f).toMatch(/fica fora da verba 2\.27/)
  })

  it.each([
    ['descriptions des services', SERVICES.flatMap((s) => [s.metaDesc, s.urgency?.metaDesc ?? ''])],
    ...PAGINAS_BENEFICIOS.map((p): [string, string[]] => [p, [...readFileSync(`app${p}page.tsx`, 'utf8').matchAll(/'([^'\n]*)'/g)].map(([, t]) => t)]),
  ])('%s : taux réduit de TVA et exonération d’IMI jamais promis sans condition', (_, textos) => {
    const frases = textos.flatMap(frasesDe)
    const iva = frases.filter((f) => /\b6 ?%/.test(f))
    expect(iva.length).toBeGreaterThan(0)
    for (const f of iva) expect(f).toMatch(/em certas obras|em certos casos|só nas condições do Código do IVA/)
    for (const f of frases.filter((x) => /isenção (?:de )?IMI/i.test(x))) expect(f).toMatch(/em certos casos/)
  })
})

describe('lastmod', () => {
  it('DATA_REGRAS_DIREITO sur les six articles corrigés et les deux pages qui annoncent les avantages fiscaux, et sur eux seuls ; l’index du blog garde sa date (titres et introductions inchangés)', () => {
    const { blog, ...outros } = sitemapsPt(BASE)
    const datadas = (urls: Array<{ url: string; lastModified?: Date | string }>) => urls.filter((u) => u.lastModified === DATA_REGRAS_DIREITO).map((u) => u.url.replace(BASE, '')).sort((a, b) => a.localeCompare(b))
    expect(datadas(blog)).toEqual(ARTIGOS_ALTERADOS.map((slug) => `/pt/blog/${slug}/`))
    expect(datadas(Object.values(outros).flat())).toEqual(PAGINAS_BENEFICIOS)
    expect(BLOG_ARTICLES.filter((a) => a.dateModified === DATA_REGRAS_DIREITO).map((a) => a.slug).sort((a, b) => a.localeCompare(b))).toEqual(ARTIGOS_ALTERADOS)
    expect(blog.find((u) => u.url === `${BASE}/pt/blog/`)?.lastModified).toBe(DATA_FONTES_BLOG)
    expect(DATA_REGRAS_DIREITO >= DATA_FONTES_BLOG).toBe(true)
  })
})
