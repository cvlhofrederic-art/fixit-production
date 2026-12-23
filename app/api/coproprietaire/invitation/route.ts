import { NextResponse, type NextRequest } from 'next/server'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { proInviteAcceptSchema, validateBody } from '@/lib/validation'
import { accepterInvitation, compteDuResident, lireInvitation, nomDuCabinet } from '@/lib/coproprietaire/invitation'
import { masquerEmail } from '@/lib/equipe/invitation-serveur'
import { ouvrirSessionInvite } from '@/lib/equipe/session-invite'

// ── /api/coproprietaire/invitation ───────────────────────────────────────────
// Un résident invité par son syndic ouvre son espace (page /{fr|pt}/coproprietaire/invitation/). Sans session : c'est le
// lien signé, remis à sa seule boîte mail, qui désigne sa fiche (lib/coproprietaire/invitation.ts). Les refus sont des
// codes, que la page écrit dans sa langue.

/** Essais de mot de passe d'un compte existant, par invitation et par compte (même borne que l'invitation d'équipe). */
const ESSAIS_MAX = 10
const FENETRE_ESSAIS_MS = 15 * 60_000

/** GET ?token=… : ce que la page affiche, et s'il faut le mot de passe d'un compte existant. */
export async function GET(request: NextRequest) {
  try {
    if (!(await checkRateLimit(`resident_invite_get_${getClientIP(request)}`, 20, 60_000))) return rateLimitResponse()

    const lecture = await lireInvitation(request.nextUrl.searchParams.get('token') ?? '')
    if (!lecture.ok) return NextResponse.json({ error: lecture.code }, { status: lecture.status })
    const { fiche, email, nom } = lecture.invitation

    const [cabinet, compte] = await Promise.all([nomDuCabinet(fiche.cabinet_id), compteDuResident(email)])
    if (compte.etat === 'illisible') return NextResponse.json({ error: 'erreur' }, { status: 503 })
    if (compte.etat === 'autre_espace') return NextResponse.json({ error: 'autre_espace' }, { status: 409 })
    return NextResponse.json({
      email: masquerEmail(email),
      nom,
      cabinet,
      immeuble: fiche.immeuble ?? '',
      compteExistant: compte.etat === 'existant',
    })
  } catch (err) {
    logger.error('[COPRO INVITATION] lecture impossible', undefined, err)
    return NextResponse.json({ error: 'erreur' }, { status: 500 })
  }
}

/** POST { token, password } : compte créé ou vérifié, accès ouvert, puis session du résident. */
export async function POST(request: NextRequest) {
  try {
    if (!(await checkRateLimit(`resident_invite_post_${getClientIP(request)}`, 5, 60_000))) return rateLimitResponse()

    const validation = validateBody(proInviteAcceptSchema, await request.json().catch(() => null))
    if (!validation.success) return NextResponse.json({ error: 'requete' }, { status: 400 })
    const { token, password } = validation.data

    const lecture = await lireInvitation(token)
    if (!lecture.ok) return NextResponse.json({ error: lecture.code }, { status: lecture.status })
    const { fiche, email } = lecture.invitation

    // Chaque envoi peut être un essai du mot de passe d'un compte existant : compté avec ceux de la connexion à ce
    // compte (même clé que /api/auth/login).
    if (!(await checkRateLimit(`resident_invite_essais_${fiche.id}`, ESSAIS_MAX, FENETRE_ESSAIS_MS))
      || !(await checkRateLimit(`login_email_${email}`, ESSAIS_MAX, FENETRE_ESSAIS_MS))) {
      return rateLimitResponse()
    }

    const resultat = await accepterInvitation(lecture.invitation, password)
    if (resultat.status !== 200) return NextResponse.json(resultat.corps, { status: resultat.status })

    // Le jeton de cette session porte déjà le rôle ; null si la connexion échoue : la page propose « Se connecter ».
    return NextResponse.json({ ...resultat.corps, session: await ouvrirSessionInvite(email, password) })
  } catch (err) {
    logger.error('[COPRO INVITATION] acceptation impossible', undefined, err)
    return NextResponse.json({ error: 'erreur' }, { status: 500 })
  }
}
