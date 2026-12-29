import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'
import { ConfirmationNomsProvider, useConfirmerNoms, type ConfirmerNoms } from '@/components/administrateur-judiciaire/ia/ConfirmationNoms'
import { SELECTEUR_FOCUSABLES } from '@/components/administrateur-judiciaire/ui/clavier'
import type { ChoixNoms, Doute } from '@/lib/administrateur-judiciaire/ia/envoi-ia'

/**
 * Fenêtre unique de confirmation des noms douteux (décision du 23/12/2026) : quand le contrôle final ne trouve que des
 * mots douteux, la personne tranche chaque graphie (« C'est un nom » / « Mot ordinaire ») au lieu d'un refus. Une ligne
 * par graphie, aucun choix fait d'avance, « Envoyer » seulement quand tout est tranché ; « Annuler » (« Revenir au
 * message » dans une discussion), Échap ou un signal annulé ferment la fenêtre sans rien rendre. Rien n'est écrit nulle part. Mots et passages inventés.
 */

const doute = (ecrit: string, autres: Partial<Doute> = {}): Doute => ({
  ecrit,
  extraits: [`Reprendre le ${ecrit} mur du jardin.`],
  autres: 0,
  origine: 'saisie',
  nomSeulement: false,
  ...autres,
})

/** Fonction de la fenêtre lue par l'écran ci-dessous. */
const sonde: { confirmer?: ConfirmerNoms } = {}

/** Écran qui consomme la fenêtre : un champ de saisie, comme une discussion. */
function Ecran() {
  const confirmer = useConfirmerNoms()
  useEffect(() => {
    sonde.confirmer = confirmer
  }, [confirmer])
  return <input aria-label="Question" />
}

/** Rendu dans #aj-root, comme le module (les règles de la feuille y sont rattachées, la fenêtre s'y ouvre). */
function monter() {
  const racine = document.createElement('div')
  racine.id = 'aj-root'
  document.body.appendChild(racine)
  render(
    <ConfirmationNomsProvider>
      <Ecran />
    </ConfirmationNomsProvider>,
    { container: racine },
  )
}

/** Ouvre la fenêtre ; rend la réponse attendue. */
async function demander(doutes: readonly Doute[], signal?: AbortSignal, discussion?: boolean): Promise<ChoixNoms | null> {
  let reponse: Promise<ChoixNoms | null> = Promise.resolve(null)
  await act(async () => {
    reponse = (sonde.confirmer as ConfirmerNoms)(doutes, signal, discussion)
  })
  return reponse
}

const fenetre = () => screen.getByRole('dialog', { name: "Avant d'envoyer à l'IA" })
const ligne = (graphie: string) => within(fenetre()).getByRole('group', { name: `« ${graphie} »` })
const cliquer = (element: HTMLElement) =>
  act(async () => {
    fireEvent.click(element)
  })
const envoyer = () => within(fenetre()).getByRole('button', { name: 'Envoyer' })

afterEach(() => {
  cleanup()
  retirerFeuilles()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  sonde.confirmer = undefined
})

describe('Fenêtre des noms douteux (décision du 23/12/2026)', () => {
  it('titre « Avant d’envoyer à l’IA », une ligne par graphie, extrait entre guillemets, origine (discussion, texte de la base)', async () => {
    monter()
    void demander([
      doute('petit', { extraits: ['Reprendre le petit mur du jardin.'] }),
      doute('brun', { origine: 'base', extraits: ['teinte brun clair'] }),
      doute('Garnier', { origine: 'conversation', extraits: ['Garnier a rappelé hier'] }),
    ])
    const dialogue = await screen.findByRole('dialog', { name: "Avant d'envoyer à l'IA" })
    expect(within(dialogue).getByText('Ces mots ressemblent à des noms de la base. Lesquels sont des noms ?')).toBeInTheDocument()
    // Contrôle adverse du 23/12/2026 : la consigne décrit la fenêtre (aria-describedby), lue avec son titre.
    // Réponse du référent métier du 28/12/2026 (#795 · 3 A) : sous la question, ce que fait chaque réponse.
    const effet = within(dialogue).getByText('Un nom est remplacé avant l’envoi. Un mot ordinaire part tel quel.')
    expect(within(dialogue).getByText(/^Ces mots ressemblent/).nextElementSibling).toBe(effet)
    expect(dialogue).toHaveAccessibleDescription(
      'Ces mots ressemblent à des noms de la base. Lesquels sont des noms ? Un nom est remplacé avant l’envoi. Un mot ordinaire part tel quel.',
    )
    const lignes = within(dialogue).getAllByRole('listitem')
    expect(lignes).toHaveLength(3)
    expect(within(dialogue).getAllByRole('group')).toHaveLength(3)
    expect(lignes[0]).toHaveTextContent('« petit »')
    expect(lignes[0]).toHaveTextContent('« Reprendre le petit mur du jardin. »')
    // Mot que la personne vient d'écrire : pas d'origine.
    expect(lignes[0].textContent).not.toMatch(/\((plus haut|dans)/)
    expect(lignes[1]).toHaveTextContent('« brun » (dans un texte de la base joint à la question)')
    expect(lignes[1]).toHaveTextContent('« teinte brun clair »')
    expect(lignes[2]).toHaveTextContent('« Garnier » (plus haut dans la discussion)')
    expect(lignes[2]).toHaveTextContent('« Garnier a rappelé hier »')
  })

  it('reprise du contrôle adverse du 23/12/2026 (m-3) : passage écrit autrement que sa lecture — la forme écrite en gras, la lecture en second', async () => {
    monter()
    void demander([doute('Anne-Sophie Le Galloudec', { affiche: 'Anne-Sophie<br>Le Galloudec', lu: 'Anne-Sophie Le Galloudec', nomSeulement: true })])
    await screen.findByRole('dialog')
    const [seule] = within(fenetre()).getAllByRole('listitem')
    expect(within(seule).getByText('« Anne-Sophie<br>Le Galloudec »').tagName).toBe('B')
    expect(seule).toHaveTextContent('« Anne-Sophie<br>Le Galloudec » (lu comme « Anne-Sophie Le Galloudec »)')
    expect(ligne('Anne-Sophie<br>Le Galloudec')).toBeInTheDocument()
  })

  it('règle « collé » : « la porte » (lu comme « Laporte »)', async () => {
    monter()
    void demander([doute('la porte', { lu: 'Laporte', extraits: ['Fermer la porte du local vélos'] })])
    await screen.findByRole('dialog')
    const [seule] = within(fenetre()).getAllByRole('listitem')
    expect(seule).toHaveTextContent('« la porte » (lu comme « Laporte »)')
    expect(seule).toHaveTextContent('« Fermer la porte du local vélos »')
  })

  it('plus de trois endroits : les trois extraits, puis « et 2 autres endroits » (« et 1 autre endroit » au singulier)', async () => {
    monter()
    void demander([
      doute('petit', { extraits: ['le petit mur', 'un petit devis', 'le petit portail'], autres: 2 }),
      doute('Petit', { extraits: ['Petit entretien'], autres: 1 }),
    ])
    await screen.findByRole('dialog')
    const [premiere, seconde] = within(fenetre()).getAllByRole('listitem')
    for (const extrait of ['« le petit mur »', '« un petit devis »', '« le petit portail »']) expect(premiere).toHaveTextContent(extrait)
    expect(premiere).toHaveTextContent('et 2 autres endroits')
    expect(seconde).toHaveTextContent('et 1 autre endroit')
    expect(seconde.textContent).not.toContain('autres endroits')
  })

  it('aucun choix fait d’avance ; « Envoyer » désactivé tant qu’une ligne n’est pas tranchée', async () => {
    monter()
    void demander([doute('petit'), doute('brun')])
    await screen.findByRole('dialog')
    for (const bouton of within(fenetre()).getAllByRole('button', { name: /C'est un nom|Mot ordinaire/ })) {
      expect(bouton).toHaveAttribute('aria-pressed', 'false')
    }
    expect(envoyer()).toBeDisabled()
    await cliquer(within(ligne('petit')).getByRole('button', { name: 'Mot ordinaire' }))
    expect(envoyer()).toBeDisabled()
    await cliquer(within(ligne('brun')).getByRole('button', { name: "C'est un nom" }))
    expect(envoyer()).toBeEnabled()
  })

  it('ligne « deux mots d’un même nom » : un seul bouton « C’est un nom » et la phrase qui le dit', async () => {
    monter()
    const reponse = demander([doute('KERVALIEC, Ondine', { nomSeulement: true, extraits: ['Relance KERVALIEC, Ondine demain'] })])
    await screen.findByRole('dialog')
    const groupe = ligne('KERVALIEC, Ondine')
    expect(within(groupe).getAllByRole('button').map((bouton) => bouton.textContent)).toEqual(["C'est un nom"])
    expect(within(fenetre()).getByText("Deux mots d'un même nom de la base : ils partiront sous pseudonyme.")).toBeInTheDocument()
    expect(within(groupe).getByRole('button', { name: "C'est un nom" })).toHaveAttribute('aria-pressed', 'false')
    expect(envoyer()).toBeDisabled()
    await cliquer(within(groupe).getByRole('button', { name: "C'est un nom" }))
    await cliquer(envoyer())
    await expect(reponse).resolves.toEqual(new Map([['KERVALIEC, Ondine', 'nom']]))
  })

  it('réponse du référent métier du 28/12/2026 (#795 · 6 A) : « Revenir au message » dans une discussion, « Annuler » ailleurs', async () => {
    monter()
    for (const [discussion, libelle] of [[true, 'Revenir au message'], [false, 'Annuler'], [undefined, 'Annuler']] as const) {
      const reponse = demander([doute('petit')], undefined, discussion)
      await screen.findByRole('dialog')
      const boutons = within(fenetre()).getAllByRole('button').map((bouton) => bouton.textContent)
      expect(boutons.filter((texte) => texte === 'Revenir au message' || texte === 'Annuler')).toEqual([libelle])
      await cliquer(within(fenetre()).getByRole('button', { name: libelle }))
      await expect(reponse).resolves.toBeNull()
    }
  })

  it('« Annuler », Échap et « Fermer » rendent null et rendent le focus à l’élément actif d’avant', async () => {
    monter()
    const champ = screen.getByRole('textbox', { name: 'Question' })
    const fermetures = [
      () => fireEvent.click(within(fenetre()).getByRole('button', { name: 'Annuler' })),
      () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }),
      () => fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fermer' })),
    ]
    for (const fermer of fermetures) {
      champ.focus()
      const reponse = demander([doute('petit')])
      await screen.findByRole('dialog')
      expect(fenetre().contains(document.activeElement)).toBe(true)
      await act(async () => {
        fermer()
      })
      await expect(reponse).resolves.toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.activeElement).toBe(champ)
    }
  })

  it('« Envoyer » rend les choix de chaque graphie, puis la fenêtre se ferme', async () => {
    monter()
    const reponse = demander([doute('petit'), doute('Garnier', { extraits: ['Voir Garnier demain'] })])
    await screen.findByRole('dialog')
    await cliquer(within(ligne('petit')).getByRole('button', { name: 'Mot ordinaire' }))
    await cliquer(within(ligne('Garnier')).getByRole('button', { name: "C'est un nom" }))
    await cliquer(envoyer())
    await expect(reponse).resolves.toEqual(
      new Map([
        ['petit', 'ordinaire'],
        ['Garnier', 'nom'],
      ]),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('bouton choisi : aria-pressed="true", l’autre "false" ; le choix peut être changé', async () => {
    monter()
    void demander([doute('petit')])
    await screen.findByRole('dialog')
    const nom = within(ligne('petit')).getByRole('button', { name: "C'est un nom" })
    const ordinaire = within(ligne('petit')).getByRole('button', { name: 'Mot ordinaire' })
    await cliquer(nom)
    expect(nom).toHaveAttribute('aria-pressed', 'true')
    expect(ordinaire).toHaveAttribute('aria-pressed', 'false')
    await cliquer(ordinaire)
    expect(nom).toHaveAttribute('aria-pressed', 'false')
    expect(ordinaire).toHaveAttribute('aria-pressed', 'true')
  })

  it('30 graphies venues des tâches : la liste défile dans le corps de la fenêtre, « Envoyer » reste hors du défilement et atteint au clavier', async () => {
    const doutes = Array.from({ length: 30 }, (_, rang) => doute(`Motdouteux${rang}`, { origine: 'base', extraits: [`Tâche ${rang} : relancer Motdouteux${rang}`] }))
    for (const largeur of [1440, 375]) {
      feuillesALargeur(largeur)
      monter()
      const reponse = demander(doutes)
      await screen.findByRole('dialog')
      const dialogue = fenetre()
      expect(within(dialogue).getAllByRole('listitem')).toHaveLength(30)
      const corps = within(dialogue).getByRole('list').closest('.modal-body') as HTMLElement
      expect(corps).not.toBeNull()
      expect(getComputedStyle(corps).overflowY).toBe('auto')
      expect(getComputedStyle(dialogue).display).toBe('flex')
      expect(getComputedStyle(dialogue).flexDirection).toBe('column')
      expect(getComputedStyle(dialogue).maxHeight).not.toBe('none')
      expect(corps.contains(envoyer())).toBe(false)
      // Clavier seul : chaque choix est un bouton du cycle du focus ; « Envoyer » le termine.
      const ordinaires = within(dialogue).getAllByRole('button', { name: 'Mot ordinaire' })
      expect(ordinaires).toHaveLength(30)
      for (const bouton of ordinaires) {
        bouton.focus()
        fireEvent.click(bouton)
      }
      const bouton = envoyer()
      const focusables = Array.from(dialogue.querySelectorAll<HTMLElement>(SELECTEUR_FOCUSABLES))
      expect(focusables.at(-1)).toBe(bouton)
      expect(focusables.at(-2)).toBe(within(dialogue).getByRole('button', { name: 'Annuler' }))
      bouton.focus()
      expect(document.activeElement).toBe(bouton)
      fireEvent.keyDown(bouton, { key: 'Tab' })
      expect(document.activeElement).toBe(focusables[0])
      bouton.focus()
      await cliquer(bouton)
      expect((await reponse)?.size).toBe(30)
      cleanup()
      retirerFeuilles()
      document.body.innerHTML = ''
    }
  })

  it('signal annulé : la fenêtre se ferme et rend null ; déjà annulé, elle ne s’ouvre pas', async () => {
    monter()
    const controleur = new AbortController()
    const reponse = demander([doute('petit')], controleur.signal)
    await screen.findByRole('dialog')
    await act(async () => {
      controleur.abort()
    })
    await expect(reponse).resolves.toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    await expect(demander([doute('petit')], controleur.signal)).resolves.toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('fenêtre retirée de la page pendant une demande (coquille démontée) : la demande rend null, rien n’attend sans fin', async () => {
    monter()
    const reponse = demander([doute('petit')])
    await screen.findByRole('dialog')
    // Contrôle adverse du 23/12/2026.
    cleanup()
    const delai = new Promise((resoudre) => setTimeout(() => resoudre('toujours en attente'), 50))
    await expect(Promise.race([reponse, delai])).resolves.toBeNull()
  })

  it('une seconde demande pendant que la fenêtre est ouverte est refusée (null), jamais empilée', async () => {
    monter()
    const premiere = demander([doute('petit')])
    await screen.findByRole('dialog')
    await expect(demander([doute('brun')])).resolves.toBeNull()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(within(fenetre()).queryByRole('group', { name: '« brun »' })).toBeNull()
    await cliquer(within(ligne('petit')).getByRole('button', { name: 'Mot ordinaire' }))
    await cliquer(envoyer())
    await expect(premiere).resolves.toEqual(new Map([['petit', 'ordinaire']]))
  })

  it('rien n’est écrit dans localStorage, sessionStorage ni IndexedDB', async () => {
    const stockage = vi.spyOn(Storage.prototype, 'setItem')
    const ouverture = vi.spyOn(IDBFactory.prototype, 'open')
    const ecritures = (['put', 'add'] as const).map((methode) => vi.spyOn(IDBObjectStore.prototype, methode))
    monter()
    const envoi = demander([doute('petit'), doute('KERVALIEC, Ondine', { nomSeulement: true })])
    await screen.findByRole('dialog')
    await cliquer(within(ligne('petit')).getByRole('button', { name: 'Mot ordinaire' }))
    await cliquer(within(ligne('KERVALIEC, Ondine')).getByRole('button', { name: "C'est un nom" }))
    await cliquer(envoyer())
    await envoi
    const retour = demander([doute('petit')])
    await screen.findByRole('dialog')
    await cliquer(within(fenetre()).getByRole('button', { name: 'Annuler' }))
    await retour
    expect(stockage).not.toHaveBeenCalled()
    expect(ouverture).not.toHaveBeenCalled()
    for (const espion of ecritures) expect(espion).not.toHaveBeenCalled()
  })
})
