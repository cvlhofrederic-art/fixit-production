import { Plus, Truck } from 'lucide-react'
import type { VueDesSeguros } from '@/lib/btp/seguros-ecran'
import { parEcheance, type SeguroEcran, type ViaturaSeguro } from '@/lib/btp/seguros-regles'
import { couperUnMotLong } from '../commun/classes'
import { Role, Tuile } from '../commun/Etiquettes'
import { INSECABLE, POINT } from '../commun/formats'
import Police, { type GestesDUnePolice } from './Police'
import { cibleDe, nomDeLaViatura, type Noms } from './textes'
import type { ResponsableDe } from './useResponsables'

interface VehiculesProps {
  vue: VueDesSeguros
  aujourdhui: string
  noms: Noms
  repertoireLu: boolean
  responsableDe: ResponsableDe
  gestes?: GestesDUnePolice
  /** Ouvre la saisie d'une assurance, pour ce véhicule ou, sans lui, pour un véhicule à choisir. Absent : lecture seule. */
  ajouter?: (viaturaId?: string) => void
}

/** Onglet « Véhicules » : une carte par véhicule du répertoire, puis les autres véhicules assurés. */
export default function Vehicules({ vue: { parViatura, autresViaturas }, aujourdhui, noms, repertoireLu, responsableDe, gestes, ajouter }: Readonly<VehiculesProps>) {
  const { isPt } = noms
  const vide = isPt ? 'Sem viaturas em Ferramentas e viaturas.' : 'Aucun véhicule dans Outils et véhicules.'
  const nonLu = isPt ? 'Não foi possível carregar as viaturas.' : "Les véhicules n'ont pas pu être chargés."
  return (
    <>
      <div className="sg-g">
        {parViatura.length === 0 && <p className="vazio">{repertoireLu ? vide : nonLu}</p>}
        {parViatura.map(({ viatura, seguros }) => (
          <article key={viatura.id} className="card sg-c" data-viatura={viatura.id}>
            <EnTeteDuVehicule viatura={viatura} responsableDe={responsableDe} isPt={isPt} />
            {seguros.length === 0 && <p className="sg-sem"><span className="st bad">{isPt ? 'Sem seguro registado' : 'Aucune assurance enregistrée'}</span></p>}
            {parEcheance(seguros).map((seguro) => <Police key={seguro.id} seguro={seguro} aujourdhui={aujourdhui} noms={noms} gestes={gestes} />)}
            {ajouter && (
              <button
                type="button" className="btn btn-sm sg-add" onClick={() => ajouter(viatura.id)}
                aria-label={isPt ? `Adicionar seguro: ${nomDeLaViatura(viatura, isPt)}` : `Ajouter une assurance${INSECABLE}: ${nomDeLaViatura(viatura, isPt)}`}
              >
                <Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar seguro' : 'Ajouter une assurance'}
              </button>
            )}
          </article>
        ))}
        {autresViaturas.length > 0 && (
          <article className="card sg-c">
            <div className="sg-h sg-hc"><Tuile icone={Truck} teinte="b" grande /><div><h3>{isPt ? 'Outras viaturas' : 'Autres véhicules'}</h3></div></div>
            {parEcheance(autresViaturas).map((seguro) => (
              <Police key={seguro.id} seguro={seguro} aujourdhui={aujourdhui} noms={noms} objet={nomHorsRepertoire(seguro, noms)} gestes={gestes} />
            ))}
          </article>
        )}
      </div>
      {ajouter && (
        <div className="eq-bar mt">
          <button type="button" className="btn" onClick={() => ajouter()}>
            <Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar seguro de outra viatura' : "Ajouter l'assurance d'un autre véhicule"}
          </button>
        </div>
      )}
    </>
  )
}

/** Véhicule retiré du répertoire, avec son immatriculation ; sinon ce qui a été écrit. */
function nomHorsRepertoire(seguro: SeguroEcran, noms: Noms): string {
  const viatura = noms.viaturas.find(({ id }) => id === seguro.viaturaId)
  return viatura ? nomDeLaViatura(viatura, noms.isPt) : cibleDe(seguro, noms)
}

function EnTeteDuVehicule({ viatura, responsableDe, isPt }: Readonly<{ viatura: ViaturaSeguro; responsableDe: ResponsableDe; isPt: boolean }>) {
  const responsable = responsableDe(viatura.id)
  return (
    <div className="sg-h sg-hc">
      <Tuile icone={Truck} teinte="b" grande />
      <div>
        <h3 style={couperUnMotLong(viatura.nom)}>{viatura.nom}</h3>
        <span className="cap sg-resp" style={couperUnMotLong(viatura.reference ?? '')}>
          {viatura.reference ?? (isPt ? 'Sem matrícula' : 'Sans immatriculation')}
          {responsable && (
            <>
              {POINT}{isPt ? 'Responsável: ' : `Responsable${INSECABLE}: `}
              {responsable.metier ? <Role type={responsable.metier}>{responsable.nom}</Role> : <b>{responsable.nom}</b>}
            </>
          )}
        </span>
      </div>
    </div>
  )
}
