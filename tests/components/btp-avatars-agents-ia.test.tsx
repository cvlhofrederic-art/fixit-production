// tests/components/btp-avatars-agents-ia.test.tsx
//
// Avatars des agents IA du logiciel BTP Pro (30/11/2026, images fournies par Frédéric, « uniquement pour BTP Pro PT et
// FR ») : Max, Alfredo, Fixy, Léa, Tempo ont leurs propres images (lib/btp/agents/avatars.ts).
// - fichiers : WebP 256 × 256, légers, servis depuis public/images/agents-btp/ ;
// - écrans partagés avec l'artisan : la bulle Fixy et Léa (Comptabilité, onglet « Assistant IA ») prennent l'avatar
//   du BTP pour une société seulement ; l'artisan garde les siens (règle n° 1) ;
// - syndic, Administrateur judiciaire et copropriétaire gardent leurs avatars.
// La page de chaque agent (rubrique « Agents IA ») est couverte dans btp-agents-ia.test.tsx.

import React from 'react'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', () => ({
  useLocale: () => etat.locale,
  useTranslation: () => ({ t: (cle: string) => cle, locale: etat.locale }),
}))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-de-test' } } }) } },
}))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: vi.fn(async () => new Response(JSON.stringify({ success: false, clients: [] }), { status: 200 })),
}))

import { AVATARS_AGENTS_BTP } from '@/lib/btp/agents/avatars'
import { AGENTS_BTP } from '@/lib/btp/agents/agents'
import { FixyAvatar, LeaAvatar } from '@/components/common/RobotAvatars'
import AiChatBot from '@/components/chat/AiChatBot'
import ComptabiliteSection from '@/components/dashboard/ComptabiliteSection'
import type { Artisan, Booking, Service } from '@/lib/types'

const racine = process.cwd()

beforeEach(() => {
  etat.locale = 'fr'
  localStorage.clear()
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({}) })))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Largeur et hauteur d'un WebP avec perte (fragment « VP8 »), lues dans l'en-tête. */
function dimensionsWebp(octets: Buffer): [number, number] {
  expect(octets.toString('ascii', 0, 4)).toBe('RIFF')
  expect(octets.toString('ascii', 8, 12)).toBe('WEBP')
  expect(octets.toString('ascii', 12, 16)).toBe('VP8 ')
  return [octets.readUInt16LE(26) & 0x3fff, octets.readUInt16LE(28) & 0x3fff]
}

describe('avatars du BTP Pro : les fichiers', () => {
  it('un avatar par agent, dans public/images/agents-btp/ (Fixy : seconde image, nouveau nom de fichier)', () => {
    expect(AVATARS_AGENTS_BTP).toEqual({
      fixy: '/images/agents-btp/fixy-v2.webp',
      max: '/images/agents-btp/max.webp',
      lea: '/images/agents-btp/lea.webp',
      alfredo: '/images/agents-btp/alfredo.webp',
      tempo: '/images/agents-btp/tempo.webp',
    })
  })

  it('aucun fichier orphelin dans le dossier (l’image remplacée est retirée)', () => {
    const ordre = (a: string, b: string) => a.localeCompare(b)
    // Fichiers cachés et vignettes que Windows ou macOS déposent en local ignorés ; tout le reste compte (un original JPG
    // oublié dans le dossier ferait échouer).
    const systeme = new Set(['Thumbs.db', 'desktop.ini'])
    const fichiers = readdirSync(join(racine, 'public/images/agents-btp'))
      .filter((nom) => !nom.startsWith('.') && !systeme.has(nom))
      .sort(ordre)
    const utilises = Object.values(AVATARS_AGENTS_BTP).map((src) => src.replace('/images/agents-btp/', '')).sort(ordre)
    expect(fichiers).toEqual(utilises)
  })

  it.each([...AGENTS_BTP])('%s : WebP 256 × 256 de moins de 20 Ko', (agent) => {
    const octets = readFileSync(join(racine, 'public', AVATARS_AGENTS_BTP[agent]))
    expect(dimensionsWebp(octets)).toEqual([256, 256])
    expect(octets.length).toBeLessThan(20_000)
  })
})

describe('avatars communs : image habituelle sans `src`', () => {
  it('Fixy et Léa gardent leur image par défaut ; `src` la remplace', () => {
    render(<><FixyAvatar /><LeaAvatar /><FixyAvatar src="/autre-fixy.webp" /><LeaAvatar src="/autre-lea.webp" /></>)
    expect([...document.querySelectorAll('img')].map((img) => img.getAttribute('src')))
      .toEqual(['/fixy-avatar.webp', '/lea-avatar.webp', '/autre-fixy.webp', '/autre-lea.webp'])
  })
})

describe('bulle Fixy du tableau de bord (partagée artisan / société)', () => {
  const artisan = { id: 'fiche-fixy', company_name: 'Exemple' } as unknown as Artisan

  function ouvrirFixy(avatarFixy?: string) {
    render(
      <AiChatBot
        artisan={artisan} bookings={[]} services={[]} availability={[]} dayServices={{}} absences={[]}
        onCreateRdv={vi.fn()} onCreateDevis={vi.fn()} onNavigate={vi.fn()} avatarFixy={avatarFixy}
      />,
    )
  }
  const imagesDeFixy = () => [...document.querySelectorAll('img[alt^="Fixy"]')].map((img) => img.getAttribute('src'))

  it.each(['fr', 'pt'] as const)('société (%s) : bouton, en-tête et messages avec l’avatar du BTP', async (langue) => {
    etat.locale = langue
    ouvrirFixy(AVATARS_AGENTS_BTP.fixy)
    const bouton = await screen.findByTitle(langue === 'pt' ? 'Fixy, o seu assistente' : 'Fixy — votre assistant')
    expect(imagesDeFixy()).toEqual(['/images/agents-btp/fixy-v2.webp'])
    fireEvent.keyDown(bouton, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    // En-tête de la fenêtre (et premier message s'il y en a un) : toujours le même avatar.
    expect(imagesDeFixy().length).toBeGreaterThanOrEqual(1)
    expect(new Set(imagesDeFixy())).toEqual(new Set(['/images/agents-btp/fixy-v2.webp']))
  })

  it('artisan (sans avatar transmis) : son Fixy habituel', async () => {
    ouvrirFixy()
    fireEvent.keyDown(await screen.findByTitle('Fixy — votre assistant'), { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    expect(new Set(imagesDeFixy())).toEqual(new Set(['/fixy-avatar.webp']))
  })
})

describe('Léa dans la Comptabilité (partagée artisan / société)', () => {
  const bookings = [] as unknown as Booking[]
  const artisan = { id: 'fiche-lea', company_name: 'Exemple' } as unknown as Artisan

  async function imagesDeLea(orgRole: 'pro_societe' | 'artisan', langue: 'fr' | 'pt') {
    etat.locale = langue
    render(<ComptabiliteSection bookings={bookings} artisan={artisan} services={[] as Service[]} orgRole={orgRole} />)
    fireEvent.click(await screen.findByRole('button', { name: langue === 'pt' ? 'Assistente IA' : 'Assistant IA' }))
    await waitFor(() => expect(document.querySelectorAll('img[alt^="Léa"]').length).toBeGreaterThan(0))
    return [...document.querySelectorAll('img[alt^="Léa"]')].map((img) => img.getAttribute('src'))
  }

  it.each(['fr', 'pt'] as const)('société (%s) : l’avatar de Léa du BTP', async (langue) => {
    expect(new Set(await imagesDeLea('pro_societe', langue))).toEqual(new Set(['/images/agents-btp/lea.webp']))
  })

  it('artisan : sa Léa habituelle', async () => {
    expect(new Set(await imagesDeLea('artisan', 'fr'))).toEqual(new Set(['/lea-avatar.webp']))
  })
})

describe('les autres logiciels gardent leurs avatars', () => {
  /** Fichiers .ts/.tsx d'un dossier, récursivement. */
  function sources(dossier: string): string[] {
    return readdirSync(join(racine, dossier)).flatMap((nom) => {
      const chemin = join(dossier, nom)
      if (statSync(join(racine, chemin)).isDirectory()) return sources(chemin)
      return /\.tsx?$/.test(nom) ? [chemin] : []
    })
  }

  it('aucun écran du syndic, de l’Administrateur judiciaire ni du copropriétaire ne lit les avatars du BTP', () => {
    const dossiers = [
      'components/syndic-dashboard', 'components/administrateur-judiciaire', 'components/coproprietaire-dashboard',
      'app/(commun)/syndic', 'app/(commun)/administrateur-judiciaire', 'app/(commun)/coproprietaire',
      'lib/syndic', 'lib/administrateur-judiciaire', 'lib/coproprietaire',
    ]
    // Le module (import), sa liste ou le dossier des images : l'un des trois suffit à faire échouer.
    const marques = ['btp/agents/avatars', 'AVATARS_AGENTS_BTP', 'images/agents-btp']
    const fichiers = dossiers.flatMap(sources)
    expect(fichiers.length).toBeGreaterThan(100)
    const fautifs = fichiers.filter((f) => {
      const texte = readFileSync(join(racine, f), 'utf8')
      return marques.some((marque) => texte.includes(marque))
    })
    expect(fautifs).toEqual([])
  })

  it('le syndic v54 garde ses cinq images', () => {
    const syndic = readFileSync(join(racine, 'components/syndic-dashboard/v54/SyndicDashboardV54.tsx'), 'utf8')
    for (const agent of AGENTS_BTP) expect(syndic).toContain(`${agent}: '/${agent}-avatar.png'`)
  })
})
