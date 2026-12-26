// @vitest-environment node
/**
 * GET /llms-full.txt (app/llms-full.txt/route.ts), le plan du site servi aux robots d'IA. Les descriptions de métiers
 * qu'il publie (`SERVICES[].metaDesc`, `FR_SERVICES[].metaDesc`) sont des gabarits écrits pour une ville
 * (« Pintor profissional em {city}. », « Couvreur à {city} : … ») : en production le 19/12/2026, 43 lignes affichaient
 * « {city} » tel quel, et la coupe brute à 150 caractères en laissait plusieurs au milieu d'un mot (« Orçamento grát »).
 * Les fiches métier ne visent aucune ville : le lieu part avec sa préposition, et une description trop longue s'arrête
 * à la dernière phrase entière qui tient.
 * Il annonçait aussi FAQPage et « AggregateRating reel » sur toutes les pages : aucune page de ville ou de service n'en a.
 */
import { describe, expect, it } from 'vitest'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import FrHubPage from '@/app/fr/pres-de-chez-moi/[slug]/page'
import FrServicePage from '@/app/fr/services/[slug]/page'
import FrVillePage from '@/app/fr/ville/[slug]/page'
import PtCidadePage from '@/app/pt/cidade/[slug]/page'
import PtServicoPage from '@/app/pt/servicos/[slug]/page'
import { GET } from '@/app/llms-full.txt/route'
import { SERVICES } from '@/lib/data/seo-pages-data'
import { FR_SERVICES } from '@/lib/data/fr-seo-pages-data'

const DESCRIPTION = '- Description : '

async function lireFichier(): Promise<string> {
  const reponse = await GET()
  expect(reponse.status).toBe(200)
  return reponse.text()
}

/** Le JSON-LD que publie une page. */
async function jsonLd(page: (p: { params: Promise<{ slug: string }> }) => Promise<ReactElement>, slug: string): Promise<string> {
  const html = renderToStaticMarkup(await page({ params: Promise.resolve({ slug }) }))
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n')
}

describe('GET /llms-full.txt', () => {
  it('ne dit du JSON-LD des pages que ce qu’elles publient', async () => {
    const texte = await lireFichier()
    expect(texte).toContain('FAQPage sur les pages de\nservice sous /fr/services/ et /fr/pres-de-chez-moi/, pas sur les portugaises. Aucun AggregateRating sur ces pages.')
    expect(texte).not.toMatch(/Tous les schema\.org|AggregateRating reel/)
    const avecFaq = await Promise.all([jsonLd(FrServicePage, 'plombier-hyeres'), jsonLd(FrHubPage, 'plombier-hyeres'), jsonLd(FrHubPage, 'plombier')])
    const sansFaq = await Promise.all([jsonLd(FrVillePage, 'hyeres'), jsonLd(PtServicoPage, 'canalizador-porto'), jsonLd(PtCidadePage, 'porto')])
    for (const page of [...avecFaq, ...sansFaq]) {
      expect(page).toContain('"@type":"BreadcrumbList"')
      expect(page).not.toMatch(/aggregateRating/i)
    }
    for (const page of avecFaq) expect(page).toContain('"@type":"FAQPage"')
    for (const page of sansFaq) expect(page).not.toContain('FAQPage')
  })

  it('ne publie aucun gabarit : ni « { » ni « } » dans tout le fichier', async () => {
    const lignes = (await lireFichier()).split('\n')
    expect(lignes.filter((ligne) => /[{}]/.test(ligne))).toEqual([])
  })

  it('décrit les métiers PT et FR sans ville, la préposition partie avec elle', async () => {
    const texte = await lireFichier()
    expect(texte).toContain(`${DESCRIPTION}Precisa de um eletricista? Intervenção rápida`)
    expect(texte).toContain(`${DESCRIPTION}Pintor profissional. Pintura interior e exterior`)
    expect(texte).toContain(`${DESCRIPTION}Jardineiro profissional: corte de relva`)
    expect(texte).toContain(`${DESCRIPTION}Plombier de confiance : artisans`)
    expect(texte).toContain(`${DESCRIPTION}Menuisier disponible rapidement.`)
  })

  it('publie entière une description de 150 caractères au plus, arrête une plus longue à la dernière phrase entière', async () => {
    const texte = await lireFichier()
    // Sans ville, la description du vide-maison dépasse encore 150 caractères : sa dernière phrase part entière, au lieu
    // de « Débarras gratuit si objets » (sans « de valeur ») que donnait une coupe sur la seule limite de mot.
    expect(texte).toContain(
      `${DESCRIPTION}Vide maison : débarras après décès, succession, départ en maison de retraite, avant vente. Discret, rapide, devis gratuit.\n`,
    )
    const descriptions = texte
      .split('\n')
      .filter((ligne) => ligne.startsWith(DESCRIPTION))
      .map((ligne) => ligne.slice(DESCRIPTION.length))
    // Même ordre que la route : les métiers PT, puis les métiers FR, 22 au plus de chaque côté.
    const gabarits = [...SERVICES.slice(0, 22), ...FR_SERVICES.slice(0, 22)].map((service) => service.metaDesc)
    expect(descriptions).toHaveLength(gabarits.length)
    descriptions.forEach((description, i) => {
      const sansVille = gabarits[i].replaceAll(' em {city}', '').replaceAll(' à {city}', '')
      expect(description.length).toBeLessThanOrEqual(150)
      // Une description qui tient en 150 caractères part entière : seul le lieu en est retiré.
      if (sansVille.length <= 150) expect(description).toBe(sansVille)
      expect(sansVille.slice(0, description.length)).toBe(description)
      // La coupe tombe entre deux mots : jamais « Orçamento grát » pour « Orçamento grátis ».
      expect(sansVille.charAt(description.length)).not.toMatch(/[\p{L}\p{N}]/u)
      // Une description coupée finit sur une phrase entière, jamais sur « … Menuiserie intérieure et ».
      if (description !== sansVille) expect(description).toMatch(/[.!?]$/)
    })
  })
})
