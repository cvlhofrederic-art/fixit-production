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
//
// Autres énoncés faux, douteux ou contradictoires des mêmes pages (relevés le 26/12/2026) ; textes lus ce jour-là, versions
// consolidées de https://www.pgdlisboa.pt :
// - Código Civil, art. 1225.º : travaux de construction, de modification ou de réparation d'un bâtiment, cinq ans à compter
//   de la livraison pour les défauts, un an pour les dénoncer, un an de plus pour agir ; l'année de la dénonciation court de
//   la découverte, toujours dans les cinq ans (STJ, 16/11/2023, proc. 10835/19.5T8LRS.L1.S1) ; art. 1218.º, 1219.º et 1224.º
//   n.º 1 : défauts visibles perdus pour qui accepte l'ouvrage sans réserve, un an pour agir après une acceptation avec
//   réserve ; art. 1221.º et 1222.º : réparation, puis baisse du prix ou résolution, dans cet ordre ; art. 493.º : dommages
//   causés par une chose, sauf absence de faute ;
// - Decreto-Lei n.º 84/2021, de 18 de outubro (client consommateur) : trois ans pour un bien neuf fourni avec les travaux
//   (3.º n.º 1 b) et 12.º) ; maison construite pour un particulier (Relação de Coimbra, 09/07/2026, proc.
//   238/24.5T8TND-C1) : dix ans pour les éléments structurels (23.º), choix entre les droits (24.º), trois ans pour agir
//   (25.º). Son application à une simple rénovation est discutée : les textes s'en tiennent alors au Código Civil ;
// - résolution du contrat, ou réparation confiée à un tiers aux frais de l'entrepreneur : après un dernier délai raisonnable
//   qui avertit que l'obligation sera tenue pour non exécutée (Código Civil, art. 808.º n.º 1 ; même arrêt du 16/11/2023),
//   sauf refus ou réparation ratée et, pour faire réparer seulement, urgence manifeste (même arrêt ; STJ, 14/01/2025, proc.
//   1553/20.2T8PVZ.P1.S1). Aucun texte n'impose l'écrit ni ce délai avant une baisse du prix : conseils de prudence. Aucun
//   des deux arrêts n'applique le régime de la consommation ;
// - Lei n.º 24/96, de 31 de julho, art. 8.º n.º 1 c) et d) : prix total, taxes comprises, ou son mode de calcul, dits avant
//   le contrat ; aucun devis détaillé imposé ;
// - Constituição, art. 34.º n.º 2 : entrer dans un logement contre la volonté de l'occupant, sur ordre du juge seulement ;
// - Ofício-Circulado n.º 30111, de 28/05/2009, repris par l'information vinculativa 27370 du 31/01/2025 : une copropriété
//   d'habitation n'est pas assujettie à la TVA et n'en déduit pas, sauf activité économique (antenne, publicité) ;
// - « A Electricidade em Casa » (Instituto do Consumidor et Instituto Electrotécnico Português, 2002) : toute réparation de
//   l'installation électrique revient à un électricien ;
// - plafond qui goutte : « Desligue a água, gás e electricidade » (dépliant « Inundações, Autoprotecção », Autoridade Nacional
//   de Protecção Civil) ; couper au tableau seulement si c'est sans risque, électricien s'il y a de l'eau dedans (Electrical
//   Safety First) ; ne pas toucher les appareils mouillés (Notting Hill Genesis). Choix de prudence, pas règles lues :
//   l'électricité avant l'eau, et sortir sous un plafond gonflé, comme le dit la page pladur, là où Notting Hill Genesis et
//   Swindon Borough Council le font percer au-dessus d'un seau ;
// - tableau électrique : ne pas y toucher s'il est mouillé, abîmé ou surchauffé (Electrical Safety First), ni les pieds dans
//   l'eau (FEMA). Choix de prudence : aucune consigne officielle portugaise trouvée, et l'IET et Legrand font au contraire
//   couper un tableau qui sent le brûlé ;
// - Lei n.º 15/2015, de 16 de fevereiro, art. 2.º n.º 1 et 5, et 4.º n.º 1 : une installation de gaz se répare par une
//   « entidade instaladora de gás » autorisée par la DGEG. Gestes devant une odeur de gaz : distributeurs Floene et Portgás,
//   dépliant de l'ERSE sur le gaz en bouteille ;
// - Lei n.º 41/2015, art. 26.º : contrat écrit au-dessus de 10 % du plafond de la classe 1 (200 000 €, Portaria n.º 212/2022),
//   avec l'alvará ou le certificado de l'entreprise (n.º 1 b). La loi ne dit pas si ces 20 000 € s'entendent hors TVA : la
//   page non plus ;
// - avis : ce que fait app/api/reviews/route.ts (client connecté qui a réservé, une fois, intervention terminée). Aucun
//   paiement n'y est contrôlé ; l'invitation n'est ni affirmée ni niée (propriétaire interrogé le 26/12/2026, sans oui ni non).

import { readdirSync, readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { GET } from '@/app/llms-full.txt/route'
import CondominioPage from '@/app/pt/condominio/page'
import EspecialidadesPage from '@/app/pt/especialidades/page'
import ProfissionaisVerificadosPage from '@/app/pt/profissionais-verificados/page'
import { BLOG_ARTICLES, CITIES, SERVICES, type BlogArticle } from '@/lib/data/seo-pages-data'
import { DATA_ENUNCIADOS_CORRIGIDOS, DATA_FONTES_BLOG, DATA_REGRAS_DIREITO } from '@/lib/seo/pt-datas'
import { DISTRITOS_GRELHA } from '@/lib/seo/pt-meta'
import { comFactosCidades, sitemapsPt } from '@/lib/sitemap-pt-pages'
import { renderPage } from '../helpers/grelha-cidade-pt'

const BASE = 'https://vitfix.io'

const ARTIGO_ALVARA = 'empreiteiro-certificado-portugal-alvara-verificar'
const ARTIGO_IVA = 'iva-6-obras-remodelacao-portugal'
/** Articles qui disent la règle de la TVA à 6 %. */
const ARTIGOS_IVA = [ARTIGO_IVA, 'quanto-custa-remodelar-casa-portugal', 'trocar-caixilharia-preco-portugal']
const ARTIGO_CANALIZADOR = 'canalizador-24-horas-quando-chamar'
const ARTIGO_EMPREITEIRO = 'como-escolher-empreiteiro-confianca'
const ARTIGO_DISJUNTOR = 'disjuntor-dispara-causas'
const ARTIGO_TETO = 'teto-a-pingar-o-que-fazer'
/** Pages hors blog qui annoncent la TVA à 6 % et l’exonération d’IMI. */
const PAGINAS_BENEFICIOS = ['/pt/especialidades/', '/pt/simulador-orcamento/']
/**
 * Articles et pages datés par chaque lot. Le premier avait aussi corrigé les articles du plombier et de l’entrepreneur (titre
 * à demander) et /pt/especialidades/ (TVA à 6 %), changés de nouveau par le second.
 */
const ALTERADOS: ReadonlyArray<[string, string, string[], string[]]> = [
  ['DATA_REGRAS_DIREITO', DATA_REGRAS_DIREITO, [ARTIGO_ALVARA, ...ARTIGOS_IVA], ['/pt/simulador-orcamento/']],
  ['DATA_ENUNCIADOS_CORRIGIDOS', DATA_ENUNCIADOS_CORRIGIDOS, [ARTIGO_CANALIZADOR, ARTIGO_EMPREITEIRO, ARTIGO_DISJUNTOR, ARTIGO_TETO], ['/pt/avaliacoes/', '/pt/condominio/', '/pt/especialidades/', '/pt/profissionais-verificados/', '/pt/sobre/']],
]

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
  ['garantie légale de deux ans, ou de cinq ans pour la seule structure', /(?:garantia legal|mínimo legal)(?:[^.\n]|\.º)*\b(?:2|dois) anos|(?:5|cinco) anos para defeitos estruturais/i],
  ['sans facture, pas de garantie légale', /não terá garantia legal/i],
  ['tiers remboursé sans dernier délai laissé à l’entrepreneur', /pode contratar outro profissional e exigir o reembolso/i],
  ['devis détaillé imposé par la loi', /é obrigado a apresentar orçamento/i],
  ['copropriété qui ouvrirait l’appartement d’un voisin', /condomínio pode autorizar[^.\n]*(?:acesso|entrada)[^.\n]*(?:apartamento|fração)/i],
  ['prises à ouvrir soi-même', /desapert\w+ as tomadas/i],
  ['fuite de gaz à réparer par un plombier', /gás[^.\n]*canalizador[^.\n]*reparar/i],
  ['avis soumis à un paiement, que rien ne contrôle', /reserva paga\b/i],
  ['clients invités à laisser un avis, ou avis sur invitation refusés', /convidamos o cliente|invitons le client|avaliações[^.\n]*convidadas/i],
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

  it.each([ARTIGO_CANALIZADOR, ARTIGO_EMPREITEIRO, 'quanto-custa-remodelar-casa-portugal'])('%s : le titre à demander est l’alvará ou le certificado de l’IMPIC', (slug) => {
    expect(textoDe(artigo(slug))).toContain('alvará ou certificado do IMPIC')
  })

  it('titre obligatoire pour qui est établi au Portugal (23.º) : une entreprise de l’EEE peut y travailler occasionnellement sans lui (28.º)', () => {
    expect(seccao(ARTIGO_EMPREITEIRO, 'Critérios essenciais de seleção')).toContain('é obrigatório para quem está estabelecido em Portugal e executa obras para clientes')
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

describe('garantie légale des travaux et droits du client', () => {
  it('plombier : cinq ans pour les travaux sur le bâtiment, trois ans au moins pour l’équipement neuf ; défaut à signaler vite ; prix dit avant l’accord', () => {
    const direitos = seccao(ARTIGO_CANALIZADOR, 'Direitos do consumidor')
    expect(direitos).toMatch(/Antes de fechar o contrato, .* o preço total com IVA ou, se ainda não o puder calcular, como o vai calcular \(Lei n\.º 24\/96, artigo 8\.º\)/)
    expect(direitos).toContain('5 anos a contar da entrega para os defeitos das obras de construção, modificação ou reparação do edifício (artigo 1225.º do Código Civil)')
    expect(direitos).toMatch(/pelo menos 3 anos para os equipamentos novos .*\(Decreto-Lei n\.º 84\/2021, artigo 12\.º\)/)
    expect(direitos).toContain('Comunique o defeito por escrito logo que o descubra: se esperar, pode perder esse direito.')
  })

  it('entrepreneur : cinq ans, pas seulement sur la structure ; trois ans au moins pour l’équipement neuf ; maison construite mieux protégée', () => {
    const garantias = seccao(ARTIGO_EMPREITEIRO, 'Garantias e direitos do consumidor')
    expect(garantias).toContain('5 anos a contar da entrega e não cobre só a estrutura (artigo 1225.º do Código Civil)')
    expect(garantias).toMatch(/equipamentos novos .* pelo menos 3 anos \(Decreto-Lei n\.º 84\/2021, artigo 12\.º\)/)
    expect(garantias).toContain('Se mandar construir a casa a um profissional, a proteção é maior (Decreto-Lei n.º 84/2021, artigos 23.º a 25.º): 10 anos nos elementos estruturais, direito a escolher, em regra, entre a reparação, a redução do preço e a resolução do contrato, e 3 anos para agir depois de comunicar o defeito')
    expect(seccao(ARTIGO_EMPREITEIRO, 'O contrato de empreitada')).toContain('5 anos para os defeitos da obra e de pelo menos 3 anos para os equipamentos novos')
  })

  it('entrepreneur : contrat écrit conseillé au-dessus de 5 000 €, obligatoire au-dessus de 10 % du plafond de la classe 1 ; il porte le titre de l’entreprise', () => {
    const contrato = seccao(ARTIGO_EMPREITEIRO, 'O contrato de empreitada')
    expect(contrato).toContain('(nome, NIF, morada), o número do alvará ou certificado do empreiteiro, a descrição detalhada dos trabalhos')
    expect(contrato).toMatch(/^Para obras acima de 5 000€, um contrato escrito é altamente recomendado; acima de 20 000€, é obrigatório \(Lei n\.º 41\/2015, artigo 26\.º\)\./)
  })

  it('entrepreneur : défauts visibles signalés avant d’accepter ; les autres dans l’année et dans les cinq ans ; pour tous, un an pour agir', () => {
    const garantias = seccao(ARTIGO_EMPREITEIRO, 'Garantias e direitos do consumidor')
    expect(garantias).toContain('Antes de aceitar a obra, verifique-a e comunique por escrito os defeitos visíveis: quem a aceita sem reserva pode perder a garantia quanto a eles (artigo 1219.º do Código Civil)')
    expect(garantias).toContain('tem 1 ano após a descoberta para o fazer, sempre dentro dos 5 anos. Em ambos os casos, tem 1 ano a contar da comunicação para agir em tribunal.')
  })

  it('entrepreneur : réparer, puis baisser le prix ou résoudre ; avant cela, ou avant de payer un autre professionnel, un dernier délai écrit, avec avertissement', () => {
    const garantias = seccao(ARTIGO_EMPREITEIRO, 'Garantias e direitos do consumidor')
    expect(garantias).toContain('obrigado a reparar os defeitos gratuitamente; se não o fizer, o cliente pode exigir a redução do preço ou, se a obra ficar inadequada ao fim a que se destina, a resolução do contrato')
    expect(garantias).toContain('Antes de exigir a redução do preço, de resolver o contrato ou de contratar outro profissional e pedir o reembolso, dê ao empreiteiro, por escrito, um último prazo razoável e avise-o de que, passado esse prazo, considera a obrigação definitivamente não cumprida')
    expect(garantias).toContain('salvo se o empreiteiro recusar claramente a reparação ou se esta falhar. Em caso de urgência manifesta, para evitar um dano maior, também pode mandar reparar sem dar esse prazo.')
  })
})

describe('sécurité, appartement du voisin, TVA d’une copropriété, zone servie, avis', () => {
  it('odeur de gaz : ni interrupteur ni flamme, aérer, fermer le gaz, sortir, appeler du dehors ; la réparation n’est pas pour un plombier ; eau sur l’installation électrique : couper seulement si le tableau est sec et atteint à pied sec', () => {
    const urgencias = seccao(ARTIGO_CANALIZADOR, 'Situações de urgência real: chame imediatamente')
    expect(urgencias).toContain('Se sentir cheiro a gás, não acione interruptores nem aparelhos elétricos, não acenda chamas, abra portas e janelas, feche a torneira do gás, saia de casa e ligue de fora para o 112 e para a empresa de gás; a reparação cabe a uma entidade instaladora de gás autorizada pela DGEG (Lei n.º 15/2015, artigos 2.º e 4.º).')
    expect(urgencias).toContain('deve desligar a eletricidade (só se o quadro estiver seco e se conseguir lá chegar sem pisar água) e chamar canalizador e eletricista')
  })

  it('disjoncteur : regarder sans rien ouvrir avant de réenclencher ; fumée ou étincelles, sortir d’abord ; s’il saute sans appareil, le laisser coupé, ne pas ouvrir les prises, appeler un électricien', () => {
    const diagnostico = seccao(ARTIGO_DISJUNTOR, 'Como testar e diagnosticar')
    expect(diagnostico).toMatch(/Antes de o religar, verifique, sem abrir nada, as tomadas, os interruptores e o quadro\. Se houver fumo ou faíscas, não toque em nada, saia de casa e ligue 112\. Se houver cheiro a queimado, marcas escuras ou humidade, não religue nada, desligue o disjuntor geral \(só se o quadro estiver seco e sem sinais de queimado\) e chame um eletricista\..*Religue o disjuntor\./)
    expect(seccao(ARTIGO_DISJUNTOR, 'Curto-circuito: disparo imediato')).toContain('religue o disjuntor, mas só se não houver fumo, faíscas, cheiro a queimado, marcas escuras nem humidade (veja "Como testar e diagnosticar").')
    expect(diagnostico).toContain('não abra as tomadas: deixe o disjuntor desligado e chame um eletricista, porque o defeito pode estar na cablagem, numa tomada ou no próprio disjuntor')
    expect(diagnostico).toContain('tem uma fuga de corrente à terra: deixe-o desligado e chame um eletricista')
  })

  it('plafond qui goutte : l’électricité avant tout autre geste, seulement si le tableau est sec ; sortir si le plafond gonfle ; ensuite le seau, les meubles, et la bulle de peinture, hors pladur', () => {
    const imediato = seccao(ARTIGO_TETO, 'O que fazer imediatamente')
    const gestos = [
      'aja nos primeiros minutos. Antes de mais, e só se o quadro elétrico estiver seco, desligue a eletricidade dessa divisão (ou o disjuntor geral, se não souber qual é o circuito)',
      'Se o quadro estiver molhado, não lhe toque e chame um eletricista; se houver fumo ou faíscas, saia de casa e ligue 112.',
      'Se a fuga puder vir da sua canalização, feche também a torneira de segurança geral',
      'Se o teto estiver inchado ou a ceder, sobretudo se for de pladur, não lhe toque e saia da divisão',
      'Aproxime-se só com a eletricidade desligada e o teto firme: coloque um balde',
      'cubra-os com plástico, sem tocar nos que estiverem molhados',
      'Se houver uma bolha de água na tinta, NÃO a rebente',
      'se tiver a certeza de que o teto não é de pladur, fure-a com um prego fino sobre o balde',
    ]
    for (const gesto of gestos) expect(imediato).toContain(gesto)
    expect([...gestos].sort((a, b) => imediato.indexOf(a) - imediato.indexOf(b))).toEqual(gestos)
  })

  it('fuite chez le voisin absent : couper l’eau de la colonne, 112 en cas de danger ; la copropriété ne peut pas faire ouvrir ; responsabilité de qui a le logement en charge, sauf absence de faute', () => {
    const apartamento = seccao(ARTIGO_TETO, 'Teto a pingar em apartamento')
    expect(apartamento).toContain('peça à administração que o contacte e que corte a água da coluna do prédio; se houver perigo para alguém, ligue 112')
    expect(apartamento).toMatch(/O condomínio não pode autorizar a entrada no apartamento do vizinho: contra a vontade de quem lá vive, só um tribunal a pode ordenar \(artigo 34\.º da Constituição\)/)
    expect(apartamento).toMatch(/salvo se provar que não teve culpa \(artigo 493\.º do Código Civil\)/)
  })

  it('/pt/condominio/ : aucune TVA dite déductible', async () => {
    const { texte } = await renderPage(CondominioPage())
    expect(texte).toContain('Como funciona a faturação para condomínios?')
    expect(texte).not.toMatch(/dedutível/i)
  })

  it('/pt/especialidades/ : concelhos et distritos comptés sur la grille', async () => {
    const { texte } = await renderPage(EspecialidadesPage())
    expect(texte).toContain(`${CITIES.length}Concelhos${DISTRITOS_GRELHA.length}Distritos`)
    expect(CITIES.filter((c) => !DISTRITOS_GRELHA.includes(c.distrito))).toEqual([])
  })

  it('avis : le client qui a réservé, une fois l’intervention terminée ; même règle sur /pt/avaliacoes/, /fr/avis/ et /pt/profissionais-verificados/', async () => {
    const avaliacoes = readFileSync('app/pt/avaliacoes/page.tsx', 'utf8')
    expect(avaliacoes).toContain('Após cada intervenção reservada na plataforma e concluída, o cliente pode deixar a sua avaliação.')
    expect(avaliacoes).toContain('Après chaque intervention réservée sur la plateforme et terminée, le client peut laisser son avis.')
    const { texte } = await renderPage(ProfissionaisVerificadosPage())
    expect(texte).toContain('Só o cliente que fez a reserva pode deixar uma avaliação, e só depois de concluída a intervenção.')
    expect(texte).not.toMatch(/falsas ou infladas/i)
    expect(texte).toContain('Só pode deixar uma avaliação o cliente que fez a reserva na plataforma, depois de concluída a intervenção. Não aceitamos avaliações anónimas.')
  })
})

describe('lastmod', () => {
  const alfabetica = (a: string, b: string) => a.localeCompare(b)

  it.each(ALTERADOS)('%s sur les articles et les pages de son lot, et sur eux seuls', (_, data, artigos, paginas) => {
    const { blog, ...outros } = sitemapsPt(BASE)
    // Les faits des villes (DATA_FACTOS_CIDADES) peuvent être mis en ligne le même jour : leurs pages sont d’un autre lot.
    const datadas = (urls: Array<{ url: string; lastModified?: Date | string }>) => urls.filter((u) => u.lastModified === data).map((u) => u.url.replace(BASE, '')).filter((p) => comFactosCidades(p, '') !== data).sort(alfabetica)
    expect(datadas(blog)).toEqual(artigos.map((slug) => `/pt/blog/${slug}/`).sort(alfabetica))
    expect(datadas(Object.values(outros).flat())).toEqual(paginas)
    expect(BLOG_ARTICLES.filter((a) => a.dateModified === data).map((a) => a.slug).sort(alfabetica)).toEqual([...artigos].sort(alfabetica))
  })

  it('l’index du blog garde sa date (titres et introductions inchangés) ; les dates se suivent', () => {
    expect(sitemapsPt(BASE).blog.find((u) => u.url === `${BASE}/pt/blog/`)?.lastModified).toBe(DATA_FONTES_BLOG)
    expect(DATA_REGRAS_DIREITO >= DATA_FONTES_BLOG).toBe(true)
    expect(DATA_ENUNCIADOS_CORRIGIDOS >= DATA_REGRAS_DIREITO).toBe(true)
  })
})
