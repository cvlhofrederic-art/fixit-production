import { ShieldCheck, Truck } from 'lucide-react'
import { COUPER } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'

interface ContexteDeLaPoliceProps {
  vehicule: boolean
  titre: string
  detail?: string
}

/** En tête d'une fenêtre : ce dont il s'agit, véhicule ou assurance de la société. */
export const ContexteDeLaPolice = ({ vehicule, titre, detail }: Readonly<ContexteDeLaPoliceProps>) => (
  <div className="jn-cx">
    <Tuile icone={vehicule ? Truck : ShieldCheck} teinte={vehicule ? 'b' : 't'} grande />
    <span className="c2" style={COUPER}><b>{titre}</b>{detail && <small>{detail}</small>}</span>
  </div>
)
