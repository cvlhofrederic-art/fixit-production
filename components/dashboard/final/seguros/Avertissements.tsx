import type { ReactNode } from 'react'
import { CalendarClock, CircleCheck, ShieldX, Truck, type LucideIcon } from 'lucide-react'
import type { VueDesSeguros } from '@/lib/btp/seguros-ecran'
import { etatSeguro, parEcheance, type ContexteSeguros, type EtatSeguro } from '@/lib/btp/seguros-regles'
import { dateCourte } from '@/lib/btp/seguros-textes'
import { Carte } from '../commun/Carte'
import { COUPER } from '../commun/classes'
import { compte, INSECABLE } from '../commun/formats'
import { cibleDe, typeEtCible, type Noms } from './textes'

interface AvertissementsProps {
  contexte: ContexteSeguros
  vue: VueDesSeguros
  noms: Noms
}

/** Ce qui demande un geste : assurances échues, à renouveler, véhicules sans assurance ; ou une ligne qui dit que tout va bien. */
export default function Avertissements({ contexte, vue: { resume, sansSeguro }, noms }: Readonly<AvertissementsProps>) {
  const { isPt } = noms
  if (resume.total === 0 && sansSeguro.length === 0) return null
  const { expires, aRenouveler } = resume
  const seguros = parEcheance(contexte.seguros)
  const dansLEtat = (etat: EtatSeguro) => seguros.filter(({ echeance }) => etatSeguro(contexte.aujourdhui, echeance) === etat)
  const ensemble = isPt ? '; ' : `${INSECABLE}; `
  const dansLeMois = isPt ? 'nos próximos 30 dias' : 'dans les 30 prochains jours'
  return (
    <Carte className="sg-avisos" titre={isPt ? 'Avisos' : 'Avertissements'}>
      <div className="alerts">
        {expires > 0 && (
          <Ligne icone={ShieldX} couleur="red" titre={compte(expires, isPt ? 'seguro vencido' : 'assurance échue', isPt ? 'seguros vencidos' : 'assurances échues', isPt)}>
            {dansLEtat('expire').map((seguro) => typeEtCible(seguro, noms)).join(ensemble)}
          </Ligne>
        )}
        {aRenouveler > 0 && (
          <Ligne
            icone={CalendarClock} couleur="orange"
            titre={`${compte(aRenouveler, isPt ? 'seguro a renovar' : 'assurance à renouveler', isPt ? 'seguros a renovar' : 'assurances à renouveler', isPt)} ${dansLeMois}`}
          >
            {dansLEtat('a_renouveler').map((seguro) => `${typeEtCible(seguro, noms)} (${dateCourte(seguro.echeance)})`).join(ensemble)}
          </Ligne>
        )}
        {sansSeguro.length > 0 && (
          <Ligne icone={Truck} couleur="red" titre={compte(sansSeguro.length, isPt ? 'viatura sem seguro' : 'véhicule sans assurance', isPt ? 'viaturas sem seguro' : 'véhicules sans assurance', isPt)}>
            {sansSeguro.map(({ id }) => cibleDe({ categorie: 'vehicule', viaturaId: id, objet: null }, noms)).join(', ')}
          </Ligne>
        )}
        {expires + aRenouveler + sansSeguro.length === 0 && (
          <Ligne icone={CircleCheck} couleur="green" titre={isPt ? 'Todos os seguros estão em dia' : 'Toutes les assurances sont à jour'} />
        )}
      </div>
    </Carte>
  )
}

interface LigneProps {
  icone: LucideIcon
  couleur: 'red' | 'orange' | 'green'
  titre: string
  children?: ReactNode
}

function Ligne({ icone: Icone, couleur, titre, children }: Readonly<LigneProps>) {
  return (
    <div className="al al-st">
      <span className={`al-ic sm ${couleur}`}><Icone className="i" aria-hidden="true" /></span>
      <span className="al-t" style={COUPER}><b>{titre}</b>{children && <small>{children}</small>}</span>
    </div>
  )
}
