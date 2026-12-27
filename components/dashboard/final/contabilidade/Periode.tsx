import { useLocale } from '@/lib/i18n/context'
import { Onglets } from '../commun/Onglets'
import { anneesProposees, choixDeLaPeriode, periodeEnMots, trimestreDe, type GenreDePeriode, type PeriodeChoisie } from './periode'

interface PeriodeProps {
  periode: PeriodeChoisie
  choisir: (periode: PeriodeChoisie) => void
  /** Jours des ventes, des dépenses et des prestations : leurs années sont proposées. */
  jours: readonly (string | null)[]
  aujourdhui: Date
}

const GENRES: readonly { id: GenreDePeriode; pt: string; fr: string }[] = [
  { id: 'mois', pt: 'Mês', fr: 'Mois' }, { id: 'trimestre', pt: 'Trimestre', fr: 'Trimestre' }, { id: 'annee', pt: 'Ano', fr: 'Année' },
]

/** Période des cinq onglets : l'année, puis un mois, un trimestre ou l'année entière. */
export function Periode({ periode, choisir, jours, aujourdhui }: Readonly<PeriodeProps>) {
  const isPt = useLocale() === 'pt'
  const { genre, annee, mois } = periode
  const choix = choixDeLaPeriode(periode, isPt)
  const estChoisi = (rang: number) => (genre === 'mois' ? rang === mois : trimestreDe(rang) === trimestreDe(mois))
  return (
    <div className="cb-per">
      <select aria-label={isPt ? 'Ano' : 'Année'} value={annee} onChange={(e) => choisir({ ...periode, annee: Number(e.target.value) })}>
        {anneesProposees(jours, aujourdhui, annee).map((une) => <option key={une}>{une}</option>)}
      </select>
      <Onglets
        libelle={isPt ? 'Período' : 'Période'} genre="affichage" actif={genre} onChoisir={(id) => choisir({ ...periode, genre: id })}
        choix={GENRES.map(({ id, pt, fr }) => ({ id, libelle: isPt ? pt : fr }))}
      />
      {choix.length > 0 && (
        <div className="cb-bar" role="group" aria-label={GENRES.find(({ id }) => id === genre)?.[isPt ? 'pt' : 'fr']}>
          {choix.map(({ mois: rang, libelle }) => (
            <button key={rang} type="button" className={estChoisi(rang) ? 'on' : undefined} aria-pressed={estChoisi(rang)} onClick={() => choisir({ ...periode, mois: rang })}>{libelle}</button>
          ))}
        </div>
      )}
      <span className="cap">{periodeEnMots(periode, isPt)}</span>
    </div>
  )
}
