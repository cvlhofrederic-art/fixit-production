/**
 * Écran actuel du parrainage (components/dashboard/ParrainageSection), partagé par la société BTP, l'artisan, la conciergerie et
 * le gestionnaire : ce qu'il lit, ce qu'il montre et ce qu'il envoie. Écrits avant de sortir sa logique dans un hook, pour
 * garder son comportement, défauts compris. Le jeton des appels a ses essais (parrainage-scan-session).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const langue = vi.hoisted(() => ({ courante: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => langue.courante }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }))

import ParrainageSection from '@/components/dashboard/ParrainageSection'

type Role = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'
const LIEN = 'https://vitfix.io/rejoindre?ref=CODE-TEST'
const chiffres = (plus: object = {}) => ({
  referral_code: 'CODE-TEST', referral_link: LIEN, credit_mois_gratuits: 7, total_parrainages_reussis: 6,
  stats: { total: 9, inscrits: 2, enVerification: 3, valides: 4 }, ...plus,
})
const SANS_CODE = chiffres({ referral_code: null, referral_link: null })
const ligne = (n: number, color: string, plus: object = {}) => ({
  id: `r${n}`, filleul_name: `Entreprise ${n}`, date_inscription: '2032-03-05T10:00:00Z', date_recompense: null,
  statut: { label: `Statut ${color}`, color }, mois_offerts: 1, ...plus,
})

type Reponse = () => Response
const donner = (corps: object): Reponse => () => Response.json(corps)
const refuser = (status: number): Reponse => () => Response.json({ error: 'refus' }, { status })
const coupure: Reponse = () => { throw new TypeError('réseau coupé') }

let reponses: { stats: Reponse[]; history: Reponse; code: Reponse }
let appels: string[]
let ouvertures: unknown[][]

beforeEach(() => {
  langue.courante = 'fr'
  appels = []
  ouvertures = []
  reponses = { stats: [donner(chiffres())], history: donner({ history: [] }), code: donner({ code: 'CODE-TEST' }) }
  vi.stubGlobal('fetch', vi.fn(async (adresse: string, options?: RequestInit) => {
    const nom = adresse.replace('/api/referral/', '')
    appels.push(`${options?.method ?? 'GET'} ${nom}`)
    if (nom === 'history') return reponses.history()
    if (nom === 'generate-code') return reponses.code()
    // La dernière réponse prévue sert aux lectures suivantes.
    return (reponses.stats.length > 1 ? reponses.stats.shift()! : reponses.stats[0])()
  }))
  vi.stubGlobal('open', vi.fn((...recu: unknown[]) => { ouvertures.push(recu); return null }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const montrer = async (role?: Role, choisie: 'fr' | 'pt' = 'fr') => {
  langue.courante = choisie
  let vue!: ReturnType<typeof render>
  await act(async () => { vue = render(<ParrainageSection artisan={{ id: 'fiche-1' } as never} orgRole={role} />) })
  return vue.container
}
const messageDe = (rang: number) => decodeURIComponent(String(ouvertures[rang][0]).split(/text=|body=/)[1])

describe('Écran actuel du parrainage', () => {
  it('pendant la lecture, il ne montre que l’attente, dans sa langue', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    langue.courante = 'pt'
    const { container, unmount } = render(<ParrainageSection artisan={{} as never} orgRole="pro_societe" />)
    expect(container).toHaveTextContent(/^🎁A carregar\.\.\.$/)
    expect(container.firstElementChild).toHaveClass('v5-card')
    unmount()
    langue.courante = 'fr'
    const autre = render(<ParrainageSection artisan={{} as never} orgRole="pro_gestionnaire" />).container
    expect(autre).toHaveTextContent(/^🎁Chargement\.\.\.$/)
    expect(autre.firstElementChild).toHaveClass('v22-card')
  })

  it.each(['pro_societe', 'artisan'] as const)('%s : lien, chiffres du serveur et lignes reçues, statuts tels quels', async (role) => {
    reponses.history = donner({ history: [ligne(1, 'green', { mois_offerts: 2 }), ligne(2, 'blue'), ligne(3, 'yellow', { date_inscription: null }), ligne(4, 'gray')] })
    const container = await montrer(role)
    expect(container.querySelector('.parr-lien')).toHaveTextContent(`${LIEN}Copier`)
    expect([...container.querySelectorAll('.v5-kpi')].map((carte) => carte.textContent)).toEqual([
      'Entreprises parrainées9inscrites', 'Bonus cumulé7 moisen crédits', 'Validés4abonnés confirmés', 'En vérification3en attente',
    ])
    expect(screen.getAllByRole('row').slice(1).map((rangee) => [...rangee.children].map((cellule) => cellule.textContent))).toEqual([
      ['Entreprise 1', '05/03/2032', 'Statut green', '+2 mois'], ['Entreprise 2', '05/03/2032', 'Statut blue', '—'],
      ['Entreprise 3', '—', 'Statut yellow', '—'], ['Entreprise 4', '05/03/2032', 'Statut gray', '—'],
    ])
    expect([...container.querySelectorAll('.v5-badge')].map((e) => e.className)).toEqual(
      ['green', 'blue', 'yellow', 'gray'].map((couleur) => `v5-badge v5-badge-${couleur}`),
    )
    expect(appels).toEqual(['GET stats', 'GET history'])
  })

  it('les autres métiers gardent leur présentation : mois gagnés, mois disponibles et détail du statut', async () => {
    reponses.history = donner({ history: [ligne(2, 'blue', { statut: { label: 'En cours', color: 'blue', detail: 'dans 3j' } })] })
    const container = await montrer('pro_conciergerie')
    expect(container.querySelector('input')).toHaveValue(LIEN)
    expect(container).toHaveTextContent('👥9Parrainés✅4Abonnés validés🎁6Mois gagnés💰7Mois disponibles')
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Entreprise 205/03/2032En coursdans 3j-')
  })

  it('sans ligne, pas de tableau ; une réponse sans liste vaut une liste vide', async () => {
    reponses.history = donner({})
    await montrer('pro_societe', 'pt')
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Referenciação de empresas')
  })

  it('un compte sans code en demande un, puis relit ses chiffres', async () => {
    reponses.stats = [donner(SANS_CODE), donner(chiffres())]
    const container = await montrer('artisan')
    expect(appels).toEqual(['GET stats', 'GET history', 'POST generate-code', 'GET stats'])
    expect(container.querySelector('.parr-lien')).toHaveTextContent(LIEN)
  })

  it.each([
    ['refusée', refuser(429), 0], ['coupée', coupure, 1],
  ] as const)('création du code %s : l’écran reste sur « Génération de votre lien »', async (_, code, erreurs) => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.assign(reponses, { stats: [donner(SANS_CODE)], code })
    expect(await montrer('pro_societe')).toHaveTextContent('Génération de votre lien...')
    expect(appels).toEqual(['GET stats', 'GET history', 'POST generate-code'])
    expect(journal).toHaveBeenCalledTimes(erreurs)
  })

  it('chiffres refusés : des zéros, pas de création de code, et la liste reçue', async () => {
    Object.assign(reponses, { stats: [refuser(404)], history: donner({ history: [ligne(1, 'gray')] }) })
    const container = await montrer('pro_societe', 'pt')
    expect(container).toHaveTextContent('A gerar o seu link...')
    expect([...container.querySelectorAll('.v5-kpi-v')].map((e) => e.textContent)).toEqual(['0', '0 meses', '0', '0'])
    expect(screen.getAllByRole('row')).toHaveLength(2)
    expect(appels).toEqual(['GET stats', 'GET history'])
  })

  it('réseau coupé pour la liste : les chiffres reçus ne s’affichent pas non plus', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    reponses.history = coupure
    const container = await montrer('pro_societe')
    expect(container.querySelector('.v5-kpi-v')).toHaveTextContent('0')
    expect(container).toHaveTextContent('Génération de votre lien...')
    expect(journal).toHaveBeenCalledTimes(1)
  })

  it('« Copié ! » s’affiche dès le clic, sans attendre le navigateur, puis s’efface au bout de deux secondes', async () => {
    const writeText = vi.fn(() => new Promise<void>(() => {}))
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
    await montrer('pro_societe')
    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Copier' }))
    expect(writeText).toHaveBeenCalledExactlyOnceWith(LIEN)
    const bouton = screen.getByRole('button', { name: 'Copié !' })
    act(() => { vi.advanceTimersByTime(1999) })
    expect(bouton).toHaveTextContent('Copié !')
    act(() => { vi.advanceTimersByTime(1) })
    expect(bouton).toHaveTextContent('Copier')
  })

  const SOCIETE_FR = `Bonjour,\nNous utilisons VITFIX Pro pour gérer nos chantiers, devis et factures.\nAvec ce lien, après le 1er mois payé, le 2ᵉ mois est offert :\n${LIEN}\n(Nous recevons aussi 1 mois dès que vous vous abonnez 😊)`
  const SOCIETE_PT = `Olá,\nUsamos o VITFIX Pro para gerir as nossas obras, orçamentos e faturas.\nCom este link, após a 1.ª mensalidade paga, o 2.º mês é oferecido:\n${LIEN}\n(Nós também ganhamos 1 mês assim que se subscrever 😊)`
  const SMS_FR = `Vitfix Pro — gestion chantiers & devis BTP. Après le 1er mois payé, le 2ᵉ est offert : ${LIEN}`
  const SMS_PT = `Vitfix Pro: gestão de obras e orçamentos. Após a 1.ª mensalidade, o 2.º mês é oferecido: ${LIEN}`
  it.each([
    ['pro_societe', 'fr', SOCIETE_FR, SMS_FR], ['pro_societe', 'pt', SOCIETE_PT, SMS_PT], ['artisan', 'fr', SOCIETE_FR, SMS_FR], ['artisan', 'pt', SOCIETE_PT, SMS_PT],
    ['pro_gestionnaire', 'fr',
      `Salut ! J'utilise VITFIX pour mes devis, chantiers et factures.\nAvec ce lien, une fois ton 1er mois payé, ton 2ᵉ mois est offert :\n${LIEN}\n(Je gagne aussi 1 mois si tu t'abonnes 😄)`,
      `Rejoins VITFIX : 1er mois payé, 2ᵉ mois offert ${LIEN}`],
    ['pro_gestionnaire', 'pt',
      `Olá! Uso o VITFIX para os meus orçamentos, obras e faturas.\nCom este link, após pagares o 1.º mês, o 2.º é grátis:\n${LIEN}\n(Eu também ganho 1 mês se te subscreveres 😄)`,
      `Junta-te ao VITFIX: após pagares o 1.º mês, o 2.º é grátis: ${LIEN}`],
  ] as const)('%s (%s) : messages WhatsApp et SMS prêts à envoyer', async (role, choisie, whatsapp, sms) => {
    await montrer(role, choisie)
    fireEvent.click(screen.getByRole('button', { name: /WhatsApp/ }))
    fireEvent.click(screen.getByRole('button', { name: /SMS/ }))
    expect(messageDe(0)).toBe(whatsapp)
    expect(messageDe(1)).toBe(sms)
    expect(ouvertures[0]).toEqual([expect.stringMatching(/^https:\/\/wa\.me\/\?text=/), '_blank', 'noopener,noreferrer'])
    expect(ouvertures[1]).toEqual([expect.stringMatching(/^sms:\?body=/), '_blank'])
  })
})
