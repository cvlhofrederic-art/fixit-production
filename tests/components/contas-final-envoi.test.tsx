/**
 * Fenêtre d'une dépense, écran Notes de frais du design final : une photo choisie n'est jamais perdue, une dépense n'est
 * jamais créée deux fois, et ce qui est refusé se dit sous le champ. Serveur simulé, données inventées.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ oublierDepensesBTP: vi.fn(), useBTPData: () => ({ items: [{ id: 'mien', titre: 'Mon chantier', statut: 'En cours' }] }) }))
const reduction = vi.hoisted(() => ({ attendre: async () => {} }))
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: async () => { await reduction.attendre(); return { dataUrl: '', redimensionnee: false } } }))

import { toast } from 'sonner'
import { oublierDepensesBTP } from '@/lib/hooks/use-btp-data'
import { TAILLE_MAX_FICHIER_CONTA } from '@/lib/btp/contas'
import { choisir, cliquer, ecrire, GESTION, montrer, ouvrirFenetre, photo, uneListe } from '../helpers/contas-final'
import { enJson, enSuspens, uneConta } from '../helpers/serveur-contas'

const NOUVELLE = 'Nouvelle dépense'
const enregistrer = (fenetre: HTMLElement) => cliquer(within(fenetre).getByRole('button', { name: 'Enregistrer' }))
const fermee = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
const allerAu = async (nom: string, mois: string) => { await cliquer(screen.getByRole('button', { name: nom })); await screen.findByRole('heading', { name: mois }) }
type Serveur = Awaited<ReturnType<typeof montrer>>['serveur']
const creations = (serveur: Serveur) => serveur.ecritures().filter(({ methode, url }) => methode === 'POST' && url.endsWith('/contas'))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-04T12:00:00Z'))
  reduction.attendre = async () => {}
  let rang = 0
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => `blob:apercu-${++rang}`), revokeObjectURL: vi.fn() }))
})
afterEach(async () => {
  // Un brouillon vit dans la page : l'essai suivant repart sans lui.
  const annuler = screen.queryByRole('button', { name: 'Annuler' })
  if (annuler) await cliquer(annuler)
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('une nouvelle dépense', () => {
  it('part avec ses champs et ses photos ; le mois, l’année et les dépenses des chantiers suivent', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre(NOUVELLE)
    await choisir(fenetre, photo('un.jpg'), photo('deux.pdf', 20, 'application/pdf'))
    expect(within(fenetre).getByAltText('un.jpg')).toBeTruthy()
    expect(within(fenetre).getByText('deux.pdf')).toBeTruthy()
    fireEvent.click(within(fenetre).getByRole('radio', { name: 'Repas' }))
    fireEvent.click(within(fenetre).getByRole('radio', { name: /Avancé par l'employé/ }))
    fireEvent.change(within(fenetre).getByRole('combobox', { name: 'Employé' }), { target: { value: 'm2' } })
    fireEvent.change(within(fenetre).getByRole('combobox', { name: /Chantier/ }), { target: { value: 'c1' } })
    ecrire(fenetre, /Montant payé/, '12,50')
    ecrire(fenetre, /Fournisseur/, 'Cantine')
    await enregistrer(fenetre)
    await fermee()
    const { corps } = creations(serveur)[0]
    expect(Object.fromEntries([...(corps as FormData)].filter(([cle]) => cle !== 'fichier'))).toMatchObject({
      date: '2026-12-04', categorie: 'repas', valeur: '12.5', payePar: 'employe', membreId: 'm2', chantierId: 'c1', fournisseur: 'Cantine', nifEmpresa: 'true',
    })
    expect((corps as FormData).getAll('fichier').map((f) => (f as File).name)).toEqual(['un.jpg', 'deux.pdf'])
    expect(screen.getByRole('row', { name: /Cantine/ })).toBeTruthy()
    expect(oublierDepensesBTP).toHaveBeenCalled()
    expect(serveur.appels.filter(({ url }) => url.includes('annee='))).toHaveLength(2)
  })

  it('le montant refusé se dit et prend le focus ; corrigé, le message part et l’envoi aussi', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '1.234')
    await enregistrer(fenetre)
    const champ = within(fenetre).getByLabelText(/Montant payé/)
    expect(within(fenetre).getByRole('alert')).toHaveTextContent('sans séparateur de milliers')
    expect(champ).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(document.activeElement).toBe(champ))
    expect(serveur.ecritures()).toEqual([])
    ecrire(fenetre, /Montant payé/, '1234')
    expect(champ).not.toHaveAttribute('aria-invalid', 'true')
    await enregistrer(fenetre)
    await fermee()
    expect(creations(serveur)).toHaveLength(1)
  })

  it('un clic à côté ne ferme pas ; « Annuler » ferme et garde la saisie et la photo pour la prochaine ouverture', async () => {
    const { container, unmount } = await montrer()
    const fenetre = await ouvrirFenetre(NOUVELLE)
    await choisir(fenetre, photo('ticket.jpg'))
    ecrire(fenetre, /Montant payé/, '7')
    fireEvent.mouseDown(fenetre.parentElement!, { detail: 1 })
    expect(screen.getByRole('dialog')).toBeTruthy()
    await cliquer(within(fenetre).getByRole('button', { name: 'Annuler' }))
    await fermee()
    unmount()
    expect(container.innerHTML).toBe('')
    await montrer()
    const rouverte = await ouvrirFenetre(NOUVELLE)
    expect(within(rouverte).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('7')
    expect(within(rouverte).getByAltText('ticket.jpg')).toBeTruthy()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    await cliquer(within(rouverte).getByRole('button', { name: /^Retirer ticket\.jpg/ }))
    ecrire(rouverte, /Montant payé/, '')
  })

  it('deux salariés d’une même société sur le même poste : la saisie de l’un ne s’ouvre pas chez l’autre', async () => {
    const montant = async (salarie: string) => {
      const { unmount } = await montrer([], { identite: { id: salarie, user_id: 'societe', fiche_societe_id: 'fiche-societe' } })
      const fenetre = await ouvrirFenetre(NOUVELLE)
      const champ = within(fenetre).getByLabelText<HTMLInputElement>(/Montant payé/)
      const trouve = champ.value
      return { trouve, quitter: async (saisi: string) => { ecrire(fenetre, /Montant payé/, saisi); await cliquer(within(fenetre).getByRole('button', { name: 'Annuler' })); unmount() } }
    }
    const premier = await montant('salarie-un')
    await premier.quitter('77,70')
    const second = await montant('salarie-deux')
    expect(second.trouve).toBe('')
    await second.quitter('')
    const retour = await montant('salarie-un')
    expect(retour.trouve).toBe('77,70')
    await retour.quitter('')
  })

  it('fermée pendant qu’une photo se prépare, elle l’attend et la garde', async () => {
    await montrer()
    const fenetre = await ouvrirFenetre(NOUVELLE)
    let finir = () => {}
    reduction.attendre = () => new Promise<void>((r) => { finir = r })
    await choisir(fenetre, photo('lente.jpg'))
    expect(within(fenetre).getByText('Préparation du justificatif…')).toBeTruthy()
    await cliquer(within(fenetre).getByRole('button', { name: 'Annuler' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    await act(async () => { finir() })
    await fermee()
    const rouverte = await ouvrirFenetre(NOUVELLE)
    expect(within(rouverte).getByAltText('lente.jpg')).toBeTruthy()
    await cliquer(within(rouverte).getByRole('button', { name: /^Retirer lente\.jpg/ }))
  })

  it('« Enregistrer » pendant qu’une photo se prépare : l’attente se voit, aucun autre choix ne se perd, elle part une fois', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '13')
    let finir = () => {}
    reduction.attendre = () => new Promise<void>((r) => { finir = r })
    await choisir(fenetre, photo('lente.jpg'))
    await enregistrer(fenetre)
    expect(within(fenetre).getByRole('button', { name: 'Enregistrement…' })).toBeDisabled()
    for (const nom of ['Annuler', 'Prendre une photo', 'Choisir un fichier']) expect(within(fenetre).getByRole('button', { name: nom })).toBeDisabled()
    fireEvent.keyDown(fenetre, { key: 'Escape' })
    await act(async () => { finir() })
    await fermee()
    expect(creations(serveur)).toHaveLength(1)
    expect(serveur.contas.filter(({ valeur }) => valeur === 13).map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([['lente.jpg']])
    // Partie, elle ne se propose pas une seconde fois.
    expect(within(await ouvrirFenetre(NOUVELLE)).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('')
  })

  it('écran quitté pendant que la photo d’une dépense qui part se prépare, puis rouvert : elle ne se propose pas une seconde fois', async () => {
    const { unmount } = await montrer([])
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '14')
    let finir = () => {}
    reduction.attendre = () => new Promise<void>((r) => { finir = r })
    await choisir(fenetre, photo('lente.jpg'))
    await enregistrer(fenetre)
    unmount()
    const { serveur } = await montrer([])
    const rouverte = await ouvrirFenetre(NOUVELLE)
    const montant = () => within(screen.getByRole('dialog')).getByLabelText<HTMLInputElement>(/Montant payé/).value
    expect(montant()).toBe('')
    await act(async () => { finir() })
    await waitFor(() => expect(creations(serveur)).toHaveLength(1))
    expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.map(({ nom }) => nom)])).toEqual([[14, ['lente.jpg']]])
    await cliquer(within(rouverte).getByRole('button', { name: 'Annuler' }))
    await fermee()
    await ouvrirFenetre(NOUVELLE)
    expect(montant()).toBe('')
  })

  it('écran quitté pendant cette attente, puis envoi refusé : la saisie revient avec toutes ses vignettes', async () => {
    const { unmount } = await montrer([])
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '15')
    await choisir(fenetre, photo('prete.jpg'))
    let finir = () => {}
    reduction.attendre = () => new Promise<void>((r) => { finir = r })
    await choisir(fenetre, photo('lente.jpg'))
    await enregistrer(fenetre)
    unmount()
    const { serveur } = await montrer([])
    serveur.detourner = ({ methode }) => (methode === 'POST' ? enJson({ error: 'date_future' }, 400) : undefined)
    await act(async () => { finir() })
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    serveur.detourner = undefined
    const rouverte = await ouvrirFenetre(NOUVELLE)
    const vignettes = [...rouverte.querySelectorAll('img')].map(({ src }) => src)
    expect(vignettes).toHaveLength(2)
    expect(vi.mocked(URL.revokeObjectURL).mock.calls.filter(([adresse]) => vignettes.includes(adresse))).toEqual([])
    await enregistrer(rouverte)
    await fermee()
    expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[15, 2]])
  })

  it.each([
    ['prête', () => {}, 2],
    ['illisible', () => { vi.mocked(URL.createObjectURL).mockImplementationOnce(() => { throw new Error('mémoire pleine') }) }, 1],
  ])('deux photos se préparent, écran quitté pendant l’attente : la première %s, la dépense ne se propose toujours pas, puis part une fois', async (_cas, preparer, attendues) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { unmount } = await montrer([])
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '18')
    const pretes: Array<() => void> = []
    reduction.attendre = () => new Promise<void>((r) => { pretes.push(r) })
    await choisir(fenetre, photo('une.jpg'))
    await choisir(fenetre, photo('deux.jpg'))
    await enregistrer(fenetre)
    unmount()
    const { serveur } = await montrer([])
    preparer()
    await act(async () => { pretes[0]() })
    await waitFor(() => expect(pretes).toHaveLength(2))
    const rouverte = await ouvrirFenetre(NOUVELLE)
    expect(within(rouverte).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('')
    await act(async () => { pretes[1]() })
    await waitFor(() => expect(creations(serveur)).toHaveLength(1))
    expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[18, attendues]])
  })

  it('montant effacé pendant cette attente, puis écran quitté : rien ne part, et la saisie revient avec sa photo', async () => {
    const { unmount } = await montrer([])
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '19')
    ecrire(fenetre, /Fournisseur/, 'Cantine')
    let finir = () => {}
    reduction.attendre = () => new Promise<void>((r) => { finir = r })
    await choisir(fenetre, photo('lente.jpg'))
    await enregistrer(fenetre)
    ecrire(fenetre, /Montant payé/, '')
    unmount()
    const { serveur } = await montrer([])
    await act(async () => { finir() })
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    const rouverte = await ouvrirFenetre(NOUVELLE)
    expect(within(rouverte).getByLabelText<HTMLInputElement>(/Fournisseur/).value).toBe('Cantine')
    expect(within(rouverte).getByAltText('lente.jpg')).toBeTruthy()
    ecrire(rouverte, /Montant payé/, '19')
    await enregistrer(rouverte)
    await fermee()
    expect(serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[19, 1]])
  })

  it('deux saisies en attente, écran quitté pendant que la photo de l’une se prépare : l’autre se propose encore', async () => {
    const premier = await montrer([])
    ecrire(await ouvrirFenetre(NOUVELLE), /Montant payé/, '16')
    const creation = enSuspens()
    premier.serveur.detourner = ({ methode }) => (methode === 'POST' ? creation.reponse : undefined)
    await enregistrer(screen.getByRole('dialog'))
    premier.unmount()
    const second = await montrer([])
    ecrire(await ouvrirFenetre(NOUVELLE), /Montant payé/, '17')
    await act(async () => { creation.partir(enJson({ error: 'date_future' }, 400)) })
    await cliquer(screen.getByRole('button', { name: 'Annuler' }))
    const reprise = await ouvrirFenetre(NOUVELLE)
    const montant = (fenetre: HTMLElement) => within(fenetre).getByLabelText<HTMLInputElement>(/Montant payé/).value
    expect(montant(reprise)).toBe('16')
    let finir = () => {}
    reduction.attendre = () => new Promise<void>((r) => { finir = r })
    await choisir(reprise, photo('lente.jpg'))
    await enregistrer(reprise)
    second.unmount()
    await act(async () => { finir() })
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    await montrer([])
    const autre = await ouvrirFenetre(NOUVELLE)
    expect(montant(autre)).toBe('17')
    await enregistrer(autre)
    await fermee()
  })

  it('un refus du serveur garde la fenêtre, la saisie et la photo', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre(NOUVELLE)
    await choisir(fenetre, photo('ticket.jpg'))
    ecrire(fenetre, /Montant payé/, '7')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? enJson({ error: 'date_future' }, 400) : undefined)
    await enregistrer(fenetre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(within(fenetre).getByAltText('ticket.jpg')).toBeTruthy()
    expect(within(fenetre).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('7')
    serveur.detourner = undefined
    await enregistrer(fenetre)
    await fermee()
    expect(creations(serveur)).toHaveLength(2)
    expect(serveur.contas.filter(({ valeur }) => valeur === 7)).toHaveLength(1)
  })

  it('pendant l’envoi, le bouton dit « Enregistrement… » et les lecteurs d’écran l’entendent ; refusée, il redevient « Enregistrer »', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '12,50')
    const creation = enSuspens()
    serveur.detourner = ({ methode }) => (methode === 'POST' ? creation.reponse : undefined)
    await enregistrer(fenetre)
    expect(within(fenetre).getByRole('button', { name: 'Enregistrement…' })).toBeDisabled()
    expect(within(fenetre).getByRole('status')).toHaveTextContent('Enregistrement…')
    await act(async () => { creation.partir(enJson({ error: 'montant_invalide' }, 400)); await creation.reponse })
    await waitFor(() => expect(within(fenetre).getByRole('button', { name: 'Enregistrer' })).toBeEnabled())
    expect(within(fenetre).getByRole('status')).toBeEmptyDOMElement()
  })

  it('datée d’un autre mois, l’écran la suit', async () => {
    await montrer()
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '9')
    ecrire(fenetre, /Date de la dépense/, '2026-11-20')
    ecrire(fenetre, /Fournisseur/, 'De novembre')
    await enregistrer(fenetre)
    expect(await screen.findByRole('heading', { name: 'Novembre 2026' })).toBeTruthy()
    expect(await screen.findByRole('row', { name: /De novembre/ })).toBeTruthy()
  })

  it('des justificatifs refusés après la création : la fiche s’ouvre avec eux, « Renvoyer » les envoie', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre(NOUVELLE)
    const lourd = 6 * 1024 * 1024
    await choisir(fenetre, photo('a.pdf', lourd, 'application/pdf'), photo('b.pdf', lourd + 1, 'application/pdf'))
    ecrire(fenetre, /Montant payé/, '11')
    serveur.detourner = ({ methode, url }) => (methode === 'POST' && url.endsWith('/fichiers') ? enJson({ error: 'type_refuse' }, 415) : undefined)
    await enregistrer(fenetre)
    const fiche = await screen.findByRole('dialog', { name: 'Modifier la dépense' })
    expect(within(fiche).getByRole('alert')).toHaveTextContent("1 justificatif n'est pas parti.")
    expect(vi.mocked(toast.warning).mock.calls).toEqual([['Dépense enregistrée, mais certains justificatifs ne sont pas partis : appuyez sur « Renvoyer ».']])
    serveur.detourner = undefined
    await cliquer(within(fiche).getByRole('button', { name: 'Renvoyer' }))
    await waitFor(() => expect(within(fiche).queryByRole('alert')).toBeNull())
    expect(serveur.contas.find(({ valeur }) => valeur === 11)?.fichiers.map(({ nom }) => nom)).toEqual(['a.pdf', 'b.pdf'])
    expect(creations(serveur)).toHaveLength(1)
  })
})

/** Choisit une photo qui se prépare tant qu'on ne la laisse pas finir. */
async function choisirUnePhotoLente(fenetre: HTMLElement): Promise<() => Promise<void>> {
  const preparation = Promise.withResolvers<void>()
  reduction.attendre = () => preparation.promise
  await choisir(fenetre, photo('lente.jpg', 44))
  return () => act(async () => { preparation.resolve() })
}

describe('jamais deux fois la même dépense', () => {
  const remplir = async (serveur: Serveur, montant: string) => {
    const fenetre = await ouvrirFenetre(NOUVELLE)
    await choisir(fenetre, photo('ticket.jpg', 33))
    ecrire(fenetre, /Montant payé/, montant)
    return fenetre
  }
  /** Le serveur enregistre la dépense, mais sa réponse n'arrive pas. */
  const perdreLaReponse = (serveur: Serveur, montant: number, fichiers = [{ id: 'f', nom: 'ticket.jpg', type: 'image/jpeg', taille: 33 }]) => {
    serveur.contas = [uneConta({ valeur: montant, date: '2026-12-04', fournisseur: null, fichiers, creeLe: new Date().toISOString() }), ...serveur.contas]
    return Promise.reject<Response>(new TypeError('réseau coupé'))
  }

  it('la réponse perdue : la dépense enregistrée est retrouvée, rien ne repart', async () => {
    const { serveur } = await montrer()
    const fenetre = await remplir(serveur, '41')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(serveur, 41) : undefined)
    await enregistrer(fenetre)
    await fermee()
    expect(creations(serveur)).toHaveLength(1)
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(serveur.contas.filter(({ valeur }) => valeur === 41)).toHaveLength(1)
  })

  it('retrouvée sans son justificatif : lui seul repart', async () => {
    const { serveur } = await montrer()
    const fenetre = await remplir(serveur, '42')
    serveur.detourner = ({ methode, url }) => (methode === 'POST' && url.endsWith('/contas') ? perdreLaReponse(serveur, 42, []) : undefined)
    await enregistrer(fenetre)
    await fermee()
    expect(serveur.contas.filter(({ valeur }) => valeur === 42).map(({ fichiers }) => fichiers.length)).toEqual([1])
  })

  it('le réseau coupé aussi à la relecture : l’échec se dit, et le nouvel essai cherche avant de créer', async () => {
    const { serveur } = await montrer()
    const fenetre = await remplir(serveur, '43')
    let coupe = true
    serveur.detourner = ({ methode }) => {
      if (!coupe) return undefined
      return methode === 'POST' ? perdreLaReponse(serveur, 43) : Promise.reject<Response>(new TypeError('réseau coupé'))
    }
    await enregistrer(fenetre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(within(fenetre).getByAltText('ticket.jpg')).toBeTruthy()
    coupe = false
    await enregistrer(fenetre)
    await fermee()
    expect(creations(serveur)).toHaveLength(1)
    expect(serveur.contas.filter(({ valeur }) => valeur === 43)).toHaveLength(1)
  })

  it('vue ensuite dans la liste : elle ne se propose plus, et la suivante, saisie depuis un autre mois, ne la remplace pas', async () => {
    const { serveur } = await montrer()
    const fenetre = await remplir(serveur, '47')
    let coupe = true
    serveur.detourner = ({ methode }) => {
      if (!coupe) return undefined
      return methode === 'POST' ? perdreLaReponse(serveur, 47) : Promise.reject<Response>(new TypeError('réseau coupé'))
    }
    await enregistrer(fenetre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    await cliquer(within(fenetre).getByRole('button', { name: 'Annuler' }))
    await fermee()
    coupe = false
    await allerAu('Mois précédent', 'Novembre 2026')
    await allerAu('Mois suivant', 'Décembre 2026')
    expect(await screen.findByRole('row', { name: /47\s€/ })).toBeTruthy()
    // Les totaux de l'année avaient été lus sans elle.
    expect(serveur.appels.filter(({ url }) => url.includes('annee='))).toHaveLength(2)
    await allerAu('Mois précédent', 'Novembre 2026')
    await waitFor(() => expect(screen.getByRole('button', { name: NOUVELLE })).toBeEnabled())
    const autre = await ouvrirFenetre(NOUVELLE)
    expect(within(autre).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('')
    expect(within(autre).queryByAltText('ticket.jpg')).toBeNull()
    ecrire(autre, /Montant payé/, '99')
    await enregistrer(autre)
    await fermee()
    expect(serveur.contas.filter(({ valeur }) => valeur === 47 || valeur === 99).map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[99, 0], [47, 1]])
  })

  const PANNE = () => enJson({ error: 'erreur_serveur' }, 500)
  it.each([
    ['la relecture arrive ensuite', (serveur: Serveur) => enJson({ disponible: true, contas: serveur.contas }), false],
    ['la relecture échoue aussi', PANNE, false],
    ['un autre mois s’ouvre, puis la relecture échoue', PANNE, true],
  ])('réponse perdue, écran quitté puis rouvert sur la liste qui la montre ; %s : elle est dite enregistrée, et ne se propose plus', async (_cas, relire, autreMois) => {
    const { serveur, unmount } = await montrer([])
    const fenetre = await remplir(serveur, '48')
    const relecture = enSuspens()
    serveur.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(serveur, 48) : relecture.reponse)
    await enregistrer(fenetre)
    unmount()
    await montrer(serveur.contas)
    expect(screen.getAllByRole('row', { name: /48\s€/ })).not.toHaveLength(0)
    if (autreMois) await allerAu('Mois précédent', 'Novembre 2026')
    await act(async () => { relecture.partir(relire(serveur)) })
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(toast.error).not.toHaveBeenCalled()
    expect(within(await ouvrirFenetre(NOUVELLE)).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('')
  })

  it.each([['fermée', false], ['ouverte', true]])('vue dans la liste avant que tout se perde, la fenêtre suivante %s : elle ne se propose plus, et une autre dépense ne la remplace pas', async (_cas, dejaOuverte) => {
    const { serveur, unmount } = await montrer([])
    const fenetre = await remplir(serveur, '49')
    const creation = enSuspens()
    serveur.detourner = ({ methode }) => {
      if (methode !== 'POST') return undefined
      perdreLaReponse(serveur, 49).catch(() => {})
      return creation.reponse
    }
    await enregistrer(fenetre)
    unmount()
    const { serveur: suivant } = await montrer(serveur.contas)
    if (dejaOuverte) await ouvrirFenetre(NOUVELLE)
    suivant.detourner = PANNE
    await act(async () => { creation.partir(PANNE()) })
    await waitFor(() => expect(vi.mocked(toast.success).mock.calls.length + vi.mocked(toast.error).mock.calls.length).toBe(1))
    suivant.detourner = undefined
    const autre = dejaOuverte ? screen.getByRole('dialog') : await ouvrirFenetre(NOUVELLE)
    expect(within(autre).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('')
    ecrire(autre, /Montant payé/, '99')
    await enregistrer(autre)
    await fermee()
    expect(within(await ouvrirFenetre(NOUVELLE)).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('')
    expect(suivant.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[99, 0], [49, 1]])
  })

  it('la réponse tardive d’un envoi quitté ne fait pas oublier le suivant, perdu à son tour', async () => {
    const { serveur, unmount } = await montrer([])
    const premiere = await remplir(serveur, '46')
    const relecture = enSuspens()
    serveur.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(serveur, 46) : relecture.reponse)
    await enregistrer(premiere)
    unmount()
    const { serveur: suivant } = await montrer(serveur.contas)
    const seconde = await remplir(suivant, '45')
    suivant.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(suivant, 45) : PANNE())
    await enregistrer(seconde)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    suivant.detourner = undefined
    await act(async () => { relecture.partir(enJson({ disponible: true, contas: serveur.contas })) })
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    await enregistrer(seconde)
    await fermee()
    expect(suivant.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])).toEqual([[45, 1], [46, 1]])
  })

  /** Une première dépense dont la réponse se perd et dont la relecture n'en finit pas, puis l'écran quitté et rouvert, qui ne la montre pas. */
  const envoiSansNouvelle = async () => {
    const { serveur, unmount } = await montrer([])
    const fenetre = await remplir(serveur, '43')
    const relecture = enSuspens()
    serveur.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(serveur, 43) : relecture.reponse)
    await enregistrer(fenetre)
    unmount()
    const { serveur: suivant } = await montrer([])
    suivant.contas = serveur.contas
    return { suivant, relecture }
  }
  const enBase = (serveur: Serveur) => serveur.contas.map(({ valeur, fichiers }) => [valeur, fichiers.length])

  it('une autre dépense saisie pendant que la première se cherche encore : les deux restent', async () => {
    const { suivant, relecture } = await envoiSansNouvelle()
    await enregistrer(await remplir(suivant, '99'))
    await fermee()
    await act(async () => { relecture.partir(enJson({ disponible: true, contas: suivant.contas })) })
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2))
    expect(enBase(suivant)).toEqual([[99, 1], [43, 1]])
  })

  it('deux réponses perdues, l’une pendant l’autre : chaque saisie revient et retrouve sa dépense', async () => {
    const { suivant, relecture } = await envoiSansNouvelle()
    const seconde = await remplir(suivant, '99')
    suivant.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(suivant, 99) : PANNE())
    await enregistrer(seconde)
    await act(async () => { relecture.partir(PANNE()) })
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
    suivant.detourner = undefined
    await enregistrer(seconde)
    await fermee()
    const premiere = await ouvrirFenetre(NOUVELLE)
    expect(within(premiere).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('43')
    await enregistrer(premiere)
    await fermee()
    expect(enBase(suivant)).toEqual([[99, 1], [43, 1]])
  })

  it('vue dans la liste sans sa photo, puis corrigée par le bureau : la saisie qui attendait la complète, sans en créer une seconde', async () => {
    const { serveur, unmount } = await montrer([])
    const fenetre = await remplir(serveur, '44')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(serveur, 44, []) : PANNE())
    await enregistrer(fenetre)
    unmount()
    const { serveur: suivant } = await montrer(serveur.contas)
    suivant.contas = suivant.contas.map((conta) => ({ ...conta, categorie: 'materiaux' }))
    await enregistrer(await ouvrirFenetre(NOUVELLE))
    await fermee()
    expect(enBase(suivant)).toEqual([[44, 1]])
  })

  it('photo ajoutée après une réponse perdue, puis « Annuler » ; la liste montre la dépense sans elle : la saisie reprise la complète', async () => {
    const { serveur, unmount } = await montrer([])
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '39')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(serveur, 39, []) : PANNE())
    await enregistrer(fenetre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    await choisir(fenetre, photo('ticket.jpg', 33))
    await cliquer(within(fenetre).getByRole('button', { name: 'Annuler' }))
    await fermee()
    unmount()
    const { serveur: suivant } = await montrer(serveur.contas)
    const reprise = await ouvrirFenetre(NOUVELLE)
    expect(within(reprise).getByAltText('ticket.jpg')).toBeTruthy()
    await enregistrer(reprise)
    await fermee()
    expect(enBase(suivant)).toEqual([[39, 1]])
  })

  it('corrigée après une réponse perdue, écran quitté pendant que sa photo se prépare ; la liste montre la première : la même, à jour', async () => {
    const { serveur, unmount } = await montrer([])
    const fenetre = await remplir(serveur, '47')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(serveur, 47) : PANNE())
    await enregistrer(fenetre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    ecrire(fenetre, /Montant payé/, '48')
    const finir = await choisirUnePhotoLente(fenetre)
    await enregistrer(fenetre)
    unmount()
    const { serveur: suivant } = await montrer(serveur.contas)
    await finir()
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(enBase(suivant)).toEqual([[48, 2]])
  })

  it('un autre achat tapé par-dessus après une réponse perdue, écran quitté pendant que son ticket se prépare ; la liste montre le premier : les deux restent', async () => {
    const { serveur, unmount } = await montrer([])
    const fenetre = await remplir(serveur, '4,50')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? perdreLaReponse(serveur, 4.5) : PANNE())
    await enregistrer(fenetre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    await cliquer(within(fenetre).getByRole('button', { name: /^Retirer ticket\.jpg/ }))
    ecrire(fenetre, /Montant payé/, '22')
    const finir = await choisirUnePhotoLente(fenetre)
    await enregistrer(fenetre)
    unmount()
    const { serveur: suivant } = await montrer(serveur.contas)
    await finir()
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
    expect(enBase(suivant)).toEqual([[22, 1], [4.5, 1]])
  })

  it('photo lente, écran quitté, saisie rouverte avant qu’elle soit prête, complétée et enregistrée ; sa date passe à un autre mois : la photo s’y ajoute', async () => {
    const { unmount } = await montrer([])
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '49')
    const finir = await choisirUnePhotoLente(fenetre)
    unmount()
    const { serveur } = await montrer([])
    const rouverte = await ouvrirFenetre(NOUVELLE)
    ecrire(rouverte, /Note/, 'retour')
    await enregistrer(rouverte)
    await fermee()
    const fiche = await ouvrirFenetre(/^Modifier/)
    ecrire(fiche, /Date de la dépense/, '2026-11-20')
    await enregistrer(fiche)
    await screen.findByRole('heading', { name: 'Novembre 2026' })
    await finir()
    const reprise = await ouvrirFenetre(NOUVELLE)
    expect(within(reprise).getByLabelText<HTMLTextAreaElement>(/Note/).value).toBe('retour')
    expect(within(reprise).getByAltText('lente.jpg')).toBeTruthy()
    await enregistrer(reprise)
    await fermee()
    expect(serveur.contas.map(({ valeur, date, fichiers }) => [valeur, date, fichiers.length])).toEqual([[49, '2026-11-20', 1]])
  })

  it('une note tapée pendant que l’envoi attend la photo, écran quitté puis rouvert : la dépense qui part ne se propose pas une seconde fois', async () => {
    const { unmount } = await montrer([])
    const fenetre = await ouvrirFenetre(NOUVELLE)
    ecrire(fenetre, /Montant payé/, '51')
    const finir = await choisirUnePhotoLente(fenetre)
    await enregistrer(fenetre)
    ecrire(fenetre, /Note/, 'retour')
    unmount()
    const { serveur } = await montrer([])
    const suivante = await ouvrirFenetre(NOUVELLE)
    expect(within(suivante).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('')
    await finir()
    await waitFor(() => expect(serveur.contas.map(({ valeur, description, fichiers }) => [valeur, description, fichiers.length])).toEqual([[51, 'retour', 1]]))
  })

  it('jamais arrivée au serveur : elle repart', async () => {
    const { serveur } = await montrer()
    const fenetre = await remplir(serveur, '44')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
    await enregistrer(fenetre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    serveur.detourner = undefined
    await enregistrer(fenetre)
    await fermee()
    expect(serveur.contas.filter(({ valeur }) => valeur === 44)).toHaveLength(1)
  })

  it('une dépense pareille, déjà dans la liste, n’est pas prise pour elle', async () => {
    const { serveur } = await montrer([uneConta({ valeur: 45, date: '2026-12-04', fournisseur: null, creeLe: '2026-12-04T11:59:00Z' })])
    const fenetre = await remplir(serveur, '45')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? Promise.reject<Response>(new TypeError('réseau coupé')) : undefined)
    await enregistrer(fenetre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    serveur.detourner = undefined
    await enregistrer(fenetre)
    await fermee()
    expect(serveur.contas.filter(({ valeur }) => valeur === 45)).toHaveLength(2)
  })

  it('double clic sur « Enregistrer » : un envoi', async () => {
    const { serveur } = await montrer()
    const fenetre = await remplir(serveur, '46')
    const suspens = enSuspens()
    serveur.detourner = ({ methode }) => (methode === 'POST' ? suspens.reponse : undefined)
    await enregistrer(fenetre)
    fireEvent.submit(fenetre.closest('form') ?? fenetre.querySelector('form')!)
    fireEvent.keyDown(fenetre, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeTruthy()
    await act(async () => { suspens.partir(enJson({ conta: uneConta({ valeur: 46 }) }, 201)) })
    await fermee()
    expect(creations(serveur)).toHaveLength(1)
  })
})

describe('une dépense enregistrée', () => {
  it('un justificatif qui part retient la fenêtre', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre('Modifier Péages Alfa')
    const suspens = enSuspens()
    serveur.detourner = ({ methode }) => (methode === 'POST' ? suspens.reponse : undefined)
    await choisir(fenetre, photo('ajout.jpg'))
    await cliquer(within(fenetre).getByRole('button', { name: 'Annuler' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    await act(async () => { suspens.partir(enJson({ fichier: { id: 'ajout', nom: 'ajout.jpg', type: 'image/jpeg', taille: 10 } }, 201)) })
    expect(within(fenetre).getByText('ajout.jpg')).toBeTruthy()
  })

  it('ses champs changent et partent ; la ligne suit', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre('Modifier Péages Alfa')
    expect(within(fenetre).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('12,00')
    ecrire(fenetre, /Fournisseur/, 'Corrigé')
    await enregistrer(fenetre)
    await fermee()
    expect(serveur.ecritures()[0]).toMatchObject({ methode: 'PATCH', corps: { conta: { fournisseur: 'Corrigé', valeur: '12' } } })
    expect(screen.getByRole('row', { name: /Corrigé/ })).toBeTruthy()
  })

  it('remboursée : montant, date, payeur et personne figés, avec la phrase ; le reste se change', async () => {
    await montrer()
    const fenetre = await ouvrirFenetre('Modifier Matériaux Gama')
    const eteints = [...fenetre.querySelectorAll<HTMLInputElement>('input:not([type=file]),select,textarea')].filter((champ) => champ.disabled)
    expect(eteints.map(({ type, value }) => [type, value])).toEqual([['text', '20,00'], ['date', '2026-12-03'], ['radio', 'societe'], ['radio', 'employe'], ['select-one', 'm2']])
    expect(fenetre).toHaveTextContent('montant, date, payeur et employé sont bloqués')
    expect(fenetre).toHaveTextContent('ses justificatifs sont conservés')
    expect(within(fenetre).queryByRole('button', { name: /^Retirer/ })).toBeNull()
  })

  it('un justificatif part tout de suite ; refusé, il reste dans la fiche, même rouverte, et se renvoie', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre('Modifier Repas Delta')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
    await choisir(fenetre, photo('retard.jpg'))
    await waitFor(() => expect(within(fenetre).getByRole('alert')).toHaveTextContent("1 justificatif n'est pas parti."))
    await cliquer(within(fenetre).getByRole('button', { name: 'Annuler' }))
    await fermee()
    const rouverte = await ouvrirFenetre('Modifier Repas Delta')
    expect(within(rouverte).getByAltText('retard.jpg')).toBeTruthy()
    serveur.detourner = undefined
    await cliquer(within(rouverte).getByRole('button', { name: 'Renvoyer' }))
    await waitFor(() => expect(within(rouverte).getByText('retard.jpg')).toBeTruthy())
    expect(within(rouverte).queryByAltText('retard.jpg')).toBeNull()
    expect(screen.queryByRole('button', { name: /Sans justificatif$/ })).toBeNull()
  })

  it('écran quitté pendant qu’un second justificatif se prépare : la fiche rouverte ne propose pas de renvoyer celui qui va partir', async () => {
    const { serveur, unmount } = await montrer()
    const fenetre = await ouvrirFenetre('Modifier Repas Delta')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
    await choisir(fenetre, photo('retard.jpg'))
    await waitFor(() => expect(within(fenetre).getByRole('alert')).toHaveTextContent("1 justificatif n'est pas parti."))
    const finir = await choisirUnePhotoLente(fenetre)
    await enregistrer(fenetre)
    unmount()
    const { serveur: suivant } = await montrer(serveur.contas)
    expect(within(await ouvrirFenetre('Modifier Repas Delta')).queryByAltText('retard.jpg')).toBeNull()
    await finir()
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Dépense mise à jour.'))
    expect(suivant.contas.find(({ fournisseur }) => fournisseur === 'Delta')?.fichiers.map(({ nom }) => nom)).toEqual(['retard.jpg', 'lente.jpg'])
  })

  it.each([
    ['renvoyé', 'Renvoyer', ['retard.jpg', 'lente.jpg']], ['retiré', /^Retirer retard\.jpg/, ['lente.jpg']],
  ])('écran quitté pendant qu’un second justificatif se prépare, puis celui qui attendait %s dans la fiche rouverte : il ne repart pas avec le second', async (_cas, bouton, attendus) => {
    const { serveur, unmount } = await montrer()
    const fenetre = await ouvrirFenetre('Modifier Repas Delta')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
    await choisir(fenetre, photo('retard.jpg'))
    await waitFor(() => expect(within(fenetre).getByRole('alert')).toHaveTextContent("1 justificatif n'est pas parti."))
    const finir = await choisirUnePhotoLente(fenetre)
    unmount()
    const { serveur: suivant } = await montrer(serveur.contas)
    const deposes = () => suivant.contas.find(({ fournisseur }) => fournisseur === 'Delta')?.fichiers.map(({ nom }) => nom)
    await cliquer(within(await ouvrirFenetre('Modifier Repas Delta')).getByRole('button', { name: bouton }))
    await finir()
    await waitFor(() => expect(deposes()).toContain('lente.jpg'))
    expect(deposes()).toEqual(attendus)
  })

  it('un fichier trop lourd : rien ne part, et cela se dit', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre('Modifier Repas Delta')
    await choisir(fenetre, photo('lourde.pdf', TAILLE_MAX_FICHIER_CONTA + 1, 'application/pdf'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(serveur.ecritures()).toEqual([])
  })

  it('son chantier supprimé depuis se dit', async () => {
    await montrer([uneConta({ fournisseur: 'Alfa', chantierId: 'parti' })])
    const fenetre = await ouvrirFenetre('Modifier Péages Alfa')
    expect(within(fenetre).getByRole<HTMLSelectElement>('combobox', { name: /Chantier/ }).selectedOptions[0].text).toBe('Chantier supprimé')
  })

  it('« Enregistrer » avec un justificatif encore refusé : la fiche reste ouverte avec lui', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre('Modifier Repas Delta')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? enJson({ error: 'erreur_serveur' }, 500) : undefined)
    await choisir(fenetre, photo('tetu.jpg'))
    await waitFor(() => expect(within(fenetre).getByRole('alert')).toBeTruthy())
    await enregistrer(fenetre)
    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1))
    expect(within(screen.getByRole('dialog')).getAllByAltText('tetu.jpg')).toHaveLength(1)
    serveur.detourner = undefined
    await enregistrer(fenetre)
    await fermee()
    expect(serveur.contas.find(({ fournisseur }) => fournisseur === 'Delta')?.fichiers.map(({ nom }) => nom)).toEqual(['tetu.jpg'])
    // Parti, il n'attend plus nulle part.
    expect(within(await ouvrirFenetre('Modifier Repas Delta')).queryByAltText('tetu.jpg')).toBeNull()
  })

  it('changée ailleurs : le refus se dit, la fiche se ferme et le mois est relu', async () => {
    const { serveur } = await montrer()
    const fenetre = await ouvrirFenetre('Modifier Péages Alfa')
    const lectures = () => serveur.appels.filter(({ url }) => url.includes('mois=')).length
    const avant = lectures()
    serveur.detourner = ({ methode }) => (methode === 'PATCH' ? enJson({ error: 'introuvable' }, 404) : undefined)
    await enregistrer(fenetre)
    await fermee()
    expect(lectures()).toBe(avant + 1)
  })
})

describe('ce que la fenêtre rappelle', () => {
  it('le repas et le trajet, le NIF à donner en caisse, et ce que coûte une facture sans lui', async () => {
    await montrer(uneListe(), { fiche: 'pt' })
    const fenetre = await ouvrirFenetre(NOUVELLE)
    expect(fenetre).toHaveTextContent(/500 100 200/)
    expect(within(fenetre).queryByText(/fiche de l'employé/)).toBeNull()
    fireEvent.click(within(fenetre).getByRole('radio', { name: 'Repas' }))
    expect(within(fenetre).getByRole('radiogroup', { name: 'Catégorie' })).toHaveAccessibleDescription(/Équipes/)
    const nif = within(fenetre).getByRole('switch')
    fireEvent.click(nif)
    expect(within(fenetre).getAllByRole('status').map((e) => e.textContent).join('')).toMatch(/^Sans le NIF/)
    fireEvent.click(nif)
    fireEvent.click(within(fenetre).getByRole('radio', { name: 'Péages' }))
  })

  it('l’employé ne choisit pas la personne, et reçoit ses propres chantiers', async () => {
    await montrer([], { reglages: { gestion: false } })
    const fenetre = await ouvrirFenetre(NOUVELLE)
    expect(within(fenetre).queryByRole('combobox', { name: 'Employé' })).toBeNull()
    expect(within(fenetre).getByRole('option', { name: 'Mon chantier' })).toBeTruthy()
  })
  it('le bouton « Prendre une photo » ouvre l’appareil, l’autre plusieurs fichiers', async () => {
    await montrer([], { reglages: GESTION })
    const fenetre = await ouvrirFenetre(NOUVELLE)
    const [appareil, galerie] = [...fenetre.querySelectorAll<HTMLInputElement>('input[type=file]')]
    const [clicAppareil, clicGalerie] = [vi.spyOn(appareil, 'click'), vi.spyOn(galerie, 'click')]
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Prendre une photo' }))
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Choisir un fichier' }))
    expect([clicAppareil.mock.calls.length, clicGalerie.mock.calls.length]).toEqual([1, 1])
    expect([appareil.getAttribute('capture'), galerie.multiple, galerie.accept]).toEqual(['environment', true, 'image/jpeg,image/png,image/webp,application/pdf'])
  })
})
