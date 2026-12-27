/**
 * Banc des lignes de l'éditeur final (tableaux, phases, paiement, garanties, notes, pièces jointes, déchets) : la vraie
 * logique de l'éditeur sous les vraies sections, et l'éditeur actuel à côté, pour comparer ce que chacun enregistre.
 * Sociétés, clients et prix inventés.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { vi } from 'vitest'
import { CadreDeLEditeur, type Cadre, type CleDeSection } from '@/components/dashboard/final/editeur/cadre'
import { etatsDesSections } from '@/components/dashboard/final/editeur/etats'
import { Dechets } from '@/components/dashboard/final/editeur/sections/Dechets'
import { Garanties } from '@/components/dashboard/final/editeur/sections/Garanties'
import { Joints } from '@/components/dashboard/final/editeur/sections/Joints'
import { Lignes } from '@/components/dashboard/final/editeur/sections/Lignes'
import { Notes } from '@/components/dashboard/final/editeur/sections/Notes'
import { Paiement } from '@/components/dashboard/final/editeur/sections/Paiement'
import { Phases } from '@/components/dashboard/final/editeur/sections/Phases'
import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import { useEditeurDevisBtp, type EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import type { DevisFactureFormProps, ProductLine } from '@/lib/devis-types'
import type { Artisan } from '@/lib/types'
import { propre } from './ecran-final'

const COMPTE = 'art-lignes'
export const SOCIETE_FR = {
  id: COMPTE, user_id: 'uid-lignes', company_name: 'BATIR TEST', email: 'contact@batir.test', language: 'fr', legal_form: 'SAS',
  company_address: '1 rue du Test, 13001 Marseille',
} as unknown as Artisan
export const SOCIETE_PT = {
  ...SOCIETE_FR, company_name: 'CONSTRUIR TESTE, LDA', language: 'pt', legal_form: 'Lda', company_address: 'Rua do Teste 1, 4000-001 Porto',
} as unknown as Artisan

export interface Ouverture {
  societe?: Artisan
  genre?: 'devis' | 'facture'
  ouvert?: Record<string, unknown>
  services?: Record<string, unknown>[]
  lecture?: boolean
}

export const ligne = (id: number, description: string, plus: Partial<ProductLine> = {}): ProductLine => (
  { id, description, qty: 1, unit: 'u', priceHT: 0, tvaRate: 20, totalHT: 0, ...plus })

/** L'éditeur du dernier affichage : ses valeurs et ses gestes. */
export const banc = { ed: undefined as unknown as EditeurDevisBtp }

const proprietes = ({ societe = SOCIETE_FR, genre = 'devis', ouvert, services = [] }: Ouverture) => (
  { artisan: societe, services, bookings: [], initialDocType: genre, initialData: ouvert, onBack: vi.fn(), onSave: vi.fn() }
) as unknown as DevisFactureFormProps

function Colonne({ lecture = false, ...ouverture }: Readonly<Ouverture>) {
  const [props] = useState(() => proprietes(ouverture))
  const ed = useEditeurDevisBtp(props)
  banc.ed = ed
  const [repliees, setRepliees] = useState<ReadonlySet<CleDeSection>>(new Set())
  const cadre = {
    ed, artisan: props.artisan, documents: [], doc: null, lecture, etats: etatsDesSections(ed), ouverte: (cle: CleDeSection) => !repliees.has(cle),
    basculer: (cle: CleDeSection) => setRepliees((avant) => new Set([...avant, cle])), allerA: vi.fn(), droits: { modifie: () => !lecture },
  } as unknown as Cadre
  return (
    <CadreDeLEditeur value={cadre}>
      <fieldset className="oc-main" disabled={lecture}>
        <Lignes />{ed.docType === 'devis' && <Phases />}<Paiement /><Garanties /><Notes /><Joints /><Dechets />
      </fieldset>
    </CadreDeLEditeur>
  )
}

/** Laisse finir les lectures lancées à l'ouverture. */
const lectures = () => act(async () => { await Promise.resolve() })

/** Les sections du design final. */
export async function ouvrir(ouverture: Ouverture = {}) {
  const vue = render(<Colonne {...ouverture} />)
  await lectures()
  return vue
}

/** Le formulaire actuel, sur les mêmes données. */
export async function ouvrirLActuel(ouverture: Ouverture = {}) {
  const vue = render(<DevisFactureFormBTP {...proprietes(ouverture)} />)
  await lectures()
  return vue
}

/** Tableau de lignes, ou section, par son nom. */
export const tableau = (nom: string) => within(screen.getByRole('region', { name: nom }))
export function section(titre: string) {
  const bloc = screen.getByRole('heading', { level: 2, name: titre }).closest('section')
  if (!bloc) throw new Error(`Section « ${titre} » absente`)
  return within(bloc)
}
export const sections = (racine: Element): (string | undefined)[] => [...racine.querySelectorAll('section')]
  .map((bloc) => bloc.getAttribute('aria-label') ?? propre(bloc.querySelector('h2')?.textContent))

export const ecrire = (champ: HTMLElement, valeur: string) => fireEvent.change(champ, { target: { value: valeur } })
/** Écrit dans un nombre, puis quitte le champ, comme au clavier. */
export function chiffrer(champ: HTMLElement, valeur: string) {
  fireEvent.focus(champ)
  ecrire(champ, valeur)
  fireEvent.blur(champ)
}
export const cliquer = (nom: string | RegExp, dans: Pick<typeof screen, 'getByRole'> = screen) => fireEvent.click(dans.getByRole('button', { name: nom }))
export const choixDe = (liste: HTMLElement): (string | undefined)[] => [...(liste as HTMLSelectElement).options].map(({ textContent }) => propre(textContent))

/** Brouillon enregistré tout seul par l'éditeur ouvert, sans ce qui change à chaque ouverture (identifiants, heures, numéro de version). */
export async function brouillonEnregistre(): Promise<unknown> {
  await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
  const [brouillon] = JSON.parse(localStorage.getItem(`fixit_drafts_${COMPTE}`) || '[]') as unknown[]
  const variables = new Set(['id', 'savedAt', 'updatedAt', 'createdAt'])
  return JSON.parse(JSON.stringify(brouillon, (cle, valeur: unknown) => (cle === 'versionBrouillon' || (variables.has(cle) && typeof valeur === 'string') ? undefined : valeur)))
}
