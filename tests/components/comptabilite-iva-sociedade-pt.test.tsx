// tests/components/comptabilite-iva-sociedade-pt.test.tsx
//
// Comptabilité (components/dashboard/ComptabiliteSection.tsx, partagée artisan / société BTP) : une société portugaise
// est au regime normal d'IVA, le seuil d'isenção de l'art. 53.º du CIVA ne la concerne pas. La vérification du seuil
// (POST /api/tva/check, qui crée des notifications) ne part donc pas pour elle ; elle part comme avant pour une société
// française et pour un artisan portugais (relecture du 17/11/2026, rapport i18n PT-PT).
// Puis le chiffre d'affaires hors taxe qu'elle envoie (23/12/2026, lib/prix-client.ts) : une demande porte les montants que
// le client a lus, TVA comprise. Le bas de son estimation passait pour le montant hors taxe de l'intervention.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'pt' as 'pt' | 'fr' }))

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-de-test' } } }) } },
}))
vi.mock('@/components/common/RobotAvatars', () => ({ LeaAvatar: () => null }))

import ComptabiliteSection from '@/components/dashboard/ComptabiliteSection'
import type { Artisan, Booking, Service } from '@/lib/types'

// Horloge figée : mardi 17/11/2026, 10 h locale. Un rendez-vous terminé cette année-là : chiffre d'affaires non nul,
// la vérification peut partir.
const MAINTENANT = new Date(2026, 10, 17, 10, 0, 0)
const bookings = [
  { id: 'b1', booking_date: '2026-03-10', status: 'completed', price_ttc: 1230, price_ht: 1000 },
] as unknown as Booking[]
const artisan = { id: 'pro-essai', company_name: 'Essai Lda' } as unknown as Artisan

const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({ ok: true, json: async () => ({}) }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: MAINTENANT })
  localStorage.clear()
  Element.prototype.scrollIntoView = () => {}
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** Rend la section, attend le chargement des réglages d'IVA (premier appel), laisse finir les effets, rend les URL. */
async function appelsApres(orgRole: 'pro_societe' | 'artisan', locale: 'pt' | 'fr', fiche: object = {}, montants: object = {}) {
  etat.locale = locale
  render(<ComptabiliteSection bookings={bookings.map((b) => ({ ...b, ...montants }))} artisan={{ ...artisan, ...fiche }}
    services={[] as Service[]} orgRole={orgRole} />)
  await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === '/api/tva/settings')).toBe(true))
  await act(async () => { await Promise.resolve() })
  return fetchMock.mock.calls
}

describe('Comptabilidade : vérification du seuil d\'IVA', () => {
  it('société portugaise : aucun appel à /api/tva/check', async () => {
    const appels = await appelsApres('pro_societe', 'pt')
    expect(appels.map(([url]) => url)).not.toContain('/api/tva/check')
  })

  it('société française : appel inchangé (pays FR)', async () => {
    const appels = await appelsApres('pro_societe', 'fr')
    const check = appels.find(([url]) => url === '/api/tva/check')
    expect(check).toBeDefined()
    expect(JSON.parse(String(check?.[1]?.body))).toEqual({ ca_ht: 1000, country: 'FR' })
  })

  it('artisan portugais : appel maintenu (pays PT, seuil de l\'art. 53.º)', async () => {
    const appels = await appelsApres('artisan', 'pt')
    const check = appels.find(([url]) => url === '/api/tva/check')
    expect(check).toBeDefined()
    expect(JSON.parse(String(check?.[1]?.body))).toEqual({ ca_ht: 1000, country: 'PT' })
  })
})

/** Chiffres joints à une question posée à Léa. */
async function contexteDeLea(assistant: string) {
  fireEvent.click(screen.getByRole('button', { name: assistant }))
  await act(async () => { window.dispatchEvent(new CustomEvent('lea-ask', { detail: 'Mon chiffre du mois ?' })) })
  const lea = fetchMock.mock.calls.find(([url]) => url === '/api/comptable-ai')
  return JSON.parse(String(lea?.[1]?.body)).financialContext
}

describe('Comptabilité : chiffre d’affaires hors taxe d’une demande', () => {
  // Montant compté en recette : price_ttc, le haut de l'estimation, comme avant.
  it.each([
    ['société en France : la TVA de 20 % retirée', 'fr', { legal_form: 'SARL', language: 'fr' }, { price_ht: 120, price_ttc: 180 }, 150],
    ['société au Portugal : l’IVA de 23 % retirée', 'pt', { legal_form: 'Sociedade por Quotas (Lda.)', language: 'pt' }, { price_ht: 123, price_ttc: 184.5 }, 150],
    ['sans TVA, prestation au seul maximum : le montant payé', 'fr', { legal_form: 'EI', language: 'fr' }, { price_ht: 0, price_ttc: 180 }, 180],
  ] as const)('artisan, %s', async (_cas, langue, fiche, montants, attendu) => {
    const appels = await appelsApres('artisan', langue, fiche, montants)
    // « Vous devez facturer la TVA » : seulement à qui ne la facture pas déjà (29/12/2026).
    const checks = appels.filter(([url]) => url === '/api/tva/check').map(([, init]) => JSON.parse(String(init?.body)))
    expect(checks).toEqual(fiche.legal_form === 'EI' ? [{ ca_ht: attendu, country: 'FR' }] : [])
    expect((await contexteDeLea(langue === 'pt' ? 'Assistente IA' : 'Assistant IA')).annualCAHT).toBeCloseTo(attendu, 10)
  })

  it('onglet « Revenus » et données envoyées à Léa : le même montant hors taxe', async () => {
    await appelsApres('artisan', 'fr', { legal_form: 'SARL', language: 'fr' },
      { booking_date: '2026-11-10', price_ht: 120, price_ttc: 180 })
    fireEvent.click(screen.getByRole('button', { name: 'Revenus' }))
    const cellules = screen.getAllByRole('cell').map((c) => c.textContent?.replace(/\s/g, ' '))
    expect(cellules.slice(3, 5)).toEqual(['150,00 €', '180,00 €'])

    expect((await contexteDeLea('Assistant IA')).allBookings[0].price_ht).toBeCloseTo(150, 10)
  })
})
