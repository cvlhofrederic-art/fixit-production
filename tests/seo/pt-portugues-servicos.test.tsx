// tests/seo/pt-portugues-servicos.test.tsx
//
// Portugais européen des pages de services (23/12/2026). Les textes affichés par les 21 métiers (hubs /pt/perto-de-mim/ et
// grille /pt/servicos/{metier}-{cidade}/) et par /pt/urgencia/ ont été relus, chaque correction contrôlée dans Priberam,
// Ciberdúvidas ou l'Accord orthographique de 1990. Ces tests gardent les règles générales et les mots corrigés, y compris dans
// les champs de données qu'aucune page n'affiche. Le blog et les autres pages PT n'ont pas été relus : ils ne sont pas couverts.

import { describe, it, expect, vi } from 'vitest'
import type { ReactElement } from 'react'
import { render } from '@testing-library/react'

vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

import HubMetierPage from '@/app/pt/perto-de-mim/[slug]/page'
import ServiceCityPage from '@/app/pt/servicos/[slug]/page'
import UrgenciaPage from '@/app/pt/urgencia/page'
import { CITIES, SERVICES } from '@/lib/data/seo-pages-data'
import { METODOS_METIER } from '@/lib/data/pt-metodos'
import provas from '@/data/seo/local-proof.json'

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const limpo = (texto: string | null | undefined) => (texto ?? '').replace(/\s+/g, ' ').trim()

/** Toutes les chaînes d'une source de contenu, affichées ou non. */
const textos = (valor: unknown): string[] =>
  typeof valor === 'string' ? [valor] : Object.values(valor ?? {}).flatMap(textos)

const TEXTOS = textos([SERVICES, CITIES, METODOS_METIER, provas])

const FORMAS: ReadonlyArray<[regra: string, proibido: RegExp]> = [
  ['« antibolor », « subtelha » : pas de trait d’union, sauf « anti- » devant h ou i et « sub- » devant b, h ou r (Accord de 1990, base XVI)', /\banti-(?![hi])\S+|\bsub-(?![bhr])\S+/gi],
  ['« curtos-circuitos » : les deux mots s’accordent', /curto-circuitos/gi],
  ['mots du Brésil', /assoalho|rejunt|decodific|\bgrês\b|sob medida|massa corrida|fechamento|ladrilhamento|forração/gi],
  ['mots et notations d’une autre langue', /astilla|7\/7|24h\/7j|F-Gás|duplo vidro|\bargon\b|zig-zag/gi],
  ['« a ameaçar », « a ranger » : pas de gérondif pour une action en cours', /ameaçando|rangendo/gi],
  ['« precisar de » et « necessitar de » devant un nom', /\b(?:precis|necessit)am?\s+(?!(?:sempre\s+)?d[aeo]s?\b)[a-zà-ú]+/gi],
  ['« entre 2 e 4 semanas »', /\bentre \d+ a \d+/gi],
  ['« danos causados pela água »', /danos de água/gi],
  ['« aparelhos de ar condicionado »', /ar condicionados/gi],
]

/** Texte visible d'une page (sans le JSON-LD), titres h2 et rubriques des cartes d'articles. */
async function rendre(page: Promise<ReactElement> | ReactElement) {
  const { container, unmount } = render(await page)
  container.querySelectorAll('script').forEach((s) => s.remove())
  const resultado = {
    texto: limpo(container.textContent),
    titulos: Array.from(container.querySelectorAll('h2')).map((h) => limpo(h.textContent)),
    rubricas: Array.from(container.querySelectorAll('a[href^="/pt/blog/"] span.uppercase')).map((s) => limpo(s.textContent)),
  }
  unmount()
  return resultado
}

describe('textes des métiers, des villes, des méthodes et des photos', () => {
  it.each(FORMAS)('%s', (_, proibido) => {
    expect(TEXTOS.length).toBeGreaterThan(1000)
    expect(TEXTOS.flatMap((t) => t.match(proibido) ?? [])).toEqual([])
  })

  it.each(['eletricista', 'canalizador'])('%s : « todos os dias », pour que la description tienne entière dans /llms-full.txt, coupé à 150 caractères', (slug) => {
    expect(SERVICES.find((s) => s.slug === slug)?.metaDesc.replace(' em {city}', '').length).toBeLessThanOrEqual(150)
  })
})

describe('gabarits : deux-points entre une annonce et son sujet, « 7 dias por semana »', () => {
  it('hub', async () => {
    const { texto, titulos } = await rendre(HubMetierPage(params('eletricista')))
    expect(titulos).toContain('Eletricista perto de si: escolha o seu concelho')
    expect(titulos).toContain('Perguntas frequentes: Eletricista perto de mim')
    expect(texto).toContain('WhatsApp: urgência')
  })

  it('page par ville, avec les rubriques des articles en toutes lettres', async () => {
    const { texto, titulos, rubricas } = await rendre(ServiceCityPage(params('canalizador-porto')))
    expect(titulos).toContain('Zona de atuação: Porto')
    expect(titulos).toContain('Perguntas frequentes: Canalizador e picheleiro no Porto')
    expect(texto).toContain('WhatsApp: resposta rápida')
    expect(texto).toContain('Serviço 7 dias por semana')
    expect(rubricas).toContain('Canalização')
    expect(rubricas).not.toContain('canalizacao')
  })

  it('/pt/urgencia/', async () => {
    const { texto } = await rendre(UrgenciaPage())
    expect(texto).toContain('URGÊNCIA: 24h, 7 dias por semana')
    expect(texto.match(/WhatsApp: resposta imediata/g)).toHaveLength(2)
    expect(texto).toContain('Descreva a situação e enviamos um profissional imediatamente.')
  })
})
