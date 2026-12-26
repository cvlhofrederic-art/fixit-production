'use client'

import { useRef } from 'react'
import { Ruler } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import type { ChantierSitue } from '@/lib/btp/situations'
import { useLocale } from '@/lib/i18n/context'
import { classes, COUPER } from '../commun/classes'
import { EtatVide } from '../commun/EtatVide'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, euros, jourMoisAnnee, nomCourt } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { etapeDe, numeroDe } from './etapes'

interface ListeDesSituationsProps {
  chantiers: readonly ChantierSitue[]
  numeros: ReadonlyMap<string, string>
  /** Il manque les situations les plus anciennes. */
  coupee: boolean
  /** Identifiant de la situation dont le détail est affiché. */
  ouverte: string | undefined
  onOuvrir: (id: string) => void
}

/** Une carte par chantier, une ligne par situation. */
export function ListeDesSituations({ chantiers, numeros, coupee, ouverte, onOuvrir }: Readonly<ListeDesSituationsProps>) {
  const isPt = useLocale() === 'pt'
  const liste = useRef<HTMLDivElement>(null)
  const ouvrir = (id: string) => {
    onOuvrir(id)
    // Une fois le détail rendu.
    requestAnimationFrame(() => { montrerLeDetail(liste.current) })
  }
  return (
    <div className="am-list" ref={liste}>
      {chantiers.length === 0 && <EtatVide carte icone={Ruler} titre={isPt ? 'Crie o seu primeiro auto de medição' : 'Créez votre première situation de travaux'} />}
      {chantiers.map(({ cle, obra, nom, client, situations }) => (
        <section key={cle} className="card am-g">
          <header className="am-gh">
            <Tuile {...metierDe(nom)} />
            {numeros.has(obra) && <b className="ref">{numeros.get(obra)}</b>}
            <span className="c2" style={COUPER}><b>{nomCourt(nom) || ABSENT}</b><small>{client || ABSENT}</small></span>
          </header>
          {situations.map((situation) => {
            const { id, numero, date, total } = situation
            const { nom: etape, ton } = etapeDe(situation, isPt)
            return (
              <button key={id} type="button" className={classes('am-i', id === ouverte && 'on')} aria-current={id === ouverte ? 'true' : undefined} onClick={() => ouvrir(id)}>
                <span className="am-in"><b>{isPt ? 'Auto' : 'Situation'} {numeroDe(numero, isPt)}</b><small>{date ? jourMoisAnnee(dateDeCle(date)) : ABSENT}</small></span>
                <b className="am-iv">{euros(total)}</b>
                <Statut ton={ton}>{etape}</Statut>
              </button>
            )
          })}
        </section>
      ))}
      {coupee && <p className="vazio">{phraseDuManque('incomplète', isPt)}</p>}
    </div>
  )
}

/** Quand le détail est sous la liste (tablette, téléphone), l'écran défile jusqu'à lui : sinon l'appui semblerait sans effet. */
function montrerLeDetail(liste: HTMLElement | null): void {
  const detail = liste?.nextElementSibling
  const zone = liste?.closest('.v5-ct')
  if (!detail || !zone) return
  const haut = detail.getBoundingClientRect().top
  if (haut < liste.getBoundingClientRect().bottom) return
  // Seule la zone de l'écran défile : scrollIntoView ferait aussi glisser la page derrière elle.
  zone.scrollTop += haut - zone.getBoundingClientRect().top
}
