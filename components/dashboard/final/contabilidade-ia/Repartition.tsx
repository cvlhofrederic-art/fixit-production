'use client'

import { useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { ChartColumn, HardHat, Layers } from 'lucide-react'
import { libelleStatut } from '@/lib/btp/liste-chantiers'
import { useLocale } from '@/lib/i18n/context'
import { classes, couperUnMotLong } from '../commun/classes'
import type { Aller } from '../commun/EcranFinal'
import { Tuile } from '../commun/Etiquettes'
import { EtatVide } from '../commun/EtatVide'
import { ABSENT, euros, nombre, nomCourt, POINT, pourcent } from '../commun/formats'
import { estManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { Infobulle } from '../commun/MiniGraphique'
import { useSurvol } from '../commun/survol'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import type { LigneCompta } from './lignes'
import { NonLu, Reserves } from './Manques'
import { bulle, montantOuTiret, postesDe, type Poste } from './mots'
import type { Contabilidade } from './useContabilidade'

interface RepartitionProps {
  donnees: Contabilidade
  lignes: readonly LigneCompta[]
  /** Chantier ouvert dans le simulateur. */
  choisi?: string
  choisir: (id: string) => void
  aller: Aller
}

/** Un chantier par ligne : ce qu'il rapporte, ce qu'il coûte, et où va l'argent. */
export default function Repartition({ donnees, lignes, choisi, choisir, aller }: Readonly<RepartitionProps>) {
  const isPt = useLocale() === 'pt'
  const { chantiers, objectif, relire } = donnees
  const [resume, setResume] = useState(false)
  const [toutesLesColonnes, setToutesLesColonnes] = useState(false)
  const colonnes = useMemo(() => colonnesDe(typeof objectif === 'number' ? objectif : null, toutesLesColonnes, isPt), [objectif, toutesLesColonnes, isPt])
  const nom = isPt ? 'Repartição por obra' : 'Répartition par chantier'
  const Icone = toutesLesColonnes ? ChartColumn : Layers
  const autreVue = toutesLesColonnes ? { pt: 'Vista resumida', fr: 'Vue résumée' } : { pt: 'Todas as colunas', fr: 'Toutes les colonnes' }
  return (
    <article className="card tcard">
      <div className="card-h">
        <h2 className="card-t strong">{nom}</h2>
        {lignes.length > 0 && <span className="cap">{isPt ? 'Clique numa obra para a simular' : 'Cliquez sur un chantier pour le simuler'}</span>}
        <button type="button" className="btn btn-sm cia-cols" hidden={!resume && !toutesLesColonnes} onClick={() => setToutesLesColonnes(!toutesLesColonnes)}>
          <Icone className="i" aria-hidden="true" /><span>{isPt ? autreVue.pt : autreVue.fr}</span>
        </button>
      </div>
      {estManque(chantiers) && <NonLu manque={chantiers} relire={relire} />}
      {!estManque(chantiers) && lignes.length === 0 && (
        <EtatVide
          icone={HardHat} titre={isPt ? 'Nenhuma obra com faturação ou custos' : 'Aucun chantier facturé ou chiffré'}
          phrase={isPt ? 'As obras aparecem aqui com as primeiras horas, despesas ou faturas.' : 'Les chantiers arrivent ici avec leurs premières heures, dépenses ou factures.'}
        />
      )}
      {lignes.length > 0 && (
        <>
          <div className="legend cia-lg">{postesDe(lignes[0], isPt).map((poste) => <Legende key={poste.nom} {...poste} />)}</div>
          <TableauAdaptatif
            libelle={nom} className="tbl cia-tbl fixa" colonnes={colonnes} lignes={lignes} cleDe={({ id }) => id} filtre={toutesLesColonnes ? 'tout' : ''} surResume={setResume}
            attributsLigne={({ id }) => ({ className: classes('co-row', id === choisi && 'sel'), 'aria-selected': id === choisi })} onOuvrir={({ id }) => choisir(id)}
          />
        </>
      )}
      <Reserves donnees={donnees} lignes={lignes} aller={aller} />
    </article>
  )
}

const VERT = '#22A050'

const Legende = ({ nom, teinte }: Readonly<Poste>) => (
  <span><i className={classes('ax-sw', teinte !== 'lc' && `tom tom-${teinte}`)} style={{ background: teinte === 'lc' ? VERT : 'var(--ts)' }} />{nom}</span>
)

// ── Colonnes ─────────────────────────────────────────────────────────────────

/** Marge atteinte ou non ; sans objectif réglé, elle ne se juge pas, sauf une perte. */
function classeDeMarge(marge: number | null, objectif: number | null): string | undefined {
  if (marge === null) return undefined
  if (marge < (objectif ?? 0)) return 'bad'
  return objectif === null ? undefined : 'ok'
}

const classeDeNote = (note: number): string => {
  if (note >= 7) return 'ng'
  return note >= 4 ? 'no' : 'nr'
}

/** Une note à décimale perd un « ,0 » inutile, pas son dixième. */
const noteDite = (note: number): string => nombre(note, note % 1 ? 1 : 0)

/** `complet` : les quinze colonnes, que l'on fait défiler ; sinon les coûts se résument en une barre quand la place manque. */
function colonnesDe(objectif: number | null, complet: boolean, isPt: boolean): Colonne<LigneCompta>[] {
  const montant = (id: string, [pt, fr]: readonly [string, string], valeur: (ligne: LigneCompta) => number | null, telephone: Colonne<LigneCompta>['telephone'] = ['masquee']): Colonne<LigneCompta> => ({
    id, titre: isPt ? pt : fr, classe: 'num', telephone, classeCellule: (ligne) => (valeur(ligne) === 0 ? 'z' : undefined), cellule: (ligne) => montantOuTiret(valeur(ligne)),
  })
  return [
    { id: 'couleur', titre: '', cachee: true, telephone: ['masquee'], cellule: () => null },
    { id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: ['titreEtStatut'], cellule: (ligne) => <Nom ligne={ligne} isPt={isPt} /> },
    montant('facture', ['Faturação', 'Facturation'], ({ facture }) => facture, ['moitie', 4]),
    {
      id: 'benefice', titre: isPt ? 'Lucro' : 'Bénéfice', classe: 'num', telephone: ['moitie', 5], classeCellule: ({ benefice }) => ((benefice ?? 0) < 0 ? 'bad' : undefined),
      cellule: ({ benefice }) => <b>{montantOuTiret(benefice)}</b>,
    },
    {
      id: 'marge', titre: isPt ? 'Margem' : 'Marge', classe: 'num', telephone: ['tiers', 6], classeCellule: ({ marge }) => classeDeMarge(marge, objectif),
      cellule: ({ marge }) => (marge === null ? ABSENT : pourcent(marge)),
    },
    {
      id: 'note', titre: isPt ? 'Pontuação /10' : 'Score /10', classe: 'num', telephone: ['statut'],
      cellule: ({ note }) => (note === null ? ABSENT : <span className={`cia-n ${classeDeNote(note)}`}>{noteDite(note)}</span>),
    },
    montant('main', ['M.O.', 'M.O.'], ({ mainDOeuvre }) => mainDOeuvre, ['tiers', 7]),
    montant('charges', ['Encarg.', 'Charges'], ({ charges }) => charges),
    montant('indemnites', ['Subsíd.', 'Indem.'], ({ indemnites }) => indemnites),
    montant('materiaux', ['Materiais', 'Matériaux'], ({ materiaux }) => materiaux, ['tiers', 8]),
    montant('carburant', ['Gasolina', 'Carburant'], ({ carburant }) => carburant),
    montant('peages', ['Portagens', 'Péages'], ({ peages }) => peages),
    montant('autres', ['Outras desp.', 'Autres dép.'], ({ autres }) => autres),
    montant('jour', ['€/H/D', '€/H/J'], ({ parHommeJour }) => parHommeJour),
    montant('perte', ['Perda/dia', 'Perte/jour'], ({ perteParJour }) => perteParJour),
    {
      id: 'barre', titre: isPt ? 'Para onde vai o dinheiro' : "Où va l'argent", classe: 'cia-bh', telephone: ['ligne', 9],
      etroit: complet ? undefined : { etape: 0, forme: 'resume' }, 
      // La main-d'œuvre seule passerait pour tout ce que le chantier a coûté.
      cellule: (ligne) => (ligne.cout === null ? ABSENT : <BarreDuChantier ligne={ligne} isPt={isPt} />),
    },
  ]
}

function Nom({ ligne: { numero, titre, statut, couleur, enRetard }, isPt }: Readonly<{ ligne: LigneCompta; isPt: boolean }>): ReactNode {
  const { icone, teinte } = metierDe(titre)
  const retard = isPt ? 'atrasada' : 'en retard'
  return (
    <span className="c-ic">
      <Tuile icone={icone} teinte={teinte} />
      <span className="c2">
        <b style={couperUnMotLong(nomCourt(titre))}>{nomCourt(titre) || (isPt ? 'Obra sem nome' : 'Chantier sans nom')}</b>
        <small>{couleur && <i className="cia-dot" style={{ background: couleur }} />}{[numero, libelleStatut(statut, isPt), enRetard && retard].filter(Boolean).join(' · ')}</small>
      </span>
    </span>
  )
}

/** Où va l'argent d'un chantier : une barre, son plus gros coût dessous, et chaque part au survol. */
function BarreDuChantier({ ligne, isPt }: Readonly<{ ligne: LigneCompta; isPt: boolean }>) {
  const barre = useRef<HTMLDivElement>(null)
  const postes = postesDe(ligne, isPt).filter(({ montant }) => montant > 0)
  const total = postes.reduce((somme, { montant }) => somme + montant, 0)
  const [gros] = postes.filter(({ teinte }) => teinte !== 'lc').sort((a, b) => b.montant - a.montant)
  const parts = () => Array.from(barre.current?.querySelectorAll<HTMLElement>('.fr-b>i') ?? [])
  const sous = (e: PointerEvent<HTMLElement>) => parts().findIndex((part) => {
    const { left, right } = part.getBoundingClientRect()
    return e.clientX >= left && e.clientX <= right
  })
  const { rang, visible, cacher, gestes } = useSurvol(postes.length, sous)
  const milieu = () => {
    const part = parts()[rang]
    return part ? part.offsetLeft + part.offsetWidth / 2 : 0
  }
  if (postes.length === 0) return ABSENT
  const montree = postes[rang]
  return (
    <div className="cia-b" ref={barre} {...gestes}>
      <div className="fr-b" role="img" aria-label={postes.map(({ nom, montant }) => `${nom} ${euros(montant)}`).join(', ')}>
        {postes.map(({ nom, teinte, montant }, i) => (
          <i key={nom} className={classes(teinte === 'lc' ? 'lc' : `tom tom-${teinte}`, visible && i === rang && 'ax-h')} style={{ width: `${((montant / total) * 100).toFixed(2)}%` }} />
        ))}
      </div>
      {gros && <small>{gros.nom} <b>{euros(gros.montant)}</b></small>}
      <Infobulle graphique={barre} abscisse={milieu} visible={visible && montree !== undefined} cacher={cacher}>
        {montree && bulle(montree.nom, `${euros(montree.montant)}${POINT}${pourcent((montree.montant / total) * 100)}`)}
      </Infobulle>
    </div>
  )
}
