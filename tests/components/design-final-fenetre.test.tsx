/**
 * Fenêtre, champs de formulaire et interrupteur du design final (écrans de l'espace BTP) : le focus qui entre, reste et
 * revient, ce qui ferme, un seul envoi à la fois, les erreurs, la tuile de couleur d'un champ, la zone de texte qui grandit.
 * jsdom ne met rien en page : les largeurs et les hauteurs sont simulées.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRef, Fragment, StrictMode, useState, type ComponentProps, type ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { CalendarDays, FileText, Layers, MapPin, Pencil, Phone, Trash2, User } from 'lucide-react'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))

import { Champ, Interrupteur, Saisie } from '@/components/dashboard/final/commun/Champ'
import { Fenetre } from '@/components/dashboard/final/commun/Fenetre'

beforeEach(() => { etat.locale = 'fr' })
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** La tuile est une image SVG écrite dans le fond du champ. */
const fond = (champ: HTMLElement) => decodeURIComponent(champ.style.backgroundImage)

/** Largeur donnée à tous les champs ; `changer` prévient ceux qui la suivent. */
function simulerLargeur(largeur: number) {
  const observateurs = new Set<() => void>()
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => largeur)
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly prevenir: () => void) {}
    observe() { observateurs.add(this.prevenir) }
    disconnect() { observateurs.delete(this.prevenir) }
  })
  return { changer: (vers: number) => { largeur = vers; act(() => { observateurs.forEach((prevenir) => { prevenir() }) }) } }
}

describe('champ de formulaire', () => {
  it('relie l’étiquette à la zone de saisie et lui laisse ses attributs, dont la ref', () => {
    const ref = createRef<HTMLInputElement>()
    const surFrappe = vi.fn()
    render(<Champ libelle="Nom" icone={User} couleur="v" type="text" placeholder="Nom du client" autoComplete="off" ref={ref} onChange={surFrappe} />)
    const nom = screen.getByRole('textbox', { name: 'Nom' })
    expect(nom).toBe(ref.current)
    expect(nom).toHaveAttribute('placeholder', 'Nom du client')
    expect(nom).toHaveAttribute('autocomplete', 'off')
    fireEvent.change(nom, { target: { value: 'Client A' } })
    expect(surFrappe).toHaveBeenCalledTimes(1)
  })

  it('garde l’id donné par l’écran ; l’aide se lit avec le champ', () => {
    render(<Champ id="motif" genre="texte" libelle="Motif" icone={Pencil} couleur="a" aide="0 / 500" />)
    const motif = screen.getByLabelText('Motif')
    expect(motif).toHaveAttribute('id', 'motif')
    expect(motif).toHaveAccessibleDescription('0 / 500')
  })

  it('aide calculée qui vaut 0 : rien ne s’écrit sous le champ', () => {
    const { container } = render(<Champ libelle="Montant" icone={Pencil} couleur="g" aide={0} />)
    expect(container).toHaveTextContent(/^Montant$/)
  })

  it('obligatoire : l’étoile se voit, les lecteurs d’écran entendent « obligatoire » et non « étoile »', () => {
    render(<Champ libelle="Nom" icone={User} couleur="v" required />)
    expect(screen.getByRole('textbox', { name: 'Nom' })).toBeRequired()
    expect(screen.getByText('*')).toHaveClass('req')
  })

  it('valeur à corriger : bord rouge, et dite aux lecteurs d’écran', () => {
    const { rerender } = render(<Champ libelle="Nom" icone={User} couleur="v" />)
    expect(screen.getByLabelText('Nom')).not.toHaveAttribute('aria-invalid')
    rerender(<Champ libelle="Nom" icone={User} couleur="v" enErreur />)
    expect(screen.getByLabelText('Nom')).toBeInvalid()
    expect(screen.getByLabelText('Nom')).toHaveClass('fi', 'err')
  })

  it('liste : ses choix, sa tuile puis la flèche de la feuille', () => {
    render(<Champ genre="liste" libelle="Type" icone={Layers} couleur="v" defaultValue="Appel"><option>Réunion</option><option>Appel</option></Champ>)
    const type = screen.getByRole('combobox', { name: 'Type' })
    expect(type).toHaveValue('Appel')
    expect(type.style.backgroundImage).toMatch(/^url\("data:image\/svg\+xml,.+"\), ?var\(--chv\)$/)
  })

  it('ligne à remplir librement, avec des propositions', () => {
    render(<Champ libelle="Client" icone={User} couleur="v" type="text"><option value="Client A" /><option value="Client B" /></Champ>)
    const client = screen.getByRole<HTMLInputElement>('combobox', { name: 'Client' })
    expect(Array.from(client.list?.options ?? [], (o) => o.value)).toEqual(['Client A', 'Client B'])
  })

  it('deux saisies sous une même étiquette : la tuile sans le cadre', () => {
    const { container } = render(<Saisie icone={Pencil} couleur="a" aria-label="Marque" />)
    expect(screen.getByRole('textbox', { name: 'Marque' })).toHaveClass('fi')
    expect(container.querySelector('.fld')).toBeNull()
  })
})

describe('tuile de couleur d’un champ', () => {
  it('est là dès le premier affichage, dans la couleur demandée ; l’icône qui l’a dessinée est retirée', () => {
    const { container } = render(<StrictMode><Champ libelle="Adresse" icone={MapPin} couleur="p" /></StrictMode>)
    const tuile = fond(screen.getByLabelText('Adresse'))
    expect(tuile).toContain('rx="9" fill="#FCE8F1"')
    expect(tuile).toContain('stroke="#BE185D"')
    expect(tuile).toMatch(/stroke-linejoin="round"><(path|circle|rect)/)
    expect(container.querySelector('svg')).toBeNull()
  })

  it('serveur : l’icône part cachée, sans tuile ; une fois son dessin connu, elle n’est plus affichée du tout', () => {
    const champ = <Champ libelle="Téléphone" icone={Phone} couleur="t" />
    expect(renderToString(champ)).toMatch(/<span hidden=""><svg/)
    expect(renderToString(champ)).not.toContain('data:image')
    render(champ)
    expect(renderToString(champ)).toContain('data:image')
    expect(renderToString(champ)).not.toContain('<svg')
  })

  it('disparaît sous 132 px, où elle prendrait la place du texte, et revient quand le champ s’élargit', () => {
    const ecran = simulerLargeur(90)
    render(<Champ libelle="Étage" icone={Pencil} couleur="a" />)
    const etage = screen.getByLabelText('Étage')
    expect(etage).not.toHaveClass('fi')
    expect(etage.style.backgroundImage).toBe('')
    ecran.changer(440)
    expect(etage).toHaveClass('fi')
    expect(fond(etage)).toContain('fill="#FFF0DE"')
  })
})

describe('zone de texte', () => {
  /** 20 px par ligne ; 100 px sans hauteur écrite, bords d'un pixel compris. */
  const simulerLignes = () => {
    const hauteur = (zone: HTMLElement) => Number.parseInt(zone.style.height, 10) || 100
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function lire(this: HTMLElement) { return hauteur(this) })
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function lire(this: Element) { return hauteur(this as HTMLElement) - 2 })
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function lire(this: Element) {
      return Math.max(hauteur(this as HTMLElement) - 2, (this as HTMLTextAreaElement).value.split('\n').length * 20)
    })
  }
  const lignes = (n: number) => Array.from({ length: n }, (_, i) => `Ligne ${i + 1}`).join('\n')

  it('grandit avec ce qu’on écrit, défile au-delà de 460 px, et reprend sa taille une fois vidée', () => {
    simulerLignes()
    render(<Champ genre="texte" libelle="Notes" icone={FileText} couleur="a" defaultValue={lignes(10)} />)
    const notes = screen.getByLabelText('Notes')
    expect(notes.style.height).toBe('202px')
    fireEvent.input(notes, { target: { value: lignes(40) } })
    expect(notes.style.height).toBe('460px')
    fireEvent.input(notes, { target: { value: '' } })
    expect(notes.style.height).toBe('')
  })

  it('suit aussi une valeur changée par l’écran', () => {
    simulerLignes()
    const champ = (valeur: string) => <Champ genre="texte" libelle="Notes" icone={FileText} couleur="a" value={valeur} onChange={() => {}} />
    const { rerender } = render(champ(''))
    expect(screen.getByLabelText('Notes').style.height).toBe('')
    rerender(champ(lignes(8)))
    expect(screen.getByLabelText('Notes').style.height).toBe('162px')
  })

  it('d’abord cachée dans une section repliée, puis plus étroite : le texte n’est jamais coupé', () => {
    simulerLignes()
    const ecran = simulerLargeur(0)
    const hauteur = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(0)
    render(<Champ genre="texte" libelle="Notes" icone={FileText} couleur="a" defaultValue={lignes(4)} />)
    const notes = screen.getByLabelText('Notes')
    expect(notes.style.height).toBe('')
    hauteur.mockReturnValue(180)
    ecran.changer(600)
    expect(notes.style.height).toBe('182px')
    hauteur.mockReturnValue(360)
    ecran.changer(300)
    expect(notes.style.height).toBe('362px')
  })

  it('un champ d’une ligne qui devient une zone de texte à la même place grandit aussi', () => {
    simulerLignes()
    const { rerender } = render(<Champ libelle="Notes" icone={FileText} couleur="a" />)
    rerender(<Champ genre="texte" libelle="Notes" icone={FileText} couleur="a" defaultValue={lignes(8)} />)
    expect(screen.getByLabelText('Notes').style.height).toBe('162px')
  })
})

describe('interrupteur', () => {
  function Portail({ nom }: Readonly<{ nom?: string }>) {
    const [actif, setActif] = useState(false)
    return <Interrupteur libelle={actif ? 'Actif' : 'Inactif'} aria-label={nom} checked={actif} onChange={(e) => setActif(e.target.checked)} />
  }

  it('écrit son état en toutes lettres à côté de la couleur', () => {
    render(<Portail />)
    const portail = screen.getByRole('switch', { name: 'Inactif' })
    expect(portail).not.toBeChecked()
    fireEvent.click(screen.getByText('Inactif'))
    expect(screen.getByRole('switch', { name: 'Actif' })).toBeChecked()
  })

  it('garde un nom là où son texte est masqué (téléphone)', () => {
    render(<Portail nom="Portail de Client A" />)
    fireEvent.click(screen.getByRole('switch', { name: 'Portail de Client A' }))
    expect(screen.getByRole('switch', { name: 'Portail de Client A' })).toBeChecked()
    expect(screen.getByText('Actif')).toBeInTheDocument()
  })

  it('grisé, il ne bascule pas ; `className` et `title` vont à l’ensemble', () => {
    render(<Interrupteur className="pt-sw" title="Portail inactif" libelle="Inactif" aide="Réservé au gérant" disabled />)
    expect(screen.getByRole('switch')).toBeDisabled()
    fireEvent.click(screen.getByText('Inactif'))
    expect(screen.getByRole('switch')).not.toBeChecked()
    // Sur sa ligne : en ligne, elle se collait au dernier mot du libellé.
    expect(screen.getByText('Réservé au gérant')).toHaveStyle({ display: 'block' })
    expect(screen.getByTitle('Portail inactif')).toHaveClass('pt-sw', 'bo-sw')
  })

  it('sa case invisible a la place et la taille de son libellé : laissée libre, elle ne défilait pas avec la fenêtre et prenait les clics des autres champs', () => {
    render(<Interrupteur libelle="Inactif" />)
    expect(screen.getByRole('switch').closest('label')).toHaveStyle({ position: 'relative' })
    expect(screen.getByRole('switch')).toHaveStyle({ top: '0px', left: '0px', width: '100%', height: '100%' })
  })
})

type Reglages = Partial<Pick<ComponentProps<typeof Fenetre>, 'action' | 'avecAnnuler' | 'suppression' | 'pret' | 'erreur' | 'valider' | 'gardeAuVoile'>>

/** Un écran dont le bouton « Ouvrir » ouvre une fenêtre, comme dans l'espace pro. */
function Ecran({ children }: Readonly<{ children: (fermer: () => void) => ReactNode }>) {
  const [ouverte, setOuverte] = useState(false)
  return (
    <div className="vfx-main">
      <button type="button" onClick={() => setOuverte(true)}>Ouvrir</button>
      {ouverte && children(() => setOuverte(false))}
    </div>
  )
}

const rendezVous = (reglages: Reglages = {}) => function rendezVousDe(fermer: () => void) {
  return (
    <Fenetre icone={CalendarDays} couleur="b" ecran="Agenda" titre="Nouveau rendez-vous" action="Créer" avecAnnuler fermer={fermer} valider={fermer} {...reglages}>
      <Champ libelle="Objet" icone={Pencil} couleur="a" disabled />
      <Champ libelle="Client" icone={User} couleur="v" />
      <Champ libelle="Notes" genre="texte" icone={FileText} couleur="a" />
    </Fenetre>
  )
}

const suppression = (reglages: Reglages = {}) => function suppressionDe(fermer: () => void) {
  return (
    <Fenetre icone={Trash2} couleur="r" ecran="Clients" titre="Supprimer le client" action="Supprimer" avecAnnuler suppression fermer={fermer} valider={fermer} {...reglages}>
      <p>Supprimer Client A ?</p>
      <Champ libelle="Motif" icone={Pencil} couleur="a" />
    </Fenetre>
  )
}

const bouton = (nom: string) => screen.getByRole('button', { name: nom })
const fenetre = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
/** Le voile autour de la fenêtre. */
const voile = () => {
  const parent = fenetre()?.parentElement
  if (!parent) throw new Error('fenêtre fermée')
  return parent
}

/** Ouvre la fenêtre comme au clavier : le bouton a le focus, puis il est actionné. */
function ouvrir(contenu: (fermer: () => void) => ReactNode) {
  const vue = render(<StrictMode><Ecran>{contenu}</Ecran></StrictMode>)
  bouton('Ouvrir').focus()
  fireEvent.click(bouton('Ouvrir'))
  return vue
}

/** Actionne le bouton principal et laisse l'envoi aller au bout. */
const envoyer = (nom: string) => act(async () => { fireEvent.click(bouton(nom)) })

describe('fenêtre', () => {
  it('se pose dans la page, hors de l’écran qui l’ouvre ; son nom est son titre', () => {
    const { container } = ouvrir(rendezVous())
    const dialogue = screen.getByRole('dialog', { name: 'Nouveau rendez-vous' })
    expect(dialogue).toHaveAttribute('aria-modal', 'true')
    expect(within(dialogue).getByText('Agenda')).toBeInTheDocument()
    expect(container).not.toContainElement(dialogue)
    // Toute la feuille du design final part de `.vfx`.
    expect(voile().parentElement).toHaveClass('vfx')
    expect(voile().parentElement?.parentElement).toBe(document.body)
  })

  it('un titre fait d’un long mot sans espace se coupe, au lieu de passer sous la croix ; un titre ordinaire ne change pas', () => {
    const titre = (texte: string) => {
      const { unmount } = render(<Fenetre icone={User} couleur="b" ecran="Clients" titre={texte} fermer={() => {}}>Texte</Fenetre>)
      const coupe = screen.getByRole('heading', { name: texte }).style.overflowWrap
      unmount()
      return coupe
    }
    expect([titre('Messages · Requalificationdestrottoirs'), titre('Messages · Cliente B')]).toEqual(['anywhere', ''])
  })

  it('n’emploie que des classes de la feuille', () => {
    const feuille = readFileSync(join(process.cwd(), 'app/(commun)/pro/dashboard/vitfix-pro.css'), 'utf8')
    const habillees = new Set(feuille.match(/\.[a-z][\w-]*/gi))
    ouvrir(rendezVous({ erreur: 'Client introuvable.' }))
    const employees = [voile(), ...voile().querySelectorAll('*')].flatMap((e) => [...e.classList]).filter((c) => !c.startsWith('lucide'))
    expect(employees.filter((c) => !habillees.has(`.${c}`))).toEqual([])
  })

  it('le focus va au premier champ qu’on peut remplir', () => {
    ouvrir(rendezVous())
    expect(screen.getByLabelText('Client')).toHaveFocus()
  })

  it('une recherche au-dessus d’une liste ne prend pas le focus : au téléphone, son clavier cacherait la liste', () => {
    ouvrir((fermer) => (
      <Fenetre icone={CalendarDays} couleur="b" ecran="Photos" titre="Associer" action="Associer" fermer={fermer}>
        <input type="search" aria-label="Rechercher" />
        <input type="radio" aria-label="Aucun" />
      </Fenetre>
    ))
    expect(screen.getByLabelText('Aucun')).toHaveFocus()
  })

  it('un texte plus long que ce premier champ se lit depuis le début', () => {
    // Un navigateur fait défiler le champ jusqu'au curseur, placé à la fin du texte.
    const prendreLeFocus = HTMLElement.prototype.focus
    vi.spyOn(HTMLInputElement.prototype, 'focus').mockImplementation(function (this: HTMLInputElement) {
      prendreLeFocus.call(this)
      this.scrollLeft = 105
    })
    ouvrir(rendezVous())
    expect(screen.getByLabelText('Client')).toHaveFocus()
    expect(screen.getByLabelText('Client').scrollLeft).toBe(0)
  })

  it.each([
    ['la touche Échap', () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })],
    ['la croix', () => fireEvent.click(bouton('Fermer'))],
    ['le bouton Annuler', () => fireEvent.click(bouton('Annuler'))],
    ['un appui sur le voile', () => fireEvent.mouseDown(voile())],
  ])('se ferme par %s, et rend le focus au bouton de départ', async (_, fermer) => {
    ouvrir(rendezVous())
    await act(async () => { fermer() })
    expect(fenetre()).toBeNull()
    expect(bouton('Ouvrir')).toHaveFocus()
  })

  it.each([
    ['le voile', () => fireEvent.mouseDown(voile(), { detail: 2 })],
    ['la croix', () => fireEvent.click(bouton('Fermer'), { detail: 2 })],
    ['Annuler', () => fireEvent.click(bouton('Annuler'), { detail: 2 })],
    ['le bouton principal', () => fireEvent.click(bouton('Créer'), { detail: 2 })],
  ])('ouverte par un double clic dont le second tombe sur %s : elle reste, rien ne part', async (_, second) => {
    const valider = vi.fn()
    ouvrir(rendezVous({ valider }))
    await act(async () => { second() })
    expect(fenetre()).toBeInTheDocument()
    expect(valider).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(bouton('Créer'), { detail: 1 }) })
    expect(valider).toHaveBeenCalledTimes(1)
  })

  it('fenêtre ouverte à la suite d’une autre : le focus revient au bouton qui a ouvert la première', () => {
    function Enchainement() {
      const [etape, setEtape] = useState(0)
      return (
        <>
          <button type="button" onClick={() => setEtape(1)}>Ouvrir</button>
          {etape === 1 && rendezVous({ valider: () => setEtape(2) })(() => setEtape(0))}
          {etape === 2 && <Fragment key="suite">{suppression()(() => setEtape(0))}</Fragment>}
        </>
      )
    }
    render(<Enchainement />)
    bouton('Ouvrir').focus()
    fireEvent.click(bouton('Ouvrir'))
    fireEvent.submit(screen.getByRole('dialog'))
    expect(screen.getByRole('alertdialog')).toContainElement(document.activeElement as HTMLElement)
    fireEvent.click(bouton('Annuler'))
    expect(bouton('Ouvrir')).toHaveFocus()
  })

  it('bouton de départ disparu avec la ligne supprimée : le focus va à l’écran, sans le faire défiler', async () => {
    const viser = vi.spyOn(HTMLElement.prototype, 'focus')
    function Liste() {
      const [ouverte, setOuverte] = useState(false)
      const [supprimee, setSupprimee] = useState(false)
      return (
        <div className="vfx-main">
          {!supprimee && <button type="button" onClick={() => setOuverte(true)}>Ouvrir</button>}
          {ouverte && suppression({ valider: () => { setSupprimee(true); setOuverte(false) } })(() => setOuverte(false))}
        </div>
      )
    }
    const { container } = render(<Liste />)
    bouton('Ouvrir').focus()
    fireEvent.click(bouton('Ouvrir'))
    await envoyer('Supprimer')
    expect(fenetre()).toBeNull()
    expect(container.firstElementChild).toHaveFocus()
    expect(viser).toHaveBeenLastCalledWith({ preventScroll: true })
  })

  it('une seconde fenêtre par-dessus la première est refusée : Échap perdrait la saisie de celle du dessous', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    ouvrir(rendezVous())
    expect(() => render(<Ecran>{suppression()}</Ecran>) && fireEvent.click(screen.getAllByText('Ouvrir')[1])).toThrow('déjà ouverte')
    fireEvent.click(bouton('Annuler'))
    expect(document.body.style.overflow).toBe('')
    fireEvent.click(screen.getByText('Ouvrir'))
    expect(fenetre()).toBeInTheDocument()
  })

  it('texte à lire plus long que la fenêtre : Tab s’y arrête, les flèches le font défiler', () => {
    const observes: (() => void)[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly prevenir: () => void) {}
      observe() { observes.push(this.prevenir) }
      disconnect() {}
    })
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(900)
    const lire = (contenu: ReactNode) => ouvrir((fermer) => <Fenetre icone={FileText} couleur="a" ecran="Aide" titre="Conditions" fermer={fermer}>{contenu}</Fenetre>)
    const texte = lire(<p>Un long texte</p>)
    act(() => { observes.forEach((prevenir) => { prevenir() }) })
    expect(screen.getByText('Un long texte').parentElement).toHaveAttribute('tabindex', '0')
    texte.unmount()

    lire(<><p>Un long formulaire</p><input aria-label="Nom" /></>)
    act(() => { observes.forEach((prevenir) => { prevenir() }) })
    expect(screen.getByText('Un long formulaire').parentElement).not.toHaveAttribute('tabindex')
  })

  it.each([
    ['la touche Échap', () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })],
    ['la croix', () => fireEvent.click(bouton('Fermer'))],
  ])('`gardeAuVoile` : un appui à côté ne la ferme pas, %s si', async (_, fermer) => {
    ouvrir(rendezVous({ gardeAuVoile: true }))
    await act(async () => { fireEvent.mouseDown(voile()) })
    expect(fenetre()).not.toBeNull()
    await act(async () => { fermer() })
    expect(fenetre()).toBeNull()
  })

  it('un texte sélectionné depuis un champ jusque sur le voile ne ferme rien', () => {
    ouvrir(rendezVous())
    fireEvent.mouseDown(screen.getByLabelText('Client'))
    fireEvent.mouseUp(voile())
    fireEvent.click(voile())
    expect(fenetre()).toBeInTheDocument()
  })

  it('Tab fait le tour de la fenêtre, y compris après un clic hors des champs', () => {
    ouvrir(rendezVous())
    bouton('Créer').focus()
    fireEvent.keyDown(bouton('Créer'), { key: 'Tab' })
    expect(bouton('Fermer')).toHaveFocus()
    fireEvent.keyDown(bouton('Fermer'), { key: 'Tab', shiftKey: true })
    expect(bouton('Créer')).toHaveFocus()
    // Le navigateur donne alors le focus au voile, seul parent qui l'accepte.
    voile().focus()
    expect(voile()).toHaveFocus()
    fireEvent.keyDown(voile(), { key: 'Tab' })
    expect(bouton('Fermer')).toHaveFocus()
  })

  it('derrière, la page ne défile pas ; elle retrouve ensuite son réglage', () => {
    document.body.style.overflow = 'scroll'
    ouvrir(rendezVous())
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.click(bouton('Annuler'))
    expect(document.body.style.overflow).toBe('scroll')
    document.body.style.overflow = ''
  })

  it('textes en portugais', () => {
    etat.locale = 'pt'
    ouvrir(rendezVous())
    expect(bouton('Fechar')).toBeInTheDocument()
    fireEvent.click(bouton('Cancelar'))
    expect(fenetre()).toBeNull()
  })

  it('sans action : à consulter, le focus va à la croix ; les initiales d’une personne remplacent la tuile', () => {
    ouvrir((fermer) => (
      <Fenetre avatar={<span className="av dlg-av">CA</span>} ecran="Équipes" titre="Documents de Client A" fermer={fermer}><p>Aucun document.</p></Fenetre>
    ))
    expect(within(voile()).getAllByRole('button')).toEqual([bouton('Fermer')])
    expect(bouton('Fermer')).toHaveFocus()
    expect(screen.getByText('CA')).toBeInTheDocument()
  })
})

describe('envoi d’une fenêtre', () => {
  it('l’écran ferme la fenêtre quand c’est enregistré', async () => {
    ouvrir(rendezVous())
    await envoyer('Créer')
    expect(fenetre()).toBeNull()
    expect(bouton('Ouvrir')).toHaveFocus()
  })

  it('sans `valider`, le bouton principal ferme la fenêtre', async () => {
    ouvrir(rendezVous({ action: 'Compris', avecAnnuler: false, valider: undefined }))
    await envoyer('Compris')
    expect(fenetre()).toBeNull()
  })

  it('un seul envoi à la fois : boutons grisés et fenêtre retenue jusqu’à la réponse', async () => {
    let repondre = () => {}
    const valider = vi.fn(() => new Promise<void>((resolve) => { repondre = resolve }))
    ouvrir(rendezVous({ valider }))
    bouton('Créer').focus()
    await envoyer('Créer')
    for (const nom of ['Fermer', 'Annuler', 'Créer']) expect(bouton(nom)).toBeDisabled()
    // Le bouton grisé a cédé le focus à la fenêtre : Tab reste dedans.
    expect(voile()).toHaveFocus()

    // Entrée dans un champ, Échap et le voile, pendant l'envoi.
    await act(async () => { fireEvent.submit(voile().children[0]) })
    fireEvent.keyDown(screen.getByLabelText('Client'), { key: 'Escape' })
    fireEvent.mouseDown(voile())
    expect(valider).toHaveBeenCalledTimes(1)
    expect(fenetre()).toBeInTheDocument()

    await act(async () => { repondre() })
    for (const nom of ['Fermer', 'Annuler', 'Créer']) expect(bouton(nom)).toBeEnabled()
    expect(bouton('Créer')).toHaveFocus()
  })

  it('saisie incomplète : le bouton principal est grisé et Entrée n’envoie rien', async () => {
    const valider = vi.fn()
    ouvrir(rendezVous({ valider, pret: false }))
    expect(bouton('Créer')).toBeDisabled()
    expect(bouton('Annuler')).toBeEnabled()
    await act(async () => { fireEvent.submit(voile().children[0]) })
    expect(valider).not.toHaveBeenCalled()
  })

  it('saisie refusée : la fenêtre reste, le focus va au champ à corriger', async () => {
    function Formulaire({ fermer }: Readonly<{ fermer: () => void }>) {
      const [refus, setRefus] = useState(false)
      return (
        <Fenetre icone={User} couleur="v" ecran="Clients" titre="Nouveau client" action="Créer" fermer={fermer} valider={() => setRefus(true)}>
          <Champ libelle="Prénom" icone={User} couleur="v" />
          <Champ libelle="Nom" icone={User} couleur="v" required enErreur={refus} />
        </Fenetre>
      )
    }
    ouvrir((fermer) => <Formulaire fermer={fermer} />)
    expect(screen.getByLabelText('Prénom')).toHaveFocus()
    await envoyer('Créer')
    expect(screen.getByRole('textbox', { name: 'Nom' })).toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Nom' })).toBeInvalid()
  })

  it.each([['fr', 'Vérifiez le champ signalé : la valeur est incomplète.'], ['pt', 'Verifique o campo assinalado: o valor está incompleto.']])(
    'nombre ou date à moitié tapés, que le navigateur rend vides : rien ne part, le champ est signalé (%s)',
    async (locale, message) => {
      etat.locale = locale
      const valider = vi.fn()
      ouvrir((fermer) => (
        <Fenetre icone={User} couleur="v" ecran="Contrats" titre="Nouveau contrat" action="Créer" fermer={fermer} valider={valider}>
          <Champ libelle="Client" icone={User} couleur="v" />
          <Champ libelle="Montant" type="number" icone={Pencil} couleur="g" />
        </Fenetre>
      ))
      const montant = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Montant' })
      // jsdom ne connaît pas `badInput` : voici ce que fait un navigateur après « 12e ».
      const malTape = (badInput: boolean) => { Object.defineProperty(montant, 'validity', { configurable: true, value: { badInput } }) }
      montant.checkValidity = () => montant.dispatchEvent(new Event('invalid', { cancelable: true }))
      malTape(true)
      await envoyer('Créer')
      expect(valider).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent(message)
      expect(montant).toHaveFocus()
      expect(montant).toHaveAttribute('aria-invalid', 'true')
      expect(montant).toHaveClass('err')
      expect(bouton('Créer')).toBeEnabled()
      // Dès qu'on reprend la saisie, le rouge et le message s'en vont.
      malTape(false)
      fireEvent.input(montant, { target: { value: '12' } })
      expect(screen.queryByRole('alert')).toBeNull()
      expect(montant).not.toHaveAttribute('aria-invalid')
      await envoyer('Créer')
      expect(valider).toHaveBeenCalledTimes(1)
    },
  )

  it('échec : le message est annoncé, et de nouveau à l’essai suivant', async () => {
    function Formulaire({ fermer }: Readonly<{ fermer: () => void }>) {
      const [erreur, setErreur] = useState('')
      return rendezVous({ erreur, valider: async () => setErreur('Enregistrement impossible.') })(fermer)
    }
    ouvrir((fermer) => <Formulaire fermer={fermer} />)
    expect(screen.queryByRole('alert')).toBeNull()
    await envoyer('Créer')
    const premier = screen.getByRole('alert')
    expect(premier).toHaveTextContent('Enregistrement impossible.')
    await envoyer('Créer')
    // Un lecteur d'écran n'annonce qu'un élément nouveau : le même texte laissé en place resterait muet.
    expect(screen.getByRole('alert')).not.toBe(premier)
  })

  it.each([['fr', 'Une erreur est survenue. Réessayez.'], ['pt', 'Ocorreu um erro. Tente novamente.']])(
    'erreur que l’écran n’a pas prévue, réseau coupé par exemple : la fenêtre le dit (%s), et le nouvel essai repart de zéro',
    async (locale, message) => {
      etat.locale = locale
      const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
      const valider = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('réseau')).mockResolvedValue(undefined)
      ouvrir(rendezVous({ valider }))
      await envoyer('Créer')
      expect(screen.getByRole('alert')).toHaveTextContent(message)
      expect(bouton('Créer')).toBeEnabled()
      expect(journal).toHaveBeenCalledTimes(1)
      await envoyer('Créer')
      expect(screen.queryByRole('alert')).toBeNull()
    },
  )

  it('Entrée restée enfoncée dans un champ n’envoie pas une seconde fois ; dans une zone de texte, elle ajoute des lignes', () => {
    ouvrir(rendezVous())
    // fireEvent rend « faux » quand la touche a été refusée : le navigateur n'envoie alors rien.
    expect(fireEvent.keyDown(screen.getByLabelText('Client'), { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(screen.getByLabelText('Client'), { key: 'Enter' })).toBe(true)
    expect(fireEvent.keyDown(screen.getByLabelText('Notes'), { key: 'Enter', repeat: true })).toBe(true)
  })

  it('ne remonte pas au formulaire de l’écran qui contient la fenêtre', async () => {
    const surEcran = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
    render(<form onSubmit={surEcran}><Ecran>{rendezVous()}</Ecran></form>)
    fireEvent.click(bouton('Ouvrir'))
    await envoyer('Créer')
    expect(fenetre()).toBeNull()
    expect(surEcran).not.toHaveBeenCalled()
  })
})

describe('fenêtre de suppression', () => {
  it('annonce sa question et donne le focus au bouton rouge, même si elle a un champ', () => {
    ouvrir(suppression())
    expect(screen.getByRole('alertdialog', { name: 'Supprimer le client' })).toHaveAccessibleDescription(/^Supprimer Client A \?/)
    expect(bouton('Supprimer')).toHaveClass('btn-del')
    expect(bouton('Supprimer')).toHaveFocus()
  })

  it('Entrée restée enfoncée depuis le bouton d’ouverture ne supprime rien ; un nouvel appui, oui', () => {
    ouvrir(suppression())
    expect(fireEvent.keyDown(bouton('Supprimer'), { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(bouton('Supprimer'), { key: 'Enter' })).toBe(true)
  })

  it('« Annuler » ferme sans rien supprimer', () => {
    const valider = vi.fn()
    ouvrir(suppression({ valider }))
    fireEvent.click(bouton('Annuler'))
    expect(fenetre()).toBeNull()
    expect(valider).not.toHaveBeenCalled()
  })
})
