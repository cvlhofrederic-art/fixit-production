'use client'

import type { ReactNode } from 'react'
import { Clock, FilePenLine, UserCheck, UserCog } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import type { ProTeamRole } from '@/lib/permissions'
import type { TypeDeContrat } from '../commun/Etiquettes'
import { ABSENT, compteInsecable, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { nomCourtDuContrat, nomDuRoleDuCompte, type LigneCompte } from './lignes'

/** Comptes actifs prévus par société ; un repère, le serveur ne refuse pas le suivant. */
export const COMPTES_PREVUS = 20

interface IndicateursDesComptesProps {
  lignes: readonly LigneCompte[] | Manque
  /** Fiches des équipes non lues : le contrat de chacun est inconnu. */
  contratsInconnus?: Manque
}

export default function IndicateursDesComptes({ lignes, contratsInconnus }: Readonly<IndicateursDesComptesProps>) {
  const isPt = useLocale() === 'pt'
  const chiffres = (calculer: (lignes: readonly LigneCompte[]) => Chiffres): Chiffres => (estManque(lignes) ? indicateurAbsent(lignes, isPt) : calculer(lignes))
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={UserCheck} ton="ok" libelle={isPt ? 'Contas ativas' : 'Comptes actifs'} {...chiffres((toutes) => comptesActifs(toutes, isPt))} />
      <Indicateur icone={Clock} libelle={isPt ? 'Ligações hoje' : "Connexions aujourd'hui"} {...chiffres((toutes) => connexions(actives(toutes), isPt))} />
      <Indicateur icone={UserCog} ton="info" libelle={isPt ? 'Papéis' : 'Rôles'} {...chiffres((toutes) => parRole(actives(toutes), isPt))} />
      <Indicateur
        icone={FilePenLine} libelle={isPt ? 'Contratos sem termo' : 'Contrats en CDI'}
        {...(contratsInconnus ? indicateurAbsent(contratsInconnus, isPt) : chiffres((toutes) => parContrat(actives(toutes), isPt)))}
      />
    </RangeeIndicateurs>
  )
}

export const actives = (lignes: readonly LigneCompte[]): LigneCompte[] => lignes.filter(({ statut }) => statut === 'actif')

/** Infobulle : « Ana Costa · hier ». */
const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>

function comptesActifs(lignes: readonly LigneCompte[], isPt: boolean): Chiffres {
  const combien = (statut: LigneCompte['statut']) => lignes.filter((ligne) => ligne.statut === statut).length
  const [actifs, attente, desactives] = [combien('actif'), combien('attente'), combien('desactive')]
  const invitations = compteInsecable(attente, isPt ? 'convite pendente' : 'invitation en attente', isPt ? 'convites pendentes' : 'invitations en attente', isPt)
  const fermes = compteInsecable(desactives, isPt ? 'conta inativa' : 'compte inactif', isPt ? 'contas inativas' : 'comptes inactifs', isPt)
  return {
    valeur: nombre(actifs), complement: <small className="kpi-de">{`/${COMPTES_PREVUS}`}</small>,
    legende: attente > 0 ? invitations : desactives > 0 && fermes,
    graphique: {
      type: 'graduations', pourcentage: (actifs / COMPTES_PREVUS) * 100, couleur: 'g',
      bulle: <><b>{nombre(actifs)}</b> {isPt ? 'de' : 'sur'} <b>{COMPTES_PREVUS}</b></>,
    },
  }
}

function ilYA(jours: number | undefined, isPt: boolean): string {
  if (jours === undefined) return isPt ? 'não registado' : 'non enregistré'
  if (jours === 0) return isPt ? 'hoje' : "aujourd'hui"
  if (jours === 1) return isPt ? 'ontem' : 'hier'
  return isPt ? `há ${jours} dias` : `il y a ${jours} jours`
}

function pastilleDe(jours: number | undefined): 'g' | 'y' | 'n' {
  if (jours === 0) return 'g'
  return jours !== undefined && jours <= 7 ? 'y' : 'n'
}

function connexions(actifs: readonly LigneCompte[], isPt: boolean): Chiffres {
  // Aucune date de connexion enregistrée pour cette société : le compte ouvert ne suffit pas à dire « 1 aujourd'hui ».
  if (!actifs.some(({ derniereConnexion }) => derniereConnexion)) return { valeur: ABSENT, absent: true, legende: ilYA(undefined, isPt) }
  const parAnciennete = [...actifs].sort((a, b) => (a.jours ?? Infinity) - (b.jours ?? Infinity) || 0)
  const depuis = (jours: number) => actifs.filter((ligne) => ligne.jours !== undefined && ligne.jours <= jours).length
  return {
    valeur: nombre(depuis(0)),
    legende: `${nombre(depuis(7))} ${isPt ? 'nos últimos 7 dias' : 'sur les 7 derniers jours'}`,
    graphique: { type: 'pastilles', elements: parAnciennete.map(({ nom, jours }) => ({ couleur: pastilleDe(jours), bulle: bulle(nom, ilYA(jours, isPt)) })) },
  }
}

const COULEURS_DES_ROLES: ReadonlyArray<readonly [ProTeamRole, string]> = [
  ['GERANT', 'yx'], ['CONDUCTEUR_TRAVAUX', 'bx'], ['CHEF_CHANTIER', 'ax'], ['SECRETAIRE', 'vx'], ['COMPTABLE', 'tx'], ['OUVRIER', 'yl'],
]

function parRole(actifs: readonly LigneCompte[], isPt: boolean): Chiffres {
  const presents = COULEURS_DES_ROLES
    .map(([role, couleur]) => ({ role, couleur, valeur: actifs.filter((ligne) => ligne.role === role).length }))
    .filter(({ valeur }) => valeur > 0)
  const ouvriers = presents.find(({ role }) => role === 'OUVRIER')?.valeur ?? 0
  const comptes = (n: number) => compteInsecable(n, isPt ? 'conta' : 'compte', isPt ? 'contas' : 'comptes', isPt)
  return {
    valeur: nombre(presents.length),
    legende: compteInsecable(ouvriers, isPt ? 'operário' : 'ouvrier', isPt ? 'operários' : 'ouvriers', isPt),
    graphique: { type: 'parts', elements: presents.map(({ role, couleur, valeur }) => ({ couleur, valeur, bulle: bulle(nomDuRoleDuCompte(role, isPt), comptes(valeur)) })) },
  }
}

const COULEURS_DES_CONTRATS: Readonly<Record<TypeDeContrat, string>> = {
  cdi: 'gx', cdd: 'ax', independant: 'bx', interim: 'vx', stage: 'px', apprenti: 'px', gerant: 'yx',
}

/** Un compte sans fiche dans Équipes n'a pas de contrat connu : la légende le compte à part, « 3 sans fiche ». */
function parContrat(actifs: readonly LigneCompte[], isPt: boolean): Chiffres {
  const combien = (contrat?: TypeDeContrat) => actifs.filter((ligne) => ligne.contrat === contrat).length
  const inconnus = combien(undefined)
  const duPersonnel = actifs.length - inconnus - combien('gerant')
  const sansContrat = `${nombre(inconnus)} ${isPt ? 'sem ficha' : 'sans fiche'}`
  if (duPersonnel === 0 && inconnus > 0) return { valeur: ABSENT, absent: true, legende: sansContrat }
  const autres = compteInsecable(duPersonnel - combien('cdi') + combien('gerant'), isPt ? 'outro contrato' : 'autre contrat', isPt ? 'outros contratos' : 'autres contrats', isPt)
  const parts = [...new Set(actifs.flatMap(({ contrat }) => contrat ?? []))].map((contrat) => ({ contrat, valeur: combien(contrat) })).sort((a, b) => b.valeur - a.valeur)
  return {
    valeur: nombre(combien('cdi')),
    legende: inconnus > 0 ? `${autres}, ${sansContrat}` : autres,
    graphique: {
      type: 'parts',
      elements: parts.map(({ contrat, valeur }) => ({ couleur: COULEURS_DES_CONTRATS[contrat], valeur, bulle: bulle(nomCourtDuContrat(contrat, isPt), nombre(valeur)) })),
    },
  }
}
