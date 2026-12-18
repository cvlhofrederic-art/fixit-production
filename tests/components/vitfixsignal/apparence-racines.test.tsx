// tests/components/vitfixsignal/apparence-racines.test.tsx
//
// Nouvelle apparence de Vitfix Signal (décision du 02/12/2026) : chaque racine du module pose l'apparence (thème du socle
// par contexte), aucune couleur de l'ancienne apparence ne reste dans components/vitfixsignal/**, et le nom du produit
// n'est plus affiché en capitales par le CSS (le logo en texte le remplace). Données fictives.

import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import AppSignalementQr from '@/components/vitfixsignal/AppSignalementQr'
import PagePleineQr from '@/components/vitfixsignal/espace/PagePleineQr'
import type { CoproprieteQrPublique } from '@/lib/vitfixsignal/types'

vi.mock('@/components/vitfixsignal/useAdresseProposeeQr', () => ({
  useAdresseProposeeQr: () => ({ etat: 'inutile' }),
}))

const DOSSIER = path.resolve(__dirname, '../../../components/vitfixsignal')

function sources(dossier: string): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = path.join(dossier, e.name)
    if (e.isDirectory()) return sources(chemin)
    return /\.(tsx|ts)$/.test(e.name) ? [chemin] : []
  })
}

const lire = (relatif: string) => fs.readFileSync(path.join(DOSSIER, relatif), 'utf8')

const COPRO: CoproprieteQrPublique = { nom: 'Résidence Exemple', adresse: '12 rue Exemple', batiments: [] } as unknown as CoproprieteQrPublique

describe('chaque racine du module pose l’apparence', () => {
  it.each([
    'AppSignalementQr.tsx',
    'InvitationAccesQr.tsx',
    'ConfirmationAdresseQr.tsx',
    'DesinscriptionDiffusionQr.tsx',
    'FenetreDiffusionQr.tsx',
    'espace/EspaceVitfixSignal.tsx',
    'espace/PagePleineQr.tsx',
  ])('%s utilise EnveloppeApparenceQr', (fichier) => {
    expect(lire(fichier)).toMatch(/<EnveloppeApparenceQr\b/)
  })

  it('la connexion professionnelle passe par la page pleine (qui pose l’apparence, variante publique)', () => {
    expect(lire('espace/ConnexionEspaceQr.tsx')).toMatch(/<PagePleineQr variante="public"/)
  })

  it('page publique du QR code : racine marquée, fond blanc, sans en-tête noir (décision du 07/12/2026), nom de la copropriété en h1', () => {
    const { container } = render(<AppSignalementQr jeton="0123456789abcdef0123456789abcdef" copropriete={COPRO} langue="fr" />)
    const racine = container.firstElementChild as HTMLElement
    expect(racine).toHaveAttribute('data-apparence', 'vitfixsignal')
    expect(racine).toHaveAttribute('id', 'vitfixsignal')
    expect(racine.className).toContain('bg-white')
    expect([...racine.children].map((e) => e.tagName)).toEqual(['MAIN', 'FOOTER'])
    expect(container.querySelector('[role="img"][aria-label="Vitfix Signal"]')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Résidence Exemple' })).toBeInTheDocument()
  })

  it('page pleine : racine marquée, bande noire avec le logo', () => {
    const { container } = render(<PagePleineQr titre="Titre">contenu</PagePleineQr>)
    expect((container.firstElementChild as HTMLElement)).toHaveAttribute('data-apparence', 'vitfixsignal')
    expect(screen.getByRole('img', { name: 'Vitfix Signal' })).toBeInTheDocument()
    expect(screen.getByText('contenu')).toBeInTheDocument()
  })
})

describe('plus aucune couleur de l’ancienne apparence dans components/vitfixsignal/**', () => {
  const ANCIENNES = ['#0D1B2E', '#C9A84C', '#F7F4EE', '#E4DDD0', '#6F5313', '#A8842A', 'font-serif']
  it.each(sources(DOSSIER).map((f) => [path.relative(DOSSIER, f), f]))('%s', (_nom, fichier) => {
    const texte = fs.readFileSync(fichier, 'utf8')
    for (const ancienne of ANCIENNES) {
      // Les commentaires d'historique peuvent citer l'ancienne couleur ; le code non.
      const code = texte.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
      expect(code, ancienne).not.toContain(ancienne)
    }
  })
})

describe('le nom du produit n’est plus affiché en capitales par le CSS', () => {
  it('aucune ligne du module ne combine « uppercase » et le nom du produit ou de l’application', () => {
    for (const fichier of sources(DOSSIER)) {
      for (const ligne of fs.readFileSync(fichier, 'utf8').split('\n')) {
        if (!ligne.includes('uppercase')) continue
        expect(ligne, path.basename(fichier)).not.toMatch(/E\.nom|tq\.application|contexte\.nom|Vitfix Signal/)
      }
    }
  })

  it('page publique : aucun élément en capitales ne contient « Vitfix Signal »', () => {
    const { container } = render(<AppSignalementQr jeton="0123456789abcdef0123456789abcdef" copropriete={COPRO} langue="fr" />)
    for (const el of container.querySelectorAll('.uppercase')) expect(el.textContent ?? '').not.toMatch(/vitfix signal/i)
  })
})
