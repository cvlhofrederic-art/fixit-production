import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Écran « Sauvegarde » du groupe « Compte » (décision du 16/12/2026 du responsable du projet) : état du stockage
 * persistant, export chiffré, import dans une base vide ; en démonstration, remise à zéro de la seule démonstration.
 * La base et le chiffrement sont simulés ici (ils ont leurs tests : sauvegarde-base, sauvegarde-chiffrement).
 */

const exporterBase = vi.fn()
const importerBase = vi.fn()
vi.mock('@/lib/administrateur-judiciaire/db/sauvegarde', () => ({
  exporterBase: (...args: unknown[]) => exporterBase(...args),
  importerBase: (...args: unknown[]) => importerBase(...args),
}))
const lireStockagePersistant = vi.fn()
vi.mock('@/lib/administrateur-judiciaire/db/stockage-persistant', () => ({
  lireStockagePersistant: () => lireStockagePersistant(),
}))
const restaurerDemonstration = vi.fn()
vi.mock('@/lib/administrateur-judiciaire/db/reset', () => ({ restaurerDemonstration: () => restaurerDemonstration() }))
const rechargerPage = vi.fn()
vi.mock('@/lib/administrateur-judiciaire/recharger', () => ({ rechargerPage: () => rechargerPage() }))

const CLE_MODE = 'vitfix.aj.mode.v2'
const PHRASE = 'phrase fictive de test'

type Chiffrement = typeof import('@/lib/administrateur-judiciaire/domain/sauvegarde/chiffrement')
let chiffrement: Chiffrement

async function monter(mode: 'reel' | 'demo', etat: 'accorde' | 'refuse' | 'indisponible' = 'accorde') {
  vi.resetModules()
  localStorage.setItem(CLE_MODE, mode)
  lireStockagePersistant.mockResolvedValue(etat)
  chiffrement = await import('@/lib/administrateur-judiciaire/domain/sauvegarde/chiffrement')
  const { SauvegardeModule } = await import('@/components/administrateur-judiciaire/modules/compte/SauvegardeModule')
  const { ToastProvider } = await import('@/components/administrateur-judiciaire/ui/toast')
  await act(async () => {
    render(
      <ToastProvider>
        <SauvegardeModule />
      </ToastProvider>,
    )
  })
}

/** Les champs sont obligatoires : leur libellé se termine par l'astérisque du composant Field. */
const saisir = (libelle: string | RegExp, valeur: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } })
const fichierFactice = (texte: string, taille = texte.length) =>
  ({ name: 'sauvegarde.vitfixaj', size: taille, text: async () => texte }) as unknown as File
const choisirFichier = (fichier: File) => fireEvent.change(screen.getByLabelText('Fichier de sauvegarde*'), { target: { files: [fichier] } })

beforeEach(() => {
  exporterBase.mockReset()
  importerBase.mockReset()
  restaurerDemonstration.mockReset()
  rechargerPage.mockReset()
  lireStockagePersistant.mockReset()
  URL.createObjectURL = vi.fn(() => 'blob:fictif')
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  localStorage.clear()
})

describe('mode données réelles : stockage persistant', () => {
  it('accordé', async () => {
    await monter('reel', 'accorde')
    expect(screen.getByRole('heading', { level: 1, name: 'Sauvegarde de la base locale' })).toBeInTheDocument()
    expect(screen.getByText('Stockage persistant accordé par le navigateur')).toBeInTheDocument()
  })

  it('refusé : message clair et conduite à tenir', async () => {
    await monter('reel', 'refuse')
    expect(screen.getByText('Le navigateur n’a pas accordé le stockage persistant')).toBeInTheDocument()
    expect(screen.getByText(/peut effacer la base locale.*Exportez la base régulièrement/)).toBeInTheDocument()
  })

  it('indisponible', async () => {
    await monter('reel', 'indisponible')
    expect(screen.getByText('Ce navigateur ne permet pas de demander le stockage persistant')).toBeInTheDocument()
  })
})

describe('mode données réelles : export', () => {
  it('phrase trop courte ou phrases différentes : refus à l’écran, rien n’est exporté', async () => {
    await monter('reel')
    saisir('Phrase de passe*', 'onze caract')
    saisir('Confirmer la phrase de passe*', 'onze caract')
    fireEvent.click(screen.getByRole('button', { name: 'Exporter la base chiffrée' }))
    expect(screen.getByRole('alert')).toHaveTextContent('au moins 12 caractères')
    saisir('Phrase de passe*', PHRASE)
    saisir('Confirmer la phrase de passe*', `${PHRASE} ?`)
    fireEvent.click(screen.getByRole('button', { name: 'Exporter la base chiffrée' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Les deux phrases de passe ne sont pas identiques')
    expect(exporterBase).not.toHaveBeenCalled()
  })

  it('export : message d’attente pendant la dérivation, fichier téléchargé, champs vidés, toast', async () => {
    await monter('reel')
    let terminer!: (resultat: unknown) => void
    exporterBase.mockReturnValue(new Promise((resolve) => (terminer = resolve)))
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    saisir('Phrase de passe*', PHRASE)
    saisir('Confirmer la phrase de passe*', PHRASE)
    fireEvent.click(screen.getByRole('button', { name: 'Exporter la base chiffrée' }))
    expect(exporterBase).toHaveBeenCalledWith(PHRASE)
    expect(await screen.findByText(/Chiffrement en cours/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exporter la base chiffrée' })).toBeDisabled()
    await act(async () => terminer({ nomFichier: 'vitfix-aj-sauvegarde-2026-12-16-0905.vitfixaj', contenu: '{}', lignes: 12 }))
    expect(clic).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Sauvegarde exportée')).toBeInTheDocument()
    expect(screen.getByText(/vitfix-aj-sauvegarde-2026-12-16-0905\.vitfixaj.*12 lignes/)).toBeInTheDocument()
    expect(screen.getByLabelText('Phrase de passe*')).toHaveValue('')
    expect(screen.queryByText(/Chiffrement en cours/)).toBeNull()
    clic.mockRestore()
  })

  it('export refusé : le motif est affiché', async () => {
    await monter('reel')
    exporterBase.mockRejectedValue(new chiffrement.ErreurSauvegarde('sauvegarde_trop_volumineuse'))
    saisir('Phrase de passe*', PHRASE)
    saisir('Confirmer la phrase de passe*', PHRASE)
    fireEvent.click(screen.getByRole('button', { name: 'Exporter la base chiffrée' }))
    expect(await screen.findByText(chiffrement.MESSAGES_ERREUR_SAUVEGARDE.sauvegarde_trop_volumineuse)).toBeInTheDocument()
  })

  it('donnée que la sauvegarde ne sait pas écrire : la table, la ligne et le champ sont affichés', async () => {
    await monter('reel')
    exporterBase.mockRejectedValue(
      new chiffrement.ErreurSauvegarde(
        'donnee_non_prise_en_charge',
        'table « lots », ligne « L9 », champ piece : type de donnée non pris en charge par la sauvegarde.',
      ),
    )
    saisir('Phrase de passe*', PHRASE)
    saisir('Confirmer la phrase de passe*', PHRASE)
    fireEvent.click(screen.getByRole('button', { name: 'Exporter la base chiffrée' }))
    expect(await screen.findByText(/rien n’a été exporté.*table « lots », ligne « L9 », champ piece/)).toBeInTheDocument()
  })
})

describe('mode données réelles : import', () => {
  it('fichier et phrase : message d’attente, import, puis rechargement de la page', async () => {
    await monter('reel')
    let terminer!: (resultat: unknown) => void
    importerBase.mockReturnValue(new Promise((resolve) => (terminer = resolve)))
    expect(screen.getByRole('button', { name: 'Importer la sauvegarde' })).toBeDisabled()
    choisirFichier(fichierFactice('{"entete":{}}'))
    saisir('Phrase de passe de la sauvegarde*', PHRASE)
    fireEvent.click(screen.getByRole('button', { name: 'Importer la sauvegarde' }))
    await waitFor(() => expect(importerBase).toHaveBeenCalledWith('{"entete":{}}', PHRASE))
    expect(await screen.findByText(/Déchiffrement en cours/)).toBeInTheDocument()
    expect(rechargerPage).not.toHaveBeenCalled()
    await act(async () => terminer({ lignes: 12 }))
    expect(rechargerPage).toHaveBeenCalledTimes(1)
  })

  it.each([
    'autre_version',
    'autre_compte',
    'autre_mode',
    'base_non_vide',
    'phrase_incorrecte_ou_fichier_altere',
    'fichier_illisible',
    'format_inconnu',
  ] as const)('refus « %s » : affiché en clair, pas de rechargement', async (code) => {
    await monter('reel')
    importerBase.mockRejectedValue(new chiffrement.ErreurSauvegarde(code))
    choisirFichier(fichierFactice('{}'))
    saisir('Phrase de passe de la sauvegarde*', PHRASE)
    fireEvent.click(screen.getByRole('button', { name: 'Importer la sauvegarde' }))
    expect(await screen.findByText(chiffrement.MESSAGES_ERREUR_SAUVEGARDE[code])).toBeInTheDocument()
    expect(rechargerPage).not.toHaveBeenCalled()
  })

  it('fichier trop volumineux : refusé avant toute lecture', async () => {
    await monter('reel')
    const lecture = vi.fn(async () => '{}')
    choisirFichier({ name: 'gros.vitfixaj', size: chiffrement.TAILLE_MAX_FICHIER + 1, text: lecture } as unknown as File)
    saisir('Phrase de passe de la sauvegarde*', PHRASE)
    fireEvent.click(screen.getByRole('button', { name: 'Importer la sauvegarde' }))
    expect(await screen.findByText(chiffrement.MESSAGES_ERREUR_SAUVEGARDE.fichier_trop_volumineux)).toBeInTheDocument()
    expect(lecture).not.toHaveBeenCalled()
    expect(importerBase).not.toHaveBeenCalled()
  })

  it('erreur inattendue : message générique, sans détail technique', async () => {
    await monter('reel')
    importerBase.mockRejectedValue(new Error('détail interne'))
    choisirFichier(fichierFactice('{}'))
    saisir('Phrase de passe de la sauvegarde*', PHRASE)
    fireEvent.click(screen.getByRole('button', { name: 'Importer la sauvegarde' }))
    expect(await screen.findByText('L’import a échoué : rien n’a été écrit dans la base.')).toBeInTheDocument()
    expect(screen.queryByText(/détail interne/)).toBeNull()
  })

  it('aucun bouton d’effacement en mode réel', async () => {
    await monter('reel')
    expect(screen.queryByRole('button', { name: /restaurer|effacer|vider|réinitialiser/i })).toBeNull()
  })
})

describe('démonstration', () => {
  it('ni export ni import ; « Restaurer la démonstration » en deux clics', async () => {
    await monter('demo')
    expect(screen.getByText('La sauvegarde n’existe qu’en mode données réelles')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /exporter|importer/i })).toBeNull()
    expect(screen.queryByLabelText(/phrase de passe/i)).toBeNull()
    expect(lireStockagePersistant).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Restaurer la démonstration' }))
    expect(restaurerDemonstration).not.toHaveBeenCalled()
    restaurerDemonstration.mockResolvedValue(undefined)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer : remettre la démonstration à zéro' }))
    })
    expect(restaurerDemonstration).toHaveBeenCalledTimes(1)
  })

  it('quitter le bouton annule la confirmation ; un échec est affiché', async () => {
    await monter('demo')
    fireEvent.click(screen.getByRole('button', { name: 'Restaurer la démonstration' }))
    fireEvent.blur(screen.getByRole('button'))
    expect(screen.getByRole('button', { name: 'Restaurer la démonstration' })).toBeInTheDocument()
    restaurerDemonstration.mockRejectedValue(new Error('panne'))
    fireEvent.click(screen.getByRole('button', { name: 'Restaurer la démonstration' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer : remettre la démonstration à zéro' }))
    expect(await screen.findByText('La démonstration n’a pas pu être remise à zéro.')).toBeInTheDocument()
  })
})
