'use client'

import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { LogOut } from 'lucide-react'
import { toast } from 'sonner'
import type { DocumentInitial, PropsEditeurDevis } from '@/hooks/dashboard/devis-btp/types'
import { useEditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { estBrouillon, type Facture } from '@/lib/btp/factures'
import type { PersistedDocument } from '@/lib/documents/liste-factures'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import { useLocale } from '@/lib/i18n/context'
import type { SavedDocument } from '@/lib/types'
import { classes } from '../commun/classes'
import { EcranFinal, type EntreeEcran } from '../commun/EcranFinal'
import { Fenetre } from '../commun/Fenetre'
import { rendreLeFocus } from '../commun/focus'
import { useUnParUn } from '../commun/Telechargements'
import { documentsDuNavigateur } from '../commun/uneSeuleEmission'
import { useRetourFerme } from '../commun/useRetourFerme'
import { laisserSortir, useSortieGardee } from '../commun/sortieGardee'
import { useGestesDeDevis } from '../devis/useGestesDeDevis'
import { useGestesDeFacture } from '../factures/useGestesDeFacture'
import { allerALaSection } from './allerALaSection'
import { BarreDuBas, BoutonsDeSaisie } from './BarreDuBas'
import { CadreDeLEditeur, type Cadre, type CleDeSection } from './cadre'
import { mot } from './chiffres'
import { avecLaCopie } from './copieDuNavigateur'
import { Cote } from './cote/Cote'
import { depassePar } from './depasse'
import { useDocumentOuvert, type DocumentOuvert } from './documentOuvert'
import { EnTeteEditeur, phraseDeLEtat } from './EnTeteEditeur'
import { Etapes } from './Etapes'
import { avertissements, etatsDesSections, pointsDeConformite } from './etats'
import { FenetreDeRentabilite } from './FenetreDeRentabilite'
import { IndicateursEditeur } from './IndicateursEditeur'
import { Sections } from './sections/Sections'
import { BoutonAvoir, SuitesDeLaFacture, SuitesDuDevis } from './Suites'
import { DEJA_EMIS, useEmission } from './useEmission'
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
  /** Le bouton de l'assistant laisse libre cette hauteur, en bas de l'écran. */
  degagerLeBas: (hauteur: number) => void
}

/** Rend faux si l'éditeur reste ouvert : une question est posée avant de perdre des changements. `suite` : où l'on allait. */
interface Poignee { quitter: (suite?: () => void) => boolean }

/**
 * Éditeur de devis et de factures (Orçamentos, Faturas) du design final. Le Retour du navigateur se règle ici, au-dessus
 * de la clé : un éditeur qui en remplace un autre ne doit pas quitter l'entrée d'historique qu'ils partagent.
 */
export default function EditeurFinal({ cle, ...entree }: Readonly<EditeurFinalProps>) {
  const editeur = useRef<Poignee>(null)
  const [depart, setDepart] = useState({ version: 0, enSaisie: false })
  useRetourFerme(true, () => editeur.current?.quitter())
  useSortieGardee((suite) => editeur.current?.quitter(suite) === false)
  const repartirDe = (doc: DocumentInitial, enSaisie = false) => {
    entree.garder(doc)
    setDepart(({ version }) => ({ version: version + 1, enSaisie }))
  }
  return <Editeur key={`${cle}-${depart.version}`} ref={editeur} enSaisie={depart.enSaisie} repartirDe={repartirDe} {...entree} />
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

type EntreeEditeur = Omit<EditeurFinalProps, 'cle'> & {
  ref: Ref<Poignee>
  /** Devis envoyé, ouvert tout de suite à la saisie. */
  enSaisie: boolean
  /** Recommence l'éditeur sur cette version du document ouvert. */
  repartirDe: (document: DocumentInitial, enSaisie?: boolean) => void
}

/** « Marquer envoyée » laisse à d'anciens brouillons leur numéro provisoire : ils se remplissent, sans brouillon automatique. */
const envoyeSansNumero = (ouvert: DocumentInitial | null): boolean => !['', 'brouillon', 'draft'].includes((ouvert as { status?: string } | null)?.status ?? '')

/**
 * Version enregistrée qui remplace ce qui est à l'écran : brouillon émis dans un autre onglet, ou par une validation quittée
 * avant sa réponse ; devis envoyé dont la réponse arrive pendant qu'on le corrige. Ce qui est à l'écran ne doit plus s'écrire.
 */
function versionQuiPrime(courant: ReturnType<typeof useDocumentOuvert>, charge: boolean, chargeEmis: boolean, modifie: boolean, ecrit: string | undefined) {
  if (charge && !chargeEmis && courant.emis) return courant.doc
  // Un document émis, seulement lu, suit la liste : rien ne s'écrit.
  return chargeEmis && !modifie ? null : depassePar(ecrit, chargeEmis, courant.documents)
}

function Editeur({ genre, ouvert = null, garder, enSaisie, repartirDe, ouvrirEditeur, documents, modifierDocuments, fermer, artisan, services, bookings, droits, rubrique, aller, degagerLeBas, ref }: Readonly<EntreeEditeur>) {
  const isPt = useLocale() === 'pt'
  const affiche = useAffiche()
  const page = useRef<HTMLDivElement>(null)
  const courant = useDocumentOuvert(genre, ouvert, documents)
  const ecran = genre === 'devis' ? 'devis' : 'factures'
  const peutModifier = droits.modifie(ecran)
  const [modifie, setModifie] = useState(enSaisie)
  // La liste peut savoir émis un document chargé ici en brouillon : c'est ce qui est chargé qui porte le numéro, ou non.
  const chargeEmis = ouvert !== null && !estBrouillon(ouvert as unknown as Facture)
  // Tant que le client n'a pas répondu, un devis envoyé se corrige, comme dans l'écran actuel.
  const modifiable = peutModifier && chargeEmis && !courant.annule && courant.devis?.etat === 'envoye'
  const modification = modifie && modifiable
  // Identifiant sous lequel l'éditeur écrit : un document neuf n'en a un qu'à son premier brouillon.
  const [ecrit, setEcrit] = useState(ouvert?.id)
  const depasse = versionQuiPrime(courant, ouvert !== null, chargeEmis, modifie, ecrit)
  const lecture = !peutModifier || depasse !== null || (courant.emis && !modification)
  const [enregistreLe, setEnregistreLe] = useState<string | null>(courant.emis ? null : courant.doc?.savedAt ?? null)
  // Où l'on allait quand la question de quitter s'est posée ; nul sans question.
  const [question, setQuestion] = useState<{ suite: () => void } | null>(null)

  const relire = useCallback(() => modifierDocuments((avant) => avecLaCopie(avant, artisan.id)), [modifierDocuments, artisan.id])
  const sortir = () => { if (affiche.current) fermer() }
  const reprendre = (id: string) => {
    setEcrit(id)
    relire()
  }
  const ecritAilleurs = (id: string): boolean => {
    const depassee = depassePar(id, chargeEmis, documentsDuNavigateur(artisan.id)) !== null
    if (depassee) reprendre(id)
    return depassee
  }
  const ed = useEditeurDevisBtp({
    artisan, services, bookings, initialDocType: genre, initialData: ouvert ?? undefined, lecture, garderEnQuittant: true, ecritAilleurs,
    onBack: () => { sortir(); relire() },
    // Appelé aussi par le brouillon automatique, et par celui qui part à la fermeture : là, un autre document est
    // peut-être déjà ouvert, et celui-ci ne doit pas prendre sa place.
    onSave: (enregistre) => {
      const ecrit = enregistre as { status?: string; savedAt?: string }
      emission.noter(ecrit)
      if (affiche.current) {
        modifs.noterEnregistre()
        setEcrit(enregistre.id)
        setEnregistreLe(ecrit.savedAt ?? new Date().toISOString())
        if (ouvert?.id && enregistre.id === ouvert.id) garder(enregistre)
      }
      relire()
    },
  })
  // « Nouveau devis », « Modifier » ou une ligne de la liste : le bouton cliqué a disparu avec son écran. Le clavier part de
  // l'éditeur, et de la liste au retour, au lieu du haut de la page.
  useEffect(() => {
    rendreLeFocus(null)
    return () => rendreLeFocus(null)
  }, [lecture])
  const modifs = useModification(ed, modification || (!lecture && envoyeSansNumero(ouvert)))
  const emission = useEmission({
    ed, compte: artisan.id, ouvert, dejaEmis: chargeEmis, documents: courant.documents, modifierDocuments, isPt, emisAilleurs: reprendre,
  })

  // Ce qui est à l'écran n'a ni le numéro ni le contenu envoyés au client : l'éditeur repart de la version enregistrée.
  const montrerLaVersionEnregistree = useEffectEvent(() => {
    if (!depasse) return
    const { docNumber, docType } = depasse
    const emis = isPt
      ? `Este documento já foi emitido com o n.º ${docNumber}: esta é a versão emitida. O que escreveu depois não está incluído.`
      : `Ce document a déjà été émis sous le n° ${docNumber} : voici la version émise. Ce que vous avez saisi depuis n'y est pas.`
    const repondu = isPt
      ? `O estado do orçamento ${docNumber} mudou entretanto: já não pode ser alterado. As suas últimas alterações não foram guardadas.`
      : `L'état du devis ${docNumber} a changé entre-temps : il ne peut plus être modifié. Vos derniers changements n'ont pas été enregistrés.`
    toast.warning(chargeEmis ? repondu : emis, { id: DEJA_EMIS })
    // Devis devenu facture dans cet éditeur : la facture émise se lit dans l'écran Factures.
    if ((docType === 'devis') === (genre === 'devis')) repartirDe(depasse as unknown as DocumentInitial)
    else fermer()
  })
  const aRepartir = depasse !== null
  useEffect(() => { if (aRepartir) montrerLaVersionEnregistree() }, [aRepartir])
  const valider = async () => {
    const oublis = avertissements(ed, isPt)
    if (!await emission.valider() || oublis.length === 0) return
    toast.warning(`${isPt ? 'Documento emitido, mas' : 'Document émis, mais'} ${oublis.join(', ')}.`)
  }

  const quitter = (suite?: () => void): boolean => {
    if (modifs.change) {
      setQuestion({ suite: suite ?? fermer })
      return false
    }
    if (!suite) fermer()
    return true
  }
  const modifier = () => {
    // La liste a pu avancer depuis l'ouverture (envoi noté, autre onglet) : on corrige la dernière version, pas celle d'avant.
    if (!courant.doc || JSON.stringify(courant.doc) === JSON.stringify(ouvert)) setModifie(true)
    else repartirDe(courant.doc as unknown as DocumentInitial, true)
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
    ed, artisan, droits, documents, doc: courant.doc, lecture, etats, ouverte,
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
        ouvert={courant} genre={genre} phrase={phrase} rubrique={rubrique} aller={aller} quitter={() => { quitter() }} lectureSeule={!peutModifier} isPt={isPt}
        modifier={lecture && modifiable ? modifier : undefined}
        dupliquer={lecture && peutModifier && genre === 'devis' && courant.doc ? () => gestesDeDevis.dupliquer(courant.doc as unknown as DevisDocument) : undefined}
        avoir={lecture && genre === 'facture' && <BoutonAvoir ouvert={courant} gestes={gestesDeFacture} droits={droits} isPt={isPt} />}
      />
      <IndicateursEditeur ed={ed} artisan={artisan} droits={droits} ouvert={courant} points={points} isPt={isPt} />
      {!lecture && <Etapes cadre={cadre} isPt={isPt} />}
      <CadreDeLEditeur value={cadre}>
        {/* Pendant la validation, le document est déjà parti : une saisie de plus serait perdue sans être vue. */}
        <div className={classes('oc-ed oc-novo', lecture && 'oc-ro')} ref={page} inert={ed.saving}>
          <fieldset className="oc-main" disabled={lecture}><Sections /></fieldset>
          <aside className="oc-side"><Cote ouvrirLePdf={ouvrirLePdf} /></aside>
        </div>
      </CadreDeLEditeur>
      <BarreDuBas ed={ed} ouvert={courant} lecture={lecture} degagerLeBas={degagerLeBas} manquants={points.filter(({ ok }) => !ok).length} isPt={isPt}>
        {!lecture && <BoutonsDeSaisie ed={ed} modification={modification} valider={() => { void valider() }} isPt={isPt} />}
        {lecture && genre === 'devis' && <SuitesDuDevis ouvert={courant} gestes={gestesDeDevis} droits={droits} isPt={isPt} />}
        {lecture && genre === 'facture' && <SuitesDeLaFacture ouvert={courant} gestes={gestesDeFacture} droits={droits} isPt={isPt} />}
      </BarreDuBas>
      <FenetreDeRentabilite ed={ed} />
      {question && (
        <Fenetre
          suppression avecAnnuler icone={LogOut} couleur="r" ecran={genre === 'devis' ? mot(isPt, 'Orçamentos', 'Devis') : mot(isPt, 'Faturas', 'Factures')} titre={mot(isPt, 'Sair sem guardar?', 'Quitter sans enregistrer ?')}
          action={mot(isPt, 'Sair sem guardar', 'Quitter sans enregistrer')} fermer={() => setQuestion(null)} valider={() => { laisserSortir(question.suite) }}
        >
          <p className="dlg-p">{mot(isPt, 'As últimas alterações não foram guardadas.', "Vos derniers changements n'ont pas été enregistrés.")}</p>
        </Fenetre>
      )}
    </EcranFinal>
  )
}
