/**
 * Bandeau du rapport de fin d'intervention (appli des artisans) : ce que « Modifier » enregistre, 29/12/2026.
 * L'onglet entier et le PDF sont éprouvés par tests/mobile/onglet-docs-portugais-ecran-mobile.test.tsx.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { DonneesDuTelephone } from '@/components/pro-mobile/rapport-enregistre'

const base = vi.hoisted(() => ({ lignes: {} as Record<string, object>, ecrire: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({ eq: (_colonne: string, id: string) => ({ maybeSingle: async () => ({ data: base.lignes[id] ?? null }) }) }),
      update: (valeur: object) => ({ eq: async (colonne: string, id: string) => base.ecrire(table, colonne, id, valeur) }),
    }),
  },
}))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (cle: string) => cle }) }))
const { default: RapportIABandeau } = await import('@/components/pro-mobile/RapportIABandeau')

const donnees: DonneesDuTelephone = { langue: 'fr', jour: '2026-12-20', artisan: 'Atelier Exemple', note: 'joint changé' }
const ligne = (rapport_ia_genere_le: string) => ({
  address: 'A definir',
  rapport_ia_texte_brut: JSON.stringify({ introduction: 'Contexte gardé.', travaux_realises: 'Travaux gardés.', observations: 'Gardé.', conclusion: 'Gardé.', source: 'groq' }),
  rapport_ia_source: 'groq', rapport_ia_genere_le,
})
const champs = () => screen.getAllByRole<HTMLTextAreaElement>('textbox')
const cliquer = (texte: RegExp | string) => act(async () => { fireEvent.click(screen.getByText(texte)) })
const enregistre = () => JSON.parse(base.ecrire.mock.lastCall![3].rapport_ia_texte_brut)

beforeEach(() => {
  base.ecrire.mockReset()
  base.lignes = { ancien: ligne('2026-12-20T11:00:05Z'), actuel: ligne('2026-12-29T08:00:00Z') }
})

describe('RapportIABandeau', () => {
  it('ouvrir un ancien rapport n’écrit rien ; l’enregistrer garde le texte affiché, sans reste de l’ancien', async () => {
    await act(async () => { render(<RapportIABandeau bookingId="ancien" donnees={donnees} />) })
    await cliquer('common.edit')
    expect(base.ecrire).not.toHaveBeenCalled()
    fireEvent.change(champs()[2], { target: { value: 'Siphon à revoir.' } })
    await cliquer(/mob.reportText.save/)
    expect(base.ecrire).toHaveBeenCalledExactlyOnceWith('bookings', 'id', 'ancien', { rapport_ia_texte_brut: expect.any(String), rapport_ia_source: 'manuel' })
    expect(enregistre()).toEqual({
      introduction: 'Intervention réalisée le dimanche 20 décembre 2026.', travaux_realises: 'joint changé', observations: 'Siphon à revoir.',
      conclusion: 'Intervention réalisée par Atelier Exemple.', source: 'fallback_structurel', genere_par_ia: false,
    })
    // Le bandeau reste, avec le texte enregistré.
    await cliquer('common.edit')
    expect(champs().map((champ) => champ.value)).toEqual(['Intervention réalisée le dimanche 20 décembre 2026.', 'joint changé', 'Siphon à revoir.', 'Intervention réalisée par Atelier Exemple.'])
  })

  it('l’adresse vient du rendez-vous lu avec le texte, sans la liste de l’appli', async () => {
    base.lignes.ancien = { ...base.lignes.ancien, address: '1 rue de l’Exemple, Marseille' }
    await act(async () => { render(<RapportIABandeau bookingId="ancien" donnees={donnees} />) })
    await cliquer('common.edit')
    expect(champs()[0].value).toBe('Intervention réalisée le dimanche 20 décembre 2026, à l\'adresse suivante : 1 rue de l’Exemple, Marseille.')
  })

  it('une partie vidée par l’artisan reste vide', async () => {
    await act(async () => { render(<RapportIABandeau bookingId="actuel" donnees={donnees} />) })
    await cliquer('common.edit')
    fireEvent.change(champs()[2], { target: { value: '' } })
    expect(champs()[2].value).toBe('')
    await cliquer(/mob.reportText.save/)
    expect(enregistre()).toMatchObject({ introduction: 'Contexte gardé.', travaux_realises: 'Travaux gardés.', observations: '' })
  })

  it('refermé puis rouvert sans enregistrer : la retouche est encore là ; une autre intervention repart de son texte', async () => {
    const { rerender } = render(<RapportIABandeau bookingId="actuel" donnees={donnees} />)
    await act(async () => undefined)
    await cliquer('common.edit')
    fireEvent.change(champs()[1], { target: { value: 'Retouche' } })
    await cliquer('common.close')
    await cliquer('common.edit')
    expect(champs()[1].value).toBe('Retouche')
    await act(async () => { rerender(<RapportIABandeau bookingId="ancien" donnees={donnees} />) })
    expect(champs()[1].value).toBe('joint changé')
    await act(async () => { rerender(<RapportIABandeau bookingId="sans-texte" donnees={donnees} />) })
    expect(document.body.textContent).toBe('')
  })
})
