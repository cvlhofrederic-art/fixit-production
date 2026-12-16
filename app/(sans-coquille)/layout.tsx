import type { Metadata } from 'next'
import '@/app/polices.css'
import '@/app/globals.css'
import { dashboardFontsClassName } from '@/lib/fonts/dashboard-fonts'

// Mise en page racine des pages publiques servies SANS la coquille de VitFix (Vitfix Signal, PR 3, lot 6 ; cahier
// § 7.5, décision F3) : la page de désinscription des messages de diffusion d'un cabinet client
// (vitfix.io/<identifiant>/desinscription/, réécrite vers /cabinet/<identifiant>/desinscription/) et, depuis le constat
// Signal'Eau (plan du 09/12/2026, tâche 14), la page de la personne invitée à remplir sa partie d'un constat
// (vitfix.io/<identifiant>/constat/, réécrite vers /cabinet/<identifiant>/constat/). Exigence, et non
// option : ni en-tête ni pied publics, ni bandeau de consentement, ni mesure d'audience (GA4, balise Cloudflare), ni
// données structurées VitFix. VitFix n'est pas l'auteur des messages (droit § 4.1), et aucun script tiers ne doit pouvoir
// lire le jeton du fragment avant que la page l'efface. Polices et styles du site seulement (fichiers du site, aucune
// ressource tierce). Langue : « fr » ici, puis celle de la diffusion, posée par la page dès qu'elle la connaît.
// Le passage d'une mise en page racine à l'autre recharge la page entière : sans effet ici (arrivée depuis un e-mail).

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
  referrer: 'no-referrer',
}

export default function LayoutSansCoquille({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body className={`police-dm-sans font-sans antialiased bg-white ${dashboardFontsClassName}`}>{children}</body>
    </html>
  )
}
