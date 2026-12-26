'use client'

import { useTranslation, useLocale } from '@/lib/i18n/context'
import { cheminEntetePied, mentionLangue, type LienEntetePied } from '@/lib/i18n/liens-entete-pied'
import LocaleLink from '@/components/common/LocaleLink'

// Bas des accueils EN, NL et ES : ConditionalLayout ne met ni en-tête ni pied de page sur un accueil, et ceux-ci n'avaient
// aucun lien légal. Liens et libellés de la colonne « Légal » du pied (Footer.tsx), sauf Contact, qui mène à l'accueil.
const LIENS: readonly (readonly [LienEntetePied, string])[] = [
  ['mentionsLegales', 'footer.legalNotice'],
  ['cgu', 'footer.terms'],
  ['confidentialite', 'footer.privacy'],
  ['cookies', 'footer.cookies'],
]

export default function LiensLegauxAccueil() {
  const { t } = useTranslation()
  const locale = useLocale()
  return (
    <footer className="border-t border-border/50 py-6">
      <ul className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm">
        {LIENS.map(([lien, libelle]) => (
          <li key={lien}>
            <LocaleLink href={cheminEntetePied(lien, locale)} className="inline-block py-1 text-text-muted hover:text-dark hover:underline">
              {t(libelle)}{mentionLangue(lien, locale)}
            </LocaleLink>
          </li>
        ))}
      </ul>
    </footer>
  )
}
