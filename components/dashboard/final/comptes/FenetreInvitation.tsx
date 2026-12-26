'use client'

import { useState } from 'react'
import { Layers, Mail, Phone, User } from 'lucide-react'
import { toast } from 'sonner'
import type { ComptesEquipe } from '@/hooks/dashboard/useComptesEquipe'
import { adresseInvitee, type Invitation } from '@/lib/btp/comptes-equipe'
import { useLocale } from '@/lib/i18n/context'
import type { ProTeamRole } from '@/lib/permissions'
import { strictEmail } from '@/lib/validation'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { CATEGORIE_REFUSEE, categorieValide, ChampCategorie } from './ChampCategorie'
import { nomDuRoleDuCompte } from './lignes'
import { listeDouteuse, raisonDuRefus } from './refus'

export const INVITATION_VIERGE: Invitation = { email: '', full_name: '', phone: '', memberRole: 'OUVRIER', job_title: '' }

type ChampFautif = 'full_name' | 'email' | 'job_title'
interface Erreur { champ?: ChampFautif; message: string }

const A_CORRIGER: Readonly<Record<ChampFautif, { pt: string; fr: string }>> = {
  full_name: { pt: 'Indique o nome completo.', fr: 'Indiquez le nom complet.' },
  email: { pt: 'Indique um e-mail válido.', fr: 'Indiquez une adresse e-mail valide.' },
  job_title: CATEGORIE_REFUSEE,
}

/** Les trois contrôles que le serveur refait. */
function champFautif({ full_name: nom, email, job_title: categorie }: Invitation): ChampFautif | undefined {
  if (!nom) return 'full_name'
  if (!strictEmail.safeParse(email).success) return 'email'
  return categorieValide(categorie) ? undefined : 'job_title'
}

interface FenetreInvitationProps {
  saisie: Invitation
  setSaisie: (saisie: Invitation) => void
  /** « Gérant » n'y est que pour le gérant titulaire. */
  roles: readonly ProTeamRole[]
  comptes: Pick<ComptesEquipe, 'inviter' | 'relire'>
  invitee: (email: string) => void
  fermer: () => void
}

/** Fenêtre « Inviter un membre ». La saisie est à l'écran, qui la garde quand la fenêtre se ferme. */
export default function FenetreInvitation({ saisie, setSaisie, roles, comptes, invitee, fermer }: Readonly<FenetreInvitationProps>) {
  const isPt = useLocale() === 'pt'
  const [erreur, setErreur] = useState<Erreur>()
  const saisir = (champs: Partial<Invitation>) => {
    setErreur(undefined)
    setSaisie({ ...saisie, ...champs })
  }

  const valider = async () => {
    const invitation = { ...saisie, full_name: saisie.full_name.trim(), email: saisie.email.trim().toLowerCase(), phone: saisie.phone.trim(), job_title: saisie.job_title.trim() }
    const champ = champFautif(invitation)
    if (champ) return setErreur({ champ, message: A_CORRIGER[champ][isPt ? 'pt' : 'fr'] })
    const reponse = await comptes.inviter(invitation)
    if (!reponse.reussi) {
      if (listeDouteuse(reponse)) comptes.relire()
      return setErreur({ champ: reponse.corps.code === 'deja_membre' ? 'email' : undefined, message: raisonDuRefus(reponse, isPt) })
    }
    const adresse = adresseInvitee(reponse, invitation.email)
    if (reponse.corps.email_sent === false) {
      // Aucun bouton ne renvoie une invitation : la seule voie est de supprimer le compte puis d'inviter de nouveau.
      toast.warning(isPt
        ? `Conta criada para ${adresse}, mas o e-mail de convite não foi enviado. Para o enviar de novo, elimine esta conta e convide outra vez.`
        : `Compte créé pour ${adresse}, mais l'e-mail d'invitation n'a pas été envoyé. Pour le renvoyer, supprimez ce compte puis invitez de nouveau.`)
    } else toast.success(isPt ? `Convite enviado para ${adresse}` : `Invitation envoyée à ${adresse}`)
    invitee(adresse)
  }

  return (
    <Fenetre
      icone={User} couleur="v" ecran={isPt ? 'Contas de utilizadores' : 'Comptes utilisateurs'} titre={isPt ? 'Convidar membro' : 'Inviter un membre'}
      action={isPt ? 'Enviar convite' : "Envoyer l'invitation"} erreur={erreur?.message} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        <Champ
          libelle={isPt ? 'Nome completo' : 'Nom complet'} icone={User} couleur="v" required maxLength={200} autoComplete="off" enErreur={erreur?.champ === 'full_name'}
          value={saisie.full_name} onChange={(e) => saisir({ full_name: e.target.value })}
        />
        <Champ
          libelle="E-mail" icone={Mail} couleur="t" type="email" required autoComplete="off" enErreur={erreur?.champ === 'email'}
          value={saisie.email} onChange={(e) => saisir({ email: e.target.value })}
        />
        <Champ libelle={isPt ? 'Telemóvel' : 'Mobile'} icone={Phone} couleur="t" type="tel" maxLength={30} autoComplete="off" value={saisie.phone} onChange={(e) => saisir({ phone: e.target.value })} />
        <Champ
          genre="liste" libelle={isPt ? 'Papel' : 'Rôle'} icone={Layers} couleur="v" required value={saisie.memberRole}
          aide={isPt
            ? 'As permissões predefinidas são aplicadas de acordo com o papel. Poderá personalizá-las depois da criação.'
            : 'Les autorisations par défaut sont appliquées selon le rôle. Personnalisables après la création.'}
          onChange={(e) => saisir({ memberRole: e.target.value as ProTeamRole })}
        >
          {roles.map((role) => <option key={role} value={role}>{nomDuRoleDuCompte(role, isPt)}</option>)}
        </Champ>
        <ChampCategorie valeur={saisie.job_title} enErreur={erreur?.champ === 'job_title'} changer={(categorie) => saisir({ job_title: categorie })} />
      </div>
    </Fenetre>
  )
}
