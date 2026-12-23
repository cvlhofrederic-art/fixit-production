// tests/components/cookie-consent-langues.test.tsx
//
// Bandeau des cookies (components/common/CookieConsent.tsx) dans la langue de la page. Sur les pages EN, NL et ES, il
// affichait des clés brutes, boutons compris (« cookie.fullMessage », « cookie.accept », « cookie.decline ») : la section
// « cookie » de locales/en.json portait d'autres noms de clés que ceux lus par le composant, et locales/nl.json comme
// locales/es.json, sans cette section, reprenaient l'anglais. Le visiteur choisissait donc sans pouvoir lire.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import CookieConsent from '@/components/common/CookieConsent'
import { LanguageProvider } from '@/lib/i18n/context'
import { SUPPORTED_LOCALES, type Locale } from '@/lib/i18n/config'

/** Boutons du bandeau, dans l'ordre : détails fermés, puis ouverts. */
const BOUTONS: Record<Locale, { fermes: string[]; ouverts: string[] }> = {
  fr: { fermes: ['Tout refuser', 'Personnaliser', 'Tout accepter'], ouverts: ['Tout refuser', 'Masquer les détails', 'Enregistrer mes choix'] },
  pt: { fermes: ['Recusar todos', 'Personalizar', 'Aceitar todos'], ouverts: ['Recusar todos', 'Ocultar detalhes', 'Guardar as minhas escolhas'] },
  en: { fermes: ['Reject all', 'Customise', 'Accept all'], ouverts: ['Reject all', 'Hide details', 'Save my choices'] },
  nl: { fermes: ['Alles weigeren', 'Aanpassen', 'Alles accepteren'], ouverts: ['Alles weigeren', 'Details verbergen', 'Mijn keuzes opslaan'] },
  es: { fermes: ['Rechazar todas', 'Personalizar', 'Aceptar todas'], ouverts: ['Rechazar todas', 'Ocultar detalles', 'Guardar mis opciones'] },
}

/** Affiche le bandeau (1,5 s après le chargement) et rend ses textes, détails fermés puis ouverts. */
function lireBandeau(locale: Locale) {
  const { unmount } = render(
    <LanguageProvider initialLocale={locale}>
      <CookieConsent />
    </LanguageProvider>,
  )
  act(() => { vi.advanceTimersByTime(1500) })
  const boutons = () => screen.getAllByRole('button').map((b) => b.textContent)
  const fermes = boutons()
  fireEvent.click(screen.getAllByRole('button')[1])
  const ouverts = boutons()
  const bandeau = screen.getByRole('dialog')
  // Phrases du bandeau ouvert : message, puis intitulé et description de chaque catégorie.
  const phrases = [bandeau.getAttribute('aria-label') ?? '', ...Array.from(bandeau.querySelectorAll('p, label'), (e) => e.textContent ?? '')]
  unmount()
  return { fermes, ouverts, phrases }
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('bandeau des cookies dans la langue de la page', () => {
  it.each(SUPPORTED_LOCALES)('%s : boutons traduits, aucune clé brute', (locale) => {
    const { fermes, ouverts, phrases } = lireBandeau(locale)
    expect({ fermes, ouverts }).toEqual(BOUTONS[locale])
    // aria-label, message et quatre catégories.
    expect(phrases).toHaveLength(6)
    expect(phrases.filter((phrase) => phrase === '' || /\bcookie\.[a-z]/i.test(phrase))).toEqual([])
  })

  it.each(['nl', 'es'] as const)('%s : aucun texte resté en anglais', (locale) => {
    // « Intitulé — description » : deux textes, comparés chacun de son côté.
    const textes = (langue: Locale) => lireBandeau(langue).phrases.flatMap((phrase) => phrase.split(' — ').map((texte) => texte.trim()))
    const anglais = textes('en')
    expect(anglais).toHaveLength(10)
    expect(textes(locale).filter((texte) => anglais.includes(texte))).toEqual([])
  })
})
