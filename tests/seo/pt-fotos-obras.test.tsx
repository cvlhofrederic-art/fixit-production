// Photos réelles de chantier sur les pages PT (lib/seo/fotos-obras.ts, components/seo/FotoObra.tsx). Jeu de données
// FICTIF (ces chantiers et ces photos n'existent pas et ne sont jamais publiés) : il vérifie le mécanisme. Une photo
// préparée par scripts/seo/preparar-fotos-obras.mjs s'affiche dans sa carte de chantier, en balise img avec ses largeurs
// (srcset) et son texte alternatif ; elle devient l'image de partage (og:image, en JPEG <nome>-partilha.jpg) et l'image du
// Service (JSON-LD, la plus grande WebP) de la page, à la place de la bannière générique ; la date de la page métier x ville
// dans le sitemap suit la mise en production du chantier. Photos des travaux de l'équipe sans lieu connu (fotos_equipa) :
// section « Trabalhos da equipa VITFIX » des hubs qui les listent, mêmes règles d'image et de date. Sans photo, rien ne change.

import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

vi.mock('@/data/seo/fotos-obras.json', () => ({
  default: {
    fotos: {
      'capoto-moradia-teste': { larguras: [480, 960, 1080] },
      'cumeeira-teste': { larguras: [480, 960] },
      'telhado-teste': { larguras: [480, 960, 1440] },
    },
  },
}))

vi.mock('@/data/seo/local-proof.json', () => ({
  default: {
    chantiers: [
      {
        cidade: 'marco-de-canaveses', metier: 'isolamento-termico', tipo: 'Capoto numa moradia de pedra', mes: '2026-11',
        freguesia: 'Freguesia Teste', publicado: '2026-11-30',
        foto: '/images/obras/capoto-moradia-teste-1080.webp', foto_alt: 'Placas de isolamento coladas na parede de uma moradia de pedra',
      },
      // Même ville, autre métier, sans photo : texte seul, image générique.
      { cidade: 'marco-de-canaveses', metier: 'pedreiro', tipo: 'Parede de blocos', mes: '2026-11', publicado: '2026-11-30' },
      // Même ville, page que l'audit SEO de décembre 2026 n'a pas datée : la date du chantier se voit dans le sitemap.
      { cidade: 'marco-de-canaveses', metier: 'carpinteiro', tipo: 'Portas interiores novas', mes: '2026-11', publicado: '2026-11-30' },
      {
        cidade: 'penafiel', metier: 'limpeza-de-telhados', tipo: 'Lavagem e impermeabilização do telhado', mes: '2026-11',
        freguesia: 'Lugar Teste', publicado: '2026-11-29', problema: 'Musgo espesso nas telhas', solucao: 'Lavagem e hidrofugante',
        acesso: 'andaime', foto: '/images/obras/telhado-teste-1440.webp', foto_alt: 'Telhado cerâmico depois da lavagem',
      },
      // Photo hors du dossier préparé (adresse externe) : servie telle quelle, sans srcset.
      {
        cidade: 'amarante', metier: 'pintor', tipo: 'Pintura interior', mes: '2026-10', publicado: '2026-10-30',
        foto: 'https://exemplo.supabase.co/storage/v1/object/public/obras/sala.jpg', foto_alt: 'Sala pintada de branco',
      },
    ],
    // Photos de l'équipe sans lieu : hubs seulement, la plus récente (mois) d'abord.
    fotos_equipa: [
      {
        foto: '/images/obras/telhado-teste-1440.webp', foto_alt: 'Telhado com telha cerâmica nova e cumeeira',
        legenda: 'Telhado renovado com telha cerâmica nova', mes: '2026-11',
        paginas: ['/pt/perto-de-mim/telhador/', '/pt/perto-de-mim/impermeabilizacao/'], publicado: '2027-01-01',
      },
      {
        foto: '/images/obras/cumeeira-teste-960.webp', foto_alt: 'Pormenor da cumeeira de um telhado',
        legenda: 'Cumeeira assente com telhas novas', mes: '2026-12', paginas: ['/pt/perto-de-mim/telhador/'], publicado: '2027-01-02',
      },
      // Entrée incomplète (sans légende) : ignorée, le hub reste sans photo et garde sa date.
      { foto: '/images/obras/telhado-teste-1440.webp', foto_alt: 'Telhado', legenda: '', mes: '2026-11', paginas: ['/pt/perto-de-mim/pintor/'], publicado: '2027-01-03' },
    ],
    precos: [],
    prazos: [],
    avis: [],
    metodos: {},
  },
}))

// Retrait des prix sans source (DATA_PRECOS_SEM_FONTE, tests/seo/pt-precos-sem-fonte.test.tsx) : plus récent que les dates
// fictives de ce jeu de test, il daterait toutes les pages ville et métier x ville hors isolamento-termico et masquerait le
// mécanisme vérifié ici ; il est neutralisé (date vide, ignorée par le calcul des lastmod).
vi.mock('@/lib/seo/pt-datas', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/seo/pt-datas')>()), DATA_PRECOS_SEM_FONTE: '' }))

import ServiceCityPage, { generateMetadata } from '@/app/pt/servicos/[slug]/page'
import LimpezaPage, { metadata as metadataLimpeza } from '@/app/pt/servicos/limpeza-de-telhados/page'
import HubMetierPage, { generateMetadata as metadataHub } from '@/app/pt/perto-de-mim/[slug]/page'
import { fontesFotoObra, imagemPartilhaChantiers, partesFotoObra } from '@/lib/seo/fotos-obras'
import { comChantiersGrelha, sitemapsPt } from '@/lib/sitemap-pt-pages'
import { DATA_AUDITORIA_SEO } from '@/lib/seo/pt-datas'

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const BASE = 'https://vitfix.io'

function jsonLdServico(container: HTMLElement) {
  for (const s of container.querySelectorAll('script[type="application/ld+json"]')) {
    const grafo = JSON.parse(s.textContent ?? '{}')['@graph'] as Array<Record<string, unknown>> | undefined
    const servico = grafo?.find((n) => n['@type'] === 'Service')
    if (servico) return servico
  }
  return undefined
}

describe('fontes d’une photo préparée (lib/seo/fotos-obras.ts)', () => {
  it('reconnaît un chemin préparé et sert toutes ses largeurs, la plus grande en src', () => {
    expect(partesFotoObra('/images/obras/capoto-moradia-teste-1080.webp')).toEqual({ nome: 'capoto-moradia-teste', largura: 1080 })
    expect(fontesFotoObra('/images/obras/capoto-moradia-teste-1080.webp')).toEqual({
      src: '/images/obras/capoto-moradia-teste-1080.webp',
      srcSet: '/images/obras/capoto-moradia-teste-480.webp 480w, /images/obras/capoto-moradia-teste-960.webp 960w, /images/obras/capoto-moradia-teste-1080.webp 1080w',
      largura: 1080,
    })
  })

  it('sert telle quelle une adresse hors du dossier préparé ou absente du manifeste', () => {
    expect(fontesFotoObra('/images/chantiers/antiga.jpg')).toEqual({ src: '/images/chantiers/antiga.jpg' })
    expect(fontesFotoObra('/images/obras/inexistente-960.webp')).toEqual({ src: '/images/obras/inexistente-960.webp' })
    expect(partesFotoObra('/images/obras/Maiusculas-960.webp')).toBeNull()
  })

  it('image de partage : JPEG de 1200 px au plus, adresse absolue, description, 4:3 ; photo externe telle quelle ; rien sans photo décrite', () => {
    expect(imagemPartilhaChantiers([{ foto: '/images/obras/telhado-teste-1440.webp', foto_alt: 'Telhado' }])).toEqual([
      { url: 'https://vitfix.io/images/obras/telhado-teste-partilha.jpg', alt: 'Telhado', width: 1200, height: 900 },
    ])
    expect(imagemPartilhaChantiers([{ foto: '/images/obras/cumeeira-teste-960.webp', foto_alt: 'Cumeeira' }])).toEqual([
      { url: 'https://vitfix.io/images/obras/cumeeira-teste-partilha.jpg', alt: 'Cumeeira', width: 960, height: 720 },
    ])
    const externa = 'https://exemplo.supabase.co/storage/v1/object/public/obras/sala.jpg'
    expect(imagemPartilhaChantiers([{ foto: externa, foto_alt: 'Sala' }])).toEqual([{ url: externa, alt: 'Sala' }])
    expect(imagemPartilhaChantiers([{ foto: '/images/obras/telhado-teste-1440.webp' }])).toBeNull()
    expect(imagemPartilhaChantiers([])).toBeNull()
  })
})

describe('page métier x ville avec un chantier photographié (données fictives)', () => {
  it('la carte du chantier affiche la photo en balise img, avec srcset, texte alternatif et chargement différé', async () => {
    const { container } = render(await ServiceCityPage(params('isolamento-termico-marco-de-canaveses')))
    const img = container.querySelector('#chantiers img')
    expect(img?.getAttribute('src')).toBe('/images/obras/capoto-moradia-teste-1080.webp')
    expect(img?.getAttribute('srcset')).toContain('/images/obras/capoto-moradia-teste-480.webp 480w')
    expect(img?.getAttribute('alt')).toBe('Placas de isolamento coladas na parede de uma moradia de pedra')
    expect(img?.getAttribute('loading')).toBe('lazy')
    // Jamais par l'optimiseur de Next, qui ne redimensionne rien sur ce déploiement.
    expect(container.innerHTML).not.toContain('/_next/image')
    expect(container.querySelector('#chantiers')?.textContent).toContain('Capoto numa moradia de pedra, Freguesia Teste')
  })

  it('la photo devient l’image de partage et l’image du Service', async () => {
    const meta = await generateMetadata(params('isolamento-termico-marco-de-canaveses'))
    expect(meta.openGraph?.images).toEqual([
      { url: 'https://vitfix.io/images/obras/capoto-moradia-teste-partilha.jpg', alt: 'Placas de isolamento coladas na parede de uma moradia de pedra', width: 1080, height: 810 },
    ])
    const { container } = render(await ServiceCityPage(params('isolamento-termico-marco-de-canaveses')))
    expect(jsonLdServico(container)?.image).toBe('https://vitfix.io/images/obras/capoto-moradia-teste-1080.webp')
  })

  it('sans photo : carte en texte seul, image générique, pas d’image dans le Service', async () => {
    const meta = await generateMetadata(params('pedreiro-marco-de-canaveses'))
    expect(JSON.stringify(meta.openGraph?.images)).toContain('/api/og/')
    const { container } = render(await ServiceCityPage(params('pedreiro-marco-de-canaveses')))
    expect(container.querySelector('#chantiers')?.textContent).toContain('Parede de blocos')
    expect(container.querySelector('#chantiers img')).toBeNull()
    expect(jsonLdServico(container)?.image).toBeUndefined()
  })

  it('une photo externe est servie telle quelle, sans srcset', async () => {
    const { container } = render(await ServiceCityPage(params('pintor-amarante')))
    const img = container.querySelector('#chantiers img')
    expect(img?.getAttribute('src')).toBe('https://exemplo.supabase.co/storage/v1/object/public/obras/sala.jpg')
    expect(img?.hasAttribute('srcset')).toBe(false)
  })

  it('la date de la page dans le sitemap suit la mise en production du chantier', () => {
    const { servicos } = sitemapsPt(BASE)
    const data = (slug: string) => servicos.find((u) => u.url === `${BASE}/pt/servicos/${slug}/`)?.lastModified
    // Le chantier date la page (comChantiersGrelha) : page carpinteiro, que l'audit SEO de décembre 2026 n'a pas datée.
    expect(data('carpinteiro-marco-de-canaveses')).toBe('2026-11-30')
    // Pages capoto et pedreiro : l'audit, qui a changé leur titre (« , 24h »), est plus récent que leur chantier.
    for (const metier of ['isolamento-termico', 'pedreiro']) {
      expect(comChantiersGrelha(metier, 'marco-de-canaveses', '2026-01-01')).toBe('2026-11-30')
      expect(data(`${metier}-marco-de-canaveses`)).toBe(DATA_AUDITORIA_SEO)
    }
    // Une page sans chantier garde sa date.
    expect(data('isolamento-termico-porto')).not.toBe('2026-11-30')
  })
})

describe('page de district avec un chantier photographié (données fictives)', () => {
  it('la carte affiche la photo et le Service porte l’image ; l’image de partage est la photo', () => {
    const { container } = render(LimpezaPage())
    const img = container.querySelector('#chantiers img')
    expect(img?.getAttribute('src')).toBe('/images/obras/telhado-teste-1440.webp')
    expect(img?.getAttribute('alt')).toBe('Telhado cerâmico depois da lavagem')
    expect(container.querySelector('#chantiers')?.textContent).toContain('Musgo espesso nas telhas')
    expect(jsonLdServico(container)?.image).toBe('https://vitfix.io/images/obras/telhado-teste-1440.webp')
    expect(metadataLimpeza.openGraph?.images).toEqual([
      { url: 'https://vitfix.io/images/obras/telhado-teste-partilha.jpg', alt: 'Telhado cerâmico depois da lavagem', width: 1200, height: 900 },
    ])
  })
})

describe('hub métier avec des photos des travaux de l’équipe (fotos_equipa, données fictives)', () => {
  it('section « Trabalhos da equipa VITFIX » : photos en balise img, la plus récente d’abord, légende et mois, sans lieu', async () => {
    const { container } = render(await HubMetierPage(params('telhador')))
    const secao = container.querySelector('#trabalhos')
    expect(secao?.querySelector('h2')?.textContent).toBe('Trabalhos da equipa VITFIX')
    const imgs = [...(secao?.querySelectorAll('img') ?? [])]
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(['/images/obras/cumeeira-teste-960.webp', '/images/obras/telhado-teste-1440.webp'])
    expect(imgs[1].getAttribute('srcset')).toContain('/images/obras/telhado-teste-480.webp 480w')
    expect(imgs.map((i) => i.getAttribute('alt'))).toEqual(['Pormenor da cumeeira de um telhado', 'Telhado com telha cerâmica nova e cumeeira'])
    expect(imgs.every((i) => i.getAttribute('loading') === 'lazy')).toBe(true)
    expect([...(secao?.querySelectorAll('figcaption') ?? [])].map((f) => f.textContent)).toEqual([
      'Cumeeira assente com telhas novas · dezembro de 2026',
      'Telhado renovado com telha cerâmica nova · novembro de 2026',
    ])
    expect(container.innerHTML).not.toContain('/_next/image')
  })

  it('la photo la plus récente devient l’image de partage (JPEG) et l’image du Service (WebP)', async () => {
    const meta = await metadataHub(params('telhador'))
    expect(meta.openGraph?.images).toEqual([
      { url: 'https://vitfix.io/images/obras/cumeeira-teste-partilha.jpg', alt: 'Pormenor da cumeeira de um telhado', width: 960, height: 720 },
    ])
    const { container } = render(await HubMetierPage(params('telhador')))
    expect(jsonLdServico(container)?.image).toBe('https://vitfix.io/images/obras/cumeeira-teste-960.webp')
  })

  it('une même photo garde la même adresse sur chaque page qui la liste', async () => {
    const { container } = render(await HubMetierPage(params('impermeabilizacao')))
    expect([...container.querySelectorAll('#trabalhos img')].map((i) => i.getAttribute('src'))).toEqual(['/images/obras/telhado-teste-1440.webp'])
    expect((await metadataHub(params('impermeabilizacao'))).openGraph?.images).toEqual([
      { url: 'https://vitfix.io/images/obras/telhado-teste-partilha.jpg', alt: 'Telhado com telha cerâmica nova e cumeeira', width: 1200, height: 900 },
    ])
  })

  it('hub sans photo, ou dont l’entrée est incomplète : ni section ni image, bannière générique', async () => {
    for (const slug of ['pintor', 'eletricista']) {
      const { container } = render(await HubMetierPage(params(slug)))
      expect(container.querySelector('#trabalhos'), slug).toBeNull()
      expect(jsonLdServico(container)?.image, slug).toBeUndefined()
      expect(JSON.stringify((await metadataHub(params(slug))).openGraph?.images), slug).toContain('/api/og/')
    }
  })

  it('la date du hub dans le sitemap suit la publication de ses photos ; une entrée incomplète ne compte pas', () => {
    // Dates de publication fictives postérieures à toutes les dates de contenu des hubs (dont l'ajout de Ponte de Lima,
    // 06/12/2026) : seule la photo peut porter le hub à ces dates.
    const { hubs } = sitemapsPt(BASE)
    const data = (slug: string) => hubs.find((u) => u.url === `${BASE}/pt/perto-de-mim/${slug}/`)?.lastModified
    expect(data('telhador')).toBe('2027-01-02')
    expect(data('impermeabilizacao')).toBe('2027-01-01')
    expect(data('pintor')).not.toBe('2027-01-03')
    expect(data('eletricista')! < '2027-01-01').toBe(true)
  })
})
