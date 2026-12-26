'use client'

import { MoveRight, Pencil, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import type { InventaireOutillage, SelectionOutils } from '@/hooks/dashboard/useInventaireOutillage'
import { derniereMention } from '@/lib/btp/outillage-ecran'
import { groupeDe, type GroupeOutil, type OutilEcran, type VerificationEcran } from '@/lib/btp/outillage-regles'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, compte } from '../commun/formats'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { enOutils, jourEcrit, lieuDeLOutil, nomDuGroupe, precisions, quantiteTotale, repereDuGroupe, type Lieux } from './lignes'
import { OptionsDuLieu } from './OptionsDuLieu'

/** Ce que les boutons d'une ligne ouvrent. */
export interface GestesDeLigne<L> {
  modifier: (ligne: L) => void
  supprimer: (ligne: L) => void
}

interface ListeDesOutilsProps extends GestesDeLigne<OutilEcran> {
  lieux: Lieux
  inventaire: InventaireOutillage
  selection: SelectionOutils
  ajouter: () => void
  deplacer: () => void
}

/** Onglet « Outils » : recherche, filtres, sélection à déplacer, et le tableau des outils. */
export default function ListeDesOutils({ lieux, inventaire, selection, ajouter, deplacer, ...gestes }: Readonly<ListeDesOutilsProps>) {
  const { isPt } = lieux
  const { outils, filtres, recherche, filtreLieu, groupeActif, sansCategorie } = inventaire
  const deplacerLaSelection = () => {
    if (selection.ids.length > 0) deplacer()
    else toast.error(isPt ? 'Selecione pelo menos uma ferramenta' : 'Sélectionnez au moins un outil')
  }
  return (
    <article className="card list">
      <div className="rh-bar">
        <div className="search sm">
          <input
            type="search" placeholder={isPt ? 'Pesquisar uma ferramenta…' : 'Rechercher un outil…'} aria-label={isPt ? 'Pesquisar' : 'Rechercher'}
            value={recherche} onChange={(e) => inventaire.setRecherche(e.target.value)}
          />
        </div>
        <select aria-label={isPt ? 'Localização' : 'Localisation'} value={filtreLieu} onChange={(e) => inventaire.setFiltreLieu(e.target.value)}>
          <OptionsDuLieu lieux={lieux} valeur={filtreLieu} filtre />
        </select>
        <select aria-label={isPt ? 'Categoria' : 'Catégorie'} value={groupeActif} onChange={(e) => inventaire.setFiltreGroupe(e.target.value as '' | GroupeOutil)}>
          <option value="">{isPt ? 'Todas as categorias' : 'Toutes les catégories'}</option>
          {inventaire.groupesDuRepertoire.map((groupe) => (
            <option key={groupe} value={groupe}>{`${nomDuGroupe(groupe, isPt)} (${inventaire.nombreDans(groupe)})`}</option>
          ))}
        </select>
        <button type="button" className="btn" onClick={deplacerLaSelection}><MoveRight className="i" aria-hidden="true" />{isPt ? 'Deslocar a seleção' : 'Déplacer la sélection'}</button>
        <button type="button" className="btn btn-y" onClick={ajouter}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}</button>
      </div>
      {sansCategorie > 0 && <p className="cap rh-cap">{phraseSansCategorie(sansCategorie, isPt)}</p>}
      <TableauAdaptatif
        libelle={isPt ? 'Ferramentas' : 'Outils'} className="fv-t" colonnes={colonnesDesOutils(lieux, selection, gestes)} lignes={filtres} cleDe={({ id }) => id}
        filtre={[recherche, filtreLieu, groupeActif].join('|')} vide={outils.length === 0 ? inventaireVide(isPt) : aucunAvecCesFiltres(isPt)}
      />
      <p className="cap rh-cap">
        {`${enOutils(filtres.length, isPt)} · ${compte(quantiteTotale(filtres), isPt ? 'unidade' : 'unité', isPt ? 'unidades' : 'unités', isPt)}`}
      </p>
    </article>
  )
}

const aucunAvecCesFiltres = (isPt: boolean) => (isPt ? 'Nenhuma ferramenta com estes filtros.' : 'Aucun outil avec ces filtres.')
const inventaireVide = (isPt: boolean) => (isPt
  ? 'Ainda não há ferramentas. Adicione as ferramentas da empresa e indique onde estão: o encarregado de cada obra verifica-as à sexta-feira.'
  : "Aucun outil pour l'instant. Ajoutez les outils de la société et indiquez où ils sont : le chef de chaque chantier les vérifie le vendredi.")
const phraseSansCategorie = (n: number, isPt: boolean) => (isPt
  ? `${enOutils(n, isPt)} ainda sem categoria: escolha-a em « Editar ».`
  : `${enOutils(n, isPt)} encore sans catégorie : choisissez-la dans « Modifier ».`)

function colonnesDesOutils(lieux: Lieux, selection: SelectionOutils, gestes: GestesDeLigne<OutilEcran>): readonly Colonne<OutilEcran>[] {
  const { contexte, isPt } = lieux
  return [
    {
      id: 'choix', classe: 'ck', telephone: ['case'],
      titre: <input type="checkbox" aria-label={isPt ? 'Selecionar tudo' : 'Tout sélectionner'} checked={selection.tousCoches} onChange={selection.toutBasculer} />,
      cellule: ({ id, nom }) => (
        <input type="checkbox" aria-label={`${isPt ? 'Selecionar' : 'Sélectionner'} ${nom}`} checked={selection.coche(id)} onChange={() => selection.basculer(id)} />
      ),
    },
    { id: 'outil', titre: isPt ? 'Ferramenta' : 'Outil', telephone: ['titre'], cellule: (outil) => <Nom outil={outil} isPt={isPt} /> },
    { id: 'quantite', titre: isPt ? 'Qtd.' : 'Qté', classe: 'num', telephone: ['tiers', 4], cellule: ({ quantite }) => quantite },
    {
      id: 'lieu', titre: isPt ? 'Localização' : 'Localisation', telephone: ['tiers', 5],
      cellule: (outil, rangees) => {
        const { nom, vehiculeA } = lieuDeLOutil(outil, lieux)
        return <>{nom}{vehiculeA && <small className="fv-sub">{vehiculeA}</small>}{rangees}</>
      },
    },
    {
      id: 'verification', titre: isPt ? 'Última verificação' : 'Dernière vérification', telephone: ['tiers', 6],
      etroit: { etape: 1, sous: 'lieu', avant: isPt ? 'verificada' : 'vérifié' },
      cellule: ({ id }) => derniereVerification(id, contexte.verifications, isPt),
    },
    {
      id: 'actions', titre: isPt ? 'Ações' : 'Actions', classeCellule: 'nw', telephone: ['actions'], etroit: { etape: 2, forme: 'icones' },
      cellule: (outil) => <BoutonsDeLigne objet={outil.nom} modifier={() => gestes.modifier(outil)} supprimer={() => gestes.supprimer(outil)} isPt={isPt} />,
    },
  ]
}

function Nom({ outil, isPt }: Readonly<{ outil: OutilEcran; isPt: boolean }>) {
  const groupe = groupeDe(outil)
  return (
    <span className="c-ic">
      <Tuile {...repereDuGroupe(groupe)} />
      <span className="c2">
        <b>{outil.nom}</b>
        {outil.etat === 'en_panne' && <> <Statut ton="bad">{isPt ? 'Avariada' : 'En panne'}</Statut></>}
        <small className="fv-sub">{precisions([nomDuGroupe(groupe, isPt), outil.reference])}</small>
        {outil.notes && <small className="fv-sub">{outil.notes}</small>}
      </span>
    </span>
  )
}

/** Date de la dernière vérification qui cite l'élément, avec ce qui manquait ou était en panne ; un tiret s'il n'y en a pas. */
export function derniereVerification(id: string, verifications: readonly VerificationEcran[], isPt: boolean) {
  const mention = derniereMention(id, verifications)
  if (!mention) return ABSENT
  const jour = jourEcrit(mention.vendredi)
  if (mention.manque) return <>{jour} <Statut ton="bad">{isPt ? 'Em falta' : 'Manquant'}{mention.compte}</Statut></>
  if (mention.enPanne) return <>{jour} <Statut ton="warn">{isPt ? 'Avariada' : 'En panne'}</Statut></>
  return jour
}

interface BoutonsDeLigneProps {
  objet: string
  modifier: () => void
  supprimer: () => void
  isPt: boolean
}

/** Fin d'une ligne : modifier, puis supprimer. */
export function BoutonsDeLigne({ objet, modifier, supprimer, isPt }: Readonly<BoutonsDeLigneProps>) {
  const [libelleModifier, libelleSupprimer] = isPt ? ['Editar', 'Eliminar'] : ['Modifier', 'Supprimer']
  return (
    <>
      <button type="button" className="btn btn-sm" aria-label={`${libelleModifier} ${objet}`} onClick={modifier}><Pencil className="i" aria-hidden="true" />{libelleModifier}</button>
      <button type="button" className="icon-btn sm tf-x" aria-label={`${libelleSupprimer} ${objet}`} title={libelleSupprimer} onClick={supprimer}><X className="i" aria-hidden="true" /></button>
    </>
  )
}
