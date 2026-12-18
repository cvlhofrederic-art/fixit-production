// tests/components/lien-suppression-compte-reglages.test.tsx
//
// Lien « Supprimer mon compte » dans les réglages, exigé par Google Play pour l'appli Vitfix Pro (décision de Frédéric du
// 26/11/2026 : « appli et tableau de bord ») : components/common/LienSuppressionCompte.tsx, vers la page « Mes données »
// de la langue de l'utilisateur, où la suppression se confirme.
// - espace mobile de l'appli (components/pro-mobile/pages/MobileSettingsSection.tsx), sous le bouton de déconnexion ;
// - « Mon profil » du tableau de bord (components/dashboard/SettingsSection.tsx), carte Sécurité, pour l'artisan comme
//   pour la société BTP (fichier partagé, les deux côtés voulus) et le salarié de terrain, qui n'ouvre de réglages que
//   « Mon profil » (matrice lib/permissions.ts : settings en lecture) ; le formulaire du profil n'est pas touché ;
// - profil de l'espace particulier (components/client-dashboard/pages/ClientProfileSection.tsx), sous « Membre depuis » :
//   un compte particulier se crée aussi depuis l'appli (écran de connexion, espace Particulier ; relecture adverse du
//   26/11/2026).
// Données fictives.
import React from 'react'
import { act, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => {
  // Requête chaînable : profiles_artisan.select().eq().single() (zones d'intervention), update().eq().
  const requete: Record<string, unknown> = {}
  requete.select = () => requete
  requete.eq = () => requete
  requete.update = () => requete
  requete.single = async () => ({ data: { intervention_zones: { regions: [], departments: [], cities: [] } }, error: null })
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }),
        updateUser: async () => ({ error: null }),
      },
      from: () => requete,
    },
  }
})
vi.mock('next/image', async () => {
  const { createElement } = await import('react')
  return { default: ({ src, alt }: { src?: string; alt?: string }) => createElement('img', { src, alt }) }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import { LanguageProvider } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import MobileSettingsSection from '@/components/pro-mobile/pages/MobileSettingsSection'
import SettingsSection from '@/components/dashboard/SettingsSection'
import ClientProfileSection from '@/components/client-dashboard/pages/ClientProfileSection'
import MesDonneesRgpd from '@/components/legal/MesDonneesRgpd'
import PageMesDonnees from '@/app/(commun)/confidentialite/mes-donnees/page'
import PageMeusDados from '@/app/pt/privacidade/meus-dados/page'
import { LIBELLE_SUPPRIMER_MON_COMPTE, type LangueSuppression } from '@/lib/suppression-compte'

const ARTISAN = { id: 'art-1', user_id: 'usr-1', company_name: 'Exemple Rénovation', slug: 'exemple-renovation', categories: [] } as unknown as Artisan
const LANGUES: ReadonlyArray<LangueSuppression> = ['fr', 'pt']
const LOCALES = { fr, pt }
// Adresses écrites en clair (et non lues dans lib/suppression-compte.ts) : un changement de la constante se voit ici.
const MES_DONNEES: Record<LangueSuppression, string> = { fr: '/fr/confidentialite/mes-donnees/', pt: '/pt/privacidade/meus-dados/' }

describe('destination du lien', () => {
  it('les deux adresses sont servies par la page « Mes données » (FR par réécriture, testée dans next-config-routage-opennext)', () => {
    expect(PageMesDonnees().type).toBe(MesDonneesRgpd)
    expect(PageMeusDados().type).toBe(MesDonneesRgpd)
  })
})

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })))
})
afterEach(() => {
  vi.unstubAllGlobals()
})

// ─── Espace mobile de l'appli ────────────────────────────────────────────────────────────────────────────────────────

/** Traduction des clés de locales/*.json, comme le t() que les pages passent à leurs sections. */
function traducteur(locale: string) {
  const dictionnaire = locale === 'pt' ? pt : fr
  return (cle: string, repli?: string) => {
    const valeur = cle.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), dictionnaire)
    return typeof valeur === 'string' ? valeur : (repli ?? cle)
  }
}

function afficherReglagesMobiles(locale: string) {
  const t = traducteur(locale)
  return render(
    <MobileSettingsSection
      artisan={ARTISAN}
      initials="ER"
      locale={locale}
      dateFmtLocale={locale === 'pt' ? 'pt-PT' : 'fr-FR'}
      t={t}
      settingsForm={{ company_name: 'Exemple Rénovation', phone: '', bio: '', auto_reply_message: '', auto_block_duration_minutes: 240, zone_radius_km: 30 }}
      setSettingsForm={vi.fn()}
      savingSettings={false}
      saveSettings={vi.fn()}
      autoAccept={false}
      toggleAutoAccept={vi.fn()}
      availability={[]}
      toggleDayAvailability={vi.fn()}
      enabledModules={{}}
      isModuleEnabled={() => false}
      toggleModule={vi.fn()}
      handleLogout={vi.fn()}
      DAY_NAMES={['D', 'L', 'M', 'M', 'J', 'V', 'S']}
      MobilePasswordChange={() => null}
    />,
  )
}

describe('réglages de l’espace mobile (MobileSettingsSection)', () => {
  it.each(LANGUES)('%s : « Supprimer mon compte » sous le bouton de déconnexion, vers « Mes données » de la langue', (langue) => {
    afficherReglagesMobiles(langue)
    const lien = screen.getByRole('link', { name: LIBELLE_SUPPRIMER_MON_COMPTE[langue] })
    expect(lien).toHaveAttribute('href', MES_DONNEES[langue])
    const deconnexion = screen.getByRole('button', { name: new RegExp(LOCALES[langue].mob.logout) })
    expect(deconnexion.compareDocumentPosition(lien) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('autre langue que le portugais : la page française', () => {
    afficherReglagesMobiles('en')
    expect(screen.getByRole('link', { name: 'Supprimer mon compte' })).toHaveAttribute('href', '/fr/confidentialite/mes-donnees/')
  })
})

// ─── Profil de l'espace particulier ──────────────────────────────────────────────────────────────────────────────────

describe('profil de l’espace particulier (ClientProfileSection)', () => {
  const PARTICULIER = { id: 'usr-2', email: 'particulier@exemple.test', created_at: '2026-01-15T10:00:00Z', user_metadata: { full_name: 'Particulier Exemple' } }

  it.each(LANGUES)('%s : « Supprimer mon compte » sous « Membre depuis », vers « Mes données » de la langue', (langue) => {
    render(
      <ClientProfileSection user={PARTICULIER} locale={langue} t={traducteur(langue)} userName="Particulier Exemple" userInitials="PE" setUser={vi.fn()} />,
    )
    const liens = screen.getAllByRole('link', { name: LIBELLE_SUPPRIMER_MON_COMPTE[langue] })
    expect(liens).toHaveLength(1)
    expect(liens[0]).toHaveAttribute('href', MES_DONNEES[langue])
    const depuis = screen.getByText(new RegExp(LOCALES[langue].clientDash.profile.memberSince))
    expect(depuis.compareDocumentPosition(liens[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

// ─── « Mon profil » du tableau de bord ───────────────────────────────────────────────────────────────────────────────

type ProprietesProfil = React.ComponentProps<typeof SettingsSection>
const FORMULAIRE: ProprietesProfil['settingsForm'] = {
  company_name: 'Exemple Rénovation', email: 'contact@exemple.test', phone: '', bio: '', auto_block_duration_minutes: 240,
  auto_reply_message: '', zone_radius_km: 30, rcs_number: '', ape_code: '', share_capital: '', tva_intra: '', insurance_name: '',
  insurance_number: '', insurance_coverage: '', insurance_type: '', insurance_expiry: '', mediator_name: '', mediator_url: '',
}

async function afficherMonProfil(orgRole: string, langue: LangueSuppression) {
  const proprietes: ProprietesProfil = {
    artisan: ARTISAN, initials: 'ER', orgRole, settingsForm: FORMULAIRE, setSettingsForm: vi.fn(), savingSettings: false,
    saveSettings: vi.fn(), autoAccept: false, toggleAutoAccept: vi.fn(), profilePhotoPreview: '', setProfilePhotoPreview: vi.fn(),
    profilePhotoFile: null, setProfilePhotoFile: vi.fn(), profilePhotoUploading: false, uploadDocument: vi.fn(),
    setProfilePhotoUploading: vi.fn(), uploadMsg: null, setUploadMsg: vi.fn(),
  }
  await act(async () => {
    render(<LanguageProvider initialLocale={langue}><SettingsSection {...proprietes} /></LanguageProvider>)
  })
  // Lectures au montage (moyens de paiement, zones) : laissées aboutir avant les assertions.
  await act(async () => { await new Promise((resoudre) => setTimeout(resoudre, 30)) })
}

describe('« Mon profil » du tableau de bord (SettingsSection), carte Sécurité', () => {
  const CAS = LANGUES.flatMap((langue) => [
    { langue, orgRole: 'artisan' },
    { langue, orgRole: 'pro_societe' }, // gérant d'une société BTP comme salarié de terrain : même écran « Mon profil »
  ])

  it.each(CAS)('$orgRole, $langue : un seul lien, dans la carte Sécurité, vers « Mes données » de la langue', async ({ langue, orgRole }) => {
    await afficherMonProfil(orgRole, langue)
    const liens = screen.getAllByRole('link', { name: LIBELLE_SUPPRIMER_MON_COMPTE[langue] })
    expect(liens).toHaveLength(1)
    expect(liens[0]).toHaveAttribute('href', MES_DONNEES[langue])
    const carte = liens[0].closest('.v5-card')
    expect(carte).not.toBeNull()
    // L'émoji du titre est dans son propre élément, que le nouveau design masque (17/12/2026) : le titre lu en entier.
    const titre = `🔒 ${LOCALES[langue].proDash.settings.securityTitle}`
    expect(within(carte as HTMLElement).getByText((_, el) => el?.textContent === titre && el.querySelector(':scope > .emoji-retro') !== null)).toBeInTheDocument()
  })
})
