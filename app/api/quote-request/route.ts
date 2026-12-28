import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { CONTACT_EMAIL } from '@/lib/constants'
import { sendEmail, type EmailAttachment } from '@/lib/email'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { echapperHtmlEmail, texteSurUneLigne } from '@/lib/sanitize'

// POST /api/quote-request — demande de devis des pages anglaises de Porto (components/en/QuoteRequestForm.tsx), sans
// compte. Elle part par e-mail à l'équipe, photos jointes ; le site n'en garde aucune copie.

const texte = (max: number) => z.string().trim().max(max)

const demandeSchema = z.object({
  service: texte(100).min(1),
  // Le double du champ (20 000) : en chemin, chaque retour à la ligne devient deux caractères.
  description: texte(40_000).min(1),
  name: texte(200).min(1),
  phone: texte(50).min(1),
  email: texte(200),
  address: texte(300),
})

const PHOTOS_MAX = 5
/** Demande entière. Le navigateur réduit les photos (moins de 1 Mo chacune) ; la marge sert à celles qu'il ne sait pas lire. */
const TAILLE_MAX = 10 * 1024 * 1024

/** Photos acceptées, reconnues à leurs premiers octets : position, signature, extension. Le nom reçu n'est jamais repris. */
const SIGNATURES: ReadonlyArray<readonly [number, string, string]> = [
  [0, '\xff\xd8\xff', 'jpg'],
  [1, 'PNG', 'png'],
  [0, 'GIF8', 'gif'],
  [8, 'WEBP', 'webp'],
  [4, 'ftypheic', 'heic'],
  [4, 'ftypheix', 'heic'],
  [4, 'ftypmif1', 'heic'],
  [4, 'ftypavif', 'avif'],
]

const extensionPhoto = (octets: Buffer) =>
  SIGNATURES.find(([debut, signature]) => octets.toString('latin1', debut, debut + signature.length) === signature)?.[2]

const refus = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function POST(request: NextRequest) {
  if (!(await checkRateLimit(`quote_request_${getClientIP(request)}`, 5, 3_600_000))) return rateLimitResponse()
  if (Number(request.headers.get('content-length') ?? 0) > TAILLE_MAX) return refus('photos_too_large', 413)

  const formulaire = await request.formData().catch(() => null)
  if (!formulaire) return refus('invalid_request', 400)
  const lu = demandeSchema.safeParse(Object.fromEntries(formulaire))
  const photos = formulaire.getAll('photos').filter((p): p is File => typeof p !== 'string')
  if (!lu.success || photos.length > PHOTOS_MAX) return refus('invalid_request', 400)

  const attachments: EmailAttachment[] = []
  for (const photo of photos) {
    const octets = Buffer.from(await photo.arrayBuffer())
    const extension = extensionPhoto(octets)
    if (!extension) return refus('not_a_photo', 415)
    attachments.push({ filename: `photo-${attachments.length + 1}.${extension}`, content: octets.toString('base64') })
  }

  const { service, description, name, phone, email, address } = lu.data
  const urgence = formulaire.has('urgent') ? 'URGENT : ' : ''
  // Une adresse mal écrite ne fait pas perdre la demande : le téléphone suffit pour rappeler.
  const adresseValide = z.email().safeParse(email).success
  const text = [
    'Demande de devis envoyée depuis une page anglaise du site.',
    '',
    `Service : ${urgence}${service}`,
    `Nom : ${name}`,
    `Téléphone : ${phone}`,
    `E-mail : ${email || 'non indiqué'}`,
    `Adresse : ${address || 'non indiquée'}`,
    `Photos jointes : ${photos.length}`,
    ...(adresseValide ? [] : ['', 'Répondez par téléphone ou WhatsApp : une réponse à cet e-mail n’arriverait pas au client.']),
    '',
    description,
  ].join('\n')

  const envoi = await sendEmail({
    to: CONTACT_EMAIL,
    replyTo: adresseValide ? email : undefined,
    subject: texteSurUneLigne(`[Devis EN] ${urgence}${service}, ${name}`),
    text,
    html: echapperHtmlEmail(text).replace(/\r?\n/g, '<br>'),
    attachments,
  })
  return envoi.success ? NextResponse.json({ ok: true }) : refus('not_sent', 500)
}
