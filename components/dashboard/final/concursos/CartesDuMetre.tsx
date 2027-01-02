'use client'

import { plusGrosLots, type ConcursoLu } from '@/lib/btp/concursos'
import { somme } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { CarteAnneau, type PartDAnneau } from '../commun/CarteAnneau'
import { CarteBarres } from '../commun/CarteBarres'
import { ABSENT, euros, pourcent } from '../commun/formats'
import { FAMILLES, metierDe, type FamilleDeMetier } from '../commun/metiers'

/** Sous le tableau : le poids de chaque lot, et celui de chaque métier. À un seul lot, il n'y a rien à comparer. */
export function CartesDuMetre({ concurso }: Readonly<{ concurso: ConcursoLu }>) {
  const isPt = useLocale() === 'pt'
  if (concurso.lots.length < 2 || concurso.total <= 0) return null
  return (
    <section className="es-r2 mt2">
      <CarteBarres
        titre={isPt ? 'Peso de cada lote' : 'Poids de chaque lot'} sousTitre={isPt ? 'Parte do total sem IVA' : 'Part du total HT'}
        barres={plusGrosLots(concurso).map(({ numero, designation, montantHT, part }, rang) => {
          const { icone, teinte } = metierDe(designation)
          return {
            cle: `lot-${rang + 1}`, icone, teinte, libelle: designation || ABSENT, precision: `${isPt ? 'Lote' : 'Lot'} ${numero || ABSENT}`,
            texte: pourcent(part), valeur: Math.max(0, montantHT),
          }
        })}
      />
      <CarteAnneau
        titre={isPt ? 'Repartição por especialidade' : 'Répartition par métier'} parts={parMetier(concurso, isPt)}
        total={euros(concurso.total)} legende={isPt ? 'sem IVA' : 'HT'}
      />
    </section>
  )
}

/** Montant de chaque famille de métier, le plus gros d'abord. */
function parMetier({ lots }: ConcursoLu, isPt: boolean): PartDAnneau[] {
  const montants = new Map<FamilleDeMetier, number>()
  for (const { designation, montantHT } of lots) {
    const { famille } = metierDe(designation)
    montants.set(famille, somme([montants.get(famille) ?? 0, montantHT]))
  }
  // La couleur de leur icône, sauf à côté de l'électricité, qui a la même.
  const autres = montants.has('y') ? FAMILLES.autres.couleur : FAMILLES.y.couleur
  return [...montants].filter(([, valeur]) => valeur > 0).sort(([, a], [, b]) => b - a).map(([famille, valeur]) => ({
    cle: famille, libelle: FAMILLES[famille][isPt ? 'pt' : 'fr'], texte: euros(valeur), couleur: famille === 'autres' ? autres : FAMILLES[famille].couleur, valeur,
  }))
}
