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
//
// Le propriétaire a précisé le 19/12/2026 : « l'équipe parle portugais français anglais espagnol ». D'où, sur ces pages :
// - les messages WhatsApp préremplis sont dans une langue que l'équipe lit : français sur les pages FR et espagnol sur les
//   pages ES (leur bouton principal était en anglais), anglais sur les pages NL, dont les textes annoncent l'anglais ;
// - les pages ES annoncent l'espagnol et non plus l'anglais ; aucune page ne promet plus de langue pour les devis, factures
//   et rapports, que rien ne confirme (les documents BTP suivent la fiche de la société) ;
// - le bloc espagnol vouvoie, comme le reste des pages ES ; le hub /nl/ annonce « Communicatie in het Engels » ;
// - plus de « Nederlandse Service » ; le badge du hub /es/ affiche « Español » et non « Espa\u00f1ol » (un échappement
//   dans du texte JSX n'est pas interprété) ;
// - pages anglaises : le message WhatsApp du bouton principal et du formulaire de devis donne le service après « Service: »
//   (« Hi VITFIX, I need Plumber in Porto » et « Hi, I need Emergency Home Repair in Porto » avant).

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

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
import QuoteRequestForm from '@/components/en/QuoteRequestForm'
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
    messageWhatsApp: 'Hi VITFIX, I need emergency help with a repair in Porto. Can you send someone?',
  },
  es: {
    titre: '¿Necesita ayuda urgente?',
    texte: '¿Una reparación urgente? Obtenga ayuda inmediata por WhatsApp o teléfono.',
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

// Message prérempli du bouton WhatsApp principal (hors bloc d'urgence) des pages investisseurs et des hubs /nl/ et /es/.
const MESSAGE_PRINCIPAL: Record<'fr' | 'nl' | 'es', string> = {
  fr: "Bonjour VITFIX, j'ai besoin d'aide pour mon bien à Porto",
  nl: 'Hello VITFIX, I need help with my property in Porto',
  es: 'Hola VITFIX, necesito ayuda con mi propiedad en Oporto',
}

// Un service promis en néerlandais, que l'équipe ne parle pas (« Nederlandse Service » avant).
const SERVICE_NEERLANDAIS = /Nederlandstalig|in het Nederlands|Nederlandse (service|communicatie)/i

// Une langue promise pour les devis, factures ou rapports : le mot de document précède la langue dans la même proposition,
// sans « communication » entre les deux (« devis gratuit et communication en français » reste permis). Bornes en \p{L} :
// avec \b, « rapporté » passerait pour « rapport ».
const LANGUE_DES_DOCUMENTS =
  /(?<!\p{L})(devis|factures?|rapports?|documentation|offertes|facturen|rapporten|documentatie|presupuestos|facturas?|informes|documentaci[oó]n)(?!\p{L})(?:(?!communic|comunic)[^.:;]){0,40}(?<!\p{L})(en|in het) (fran[cç]ais|Engels|espa[nñ]ol|ingl[eé]s)(?!\p{L})/iu

/** Rend un élément et renvoie le message prérempli de chacun de ses liens WhatsApp, dans l'ordre du document. */
function messagesWhatsApp(element: React.ReactElement): string[] {
  const { container, unmount } = render(element)
  const messages = [...container.querySelectorAll('a[href^="https://wa.me/"]')].map(
    (a) => new URL(a.getAttribute('href') ?? '').searchParams.get('text') ?? '',
  )
  unmount()
  return messages
}

/** Rend un élément et renvoie son texte. */
function texteRendu(element: React.ReactElement): string {
  const { container, unmount } = render(element)
  const texte = container.textContent ?? ''
  unmount()
  return texte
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
    const textes: Record<string, string> = {}
    for (const page of EN_SERVICE_PAGES) {
      const { titre, texte, boutons } = lireBloc(await EnServicePage({ params: Promise.resolve({ slug: page.slug }) }))
      lus.push([page.slug, { titre, boutons }])
      textes[page.slug] = texte
    }
    expect(lus).toEqual(
      EN_SERVICE_PAGES.map((page) => [
        page.slug,
        { titre: page.isEmergency ? 'Get Help Right Now' : 'Need Emergency Help?', boutons: ['WhatsApp Us', 'Call Now'] },
      ]),
    )
    // « English-speaking » garde sa majuscule dans la phrase mise en minuscules (« Urgent english speaking plumber issue? »
    // avant), avec le trait d'union du reste du site.
    expect([textes['english-speaking-plumber-porto'], textes['english-speaking-electrician-porto']]).toEqual([
      'Urgent English-speaking plumber issue? Get immediate help via WhatsApp or phone.',
      'Urgent English-speaking electrician issue? Get immediate help via WhatsApp or phone.',
    ])
  })

  it('messages WhatsApp préremplis : dans une langue que l’équipe lit, anglais pour les pages NL', () => {
    const pages = [...FR_INVESTOR_PAGES, ...NL_INVESTOR_PAGES, ...ES_INVESTOR_PAGES]
    // Pages investisseurs : bouton principal, puis bloc d'urgence.
    expect(pages.map((page) => [page.canonicalPath, messagesWhatsApp(<InvestorPageTemplate page={page} />)])).toEqual(
      pages.map((page) => [page.canonicalPath, [MESSAGE_PRINCIPAL[page.locale], ATTENDU[page.locale].messageWhatsApp]]),
    )
    // Hubs : bloc d'urgence, puis bouton principal.
    expect([messagesWhatsApp(<NlHubPage />), messagesWhatsApp(<EsHubPage />)]).toEqual([
      [ATTENDU.nl.messageWhatsApp, MESSAGE_PRINCIPAL.nl],
      [ATTENDU.es.messageWhatsApp, MESSAGE_PRINCIPAL.es],
    ])
  })

  it('langues annoncées : celles que parle l’équipe, sans langue promise pour les devis, factures et rapports', () => {
    const pages = [...FR_INVESTOR_PAGES, ...NL_INVESTOR_PAGES, ...ES_INVESTOR_PAGES]
    const [hubNl, hubEs] = [texteRendu(<NlHubPage />), texteRendu(<EsHubPage />)]
    // Un seul toEqual : sur un code fautif, chaque écart apparaît à la fois.
    expect({
      // L'équipe parle espagnol : plus aucune page ES n'annonce l'anglais, et chacune annonce l'espagnol.
      esAnglais: ES_INVESTOR_PAGES.filter((page) => /ingl[eé]s/i.test(JSON.stringify(page))).map((page) => page.slug),
      esSansEspagnol: ES_INVESTOR_PAGES.filter((page) => !JSON.stringify(page).includes('en español')).map((page) => page.slug),
      // L'équipe ne parle pas néerlandais : aucun texte NL, hub compris, ne promet un service en néerlandais.
      nlNeerlandais: [...NL_INVESTOR_PAGES.map((page) => [page.canonicalPath, JSON.stringify(page)]), ['/nl/', hubNl]]
        .filter(([, texte]) => SERVICE_NEERLANDAIS.test(texte))
        .map(([chemin]) => chemin),
      badgeNl: hubNl.includes('Communicatie in het Engels'),
      // Rien ne confirme la langue des documents : aucune des 12 pages ne la promet.
      documents: pages.filter((page) => LANGUE_DES_DOCUMENTS.test(JSON.stringify(page))).map((page) => page.canonicalPath),
      // Badge du hub /es/ : « Español », et non l'échappement brut affiché tel quel (le point de l'expression tient la place
      // de la barre oblique inverse).
      badgeEs: [hubEs.includes('Servicio en Español'), /Espa.u00f1ol/.test(hubEs)],
    }).toEqual({ esAnglais: [], esSansEspagnol: [], nlNeerlandais: [], badgeNl: true, documents: [], badgeEs: [true, false] })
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

  it('pages anglaises : message WhatsApp « I need help in Porto. Service: … », sans type de service glissé dans la phrase', async () => {
    // Bouton principal des pages de service.
    const lus: Array<[string, string[]]> = []
    for (const page of EN_SERVICE_PAGES) {
      lus.push([page.slug, messagesWhatsApp(await EnServicePage({ params: Promise.resolve({ slug: page.slug }) }))])
    }
    expect(lus.map(([slug, messages]) => [slug, messages.filter((message) => message.includes('Service:'))])).toEqual(
      EN_SERVICE_PAGES.map((page) => [page.slug, [`Hi VITFIX, I need help in Porto. Service: ${page.serviceType}`]]),
    )
    // Formulaire de devis (pages de service et page d'urgence) : son lien WhatsApp, affiché quand le site n'a pas pu envoyer
    // la demande, la porte entière ; sa première ligne est lue ici.
    vi.stubGlobal('fetch', async () => new Response(null, { status: 500 }))
    const { container, unmount } = render(<QuoteRequestForm serviceType="Home Repair" serviceName="Emergency Home Repair" isEmergency />)
    fireEvent.change(container.querySelector('textarea') as HTMLTextAreaElement, { target: { value: 'Burst pipe' } })
    fireEvent.click(screen.getByText('Next: Add Photos (Optional)'))
    fireEvent.click(screen.getByText('Next: Your Details'))
    fireEvent.submit(container.querySelector('form') as HTMLFormElement)
    await screen.findByRole('alert')
    vi.unstubAllGlobals()
    const formulaire = [...container.querySelectorAll('a[href^="https://wa.me/"]')].map(
      (a) => (new URL(a.getAttribute('href') ?? '').searchParams.get('text') ?? '').split('\n')[0],
    )
    unmount()
    expect(formulaire).toEqual(['Hi VITFIX, I need help in Porto. Service: Emergency Home Repair'])
    lus.push(['formulaire de devis', formulaire])
    // Plus aucun « I need Plumber », « I need Emergency Home Repair »…
    expect(lus.flatMap(([slug, messages]) => messages.filter((message) => /I need [A-Z]/.test(message)).map((message) => `${slug} : ${message}`))).toEqual([])
  })
})
