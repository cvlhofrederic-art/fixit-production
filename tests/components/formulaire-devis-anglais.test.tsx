// tests/components/formulaire-devis-anglais.test.tsx
//
// Formulaire de devis des pages anglaises de Porto (components/en/QuoteRequestForm.tsx : neuf pages de service et
// /en/emergency-home-repair-porto/). Le site n'envoie pas la demande : il la prépare, et le visiteur l'envoie de sa
// messagerie ou de WhatsApp. Jusqu'au 22/12/2026 l'écran final annonçait pourtant « Quote Request Sent! », et les photos
// partaient vers /api/upload, qui les refuse toutes (session exigée, seau « quote-photos » hors de SEAUX_DEPOT), sans
// que rien ne le dise.

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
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

/** Remplit les trois étapes comme un visiteur, valide, puis rend le conteneur. */
async function demander({ photos = [], urgence = false }: { photos?: File[]; urgence?: boolean } = {}) {
  const { container } = render(<QuoteRequestForm serviceType="Plumber" serviceName="Plumber" isEmergency={urgence} />)
  const saisir = (repere: string | RegExp, value: string) => fireEvent.change(screen.getByPlaceholderText(repere), { target: { value } })
  saisir(/leaking pipe/, SAISIE.description)
  fireEvent.click(screen.getByText('Next: Add Photos (Optional)'))
  if (photos.length > 0) fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: photos } })
  fireEvent.click(screen.getByText('Next: Your Details'))
  saisir('John Smith', SAISIE.name)
  saisir('+351 912 345 678', SAISIE.phone)
  saisir('john@example.com', SAISIE.email)
  saisir(/Foz do Douro/, SAISIE.address)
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
