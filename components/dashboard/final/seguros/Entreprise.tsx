import { BadgeCheck, Building, Construction, HardHat, Plus, Settings, ShieldCheck, UserCheck, type LucideIcon } from 'lucide-react'
import { parEcheance, TYPES_SEGURO, type SeguroEcran } from '@/lib/btp/seguros-regles'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { INSECABLE } from '../commun/formats'
import Police, { type GestesDUnePolice } from './Police'
import { nomDuType, type Noms } from './textes'

const AUTRE = 'autre'
type TypeDeLaSociete = (typeof TYPES_SEGURO.societe)[number]

const REPERES: Readonly<Record<TypeDeLaSociete, readonly [LucideIcon, TeinteTuile]>> = {
  accidents_travail: [HardHat, 'a'],
  responsabilite_civile: [ShieldCheck, 't'],
  tous_risques_chantier: [Construction, 'y'],
  decennale: [BadgeCheck, 'g'],
  multirisque: [Building, 'p'],
  materiel: [Settings, 'm'],
  sante: [UserCheck, 'g'],
  autre: [ShieldCheck, 't'],
}

interface EntrepriseProps {
  seguros: readonly SeguroEcran[]
  aujourdhui: string
  noms: Noms
  gestes?: GestesDUnePolice
  /** Absent : lecture seule. */
  ajouter?: () => void
}

/** Onglet « Entreprise » : une carte par type d'assurance, puis les types sans police. */
export default function Entreprise({ seguros, aujourdhui, noms, gestes, ajouter }: Readonly<EntrepriseProps>) {
  const { isPt } = noms
  const typeDe = ({ typeAssurance }: SeguroEcran) => TYPES_SEGURO.societe.find((type) => type === typeAssurance) ?? AUTRE
  const parType = TYPES_SEGURO.societe.map((type) => ({ type, polices: parEcheance(seguros.filter((seguro) => typeDe(seguro) === type)) }))
  // « Sans police », jamais « manquante » : toutes ne sont pas obligatoires, et la loi change d'un pays à l'autre.
  const sansPolice = parType.filter(({ type, polices }) => type !== AUTRE && polices.length === 0)
  return (
    <>
      {ajouter && (
        <div className="eq-bar">
          <button type="button" className="btn btn-y" onClick={ajouter}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar seguro da empresa' : "Ajouter une assurance de l'entreprise"}</button>
        </div>
      )}
      <div className="sg-g mt">
        {seguros.length === 0 && <p className="vazio">{isPt ? 'Sem seguros da empresa registados.' : "Aucune assurance de l'entreprise enregistrée."}</p>}
        {parType.filter(({ polices }) => polices.length > 0).map(({ type, polices }) => {
          const [icone, teinte] = REPERES[type]
          return (
            <article key={type} className="card sg-c">
              <div className="sg-h sg-hc"><Tuile icone={icone} teinte={teinte} grande /><div><h3>{nomDuType(type, isPt)}</h3></div></div>
              {polices.map((seguro) => <Police key={seguro.id} seguro={seguro} aujourdhui={aujourdhui} noms={noms} objet={seguro.objet} gestes={gestes} />)}
            </article>
          )
        })}
      </div>
      {sansPolice.length > 0 && (
        <p className="cap mt">
          {isPt ? 'Sem apólice registada: ' : `Aucune police enregistrée${INSECABLE}: `}{sansPolice.map(({ type }) => nomDuType(type, isPt)).join(' · ')}.
        </p>
      )}
    </>
  )
}
