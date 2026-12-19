// tests/seo/porto-bloc-urgence-langue.test.tsx
//
// Pages Porto du sitemap 3 (app/sitemap/[id]/route.ts, investorAndIntlPages) : le bloc d'urgence
// (components/en/EmergencyBlock.tsx) parle la langue de la page. Avant ce correctif, les pages investisseurs FR
// (components/investor/InvestorPageTemplate.tsx) l'affichaient tout en anglais (« Need Emergency Help? », « Urgent home
// repair issue? », « WhatsApp Us », « Call Now »), faute de libellés français, et les pages NL et ES, hubs /nl/ et /es/
// compris, y glissaient le type de service anglais « home repair » (« Dringend home repair probleem? », « Problema urgente
// de home repair? »). Les textes attendus sont écrits ici en toutes lettres : le test ne relit pas les libellés du composant.
// Les pages anglaises gardent leur bloc anglais, et leur zone de couverture ne fabrique plus de pluriel à partir du type de
// service (« property maintenances », « handymans », « english speaking plumbers »).

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

// next.config.ts déclare trailingSlash: true ; next/link lit cette variable pour normaliser les href rendus.
vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/',
  notFound: () => { throw new Error('notFound') },
}))

import InvestorPageTemplate from '@/components/investor/InvestorPageTemplate'
import NlHubPage from '@/app/nl/page'
import EsHubPage from '@/app/es/page'
import EnHubPage from '@/app/en/page'
import EnServicePage from '@/app/en/[slug]/page'
import { FR_INVESTOR_PAGES, NL_INVESTOR_PAGES, ES_INVESTOR_PAGES } from '@/lib/data/investor-pages-data'
import { EN_SERVICE_PAGES } from '@/lib/data/en-services-data'

type Bloc = { titre: string; texte: string; boutons: string[]; messageWhatsApp: string }

const ATTENDU: Record<'fr' | 'nl' | 'es' | 'en', Bloc> = {
  fr: {
    titre: "Besoin d'une aide urgente ?",
    texte: 'Une réparation urgente ? Obtenez une aide immédiate par WhatsApp ou par téléphone.',
    boutons: ['WhatsApp', 'Appeler'],
    messageWhatsApp: "Bonjour VITFIX, j'ai besoin d'une aide urgente pour une réparation à Porto. Pouvez-vous envoyer quelqu'un ?",
  },
  nl: {
    titre: 'Dringende hulp nodig?',
    texte: 'Een dringende reparatie? Krijg direct hulp via WhatsApp of telefoon.',
    boutons: ['WhatsApp', 'Bellen'],
    messageWhatsApp: 'Hallo VITFIX, ik heb dringend hulp nodig bij een reparatie in Porto. Kunnen jullie iemand sturen?',
  },
  es: {
    titre: '¿Necesitas ayuda urgente?',
    texte: '¿Una reparación urgente? Obtén ayuda inmediata por WhatsApp o teléfono.',
    boutons: ['WhatsApp', 'Llamar'],
    messageWhatsApp: 'Hola VITFIX, necesito ayuda urgente con una reparación en Oporto. ¿Pueden enviar a alguien?',
  },
  en: {
    titre: 'Need Emergency Help?',
    texte: 'Urgent home repair issue? Get immediate help via WhatsApp or phone.',
    boutons: ['WhatsApp Us', 'Call Now'],
    messageWhatsApp: 'Hi VITFIX, I need emergency help with home repair in Porto. Can you send someone?',
  },
}

/** Le bloc d'urgence rendu (le seul conteneur stylé qui porte un lien WhatsApp) : titre, texte, boutons, message prérempli. */
function blocUrgence(container: HTMLElement): Bloc {
  const blocs = [...container.querySelectorAll('div[style]')].filter((div) => div.querySelector('a[href^="https://wa.me/"]'))
  expect(blocs).toHaveLength(1)
  const liens = [...blocs[0].querySelectorAll('a')]
  const whatsapp = liens.find((a) => a.getAttribute('href')?.startsWith('https://wa.me/'))
  if (!whatsapp) throw new Error('lien WhatsApp introuvable')
  return {
    titre: blocs[0].querySelector('h3')?.textContent ?? '',
    texte: blocs[0].querySelector('p')?.textContent ?? '',
    boutons: liens.map((a) => (a.textContent ?? '').trim()),
    messageWhatsApp: new URL(whatsapp.getAttribute('href') ?? '').searchParams.get('text') ?? '',
  }
}

/** Rend un élément, lit son bloc d'urgence, puis le démonte. */
function lireBloc(element: React.ReactElement): Bloc {
  const { container, unmount } = render(element)
  const bloc = blocUrgence(container)
  unmount()
  return bloc
}

describe('bloc d’urgence des pages Porto du sitemap 3 : dans la langue de chaque page', () => {
  it('pages investisseurs FR, NL et ES : titre, texte, boutons et message WhatsApp dans la langue de la page', () => {
    const pages = [...FR_INVESTOR_PAGES, ...NL_INVESTOR_PAGES, ...ES_INVESTOR_PAGES]
    expect(pages.map((page) => page.locale).join(' ')).toBe('fr fr fr fr nl nl nl nl es es es es')
    const lus = pages.map((page) => [page.canonicalPath, lireBloc(<InvestorPageTemplate page={page} />)])
    expect(lus).toEqual(pages.map((page) => [page.canonicalPath, ATTENDU[page.locale]]))
  })

  it('hubs /nl/ et /es/ : le même bloc, en néerlandais et en espagnol', () => {
    expect([lireBloc(<NlHubPage />), lireBloc(<EsHubPage />)]).toEqual([ATTENDU.nl, ATTENDU.es])
  })

  it('hub /en/ et pages de service anglaises : le bloc reste en anglais', async () => {
    expect(lireBloc(<EnHubPage />)).toEqual(ATTENDU.en)
    const lus: Array<[string, Pick<Bloc, 'titre' | 'boutons'>]> = []
    for (const page of EN_SERVICE_PAGES) {
      const { titre, boutons } = lireBloc(await EnServicePage({ params: Promise.resolve({ slug: page.slug }) }))
      lus.push([page.slug, { titre, boutons }])
    }
    expect(lus).toEqual(
      EN_SERVICE_PAGES.map((page) => [
        page.slug,
        { titre: page.isEmergency ? 'Get Help Right Now' : 'Need Emergency Help?', boutons: ['WhatsApp Us', 'Call Now'] },
      ]),
    )
  })

  it('zone de couverture des pages anglaises : « Our verified professionals », sans pluriel fabriqué à partir du type de service', async () => {
    const fautes: string[] = []
    for (const page of EN_SERVICE_PAGES) {
      const { container, unmount } = render(await EnServicePage({ params: Promise.resolve({ slug: page.slug }) }))
      if (!(container.textContent ?? '').includes('Our verified professionals serve the following areas:')) fautes.push(page.slug)
      unmount()
    }
    expect(EN_SERVICE_PAGES).toHaveLength(9)
    expect(fautes).toEqual([])
  })
})
