'use client'

import { useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { LogOut } from 'lucide-react'
import { toast } from 'sonner'
import type { DocumentInitial, PropsEditeurDevis } from '@/hooks/dashboard/devis-btp/types'
import { useEditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import type { PersistedDocument } from '@/lib/documents/liste-factures'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import { useLocale } from '@/lib/i18n/context'
import type { SavedDocument } from '@/lib/types'
import { classes } from '../commun/classes'
import { EcranFinal, type EntreeEcran } from '../commun/EcranFinal'
import { Fenetre } from '../commun/Fenetre'
import { useUnParUn } from '../commun/Telechargements'
import { useRetourFerme } from '../commun/useRetourFerme'
import { useGestesDeDevis } from '../devis/useGestesDeDevis'
import { useGestesDeFacture } from '../factures/useGestesDeFacture'
import { allerALaSection } from './allerALaSection'
import { BarreDuBas, BoutonsDeSaisie } from './BarreDuBas'
import { CadreDeLEditeur, type Cadre, type CleDeSection } from './cadre'
import { mot } from './chiffres'
import { avecLaCopie } from './copieDuNavigateur'
import { Cote } from './cote/Cote'
import { useDocumentOuvert, type DocumentOuvert } from './documentOuvert'
import { EnTeteEditeur, phraseDeLEtat } from './EnTeteEditeur'
import { Etapes } from './Etapes'
import { avertissements, etatsDesSections, pointsDeConformite } from './etats'
import { FenetreDeRentabilite } from './FenetreDeRentabilite'
import { IndicateursEditeur } from './IndicateursEditeur'
import { Sections } from './sections/Sections'
import { BoutonAvoir, SuitesDeLaFacture, SuitesDuDevis } from './Suites'
import { useEmission } from './useEmission'
import { useModification } from './useModification'

export type EditeurFinalProps = EntreeEcran & Pick<PropsEditeurDevis, 'services' | 'bookings'> & {
  genre: 'devis' | 'facture'
  /** Ce qui distingue ce document d'un autre : quand il change, l'éditeur repart de zéro. */
  cle: string
  /** Document ouvert, ou prérempli ; absent pour un document neuf. */
  ouvert?: DocumentInitial | null
  /** Dernière version enregistrée du même document. */
  garder: (document: DocumentInitial) => void
  /** Ouvre un autre document à la place de celui-ci : la copie d'un devis, l'avoir d'une facture. */
  ouvrirEditeur: (document: DocumentInitial) => void
  documents: SavedDocument[]
  modifierDocuments: (maj: (documents: SavedDocument[]) => SavedDocument[]) => void
  fermer: () => void
}

/** Rend faux si l'éditeur reste ouvert : une question est posée avant de perdre des changements. */
interface Poignee { quitter: () => boolean }

/**
 * Éditeur de devis et de factures (Orçamentos, Faturas) du design final. Le Retour du navigateur se règle ici, au-dessus
 * de la clé : un éditeur qui en remplace un autre ne doit pas quitter l'entrée d'historique qu'ils partagent.
 */
export default function EditeurFinal({ cle, ...entree }: Readonly<EditeurFinalProps>) {
  const editeur = useRef<Poignee>(null)
  useRetourFerme(true, () => editeur.current?.quitter())
  return <Editeur key={cle} ref={editeur} {...entree} />
}

/** Vrai tant que l'éditeur est affiché. À appeler avant la logique : ses brouillons de dernière seconde partent au démontage. */
function useAffiche() {
  const affiche = useRef(true)
  useLayoutEffect(() => {
    affiche.current = true
    return () => { affiche.current = false }
  }, [])
  return affiche
}

const avoirPossible = ({ facture, annule }: DocumentOuvert, avoirDe: (numero: string) => unknown): boolean => (
  facture !== null && !annule && facture.genre !== 'avoir' && aNumeroDefinitif(facture.doc) && !avoirDe(facture.doc.docNumber)
)

type EntreeEditeur = Omit<EditeurFinalProps, 'cle'> & { ref: Ref<Poignee> }

function Editeur({ genre, ouvert = null, garder, ouvrirEditeur, documents, modifierDocuments, fermer, artisan, services, bookings, droits, rubrique, aller, ref }: Readonly<EntreeEditeur>) {
  const isPt = useLocale() === 'pt'
  const affiche = useAffiche()
  const page = useRef<HTMLDivElement>(null)
  const courant = useDocumentOuvert(genre, ouvert, documents)
  const ecran = genre === 'devis' ? 'devis' : 'factures'
  const peutModifier = droits.modifie(ecran)
  const [modifie, setModifie] = useState(false)
  // Tant que le client n'a pas répondu, un devis envoyé se corrige, comme dans l'écran actuel.
  const modifiable = peutModifier && !courant.annule && courant.devis?.etat === 'envoye'
  const modification = modifie && modifiable
  const lecture = !peutModifier || (courant.emis && !modification)
  const [enregistreLe, setEnregistreLe] = useState<string | null>(courant.emis ? null : courant.doc?.savedAt ?? null)
  const [question, setQuestion] = useState(false)

  const relire = useCallback(() => modifierDocuments((avant) => avecLaCopie(avant, artisan.id)), [modifierDocuments, artisan.id])
  const sortir = () => { if (affiche.current) fermer() }
  const ed = useEditeurDevisBtp({
    artisan, services, bookings, initialDocType: genre, initialData: ouvert ?? undefined, lecture, garderEnQuittant: true,
    onBack: () => { sortir(); relire() },
    // Appelé aussi par le brouillon automatique, et par celui qui part à la fermeture : là, un autre document est
    // peut-être déjà ouvert, et celui-ci ne doit pas prendre sa place.
    onSave: (enregistre) => {
      const ecrit = enregistre as { status?: string; savedAt?: string }
      emission.noter(ecrit)
      if (affiche.current) {
        modifs.noterEnregistre()
        setEnregistreLe(ecrit.savedAt ?? new Date().toISOString())
        if (ouvert?.id && enregistre.id === ouvert.id) garder(enregistre)
      }
      relire()
    },
  })
  const modifs = useModification(ed, modification)
  const emission = useEmission({
    ed, compte: artisan.id, ouvert, dejaEmis: courant.emis, documents: courant.documents, modifierDocuments, isPt, emisAilleurs: () => { sortir(); relire() },
  })
  const valider = async () => {
    const oublis = avertissements(ed, isPt)
    if (!await emission.valider() || oublis.length === 0) return
    toast.warning(`${isPt ? 'Documento emitido, mas' : 'Document émis, mais'} ${oublis.join(', ')}.`)
  }

  const quitter = (): boolean => {
    if (modifs.change) {
      setQuestion(true)
      return false
    }
    fermer()
    return true
  }
  useImperativeHandle(ref, () => ({ quitter }))

  const entreeDesGestes = { artisan, documents: courant.documents, changerDocuments: modifierDocuments }
  const gestesDeDevis = useGestesDeDevis({ ...entreeDesGestes, ouvrirEditeur: (doc?: DevisDocument) => { if (doc) ouvrirEditeur(doc as DocumentInitial) } })
  const gestesDeFacture = useGestesDeFacture({ ...entreeDesGestes, ouvrirEditeur: (doc?: PersistedDocument | null) => { if (doc) ouvrirEditeur(doc as DocumentInitial) } })
  const unParUn = useUnParUn()
  const ouvrirLePdf = () => {
    if (!lecture || !courant.doc) void ed.generatePdf('preview')
    else if (genre === 'devis') unParUn(courant.doc as unknown as DevisDocument, gestesDeDevis.apercevoirDevis)
    else unParUn(courant.doc, gestesDeFacture.apercevoirFacture)
  }

  const [depliees, setDepliees] = useState<Readonly<Partial<Record<CleDeSection, boolean>>>>({})
  const etats = etatsDesSections(ed)
  // Dépliée d'office quand il y manque quelque chose à saisir, comme la maquette ; ensuite, le choix de la personne.
  const ouverte = (cle: CleDeSection) => depliees[cle] ?? (etats[cle] === false && !lecture)
  const cadre: Cadre = {
    ed, artisan, droits, documents, lecture, etats, ouverte,
    basculer: (cle) => setDepliees((avant) => ({ ...avant, [cle]: !ouverte(cle) })),
    allerA: (cle) => {
      // Dépliée tout de suite : le défilement vise sa place définitive.
      flushSync(() => setDepliees((avant) => ({ ...avant, [cle]: true })))
      allerALaSection(page.current, cle)
    },
  }
  const points = pointsDeConformite(ed, isPt)
  const phrase = phraseDeLEtat({
    ouvert: courant, genre, peutModifier, modification, avoirPossible: avoirPossible(courant, gestesDeFacture.avoirDe), enregistreLe, isPt,
  })
  return (
    <EcranFinal pret>
      <EnTeteEditeur
        ouvert={courant} genre={genre} phrase={phrase} rubrique={rubrique} aller={aller} quitter={quitter} lectureSeule={!peutModifier} isPt={isPt}
        modifier={lecture && modifiable ? () => setModifie(true) : undefined}
        dupliquer={lecture && peutModifier && genre === 'devis' && courant.doc ? () => gestesDeDevis.dupliquer(courant.doc as unknown as DevisDocument) : undefined}
        avoir={lecture && genre === 'facture' && <BoutonAvoir ouvert={courant} gestes={gestesDeFacture} droits={droits} isPt={isPt} />}
      />
      <IndicateursEditeur ed={ed} ouvert={courant} points={points} isPt={isPt} />
      {!lecture && <Etapes cadre={cadre} isPt={isPt} />}
      <CadreDeLEditeur value={cadre}>
        <div className={classes('oc-ed oc-novo', lecture && 'oc-ro')} ref={page}>
          <fieldset className="oc-main" disabled={lecture}><Sections /></fieldset>
          <aside className="oc-side"><Cote ouvrirLePdf={ouvrirLePdf} /></aside>
        </div>
      </CadreDeLEditeur>
      <BarreDuBas ed={ed} ouvert={courant} lecture={lecture} manquants={points.filter(({ ok }) => !ok).length} isPt={isPt}>
        {!lecture && <BoutonsDeSaisie ed={ed} modification={modification} valider={() => { void valider() }} isPt={isPt} />}
        {lecture && genre === 'devis' && <SuitesDuDevis ouvert={courant} gestes={gestesDeDevis} droits={droits} isPt={isPt} />}
        {lecture && genre === 'facture' && <SuitesDeLaFacture ouvert={courant} gestes={gestesDeFacture} droits={droits} isPt={isPt} />}
      </BarreDuBas>
      <FenetreDeRentabilite ed={ed} />
      {question && (
        <Fenetre
          suppression avecAnnuler icone={LogOut} couleur="r" ecran={mot(isPt, 'Orçamentos', 'Devis')} titre={mot(isPt, 'Sair sem guardar?', 'Quitter sans enregistrer ?')}
          action={mot(isPt, 'Sair sem guardar', 'Quitter sans enregistrer')} fermer={() => setQuestion(false)} valider={() => { fermer() }}
        >
          <p className="dlg-p">{mot(isPt, 'As alterações deste orçamento não foram guardadas.', "Les changements de ce devis n'ont pas été enregistrés.")}</p>
        </Fenetre>
      )}
    </EcranFinal>
  )
}
