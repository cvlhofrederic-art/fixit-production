'use client'

import type { RefObject } from 'react'
import { ChevronRight, TriangleAlert } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { nomCourt } from '../commun/formats'
import { delaiEnMots } from '../commun/chantier'
import { Barre, couleur, EnTeteDesMois, FondDeFrise, Frise, LigneDeFrise } from '../commun/Frise'
import { enStyle, jourDecale, placeDans, type Echelle, type echelleDesMois } from '../commun/echelle'
import { bulleDe, cleDeLaTache, cleDuChantier, libelleDeLaTache, libelleDuChantier } from './bulles'
import { estDatee, nomEntier, tempsEcoule, type ChantierDate, type Tache } from './lignes'

interface PlanningProps {
  chantiers: readonly ChantierDate[]
  taches: readonly Tache[]
  echelle: ReturnType<typeof echelleDesMois>
  aujourdhui: Date
  carte: RefObject<HTMLElement | null>
  /** Montre seulement ce chantier. */
  choisir: (id: string) => void
}

/** Tous les chantiers et leurs tâches, mois par mois. */
export default function PlanningDesChantiers({ chantiers, taches, echelle, aujourdhui, carte, choisir }: Readonly<PlanningProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <article className="card pg-card" ref={carte}>
      <Frise
        libelle={isPt ? 'Obras e tarefas, mês a mês' : 'Chantiers et tâches, mois par mois'} colonne={isPt ? 'Obra' : 'Chantier'}
        enTete={<EnTeteDesMois mois={echelle.mois} aujourdhui={aujourdhui} />} fond={<FondDeFrise echelle={echelle} separations={echelle.mois} />}
        maintenant={placeDans(echelle, new Date())} bulleDe={(cle) => bulleDe(cle, chantiers, taches, isPt)}
      >
        {chantiers.map((chantier) => (
          <div className="pg-blk" key={chantier.id}>
            <LigneDuChantier chantier={chantier} echelle={echelle} choisir={choisir} isPt={isPt} />
            {taches.filter((tache) => tache.chantier.id === chantier.id).filter(estDatee).map((tache) => (
              <LigneDeFrise
                key={tache.id} classe="pg-rt"
                nom={<><i className="pg-dot" style={couleur(tache.couleur)} /><span className="pg-tn" title={tache.nom}>{tache.nom}</span></>}
              >
                <Barre classe="pg-bt" cle={cleDeLaTache(tache.id)} echelle={echelle} debut={tache.debut} fin={tache.fin} teinte={tache.couleur} libelle={libelleDeLaTache(tache, isPt)} />
              </LigneDeFrise>
            ))}
          </div>
        ))}
        {chantiers.length === 0 && <div className="pg-vz">{isPt ? 'Sem obras datadas por concluir.' : 'Aucun chantier daté à terminer.'}</div>}
      </Frise>
      <div className="legend pg-leg">
        <span><i className="lg-ob" />{isPt ? 'Obra · % do tempo decorrido' : 'Chantier · % du temps écoulé'}</span>
        <span><i className="lg-tf" />{isPt ? 'Tarefa' : 'Tâche'}</span>
        <span><i className="lg now" />{isPt ? 'Hoje' : "Aujourd'hui"}</span>
        <span><i className="lg ms" />{isPt ? 'Fim da obra' : 'Fin du chantier'}</span>
      </div>
    </article>
  )
}

function LigneDuChantier({ chantier, echelle, choisir, isPt }: Readonly<{ chantier: ChantierDate; echelle: Echelle; choisir: (id: string) => void; isPt: boolean }>) {
  const { id, numero, titre, debut, fin, enRetard, joursRestants } = chantier
  const part = tempsEcoule(chantier)
  const finSurLaFrise = { left: enStyle(placeDans(echelle, jourDecale(fin, 1))) }
  const nom = (
    <>
      <b className="ref">
        {enRetard && <><span className="tf-late" title={delaiEnMots(chantier, joursRestants, isPt)}><TriangleAlert className="i" aria-hidden="true" /></span>{' '}</>}
        {numero}
      </b>
      <span className="pg-on" title={titre}>{nomCourt(titre)}</span>
      <ChevronRight className="i pg-ch" aria-hidden="true" />
    </>
  )
  return (
    <LigneDeFrise
      classe="pg-ro" nom={nom}
      ouvrir={{ libelle: `${nomEntier(chantier)}${isPt ? ': mostrar só esta obra' : ' : afficher seulement ce chantier'}`, onClick: () => choisir(id) }}
    >
      <Barre classe="pg-bo" cle={cleDuChantier(id)} echelle={echelle} debut={debut} fin={fin} teinte={chantier.couleur} part={part} libelle={libelleDuChantier(chantier, isPt)} />
      <span className="pg-j" style={finSurLaFrise} /><span className="pg-p" style={finSurLaFrise}>{`${part}%`}</span>
    </LigneDeFrise>
  )
}
