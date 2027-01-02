/** Gestes d'un écran du design final qui liste des documents : sa ligne, sa fenêtre, une saisie, et les réponses du serveur. */
import { expect, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { envois, type Doc } from './factures-envois'

export const ligneDe = (texte: string) => within(screen.getAllByText(texte)[0].closest('tr') as HTMLElement)
export const cliquer = (ligne: string, titre: string) => fireEvent.click(ligneDe(ligne).getByTitle(titre))
/** Une suppression est annoncée comme une alerte. */
export const boite = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
export const fenetre = () => within(boite() ?? screen.getByRole('dialog'))
export const valider = (nom: string) => fireEvent.click(fenetre().getByRole('button', { name: nom }))
/** Après un refus, le bouton rend la main une fois la réponse affichée. */
export const validerEncore = async (nom: string) => {
  await waitFor(() => expect(fenetre().getByRole('button', { name: nom })).toBeEnabled())
  valider(nom)
}
export const saisir = (nom: RegExp | string, value: string) => fireEvent.change(fenetre().getByLabelText(nom), { target: { value } })
export const attendre = async () => act(async () => { await new Promise((fini) => { setTimeout(fini, 20) }) })
/** Un envoi ne part qu'après une attente : le vérifier aussitôt ne prouverait rien. */
export const rienNePart = async () => {
  await attendre()
  expect(envois).toEqual([])
}
export const parDocument = (docs: Doc[], doc: Doc) => docs.find(({ id }) => id === doc.id)
export const jeton = { 'Content-Type': 'application/json', Authorization: 'Bearer jeton' }
export const seule = (doc: Doc) => ({ documents: [doc] })

/** Réponses du serveur l'une après l'autre ; une fonction décide quand elle arrive, ou lève (réseau coupé). */
export function repondre(...suite: Array<(() => Promise<Response>) | { statut: number; corps: unknown }>) {
  vi.stubGlobal('fetch', async (adresse: string, options: RequestInit = {}) => {
    envois.push(['requête', options.method ?? 'GET', adresse, options.body ? JSON.parse(String(options.body)) : null, options.headers])
    const reponse = suite.shift()
    if (typeof reponse === 'function') return reponse()
    return new Response(JSON.stringify(reponse?.corps ?? { success: true }), { status: reponse?.statut ?? 200 })
  })
}
/** Réponse retenue jusqu'à `lacher`. */
export function retenue(corps?: unknown) {
  let lacher = () => {}
  const promesse = new Promise<Response>((resoudre) => { lacher = () => resoudre(new Response(JSON.stringify(corps ?? { success: true }), { status: 200 })) })
  return { reponse: () => promesse, lacher: () => act(async () => { lacher(); await promesse }) }
}
