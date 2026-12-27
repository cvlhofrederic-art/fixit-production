'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useMarketplace } from '@/hooks/dashboard/useMarketplace'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { useLocale } from '@/lib/i18n/context'
import { demandesEnAttente, type AnnonceLue, type DemandeLue, type FiltresDesAnnonces } from '@/lib/marketplace/annonces'
import { Recherche } from '../commun/BarreOutils'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { Compteur } from '../commun/Etiquettes'
import { EtatVide } from '../commun/EtatVide'
import { suivreLOnglet } from '../commun/focus'
import { estManque } from '../commun/manque'
import { Onglets, type Choix } from '../commun/Onglets'
import { Suppression } from '../commun/Suppression'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useUneFoisVrai } from '../commun/useUneFoisVrai'
import { DemandesRecues } from './DemandesRecues'
import { ExplorerAnnonces } from './ExplorerAnnonces'
import { demandeVide, FenetreContacter, type DemandeEnSaisie } from './FenetreContacter'
import { FormulaireAnnonce, modifierLAnnonce } from './FormulaireAnnonce'
import { IndicateursMarketplace } from './IndicateursMarketplace'
import { MesAnnonces } from './MesAnnonces'
import { annonceVide, type AnnonceEnSaisie } from './saisie'
import { StatistiquesMarketplace } from './StatistiquesMarketplace'
import { citer, enTeteDePhrase, lectureSeule, motsDeLaDemande, nomDeLEcran, publierLAnnonce } from './textes'
import { annonceDans, useAnnoncesLues, type AnnoncesLues } from './useAnnoncesLues'
import { cleDeLEnvoi, useGestes } from './useGestes'
import { useSaisies, type Saisies } from './useSaisies'

type Onglet = 'explorer' | 'miennes' | 'annonce' | 'demandes' | 'statistiques'

/** Écran Marketplace du BTP du design final : les annonces en ligne, celles du compte et les demandes qu'elles ont reçues. */
export default function MarketplaceFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const pays = paysDeLaSociete(artisan, isPt)
  const marketplace = useMarketplace({ artisan, orgRole: 'pro_societe', ecranFinal: true })
  const lues = useAnnoncesLues(marketplace, artisan, pays)
  const gestes = useGestes(marketplace, pays)
  const pret = usePret(marketplace)
  const modifiable = droits.modifie('marketplace_btp')

  const [onglet, setOnglet] = useState<Onglet>('explorer')
  const [recherche, setRecherche] = useState('')
  const saisies = useSaisies(() => annonceVide(artisan))
  const [aSupprimerId, setASupprimerId] = useState('')
  const [contacteeId, setContacteeId] = useState('')
  const contactee = annonceDans(lues.explorees, contacteeId)
  const aSupprimer = annonceDans(lues.miennes, aSupprimerId)

  const formulaire = cleDeLEnvoi(saisies.saisie)
  const formulaireVu = useCleVue(onglet === 'annonce' ? formulaire : '')

  const passerA = (vers: Onglet) => {
    setOnglet(vers)
    suivreLOnglet()
  }
  const nommer = (demande: DemandeLue) => lues.nomDe(demande.acheteurId) || enTeteDePhrase(motsDeLaDemande(demande.type, isPt))
  const enregistrer = async (envoyee: AnnonceEnSaisie) => {
    if (!await gestes.enregistrer(envoyee)) return
    saisies.terminer(envoyee)
    // Parti entre-temps sur une autre annonce, un autre onglet ou un autre écran : la réponse ne l'en sort pas.
    if (formulaireVu.current === cleDeLEnvoi(envoyee)) passerA('miennes')
  }

  const supprimer = async (annonce: AnnonceLue) => {
    const faite = await gestes.supprimer(annonce)
    if (faite) saisies.oublier(annonce.id)
    return faite
  }
  const publier = () => {
    saisies.ecrireUneNouvelle()
    setOnglet('annonce')
  }
  // Sans ses annonces, les demandes ne se lisent pas : ce sont elles qu'on relit d'abord.
  const relireLesMiennes = marketplace.lectureMiennes === 'ok' ? marketplace.loadDemandes : marketplace.loadMyListings

  const contenu = (): ReactNode => {
    if (onglet === 'explorer') {
      return (
        <ExplorerAnnonces
          annonces={lues.explorees} coupee={lues.exploreesCoupees} recherche={recherche} pays={pays}
          filtres={{ categorie: marketplace.filterCat, type: marketplace.filterType }} filtrer={(filtres) => filtrer(marketplace, filtres)}
          relire={() => void marketplace.loadListings()} enCours={marketplace.loading} contacter={modifiable ? ({ id }) => setContacteeId(id) : undefined}
        />
      )
    }
    if (onglet === 'miennes') {
      const duVendeur = {
        modifier: (annonce: AnnonceLue) => {
          saisies.modifier(annonce)
          passerA('annonce')
        },
        basculer: (annonce: AnnonceLue, bouton: HTMLButtonElement) => void gestes.basculer(annonce, bouton), supprimer: ({ id }: AnnonceLue) => setASupprimerId(id),
      }
      return <MesAnnonces annonces={lues.miennes} relire={marketplace.loadMyListings} coupee={lues.miennesCoupees} recherche={recherche} demandesDe={lues.demandesDe} gestes={modifiable ? duVendeur : undefined} enCours={(id) => gestes.enCours.has(id)} />
    }
    if (onglet === 'demandes') {
      return (
        <DemandesRecues
          demandes={lues.demandes} relire={relireLesMiennes} coupee={estManque(lues.demandesComptees)} recherche={recherche} titreDe={lues.titreDe} nomDe={lues.nomDe} telephoneDe={lues.telephoneDe}
          repondre={modifiable ? (...reponse) => void gestes.repondre(...reponse) : undefined} enCours={(id) => gestes.enCours.has(id)}
        />
      )
    }
    if (onglet === 'statistiques') return <StatistiquesMarketplace bilan={lues.duCompte} demandes={lues.demandesComptees} demandesDe={lues.demandesDe} nommer={nommer} />
    if (!modifiable) return <EtatVide carte titre={lectureSeule(isPt)} />
    return (
      <FormulaireAnnonce
        key={saisies.saisie.origine?.id} saisie={saisies.saisie} setSaisie={saisies.changer} enCours={gestes.enCours.has(formulaire)}
        envoyer={(saisie) => void enregistrer(saisie)}
        annuler={() => {
          saisies.oublier(formulaire)
          passerA('miennes')
        }}
      />
    )
  }
  return (
    <EcranFinal pret={pret}>
      <EnTete
        rubrique={rubrique} aller={aller} recherche={recherche}
        chercher={(texte) => {
          setRecherche(texte)
          // Ces deux onglets n'ont pas de liste à chercher.
          if (onglet === 'annonce' || onglet === 'statistiques') setOnglet('explorer')
        }}
        publier={modifiable ? publier : undefined}
      />
      {pret && onglet !== 'statistiques' && !rienEnLigne(lues.enLigne) && <IndicateursMarketplace bilan={lues.enLigne} demandes={lues.demandesComptees} nommer={nommer} />}
      <Onglets genre="ecran" libelle={isPt ? 'Separadores' : 'Onglets'} choix={ongletsDe(lues.demandesComptees, Boolean(saisies.saisie.origine), isPt)} actif={onglet} onChoisir={setOnglet} />
      {pret ? contenu() : <EnLecture />}
      {contactee && modifiable && <Contact key={contactee.id} annonce={contactee} saisies={saisies} gestes={gestes} fermer={() => setContacteeId((actuelle) => (actuelle === contactee.id ? '' : actuelle))} />}
      {aSupprimer && modifiable && <SupprimerLAnnonce titre={aSupprimer.titre} supprimer={() => supprimer(aSupprimer)} fermer={() => setASupprimerId('')} />}
    </EcranFinal>
  )
}

interface EnTeteProps extends Pick<EntreeEcran, 'rubrique' | 'aller'> {
  recherche: string
  chercher: (texte: string) => void
  /** Absent : ce compte ne modifie rien. */
  publier?: () => void
}

function EnTete({ rubrique, aller, recherche, chercher, publier }: Readonly<EnTeteProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <EnTeteEcran
      titre={nomDeLEcran(isPt)} sousTitre={isPt ? 'Compra e venda de materiais e equipamentos entre profissionais' : "Achat et vente de matériaux et d'équipements entre professionnels"}
      rubrique={rubrique} aller={aller} lectureSeule={!publier}
      actions={(
        <>
          <Recherche classe="mk-q" libelle={isPt ? 'Pesquisar no Marketplace' : 'Rechercher dans le Marketplace'} invite={isPt ? 'Pesquisar...' : 'Rechercher...'} valeur={recherche} onChanger={chercher} />
          {publier && <button type="button" className="btn btn-y" onClick={publier}><Plus className="i" aria-hidden="true" />{publierLAnnonce(isPt)}</button>}
        </>
      )}
    />
  )
}

function SupprimerLAnnonce({ titre, supprimer, fermer }: Readonly<{ titre: string; supprimer: () => Promise<boolean>; fermer: () => void }>) {
  const isPt = useLocale() === 'pt'
  return (
    <Suppression avecAnnuler ecran={nomDeLEcran(isPt)} titre={isPt ? 'Confirmar eliminação' : 'Confirmer la suppression'} action={isPt ? 'Eliminar' : 'Supprimer'} supprimer={supprimer} fermer={fermer}>
      {isPt ? `Eliminar o anúncio ${citer(titre, isPt)}? Esta ação não pode ser anulada.` : `Supprimer l'annonce ${citer(titre, isPt)} ? Cette action est irréversible.`}
    </Suppression>
  )
}

/** Dernier formulaire à l'écran, vide s'il n'y en a pas : une réponse du serveur, elle, a gardé celui de son départ. */
function useCleVue(cle: string) {
  const vue = useRef('')
  useEffect(() => {
    vue.current = cle
    return () => { vue.current = '' }
  }, [cle])
  return vue
}

const rienEnLigne = (bilan: AnnoncesLues['enLigne']): boolean => !estManque(bilan) && bilan.total === 0

function filtrer({ setFilterCat, setFilterType }: ReturnType<typeof useMarketplace>, { categorie, type }: FiltresDesAnnonces): void {
  setFilterCat(categorie)
  setFilterType(type)
}

/** Les trois lectures ont répondu, bien ou mal, ou la patience est à bout. */
function usePret({ lecture, lectureMiennes, lectureDemandes }: ReturnType<typeof useMarketplace>): boolean {
  const patienceEpuisee = usePatienceEpuisee()
  const demandesFinies = lectureMiennes === 'echec' || lectureDemandes !== 'en-cours'
  return useUneFoisVrai(patienceEpuisee || (lecture !== 'en-cours' && lectureMiennes !== 'en-cours' && demandesFinies))
}

/** `modification` : une annonce est ouverte dans le formulaire. */
function ongletsDe(demandes: AnnoncesLues['demandesComptees'], modification: boolean, isPt: boolean): Choix<Onglet>[] {
  const nouvelle = isPt ? 'Novo anúncio' : 'Nouvelle annonce'
  const aTraiter = estManque(demandes) ? 0 : demandesEnAttente(demandes)
  return [
    { id: 'explorer', libelle: isPt ? 'Explorar' : 'Explorer' },
    { id: 'miennes', libelle: isPt ? 'Os meus anúncios' : 'Mes annonces' },
    { id: 'annonce', libelle: modification ? modifierLAnnonce(isPt) : nouvelle },
    { id: 'demandes', libelle: <>{isPt ? 'Pedidos' : 'Demandes'}{aTraiter > 0 && <Compteur alerte>{aTraiter}</Compteur>}</> },
    { id: 'statistiques', libelle: isPt ? 'Estatísticas' : 'Statistiques' },
  ]
}

interface ContactProps {
  annonce: AnnonceLue
  saisies: Saisies
  gestes: ReturnType<typeof useGestes>
  fermer: () => void
}

function Contact({ annonce, saisies, gestes, fermer }: Readonly<ContactProps>) {
  const [vide] = useState<DemandeEnSaisie>(() => demandeVide(annonce))
  const saisie = saisies.message(annonce.id) ?? vide
  const vue = useCleVue(annonce.id)
  const envoyer = async (demande: Parameters<typeof gestes.contacter>[1]) => {
    const refus = await gestes.contacter(annonce, demande)
    if (refus === null) {
      saisies.messageParti(annonce.id, saisie)
      fermer()
    }
    // L'écran a été quitté pendant l'envoi : la fenêtre n'est plus là pour dire le refus.
    if (typeof refus === 'string' && !vue.current) toast.error(refus)
    return refus
  }
  return <FenetreContacter annonce={annonce} saisie={saisie} setSaisie={(message) => saisies.ecrire(annonce.id, message)} envoyer={envoyer} fermer={fermer} />
}
