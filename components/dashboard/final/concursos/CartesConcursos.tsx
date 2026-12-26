'use client'

import { dateDeCle } from '@/lib/agenda/dates'
import { partChiffree, type BilanConcursos, type ConcursoLu } from '@/lib/btp/concursos'
import { somme } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { CarteAnneau } from '../commun/CarteAnneau'
import { CarteBarres, type BarreDeCarte } from '../commun/CarteBarres'
import { ABSENT, euros, INSECABLE, jourMois, nombre, POINT } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { COULEURS } from '../commun/traces'
import { STATUTS } from './statuts'

/** Sous la liste : ce qui est déjà chiffré pour les prochaines remises, et l'argent de chaque statut. Rien sans budget. */
export function CartesConcursos({ bilan: { enCours, parStatut } }: Readonly<{ bilan: BilanConcursos }>) {
  const isPt = useLocale() === 'pt'
  if (parStatut.length === 0) return null
  return (
    <section className={enCours.length > 0 ? 'es-r2 mt2' : 'mt2'}>
      {enCours.length > 0 && (
        <CarteBarres
          titre={isPt ? 'Orçamentação das próximas entregas' : 'Chiffrage des prochaines remises'}
          sousTitre={isPt ? 'Lotes já orçamentados face ao valor base' : 'Lots déjà chiffrés par rapport au budget estimé'}
          surCent barres={enCours.map((concurso) => avanceeDe(concurso, isPt))}
        />
      )}
      <CarteAnneau
        titre={isPt ? 'Montante por estado' : 'Montant par statut'}
        parts={parStatut.map(({ statut, montant }) => ({
          cle: statut, libelle: STATUTS[statut][isPt ? 'pt' : 'fr'], texte: euros(montant), couleur: COULEURS[STATUTS[statut].couleur], valeur: montant,
        }))}
        total={euros(somme(parStatut.map(({ montant }) => montant)))} legende={isPt ? 'valor base' : 'budget estimé'}
      />
    </section>
  )
}

function avanceeDe(concurso: ConcursoLu, isPt: boolean): BarreDeCarte {
  const { id, titre, dateRemise, total } = concurso
  const part = partChiffree(concurso)
  const { icone, teinte } = metierDe(titre)
  const [remiseLe, sansDate] = isPt ? ['entrega a', 'sem data de entrega'] : ['remise le', 'sans date de remise']
  const remise = dateRemise ? `${remiseLe} ${jourMois(dateDeCle(dateRemise))}` : sansDate
  return {
    cle: id, icone, teinte, libelle: titre || ABSENT, valeur: Math.min(100, Math.max(0, part ?? 0)),
    precision: <><span>{remise}</span>{POINT}<span>{euros(total)} {isPt ? 'orçamentados' : 'chiffrés'}</span></>,
    // Sans budget, il n'y a rien à quoi comparer.
    texte: part === null ? ABSENT : `${nombre(part)}${INSECABLE}%`,
  }
}
