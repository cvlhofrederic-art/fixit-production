'use client'

import type { ChangeEvent } from 'react'
import { cleDocumentBtp } from '@/components/dashboard/documents/OutilsListeDocuments'
import type { Facture, FactureSuivie } from '@/lib/btp/factures'
import { jourDe } from '@/lib/btp/painel'
import { dateDeCle } from '@/lib/agenda/dates'
import { aNumeroDefinitif, numeroDe, parentDe } from '@/lib/documents/liste-effective'
import { totalTtcListe } from '@/lib/documents/liste-factures'
import type { IndiceRecherche } from '@/lib/documents/recherche-documents'
import { useTranslation } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { Categorie, Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, accorder, euros, jourMois, jourMoisAnnee } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { ActionsDeFacture, type GestesDeFacture } from './ActionsDeFacture'
import { ETATS, GENRES, nomDe, numeroDOrdre, objetDe, rangDeLAcompte } from './libelles'

/** Montant de la colonne, taxes comprises : celui de l'écran actuel, que la recherche sait trouver. */
export const montantTtc = (doc: Facture): number => totalTtcListe(doc, 'pro_societe')

/** Cases à cocher : la sélection survit à la recherche et aux filtres. */
export interface SelectionDeFactures {
  etatEntete: 'aucun' | 'partiel' | 'tous'
  estSelectionne: (doc: Facture) => boolean
  /** `plage` : depuis la dernière case cochée (Maj + clic). */
  basculer: (doc: Facture, plage: boolean) => void
  basculerTout: () => void
}

interface ListeProps {
  factures: readonly FactureSuivie[]
  /** Ce qui choisit les lignes : recherche et filtres. */
  filtre: string
  /** Où la recherche a trouvé la facture, quand la ligne ne le montre pas. */
  indiceDe: (doc: Facture) => IndiceRecherche | null
  selection: SelectionDeFactures
  gestes: GestesDeFacture
  lectureSeule: boolean
  avoirDe: (numero: string) => { docNumber: string } | undefined
  ouvrir: (facture: FactureSuivie) => void
  vide: string
}

/** Tableau des factures : une fiche par ligne au téléphone. */
export function ListeDesFactures({ factures, filtre, ouvrir, vide, ...suite }: Readonly<ListeProps>) {
  const { locale, t } = useTranslation()
  const isPt = locale === 'pt'
  return (
    <article className="card tcard">
      <TableauAdaptatif
        libelle={isPt ? 'Faturas' : 'Factures'} className="tbl oc-tbl ft-tbl" colonnes={colonnesDe({ ...suite, isPt, t })} lignes={factures}
        cleDe={({ doc }) => cleDocumentBtp(doc)} filtre={filtre} onOuvrir={ouvrir} vide={vide}
        attributsLigne={({ doc }) => ({ className: suite.selection.estSelectionne(doc) ? 'ft-row sel' : 'ft-row' })}
      />
    </article>
  )
}

type Contexte = Pick<ListeProps, 'indiceDe' | 'selection' | 'gestes' | 'lectureSeule' | 'avoirDe'> & { isPt: boolean; t: (cle: string) => string }

function colonnesDe({ indiceDe, selection, gestes, lectureSeule, avoirDe, isPt, t }: Contexte): readonly Colonne<FactureSuivie>[] {
  return [
    {
      id: 'choix', classe: 'ck', telephone: ['case'],
      titre: <ToutSelectionner etat={selection.etatEntete} basculer={selection.basculerTout} isPt={isPt} />,
      cellule: (facture) => (
        <input
          type="checkbox" aria-label={`${isPt ? 'Selecionar' : 'Sélectionner'} ${objetDe(facture)}`} checked={selection.estSelectionne(facture.doc)}
          onChange={(e: ChangeEvent<HTMLInputElement>) => selection.basculer(facture.doc, (e.nativeEvent as MouseEvent).shiftKey === true)}
        />
      ),
    },
    {
      id: 'numero', titre: isPt ? 'N.º' : 'N°', telephone: ['reference'],
      cellule: ({ doc, etat }, rangees) => {
        const jour = jourDe(doc.docDate)
        const indice = indiceDe(doc)
        const champ = indice && t(`proDash.documentsListe.champs.${indice.champ}`).toLowerCase()
        const trouve = champ && `${isPt ? 'encontrado em' : 'trouvé dans'} ${champ}`
        return (
          <span className="c2">
            {aNumeroDefinitif(doc) ? <b className="ref">{doc.docNumber}</b> : <i className="cap">{etat === 'brouillon' ? nomDe(ETATS.brouillon, isPt) : ABSENT}</i>}
            <small title={indice?.texte}>{[jour && jourMoisAnnee(dateDeCle(jour)), trouve].filter(Boolean).join(' · ')}</small>
            {rangees}
          </span>
        )
      },
    },
    {
      id: 'client', titre: isPt ? 'Cliente' : 'Client', telephone: ['titre'],
      cellule: ({ client, travaux }) => {
        const { icone, teinte } = metierDe(travaux)
        return (
          <span className="c-ic">
            <Tuile icone={icone} teinte={teinte} />
            <span className="c2"><b style={couperUnMotLong(client)}>{client || ABSENT}</b><small style={couperUnMotLong(travaux)}>{travaux}</small></span>
          </span>
        )
      },
    },
    {
      id: 'type', titre: isPt ? 'Tipo' : 'Type', telephone: ['moitie', 4], etroit: { etape: 1, sous: 'numero' },
      cellule: (facture) => <TypeDeFacture facture={facture} isPt={isPt} />,
    },
    { id: 'montant', titre: isPt ? 'Montante c/ IVA' : 'Montant TTC', classe: 'num', telephone: ['moitie', 5], cellule: ({ doc }) => euros(montantTtc(doc)) },
    { id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'], cellule: (facture) => <EtatDeFacture facture={facture} isPt={isPt} /> },
    {
      id: 'actions', titre: isPt ? 'Ações' : 'Actions', classe: 'r', telephone: ['actions'], etroit: { etape: 2, forme: 'deuxRangs' },
      cellule: (facture) => {
        const numero = numeroDe(facture.doc)
        const avoir = numero === '' ? undefined : avoirDe(numero)
        return (
          <ActionsDeFacture
            facture={facture} gestes={gestes} lectureSeule={lectureSeule} isPt={isPt} acomptePossible={accepteUnAcompte(facture)}
            avoirExistant={avoir ? numeroDefinitifOuVide(avoir) : null}
          />
        )
      },
    },
  ]
}

/** Un trait quand une partie seulement des lignes est cochée : cet état ne s'écrit pas en HTML. */
function ToutSelectionner({ etat, basculer, isPt }: Readonly<{ etat: SelectionDeFactures['etatEntete']; basculer: () => void; isPt: boolean }>) {
  const tracer = (champ: HTMLInputElement | null) => { if (champ) champ.indeterminate = etat === 'partiel' }
  return <input type="checkbox" ref={tracer} aria-label={isPt ? 'Selecionar todas' : 'Tout sélectionner'} checked={etat === 'tous'} onChange={basculer} />
}

const numeroDefinitifOuVide = (doc: { docNumber: string }): string => (aNumeroDefinitif(doc) ? doc.docNumber : '')

/** Un acompte se prend sur une facture émise, pas encore payée ; ni sur un autre acompte, ni sur une situation. */
const accepteUnAcompte = ({ doc, genre, etat }: FactureSuivie): boolean =>
  (genre === 'facture' || genre === 'solde') && (etat === 'emise' || etat === 'enRetard') && aNumeroDefinitif(doc) && montantTtc(doc) > 0

function TypeDeFacture({ facture: { doc, genre }, isPt }: Readonly<{ facture: FactureSuivie; isPt: boolean }>) {
  const { teinte, ...mots } = GENRES[genre]
  const nom = nomDe(mots, isPt)
  const numero = genre === 'situation' && doc.situationNumber ? ` ${numeroDOrdre(doc.situationNumber, isPt)}` : ''
  return (
    <span className="c2">
      <Categorie teinte={teinte} titre={nom}>{nom}{numero}</Categorie>
      <small>{precisionDuType(doc, genre, isPt)}</small>
    </span>
  )
}

function precisionDuType(doc: Facture, genre: FactureSuivie['genre'], isPt: boolean): string {
  if (genre === 'acompte') return rangDeLAcompte(doc, isPt)
  const facture = genre === 'avoir' ? parentDe(doc) : ''
  const reference = isPt ? 'ref.' : 'réf.'
  return facture && `${reference} ${facture}`
}

function EtatDeFacture({ facture, isPt }: Readonly<{ facture: FactureSuivie; isPt: boolean }>) {
  const { etat, payeeLe, emiseLe, acomptes: { total, payes }, factureDeLAcompte } = facture
  const attendue = etat === 'emise' || etat === 'enRetard'
  const acomptesPayes = accorder(total, isPt ? 'adiantamento pago' : 'acompte payé', isPt ? 'adiantamentos pagos' : 'acomptes payés', isPt)
  return (
    <span className="c2">
      <Statut ton={ETATS[etat].ton}>{nomDe(ETATS[etat], isPt)}</Statut>
      {etat === 'payee' && payeeLe && <small>{jourMoisAnnee(payeeLe)}</small>}
      {attendue && emiseLe && <small>{isPt ? 'Emitida a' : 'Émise le'} {jourMois(emiseLe)}</small>}
      {total > 0 && <small>{payes}/{total} {acomptesPayes}</small>}
      {factureDeLAcompte && <small>de {factureDeLAcompte}</small>}
    </span>
  )
}
