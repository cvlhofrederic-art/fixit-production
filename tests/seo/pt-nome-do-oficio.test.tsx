// tests/seo/pt-nome-do-oficio.test.tsx
//
// Article devant le nom du service dans les phrases des pages PT. Les gabarits des hubs /pt/perto-de-mim/{metier}/ et de la
// grille /pt/servicos/{metier}-{cidade}/ écrivaient « um » devant ce nom, qui n'est pas toujours celui d'une personne :
// « Quanto custa um limpeza e remoção de entulho perto de mim? », « Precisa de um obras e remodelação em Braga? ».
// `umProfissional` dit « um eletricista » ou « um profissional de pladur ». La question de prix du hub devient celle du métier,
// dont la réponse s'affiche dessous (pedreiro : « Depende da fissura… »). « jardineiros » remplace aussi « profissionais de
// jardineiro e paisagismo ». Dans le bloc « urgence », « urgente » suit le nom du service : « Precisa de pladur e tetos falsos
// urgente? » était une faute d'accord pour les deux services au pluriel. Au milieu d'une phrase, « Faz Tudo » s'écrit « faz-tudo »
// et « Jardineiro e Paisagismo », « jardinagem e paisagismo ».

import { describe, it, expect, vi } from 'vitest'
import type { ReactElement } from 'react'
import { render } from '@testing-library/react'

vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

import HubMetierPage from '@/app/pt/perto-de-mim/[slug]/page'
import ServiceCityPage from '@/app/pt/servicos/[slug]/page'
import UrgenciaPage from '@/app/pt/urgencia/page'
import { SERVICES } from '@/lib/data/seo-pages-data'
import { umProfissional } from '@/lib/seo/pt-pluralize'

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })

/** Par service : sa forme au singulier et la seconde question de son hub. Un service renommé ou ajouté doit passer par ici. */
const METIERS: ReadonlyArray<[slug: string, forma: string, pergunta: string]> = [
  ['eletricista', 'um eletricista', 'Quanto custa um eletricista em média?'],
  ['canalizador', 'um canalizador', 'O que é um picheleiro? É diferente de um canalizador?'],
  ['pintor', 'um pintor', 'Quanto custa pintar uma divisão?'],
  ['pladur', 'um profissional de pladur', 'Quanto custa instalar pladur?'],
  ['obras-remodelacao', 'um profissional de obras', 'Quanto custam as obras de remodelação em média?'],
  ['isolamento-termico', 'um profissional de isolamento', 'Quanto custa aplicar capoto por m²?'],
  ['impermeabilizacao', 'um profissional de impermeabilização', 'Quanto custa impermeabilizar um telhado?'],
  ['desentupimento', 'um profissional de desentupimento', 'Quanto custa um desentupimento?'],
  ['faz-tudo', 'um faz-tudo', 'Quanto custa o serviço de faz-tudo?'],
  ['serralheiro', 'um serralheiro', 'Quanto custa chamar um serralheiro?'],
  ['telhador', 'um profissional de telhados', 'Quanto custa reparar um telhado?'],
  ['vidraceiro', 'um vidraceiro', 'Quanto custa substituir um vidro?'],
  ['azulejador', 'um azulejador', 'Quanto custa colocar azulejos por m²?'],
  ['pedreiro', 'um pedreiro', 'Quanto custa reparar uma fissura na parede?'],
  ['ar-condicionado', 'um profissional de ar condicionado', 'Quanto custa instalar ar condicionado?'],
  ['carpinteiro', 'um carpinteiro', 'Quanto custa um armário ou móvel por medida?'],
  ['jardineiro', 'um jardineiro', 'Quanto custa um jardineiro?'],
  ['limpeza-espacos', 'um profissional de limpeza e remoção de entulho', 'Quanto custa um despejo de casa?'],
  ['poda-arvores', 'um profissional de poda e abate de árvores', 'Quanto custa podar uma árvore?'],
  ['limpeza-condominio', 'um profissional de limpeza de condomínios', 'Quanto custa a limpeza de um condomínio?'],
  ['estores-portoes', 'um profissional de estores e portões automáticos', 'Quanto custa reparar um estore?'],
]

const limpo = (texto: string | null | undefined) => (texto ?? '').replace(/\s+/g, ' ').trim()

/** Rendu d'une page : texte visible (sans le JSON-LD), titres h2, titre du bloc « urgence », questions et réponses des <details>, messages WhatsApp préremplis. */
async function rendre(page: Promise<ReactElement>) {
  const { container, unmount } = render(await page)
  const visivel = container.cloneNode(true) as HTMLElement
  visivel.querySelectorAll('script').forEach((s) => s.remove())
  const resultado = {
    texto: limpo(visivel.textContent),
    titulos: Array.from(container.querySelectorAll('h2')).map((h) => limpo(h.textContent)),
    urgencia: limpo(container.querySelector('#urgencia h3')?.textContent),
    faqs: Array.from(container.querySelectorAll('details')).map((d) => ({
      pergunta: limpo(d.querySelector('summary span')?.textContent),
      resposta: limpo(d.querySelector('summary + div')?.textContent),
    })),
    mensagens: Array.from(container.querySelectorAll('a[href^="https://wa.me/"]'))
      .map((a) => new URL(a.getAttribute('href') ?? '').searchParams.get('text')),
  }
  unmount()
  return resultado
}

describe('nom du métier au singulier', () => {
  it('« um » devant un métier, « um profissional de » devant une activité, pour les 21 services', () => {
    expect(SERVICES.map((s) => [s.slug, umProfissional(s.name)])).toEqual(METIERS.map(([slug, forma]) => [slug, forma]))
  })
})

describe('hubs /pt/perto-de-mim/{metier}/', () => {
  it.each(METIERS)('%s : deux titres, message WhatsApp et deux questions', async (slug, forma, pergunta) => {
    const { titulos, faqs, mensagens } = await rendre(HubMetierPage(params(slug)))
    expect(titulos).toContain(`O que faz ${forma} perto de si?`)
    expect(titulos).toContain(`Precisa de ${forma} perto de si?`)
    expect(mensagens).toContain(`Olá! Preciso de ${forma} perto de mim. Podem ajudar?`)
    expect(faqs.map((f) => f.pergunta)).toEqual([`Como encontrar ${forma} perto de mim?`, pergunta])
    // La réponse affichée est celle de cette question dans la FAQ du métier ; le hub canalizador montre la FAQ du picheleiro.
    const doMetier = SERVICES.find((s) => s.slug === slug)?.faqs.find((f) => f.question.replace(' em {city}', '') === pergunta)
    if (slug !== 'canalizador') expect(faqs[1].resposta).toBe(limpo(doMetier?.answer.replace(/\{city\}/g, 'Portugal')))
  })

  it('jardineiro : « jardineiros » dans l’introduction, « jardinagem e paisagismo » au milieu d’une phrase', async () => {
    const { texto } = await rendre(HubMetierPage(params('jardineiro')))
    expect(texto).toContain('Encontre jardineiros verificados perto de si')
    expect(texto).toContain('Selecione o seu concelho para ver a página de jardinagem e paisagismo na sua zona.')
  })
})

describe('grille /pt/servicos/{metier}-{cidade}/', () => {
  it.each(METIERS)('%s : titre final, bouton de recherche et message WhatsApp du haut de page', async (slug, forma) => {
    const { texto, titulos, mensagens } = await rendre(ServiceCityPage(params(`${slug}-porto`)))
    expect(titulos).toContain(`Precisa de ${forma} no Porto?`)
    expect(texto).toContain(`Encontrar ${forma.replace('um ', '')} agora`)
    expect(mensagens).toContain(`Olá! Preciso de ${forma} no Porto. Podem ajudar?`)
  })

  it('poda-arvores-agueda, page de l’équipe : le service sans article, comme avant', async () => {
    const { titulos, mensagens } = await rendre(ServiceCityPage(params('poda-arvores-agueda')))
    expect(titulos).toContain('Precisa de poda e abate de árvores em Águeda?')
    expect(mensagens).toContain('Olá! Preciso de poda e abate de árvores em Águeda. Podem ajudar?')
  })

  it('jardineiro : « Os nossos jardineiros », « serviços de jardinagem e paisagismo »', async () => {
    const { texto } = await rendre(ServiceCityPage(params('jardineiro-braga')))
    expect(texto).toContain('Os nossos jardineiros atuam em Braga')
    expect(texto).toContain('Os nossos jardineiros têm experiência em resolver os problemas mais comuns na região.')
    expect(texto).toContain('Os nossos serviços de jardinagem e paisagismo em Braga')
  })
})

describe('« faz-tudo », avec trait d’union au milieu d’une phrase', () => {
  it.each([
    ['hub', () => HubMetierPage(params('faz-tudo')), 'Selecione o seu concelho para ver a página de faz-tudo na sua zona.'],
    ['page par ville', () => ServiceCityPage(params('faz-tudo-porto')), 'Os nossos serviços de faz-tudo no Porto'],
  ])('%s : texte et messages WhatsApp', async (_, page, frase) => {
    const { texto, mensagens } = await rendre(page())
    expect([texto, ...mensagens].flatMap((t) => t?.match(/.{0,30}faz tudo.{0,20}/g) ?? [])).toEqual([])
    expect(texto).toContain(frase)
    expect(texto).toContain('Como a VITFIX trabalha: faz-tudo')
  })
})

describe('bloc « urgence » : accord de « urgente »', () => {
  /** Les deux services au pluriel : « urgente » n'y suit jamais un pluriel. */
  const NO_PLURAL: Record<string, string> = {
    pladur: 'um profissional de pladur urgente',
    'estores-portoes': 'um profissional de estores e portões automáticos com urgência',
  }
  /** Un métier ou un ouvrage joint à une activité (« Pedreiro e Alvenaria ») : l'urgence porte sur le professionnel. Les autres gardent leur nom. */
  const NOME_DUPLO: Record<string, string> = {
    telhador: 'um profissional de telhados com urgência',
    pedreiro: 'um pedreiro urgente',
    jardineiro: 'um jardineiro urgente',
  }

  it('noms finissant par « s » : ces deux pluriels et « Poda e Abate de Árvores », où « urgente » s’accorde avec « abate »', () => {
    expect(SERVICES.filter((s) => s.name.endsWith('s')).map((s) => s.slug)).toEqual(['pladur', 'poda-arvores', 'estores-portoes'])
  })

  it.each(SERVICES.map((s) => [s.slug, NO_PLURAL[s.slug] ?? NOME_DUPLO[s.slug] ?? `${s.slug === 'faz-tudo' ? 'faz-tudo' : s.name.toLowerCase()} urgente`]))('%s : « Precisa de %s », hub et page par ville', async (slug, pedido) => {
    const hub = await rendre(HubMetierPage(params(slug)))
    expect(hub.urgencia).toBe(`Precisa de ${pedido}?`)
    expect(hub.mensagens).toContain(`URGÊNCIA! Preciso de ${pedido} perto de mim. Podem vir rapidamente?`)
    const cidade = await rendre(ServiceCityPage(params(`${slug}-porto`)))
    expect(cidade.urgencia).toBe(`Precisa de ${pedido} no Porto?`)
    expect(cidade.mensagens).toContain(`URGÊNCIA! Preciso de ${pedido} no Porto. Podem vir rapidamente?`)
  })

  it('/pt/urgencia/ : « urgentes » après un nom au pluriel, « urgente » après les autres', () => {
    const { container, unmount } = render(UrgenciaPage())
    const etiquetas = Array.from(container.querySelectorAll('a[href$="#urgencia"] span')).map((e) => limpo(e.textContent)).filter((t) => t.includes('urgente'))
    unmount()
    expect(etiquetas).toEqual(SERVICES.map((s) => `${s.name} ${s.slug in NO_PLURAL ? 'urgentes' : 'urgente'}`))
  })
})
