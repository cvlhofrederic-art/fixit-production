'use client'

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { useRechercheDocuments, useSelectionDocuments } from '@/components/dashboard/documents/OutilsListeDocuments'
import type { EntreeFactures, Factures } from '@/hooks/dashboard/useFactures'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { documentsLisibles, suivreFactures, type Facture, type FactureSuivie } from '@/lib/btp/factures'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import type { ChampRecherche } from '@/lib/documents/recherche-documents'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { useTranslation } from '@/lib/i18n/context'
import { faturacaoInvoiceXpress } from '@/lib/invoicexpress/societes'
import type { SavedDocument } from '@/lib/types'
import { BarreOutils, Filtres, Recherche } from '../commun/BarreOutils'
import { cleDuDocument } from '../commun/cleDuDocument'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { FenetreAnnulation, FenetreBrouillon } from '../commun/FenetresDeRetrait'
import { donneeOuManque, estManque, phraseDuManque } from '../commun/manque'
import { Telechargements, useUnParUn } from '../commun/Telechargements'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { FenetreAcompte } from './FenetreAcompte'
import { FenetreAvoir } from './FenetreAvoir'
import { FenetrePaiement } from './FenetrePaiement'
import { filtrer, type FiltreEtat, type FiltreType } from './filtres'
import { IndicateursFactures } from './IndicateursFactures'
import { seSupprime } from './libelles'
import { ListeDesFactures, montantTtc } from './ListeDesFactures'
import { useGestesDeFacture } from './useGestesDeFacture'

type FacturesFinalProps = EntreeEcran & EntreeFacturation & {
  modifierDocuments: (maj: (documents: SavedDocument[]) => SavedDocument[]) => void
  /** Ouvre l'éditeur : vide, sur un brouillon, ou en lecture sur une facture émise. */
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
  const actions = useGestesDeFacture({ artisan, documents, changerDocuments, ouvrirEditeur })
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
  const selection = useSelectionDocuments(affichees, cleDuDocument)
  const pdf = useUnParUn()

  const lisibles = donneeOuManque(droits.ouvre('factures'), lecture.lues || (lecture.surLaCopie && factures.length > 0), suivies)
  const pret = patienceEpuisee || lecture.repondu
  const lectureSeule = !droits.modifie('factures')
  const demander = (genre: Demande['genre']) => ({ doc }: FactureSuivie) => setDemande({ genre, cle: cleDuDocument(doc) })
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Faturas' : 'Factures'} sousTitre={isPt ? 'Situações, adiantamentos, saldo' : 'Situations, acomptes, solde'} rubrique={rubrique} aller={aller}
        lectureSeule={lectureSeule}
        actions={(
          <>
            <Telechargements archive="archiveFactures" artisan={artisan} affichees={affichees} cochees={selection.selectionnes(factures)} decocher={selection.vider} />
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
            sansAcompte={faturacaoInvoiceXpress(idFicheDocuments(artisan))}
            avoirDe={actions.avoirDe} ouvrir={({ doc }) => ouvrirEditeur(doc)} vide={isPt ? 'Nenhuma fatura encontrada' : 'Aucune facture trouvée'}
            gestes={{
              envoyee: ({ doc }) => actions.noterLEnvoi(() => actions.marquerEnvoyee(doc)),
              email: ({ doc }) => actions.ecrireAuClient(doc),
              telecharger: ({ doc }) => pdf(doc, actions.telechargerFacture),
              payer: demander('paiement'), acompte: demander('acompte'), avoir: demander('avoir'),
              retirer: ({ doc }) => (seSupprime(doc) ? actions.setPendingDraftDelete(doc) : actions.demanderAnnulation(doc)),
            }}
          />
        </>
      )}
      <FenetreDemandee
        demande={demande} suivies={suivies} factures={factures} artisan={artisan} actions={actions}
        // Une réponse tardive ne ferme que sa propre fenêtre, pas celle ouverte depuis sur une autre facture.
        fermer={() => setDemande((ouverte) => (ouverte === demande ? null : ouverte))}
      />
      {actions.cancellingDoc && (
        <FenetreAnnulation genre="facture" document={actions.cancellingDoc} annule={actions.noterAnnulation} fermer={() => actions.setCancellingDoc(null)} />
      )}
      {actions.pendingDraftDelete && (
        <FenetreBrouillon
          genre="facture" brouillon={actions.pendingDraftDelete as Facture} supprimer={() => actions.enregistrerIci(actions.confirmPendingDraftDelete)} fermer={() => actions.setPendingDraftDelete(null)}
        />
      )}
    </EcranFinal>
  )
}

interface FenetreDemandeeProps {
  demande: Demande | null
  suivies: readonly FactureSuivie[]
  factures: Facture[]
  actions: Factures
  artisan: EntreeFactures['artisan']
  fermer: () => void
}

/** Fenêtre d'une facture de la liste ; rien si elle l'a quittée. */
function FenetreDemandee({ demande, suivies, factures, actions, artisan, fermer }: Readonly<FenetreDemandeeProps>) {
  const { locale } = useTranslation()
  const facture = demande && suivies.find(({ doc }) => cleDuDocument(doc) === demande.cle)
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
