// tests/components/formulaire-devis-anglais.test.tsx
//
// Formulaire de devis des pages anglaises de Porto (components/en/QuoteRequestForm.tsx : neuf pages de service et
// /en/emergency-home-repair-porto/). Le site n'envoie pas la demande : il la prépare, et le visiteur l'envoie de sa
// messagerie ou de WhatsApp. Jusqu'au 22/12/2026 l'écran final annonçait pourtant « Quote Request Sent! », et les photos
// partaient vers /api/upload, qui les refuse toutes (session exigée, seau « quote-photos » hors de SEAUX_DEPOT), sans
// que rien ne le dise.

import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, createEvent, cleanup } from '@testing-library/react'
import QuoteRequestForm from '@/components/en/QuoteRequestForm'

const SAISIE = {
  description: 'Leak under the sink & a slow drain.\nWater is off.',
  name: 'Jane Doe',
  phone: '+351 900 000 000',
  email: 'jane@example.test',
  address: 'Foz do Douro, Porto',
}

const appelsReseau = vi.fn(async () => new Response(null, { status: 401 }))

beforeEach(() => {
  appelsReseau.mockClear()
  vi.stubGlobal('fetch', appelsReseau)
  // Reçoit l'adresse mailto: que la validation ouvre (jsdom ne navigue pas).
  vi.stubGlobal('location', { ...window.location, href: '' })
  // Absent de jsdom ; sert à l'aperçu des photos.
  URL.createObjectURL = vi.fn(() => 'blob:apercu')
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** Saisit un champ désigné par son libellé, comme le fait un lecteur d'écran. */
const saisir = (libelle: string, value: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value } })

/** Clic de souris ou appui du doigt à un instant donné, en millisecondes. `detail` : 2 pour le deuxième clic d'un double clic. */
const cliquer = (texte: string, instant: number, detail = 1) => {
  const bouton = screen.getByText(texte)
  const clic = createEvent.click(bouton, { detail })
  Object.defineProperty(clic, 'timeStamp', { value: instant })
  fireEvent(bouton, clic)
}

/** Remplit les trois étapes comme un visiteur, valide, puis rend le conteneur. */
async function demander({ photos = [], urgence = false, description = SAISIE.description }: { photos?: File[]; urgence?: boolean; description?: string } = {}) {
  const { container } = render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" isEmergency={urgence} />)
  saisir('Describe the issue or work needed', description)
  fireEvent.click(screen.getByText('Next: Add Photos (Optional)'))
  if (photos.length > 0) fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: photos } })
  fireEvent.click(screen.getByText('Next: Your Details'))
  saisir('Full name *', SAISIE.name)
  saisir('Phone number *', SAISIE.phone)
  saisir('Email', SAISIE.email)
  saisir('Address / Area in Porto', SAISIE.address)
  fireEvent.click(screen.getByText(urgence ? 'Send Urgent Request' : 'Get Free Quote'))
  await screen.findByRole('heading')
  return container
}

/** Adresse du premier lien qui commence par `debut`. */
const adresse = (container: HTMLElement, debut: string) =>
  container.querySelector(`a[href^="${debut}"]`)?.getAttribute('href') ?? 'lien:absent'

const parametres = (container: HTMLElement, debut: string) => new URL(adresse(container, debut)).searchParams

describe('formulaire de devis des pages anglaises : rien n’est annoncé comme envoyé', () => {
  it('la messagerie s’ouvre sur la demande, et l’écran final, annoncé aux lecteurs d’écran, demande de l’envoyer', async () => {
    const container = await demander()
    expect(window.location.href).toBe(adresse(container, 'mailto:contact@vitfix.io?'))
    expect(container.textContent).not.toMatch(/\bsent\b/i)
    expect(container.textContent).toContain('within 24 hours')
    expect(document.activeElement?.textContent).toBe('One last step: send your request')
  })

  it('la demande est entière par e-mail comme par WhatsApp', async () => {
    const container = await demander()
    const email = parametres(container, 'mailto:contact@vitfix.io?')
    expect(email.get('subject')).toBe('Quote Request - Plumber in Porto')
    const whatsapp = parametres(container, 'https://wa.me/').get('text') ?? ''
    expect(whatsapp).toMatch(/^Hi VITFIX, I need help in Porto\. Service: Plumber\n/)
    for (const valeur of Object.values(SAISIE)) {
      expect(email.get('body')).toContain(valeur)
      expect(whatsapp).toContain(valeur)
    }
    for (const texte of [container.textContent, email.get('body'), whatsapp]) expect(texte).not.toMatch(/photo/i)
  })

  it('photos choisies : l’écran et la demande elle-même disent de les joindre, et aucun envoi voué au refus ne part', async () => {
    const container = await demander({ photos: [new File(['x'], 'leak.jpg', { type: 'image/jpeg' })] })
    expect(container.textContent).toContain('Your photos are not attached')
    for (const texte of [parametres(container, 'mailto:contact@vitfix.io?').get('body'), parametres(container, 'https://wa.me/').get('text')]) {
      expect(texte).toContain('Photos: please attach your photos to this message before sending.')
    }
    expect(appelsReseau).not.toHaveBeenCalled()
  })

  it('urgence : l’objet de l’e-mail le dit, et l’écran final n’annonce pas une réponse sous 24 heures', async () => {
    const container = await demander({ urgence: true })
    expect(parametres(container, 'mailto:contact@vitfix.io?').get('subject')).toBe('URGENT: Quote Request - Plumber in Porto')
    expect(container.textContent).not.toContain('24 hours')
  })
})

// Trouvé sur les pages publiées le 22/12/2026, après #1074.
describe('formulaire de devis des pages anglaises : la saisie du visiteur compte et n’est pas perdue', () => {
  it('texte déjà dans le champ quand la page devient active (« Précédent », chargement lent) : on peut continuer', () => {
    const formulaire = <QuoteRequestForm serviceType="Plumber" serviceName="Plumber" />
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(formulaire)
    ;(container.querySelector('textarea') as HTMLTextAreaElement).value = SAISIE.description
    render(formulaire, { container, hydrate: true })
    fireEvent.click(screen.getByText('Next: Add Photos (Optional)'))
    fireEvent.click(screen.getByText('Back'))
    expect((screen.getByLabelText('Describe the issue or work needed') as HTMLTextAreaElement).value).toBe(SAISIE.description)
  })

  it('moitiés d’emoji dans un texte collé : la page tient, et la demande part sans elles, emojis entiers gardés', async () => {
    const container = await demander({ description: `\udebf ${SAISIE.description} \ud83d\udebf \ud83d Thanks` })
    for (const texte of [parametres(container, 'mailto:contact@vitfix.io?').get('body'), parametres(container, 'https://wa.me/').get('text')]) {
      expect(texte).toContain(`${SAISIE.description} \ud83d\udebf  Thanks`)
    }
  })

  it('double clic sur « Next » : le deuxième clic, tombé sur l’étape qui vient de s’afficher, est ignoré', () => {
    render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" />)
    saisir('Describe the issue or work needed', SAISIE.description)
    cliquer('Next: Add Photos (Optional)', 10_000)
    for (const bouton of ['Back', 'Next: Your Details']) {
      cliquer(bouton, 10_300)
      expect(screen.queryByText('Click to add photos')).not.toBeNull()
    }
    cliquer('Next: Your Details', 10_600)
    saisir('Full name *', SAISIE.name)
    saisir('Phone number *', SAISIE.phone)
    cliquer('Get Free Quote', 10_900)
    expect(window.location.href).toBe('')
    cliquer('Get Free Quote', 11_200)
    expect(window.location.href).toMatch(/^mailto:/)
  })

  it('double clic sur « Back », et double clic lent : le deuxième clic est ignoré aussi', () => {
    render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" />)
    saisir('Describe the issue or work needed', SAISIE.description)
    cliquer('Next: Add Photos (Optional)', 10_000)
    cliquer('Back', 12_000)
    cliquer('Next: Add Photos (Optional)', 12_200, 2)
    expect(screen.queryByText('Describe the issue or work needed')).not.toBeNull()

    cliquer('Next: Add Photos (Optional)', 14_000)
    cliquer('Next: Your Details', 16_000)
    cliquer('Back', 18_000)
    cliquer('Back', 18_200, 2)
    expect(screen.queryByText('Click to add photos')).not.toBeNull()

    cliquer('Next: Your Details', 20_000)
    cliquer('Back', 20_700, 2) // double clic lent : plus d'une demi-seconde entre les deux
    expect(screen.queryByText('Full name *')).not.toBeNull()
    cliquer('Back', 20_700) // au même instant, un clic simple est voulu
    expect(screen.queryByText('Click to add photos')).not.toBeNull()
    cliquer('Back', 21_800, 2) // passé une seconde, plus rien n'est ignoré
    expect(screen.queryByText('Describe the issue or work needed')).not.toBeNull()
  })

  it('photo retirée par erreur : le champ est vidé après chaque choix, sinon le navigateur ignore la même photo', () => {
    const { container } = render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" />)
    saisir('Describe the issue or work needed', SAISIE.description)
    fireEvent.click(screen.getByText('Next: Add Photos (Optional)'))
    const champ = container.querySelector('input[type="file"]') as HTMLInputElement
    // Comme un navigateur, vider le champ vide aussi sa liste de fichiers : elle doit être lue avant.
    const vider = vi.spyOn(champ, 'value', 'set').mockImplementation(() => { Object.defineProperty(champ, 'files', { configurable: true, value: [] }) })
    fireEvent.change(champ, { target: { files: [new File(['x'], 'leak.jpg', { type: 'image/jpeg' })] } })
    expect(vider).toHaveBeenCalledWith('')
    expect(screen.getByAltText('Photo 1')).toBeTruthy()
  })
})
