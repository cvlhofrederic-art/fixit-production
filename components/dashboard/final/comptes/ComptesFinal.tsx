'use client'

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useAutorisationsCompte } from '@/hooks/dashboard/useAutorisationsCompte'
import { useComptesEquipe } from '@/hooks/dashboard/useComptesEquipe'
import { rolesInvitables, type Acteur, type Invitation, type RepriseDuCompte } from '@/lib/btp/comptes-equipe'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { compte as compter } from '../commun/formats'
import { donneeOuManque, estManque } from '../commun/manque'
import { usePatienceEpuisee } from '../commun/useFacturation'
import CarteDesRoles from './CarteDesRoles'
import FenetreAutorisations from './FenetreAutorisations'
import FenetreInvitation, { INVITATION_VIERGE } from './FenetreInvitation'
import IndicateursDesComptes, { actives, COMPTES_PREVUS } from './IndicateursDesComptes'
import { deNom, lignesDesComptes, type LigneCompte } from './lignes'
import ListeDesComptes from './ListeDesComptes'
import { nomsDesModules, rubriquesAffichees, type ModuleNomme } from './modules'
import { listeDouteuse, raisonDuRefus } from './refus'
import SupprimerCompte from './SupprimerCompte'
import { useCompteConnecte } from './useCompteConnecte'
import { useContrats } from './useContrats'

interface EntreeComptesFinal extends EntreeEcran {
  /** Droits du compte connecté, décidés par la page d'après sa session, comme sur le serveur. */
  gerant: boolean
  titulaire: boolean
  /** Modules de l'espace pro, nommés dans la langue de l'écran. */
  modules: readonly ModuleNomme[]
}

/** Une seule fenêtre à la fois. */
type FenetreOuverte = { sujet: 'invitation' } | { sujet: 'autorisations'; nom: string; reprise: boolean } | { sujet: 'suppression'; ligne: LigneCompte }

/** Écran Comptes utilisateurs du design final : qui a accès à la société, avec quel rôle et quels modules. */
export default function ComptesFinal({ artisan, droits, rubrique, aller, gerant, titulaire, modules }: Readonly<EntreeComptesFinal>) {
  const isPt = useLocale() === 'pt'
  const comptes = useComptesEquipe({ isPt })
  const { contrats, enLecture: contratsEnLecture } = useContrats({ artisan, droits })
  const fiche = useAutorisationsCompte()
  const { email, invite } = useCompteConnecte()
  const patienceEpuisee = usePatienceEpuisee()
  const pays = paysDeLaSociete(artisan, isPt)
  const [fenetre, setFenetre] = useState<FenetreOuverte>()
  const [enCours, setEnCours] = useState(false)
  const [nouvelle, setNouvelle] = useState<string>()
  const [invitation, setInvitation] = useState<Invitation>(INVITATION_VIERGE)
  /** Autorisations changées puis fermées sans enregistrer, par compte. */
  const [brouillons] = useState(() => new Map<string, RepriseDuCompte>())

  const acteur = useMemo<Acteur>(() => ({ gerant, titulaire: titulaire && !invite, email }), [gerant, titulaire, invite, email])
  const rubriques = useMemo(() => rubriquesAffichees(modules, isPt), [modules, isPt])
  const noms = useMemo(() => nomsDesModules(rubriques), [rubriques])
  const lignes = useMemo(() => lignesDesComptes(comptes.comptes, contrats, acteur, isPt), [comptes.comptes, contrats, acteur, isPt])
  const lues = donneeOuManque(true, comptes.lue, lignes)
  const pret = patienceEpuisee || (!comptes.enLecture && !contratsEnLecture)

  const fermer = () => setFenetre(undefined)
  const modifier = (ligne: LigneCompte) => {
    const reprise = brouillons.get(ligne.id)
    fiche.ouvrir(ligne.compte, reprise)
    setFenetre({ sujet: 'autorisations', nom: ligne.nom, reprise: !!reprise })
  }
  const fermerLesAutorisations = () => {
    const enAttente = fiche.enAttente()
    if (fiche.compte && enAttente) brouillons.set(fiche.compte.id, enAttente)
    else brouillons.delete(fiche.compte?.id ?? '')
    fiche.fermer()
    fermer()
  }
  const autorisationsEnregistrees = (nom: string) => {
    brouillons.delete(fiche.compte?.id ?? '')
    fiche.fermer()
    fermer()
    toast.success(isPt ? `Permissões de ${nom} guardadas` : `Autorisations ${deNom(nom)} enregistrées`)
  }
  const invitee = (adresse: string) => {
    setInvitation(INVITATION_VIERGE)
    setNouvelle(adresse)
    fermer()
  }
  const activer = async ({ compte, nom }: LigneCompte) => {
    if (enCours) return
    setEnCours(true)
    const actif = !compte.is_active
    const reponse = await comptes.activer(compte, actif)
    setEnCours(false)
    if (!reponse.reussi) {
      toast.error(raisonDuRefus(reponse, isPt))
      if (listeDouteuse(reponse)) comptes.relire()
      return
    }
    const [pt, fr] = actif ? ['ativada', 'activé'] : ['desativada', 'désactivé']
    toast.success(isPt ? `Conta de ${nom} ${pt}` : `Compte ${deNom(nom)} ${fr}`)
  }

  const inviter = gerant ? () => setFenetre({ sujet: 'invitation' }) : undefined
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Contas de utilizadores' : 'Comptes utilisateurs'} rubrique={rubrique} aller={aller} lectureSeule={!gerant}
        sousTitre={pret && !estManque(lues) && <AccesDeLEquipe actifs={actives(lues).length} />}
        actions={inviter && <button type="button" className="btn btn-y" onClick={inviter}><Plus className="i" aria-hidden="true" />{isPt ? 'Criar uma conta' : 'Créer un compte'}</button>}
      />
      {!pret && <EnLecture />}
      {pret && (
        <>
          <IndicateursDesComptes lignes={lues} contratsInconnus={estManque(contrats) ? contrats : undefined} />
          <ListeDesComptes
            lignes={lues} pays={pays} nouvelle={nouvelle} creer={inviter} enCours={enCours}
            modifier={modifier} activer={(ligne) => { void activer(ligne) }} supprimer={(ligne) => setFenetre({ sujet: 'suppression', ligne })}
          />
          <CarteDesRoles noms={noms} />
        </>
      )}
      {fenetre?.sujet === 'invitation' && (
        <FenetreInvitation saisie={invitation} setSaisie={setInvitation} roles={rolesInvitables(acteur)} comptes={comptes} invitee={invitee} fermer={fermer} />
      )}
      {fenetre?.sujet === 'autorisations' && (
        <FenetreAutorisations
          fiche={fiche} nom={fenetre.nom} acteur={acteur} rubriques={rubriques} comptes={comptes} reprise={fenetre.reprise}
          enregistrees={() => autorisationsEnregistrees(fenetre.nom)} fermer={fermerLesAutorisations}
        />
      )}
      {fenetre?.sujet === 'suppression' && (
        <SupprimerCompte
          ligne={fenetre.ligne} comptes={comptes} fermer={fermer}
          supprime={() => { brouillons.delete(fenetre.ligne.id); fermer() }}
        />
      )}
    </EcranFinal>
  )
}

function AccesDeLEquipe({ actifs }: Readonly<{ actifs: number }>) {
  const isPt = useLocale() === 'pt'
  return isPt
    ? <>Acessos da equipa: <b>{compter(actifs, 'conta ativa', 'contas ativas', isPt)}</b>{` / ${COMPTES_PREVUS} no máximo`}</>
    : <>Accès de l&apos;équipe&nbsp;: <b>{compter(actifs, 'compte actif', 'comptes actifs', isPt)}</b>{` / ${COMPTES_PREVUS} au maximum`}</>
}
