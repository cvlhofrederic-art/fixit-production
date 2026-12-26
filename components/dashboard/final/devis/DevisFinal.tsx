'use client'

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useRechercheDocuments, useSelectionDocuments } from '@/components/dashboard/documents/OutilsListeDocuments'
import { useDevis, type Devis } from '@/hooks/dashboard/useDevis'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { estGagne, suivreDevis, texteDe, type DevisSuivi } from '@/lib/btp/devis'
import { documentsLisibles, modifierDocuments, type Facture } from '@/lib/btp/factures'
import { chiffresDesDevis } from '@/lib/btp/statistiques'
import type { DevisDocument, FiltreStatutDevis } from '@/lib/documents/liste-devis'
import type { ChampRecherche } from '@/lib/documents/recherche-documents'
import { useTranslation } from '@/lib/i18n/context'
import { docRevenueHT } from '@/lib/stats-doc-total'
import type { SavedDocument } from '@/lib/types'
import { BarreOutils, Filtres, Recherche } from '../commun/BarreOutils'
import { cleDuDocument } from '../commun/cleDuDocument'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { FenetreAnnulation, FenetreBrouillon } from '../commun/FenetresDeRetrait'
import { donneeOuManque, estManque, phraseDuManque } from '../commun/manque'
import { ecrireOuRien, NON_ENREGISTRE } from '../commun/stockage'
import { Telechargements, useUnParUn } from '../commun/Telechargements'
import { uneSeuleEmission } from '../commun/uneSeuleEmission'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { useObras } from '../commun/useObras'
import { FenetreFacturer } from './FenetreFacturer'
import { FenetreRefus } from './FenetreRefus'
import { filtrer } from './filtres'
import { IndicateursDevis } from './IndicateursDevis'
import { ListeDesDevis } from './ListeDesDevis'
import { useMotifsDeRefus } from './useMotifsDeRefus'

type DevisFinalProps = EntreeEcran & EntreeFacturation & {
  modifierDocuments: (maj: (documents: SavedDocument[]) => SavedDocument[]) => void
  /** Ouvre l'éditeur : vide, sur un devis de la liste, ou sur sa copie. */
  ouvrirEditeur: (devis?: DevisDocument) => void
}

/** Champs que la ligne montre : trouvé par l'un d'eux, un devis n'a pas besoin de dire où. */
const CHAMPS_VISIBLES: ReadonlySet<ChampRecherche> = new Set<ChampRecherche>(['numero', 'client', 'intitule', 'date', 'montant'])
const montantDe = (doc: DevisDocument): number => docRevenueHT(doc)

/** Fenêtre ouverte, et son devis par sa clé : la liste peut changer dessous. */
interface Demande {
  genre: 'refus' | 'facture'
  cle: string
}

/** Écran Devis (Orçamentos) du design final : la liste, et tout ce qu'un devis émis ou un brouillon permet. */
export default function DevisFinal({ rubrique, aller, droits, modifierDocuments: changerDocuments, ouvrirEditeur, ...entree }: Readonly<DevisFinalProps>) {
  const { locale } = useTranslation()
  const isPt = locale === 'pt'
  const { artisan } = entree
  const jour = jourLocal(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const documents = useMemo(() => documentsLisibles(entree.documents), [entree.documents])
  const patienceEpuisee = usePatienceEpuisee()
  const lecture = useFacturation({ ...entree, documents: documents as unknown as SavedDocument[] }, patienceEpuisee)
  const { numeros: chantiers } = useObras({ artisan, droits })
  const actions = useDevis({
    artisan, savedDocuments: documents as unknown as DevisDocument[], ouvrirEditeur, orgRole: 'pro_societe', useBtpDesign: true, copieFacultative: true,
    setSavedDocuments: (maj) => changerDocuments((avant) => modifierDocuments(avant, (lus) => {
      const devis = lus as unknown as DevisDocument[]
      return (typeof maj === 'function' ? maj(devis) : maj) as unknown as Facture[]
    })),
  })
  const { devisDocs } = actions
  const emettre = (devis: DevisDocument, envoyer: () => Promise<boolean>) => uneSeuleEmission({
    compte: artisan.id, parent: devis, connus: documents as unknown as DevisDocument[], langue: isPt ? 'pt' : 'fr',
    ajouter: (emis) => changerDocuments((avant) => [...avant, ...emis as unknown as SavedDocument[]]),
  }, envoyer)
  const suivis = useMemo(() => suivreDevis(devisDocs, aujourdhui), [devisDocs, aujourdhui])
  const bilan = useMemo(() => chiffresDesDevis(documents, [aujourdhui]).parMois[0], [documents, aujourdhui])
  const pret = patienceEpuisee || lecture.repondu
  // Une seule lecture : la copie de ce navigateur, montrée d'abord à la page, n'a pas toujours les mêmes refus que la base.
  const refuses = pret ? suivis.filter(({ etat }) => etat === 'refuse') : []
  const motifs = useMotifsDeRefus(artisan, refuses.map(({ doc }) => doc.docNumber ?? '').filter(Boolean))

  const [requete, setRequete] = useState('')
  const [filtre, setFiltre] = useState<FiltreStatutDevis>('tous')
  const [demande, setDemande] = useState<Demande | null>(null)
  const recherche = useRechercheDocuments(devisDocs, requete, locale, CHAMPS_VISIBLES, montantDe)
  const liste = useMemo(() => {
    const trouves = new Set(recherche.documents)
    return filtrer(suivis.filter(({ doc }) => trouves.has(doc)), filtre, isPt)
  }, [suivis, recherche.documents, filtre, isPt])
  const affiches = useMemo(() => liste.devis.map(({ doc }) => doc), [liste])
  const selection = useSelectionDocuments(affiches, cleDuDocument)
  const unParUn = useUnParUn()

  // Les factures disent si un devis est déjà facturé : elles arrivent avec les devis, dans la même lecture.
  // Sur la copie de ce navigateur, une liste sans aucun devis ne prouve rien : elle peut être incomplète.
  const lisibles = donneeOuManque(droits.ouvre('devis'), lecture.surLaCopie ? devisDocs.length > 0 : lecture.lues, suivis)
  const modifier = droits.modifie('devis')
  // L'écran actuel lève sans rien dire quand le navigateur n'enregistre pas : ici, rien n'est montré comme fait.
  const enregistrerIci = (ecrire: () => void) => ecrireOuRien([`fixit_documents_${artisan.id}`, `fixit_drafts_${artisan.id}`], ecrire)
  const demander = (genre: Demande['genre']) => ({ doc }: DevisSuivi) => {
    // Le motif ne se demande pas pour un refus qui ne partirait pas : deux devis portent ce numéro.
    if (genre === 'refus' && actions.refuserLeChangementDeStatut(doc)) return
    setDemande({ genre, cle: cleDuDocument(doc) })
  }
  // Un brouillon n'a rien à envoyer : il s'émet dans l'éditeur. Sans destinataire, un message ouvert ne prouve aucun
  // envoi : l'état et la date d'envoi ne bougent pas.
  const ecrireAuClient = ({ doc, etat }: DevisSuivi) => {
    if (etat === 'brouillon') ouvrirEditeur(doc)
    else if (!texteDe(doc.clientEmail)) actions.ouvrirEmail({ ...doc, clientEmail: '' })
    else if (!enregistrerIci(() => actions.envoyerEmail(doc))) toast.error(NON_ENREGISTRE[isPt ? 'pt' : 'fr'])
  }
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Orçamentos' : 'Devis'} rubrique={rubrique} aller={aller} lectureSeule={!modifier}
        sousTitre={isPt ? 'Crie, emita, acompanhe e fature os orçamentos da empresa.' : "Créez, émettez, suivez et facturez les devis de l'entreprise."}
        actions={(
          <>
            <Telechargements archive="archiveDevis" artisan={artisan} affichees={affiches} cochees={selection.selectionnes(devisDocs)} decocher={selection.vider} />
            {modifier && (
              <button type="button" className="btn btn-y" onClick={() => ouvrirEditeur()}><Plus className="i" aria-hidden="true" />{isPt ? 'Criar um orçamento' : 'Créer un devis'}</button>
            )}
          </>
        )}
      />
      {!pret && <EnLecture />}
      {pret && <IndicateursDevis chiffres={estManque(lisibles) ? lisibles : { devis: lisibles, bilan, motifs, aujourdhui }} />}
      {pret && estManque(lisibles) && <article className="card"><p className="vazio">{phraseDuManque(lisibles, isPt)}</p></article>}
      {pret && !estManque(lisibles) && (
        <>
          <BarreOutils>
            <Recherche
              classe="oc-q" libelle={isPt ? 'Pesquisar um orçamento' : 'Rechercher un devis'} valeur={requete} onChanger={setRequete}
              invite={isPt ? 'Pesquisar: cliente, obra, rua, n.º, linha…' : 'Rechercher\u00a0: client, chantier, rue, n°, ligne…'}
            />
            <Filtres libelle={isPt ? 'Filtrar orçamentos' : 'Filtrer les devis'} choix={liste.choix} actif={filtre} onChoisir={setFiltre} />
          </BarreOutils>
          <ListeDesDevis
            devis={liste.devis} filtre={[requete, filtre].join('|')} indiceDe={recherche.indiceDe} selection={selection} motifs={motifs} chantiers={chantiers}
            droits={{ modifier, facturer: droits.modifie('factures') }}
            gestes={{
              ouvrir: ({ doc }) => ouvrirEditeur(doc),
              email: ecrireAuClient,
              dupliquer: ({ doc }) => actions.dupliquer(doc),
              telecharger: ({ doc }) => unParUn(doc, actions.telechargerDevis),
              retirer: ({ doc }) => actions.handleRemoveDoc(doc),
              facturer: demander('facture'),
              accepter: ({ doc }) => unParUn(doc, () => actions.updateDevisStatus(doc, 'accepted')),
              refuser: demander('refus'),
            }}
          />
        </>
      )}
      <FenetreDemandee
        demande={demande} suivis={suivis} actions={{
          ...actions,
          emettreFactureTotale: (devis, ...suite) => emettre(devis, () => actions.emettreFactureTotale(devis, ...suite)),
          emettreAcompte: (devis, acompte) => emettre(devis, () => actions.emettreAcompte(devis, acompte)),
        }}
        // Une réponse tardive ne ferme que sa propre fenêtre, pas celle ouverte depuis sur un autre devis.
        fermer={() => setDemande((ouverte) => (ouverte === demande ? null : ouverte))}
      />
      <FenetreDeRetrait suivis={suivis} actions={actions} enregistrerIci={enregistrerIci} />
    </EcranFinal>
  )
}

interface FenetreDemandeeProps {
  demande: Demande | null
  suivis: readonly DevisSuivi[]
  actions: Devis
  fermer: () => void
}

/** Fenêtre d'un devis de la liste ; rien s'il l'a quittée. */
function FenetreDemandee({ demande, suivis, actions, fermer }: Readonly<FenetreDemandeeProps>) {
  const devis = demande && suivis.find(({ doc }) => cleDuDocument(doc) === demande.cle)
  if (!devis) return null
  if (demande.genre === 'facture') return <FenetreFacturer devis={devis} actions={actions} fermer={fermer} />
  const { doc } = devis
  return <FenetreRefus numero={doc.docNumber ?? ''} refuser={(motif) => actions.updateDevisStatus(doc, 'rejected', () => motif)} fermer={fermer} />
}

interface FenetreDeRetraitProps {
  suivis: readonly DevisSuivi[]
  actions: Devis
  /** Faux si ce navigateur n'a pas pu l'enregistrer. */
  enregistrerIci: (ecrire: () => void) => boolean
}

/** Annuler un devis émis, ou supprimer un brouillon. */
function FenetreDeRetrait({ suivis, actions, enregistrerIci }: Readonly<FenetreDeRetraitProps>) {
  const { cancellingDoc: aAnnuler, pendingDraftDelete: brouillon } = actions
  if (aAnnuler?.docNumber) {
    return (
      <FenetreAnnulation
        genre="devis" document={{ id: aAnnuler.id, docNumber: aAnnuler.docNumber }}
        dejaAccepte={suivis.some((devis) => cleDuDocument(devis.doc) === cleDuDocument(aAnnuler) && estGagne(devis))}
        annule={actions.noterAnnulation} fermer={() => actions.setCancellingDoc(null)}
      />
    )
  }
  if (!brouillon) return null
  return (
    <FenetreBrouillon
      genre="devis" brouillon={brouillon as unknown as Facture} supprimer={() => enregistrerIci(actions.confirmPendingDraftDelete)}
      fermer={() => actions.setPendingDraftDelete(null)}
    />
  )
}
