// tests/components/references-chantiers-sans-promesse.test.tsx
//
// Références chantiers (CarnetDeVisiteSection) : l'écran promettait une publication qui n'a jamais lieu.
// Relevé de la production du 15/12/2026 : profiles_artisan n'a pas de colonne portfolio_photos, la fiche publique ne
// lit pas les références (lib/fiche-publique.ts) et aucun module d'appels d'offres ne s'en sert. Les références restent
// dans l'espace pro : leurs fiches (titre, catégorie, lien) dans le stockage du navigateur et son miroir du compte, les
// photos dans le seau privé du stockage, ouvertes par un lien signé.
// Décision de Frédéric du 18/12/2026 (voie b) : corriger les textes, en français et en portugais, sur les deux écrans
// de la carte, l'écran V5 (artisan et société BTP) et l'ancien écran (conciergerie, gestionnaire). Le lien vers la
// fiche reste. Rendus avec les vrais fichiers locales/fr.json et locales/pt.json (LanguageProvider).

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
}))
vi.mock('next/image', async () => {
  const { createElement } = await import('react')
  return { default: ({ src, alt }: { src?: string; alt?: string }) => createElement('img', { src, alt }) }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from 'sonner'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import CarnetDeVisiteSection from '@/components/dashboard/CarnetDeVisiteSection'
import ReferencesFinal from '@/components/dashboard/final/referencias/ReferencesFinal'
import { toutOuvrir } from '../helpers/ecran-final'

const ARTISAN = {
  id: 'art-1', user_id: 'usr-1', company_name: 'Construções Ribeiro, Lda', slug: 'construcoes-ribeiro', categories: [],
} as unknown as Artisan
const REALISATIONS = [
  { id: '1', url: 'https://example.com/moradia.jpg', title: 'Moradia em Gaia', category: 'Neuf', uploadedAt: '2025-06-01T10:00:00Z' },
]

// Promesses refusées partout dans l'écran : visibilité ou publication, effet sur les candidatures aux appels d'offres.
// « public » et « público » (lien vers le profil public) restent admis.
const PROMESSES = [
  /\bvisibles?\b/i, /publi(?:er|é)/i, /valorisent/i, /appels d.offres/i,
  /vis[ií]ve(?:l|is)\b/i, /publica/i, /valorizam/i, /concursos/i,
]
const promessesAffichees = () => PROMESSES.filter((motif) => motif.test(document.body.textContent ?? '')).map(String)

/** Texte entier d'un élément, espaces regroupées : un ajout dans l'encadré fait échouer la comparaison. */
const texteEntier = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim()

const laisserPasser = () => act(async () => { await new Promise((fin) => setTimeout(fin, 30)) })

async function afficher(orgRole: 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire', locale: 'fr' | 'pt') {
  localStorage.setItem('fixit_portfolio_art-1', JSON.stringify(REALISATIONS))
  const rendu = render(<LanguageProvider initialLocale={locale}><CarnetDeVisiteSection artisan={ARTISAN} orgRole={orgRole} /></LanguageProvider>)
  await laisserPasser()
  return rendu
}

/** Ouvre le formulaire d'ajout comme le fait le choix d'une photo (aperçu local simulé). */
async function choisirUnePhoto(container: HTMLElement) {
  const urlObjet = URL as unknown as { createObjectURL?: (objet: Blob) => string }
  const creerUrlOrigine = urlObjet.createObjectURL
  urlObjet.createObjectURL = () => 'blob:http://localhost/apercu'
  try {
    const champFichier = container.querySelector<HTMLInputElement>('input[type="file"]')!
    await act(async () => { fireEvent.change(champFichier, { target: { files: [new File(['x'], 'moradia-gaia.jpg', { type: 'image/jpeg' })] } }) })
  } finally {
    urlObjet.createObjectURL = creerUrlOrigine
  }
}

beforeEach(() => { localStorage.clear() })
afterEach(() => {
  localStorage.clear()
  document.cookie = 'locale=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
})

describe('Références chantiers, écran V5 (artisan et société BTP) : aucune publication promise', () => {
  const ATTENDU = {
    fr: { astuce: '💡 Ces références restent dans votre espace pro : elles n\'apparaissent pas sur votre profil entreprise.', lien: 'profil entreprise' },
    pt: { astuce: '💡 Estas referências ficam no seu espaço profissional: não aparecem no seu perfil de empresa.', lien: 'perfil de empresa' },
  } as const

  for (const orgRole of ['artisan', 'pro_societe'] as const) {
    for (const locale of ['fr', 'pt'] as const) {
      it(`${orgRole}, ${locale} : l'astuce dit que les références restent dans l'espace pro, le lien vers la fiche reste`, async () => {
        const { container } = await afficher(orgRole, locale)
        expect(screen.getByText('Moradia em Gaia')).toBeInTheDocument()
        expect(texteEntier(container.querySelector('.v5-al'))).toBe(ATTENDU[locale].astuce)
        expect(screen.getByRole('link', { name: ATTENDU[locale].lien })).toBeInTheDocument()
        expect(promessesAffichees()).toEqual([])
      })
    }
  }
})

describe('Références de chantier, design final (société BTP) : aucune publication promise', () => {
  const ATTENDU = {
    fr: { astuce: "Ces références restent dans votre espace pro : elles n'apparaissent pas sur votre profil public.", lien: 'profil public' },
    pt: { astuce: 'Estas referências ficam no seu espaço profissional: não aparecem no seu perfil público.', lien: 'perfil público' },
  } as const

  it.each([['fr', true], ['fr', false], ['pt', true], ['pt', false]] as const)('%s, avec des références : %s', async (locale, remplie) => {
    if (remplie) localStorage.setItem('fixit_portfolio_art-1', JSON.stringify(REALISATIONS))
    render(<LanguageProvider initialLocale={locale}><ReferencesFinal artisan={{ ...ARTISAN, fiche_societe_id: 'fiche-societe', conditions_intervention: null } as Artisan} droits={toutOuvrir} aller={() => {}} /></LanguageProvider>)
    await laisserPasser()
    const lien = screen.getByRole('link', { name: ATTENDU[locale].lien })
    expect(texteEntier(lien.closest('p'))).toContain(ATTENDU[locale].astuce)
    expect(screen.queryAllByRole('figure')).toHaveLength(remplie ? 1 : 0)
    expect(promessesAffichees()).toEqual([])
  })
})

describe('Références chantiers, ancien écran (conciergerie, gestionnaire) : aucune publication promise', () => {
  const ATTENDU = {
    fr: {
      sousTitre: 'Vos réalisations — montrez votre savoir-faire',
      astuce: '💡 Ces photos restent dans votre espace pro : elles n\'apparaissent pas sur votre profil public →',
      lien: 'profil public →',
      bouton: '✅ Ajouter la réalisation',
    },
    pt: {
      sousTitre: 'As suas realizações: mostre a qualidade do seu trabalho',
      astuce: '💡 Estas fotos ficam no seu espaço profissional: não aparecem no seu perfil público →',
      lien: 'perfil público →',
      bouton: '✅ Adicionar a realização',
    },
  } as const

  for (const orgRole of ['pro_conciergerie', 'pro_gestionnaire'] as const) {
    for (const locale of ['fr', 'pt'] as const) {
      it(`${orgRole}, ${locale} : sous-titre, astuce et bouton du formulaire sans promesse de publication`, async () => {
        const { container } = await afficher(orgRole, locale)
        expect(screen.getByText(ATTENDU[locale].sousTitre)).toBeInTheDocument()
        expect(texteEntier(container.querySelector('.v22-alert'))).toBe(ATTENDU[locale].astuce)
        expect(screen.getByRole('link', { name: ATTENDU[locale].lien })).toBeInTheDocument()
        expect(promessesAffichees()).toEqual([])

        await choisirUnePhoto(container)
        expect(screen.getByRole('button', { name: ATTENDU[locale].bouton })).toBeInTheDocument()
        expect(promessesAffichees()).toEqual([])
      })
    }
  }
})

// Un ajout faisait deux appels à /api/upload : la photo, puis un appel sans fichier pour l'inscrire dans
// profiles_artisan.portfolio_photos, colonne absente de la production. La route exige un fichier avant de lire `field`
// (app/api/upload/route.ts) : ce second appel répondait toujours 400 « Fichier manquant », après avoir consommé un des
// 20 envois par minute de la limite, et le formulaire l'attendait avant de se refermer. Un ajout = un seul envoi.
// Un envoi refusé (réponse en erreur) refermait le formulaire et vidait les champs sans rien ranger ni rien dire ; un
// envoi en panne (réseau, réponse illisible) laissait le formulaire ouvert, sans message. Désormais, dans les deux cas,
// message d'erreur et formulaire gardé, pour réessayer sans tout ressaisir.
describe('Références chantiers : un ajout, un seul envoi à /api/upload', () => {
  const URL_DEPOSEE = 'https://projet.supabase.co/storage/v1/object/sign/artisan-documents/portfolio/art-1/photo.jpg?token=t'
  const envoisUpload = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url) === '/api/upload')

  // L'aperçu de la photo choisie est recalculé à chaque rendu : URL.createObjectURL reste simulée pendant tout le test
  // (choisirUnePhoto remet celle-ci en partant).
  let creerUrlOrigine: ((objet: Blob) => string) | undefined
  beforeEach(() => {
    const urlObjet = URL as unknown as { createObjectURL?: (objet: Blob) => string }
    creerUrlOrigine = urlObjet.createObjectURL
    urlObjet.createObjectURL = () => 'blob:http://localhost/apercu'
    vi.mocked(toast.error).mockClear()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/upload'
      ? new Response(JSON.stringify({ url: URL_DEPOSEE }), { status: 200 })
      : new Response('{}', { status: 404 }))))
  })
  afterEach(() => {
    (URL as unknown as { createObjectURL?: (objet: Blob) => string }).createObjectURL = creerUrlOrigine
    vi.unstubAllGlobals()
  })

  it.each([
    { orgRole: 'artisan', locale: 'fr', bouton: '✅ Ajouter ce chantier' },
    { orgRole: 'artisan', locale: 'pt', bouton: '✅ Adicionar esta obra' },
    { orgRole: 'pro_societe', locale: 'fr', bouton: '✅ Ajouter ce chantier' },
    { orgRole: 'pro_societe', locale: 'pt', bouton: '✅ Adicionar esta obra' },
    { orgRole: 'pro_conciergerie', locale: 'fr', bouton: '✅ Ajouter la réalisation' },
    { orgRole: 'pro_conciergerie', locale: 'pt', bouton: '✅ Adicionar a realização' },
    { orgRole: 'pro_gestionnaire', locale: 'fr', bouton: '✅ Ajouter la réalisation' },
    { orgRole: 'pro_gestionnaire', locale: 'pt', bouton: '✅ Adicionar a realização' },
  ] as const)('$orgRole, $locale : la photo seule, puis la référence rangée et le formulaire refermé', async ({ orgRole, locale, bouton }) => {
    const { container } = await afficher(orgRole, locale)
    await choisirUnePhoto(container)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: bouton })) })
    // Le bouton change de libellé dès l'envoi : la fin, c'est le formulaire refermé (champ du titre disparu).
    await waitFor(() => expect(screen.queryByDisplayValue('moradia gaia')).not.toBeInTheDocument())

    const envois = envoisUpload()
    expect(envois).toHaveLength(1)
    expect((envois[0][1]?.body as FormData).get('file')).toBeInstanceOf(File)
    const rangees = JSON.parse(localStorage.getItem('fixit_portfolio_art-1') ?? '[]') as Array<{ url: string }>
    expect(rangees.map((r) => r.url)).toEqual([URL_DEPOSEE, REALISATIONS[0].url])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    { orgRole: 'artisan', locale: 'fr', bouton: '✅ Ajouter ce chantier', panne: false, message: '❌ Erreur upload photo' },
    { orgRole: 'pro_societe', locale: 'pt', bouton: '✅ Adicionar esta obra', panne: false, message: '❌ Erro ao enviar foto' },
    { orgRole: 'pro_societe', locale: 'fr', bouton: '✅ Ajouter ce chantier', panne: true, message: '❌ Erreur upload photo' },
    { orgRole: 'pro_conciergerie', locale: 'fr', bouton: '✅ Ajouter la réalisation', panne: false, message: '❌ Erreur upload photo' },
    { orgRole: 'pro_gestionnaire', locale: 'pt', bouton: '✅ Adicionar a realização', panne: true, message: '❌ Erro ao enviar foto' },
  ] as const)('$orgRole, $locale, envoi en échec (panne réseau : $panne) : message, formulaire gardé, rien de rangé', async ({ orgRole, locale, bouton, panne, message }) => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      if (panne) throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify({ error: 'Trop de requêtes' }), { status: 429 })
    }))
    const { container } = await afficher(orgRole, locale)
    await choisirUnePhoto(container)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: bouton })) })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message))

    expect(screen.getByDisplayValue('moradia gaia')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: bouton })).toBeEnabled()
    expect(JSON.parse(localStorage.getItem('fixit_portfolio_art-1') ?? '[]')).toEqual(REALISATIONS)
  })
})
