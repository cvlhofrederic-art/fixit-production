// tests/seo/pt-blog-fontes.test.ts
//
// Introductions des articles du blog portugais : un chiffre ou un classement s'y publie avec sa source, ou ne s'y publie pas
// (règle 0.2 du plan SEO PT : aucune donnée inventée ; réponse du propriétaire du 22/12/2026, « Source ou retire-les »).
// Les pages des articles, l'index /pt/blog/ et /llms-full.txt reprennent ces introductions (écrit d'abord ici, TDD).
//
// Sources, lues le 22/12/2026 dans le document d'origine :
// - Agência Portuguesa do Ambiente (APA), campagne « Um minuto por dia, vamos fechar a torneira à seca », 22/07/2022
//   (https://apambiente.pt/node/1733) : un robinet qui goutte peut gaspiller 30 litres par jour. Le total annuel est notre
//   calcul (30 x 365 = 10 950) ;
// - ADENE, Guia da Eficiência Energética, octobre 2013 (ISBN 978-972-8646-21-9), p. 49 : 25 à 30 % environ des besoins de
//   chauffage viennent des pertes de chaleur par les fenêtres ;
// - INE, Inquérito às Condições de Vida e Rendimento, indicateur 0014718, mis à jour le 10/12/2026
//   (https://www.ine.pt/ine/json_indicador/pindica.jsp?op=2&varcd=0014718&lang=PT) : 34,9 % de la population en 2026 (toit qui
//   fuit, murs humides, fenêtres ou sol pourris).

import { describe, it, expect } from 'vitest'
import { BLOG_ARTICLES, type BlogArticle } from '@/lib/data/seo-pages-data'
import { DATA_FONTES_BLOG, DATA_PRECOS_SEM_FONTE } from '@/lib/seo/pt-datas'
import { sitemapsPt } from '@/lib/sitemap-pt-pages'

const BASE = 'https://vitfix.io'

/**
 * Articles dont une affirmation est sourcée ou retirée : huit des onze. Les trois autres (empreiteiro-certificado…,
 * quanto-custa-remodelar-casa-portugal, trocar-caixilharia…) portent la date de leurs règles de droit corrigées depuis
 * (DATA_REGRAS_DIREITO, pt-regras-direito.test.ts).
 */
const ARTIGOS_ALTERADOS = [
  'capoto-isolamento-termico-quanto-custa', 'fuga-agua-como-agir', 'humidade-parede-causas-reparacao',
  'microcimento-casa-de-banho-preco', 'programa-gestao-obras-empreiteiro-portugal', 'quanto-custa-remodelar-casa-de-banho',
  'substituir-banheira-base-duche-preco', 'torneira-a-pingar-como-reparar',
]

/** Quantité, en chiffres ou en toutes lettres. */
const QUANTIDADE = /\d|\b(?:dezenas|centenas|milhares|metade|dobro)\b/i
/** Classement, fréquence ou tendance, qu'il faudrait mesurer pour l'écrire. */
const CLASSIFICACAO = /\bmais (?:pedid|procurad|popular|inteligent)|\bque mais se\b|\bque (?:mais )?recebemos\b|\btendências?\b|\bem alta\b|\bcada vez mais\b|\bdemasiado em Portugal\b/i
/** Source nommée dans la phrase : une de celles lues ci-dessus. */
const FONTE = /\bsegundo (?:o INE|a ADENE|a Agência Portuguesa do Ambiente)\b/i
const FIM_DE_FRASE = /(?<=[.!?])\s+/

/** Phrases chiffrées qui n'appellent pas de source, par article. */
const SEM_FONTE_A_PROPOSITO: Readonly<Record<string, RegExp>> = {
  // Taux fixés par le Código do IVA, que l'article cite, et l'écart qu'ils donnent, calculé dans l'article.
  'iva-6-obras-remodelacao-portugal': /taxa de IVA reduzida de 6%|milhares de euros de poupança/,
  // Mises en situation et année du guide, pas des données.
  'manutencao-alojamento-local-airbnb-portugal': /às 3 da manhã/,
  'programa-gestao-obras-empreiteiro-portugal': /Tens 5 obras em curso|há 2 meses|disponíveis em 2026/,
}

const artigo = (slug: string): BlogArticle => {
  const a = BLOG_ARTICLES.find((x) => x.slug === slug)
  if (!a) throw new Error(`article absent : ${slug}`)
  return a
}
const corpo = (a: BlogArticle): string => a.sections.map((s) => s.content).join(' ')

describe('introductions du blog PT : une source ou rien', () => {
  it('toute quantité cite sa source dans la même phrase', () => {
    const semFonte = BLOG_ARTICLES.flatMap((a) => a.intro.split(FIM_DE_FRASE)
      .filter((f) => QUANTIDADE.test(f) && !FONTE.test(f) && !SEM_FONTE_A_PROPOSITO[a.slug]?.test(f))
      .map((f) => `${a.slug} : ${f}`))
    expect(semFonte).toEqual([])
  })

  it('aucun classement, aucune fréquence ni tendance sans source', () => {
    const semFonte = BLOG_ARTICLES.flatMap((a) => a.intro.split(FIM_DE_FRASE)
      .filter((f) => CLASSIFICACAO.test(f) && !FONTE.test(f))
      .map((f) => `${a.slug} : ${f}`))
    expect(semFonte).toEqual([])
  })

  it('robinet : 30 litres par jour selon l’APA, dans l’introduction et dans la section qui le répète', () => {
    const a = artigo('torneira-a-pingar-como-reparar')
    for (const texto of [a.intro, corpo(a)]) {
      expect(texto).toMatch(/segundo a Agência Portuguesa do Ambiente \(APA\), uma torneira a pingar pode desperdiçar 30 litros de água por dia, ou seja, mais de 10 000 litros por ano/i)
      expect(texto).not.toMatch(/15 a 20 litros|20 litros por dia|5 000 litros|7 000 litros|gota por segundo/)
    }
  })

  it('fenêtres : 25 à 30 % des besoins de chauffage selon l’ADENE, pas des pertes de chaleur', () => {
    const { intro } = artigo('trocar-caixilharia-preco-portugal')
    expect(intro).toContain('Segundo a ADENE (Agência para a Energia), as perdas de calor pelas janelas explicam cerca de 25% a 30% das necessidades de aquecimento (Guia da Eficiência Energética, 2013).')
    expect(intro).not.toContain('30% das perdas de calor')
  })

  it('humidité : 34,9 % de la population en 2026 selon l’INE, avec ce que l’indicateur mesure', () => {
    expect(artigo('humidade-parede-causas-reparacao').intro).toContain('segundo o INE, infiltrações no teto, humidade nas paredes ou apodrecimento das janelas ou do soalho afetavam, em 2026, as casas de 34,9% da população.')
  })

  it('la source est nommée avant le chiffre : l’index du blog coupe l’introduction à trois lignes', () => {
    const comFonte = BLOG_ARTICLES.filter((a) => FONTE.test(a.intro))
    expect(comFonte).toHaveLength(3)
    for (const a of comFonte) expect(a.intro.search(FONTE), a.slug).toBeLessThan(a.intro.search(/\d/))
  })

  it('les articles ne répètent pas plus bas le classement retiré de l’introduction', () => {
    expect(corpo(artigo('quanto-custa-remodelar-casa-de-banho'))).not.toMatch(/mais pedida/)
    expect(corpo(artigo('microcimento-casa-de-banho-preco'))).not.toMatch(/cada vez mais popular/)
  })
})

describe('lastmod', () => {
  it('DATA_FONTES_BLOG sur les huit articles et sur l’index /pt/blog/, qui affiche les introductions', () => {
    expect(BLOG_ARTICLES.filter((a) => a.dateModified === DATA_FONTES_BLOG).map((a) => a.slug).sort((a, b) => a.localeCompare(b))).toEqual(ARTIGOS_ALTERADOS)
    const datadas = sitemapsPt(BASE).blog.filter((u) => u.lastModified === DATA_FONTES_BLOG).map((u) => u.url.replace(BASE, '')).sort((a, b) => a.localeCompare(b))
    expect(datadas).toEqual(['/pt/blog/', ...ARTIGOS_ALTERADOS.map((s) => `/pt/blog/${s}/`)])
    expect(DATA_FONTES_BLOG >= DATA_PRECOS_SEM_FONTE).toBe(true)
  })
})
