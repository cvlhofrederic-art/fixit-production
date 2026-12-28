'use client'

import { useMemo, useState } from 'react'
import { ReceiptText } from 'lucide-react'
import { documentsLisibles, type Facture } from '@/lib/btp/factures'
import { genreFacture } from '@/lib/btp/genre-facture'
import { clientDe } from '@/lib/btp/painel'
import { aNumeroDefinitif, estAnnule, estDocumentEmis, estDuType, numeroDe } from '@/lib/documents/liste-effective'
import { totalTtcListe } from '@/lib/documents/liste-factures'
import type { SavedDocument } from '@/lib/types'
import { Champ } from '../../commun/Champ'
import { euros } from '../../commun/formats'
import { useCadre } from '../cadre'
import { ChampTexte } from './ChampsDuDocument'
import { useTextes } from './textes'

/** Choix d'un numéro absent de la liste. */
const AUTRE = '__autre__'

/** Factures émises et numérotées, de la plus récente à la plus ancienne : un avoir n'en annule pas un autre. */
export function facturesAnnulables(documents: readonly SavedDocument[], avoir: string): Facture[] {
  return documentsLisibles(documents)
    .filter((doc) => estDuType(doc, 'facture') && estDocumentEmis(doc) && aNumeroDefinitif(doc) && !estAnnule(doc) && genreFacture(doc) !== 'avoir')
    .filter((doc) => numeroDe(doc) !== avoir)
    .sort((a, b) => (b.docDate ?? '').localeCompare(a.docDate ?? '') || numeroDe(b).localeCompare(numeroDe(a), undefined, { numeric: true }))
}

const ligneDe = (doc: Facture): string => [numeroDe(doc), clientDe(doc), euros(totalTtcListe(doc, 'pro_societe'))].filter(Boolean).join(' · ')

/** Facture qu'un avoir annule : choisie parmi celles que la société a émises, ou tapée quand elle n'y est pas. */
export function FactureDOrigine() {
  const { ed, documents, lecture } = useCadre()
  const { isPt, tx, exemple } = useTextes()
  const { parentInvoiceNumber: numero, setParentInvoiceNumber: choisir } = ed
  const factures = useMemo(() => facturesAnnulables(documents, ed.docNumber), [documents, ed.docNumber])
  const [tapee, setTapee] = useState(false)
  const dansLaListe = factures.some((doc) => numeroDe(doc) === numero)
  const aTaper = tapee || (numero !== '' && !dansLaListe)
  const libelle = tx('Facture annulée (référence)')
  const champ = <ChampTexte libelle={libelle} requis icone={ReceiptText} couleur="p" exemple={exemple('facture')} valeur={numero} changer={choisir} />
  if (factures.length === 0 || (lecture && !dansLaListe)) return <div className="ft-sub">{champ}</div>
  return (
    <>
      <div className="ft-sub">
        <Champ
          genre="liste" libelle={libelle} required icone={ReceiptText} couleur="p" value={aTaper ? AUTRE : numero}
          onChange={({ target: { value } }) => {
            setTapee(value === AUTRE)
            choisir(value === AUTRE ? '' : value)
          }}
        >
          <option value="">{isPt ? 'Escolher a fatura…' : 'Choisir la facture…'}</option>
          {factures.map((doc) => <option key={doc.id || numeroDe(doc)} value={numeroDe(doc)}>{ligneDe(doc)}</option>)}
          <option value={AUTRE}>{isPt ? 'Escrever outro número…' : 'Saisir un autre numéro…'}</option>
        </Champ>
      </div>
      {aTaper && (
        <div className="ft-sub">
          <ChampTexte
            libelle={isPt ? 'Número da fatura' : 'Numéro de la facture'} requis icone={ReceiptText} couleur="p" exemple={exemple('facture')}
            valeur={numero} changer={(valeur) => { setTapee(true); choisir(valeur) }}
          />
        </div>
      )}
    </>
  )
}
