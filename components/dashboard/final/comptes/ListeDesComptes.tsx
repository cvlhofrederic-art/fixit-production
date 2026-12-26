'use client'

import { useState, type ReactNode } from 'react'
import { Pencil, Plus, Trash2, UserCheck, UserX, Users } from 'lucide-react'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { isValidProTeamRole } from '@/lib/permissions'
import { texteCorrespond } from '@/lib/recherche/texte-correspond'
import { Avatar } from '../commun/Avatar'
import { BarreOutils, Recherche } from '../commun/BarreOutils'
import { EtatVide } from '../commun/EtatVide'
import { BoutonAction, Contrat, Role, Statut, type TonStatut } from '../commun/Etiquettes'
import { ABSENT } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { nomDuContratFinal } from '../equipes/lignes'
import { dernierAcces, nomCourtDuContrat, nomDuRoleDuCompte, nomDuStatut, type LigneCompte } from './lignes'

interface GestesDeLaListe {
  modifier: (ligne: LigneCompte) => void
  /** Sans effet pendant un envoi. */
  activer: (ligne: LigneCompte) => void
  supprimer: (ligne: LigneCompte) => void
  /** Un compte est en cours d'activation ou de désactivation. */
  enCours: boolean
}

interface ListeDesComptesProps extends GestesDeLaListe {
  lignes: readonly LigneCompte[] | Manque
  pays: Country
  /** Adresse du compte créé à l'instant : sa ligne entre en couleur. */
  nouvelle?: string
  /** Absent : ce compte ne crée personne. */
  creer?: () => void
}

/** Carte des comptes, avec leur recherche. */
export default function ListeDesComptes({ lignes, pays, nouvelle, creer, ...gestes }: Readonly<ListeDesComptesProps>) {
  const isPt = useLocale() === 'pt'
  const [recherche, setRecherche] = useState('')
  const invite = isPt ? 'Pesquisar um utilizador' : 'Rechercher un utilisateur'
  if (estManque(lignes)) return <div className="card list"><p className="vazio">{phraseDuManque(lignes, isPt)}</p></div>
  if (lignes.length === 0) {
    return (
      <div className="card list">
        <EtatVide icone={Users} titre={isPt ? 'Nenhuma conta' : 'Aucun compte'} phrase={isPt ? 'Convide os membros da sua equipa' : 'Invitez les membres de votre équipe'}>
          {creer && <button type="button" className="btn btn-y" onClick={creer}><Plus className="i" aria-hidden="true" />{isPt ? 'Criar uma conta' : 'Créer un compte'}</button>}
        </EtatVide>
      </div>
    )
  }
  const trouvees = lignes.filter((ligne) => texteCorrespond(recherche, textesDe(ligne, pays, isPt)))
  return (
    <div className="card list">
      <BarreOutils><Recherche libelle={invite} invite={`${invite}...`} valeur={recherche} onChanger={setRecherche} /></BarreOutils>
      {trouvees.length === 0 ? <EtatVide /> : (
        <TableauAdaptatif
          libelle={isPt ? 'Contas de utilizadores' : 'Comptes utilisateurs'} className="wide u-mail" data-filter="contas" colonnes={colonnesDe(gestes, isPt)}
          lignes={trouvees} cleDe={({ id }) => id} filtre={recherche} attributsLigne={({ email }) => (email === nouvelle ? { className: 'novo' } : {})}
        />
      )}
    </div>
  )
}

/** Tout ce que la ligne montre, et le contrat en toutes lettres. */
function textesDe({ nom, email, telephone, categorie, role, contrat, statut }: LigneCompte, pays: Country, isPt: boolean): string[] {
  const enToutesLettres = contrat && contrat !== 'gerant' ? nomDuContratFinal(contrat, pays, isPt) : ''
  return [nom, email, telephone, categorie, nomDuRoleDuCompte(role, isPt), nomDuStatut(statut, isPt), contrat ? nomCourtDuContrat(contrat, isPt) : '', enToutesLettres]
}

const TONS: Readonly<Record<LigneCompte['statut'], TonStatut>> = { actif: 'ok', attente: 'warn', desactive: 'mute' }

/** L'adresse passe sous le nom, et le contrat sous le rôle : la feuille montre l'un ou l'autre selon la largeur. */
function colonnesDe(gestes: GestesDeLaListe, isPt: boolean): Colonne<LigneCompte>[] {
  const contratDe = ({ contrat }: LigneCompte): ReactNode => contrat && <Contrat type={contrat}>{nomCourtDuContrat(contrat, isPt)}</Contrat>
  return [
    {
      id: 'nom', titre: isPt ? 'Utilizador' : 'Utilisateur', telephone: ['titreEtStatut'],
      cellule: ({ nom, email }) => <span className="who"><Avatar nom={nom} />{nom}<small>{email}</small></span>,
    },
    { id: 'email', titre: 'E-mail', classeCellule: 'mail', telephone: ['masquee'], cellule: ({ email }) => email },
    {
      id: 'role', titre: isPt ? 'Papel' : 'Rôle', telephone: ['ligne', 4],
      cellule: (ligne) => {
        const contrat = contratDe(ligne)
        return <><RoleDuCompte {...ligne} />{contrat && <span className="ct-m">{contrat}</span>}</>
      },
    },
    { id: 'contrat', titre: isPt ? 'Contrato' : 'Contrat', telephone: ['moitie', 5], cellule: (ligne) => contratDe(ligne) ?? ABSENT },
    { id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'], cellule: ({ statut }) => <Statut ton={TONS[statut]}>{nomDuStatut(statut, isPt)}</Statut> },
    {
      id: 'acces', titre: isPt ? 'Último acesso' : 'Dernier accès', classeCellule: 'nw', telephone: ['moitie', 6],
      cellule: (ligne) => (ligne.soi ? <span className="agora"><i />{isPt ? 'Agora' : 'Maintenant'}</span> : dernierAcces(ligne, isPt) ?? ABSENT),
    },
    { id: 'actions', titre: isPt ? 'Ações' : 'Actions', telephone: ['actions'], cellule: (ligne) => actionsDe(ligne, gestes, isPt) },
  ]
}

/** La catégorie prend la couleur du rôle, écrit dessous : lui seul ouvre des droits. */
function RoleDuCompte({ role, categorie }: Readonly<Pick<LigneCompte, 'role' | 'categorie'>>) {
  const isPt = useLocale() === 'pt'
  const nom = nomDuRoleDuCompte(role, isPt)
  if (!isValidProTeamRole(role)) return nom || ABSENT
  if (!categorie) return <Role type={role}>{nom}</Role>
  return <><Role type={role}>{categorie}</Role><small className="perm-l">{`${isPt ? 'Permissões:' : 'Autorisations :'} ${nom}`}</small></>
}

/** Les seuls gestes que le serveur acceptera ; aucun, un tiret. */
function actionsDe(ligne: LigneCompte, { modifier, activer, supprimer, enCours }: GestesDeLaListe, isPt: boolean): ReactNode {
  const { gestes, nom, compte } = ligne
  if (!gestes.modifier && !gestes.activer && !gestes.supprimer) return ABSENT
  const eteindre = isPt ? 'Desativar' : 'Désactiver'
  const allumer = isPt ? 'Ativar' : 'Activer'
  const bascule = compte.is_active ? eteindre : allumer
  const Icone = compte.is_active ? UserX : UserCheck
  return (
    <div className="acoes-b">
      {gestes.modifier && <BoutonAction icone={Pencil} libelle={isPt ? 'Editar' : 'Modifier'} objet={nom} onClick={() => modifier(ligne)} />}
      {/* aria-disabled : grisé par `disabled`, le bouton perdrait le focus à chaque changement. */}
      {gestes.activer && (
        <button type="button" className="btn btn-sm" data-conta-estado="" title={bascule} aria-label={`${bascule} ${nom}`} aria-disabled={enCours} onClick={() => activer(ligne)}>
          <Icone className="i" aria-hidden="true" /><span>{bascule}</span>
        </button>
      )}
      {gestes.supprimer && <BoutonAction danger icone={Trash2} libelle={isPt ? 'Eliminar' : 'Supprimer'} objet={nom} onClick={() => supprimer(ligne)} />}
    </div>
  )
}
