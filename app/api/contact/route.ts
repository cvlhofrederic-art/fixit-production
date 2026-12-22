import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { z } from 'zod'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { NOREPLY_EMAIL } from '@/lib/constants'

export const dynamic = 'force-dynamic'

// Lazy init — avoid crash at build time when env var is missing (CI)
const getResend = () => new Resend(process.env.RESEND_API_KEY)

const contactSchema = z.object({
  nom: z.string().min(1, 'Nom requis').max(200),
  email: z.string().email('Email invalide'),
  sujet: z.string().min(1, 'Sujet requis').max(200),
  message: z.string().min(1, 'Message requis').max(5000),
})

export async function POST(req: Request) {
  try {
    const ip = getClientIP(req as any)
    if (!(await checkRateLimit(`contact_${ip}`, 3, 60_000))) return rateLimitResponse()

    const body = await req.json()
    const data = contactSchema.parse(body)

    const { error } = await getResend().emails.send({
      // Expéditeur du domaine vitfix.io vérifié chez Resend, comme lib/email.ts (RESEND_FROM_EMAIL, sinon
      // noreply@vitfix.io) ; onboarding@resend.dev, adresse de test de Resend, n'est pas alignée SPF/DKIM/DMARC.
      from: process.env.RESEND_FROM_EMAIL || `VITFIX <${NOREPLY_EMAIL}>`,
      to: 'contact@vitfix.io',
      replyTo: data.email,
      subject: `[Contact] ${data.sujet}`,
      text: `Nom : ${data.nom}\nEmail : ${data.email}\nSujet : ${data.sujet}\n\n${data.message}`,
    })
    // Le SDK ne lève pas d'exception : un refus de Resend (clé, quota, domaine) revient dans « error ».
    if (error) throw new Error(`Resend ${error.name} : ${error.message}`)

    return NextResponse.json({ ok: true })
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0].message }, { status: 400 })
    }
    console.error('Contact email failed:', err)
    return NextResponse.json({ error: 'Erreur d\'envoi' }, { status: 500 })
  }
}
