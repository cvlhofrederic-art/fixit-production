'use client'

import { useMemo } from 'react'
import { TriangleAlert } from 'lucide-react'
import { annonceMesure } from '@/components/dashboard/btp/pointage/textes'
import { useAffectations, type ChantierAAffecter } from '@/components/dashboard/btp/pointage/useAffectations'
import type { EnvoyerPointage } from '@/components/dashboard/btp/pointage/useContextePointage'
import type { PaysObra } from '@/lib/btp/jours-feries'
import type { ContextePointage } from '@/lib/btp/pointage-regles'
import type { Artisan } from '@/lib/types'
import { EnLecture } from '../commun/EcranFinal'
import CarteAffectation from './CarteAffectation'
import ReglageAuto from './ReglageAuto'
import { useQuestion } from './useQuestion'

interface AffectationsProps {
  artisan: Artisan
  contexte: ContextePointage
  /** Pays de la fiche de la société : la loi affichée est la sienne, quelle que soit la langue. */
  pays: PaysObra
  numeros: ReadonlyMap<string, string>
  envoyer: EnvoyerPointage
  onModifie: () => Promise<void>
  signalerNonEnregistre: (oui: boolean) => void
  isPt: boolean
}

const parDebut = (a: ChantierAAffecter, b: ChantierAAffecter): number => debutDe(a).localeCompare(debutDe(b))
/** Sans date de début, le chantier vient à la fin. */
const debutDe = ({ dateDebut }: ChantierAAffecter & { dateDebut?: string }): string => dateDebut || '9999'

/** Onglet « Affectations » : qui travaille sur chaque chantier en cours, et autour de quel point le pointage démarre. */
export default function Affectations({ artisan, contexte, pays, numeros, envoyer, onModifie, signalerNonEnregistre, isPt }: Readonly<AffectationsProps>) {
  const { demander, fenetre } = useQuestion({ titre: isPt ? 'Posição da obra' : 'Position du chantier', action: isPt ? 'Confirmar' : 'Confirmer', isPt })
  const affectationIndividuelle = contexte.affectationIndividuelle !== false
  const affectations = useAffectations({
    artisan, isPt, pays, affectationIndividuelle, onModifie, signalerNonEnregistre, relireAvantEnvoi: true, confirmer: demander,
  })
  const { enLecture, titreChantier, mesureEnCours, lienEmployes } = affectations
  // Le tri est stable : deux chantiers commencés le même jour restent par ordre alphabétique.
  const chantiers = useMemo(() => [...affectations.chantiers].sort(parDebut), [affectations.chantiers])
  if (enLecture) return <EnLecture />
  return (
    <>
      <ReglageAuto
        actif={contexte.pointageAutoActive} disponible={contexte.reglageDisponible} pays={pays} lien={lienEmployes} envoyer={envoyer} onModifie={onModifie} isPt={isPt}
      />
      <p role="status" className="ax-sr">{mesureEnCours ? annonceMesure(titreChantier(mesureEnCours), isPt) : ''}</p>
      {!affectationIndividuelle && (
        <div className="rh-al">
          <TriangleAlert className="i" aria-hidden="true" />
          <span>
            {isPt
              ? 'A atribuição de colaboradores um a um estará disponível após a atualização da base de dados (migração de 16/11/2026). Entretanto, atribua equipas.'
              : "L'affectation d'employés un par un sera disponible après la mise à jour de la base (migration du 16/11/2026). En attendant, affectez des équipes."}
          </span>
        </div>
      )}
      {chantiers.length === 0 && (
        <div className="card">
          <p className="vazio">{isPt ? 'Nenhuma obra em curso. Passe uma obra para « Em curso » no módulo Obras.' : 'Aucun chantier en cours. Passez un chantier « En cours » dans le module Chantiers.'}</p>
        </div>
      )}
      {chantiers.length > 0 && <h2 className="ax-sr">{isPt ? 'Obras em curso' : 'Chantiers en cours'}</h2>}
      {chantiers.length > 0 && (
        <div className="at-g">
          {chantiers.map((chantier) => (
            <CarteAffectation
              key={chantier.id} chantier={chantier} numero={numeros.get(chantier.id)} affectations={affectations} individuelle={affectationIndividuelle}
              comptes={contexte.comptesIncertains ? null : contexte.comptes ?? {}} isPt={isPt}
            />
          ))}
        </div>
      )}
      {fenetre}
    </>
  )
}
