import type { ReactNode } from 'react'
import { CalendarClock, Contact, Euro, Pencil, RotateCcw, ShieldCheck, Trash2, type LucideIcon } from 'lucide-react'
import { etatSeguro, type SeguroEcran } from '@/lib/btp/seguros-regles'
import { dateCourte } from '@/lib/btp/seguros-textes'
import { COUPER } from '../commun/classes'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { ABSENT, euros, INSECABLE, POINT } from '../commun/formats'
import { ETATS, nomDuType, PAIEMENTS, quandEcheance, typeEtCible, type Noms } from './textes'

/** Ce qu'ouvrent les boutons d'une assurance ; absent pour un compte qui ne fait que lire. */
export interface GestesDUnePolice {
  renouveler: (seguro: SeguroEcran) => void
  modifier: (seguro: SeguroEcran) => void
  supprimer: (seguro: SeguroEcran) => void
}

interface PoliceProps {
  seguro: SeguroEcran
  aujourdhui: string
  noms: Noms
  /** Ce qui est assuré, quand le titre de la carte ne le dit pas : un dépôt, un véhicule hors du répertoire. */
  objet?: string | null
  gestes?: GestesDUnePolice
}

/** Une assurance dans une carte : son état, ses quatre renseignements, son courtier, ses notes et ses boutons. */
export default function Police({ seguro, aujourdhui, noms, objet, gestes }: Readonly<PoliceProps>) {
  const { isPt } = noms
  const { ton, tuile, ...etat } = ETATS[etatSeguro(aujourdhui, seguro.echeance)]
  const depuis = isPt ? 'desde' : 'depuis le'
  return (
    <div className="sg-ap">
      <div className="sg-apt">
        <b>{nomDuType(seguro.typeAssurance, isPt)}</b>
        <span className={`sg-e st ${ton}`}>{`${isPt ? etat.pt : etat.fr} · ${quandEcheance(aujourdhui, seguro.echeance, isPt)}`}</span>
      </div>
      {objet && <p className="cap" style={COUPER}>{objet}</p>}
      <div className="sg-q">
        <Renseignement icone={ShieldCheck} teinte="t" nom={isPt ? 'Seguradora' : 'Assureur'}>{seguro.assureur}</Renseignement>
        <Renseignement icone={Contact} teinte="m" nom={isPt ? 'Apólice' : 'Police'}>{seguro.numeroPolice ?? ABSENT}</Renseignement>
        <Renseignement icone={CalendarClock} teinte={tuile} nom={isPt ? 'Renovação' : 'Renouvellement'}>{dateCourte(seguro.echeance)}</Renseignement>
        <Renseignement icone={Euro} teinte="g" nom={isPt ? 'Prémio' : 'Prime'}><Prime seguro={seguro} isPt={isPt} /></Renseignement>
      </div>
      {seguro.intermediaire && (
        <p className="cap" style={COUPER}>
          {isPt ? 'Mediador: ' : `Courtier${INSECABLE}: `}{seguro.intermediaire}{seguro.dateDebut && `${POINT}${depuis} ${dateCourte(seguro.dateDebut)}`}
        </p>
      )}
      {seguro.notes && <p className="cap" style={COUPER}>{seguro.notes}</p>}
      {gestes && <Boutons seguro={seguro} noms={noms} gestes={gestes} />}
    </div>
  )
}

interface RenseignementProps {
  icone: LucideIcon
  teinte: TeinteTuile
  nom: string
  children: ReactNode
}

const Renseignement = ({ icone, teinte, nom, children }: Readonly<RenseignementProps>) => (
  <div><Tuile icone={icone} teinte={teinte} /><span><small>{nom}</small><b>{children}</b></span></div>
)

/** Zéro : la prime est payée avec une autre police (flotte). Vide : elle n'est pas connue. */
function Prime({ seguro: { prime, periodicite }, isPt }: Readonly<{ seguro: SeguroEcran; isPt: boolean }>) {
  if (prime === null) return ABSENT
  if (prime === 0) return isPt ? 'noutra apólice' : 'autre police'
  const paiement = PAIEMENTS[periodicite]
  return <>{euros(prime)}<em>{POINT}<span>{isPt ? paiement.pt : paiement.fr}</span></em></>
}

function Boutons({ seguro, noms, gestes }: Readonly<{ seguro: SeguroEcran; noms: Noms; gestes: GestesDUnePolice }>) {
  const { isPt } = noms
  const [renouveler, modifier, supprimer] = isPt ? ['Renovar', 'Editar', 'Apagar'] : ['Renouveler', 'Modifier', 'Supprimer']
  // Un écran a plusieurs fois les mêmes boutons : leur nom lu dit de quelle assurance il s'agit.
  const nomLu = (geste: string) => `${geste} ${typeEtCible(seguro, noms)}, ${seguro.assureur}`
  return (
    <div className="sg-act">
      <button type="button" className="btn btn-sm" aria-label={nomLu(renouveler)} onClick={() => gestes.renouveler(seguro)}><RotateCcw className="i" aria-hidden="true" />{renouveler}</button>
      <button type="button" className="btn btn-sm" aria-label={nomLu(modifier)} onClick={() => gestes.modifier(seguro)}><Pencil className="i" aria-hidden="true" />{modifier}</button>
      <button type="button" className="btn btn-sm del" aria-label={nomLu(supprimer)} onClick={() => gestes.supprimer(seguro)}><Trash2 className="i" aria-hidden="true" />{supprimer}</button>
    </div>
  )
}
