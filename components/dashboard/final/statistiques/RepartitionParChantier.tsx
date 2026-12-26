'use client'

import { useRef, useState } from 'react'
import { somme } from '@/lib/btp/painel'
import { derniersChantiersSignes, type ChantierSigne } from '@/lib/btp/statistiques'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { classes } from '../commun/classes'
import { compte, euros, pourcent } from '../commun/formats'
import { estManque, phraseDuManque } from '../commun/manque'
import { animer, compter, glisser } from '../commun/mouvement'
import type { Finances } from '../commun/useFinances'
import { useEntree } from '../commun/useEntree'

/** Une couleur par chantier, dans l'ordre de la légende. */
const TEINTES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17']
const RAYON = 80
const TOUR = 2 * Math.PI * RAYON
/** Vide entre deux segments. */
const ECART = 2

/** Longueur et départ de chaque segment, dans l'ordre des aiguilles d'une montre. */
function segments(parts: readonly number[]): { trait: string; depart: string }[] {
  let parcouru = 0
  return parts.map((part) => {
    const longueur = part * TOUR
    const trait = Math.max(longueur - ECART, 0.5)
    const depart = -(parcouru + ECART / 2)
    parcouru += longueur
    return { trait: `${trait.toFixed(2)} ${(TOUR - trait).toFixed(2)}`, depart: depart.toFixed(2) }
  })
}

/** Les segments se tracent à la suite, puis le total compte et la légende arrive. */
function entrer(anneau: HTMLElement, retard: number): void {
  let parcouru = 0
  anneau.querySelectorAll('.seg').forEach((segment) => {
    const trait = segment.getAttribute('stroke-dasharray') ?? ''
    const part = Number.parseFloat(trait) / TOUR
    animer(segment, [{ strokeDasharray: `0 ${TOUR.toFixed(1)}` }, { strokeDasharray: trait }], { delay: retard + parcouru * 900, duration: Math.max(140, part * 900 + 120), easing: 'ease-out' })
    parcouru += part
  })
  animer(anneau.querySelector('.ax-dc'), [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { delay: retard + 500, duration: 520 })
  compter(anneau.querySelector('.ax-dc b'), retard + 500, 900)
  anneau.querySelectorAll('.leg li').forEach((ligne, i) => glisser(ligne, retard + 260 + i * 80, 10, 460))
}

/** Anneau et sa légende : au survol d'une part, son pourcentage et son montant prennent la place du total. */
function Anneau({ titre, chantiers, isPt }: Readonly<{ titre: string; chantiers: readonly ChantierSigne[]; isPt: boolean }>) {
  const anneau = useRef<HTMLDivElement>(null)
  useEntree(anneau, entrer)
  const [survole, setSurvole] = useState(-1)
  const total = somme(chantiers.map(({ montantHT }) => montantHT))
  const parts = chantiers.map(({ montantHT }) => montantHT / (total || 1))
  const traits = segments(parts)
  const gestes = (rang: number) => ({ onPointerEnter: () => setSurvole(rang), onPointerDown: () => setSurvole(rang) })
  const choisi = chantiers[survole]
  return (
    <div className={classes('donut-w', choisi && 'hov')} ref={anneau} onPointerLeave={() => setSurvole(-1)}>
      <div className="ax-dw">
        <svg className="donut" viewBox="0 0 200 200" role="img" aria-label={titre}>
          {traits.map(({ trait, depart }, i) => (
            <circle
              key={chantiers[i].cle} className={classes('seg', survole === i && 'ax-h')} data-k={i} {...gestes(i)}
              cx="100" cy="100" r={RAYON} fill="none" stroke={TEINTES[i]} strokeWidth="28" strokeDasharray={trait} strokeDashoffset={depart}
              transform="rotate(-90 100 100)"
            />
          ))}
        </svg>
        <div className="ax-dc" aria-hidden="true">
          <b>{choisi ? pourcent(parts[survole] * 100) : euros(total)}</b>
          <span>{choisi ? euros(choisi.montantHT) : compte(chantiers.length, isPt ? 'obra' : 'chantier', isPt ? 'obras' : 'chantiers', isPt)}</span>
        </div>
      </div>
      <ul className="leg">
        {chantiers.map(({ cle, nom, montantHT }, i) => (
          <li key={cle} className={survole === i ? 'ax-h' : undefined} data-k={i} {...gestes(i)}>
            <i className="sw" style={{ background: TEINTES[i] }} />
            <span className="nm">{nom}</span><span className="vl">{euros(montantHT)}</span><span className="pc">{pourcent(parts[i] * 100)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Carte « Répartition du chiffre d'affaires par chantier » : les derniers chantiers signés, d'après leurs devis. */
export default function RepartitionParChantier({ devis, obras }: Readonly<Pick<Finances, 'devis' | 'obras'>>) {
  const isPt = useLocale() === 'pt'
  const titre = isPt ? 'Distribuição da faturação por obra' : "Répartition du chiffre d'affaires par chantier"
  const chantiers = estManque(devis) ? [] : derniersChantiersSignes(devis, obras, TEINTES.length)
  const aucun = isPt ? 'Nenhum orçamento assinado' : 'Aucun devis signé'
  return (
    <Carte titre={titre}>
      {chantiers.length > 0 ? <Anneau titre={titre} chantiers={chantiers} isPt={isPt} /> : <p className="vazio">{estManque(devis) ? phraseDuManque(devis, isPt) : aucun}</p>}
    </Carte>
  )
}
