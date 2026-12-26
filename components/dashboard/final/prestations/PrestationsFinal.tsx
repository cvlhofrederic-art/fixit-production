'use client'

import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Lightbulb, ListChecks, Package, Percent, Receipt, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { usePrestationsBtp, type PrestationsBtp } from '@/hooks/dashboard/usePrestationsBtp'
import { somme, type FacturePainel } from '@/lib/btp/painel'
import { margeDuMateriau, texteBandeauExemple, type ContenuSaisie, type PrestationItem, type TypePrestation } from '@/lib/btp/prestations'
import { montantsSignesParFamille } from '@/lib/btp/statistiques'
import { useLocale } from '@/lib/i18n/context'
import { CarteAnneau } from '../commun/CarteAnneau'
import { CarteBarres } from '../commun/CarteBarres'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { ABSENT, accorder, compte, ecartSigne, euros, INSECABLE, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { donneeOuManque, estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { FAMILLES, metierDe } from '../commun/metiers'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import FenetrePrestation from './FenetrePrestation'
import { atteintLeRepere, empreinte, habillageDuLot, margeEcrite, nomDuLot, prixEcrit, REPERE, VUES } from './lignes'
import ListeDesPrestations from './ListeDesPrestations'
import Suppression from './Suppression'

const AUCUN: readonly FacturePainel[] = []

/** Écran Prestations du design final : ce que la société vend à ses clients, et ses prix internes. */
export default function PrestationsFinal({ artisan, droits, rubrique, aller, documents, lectureDocuments, relireDocuments }: Readonly<EntreeEcran & EntreeFacturation>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const prestations = usePrestationsBtp({ artisan, isPt, avecLotsRemplis: true, relireAvantEcriture: true })
  const patienceEpuisee = usePatienceEpuisee()
  const { lues } = useFacturation({ artisan, documents, lectureDocuments, relireDocuments }, patienceEpuisee)
  const { ajouter, modifier, fermer, oublier } = useSaisiesGardees(prestations)
  const [aSupprimer, setASupprimer] = useState<PrestationItem | null>(null)
  const [retrait, setRetrait] = useState(false)
  const { etat, relire, vue, saisie, exemple } = prestations

  const montrer = () => {
    const { element, champs: { type, lot } } = saisie
    oublier(element)
    prestations.changerVue(type)
    if (type === 'prest') prestations.changerLot(lot)
    if (!element) prestations.rechercher('')
    const enregistree = isPt ? 'Alterações guardadas' : 'Modifications enregistrées'
    toast.success(element ? enregistree : VUES[type].creee[langue])
  }
  const supprimer = (element: PrestationItem) => {
    const resultat = prestations.supprimer(element.id)
    if (resultat.ok) {
      oublier(element)
      toast.success(isPt ? `Item eliminado do catálogo: ${element.name}` : `Élément supprimé du catalogue${INSECABLE}: ${element.name}`)
    }
    return resultat
  }

  const modifiable = droits.modifie('motifs')
  const catalogue = donneeOuManque(true, etat === 'charge', prestations)
  const devis = donneeOuManque(droits.ouvre('devis'), lues, documents as FacturePainel[])
  // Les devis ne retiennent pas l'écran : ils n'en remplissent qu'une carte, qui arrive quand ils sont lus.
  const pret = patienceEpuisee || etat !== 'chargement'
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={VUES.prest[langue]}
        sousTitre={isPt ? 'Catálogo de serviços e materiais: é o que os seus clientes veem' : <>Catalogue de prestations et matériaux&nbsp;: c&apos;est ce que voient vos clients</>}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
      />
      {pret ? (
        <>
          <Indicateurs catalogue={catalogue} isPt={isPt} />
          {modifiable && exemple.nombre > 0 && (
            <div className="interno">
              <Lightbulb className="i" aria-hidden="true" />
              <span>{exemple.texte} <button type="button" className="link" onClick={() => setRetrait(true)}>{isPt ? 'Remover o exemplo' : "Retirer l'exemple"}</button></span>
            </div>
          )}
          {estManque(catalogue)
            ? <CatalogueNonLu enLecture={etat === 'chargement'} relire={relire} isPt={isPt} />
            : <ListeDesPrestations catalogue={catalogue} gestes={modifiable ? { ajouter, modifier, supprimer: setASupprimer } : undefined} />}
          {!estManque(catalogue) && vue !== 'frais' && <Graphiques catalogue={catalogue} devis={estManque(devis) ? AUCUN : devis} isPt={isPt} />}
        </>
      ) : <EnLecture />}
      {saisie.ouverte && <FenetrePrestation {...prestations} enregistree={montrer} fermer={fermer} />}
      {aSupprimer && (
        <Suppression
          titre={VUES[aSupprimer.type].supprimer[langue]} action={isPt ? 'Eliminar' : 'Supprimer'}
          supprimer={() => supprimer(aSupprimer)} fermer={() => setASupprimer(null)}
        >
          {VUES[aSupprimer.type].article[langue]} <b>{aSupprimer.name}</b> {VUES[aSupprimer.type].supprimee[langue]}{' '}
          {isPt ? 'Esta ação não pode ser anulada.' : 'Cette action est irréversible.'}
        </Suppression>
      )}
      {retrait && (
        <Suppression
          titre={isPt ? 'Remover o exemplo' : "Retirer l'exemple"} action={isPt ? 'Remover' : 'Retirer'}
          // Une fois l'exemple retiré du catalogue, la fiche publique suit sans être attendue.
          supprimer={() => exemple.retirer(() => setRetrait(false))} fermer={() => setRetrait(false)}
        >
          {texteBandeauExemple({ nombre: exemple.nombre, duModule: true, confirmation: true }, isPt)}
        </Suppression>
      )}
    </EcranFinal>
  )
}

/** Une fenêtre fermée sans enregistrer retrouve sa saisie à la réouverture, tant que l'écran est ouvert. */
function useSaisiesGardees({ saisie, vue, lotActif, ouvrirAjout, ouvrirModification }: PrestationsBtp) {
  const gardees = useRef(new Map<string, ContenuSaisie>())
  const cleDe = (element: PrestationItem | null): string => (element ? [element.type, element.id, element.name] : ['ajout', vue, lotActif]).join('|')
  const reprendre = (element: PrestationItem | null) => {
    const gardee = gardees.current.get(cleDe(element))
    if (gardee) saisie.remplir(gardee)
  }
  const oublier = (element: PrestationItem | null) => { gardees.current.delete(cleDe(element)) }
  return {
    ajouter: () => { ouvrirAjout(); reprendre(null) },
    modifier: (element: PrestationItem) => { ouvrirModification(element); reprendre(element) },
    fermer: () => {
      const { element, champs, fourchetteVente, fourchetteAchat, etapes } = saisie
      if (empreinte(saisie) === empreinte(saisie.origine)) oublier(element)
      else gardees.current.set(cleDe(element), { champs, fourchetteVente, fourchetteAchat, etapes })
      saisie.fermer()
    },
    oublier,
  }
}

/** À la place de la liste : rien ne s'enregistre tant que le catalogue n'est pas lu, il pourrait en remplacer un autre. */
function CatalogueNonLu({ enLecture, relire, isPt }: Readonly<{ enLecture: boolean; relire: () => void; isPt: boolean }>) {
  if (enLecture) return <EnLecture />
  return (
    <div className="card list">
      <EtatVide
        titre={isPt ? 'Não foi possível ler o catálogo.' : "Le catalogue n'a pas pu être lu."}
        phrase={isPt ? 'Nada foi perdido nem alterado. Verifique a ligação e tente novamente.' : "Rien n'est perdu ni modifié. Vérifiez la connexion, puis réessayez."}
      >
        <button type="button" className="btn btn-y" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
      </EtatVide>
    </div>
  )
}

const duType = (items: readonly PrestationItem[], cherche: TypePrestation) => items.filter(({ type }) => type === cherche)
/** Nombre de prestations de chaque lot proposé. */
const parLot = ({ items, lots }: PrestationsBtp) =>
  lots.map((lot) => ({ lot, nombre: duType(items, 'prest').filter((item) => item.lot === lot.key).length }))

// ── Indicateurs ──────────────────────────────────────────────────────────────

function Indicateurs({ catalogue, isPt }: Readonly<{ catalogue: PrestationsBtp | Manque; isPt: boolean }>) {
  const chiffres = (calculer: (catalogue: PrestationsBtp, isPt: boolean) => Chiffres): Chiffres =>
    (estManque(catalogue) ? indicateurAbsent(catalogue, isPt) : calculer(catalogue, isPt))
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={ListChecks} libelle={isPt ? 'Serviços' : 'Prestations'} {...chiffres(nombreDePrestations)} />
      <Indicateur icone={Package} libelle={isPt ? 'Materiais' : 'Matériaux'} {...chiffres(nombreDeMateriaux)} />
      <Indicateur icone={Percent} libelle={isPt ? 'Margem média dos materiais' : 'Marge moyenne des matériaux'} {...chiffres(margeMoyenne)} />
      <Indicateur icone={Receipt} libelle={isPt ? 'Despesas diversas' : 'Dépenses diverses'} {...chiffres(nombreDeDepenses)} />
    </RangeeIndicateurs>
  )
}

/** Infobulle : « Couverture · 5 ». */
const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{valeur !== null && <>{POINT}<span>{valeur}</span></>}</>

/** Une barre par lot ; celle du lot ouvert est en avant. */
function nombreDePrestations(catalogue: PrestationsBtp, isPt: boolean): Chiffres {
  const lots = parLot(catalogue)
  const total = somme(lots.map(({ nombre }) => nombre))
  if (total === 0) return { valeur: total }
  const remplis = lots.filter(({ nombre }) => nombre > 0).length
  return {
    valeur: total, legende: `${isPt ? 'em' : 'dans'} ${compte(remplis, isPt ? 'lote' : 'lot', isPt ? 'lotes' : 'lots', isPt)}`,
    graphique: {
      type: 'barres', valeurs: lots.map(({ nombre }) => nombre),
      enCours: catalogue.vue === 'prest' ? lots.findIndex(({ lot }) => lot.key === catalogue.lotActif) : -1,
      bulle: (i) => bulle(nomDuLot(lots[i].lot, isPt), lots[i].nombre),
    },
  }
}

/** Marges connues, de la plus haute à la plus basse. */
const margesConnues = (items: readonly PrestationItem[]) => duType(items, 'mat').flatMap((item) => {
  const marge = margeDuMateriau(item)
  return marge === null ? [] : [{ item, marge }]
}).sort((a, b) => b.marge - a.marge)

/** Une pastille par matériau : ceux qui atteignent le repère, les autres, puis ceux dont un prix manque. */
function nombreDeMateriaux({ items }: PrestationsBtp, isPt: boolean): Chiffres {
  const materiaux = duType(items, 'mat')
  const connues = margesConnues(items)
  const sansMarge = materiaux.filter((materiau) => connues.every(({ item }) => item !== materiau))
  const avecPrix = isPt ? 'com preço de compra e de venda' : "avec prix d'achat et de vente"
  return {
    valeur: materiaux.length, legende: materiaux.length > 0 && (sansMarge.length > 0 ? `${connues.length} ${avecPrix}` : avecPrix),
    graphique: {
      type: 'pastilles',
      elements: [
        ...connues.map(({ item, marge }) => ({ couleur: atteintLeRepere(marge) ? 'g' as const : 'a' as const, bulle: bulle(item.name, margeEcrite(marge, '+')) })),
        ...sansMarge.map(({ name }) => ({ couleur: 'n' as const, bulle: bulle(name, null) })),
      ],
    },
  }
}

/** Moyenne simple : chaque matériau compte autant, quel que soit son prix. */
function margeMoyenne({ items }: PrestationsBtp, isPt: boolean): Chiffres {
  const marges = margesConnues(items).map(({ marge }) => marge)
  if (marges.length === 0) return { valeur: ABSENT, absent: true }
  const moyenne = marges.reduce((s, marge) => s + marge, 0) / marges.length
  const bonne = atteintLeRepere(moyenne)
  const repere = isPt ? 'Referência' : 'Repère'
  const ecart = <>{isPt ? 'desvio' : 'écart'}{INSECABLE}<b>{ecartSigne(moyenne - REPERE)}{INSECABLE}{isPt ? 'p.p.' : 'pts'}</b></>
  return {
    ton: bonne ? 'ok' : 'warn', valeur: margeEcrite(moyenne),
    legende: isPt ? `${repere}: ${REPERE}%` : `${repere}${INSECABLE}: ${REPERE}${INSECABLE}%`,
    graphique: {
      type: 'graduations', pourcentage: moyenne, objectif: REPERE, couleur: bonne ? 'g' : 'a',
      bulle: <>{repere}{INSECABLE}<b>{REPERE}{INSECABLE}%</b>{POINT}{ecart}</>,
    },
  }
}

function nombreDeDepenses({ items }: PrestationsBtp, isPt: boolean): Chiffres {
  const depenses = duType(items, 'frais')
  return {
    valeur: depenses.length, legende: isPt ? 'nunca mostradas aos clientes' : 'jamais montrées aux clients',
    graphique: { type: 'pastilles', elements: depenses.map(({ name, price }) => ({ couleur: 'k', bulle: bulle(name, prixEcrit(price, isPt)) })) },
  }
}

// ── Montant signé par métier, prestations par lot ────────────────────────────

/** Familles de métier montrées, les plus gros montants d'abord. */
const FAMILLES_MONTREES = 6

function Graphiques({ catalogue, devis, isPt }: Readonly<{ catalogue: PrestationsBtp; devis: readonly FacturePainel[]; isPt: boolean }>) {
  const langue = isPt ? 'pt' : 'fr'
  const signes = useMemo(() => montantsSignesParFamille(devis, (travaux) => metierDe(travaux).famille).slice(0, FAMILLES_MONTREES), [devis])
  const lots = parLot(catalogue).filter(({ nombre }) => nombre > 0)
  const total = somme(lots.map(({ nombre }) => nombre))
  if (signes.length === 0 && lots.length === 0) return null
  return (
    <section className={signes.length > 0 && lots.length > 0 ? 'es-r2 mt2' : 'mt2'}>
      {signes.length > 0 && (
        <CarteBarres
          titre={isPt ? 'Montante assinado por especialidade' : 'Montant signé par métier'} sousTitre={isPt ? 'Orçamentos aceites, sem IVA' : 'Devis acceptés, HT'}
          barres={signes.map(({ famille, nombre, montantHT }) => {
            const { icone, teinte, [langue]: libelle } = FAMILLES[famille]
            return {
              cle: famille, icone, teinte, libelle, texte: euros(montantHT), valeur: montantHT,
              precision: compte(nombre, isPt ? 'orçamento assinado' : 'devis signé', isPt ? 'orçamentos assinados' : 'devis signés', isPt),
            }
          })}
        />
      )}
      {lots.length > 0 && (
        <CarteAnneau
          titre={isPt ? 'Catálogo por lote' : 'Catalogue par lot'} total={`${total}`}
          legende={accorder(total, isPt ? 'serviço' : 'prestation', isPt ? 'serviços' : 'prestations', isPt)}
          parts={lots.map(({ lot, nombre }) => ({
            cle: lot.key, libelle: nomDuLot(lot, isPt), valeur: nombre, couleur: habillageDuLot(lot.key).couleur,
            texte: compte(nombre, isPt ? 'serviço' : 'prestation', isPt ? 'serviços' : 'prestations', isPt),
          }))}
        />
      )}
    </section>
  )
}
