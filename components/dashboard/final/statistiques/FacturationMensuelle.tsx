'use client'

import { douzeDerniersMois, totauxParMois } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { classes } from '../commun/classes'
import { Colonnes, detailDuMois, TableauDesMois } from '../commun/Colonnes'
import { euros, moisSousColonne } from '../commun/formats'
import { estManque, phraseDuManque } from '../commun/manque'
import { COULEURS } from '../commun/traces'
import type { Finances } from '../commun/useFinances'

const NOMBRE_DE_MOIS = 6
/** Rang du mois en cours : le dernier. */
const EN_COURS = NOMBRE_DE_MOIS - 1

/** Une barre par mois, en % de la hauteur : la plus haute laisse la place de son montant, un petit montant se voit encore. */
function hauteurs(montants: readonly number[]): string[] {
  const maximum = Math.max(1, ...montants) / 0.92
  return montants.map((montant) => `${Math.max((montant / maximum) * 100, montant > 0 ? 1.5 : 0).toFixed(1)}%`)
}

/** Carte « Facturation mensuelle » : les six derniers mois. */
export default function FacturationMensuelle({ facturation, aujourdhui }: Readonly<Pick<Finances, 'facturation' | 'aujourdhui'>>) {
  const isPt = useLocale() === 'pt'
  const titre = isPt ? 'Faturação mensal (últimos 6 meses)' : 'Facturation mensuelle (6 derniers mois)'
  if (estManque(facturation)) return <Carte titre={titre} className="graf-c"><p className="vazio">{phraseDuManque(facturation, isPt)}</p></Carte>

  const mois = douzeDerniersMois(aujourdhui).slice(-NOMBRE_DE_MOIS)
  const serie = { mois, valeurs: totauxParMois(facturation.factures, mois), libelle: isPt ? 'Faturado' : 'Facturé', couleur: COULEURS.y }
  const hauts = hauteurs(serie.valeurs)
  return (
    <Carte titre={titre} className="graf-c">
      <div className="lbl-cur">
        <div className="chart">
          <Colonnes
            libelle={isPt ? 'Faturação por mês' : 'Facturation par mois'} nombre={NOMBRE_DE_MOIS} enCours={EN_COURS}
            detail={(i) => detailDuMois(serie, i, isPt)} haut={-6} className="plot"
          >
            {(classeDe) => (
              <div className="cols">
                {serie.valeurs.map((montant, i) => (
                  <div key={mois[i].getTime()} className={classes('colm', i === EN_COURS && 'cur', classeDe(i))}>
                    <span className="ax-band" />
                    <div className="bar" style={{ height: hauts[i] }}><em>{euros(montant)}</em></div>
                    <span className="xl">{moisSousColonne(mois[i], isPt)}</span>
                  </div>
                ))}
              </div>
            )}
          </Colonnes>
        </div>
      </div>
      <TableauDesMois titre={titre} mois={mois} valeurs={serie.valeurs} libelle={serie.libelle} />
    </Carte>
  )
}
