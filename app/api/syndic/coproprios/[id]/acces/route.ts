// app/api/syndic/coproprios/[id]/acces/route.ts
//
// POST — le syndic invite l'occupant d'un lot (propriétaire ou locataire) à ouvrir son espace : e-mail Vitfix avec un lien
// personnel de 7 jours, en français ou en portugais selon son écran. Ni compte, ni rôle, ni accès ici : ils sont donnés
// quand le résident accepte (/api/coproprietaire/invitation, lib/coproprietaire/invitation.ts).
// Un compte d'un autre espace (syndic, artisan, super_admin, client confirmé…) n'est jamais réécrit : 409, aucun envoi.
import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { getAuthUser, isSyndicRole, resolveCabinetId } from '@/lib/auth-helpers'
import { supabaseAdmin } from '@/lib/supabase-server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import type { FicheCoproprio } from '@/lib/coproprietaire/acces'
import { inviterResident } from '@/lib/coproprietaire/invitation'

const IdSchema = z.string().uuid()

const BodySchema = z.object({
  occupant: z.enum(['proprietaire', 'locataire']),
  langue: z.enum(['fr', 'pt']),
})

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getAuthUser(request)
    if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    if (!isSyndicRole(user)) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

    const ip = getClientIP(request)
    if (!(await checkRateLimit(`copros_acces_${ip}`, 10, 60_000))) return rateLimitResponse()

    const cabinetId = await resolveCabinetId(user, supabaseAdmin)
    if (!cabinetId) return NextResponse.json({ error: 'Cabinet non résolu' }, { status: 403 })

    const { id } = await params
    const parsedId = IdSchema.safeParse(id)
    if (!parsedId.success) return NextResponse.json({ error: 'invalid_id' }, { status: 400 })

    const corps: unknown = await request.json().catch(() => null)
    const parsed = BodySchema.safeParse(corps)
    if (!parsed.success) {
      return NextResponse.json({ error: 'invalid_body', details: parsed.error.flatten() }, { status: 400 })
    }

    const { data: ligne, error: ficheError } = await supabaseAdmin
      .from('syndic_coproprios')
      .select('*')
      .eq('id', parsedId.data)
      .eq('cabinet_id', cabinetId)
      .maybeSingle()
    if (ficheError) {
      logger.error('[coproprios/acces] lecture de la fiche échouée:', ficheError)
      return NextResponse.json({ error: 'db_query_failed' }, { status: 500 })
    }
    if (!ligne) return NextResponse.json({ error: 'not_found' }, { status: 404 })

    const resultat = await inviterResident(ligne as FicheCoproprio, parsed.data.occupant, parsed.data.langue)
    return NextResponse.json(resultat.corps, { status: resultat.status })
  } catch (err) {
    logger.error('[coproprios/acces] unexpected:', err)
    return NextResponse.json({ error: 'internal_error' }, { status: 500 })
  }
}
