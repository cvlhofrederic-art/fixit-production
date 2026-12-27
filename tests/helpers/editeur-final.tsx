/**
 * Éditeur du design final monté sur une page factice qui fait ce que fait le tableau de bord : la liste qu'il change, le
 * document ouvert, sa clé, et la fermeture. Les sections sont remplacées par une sonde (`cadre()`) : ces essais portent sur
 * la page qui les entoure. Données fictives.
 */
import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import EditeurFinal, { type EditeurFinalProps } from '@/components/dashboard/final/editeur/EditeurFinal'
import type { Cadre } from '@/components/dashboard/final/editeur/cadre'
import { cadre } from './sonde-editeur'
import { stockageDe } from './stockage-documents'
import { toutOuvrir } from './ecran-final'
import { MAINTENANT, SOCIETE, type Doc } from './factures-envois'

export { cadre } from './sonde-editeur'

export interface Ouverture { genre?: 'devis' | 'facture'; ouvert?: Doc | null; documents?: Doc[]; fiche?: Doc; droits?: EditeurFinalProps['droits'] }

/** Horloge arrêtée, minuteurs compris : le brouillon automatique ne part que par `attendre`. */
export function arreterLesMinuteurs(): void {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: MAINTENANT })
}
export const attendre = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
export const faire = (geste: (ed: Cadre['ed']) => unknown) => act(async () => { await geste(cadre().ed) })
export const cliquer = (nom: string | RegExp) => act(async () => {
  fireEvent.click(screen.getByRole('button', { name: nom }))
  await Promise.resolve()
})

export function ouvrir({ genre = 'devis', ouvert = null, documents = ouvert ? [ouvert] : [], fiche = SOCIETE, droits = toutOuvrir }: Ouverture = {}) {
  const page = { liste: documents, ouvert, fermetures: 0, ouvertures: [] as Doc[], rouvrir: (_doc: Doc) => {}, recevoir: (_liste: Doc[]) => {}, degagerLeBas: vi.fn() }
  stockageDe(documents)
  function Page() {
    const [liste, setListe] = useState(documents)
    const [courant, setCourant] = useState<Doc | null>(ouvert)
    const [affiche, setAffiche] = useState(true)
    Object.assign(page, { liste, ouvert: courant, rouvrir: (doc: Doc) => { setCourant(doc); setAffiche(true) }, recevoir: setListe })
    if (!affiche) return <p>Liste</p>
    return (
      <EditeurFinal
        {...{ artisan: fiche, services: [], bookings: [], droits, rubrique: 'Rubrique', aller: vi.fn(), genre } as unknown as EditeurFinalProps}
        cle={String(courant?.id || courant?.docNumber || 'neuf')} ouvert={courant as EditeurFinalProps['ouvert']} documents={liste as unknown as EditeurFinalProps['documents']}
        garder={(doc) => setCourant(doc as Doc)} modifierDocuments={setListe as unknown as EditeurFinalProps['modifierDocuments']}
        ouvrirEditeur={(doc) => { page.ouvertures.push(doc as Doc); setCourant(doc as Doc) }}
        fermer={() => { page.fermetures += 1; setAffiche(false) }} degagerLeBas={page.degagerLeBas}
      />
    )
  }
  return { ...render(<Page />), page }
}
