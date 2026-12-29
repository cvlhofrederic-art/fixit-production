import type { Metadata } from 'next'
import PageLienSignalEauQr from '@/components/vitfixsignal/signaleau/PageLienSignalEauQr'
import { validerIdentifiantCabinetQr } from '@/lib/vitfixsignal/chemin-cabinet'
import { TEXTES_SIGNALEAU } from '@/lib/vitfixsignal/signaleau/textes'

// ── Vitfix Signal : page de la personne invitée à remplir sa partie d'un constat (plan Signal'Eau du 09/12/2026, tâche 14) ─
//
// vitfix.io/<identifiant>/constat/#<jeton>, lien transmis par le résident au voisin, ou envoyé par e-mail au cabinet qui
// gère l'immeuble (urlConstatCabinetQr). Servie par réécriture (next.config.ts), publique, SANS session (le middleware la
// reconnaît avant tout contrôle), sans la coquille de VitFix (mise en page racine de app/(sans-coquille)/ : aucun script
// tiers ni mesure d'audience avant que le fragment soit effacé). Le jeton est APRÈS le « # » : il n'arrive jamais au
// serveur, à Cloudflare ni dans l'en-tête Referer (referrer: no-referrer ici, Referrer-Policy et Cache-Control dans
// next.config.ts). Aucune lecture au rendu du serveur : le composant lit le lien dans le navigateur.

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: `${TEXTES_SIGNALEAU.entete.nom} ${TEXTES_SIGNALEAU.entete.complement}`,
  robots: { index: false, follow: false, noarchive: true },
  referrer: 'no-referrer',
}

export default async function PageConstatPartieInviteeQr({ params }: { params: Promise<{ identifiant: string }> }) {
  const { identifiant } = await params
  // Identifiant hors format ou réservé : page « lien non valable », sans requête (jamais une 404 sèche depuis un lien).
  return <PageLienSignalEauQr identifiant={validerIdentifiantCabinetQr(identifiant).ok ? identifiant : null} />
}
