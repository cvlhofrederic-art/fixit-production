'use client'

import type { ReactNode } from 'react'
import { CalendarDays, Clock, Landmark, Users } from 'lucide-react'
import { coutMoyenConnu } from '@/lib/btp/equipes'
import { JOURS_OUVRES_PAR_MOIS } from '@/lib/btp/compta-btp'
import { somme } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { Role } from '../commun/Etiquettes'
import { EtatVide } from '../commun/EtatVide'
import { ABSENT, compteInsecable, euros, nombre, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent } from '../commun/manque'
import { nomDuRole } from '../commun/roles'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { auCentime, nomDuContratFinal, type LigneMembre } from '../equipes/lignes'
import { NonLu } from './Manques'
import { bulle, tauxEcrit } from './mots'
import type { Contabilidade } from './useContabilidade'

/** Onglet Coûts de l'équipe : ce que coûtent les personnes actives, avec le calcul de l'écran Équipes. */
export default function CoutsDeLEquipe({ donnees }: Readonly<{ donnees: Contabilidade }>) {
  const isPt = useLocale() === 'pt'
  const { equipe, equipeCoupee, pays, relire } = donnees
  if (estManque(equipe)) return <article className="card"><NonLu manque={equipe} relire={relire}>{equipe === 'ferme' ? equipeFermee(isPt) : undefined}</NonLu></article>
  const actifs = equipe.filter(({ membre }) => membre.actif !== false)
  const inactifs = equipe.length - actifs.length
  return (
    <>
      {actifs.length > 0 && <Indicateurs actifs={equipeCoupee ? 'incomplète' : actifs} />}
      <article className="card tcard">
        {actifs.length > 0
          ? <TableauAdaptatif libelle={isPt ? 'Custos da equipa' : "Coûts de l'équipe"} className="tbl" colonnes={colonnesDe(pays, isPt)} lignes={actifs} cleDe={({ id }) => id} />
          : <EtatVide icone={Users} titre={isPt ? 'Sem colaboradores ativos' : 'Aucun collaborateur actif'} phrase={isPt ? 'Adicione-os em Equipas, com os seus salários.' : 'Ajoutez-les dans Équipes, avec leurs salaires.'} />}
      </article>
      <p className="cap">{(isPt ? precisionsEnPortugais : precisions)(inactifs, equipeCoupee)}</p>
    </>
  )
}

const equipeFermee = (isPt: boolean): string =>
  (isPt ? 'Os custos da equipa estão reservados às contas com acesso a Equipas.' : "Les coûts de l'équipe sont réservés aux comptes qui ont accès à Équipes.")

/** D'où viennent les chiffres, et ce que la liste ne montre pas. */
function precisions(inactifs: number, coupee: boolean): string {
  return [
    "Données du module Équipes, lecture seule. Coût/h = montant noté sur la fiche, celui des heures pointées sur les chantiers ; il peut différer du coût réel, calculé sur le salaire : brut, charges et primes ; par jour, selon l'horaire de chacun, avec les indemnités.",
    inactifs > 0 && `${compteInsecable(inactifs, 'collaborateur inactif non listé', 'collaborateurs inactifs non listés', false)}.`,
    coupee && 'Liste incomplète : les totaux ne sont pas calculés.',
  ].filter(Boolean).join(' ')
}

function precisionsEnPortugais(inactifs: number, coupee: boolean): string {
  return [
    'Dados do módulo Equipas, só leitura. Custo/h = valor indicado na ficha, o das horas registadas nas obras; pode ser diferente do custo real, calculado sobre o salário: bruto, encargos e prémios; por dia, segundo o horário de cada um, com os subsídios.',
    inactifs > 0 && `${compteInsecable(inactifs, 'colaborador inativo não listado', 'colaboradores inativos não listados', true)}.`,
    coupee && 'Lista incompleta: os totais não são calculados.',
  ].filter(Boolean).join(' ')
}

// ── Indicateurs ──────────────────────────────────────────────────────────────

interface CoutConnu { nom: string; jour: number; heure: number; charges: number; indemnites: number }

/** Coût d'une journée, et la part des charges patronales ; rien pour une fiche sans salaire : son coût est inconnu. */
function coutConnu({ nom, membre: { payroll } }: LigneMembre): CoutConnu[] {
  if (!payroll) return []
  const { total_employer_cost_mensuel: total, employer_charges: patronales, btp_total: caisses, cost_per_day: jour, cost_per_hour: heure, indemnites_jour: indemnites } = payroll
  return [{ nom, jour, heure, indemnites, charges: total > 0 ? ((jour - indemnites) * (patronales + caisses)) / total : 0 }]
}

function Indicateurs({ actifs }: Readonly<{ actifs: readonly LigneMembre[] | 'incomplète' }>) {
  const isPt = useLocale() === 'pt'
  const connus = estManque(actifs) ? [] : actifs.flatMap(coutConnu)
  const chiffres = (calculer: (toutes: readonly LigneMembre[]) => Chiffres): Chiffres => {
    if (estManque(actifs)) return indicateurAbsent(actifs, isPt)
    return connus.length > 0 ? calculer(actifs) : { valeur: ABSENT, absent: true, legende: isPt ? 'nenhum salário indicado' : 'aucun salaire renseigné' }
  }
  const total = (part: (cout: CoutConnu) => number): number => somme(connus.map((cout) => part(cout)))
  const [jour, charges, indemnites] = [total((cout) => cout.jour), total((cout) => cout.charges), total((cout) => cout.indemnites)]
  const parts = [
    { nom: isPt ? 'Salários' : 'Salaires', valeur: somme([jour, -charges, -indemnites]), couleur: 'bx' },
    { nom: isPt ? 'Encargos' : 'Charges', valeur: charges, couleur: 'vx' },
    { nom: isPt ? 'Subsídios' : 'Indemnités', valeur: indemnites, couleur: 'tx' },
  ].filter(({ valeur }) => valeur > 0)
  const taux = jour > 0 ? (charges / jour) * 100 : 0
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={Users} libelle={isPt ? 'Custo da equipa por dia' : "Coût de l'équipe par jour"}
        {...chiffres(({ length }) => ({ valeur: euros(jour), legende: surQui(connus.length, length, isPt), graphique: barresDe(connus, (cout) => cout.jour, euros) }))}
      />
      <Indicateur
        icone={CalendarDays} ton="info" libelle={isPt ? 'Por mês' : 'Par mois'}
        {...chiffres(() => ({
          valeur: euros(jour * JOURS_OUVRES_PAR_MOIS), legende: `${JOURS_OUVRES_PAR_MOIS} ${isPt ? 'dias úteis' : 'jours ouvrés'}`,
          graphique: { type: 'parts', elements: parts.map(({ nom, valeur, couleur }) => ({ valeur, couleur, bulle: bulle(nom, euros(valeur * JOURS_OUVRES_PAR_MOIS)) })) },
        }))}
      />
      <Indicateur
        icone={Landmark} ton="warn" libelle={isPt ? 'Encargos por dia' : 'Charges par jour'}
        {...chiffres(() => ({
          valeur: euros(charges), legende: `${pourcent(taux)} ${isPt ? 'do custo' : 'du coût'}`,
          graphique: { type: 'graduations', pourcentage: taux, maximum: 50, couleur: 'a', bulle: bulle(pourcent(taux), isPt ? 'do custo' : 'du coût') },
        }))}
      />
      <Indicateur icone={Clock} ton="ok" libelle={isPt ? 'Custo médio real' : 'Coût moyen réel'} {...chiffres((toutes) => coutMoyen(toutes, connus, isPt))} />
    </RangeeIndicateurs>
  )
}

/** « 12 personnes », ou « 10 personnes sur 12 » si deux fiches n'ont pas de salaire. */
function surQui(connus: number, total: number, isPt: boolean): string {
  const personnes = compteInsecable(connus, isPt ? 'pessoa' : 'personne', isPt ? 'pessoas' : 'personnes', isPt)
  if (connus === total) return personnes
  return `${personnes} ${isPt ? 'de' : 'sur'} ${nombre(total)}`
}

function barresDe(connus: readonly CoutConnu[], valeur: (cout: CoutConnu) => number, dire: (montant: number) => string): Chiffres['graphique'] {
  const triees = [...connus].sort((a, b) => valeur(b) - valeur(a))
  return { type: 'barres', valeurs: triees.map((cout) => valeur(cout)), bulle: (i) => bulle(triees[i].nom, dire(valeur(triees[i]))) }
}

const parHeure = (montant: number): string => `${auCentime(montant)}/h`

function coutMoyen(actifs: readonly LigneMembre[], connus: readonly CoutConnu[], isPt: boolean): Chiffres {
  const { moyenne } = coutMoyenConnu(actifs.map(({ membre }) => membre))
  // Repas et trajet se comptent par jour : ils n'entrent pas dans le coût d'une heure.
  return { valeur: moyenne === null ? ABSENT : parHeure(moyenne), legende: isPt ? 'com encargos e prémios' : 'charges et primes comprises', graphique: barresDe(connus, ({ heure }) => heure, parHeure) }
}

// ── Tableau ──────────────────────────────────────────────────────────────────

function colonnesDe(pays: Contabilidade['pays'], isPt: boolean): Colonne<LigneMembre>[] {
  return [
    { id: 'nom', titre: isPt ? 'Membro' : 'Membre', telephone: ['titre'], cellule: (ligne) => <Personne ligne={ligne} contrat={nomDuContratFinal(ligne.contrat, pays, isPt)} isPt={isPt} /> },
    { id: 'cout', titre: isPt ? 'Custo/h' : 'Coût/h', classe: 'num', telephone: ['moitie', 4], cellule: ({ coutHoraire }) => auCentime(coutHoraire) },
    {
      id: 'charges', titre: isPt ? 'Encargos %' : 'Charges %', classe: 'num', etroit: { etape: 1, sous: 'cout', avant: isPt ? 'encargos' : 'charges' }, telephone: ['moitie', 5],
      cellule: ({ membre: { payroll } }) => (payroll ? tauxEcrit(payroll.employer_charge_rate * 100) : ABSENT),
    },
    { id: 'indemnites', titre: isPt ? 'Refeição + Deslocação/dia' : 'Repas + Déplacement/jour', classe: 'num', telephone: ['moitie', 6], cellule: ({ repas, trajet }) => euros(repas + trajet) },
    { id: 'heure', titre: isPt ? 'Custo real/h' : 'Coût réel/h', classe: 'num', telephone: ['moitie', 7], cellule: ({ coutReelH }) => (coutReelH === undefined ? ABSENT : auCentime(coutReelH)) },
    { id: 'jour', titre: isPt ? 'Custo real/dia' : 'Coût réel/jour', classe: 'num', telephone: ['moitie', 8], cellule: ({ coutReelJour }) => <b>{coutReelJour === undefined ? ABSENT : auCentime(coutReelJour)}</b> },
  ]
}

function Personne({ ligne: { nom, type, detail }, contrat, isPt }: Readonly<{ ligne: LigneMembre; contrat: string; isPt: boolean }>): ReactNode {
  return (
    <span className="cb-n">
      <span className="who"><Avatar nom={nom} />{nom}</span>
      <small className="cia-rl"><Role type={type}>{nomDuRole(type, isPt)}</Role><span>{[detail, contrat].filter(Boolean).join(' · ')}</span></small>
    </span>
  )
}
