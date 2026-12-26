'use client'

import { useMemo, useRef, useState } from 'react'
import { Download, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { cleDocumentBtp, useRechercheDocuments, useSelectionDocuments, useTelechargementGroupe } from '@/components/dashboard/documents/OutilsListeDocuments'
import { useFactures, type EntreeFactures } from '@/hooks/dashboard/useFactures'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { documentsLisibles, estBrouillon, modifierDocuments, suivreFactures, type Facture, type FactureSuivie } from '@/lib/btp/factures'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import type { ChampRecherche } from '@/lib/documents/recherche-documents'
import { useTranslation } from '@/lib/i18n/context'
import type { SavedDocument } from '@/lib/types'
import { BarreOutils, Filtres, Recherche } from '../commun/BarreOutils'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { rendreLeFocus } from '../commun/focus'
import { donneeOuManque, estManque, phraseDuManque } from '../commun/manque'
import { ecrireOuRien, NON_ENREGISTRE } from '../commun/stockage'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { FenetreAcompte } from './FenetreAcompte'
import { FenetreAvoir } from './FenetreAvoir'
import { FenetrePaiement } from './FenetrePaiement'
import { FenetreAnnulation, FenetreBrouillon } from './FenetresDeRetrait'
import { filtrer, type FiltreEtat, type FiltreType } from './filtres'
import { IndicateursFactures } from './IndicateursFactures'
import { seSupprime } from './libelles'
import { ListeDesFactures, montantTtc } from './ListeDesFactures'

type FacturesFinalProps = EntreeEcran & EntreeFacturation & {
  modifierDocuments: (maj: (documents: SavedDocument[]) => SavedDocument[]) => void
  /** Ouvre l'éditeur : vide, ou sur un brouillon. */
  ouvrirEditeur: EntreeFactures['openFactureForm']
}

/** Champs que la ligne montre : trouvée par l'un d'eux, une facture n'a pas besoin de dire où. */
const CHAMPS_VISIBLES: ReadonlySet<ChampRecherche> = new Set<ChampRecherche>(['numero', 'client', 'intitule', 'date', 'montant'])

/** Fenêtre ouverte, et sa facture par sa clé : la liste peut changer dessous. */
interface Demande {
  genre: 'paiement' | 'acompte' | 'avoir'
  cle: string
}

/** Écran Factures du design final : la liste, et tout ce qu'une facture émise ou un brouillon permet. */
export default function FacturesFinal({ rubrique, aller, droits, modifierDocuments: changerDocuments, ouvrirEditeur, ...entree }: Readonly<FacturesFinalProps>) {
  const { locale } = useTranslation()
  const isPt = locale === 'pt'
  const { artisan } = entree
  const jour = jourLocal(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const documents = useMemo(() => documentsLisibles(entree.documents), [entree.documents])
  const patienceEpuisee = usePatienceEpuisee()
  const lecture = useFacturation({ ...entree, documents: documents as unknown as SavedDocument[] }, patienceEpuisee)
  const actions = useFactures({
    artisan, savedDocuments: documents, openFactureForm: ouvrirEditeur, orgRole: 'pro_societe', useBtpDesign: true,
    setSavedDocuments: (maj) => changerDocuments((avant) => modifierDocuments(avant, (lus) => (typeof maj === 'function' ? maj(lus) : maj) as Facture[])),
  })
  const factures = actions.factureDocs as Facture[]
  const suivies = useMemo(() => suivreFactures(factures, lecture.facturation.ouvertes, aujourdhui), [factures, lecture.facturation, aujourdhui])

  const [requete, setRequete] = useState('')
  const [type, setType] = useState<FiltreType>('tous')
  const [etat, setEtat] = useState<FiltreEtat>('toutes')
  const [demande, setDemande] = useState<Demande | null>(null)
  const recherche = useRechercheDocuments(factures, requete, locale, CHAMPS_VISIBLES, montantTtc)
  const liste = useMemo(() => {
    const trouvees = new Set(recherche.documents)
    return filtrer(suivies.filter(({ doc }) => trouvees.has(doc)), type, etat, isPt)
  }, [suivies, recherche.documents, type, etat, isPt])
  const affichees = useMemo(() => liste.factures.map(({ doc }) => doc), [liste])
  const selection = useSelectionDocuments(affichees, cleDocumentBtp)
  const pdf = usePdfUnParUn()

  const lisibles = donneeOuManque(droits.ouvre('factures'), lecture.lues || (lecture.surLaCopie && factures.length > 0), suivies)
  const pret = patienceEpuisee || lecture.repondu
  const lectureSeule = !droits.modifie('factures')
  const demander = (genre: Demande['genre']) => ({ doc }: FactureSuivie) => setDemande({ genre, cle: cleDocumentBtp(doc) })
  const ouvrir = ({ doc }: FactureSuivie) => {
    if (estBrouillon(doc) && !lectureSeule) ouvrirEditeur(doc)
    else pdf(doc, actions.apercevoirFacture)
  }
  // L'écran actuel lève sans rien dire quand le navigateur n'enregistre pas : ici, rien n'est montré comme fait.
  const enregistrerIci = (ecrire: () => void) => ecrireOuRien([`fixit_documents_${artisan?.id}`, `fixit_drafts_${artisan?.id}`], ecrire)
  const noterLEnvoi = (noter: () => void) => {
    if (!enregistrerIci(noter)) toast.error(NON_ENREGISTRE[isPt ? 'pt' : 'fr'])
  }
  // Sans destinataire, un message ouvert ne prouve aucun envoi : l'état et la date d'envoi ne bougent pas.
  const ecrireAuClient = (doc: Facture) => {
    if (doc.clientEmail?.trim()) noterLEnvoi(() => actions.envoyerEmail(doc))
    else actions.ouvrirEmail({ ...doc, clientEmail: '' })
  }
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Faturas' : 'Factures'} sousTitre={isPt ? 'Situações, adiantamentos, saldo' : 'Situations, acomptes, solde'} rubrique={rubrique} aller={aller}
        lectureSeule={lectureSeule}
        actions={(
          <>
            <Telechargements artisan={artisan} affichees={affichees} cochees={selection.selectionnes(factures)} decocher={selection.vider} />
            {!lectureSeule && (
              <button type="button" className="btn btn-y" onClick={() => ouvrirEditeur()}><Plus className="i" aria-hidden="true" />{isPt ? 'Nova fatura' : 'Nouvelle facture'}</button>
            )}
          </>
        )}
      />
      {!pret && <EnLecture />}
      {pret && <IndicateursFactures chiffres={estManque(lisibles) ? lisibles : { facturation: lecture.facturation, factures: lisibles, aujourdhui }} />}
      {pret && estManque(lisibles) && <article className="card"><p className="vazio">{phraseDuManque(lisibles, isPt)}</p></article>}
      {pret && !estManque(lisibles) && (
        <>
          <BarreOutils>
            <Recherche
              classe="oc-q" libelle={isPt ? 'Pesquisar uma fatura' : 'Rechercher une facture'} valeur={requete} onChanger={setRequete}
              invite={isPt ? 'Pesquisar: cliente, obra, rua, n.º, linha…' : 'Rechercher\u00a0: client, chantier, rue, n°, ligne…'}
            />
          </BarreOutils>
          <div className="ft-chips">
            <Filtres libelle={isPt ? 'Tipo' : 'Type'} choix={liste.types} actif={type} onChoisir={setType} />
            <Filtres libelle={isPt ? 'Estado' : 'Statut'} choix={liste.etats} actif={etat} onChoisir={setEtat} />
          </div>
          <ListeDesFactures
            factures={liste.factures} filtre={[requete, type, etat].join('|')} indiceDe={recherche.indiceDe} selection={selection} lectureSeule={lectureSeule}
            avoirDe={actions.avoirDe} ouvrir={ouvrir} vide={isPt ? 'Nenhuma fatura encontrada' : 'Aucune facture trouvée'}
            gestes={{
              envoyee: ({ doc }) => noterLEnvoi(() => actions.marquerEnvoyee(doc)),
              email: ({ doc }) => ecrireAuClient(doc),
              telecharger: ({ doc }) => pdf(doc, actions.telechargerFacture),
              payer: demander('paiement'), acompte: demander('acompte'), avoir: demander('avoir'),
              retirer: ({ doc }) => (seSupprime(doc) ? actions.setPendingDraftDelete(doc) : actions.demanderAnnulation(doc)),
            }}
          />
        </>
      )}
      <FenetreDemandee
        demande={demande} suivies={suivies} factures={factures} actions={actions} artisan={artisan}
        // Une réponse tardive ne ferme que sa propre fenêtre, pas celle ouverte depuis sur une autre facture.
        fermer={() => setDemande((ouverte) => (ouverte === demande ? null : ouverte))}
      />
      {actions.cancellingDoc && (
        <FenetreAnnulation facture={actions.cancellingDoc as Facture} annulee={actions.noterAnnulation} fermer={() => actions.setCancellingDoc(null)} />
      )}
      {actions.pendingDraftDelete && (
        <FenetreBrouillon
          brouillon={actions.pendingDraftDelete as Facture} supprimer={() => enregistrerIci(actions.confirmPendingDraftDelete)} fermer={() => actions.setPendingDraftDelete(null)}
        />
      )}
    </EcranFinal>
  )
}

/** Un PDF par facture à la fois : un double clic n'ouvre pas deux onglets et ne télécharge pas deux fichiers. */
function usePdfUnParUn() {
  const enCours = useRef(new Set<string>())
  return (doc: Facture, produire: (doc: Facture) => Promise<void>) => {
    const cle = cleDocumentBtp(doc)
    if (enCours.current.has(cle)) return
    enCours.current.add(cle)
    void produire(doc).finally(() => enCours.current.delete(cle))
  }
}

interface FenetreDemandeeProps {
  demande: Demande | null
  suivies: readonly FactureSuivie[]
  factures: Facture[]
  actions: ReturnType<typeof useFactures>
  artisan: EntreeFactures['artisan']
  fermer: () => void
}

/** Fenêtre d'une facture de la liste ; rien si elle l'a quittée. */
function FenetreDemandee({ demande, suivies, factures, actions, artisan, fermer }: Readonly<FenetreDemandeeProps>) {
  const { locale } = useTranslation()
  const facture = demande && suivies.find(({ doc }) => cleDocumentBtp(doc) === demande.cle)
  if (!facture) return null
  const { doc } = facture
  if (demande.genre === 'paiement') return <FenetrePaiement facture={facture} factures={factures} enregistrer={actions.enregistrerPaiements} fermer={fermer} />
  if (demande.genre === 'avoir') return <FenetreAvoir numero={doc.docNumber} preparer={(avoir) => actions.preparerAvoir(doc, avoir)} fermer={fermer} />
  return (
    <FenetreAcompte
      facture={doc} factures={factures} acomptes={actions.acomptesEmisSur(doc.docNumber) as Facture[]} langue={langueDocumentsBtp(artisan, locale)}
      emettre={(acompte) => actions.emettreAcompte(doc, acompte)} fermer={fermer}
    />
  )
}

interface TelechargementsProps {
  artisan: EntreeFactures['artisan']
  affichees: readonly Facture[]
  cochees: readonly Facture[]
  decocher: () => void
}

/** « Tout télécharger » : les factures affichées, ou celles qui sont cochées, en un seul fichier. */
function Telechargements({ artisan, affichees, cochees, decocher }: Readonly<TelechargementsProps>) {
  const { t, locale } = useTranslation()
  const texte = (cle: string) => t(`proDash.documentsListe.${cle}`)
  const { progression, telecharger, annuler } = useTelechargementGroupe({ artisan, locale, t, useBtpDesign: true, nomListe: texte('archiveFactures') })
  const bouton = useRef<HTMLButtonElement>(null)
  const aTelecharger = cochees.length > 0 ? cochees : affichees

  const lancer = async () => {
    const complet = await telecharger(aTelecharger)
    if (complet && cochees.length > 0) decocher()
    // Grisé pendant la préparation, le bouton a perdu le focus, ou « Annuler » a disparu avec lui.
    if (document.activeElement === document.body) rendreLeFocus(bouton.current)
  }
  let libelle = texte('toutTelecharger')
  if (progression) libelle = `${texte('preparation')} ${progression.faits}/${progression.total}`
  else if (cochees.length > 0) libelle = `${texte('telechargerSelection')} (${cochees.length})`
  return (
    <>
      <button
        type="button" className="btn" ref={bouton} title={texte(cochees.length > 0 ? 'titreSelection' : 'titreToutTelecharger')} aria-busy={progression !== null}
        disabled={progression !== null || aTelecharger.length === 0} onClick={() => { void lancer() }}
      >
        <Download className="i" aria-hidden="true" />{libelle}
      </button>
      {progression && progression.total > 1 && (
        <button type="button" className="btn" disabled={progression.annulationDemandee === true} onClick={annuler}>
          <X className="i" aria-hidden="true" />{texte(progression.annulationDemandee ? 'annulationEnCours' : 'annuler')}
        </button>
      )}
      {!progression && cochees.length > 0 && (
        <button type="button" className="btn" onClick={() => { bouton.current?.focus(); decocher() }}><X className="i" aria-hidden="true" />{texte('deselectionner')}</button>
      )}
    </>
  )
}
