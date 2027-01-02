'use client'

import type { ReactNode } from 'react'
import { FileText, HandCoins, Image as IconeImage, Pencil, Trash2, Undo2 } from 'lucide-react'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { aRembourser, contasParJour, nomDuJour, type ContaEcran, type FichierContaEcran } from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { BoutonEcrit, uneFois } from '../commun/BoutonsDeLigne'
import { CelluleChantier } from '../commun/CelluleChantier'
import { couperUnMotLong } from '../commun/classes'
import { BoutonAction, Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, compte, euros, jourMois, POINT } from '../commun/formats'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { useTelephone } from '../commun/useTelephone'
import { EtatDeLaConta, jourDeLaConta } from './etats'
import { depensesEnMots, estPdf, motsDesContas, nomDeLaCategorie, nomDeLaConta, TUILES } from './textes'

export interface GestesDeConta {
  /** Envois sans réponse, par identifiant de dépense ou de justificatif. */
  enCours: ReadonlySet<string>
  modifier: (conta: ContaEcran) => void
  supprimer: (conta: ContaEcran) => void
  rembourser: (conta: ContaEcran, rembourse: boolean) => void
  voir: (conta: ContaEcran, fichier: FichierContaEcran) => void
}

interface ListeProps {
  /** Lignes montrées, la plus récente d'abord. */
  lignes: readonly ContaEcran[]
  /** Toutes les dépenses du mois : le total d'un jour ne dépend pas des filtres. Vide pour un mois coupé : le total serait faux. */
  contas: readonly ContaEcran[]
  gestion: boolean
  pays: Country
  /** Ce qui choisit les lignes : mois, recherche et filtres. */
  filtre: string
  vide: string
  gestes: GestesDeConta
}

/** Tableau des dépenses du mois : une fiche par ligne au téléphone. */
export function ListeDesContas({ lignes, contas, filtre, vide, ...suite }: Readonly<ListeProps>) {
  const isPt = useLocale() === 'pt'
  const telephone = useTelephone()
  const jours = new Map(contasParJour(contas).map((jour) => [jour.date, jour]))
  const totalDuJour = (date: string): string => {
    const jour = jours.get(date)
    if (!jour || !dateValide(date)) return ''
    return [nomDuJour(date, isPt), depensesEnMots(jour.contas.length, isPt), euros(jour.total)].join(POINT)
  }
  return (
    <TableauAdaptatif
      libelle={motsDesContas(isPt, suite.pays).titre} className="tbl" colonnes={colonnesDe({ ...suite, totalDuJour, isPt, telephone })} lignes={lignes}
      cleDe={({ id }) => id} filtre={filtre} vide={vide}
    />
  )
}

type Contexte = Pick<ListeProps, 'gestion' | 'pays' | 'gestes'> & { totalDuJour: (date: string) => string; isPt: boolean; telephone: boolean }

function colonnesDe(contexte: Contexte): readonly Colonne<ContaEcran>[] {
  const { gestion, pays, gestes, totalDuJour, isPt, telephone } = contexte
  const T = motsDesContas(isPt, pays)
  const employe: Colonne<ContaEcran> = {
    id: 'employe', titre: T.employe, etroit: { etape: 2, sous: 'depense' }, telephone: ['moitie', 5],
    cellule: ({ nomEmploye }) => (nomEmploye ? <span className="who"><Avatar nom={nomEmploye} /><span style={couperUnMotLong(nomEmploye)}>{nomEmploye}</span></span> : ABSENT),
  }
  return [
    { id: 'date', titre: isPt ? 'Data' : 'Date', telephone: ['reference'], cellule: ({ date }) => <JourDeLaDepense date={date} total={totalDuJour(date)} /> },
    { id: 'depense', titre: isPt ? 'Despesa' : 'Dépense', telephone: ['titre'], cellule: (conta, rangees) => <Depense conta={conta} rangees={rangees} isPt={isPt} /> },
    {
      id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', etroit: { etape: 1, sous: 'depense' }, telephone: ['ligne', 6],
      // Au téléphone, une dépense sans chantier n'a pas de ligne vide.
      classeCellule: ({ chantierTitre }) => (chantierTitre ? undefined : 'tc-x'),
      cellule: ({ chantierTitre }) => (chantierTitre ? <CelluleChantier nom={chantierTitre} precisions={[]} /> : ABSENT),
    },
    ...(gestion ? [employe] : []),
    { id: 'montant', titre: isPt ? 'Valor' : 'Montant', classe: 'num', telephone: ['moitie', 4], cellule: ({ valeur }) => euros(valeur) },
    {
      id: 'etat', titre: isPt ? 'Estado' : 'État', telephone: ['statut'],
      cellule: (conta, rangees) => (
        <span className="c2" style={{ maxWidth: 'none' }}>
          <EtatDeLaConta conta={conta} isPt={isPt} />
          {conta.rembourseLe && <small>{isPt ? 'a' : 'le'} {jourDeLaConta(conta.rembourseLe)}</small>}
          {!conta.nifEmpresa && <small>{T.sansNif}</small>}
          {!gestion && !conta.propre && <small>{isPt ? 'Registada pelo escritório' : 'Enregistrée par le bureau'}</small>}
          {rangees}
        </span>
      ),
    },
    {
      id: 'justificatifs', titre: isPt ? 'Comprovativos' : 'Justificatifs', etroit: { etape: 3, sous: 'etat' }, telephone: [gestion ? 'ligne' : 'moitie', gestion ? 7 : 5],
      cellule: (conta) => <Justificatifs conta={conta} gestes={gestes} pays={pays} isPt={isPt} />,
    },
    { id: 'actions', titre: isPt ? 'Ações' : 'Actions', classe: 'r', telephone: ['actions'], cellule: (conta) => <Actions conta={conta} gestion={gestion} gestes={gestes} pays={pays} isPt={isPt} telephone={telephone} /> },
  ]
}

/** « 03/12 » ; au survol et à la voix, ce que ce jour-là a coûté. */
function JourDeLaDepense({ date, total }: Readonly<{ date: string; total: string }>) {
  if (!dateValide(date)) return ABSENT
  const jour = <b className="ref">{jourMois(dateDeCle(date))}</b>
  return total ? <span title={total}>{jour}<span className="ax-sr">{POINT}{total}</span></span> : jour
}

function Depense({ conta, rangees, isPt }: Readonly<{ conta: ContaEcran; rangees: ReactNode; isPt: boolean }>) {
  const { categorie, fournisseur, description } = conta
  const precisions = [fournisseur, description].filter(Boolean).join(' · ')
  return (
    <span className="c-ic">
      <Tuile {...TUILES[categorie]} />
      <span className="c2"><b>{nomDeLaCategorie(categorie, isPt)}</b>{precisions && <small style={couperUnMotLong(precisions)}>{precisions}</small>}{rangees}</span>
    </span>
  )
}

interface CelluleProps {
  conta: ContaEcran
  gestes: GestesDeConta
  pays: Country
  isPt: boolean
}

function Justificatifs({ conta, gestes: { enCours, voir }, pays, isPt }: Readonly<CelluleProps>) {
  const T = motsDesContas(isPt, pays)
  if (conta.fichiers.length === 0) return <Statut ton="bad">{T.sansJustificatif}</Statut>
  return (
    <span className="oc-acts" style={{ justifyContent: 'flex-start', marginLeft: 0 }}>
      {/* Le nombre en toutes lettres : le tableau tient une valeur sans texte pour vide, et la cache une fois rangée. */}
      <span className="ax-sr">{compte(conta.fichiers.length, isPt ? 'comprovativo' : 'justificatif', isPt ? 'comprovativos' : 'justificatifs', isPt)}</span>
      {conta.fichiers.map((fichier) => (
        <BoutonAction key={fichier.id} icone={estPdf(fichier.type) ? FileText : IconeImage} libelle={T.voir} objet={fichier.nom} aria-disabled={enCours.has(fichier.id)} {...uneFois(() => voir(conta, fichier))} />
      ))}
    </span>
  )
}

/** Mêmes conditions que l'écran actuel ; le serveur les refait. */
function Actions({ conta, gestion, gestes, pays, isPt, telephone }: Readonly<CelluleProps & { gestion: boolean; telephone: boolean }>) {
  const T = motsDesContas(isPt, pays)
  const objet = nomDeLaConta(conta, isPt)
  const bouton = { objet, 'aria-disabled': gestes.enCours.has(conta.id) }
  const due = aRembourser(conta)
  return (
    // Sur une seule rangée : le tableau range plutôt une colonne qu'il n'empile les boutons. Au téléphone, la feuille les met à la ligne.
    <div className="oc-acts" style={telephone ? undefined : { flexWrap: 'nowrap' }}>
      {/* Le même bouton avant, pendant et après l'envoi, jamais éteint : il garde le focus quand la réponse arrive. */}
      {gestion && (due || conta.rembourseLe) && (
        <BoutonEcrit icone={due ? HandCoins : Undo2} libelle={due ? T.marquerRembourse : T.annulerRemboursement} objet={objet} {...uneFois(() => gestes.rembourser(conta, due))} />
      )}
      {conta.modifiable && <BoutonAction icone={Pencil} libelle={T.modifier} {...bouton} {...uneFois(() => gestes.modifier(conta))} />}
      {conta.retirable && <BoutonAction icone={Trash2} danger libelle={T.supprimer} {...bouton} {...uneFois(() => gestes.supprimer(conta))} />}
    </div>
  )
}
