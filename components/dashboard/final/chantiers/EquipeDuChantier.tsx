'use client'

import { useId } from 'react'
import { Users } from 'lucide-react'
import { joursDuMembre, lireJoursTravail, NOMS_JOURS, NOMS_JOURS_COURTS } from '@/lib/btp/calendrier-obra'
import type { EmployeChiffre } from '@/lib/btp/cout-employes'
import { useLocale } from '@/lib/i18n/context'
import type { ProTeamRole } from '@/lib/permissions'
import { Avatar } from '../commun/Avatar'
import { nomDeLEmploye } from '../commun/chantier'
import { Role, Tuile } from '../commun/Etiquettes'
import { compte, euros, INSECABLE } from '../commun/formats'
import { nomDuRole } from '../commun/roles'
import type { FenetreProps } from './FenetresDesChantiers'

const ROLES: readonly Lowercase<ProTeamRole>[] = ['gerant', 'conducteur_travaux', 'chef_chantier', 'secretaire', 'comptable', 'ouvrier']

type EquipeProps = Pick<FenetreProps, 'fiche'> & { ecran: Pick<FenetreProps['ecran'], 'documents'> }

/** Qui travaille sur le chantier, et les jours de la semaine où chacun vient. */
export function EquipeDuChantier({ fiche, ecran: { documents: { employesActifs, lus, enChargement } } }: Readonly<EquipeProps>) {
  const isPt = useLocale() === 'pt'
  const id = useId()
  const choisis = fiche.saisie.membres_ids ?? []
  const coutParJour = isPt ? 'Custo/dia: ' : `Coût/jour${INSECABLE}: `
  return (
    <div className="fld" role="group" aria-labelledby={id}>
      <span className="lbl jn-h" id={id}><Tuile icone={Users} teinte="v" />{isPt ? 'Equipa da obra' : 'Équipe du chantier'}</span>
      {employesActifs.length > 0 && (
        <small className="cap">
          {isPt ? 'Marque quem trabalha na obra e, por baixo, os dias em que vem.' : 'Cochez qui travaille sur le chantier et, en dessous, les jours où il vient.'}
        </small>
      )}
      {employesActifs.length === 0 && <p className="cap">{sansEmploye(lus.employes, enChargement, isPt)}</p>}
      <div className="ck-l ob-eq">
        {employesActifs.map((employe) => <LigneEmploye key={employe.id} employe={employe} choisi={choisis.includes(employe.id)} fiche={fiche} isPt={isPt} />)}
      </div>
      {/* Resté dans l'équipe après son départ : montré pour pouvoir être retiré. Ses jours passés, eux, restent comptés. */}
      {lus.employes && fiche.partis.map(({ id: parti, employe }) => (
        <label key={parti} className="chk ob-chk">
          <input type="checkbox" checked onChange={() => fiche.basculerEmploye(parti)} />
          <span className="cap">{[...partiEnMots(employe, isPt), isPt ? 'desmarque para o retirar' : 'décochez pour le retirer'].join(' · ')}</span>
        </label>
      ))}
      {choisis.length > 0 && (
        <small className="cap" role="status">
          {compte(choisis.length, isPt ? 'colaborador selecionado' : 'employé sélectionné', isPt ? 'colaboradores selecionados' : 'employés sélectionnés', isPt)}
          {lus.employes && ` · ${coutParJour}${euros(fiche.coutParJour)}`}
        </small>
      )}
    </div>
  )
}

function sansEmploye(lus: boolean, enChargement: boolean, isPt: boolean): string {
  if (enChargement) return isPt ? 'A carregar…' : 'Chargement…'
  if (!lus) return isPt ? 'Colaboradores não carregados' : 'Employés non chargés'
  return isPt ? 'Nenhum colaborador. Adicione-os em «Equipas».' : 'Aucun employé. Ajoutez-en dans « Équipes ».'
}

function partiEnMots(employe: EmployeChiffre | undefined, isPt: boolean): string[] {
  if (!employe) return [isPt ? 'Colaborador removido' : 'Employé supprimé']
  return [nomDeLEmploye(employe), isPt ? 'inativo' : 'inactif']
}

interface LigneEmployeProps extends Pick<FenetreProps, 'fiche'> { employe: EmployeChiffre; choisi: boolean; isPt: boolean }

function LigneEmploye({ employe, choisi, fiche, isPt }: Readonly<LigneEmployeProps>) {
  const nom = nomDeLEmploye(employe)
  // Une fiche sans métier connu est celle d'un ouvrier, comme dans Équipes.
  const role = ROLES.find((connu) => connu === employe.type_compte) ?? 'ouvrier'
  return (
    <div className={choisi ? 'ob-cw on' : 'ob-cw'}>
      <label className="ck-c jn-pe">
        <Avatar nom={nom} className="mg-av" />
        <input type="checkbox" checked={choisi} onChange={() => fiche.basculerEmploye(employe.id)} />
        <span>
          <b>{nom}</b>
          <small><Role type={role}>{nomDuRole(role, isPt)}</Role><span>{euros(employe.daily_cost)}/{isPt ? 'dia' : 'jour'}</span></small>
        </span>
      </label>
      {choisi && <JoursDeVenue id={employe.id} nom={nom} fiche={fiche} isPt={isPt} />}
    </div>
  )
}

/** Jours de la semaine où un employé vient : tous ceux du chantier par défaut. */
function JoursDeVenue({ id, nom, fiche, isPt }: Readonly<Pick<FenetreProps, 'fiche'> & { id: string; nom: string; isPt: boolean }>) {
  const langue = isPt ? 'pt' : 'fr'
  const { joursTravail } = fiche.saisie
  const siens = joursDuMembre(joursTravail, id)
  return (
    <div className="ob-vem" role="group" aria-label={isPt ? `Dias de ${nom} na obra` : `Jours de ${nom} sur le chantier`}>
      <span>{isPt ? 'Vem:' : `Vient${INSECABLE}:`}</span>
      {lireJoursTravail(joursTravail).semaine.map((jour) => {
        const vient = siens.includes(jour)
        return (
          <button
            key={jour} type="button" className={vient ? 'on' : ''} aria-pressed={vient} aria-label={NOMS_JOURS[langue][jour]}
            onClick={() => fiche.basculerJourDEmploye(id, jour)}
          >
            {NOMS_JOURS_COURTS[langue][jour]}
          </button>
        )
      })}
      {siens.length === 0 && <span>{isPt ? 'nenhum dia: desmarque-o se não vier' : "aucun jour : décochez-le s'il ne vient pas"}</span>}
    </div>
  )
}
