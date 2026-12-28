'use client'

import { dateDeCle } from '@/lib/agenda/dates'
import type { DevisSuivi } from '@/lib/btp/devis'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import type { IndiceRecherche } from '@/lib/documents/recherche-documents'
import { useTranslation } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { cleDuDocument } from '../commun/cleDuDocument'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, euros, jourMoisAnnee } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { colonneDeChoix, phraseDeLIndice, type Selection } from '../commun/OutilsDeListe'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { ActionsDeDevis, type DroitsSurLesDevis, type GestesDeDevis } from './ActionsDeDevis'
import { ETATS, nomDe, nomDuDevis } from './libelles'
import { lireMotif } from './motifs'
import type { Motifs } from './useMotifsDeRefus'

interface ListeProps {
  devis: readonly DevisSuivi[]
  /** Ce qui choisit les lignes : recherche et filtre. */
  filtre: string
  /** Où la recherche a trouvé le devis, quand la ligne ne le montre pas. */
  indiceDe: (doc: DevisDocument) => IndiceRecherche | null
  selection: Selection<DevisDocument>
  gestes: GestesDeDevis
  droits: DroitsSurLesDevis
  motifs: Motifs
  /** « CH-001 », par chantier ; vide si ce compte n'a pas la liste entière : un rang y serait faux. */
  chantiers: ReadonlyMap<string, string>
}

/** Tableau des devis : une fiche par ligne au téléphone. */
export function ListeDesDevis({ devis, filtre, ...suite }: Readonly<ListeProps>) {
  const { locale, t } = useTranslation()
  const isPt = locale === 'pt'
  return (
    <article className="card tcard">
      <TableauAdaptatif
        libelle={isPt ? 'Orçamentos' : 'Devis'} className="tbl oc-tbl oc-l" colonnes={colonnesDe({ ...suite, isPt, t })} lignes={devis}
        cleDe={({ doc }) => cleDuDocument(doc)} filtre={filtre} vide={isPt ? 'Nenhum orçamento encontrado' : 'Aucun devis trouvé'}
        attributsLigne={({ doc }) => ({ className: suite.selection.estSelectionne(doc) ? 'sel' : undefined })}
      />
    </article>
  )
}

type Contexte = Omit<ListeProps, 'devis' | 'filtre'> & { isPt: boolean; t: (cle: string) => string }

function colonnesDe({ indiceDe, selection, gestes, droits, motifs, chantiers, isPt, t }: Contexte): readonly Colonne<DevisSuivi>[] {
  return [
    colonneDeChoix(selection, nomDuDevis, isPt),
    {
      id: 'numero', titre: isPt ? 'N.º' : 'N°', telephone: ['reference'],
      cellule: ({ doc, etat, jour }) => (
        <span className="c2">
          {aNumeroDefinitif(doc) ? <b className="ref">{doc.docNumber}</b> : <i className="cap">{etat === 'brouillon' ? nomDe(PROVISOIRE, isPt) : ABSENT}</i>}
          <small>{jour && jourMoisAnnee(dateDeCle(jour))}</small>
        </span>
      ),
    },
    {
      id: 'client', titre: isPt ? 'Cliente' : 'Client', telephone: ['moitie', 4], etroit: { etape: 1, sous: 'objet' },
      cellule: ({ client }) => <span style={couperUnMotLong(client)}>{client || ABSENT}</span>,
    },
    {
      id: 'objet', titre: isPt ? 'Objeto' : 'Objet', telephone: ['titre'],
      cellule: ({ doc, objet }, rangees) => {
        const { icone, teinte } = metierDe(objet)
        const indice = indiceDe(doc)
        const chantier = chantiers.get(String(doc.chantierId ?? ''))
        return (
          <span className="c-ic">
            <Tuile icone={icone} teinte={teinte} />
            <span className="c2">
              <b style={couperUnMotLong(objet)}>{objet || nomDe(SANS_TITRE, isPt)}</b>
              {chantier && <small>{chantier}</small>}
              {indice && <small title={indice.texte}>{phraseDeLIndice(indice, t, isPt)}</small>}
              {rangees}
            </span>
          </span>
        )
      },
    },
    { id: 'montant', titre: isPt ? 'Valor s/ IVA' : 'Montant HT', classe: 'num', telephone: ['moitie', 5], cellule: ({ montant }) => euros(montant) },
    { id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'], cellule: (devis) => <EtatDuDevis devis={devis} motifs={motifs} isPt={isPt} /> },
    {
      id: 'actions', titre: isPt ? 'Ações' : 'Actions', classe: 'r', telephone: ['actions'], etroit: { etape: 2, forme: 'deuxRangs' },
      cellule: (devis) => <ActionsDeDevis devis={devis} gestes={gestes} droits={droits} isPt={isPt} />,
    },
  ]
}

const PROVISOIRE = { fr: 'Provisoire', pt: 'Provisório' } as const
const SANS_TITRE = { fr: 'Sans titre', pt: 'Sem título' } as const

/** Un motif écrit à la main peut faire 500 lettres : quatre lignes ici, le reste au survol. */
const QUATRE_LIGNES = { display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere', maxWidth: 190 } as const

function EtatDuDevis({ devis: { doc, etat }, motifs, isPt }: Readonly<{ devis: DevisSuivi; motifs: Motifs; isPt: boolean }>) {
  const enregistre = etat === 'refuse' ? motifs.get(doc.docNumber ?? '') : undefined
  const motif = enregistre && lireMotif(enregistre, isPt).texte
  return (
    <span className="c2">
      <Statut ton={ETATS[etat].ton}>{nomDe(ETATS[etat], isPt)}</Statut>
      {motif && <small title={motif} style={QUATRE_LIGNES}>{motif}</small>}
    </span>
  )
}
