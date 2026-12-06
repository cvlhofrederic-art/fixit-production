// tests/components/interrupteur-validation-auto-rdv.test.tsx
//
// « Validation automatique des RDV », carte « Paramètres de l'agenda » de « Mon profil » (components/dashboard/
// SettingsSection.tsx), rendu V5 : artisan et société BTP (fichier partagé, `isV5`). L'interrupteur était un
// <button class="v5-tgl"> vide : dashboard-v5.css ne dessine que le curseur `.sl` placé après la case d'un `.v5-tgl`, et
// le preflight de Tailwind rend un bouton transparent et sans bordure. Rien ne s'affichait, la classe `active` n'avait
// aucun style et le bouton n'avait pas de nom accessible. Pour l'artisan, c'est la seule commande web de ce réglage
// (Horaires n'en a une que pour la société BTP). jsdom ne calcule pas la mise en page : le test vérifie le balisage que
// la feuille dessine.
// Données fictives.
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { act, fireEvent, render, screen } from '@testing-library/react'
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
      auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }) },
      from: () => requete,
    },
  }
})
// next/image n'est pas simulé : sans photo ni logo (fiche et aperçus vides), « Mon profil » ne rend aucune <Image>.
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import { LanguageProvider } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import SettingsSection from '@/components/dashboard/SettingsSection'

type Langue = 'fr' | 'pt'
type Proprietes = React.ComponentProps<typeof SettingsSection>

const ARTISAN = { id: 'art-1', user_id: 'usr-1', company_name: 'Exemple Rénovation', slug: 'exemple-renovation', categories: [] } as unknown as Artisan
const FORMULAIRE: Proprietes['settingsForm'] = {
  company_name: 'Exemple Rénovation', email: 'contact@exemple.test', phone: '', bio: '', auto_block_duration_minutes: 240,
  auto_reply_message: '', zone_radius_km: 30, rcs_number: '', ape_code: '', share_capital: '', tva_intra: '', insurance_name: '',
  insurance_number: '', insurance_coverage: '', insurance_type: '', insurance_expiry: '', mediator_name: '', mediator_url: '',
}
/** Nom attendu de la case : le titre affiché à sa gauche, lu dans les locales. */
const LIBELLE: Record<Langue, string> = { fr: fr.proDash.settings.validationAutoRdv, pt: pt.proDash.settings.validationAutoRdv }

beforeEach(() => {
  // Lectures au montage (moyens de paiement, zones d'intervention).
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })))
})
afterEach(() => {
  vi.unstubAllGlobals()
})

async function afficherMonProfil(orgRole: string, langue: Langue, autoAccept: boolean) {
  const toggleAutoAccept = vi.fn()
  const proprietes: Proprietes = {
    artisan: ARTISAN, initials: 'ER', orgRole, settingsForm: FORMULAIRE, setSettingsForm: vi.fn(), savingSettings: false,
    saveSettings: vi.fn(), autoAccept, toggleAutoAccept, profilePhotoPreview: '', setProfilePhotoPreview: vi.fn(),
    profilePhotoFile: null, setProfilePhotoFile: vi.fn(), profilePhotoUploading: false, uploadDocument: vi.fn(),
    setProfilePhotoUploading: vi.fn(), uploadMsg: null, setUploadMsg: vi.fn(),
  }
  let rendu: ReturnType<typeof render> | undefined
  await act(async () => {
    rendu = render(<LanguageProvider initialLocale={langue}><SettingsSection {...proprietes} /></LanguageProvider>)
  })
  await act(async () => { await new Promise((resoudre) => setTimeout(resoudre, 30)) })
  return { toggleAutoAccept, container: (rendu as ReturnType<typeof render>).container }
}

/** Artisan et gérant de société BTP : tous deux en V5 (`isV5`), même carte. */
const CAS = (['fr', 'pt'] as const).flatMap((langue) => ['artisan', 'pro_societe'].map((orgRole) => ({ langue, orgRole })))
const CAS_ETATS = CAS.flatMap((cas) => [false, true].map((autoAccept) => ({ ...cas, autoAccept })))

describe('« Validation automatique des RDV » en V5 (SettingsSection)', () => {
  it.each(CAS_ETATS)('$orgRole, $langue, réglage actif : $autoAccept → une case nommée par le titre, cochée selon le réglage', async ({ langue, orgRole, autoAccept }) => {
    await afficherMonProfil(orgRole, langue, autoAccept)
    const caseAuto = screen.getByRole('checkbox', { name: LIBELLE[langue] })
    if (autoAccept) expect(caseAuto).toBeChecked()
    else expect(caseAuto).not.toBeChecked()
  })

  it.each(CAS)('$orgRole, $langue : chaque .v5-tgl de la page est un label, case puis curseur .sl (ce que dessine la feuille V5)', async ({ langue, orgRole }) => {
    const { container } = await afficherMonProfil(orgRole, langue, true)
    const caseAuto = screen.getByRole('checkbox', { name: LIBELLE[langue] })
    expect(caseAuto.closest('.v5-tgl')?.tagName).toBe('LABEL')
    expect(caseAuto.nextElementSibling).toHaveClass('sl')
    const interrupteurs = Array.from(container.querySelectorAll('.v5-tgl'))
    expect(interrupteurs.length).toBeGreaterThan(0)
    for (const interrupteur of interrupteurs) {
      expect(interrupteur.tagName, interrupteur.outerHTML).toBe('LABEL')
      const caseACocher = interrupteur.querySelector('input[type="checkbox"]')
      expect(caseACocher, interrupteur.outerHTML).not.toBeNull()
      expect(caseACocher?.nextElementSibling, interrupteur.outerHTML).toHaveClass('sl')
    }
  })

  it.each(CAS)('$orgRole, $langue : un clic sur la case ou sur le curseur visible bascule le réglage, une fois par clic', async ({ langue, orgRole }) => {
    const { toggleAutoAccept } = await afficherMonProfil(orgRole, langue, false)
    const caseAuto = screen.getByRole('checkbox', { name: LIBELLE[langue] })
    fireEvent.click(caseAuto)
    expect(toggleAutoAccept).toHaveBeenCalledTimes(1)
    // Case contrôlée : tant que le réglage n'a pas changé (invité en attente du serveur, refus), elle reste décochée.
    expect(caseAuto).not.toBeChecked()
    // Le curseur .sl, seule partie visible (la case est masquée) : le label transmet le clic à la case.
    fireEvent.click(caseAuto.nextElementSibling as HTMLElement)
    expect(toggleAutoAccept).toHaveBeenCalledTimes(2)
    expect(caseAuto).not.toBeChecked()
  })
})

// Garde (vraie aussi avant le correctif) : le balisage vérifié plus haut est bien celui que dessine la feuille V5.
describe('feuille du tableau de bord V5', () => {
  it('le curseur .sl d’un .v5-tgl a un fond et s’allume quand la case qui le précède est cochée', () => {
    const feuille = fs.readFileSync(path.resolve(__dirname, '../../app/(commun)/pro/dashboard/dashboard-v5.css'), 'utf8')
    expect(feuille).toMatch(/\.v5-tgl\s+\.sl\s*\{[^}]*background(?:-color)?\s*:/)
    expect(feuille).toMatch(/\.v5-tgl\s+input:checked\s*\+\s*\.sl\s*\{[^}]*background(?:-color)?\s*:/)
  })
})
