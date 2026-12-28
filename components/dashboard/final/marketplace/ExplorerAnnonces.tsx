'use client'

import { Fragment, useMemo } from 'react'
import { Clock, Eye, Filter, MapPin, MessageCircle } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { annonceTrouvee, type AnnonceLue, type FiltresDesAnnonces } from '@/lib/marketplace/annonces'
import { MARKETPLACE_CATEGORIES } from '@/lib/marketplace-btp-types'
import { BarreOutils } from '../commun/BarreOutils'
import { couperUnMotLong } from '../commun/classes'
import { EnLecture } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { ABSENT } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { anciennete, annoncesEnMots, nomDeLaCategorie, nomDeLEtat, nomDuPays, nomDuType, prixANegocier, prixDe, reperesDe, vuesEnMots } from './textes'

export interface ExplorerProps {
  /** `undefined` : première lecture sous ces filtres. */
  annonces: readonly AnnonceLue[] | Manque | undefined
  /** Le serveur n'a rendu que les plus récentes. */
  coupee: boolean
  recherche: string
  filtres: FiltresDesAnnonces
  filtrer: (filtres: FiltresDesAnnonces) => void
  relire: () => void
  enCours: boolean
  /** Pays de la société : celui des autres annonces s'écrit à côté de leur ville. */
  pays: string
  /** Absent : ce compte n'écrit pas aux vendeurs. */
  contacter?: (annonce: AnnonceLue) => void
}

/** Toutes les annonces en ligne, avec leurs filtres. */
export function ExplorerAnnonces({ annonces, coupee, recherche, filtres, filtrer, relire, enCours, pays, contacter }: Readonly<ExplorerProps>) {
  const isPt = useLocale() === 'pt'
  const trouvees = useMemo(
    () => (annonces === undefined || estManque(annonces) ? [] : annonces.filter((annonce) => annonceTrouvee(annonce, recherche, nomDuType(annonce.type, isPt)))),
    [annonces, recherche, isPt],
  )
  const lue = annonces !== undefined && !estManque(annonces)
  return (
    <>
      <BarreOutils classe="mk-f">
        <select aria-label={isPt ? 'Categoria' : 'Catégorie'} value={filtres.categorie} onChange={(e) => filtrer({ ...filtres, categorie: e.target.value })}>
          <option value="">{isPt ? 'Todas as categorias' : 'Toutes les catégories'}</option>
          {MARKETPLACE_CATEGORIES.map(({ id }) => <option key={id} value={id}>{nomDeLaCategorie(id, isPt)}</option>)}
        </select>
        <select aria-label={isPt ? 'Tipo' : 'Type'} value={filtres.type} onChange={(e) => filtrer({ ...filtres, type: e.target.value })}>
          <option value="">{isPt ? 'Venda e aluguer' : 'Vente et location'}</option>
          <option value="vente">{nomDuType('vente', isPt)}</option>
          <option value="location">{nomDuType('location', isPt)}</option>
        </select>
        <button type="button" className="btn" aria-busy={enCours} onClick={relire}><Filter className="i" aria-hidden="true" />{isPt ? 'Filtrar' : 'Filtrer'}</button>
        {lue && <span className="cap" role="status">{annoncesEnMots(trouvees.length, isPt)}{coupee && ` · ${phraseDuManque('incomplète', isPt)}`}</span>}
      </BarreOutils>
      <Liste annonces={annonces} trouvees={trouvees} filtree={Boolean(recherche.trim() || filtres.categorie || filtres.type)} pays={pays} contacter={contacter} />
    </>
  )
}

interface ListeProps extends Pick<ExplorerProps, 'annonces' | 'pays' | 'contacter'> {
  trouvees: readonly AnnonceLue[]
  filtree: boolean
}

function Liste({ annonces, trouvees, filtree, pays, contacter }: Readonly<ListeProps>) {
  const isPt = useLocale() === 'pt'
  if (annonces === undefined) return <EnLecture />
  if (estManque(annonces)) return <div className="card"><p className="vazio">{phraseDuManque(annonces, isPt)}</p></div>
  if (trouvees.length === 0 && filtree) return <div className="mk-grid"><EtatVide carte titre={isPt ? 'Nenhum anúncio corresponde à pesquisa' : 'Aucune annonce ne correspond à la recherche'} /></div>
  if (trouvees.length === 0) {
    return (
      <div className="mk-grid">
        <EtatVide carte titre={isPt ? 'Nenhum anúncio disponível' : 'Aucune annonce disponible'} phrase={isPt ? 'Seja o primeiro a publicar!' : 'Soyez le premier à publier !'} />
      </div>
    )
  }
  return <div className="mk-grid">{trouvees.map((annonce) => <CarteDeLAnnonce key={annonce.id} annonce={annonce} pays={pays} contacter={contacter} />)}</div>
}

/** Ville, pays s'il n'est pas celui de la société, marque et modèle, année. */
function reperesDeLAnnonce({ lieu, pays: sien, marque, modele, annee }: AnnonceLue, pays: string, isPt: boolean): string {
  const ailleurs = sien && sien !== pays ? nomDuPays(sien, isPt) : ''
  return [lieu || (ailleurs ? '' : ABSENT), ailleurs, [marque, modele].filter(Boolean).join(' '), annee].filter(Boolean).join(' · ')
}

function CarteDeLAnnonce({ annonce, pays, contacter }: Readonly<{ annonce: AnnonceLue; pays: string; contacter?: (annonce: AnnonceLue) => void }>) {
  const isPt = useLocale() === 'pt'
  const { titre, description, categorie, type, etat, photo, vues, age, maison } = annonce
  const { icone: Icone, famille } = reperesDe(categorie)
  const reperes = reperesDeLAnnonce(annonce, pays, isPt)
  return (
    <article className="card mk-c">
      {/* La photo du vendeur vient de l'extérieur : l'optimiseur d'images du site ne la connaît pas. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div className={`mk-img f-${famille}`}>{photo ? <img src={photo} alt="" loading="lazy" /> : <Icone className="i" aria-hidden="true" />}</div>
      <div className="mk-b">
        <p className="mk-meta">{nomDeLaCategorie(categorie, isPt)} · {nomDuType(type, isPt)} · {nomDeLEtat(etat, isPt)}</p>
        <h3 style={couperUnMotLong(titre)}>{titre || ABSENT}</h3>
        <PrixDeLAnnonce annonce={annonce} isPt={isPt} />
        <p className="bo-m" style={couperUnMotLong(reperes)}><MapPin className="i" aria-hidden="true" />{reperes}</p>
        <p className="bo-m"><Clock className="i" aria-hidden="true" />{anciennete(age, isPt)} · <Eye className="i" aria-hidden="true" />{vuesEnMots(vues, isPt)}</p>
        {description && <p className="bo-d" style={couperUnMotLong(description)}>{description}</p>}
        <div className="bo-a">
          {maison && <span className="bo-env">{isPt ? 'O seu anúncio' : 'Votre annonce'}</span>}
          {!maison && contacter && (
            <button type="button" className="btn btn-y" onClick={() => contacter(annonce)}><MessageCircle className="i" aria-hidden="true" />{isPt ? 'Contactar vendedor' : 'Contacter le vendeur'}</button>
          )}
        </div>
      </div>
    </article>
  )
}

function PrixDeLAnnonce({ annonce, isPt }: Readonly<{ annonce: AnnonceLue; isPt: boolean }>) {
  const prix = prixDe(annonce, isPt)
  return (
    <p className="mk-p">
      {prix.length === 0 && <b>{prixANegocier(isPt)}</b>}
      {prix.map(({ montant, suite }, i) => <Fragment key={suite}>{i > 0 && ' · '}<b>{montant}</b>{suite}</Fragment>)}
    </p>
  )
}
