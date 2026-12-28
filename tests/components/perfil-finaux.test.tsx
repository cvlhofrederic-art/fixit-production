/**
 * Mon profil du design final d'une société BTP, dans les deux langues : ce que chaque compte voit et change, ce que chaque carte
 * envoie et dit, et ce qui ne se perd pas. Vrais réglages de la page ; la comparaison des requêtes avec l'ancien écran est dans
 * perfil-finaux-memes-envois.test.tsx.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const messages = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }))
vi.mock('sonner', () => ({ toast: messages }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/services-mon-profil')).supabaseDuProfil())
vi.mock('next/image', async () => {
  const { createElement } = await import('react')
  return { default: ({ src, alt, onError }: { src?: string; alt?: string; onError?: () => void }) => createElement('img', { src, alt, onError }) }
})
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: async () => ({ dataUrl: 'data:image/webp;base64,AAAA' }) }))

import { quitterLEcran } from '@/components/dashboard/final/commun/sortieGardee'
import { cleDesignPro, definirCompteDesignPro, oublierChoixDeLaPage } from '@/lib/design-pro/preference'
import { MESSAGES_REFUS_DOCUMENTS } from '@/lib/documents/messages-refus'
import type { Artisan } from '@/lib/types'
import { bulles, indicateurs, paroles, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'
import { GERANT, image, laisserFinir, MODES, serveurDuProfil } from '../helpers/mon-profil'
import { carteDe, dans, ouvrirMonProfil, page } from '../helpers/page-mon-profil'
import { remettreLesServices, services } from '../helpers/services-mon-profil'

const FICHE = '/api/artisan-settings'
const PAIEMENT = '/api/artisan-payment-info'
const TITRES = {
  fr: ['Profil professionnel', 'Sécurité', 'Lien de réservation pour les clients', 'Informations de paiement', "Paramètres de l'agenda", "Zones d'intervention", "Conditions d'intervention", 'Design'],
  pt: ['Perfil profissional', 'Segurança', 'Ligação de reserva para clientes', 'Informações de pagamento', 'Definições da agenda', 'Zonas de intervenção', 'Condições de intervenção', 'Design'],
}
const saisir = (champ: Element, value: string) => fireEvent.change(champ, { target: { value } })
const titres = () => screen.getAllByRole('heading', { level: 2 }).map((titre) => titre.textContent)
const boutons = (element: HTMLElement) => within(element).queryAllByRole('button').map((bouton) => bouton.getAttribute('aria-label') ?? bouton.textContent)
const ditEnErreur = () => messages.error.mock.calls.flat()
/** Fiche telle qu'un membre de l'équipe la reçoit. */
const invite = (role: string, reste: object = {}) => ({ ...GERANT, id: 'compte-invite', user_id: 'compte-invite', fiche_societe_id: GERANT.id, role, intervention_zones: services.colonnes?.intervention_zones, conditions_intervention: null, ...reste }) as unknown as Artisan

beforeEach(() => {
  remettreLesServices()
  localStorage.clear()
  vi.clearAllMocks()
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ce que l’écran montre', () => {
  it.each(['fr', 'pt'] as const)('%s : les huit cartes dans l’ordre, et aucun mot de l’autre langue', async (langue) => {
    serveurDuProfil()
    const { container } = await ouvrirMonProfil({ langue })
    expect(titres()).toEqual(TITRES[langue])
    const interdits = langue === 'pt' ? /\b(Enregistrer|Retirer|Ajouter|Réessayer|Mot de passe|Devis|Factures|Région|Aucune?)\b/ : /\b(Guardar|Retirar|Adicionar|Palavra|Orçamentos|Faturas|Região|Nenhuma?)\b/
    expect(paroles(container).filter((texte) => interdits.test(texte))).toEqual([])
  })

  it('les indicateurs disent ce qui est enregistré, pas ce qui est tapé', async () => {
    serveurDuProfil()
    services.colonnes = { ...services.colonnes, conditions_intervention: { rapport_assurance: true } }
    const { container } = await ouvrirMonProfil({ fiche: { ...GERANT, ape_code: '', share_capital: '' } as unknown as Artisan })
    const attendus = ["Profil complété 83 % manque : Code d'activité, Capital social", "Zones d'intervention 3 Norte, Porto, Porto", 'Moyens de paiement 1/5 Virement']
    expect(indicateurs(container).slice(0, 3).map(propre)).toEqual(attendus)
    saisir(dans(container, TITRES.fr[0]).getByLabelText("Code d'activité (CAE)"), '99999')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Espèces' }))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Norte' }))
    expect(indicateurs(container).slice(0, 3).map(propre)).toEqual(attendus)
  })

  it('infobulles : rubriques remplies, chaque zone et chaque moyen', async () => {
    serveurDuProfil()
    poserLesMiniGraphiques()
    const { container } = await ouvrirMonProfil()
    const [profil, zones, moyens] = container.querySelectorAll('.kpi')
    expect(profil.querySelector('.kpi-ic')).toHaveClass('k-ok')
    expect(bulles(profil)[0][1]).toBe('11 sur 12 rubriques')
    expect(bulles(zones).map(([, texte]) => texte)).toEqual(['Norte · Région', 'Porto · District', 'Porto · Localité'])
    expect(bulles(moyens)).toEqual([['c-g', 'Virement · actif'], ...['Stripe', 'Chèque', 'Espèces', 'Autre'].map((nom) => ['c-n', `${nom} · non actif`])])
  })

  it('profil complet, puis société sans rien : ni faux 100 %, ni erreur', async () => {
    serveurDuProfil()
    services.colonnes = { ...services.colonnes, conditions_intervention: { rapport_assurance: true } }
    const complet = await ouvrirMonProfil({ langue: 'pt' })
    expect(indicateurs(complet.container)[0]).toMatch(/^Perfil preenchido 100 ?% tudo preenchido$/)
    cleanup()

    serveurDuProfil({ paiement: { corps: {} } })
    services.colonnes = { intervention_zones: null, conditions_intervention: null }
    const vide = await ouvrirMonProfil({ langue: 'pt', fiche: { id: GERANT.id, user_id: GERANT.user_id, slug: '', company_name: '', categories: [] } as unknown as Artisan })
    expect(indicateurs(vide.container).slice(0, 3).map(propre)).toEqual(['Perfil preenchido 0 % falta: Email, Telefone', 'Zonas de intervenção 0 nenhuma zona escolhida', 'Meios de pagamento 0/5 nenhum meio ativo'])
    expect(vide.container.querySelector('.pf-zl')).toHaveTextContent('Nenhuma zona escolhida.')
    expect(titres()).toEqual(TITRES.pt)
  })

  it('une société française garde ses registres et son médiateur, quelle que soit la langue', async () => {
    serveurDuProfil()
    const { container } = await ouvrirMonProfil({ langue: 'pt', pays: 'FR' })
    const profil = dans(container, TITRES.pt[0])
    expect(profil.getByRole('heading', { name: 'Seguro e mediação' })).toBeInTheDocument()
    expect(profil.queryByLabelText('Registo comercial')).toBeNull()
    expect(profil.getByText(/^Menção obrigatória na construção em França/)).toBeInTheDocument()
    cleanup()
    const francais = await ouvrirMonProfil({ pays: 'FR' })
    expect(dans(francais.container, TITRES.fr[0]).getByLabelText('RCS / RM')).toHaveValue('RC-0000')
  })

  it('les moyens de paiement tardent : l’écran s’ouvre sans eux, puis les montre', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      let repondre = () => {}
      serveurDuProfil()
      const lire = vi.mocked(fetch).getMockImplementation()!
      vi.stubGlobal('fetch', vi.fn((adresse: string) => new Promise<Response>((resoudre) => { repondre = () => resoudre(lire(adresse)) })))
      const { container } = await ouvrirMonProfil()
      expect(container.querySelectorAll('.pf-card')).toHaveLength(0)
      act(() => { vi.advanceTimersByTime(8000) })
      expect(boutons(carteDe(container, 'Informations de paiement'))).toEqual([])
      expect(indicateurs(container)[2]).toBe('Moyens de paiement — Non chargé')
      repondre()
      await laisserFinir()
      expect(indicateurs(container)[2]).toBe('Moyens de paiement 1/5 Virement')
    } finally {
      vi.useRealTimers()
    }
  })

  it('valeurs hors des listes : type d’assurance et durée enregistrés ailleurs restent affichés', async () => {
    serveurDuProfil()
    await ouvrirMonProfil({ accepteAuto: true, fiche: { ...GERANT, insurance_type: 'autre-type', auto_block_duration_minutes: 90 } as unknown as Artisan })
    expect(screen.getByLabelText("Type d'assurance")).toHaveDisplayValue('autre-type')
    expect(screen.getByLabelText('Durée de blocage par rendez-vous')).toHaveDisplayValue('90 minutes')
  })
})

describe('droits du compte', () => {
  it('comptable : tout se lit, rien ne se change, sauf son mot de passe', async () => {
    const envois = serveurDuProfil()
    const { container } = await ouvrirMonProfil({ ficheModifiable: false, fiche: invite('comptable') })
    expect(titres()).toEqual(TITRES.fr)
    const ouverts = [...container.querySelectorAll<HTMLInputElement>('.pf-card :is(input, select, textarea)')].filter((champ) => !champ.readOnly && !champ.disabled)
    expect(ouverts.map(({ type }) => type)).toEqual(['password', 'password', ...ouverts.slice(2).map(() => 'radio')])
    const gestes = TITRES.fr.flatMap((titre) => boutons(carteDe(container, titre)))
    expect(gestes).toEqual(['Changer le mot de passe', 'Afficher les mots de passe', 'Copier', 'Partager'])
    expect(screen.queryByRole('button', { name: /^Enregistrer/ })).toBeNull()
    expect(screen.getByText(/seuls le gérant et les comptes qu'il autorise/)).toBeInTheDocument()
    // Le profil rempli ne se compte pas : ce compte ne reçoit pas toute la fiche.
    expect(indicateurs(container)[0]).toBe('Profil complété — Non chargé')
    fireEvent.submit(container.querySelector('form')!)
    await laisserFinir()
    expect(envois.filter(({ adresse }) => adresse !== FICHE)).toEqual([])
  })

  it('salarié de terrain : nom, logo, mot de passe, lien et design ; ni lecture ni indicateur de la société', async () => {
    const envois = serveurDuProfil()
    const { container } = await ouvrirMonProfil({ langue: 'pt', ficheEnTeteSeulement: true, fiche: { ...invite('ouvrier'), logo_url: 'https://exemplo.test/logo.png' } as Artisan })
    expect(titres()).toEqual([TITRES.pt[0], TITRES.pt[1], TITRES.pt[2], 'Design'])
    expect(container.querySelectorAll('.kpi')).toHaveLength(0)
    expect(screen.getByLabelText(/Nome completo/)).toHaveAttribute('readonly')
    expect(screen.getByRole('img', { name: /Logótipo/ })).toHaveAttribute('src', 'https://exemplo.test/logo.png')
    expect(screen.getByText(/não são partilhados com a sua conta/)).toBeInTheDocument()
    expect(boutons(carteDe(container, TITRES.pt[0]))).toEqual([])
    expect(vi.mocked(fetch).mock.calls.filter(([adresse]) => String(adresse).includes(PAIEMENT))).toEqual([])
    expect(envois).toEqual([])
  })

  it('compte à qui les moyens de paiement sont refusés : pas de carte, plutôt que des moyens qui ne sont pas les siens', async () => {
    serveurDuProfil({ paiement: { statut: 403, corps: {} } })
    await ouvrirMonProfil({ ficheModifiable: false, fiche: invite('comptable') })
    expect(titres()).toEqual(TITRES.fr.filter((titre) => titre !== 'Informations de paiement'))
  })
})

describe('fiche de la société', () => {
  const ouvrirLaFiche = async (options: Parameters<typeof ouvrirMonProfil>[0] = {}) => {
    const rendu = await ouvrirMonProfil(options)
    return { ...rendu, profil: dans(rendu.container, TITRES[options.langue ?? 'fr'][0]) }
  }

  it.each([
    ['celui de l’en-tête', 'Enregistrer'], ['celui du profil', 'Enregistrer le profil'], ['celui de l’agenda', 'Enregistrer les paramètres'],
  ])('%s enregistre les champs changés, et eux seuls', async (_cas, nom) => {
    const envois = serveurDuProfil()
    const { profil } = await ouvrirLaFiche()
    saisir(profil.getByLabelText('N° de police'), 'AP-1111')
    saisir(screen.getByLabelText('Réponse automatique'), 'Merci.')
    expect(screen.getByText('Non enregistré : profil, agenda')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: nom }))
    await laisserFinir()
    expect(envois).toEqual([{ adresse: FICHE, corps: { insurance_number: 'AP-1111', auto_reply_message: 'Merci.' } }])
    expect(messages.success.mock.calls).toEqual([['Profil mis à jour avec succès !']])
    expect(screen.queryByText(/Non enregistré/)).toBeNull()
    expect(page.fiche).toMatchObject({ insurance_number: 'AP-1111', auto_reply_message: 'Merci.' })
  })

  it.each([
    ['nom vide', 'Nom complet / Entreprise', '  ', "Indiquez le nom de l'entreprise."],
    ['e-mail mal formé', 'E-mail professionnel', 'contact@exemplo', "Indiquez un e-mail valide."],
    ['deux arobases', 'E-mail professionnel', 'a@b@exemplo.test', "Indiquez un e-mail valide."],
    ['site sans https', "Site web de l'organisme RAL", 'http://exemplo.test', 'Le site web doit commencer par https://.'],
    ['site sans domaine', "Site web de l'organisme RAL", 'https://exemplo', 'Le site web doit commencer par https://.'],
    ['texte trop long', 'N° de police', 'x'.repeat(101), 'Texte trop long : 100 caractères au maximum.'],
  ])('%s : rien ne part, le champ est montré', async (_cas, libelle, valeur, message) => {
    const envois = serveurDuProfil()
    const { profil } = await ouvrirLaFiche()
    const champ = profil.getAllByLabelText((texte) => texte.startsWith(libelle.slice(0, 12)))[0]
    saisir(champ, valeur)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await laisserFinir()
    expect(envois).toEqual([])
    expect(messages.warning.mock.calls).toEqual([[message]])
    expect(champ).toHaveFocus()
    expect(champ).toHaveAttribute('aria-invalid', 'true')
    saisir(champ, 'https://exemplo.test')
    expect(champ).not.toHaveAttribute('aria-invalid')
  })

  it('une ancienne valeur que le serveur refuserait n’empêche pas d’enregistrer le reste ; vider l’e-mail se dit', async () => {
    const envois = serveurDuProfil()
    const { profil } = await ouvrirLaFiche({ fiche: { ...GERANT, mediator_url: 'www.exemplo.test' } as unknown as Artisan })
    saisir(profil.getByLabelText('Téléphone'), '+351 211 111 111')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await laisserFinir()
    expect(envois).toEqual([{ adresse: FICHE, corps: { phone: '+351 211 111 111' } }])
    saisir(profil.getByLabelText('E-mail professionnel'), '')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(messages.warning).toHaveBeenLastCalledWith("Indiquez un e-mail valide.")
  })

  it('fiche jamais lue : rien ne part', async () => {
    const envois = serveurDuProfil()
    await ouvrirLaFiche({ lue: false })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await laisserFinir()
    expect(envois).toEqual([])
    expect(ditEnErreur()).toEqual([expect.not.stringMatching(/réseau/i)])
    expect(messages.success).not.toHaveBeenCalled()
  })

  it.each([
    ['droit refusé', { statut: 403, corps: { error: 'Interdit', code: 'aucun_droit_fiche' } }, /ne permet pas de modifier la fiche/],
    ['refus sans code', { statut: 400, corps: { error: 'Texte brut du serveur' } }, /^Certaines valeurs ont été refusées/],
    ['coupure', 'coupure' as const, /réseau/i],
  ])('%s : dit sans symbole, la saisie reste', async (_cas, reponse, message) => {
    serveurDuProfil({ envois: { [FICHE]: reponse } })
    const { profil } = await ouvrirLaFiche()
    saisir(profil.getByLabelText('Téléphone'), '+351 211 111 111')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(messages.error).toHaveBeenCalledTimes(1))
    expect(ditEnErreur()[0]).toMatch(message)
    expect(ditEnErreur()[0]).toMatch(/^\p{L}/u)
    expect(profil.getByLabelText('Téléphone')).toHaveValue('+351 211 111 111')
    expect(screen.getByText('Non enregistré : profil')).toBeInTheDocument()
  })

  it('double clic : une seule requête, et les boutons gardent le clavier', async () => {
    const envois = serveurDuProfil()
    const { profil } = await ouvrirLaFiche()
    saisir(profil.getByLabelText('Téléphone'), '+351 211 111 111')
    const bouton = screen.getByRole('button', { name: 'Enregistrer' })
    fireEvent.click(bouton)
    expect(bouton).toHaveAttribute('aria-disabled', 'true')
    expect(bouton).toBeEnabled()
    fireEvent.click(bouton)
    fireEvent.click(profil.getByRole('button', { name: 'Enregistrement…' }))
    await laisserFinir()
    expect(envois).toHaveLength(1)
  })
})

describe('ce que le serveur ne dit pas dans la langue de l’écran', () => {
  it.each([
    ['fr', 'Enregistrer', 'Enregistrer les moyens de paiement', 'Enregistrer les zones', 'Trop de tentatives. Patientez une minute.'],
    ['pt', 'Guardar', 'Guardar os meios de pagamento', 'Guardar as zonas', 'Demasiadas tentativas. Aguarde um minuto.'],
  ] as const)('%s : fiche, paiement et zones, trop d’envois', async (langue, fiche, paiement, zones, attendu) => {
    const refus = { statut: 429, corps: { error: 'Too many requests. Please wait before retrying.' } }
    serveurDuProfil({ envois: { [FICHE]: refus, [PAIEMENT]: refus } })
    await ouvrirMonProfil({ langue })
    saisir(screen.getByLabelText(langue === 'pt' ? 'Telefone' : 'Téléphone'), '+351 211 111 111')
    for (const nom of [fiche, paiement, zones]) {
      fireEvent.click(screen.getByRole('button', { name: nom }))
      await laisserFinir()
    }
    expect(ditEnErreur()).toEqual([attendu, attendu, attendu])
  })

  it('enregistrement partiel : dit en portugais, sans nom de colonne', async () => {
    serveurDuProfil({ envois: { [FICHE]: { corps: { success: true, partial: true, warning: 'Non disponible : colonne_x.' } } } })
    await ouvrirMonProfil({ langue: 'pt' })
    saisir(screen.getByLabelText('Telefone'), '+351 211 111 111')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await laisserFinir()
    expect(messages.warning.mock.calls).toEqual([['Guardado em parte: alguns campos ainda não estão disponíveis.']])
  })
})

describe('photo et logo', () => {
  const choisir = async (rang: number, octets = 1000, langue: 'fr' | 'pt' = 'fr') => {
    const { container } = await ouvrirMonProfil({ langue })
    fireEvent.change(container.querySelectorAll('input[type="file"]')[rang], { target: { files: [image(octets)] } })
    await laisserFinir()
    return container.querySelectorAll('.pf-u')[rang] as HTMLElement
  }

  it('logo enregistré : montré tout de suite, et repris par la fiche de la page', async () => {
    serveurDuProfil({ envois: { '/api/save-logo': { corps: { url: 'https://exemplo.test/novo.webp' } } } })
    const logo = await choisir(1)
    expect(within(logo).getByRole('img')).toHaveAttribute('src', 'data:image/webp;base64,AAAA')
    expect(page.fiche).toMatchObject({ logo_url: 'https://exemplo.test/novo.webp' })
    expect(messages.success.mock.calls).toEqual([['Logo enregistré !']])
  })

  it('enregistré pendant l’envoi de la fiche : il y reste quand la réponse arrive', async () => {
    serveurDuProfil()
    const { container } = await ouvrirMonProfil()
    const repondre: Array<() => void> = []
    vi.stubGlobal('fetch', vi.fn((adresse: string) => (adresse === FICHE
      ? new Promise<Response>((resoudre) => { repondre.push(() => resoudre(Response.json({}))) })
      : Promise.resolve(Response.json({ url: 'https://exemplo.test/novo.webp' })))))
    saisir(screen.getByLabelText('Téléphone'), '+351 211 111 111')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    fireEvent.change(container.querySelectorAll('input[type="file"]')[1], { target: { files: [image()] } })
    await laisserFinir()
    expect(repondre).toHaveLength(1)
    repondre[0]()
    await laisserFinir()
    expect(page.fiche).toMatchObject({ phone: '+351 211 111 111', logo_url: 'https://exemplo.test/novo.webp' })
  })

  it('refus du serveur : l’image d’avant revient', async () => {
    serveurDuProfil({ envois: { '/api/save-logo': { statut: 429, corps: { error: 'Trop d’envois' } } } })
    const photo = await choisir(0)
    expect(within(photo).queryByRole('img')).toBeNull()
    expect(photo.querySelector('.pf-foto')).toHaveTextContent('CE')
    expect(ditEnErreur()).toEqual(["Trop d'envois"])
  })

  it.each([
    [{ statut: 429, corps: { error: 'Trop d’envois' } }, 'Não foi possível guardar a imagem. Tente novamente dentro de alguns minutos.'],
    [{ statut: 403, corps: { error: 'Refusé', code: 'aucun_droit_fiche' } }, MESSAGES_REFUS_DOCUMENTS.aucun_droit_fiche.pt],
  ])('en portugais, un refus écrit seulement en français ne s’affiche pas', async (reponse, message) => {
    serveurDuProfil({ envois: { '/api/save-logo': reponse } })
    await choisir(0, 1000, 'pt')
    expect(ditEnErreur()).toEqual([message])
  })

  it('trop lourde : rien ne part', async () => {
    const envois = serveurDuProfil()
    await choisir(1, 2 * 1024 * 1024 + 1)
    expect(envois).toEqual([])
    expect(messages.error).toHaveBeenCalledTimes(1)
  })

  it('adresse morte : les initiales, et le bouton ouvre le choix du fichier', async () => {
    serveurDuProfil()
    const { container } = await ouvrirMonProfil({ fiche: { ...GERANT, profile_photo_url: 'https://exemplo.test/morta.png' } as unknown as Artisan })
    fireEvent.error(screen.getByRole('img', { name: 'Photo de profil' }))
    expect(container.querySelector('.pf-foto')).toHaveTextContent('CE')
    const ouvrir = vi.spyOn(container.querySelector<HTMLInputElement>('input[type="file"]')!, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Modifier · Photo de profil' }))
    expect(ouvrir).toHaveBeenCalledTimes(1)
  })
})

describe('mot de passe et lien de réservation', () => {
  const taper = (premier: string, second = premier) => {
    saisir(screen.getByLabelText('Nouveau mot de passe'), premier)
    saisir(screen.getByLabelText('Confirmer le mot de passe'), second)
  }
  const bouton = () => screen.getByRole('button', { name: 'Changer le mot de passe' })
  const force = (container: HTMLElement) => [container.querySelector('.pf-bar i')?.className, container.querySelector('.pf-pwm b')?.textContent]

  it('la force, les exigences et le bouton suivent la saisie', async () => {
    serveurDuProfil()
    const { container } = await ouvrirMonProfil()
    expect(force(container)).toEqual(['', '—'])
    taper('motdepasse', 'autre')
    expect(force(container)).toEqual(['l0', 'Faible'])
    expect(bouton()).toBeDisabled()
    taper('Motdepasse12!')
    expect(force(container)).toEqual(['l4', 'Bonne'])
    expect(container.querySelectorAll('.pf-req .ok')).toHaveLength(5)
    expect(bouton()).toBeEnabled()
    taper('Motdepasse12!', 'Motdepasse12')
    expect(bouton()).toBeDisabled()
    taper('Motdepasse-plus-long-12!')
    expect(force(container)).toEqual(['l4', 'Forte'])
  })

  it('changé : les champs se vident et le clavier revient au premier ; refusé : ils restent', async () => {
    serveurDuProfil()
    await ouvrirMonProfil()
    services.updateUser.mockResolvedValueOnce({ error: { message: 'Password refused' } })
    taper('Motdepasse12!')
    fireEvent.click(bouton())
    await laisserFinir()
    expect(ditEnErreur()).toEqual(["Le mot de passe n'a pas pu être changé. Reconnectez-vous, puis réessayez."])
    services.updateUser.mockResolvedValueOnce({ error: { message: 'New password should be different', code: 'same_password' } })
    fireEvent.click(bouton())
    await laisserFinir()
    expect(messages.error).toHaveBeenLastCalledWith("Choisissez un mot de passe différent de l'actuel.")
    services.updateUser.mockResolvedValueOnce({ error: { message: 'Password is too weak', code: 'weak_password' } })
    fireEvent.click(bouton())
    await laisserFinir()
    expect(messages.error).toHaveBeenLastCalledWith('Choisissez un mot de passe plus difficile à deviner.')
    expect(screen.getByLabelText('Nouveau mot de passe')).toHaveValue('Motdepasse12!')
    fireEvent.click(bouton())
    await laisserFinir()
    expect(screen.getByLabelText('Nouveau mot de passe')).toHaveValue('')
    expect(screen.getByLabelText('Nouveau mot de passe')).toHaveFocus()
    expect(messages.success).toHaveBeenCalledTimes(1)
  })

  it('double envoi : le mot de passe ne change qu’une fois', async () => {
    serveurDuProfil()
    await ouvrirMonProfil()
    taper('Motdepasse12!')
    fireEvent.click(bouton())
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrement…' }))
    await laisserFinir()
    expect(services.updateUser).toHaveBeenCalledTimes(1)
  })

  it('l’œil montre les deux champs ; la suppression du compte reste accessible', async () => {
    serveurDuProfil()
    await ouvrirMonProfil()
    fireEvent.click(screen.getByRole('button', { name: 'Afficher les mots de passe' }))
    expect(screen.getByLabelText('Nouveau mot de passe')).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Masquer les mots de passe' })).toHaveTextContent('Masquer')
    expect(screen.getByRole('link', { name: /[Ss]upprimer/ })).toBeInTheDocument()
  })

  it.each([[true, 'success'], [false, 'error']] as const)('copier le lien (possible : %s) dit vrai', async (possible, genre) => {
    serveurDuProfil()
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => { if (!possible) throw new Error('refusé') }) } })
    await ouvrirMonProfil()
    fireEvent.click(screen.getByRole('button', { name: 'Copier' }))
    await laisserFinir()
    expect(messages[genre]).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText('Lien de réservation') as HTMLInputElement).value).toContain('construcoes-exemplo')
  })
})

describe('moyens de paiement', () => {
  it('l’aperçu suit la saisie ; un IBAN douteux se signale sans empêcher d’enregistrer', async () => {
    const envois = serveurDuProfil()
    const { container } = await ouvrirMonProfil()
    const carte = carteDe(container, 'Informations de paiement')
    const iban = within(carte).getByLabelText('IBAN')
    saisir(iban, 'pt50 0000 0000 0000 0000 0000 0')
    expect(iban).not.toHaveAccessibleDescription()
    saisir(iban, 'pt50 11')
    expect(iban).toHaveValue('PT50 11')
    expect(iban).toHaveAccessibleDescription('Cet IBAN semble incomplet ou mal écrit.')
    expect(carte.querySelector('.cd-prev')).toHaveTextContent('Virement : PT50 11, Titular de exemplo')
    expect(screen.getByText('Non enregistré : paiement')).toBeInTheDocument()
    fireEvent.click(within(carte).getByRole('button', { name: 'Enregistrer les moyens de paiement' }))
    fireEvent.click(within(carte).getByRole('button', { name: 'Enregistrement…' }))
    await laisserFinir()
    expect(envois).toHaveLength(1)
    expect(envois[0].corps).toMatchObject({ paiement_modes: [{ iban: 'PT50 11' }, ...MODES.slice(1)] })
    expect(screen.queryByText(/Non enregistré/)).toBeNull()
    expect(indicateurs(container)[2]).toContain('1/5')
  })

  it('non lus : la carte reste fermée, et « Réessayer » les relit', async () => {
    const envois = serveurDuProfil({ paiement: 'coupure' })
    const { container } = await ouvrirMonProfil()
    const carte = carteDe(container, 'Informations de paiement')
    expect(within(carte).getByRole('alert')).toBeInTheDocument()
    expect(boutons(carte)).toEqual(['Réessayer'])
    expect(indicateurs(container)[2]).toBe('Moyens de paiement — Non chargé')
    expect(indicateurs(container)[0]).toBe('Profil complété — Non chargé')
    serveurDuProfil()
    fireEvent.click(within(carte).getByRole('button', { name: 'Réessayer' }))
    await laisserFinir()
    expect(within(carteDe(container, 'Informations de paiement')).getByLabelText('IBAN')).toHaveValue(MODES[0].iban)
    expect(envois).toEqual([])
  })

  it('enregistrés abîmés : une ligne vide s’ignore, autre chose qu’une liste ferme la carte', async () => {
    const lue = (paiement_modes: unknown) => ({ paiement: { corps: { paiement_modes, paiement_mention_devis: true, paiement_mention_facture: true } } })
    serveurDuProfil(lue([null, ...MODES]))
    const { container } = await ouvrirMonProfil()
    expect(indicateurs(container)[2]).toBe('Moyens de paiement 1/5 Virement')
    cleanup()
    serveurDuProfil(lue('virement'))
    const { container: ferme } = await ouvrirMonProfil()
    expect(indicateurs(ferme)[2]).toBe('Moyens de paiement — Non chargé')
    expect(boutons(carteDe(ferme, 'Informations de paiement'))).toEqual(['Réessayer'])
  })

  it('aides des champs : exemples du pays de la fiche, et ce que fait le lien', async () => {
    serveurDuProfil({ paiement: { corps: { paiement_modes: MODES.map((mode) => ({ ...mode, iban: '', actif: true })), paiement_mention_devis: true, paiement_mention_facture: true } } })
    await ouvrirMonProfil({ pays: 'PT' })
    expect(screen.getByLabelText('IBAN')).toHaveAttribute('placeholder', 'PT50 XXXX XXXX XXXX')
    expect(screen.getByLabelText('Lien de paiement')).toHaveAccessibleDescription('Le client paiera directement depuis ce lien.')
  })

  it('session perdue à l’ouverture : fermés, plutôt que vides et enregistrables', async () => {
    serveurDuProfil()
    services.jeton = null
    const { container } = await ouvrirMonProfil()
    expect(boutons(carteDe(container, 'Informations de paiement'))).toEqual(['Réessayer'])
  })

  it('un moyen que ce logiciel ne connaît pas n’est pas montré, et repart tel quel', async () => {
    const inconnu = { type: 'troc', actif: true }
    const envois = serveurDuProfil({ paiement: { corps: { paiement_modes: [...MODES, inconnu], paiement_mention_devis: true, paiement_mention_facture: true } } })
    const { container } = await ouvrirMonProfil()
    expect(container.querySelectorAll('.pf-pm .ck-c input[type="checkbox"]')).toHaveLength(MODES.length)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les moyens de paiement' }))
    await laisserFinir()
    expect((envois[0].corps as { paiement_modes: unknown[] }).paiement_modes).toEqual([...MODES, inconnu])
  })
})

describe('agenda', () => {
  const interrupteur = () => screen.getByRole('checkbox', { name: 'Validation automatique des rendez-vous' })

  it('la durée n’apparaît qu’avec la validation automatique, et l’interrupteur montre tout de suite le choix', async () => {
    serveurDuProfil()
    let finir = () => {}
    const basculer = vi.fn((changer: (suite: (avant: boolean) => boolean) => void) => new Promise<void>((resoudre) => { finir = () => { changer((avant) => !avant); resoudre() } }))
    await ouvrirMonProfil({ basculerAcceptation: basculer as never })
    expect(screen.queryByLabelText('Durée de blocage par rendez-vous')).toBeNull()
    fireEvent.click(interrupteur())
    fireEvent.click(interrupteur())
    expect(basculer).toHaveBeenCalledTimes(1)
    expect(interrupteur()).toBeChecked()
    await act(async () => finir())
    expect(interrupteur()).toBeChecked()
    expect(screen.getByLabelText('Durée de blocage par rendez-vous')).toHaveDisplayValue(/4.heures/)
  })

  it('un refus remet l’interrupteur', async () => {
    serveurDuProfil()
    await ouvrirMonProfil({ basculerAcceptation: async () => undefined })
    fireEvent.click(interrupteur())
    expect(interrupteur()).toBeChecked()
    await laisserFinir()
    expect(interrupteur()).not.toBeChecked()
  })
})

describe('zones', () => {
  const zonesDe = (container: HTMLElement) => carteDe(container, 'Zonas de intervenção')
  const choisies = (container: HTMLElement) => [...container.querySelectorAll('.pf-z')].map((zone) => propre(zone.textContent))
  const ajouter = (container: HTMLElement) => fireEvent.click(within(zonesDe(container)).getByRole('button', { name: 'Adicionar' }))

  it('la liste n’offre que ce qui reste ; ajouter, retirer puis enregistrer envoie toute la sélection', async () => {
    const envois = serveurDuProfil()
    services.colonnes = { ...services.colonnes, intervention_zones: { regions: ['Norte'], departments: [], cities: ['Porto'] } }
    const { container } = await ouvrirMonProfil({ langue: 'pt' })
    const liste = () => within(zonesDe(container)).getByRole<HTMLSelectElement>('combobox', { name: 'Distrito' })
    // Le numéro du district s'enregistre, sans se lire.
    expect([...liste().options].map(({ value, text }) => [value, text])).toEqual([['13 - Porto', 'Porto']])
    ajouter(container)
    expect(choisies(container)).toContain('DistritoPorto✕')
    expect(liste()).toBeDisabled()
    expect(liste()).toHaveDisplayValue('Tudo adicionado')
    fireEvent.click(screen.getByRole('button', { name: 'Retirar Norte' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar as zonas' }))
    await laisserFinir()
    const zones = { regions: [], departments: ['13 - Porto'], cities: ['Porto'] }
    expect(envois).toEqual([{ adresse: FICHE, corps: { intervention_zones: zones } }])
    expect(page.fiche).toMatchObject({ intervention_zones: zones })
    expect(indicateurs(container)[1]).toBe('Zonas de intervenção 2 Porto, Porto')
  })

  it('localité tapée sans accent, inconnue, puis déjà là', async () => {
    serveurDuProfil()
    const { container } = await ouvrirMonProfil({ langue: 'pt' })
    fireEvent.click(screen.getByRole('button', { name: 'Localidade' }))
    const champ = screen.getByRole('combobox', { name: 'Localidade' })
    saisir(champ, '  povoa de varzim ')
    ajouter(container)
    expect(choisies(container)).toContain('LocalidadePóvoa de Varzim✕')
    expect(champ).toHaveValue('')
    expect(champ).toHaveFocus()
    saisir(champ, 'penafiel')
    ajouter(container)
    // Tapée en entier, elle passe avant les freguesias du même concelho.
    expect(choisies(container)).toContain('LocalidadePenafiel✕')
    saisir(champ, 'zzzz')
    ajouter(container)
    expect(messages.warning).toHaveBeenLastCalledWith('Escolha uma localidade da lista.')
    expect(champ).toHaveAttribute('aria-invalid', 'true')
    saisir(champ, 'porto')
    ajouter(container)
    expect(messages.warning).toHaveBeenLastCalledWith('Essa zona já está na lista')
    expect(choisies(container)).toHaveLength(5)
  })

  it('non lues : fermées, et rien ne peut partir', async () => {
    const envois = serveurDuProfil()
    services.colonnes = null
    const { container } = await ouvrirMonProfil({ langue: 'pt' })
    expect(boutons(zonesDe(container))).toEqual(['Tentar novamente'])
    expect(indicateurs(container)[1]).toBe('Zonas de intervenção — Não carregado')
    expect(envois).toEqual([])
  })
})

describe('zones de l’équipe et du poste', () => {
  const DU_POSTE = JSON.stringify({ regions: ['Norte'], depts: [], cities: ['Gaia'] })
  const retirables = () => screen.queryAllByRole('button', { name: /^Retirer / }).map((bouton) => bouton.getAttribute('aria-label'))

  it('compte invité, zones de la société non reçues : jamais celles du poste', async () => {
    serveurDuProfil()
    localStorage.setItem('vitfix_intervention_zones', DU_POSTE)
    services.colonnes = { intervention_zones: null, conditions_intervention: null }
    const { intervention_zones: _zones, ...sansZones } = invite('secretaire') as unknown as Record<string, unknown>
    await ouvrirMonProfil({ fiche: sansZones as unknown as Artisan })
    expect(retirables()).toEqual([])
    expect(screen.queryByText(/Non enregistré/)).toBeNull()
  })

  it('compte invité, fiche illisible depuis son navigateur : les zones et les conditions reçues avec le tableau de bord', async () => {
    serveurDuProfil()
    localStorage.setItem('vitfix_intervention_zones', DU_POSTE)
    services.colonnes = null
    const { container } = await ouvrirMonProfil({
      fiche: invite('secretaire', { intervention_zones: { regions: [], departments: ['13 - Porto'], cities: [] }, conditions_intervention: { debut_travaux: 'immediat' } }),
    })
    expect(retirables()).toEqual(['Retirer Porto'])
    expect(indicateurs(container)[3]).toMatch(/^Disponible dès le Dès maintenant/)
    cleanup()
    // Ni reçues, ni lisibles : fermées, sinon « Enregistrer » effacerait celles de la société.
    const { intervention_zones: _zones, ...sansZones } = invite('secretaire') as unknown as Record<string, unknown>
    const { container: ferme } = await ouvrirMonProfil({ fiche: sansZones as unknown as Artisan })
    expect(boutons(carteDe(ferme, "Zones d'intervention"))).toEqual(['Réessayer'])
  })

  it('zones abîmées ou en double : chacune une fois', async () => {
    serveurDuProfil()
    services.colonnes = { intervention_zones: { regions: ['Norte', 'Norte'], departments: [null, 13], cities: 'Porto' }, conditions_intervention: null }
    const { container } = await ouvrirMonProfil()
    expect(retirables()).toEqual(['Retirer Norte'])
    expect(indicateurs(container)[1]).toBe("Zones d'intervention 1 Norte")
  })
})

describe('quitter l’écran', () => {
  it.each([
    ['paiement', 'Enregistrer les moyens de paiement', 'Informations de paiement'],
    ['zones', 'Enregistrer les zones', "Zones d'intervention"],
    ['conditions', 'Enregistrer les conditions', "Conditions d'intervention"],
  ])('%s : rouvert pendant l’envoi, il attend la réponse avant de relire', async (_carte, nom, titre) => {
    serveurDuProfil()
    await ouvrirMonProfil()
    let repondre = () => {}
    const lire = vi.mocked(fetch).getMockImplementation()!
    vi.stubGlobal('fetch', vi.fn((adresse: string, init?: RequestInit) => (init?.method === 'POST'
      ? new Promise<Response>((resoudre) => { repondre = () => resoudre(Response.json({})) })
      : lire(adresse, init))))
    fireEvent.click(screen.getByRole('button', { name: nom }))
    await laisserFinir()
    cleanup()
    // L'écran entier s'ouvre une fois tout lu : la carte retenue n'y est pas encore.
    const { container } = await ouvrirMonProfil()
    expect(container.querySelectorAll('.pf-card')).toHaveLength(0)
    await act(async () => { repondre(); await Promise.resolve() })
    await laisserFinir()
    expect(boutons(carteDe(container, titre))).toContain(nom)
  })

  it('enregistré pendant que la question est posée : elle se ferme, et ne revient pas seule', async () => {
    serveurDuProfil()
    await ouvrirMonProfil()
    const suite = vi.fn()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Norte' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les zones' }))
    act(() => quitterLEcran(suite))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await laisserFinir()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Retirer Porto' })[1])
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(suite).not.toHaveBeenCalled()
  })

  it('une saisie qui se perdrait demande confirmation ; la fiche, gardée par la page, non', async () => {
    serveurDuProfil()
    await ouvrirMonProfil()
    const suite = vi.fn()
    saisir(screen.getByLabelText('Téléphone'), '+351 211 111 111')
    act(() => quitterLEcran(suite))
    expect(suite).toHaveBeenCalledTimes(1)

    saisir(screen.getByLabelText('Titulaire'), 'Autre')
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Norte' }))
    act(() => quitterLEcran(suite))
    expect(suite).toHaveBeenCalledTimes(1)
    const fenetre = screen.getByRole('alertdialog')
    expect(fenetre).toHaveTextContent("Changements qui n'ont pas été enregistrés : paiement, zones.")
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    act(() => quitterLEcran(suite))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitter sans enregistrer' }))
    expect(suite).toHaveBeenCalledTimes(2)
  })

  it('changer de design quitte l’écran : la même question', async () => {
    serveurDuProfil()
    const { container } = await ouvrirMonProfil()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Norte' }))
    const [, autre] = dans(container, 'Design').getAllByRole('radio')
    fireEvent.click(autre)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(autre).not.toBeChecked()
  })

  /** Mon profil en Rétro ; à la question du navigateur, la réponse est « Annuler ». */
  const ouvrirEnRetro = async () => {
    oublierChoixDeLaPage()
    definirCompteDesignPro('compte-du-design')
    localStorage.setItem(cleDesignPro('compte-du-design', 'societe'), 'retro')
    const confirmer = vi.fn(() => false)
    vi.stubGlobal('confirm', confirmer)
    await ouvrirMonProfil({ ancien: true })
    return { confirmer, nouveau: () => screen.getByRole('radio', { name: /^Nouveau/ }) }
  }

  it.each([
    ['paiement', () => screen.getByDisplayValue(String(MODES[0].iban)), (champ: Element) => saisir(champ, 'PT00'), '💾 Enregistrer'],
    ['zones', () => screen.getAllByRole('button', { name: '×' })[0], (croix: Element) => fireEvent.click(croix), '💾 Enregistrer les zones'],
    ['conditions', () => screen.getByLabelText('Délai pour faire la visite'), (champ: Element) => saisir(champ, '12'), '💾 Enregistrer les conditions'],
  ] as const)('en Rétro, %s : changer de design le dit d’abord ; une fois enregistré, il ne demande rien', async (nom, trouver, modifier, enregistrer) => {
    serveurDuProfil()
    const { confirmer, nouveau } = await ouvrirEnRetro()
    const aModifier = trouver()
    const carte = within(aModifier.closest<HTMLElement>('.v5-card')!)
    modifier(aModifier)
    fireEvent.click(nouveau())
    expect(confirmer.mock.calls).toEqual([[`Changer de design sans enregistrer ? Changements qui n’ont pas été enregistrés : ${nom}.`]])
    expect(nouveau()).not.toBeChecked()

    fireEvent.click(carte.getByRole('button', { name: enregistrer }))
    await laisserFinir()
    fireEvent.click(nouveau())
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(nouveau()).toBeChecked()
    oublierChoixDeLaPage()
  })

  const D_UN_AUTRE_COMPTE = JSON.stringify({ regions: ['Norte'], depts: [], cities: [] })
  it('en Rétro, zones d’un autre compte gardées sur le poste : montrées sans qu’on y touche, elles ne demandent rien', async () => {
    serveurDuProfil()
    services.colonnes = { intervention_zones: null, conditions_intervention: null }
    localStorage.setItem('vitfix_intervention_zones', D_UN_AUTRE_COMPTE)
    const { confirmer, nouveau } = await ouvrirEnRetro()
    expect(screen.getByRole('checkbox', { name: 'Norte' })).toBeChecked()
    fireEvent.click(nouveau())
    expect(confirmer).not.toHaveBeenCalled()
    expect(nouveau()).toBeChecked()
    oublierChoixDeLaPage()
  })

  it('en Rétro, fiche illisible : une zone choisie ne se perd pas sans question', async () => {
    serveurDuProfil()
    services.colonnes = null
    const { confirmer, nouveau } = await ouvrirEnRetro()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Norte' }))
    fireEvent.click(nouveau())
    expect(confirmer.mock.calls).toEqual([['Changer de design sans enregistrer ? Changements qui n’ont pas été enregistrés : zones.']])
    expect(nouveau()).not.toBeChecked()
    oublierChoixDeLaPage()
  })

  it('le même prix écrit autrement n’est pas une saisie à enregistrer', async () => {
    serveurDuProfil()
    services.colonnes = { ...services.colonnes, conditions_intervention: { visite: 'payante', visite_prix_ttc: 50 } }
    await ouvrirMonProfil()
    const prix = screen.getByLabelText('Montant de la visite (€, TVA incluse)')
    saisir(prix, '50,00')
    expect(screen.queryByText(/Non enregistré/)).toBeNull()
    saisir(prix, '60')
    expect(screen.getByText('Non enregistré : conditions')).toBeInTheDocument()
  })

  it('fermer l’onglet prévient tant qu’il reste une saisie', async () => {
    serveurDuProfil()
    await ouvrirMonProfil()
    const fermer = () => { const e = new Event('beforeunload', { cancelable: true }); globalThis.dispatchEvent(e); return e.defaultPrevented }
    expect(fermer()).toBe(false)
    saisir(screen.getByLabelText('Téléphone'), '+351 211 111 111')
    expect(fermer()).toBe(true)
    saisir(screen.getByLabelText('Téléphone'), String(GERANT.phone))
    expect(fermer()).toBe(false)
  })
})

describe('design du tableau de bord', () => {
  it.each([
    ['fr', ['Nouveau', 'Rétro']],
    ['pt', ['Novo', 'Retro']],
  ] as const)('%s : deux choix, le nouveau par défaut ; le Rétro s’enregistre pour le compte de la société', async (langue, noms) => {
    serveurDuProfil()
    oublierChoixDeLaPage()
    definirCompteDesignPro('compte-du-design')
    const { container } = await ouvrirMonProfil({ langue })
    const choix = dans(container, 'Design').getAllByRole<HTMLInputElement>('radio')
    expect(choix.map((radio) => radio.labels?.[0].querySelector('b')?.textContent)).toEqual(noms)
    expect(choix.map((radio) => radio.checked)).toEqual([true, false])
    fireEvent.click(choix[1])
    await laisserFinir()
    expect(choix.map((radio) => radio.checked)).toEqual([false, true])
    expect(localStorage.getItem(cleDesignPro('compte-du-design', 'societe'))).toBe('retro')
    localStorage.removeItem(cleDesignPro('compte-du-design', 'societe'))
    oublierChoixDeLaPage()
  })
})
