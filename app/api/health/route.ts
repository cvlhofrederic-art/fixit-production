import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'

const startedAt = Date.now()

// Route publique : en cas de panne, la réponse ne porte qu'un message générique ; le détail de la base (message,
// code) va au journal du serveur.
const ERREUR_BASE = 'database check failed'

// GET /api/health — Health check endpoint pour monitoring
export async function GET() {
  const checks: Record<string, { status: string; latency_ms?: number; error?: string | null; missing?: string[] }> = {}

  // Check Supabase connection
  try {
    const start = Date.now()
    const { error } = await supabaseAdmin.from('profiles_artisan').select('id').limit(1)
    const latency = Date.now() - start

    if (error) logger.error('[health] base de données en échec', { message: error.message, code: error.code })
    checks.database = {
      status: error ? 'unhealthy' : 'healthy',
      latency_ms: latency,
      error: error ? ERREUR_BASE : null,
    }
  } catch (err: unknown) {
    logger.error('[health] base de données injoignable', undefined, err)
    checks.database = { status: 'unhealthy', error: ERREUR_BASE }
  }

  // Check env vars critiques (ne pas exposer les noms)
  const requiredEnvVars = [
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  ]
  const missingCount = requiredEnvVars.filter(k => !process.env[k]).length
  checks.environment = {
    status: missingCount === 0 ? 'healthy' : 'unhealthy',
    ...(missingCount > 0 ? { error: `${missingCount} required env var(s) missing` } : {}),
  }

  const isHealthy = Object.values(checks).every((c) => c.status === 'healthy')

  return NextResponse.json({
    status: isHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    uptime_seconds: Math.floor((Date.now() - startedAt) / 1000),
    version: process.env.npm_package_version || '0.1.0',
    checks,
  }, { status: isHealthy ? 200 : 503 })
}
