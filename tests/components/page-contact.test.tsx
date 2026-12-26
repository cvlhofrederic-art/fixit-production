// tests/components/page-contact.test.tsx
//
// Page Contact (/fr/contact/ et /pt/contacto/). Relevé sur les pages publiées le 22/12/2026 : au retour par « Précédent »,
// le navigateur remet le sujet et le message, et la première lettre tapée dans un autre champ les effaçait ; et le même
// « Réessayez » répondait à une adresse refusée ou à trop d'essais, que réessayer ne règle pas.

import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'

vi.mock('@/hooks/useScrollAnimation', () => ({ useScrollAnimation: () => {} }))

import { LanguageProvider } from '@/lib/i18n/context'
import ContactPage from '@/app/(commun)/contact/page'

const envoi = vi.fn(async (_adresse: string, _requete: RequestInit) => new Response('{}', { status: 200 }))

beforeEach(() => {
  envoi.mockClear()
  vi.stubGlobal('fetch', envoi)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const page = (langue: 'fr' | 'pt') => <LanguageProvider initialLocale={langue}><ContactPage /></LanguageProvider>
const champ = (id: string) => document.getElementById(id) as HTMLInputElement
const saisir = (id: string, value: string) => fireEvent.change(champ(id), { target: { value } })
const envoyer = () => fireEvent.submit(document.querySelector('form') as HTMLFormElement)

describe('page Contact : la saisie du visiteur n’est pas perdue', () => {
  it('sujet et message remis par le navigateur : ils restent quand on tape son nom, et partent avec', async () => {
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(page('fr'))
    const sujet = (champ('contact-subject') as unknown as HTMLSelectElement).options[2].value
    champ('contact-subject').value = sujet
    champ('contact-message').value = 'Texte déjà saisi'
    render(page('fr'), { container, hydrate: true })
    // Un attribut « name » mettrait la saisie dans l'adresse si le visiteur envoyait avant que la page soit prête.
    expect(document.querySelectorAll('form [name]')).toHaveLength(0)

    saisir('contact-name', 'Jeanne Essai')
    saisir('contact-email', 'jeanne@example.test')
    expect(champ('contact-message').value).toBe('Texte déjà saisi')

    envoyer()
    await screen.findByText('Message envoyé avec succès !')
    expect(JSON.parse(String(envoi.mock.calls[0][1].body))).toEqual({ nom: 'Jeanne Essai', email: 'jeanne@example.test', sujet, message: 'Texte déjà saisi' })
  })

  it('« Envoyer un autre message » rend un formulaire vide', async () => {
    render(page('fr'))
    saisir('contact-message', 'Premier message')
    envoyer()
    fireEvent.click(await screen.findByText('Envoyer un autre message'))
    expect(champ('contact-message').value).toBe('')
  })
})

describe('page Contact : un refus dit quoi faire, et la saisie reste', () => {
  it.each([
    ['fr', 400, /Vérifiez votre adresse e-mail.*5 000 caractères/],
    ['fr', 429, /Attendez une minute/],
    ['fr', 500, /Réessayez ou contactez-nous à contact@vitfix\.io/],
    ['pt', 400, /Verifique o seu endereço de e-mail.*5 000 caracteres/],
    ['pt', 429, /Aguarde um minuto/],
    ['pt', 500, /Tente novamente ou contacte-nos em contact@vitfix\.io/],
  ] as const)('%s, réponse %i', async (langue, status, attendu) => {
    envoi.mockResolvedValueOnce(new Response('{}', { status }))
    render(page(langue))
    saisir('contact-message', 'Texte à garder')
    envoyer()
    expect(await screen.findByText(attendu)).toBeTruthy()
    expect(champ('contact-message').value).toBe('Texte à garder')
    expect(document.querySelector<HTMLButtonElement>('form button[type="submit"]')?.disabled).toBe(false)
  })

  it('réseau coupé : le visiteur est invité à réessayer, dans sa langue', async () => {
    envoi.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(page('pt'))
    envoyer()
    expect(await screen.findByText(/Tente novamente ou contacte-nos em contact@vitfix\.io/)).toBeTruthy()
  })
})
