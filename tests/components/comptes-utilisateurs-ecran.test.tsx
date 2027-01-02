/**
 * Écran « Comptes utilisateurs » actuel d'une société BTP (CompteUtilisateursSection) : ce qu'il lit, ce qu'il garde
 * 30 secondes, ce qu'il envoie et ce qu'il annonce. La recherche et les textes portugais ont leurs propres essais.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/supabase', async () => {
  const { lireLaSession } = await import('../helpers/comptes-btp')
  const requete: Record<string, unknown> = {}
  for (const methode of ['select', 'eq']) requete[methode] = () => requete
  requete.then = (suite: (v: unknown) => unknown) => suite({ data: [], error: null })
  return { supabase: { auth: { getSession: lireLaSession }, from: () => requete } }
})

import { toast } from 'sonner'
import CompteUtilisateursSection from '@/components/dashboard/CompteUtilisateursSection'
import { LanguageProvider } from '@/lib/i18n/context'
import { attendre, cliquer, compteDe, demarrerLeServeur, memoire, serveur, session } from '../helpers/comptes-btp'

const TITULAR = compteDe('titular', 'Vera Gil', 'GERANT')
const RUI = compteDe('rui', 'Rui Lopes', 'OUVRIER', { job_title: 'Pintor', permission_overrides: [{ module_id: 'devis', access_level: 'READ' }] })

async function ouvrir(langue: 'fr' | 'pt' = 'fr', isGerant = true) {
  const rendu = render(<LanguageProvider initialLocale={langue}><CompteUtilisateursSection artisan={{ id: 'f-1', user_id: 'u-1' } as never} isGerant={isGerant} /></LanguageProvider>)
  await attendre()
  return rendu
}
const fenetre = () => document.querySelector<HTMLElement>('.v22-modal')
const ligne = (nom: string) => screen.getByText(nom).closest('tr')!
const geste = (nom: string, bouton: string) => cliquer(within(ligne(nom)).getByRole('button', { name: bouton }))
const saisir = (type: string, valeur: string) => fireEvent.change(fenetre()!.querySelector(`input[type="${type}"]`)!, { target: { value: valeur } })
const regler = (module: string, rang: 0 | 1 | 2) => cliquer(within(within(fenetre()!).getByText(module).closest('tr')!).getAllByRole('radio')[rang])
const enregistrer = () => cliquer('Enregistrer les permissions')

beforeEach(() => {
  demarrerLeServeur()
  serveur.comptes = [TITULAR, RUI]
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('lecture et mémoire de 30 secondes', () => {
  it('rouvert dans les 30 secondes : la même liste, sans relire ni attendre ; ensuite, une nouvelle lecture', async () => {
    const premier = await ouvrir()
    expect(serveur.lectures).toBe(1)
    premier.unmount()
    vi.advanceTimersByTime(29_000)
    const { container, unmount } = render(<LanguageProvider initialLocale="fr"><CompteUtilisateursSection artisan={{ id: 'f-1' } as never} isGerant /></LanguageProvider>)
    expect(container).toHaveTextContent('Rui Lopes')
    await attendre()
    expect(serveur.lectures).toBe(1)
    unmount()
    vi.advanceTimersByTime(2_000)
    await ouvrir()
    expect(serveur.lectures).toBe(2)
  })

  it.each([
    ['fr', 503, { code: 'perimetre_illisible' }, "Votre accès à la société n'a pas pu être vérifié pour le moment. Réessayez dans un instant."],
    ['pt', 500, { error: 'Erreur serveur' }, 'Erro ao carregar a equipa'],
  ] as const)('lecture refusée (%s, %i) : le motif, et rien en mémoire', async (langue, status, corps, message) => {
    serveur.panne = { status, corps }
    await ouvrir(langue)
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(message)
    expect(memoire()).toBeUndefined()
  })

  it('réseau coupé, puis session perdue : un message dans le premier cas, une liste vide dans les deux', async () => {
    serveur.coupe = true
    const { container, unmount } = await ouvrir()
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Erreur lors du chargement de l'équipe")
    expect(container).toHaveTextContent("Aucun membre dans l'équipe")
    unmount()
    Object.assign(serveur, { coupe: false })
    session.jeton = null
    expect((await ouvrir()).container).toHaveTextContent("Aucun membre dans l'équipe")
    expect(serveur.lectures).toBe(0)
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('compte qui n’est pas gérant : la liste, sans bouton', async () => {
    const { container } = await ouvrir('fr', false)
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(screen.queryAllByRole('button')).toEqual([])
  })
})

describe('inviter', () => {
  it('envoie la saisie telle quelle, annonce l’adresse retenue, relit la liste et vide le formulaire', async () => {
    await ouvrir()
    await cliquer('+ Créer un compte')
    saisir('text', 'Ana Reis')
    saisir('email', ' Ana@Exemplo.example ')
    saisir('tel', '910000000')
    await cliquer("Envoyer l'invitation")
    expect(serveur.envois).toEqual([{ methode: 'POST', corps: { email: 'Ana@Exemplo.example', full_name: 'Ana Reis', phone: '910000000', memberRole: 'CONDUCTEUR_TRAVAUX', job_title: '' } }])
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Invitation envoyée par email à ana@exemplo.example')
    expect(fenetre()).toBeNull()
    expect(serveur.lectures).toBe(2)
    expect(ligne('Ana Reis')).toHaveTextContent('Conducteur de travaux')
    await cliquer('+ Créer un compte')
    expect([...fenetre()!.querySelectorAll('input')].map((champ) => champ.value)).toEqual(['', '', '', ''])
  })

  it('refus ou réseau coupé : la raison, la fenêtre et la saisie restent', async () => {
    serveur.refus = { status: 429, corps: { error: 'Limite atteinte.' } }
    await ouvrir()
    await cliquer('+ Créer un compte')
    saisir('text', 'Ana Reis')
    saisir('email', 'ana@exemplo.example')
    await cliquer("Envoyer l'invitation")
    expect(toast.error).toHaveBeenLastCalledWith('Limite atteinte.')
    serveur.coupe = true
    await cliquer("Envoyer l'invitation")
    expect(toast.error).toHaveBeenLastCalledWith('Erreur réseau')
    expect(fenetre()!.querySelector<HTMLInputElement>('input[type="text"]')).toHaveValue('Ana Reis')
    expect(serveur.lectures).toBe(1)
  })

  it('pendant l’envoi : bouton inactif', async () => {
    let finir = () => {}
    serveur.attente = new Promise<void>((resoudre) => { finir = resoudre })
    await ouvrir('pt')
    await cliquer('+ Criar uma conta')
    saisir('text', 'Ana Reis')
    saisir('email', 'ana@exemplo.example')
    await cliquer('Enviar convite')
    expect(screen.getByRole('button', { name: 'A enviar...' })).toBeDisabled()
    finir()
    await attendre()
    expect(fenetre()).toBeNull()
  })
})

describe('désactiver, supprimer', () => {
  it('désactive puis réactive : l’état contraire part, la liste est relue', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Désactiver')
    await geste('Rui Lopes', 'Activer')
    expect(serveur.envois).toEqual([false, true].map((is_active) => ({ methode: 'PATCH', corps: { member_id: 'rui', is_active } })))
    expect(vi.mocked(toast.success).mock.calls).toEqual([['Compte désactivé'], ['Compte réactivé']])
    expect(serveur.lectures).toBe(3)
  })

  it('supprime après confirmation seulement', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
    await ouvrir()
    await geste('Rui Lopes', 'Supprimer')
    expect(serveur.envois).toEqual([])
    await geste('Rui Lopes', 'Supprimer')
    expect(confirmer).toHaveBeenLastCalledWith("Supprimer Rui Lopes de l'équipe ?")
    expect(serveur.envois).toEqual([{ methode: 'DELETE', membre: 'rui' }])
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Membre supprimé')
    expect(screen.queryByText('Rui Lopes')).toBeNull()
  })

  it.each([
    ['fr', 'Supprimer', 'gerant_lie', 'Un gérant ne se supprime pas : désactivez-le (la désactivation se défait, la suppression non).'],
    ['pt', 'Desativar', 'sa_propre_ligne', 'Não pode alterar as suas próprias permissões nem o seu próprio acesso.'],
    ['fr', 'Désactiver', undefined, 'Texte du serveur'],
    ['pt', 'Eliminar', undefined, 'Erro. Tente novamente.'],
  ] as const)('refus (%s, %s, code %s) : expliqué dans la langue de l’écran', async (langue, bouton, code, message) => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    serveur.refus = { status: 403, corps: { error: 'Texte du serveur', code } }
    await ouvrir(langue)
    await geste('Vera Gil', bouton)
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(message)
    expect(serveur.lectures).toBe(1)
  })

  it('réseau coupé : une erreur, la liste reste', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await ouvrir()
    serveur.coupe = true
    await geste('Rui Lopes', 'Désactiver')
    await geste('Rui Lopes', 'Supprimer')
    expect(vi.mocked(toast.error).mock.calls).toEqual([['Erreur'], ['Erreur']])
    expect(ligne('Rui Lopes')).toHaveTextContent('Actif')
  })
})

describe('autorisations d’un membre', () => {
  it('rien de changé : la fenêtre se ferme sans rien envoyer', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await enregistrer()
    expect(serveur.envois).toEqual([])
    expect(fenetre()).toBeNull()
  })

  it('la catégorie seule part seule ; vidée, elle part vide', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    saisir('text', ' ')
    await enregistrer()
    expect(serveur.envois).toEqual([{ methode: 'PATCH', corps: { member_id: 'rui', job_title: ' ' } }])
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Modifications enregistrées')
  })

  it('seuls les écarts avec le rôle partent ; « Restaurer les défauts » les retire tous', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await regler('Factures', 0)
    await enregistrer()
    await geste('Rui Lopes', 'Modifier')
    await cliquer('Restaurer les défauts')
    await enregistrer()
    expect(serveur.envois.map(({ corps }) => corps)).toEqual([
      { member_id: 'rui', permissions: [{ module_id: 'devis', access_level: 'READ' }, { module_id: 'factures', access_level: 'FULL' }] },
      { member_id: 'rui', permissions: [] },
    ])
  })

  it('relecture en panne après l’enregistrement : la fenêtre rouverte part de ce qui vient d’être enregistré', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await regler('Factures', 1)
    serveur.panne = { status: 500, corps: {} }
    await enregistrer()
    expect(memoire()).toBeUndefined()
    await geste('Rui Lopes', 'Modifier')
    expect(within(within(fenetre()!).getByText('Factures').closest('tr')!).getAllByRole('radio')[1]).toBeChecked()
  })

  it.each([
    ['fr', 400, "Texte du serveur"],
    ['pt', 400, 'Categoria ou permissões inválidas (máximo 80 caracteres, sem caracteres especiais).'],
    ['pt', 500, 'Erro ao guardar. Tente novamente.'],
  ] as const)('refus (%s, %i) : la raison, la fenêtre reste', async (langue, status, message) => {
    serveur.refus = { status, corps: { error: 'Texte du serveur' } }
    await ouvrir(langue)
    await geste('Rui Lopes', langue === 'pt' ? 'Editar' : 'Modifier')
    saisir('text', 'Pedreiro')
    await cliquer(langue === 'pt' ? 'Guardar permissões' : 'Enregistrer les permissions')
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(message)
    expect(fenetre()).not.toBeNull()
  })
})
