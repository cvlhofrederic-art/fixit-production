'use client'

import { ChevronDown, Check, Copy, TriangleAlert } from 'lucide-react'
import { traduireRaisonDesPertes } from '@/lib/btp/phrases-estimation'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { CarteAnneau } from '../commun/CarteAnneau'
import { CarteBarres } from '../commun/CarteBarres'
import { couperUnMotLong } from '../commun/classes'
import { ABSENT, nombre, pourcent } from '../commun/formats'
import { emballageEcrit, quantiteEcrite, type CalculLu, type GroupeDAlertes, type LigneDeMateriau, type PhaseDuCalcul } from './calcul'
import { couleursDesMetiers, nomDuMetier, reperesDuMetier } from './metiers'
import { dire, MATERIAUX, PHASES, quantite, uniteEcrite } from './textes'

interface ResultatEstimationProps {
  /** Rien quand aucun ouvrage n'a pu être calculé : seules les alertes le disent. */
  calcul: CalculLu | null
  alertes: readonly GroupeDAlertes[]
  hypotheses: readonly string[]
  copier: (calcul: CalculLu) => void
}

/** Ce qu'il faut commander : par ouvrage, par corps d'état, puis phase par phase. */
export function ResultatEstimation({ calcul, alertes, hypotheses, copier }: Readonly<ResultatEstimationProps>) {
  const isPt = useLocale() === 'pt'
  const aVerifier = alertes.length > 0 && <Alertes groupes={alertes} />
  if (!calcul) return aVerifier
  const couleurs = couleursDesMetiers(calcul.parMetier.map(({ metier }) => metier))
  // Une perte plus forte que les autres se voit à la longueur de sa barre.
  const perteMaximale = Math.max(...calcul.phases.flatMap(({ lignes }) => lignes.map(({ besoin }) => besoin.wasteBreakdown.totalPercent)), 1)
  return (
    <>
      <section className="es-r2">
        <CarteBarres
          titre={isPt ? 'Materiais por trabalho' : 'Matériaux par ouvrage'} precision={isPt ? 'a encomendar' : 'à commander'}
          barres={calcul.ouvrages.map(({ cle, metier, nom, dimensions, materiaux }) => ({ cle, ...reperesDuMetier(metier), libelle: nom, precision: dimensions, texte: nombre(materiaux), valeur: materiaux }))}
        />
        <CarteAnneau
          simple titre={isPt ? 'Por especialidade' : "Par corps d'état"} total={nombre(calcul.aCommander)} legende={MATERIAUX[isPt ? 'pt' : 'fr'][1]}
          parts={calcul.parMetier.map(({ metier, materiaux }) => ({ cle: metier, libelle: nomDuMetier(metier, isPt), texte: nombre(materiaux), couleur: couleurs.get(metier) ?? '', valeur: materiaux }))}
        />
      </section>
      {aVerifier}
      <article className="card es-res">
        <div className="card-h">
          <h2 className="card-t">{isPt ? 'Materiais necessários' : 'Matériaux nécessaires'}</h2>
          <div className="es-rb"><button type="button" className="btn btn-sm" onClick={() => copier(calcul)}><Copy className="i" aria-hidden="true" />{isPt ? 'Copiar a lista' : 'Copier la liste'}</button></div>
        </div>
        {calcul.phases.map((phase) => <PhaseDeMateriaux key={phase.phase} {...phase} perteMaximale={perteMaximale} />)}
      </article>
      {hypotheses.length > 0 && (
        <Carte className="es-hp" titre={isPt ? 'Hipóteses do estimador' : "Hypothèses de l'estimateur"}>
          <ul className="es-hl">{hypotheses.map((hypothese) => <li key={hypothese}><Check className="i" aria-hidden="true" /><span>{hypothese}</span></li>)}</ul>
        </Carte>
      )}
    </>
  )
}

/** Avertissements du calcul. `es-livre` espace les blocs de la carte. */
function Alertes({ groupes }: Readonly<{ groupes: readonly GroupeDAlertes[] }>) {
  const isPt = useLocale() === 'pt'
  return (
    <Carte className="es-hp es-livre" titre={isPt ? 'A verificar' : 'À vérifier'}>
      {groupes.map(({ titre, phrases }) => (
        <section key={titre} className="dm-bx tom-a">
          <h4 aria-level={3}><TriangleAlert className="i" aria-hidden="true" /><span>{titre}</span></h4>
          <ul>{phrases.map((phrase) => <li key={phrase}><span style={couperUnMotLong(phrase)}>{phrase}</span></li>)}</ul>
        </section>
      ))}
    </Carte>
  )
}

function PhaseDeMateriaux({ phase, lignes, rang, perteMaximale }: Readonly<PhaseDuCalcul & { perteMaximale: number }>) {
  const isPt = useLocale() === 'pt'
  return (
    <section className="es-fase">
      <h3 className="es-fh"><b className="dm-no">{rang}</b><span>{dire(PHASES[phase], isPt)}</span><em>{lignes.length}</em></h3>
      {lignes.map((ligne) => <Materiau key={ligne.cle} {...ligne} perteMaximale={perteMaximale} />)}
    </section>
  )
}

function Materiau({ besoin, metier, ouvrages, perteMaximale }: Readonly<LigneDeMateriau & { perteMaximale: number }>) {
  const isPt = useLocale() === 'pt'
  const { name, unit, optional, condition, theoreticalQuantity, references, wasteBreakdown: pertes } = besoin
  const { teinte } = reperesDuMetier(metier)
  const quantiteLue = quantiteEcrite(besoin, isPt)
  const sousLeNom = [emballageEcrit(besoin), optional && condition].filter(Boolean).join(' · ')
  const raisons = [pertes.baseWasteReason, pertes.profileBonusReason && traduireRaisonDesPertes(pertes.profileBonusReason, isPt)].filter(Boolean).join(' · ')
  const nomDesPertes = isPt ? 'Perdas' : 'Pertes'
  return (
    <details className={`es-m tom-${teinte}`}>
      <summary>
        <i className="es-pt" />
        <span className="es-mn"><b style={couperUnMotLong(name)}>{name}</b>{sousLeNom && <small>{sousLeNom}</small>}</span>
        <span className="es-sh"><i style={{ width: `${Math.max(2, (pertes.totalPercent / perteMaximale) * 100).toFixed(1)}%` }} /></span>
        <b className="es-mq">{quantiteLue ?? ABSENT}</b>
        <span className="es-mc" title={isPt ? 'Perdas incluídas na quantidade' : 'Pertes comprises dans la quantité'}><span className="ax-sr">{nomDesPertes} </span>+{pourcent(pertes.totalPercent)}</span>
        <ChevronDown className="i chv" aria-hidden="true" />
      </summary>
      <div className="es-md">
        <span>{isPt ? 'Teórico' : 'Théorique'} <b>{quantiteLue ? `${quantite(theoreticalQuantity)} ${uniteEcrite(unit, isPt)}` : ABSENT}</b></span>
        <span>{nomDesPertes} <b>{pourcent(pertes.totalPercent)}</b></span>
        <span>{isPt ? 'Referências' : 'Références'} <b>{references.join(' · ') || (isPt ? 'Prática corrente' : 'Pratique courante')}</b></span>
        {raisons && <span className="cap">{nomDesPertes}{isPt ? ': ' : ' : '}{raisons}</span>}
        <span className="cap" style={couperUnMotLong(ouvrages.join(' · '))}>{ouvrages.join(' · ')}</span>
      </div>
    </details>
  )
}
