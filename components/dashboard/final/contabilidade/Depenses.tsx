import { useState } from 'react'
import { Landmark, Layers, Plus, ShoppingCart, Trash2, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { tauxNormal } from '@/hooks/dashboard/useComptabilite'
import {
  deLaPeriode, depensesHT, doublonsPossibles, parMois, repartir, tvaDeductible, type DepenseComptable,
} from '@/lib/btp/contabilidade'
import { useLocale } from '@/lib/i18n/context'
import { sumMoney } from '@/lib/money'
import { BarreOutils, Recherche } from '../commun/BarreOutils'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Categorie } from '../commun/Etiquettes'
import { ABSENT, compte, INSECABLE, nomCourt, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs } from '../commun/Indicateurs'
import { estManque } from '../commun/manque'
import { enMots } from '../commun/metiers'
import { NON_ENREGISTRE } from '../commun/stockage'
import { Suppression } from '../commun/Suppression'
import { ouverture, TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { categorieEnMots, choixDesCategories, couleurDeCategorie, teinteDeCategorie } from './categories'
import { DepensesParChantier } from './DepensesParChantier'
import { ListeAbsente } from './Manques'
import { barresDeLAnnee, bulleDe } from './morceaux'
import { montant } from './mots'
import { dansUneAnneeProposee, jourEnMots, periodeCompta, periodeEnMots, type PeriodeChoisie } from './periode'
import type { Contabilidade } from './useContabilidade'

interface DepensesProps {
  donnees: Contabilidade
  periode: PeriodeChoisie
  /** Ouvre la fenêtre d'ajout ; absent en lecture seule. */
  ajouter?: () => void
  /** Absents si ce compte n'ouvre pas les chantiers. */
  ouvrirChantier?: (id: string) => void
  ouvrirChantiers?: () => void
}

/** Onglet « Dépenses » : celles saisies ici et celles des chantiers, puis leur répartition par chantier. */
export function Depenses({ donnees, periode, ajouter, ouvrirChantier, ouvrirChantiers }: Readonly<DepensesProps>) {
  const isPt = useLocale() === 'pt'
  const [recherche, setRecherche] = useState('')
  const [categorie, setCategorie] = useState('')
  const [aSupprimer, setASupprimer] = useState<DepenseComptable>()
  const { depensesLues, depensesDe, navigateur, pays, titreDe } = donnees

  const deLaPeriodeChoisie = depensesDe(periodeCompta(periode))
  const lues = deLaPeriode(depensesLues, periodeCompta(periode))
  const cherche = enMots(recherche).trim()
  const lieuDe = ({ chantier }: DepenseComptable): string[] => {
    if (!chantier) return []
    const { nom, numero } = titreDe(chantier)
    return [nomCourt(nom), numero]
  }
  const lignes = lues.filter((depense) => (!categorie || depense.categorie === categorie)
    && enMots([depense.description, depense.notes, categorieEnMots(depense.categorie, pays, isPt), ...lieuDe(depense)].join(' ')).includes(cherche))

  return (
    <>
      {!estManque(deLaPeriodeChoisie) && deLaPeriodeChoisie.length > 0 && <Indicateurs donnees={donnees} depenses={deLaPeriodeChoisie} periode={periode} isPt={isPt} />}
      <BarreOutils>
        <Recherche
          libelle={isPt ? 'Pesquisar despesa ou obra' : 'Rechercher une dépense ou un chantier'} classe="oc-q" valeur={recherche} onChanger={setRecherche}
          invite={isPt ? 'Pesquisar despesa ou obra…' : 'Rechercher une dépense ou un chantier…'}
        />
        <select className="cb-sel" aria-label={isPt ? 'Filtrar por categoria' : 'Filtrer par catégorie'} value={categorie} onChange={(e) => setCategorie(e.target.value)}>
          <option value="">{isPt ? 'Todas as categorias' : 'Toutes les catégories'}</option>
          {choixDesCategories(pays, isPt).map(({ cle, nom }) => <option key={cle} value={cle}>{nom}</option>)}
        </select>
        {ajouter && <button type="button" className="btn btn-y" onClick={ajouter}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar despesa' : 'Ajouter une dépense'}</button>}
      </BarreOutils>
      <article className="card tcard">
        {estManque(deLaPeriodeChoisie) && <ListeAbsente manque={deLaPeriodeChoisie} relire={donnees.relire} />}
        {(!estManque(deLaPeriodeChoisie) || lues.length > 0) && (
          <Liste
            lignes={lignes} complete={!estManque(deLaPeriodeChoisie)} filtre={[periodeEnMots(periode, isPt), cherche, categorie].join('|')} pays={pays} lieuDe={lieuDe}
            supprimer={ajouter && setASupprimer} ouvrirChantier={ouvrirChantier} isPt={isPt}
          />
        )}
      </article>
      <Remarques lues={lues} toutes={depensesLues} aujourdhui={donnees.aujourdhui} illisible={navigateur.lignes === null} isPt={isPt} />
      <DepensesParChantier donnees={donnees} periode={periode} ouvrirChantier={ouvrirChantier} ouvrirChantiers={ouvrirChantiers} />
      {aSupprimer?.saisie && <SupprimerDepense depense={aSupprimer} supprimer={navigateur.supprimer} fermer={() => setASupprimer(undefined)} isPt={isPt} />}
    </>
  )
}

// ── Indicateurs ──────────────────────────────────────────────────────────────

/** Barres de la plus grosse dépense : au-delà, elles ne se distinguent plus. */
const BARRES = 8

interface IndicateursProps {
  donnees: Contabilidade
  depenses: readonly DepenseComptable[]
  periode: PeriodeChoisie
  isPt: boolean
}

function Indicateurs({ donnees: { depensesDe, pays }, depenses, periode, isPt }: Readonly<IndicateursProps>) {
  const [ht, tva] = [depensesHT(depenses), tvaDeductible(depenses)]
  const deLAnnee = depensesDe({ annee: periode.annee })
  const part = ht > 0 ? (tva / ht) * 100 : 0
  const categories = repartir(depenses, ({ categorie }) => categorie, (depense) => depense.ht)
  const premiere = categorieEnMots(categories[0].nom, pays, isPt)
  const grosses = [...depenses].sort((a, b) => b.ht - a.ht).slice(0, BARRES)
  const nomDe = ({ description }: DepenseComptable) => description || (isPt ? 'Despesa' : 'Dépense')
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={ShoppingCart} libelle={isPt ? 'Despesas sem IVA' : 'Dépenses HT'} valeur={montant(ht)}
        legende={compte(depenses.length, isPt ? 'despesa' : 'dépense', isPt ? 'despesas' : 'dépenses', isPt)}
        graphique={estManque(deLAnnee) ? null : barresDeLAnnee(parMois(deLAnnee, periode.annee, (depense) => depense.ht), periode, isPt)}
      />
      <Indicateur
        icone={Landmark} ton="ok" libelle={isPt ? 'IVA dedutível' : 'TVA déductible'} valeur={montant(tva)}
        legende={`${pourcent(part)} ${isPt ? 'das despesas' : 'des dépenses'}`}
        graphique={{ type: 'graduations', pourcentage: part, maximum: Math.round(tauxNormal(pays) * 100), couleur: 'g', bulle: <><b>{montant(tva)}</b> {isPt ? 'a recuperar' : 'à récupérer'}</> }}
      />
      <Indicateur
        icone={Layers} ton="info" libelle={isPt ? 'Categorias' : 'Catégories'} valeur={categories.length}
        legende={<><span>{isPt ? '1.ª:' : '1re :'}</span> <span>{premiere}</span></>}
        graphique={{ type: 'parts', elements: categories.map(({ nom, montant: valeur }) => ({ couleur: couleurDeCategorie(nom), valeur, bulle: bulleDe(categorieEnMots(nom, pays, isPt), valeur) })) }}
      />
      <Indicateur
        icone={Truck} ton="warn" libelle={isPt ? 'Maior despesa' : 'Plus grosse dépense'} valeur={montant(grosses[0].ht)}
        legende={<span style={couperUnMotLong(nomDe(grosses[0]))}>{nomDe(grosses[0])}</span>}
        graphique={{ type: 'barres', valeurs: grosses.map((depense) => depense.ht), bulle: (rang) => bulleDe(nomDe(grosses[rang]), grosses[rang].ht) }}
      />
    </RangeeIndicateurs>
  )
}

// ── Liste ────────────────────────────────────────────────────────────────────

interface ListeProps {
  lignes: readonly DepenseComptable[]
  /** Faux si des dépenses manquent : pas de total. */
  complete: boolean
  filtre: string
  pays: Contabilidade['pays']
  /** Nom et numéro du chantier d'une dépense. */
  lieuDe: (depense: DepenseComptable) => string[]
  supprimer?: (depense: DepenseComptable) => void
  ouvrirChantier?: (id: string) => void
  isPt: boolean
}

function Liste({ lignes, complete, filtre, pays, lieuDe, supprimer, ouvrirChantier, isPt }: Readonly<ListeProps>) {
  const sansTva = isPt
    ? 'O IVA desta despesa não está registado: a obra guarda o valor sem o IVA dedutível.'
    : "La TVA de cette dépense n'est pas enregistrée : le chantier garde le montant hors TVA récupérable."
  const nonEnregistre = <span title={sansTva}>{ABSENT}</span>
  // Une dépense de chantier n'a pas de montant TVA comprise : l'additionner donnerait un faux total.
  const totalTtc = lignes.every(({ ttc }) => ttc !== null) ? montant(sumMoney(lignes.map(({ ttc }) => ttc ?? 0))) : nonEnregistre
  const colonnes: Colonne<DepenseComptable>[] = [
    { id: 'date', titre: isPt ? 'Data' : 'Date', cellule: ({ jour }) => jourEnMots(jour), etroit: { etape: 2, sous: 'description' }, telephone: ['reference'] },
    {
      id: 'description', titre: isPt ? 'Descrição' : 'Description', telephone: ['titre'],
      cellule: (depense, rangees) => {
        const detail = [...lieuDe(depense), depense.notes].filter(Boolean).join(' · ')
        return <span className="c2" style={couperUnMotLong(`${depense.description} ${detail}`)}><b>{depense.description}</b>{detail && <small>{detail}</small>}{rangees}</span>
      },
    },
    {
      id: 'categorie', titre: isPt ? 'Categoria' : 'Catégorie', etroit: { etape: 1, sous: 'description' }, telephone: ['ligne', 4],
      cellule: ({ categorie }) => <Categorie teinte={teinteDeCategorie(categorie)}>{categorieEnMots(categorie, pays, isPt)}</Categorie>,
    },
    { id: 'ht', titre: isPt ? 's/IVA' : 'HT', classe: 'num', cellule: ({ ht }) => montant(ht), total: montant(depensesHT(lignes)), telephone: ['tiers', 5] },
    {
      id: 'tva', titre: isPt ? 'IVA dedutível' : 'TVA déductible', classe: 'num', telephone: ['tiers', 6],
      cellule: ({ tva }) => (tva === null ? nonEnregistre : montant(tva)), total: montant(tvaDeductible(lignes)),
    },
    { id: 'ttc', titre: isPt ? 'c/IVA' : 'TTC', classe: 'num', telephone: ['tiers', 7], cellule: ({ ttc }) => (ttc === null ? nonEnregistre : montant(ttc)), total: totalTtc },
    {
      id: 'actions', titre: <span className="ax-sr">{isPt ? 'Ações' : 'Actions'}</span>, classeCellule: 'r', telephone: ['actions'],
      cellule: (depense) => depense.saisie && supprimer && (
        <button type="button" className="oc-x" aria-label={`${isPt ? 'Eliminar despesa' : 'Supprimer la dépense'} ${depense.description}`} onClick={() => supprimer(depense)}>
          <Trash2 className="i" aria-hidden="true" />
        </button>
      ),
    },
  ]
  return (
    <TableauAdaptatif
      className="tbl" libelle={isPt ? 'Despesas' : 'Dépenses'} colonnes={colonnes} lignes={lignes} cleDe={({ cle }) => cle} filtre={filtre}
      attributsLigne={({ chantier }) => (chantier && ouvrirChantier ? ouverture(() => ouvrirChantier(chantier)) : {})}
      libelleTotal={complete && lignes.length > 0 && 'Total'} vide={isPt ? 'Sem despesas neste período' : 'Aucune dépense sur cette période'}
    />
  )
}

// ── À vérifier ───────────────────────────────────────────────────────────────

interface RemarquesProps {
  lues: readonly DepenseComptable[]
  toutes: readonly DepenseComptable[]
  aujourdhui: Date
  /** La copie de ce navigateur ne se lit pas. */
  illisible: boolean
  isPt: boolean
}

/** Doublons possibles, dépenses sans date ou d'une année impossible, copie illisible : rien n'est retiré ni corrigé tout seul. */
function Remarques({ lues, toutes, aujourdhui, illisible, isPt }: Readonly<RemarquesProps>) {
  const doublons = doublonsPossibles(lues)
  const sansPeriode = toutes.filter(({ jour }) => !dansUneAnneeProposee(jour, aujourdhui)).length
  const noms = doublons.map((depense) => `${depense.description} (${jourEnMots(depense.jour)}${POINT}${montant(depense.ttc ?? 0)})`).join(', ')
  return (
    <>
      {doublons.length > 0 && (
        <p className="cap" style={COUPER}>
          {isPt
            ? `A verificar: mesmo dia e mesmo montante que uma despesa de obra. Se for a mesma, elimine-a aqui: ${noms}.`
            : `À vérifier${INSECABLE}: même jour et même montant qu'une dépense de chantier. Si c'est la même, supprimez-la ici${INSECABLE}: ${noms}.`}
        </p>
      )}
      {sansPeriode > 0 && (
        <p className="cap">
          {isPt
            ? `Data em falta ou ano impossível, fora de todos os períodos: ${compte(sansPeriode, 'despesa', 'despesas', isPt)}.`
            : `Date absente ou année impossible, hors de toute période${INSECABLE}: ${compte(sansPeriode, 'dépense', 'dépenses', isPt)}.`}
        </p>
      )}
      {illisible && (
        <p className="cap" role="alert">
          {isPt
            ? 'As despesas guardadas neste navegador não se conseguem ler. Ficam como estão: nada é escrito por cima.'
            : "Les dépenses gardées par ce navigateur ne se lisent pas. Elles restent telles quelles : rien n'est écrit par-dessus."}
        </p>
      )}
    </>
  )
}

interface SupprimerDepenseProps {
  depense: DepenseComptable
  supprimer: Contabilidade['navigateur']['supprimer']
  fermer: () => void
  isPt: boolean
}

function SupprimerDepense({ depense, supprimer, fermer, isPt }: Readonly<SupprimerDepenseProps>) {
  const enlever = () => {
    const enlevee = depense.saisie !== undefined && supprimer(depense.saisie)
    if (enlevee) toast.success(isPt ? 'Despesa eliminada' : 'Dépense supprimée')
    else toast.error(NON_ENREGISTRE[isPt ? 'pt' : 'fr'])
    return Promise.resolve(enlevee)
  }
  const total = montant(depense.ttc ?? depense.ht)
  return (
    <Suppression
      ecran={isPt ? 'Contabilidade' : 'Comptabilité'} titre={isPt ? 'Eliminar despesa' : 'Supprimer la dépense'} action={isPt ? 'Eliminar' : 'Supprimer'}
      avecAnnuler supprimer={enlever} fermer={fermer}
    >
      {isPt ? `Eliminar a despesa «${depense.description}» de ${total}?` : `Supprimer la dépense « ${depense.description} » de ${total} ?`}
    </Suppression>
  )
}
