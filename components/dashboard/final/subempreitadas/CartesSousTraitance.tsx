'use client'

import { montantDe, specialitesDe, type BilanSousTraitance } from '@/lib/btp/sous-traitance'
import { useLocale } from '@/lib/i18n/context'
import { CarteAnneau } from '../commun/CarteAnneau'
import { CarteBarres } from '../commun/CarteBarres'
import { couperUnMotLong } from '../commun/classes'
import { ABSENT, compteInsecable, euros } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { COULEURS } from '../commun/traces'
import { STATUTS } from './statuts'

interface CartesSousTraitanceProps {
  bilan: BilanSousTraitance
  /** Tous les contrats, refusés compris. */
  nombre: number
}

/** Sous la liste : l'argent confié à chaque corps d'état, puis celui de chaque statut. */
export function CartesSousTraitance({ bilan: { retenus, parStatut }, nombre }: Readonly<CartesSousTraitanceProps>) {
  const isPt = useLocale() === 'pt'
  // Ce qui est acquis d'abord.
  const statuts = (['agréé', 'en_attente', 'refusé'] as const).map((statut) => ({ statut, montant: montantDe(parStatut[statut]) })).filter(({ montant }) => montant > 0)
  const plusieurs = isPt ? 'empresas' : 'entreprises'
  const nomDe = (entreprises: readonly string[]) => (entreprises.length === 1 ? entreprises[0] || ABSENT : `${entreprises.length} ${plusieurs}`)
  return (
    <section className="es-r2 mt2">
      <CarteBarres
        titre={isPt ? 'Montante por especialidade' : 'Montant par spécialité'} sousTitre={isPt ? 'Sem os recusados' : 'Hors refusés'}
        barres={specialitesDe(retenus).map(({ lot, entreprises, montant }) => {
          const { icone, teinte } = metierDe(lot)
          return { cle: lot, icone, teinte, libelle: lot || (isPt ? 'Sem lote' : 'Sans lot'), precision: <span style={couperUnMotLong(nomDe(entreprises))}>{nomDe(entreprises)}</span>, texte: euros(montant), valeur: montant }
        })}
      />
      <CarteAnneau
        titre={isPt ? 'Montante por estado' : 'Montant par statut'}
        parts={statuts.map(({ statut, montant }) => ({
          cle: statut, libelle: STATUTS[statut].plusieurs[isPt ? 'pt' : 'fr'], texte: euros(montant), couleur: COULEURS[STATUTS[statut].couleur], valeur: montant,
        }))}
        total={euros(statuts.reduce((total, { montant }) => total + montant, 0))} legende={compteInsecable(nombre, isPt ? 'subempreitada' : 'contrat', isPt ? 'subempreitadas' : 'contrats', isPt)}
      />
    </section>
  )
}
