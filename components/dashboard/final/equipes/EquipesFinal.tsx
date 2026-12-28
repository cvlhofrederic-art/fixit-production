'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { SaisieDepot } from '@/hooks/dashboard/useDocumentsSalarie'
import { useEquipesBtp, type SaisieEquipe } from '@/hooks/dashboard/useEquipesBtp'
import { useMembresBtp } from '@/hooks/dashboard/useMembresBtp'
import type { EquipeBTP } from '@/lib/btp/equipes'
import { saisieDuMembre, saisieVierge, type SaisieMembre } from '@/lib/btp/fiche-membre'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { useBTPSettings } from '@/lib/hooks/use-btp-data'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { donneeOuManque, estManque } from '../commun/manque'
import { Onglets } from '../commun/Onglets'
import { Suppression } from '../commun/Suppression'
import { usePatienceEpuisee } from '../commun/useFacturation'
import CartesDesEquipes from './CartesDesEquipes'
import FenetreDocuments from './FenetreDocuments'
import FenetreEquipe from './FenetreEquipe'
import FenetreMembre from './FenetreMembre'
import IndicateursDesEquipes from './IndicateursDesEquipes'
import { cartesDesEquipes, equipesSures, lignesDesMembres, nomDeLEquipe, type LigneMembre } from './lignes'
import ListeDesMembres from './ListeDesMembres'
import { useDocumentsAConsulter } from './useDocumentsAConsulter'

interface EntreeEquipesFinal extends EntreeEcran {
  /** « Nouvelle équipe » choisie dans la recherche rapide : onglet Équipes et fiche vierge. */
  creationDemandee?: boolean
  /** La demande est prise, ou sans objet parce qu'une fenêtre est déjà ouverte. */
  creationServie?: () => void
}

/** Une seule fenêtre à la fois. */
type FenetreOuverte =
  | { sujet: 'membre' | 'equipe' }
  /** Sans personne : les documents de l'entreprise. */
  | { sujet: 'documents'; personne?: LigneMembre; reprise?: SaisieDepot }
  | { sujet: 'suppression'; de: 'membre' | 'equipe'; id: string; nom: string }

const AUCUN: readonly string[] = []
const NOUVELLE_EQUIPE: SaisieEquipe = { nom: '', metier: '', chantierId: '', membreIds: [] }

/** Une fiche refermée telle qu'elle s'est ouverte n'est pas un brouillon : il cacherait ce qu'un collègue change ensuite. */
function garder<Saisie>(brouillons: Map<string, Saisie>, id: string, saisie: Saisie, depart: Saisie): void {
  if (JSON.stringify(saisie) === JSON.stringify(depart)) brouillons.delete(id)
  else brouillons.set(id, saisie)
}

/** Écran Équipes du design final : les personnes de la société, ce qu'elles coûtent, leurs documents, et leurs équipes. */
export default function EquipesFinal({ artisan, droits, rubrique, aller, creationDemandee = false, creationServie }: Readonly<EntreeEquipesFinal>) {
  const isPt = useLocale() === 'pt'
  const reglages = useBTPSettings(artisan)
  const fiche = useMembresBtp({ artisan, reglages: reglages.settings, paysDesHeures: paysDeLaSociete(artisan, isPt) })
  const ficheEquipe = useEquipesBtp({ artisan })
  const patienceEpuisee = usePatienceEpuisee()
  const [vue, setVue] = useState<'membres' | 'equipes'>('membres')
  const [fenetre, setFenetre] = useState<FenetreOuverte>()
  const [enReactivation, setEnReactivation] = useState<string>()
  /** Saisies fermées sans enregistrer, par fiche ; la clé vide est celle d'une nouvelle fiche. */
  const [brouillons] = useState(() => ({ membre: new Map<string, SaisieMembre>(), equipe: new Map<string, SaisieEquipe>(), documents: new Map<string, SaisieDepot>() }))

  // Le serveur ne rend ni les personnes ni les équipes à un compte en lecture seule : une liste vide serait un mensonge.
  const modifiable = droits.modifie('equipes')
  const equipes = useMemo(() => equipesSures(ficheEquipe.equipes), [ficheEquipe.equipes])
  const lignes = useMemo(() => lignesDesMembres(fiche.membres, equipes, isPt), [fiche.membres, equipes, isPt])
  const lignesActives = useMemo(() => lignes.filter(({ membre }) => membre.actif !== false), [lignes])
  const cartes = useMemo(() => cartesDesEquipes(equipes, lignesActives, isPt), [equipes, lignesActives, isPt])
  const actifs = donneeOuManque(modifiable, fiche.lue, lignesActives)
  const inactifs = donneeOuManque(modifiable, fiche.lue, lignes.filter(({ membre }) => membre.actif === false))
  // Un nombre, une moyenne ou la composition d'une équipe demandent la liste entière.
  const tousLesActifs = donneeOuManque(modifiable, fiche.lue, lignesActives, fiche.coupee)
  const lesEquipes = donneeOuManque(modifiable, ficheEquipe.lue, cartes, ficheEquipe.coupee)

  const pret = patienceEpuisee || (!fiche.enLecture && !ficheEquipe.enLecture && !reglages.loading)
  const ids = useMemo(() => lignesActives.map(({ id }) => id), [lignesActives])
  const documents = useDocumentsAConsulter(modifiable ? ids : AUCUN, pret)

  const ouvrirMembre = (ligne?: LigneMembre) => {
    fiche.ouvrirFiche(ligne?.membre ?? null, brouillons.membre.get(ligne?.id ?? ''))
    setFenetre({ sujet: 'membre' })
  }
  // Une personne supprimée depuis reste citée par la liste déjà lue : renvoyée au serveur, elle ferait refuser l'équipe.
  const sansLesDisparus = ({ nom, metier, chantierId, membreIds }: SaisieEquipe): SaisieEquipe => ({
    nom, metier, chantierId,
    membreIds: tousLesActifs === lignesActives ? membreIds.filter((id) => lignes.some((ligne) => ligne.id === id)) : membreIds,
  })
  const ouvrirEquipe = (equipe?: EquipeBTP) => {
    ficheEquipe.ouvrirEquipe(equipe ?? null, sansLesDisparus(brouillons.equipe.get(equipe?.id ?? '') ?? equipe ?? NOUVELLE_EQUIPE))
    setFenetre({ sujet: 'equipe' })
  }
  const garderLaFiche = (saisie: SaisieMembre) => {
    const { membreOuvert, propositions } = fiche
    garder(brouillons.membre, membreOuvert?.id ?? '', saisie, membreOuvert ? saisieDuMembre(membreOuvert, propositions) : saisieVierge(propositions))
  }
  const fermerMembre = () => {
    garderLaFiche(fiche.saisie)
    fiche.fermerFiche()
    setFenetre(undefined)
  }
  const fermerEquipe = () => {
    const { equipeOuverte, saisie } = ficheEquipe
    garder(brouillons.equipe, equipeOuverte?.id ?? '', saisie, sansLesDisparus(equipeOuverte ?? NOUVELLE_EQUIPE))
    ficheEquipe.fermerEquipe()
    setFenetre(undefined)
  }

  const fermerDocuments = (cle: string, enAttente?: SaisieDepot) => {
    if (enAttente) brouillons.documents.set(cle, enAttente)
    else brouillons.documents.delete(cle)
    setFenetre(undefined)
  }

  // « Nouvelle équipe » de la recherche rapide marche aussi par-dessus une fenêtre : celle qui est ouverte reste.
  // Servie pendant le rendu où elle arrive, sans rendre l'écran deux fois ; le tableau de bord est prévenu ensuite.
  const [demandeVue, setDemandeVue] = useState(false)
  if (creationDemandee !== demandeVue) {
    setDemandeVue(creationDemandee)
    if (creationDemandee && modifiable && !fenetre) {
      setVue('equipes')
      ouvrirEquipe()
    }
  }
  useEffect(() => {
    if (creationDemandee) creationServie?.()
  }, [creationDemandee, creationServie])

  const enregistree = (sujet: 'membre' | 'equipe', id: string | undefined, message: string) => {
    brouillons[sujet].delete(id ?? '')
    setFenetre(undefined)
    toast.success(message)
  }
  const membreEnregistre = (creation: boolean, nom: string) => {
    const cree = isPt ? `Membro ${nom} criado` : `Membre ${nom} créé`
    const guarde = isPt ? `Ficha de ${nom} guardada` : `Fiche de ${nom} enregistrée`
    enregistree('membre', fiche.membreOuvert?.id, creation ? cree : guarde)
  }
  const equipeEnregistree = (creation: boolean, nom: string) => {
    const creee = isPt ? `Equipa «${nom}» criada` : `Équipe « ${nom} » créée`
    const gardee = isPt ? `Equipa «${nom}» guardada` : `Équipe « ${nom} » enregistrée`
    enregistree('equipe', ficheEquipe.equipeOuverte?.id, creation ? creee : gardee)
  }
  const desactiver = async (ligne: LigneMembre) => {
    garderLaFiche({ ...fiche.saisie, actif: true })
    if (!await fiche.changerActif({ id: ligne.id, actif: true })) return
    // Une autre fiche a pu s'ouvrir pendant l'envoi : ni sa fenêtre ni sa personne ne changent (sans elle, enregistrer
    // créerait un double).
    setFenetre((actuelle) => (actuelle === fenetre ? undefined : actuelle))
    toast.success(isPt ? `${ligne.nom} desativado` : `${ligne.nom} désactivé`)
  }
  const reactiver = async (ligne: LigneMembre) => {
    setEnReactivation(ligne.id)
    if (await fiche.changerActif({ id: ligne.id, actif: false })) toast.success(isPt ? `${ligne.nom} reativado` : `${ligne.nom} réactivé`)
    setEnReactivation(undefined)
  }

  const ouverte = fenetre?.sujet === 'membre' ? lignes.find(({ id }) => id === fiche.membreOuvert?.id) : undefined
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran titre={isPt ? 'Equipas e colaboradores' : 'Équipes et collaborateurs'} rubrique={rubrique} aller={aller} lectureSeule={!modifiable} />
      {!pret && <EnLecture />}
      {pret && (
        <>
          <IndicateursDesEquipes actifs={tousLesActifs} equipes={lesEquipes} documents={documents} />
          <div className="eq-tabs">
            <Onglets
              libelle={isPt ? 'Vista' : 'Vue'} actif={vue} onChoisir={setVue}
              choix={[{ id: 'membres', libelle: isPt ? 'Membros' : 'Membres' }, { id: 'equipes', libelle: isPt ? 'Equipas' : 'Équipes' }]}
            />
          </div>
          {vue === 'membres' && (
            <ListeDesMembres
              actifs={actifs} inactifs={inactifs} incomplete={modifiable && fiche.coupee} recus={documents.parPersonne} pays={fiche.societe.pays} modifiable={modifiable}
              ouvrir={ouvrirMembre} ouvrirDocuments={(personne) => setFenetre({ sujet: 'documents', personne, reprise: brouillons.documents.get(personne?.id ?? '') })}
              reactiver={(ligne) => { void reactiver(ligne) }} enCours={enReactivation}
            />
          )}
          {vue === 'equipes' && (
            <CartesDesEquipes
              equipes={lesEquipes} membresInconnus={estManque(tousLesActifs) ? tousLesActifs : undefined} modifiable={modifiable}
              ouvrir={(carte) => ouvrirEquipe(carte?.equipe)}
            />
          )}
        </>
      )}
      {fenetre?.sujet === 'membre' && (
        <FenetreMembre
          fiche={fiche} equipes={equipes} equipesEntieres={ficheEquipe.lue && !ficheEquipe.coupee} enregistree={membreEnregistre} fermer={fermerMembre}
          desactiver={async () => { if (ouverte) await desactiver(ouverte) }}
          supprimer={() => {
            fermerMembre()
            if (ouverte) setFenetre({ sujet: 'suppression', de: 'membre', id: ouverte.id, nom: ouverte.nom })
          }}
        />
      )}
      {pret && fenetre?.sujet === 'equipe' && (
        <FenetreEquipe
          fiche={ficheEquipe} actifs={actifs} incomplete={fiche.coupee} enregistree={equipeEnregistree} fermer={fermerEquipe}
          supprimer={() => {
            const equipe = ficheEquipe.equipeOuverte
            fermerEquipe()
            if (equipe) setFenetre({ sujet: 'suppression', de: 'equipe', id: equipe.id, nom: nomDeLEquipe(equipe, isPt) })
          }}
        />
      )}
      {fenetre?.sujet === 'documents' && (
        <FenetreDocuments
          {...fenetre} noter={documents.noter}
          fermer={(enAttente) => fermerDocuments(fenetre.personne?.id ?? '', enAttente)}
        />
      )}
      {fenetre?.sujet === 'suppression' && (
        <SuppressionDe
          {...fenetre} fermer={() => setFenetre(undefined)}
          supprimer={() => (fenetre.de === 'membre' ? fiche : ficheEquipe).supprimer(fenetre.id)}
        />
      )}
    </EcranFinal>
  )
}

interface SuppressionDeProps extends Omit<Extract<FenetreOuverte, { sujet: 'suppression' }>, 'sujet'> {
  supprimer: () => Promise<boolean>
  fermer: () => void
}

/** Sans fiche, les heures pointées d'une personne prennent le coût par défaut de la société (lib/btp/rentabilite-obra.ts). */
function SuppressionDe({ de, nom, supprimer, fermer }: Readonly<SuppressionDeProps>) {
  const isPt = useLocale() === 'pt'
  const valider = async () => {
    if (!await supprimer()) return false
    toast.success(isPt ? `«${nom}» eliminado` : `« ${nom} » supprimé`)
    return true
  }
  const membre = de === 'membre'
  const titre = isPt ? { membre: 'Eliminar membro', equipe: 'Eliminar equipa' } : { membre: 'Supprimer le membre', equipe: "Supprimer l'équipe" }
  return (
    <Suppression ecran={isPt ? 'Equipas' : 'Équipes'} titre={titre[de]} action={isPt ? 'Eliminar' : 'Supprimer'} supprimer={valider} fermer={fermer}>
      {isPt
        ? <>{membre && 'A ficha de '}<b>{nom}</b> vai ser eliminada. {membre ? 'As horas já registadas passam para o custo predefinido.' : 'Os seus membros mantêm a sua ficha.'} Esta ação não pode ser anulada.</>
        : <>{membre && 'La fiche de '}<b>{nom}</b> va être supprimée. {membre ? 'Les heures déjà pointées passent au coût par défaut.' : 'Ses membres gardent leur fiche.'} Cette action est irréversible.</>}
    </Suppression>
  )
}
