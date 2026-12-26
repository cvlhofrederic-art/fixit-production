'use client'

import {
  Contact, FileText, HardHat, Landmark, Percent, Plus, Receipt, ReceiptText, Ruler, ShoppingCart, Users, type LucideIcon,
} from 'lucide-react'
import type { ActionRapide, IdActionRapide } from '@/components/dashboard/nouveau/menu-nouveau'
import { semaineIso } from '@/lib/btp/accueil'
import type { Facturation } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { EcranFinal, EnTeteEcran, LienEcran, type Aller } from '../commun/EcranFinal'
import { ABSENT, accorder, compte, euros, INSECABLE, moisDansUnePhrase, nombre, nomDuMois, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs } from '../commun/Indicateurs'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import type { DonneesMiniGraphique } from '../commun/MiniGraphique'
import { nomDuRole } from '../commun/roles'
import ChantiersEnCours from './ChantiersEnCours'
import GraphiqueFacturation, { titreDuGraphique } from './GraphiqueFacturation'
import JaugeEncaissement, { titreDeLaJauge } from './JaugeEncaissement'
import { AlertesChantier, PlanningDeLaSemaine } from './SemaineEtAlertes'
import {
  useTableauDeBord, type Collaborateur, type DonneesTableauDeBord, type DroitsDuCompte, type EntreeTableauDeBord,
} from './useTableauDeBord'

interface TableauDeBordFinalProps extends Omit<EntreeTableauDeBord, 'isPt'> {
  /** Créations permises à ce compte, celles de la barre du haut ; `lancerAction` en ouvre le formulaire. */
  actions: readonly Pick<ActionRapide, 'id'>[]
  lancerAction: (id: IdActionRapide) => void
  aller: Aller
}

const ACTIONS: readonly { id: IdActionRapide; vers: string; icone: LucideIcon; pt: string; fr: string }[] = [
  { id: 'nouvelle_equipe', vers: 'equipes', icone: Users, pt: 'Nova equipa', fr: 'Nouvelle équipe' },
  { id: 'nouveau_chantier', vers: 'chantiers', icone: Landmark, pt: 'Nova obra', fr: 'Nouveau chantier' },
  { id: 'nouveau_devis', vers: 'devis', icone: FileText, pt: 'Criar orçamento', fr: 'Créer un devis' },
  { id: 'nouvelle_facture', vers: 'factures', icone: ReceiptText, pt: 'Nova fatura', fr: 'Nouvelle facture' },
]

/** Une pastille par personne : directeur en bleu, chef d'équipe en orange, les autres en jaune. */
const COULEURS_DES_METIERS: Readonly<Record<string, string>> = { conducteur_travaux: 'b', chef_chantier: 'a' }

type Lien = (vers: string) => { vers: string; aller: Aller } | undefined

/** Tableau de bord d'une société BTP, design final. */
export default function TableauDeBordFinal({ actions, lancerAction, aller, ...entree }: Readonly<TableauDeBordFinalProps>) {
  const isPt = useLocale() === 'pt'
  const { artisan, droits } = entree
  const donnees = useTableauDeBord({ ...entree, isPt })
  const { pret, aujourdhui } = donnees
  const lectureSeule = !droits.modifie('home')
  const permises = lectureSeule ? [] : ACTIONS.filter(({ id }) => actions.some((action) => action.id === id))

  const societe = artisan.company_name || (isPt ? 'Empresa' : 'Entreprise')
  const mois = `${moisDansUnePhrase(aujourdhui, isPt)}${isPt ? ' de ' : ' '}${aujourdhui.getFullYear()}`
  const creerUnDevis = permises.some(({ id }) => id === 'nouveau_devis') && (
    <button type="button" className="btn btn-y" onClick={() => lancerAction('nouveau_devis')}>
      <Plus className="i" aria-hidden="true" />{isPt ? 'Novo orçamento' : 'Nouveau devis'}
    </button>
  )
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Painel' : 'Tableau de bord'} aller={aller} lectureSeule={lectureSeule} actions={creerUnDevis}
        sousTitre={`${societe} · ${isPt ? 'Semana' : 'Semaine'} ${semaineIso(aujourdhui)}, ${mois}`}
      />
      {pret ? (
        <>
          <Contenu donnees={donnees} droits={droits} aller={aller} isPt={isPt} />
          {permises.length > 0 && (
            <>
              <h2 className="sec">{isPt ? 'Ações rápidas' : 'Actions rapides'}</h2>
              <section className="qa-grid" aria-label={isPt ? 'Ações rápidas' : 'Actions rapides'}>
                {permises.map(({ id, vers, icone: Icone, pt, fr }, i) => (
                  <LienEcran key={id} className={i === 0 ? 'qa y' : 'qa'} vers={vers} aller={() => lancerAction(id)}>
                    <span className="ic"><Icone className="i" aria-hidden="true" /></span>
                    <b>{isPt ? pt : fr}</b>
                  </LienEcran>
                ))}
              </section>
            </>
          )}
        </>
      ) : (
        <div className="card"><p className="vazio" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p></div>
      )}
    </EcranFinal>
  )
}

interface ContenuProps {
  donnees: DonneesTableauDeBord
  droits: DroitsDuCompte
  aller: Aller
  isPt: boolean
}

function Contenu({ donnees, droits, aller, isPt }: Readonly<ContenuProps>) {
  const { aujourdhui, facturation, series, semaine, alertes, enCours, chantiersAffectes } = donnees
  const lien: Lien = (vers) => (droits.ouvre(vers) ? { vers, aller } : undefined)
  // Le Gantt, sinon le premier écran où ce compte retrouve les lignes de la semaine.
  const planning = ['gantt', 'calendar'].find((ecran) => droits.ouvre(ecran)) ?? 'chantiers'
  return (
    <>
      <Indicateurs donnees={donnees} lien={lien} isPt={isPt} />
      <section className="ax-row" aria-label={isPt ? 'Faturação e cobrança' : 'Facturation et encaissement'}>
        {estManque(facturation) || facturation.taux === null ? (
          <FacturationVide phrase={estManque(facturation) ? phraseDuManque(facturation, isPt) : rienDeFacture(facturation, isPt)} isPt={isPt} />
        ) : (
          <>
            <GraphiqueFacturation series={series} />
            <JaugeEncaissement facturation={facturation} aujourdhui={aujourdhui} vers={droits.ouvre('revenus') ? 'revenus' : 'factures'} aller={aller} />
          </>
        )}
      </section>
      <section className="r3">
        <ChantiersEnCours chantiers={enCours} affectes={chantiersAffectes} aujourdhui={aujourdhui} aller={aller} />
        <PlanningDeLaSemaine semaine={semaine} aujourdhui={aujourdhui} vers={planning} aller={aller} />
        <AlertesChantier alertes={alertes} aller={aller} />
      </section>
      <Totaux donnees={donnees} lien={lien} isPt={isPt} />
    </>
  )
}

function rienDeFacture({ factures }: Facturation, isPt: boolean): string {
  if (factures.length === 0) return isPt ? 'Nenhuma fatura emitida' : 'Aucune facture émise'
  return isPt ? 'Tudo o que foi faturado foi anulado por notas de crédito' : 'Tout ce qui a été facturé est annulé par des avoirs'
}

/** À la place du graphique et de la jauge, quand il n'y a rien à y montrer. */
function FacturationVide({ phrase, isPt }: Readonly<{ phrase: string; isPt: boolean }>) {
  return [titreDuGraphique(isPt), titreDeLaJauge(isPt)].map((titre) => (
    <Carte key={titre} titre={titre} fort><p className="vazio">{phrase}</p></Carte>
  ))
}

interface BlocProps {
  donnees: DonneesTableauDeBord
  lien: Lien
  isPt: boolean
}

function Indicateurs({ donnees, lien, isPt }: Readonly<BlocProps>) {
  const { series, chantiers, chantiersAffectes, valeur, marge, collaborateurs } = donnees
  const sans = (manque: Manque) => ({ valeur: ABSENT, absent: true, legende: phraseDuManque(manque, isPt) })
  const dernier = series.mois.length - 1

  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={HardHat} libelle={isPt ? 'Obras ativas' : 'Chantiers actifs'} lien={lien('chantiers')}
        {...(estManque(chantiers) ? sans(chantiers) : {
          valeur: nombre(chantiers.actifs), legende: resteDesChantiers(chantiers, chantiersAffectes, isPt),
          graphique: { type: 'barres', valeurs: series.actifs, enCours: dernier, bulle: (i) => <BulleDesActifs mois={series.mois[i]} actifs={series.actifs[i]} isPt={isPt} /> },
        })}
      />
      <Indicateur
        icone={Receipt} libelle={isPt ? 'Faturação total das obras' : 'CA total des chantiers'} lien={lien('compta_btp')}
        {...(estManque(valeur) ? sans(valeur) : totalDesChantiers(valeur, series, isPt))}
      />
      <Indicateur
        icone={Percent} libelle={isPt ? 'Margem média' : 'Marge moyenne'} lien={lien('rentabilite')}
        {...(estManque(marge) ? sans(marge) : margeMoyenne(marge, isPt))}
      />
      <Indicateur
        icone={Users} libelle={isPt ? 'Colaboradores' : 'Collaborateurs'} lien={lien('equipes')}
        {...(estManque(collaborateurs) ? sans(collaborateurs) : {
          valeur: nombre(collaborateurs.length), legende: chefsEtOuvriers(collaborateurs, isPt),
          graphique: {
            type: 'pastilles',
            elements: collaborateurs.map(({ nom, type }) => ({
              couleur: COULEURS_DES_METIERS[type] ?? 'y', bulle: <><b>{nom}</b>{POINT}<span>{nomDuRole(type, isPt)}</span></>,
            })),
          },
        })}
      />
    </RangeeIndicateurs>
  )
}

function resteDesChantiers({ actifs, enAttente, total }: Exclude<DonneesTableauDeBord['chantiers'], Manque>, affectes: boolean, isPt: boolean): string {
  if (affectes) return isPt ? accorder(actifs, 'atribuída a si', 'atribuídas a si', true) : accorder(actifs, 'qui vous est affecté', 'qui vous sont affectés', false)
  if (enAttente > 0) return `+ ${nombre(enAttente)} ${isPt ? 'em espera' : 'en attente'}`
  return `${nombre(total)} ${isPt ? 'total' : 'au total'}`
}

/** Montant de tous les chantiers, part des acomptes, et montant à la fin de chaque mois. */
function totalDesChantiers({ total, acomptes }: Exclude<DonneesTableauDeBord['valeur'], Manque>, { mois, valeur }: DonneesTableauDeBord['series'], isPt: boolean) {
  const [avant, fin] = isPt ? ['Adiantamentos:', `Fim${INSECABLE}de`] : [`Acomptes${INSECABLE}:`, 'Fin']
  return {
    valeur: euros(total), legende: `${avant} ${acomptes > 0 ? euros(acomptes) : ABSENT}`,
    graphique: {
      type: 'courbe', valeurs: valeur, bulle: (i: number) => <>{fin}{INSECABLE}{moisDansUnePhrase(mois[i], isPt)}{POINT}<b>{euros(valeur[i])}</b></>,
    },
  } as const
}

function chefsEtOuvriers(collaborateurs: readonly Collaborateur[], isPt: boolean): string {
  const combien = (type: string) => collaborateurs.filter((c) => c.type === type).length
  const chefs = compte(combien('chef_chantier'), isPt ? 'encarregado' : "chef d'équipe", isPt ? 'encarregados' : "chefs d'équipe", isPt)
  const ouvriers = compte(combien('ouvrier'), isPt ? 'operário' : 'ouvrier', isPt ? 'operários' : 'ouvriers', isPt)
  return `${chefs} + ${ouvriers}`
}

function BulleDesActifs({ mois, actifs, isPt }: Readonly<{ mois: Date; actifs: number; isPt: boolean }>) {
  const [un, plusieurs] = isPt ? ['ativa', 'ativas'] : ['actif', 'actifs']
  return <>{nomDuMois(mois, isPt)}{POINT}<b>{actifs}</b>{INSECABLE}{accorder(actifs, un, plusieurs, isPt)}</>
}

function margeMoyenne({ moyenne, objectif }: Exclude<DonneesTableauDeBord['marge'], Manque>, isPt: boolean) {
  const cible = pourcent(objectif)
  const legende = isPt ? `Objetivo: ${cible}` : `Objectif${INSECABLE}: ${cible.replaceAll('%', INSECABLE + '%')}`
  if (moyenne === null) return { valeur: ABSENT, absent: true, legende }
  return { valeur: pourcent(moyenne), ton: moyenne < objectif ? 'warn' : 'ok', legende, graphique: ecartALObjectif(moyenne, objectif, isPt) } as const
}

function ecartALObjectif(moyenne: number, objectif: number, isPt: boolean): DonneesMiniGraphique {
  const ecart = moyenne - objectif
  return {
    type: 'graduations', pourcentage: moyenne, maximum: Math.max(40, objectif), objectif, couleur: ecart < 0 ? 'a' : 'g',
    bulle: (
      <>
        {isPt ? 'Objetivo' : 'Objectif'}{INSECABLE}<b>{nombre(objectif, objectif % 1 ? 1 : 0)}{INSECABLE}%</b>
        {POINT}{isPt ? 'desvio' : 'écart'}{INSECABLE}<b>{ecart < 0 ? '' : '+'}{nombre(ecart, 1)}{INSECABLE}{isPt ? 'p.p.' : 'pts'}</b>
      </>
    ),
  }
}

function Totaux({ donnees, lien, isPt }: Readonly<BlocProps>) {
  const { situations, depenses, clients } = donnees
  return (
    <section className="mini3">
      <Total
        icone={Ruler} libelle={isPt ? 'Autos de medição' : 'Situations de travaux'} lien={lien('situations')} donnee={situations} isPt={isPt}
        detail={({ validees }) => compte(validees, isPt ? 'validada / paga' : 'validée / payée', isPt ? 'validadas / pagas' : 'validées / payées', isPt)}
      />
      <Total
        icone={ShoppingCart} libelle={isPt ? 'Despesas' : 'Dépenses'} lien={lien('rentabilite')} donnee={depenses} isPt={isPt}
        detail={({ total }) => `${euros(total)} ${isPt ? 'total' : 'au total'}`}
      />
      <Total
        icone={Contact} libelle={isPt ? 'Clientes' : 'Clients'} lien={lien('portail_client')} donnee={clients} isPt={isPt}
        detail={({ chantiers }) => compte(chantiers, isPt ? 'obra' : 'chantier', isPt ? 'obras' : 'chantiers', isPt)}
      />
    </section>
  )
}

interface TotalProps<T extends { nombre: number }> {
  icone: LucideIcon
  libelle: string
  donnee: T | Manque
  /** Ligne sous le nombre. */
  detail: (donnee: T) => string
  lien: ReturnType<Lien>
  isPt: boolean
}

function Total<T extends { nombre: number }>({ icone: Icone, libelle, donnee, detail, lien, isPt }: Readonly<TotalProps<T>>) {
  const absent = estManque(donnee)
  const contenu = (
    <>
      <span className={absent ? 'kpi-ic k-n' : 'kpi-ic k-y'}><Icone className="i" aria-hidden="true" /></span>
      <span className="tot-l">{libelle}</span>
      <b className={absent ? 'muted' : undefined}>{absent ? ABSENT : nombre(donnee.nombre)}</b>
      <span className="cap">{absent ? phraseDuManque(donnee, isPt) : detail(donnee)}</span>
    </>
  )
  return lien ? <LienEcran className="card tot" {...lien}>{contenu}</LienEcran> : <article className="card tot">{contenu}</article>
}
