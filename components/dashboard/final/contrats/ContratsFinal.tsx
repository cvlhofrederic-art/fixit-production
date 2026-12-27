'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { CalendarClock, FilePenLine, Hourglass, Layers, Plus } from 'lucide-react'
import { useContrats } from '@/hooks/dashboard/useContrats'
import { estLue } from '@/hooks/dashboard/usePainelBtp'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import { somme } from '@/lib/btp/painel'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import { useLocale } from '@/lib/i18n/context'
import { BarreOutils, Filtres } from '../commun/BarreOutils'
import { ClientsProposes } from '../commun/ClientsProposes'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { ABSENT, compte, compteInsecable, euros, INSECABLE, jourMois, jourMoisAnnee, nomDuMois, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { donneeOuManque, estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { ETATS, lignesDesContrats, TYPES, type EtatContrat, type LigneContrat, type SousTraitance } from './lignes'
import ListeDesContrats from './ListeDesContrats'
import NouveauContrat from './NouveauContrat'

const AUCUNE: readonly SousTraitance[] = []

/** Écran Contrats du design final : les contrats enregistrés ici, avec ceux du module Sous-traitance, qui ne se modifient que là-bas. */
export default function ContratsFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const { contrats, pdfEnCours, telechargerPdf, ...creation } = useContrats({ artisan, relire: true })
  const lecture = useBTPData<SousTraitance>({ table: 'dc4', artisanId: artisan.id, userId: artisan.user_id || artisan.id, orgRole: 'pro_societe', autoImport: false })
  const patienceEpuisee = usePatienceEpuisee()
  const [filtre, setFiltre] = useState<'tous' | 'sousTraitance'>('tous')
  const [fenetre, setFenetre] = useState(false)

  const aujourdhui = cleDate(new Date())
  const sousTraitances = donneeOuManque(droits.modifie('sous_traitance'), estLue(lecture), lecture.items)
  const lignes = useMemo(
    () => lignesDesContrats(contrats, estManque(sousTraitances) ? AUCUNE : sousTraitances, aujourdhui, isPt),
    [contrats, sousTraitances, aujourdhui, isPt],
  )
  const enSousTraitance = lignes.filter(({ cleType }) => cleType === 'sousTraitanceFilter')
  // Tant que les sous-traitances ne sont pas lues, un nombre à côté d'un filtre serait faux, zéro compris.
  const incomplete = sousTraitances === 'non lue'
  const combien = (filtrees: readonly LigneContrat[]) => (incomplete ? undefined : filtrees.length)

  const modifiable = droits.modifie('contrats')
  const pret = patienceEpuisee || sousTraitances === 'ferme' || !lecture.loading
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Contratos' : 'Contrats'}
        sousTitre={isPt ? 'Contratos de subempreitada, manutenção, conservação' : 'Contrats de sous-traitance, maintenance, entretien'}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        actions={modifiable && (
          <button type="button" className="btn btn-y" onClick={() => setFenetre(true)}><Plus className="i" aria-hidden="true" />{isPt ? 'Novo contrato' : 'Nouveau contrat'}</button>
        )}
      />
      {pret ? (
        <>
          {lignes.length > 0 && <Indicateurs lignes={lignes} manque={estManque(sousTraitances) ? sousTraitances : undefined} aujourdhui={aujourdhui} isPt={isPt} />}
          <BarreOutils>
            <Filtres
              libelle={isPt ? 'Filtrar contratos' : 'Filtrer les contrats'} actif={filtre} onChoisir={setFiltre}
              choix={[
                { id: 'tous', libelle: isPt ? 'Todos' : 'Tous', nombre: combien(lignes) },
                { id: 'sousTraitance', libelle: TYPES.sousTraitanceFilter[isPt ? 'pt' : 'fr'], nombre: combien(enSousTraitance) },
              ]}
            />
          </BarreOutils>
          <ListeDesContrats
            lignes={filtre === 'tous' ? lignes : enSousTraitance} filtre={filtre} incomplete={incomplete} aller={aller}
            societe={artisan.company_name || (isPt ? 'Empresa' : 'Entreprise')} pdfEnCours={pdfEnCours} telechargerPdf={telechargerPdf}
          />
        </>
      ) : <EnLecture />}
      {fenetre && (
        <NouveauContrat
          {...creation} clients={droits.ouvre('clients') && <ClientsProposes artisan={artisan} />}
          cree={() => setFiltre('tous')} fermer={() => setFenetre(false)}
        />
      )}
    </EcranFinal>
  )
}

// ── Indicateurs ──────────────────────────────────────────────────────────────

interface IndicateursProps {
  lignes: readonly LigneContrat[]
  /** Pourquoi les sous-traitances manquent à la liste, si elles manquent. */
  manque?: Manque
  aujourdhui: string
  isPt: boolean
}

function Indicateurs({ lignes, manque, aujourdhui, isPt }: Readonly<IndicateursProps>) {
  // Sans accès aux sous-traitances, les autres contrats font un compte juste ; si elles n'ont pas été lues, il serait faux.
  const nonLues = manque === 'non lue' && indicateurAbsent(manque, isPt)
  const enRevision = manque && indicateurAbsent(manque, isPt)
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={FilePenLine} ton="ok" libelle={isPt ? 'Contratos ativos' : 'Contrats actifs'} {...(nonLues || actifs(lignes, isPt))} />
      <Indicateur icone={Layers} libelle={isPt ? 'Por tipo' : 'Par type'} {...(nonLues || parType(lignes, isPt))} />
      <Indicateur icone={Hourglass} ton="warn" libelle={isPt ? 'Em revisão' : 'En révision'} {...(enRevision || revision(lignes))} />
      <Indicateur icone={CalendarClock} ton="info" libelle={isPt ? 'Próximo fim' : 'Prochaine échéance'} {...prochaineFin(lignes, aujourdhui, isPt)} />
    </RangeeIndicateurs>
  )
}

const dansLEtat = (lignes: readonly LigneContrat[], cherche: EtatContrat) => lignes.filter(({ etat }) => etat === cherche)
/** Infobulle : « Gouttières Dupont · Actif ». */
const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>
/** L'autre partie du contrat, ou son titre si elle n'est pas notée. */
const nomDe = ({ partie, titre }: LigneContrat): string => (partie === ABSENT ? titre : partie)

const ORDRE = Object.keys(ETATS)
/** Rang d'un contrat dans les pastilles ; un statut inconnu vient en dernier. */
const rang = ({ etat }: LigneContrat): number => (etat ? ORDRE.indexOf(etat) : ORDRE.length)

function actifs(lignes: readonly LigneContrat[], isPt: boolean): Chiffres {
  const expires = dansLEtat(lignes, 'expireStat').length
  return {
    valeur: dansLEtat(lignes, 'actif').length, complement: <small className="kpi-de">{`/${lignes.length}`}</small>,
    legende: expires > 0 && compte(expires, isPt ? 'expirado' : 'expiré', isPt ? 'expirados' : 'expirés', isPt),
    graphique: {
      type: 'pastilles',
      elements: [...lignes].sort((a, b) => rang(a) - rang(b)).map((ligne) => ({ couleur: ligne.etat ? ETATS[ligne.etat].pastille : 'n', bulle: bulle(nomDe(ligne), ligne.statut) })),
    },
  }
}

/** Types des contrats actifs, le plus fréquent d'abord. */
function parType(lignes: readonly LigneContrat[], isPt: boolean): Chiffres {
  const parNom = new Map<string, LigneContrat[]>()
  for (const ligne of dansLEtat(lignes, 'actif')) parNom.set(ligne.type, [...(parNom.get(ligne.type) ?? []), ligne])
  const types = [...parNom.values()].sort((a, b) => b.length - a.length)
  const premier = types[0]
  return {
    valeur: types.length,
    legende: premier && <><span>{premier[0].type}</span><span>{`${INSECABLE}· ${premier.length}`}</span></>,
    graphique: {
      type: 'parts',
      elements: types.map((contrats) => {
        const [{ cleType, type }] = contrats
        return {
          valeur: contrats.length, couleur: cleType ? TYPES[cleType].part : 'mx',
          bulle: bulle(type, compteInsecable(contrats.length, isPt ? 'contrato' : 'contrat', isPt ? 'contratos' : 'contrats', isPt)),
        }
      }),
    },
  }
}

const montantDe = ({ montant = 0 }: LigneContrat): number => montant

/** Sous-traitances qui attendent leur agrément. Une seule ne fait pas un graphique : il montre alors celles qui sont actives. */
function revision(lignes: readonly LigneContrat[]): Chiffres {
  const enRevision = dansLEtat(lignes, 'revision')
  const montrees = enRevision.length > 1 ? enRevision : dansLEtat(lignes, 'actif').filter(({ cleType }) => cleType === 'sousTraitanceFilter')
  return {
    ton: enRevision.length > 0 ? 'warn' : 'ok', valeur: enRevision.length, legende: euros(somme(enRevision.map(montantDe))),
    graphique: { type: 'barres', valeurs: montrees.map(montantDe), bulle: (i) => bulle(nomDe(montrees[i]), euros(montantDe(montrees[i]))) },
  }
}

/** Date de fin la plus proche parmi les contrats actifs, et les douze mois qui viennent. */
function prochaineFin(lignes: readonly LigneContrat[], aujourdhui: string, isPt: boolean): Chiffres {
  const fins = dansLEtat(lignes, 'actif').flatMap(({ fin, titre }) => (fin ? [{ fin, titre }] : [])).sort((a, b) => a.fin.localeCompare(b.fin))
  const ceMois = dateDeCle(aujourdhui)
  const mois = Array.from({ length: 12 }, (_, i) => new Date(ceMois.getFullYear(), ceMois.getMonth() + i, 1))
  const cases = mois.map((premierJour) => {
    const trouvee = fins.find(({ fin }) => fin.startsWith(cleDate(premierJour).slice(0, 7)))
    const aucune = isPt ? 'nenhum' : 'aucune'
    const nom = nomDuMois(premierJour, isPt)
    return {
      texte: nom[0], couleur: trouvee && 'b',
      bulle: <>{`${nom}${INSECABLE}${premierJour.getFullYear()}${POINT}`}{trouvee ? <b>{trouvee.titre}</b> : aucune}</>,
    }
  })
  const [prochaine] = fins
  const graphique: Chiffres['graphique'] = { type: 'cases', elements: cases }
  if (!prochaine) return { valeur: ABSENT, absent: true, graphique }
  // Au-delà des douze mois montrés, le jour et le mois seuls tromperaient.
  const loin = !mois.some((premierJour) => prochaine.fin.startsWith(cleDate(premierJour).slice(0, 7)))
  return { valeur: (loin ? jourMoisAnnee : jourMois)(dateDeCle(prochaine.fin)), legende: <span>{prochaine.titre}</span>, graphique }
}
