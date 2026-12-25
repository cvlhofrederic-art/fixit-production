// tests/seo/porto-interface-langue.test.tsx
//
// Interface commune des pages Porto NL et ES (sitemap 3) dans la langue de la page. L'en-tête et le pied
// (components/common/Header.tsx, Footer.tsx) lisaient le dictionnaire anglais en néerlandais et en espagnol, alors que
// locales/nl.json et locales/es.json traduisent cette interface ; l'indicateur de langue du pied affichait
// « 🇵🇹 Português » sur toutes les pages qui ne sont pas françaises ; les pages NL et ES demandaient l'image de partage
// anglaise ; le fil d'Ariane des pages investisseurs s'annonçait « Breadcrumb ». Les hubs /nl/ et /es/ n'affichent ni
// en-tête ni pied (components/common/ConditionalLayout.tsx) : seules leurs pages investisseurs les montrent.

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { act, render } from '@testing-library/react'

// next.config.ts déclare trailingSlash: true ; next/link lit cette variable pour normaliser les href rendus.
vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

const etat = vi.hoisted(() => ({ images: [] as unknown[] }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  notFound: () => { throw new Error('notFound') },
}))

// Visiteur non connecté : l'en-tête lit la session locale.
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: null } }),
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      signOut: async () => ({ error: null }),
    },
  },
}))

// Route /api/og : l'élément passé à ImageResponse est gardé pour en lire le texte ; polices indisponibles (la route
// retombe alors sur la police par défaut, sans réseau).
vi.mock('next/og', () => ({
  ImageResponse: class {
    constructor(element: unknown) {
      etat.images.push(element)
    }
  },
}))
vi.mock('@/lib/seo/og-polices', () => ({
  chargerPoliceOg: async () => { throw new Error('polices indisponibles') },
}))

import Header from '@/components/common/Header'
import Footer from '@/components/common/Footer'
import InvestorPageTemplate from '@/components/investor/InvestorPageTemplate'
import { LanguageProvider, traducteurPour } from '@/lib/i18n/context'
import { dictionaries } from '@/lib/i18n/dictionnaires'
import type { Locale } from '@/lib/i18n/config'
import { GET as imageDePartage } from '@/app/api/og/route'
import { metadata as metadataHubNl } from '@/app/nl/page'
import { metadata as metadataHubEs } from '@/app/es/page'
import { generateMetadata as metadataPageNl } from '@/app/nl/[slug]/page'
import { generateMetadata as metadataPageEs } from '@/app/es/[slug]/page'
import { FR_INVESTOR_PAGES, NL_INVESTOR_PAGES, ES_INVESTOR_PAGES } from '@/lib/data/investor-pages-data'
import en from '@/locales/en.json'
import nl from '@/locales/nl.json'
import es from '@/locales/es.json'

type Metadonnees = Awaited<ReturnType<typeof metadataPageNl>>

/** Clés « a.b.c » d'un dictionnaire et leurs valeurs. */
function aplatir(objet: Record<string, unknown>, prefixe = ''): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(objet).flatMap(([cle, valeur]) =>
      valeur && typeof valeur === 'object' && !Array.isArray(valeur)
        ? Object.entries(aplatir(valeur as Record<string, unknown>, `${prefixe}${cle}.`))
        : [[`${prefixe}${cle}`, valeur]],
    ),
  )
}

/** URL de l'image de partage déclarée par des métadonnées. */
function urlImage(metadonnees: Metadonnees): string {
  return String((metadonnees.openGraph?.images as Array<{ url: string }>)[0].url)
}

/** Texte de l'image de partage que la route /api/og dessine pour une URL. */
async function texteImage(url: string): Promise<string> {
  etat.images.length = 0
  await imageDePartage(new Request(url))
  expect(etat.images).toHaveLength(1)
  const { container, unmount } = render(etat.images[0] as React.ReactElement)
  const texte = container.textContent ?? ''
  unmount()
  return texte
}

const INTERFACE: Record<Locale, { connexion: string; simulateur: string; copyright: string; indicateur: string }> = {
  fr: { connexion: 'Se connecter', simulateur: '🧮 Simulateur de devis', copyright: '© 2026 VITFIX - Tous droits réservés', indicateur: '🇫🇷 Français' },
  pt: { connexion: 'Entrar', simulateur: '🧮 Simulador de orçamento', copyright: '© 2026 VITFIX - Todos os direitos reservados', indicateur: '🇵🇹 Português' },
  en: { connexion: 'Sign in', simulateur: '🧮 Quote calculator', copyright: '© 2026 VITFIX - All rights reserved', indicateur: '🇬🇧 English' },
  nl: { connexion: 'Inloggen', simulateur: '🧮 Offertecalculator', copyright: '© 2026 VITFIX - Alle rechten voorbehouden', indicateur: '🇳🇱 Nederlands' },
  es: { connexion: 'Iniciar sesión', simulateur: '🧮 Calculadora de presupuestos', copyright: '© 2026 VITFIX - Todos los derechos reservados', indicateur: '🇪🇸 Español' },
}

const IMAGE = {
  nl: {
    hub: metadataHubNl as Metadonnees,
    metadonnees: metadataPageNl,
    pages: NL_INVESTOR_PAGES,
    textes: ['Geverifieerde vakmensen · Reactie in 2 uur', 'Vind en boek uw vakman online', 'Geverifieerde en verzekerde vakmensen in uw buurt.', 'Gratis offerte', 'Reactie 2 uur', 'Boeken in 2 klikken', 'Wat heeft u nodig?', 'Waar? (stad)', 'Vind een vakman'],
  },
  es: {
    hub: metadataHubEs as Metadonnees,
    metadonnees: metadataPageEs,
    pages: ES_INVESTOR_PAGES,
    textes: ['Profesionales verificados · Respuesta en 2h', 'Encuentre y reserve su profesional en línea', 'Profesionales verificados y asegurados, cerca de usted.', 'Presupuesto gratis', 'Respuesta 2h', 'Reserve en 2 clics', '¿Qué necesita?', '¿Dónde? (ciudad)', 'Buscar profesional', 'Oporto · Tâmega e Sousa · Portugal'],
  },
}

describe('Pages Porto NL et ES : interface commune dans la langue de la page', () => {
  it('dictionnaires NL et ES : les traductions de locales/nl.json et es.json, l’anglais pour toute clé absente ou vide', () => {
    const anglais = aplatir(en)
    for (const [langue, partiel] of [['nl', nl], ['es', es]] as const) {
      const complet = aplatir(dictionaries[langue])
      expect(Object.keys(anglais).filter((cle) => !(cle in complet)), langue).toEqual([])
      for (const [cle, valeur] of Object.entries(aplatir(partiel))) {
        expect(complet[cle], `${langue} ${cle}`).toBe(valeur === '' ? anglais[cle] : valeur)
      }
    }
    expect(traducteurPour('nl')('nav.login')).toBe('Inloggen')
    expect(traducteurPour('es')('footer.terms')).toBe('Términos y condiciones')
    // Clé que nl.json ne traduit pas : la valeur anglaise, comme avant.
    expect(traducteurPour('nl')('contact.title')).toBe(traducteurPour('en')('contact.title'))
    expect(dictionaries.en).toBe(en)
  })

  it('en-tête et pied dans la langue de la page ; l’indicateur de langue du pied dit la langue de la page', async () => {
    for (const [locale, attendu] of Object.entries(INTERFACE) as Array<[Locale, (typeof INTERFACE)[Locale]]>) {
      const { container, unmount } = render(
        <LanguageProvider initialLocale={locale}>
          <Header />
          <Footer />
        </LanguageProvider>,
      )
      await act(async () => { await Promise.resolve() })
      const entete = container.querySelector('header')?.textContent ?? ''
      const pied = container.querySelector('footer')?.textContent ?? ''
      expect(entete, locale).toContain(attendu.connexion)
      expect(entete, locale).toContain(attendu.simulateur)
      expect(pied, locale).toContain(attendu.copyright)
      expect(pied, locale).toContain(attendu.indicateur)
      for (const [autre, textes] of Object.entries(INTERFACE)) {
        if (autre !== locale) expect(pied, `${locale} : ${textes.indicateur}`).not.toContain(textes.indicateur)
      }
      unmount()
    }
  })

  it('image de partage des pages NL et ES dans leur langue', async () => {
    for (const [locale, { hub, metadonnees, pages, textes }] of Object.entries(IMAGE)) {
      const urls = [urlImage(hub)]
      for (const page of pages) urls.push(urlImage(await metadonnees({ params: Promise.resolve({ slug: page.slug }) })))
      expect(new Set(urls), locale).toEqual(new Set([`https://vitfix.io/api/og/?locale=${locale}`]))
      const texte = await texteImage(urls[0])
      for (const attendu of textes) expect(texte, `${locale} : ${attendu}`).toContain(attendu)
    }
  })

  it('fil d’Ariane des pages investisseurs annoncé dans la langue de la page', () => {
    const libelles = [[FR_INVESTOR_PAGES, "Fil d'Ariane"], [NL_INVESTOR_PAGES, 'Kruimelpad'], [ES_INVESTOR_PAGES, 'Ruta de navegación']] as const
    for (const [pages, libelle] of libelles) {
      for (const page of pages) {
        const { container, unmount } = render(<InvestorPageTemplate page={page} />)
        const navigations = [...container.querySelectorAll('nav')].map((nav) => nav.getAttribute('aria-label'))
        expect(navigations, page.slug).toContain(libelle)
        expect(navigations, page.slug).not.toContain('Breadcrumb')
        unmount()
      }
    }
  })
})
