// tests/components/mes-donnees-rgpd-societe.test.tsx
//
// Page « mes données » (components/legal/MesDonneesRgpd.tsx) : supprimer le compte d'une société BTP efface aussi les
// documents de ses salariés et de l'entreprise, ses notes de frais et les documents pour l'équipe de ses chantiers. Elle en
// est prévenue juste au-dessus de « Supprimer mon compte », avec un lien vers la page publique (phrase acceptée par
// Frédéric le 26/12/2026, d'où les textes écrits ici en entier). La suppression d'un autre compte n'emporte rien de tel :
// artisan, salarié et co-gérant invité ne voient pas la phrase.
import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/lib/i18n/context'
import en from '@/locales/en.json'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import MesDonneesRgpd from '@/components/legal/MesDonneesRgpd'

const compte = vi.hoisted(() => ({ id: '0d000000-0000-4000-8000-000000000001', appMetadata: {} as Record<string, unknown> }))
const AUTRE_COMPTE = '0d000000-0000-4000-8000-000000000009'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'jeton',
            user: { id: compte.id, email: 'compte@exemple.test', created_at: '2026-01-15T10:00:00Z', app_metadata: compte.appMetadata, user_metadata: {} },
          },
        },
      }),
    },
  },
}))

const PHRASES = {
  fr: {
    texte: 'Les documents de vos salariés et de l\'entreprise, vos notes de frais et les documents pour l\'équipe de vos chantiers sont effacés avec le compte : téléchargez-les avant, sur vitfix.io (écrans Équipes, Notes de frais et Chantiers).',
    lien: 'Voir ce qui est effacé',
    adresse: '/fr/confidentialite/suppression-compte/',
    bouton: fr.rgpd.deleteButton,
  },
  pt: {
    texte: 'Os documentos dos seus trabalhadores e da empresa, as compras da equipa registadas em Contas e os documentos para a equipa das suas obras são eliminados com a conta: descarregue-os antes, em vitfix.io (ecrãs Equipas, Contas e Obras).',
    lien: 'Ver o que é eliminado',
    adresse: '/pt/privacidade/eliminar-conta/',
    bouton: pt.rgpd.deleteButton,
  },
  // La page publique n'existe pas en anglais : lien vers la portugaise, comme la politique de confidentialité.
  en: {
    texte: 'Your employees\' documents, your company documents, your expense claims and the documents for the teams on your construction sites are deleted with the account: download them first, on vitfix.io (Equipas, Contas and Obras screens).',
    lien: 'See what is deleted (in Portuguese)',
    adresse: '/pt/privacidade/eliminar-conta/',
    bouton: en.rgpd.deleteButton,
  },
} as const

/** Affiche la page pour un compte et rend le bouton « Supprimer mon compte », présent pour tous. */
const afficher = (langue: keyof typeof PHRASES, appMetadata: Record<string, unknown>) => {
  compte.appMetadata = appMetadata
  render(
    <LanguageProvider initialLocale={langue}>
      <MesDonneesRgpd variante={langue === 'en' ? 'en' : 'fr'} />
    </LanguageProvider>,
  )
  return screen.findByRole('button', { name: PHRASES[langue].bouton })
}

afterEach(cleanup)

describe('MesDonneesRgpd — documents d’une société, dits avant « Supprimer mon compte »', () => {
  it.each(['fr', 'pt', 'en'] as const)('%s, titulaire de la société : la phrase juste au-dessus du bouton, avec le lien vers la page publique', async (langue) => {
    const { texte, lien, adresse } = PHRASES[langue]
    const bouton = await afficher(langue, { role: 'pro_societe' })
    expect(bouton.previousElementSibling?.textContent).toBe(`${texte} ${lien}`)
    expect(screen.getByRole('link', { name: lien })).toHaveAttribute('href', adresse)
  })

  it('titulaire dont le compte porte sa propre société : la phrase aussi', async () => {
    await afficher('fr', { role: 'pro_societe', pro_team_role: 'GERANT', company_id: compte.id })
    expect(screen.getByRole('link', { name: PHRASES.fr.lien })).toBeTruthy()
  })

  it.each([
    ['artisan', { role: 'artisan' }],
    ['particulier', { role: 'particulier' }],
    ['salarié de la société', { role: 'pro_societe', pro_team_role: 'CHEF_CHANTIER', company_id: AUTRE_COMPTE }],
    ['salarié dont le compte ne porte que son rôle d’équipe', { role: 'pro_societe', pro_team_role: 'CHEF_CHANTIER' }],
    ['co-gérant invité', { role: 'pro_societe', pro_team_role: 'GERANT', company_id: AUTRE_COMPTE }],
    ['administrateur en « vue en tant que » société', { role: 'pro_societe', _original_role: 'super_admin' }],
  ])('%s : pas de phrase', async (_compte, appMetadata) => {
    const bouton = await afficher('fr', appMetadata)
    expect(bouton.previousElementSibling?.textContent).toBe(fr.rgpd.deleteDesc)
    expect(screen.queryByRole('link', { name: PHRASES.fr.lien })).toBeNull()
  })
})
