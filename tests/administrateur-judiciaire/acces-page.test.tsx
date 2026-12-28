/**
 * Accès réservé au cabinet : garde serveur de la page (app/(commun)/administrateur-judiciaire/layout.tsx).
 * - bascule coupée : 404 avant tout contrôle ;
 * - sans session : connexion syndic (défense : le middleware traite ce cas avant le layout) ;
 * - compte refusé : connexion générale, qui renvoie un compte connecté vers son espace (comportement actuel des autres
 *   rôles, aucune page neuve) ; module en français seulement (décision du 28/11/2026), d'où /fr/ ;
 * - compte autorisé : la page, à l'identique (#aj-root, lang fr), avec les deux niveaux d'IA du cabinet en attributs
 *   (data-ia-texte, data-ia-pieces : décision du 18/12/2026), lus par l'écran pour ne rien envoyer quand c'est fermé.
 * middleware.ts n'est pas modifié (tests/administrateur-judiciaire/acces-middleware.test.ts inchangé).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

const h = vi.hoisted(() => ({
  actif: true,
  controle: vi.fn(),
  niveauxIA: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`)
  }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))

vi.mock('next/navigation', () => ({ redirect: h.redirect, notFound: h.notFound }))
vi.mock('@/lib/administrateur-judiciaire/flag', () => ({ administrateurJudiciaireActif: () => h.actif }))
vi.mock('@/lib/administrateur-judiciaire/acces-cabinet-serveur', () => ({ controlerAccesAJ: h.controle }))
vi.mock('@/lib/administrateur-judiciaire/autorisation-ia-serveur', () => ({ niveauxIAOuverts: h.niveauxIA }))

const { default: Layout } = await import('@/app/(commun)/administrateur-judiciaire/layout')

const ouvrir = async () => render(await Layout({ children: <p>Contenu du module</p> }))

beforeEach(() => {
  h.actif = true
  h.controle.mockReset()
  h.niveauxIA.mockReset()
  h.niveauxIA.mockResolvedValue({ texte: false, pieces: false })
  h.redirect.mockClear()
  h.notFound.mockClear()
})

describe('layout de /administrateur-judiciaire — accès réservé au cabinet', () => {
  it('bascule coupée : 404 avant tout contrôle d’accès', async () => {
    h.actif = false
    await expect(ouvrir()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(h.controle).not.toHaveBeenCalled()
    expect(h.niveauxIA).not.toHaveBeenCalled()
  })

  it('sans session : connexion syndic', async () => {
    h.controle.mockResolvedValue({ acces: 'connexion' })
    await expect(ouvrir()).rejects.toThrow('NEXT_REDIRECT /fr/syndic/login/')
    expect(h.controle).toHaveBeenCalledWith('page')
    expect(h.niveauxIA).not.toHaveBeenCalled()
  })

  it.each(['cabinet_non_autorise', 'membre_inactif', 'membre_sans_cabinet', 'super_admin_non_verifie', 'erreur_lecture'])(
    'compte refusé (%s) : connexion générale, qui le renvoie vers son espace ; aucune page neuve',
    async (motif) => {
      h.controle.mockResolvedValue({ acces: 'refuse', motif })
      await expect(ouvrir()).rejects.toThrow('NEXT_REDIRECT /fr/auth/login/')
      expect(h.redirect).toHaveBeenCalledWith('/fr/auth/login/')
      expect(h.niveauxIA).not.toHaveBeenCalled()
    },
  )

  it('compte autorisé : la page à l’identique, dans #aj-root en français', async () => {
    h.controle.mockResolvedValue({ acces: 'autorise', cabinetId: 'cabinet-de-test', profil: 'titulaire', user: { id: 'cabinet-de-test' } })
    const { container } = await ouvrir()
    const racine = container.querySelector('#aj-root')
    expect(racine?.getAttribute('lang')).toBe('fr')
    expect(racine?.textContent).toBe('Contenu du module')
    expect(h.redirect).not.toHaveBeenCalled()
  })

  it.each([
    [false, false, 'non', 'non'],
    [true, false, 'oui', 'non'],
    [false, true, 'non', 'oui'],
    [true, true, 'oui', 'oui'],
  ])('compte autorisé, IA texte %s / pièces %s : #aj-root porte data-ia-texte="%s" et data-ia-pieces="%s"', async (texte, pieces, attributTexte, attributPieces) => {
    h.controle.mockResolvedValue({ acces: 'autorise', cabinetId: 'cabinet-de-test', profil: 'membre', user: { id: 'collaborateur-de-test' } })
    h.niveauxIA.mockResolvedValue({ texte, pieces })
    const { container } = await ouvrir()
    const racine = container.querySelector('#aj-root')
    expect(racine?.getAttribute('data-ia-texte')).toBe(attributTexte)
    expect(racine?.getAttribute('data-ia-pieces')).toBe(attributPieces)
    // Le cabinet rendu par le contrôle d'accès, pas l'identifiant du compte.
    expect(h.niveauxIA).toHaveBeenCalledTimes(1)
    expect(h.niveauxIA).toHaveBeenCalledWith('cabinet-de-test')
  })
})
