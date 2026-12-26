/**
 * Banc des six sections « renseignements » de l'éditeur final (devis et factures) : la vraie logique de l'éditeur
 * (useEditeurDevisBtp) sous les vraies sections, sans la colonne de droite. Données fictives.
 */
import { act, fireEvent, render, screen, within, type BoundFunctions, type queries } from '@testing-library/react'
import { useState } from 'react'
import { vi } from 'vitest'
import { CadreDeLEditeur, type CleDeSection } from '@/components/dashboard/final/editeur/cadre'
import { etatsDesSections } from '@/components/dashboard/final/editeur/etats'
import { Assurance } from '@/components/dashboard/final/editeur/sections/Assurance'
import { Client } from '@/components/dashboard/final/editeur/sections/Client'
import { Dates } from '@/components/dashboard/final/editeur/sections/Dates'
import { Entreprise } from '@/components/dashboard/final/editeur/sections/Entreprise'
import { Objet } from '@/components/dashboard/final/editeur/sections/Objet'
import { Type } from '@/components/dashboard/final/editeur/sections/Type'
import type { DroitsDuCompte } from '@/components/dashboard/final/commun/droits'
import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import { useEditeurDevisBtp, type EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import type { DevisFactureFormProps } from '@/lib/devis-types'
import type { Artisan, SavedDocument } from '@/lib/types'
import type { Facture } from '@/lib/btp/factures'
import { memeDocument } from '@/components/dashboard/final/editeur/documentOuvert'
import { propre, toutOuvrir } from './ecran-final'

export const ID = 'art-renseignements'
export const FRANCAISE = {
  id: ID, user_id: 'uid-renseignements', company_name: 'BATIR TEST', siret: '12345678900012', email: 'contact@batir.test', phone: '0400000000',
  language: 'fr', legal_form: 'SAS', company_address: '1 rue du Test, 13001 Marseille',
} as unknown as Artisan
export const PORTUGAISE = {
  ...FRANCAISE, company_name: 'CONSTRUIR TESTE, LDA', siret: '500000000', language: 'pt', legal_form: 'Lda', company_address: 'Rua do Teste 1, 4000-001 Porto',
} as unknown as Artisan

export interface Montage {
  artisan?: Artisan
  genre?: 'devis' | 'facture'
  ouvert?: Record<string, unknown>
  documents?: Record<string, unknown>[]
  bookings?: Record<string, unknown>[]
  lecture?: boolean
  droits?: DroitsDuCompte
}

type Props = DevisFactureFormProps
const propsDe = ({ artisan = FRANCAISE, genre = 'devis', ouvert, bookings = [] }: Montage) => ({
  artisan, services: [], bookings, initialDocType: genre, initialData: ouvert, onBack: vi.fn(), onSave: vi.fn(),
}) as unknown as Props

/** L'éditeur du dernier rendu : ses valeurs et ses gestes. */
export const banc: { ed: EditeurDevisBtp } = { ed: undefined as unknown as EditeurDevisBtp }

function Banc(montage: Readonly<Montage>) {
  const { artisan = FRANCAISE, documents = [], ouvert, lecture = false, droits = toutOuvrir } = montage
  const [props] = useState(() => propsDe(montage))
  const ed = useEditeurDevisBtp(props)
  const doc = ouvert ? (documents as unknown as Facture[]).find(memeDocument(ouvert as unknown as Facture)) ?? ouvert : null
  const [depliees, setDepliees] = useState<Partial<Record<CleDeSection, boolean>>>({})
  banc.ed = ed
  const ouverte = (cle: CleDeSection) => depliees[cle] ?? false
  return (
    <CadreDeLEditeur
      value={{
        ed, artisan, droits, documents: documents as unknown as SavedDocument[], doc: doc as unknown as Facture | null, lecture, etats: etatsDesSections(ed), ouverte,
        basculer: (cle) => setDepliees((avant) => ({ ...avant, [cle]: !ouverte(cle) })), allerA: vi.fn(),
      }}
    >
      <fieldset disabled={lecture}><Type /><Objet /><Entreprise /><Assurance /><Client /><Dates /></fieldset>
    </CadreDeLEditeur>
  )
}

/** Attend les lectures lancées au montage (base clients, chantiers). */
export const laisserLire = () => act(async () => { await Promise.resolve() })

export async function monter(montage: Montage = {}) {
  const vue = render(<Banc {...montage} />)
  await laisserLire()
  return vue
}

export const montrerLAncien = (montage: Montage) => render(<DevisFactureFormBTP {...propsDe(montage)} />)

/** Une section, par son titre. */
export function section(titre: string) {
  const bloc = screen.getByRole('heading', { level: 2, name: titre }).closest('section')
  if (!bloc) throw new Error(`Section « ${titre} » absente`)
  return within(bloc)
}

export const ecrire = (champ: HTMLElement, valeur: string) => fireEvent.change(champ, { target: { value: valeur } })
/** Champ de l'éditeur final, par son étiquette, l'étoile d'un champ obligatoire mise à part. */
export const champ = (libelle: string): HTMLInputElement => screen.getByLabelText((texte) => (propre(texte) ?? '').replace(/ \*$/, '') === libelle)
export const absent = (libelle: string): boolean => screen.queryByLabelText((texte) => (propre(texte) ?? '').replace(/ \*$/, '') === libelle) === null
/** Étiquette et valeur de chaque champ d'une section, dans l'ordre de l'écran. */
export const champsDe = (bloc: BoundFunctions<typeof queries>): string[] =>
  bloc.queryAllByText((_, element) => element?.matches('.fld > label') ?? false).map((etiquette) => {
    const zone = etiquette.parentElement?.querySelector<HTMLInputElement | HTMLSelectElement>('input, select, textarea')
    const valeur = zone instanceof HTMLSelectElement ? zone.selectedOptions[0]?.textContent : zone?.value || (zone as HTMLInputElement).placeholder
    return `${propre(etiquette.textContent)} = ${propre(valeur)}`
  })

/** Champ du formulaire actuel, dont les étiquettes ne sont reliées à rien : le `rang`-ième qui porte ce début de texte. */
export function champActuel(libelle: string, rang = 0): HTMLElement {
  const etiquettes = [...document.querySelectorAll('.dv-fg > label')].filter((e) => propre(e.textContent)?.startsWith(libelle))
  const zone = etiquettes[rang]?.parentElement?.querySelector<HTMLElement>('input, select, textarea')
  if (!zone) throw new Error(`Champ actuel « ${libelle} » absent`)
  return zone
}

export const brouillons = () => JSON.parse(localStorage.getItem(`fixit_drafts_${ID}`) || '[]') as Array<Record<string, unknown>>
