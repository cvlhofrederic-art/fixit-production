'use client'

import { CATEGORIES_CONTA, type CategorieConta, type ContaEcran, type FiltresContas } from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { BarreOutils, Filtres, Recherche } from '../commun/BarreOutils'
import { avecLaVue, lignesDe, personnesDe, vueDe, type Vue } from './filtres'
import { motsDesContas, nomDeLaCategorie } from './textes'

interface OutilsProps {
  /** Dépenses du mois que la recherche laisse voir : les filtres disent combien ils en gardent. */
  trouvees: readonly ContaEcran[]
  /** Toutes les dépenses du mois : d'elles viennent les catégories et les personnes proposées. */
  contas: readonly ContaEcran[]
  frappe: string
  setFrappe: (frappe: string) => void
  filtres: FiltresContas
  setFiltres: (filtres: FiltresContas) => void
  gestion: boolean
  pays: Country
}

/** La liste prend la largeur du plus long nom : au téléphone, un nom très long la ferait sortir de la carte. */
const DANS_LA_CARTE = { maxWidth: '100%' } as const

/** Recherche, listes à choix et filtres : tous se combinent. */
export function OutilsDesContas({ trouvees, contas, frappe, setFrappe, filtres, setFiltres, gestion, pays }: Readonly<OutilsProps>) {
  const isPt = useLocale() === 'pt'
  const T = motsDesContas(isPt, pays)
  const categories = CATEGORIES_CONTA.filter((categorie) => contas.some((conta) => conta.categorie === categorie))
  const vue = (id: Vue, libelle: string) => ({ id, libelle, nombre: lignesDe(trouvees, avecLaVue(filtres, id)).length })
  const choix = [vue('toutes', T.toutes), vue('aRembourser', T.aRembourser), vue('sansJustificatif', T.sansJustificatif), vue('sansNif', T.sansNif)]
  return (
    <>
      <BarreOutils classe="mk-f">
        <Recherche
          libelle={isPt ? 'Pesquisar uma conta' : 'Rechercher une dépense'} invite={invite(gestion, isPt)} valeur={frappe} onChanger={setFrappe}
          effacer={isPt ? 'Limpar a pesquisa' : 'Effacer la recherche'}
        />
        <select aria-label={T.categorie} value={filtres.categorie ?? ''} onChange={(e) => setFiltres({ ...filtres, categorie: (e.target.value || null) as CategorieConta | null })}>
          <option value="">{isPt ? 'Todas as categorias' : 'Toutes les catégories'}</option>
          {categories.map((categorie) => <option key={categorie} value={categorie}>{nomDeLaCategorie(categorie, isPt)}</option>)}
        </select>
        {gestion && (
          <select aria-label={T.employe} style={DANS_LA_CARTE} value={filtres.employe ?? ''} onChange={(e) => setFiltres({ ...filtres, employe: e.target.value || null })}>
            <option value="">{T.tousEmployes}</option>
            {personnesDe(contas).map(({ cle, nom }) => <option key={cle} value={cle}>{nom}</option>)}
          </select>
        )}
      </BarreOutils>
      <BarreOutils>
        <Filtres libelle={isPt ? 'Filtrar as contas' : 'Filtrer les dépenses'} choix={choix} actif={vueDe(filtres)} onChoisir={(id) => setFiltres(avecLaVue(filtres, id))} />
      </BarreOutils>
    </>
  )
}

function invite(gestion: boolean, isPt: boolean): string {
  if (gestion) return isPt ? 'Fornecedor, nota, obra, colaborador…' : 'Fournisseur, note, chantier, employé…'
  return isPt ? 'Fornecedor, nota, obra…' : 'Fournisseur, note, chantier…'
}
