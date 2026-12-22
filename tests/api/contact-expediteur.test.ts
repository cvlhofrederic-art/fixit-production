// @vitest-environment node
// tests/api/contact-expediteur.test.ts — POST /api/contact (formulaire public de contact) : le message part du
// domaine vitfix.io vérifié chez Resend, comme lib/email.ts (RESEND_FROM_EMAIL, sinon noreply@vitfix.io), et non plus
// de onboarding@resend.dev, adresse de test de Resend non alignée SPF/DKIM/DMARC (constat I2 du test d'intrusion
// simulé du 18/12/2026). Seul le SDK resend est simulé ; destinataire, réponse au visiteur et objet inchangés.
// Un message refusé par Resend n'est pas annoncé comme envoyé : le SDK ne lève pas d'exception, il rend { error }.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const resend = vi.hoisted(() => ({
  envois: [] as Array<Record<string, unknown>>,
  refus: null as { name: string; message: string; statusCode: number } | null,
}))

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: async (message: Record<string, unknown>) => {
        resend.envois.push(message)
        return resend.refus ? { data: null, error: resend.refus } : { data: { id: 'envoi-1' }, error: null }
      },
    }
  },
}))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())

const { POST } = await import('@/app/api/contact/route')

const CORPS = { nom: 'Visiteur Exemple', email: 'visiteur@exemple.test', sujet: 'Question', message: 'Bonjour.' }
const envoyer = (corps: unknown) => POST(new Request('http://localhost/api/contact', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(corps),
}))

beforeEach(() => {
  resend.envois.length = 0
  resend.refus = null
  vi.stubEnv('RESEND_API_KEY', 'cle-de-test')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('POST /api/contact — expéditeur du domaine vitfix.io', () => {
  it('sans RESEND_FROM_EMAIL : VITFIX <noreply@vitfix.io>, jamais resend.dev ; destinataire, réponse et objet gardés', async () => {
    vi.stubEnv('RESEND_FROM_EMAIL', '')
    const res = await envoyer(CORPS)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(resend.envois).toHaveLength(1)
    const [message] = resend.envois
    expect(message.from).toBe('VITFIX <noreply@vitfix.io>')
    expect(String(message.from)).not.toContain('resend.dev')
    expect(message).toMatchObject({ to: 'contact@vitfix.io', replyTo: CORPS.email, subject: '[Contact] Question' })
  })

  it('avec RESEND_FROM_EMAIL (secret du Worker) : cet expéditeur, comme lib/email.ts', async () => {
    vi.stubEnv('RESEND_FROM_EMAIL', 'VITFIX <envoi@exemple.test>')
    const res = await envoyer(CORPS)
    expect(res.status).toBe(200)
    expect(resend.envois[0].from).toBe('VITFIX <envoi@exemple.test>')
  })

  it('refus de Resend : 500, jamais { ok: true } (la page de contact annonçait « Message envoyé avec succès »)', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    resend.refus = { name: 'validation_error', message: 'The vitfix.io domain is not verified.', statusCode: 403 }
    const res = await envoyer(CORPS)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Erreur d\'envoi' })
    expect(String(journal.mock.calls[0]?.[1])).toContain('validation_error')
    journal.mockRestore()
  })

  it('formulaire invalide : 400, aucun envoi', async () => {
    const res = await envoyer({ ...CORPS, email: 'pas-une-adresse' })
    expect(res.status).toBe(400)
    expect(resend.envois).toEqual([])
  })
})
