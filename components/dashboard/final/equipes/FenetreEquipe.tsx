'use client'

import { useState } from 'react'
import { Layers, Trash2, Users } from 'lucide-react'
import type { EquipesBtp, SaisieEquipe } from '@/hooks/dashboard/useEquipesBtp'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Champ } from '../commun/Champ'
import { Role, Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { phraseDuManque, estManque, type Manque } from '../commun/manque'
import { nomDuRole } from '../commun/roles'
import { Montant } from './DonneesFinancieres'
import { ECHEC } from './FenetreMembre'
import { auCentime, coutDeLEquipe, metiersProposes, specialiteDe, type LigneMembre } from './lignes'

interface FenetreEquipeProps {
  fiche: EquipesBtp
  actifs: readonly LigneMembre[] | Manque
  /** Le serveur n'a rendu qu'une partie des personnes : le coût et le nombre de membres seraient faux. */
  incomplete: boolean
  enregistree: (creation: boolean, nom: string) => void
  fermer: () => void
  supprimer: () => void
}

/** Fenêtre « Nouvelle équipe » ou « Modifier l'équipe » : son nom, son métier et ses personnes, avec ce qu'elle coûte. */
export default function FenetreEquipe({ fiche, actifs, incomplete, enregistree, fermer, supprimer }: Readonly<FenetreEquipeProps>) {
  const isPt = useLocale() === 'pt'
  const { equipeOuverte, saisie, setSaisie, enEnregistrement } = fiche
  const [erreur, setErreur] = useState<{ nom: boolean; message: string }>()
  const saisir = (champs: Partial<SaisieEquipe>) => {
    setErreur(undefined)
    setSaisie((actuelle) => ({ ...actuelle, ...champs }))
  }
  const valider = async () => {
    const resultat = await fiche.enregistrer()
    if (resultat.ok) return enregistree(!equipeOuverte, saisie.nom.trim())
    const nom = resultat.raison === 'nom'
    setErreur({ nom, message: (nom ? SANS_NOM : ECHEC)[isPt ? 'pt' : 'fr'] })
  }

  const creer = isPt ? 'Criar equipa' : "Créer l'équipe"
  const enregistrer = isPt ? 'Guardar' : 'Enregistrer'
  const modification = isPt ? 'Editar equipa' : "Modifier l'équipe"
  const creation = isPt ? 'Nova equipa' : 'Nouvelle équipe'
  return (
    <Fenetre
      icone={Users} couleur="v" ecran={isPt ? 'Equipas' : 'Équipes'} titre={equipeOuverte ? modification : creation} large action={equipeOuverte ? enregistrer : creer}
      erreur={erreur?.message} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        <Champ
          libelle={isPt ? 'Nome da equipa' : "Nom de l'équipe"} icone={Users} couleur="v" required autoComplete="off" enErreur={erreur?.nom}
          value={saisie.nom} onChange={(e) => saisir({ nom: e.target.value })}
        />
        <Champ genre="liste" libelle={isPt ? 'Especialidade' : 'Spécialité'} icone={Layers} couleur="v" value={saisie.metier} onChange={(e) => saisir({ metier: e.target.value })}>
          <option value="">{isPt ? 'Escolher…' : 'Choisir…'}</option>
          {metiersProposes(saisie.metier, isPt).map((metier) => <option key={metier} value={metier}>{specialiteDe(metier, isPt)}</option>)}
        </Champ>
        <Personnes fiche={fiche} actifs={actifs} incomplete={incomplete} />
        {equipeOuverte && (
          <div className="cb-acoes">
            <button type="button" className="btn btn-sm del" disabled={enEnregistrement} onClick={supprimer}><Trash2 className="i" aria-hidden="true" />{isPt ? 'Eliminar' : 'Supprimer'}</button>
          </div>
        )}
      </div>
    </Fenetre>
  )
}

const SANS_NOM = { pt: 'Indique o nome da equipa.', fr: "Indiquez le nom de l'équipe." } as const
/** Une équipe sans chef s'enregistre aussi. */
const CONSEIL = { pt: 'Inclua, se possível, um encarregado.', fr: "Incluez si possible un chef d'équipe." } as const
const CONSEIL_ET_FICHES = {
  pt: `${CONSEIL.pt} Caixa cinzenta: a equipa desta pessoa muda-se na sua ficha.`,
  fr: `${CONSEIL.fr} Case grisée : l'équipe de cette personne se change dans sa fiche.`,
} as const

function Personnes({ fiche: { equipeOuverte, saisie, cocherMembre }, actifs, incomplete }: Readonly<Pick<FenetreEquipeProps, 'fiche' | 'actifs' | 'incomplete'>>) {
  const isPt = useLocale() === 'pt'
  const nom = isPt ? 'Membros da equipa' : "Membres de l'équipe"
  /** Rattachée par sa propre fiche : cette fenêtre ne peut pas la retirer. */
  const parSaFiche = ({ membre }: LigneMembre) => Boolean(equipeOuverte) && membre.equipeId === equipeOuverte?.id
  const titre = <span className="lbl jn-h"><Tuile icone={Users} teinte="v" />{nom}</span>
  if (estManque(actifs)) return <div className="fld">{titre}<p className="cap">{phraseDuManque(actifs, isPt)}</p></div>
  if (actifs.length === 0) return <div className="fld">{titre}<p className="cap">{isPt ? 'Adicione colaboradores primeiro.' : "Ajoutez des collaborateurs d'abord."}</p></div>
  const choisis = actifs.filter((ligne) => saisie.membreIds.includes(ligne.id) || parSaFiche(ligne))
  return (
    <>
      <div className="fld">
        {titre}
        <p className="cap">{(choisis.some(parSaFiche) ? CONSEIL_ET_FICHES : CONSEIL)[isPt ? 'pt' : 'fr']}</p>
        <div className="ck-l" role="group" aria-label={nom}>
          {actifs.map((ligne) => (
            <Personne key={ligne.id} ligne={ligne} cochee={choisis.includes(ligne)} parSaFiche={parSaFiche(ligne)} cocher={(dansLEquipe) => cocherMembre(ligne.id, dansLEquipe)} />
          ))}
        </div>
      </div>
      {incomplete ? <p className="cap">{phraseDuManque('incomplète', isPt)}</p> : <Bilan choisis={choisis} />}
    </>
  )
}

function Bilan({ choisis }: Readonly<{ choisis: readonly LigneMembre[] }>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className="cb-real eq-cr">
      <Montant teinte="y" nom={isPt ? 'Custo da equipa por hora' : "Coût de l'équipe par heure"}>{auCentime(coutDeLEquipe(choisis))}</Montant>
      <Montant teinte="v" nom={isPt ? 'Membros' : 'Membres'}>{choisis.length}</Montant>
    </div>
  )
}

function Personne({ ligne, cochee, parSaFiche, cocher }: Readonly<{ ligne: LigneMembre; cochee: boolean; parSaFiche: boolean; cocher: (dansLEquipe: boolean) => void }>) {
  const isPt = useLocale() === 'pt'
  const { nom, type, membre } = ligne
  // Un ouvrier se reconnaît à sa spécialité, les autres à leur fonction.
  const fonction = (type === 'ouvrier' && membre.rolePerso) || nomDuRole(type, isPt)
  return (
    <label className="ck-c jn-pe">
      <Avatar nom={nom} className="mg-av" />
      <input type="checkbox" checked={cochee} disabled={parSaFiche} onChange={(e) => cocher(e.target.checked)} />
      <span>
        <b>{nom}</b>
        <small><Role type={type}>{fonction}</Role><span>{auCentime(coutDeLEquipe([ligne]))}/h</span></small>
      </span>
    </label>
  )
}
