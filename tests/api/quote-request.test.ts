// @vitest-environment node
// tests/api/quote-request.test.ts — POST /api/quote-request : la demande de devis des pages anglaises de Porto part par
// e-mail à l'équipe, photos jointes. Seul le SDK resend est simulé : la limite d'envois, la mise en forme de l'e-mail et
// l'échappement sont les vrais.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

interface Message { from: string; to: string[]; replyTo?: string; subject: string; text: string; html: string; attachments?: Array<{ filename: string; content: string }> }

const resend = vi.hoisted(() => ({
  envois: [] as unknown[],
  refus: null as { name: string; message: string; statusCode: number } | null,
}))

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: async (message: unknown) => {
        resend.envois.push(message)
        return resend.refus ? { data: null, error: resend.refus } : { data: { id: 'envoi-1' }, error: null }
      },
    }
  },
}))

const { POST } = await import('@/app/api/quote-request/route')

const DEMANDE = {
  service: 'Plumber',
  description: 'Leak under the sink & a slow drain.\nWater is off.',
  name: 'Jane Doe',
  phone: '+351 900 000 000',
  email: 'jane@example.test',
  address: 'Foz do Douro, Porto',
}
const JPEG = '\xff\xd8\xff\xe0 leak'

/** Fichier dont le contenu commence par ces octets ; son nom et son type annoncent toujours une photo JPEG. */
const fichier = (octets: string) => new File([Buffer.from(octets, 'latin1')], '../IMG_0001.jpg', { type: 'image/jpeg' })

let visiteurs = 0
/** Requête d'un nouveau visiteur, ou de l'adresse IP donnée. */
const requete = (body: BodyInit, { ip = `visiteur-${++visiteurs}`, ...entetes }: Record<string, string> = {}) =>
  new NextRequest('http://localhost/api/quote-request', { method: 'POST', body, headers: { 'cf-connecting-ip': ip, ...entetes } })

function envoyer({ photos = [], entetes, ...champs }: Partial<typeof DEMANDE> & { urgent?: string; photos?: File[]; entetes?: Record<string, string> } = {}) {
  const corps = new FormData()
  for (const [cle, valeur] of Object.entries({ ...DEMANDE, ...champs })) corps.append(cle, valeur)
  for (const photo of photos) corps.append('photos', photo)
  return POST(requete(corps, entetes))
}

/** Le seul e-mail parti, retours à la ligne du formulaire (CRLF) ramenés à un seul caractère. */
function message(): Message {
  expect(resend.envois).toHaveLength(1)
  const envoye = resend.envois[0] as Message
  return { ...envoye, text: envoye.text.replace(/\r\n/g, '\n') }
}

beforeEach(() => {
  resend.envois.length = 0
  resend.refus = null
  vi.stubEnv('RESEND_API_KEY', 'cle-de-test')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('POST /api/quote-request — la demande arrive entière à l’équipe', () => {
  it('tous les champs et les photos dans un e-mail à contact@vitfix.io, auquel on répond directement au client', async () => {
    const res = await envoyer({ photos: [fichier(JPEG), fichier('\x89PNG\r\n')] })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const { text, ...reste } = message()
    expect(reste).toMatchObject({
      from: 'VITFIX <noreply@vitfix.io>',
      to: ['contact@vitfix.io'],
      replyTo: DEMANDE.email,
      subject: '[Devis EN] Plumber, Jane Doe',
      attachments: [
        { filename: 'photo-1.jpg', content: Buffer.from(JPEG, 'latin1').toString('base64') },
        { filename: 'photo-2.png', content: Buffer.from('\x89PNG\r\n', 'latin1').toString('base64') },
      ],
    })
    for (const valeur of Object.values(DEMANDE)) expect(text).toContain(valeur)
    expect(text).toContain('Photos jointes : 2')
    expect(text).not.toContain('Répondez par téléphone')
  })

  it('urgence : l’objet le dit en premier', async () => {
    await envoyer({ urgent: '1' })
    expect(message().subject).toBe('[Devis EN] URGENT : Plumber, Jane Doe')
  })

  it.each([['absente', ''], ['mal écrite', 'jane@example']])('adresse e-mail %s : la demande part quand même, et l’équipe sait qu’il faut appeler', async (_, email) => {
    expect((await envoyer({ email })).status).toBe(200)
    const { replyTo, text } = message()
    expect(replyTo).toBeUndefined()
    expect(text).toContain(`E-mail : ${email || 'non indiqué'}\n`)
    expect(text).toContain('Répondez par téléphone ou WhatsApp')
  })

  it('description de 20 000 caractères, le plus que le champ accepte, avec beaucoup de lignes : acceptée', async () => {
    expect((await envoyer({ description: 'a\n'.repeat(10_000) })).status).toBe(200)
  })

  it.each([
    ['GIF89a', 'gif'],
    ['RIFF\x00\x00\x00\x00WEBPVP8 ', 'webp'],
    ['\x00\x00\x00\x24ftypheic', 'heic'],
    ['\x00\x00\x00\x24ftypheix', 'heic'],
    ['\x00\x00\x00\x24ftypmif1', 'heic'],
    ['\x00\x00\x00\x20ftypavif', 'avif'],
  ])('photo que le navigateur n’a pas su réduire (%j) : reconnue à ses octets, extension .%s', async (octets, extension) => {
    expect((await envoyer({ photos: [fichier(octets)] })).status).toBe(200)
    expect(message().attachments?.[0].filename).toBe(`photo-1.${extension}`)
  })

  it('le texte du visiteur reste du texte : ni balise dans l’e-mail, ni ligne ajoutée à l’objet', async () => {
    await envoyer({ name: 'Jane <img src=x>\r\nBcc: autre@example.test' })
    const { html, subject } = message()
    expect(subject).toBe('[Devis EN] Plumber, Jane <img src=x> Bcc: autre@example.test')
    expect(html).not.toContain('<img')
    expect(html).toContain('Leak under the sink &amp; a slow drain.<br>Water is off.')
  })
})

describe('POST /api/quote-request — rien ne part, et la réponse ne dit jamais le contraire', () => {
  it.each([['PDF', '%PDF-1.7'], ['page web', '<html>'], ['vidéo', '\x00\x00\x00\x20ftypisom'], ['fichier vide', '']])('%s renommé en photo : 415', async (_, octets) => {
    const res = await envoyer({ photos: [fichier(JPEG), fichier(octets)] })
    expect(res.status).toBe(415)
    expect(await res.json()).toEqual({ error: 'not_a_photo' })
    expect(resend.envois).toEqual([])
  })

  it('champ obligatoire vide, texte démesuré, sixième photo ou corps illisible : 400', async () => {
    for (const champs of [{ service: '' }, { description: ' ' }, { name: ' ' }, { phone: ' ' }, { description: 'a'.repeat(40_001) }, { photos: Array.from({ length: 6 }, () => fichier(JPEG)) }]) {
      expect((await envoyer(champs)).status, JSON.stringify(champs).slice(0, 40)).toBe(400)
    }
    expect((await POST(requete(JSON.stringify(DEMANDE), { 'content-type': 'application/json' }))).status).toBe(400)
    expect(resend.envois).toEqual([])
  })

  it('demande de plus de 10 Mo : 413, sans analyser son contenu', async () => {
    const trop = requete(new FormData(), { 'content-length': String(10 * 1024 * 1024 + 1) })
    const lecture = vi.spyOn(trop, 'formData')
    expect((await POST(trop)).status).toBe(413)
    expect(lecture).not.toHaveBeenCalled()
    expect((await envoyer({ entetes: { 'content-length': String(10 * 1024 * 1024) } })).status).toBe(200)
  })

  it('sixième demande en une heure depuis la même adresse IP : 429 ; un autre visiteur passe', async () => {
    const entetes = { ip: '192.0.2.1' }
    for (let i = 0; i < 5; i++) expect((await envoyer({ entetes })).status).toBe(200)
    vi.useFakeTimers({ now: Date.now() + 3_500_000 })
    expect((await envoyer({ entetes })).status).toBe(429)
    expect(resend.envois).toHaveLength(5)
    expect((await envoyer()).status).toBe(200)
    vi.setSystemTime(Date.now() + 200_000)
    expect((await envoyer({ entetes })).status).toBe(200)
    vi.useRealTimers()
  })

  it('e-mail refusé par Resend : 500, sans détail interne', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    resend.refus = { name: 'validation_error', message: 'The vitfix.io domain is not verified.', statusCode: 403 }
    const res = await envoyer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'not_sent' })
  })
})
