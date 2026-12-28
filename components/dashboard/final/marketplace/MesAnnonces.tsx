'use client'

import { Pencil, Trash2 } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { annonceTrouvee, type AnnonceLue } from '@/lib/marketplace/annonces'
import { couperUnMotLong } from '../commun/classes'
import { BoutonAction, Statut } from '../commun/Etiquettes'
import { EtatVide } from '../commun/EtatVide'
import { ABSENT } from '../commun/formats'
import { estManque, type Manque } from '../commun/manque'
import { ListeNonLue, SuiteNonLue } from './ListeIncomplete'
import { demandesEnMots, nomDeLaCategorie, nomDuType, prixEnMots, reperesDe, STATUTS, dire, vuesEnMots } from './textes'

export interface GestesDuVendeur {
  modifier: (annonce: AnnonceLue) => void
  basculer: (annonce: AnnonceLue, bouton: HTMLButtonElement) => void
  supprimer: (annonce: AnnonceLue) => void
}

interface MesAnnoncesProps {
  annonces: readonly AnnonceLue[] | Manque
  relire: () => Promise<boolean>
  /** Le serveur n'a rendu que les plus récentes. */
  coupee: boolean
  recherche: string
  /** Demandes reçues par une annonce ; `undefined` si elles ne sont pas lues. */
  demandesDe: (annonceId: string) => number | undefined
  /** Absents : ce compte ne modifie rien. */
  gestes?: GestesDuVendeur
  /** Annonces dont le changement est en route. */
  enCours: (annonceId: string) => boolean
}

/** Annonces publiées depuis ce compte. */
export function MesAnnonces({ annonces, relire, coupee, recherche, demandesDe, gestes, enCours }: Readonly<MesAnnoncesProps>) {
  const isPt = useLocale() === 'pt'
  if (estManque(annonces)) return <ListeNonLue manque={annonces} relire={relire} />
  const trouvees = annonces.filter((annonce) => annonceTrouvee(annonce, recherche, nomDuType(annonce.type, isPt)))
  return (
    <div className="mk-list">
      {annonces.length === 0 && (
        <EtatVide
          carte titre={isPt ? 'Ainda não publicou anúncios' : "Vous n'avez pas encore publié d'annonces"}
          phrase={isPt ? 'Aqui aparecem os anúncios publicados por esta conta.' : 'Les annonces publiées depuis ce compte apparaissent ici.'}
        />
      )}
      {annonces.length > 0 && trouvees.length === 0 && <EtatVide carte titre={isPt ? 'Nenhum anúncio corresponde à pesquisa' : 'Aucune annonce ne correspond à la recherche'} />}
      {trouvees.map((annonce) => <MonAnnonce key={annonce.id} annonce={annonce} demandes={demandesDe(annonce.id)} gestes={gestes} enCours={enCours(annonce.id)} />)}
      <SuiteNonLue coupee={coupee} />
    </div>
  )
}

interface MonAnnonceProps {
  annonce: AnnonceLue
  demandes: number | undefined
  gestes?: GestesDuVendeur
  enCours: boolean
}

function MonAnnonce({ annonce, demandes, gestes, enCours }: Readonly<MonAnnonceProps>) {
  const isPt = useLocale() === 'pt'
  const { titre, categorie, type, statut, vues } = annonce
  const { icone: Icone, famille } = reperesDe(categorie)
  const active = statut === 'active'
  const [pauser, activer] = isPt ? ['Pausar', 'Ativar'] : ['Mettre en pause', 'Activer']
  const resume = [
    nomDeLaCategorie(categorie, isPt), nomDuType(type, isPt), prixEnMots(annonce, isPt), vuesEnMots(vues, isPt), demandes !== undefined && demandesEnMots(demandes, isPt),
  ].filter(Boolean).join(' · ')
  return (
    <article className="card mk-m">
      <div className={`mk-img sm f-${famille}`}><Icone className="i" aria-hidden="true" /></div>
      <div className="mk-mb">
        {statut && <Statut ton={STATUTS[statut].ton}>{dire(STATUTS[statut].nom, isPt)}</Statut>}
        <h3 style={couperUnMotLong(titre)}>{titre || ABSENT}</h3>
        <p className="cap">{resume}</p>
      </div>
      {gestes && (
        <div className="oc-acts">
          <BoutonAction icone={Pencil} libelle={isPt ? 'Modificar' : 'Modifier'} objet={titre} onClick={() => gestes.modifier(annonce)} />
          <button type="button" className="btn btn-sm" disabled={enCours} aria-label={`${active ? pauser : activer} ${titre}`} onClick={(e) => gestes.basculer(annonce, e.currentTarget)}>
            {active ? pauser : activer}
          </button>
          <BoutonAction danger icone={Trash2} libelle={isPt ? 'Eliminar' : 'Supprimer'} objet={titre} disabled={enCours} onClick={() => gestes.supprimer(annonce)} />
        </div>
      )}
    </article>
  )
}
