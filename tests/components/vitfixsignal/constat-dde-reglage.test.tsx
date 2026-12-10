// tests/components/vitfixsignal/constat-dde-reglage.test.tsx
//
// Fenêtre « Constat dégât des eaux » d'un cabinet (super admin ; décision du 07/12/2026) : proposition inactive par
// défaut ; activer exige l'adresse du cabinet et la case de son accord écrit, contrôlées avant tout appel ; l'accord pour
// le logo est un réglage à part. Plan Signal'Eau du 09/12/2026, tâche 8 : couleurs de l'outil (nuancier et saisie
// hexadécimale, contraste contrôlé avant tout appel, aperçu avec la couleur normalisée seulement) et case du lien
// d'invitation de l'autre partie, envoyées avec le reste de l'état. Cabinets et adresses fictifs.

import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { remplir } from '@/lib/coproprietaire/textes'
import { TEXTES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'
import { messageErreurTableauQr } from '@/lib/vitfixsignal/affichage'
import type { CabinetQr } from '@/lib/vitfixsignal/types'
import type { ReglageConstatDdeQr } from '@/lib/vitfixsignal/constat-dde/reglage'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const { default: ReglageConstatDdeCabinetQr } = await import('@/components/vitfixsignal/constat-dde/ReglageConstatDdeCabinetQr')
const { default: CabinetsQr } = await import('@/components/vitfixsignal/CabinetsQr')

const t = TEXTES_CONSTAT_DDE.reglage
const K1 = 'ca000000-0000-4000-8000-000000000001'
const URL_REGLAGE = `/api/vitfixsignal/cabinets/${K1}/constat-dde`
const ADRESSE = '1 place Fictive, 75000 Paris'
const cabinet: CabinetQr = { id: K1, nom: 'Cabinet Exemple', identifiant: 'cabinet-exemple', langue: 'fr', domaines: ['exemple.test'], identifiantFige: true, nbCoproprietes: 1, nbGestionnaires: 2 }
/** Couleurs et lien d'invitation (plan Signal'Eau du 09/12/2026, tâche 3) : non réglés ici. */
const SANS_HABILLAGE = { couleurPrincipale: null, couleurAccent: null, lien: false, lienLe: null }
const INACTIF = { active: false, activeLe: null, logo: false, logoLe: null, adresse: '', ...SANS_HABILLAGE }
const ACTIF = { active: true, activeLe: '2026-12-07T10:00:00+00:00', logo: false, logoLe: null, adresse: ADRESSE, ...SANS_HABILLAGE }
const DATE_LIEN = '2026-12-09T10:00:00+00:00'
/** Couleurs et lien tels que la fenêtre les envoie quand rien n'est réglé : défaut de l'outil, lien éteint. */
const ENVOI_SANS_HABILLAGE = { couleurPrincipale: null, couleurAccent: null, lien: false }
const HABILLE = { ...INACTIF, couleurPrincipale: '#1565c0', couleurAccent: '#e65100', lien: true, lienLe: DATE_LIEN }

type Appel = { url: string; methode: string; corps: unknown }
let appels: Appel[] = []
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })
function simulerFetch(routeur: (appel: Appel) => Response) {
  appels = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const appel = { url, methode: init?.method ?? 'GET', corps: init?.body ? JSON.parse(String(init.body)) : null }
    appels.push(appel)
    return routeur(appel)
  }))
}
const ecritures = () => appels.filter((a) => a.methode === 'PUT')
const onFermer = vi.fn()
const rendre = () => render(<ReglageConstatDdeCabinetQr cabinet={cabinet} onFermer={onFermer} />)
const champAdresse = () => screen.getByLabelText(t.adresse)
const caseAccord = () => screen.getByLabelText(t.accordProposition)
const caseLogo = () => screen.getByLabelText(t.accordLogo)
const champPrincipale = () => screen.getByLabelText(t.couleurPrincipale)
const champAccent = () => screen.getByLabelText(t.couleurAccent)
const nuancierPrincipale = () => screen.getByLabelText(t.nuancierPrincipale)
const nuancierAccent = () => screen.getByLabelText(t.nuancierAccent)
const caseLien = () => screen.getByLabelText(t.lien)
const boutonApercu = () => {
  const bouton = screen.getByText(t.apercuBouton).closest('button')
  if (!bouton) throw new Error('bouton de l’aperçu absent')
  return bouton
}
const titreApercu = () => screen.getByText(t.apercuTitre)
/** Aucune couleur en ligne (React peut laisser un attribut style vide). */
const sansCouleur = (e: HTMLElement) => e.style.color === '' && e.style.backgroundColor === '' && e.style.length === 0
const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: t.enregistrer }))

beforeEach(() => {
  vi.clearAllMocks()
  simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ reglage: ACTIF, modifie: true })))
})
afterEach(() => vi.unstubAllGlobals())

describe('réglage du constat dégât des eaux d’un cabinet', () => {
  it('inactif par défaut : rien de coché, rien d’écrit à l’ouverture', async () => {
    rendre()
    expect(screen.getByRole('status')).toHaveTextContent(t.chargement)
    expect(await screen.findByText(t.inactive)).toBeInTheDocument()
    expect(screen.getByText(t.logoSansAccord)).toBeInTheDocument()
    expect(champAdresse()).toHaveValue('')
    expect(caseAccord()).not.toBeChecked()
    expect(caseLogo()).not.toBeChecked()
    expect(champPrincipale()).toHaveValue('')
    expect(champAccent()).toHaveValue('')
    expect(caseLien()).not.toBeChecked()
    expect(appels).toEqual([{ url: URL_REGLAGE, methode: 'GET', corps: null }])
  })

  it('activer sans adresse, puis sans la case de l’accord écrit : refusé à l’écran, aucun appel', async () => {
    rendre()
    await screen.findByText(t.inactive)
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.adresseRequise)).toBeInTheDocument()
    await waitFor(() => expect(champAdresse()).toHaveFocus())
    fireEvent.change(champAdresse(), { target: { value: 'Paris' } })
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.adresseInvalide)).toBeInTheDocument()
    // Séparateur de ligne Unicode (collé depuis un document) : refusé comme un saut de ligne, la base le refuserait.
    fireEvent.change(champAdresse(), { target: { value: '1 place Fictive\u2028 75000 Paris' } })
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.adresseInvalide)).toBeInTheDocument()
    fireEvent.change(champAdresse(), { target: { value: ADRESSE } })
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.accordRequis)).toBeInTheDocument()
    expect(ecritures()).toEqual([])
  })

  it('activer : adresse et accord écrit ; l’état complet part, la fenêtre montre ce que le serveur rend', async () => {
    rendre()
    await screen.findByText(t.inactive)
    fireEvent.change(champAdresse(), { target: { value: `  ${ADRESSE} ` } })
    fireEvent.click(caseAccord())
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.activee)).toBeInTheDocument()
    expect(ecritures()).toEqual([{ url: URL_REGLAGE, methode: 'PUT', corps: { active: true, logo: false, adresse: ADRESSE, accordEcrit: true, ...ENVOI_SANS_HABILLAGE } }])
    expect(screen.getByText('Proposition activée le 7 décembre 2026')).toBeInTheDocument()
    expect(caseAccord()).toBeChecked()
    expect(caseAccord()).toBeDisabled()
    expect(screen.getByRole('button', { name: t.suspendre })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.activer })).not.toBeInTheDocument()
  })

  it('accord du logo : enregistré à part, sans activer', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ reglage: { ...INACTIF, logo: true, logoLe: '2026-12-07T10:00:00+00:00' }, modifie: true })))
    rendre()
    await screen.findByText(t.inactive)
    fireEvent.click(caseLogo())
    fireEvent.click(screen.getByRole('button', { name: t.enregistrer }))
    expect(await screen.findByText(t.enregistre)).toBeInTheDocument()
    expect(ecritures()).toEqual([{ url: URL_REGLAGE, methode: 'PUT', corps: { active: false, logo: true, adresse: '', accordEcrit: false, ...ENVOI_SANS_HABILLAGE } }])
    expect(screen.getByText('Logo sur la page du constat : accord enregistré le 7 décembre 2026')).toBeInTheDocument()
    expect(screen.getByText(t.inactive)).toBeInTheDocument()
  })

  it('désactiver un cabinet actif ; enregistrer sans changement : aucun appel', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: ACTIF, langue: 'fr' }) : json({ reglage: { ...INACTIF, adresse: ADRESSE }, modifie: true })))
    rendre()
    await screen.findByText('Proposition activée le 7 décembre 2026')
    fireEvent.click(screen.getByRole('button', { name: t.enregistrer }))
    expect(await screen.findByText(t.rien)).toBeInTheDocument()
    expect(ecritures()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: t.suspendre }))
    expect(await screen.findByText(t.suspendue)).toBeInTheDocument()
    expect(ecritures()).toEqual([{ url: URL_REGLAGE, methode: 'PUT', corps: { active: false, logo: false, adresse: ADRESSE, accordEcrit: false, ...ENVOI_SANS_HABILLAGE } }])
    expect(screen.getByText(t.inactive)).toBeInTheDocument()
  })

  it('cabinet en portugais : la fenêtre prévient que la proposition ne s’affichera pas', async () => {
    simulerFetch(() => json({ reglage: INACTIF, langue: 'pt' }))
    rendre()
    expect(await screen.findByText(t.languePt)).toBeInTheDocument()
  })

  it('migration absente (503 base_absente) : réglage annoncé indisponible, seul « Fermer » reste', async () => {
    simulerFetch(() => json({ error: 'base_absente' }, 503))
    rendre()
    expect(await screen.findByText(t.indisponible)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.activer })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t.fermer }))
    expect(onFermer).toHaveBeenCalledTimes(1)
  })

  it('écriture refusée (403) : message à l’écran, la saisie est gardée', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ error: 'interdit' }, 403)))
    rendre()
    await screen.findByText(t.inactive)
    fireEvent.change(champAdresse(), { target: { value: ADRESSE } })
    fireEvent.click(caseAccord())
    fireEvent.click(screen.getByRole('button', { name: t.activer }))
    expect(await screen.findByText(t.refuse)).toBeInTheDocument()
    expect(champAdresse()).toHaveValue(ADRESSE)
    expect(screen.getByText(t.inactive)).toBeInTheDocument()
  })
})

describe('couleurs de l’outil et lien d’invitation (plan du 09/12/2026, tâche 8)', () => {
  const pret = async () => { await screen.findByText(t.inactive) }

  it('réglage lu : couleurs dans les champs et l’aperçu, lien coché ; la phrase du lien décrit la case', async () => {
    simulerFetch(() => json({ reglage: HABILLE, langue: 'fr' }))
    rendre()
    await pret()
    expect(champPrincipale()).toHaveValue('#1565c0')
    expect(nuancierPrincipale()).toHaveValue('#1565c0')
    expect(champAccent()).toHaveValue('#e65100')
    expect(nuancierAccent()).toHaveValue('#e65100')
    expect(caseLien()).toBeChecked()
    expect(screen.getByText(t.lienAide)).toBeInTheDocument()
    expect(caseLien()).toHaveAccessibleDescription(t.lienAide)
    expect(boutonApercu()).toHaveStyle({ backgroundColor: '#1565c0', color: '#ffffff' })
    expect(titreApercu()).toHaveStyle({ color: '#e65100' })
    // Styles en ligne limités à color et background-color.
    expect(Array.from(boutonApercu().style).sort((a, b) => a.localeCompare(b))).toEqual(['background-color', 'color'])
    expect(Array.from(titreApercu().style)).toEqual(['color'])
  })

  it('libellés et phrase repris du plan ; phrase du lien sans « syndic » (relecture juridique du 07/12/2026)', () => {
    expect(t.lien).toBe('Lien pour faire remplir l’autre partie')
    // Relecture juridique de la tâche 16 (I7) : ce texte sert de base à l'inscription au registre ; il dit tout ce qui
    // est gardé (les réponses du résident aussi) et quand c'est effacé (téléchargement du constat signé, annulation,
    // sinon purge qui suit l'expiration).
    expect(t.lienAide).toBe('Avec le lien, le service garde en ligne les réponses du résident que l’autre partie peut lire, puis les réponses et la signature de l’autre partie (un voisin, ou le cabinet lui-même pour les parties communes). Les réponses, la signature et le nom du résident sont effacés quand le résident télécharge le constat signé par l’autre partie ou annule le lien. La ligne du lien, avec ce qu’elle contient encore, est supprimée à l’expiration du lien (30 jours), lors de la purge quotidienne qui suit. Le lien demande l’adresse de contact et la politique de confidentialité du cabinet : la page du voisin invité les affiche. À inscrire au registre des traitements, avec le contrat de sous-traitance, avant de l’activer.')
    expect(t.couleursDefaut).toBe('Couleurs par défaut')
    // Avec le lien, les réponses de l'autre partie passent par le service du cabinet : l'introduction le dit.
    // Décision du 10/12/2026 : la demande de devis, elle, part à Vitfix ; l'introduction ne dit plus « ni à Vitfix ».
    expect(t.intro).toBe('Après un signalement de plomberie ou de dégât des eaux dans un logement, la page de confirmation peut proposer de préparer un constat amiable dégât des eaux. Sans le lien, rien n’est envoyé au cabinet. Seule une demande de devis, si le résident la fait, part à Vitfix. La proposition n’existe que sur les pages en français.')
    expect(t.intro).not.toMatch(/n’envoie rien|ni à Vitfix/)
  })

  it('cocher le lien puis enregistrer envoie lien: true', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ reglage: { ...INACTIF, lien: true, lienLe: DATE_LIEN }, modifie: true })))
    rendre()
    await pret()
    fireEvent.click(caseLien())
    enregistrer()
    expect(await screen.findByText(t.enregistre)).toBeInTheDocument()
    expect(ecritures()).toEqual([{
      url: URL_REGLAGE, methode: 'PUT', corps: { active: false, logo: false, adresse: '', accordEcrit: false, couleurPrincipale: null, couleurAccent: null, lien: true },
    }])
    expect(caseLien()).toBeChecked()
  })

  it('couleurs saisies en capitales ou en trois chiffres : aperçu, nuancier et envoi en « #rrggbb » minuscules', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ reglage: { ...INACTIF, couleurPrincipale: '#1565c0', couleurAccent: '#ee6600' }, modifie: true })))
    rendre()
    await pret()
    fireEvent.change(champPrincipale(), { target: { value: '#1565C0' } })
    fireEvent.change(champAccent(), { target: { value: ' #E60 ' } })
    expect(boutonApercu()).toHaveStyle({ backgroundColor: '#1565c0', color: '#ffffff' })
    expect(titreApercu()).toHaveStyle({ color: '#ee6600' })
    expect(nuancierPrincipale()).toHaveValue('#1565c0')
    expect(nuancierAccent()).toHaveValue('#ee6600')
    enregistrer()
    expect(await screen.findByText(t.enregistre)).toBeInTheDocument()
    expect(ecritures()[0].corps).toEqual({ active: false, logo: false, adresse: '', accordEcrit: false, couleurPrincipale: '#1565c0', couleurAccent: '#ee6600', lien: false })
    expect(champAccent()).toHaveValue('#ee6600')
  })

  it('nuancier : la couleur choisie remplit la saisie hexadécimale', async () => {
    rendre()
    await pret()
    fireEvent.change(nuancierPrincipale(), { target: { value: '#003366' } })
    expect(champPrincipale()).toHaveValue('#003366')
    fireEvent.change(nuancierAccent(), { target: { value: '#e65100' } })
    expect(champAccent()).toHaveValue('#e65100')
  })

  it('aperçu : jamais la saisie brute ; masqué aux lecteurs d’écran, son bouton hors du parcours clavier', async () => {
    rendre()
    await pret()
    fireEvent.change(champPrincipale(), { target: { value: '#1565c0' } })
    fireEvent.change(champAccent(), { target: { value: '#e65100' } })
    fireEvent.change(champPrincipale(), { target: { value: 'red;background:url(x)' } })
    fireEvent.change(champAccent(), { target: { value: 'red' } })
    expect(sansCouleur(boutonApercu())).toBe(true)
    expect(sansCouleur(titreApercu())).toBe(true)
    expect(boutonApercu().getAttribute('style') ?? '').not.toContain('url')
    expect(boutonApercu()).toHaveAttribute('tabindex', '-1')
    expect(boutonApercu().closest('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: t.apercuBouton })).not.toBeInTheDocument()
  })

  it('couleur principale trop claire : ratio et règle dans le message relié au champ, focus, aucun appel', async () => {
    rendre()
    await pret()
    fireEvent.change(champPrincipale(), { target: { value: '#1E88E5' } })
    enregistrer()
    const message = remplir(t.couleurPrincipaleIllisible, { ratio: '3,67' })
    expect(message).toContain('au moins 4,5 contre le blanc')
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(champPrincipale()).toHaveAttribute('aria-invalid', 'true')
    expect(champPrincipale()).toHaveAccessibleDescription(expect.stringContaining(message))
    expect(nuancierPrincipale()).toHaveAccessibleDescription(expect.stringContaining(message))
    await waitFor(() => expect(champPrincipale()).toHaveFocus())
    expect(ecritures()).toEqual([])
  })

  it('couleur d’accent trop claire : « au moins 3 », relié au champ de l’accent', async () => {
    rendre()
    await pret()
    fireEvent.change(champAccent(), { target: { value: '#ffff00' } })
    enregistrer()
    const message = remplir(t.couleurAccentIllisible, { ratio: '1,07' })
    expect(message).toContain('au moins 3')
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(champAccent()).toHaveAccessibleDescription(expect.stringContaining(message))
    expect(champPrincipale()).not.toHaveAttribute('aria-invalid')
    await waitFor(() => expect(champAccent()).toHaveFocus())
    expect(ecritures()).toEqual([])
  })

  it('couleur hors format : message de format relié au champ ; corriger efface le message', async () => {
    rendre()
    await pret()
    fireEvent.change(champPrincipale(), { target: { value: 'bleu' } })
    enregistrer()
    expect(await screen.findByText(t.couleurFormat)).toBeInTheDocument()
    expect(champPrincipale()).toHaveAccessibleDescription(expect.stringContaining(t.couleurFormat))
    fireEvent.change(champPrincipale(), { target: { value: '#1565c0' } })
    expect(screen.queryByText(t.couleurFormat)).not.toBeInTheDocument()
    expect(champPrincipale()).not.toHaveAttribute('aria-invalid')
    expect(ecritures()).toEqual([])
  })

  it('« Couleurs par défaut » vide les deux champs ; enregistrer envoie null pour les deux, le lien gardé', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: HABILLE, langue: 'fr' }) : json({ reglage: { ...HABILLE, couleurPrincipale: null, couleurAccent: null }, modifie: true })))
    rendre()
    await pret()
    fireEvent.click(screen.getByRole('button', { name: t.couleursDefaut }))
    expect(champPrincipale()).toHaveValue('')
    expect(champAccent()).toHaveValue('')
    expect(sansCouleur(boutonApercu())).toBe(true)
    expect(sansCouleur(titreApercu())).toBe(true)
    expect(ecritures()).toEqual([])
    enregistrer()
    expect(await screen.findByText(t.enregistre)).toBeInTheDocument()
    expect(ecritures()[0].corps).toMatchObject({ couleurPrincipale: null, couleurAccent: null, lien: true })
  })

  it('même couleur saisie autrement (capitales) : aucun changement, aucun appel', async () => {
    simulerFetch(() => json({ reglage: HABILLE, langue: 'fr' }))
    rendre()
    await pret()
    fireEvent.change(champPrincipale(), { target: { value: '#1565C0' } })
    enregistrer()
    expect(await screen.findByText(t.rien)).toBeInTheDocument()
    expect(ecritures()).toEqual([])
  })

  it('lien demandé sans contact ni politique du cabinet (409 cabinet_incomplet) : message dédié, qui dit où les renseigner', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ error: 'cabinet_incomplet', manque: ['contact', 'politique'] }, 409)))
    rendre()
    await pret()
    fireEvent.click(caseLien())
    enregistrer()
    expect(await screen.findByRole('alert')).toHaveTextContent(t.lienIncomplet)
    expect(t.lienIncomplet).toBe('Le lien ne peut pas être activé : le cabinet n’a pas d’adresse de contact ou de politique de confidentialité. Renseignez-les dans « Diffusion d’informations », puis réessayez.')
  })

  it('migration du 09/12 absente (409 migration_requise) : message dédié, saisie gardée', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ error: 'migration_requise' }, 409)))
    rendre()
    await pret()
    fireEvent.change(champPrincipale(), { target: { value: '#1565c0' } })
    enregistrer()
    expect(await screen.findByText(t.migrationRequise)).toBeInTheDocument()
    expect(champPrincipale()).toHaveValue('#1565c0')
  })

  it('écriture partielle (couleurs et lien écrits, réglage du 07/12 en échec) : réglage relu, lien actif montré, message gardé', async () => {
    let base: ReglageConstatDdeQr = INACTIF
    simulerFetch((a) => {
      if (a.methode === 'GET') return json({ reglage: base, langue: 'fr' })
      // La fonction du 09/12 a écrit le lien, puis celle du 07/12 a échoué : la route rend 500.
      base = { ...INACTIF, lien: true, lienLe: DATE_LIEN }
      return json({ error: 'serveur' }, 500)
    })
    rendre()
    await pret()
    fireEvent.click(caseLien())
    enregistrer()
    expect(await screen.findByText(messageErreurTableauQr('serveur'))).toBeInTheDocument()
    await waitFor(() => expect(appels.map((a) => a.methode)).toEqual(['GET', 'PUT', 'GET']))
    expect(caseLien()).toBeChecked()
    expect(screen.getByText(messageErreurTableauQr('serveur'))).toBeInTheDocument()
    // Le réglage relu fait foi : décocher le lien est bien un changement, envoyé.
    fireEvent.click(caseLien())
    enregistrer()
    await waitFor(() => expect(ecritures()).toHaveLength(2))
    expect(ecritures()[1].corps).toEqual({ active: false, logo: false, adresse: '', accordEcrit: false, ...ENVOI_SANS_HABILLAGE })
  })

  it('échec après une écriture partielle : un champ changé en base prend la valeur relue, les autres gardent la saisie', async () => {
    let base: ReglageConstatDdeQr = INACTIF
    simulerFetch((a) => {
      if (a.methode === 'GET') return json({ reglage: base, langue: 'fr' })
      base = { ...INACTIF, couleurPrincipale: '#1565c0', lien: true, lienLe: DATE_LIEN }
      return json({ error: 'a_reverifier' }, 409)
    })
    rendre()
    await pret()
    fireEvent.change(champAdresse(), { target: { value: ADRESSE } })
    fireEvent.change(champPrincipale(), { target: { value: '#1565C0' } })
    fireEvent.click(caseLien())
    enregistrer()
    await waitFor(() => expect(appels.map((a) => a.methode)).toEqual(['GET', 'PUT', 'GET']))
    await waitFor(() => expect(champPrincipale()).toHaveValue('#1565c0'))
    expect(champAdresse()).toHaveValue(ADRESSE)
    expect(caseLien()).toBeChecked()
    expect(screen.getByText(t.inactive)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('relecture après un échec impossible : saisie et message gardés', async () => {
    let lectures = 0
    simulerFetch((a) => {
      if (a.methode === 'GET') {
        lectures += 1
        return lectures === 1 ? json({ reglage: INACTIF, langue: 'fr' }) : json({ error: 'serveur' }, 500)
      }
      return json({ error: 'serveur' }, 500)
    })
    rendre()
    await pret()
    fireEvent.change(champAdresse(), { target: { value: ADRESSE } })
    fireEvent.click(caseLien())
    enregistrer()
    await waitFor(() => expect(appels.map((a) => a.methode)).toEqual(['GET', 'PUT', 'GET']))
    expect(await screen.findByText(messageErreurTableauQr('serveur'))).toBeInTheDocument()
    expect(champAdresse()).toHaveValue(ADRESSE)
    expect(caseLien()).toBeChecked()
  })

  it('couleur refusée par le serveur (400 couleur_illisible) : message à l’écran', async () => {
    simulerFetch((a) => (a.methode === 'GET' ? json({ reglage: INACTIF, langue: 'fr' }) : json({ error: 'couleur_illisible' }, 400)))
    rendre()
    await pret()
    fireEvent.change(champAccent(), { target: { value: '#1565c0' } })
    enregistrer()
    expect(await screen.findByText(t.couleurIllisible)).toBeInTheDocument()
  })
})

describe('vue Cabinets : entrée du réglage', () => {
  it('« Constat dégât des eaux » sur la carte du cabinet ouvre sa fenêtre', async () => {
    render(<CabinetsQr cabinets={[cabinet]} erreur={null} coproprietes={[]} onModifie={vi.fn()} onReessayer={vi.fn()} onJournal={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: t.bouton }))
    const fenetre = await screen.findByRole('dialog')
    expect(within(fenetre).getByText('Constat amiable dégât des eaux — Cabinet Exemple')).toBeInTheDocument()
    expect(await within(fenetre).findByText(t.inactive)).toBeInTheDocument()
    expect(appels).toEqual([{ url: URL_REGLAGE, methode: 'GET', corps: null }])
  })
})
