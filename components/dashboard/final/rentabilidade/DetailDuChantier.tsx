'use client'

import type { RefObject } from 'react'
import { CalendarDays, ChartColumn, Euro, Receipt, Scale, TrendingUp, X } from 'lucide-react'
import type { ApresImpot } from '@/lib/rentabilite/apres-impot'
import { friseDuSeuil, joursDeCalcul, type BeneficeDuChantier } from '@/lib/rentabilite/benefice-chantier'
import { classes, couperUnMotLong } from '../commun/classes'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { ABSENT, euros, INSECABLE, nomCourt } from '../commun/formats'
import { estManque, phraseDuManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { BarreDesPostes, LigneDePoste, type Poste } from '../commun/Postes'
import { useSecondClicEcarte } from '../commun/secondClic'
import { Etiquette } from './CarteDeChantier'
import type { LigneRentabilite } from './lignes'
import { apresLeNumero, deuxPoints, joursDites, joursDuChantier, postesDe, unJour } from './mots'
import Simulateur from './Simulateur'

interface DetailProps {
  ligne: LigneRentabilite
  /** Coût d'une heure d'ouvrier, pour ceux que le simulateur ajoute. */
  coutOuvrier: number
  pays: 'FR' | 'PT'
  carte: RefObject<HTMLElement | null>
  /** Change à chaque demande : l'écran revient sur cette fiche, même déjà ouverte. */
  demande: string
  fermer: () => void
  isPt: boolean
}

/** Un chantier en entier : ce qu'il rapporte, où va l'argent, jusqu'à quand il paie ses coûts, et ce que changeraient des jours en plus. */
export default function DetailDuChantier({ ligne, coutOuvrier, pays, carte, demande, fermer, isPt }: Readonly<DetailProps>) {
  const { chantier, ca, resultat, durees, margePrevue } = ligne
  const nom = nomCourt(chantier.titre)
  const ecarterLeSecondClic = useSecondClicEcarte(demande)
  return (
    <article
      className="card rn-det" id="rn-det" ref={carte} tabIndex={-1} onClickCapture={ecarterLeSecondClic}
      aria-label={`${isPt ? 'Detalhe da obra' : 'Détail du chantier'}${deuxPoints(isPt)}${nom}`}
    >
      <div className="card-h rn-h">
        <Tuile {...metierDe(chantier.titre)} grande />
        <span className="c2"><b style={couperUnMotLong(nom)}>{nom}</b><small style={couperUnMotLong(chantier.client)}>{apresLeNumero(chantier, chantier.client)}</small></span>
        <Etiquette ligne={ligne} isPt={isPt} />
        <button type="button" className="oc-x" aria-label={isPt ? 'Fechar' : 'Fermer'} onClick={fermer}><X className="i" aria-hidden="true" /></button>
      </div>
      <Chiffres ligne={ligne} isPt={isPt} />
      <div className="rn-two">
        <OuVaLArgent ligne={ligne} pays={pays} isPt={isPt} />
        <Seuil ligne={ligne} isPt={isPt} />
      </div>
      {!estManque(resultat) && !estManque(ca) && (
        <Simulateur chantier={chantier} ca={ca} durees={durees} resultat={resultat} margePrevue={margePrevue} coutOuvrier={coutOuvrier} isPt={isPt} />
      )}
    </article>
  )
}

// ── Les quatre chiffres ──────────────────────────────────────────────────────

const enEuros = (montant: number | null | undefined): string => (montant === null || montant === undefined ? ABSENT : euros(montant))
const aucunCout = (isPt: boolean): string => (isPt ? 'Nenhum custo registado' : 'Aucun coût enregistré')
const connu = (resultat: LigneRentabilite['resultat']): BeneficeDuChantier | undefined => (estManque(resultat) ? undefined : resultat)

function Chiffres({ ligne: { chantier, durees, resultat }, isPt }: Readonly<{ ligne: LigneRentabilite; isPt: boolean }>) {
  const compte = connu(resultat)
  const perte = compte !== undefined && compte.benefice < 0
  const { prevus, reels, parMois } = durees
  const retard = chantier.enRetard ? chantier.joursPerdus : 0
  const teinte: TeinteTuile = perte ? 'r' : 'g'
  const delai = isPt ? 'Dentro do prazo' : 'Dans les délais'
  const enRetard = `${joursDites(retard, chantier, isPt)} ${isPt ? 'de atraso' : 'de retard'}`
  return (
    <div className="ft-rec rn-k">
      <div><Tuile icone={TrendingUp} teinte={teinte} /><span><small>{isPt ? 'Lucro líquido' : 'Bénéfice net'}</small><b className={classes(perte && 'bad')}>{enEuros(compte?.benefice)}</b></span></div>
      <div>
        <Tuile icone={CalendarDays} teinte={retard > 0 ? 'r' : 'b'} />
        <span>
          <small>{isPt ? 'Duração da obra' : 'Durée du chantier'}</small><b>{prevus > 0 ? `${reels} / ${joursDites(prevus, chantier, isPt)}` : ABSENT}</b>
          {prevus > 0 && <small className={retard > 0 ? 'bad' : 'ok'}>{retard > 0 ? enRetard : delai}</small>}
        </span>
      </div>
      <div><Tuile icone={Euro} teinte={teinte} /><span><small>{`${isPt ? 'Lucro' : 'Bénéfice'} / ${unJour(chantier, isPt)}`}</small><b>{enEuros(compte?.parJour)}</b></span></div>
      <div>
        <Tuile icone={ChartColumn} teinte="y" />
        <span><small>{`${isPt ? 'Projeção mensal' : 'Projection mensuelle'} (${parMois} ${joursDuChantier(chantier, isPt)})`}</small><b>{enEuros(compte?.projection)}</b></span>
      </div>
    </div>
  )
}

// ── Où va l'argent ───────────────────────────────────────────────────────────

/** Après le bénéfice, ce que la société doit encore : des estimations du logiciel, qui ne changent ni la marge ni la note. */
function postesApresImpot({ cotisations, impot, net }: ApresImpot, pays: 'FR' | 'PT'): Poste[] {
  const [ptImpot, frImpot] = pays === 'PT' ? ['IRC estimado', 'IRC estimé'] : ['IS estimado', 'IS estimé']
  return [
    ...(cotisations === null ? [] : [{ teinte: 'm' as const, pt: 'Encargos sociais estimados', fr: 'Charges sociales estimées', cout: cotisations }]),
    ...(impot === null ? [] : [{ teinte: 'm' as const, pt: ptImpot, fr: frImpot, cout: impot }]),
    // Un indépendant paie l'impôt sur le revenu, qui dépend de son foyer : il ne se calcule pas ici.
    impot === null
      ? { teinte: 'g', pt: pays === 'PT' ? 'Líquido antes do IRS' : 'Líquido antes do imposto sobre o rendimento', fr: "Net avant l'impôt sur le revenu", cout: net }
      : { teinte: 'g', pt: 'Líquido após impostos', fr: 'Net après impôt', cout: net },
  ]
}

function ApresLImpot({ ligne: { ca, apresImpot }, pays, isPt }: Readonly<{ ligne: LigneRentabilite; pays: 'FR' | 'PT'; isPt: boolean }>) {
  const titre = isPt ? 'Após impostos' : 'Après impôt'
  if (estManque(apresImpot)) return <p className="cap">{titre}{deuxPoints(isPt)}{phraseDuManque(apresImpot, isPt).toLowerCase()}</p>
  return (
    <>
      <p className="cap">{isPt ? 'Após impostos: estimativas a confirmar com o seu contabilista.' : `Après impôt${INSECABLE}: estimations à confirmer avec votre comptable.`}</p>
      <ul className="fr-l" aria-label={titre}>{postesApresImpot(apresImpot, pays).map((poste) => <LigneDePoste key={poste.fr} poste={{ ...poste, nomLong: true }} reference={ca} />)}</ul>
    </>
  )
}

function OuVaLArgent({ ligne, pays, isPt }: Readonly<{ ligne: LigneRentabilite; pays: 'FR' | 'PT'; isPt: boolean }>) {
  const { ca, resultat, realise } = ligne
  const compte = connu(resultat)
  const postes = postesDe(ligne, isPt)
  const sansCout = aucunCout(isPt)
  return (
    <section className="rn-b">
      <h2 className="fc-h"><Tuile icone={Receipt} teinte="y" /><span>{isPt ? 'Para onde vai o dinheiro' : "Où va l'argent"}</span></h2>
      <div className="fr-t">
        <div><small>{isPt ? 'Volume de negócios' : "Chiffre d'affaires"}</small><b>{estManque(ca) ? ABSENT : euros(ca)}</b></div>
        <div>
          <small>{isPt ? 'Lucro líquido' : 'Bénéfice net'}</small>
          <b className={compte && (compte.benefice < 0 ? 'bad' : 'ok')} title={realise === 0 ? sansCout : undefined}>
            {enEuros(compte?.benefice)}{realise === 0 && <span className="ax-sr">, {sansCout}</span>}
          </b>
        </div>
        {estManque(resultat) && <span className="st mute">{phraseDuManque(resultat, isPt)}</span>}
      </div>
      {compte && !estManque(ca) && <BarreDesPostes postes={postes} reference={Math.max(1, ca)} benefice={compte.benefice} />}
      <ul className="fr-l">{postes.map((poste) => <LigneDePoste key={poste.cle} poste={poste} reference={ca} />)}</ul>
      <ApresLImpot ligne={ligne} pays={pays} isPt={isPt} />
    </section>
  )
}

// ── Seuil ────────────────────────────────────────────────────────────────────

/** Jours d'avance ou de trop, par rapport au dernier que le chantier paie. */
function margeDeJours(ecart: number, isPt: boolean): string {
  if (ecart === 0) return isPt ? 'mesmo no limite' : 'juste à la limite'
  const jours = Math.abs(ecart)
  const nom = isPt ? 'dia' : 'jour'
  const [pt, fr] = ecart < 0 ? ['a mais', 'de trop'] : ['de folga', 'de marge']
  return `${jours} ${nom}${jours > 1 ? 's' : ''} ${isPt ? pt : fr}`
}

function aujourdhuiDit({ chantier: { statut }, durees: { reels } }: LigneRentabilite, isPt: boolean): string {
  if (statut === 'Terminé') return isPt ? `terminada ao dia ${reels}` : `terminé au jour ${reels}`
  if (reels === 0) return isPt ? 'por começar' : 'à commencer'
  return isPt ? `hoje, dia ${reels}` : `aujourd'hui, jour ${reels}`
}

/** Jusqu'à quel jour de travail le chiffre d'affaires paie les coûts du chantier. */
function Seuil({ ligne, isPt }: Readonly<{ ligne: LigneRentabilite; isPt: boolean }>) {
  const { chantier, resultat, durees } = ligne
  const compte = connu(resultat)
  const seuil = compte?.seuil ?? null
  const jour = unJour(chantier, isPt)
  return (
    <section className="rn-b">
      <h2 className="fc-h"><Tuile icone={Scale} teinte={compte && compte.benefice < 0 ? 'r' : 'g'} /><span>{isPt ? 'Limiar de rentabilidade' : 'Seuil de rentabilité'}</span></h2>
      <div className="fr-t">
        <div>
          <small>{isPt ? 'A obra paga os seus custos até ao' : "Le chantier paie ses coûts jusqu'au"}</small>
          <b>{seuil === null ? ABSENT : `${jour} ${seuil}`}</b>
        </div>
        <EtatDuSeuil ligne={ligne} seuil={seuil} isPt={isPt} />
      </div>
      {seuil !== null && <Frise ligne={ligne} seuil={seuil} isPt={isPt} />}
      {typeof compte?.coutParJour === 'number' && (
        <p className="cap">
          {isPt ? `Cada ${jour} custa ${euros(compte.coutParJour)}, encargos incluídos.` : `Chaque ${jour} coûte ${euros(compte.coutParJour)}, charges comprises.`}
          {durees.reels === 0 && (isPt ? ' Custos repartidos pela duração prevista.' : ' Coûts répartis sur la durée prévue.')}
        </p>
      )}
    </section>
  )
}

function EtatDuSeuil({ ligne: { resultat, durees }, seuil, isPt }: Readonly<{ ligne: LigneRentabilite; seuil: number | null; isPt: boolean }>) {
  if (estManque(resultat)) return <span className="st mute">{phraseDuManque(resultat, isPt)}</span>
  if (seuil !== null) {
    const ecart = seuil - joursDeCalcul(durees)
    return <span className={`st ${ecart < 0 ? 'bad' : 'ok'}`}>{margeDeJours(ecart, isPt)}</span>
  }
  if (joursDeCalcul(durees) === 0) return <span className="st mute">{isPt ? 'Sem datas' : 'Sans dates'}</span>
  return <span className="st mute">{aucunCout(isPt)}</span>
}

function Frise({ ligne, seuil, isPt }: Readonly<{ ligne: LigneRentabilite; seuil: number; isPt: boolean }>) {
  const { traits, repere } = friseDuSeuil(seuil, ligne.durees)
  const aujourdhui = aujourdhuiDit(ligne, isPt)
  return (
    <>
      <div className="rn-r" role="img" aria-label={`${isPt ? 'Limiar' : 'Seuil'} ${seuil}, ${aujourdhui}`}>
        {traits.map(({ jour, tient, aVenir }) => <i key={jour} className={classes(tient ? 'dia-ok' : 'dia-ko', aVenir && 'vem')} />)}
        <b style={{ left: `${repere.toFixed(1)}%` }} />
      </div>
      <div className="rn-rl"><span>{isPt ? 'dia' : 'jour'} 1</span><span className="hj">{aujourdhui}</span></div>
    </>
  )
}
