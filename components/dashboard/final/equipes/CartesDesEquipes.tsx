'use client'

import { HardHat, Plus } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Role, Statut, Tuile } from '../commun/Etiquettes'
import { EtatVide } from '../commun/EtatVide'
import { ABSENT } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { ouverture } from '../commun/TableauAdaptatif'
import { auCentime, nomDeLEquipe, type CarteEquipe } from './lignes'

interface CartesDesEquipesProps {
  equipes: readonly CarteEquipe[] | Manque
  /** La liste des personnes manque ou n'est pas entière : une équipe ne dit ni ses membres ni son coût. */
  membresInconnus?: Manque
  modifiable: boolean
  /** Fiche d'une équipe ; sans équipe, une nouvelle. */
  ouvrir: (carte?: CarteEquipe) => void
}

/** Onglet Équipes : une carte par équipe, un clic ouvre sa fiche. */
export default function CartesDesEquipes({ equipes, membresInconnus, modifiable, ouvrir }: Readonly<CartesDesEquipesProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <>
      <div className="eq-bar">
        {modifiable && <button type="button" className="btn btn-y" onClick={() => ouvrir()}><Plus className="i" aria-hidden="true" />{isPt ? 'Nova equipa' : 'Nouvelle équipe'}</button>}
      </div>
      <section className="teams eq-g" aria-label={isPt ? 'Equipas' : 'Équipes'}>
        {estManque(equipes) && <p className="vazio">{phraseDuManque(equipes, isPt)}</p>}
        {!estManque(equipes) && equipes.map((carte) => <Carte key={carte.equipe.id} carte={carte} membresInconnus={membresInconnus} ouvrir={() => ouvrir(carte)} />)}
      </section>
      {equipes.length === 0 && (
        <EtatVide
          carte icone={HardHat} titre={isPt ? 'Nenhuma equipa' : 'Aucune équipe'}
          phrase={isPt ? 'Crie equipas e atribua-as às suas obras' : 'Créez des équipes et affectez-les à vos chantiers'}
        >
          {modifiable && <button type="button" className="btn btn-y" onClick={() => ouvrir()}><Plus className="i" aria-hidden="true" />{isPt ? 'Criar equipa' : 'Créer une équipe'}</button>}
        </EtatVide>
      )}
    </>
  )
}

/** Le métier se lit d'abord dans la fin du nom (« Équipe A · Façades »), sinon dans la spécialité. */
function metierDeLEquipe(nom: string, specialite: string) {
  const duNom = metierDe(nom.split(' · ').pop() ?? '')
  return duNom.famille === 'autres' ? metierDe(specialite) : duNom
}

function Carte({ carte, membresInconnus, ouvrir }: Readonly<{ carte: CarteEquipe; membresInconnus?: Manque; ouvrir: () => void }>) {
  const isPt = useLocale() === 'pt'
  const { equipe, specialite, membres, chef, coutHoraire } = carte
  const nom = nomDeLEquipe(equipe, isPt)
  const { icone, teinte } = metierDeLEquipe(nom, specialite)
  const auTravail = membres.length > 0
  const etat = auTravail ? { pt: 'Operacional', fr: 'Opérationnel' } : { pt: 'Em repouso', fr: 'Au repos' }
  return (
    <article className="card eq-c clk" {...ouverture(ouvrir)}>
      <div className="eq-top">
        <Tuile icone={icone} teinte={teinte} grande />
        <div><h3>{nom}</h3><span className="cap">{specialite || (isPt ? 'Sem especialidade' : 'Sans spécialité')}</span></div>
        {!membresInconnus && <Statut ton={auTravail ? 'ok' : 'mute'}>{isPt ? etat.pt : etat.fr}</Statut>}
      </div>
      <dl className="eq-dl">
        <div><dt>{isPt ? 'Encarregado' : "Chef d'équipe"}</dt><dd>{chef && !membresInconnus ? <Role type="chef_chantier">{chef.nom}</Role> : ABSENT}</dd></div>
        <div><dt>{isPt ? 'Membros' : 'Membres'}</dt><dd>{membresInconnus ? ABSENT : membres.length}</dd></div>
        <div><dt>{isPt ? 'Custo/h' : 'Coût/h'}</dt><dd>{membresInconnus ? ABSENT : auCentime(coutHoraire)}</dd></div>
      </dl>
      <div className="members">
        {membresInconnus && <span className="cap">{phraseDuManque(membresInconnus, isPt)}</span>}
        {!membresInconnus && !auTravail && <span className="cap">{isPt ? 'Sem membros' : 'Aucun membre'}</span>}
        {!membresInconnus && membres.map((membre) => <span key={membre.id} className="member"><Avatar nom={membre.nom} />{membre.nom}</span>)}
      </div>
    </article>
  )
}
