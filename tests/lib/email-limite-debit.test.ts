// @vitest-environment node
// tests/lib/email-limite-debit.test.ts
//
// lib/email.ts (partagé) : sendEmail dit quand Resend a refusé pour LIMITE DE DÉBIT (07/12/2026, e-mail de clôture de
// Vitfix Signal, qui retente alors une fois après une courte pause). Champ `limite: true` du résultat :
//   - présent pour l'erreur `rate_limit_exceeded` ou un statut 429 ;
//   - absent pour tout autre refus et pour un envoi accepté : les appelants existants reçoivent le résultat d'avant.
// Le VRAI SDK resend est utilisé : seul `fetch` est simulé. Données fictives (@exemple.test).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/logger', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

const { sendEmail } = await import('@/lib/email')

let reponse: { statut: number; corps: unknown } = { statut: 200, corps: { id: 'id-unitaire' } }

beforeEach(() => {
  reponse = { statut: 200, corps: { id: 'id-unitaire' } }
  vi.stubEnv('RESEND_API_KEY', 're_test_simule')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async (entree: string | URL | Request) => {
    const url = String(entree)
    if (!url.startsWith('https://api.resend.com/')) throw new Error(`requête inattendue vers ${url}`)
    return new Response(JSON.stringify(reponse.corps), { status: reponse.statut, headers: { 'content-type': 'application/json' } })
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const envoyer = () => sendEmail({ to: 'declarant@exemple.test', subject: 'Objet', html: '<p>Bonjour</p>' })

describe('sendEmail : limite de débit de Resend', () => {
  it('rate_limit_exceeded (429) : échec marqué « limite »', async () => {
    reponse = { statut: 429, corps: { statusCode: 429, name: 'rate_limit_exceeded', message: 'Too many requests.' } }
    expect(await envoyer()).toEqual({ success: false, error: 'Too many requests.', limite: true })
  })

  it('statut 429 sans nom d’erreur reconnu : échec marqué « limite »', async () => {
    reponse = { statut: 429, corps: { statusCode: 429, name: 'application_error', message: 'Trop de demandes.' } }
    expect(await envoyer()).toMatchObject({ success: false, limite: true })
  })

  it('autre refus : le résultat d’avant, sans champ « limite »', async () => {
    reponse = { statut: 422, corps: { statusCode: 422, name: 'validation_error', message: 'Adresse refusée.' } }
    expect(await envoyer()).toEqual({ success: false, error: 'Adresse refusée.' })
  })

  it('envoi accepté : le résultat d’avant, sans champ « limite »', async () => {
    expect(await envoyer()).toEqual({ success: true, id: 'id-unitaire' })
  })
})
