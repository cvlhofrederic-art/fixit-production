// @vitest-environment node
/**
 * GET /llms-full.txt (app/llms-full.txt/route.ts), le plan du site servi aux robots d'IA. Le résumé de chaque article
 * de blog (« - Resumo : » en PT, « - Resume : » en FR) est l'intro de l'article. En production le 20/12/2026, une
 * coupe brute à 200 caractères arrêtait les 27 résumés PT au milieu d'une phrase, dont 14 au milieu d'un mot
 * (« … ou até provocar um incêndio. Saib »). Les intros, de quelques phrases, sont désormais publiées entières.
 */
import { describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/llms-full.txt/route'
import { BLOG_ARTICLES } from '@/lib/data/seo-pages-data'
import { FR_BLOG_ARTICLES } from '@/lib/data/fr-blog-data'

// Un article FR fictif, ajouté en dernier, à l'intro de plus de 200 caractères : les intros FR réelles en font 151 au
// plus.
vi.mock('@/lib/data/fr-blog-data', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/data/fr-blog-data')>()
  const intro =
    'Un débarras de cave demande de trier les cartons, les outils et les vieux meubles, de faire enlever ce qui ne ' +
    "sert plus, de balayer le sol puis de rendre la clé au gardien de l'immeuble avant le soir. Seconde phrase."
  const fictif = { ...reel.FR_BLOG_ARTICLES[0], slug: 'fictif', title: 'Fictif', intro }
  return { ...reel, FR_BLOG_ARTICLES: [...reel.FR_BLOG_ARTICLES, fictif] }
})

async function lireFichier(): Promise<string> {
  const reponse = await GET()
  expect(reponse.status).toBe(200)
  return reponse.text()
}

function lignes(texte: string, prefixe: string): string[] {
  return texte
    .split('\n')
    .filter((ligne) => ligne.startsWith(prefixe))
    .map((ligne) => ligne.slice(prefixe.length))
}

function verifierIntrosEntieres(resumes: string[], intros: string[]) {
  expect(resumes).toEqual(intros)
  // Au moins une intro dépasse 200 caractères : elle part entière, sans coupe comme « … provocar um incêndio. Saib ».
  expect(intros.some((intro) => intro.length > 200)).toBe(true)
}

describe('GET /llms-full.txt, résumés des articles de blog', () => {
  it("publie entière l'intro de chaque article PT", async () => {
    const resumos = lignes(await lireFichier(), '- Resumo : ')
    verifierIntrosEntieres(
      resumos,
      BLOG_ARTICLES.map((article) => article.intro),
    )
  })

  it("publie entière l'intro de chaque article FR qui en a une", async () => {
    const resumes = lignes(await lireFichier(), '- Resume : ')
    verifierIntrosEntieres(
      resumes,
      FR_BLOG_ARTICLES.filter((article) => article.intro).map((article) => article.intro),
    )
  })
})
