// tests/components/vitfixsignal/cloture-signalement.test.tsx
//
// Panneau de clôture dans le détail d'un signalement (décision du 07/12/2026) — DetailSignalementQr :
// - « Marquer résolu » et « Classer sans suite » n'écrivent plus rien au clic : ils ouvrent un panneau (case « Prévenir
//   le déclarant par e-mail » cochée par défaut, commentaire facultatif, phrase d'avertissement sous le champ, nombre de
//   signalements rattachés clôturés aussi, Confirmer / Retour) ; les autres statuts s'écrivent au clic, comme avant ;
// - Confirmer : PATCH avec statutAttendu, prevenirDeclarant et le commentaire (jamais envoyé si la case est décochée) ;
// - Retour : rien n'est écrit, les boutons de statut reviennent ;
// - le statut a changé mais un e-mail demandé n'est pas parti : notification, le statut reste changé ;
// - rattachés clôturés aussi : l'appelant recharge sa liste (onRattachesClotures) ;
// - conflit (409) : le panneau se ferme, message, liste rechargée ; autre erreur : le panneau reste, la saisie aussi.
// Données fictives.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const sonner = vi.hoisted(() => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }))
vi.mock('sonner', () => sonner)

const { default: DetailSignalementQr } = await import('@/components/vitfixsignal/DetailSignalementQr')
const { TEXTES_PANNEAU_CLOTURE_QR: P } = await import('@/lib/vitfixsignal/cloture')
const { TEXTES_TABLEAU_QR: T } = await import('@/lib/vitfixsignal/affichage')
type SignalementQr = import('@/lib/vitfixsignal/types').SignalementQr

const ID = '5f2c9a1e-1111-4222-8333-444444444444'
const signalement: SignalementQr = {
  id: ID, coproprieteId: 'c0000000-0000-4000-8000-000000000001', coproprieteNom: 'Parc Bois Fictif',
  prenom: 'Prénom', nom: 'Déclarant', telephone: '06 00 00 00 00', email: 'declarant@exemple.test', batiment: 'B', etage: '4', numLot: '12',
  estPartieCommune: false, zoneSignalee: '', typeIntervention: 'Plomberie (fuite, colonne, robinetterie)', description: 'Fuite sous l’évier',
  priorite: 'normale', statut: 'en_cours', langue: 'fr', emailEnvoyeLe: '2026-12-01T09:00:10.000Z', emailErreur: null,
  confirmationEnvoyeeLe: '2026-12-01T09:00:12.000Z', confirmationErreur: null,
  qualiteDeclarant: null, adresseProposee: '', signalementLieId: null,
  creeLe: '2026-12-01T09:00:00.000Z', misAJourLe: '2026-12-01T09:00:00.000Z',
}

type Appel = { url: string; methode: string; corps: unknown }
let appels: Appel[] = []
/** Réponse du GET rattaches et du PATCH, changées par test. */
let reponses: { rattaches: () => Response; patch: () => Response }

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })
const cloture = (bilan: { declarantPrevenu: boolean; rattaches: number; rattachesPrevenus: number }, statut = 'terminee') =>
  json({ signalement: { id: ID, statut, misAJourLe: '2026-12-07T10:00:00.000Z', statutModifieLe: '2026-12-07T10:00:00.000Z' }, cloture: bilan })

const patchs = () => appels.filter((a) => a.methode === 'PATCH')
const surStatut = vi.fn()
const surConflit = vi.fn()
const surRattaches = vi.fn()

function afficher(props: Partial<React.ComponentProps<typeof DetailSignalementQr>> = {}) {
  return render(
    <DetailSignalementQr
      signalement={signalement} jeton={null} onFermer={() => {}} onStatut={surStatut} onConflit={surConflit} onRattachesClotures={surRattaches}
      {...props}
    />,
  )
}

/** Ouvre le panneau et attend que le nombre de rattachés soit lu (Confirmer utilisable). */
async function ouvrirPanneau(bouton: 'Marquer résolu' | 'Classer sans suite' = 'Marquer résolu') {
  fireEvent.click(screen.getByRole('button', { name: bouton }))
  await waitFor(() => expect(screen.getByRole('button', { name: P.confirmer })).toBeEnabled())
}

beforeEach(() => {
  appels = []
  surStatut.mockReset()
  surConflit.mockReset()
  surRattaches.mockReset()
  sonner.toast.warning.mockReset()
  sonner.toast.error.mockReset()
  reponses = {
    rattaches: () => json({ ouverts: 0 }),
    patch: () => cloture({ declarantPrevenu: true, rattaches: 0, rattachesPrevenus: 0 }),
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const methode = init?.method ?? 'GET'
    appels.push({ url, methode, corps: init?.body ? JSON.parse(String(init.body)) : undefined })
    return methode === 'PATCH' ? reponses.patch() : reponses.rattaches()
  }))
})

describe('ouverture du panneau', () => {
  it('« Marquer résolu » : rien n’est écrit ; panneau avec la case cochée, le commentaire, la phrase d’avertissement, Confirmer et Retour', async () => {
    afficher()
    await ouvrirPanneau()
    expect(patchs()).toEqual([])
    expect(appels).toEqual([{ url: `/api/vitfixsignal/signalements/${ID}/rattaches`, methode: 'GET', corps: undefined }])

    const panneau = screen.getByRole('group', { name: P.titres.terminee })
    expect(panneau).toBeInTheDocument()
    const prevenir = screen.getByRole('checkbox', { name: P.prevenir })
    expect(prevenir).toBeChecked()
    const commentaire = screen.getByRole('textbox', { name: P.commentaire })
    expect(commentaire).toBeEnabled()
    expect(commentaire).toHaveAttribute('maxlength', '1000')
    expect(commentaire).toHaveAccessibleDescription('Ce commentaire est envoyé tel quel au déclarant : n’y mettez aucune information sur d’autres personnes.')
    expect(screen.getByText('0 / 1000')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: P.retour })).toBeEnabled()
    // Les boutons de statut laissent la place au panneau.
    expect(screen.queryByRole('button', { name: 'Marquer résolu' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Classer sans suite' })).toBeNull()
  })

  it('« Classer sans suite » : le même panneau, à son titre', async () => {
    afficher()
    await ouvrirPanneau('Classer sans suite')
    expect(screen.getByRole('group', { name: P.titres.annulee })).toBeInTheDocument()
    expect(patchs()).toEqual([])
  })

  it('les autres statuts s’écrivent au clic, comme avant : ni panneau, ni champ de clôture dans la demande', async () => {
    afficher({ signalement: { ...signalement, statut: 'en_attente' } })
    reponses.patch = () => json({ signalement: { id: ID, statut: 'acceptee', misAJourLe: '2026-12-07T10:00:00.000Z' } })
    fireEvent.click(screen.getByRole('button', { name: 'Prendre en charge' }))
    await waitFor(() => expect(surStatut).toHaveBeenCalledWith(ID, 'acceptee', '2026-12-07T10:00:00.000Z'))
    expect(appels).toEqual([{ url: `/api/vitfixsignal/signalements/${ID}`, methode: 'PATCH', corps: { statut: 'acceptee', statutAttendu: 'en_attente' } }])
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('Retour : rien n’est écrit, les boutons de statut reviennent', async () => {
    afficher()
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.retour }))
    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.getByRole('button', { name: 'Marquer résolu' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: T.detail.fermer })).toBeInTheDocument()
    expect(patchs()).toEqual([])
    expect(surStatut).not.toHaveBeenCalled()
  })
})

describe('signalements rattachés', () => {
  it('aucun : rien n’est dit', async () => {
    afficher()
    await ouvrirPanneau()
    expect(screen.queryByText(/rattaché/)).toBeNull()
  })

  it('un seul : la phrase au singulier, et « chaque déclarant recevra le même e-mail » tant que la case est cochée', async () => {
    reponses.rattaches = () => json({ ouverts: 1 })
    afficher()
    await ouvrirPanneau()
    expect(screen.getByText(P.unRattache, { exact: false })).toBeInTheDocument()
    expect(screen.getByText(P.rattachesPrevenus, { exact: false })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: P.prevenir }))
    expect(screen.getByText(P.unRattache, { exact: false })).toBeInTheDocument()
    expect(screen.queryByText(P.rattachesPrevenus, { exact: false })).toBeNull()
  })

  it('plusieurs : leur nombre', async () => {
    reponses.rattaches = () => json({ ouverts: 3 })
    afficher()
    await ouvrirPanneau()
    expect(screen.getByText('3 signalements rattachés à celui-ci sont encore ouverts : ils seront clôturés aussi, avec le même statut.', { exact: false })).toBeInTheDocument()
  })

  it('nombre illisible (panne) : la phrase générale, jamais un zéro inventé ; la clôture reste possible', async () => {
    reponses.rattaches = () => json({ error: 'serveur' }, 500)
    afficher()
    await ouvrirPanneau()
    expect(screen.getByText(P.rattachesInconnus, { exact: false })).toBeInTheDocument()
  })

  it('tant que le nombre n’est pas lu, Confirmer attend', async () => {
    let repondre: (r: Response) => void = () => {}
    reponses.rattaches = () => new Promise<Response>((resolve) => { repondre = resolve }) as unknown as Response
    afficher()
    fireEvent.click(screen.getByRole('button', { name: 'Marquer résolu' }))
    expect(screen.getByRole('button', { name: P.confirmer })).toBeDisabled()
    repondre(json({ ouverts: 2 }))
    await waitFor(() => expect(screen.getByRole('button', { name: P.confirmer })).toBeEnabled())
  })
})

describe('Confirmer', () => {
  it('case cochée et commentaire : PATCH avec le statut affiché, prevenirDeclarant et le commentaire ; le statut est répercuté', async () => {
    afficher()
    await ouvrirPanneau()
    fireEvent.change(screen.getByRole('textbox', { name: P.commentaire }), { target: { value: 'La fuite est réparée.' } })
    expect(screen.getByText('21 / 1000')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(surStatut).toHaveBeenCalledWith(ID, 'terminee', '2026-12-07T10:00:00.000Z'))
    expect(patchs()).toEqual([{
      url: `/api/vitfixsignal/signalements/${ID}`, methode: 'PATCH',
      corps: { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'La fuite est réparée.' },
    }])
    expect(screen.queryByRole('group')).toBeNull()
    expect(sonner.toast.warning).not.toHaveBeenCalled()
    expect(surRattaches).not.toHaveBeenCalled()
  })

  it('sans commentaire : le champ n’est pas envoyé', async () => {
    afficher()
    await ouvrirPanneau('Classer sans suite')
    reponses.patch = () => cloture({ declarantPrevenu: true, rattaches: 0, rattachesPrevenus: 0 }, 'annulee')
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(surStatut).toHaveBeenCalledWith(ID, 'annulee', '2026-12-07T10:00:00.000Z'))
    expect(patchs()[0].corps).toEqual({ statut: 'annulee', statutAttendu: 'en_cours', prevenirDeclarant: true })
  })

  it('case décochée : le commentaire est désactivé et n’est pas envoyé ; aucun avertissement d’e-mail', async () => {
    reponses.patch = () => cloture({ declarantPrevenu: false, rattaches: 0, rattachesPrevenus: 0 })
    afficher()
    await ouvrirPanneau()
    fireEvent.change(screen.getByRole('textbox', { name: P.commentaire }), { target: { value: 'Texte saisi puis abandonné.' } })
    fireEvent.click(screen.getByRole('checkbox', { name: P.prevenir }))
    expect(screen.getByRole('textbox', { name: P.commentaire })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(surStatut).toHaveBeenCalled())
    expect(patchs()[0].corps).toEqual({ statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect(sonner.toast.warning).not.toHaveBeenCalled()
  })

  it('pendant l’envoi : Confirmer et Retour inactifs, une seule demande', async () => {
    let repondre: (r: Response) => void = () => {}
    reponses.patch = () => new Promise<Response>((resolve) => { repondre = resolve }) as unknown as Response
    afficher()
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(screen.getByRole('button', { name: P.retour })).toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: '…' }))
    expect(patchs()).toHaveLength(1)
    repondre(cloture({ declarantPrevenu: true, rattaches: 0, rattachesPrevenus: 0 }))
    await waitFor(() => expect(surStatut).toHaveBeenCalledTimes(1))
  })

  it('rattachés clôturés aussi : l’appelant recharge sa liste', async () => {
    reponses.rattaches = () => json({ ouverts: 2 })
    reponses.patch = () => cloture({ declarantPrevenu: true, rattaches: 2, rattachesPrevenus: 2 })
    afficher()
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(surRattaches).toHaveBeenCalledTimes(1))
    expect(surStatut).toHaveBeenCalledWith(ID, 'terminee', '2026-12-07T10:00:00.000Z')
    expect(sonner.toast.warning).not.toHaveBeenCalled()
  })
})

describe('e-mail demandé mais non parti : le statut reste changé, le gestionnaire est prévenu', () => {
  it('e-mail au déclarant non envoyé', async () => {
    reponses.patch = () => cloture({ declarantPrevenu: false, rattaches: 0, rattachesPrevenus: 0 })
    afficher()
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(surStatut).toHaveBeenCalledWith(ID, 'terminee', '2026-12-07T10:00:00.000Z'))
    expect(sonner.toast.warning).toHaveBeenCalledTimes(1)
    expect(sonner.toast.warning).toHaveBeenCalledWith(P.emailNonEnvoye)
  })

  it('e-mails de rattachés non envoyés : leur nombre', async () => {
    reponses.rattaches = () => json({ ouverts: 3 })
    reponses.patch = () => cloture({ declarantPrevenu: true, rattaches: 3, rattachesPrevenus: 1 })
    afficher()
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(surStatut).toHaveBeenCalled())
    expect(sonner.toast.warning).toHaveBeenCalledTimes(1)
    expect(sonner.toast.warning).toHaveBeenCalledWith('Le signalement est clôturé, mais 2 e-mail(s) aux déclarants des signalements rattachés n’ont pas pu être envoyés.')
  })
})

describe('échecs', () => {
  it('statut changé entre-temps (409) : le panneau se ferme, message, liste rechargée, rien de répercuté', async () => {
    reponses.patch = () => json({ error: 'conflit_statut' }, 409)
    afficher()
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(surConflit).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('alert')).toHaveTextContent(T.detail.conflitStatut)
    expect(screen.queryByRole('group')).toBeNull()
    expect(surStatut).not.toHaveBeenCalled()
  })

  it('autre erreur : message, le panneau et la saisie restent pour un nouvel essai', async () => {
    reponses.patch = () => json({ error: 'serveur' }, 500)
    afficher()
    await ouvrirPanneau()
    fireEvent.change(screen.getByRole('textbox', { name: P.commentaire }), { target: { value: 'Réparé ce matin.' } })
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(T.detail.erreurStatut))
    expect(screen.getByRole('group', { name: P.titres.terminee })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: P.commentaire })).toHaveValue('Réparé ce matin.')
    expect(screen.getByRole('button', { name: P.confirmer })).toBeEnabled()
    expect(surStatut).not.toHaveBeenCalled()
  })
})
