// Écran « Seguros » actuel : ce qu'il fait et que btp-seguros-ecran.test.tsx ne garde pas. Écrit et passé avant d'en sortir la
// logique, pour prouver qu'elle n'a pas changé. Données fictives.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ATELIER, BENNE, contexteSeguros, police, serveurSeguros, ZOE } from '../helpers/seguros'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { toast } from 'sonner'
import { SegurosSection } from '@/components/dashboard/btp/SegurosSection'

let serveur: ReturnType<typeof serveurSeguros>
beforeEach(() => {
  etat.locale = 'fr'
  serveur = serveurSeguros()
  vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => serveur.repondre(init)))
})
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

const ouvrir = async (onglet?: RegExp) => {
  render(<SegurosSection />)
  const bouton = await screen.findByRole('button', { name: onglet ?? /Véhicules|Viaturas/ })
  if (onglet) fireEvent.click(bouton)
}
const ligne = (id: string) => within(document.querySelector<HTMLElement>(`[data-seguro="${id}"]`)!)
const cliquer = (zone: Pick<typeof screen, 'getByRole'>, name: string | RegExp) => fireEvent.click(zone.getByRole('button', { name }))
const ordre = (selecteur: string, attribut: string) => [...document.querySelectorAll(selecteur)].map((e) => e.getAttribute(attribut))

describe('rangement des assurances', () => {
  it('véhicules du répertoire par nom, puis les autres véhicules ; chaque liste par échéance', async () => {
    await ouvrir()
    expect(ordre('[data-viatura]', 'data-viatura')).toEqual([ATELIER.id, BENNE.id, ZOE.id])
    expect(ordre('[data-seguro]', 'data-seguro')).toEqual(['proche', 'loin', 'echue', 'retiree', 'libre'])
    expect(ligne('retiree').getByText('Remorque · RR-99-SS (retiré du répertoire)')).toBeTruthy()
    expect(ligne('libre').getByText('Kangoo de prêt')).toBeTruthy()
  })

  it('compteurs : deux alertes de police et un véhicule sans assurance, une alerte pour la société', async () => {
    await ouvrir()
    expect(screen.getByRole('button', { name: /Véhicules/ }).textContent).toContain('3')
    expect(screen.getByRole('button', { name: /Société/ }).textContent).toContain('1')
    // 1 200 € + 0 € + 50 € par mois ; les deux assurances échues ne comptent pas.
    expect(screen.getByRole('status').textContent?.replaceAll(/\s/g, ' ')).toBe(
      'Attention : 2 assurances expirées · 1 à renouveler dans les 30 jours · 1 véhicule sans assurance enregistrée. Coût annuel des assurances en cours : 1 800,00 €.',
    )
  })

  it('assurance dont le véhicule a disparu et que rien ne nomme : « Véhicule » ; tout à jour : une phrase', async () => {
    serveur.lire = contexteSeguros({ viaturas: [], seguros: [police({ id: 'seule', viaturaId: BENNE.id })] })
    await ouvrir()
    expect(ligne('seule').getByText('Véhicule')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Toutes les assurances sont à jour.')
  })

  it.each([
    ['fr', /Véhicules/, 'Aucun véhicule au répertoire et aucune assurance de véhicule enregistrée.', /Société/, 'Aucune assurance de la société enregistrée.'],
    ['pt', /Viaturas/, 'Nenhuma viatura no inventário e nenhum seguro de viatura registado.', /Empresa/, 'Nenhum seguro da empresa registado.'],
  ])('rien d’enregistré, en %s', async (locale, vehicules, aucunVehicule, societe, aucune) => {
    etat.locale = locale
    serveur.lire = contexteSeguros({ viaturas: [], seguros: [] })
    await ouvrir(vehicules)
    expect(screen.getByText(aucunVehicule)).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    cliquer(screen, societe)
    expect(screen.getByText(aucune)).toBeTruthy()
  })
})

describe('envois', () => {
  it('modifier : toute la fiche repart, avec le véhicule choisi et la prime lue avec sa virgule', async () => {
    await ouvrir()
    cliquer(ligne('proche'), 'Modifier')
    fireEvent.change(screen.getByRole('combobox', { name: /Véhicule/ }), { target: { value: ZOE.id } })
    fireEvent.change(screen.getByRole('textbox', { name: /Prime/ }), { target: { value: '1 250,5' } })
    cliquer(screen, 'Enregistrer')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Assurance enregistrée.'))
    expect(serveur.envois).toEqual([{
      action: 'modifier', id: 'proche',
      seguro: {
        categorie: 'vehicule', viaturaId: ZOE.id, objet: null, typeAssurance: 'flotte', assureur: 'Mutuelle A', numeroPolice: 'P-2',
        dateDebut: '2029-06-20', echeance: '2030-06-20', prime: 1250.5, periodicite: 'annuelle', intermediaire: 'Courtier B', notes: 'Bris de glace compris.',
      },
    }])
    expect(serveur.lectures).toBe(2)
  })

  it('refus à la modification : la saisie reste ; assurance disparue : le formulaire se ferme et la liste est relue', async () => {
    serveur.ecrire = { status: 422, corps: { error: 'viatura_inconnue' } }
    await ouvrir()
    cliquer(ligne('proche'), 'Modifier')
    cliquer(screen, 'Enregistrer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Ce véhicule n’est plus dans le répertoire Outillage et véhicules : rechargez la page.'))
    expect(screen.getByText('Modifier l’assurance')).toBeTruthy()
    expect(serveur.lectures).toBe(1)
    serveur.ecrire = { status: 404, corps: { error: 'seguro_introuvable' } }
    cliquer(screen, 'Enregistrer')
    await waitFor(() => expect(screen.queryByText('Modifier l’assurance')).toBeNull())
    expect(toast.success).not.toHaveBeenCalled()
    await waitFor(() => expect(serveur.lectures).toBe(2))
  })

  it('double clic : une seule création ; réseau coupé : le message le dit, la saisie reste', async () => {
    serveur.ecrire = new Error('coupé')
    await ouvrir(/Société/)
    cliquer(screen, '+ Ajouter une assurance de la société')
    fireEvent.change(screen.getByRole('textbox', { name: /Assureur/ }), { target: { value: 'Mutuelle F' } })
    fireEvent.change(screen.getByLabelText(/Date de renouvellement/), { target: { value: '2031-02-01' } })
    cliquer(screen, 'Enregistrer')
    cliquer(screen, 'Enregistrer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Pas de réseau : rien n’a été enregistré. Réessayez.'))
    expect(serveur.envois).toHaveLength(1)
    expect((screen.getByRole('textbox', { name: /Assureur/ }) as HTMLInputElement).value).toBe('Mutuelle F')
  })

  it('renouveler : la même date est refusée sans rien envoyer ; la prime vidée part vide ; refus du serveur, la ligne reste ouverte', async () => {
    await ouvrir()
    cliquer(ligne('proche'), 'Renouveler')
    const date = ligne('proche').getByLabelText('Nouvelle échéance')
    fireEvent.change(date, { target: { value: '2030-06-20' } })
    cliquer(ligne('proche'), 'Confirmer')
    expect(toast.error).toHaveBeenCalledWith('La nouvelle échéance doit être après l’actuelle.')
    expect(serveur.envois).toEqual([])
    serveur.ecrire = { status: 422, corps: { error: 'echeance_non_repoussee' } }
    fireEvent.change(date, { target: { value: '2031-06-20' } })
    fireEvent.change(ligne('proche').getByRole('textbox', { name: 'Prime (€)' }), { target: { value: '' } })
    cliquer(ligne('proche'), 'Confirmer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
    expect(serveur.envois).toEqual([{ action: 'renouveler', id: 'proche', echeance: '2031-06-20', prime: null }])
    expect(ligne('proche').getByRole('button', { name: 'Confirmer' })).toBeTruthy()
    expect(serveur.lectures).toBe(1)
  })

  it('supprimer une assurance déjà partie est une réussite ; un autre refus garde la ligne et ne relit rien', async () => {
    serveur.ecrire = { status: 500, corps: {} }
    await ouvrir()
    const supprimer = () => { cliquer(ligne('libre'), 'Supprimer'); cliquer(ligne('libre'), 'Oui') }
    supprimer()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('L’enregistrement a échoué. Réessayez.'))
    expect(serveur.lectures).toBe(1)
    serveur.ecrire = { status: 404, corps: { error: 'seguro_introuvable' } }
    supprimer()
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Assurance supprimée.'))
    expect(serveur.lectures).toBe(2)
  })

  it('changer d’onglet ferme le formulaire ouvert', async () => {
    await ouvrir()
    cliquer(ligne('echue'), 'Modifier')
    cliquer(screen, /Société/)
    expect(screen.queryByText('Modifier l’assurance')).toBeNull()
  })
})
