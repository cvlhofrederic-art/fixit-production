// tests/components/vitfixsignal/cloture-signalement.test.tsx
//
// Panneau de clôture dans le détail d'un signalement (décision du 07/12/2026) — DetailSignalementQr :
// - « Marquer résolu » et « Classer sans suite » n'écrivent plus rien au clic : ils ouvrent un panneau (case « Prévenir
//   le déclarant par e-mail » cochée par défaut, commentaire facultatif, phrase d'avertissement sous le champ, nombre de
//   signalements rattachés clôturés aussi, Confirmer / Retour) ; les autres statuts s'écrivent au clic, comme avant ;
// - Confirmer : PATCH avec statutAttendu, prevenirDeclarant et le commentaire (jamais envoyé si la case est décochée) ;
// - Retour : rien n'est écrit, les boutons de statut reviennent ;
// - le statut a changé mais un e-mail demandé n'est pas parti : notification, le statut reste changé ;
// - après toute clôture, avec ou sans rattachés, l'appelant recharge sa liste (onCloture) ;
// - conflit (409) : le panneau se ferme, message, liste rechargée ; autre erreur : le panneau reste, la saisie aussi ;
// - rattachés (décision du 07/12/2026) : « Marquer résolu » les clôture aussi, « Classer sans suite » les laisse
//   ouverts ; sous la phrase, une ligne par rattaché (déclarant, bâtiment · étage · lot, numéro) ; nombre ou liste
//   illisible : jamais de liste inventée ; plafond d'une clôture atteint : « au moins 50 », les suivants resteront ouverts ;
// - clavier et lecteur d'écran : UNE zone d'annonce permanente dont le texte change (« Vérification… », puis la phrase
//   sur les rattachés), « Confirmer » décrit par cette phrase et par la liste, bouton « Envoi… » pendant la demande,
//   focus rendu au bouton d'origine après Retour, à la ligne du statut quand ce bouton a disparu ;
// - commentaire borné à 1 000 caractères comptés comme le compteur (un émoji = un), sans maxLength ;
// - état de l'e-mail de la dernière clôture sous l'état de la confirmation (envoyé le …, non envoyé et pourquoi,
//   commentaire adressé au déclarant), seulement tant que le signalement est clos.
// Données fictives.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const sonner = vi.hoisted(() => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }))
vi.mock('sonner', () => sonner)

const { default: DetailSignalementQr } = await import('@/components/vitfixsignal/DetailSignalementQr')
const { TEXTES_PANNEAU_CLOTURE_QR: P, TEXTES_ETAT_EMAIL_CLOTURE_QR: TE } = await import('@/lib/vitfixsignal/cloture')
const { TEXTES_TABLEAU_QR: T } = await import('@/lib/vitfixsignal/affichage')
type SignalementQr = import('@/lib/vitfixsignal/types').SignalementQr
type StatutSignalementQr = import('@/lib/vitfixsignal/types').StatutSignalementQr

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
const surCloture = vi.fn()

// Deux signalements rattachés fictifs, tels que la route les rend (six champs).
const RATTACHE_1 = { id: '6a000000-0000-4000-8000-000000000011', prenom: 'Premier', nom: 'Voisin', batiment: 'B', etage: '4', numLot: '12' }
const RATTACHE_2 = { id: '6b000000-0000-4000-8000-000000000012', prenom: 'Second', nom: 'Voisin', batiment: '', etage: '', numLot: '3' }

function afficher(props: Partial<React.ComponentProps<typeof DetailSignalementQr>> = {}) {
  return render(
    <DetailSignalementQr
      signalement={signalement} jeton={null} onFermer={() => {}} onStatut={surStatut} onConflit={surConflit} onCloture={surCloture}
      {...props}
    />,
  )
}

/** Comme un appelant réel : le statut rendu par la clôture est répercuté sur le signalement affiché. */
function DetailQuiSuitLeStatut() {
  const [statut, setStatut] = useState<StatutSignalementQr>(signalement.statut)
  return (
    <DetailSignalementQr
      signalement={{ ...signalement, statut }} jeton={null} onFermer={() => {}} onConflit={surConflit} onCloture={surCloture}
      onStatut={(id, nouveau, le) => { surStatut(id, nouveau, le); setStatut(nouveau) }}
    />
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
  surCloture.mockReset()
  sonner.toast.warning.mockReset()
  sonner.toast.error.mockReset()
  reponses = {
    rattaches: () => json({ ouverts: 0, rattaches: [] }),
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
    // Pas de maxLength : il compte autrement que le compteur (voir « commentaire : 1 000 caractères »).
    expect(commentaire).not.toHaveAttribute('maxlength')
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

  it('nombre illisible (panne) : la phrase générale, sans liste, jamais un zéro inventé ; la clôture reste possible', async () => {
    reponses.rattaches = () => json({ error: 'serveur' }, 500)
    afficher()
    await ouvrirPanneau()
    expect(screen.getByText(P.rattachesInconnus, { exact: false })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: P.listeRattaches })).toBeNull()
  })

  it('UNE zone d’annonce, permanente : « Vérification… » puis la phrase sur les rattachés y prennent place ; Confirmer attend, puis est décrit par la phrase et la liste', async () => {
    let repondre: (r: Response) => void = () => {}
    reponses.rattaches = () => new Promise<Response>((resolve) => { repondre = resolve }) as unknown as Response
    afficher()
    fireEvent.click(screen.getByRole('button', { name: 'Marquer résolu' }))
    const panneau = screen.getByRole('group', { name: P.titres.terminee })
    const confirmer = screen.getByRole('button', { name: P.confirmer })
    expect(confirmer).toBeDisabled()
    const zones = within(panneau).getAllByRole('status')
    expect(zones).toHaveLength(1)
    const zone = zones[0]
    expect(zone).toHaveAttribute('aria-live', 'polite')
    expect(zone).toHaveTextContent('Vérification des signalements rattachés…')
    expect(confirmer).toHaveAttribute('aria-describedby', zone.id)

    repondre(json({ ouverts: 2, rattaches: [RATTACHE_1, RATTACHE_2] }))
    await waitFor(() => expect(confirmer).toBeEnabled())
    expect(screen.queryByText(P.verification)).toBeNull()
    // La même zone (le même élément), au texte changé : un lecteur d'écran annonce la phrase ; aucune seconde zone.
    expect(within(panneau).getAllByRole('status')).toEqual([zone])
    expect(zone).toBeInTheDocument()
    expect(zone).toHaveTextContent(`2 signalements rattachés à celui-ci sont encore ouverts : ils seront clôturés aussi, avec le même statut. ${P.rattachesPrevenus}`)
    const liste = screen.getByRole('list', { name: P.listeRattaches })
    expect(zone.contains(liste)).toBe(false)
    expect(confirmer).toHaveAttribute('aria-describedby', `${zone.id} ${liste.id}`)
    expect(confirmer).toHaveAccessibleDescription(/ils seront clôturés aussi.*Premier Voisin.*Second Voisin/)
  })

  it('aucun rattaché : la zone d’annonce reste en place, vide ; Confirmer n’est décrit par aucune liste', async () => {
    afficher()
    await ouvrirPanneau()
    const zone = within(screen.getByRole('group', { name: P.titres.terminee })).getByRole('status')
    expect(zone).toBeEmptyDOMElement()
    expect(screen.getByRole('button', { name: P.confirmer })).toHaveAttribute('aria-describedby', zone.id)
    expect(screen.getByRole('button', { name: P.confirmer })).toHaveAccessibleDescription('')
  })

  it.each([
    ['Marquer résolu', 'Au moins 50 signalements rattachés à celui-ci sont encore ouverts : les 50 premiers seront clôturés aussi, avec le même statut ; les suivants resteront ouverts.'],
    ['Classer sans suite', 'Au moins 50 signalements rattachés à celui-ci restent ouverts.'],
  ] as const)('plafond d’une clôture atteint, « %s » : le panneau dit « au moins 50 »', async (bouton, phrase) => {
    reponses.rattaches = () => json({ ouverts: 50 })
    afficher()
    await ouvrirPanneau(bouton)
    expect(screen.getByText(phrase, { exact: false })).toBeInTheDocument()
    expect(screen.queryByText('50 signalements rattachés à celui-ci sont encore ouverts : ils seront', { exact: false })).toBeNull()
  })

  it('quarante-neuf : le nombre exact, sans « au moins »', async () => {
    reponses.rattaches = () => json({ ouverts: 49 })
    afficher()
    await ouvrirPanneau()
    expect(screen.getByText('49 signalements rattachés à celui-ci sont encore ouverts : ils seront clôturés aussi, avec le même statut.', { exact: false })).toBeInTheDocument()
    expect(screen.queryByText('Au moins', { exact: false })).toBeNull()
  })

  describe('« Classer sans suite » : les rattachés restent ouverts (décision du 07/12/2026)', () => {
    it('un seul : « reste ouvert », sans « sera clôturé » ni « chaque déclarant recevra »', async () => {
      reponses.rattaches = () => json({ ouverts: 1, rattaches: [RATTACHE_1] })
      afficher()
      await ouvrirPanneau('Classer sans suite')
      expect(screen.getByText('1 signalement rattaché à celui-ci reste ouvert.')).toBeInTheDocument()
      expect(screen.queryByText(/clôturé/)).toBeNull()
      expect(screen.queryByText(P.rattachesPrevenus, { exact: false })).toBeNull()
    })

    it('plusieurs : leur nombre', async () => {
      reponses.rattaches = () => json({ ouverts: 2, rattaches: [RATTACHE_1, RATTACHE_2] })
      afficher()
      await ouvrirPanneau('Classer sans suite')
      expect(screen.getByText('2 signalements rattachés à celui-ci restent ouverts.')).toBeInTheDocument()
    })

    it('nombre illisible : la phrase générale « s’il y en a, restent ouverts », sans liste', async () => {
      reponses.rattaches = () => json({ error: 'serveur' }, 500)
      afficher()
      await ouvrirPanneau('Classer sans suite')
      expect(screen.getByText('Les signalements rattachés à celui-ci, s’il y en a, restent ouverts.')).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: P.listeRattaches })).toBeNull()
    })

    it('aucun : rien n’est dit', async () => {
      afficher()
      await ouvrirPanneau('Classer sans suite')
      expect(screen.queryByText(/rattaché/)).toBeNull()
    })
  })

  describe('qui sont les rattachés : une ligne par signalement, sous la phrase', () => {
    const lignes = () => within(screen.getByRole('list', { name: 'Signalements rattachés encore ouverts' })).getAllByRole('listitem')

    it.each([
      ['Marquer résolu', '2 signalements rattachés à celui-ci sont encore ouverts : ils seront clôturés aussi, avec le même statut.'],
      ['Classer sans suite', '2 signalements rattachés à celui-ci restent ouverts.'],
    ] as const)('« %s » : déclarant, « bât. B · étage 4 · lot 12 » et numéro de chacun', async (bouton, phrase) => {
      reponses.rattaches = () => json({ ouverts: 2, rattaches: [RATTACHE_1, RATTACHE_2] })
      afficher()
      await ouvrirPanneau(bouton)
      const encadre = screen.getByText(phrase, { exact: false })
      expect(lignes()).toHaveLength(2)
      expect(lignes()[0]).toHaveTextContent('Premier Voisin')
      expect(lignes()[0]).toHaveTextContent('bât. B · étage 4 · lot 12 · n° 6A000000')
      // Parties vides du lot omises ; le numéro reste.
      expect(lignes()[1]).toHaveTextContent('Second Voisin')
      expect(lignes()[1]).toHaveTextContent('lot 3 · n° 6B000000')
      expect(lignes()[1]).not.toHaveTextContent('bât.')
      // La liste suit la phrase dans le document.
      expect(encadre.compareDocumentPosition(lignes()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('rien d’autre que ces champs n’est affiché, même si la réponse en portait', async () => {
      reponses.rattaches = () => json({ ouverts: 1, rattaches: [{ ...RATTACHE_1, email: 'premier@exemple.test', telephone: '0611111111', description: 'Même fuite' }] })
      afficher()
      await ouvrirPanneau()
      expect(lignes()).toHaveLength(1)
      expect(lignes()[0].textContent).toBe('Premier Voisinbât. B · étage 4 · lot 12 · n° 6A000000')
    })

    it('serveur ancien (nombre seul) : la phrase au bon nombre, sans liste', async () => {
      reponses.rattaches = () => json({ ouverts: 2 })
      afficher()
      await ouvrirPanneau()
      expect(screen.getByText('2 signalements rattachés', { exact: false })).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: P.listeRattaches })).toBeNull()
    })

    it('liste inattendue (un élément mal formé, ou un nombre d’éléments différent) : la phrase, sans liste', async () => {
      reponses.rattaches = () => json({ ouverts: 2, rattaches: [RATTACHE_1, { id: 'pas-un-uuid' }] })
      afficher()
      await ouvrirPanneau()
      expect(screen.getByText('2 signalements rattachés', { exact: false })).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: P.listeRattaches })).toBeNull()
    })

    it('cinquante rattachés : toute la liste est montrée', async () => {
      const cinquante = Array.from({ length: 50 }, (_, n) => ({ ...RATTACHE_1, id: `7${String(n).padStart(2, '0')}00000-0000-4000-8000-000000000001` }))
      reponses.rattaches = () => json({ ouverts: 50, rattaches: cinquante })
      afficher()
      await ouvrirPanneau()
      expect(lignes()).toHaveLength(50)
      expect(screen.getByText('Au moins 50 signalements rattachés', { exact: false })).toBeInTheDocument()
    })

    it('aucun rattaché : pas de liste', async () => {
      afficher()
      await ouvrirPanneau()
      expect(screen.queryByRole('list', { name: P.listeRattaches })).toBeNull()
    })
  })
})

describe('commentaire : 1 000 caractères, comptés comme le compteur', () => {
  const MILLE_EMOJIS = '🙂'.repeat(1000)

  it('1 000 émojis (2 000 unités UTF-16) : tous gardés, « 1000 / 1000 », et tous envoyés', async () => {
    afficher()
    await ouvrirPanneau()
    const champ = screen.getByRole('textbox', { name: P.commentaire })
    fireEvent.change(champ, { target: { value: MILLE_EMOJIS } })
    expect(champ).toHaveValue(MILLE_EMOJIS)
    expect(screen.getByText('1000 / 1000')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(patchs()).toHaveLength(1))
    expect((patchs()[0].corps as { commentaire: string }).commentaire).toBe(MILLE_EMOJIS)
  })

  it('au-delà : la saisie s’arrête à 1 000 caractères entiers, le compteur ne dépasse jamais 1000', async () => {
    afficher()
    await ouvrirPanneau()
    const champ = screen.getByRole('textbox', { name: P.commentaire })
    fireEvent.change(champ, { target: { value: `${'a'.repeat(999)}🙂🙂 suite` } })
    expect(champ).toHaveValue(`${'a'.repeat(999)}🙂`)
    expect(screen.getByText('1000 / 1000')).toBeInTheDocument()
    fireEvent.change(champ, { target: { value: 'b'.repeat(1500) } })
    expect(champ).toHaveValue('b'.repeat(1000))
    expect(screen.getByText('1000 / 1000')).toBeInTheDocument()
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

  it('pendant l’envoi : bouton « Envoi… » (un nom lisible, pas « … »), Confirmer et Retour inactifs, une seule demande', async () => {
    let repondre: (r: Response) => void = () => {}
    reponses.patch = () => new Promise<Response>((resolve) => { repondre = resolve }) as unknown as Response
    afficher()
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(screen.getByRole('button', { name: P.retour })).toBeDisabled())
    expect(screen.queryByRole('button', { name: '…' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Envoi…' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Envoi…' }))
    expect(patchs()).toHaveLength(1)
    repondre(cloture({ declarantPrevenu: true, rattaches: 0, rattachesPrevenus: 0 }))
    await waitFor(() => expect(surStatut).toHaveBeenCalledTimes(1))
  })

  it.each([
    ['avec des rattachés clôturés aussi', { declarantPrevenu: true, rattaches: 2, rattachesPrevenus: 2 }],
    ['sans rattaché', { declarantPrevenu: true, rattaches: 0, rattachesPrevenus: 0 }],
  ])('après toute clôture (%s), l’appelant recharge sa liste, une fois', async (_cas, bilan) => {
    reponses.rattaches = () => json({ ouverts: bilan.rattaches })
    reponses.patch = () => cloture(bilan)
    afficher()
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(surCloture).toHaveBeenCalledTimes(1))
    expect(surStatut).toHaveBeenCalledWith(ID, 'terminee', '2026-12-07T10:00:00.000Z')
    expect(sonner.toast.warning).not.toHaveBeenCalled()
  })

  it('un statut qui n’est pas une clôture ne fait pas recharger', async () => {
    afficher({ signalement: { ...signalement, statut: 'en_attente' } })
    reponses.patch = () => json({ signalement: { id: ID, statut: 'acceptee', misAJourLe: '2026-12-07T10:00:00.000Z' } })
    fireEvent.click(screen.getByRole('button', { name: 'Prendre en charge' }))
    await waitFor(() => expect(surStatut).toHaveBeenCalled())
    expect(surCloture).not.toHaveBeenCalled()
  })
})

describe('clavier : où va le focus', () => {
  it('à l’ouverture : sur la première commande du panneau', async () => {
    afficher()
    await ouvrirPanneau()
    expect(screen.getByRole('checkbox', { name: P.prevenir })).toHaveFocus()
  })

  it.each(['Marquer résolu', 'Classer sans suite'] as const)('Retour : le focus revient sur « %s », le bouton qui avait ouvert le panneau', async (bouton) => {
    afficher()
    await ouvrirPanneau(bouton)
    fireEvent.click(screen.getByRole('button', { name: P.retour }))
    expect(screen.getByRole('button', { name: bouton })).toHaveFocus()
  })

  it('Confirmer : le bouton d’origine a disparu (statut changé) → le focus va sur la ligne du statut, en tête du détail', async () => {
    render(<DetailQuiSuitLeStatut />)
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rouvrir' })).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Marquer résolu' })).toBeNull()
    const ligneStatut = screen.getByText('Signalement 5F2C9A1E').parentElement as HTMLElement
    // Le focus est posé par un effet, après le rendu qui ferme le panneau : il s'attend, il n'est pas encore là quand
    // « Rouvrir » apparaît (sur une machine chargée, l'effet passe après cette attente).
    await waitFor(() => expect(ligneStatut).toHaveFocus())
    expect(ligneStatut).toHaveAttribute('tabindex', '-1')
    expect(ligneStatut).toHaveTextContent('Résolu')
  })

  it('statut changé entre-temps (409) : le focus va sur la ligne du statut (les boutons vont changer avec la liste relue)', async () => {
    reponses.patch = () => json({ error: 'conflit_statut' }, 409)
    afficher()
    await ouvrirPanneau()
    fireEvent.click(screen.getByRole('button', { name: P.confirmer }))
    await waitFor(() => expect(surConflit).toHaveBeenCalledTimes(1))
    // onConflit est appelé avant le rendu qui ferme le panneau, et le focus vient d'un effet après ce rendu : il s'attend.
    await waitFor(() => expect(screen.getByText('Signalement 5F2C9A1E').parentElement).toHaveFocus())
  })

  it('autre erreur : le panneau reste, le focus n’est pas déplacé hors de lui', async () => {
    reponses.patch = () => json({ error: 'serveur' }, 500)
    afficher()
    await ouvrirPanneau()
    const confirmer = screen.getByRole('button', { name: P.confirmer })
    confirmer.focus()
    fireEvent.click(confirmer)
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
    expect(screen.getByRole('group', { name: P.titres.terminee })).toContainElement(document.activeElement as HTMLElement)
  })
})

describe('état de l’e-mail de la dernière clôture, sous l’état de la confirmation', () => {
  const clos: SignalementQr = { ...signalement, statut: 'terminee' }

  it('aucun e-mail de clôture demandé : rien n’est ajouté', () => {
    afficher({ signalement: clos })
    expect(screen.queryByText(/E-mail de clôture/)).toBeNull()
    expect(screen.queryByText(TE.commentaire, { exact: false })).toBeNull()
  })

  it('envoyé : sa date (heure de Paris) et le commentaire adressé au déclarant, même style que les lignes voisines', () => {
    afficher({ signalement: { ...clos, cloture: { emailEnvoyeLe: '2026-12-07T09:00:02.000Z', emailNonEnvoye: null, commentaire: 'Réparé ce matin.\nMerci de votre patience.' } } })
    const etat = screen.getByText('E-mail de clôture envoyé au déclarant le 7 décembre 2026 à 10:00.')
    const confirmation = screen.getByText(/^Confirmation envoyée au déclarant le/)
    expect(etat.className).toBe(confirmation.className)
    expect(confirmation.compareDocumentPosition(etat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const commentaire = screen.getByText(/Commentaire envoyé au déclarant :/)
    expect(commentaire).toHaveTextContent('Commentaire envoyé au déclarant : Réparé ce matin. Merci de votre patience.')
    expect(commentaire.className).toContain('whitespace-pre-wrap')
  })

  it('envoyé sans commentaire : la date seule', () => {
    afficher({ signalement: { ...clos, cloture: { emailEnvoyeLe: '2026-12-07T09:00:02.000Z', emailNonEnvoye: null, commentaire: null } } })
    expect(screen.getByText(/^E-mail de clôture envoyé au déclarant le/)).toBeInTheDocument()
    expect(screen.queryByText(TE.commentaire, { exact: false })).toBeNull()
  })

  it.each([
    ['limite', 'E-mail de clôture non envoyé au déclarant : trop d’e-mails de clôture lui ont déjà été envoyés.'],
    ['adresse', 'E-mail de clôture non envoyé au déclarant : son adresse e-mail est absente.'],
    ['echec', 'E-mail de clôture non envoyé au déclarant : l’envoi a échoué.'],
  ] as const)('non envoyé (%s) : une raison en mots simples, aucun détail technique, pas de bouton pour renvoyer', (raison, texte) => {
    afficher({ signalement: { ...clos, cloture: { emailEnvoyeLe: null, emailNonEnvoye: raison, commentaire: null } } })
    expect(screen.getByText(texte)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /renvoyer|réessayer/i })).toBeNull()
  })

  it('vue d’un gestionnaire : le même état', () => {
    afficher({ vueGestionnaire: true, signalement: { ...clos, cloture: { emailEnvoyeLe: null, emailNonEnvoye: 'echec', commentaire: null } } })
    expect(screen.getByText(TE.nonEnvoye.echec)).toBeInTheDocument()
  })

  it('classé sans suite : l’état et le commentaire sont affichés aussi', () => {
    afficher({ signalement: { ...clos, statut: 'annulee', cloture: { emailEnvoyeLe: '2026-12-07T09:00:02.000Z', emailNonEnvoye: null, commentaire: 'Déjà signalé par un voisin.' } } })
    expect(screen.getByText(/^E-mail de clôture envoyé au déclarant le/)).toBeInTheDocument()
    expect(screen.getByText(/Commentaire envoyé au déclarant :/)).toHaveTextContent('Déjà signalé par un voisin.')
  })

  it.each(['en_attente', 'acceptee', 'en_cours'] as const)('signalement rouvert (%s) : ni l’état de l’e-mail de la clôture passée, ni son commentaire', (statut) => {
    for (const cloturePassee of [
      { emailEnvoyeLe: '2026-12-07T09:00:02.000Z', emailNonEnvoye: null, commentaire: 'Réparé ce matin.' },
      { emailEnvoyeLe: null, emailNonEnvoye: 'echec' as const, commentaire: null },
    ]) {
      const { unmount } = afficher({ signalement: { ...signalement, statut, cloture: cloturePassee } })
      expect(screen.queryByText(/E-mail de clôture/)).toBeNull()
      expect(screen.queryByText(TE.commentaire, { exact: false })).toBeNull()
      expect(screen.queryByText(/Réparé ce matin/)).toBeNull()
      // La confirmation du dépôt, elle, reste affichée.
      expect(screen.getByText(/^Confirmation envoyée au déclarant le/)).toBeInTheDocument()
      unmount()
    }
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
