// Réglages de la Comptabilité intelligente, dans tous les ordres possibles : écran quitté pendant un envoi, rouvert, relu par
// un autre écran, refus tardif. Le serveur en mémoire répond quand l'essai le décide.

import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import { ecrits, ouvrirCompta, refus, reinitialiser, serveur } from '../helpers/contabilidade-ia'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }))

beforeEach(() => reinitialiser())
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const accord = () => new Response(JSON.stringify({ success: true }), { status: 200 })
/** Chaque écriture attend `repondre`, dans l'ordre où elle est arrivée. */
function serveurLent() {
  const attente: ((reponse: Response) => void)[] = []
  serveur.repondre = () => new Promise((suite) => { attente.push(suite) })
  return async (reponse = accord()) => {
    await waitFor(() => expect(attente.length).toBeGreaterThan(0))
    await act(async () => { attente.shift()?.(reponse); await new Promise((suite) => { setTimeout(suite, 20) }) })
  }
}
const champ = (nom: string) => screen.getByLabelText<HTMLInputElement>(nom)
const saisir = (nom: string, value: string) => fireEvent.change(champ(nom), { target: { value } })
const quitter = async (nom: string) => { await act(async () => { fireEvent.blur(champ(nom)) }) }
const envois = (nombre: number) => waitFor(() => expect(ecrits('settings_btp')).toHaveLength(nombre))
/** Les colonnes telles que la base les garde : ses valeurs par défaut à la création, puis chaque écriture acceptée. */
const enBase = (acceptees = ecrits('settings_btp')) => Object.assign({ salaire_patron_mensuel: 0, objectif_marge_pct: 20, amortissements_mensuels: 0 }, ...acceptees) as Partial<BTPSettings>
/** Un autre écran du logiciel qui lit les mêmes réglages. */
async function autreEcran(artisan: unknown) {
  const { useBTPSettings } = await import('@/lib/hooks/use-btp-data')
  return renderHook(() => useBTPSettings(artisan))
}

describe('premier réglage de la société', () => {
  beforeEach(() => { serveur.tables.settings = null })

  it('deux champs de suite, écran quitté avant la réponse : le second n’efface pas le premier', async () => {
    const repondre = serveurLent()
    const vue = await ouvrirCompta({ onglet: 'Profil fiscal' })
    saisir('Salaire mensuel', '2000')
    await quitter('Salaire mensuel')
    saisir('Objectif de marge', '30')
    await envois(1)
    vue.unmount()
    await repondre()
    await envois(2)
    await repondre()
    expect(enBase()).toMatchObject({ salaire_patron_mensuel: 2000, objectif_marge_pct: 30, amortissements_mensuels: null })
    const { result } = await autreEcran(vue.props.artisan)
    expect(result.current.settings).toMatchObject({ salaire_patron_mensuel: 2000, objectif_marge_pct: 30 })
  })

  it('refusé après avoir quitté l’écran : le suivant ne le croit pas enregistré, et ne laisse pas la base inventer ses montants', async () => {
    const repondre = serveurLent()
    const vue = await ouvrirCompta({ onglet: 'Profil fiscal' })
    saisir('Salaire mensuel', '2000')
    vue.unmount()
    await envois(1)
    await vue.rouvrir()
    await repondre(refus())
    expect(champ('Salaire mensuel').value).toBe('')
    saisir('Objectif de marge', '30')
    await quitter('Objectif de marge')
    await envois(2)
    await repondre()
    expect(ecrits('settings_btp')[1]).toMatchObject({ salaire_patron_mensuel: null, amortissements_mensuels: null, objectif_marge_pct: 30 })
  })
})

describe('écran quitté et rouvert', () => {
  it('quitté pendant la pause : la valeur part, et l’écran rouvert comme les autres la montrent', async () => {
    const vue = await ouvrirCompta({ onglet: 'Profil fiscal' })
    saisir('Salaire mensuel', '2600')
    expect(serveur.ecritures).toHaveLength(0)
    vue.unmount()
    const autre = await autreEcran(vue.props.artisan)
    await envois(1)
    expect(autre.result.current.settings.salaire_patron_mensuel).toBe(2600)
    await vue.rouvrir()
    expect(champ('Salaire mensuel').value).toBe('2600')
    expect(serveur.ecritures).toHaveLength(1)
  })

  it('un autre écran déjà ouvert suit un envoi qui finit après lui, et un refus lui rend la valeur d’avant', async () => {
    const repondre = serveurLent()
    const vue = await ouvrirCompta({ onglet: 'Profil fiscal' })
    saisir('Salaire mensuel', '2600')
    await quitter('Salaire mensuel')
    saisir('Amortissements mensuels', '300')
    await envois(1)
    vue.unmount()
    const autre = await autreEcran(vue.props.artisan)
    await repondre()
    await envois(2)
    expect(autre.result.current.settings).toMatchObject({ salaire_patron_mensuel: 2600, amortissements_mensuels: 300 })
    await repondre(refus())
    expect(autre.result.current.settings).toMatchObject({ salaire_patron_mensuel: 2600, amortissements_mensuels: 100 })
  })

  it('même champ changé de nouveau avant la réponse : la dernière valeur arrive la dernière', async () => {
    const repondre = serveurLent()
    const vue = await ouvrirCompta({ onglet: 'Profil fiscal' })
    saisir('Salaire mensuel', '2600')
    vue.unmount()
    await envois(1)
    await vue.rouvrir()
    saisir('Salaire mensuel', '2700')
    await quitter('Salaire mensuel')
    expect(ecrits('settings_btp')).toHaveLength(1)
    await repondre()
    await envois(2)
    await repondre()
    expect(ecrits('settings_btp').map((corps) => corps?.salaire_patron_mensuel)).toEqual([2600, 2700])
    expect(champ('Salaire mensuel').value).toBe('2700')
  })
})
