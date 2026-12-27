/**
 * Écran Parrainage du design final (components/dashboard/final/parrainage), dans les deux langues : ce qu'il montre des chiffres
 * et de la liste du serveur, ce qu'il dit quand ils manquent, et ce que font ses boutons. Réseau simulé, noms fictifs.
 */
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import type { EntreeEcran } from '@/components/dashboard/final/commun/EcranFinal'
import { inviteesDe, PLAFOND } from '@/components/dashboard/final/parrainage/lignes'
import ParrainageFinal from '@/components/dashboard/final/parrainage/ParrainageFinal'
import { LanguageProvider } from '@/lib/i18n/context'
import { bulles, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Langue = 'fr' | 'pt'
type Reponse = () => Response | Promise<Response>
const LIEN = 'https://vitfix.io/rejoindre?ref=CODE-TEST'
const donner = (corps: unknown): Reponse => () => Response.json(corps)
const refuser = (status: number): Reponse => () => Response.json({ error: 'refus' }, { status })
const coupure: Reponse = () => { throw new TypeError('réseau coupé') }

const chiffres = ({ stats, ...plus }: { stats?: object; [champ: string]: unknown } = {}) => ({
  referral_code: 'CODE-TEST', referral_link: LIEN, credit_mois_gratuits: 2, total_parrainages_reussis: 9,
  // `total` ne compte pas les parrainages bloqués : l'écran ne doit pas s'en servir.
  stats: { total: 88, inscrits: 1, enVerification: 1, valides: 2, ...stats }, ...plus,
})
const STATUTS = {
  yellow: { label: "En attente d'abonnement", color: 'yellow' }, blue: { label: 'En cours de vérification', color: 'blue', detail: 'Récompense confirmée dans 3j' },
  green: { label: 'Validé ✅', color: 'green' }, gray: { label: 'Inactif', color: 'gray' },
}
const ligne = (n: number, couleur: keyof typeof STATUTS, plus: object = {}) => ({
  id: `r${n}`, filleul_name: `Alfa ${n}`, date_inscription: `2032-03-${String(n).padStart(2, '0')}T10:00:00Z`, date_recompense: null, statut: STATUTS[couleur], mois_offerts: 1, ...plus,
})
/** Une entreprise de chaque état, la dernière inscrite d'abord, comme le serveur les rend. */
const LISTE = [ligne(9, 'yellow'), ligne(7, 'blue'), ligne(5, 'green'), ligne(3, 'green'), ligne(1, 'gray')]

let reponses: { stats: Reponse; history: Reponse; code: Reponse }
let appels: string[]
const ouvertures = vi.fn()
const writeText = vi.fn(async (_texte: string) => {})

beforeEach(() => {
  appels = []
  reponses = { stats: donner(chiffres()), history: donner({ history: LISTE }), code: donner({}) }
  writeText.mockResolvedValue(undefined)
  vi.stubGlobal('fetch', vi.fn(async (adresse: string, options?: RequestInit) => {
    const nom = adresse.replace('/api/referral/', '') as 'stats' | 'history' | 'generate-code'
    appels.push(`${options?.method ?? 'GET'} ${nom}`)
    return reponses[nom === 'generate-code' ? 'code' : nom]()
  }))
  vi.stubGlobal('open', ouvertures)
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

const aller = vi.fn()
const entree = { artisan: { id: 'fiche-1' }, droits: toutOuvrir, rubrique: 'Rubrique', aller } as unknown as EntreeEcran
const montrer = async (langue: Langue = 'fr') => {
  let vue!: ReturnType<typeof render>
  await act(async () => { vue = render(<LanguageProvider initialLocale={langue}><ParrainageFinal {...entree} /></LanguageProvider>) })
  return vue.container
}
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const cliquer = (element: HTMLElement) => act(async () => { fireEvent.click(element) })

describe('Parrainage du design final : ce qu’il montre', () => {
  it.each([
    ['fr', "Parrainage d'entreprises", 'Programme B2B', 'Votre lien de parrainage', "Code de l'entreprise : CODE-TEST", 'Comment ça marche ?'],
    ['pt', 'Referenciação de empresas', 'Programa B2B', 'O seu link de referenciação', 'Código da empresa: CODE-TEST', 'Como funciona?'],
  ] as const)('%s : titre, lien, code et étapes', async (langue, titre, sousTitre, etiquette, code, etapes) => {
    const container = await montrer(langue)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(titre)
    expect(container.querySelector('.page-head .sub')).toHaveTextContent(sousTitre)
    expect(container.querySelector('.crumb')).toHaveTextContent('Rubrique')
    const [lien, marche] = screen.getAllByRole('heading', { level: 2 })
    expect(lien).toHaveTextContent(etiquette)
    expect(screen.getByRole('textbox')).toHaveValue(LIEN)
    expect(propre(container.querySelector('.rp-link small')?.textContent)).toBe(code)
    expect(marche).toHaveTextContent(etapes)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('les étapes ne promettent que ce que dit le logiciel', async () => {
    const etapes = (container: HTMLElement) => [...container.querySelectorAll('.rp-st small')].map((e) => e.textContent)
    expect(etapes(await montrer())).toEqual([
      "Envoyez-le à d'autres entreprises du BTP par WhatsApp, SMS ou e-mail.", "L'entreprise s'inscrit et s'abonne à Vitfix Pro.",
      "L'entreprise aussi, après le 1er mois payé (confirmé après 7 jours).",
    ])
    cleanup()
    expect(etapes(await montrer('pt'))).toEqual([
      'Envie-o a outras empresas de construção por WhatsApp, SMS ou e-mail.', 'A empresa regista-se e subscreve o Vitfix Pro.',
      'A empresa também, após a 1.ª mensalidade paga (confirmado após 7 dias).',
    ])
  })

  it.each([
    ['fr', ['Entreprises parrainées 5 inscrites avec votre lien', 'Bonus cumulé 2 mois en crédits', 'Validés 2 abonnés confirmés', 'En vérification 1 en attente']],
    ['pt', ['Empresas referenciadas 5 inscritas com o seu link', 'Bónus acumulado 2 meses em créditos', 'Validados 2 subscritores confirmados', 'Em verificação 1 pendente']],
  ] as const)('%s : les entreprises se comptent dans la liste, inactives comprises ; le reste vient du serveur', async (langue, attendus) => {
    expect(indicateurs(await montrer(langue))).toEqual(attendus)
  })

  it.each([
    ['fr', ['inscrite avec votre lien', 'abonné confirmé', 'en attente'], ['inscrite avec votre lien', 'abonné confirmé', 'en attente']],
    ['pt', ['inscrita com o seu link', 'subscritor confirmado', 'pendente'], ['inscritas com o seu link', 'subscritores confirmados', 'pendentes']],
  ] as const)('%s : accords pour un et pour zéro', async (langue, un, zero) => {
    const legendes = (container: HTMLElement) => [0, 2, 3].map((i) => container.querySelectorAll('.kpi .cap')[i].textContent)
    Object.assign(reponses, { stats: donner(chiffres({ credit_mois_gratuits: 1, stats: { valides: 1, enVerification: 1 } })), history: donner({ history: [ligne(5, 'green')] }) })
    const container = await montrer(langue)
    expect(legendes(container)).toEqual(un)
    if (langue === 'pt') expect(container.querySelectorAll('.kpi .cap')[1]).toHaveTextContent('mês em créditos')
    cleanup()
    Object.assign(reponses, { stats: donner(chiffres({ credit_mois_gratuits: 0, stats: { valides: 0, enVerification: 0 } })), history: donner({ history: [] }) })
    expect(legendes(await montrer(langue))).toEqual(zero)
  })

  it('pastilles : une par entreprise, la plus ancienne d’abord, et les sept jours de la vérification', async () => {
    poserLesMiniGraphiques()
    const [parrainees, bonus, valides, verification] = (await montrer()).querySelectorAll('.kpi')
    expect(bulles(parrainees)).toEqual([
      ['c-n', 'Alfa 1· Inactive'], ['c-g', 'Alfa 3· Validée'], ['c-g', 'Alfa 5· Validée'], ['c-b', 'Alfa 7· En vérification'], ['c-a', "Alfa 9· En attente d'abonnement"],
    ].map(([couleur, texte]) => [couleur, texte.replace('·', ' ·')]))
    expect(bulles(bonus)).toEqual([['c-g', 'Alfa 3 · +1 mois'], ['c-g', 'Alfa 5 · +1 mois']])
    expect(bulles(valides).map(([couleur]) => couleur)).toEqual(['c-n', 'c-g', 'c-g', 'c-n', 'c-n'])
    const jours = bulles(verification)
    expect(jours.map(([couleur]) => couleur)).toEqual(['c-b', 'c-b', 'c-b', 'c-b', undefined, undefined, undefined])
    expect(jours[0][1]).toBe('Alfa 7 · 3 jours restants')
    expect(verification.querySelector('.kx')).toHaveTextContent(/^1234567/)
  })

  const enCours = (n: number, detail?: string) => ligne(n, 'blue', { statut: { color: 'blue', detail } })
  it.each([
    ['la dernière inscrite', [enCours(8, 'dans 1j'), enCours(7, 'dans 6j'), enCours(6)], 'Alfa 8'], ['la première inscrite', [enCours(8, 'dans 6j'), enCours(7, 'dans 1j'), enCours(6)], 'Alfa 7'],
  ] as const)('trois vérifications : les cases sont celles de l’entreprise la plus près de la fin (%s)', async (_, history, nom) => {
    poserLesMiniGraphiques()
    Object.assign(reponses, { stats: donner(chiffres({ stats: { enVerification: 3 } })), history: donner({ history }) })
    const jours = bulles((await montrer('pt')).querySelectorAll('.kpi')[3])
    expect(jours[0]).toEqual(['c-b', `${nom} · falta 1 dia`])
    expect(jours.filter(([couleur]) => couleur)).toHaveLength(6)
  })

  it('des vérifications sans délai connu : le nombre seul, sans cases', async () => {
    Object.assign(reponses, { stats: donner(chiffres()), history: donner({ history: [enCours(8)] }) })
    const carte = (await montrer()).querySelectorAll('.kpi')[3]
    expect(carte.querySelector('.kpi-v')).toHaveTextContent('1')
    expect(carte.querySelector('.kx')).toBeNull()
  })

  it.each([['fr', 'En vérification', 'délai terminé'], ['pt', 'Em verificação', 'prazo terminado']] as const)('%s : au bout des sept jours, pas de « 0 jour restant »', async (langue, statut, phrase) => {
    poserLesMiniGraphiques()
    reponses.history = donner({ history: [enCours(8, 'Récompense confirmée dans 0j')] })
    const jours = bulles((await montrer(langue)).querySelectorAll('.kpi')[3])
    expect(lignesDuTableau()[0][2]).toBe(`${statut}${phrase}`)
    expect(jours.map(([couleur]) => couleur)).toEqual(Array.from({ length: 7 }, () => 'c-b'))
    expect(jours[0][1]).toBe(`Alfa 8 · ${phrase}`)
  })

  it('une entreprise qui a rapporté deux mois compte pour deux', async () => {
    poserLesMiniGraphiques()
    Object.assign(reponses, { stats: donner(chiffres({ credit_mois_gratuits: 2, stats: { valides: 1 } })), history: donner({ history: [ligne(5, 'green', { mois_offerts: 2 })] }) })
    expect(bulles((await montrer('pt')).querySelectorAll('.kpi')[1])).toEqual([['c-g', 'Alfa 5 · +2 meses']])
  })

  it('un compteur que la liste ne confirme pas reste seul, sans pastilles qui le contredisent', async () => {
    reponses.stats = donner(chiffres({ credit_mois_gratuits: 3, stats: { valides: 1, enVerification: 4 } }))
    const cartes = [...(await montrer()).querySelectorAll('.kpi')]
    expect(cartes.map((carte) => carte.querySelector('.kx') !== null)).toEqual([true, false, false, false])
    expect(cartes.map((carte) => carte.querySelector('.kpi-v')?.textContent)).toEqual(['5', '3', '1', '4'])
  })

  it.each([
    ['fr', [['A9Alfa 9', '09/03/2032', "En attente d'abonnement", '—'], ['A7Alfa 7', '07/03/2032', 'En vérification3 jours restants', '—'],
      ['A5Alfa 5', '05/03/2032', 'Validée', '+1 mois'], ['A3Alfa 3', '03/03/2032', 'Validée', '+2 mois'], ['A1Alfa 1', '01/03/2032', 'Inactive', '—']]],
    ['pt', [['A9Alfa 9', '09/03/2032', 'A aguardar subscrição', '—'], ['A7Alfa 7', '07/03/2032', 'Em verificação3 dias restantes', '—'],
      ['A5Alfa 5', '05/03/2032', 'Validada', '+1 mês'], ['A3Alfa 3', '03/03/2032', 'Validada', '+2 meses'], ['A1Alfa 1', '01/03/2032', 'Inativa', '—']]],
  ] as const)('%s : une ligne par entreprise, chaque statut dans la langue de l’écran', async (langue, lignes) => {
    reponses.history = donner({ history: LISTE.map((recue) => (recue.id === 'r3' ? { ...recue, mois_offerts: 2 } : recue)) })
    const container = await montrer(langue)
    expect(lignesDuTableau()).toEqual(lignes)
    expect([...container.querySelectorAll('tbody .st')].map((e) => e.className)).toEqual(['st warn', 'st info', 'st ok', 'st ok', 'st mute'])
  })

  it('en portugais, aucun mot français du serveur ne passe', async () => {
    reponses.history = donner({ history: [...LISTE, ligne(2, 'green', { filleul_name: 'Artisan' })] })
    const dit = paroles(await montrer('pt')).join(' | ')
    expect(dit).not.toMatch(/Artisan|Valid[ée]|attente|vérification|Récompense|Inactif|jours|mois/)
    expect(dit).toContain('Empresa')
  })

  it.each([['fr', "Vous n'avez encore parrainé aucune entreprise"], ['pt', 'Ainda não referenciou nenhuma empresa']] as const)('%s : personne encore', async (langue, phrase) => {
    reponses.history = donner({ history: [] })
    const container = await montrer(langue)
    expect(within(screen.getByRole('table')).getByText(phrase)).toBeVisible()
    expect(container.querySelector('.kpi-v')).toHaveTextContent(/^0$/)
  })
})

describe('Parrainage du design final : données abîmées, coupées ou absentes', () => {
  it('une ligne abîmée ne casse ni l’écran ni les autres', async () => {
    reponses.history = donner({ history: [
      null, 'texte', { id: 'a', filleul_name: 12, date_inscription: 'demain', statut: null, mois_offerts: 'x' },
      { id: 'b', filleul_name: ' Beta ', date_inscription: null, statut: { color: 'blue', detail: null } },
      { filleul_name: 'Artisan', statut: { color: 'green' }, mois_offerts: null }, { statut: { color: 'violet' } }, ligne(5, 'green'),
    ] })
    await montrer()
    expect(lignesDuTableau()).toEqual([
      ['EEntreprise', '—', 'Inactive', '—'], ['BBeta', '—', 'En vérification', '—'], ['EEntreprise', '—', 'Validée', '—'],
      ['EEntreprise', '—', 'Inactive', '—'], ['A5Alfa 5', '05/03/2032', 'Validée', '+1 mois'],
    ])
  })

  it('deux lignes sans identifiant gardent chacune leur place', () => {
    expect(inviteesDe([{ filleul_name: 'Alfa' }, { filleul_name: 'Beta' }], false).map(({ cle }) => cle)).toEqual(['ligne-0', 'ligne-1'])
  })

  it.each([null, 'texte', { a: 1 }])('une liste qui n’en est pas une : %j', (recue) => { expect(inviteesDe(recue, false)).toEqual([]) })

  it('des chiffres abîmés donnent un tiret, jamais un zéro', async () => {
    reponses.stats = donner({ referral_code: 'CODE-TEST', referral_link: LIEN, credit_mois_gratuits: '3' })
    expect(indicateurs(await montrer()).slice(1)).toEqual(['Bonus cumulé — Non chargé', 'Validés — Non chargé', 'En vérification — Non chargé'])
  })

  const longue = (n: number) => Array.from({ length: n }, (_, i) => ligne(9, 'gray', { id: `l${i}` }))
  it('liste coupée par le serveur : son nombre n’est plus un total', async () => {
    reponses.history = donner({ history: longue(PLAFOND) })
    const container = await montrer()
    expect(indicateurs(container)[0]).toBe('Entreprises parrainées — Liste incomplète')
    expect(container.querySelector('.tcard > .cap')).toHaveTextContent('Liste incomplète : seulement les 50 entreprises les plus récentes.')
    cleanup()
    reponses.history = donner({ history: longue(PLAFOND - 1) })
    const entiere = await montrer('pt')
    expect(indicateurs(entiere)[0]).toBe('Empresas referenciadas 49 inscritas com o seu link')
    expect(entiere.querySelector('.tcard > .cap')).toBeNull()
  })

  it('le plafond est bien celui de la route', () => {
    expect(readFileSync('app/api/referral/history/route.ts', 'utf8')).toContain(`.limit(${PLAFOND})`)
  })

  it.each([['fr', 'Le lien appartient au compte de la société'], ['pt', 'O link pertence à conta da empresa']] as const)('%s : compte invité, une phrase et aucun chiffre', async (langue, phrase) => {
    Object.assign(reponses, { stats: refuser(404), history: refuser(404) })
    const container = await montrer(langue)
    expect(screen.getByText(phrase)).toBeVisible()
    expect(container.querySelector('.kpi, table, .rp-link, .rp-como, button')).toBeNull()
    expect(paroles(container)).toHaveLength(5)
    expect(appels).toEqual(['GET stats', 'GET history'])
  })

  it('chiffres introuvables mais liste en panne : la base ne répond pas, le compte n’est pas « invité »', async () => {
    Object.assign(reponses, { stats: refuser(404), history: refuser(500) })
    const container = await montrer()
    expect(container).not.toHaveTextContent('appartient')
    expect(container.querySelector('.rp-link')).toHaveTextContent('Non chargé')
  })

  it.each([
    ['fr', 'Non chargé', 'Liste non chargée', 'Réessayer'], ['pt', 'Não carregado', 'Lista não carregada', 'Tentar novamente'],
  ] as const)('%s : en panne, rien n’est un zéro, et « %s » relit tout', async (langue, absent, liste, reessayer) => {
    Object.assign(reponses, { stats: refuser(500), history: coupure })
    const container = await montrer(langue)
    expect([...container.querySelectorAll('.kpi-v')].map((e) => e.textContent)).toEqual(['—', '—', '—', '—'])
    expect([...container.querySelectorAll('.kpi .cap')].map((e) => e.textContent)).toEqual([absent, absent, absent, absent])
    expect(container.querySelector('.rp-link .cap')).toHaveTextContent(absent)
    expect(screen.getByText(liste)).toBeVisible()
    expect(screen.queryByRole('table')).toBeNull()

    Object.assign(reponses, { stats: donner(chiffres()), history: donner({ history: LISTE }) })
    const premier = screen.getAllByRole('button', { name: reessayer })[0]
    premier.focus()
    await cliquer(premier)
    // Le bouton a disparu : le clavier reste dans l'écran.
    await vi.waitFor(() => expect(document.activeElement).toHaveClass('vfx-main'))
    expect(lignesDuTableau()).toHaveLength(5)
    expect(screen.getByRole('textbox')).toHaveValue(LIEN)
    expect(screen.queryByRole('button', { name: reessayer })).toBeNull()
  })

  it('une seule relecture à la fois, bouton utilisable après un second échec', async () => {
    reponses.history = refuser(500)
    await montrer()
    let repondre!: (reponse: Response) => void
    reponses.history = () => new Promise((suite) => { repondre = suite })
    appels = []
    await cliquer(bouton('Réessayer'))
    expect(bouton('Réessayer')).toHaveAttribute('aria-disabled', 'true')
    await cliquer(bouton('Réessayer'))
    expect(appels).toEqual(['GET stats', 'GET history'])
    await act(async () => { repondre(Response.json({}, { status: 500 })) })
    expect(bouton('Réessayer')).toHaveAttribute('aria-disabled', 'false')
  })

  it('la liste seule manque : les chiffres déjà lus restent, même si leur relecture échoue', async () => {
    reponses.history = refuser(500)
    const container = await montrer()
    const avant = ['Entreprises parrainées — Non chargé', 'Bonus cumulé 2 mois en crédits', 'Validés 2 abonnés confirmés', 'En vérification 1 en attente']
    expect(indicateurs(container)).toEqual(avant)
    Object.assign(reponses, { stats: refuser(500) })
    await cliquer(bouton('Réessayer'))
    expect(indicateurs(container)).toEqual(avant)
    expect(screen.getByRole('textbox')).toHaveValue(LIEN)
  })

  it('un lien déjà lu reste, même si la relecture ne trouve plus la fiche', async () => {
    reponses.history = refuser(500)
    const container = await montrer()
    Object.assign(reponses, { stats: refuser(404), history: refuser(404) })
    await cliquer(bouton('Réessayer'))
    expect(screen.getByRole('textbox')).toHaveValue(LIEN)
    expect(container).not.toHaveTextContent('appartient')
  })

  it('les chiffres seuls manquent : la liste déjà lue reste, même si sa relecture échoue', async () => {
    reponses.stats = refuser(500)
    const container = await montrer('pt')
    expect(indicateurs(container)[1]).toBe('Bónus acumulado — Não carregado')
    Object.assign(reponses, { stats: donner(chiffres()), history: refuser(500) })
    await cliquer(bouton('Tentar novamente'))
    expect(indicateurs(container)[0]).toBe('Empresas referenciadas 5 inscritas com o seu link')
    expect(lignesDuTableau()).toHaveLength(5)
    expect(screen.getByRole('textbox')).toHaveValue(LIEN)
  })

  it('pendant la lecture : l’attente, sans lien ni chiffre', async () => {
    reponses.history = () => new Promise(() => {})
    const container = await montrer('pt')
    expect(screen.getByRole('status')).toHaveTextContent('A carregar…')
    expect(container.querySelector('.kpi, .rp-link, table')).toBeNull()
  })

  it.each([['fr', "Le lien n'a pas pu être créé.", 'Réessayer'], ['pt', 'Não foi possível criar o link.', 'Tentar novamente']] as const)(
    '%s : création du lien refusée, l’écran le dit et la redemande', async (langue, phrase, reessayer) => {
      Object.assign(reponses, { stats: donner(chiffres({ referral_code: null, referral_link: null })), code: refuser(500) })
      const container = await montrer(langue)
      expect(container.querySelector('.rp-link')).toHaveTextContent(phrase)
      expect(container.querySelector('.kpi-v')).toHaveTextContent('5')
      appels = []
      let cree = false
      reponses.stats = () => Response.json(cree ? chiffres() : chiffres({ referral_code: null, referral_link: null }))
      reponses.code = () => { cree = true; return Response.json({}) }
      await cliquer(bouton(reessayer))
      expect(appels).toEqual(['GET stats', 'GET history', 'POST generate-code', 'GET stats'])
      expect(screen.getByRole('textbox')).toHaveValue(LIEN)
    })
})

describe('Parrainage du design final : ses boutons', () => {
  it.each([['fr', 'Copier', 'Copié !'], ['pt', 'Copiar', 'Copiado!']] as const)('%s : « %s » ne devient « %s » qu’une fois le lien copié', async (langue, copier, copie) => {
    await montrer(langue)
    vi.useFakeTimers()
    let finir!: () => void
    writeText.mockReturnValue(new Promise<void>((suite) => { finir = suite }))
    await cliquer(bouton(copier))
    expect(writeText).toHaveBeenCalledExactlyOnceWith(LIEN)
    expect(bouton(copier)).toBeVisible()
    await act(async () => { finir() })
    expect(bouton(copie)).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(copie)
    act(() => { vi.advanceTimersByTime(2000) })
    expect(bouton(copier)).toBeVisible()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['fr', 'Copier', 'Impossible de copier : le lien est sélectionné, copiez-le.'], ['pt', 'Copiar', 'Não foi possível copiar: o link está selecionado, copie-o.'],
  ] as const)('%s : copie refusée, le lien est sélectionné et un message le dit', async (langue, copier, message) => {
    writeText.mockRejectedValue(new Error('refusé'))
    await montrer(langue)
    await cliquer(bouton(copier))
    const champ = screen.getByRole<HTMLInputElement>('textbox')
    expect(champ).toHaveFocus()
    expect([champ.selectionStart, champ.selectionEnd]).toEqual([0, LIEN.length])
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(message)
    expect(bouton(copier)).toBeVisible()
  })

  it('navigateur sans presse-papiers : même réponse', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: undefined }))
    await montrer()
    await cliquer(bouton('Copier'))
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['fr', 'après le 1er mois payé', 'Ouverture de WhatsApp avec le message pré-rempli', "Message préparé : il s'ouvre dans l'application SMS de cet appareil, s'il y en a une."],
    ['pt', 'após a 1.ª mensalidade', 'A abrir o WhatsApp com a mensagem preenchida', 'Mensagem preparada: abre na aplicação de SMS deste dispositivo, se houver uma.'],
  ] as const)('%s : WhatsApp et SMS partent avec le message du logiciel et le lien', async (langue, promesse, annonce, preparee) => {
    await montrer(langue)
    const whatsapp = screen.getByRole('link', { name: 'WhatsApp' })
    // Le navigateur n'ouvre pas l'adresse une seconde fois.
    await act(async () => { expect(fireEvent.click(whatsapp)).toBe(false) })
    const attendu = whatsapp.getAttribute('href')
    expect(attendu).toMatch(/^https:\/\/wa\.me\/\?text=/)
    expect(ouvertures).toHaveBeenCalledExactlyOnceWith(new URL(attendu!).toString(), '_blank', 'noopener,noreferrer')
    expect(toast.success).toHaveBeenCalledExactlyOnceWith(annonce)

    const sms = screen.getByRole('link', { name: 'SMS' })
    sms.addEventListener('click', (e) => { e.preventDefault() })
    await cliquer(sms)
    expect(sms.getAttribute('href')).toMatch(/^sms:\?&body=/)
    expect(toast.info).toHaveBeenCalledExactlyOnceWith(preparee)
    // Le SMS a son propre texte, plus court.
    expect(sms.getAttribute('href')).not.toContain(whatsapp.getAttribute('href')!.split('text=')[1])
    for (const lien of [whatsapp, sms]) {
      const message = decodeURIComponent(lien.getAttribute('href')!)
      expect(message.toLowerCase()).toContain(promesse)
      expect(message).toContain(LIEN)
    }
  })
})
