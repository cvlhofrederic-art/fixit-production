import type { CSSProperties } from 'react'
import { CHEMIN_MES_DONNEES, LIBELLE_SUPPRIMER_MON_COMPTE, type LangueSuppression } from '@/lib/suppression-compte'

/**
 * Lien « Supprimer mon compte » des réglages (espace mobile de l'appli Vitfix Pro, carte Sécurité de « Mon profil » du
 * tableau de bord, artisan comme société BTP et ses salariés) : il ouvre la page « Mes données » de la langue de
 * l'utilisateur, où la suppression se confirme. Exigence de Google Play (lib/suppression-compte.ts).
 * Un simple <a> : la page PT a son propre layout racine (/pt/…), une navigation côté client y rechargerait la page.
 */
export default function LienSuppressionCompte({ langue, className, style }: Readonly<{
  langue: LangueSuppression
  className?: string
  style?: CSSProperties
}>) {
  return (
    <a href={CHEMIN_MES_DONNEES[langue]} className={className} style={style}>
      {LIBELLE_SUPPRIMER_MON_COMPTE[langue]}
    </a>
  )
}
