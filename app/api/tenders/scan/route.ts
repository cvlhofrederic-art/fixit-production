import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { logger } from '@/lib/logger'
import { scanDepartment } from '@/lib/tenders/scanner'
import { getAuthUser, isSuperAdmin } from '@/lib/auth-helpers'
import { isKnownDepartment } from '@/lib/tenders/config'
import { secretBrutValide } from '@/lib/cron/secret-brut'
import { secretCronValide } from '@/lib/cron/autorisation'

const scanBodySchema = z.object({
  department: z
    .string()
    .regex(/^\d{2,3}$/, 'Code département invalide')
    // Liste fermée des départements scannés (le code devient un nom de fichier) : un code inconnu
    // répond 400 ici au lieu de partir au scanner et de finir en 500 (lot 7 du brief Aikido, issue 9)
    .refine(isKnownDepartment, 'Département non pris en charge')
    .default('13'),
})

export const maxDuration = 300 // 5 min for full scan

function isAuthorized(request: NextRequest): boolean {
  // 1. Cron secret header (Cloudflare cron triggers via wrangler.toml)
  const cronSecret = request.headers.get('x-cron-secret')
  if (secretBrutValide(cronSecret, process.env.CRON_SECRET)) return true

  // 2. Service role key: exactly « Authorization: Bearer <key> » (a header merely containing the key is refused)
  const authHeader = request.headers.get('authorization')
  if (secretCronValide(authHeader, process.env.SUPABASE_SERVICE_ROLE_KEY)) return true

  return false
}

export async function POST(request: NextRequest) {
  // Auth: cron secret, service role key, or super_admin account
  if (!isAuthorized(request)) {
    // Fallback: manual trigger by a super_admin only (isSuperAdmin: app_metadata role + ADMIN_EMAIL / ADMIN_EMAIL_2
    // allowlist). Any other logged-in account gets 403 and no scan is started.
    const user = await getAuthUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!isSuperAdmin(user)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  const rawBody = await request.json().catch(() => ({}))
  const parsed = scanBodySchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Code département invalide' }, { status: 400 })
  }
  const { department } = parsed.data

  try {
    logger.info(`[tenders/scan] Starting scan for department ${department}`)
    const result = await scanDepartment(department)
    logger.info(`[tenders/scan] Completed: ${result.meta.total_after_dedup} tenders found`)
    return NextResponse.json({ success: true, ...result.meta })
  } catch (err: unknown) {
    logger.error('[tenders/scan] Fatal error:', err)
    return NextResponse.json({ error: 'Erreur interne du scan' }, { status: 500 })
  }
}

// Cloudflare cron triggers GET — same auth logic
export async function GET(request: NextRequest) {
  return POST(request)
}
