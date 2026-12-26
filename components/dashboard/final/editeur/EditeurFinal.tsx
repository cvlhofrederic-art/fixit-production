'use client'

import { useCallback, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useEditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import type { DocumentInitial, PropsEditeurDevis } from '@/hooks/dashboard/devis-btp/types'
import { estDocumentEmis } from '@/lib/documents/liste-effective'
import { useLocale } from '@/lib/i18n/context'
import type { SavedDocument } from '@/lib/types'
import { EcranFinal, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { CadreDeLEditeur, type Cadre, type CleDeSection } from './cadre'
import { avecLaCopie } from './copieDuNavigateur'
import { Cote } from './cote/Cote'
import { etatsDesSections } from './etats'
import { Sections } from './sections/Sections'

export type EditeurFinalProps = EntreeEcran & Pick<PropsEditeurDevis, 'services' | 'bookings'> & {
  genre: 'devis' | 'facture'
  /** Document ouvert, ou prérempli ; absent pour un document neuf. */
  ouvert?: DocumentInitial | null
  /** Dernière version enregistrée du même document. */
  garder: (document: DocumentInitial) => void
  documents: SavedDocument[]
  modifierDocuments: (maj: (documents: SavedDocument[]) => SavedDocument[]) => void
  fermer: () => void
}

/** Éditeur de devis et de factures (Orçamentos, Faturas) du design final. */
export default function EditeurFinal({ genre, ouvert, garder, documents, modifierDocuments, fermer, artisan, services, bookings, droits, rubrique, aller }: Readonly<EditeurFinalProps>) {
  const isPt = useLocale() === 'pt'
  const relire = useCallback(() => modifierDocuments((avant) => avecLaCopie(avant, artisan.id)), [modifierDocuments, artisan.id])
  const ed = useEditeurDevisBtp({
    artisan, services, bookings, initialDocType: genre, initialData: ouvert ?? undefined,
    onBack: () => { fermer(); relire() },
    // Appelé aussi par le brouillon automatique : le document ouvert reste le même, sinon l'éditeur se remonterait vide.
    onSave: (enregistre) => {
      if (ouvert?.id && enregistre.id === ouvert.id) garder(enregistre)
      relire()
    },
  })
  const [depliees, setDepliees] = useState<Readonly<Partial<Record<CleDeSection, boolean>>>>({})
  const ecran = genre === 'devis' ? 'devis' : 'factures'
  const lecture = !droits.modifie(ecran) || estDocumentEmis(ouvert as Parameters<typeof estDocumentEmis>[0])
  const etats = etatsDesSections(ed)
  // Dépliée d'office quand il y manque quelque chose à saisir, comme la maquette ; ensuite, le choix de la personne.
  const ouverte = (cle: CleDeSection) => depliees[cle] ?? (etats[cle] === false && !lecture)
  const cadre: Cadre = {
    ed, artisan, documents, lecture, etats, ouverte,
    basculer: (cle) => setDepliees((avant) => ({ ...avant, [cle]: !ouverte(cle) })),
    allerA: (cle) => setDepliees((avant) => ({ ...avant, [cle]: true })),
  }
  const liste = genre === 'devis' ? { nom: isPt ? 'Orçamentos' : 'Devis', vers: 'devis' } : { nom: isPt ? 'Faturas' : 'Factures', vers: 'factures' }
  return (
    <EcranFinal pret>
      <EnTeteEcran
        titre={liste.nom} rubrique={rubrique} aller={aller} parent={{ ...liste, aller: fermer }} lectureSeule={!droits.modifie(ecran)}
        actions={<button type="button" className="btn" onClick={fermer}><ArrowLeft className="i" aria-hidden="true" />{isPt ? 'Voltar à lista' : 'Retour à la liste'}</button>}
      />
      <CadreDeLEditeur value={cadre}>
        <div className="oc-ed oc-novo">
          <fieldset className="oc-main"><Sections /></fieldset>
          <aside className="oc-side"><Cote /></aside>
        </div>
      </CadreDeLEditeur>
    </EcranFinal>
  )
}
