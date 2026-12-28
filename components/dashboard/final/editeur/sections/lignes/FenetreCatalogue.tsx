'use client'

import { useState } from 'react'
import { BookOpen, Info, Rows3 } from 'lucide-react'
import { libellePrixCatalogue } from '@/lib/devis-prerempli'
import type { ServiceBasic } from '@/lib/devis-types'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../../../commun/Champ'
import { couperUnMotLong } from '../../../commun/classes'
import { Tuile } from '../../../commun/Etiquettes'
import { Fenetre } from '../../../commun/Fenetre'
import { euros } from '../../../commun/formats'
import { FAMILLES, metierDe, type FamilleDeMetier } from '../../../commun/metiers'
import { ligneVierge, uniteDeLElement, type Unite } from './ligne'
import type { Tableau } from './tables'

/** Éléments rangés par métier, dans l'ordre où le catalogue les donne. */
function parFamille(elements: readonly ServiceBasic[]): [FamilleDeMetier, ServiceBasic[]][] {
  const groupes = new Map<FamilleDeMetier, ServiceBasic[]>()
  for (const element of elements) {
    const { famille } = metierDe(element.name)
    groupes.set(famille, [...(groupes.get(famille) ?? []), element])
  }
  return [...groupes]
}

interface FenetreCatalogueProps {
  /** Nom de l'écran, au-dessus du titre. */
  ecran: string
  tableau: Tableau
  unites: readonly Unite[]
  /** `ligne` : numéro de celle à remplir ; aucune : une ligne ajoutée. */
  choisir: (element: ServiceBasic, ligne: number | null) => void
  fermer: () => void
}

/** Catalogue de la société : un clic remplit une ligne et ferme la fenêtre. */
export function FenetreCatalogue({ ecran, tableau, unites, choisir, fermer }: Readonly<FenetreCatalogueProps>) {
  const isPt = useLocale() === 'pt'
  const remplies = tableau.lignes.filter((ligne) => !ligneVierge(ligne))
  const vierge = tableau.lignes.find(ligneVierge)
  const [ligne, setLigne] = useState('')
  const etapes = isPt ? ' (com as suas etapas)' : ' (avec ses étapes)'
  const aide = isPt ? 'Escolha um item para o acrescentar à tabela' : "Choisissez un élément pour l'ajouter au tableau"
  const aucun = isPt ? 'Nenhum item no catálogo. Crie-o no separador Catálogo de serviços.' : "Aucun élément dans le catalogue. Créez-le dans l'onglet Prestations."
  const sansNom = isPt ? 'Linha sem designação' : 'Ligne sans désignation'
  const inviter = `${aide}${tableau.avecEtapesReprises ? etapes : ''}.`
  const prixDe = (element: ServiceBasic): string => {
    const prix = libellePrixCatalogue(element, euros)
    if (!prix) return isPt ? 'a orçamentar' : 'à chiffrer'
    const unite = unites.find(({ valeur }) => valeur === uniteDeLElement(element))
    return unite ? `${prix} / ${unite.court}` : prix
  }
  return (
    <Fenetre
      icone={BookOpen} couleur="b" large ecran={ecran} titre={`${isPt ? 'Catálogo Serviços' : 'Catalogue Services'} · ${tableau.nom}`}
      action={isPt ? 'Fechar' : 'Fermer'} fermer={fermer}
    >
      <p className="cap jn-nt"><Info className="i" aria-hidden="true" />{tableau.elements.length === 0 ? aucun : inviter}</p>
      {/* Le formulaire actuel ouvre le catalogue depuis une ligne : une ligne déjà écrite peut donc encore en être remplacée. */}
      {remplies.length > 0 && tableau.elements.length > 0 && (
        <Champ genre="liste" icone={Rows3} couleur="b" libelle={isPt ? 'Linha a preencher' : 'Ligne à remplir'} value={ligne} onChange={(e) => setLigne(e.target.value)}>
          <option value="">{isPt ? 'Nova linha' : 'Nouvelle ligne'}</option>
          {remplies.map(({ id, description }) => <option key={id} value={id}>{description || sansNom}</option>)}
        </Champ>
      )}
      <div className="oc-catl">
        {parFamille(tableau.elements).map(([famille, elements]) => (
          <Famille key={famille} famille={famille} elements={elements} prixDe={prixDe} choisir={(element) => choisir(element, ligne ? Number(ligne) : vierge?.id ?? null)} />
        ))}
      </div>
    </Fenetre>
  )
}

interface FamilleProps {
  famille: FamilleDeMetier
  elements: readonly ServiceBasic[]
  prixDe: (element: ServiceBasic) => string
  choisir: (element: ServiceBasic) => void
}

function Famille({ famille, elements, prixDe, choisir }: Readonly<FamilleProps>) {
  const isPt = useLocale() === 'pt'
  const { teinte, pt, fr } = FAMILLES[famille]
  return (
    <>
      <h3 className={`oc-h3 jn-lt tom tom-${teinte}`}>{isPt ? pt : fr}</h3>
      {elements.map((element) => {
        const metier = metierDe(element.name)
        return (
          <button key={element.id} type="button" className="oc-ci" onClick={() => choisir(element)}>
            <Tuile icone={metier.icone} teinte={metier.teinte} />
            <span className="c2"><b style={couperUnMotLong(element.name)}>{element.name}</b></span>
            <span className="jn-v">{prixDe(element)}</span>
          </button>
        )
      })}
    </>
  )
}
