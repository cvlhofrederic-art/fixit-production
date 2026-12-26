'use client'

import type { ReactNode } from 'react'
import { Clock, Euro, Percent, TrendingUp, type LucideIcon } from 'lucide-react'
import type { MembresBtp } from '@/hooks/dashboard/useMembresBtp'
import {
  alertesDeSaisie, changerBrut, changerChargesPatronales, changerChargesSalariales, changerCoutHoraire, changerHeures, changerNet,
  coutDeLaSaisie, decompositionDuSalaire, type ModeCalcul, type SaisieMembre,
} from '@/lib/btp/fiche-membre'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { euros, INSECABLE } from '../commun/formats'
import { Onglets } from '../commun/Onglets'
import { Note } from './Note'

const MODES: Readonly<Record<ModeCalcul, { pt: string; fr: string }>> = {
  auto: {
    pt: 'Auto: preencha o salário líquido, o bruto ou o custo horário; os outros dois são calculados com os encargos.',
    fr: 'Auto : renseignez le salaire net, le brut ou le coût horaire ; les deux autres sont calculés avec les charges.',
  },
  manuel: { pt: 'Manual: os três montantes são independentes.', fr: 'Manuel : les trois montants sont indépendants.' },
}

/** Salaire, charges et indemnités d'une personne, et ce qu'elle coûte à la société. Les calculs sont ceux de lib/btp/fiche-membre.ts. */
export default function DonneesFinancieres({ fiche }: Readonly<{ fiche: MembresBtp }>) {
  const isPt = useLocale() === 'pt'
  const { saisie, setSaisie, modeCalcul, setModeCalcul, societe, propositions } = fiche
  const saisir = (champ: 'panier_repas_jour' | 'indemnite_trajet_jour' | 'prime_mensuelle') => (texte: string) =>
    setSaisie({ ...saisie, [champ]: Number.parseFloat(texte) || 0 })
  /** En mode Auto, le montant qui donne les deux autres le dit. */
  const montant = (nom: string, source: SaisieMembre['_lastEdited']) => {
    const mot = isPt ? 'fonte' : 'source'
    return modeCalcul === 'auto' && saisie._lastEdited === source ? `${nom} · ${mot}` : nom
  }

  return (
    <section className="cb-fin">
      <div className="cb-fin-h">
        <h3 className="jn-h"><Tuile icone={Euro} teinte="g" />{isPt ? 'Dados financeiros' : 'Données financières'}</h3>
        <Onglets
          genre="affichage" libelle={isPt ? 'Cálculo' : 'Calcul'} actif={modeCalcul} onChoisir={setModeCalcul}
          choix={[{ id: 'auto', libelle: 'Auto' }, { id: 'manuel', libelle: isPt ? 'Manual' : 'Manuel' }]}
        />
      </div>
      <p className="cap">{MODES[modeCalcul][isPt ? 'pt' : 'fr']}</p>
      <div className="cb-g3">
        <Nombre libelle={isPt ? 'Horas/semana' : 'Heures/semaine'} icone={Clock} couleur="b" pas={0.5} valeur={saisie.heures_hebdo} changer={(texte) => setSaisie(changerHeures(saisie, texte, modeCalcul, propositions.heures))} />
        <Nombre libelle={isPt ? 'Encargos salariais (%)' : 'Charges salariales (%)'} icone={Percent} couleur="y" valeur={saisie.charges_salariales_pct} changer={(texte) => setSaisie(changerChargesSalariales(saisie, texte, modeCalcul))} />
        <Nombre libelle={isPt ? 'Encargos patronais (%)' : 'Charges patronales (%)'} icone={Percent} couleur="y" valeur={saisie.charges_patronales_pct} changer={(texte) => setSaisie(changerChargesPatronales(saisie, texte))} />
      </div>
      <div className="cb-g3">
        <Nombre libelle={montant(isPt ? 'Salário líquido (€)' : 'Salaire net (€)', 'net')} pas={50} valeur={saisie.salaire_net_mensuel} changer={(texte) => setSaisie(changerNet(saisie, texte, modeCalcul))} />
        <Nombre libelle={montant(isPt ? 'Salário bruto (€)' : 'Salaire brut (€)', 'brut')} pas={50} valeur={saisie.salaire_brut_mensuel} changer={(texte) => setSaisie(changerBrut(saisie, texte, modeCalcul))} />
        <Nombre libelle={montant(isPt ? 'Custo horário (€)' : 'Coût horaire (€)', 'horaire')} pas={0.5} valeur={saisie.coutHoraire} changer={(texte) => setSaisie(changerCoutHoraire(saisie, texte, modeCalcul))} />
      </div>
      {alertesDeSaisie(saisie, societe.pays, isPt).map((alerte) => <Note key={alerte} alerte>{alerte}</Note>)}
      <div className="cb-g3">
        <Nombre libelle={isPt ? 'Subsídio de refeição/dia' : 'Indemnité de repas/jour'} pas={0.5} valeur={saisie.panier_repas_jour} changer={saisir('panier_repas_jour')} />
        <Nombre libelle={isPt ? 'Deslocação/dia' : 'Déplacement/jour'} pas={0.5} valeur={saisie.indemnite_trajet_jour} changer={saisir('indemnite_trajet_jour')} />
        <Nombre libelle={isPt ? 'Prémio mensal' : 'Prime mensuelle'} pas={10} valeur={saisie.prime_mensuelle} changer={saisir('prime_mensuelle')} />
      </div>
      {/* id : la feuille n'espace l'étiquette du coût que dans #cb-dec. */}
      <div id="cb-dec">
        <Decomposition fiche={fiche} />
        <CoutReel fiche={fiche} />
      </div>
    </section>
  )
}

interface NombreProps {
  libelle: string
  icone?: LucideIcon
  couleur?: TeinteTuile
  pas?: number
  valeur: number | string
  changer: (texte: string) => void
}

const Nombre = ({ libelle, icone = Euro, couleur = 'g', pas = 1, valeur, changer }: Readonly<NombreProps>) => (
  <Champ libelle={libelle} icone={icone} couleur={couleur} type="number" min={0} step={pas} inputMode="decimal" autoComplete="off" value={valeur} onChange={(e) => changer(e.target.value)} />
)

/** Part d'un salaire, sans décimale inutile : « 24 % », « 23,75 % ». */
const taux = (part: number): string => `${String(Math.round(part * 10_000) / 100).replaceAll('.', ',')}${INSECABLE}%`

/** Du salaire net au coût d'un mois pour l'employeur, ligne par ligne, puis les alertes du moteur de paie. */
function Decomposition({ fiche: { saisie, modeCalcul, societe } }: Readonly<{ fiche: MembresBtp }>) {
  const isPt = useLocale() === 'pt'
  const calcul = decompositionDuSalaire(saisie, modeCalcul, societe)
  if (!calcul) return null
  const { cout, alertes } = calcul
  const lignes = [
    { nom: isPt ? 'Forma da empresa' : 'Forme de la société', valeur: isPt ? societe.config.label_pt : societe.config.label_fr },
    { nom: isPt ? 'Líquido (o que recebe)' : "Net (ce qu'il reçoit)", valeur: euros(cout.net_salary) },
    { nom: `${isPt ? 'Encargos salariais' : 'Charges salariales'} (${taux(cout.employee_charge_rate)})`, valeur: euros(cout.employee_charges) },
    { nom: isPt ? 'Salário bruto' : 'Salaire brut', valeur: euros(cout.gross_salary) },
    { nom: `${isPt ? 'Encargos patronais' : 'Charges patronales'} (${taux(cout.employer_charge_rate)})`, valeur: euros(cout.employer_charges) },
    ...cout.btp_lines.map(({ label_pt, label_fr, rate, amount }) => ({ nom: `${isPt ? label_pt : label_fr} (${taux(rate)})`, valeur: euros(amount) })),
    ...(cout.prime_mensuelle > 0 ? [{ nom: isPt ? 'Prémio mensal' : 'Prime mensuelle', valeur: euros(cout.prime_mensuelle) }] : []),
  ]
  return (
    <>
      <div className="cb-dec-l">
        {lignes.map(({ nom, valeur }) => <div key={nom}><span>{nom}</span><b>{valeur}</b></div>)}
        <div className="tot"><span>{isPt ? 'Custo mensal para a empresa' : 'Coût mensuel pour la société'}</span><b>{euros(cout.total_employer_cost_mensuel)}</b></div>
      </div>
      {alertes.map(({ message_pt, message_fr }) => <Note key={message_fr} alerte>{isPt ? message_pt : message_fr}</Note>)}
    </>
  )
}

function CoutReel({ fiche: { saisie, modeCalcul, societe } }: Readonly<{ fiche: MembresBtp }>) {
  const isPt = useLocale() === 'pt'
  const cout = coutDeLaSaisie(saisie, modeCalcul, societe)
  // La tuile n'est que dans la maquette portugaise.
  const titre = isPt
    ? <p className="lbl jn-h"><Tuile icone={TrendingUp} teinte="y" />Custo real para a empresa</p>
    : <p className="lbl">{"Coût réel pour l'entreprise"}</p>
  if (!cout) return <>{titre}<p className="cap">{isPt ? 'Preencha o salário para ver os custos.' : 'Renseignez un salaire pour voir les coûts.'}</p></>
  const dont = [
    cout.indemnites_jour > 0 && `${isPt ? 'subsídios:' : 'indemnités :'} ${euros(cout.indemnites_jour)}${isPt ? '/dia' : '/jour'}`,
    cout.btp_total > 0 && `${isPt ? 'encargos específicos da construção:' : 'charges propres au BTP :'} ${euros(cout.btp_total)}${isPt ? '/mês' : '/mois'}`,
  ].filter(Boolean)
  return (
    <>
      {titre}
      <div className="cb-real">
        <Montant teinte="y" nom={isPt ? 'por hora' : 'par heure'}>{euros(cout.cost_per_hour)}</Montant>
        <Montant teinte="a" nom={isPt ? 'por dia' : 'par jour'}>{euros(cout.cost_per_day)}</Montant>
        <Montant teinte="b" nom={isPt ? 'por mês' : 'par mois'}>{euros(cout.cost_per_month)}</Montant>
        <Montant teinte="g" nom={isPt ? 'por ano' : 'par an'}>{euros(cout.cost_per_year)}</Montant>
      </div>
      {dont.length > 0 && <p className="cap">{isPt ? 'Dos quais' : 'Dont'} {dont.join(' · ')}</p>}
    </>
  )
}

/** Un chiffre sur un fond de couleur, avec son nom au-dessus. */
export const Montant = ({ teinte, nom, children }: Readonly<{ teinte: TeinteTuile; nom: string; children: ReactNode }>) => (
  <div className={`jn-t tom tom-${teinte}`}><span className="l">{nom}</span><b>{children}</b></div>
)
