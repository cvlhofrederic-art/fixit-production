/** « Mon profil » dans une page d'essai : la fiche et ses réglages y vivent comme dans le tableau de bord, sous l'ancien écran ou le nouveau. */
import { useEffect, useState } from 'react'
import { render, within } from '@testing-library/react'
import { vi, type Mock } from 'vitest'
import type { Aller } from '@/components/dashboard/final/commun/EcranFinal'
import PerfilFinal from '@/components/dashboard/final/perfil/PerfilFinal'
import SettingsSection from '@/components/dashboard/SettingsSection'
import { useSettings } from '@/hooks/dashboard/useSettings'
import type { Country } from '@/lib/config/companyTypes'
import { LanguageProvider, useTranslation } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import { toutOuvrir } from './ecran-final'
import { GERANT, laisserFinir } from './mon-profil'

export interface OptionsDeLaPage {
  langue?: 'fr' | 'pt'
  ancien?: boolean
  fiche?: Artisan
  pays?: Country
  ficheModifiable?: boolean
  ficheEnTeteSeulement?: boolean
  designFinalPermis?: boolean
  accepteAuto?: boolean
  /** Faux : la fiche n'a pas été lue. */
  lue?: boolean
  basculerAcceptation?: (changer: (avant: boolean) => boolean) => unknown
}

/** Fiche telle que la page la garde après le dernier rendu. */
export const page: { fiche: Artisan | null; aller: Mock<Aller> } = { fiche: null, aller: vi.fn() }

function Page({
  langue, ancien = false, fiche = GERANT, pays = 'PT', ficheModifiable = true, ficheEnTeteSeulement = false, designFinalPermis = false, accepteAuto = false,
  lue = true, basculerAcceptation,
}: Readonly<OptionsDeLaPage>) {
  const { t } = useTranslation()
  const [artisan, setArtisan] = useState<Artisan | null>(fiche)
  const [automatique, setAutomatique] = useState(accepteAuto)
  const reglages = useSettings(artisan, setArtisan, langue === 'pt', t)
  const { initSettingsForm } = reglages
  useEffect(() => { if (lue) initSettingsForm(fiche, 'connexion@exemplo.test') }, [fiche, lue, initSettingsForm])
  useEffect(() => { page.fiche = artisan }, [artisan])
  if (!artisan) return null
  const communs = { artisan, initials: 'CE', pays, ficheModifiable, ficheEnTeteSeulement, designFinalPermis }
  if (ancien) return <SettingsSection {...communs} {...reglages} orgRole="pro_societe" autoAccept={automatique} toggleAutoAccept={() => setAutomatique(!automatique)} />
  return (
    <PerfilFinal
      {...communs} droits={toutOuvrir} rubrique={langue === 'pt' ? 'Conta' : 'Compte'} aller={page.aller} ouvrirChantier={vi.fn()} reglages={reglages} changerLaFiche={setArtisan}
      accepteAuto={automatique} basculerAcceptation={() => (basculerAcceptation ? basculerAcceptation(setAutomatique as never) : setAutomatique(!automatique))}
    />
  )
}

export async function ouvrirMonProfil({ langue = 'fr', ...options }: OptionsDeLaPage = {}) {
  const rendu = render(<LanguageProvider initialLocale={langue}><Page langue={langue} {...options} /></LanguageProvider>)
  await laisserFinir()
  return rendu
}

/** Carte du nouvel écran, par son titre. */
export function carteDe(container: Element, titre: string): HTMLElement {
  const trouvee = [...container.querySelectorAll<HTMLElement>('.pf-card')].find((carte) => carte.querySelector('h2')?.textContent === titre)
  if (!trouvee) throw new Error(`carte « ${titre} » introuvable`)
  return trouvee
}
export const dans = (container: Element, titre: string) => within(carteDe(container, titre))
