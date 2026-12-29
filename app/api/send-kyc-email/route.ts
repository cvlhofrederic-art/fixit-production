import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { logger } from '@/lib/logger'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { escapeHTML } from '@/lib/sanitize'
import { CONTACT_EMAIL } from '@/lib/constants'
import { secretBrutValide } from '@/lib/cron/secret-brut'

const kycEmailSchema = z.object({
  to: z.string().email(),
  name: z.string().min(1),
  company: z.string().min(1),
  action: z.enum(['approve', 'reject']),
  rejection_reason: z.string().optional(),
  market: z.string().optional(),
})

interface SendKycEmailBody {
  to: string
  name: string
  company: string
  action: 'approve' | 'reject'
  rejection_reason?: string
  market?: string
}

function buildHtml(body: SendKycEmailBody): { subject: string; html: string } {
  const { action, market } = body
  // Valeurs de la fiche (modifiables par son titulaire) et motif saisi : échappées dans le HTML. L'objet, en texte
  // brut, garde la raison sociale telle quelle.
  const name = escapeHTML(body.name)
  const company = escapeHTML(body.company)
  const rejection_reason = escapeHTML(body.rejection_reason ?? '')
  // Portugais : artisan (pt_artisan) ou société BTP (pt_btp) inscrits au Portugal.
  const isPt = market === 'pt_artisan' || market === 'pt_btp'
  // Une seule adresse pour joindre Vitfix, la même que l'écran Aide du tableau de bord (06/12/2026).
  const contact = `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`

  if (isPt) {
    if (action === 'approve') {
      return {
        subject: `Conta verificada — ${body.company}`,
        html: `
<h2>Parabéns ${name}!</h2>
<p>A sua conta <strong>${company}</strong> foi verificada e ativada no Vitfix.</p>
<p>Já pode aceder ao seu espaço profissional.</p>
<a href="https://vitfix.io/pro/dashboard" style="background:#FFC107;padding:12px 24px;border-radius:8px;text-decoration:none;color:#000;font-weight:bold;">Aceder ao meu espaço</a>
`,
      }
    }
    return {
      subject: `Registo não validado — ${body.company}`,
      html: `
<h2>Olá ${name},</h2>
<p>O registo para <strong>${company}</strong> não pôde ser validado.</p>
<p><strong>Motivo:</strong> ${rejection_reason}</p>
<p>Contacte-nos em ${contact} ou submeta novamente os seus documentos.</p>
`,
    }
  }

  // French (default)
  if (action === 'approve') {
    return {
      subject: `Votre compte ${body.company} est activé sur Vitfix`,
      html: `
<h2>Félicitations ${name} !</h2>
<p>Votre compte <strong>${company}</strong> a été vérifié et activé sur Vitfix.</p>
<p>Vous pouvez dès maintenant accéder à votre espace professionnel.</p>
<a href="https://vitfix.io/pro/dashboard" style="background:#FFC107;padding:12px 24px;border-radius:8px;text-decoration:none;color:#000;font-weight:bold;">Accéder à mon espace</a>
`,
    }
  }
  return {
    subject: `Inscription non validée — ${body.company}`,
    html: `
<h2>Bonjour ${name},</h2>
<p>Votre inscription pour <strong>${company}</strong> n'a pas pu être validée.</p>
<p><strong>Motif :</strong> ${rejection_reason}</p>
<p>Contactez-nous à ${contact} ou soumettez à nouveau vos documents.</p>
`,
  }
}

// POST /api/send-kyc-email — Internal endpoint (protected by x-internal-secret)
export async function POST(request: NextRequest) {
  const secret = request.headers.get('x-internal-secret')
  if (!secretBrutValide(secret, process.env.INTERNAL_API_SECRET)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const ip = getClientIP(request)
  if (!(await checkRateLimit(`kyc_email_${ip}`, 5, 60_000))) return rateLimitResponse()

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const parsed = kycEmailSchema.safeParse(rawBody)
  if (!parsed.success) return NextResponse.json({ error: 'Données invalides', details: parsed.error.flatten().fieldErrors }, { status: 400 })

  const { to, name, company, action, rejection_reason, market } = parsed.data

  const resendApiKey = process.env.RESEND_API_KEY
  if (!resendApiKey) {
    logger.warn('[send-kyc-email] RESEND_API_KEY not set — email not sent', { to, action })
    return NextResponse.json({ success: true })
  }

  const { subject, html } = buildHtml({ to, name, company, action, rejection_reason, market })

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: 'Vitfix <noreply@vitfix.io>',
        to,
        subject,
        html,
      }),
    })

    if (!res.ok) {
      const detail = await res.text()
      logger.error('[send-kyc-email] Resend API error', { status: res.status, detail, to })
      return NextResponse.json({ error: 'Email sending failed', detail }, { status: 502 })
    }

    logger.info('[send-kyc-email] Email sent', { to, action, market })
    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    logger.error('[send-kyc-email] Fetch to Resend failed', { to }, err instanceof Error ? err : undefined)
    return NextResponse.json({ error: 'Email sending failed' }, { status: 502 })
  }
}
