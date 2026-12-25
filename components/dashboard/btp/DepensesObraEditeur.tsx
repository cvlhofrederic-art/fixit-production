'use client'

import { useState } from 'react'
import { Loader2, Package, Trash2 } from 'lucide-react'
import {
  CATEGORIES_DEPENSE_OBRA, LIBELLES_POSTES_DEPENSE, POSTES_DEPENSE, coutHorsIvaRecuperable, estMateriau, montantDepense,
  repartitionDepenses, type DepenseObra,
} from '@/lib/btp/rentabilite-obra'
import { jourLocal } from '@/lib/btp/accueil'
import { estDepenseDeConta, type DepenseDeConta } from '@/lib/btp/contas-obra'

// ═══════════════════════════════════════════════════════════════════════════════
// DÉPENSES D'UNE OBRA — fiche d'une obra (components/dashboard/ChantiersBTPV2.tsx), 28/11/2026
// Achats de matériaux (ils remplacent l'estimation de 15 % du calcul de rentabilité) et autres dépenses directes
// (location de matériel, carburant, transport, autres). Ils s'enregistrent comme dépenses de l'obra (depenses_btp), que
// l'écran Rentabilité lit aussi.
// Le montant enregistré est le COÛT RÉEL hors IVA récupérable : l'IVA déductible se récupère, ce n'est pas un coût ;
// une IVA non déductible (carburant d'un véhicule léger, location d'une voiture particulière…) en est un. Payé IVA
// comprise : l'écran retire la part déductible au taux choisi, et garde le montant payé dans la note.
// Déductibilité partielle (relecture adverse du 28/11/2026) : Portugal, CIVA art. 21.º n.º 1 b) — gazole des
// véhicules légers déductible à 50 % ; France, CGI art. 298-4 — carburant des véhicules de tourisme récupérable à 80 %.
// Gasolina et portagens (demande de Frédéric du 29/11/2026) : catégories à part, pour voir par obra où l'argent est parti.
// Au Portugal, choisir l'une d'elles met la façon de compter l'IVA la plus courante (on peut la changer) : gasóleo d'un
// véhicule léger dédutível à 50 % (art. 21.º n.º 1 b) ; 100 % pour un poids lourd de plus de 3 500 kg ou un engin non
// immatriculé ; l'IVA de la gasolina ne se déduit pas) ; portagens non dédutíveis en règle générale (art. 21.º n.º 1 c) :
// choix prudent, qui ne sous-estime pas le coût ; les exceptions se voient avec le comptable). En France, TVA récupérable
// pour un véhicule utilitaire (cas courant du BTP), d'où le taux normal par défaut.
// Les taux et les règles sont ceux du PAYS DE LA SOCIÉTÉ (prop `pays`), les libellés ceux de la langue de l'écran : une
// société portugaise utilisée en français garde l'IVA portugaise (relecture adverse du 29/11/2026).
// ═══════════════════════════════════════════════════════════════════════════════

/** Façon dont le montant saisi comprend l'IVA : taux, et part de cette IVA qui se récupère (1 = toute, 0 = rien). */
interface ModeIva { cle: string; taux: number; deductible: number; pt: string; fr: string }

/** Portugal continental (IVA) et France (TVA), du cas courant aux cas particuliers ; libellés dans les deux langues
 * (tables par PAYS, pas par langue : leur nom ne finit pas par _PT, que tests/i18n/pt-pro-textes.test.ts lit comme du portugais). */
const MODES_IVA_PORTUGAL: readonly ModeIva[] = [
  { cle: '23', taux: 23, deductible: 1, pt: 'com IVA 23%', fr: 'TTC, TVA 23 %' },
  { cle: '13', taux: 13, deductible: 1, pt: 'com IVA 13%', fr: 'TTC, TVA 13 %' },
  { cle: '6', taux: 6, deductible: 1, pt: 'com IVA 6%', fr: 'TTC, TVA 6 %' },
  { cle: '23-50', taux: 23, deductible: 0.5, pt: 'com IVA 23%, dedutível a 50% (gasóleo de ligeiros)', fr: 'TTC, TVA 23 % déductible à 50 % (gazole d’un véhicule léger)' },
  { cle: 'nd', taux: 0, deductible: 0, pt: 'com IVA não dedutível (conta o total)', fr: 'TTC, TVA non déductible (compte le total)' },
  { cle: '0', taux: 0, deductible: 0, pt: 'sem IVA', fr: 'hors TVA' },
]
const MODES_IVA_FRANCE: readonly ModeIva[] = [
  { cle: '20', taux: 20, deductible: 1, pt: 'com IVA 20%', fr: 'TTC, TVA 20 %' },
  { cle: '10', taux: 10, deductible: 1, pt: 'com IVA 10%', fr: 'TTC, TVA 10 %' },
  { cle: '5.5', taux: 5.5, deductible: 1, pt: 'com IVA 5,5%', fr: 'TTC, TVA 5,5 %' },
  { cle: '20-80', taux: 20, deductible: 0.8, pt: 'com IVA 20%, recuperável a 80% (combustível de viatura de turismo)', fr: 'TTC, TVA 20 % récupérable à 80 % (carburant d’un véhicule de tourisme)' },
  { cle: 'nd', taux: 0, deductible: 0, pt: 'com IVA não recuperável (conta o total)', fr: 'TTC, TVA non récupérable (compte le total)' },
  { cle: '0', taux: 0, deductible: 0, pt: 'sem IVA', fr: 'HT' },
]

/** Coût réel hors IVA récupérable (lib/btp/rentabilite-obra.ts, commun avec les contas rattachées à une obra). */
export { coutHorsIvaRecuperable }

type CategorieObra = typeof CATEGORIES_DEPENSE_OBRA[number]

/** Libellé d'une catégorie (aussi le libellé d'une dépense saisie sans description) et exemple de description. */
const LIBELLES: Record<CategorieObra, { pt: string; fr: string; exemplePt: string; exempleFr: string }> = {
  materiaux: { pt: 'Materiais', fr: 'Matériaux', exemplePt: 'Ex.: cimento, azulejos…', exempleFr: 'Ex. : ciment, carrelage…' },
  carburant: { pt: 'Gasolina / gasóleo', fr: 'Carburant', exemplePt: 'Ex.: abastecimento da carrinha…', exempleFr: 'Ex. : plein de la camionnette…' },
  peage: { pt: 'Portagens', fr: 'Péages', exemplePt: 'Ex.: portagem A1, Via Verde…', exempleFr: 'Ex. : péage A7, télépéage…' },
  location: { pt: 'Aluguer de equipamento', fr: 'Location de matériel', exemplePt: 'Ex.: mini-escavadora, andaime…', exempleFr: 'Ex. : mini-pelle, échafaudage…' },
  transport: { pt: 'Transporte', fr: 'Transport', exemplePt: 'Ex.: entrega de material…', exempleFr: 'Ex. : livraison de matériaux…' },
  autre: { pt: 'Outros', fr: 'Autres', exemplePt: 'Ex.: subempreitada, resíduos…', exempleFr: 'Ex. : sous-traitance, déchets…' },
}

/** Façon de compter l'IVA mise quand on choisit une catégorie (société portugaise) ; ailleurs, le choix fait reste. */
const MODE_PAR_CATEGORIE_PORTUGAL: Partial<Record<CategorieObra, string>> = { carburant: '23-50', peage: 'nd' }

type Rappels = Partial<Record<CategorieObra, { pt: string; fr: string }>>

/** Rappel de la règle d'IVA sous le formulaire (pays de la société), pour les catégories où elle n'est pas le cas général. */
const RAPPELS_IVA: Record<'PT' | 'FR', Rappels> = {
  PT: {
    carburant: {
      pt: 'Gasóleo: IVA dedutível a 50% em ligeiros; a 100% em pesados (> 3 500 kg) e máquinas não matriculadas, escolha «com IVA 23%». Gasolina: IVA não dedutível, escolha «com IVA não dedutível» (CIVA art. 21.º n.º 1 b)).',
      fr: 'Gazole : TVA déductible à 50 % pour un véhicule léger ; à 100 % pour un poids lourd (> 3 500 kg) ou un engin non immatriculé, choisir « TVA 23 % ». Essence : TVA non déductible, choisir « TVA non déductible » (CIVA art. 21.º n.º 1 b), Portugal).',
    },
    peage: {
      pt: 'Portagens: IVA em regra não dedutível (CIVA art. 21.º n.º 1 c)). Viaturas de mercadorias: confirme com o seu contabilista.',
      fr: 'Péages : TVA en règle générale non déductible (CIVA art. 21.º n.º 1 c), Portugal). Véhicule de marchandises : voir avec le comptable.',
    },
  },
  FR: {
    carburant: {
      pt: 'Viatura comercial: IVA recuperável na totalidade. Viatura de turismo: 80% (CGI art. 298-4).',
      fr: 'Véhicule utilitaire : TVA récupérable en totalité. Véhicule de tourisme : 80 % (CGI art. 298-4).',
    },
    peage: {
      pt: 'Viatura comercial: IVA recuperável (fatura em nome da empresa). Viatura de turismo: não recuperável.',
      fr: 'Véhicule utilitaire : TVA récupérable (facture au nom de la société). Véhicule de tourisme : non récupérable.',
    },
  },
}

/**
 * Marque d'une dépense venue des contas : qui l'a faite (nom absent sans le module Contas en Complet), et la valeur
 * payée quand l'IVA récupérable en a été retirée.
 */
function OrigineConta({ depense, isPt, euros }: Readonly<{ depense: DepenseDeConta; isPt: boolean; euros: (n: number) => string }>) {
  const montantPaye = euros(depense.valeur_paga)
  const detailPaye = isPt ? `, valor pago ${montantPaye}` : `, payé ${montantPaye} TTC`
  const paye = depense.valeur_paga === depense.amount ? '' : detailPaye
  const employe = depense.employe.trim()
  const de = employe ? ` de ${employe}` : ''
  return (
    <span className="dep-conta" style={{ color: 'var(--tv-vio, #6A1B9A)', fontSize: 10, border: '1px solid var(--tv-vio-bg, #CE93D8)', borderRadius: 3, padding: '0 4px' }}
      title={isPt ? `Conta${de}${paye}. Corrige-se em Contas.` : `Note de frais${de}${paye}. Elle se corrige dans Notes de frais.`}>
      {isPt ? 'Conta' : 'Note de frais'}{employe ? ` · ${employe}` : ''}
    </span>
  )
}

function libelleCategorie(categorie: string | null | undefined, isPt: boolean): string {
  if (categorie === 'materiel') return isPt ? LIBELLES.materiaux.pt : LIBELLES.materiaux.fr
  const libelle = LIBELLES[categorie as CategorieObra]
  if (!libelle) return categorie ?? ''
  return isPt ? libelle.pt : libelle.fr
}

/** Saisie d'un montant : « 1 234,56 », « 1.234,56 », « 1234.56 » → 1234.56 ; NaN si illisible. */
export function lireMontantSaisi(saisie: string): number {
  let propre = saisie.replace(/[\s€]/g, '') // \s couvre aussi les espaces insécables (U+00A0, U+202F)
  // Virgule décimale (France, Portugal) : les points sont alors des séparateurs de milliers.
  if (propre.includes(',')) propre = propre.replace(/\./g, '').replace(',', '.')
  return /^\d+(\.\d{0,2})?$/.test(propre) ? Number(propre) : Number.NaN
}

export interface DepenseSaisie { label: string; amount: number; category: string; date: string; notes: string | null }

interface Props {
  /** Dépenses de l'obra (toutes catégories), les plus récentes d'abord. */
  depenses: readonly DepenseObra[]
  /** Enregistre une dépense ; vrai si elle est enregistrée (sinon le hook a déjà dit pourquoi). */
  onAjouter: (depense: DepenseSaisie) => Promise<boolean>
  onRetirer: (id: string) => Promise<boolean>
  /** Langue de l'écran (libellés). */
  isPt: boolean
  /** Pays de la société (taux et règles d'IVA) ; sans lui, celui de la langue de l'écran. */
  pays?: 'PT' | 'FR'
  isV5: boolean
  dl: string
}

export function DepensesObraEditeur({ depenses, onAjouter, onRetirer, isPt, pays, isV5, dl }: Readonly<Props>) {
  const paysIva = pays ?? (isPt ? 'PT' : 'FR')
  const modes = paysIva === 'PT' ? MODES_IVA_PORTUGAL : MODES_IVA_FRANCE
  const euros = (n: number) => `${n.toLocaleString(dl, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

  const [categorie, setCategorie] = useState<CategorieObra>('materiaux')
  const [libelle, setLibelle] = useState('')
  const [montant, setMontant] = useState('')
  /** Façon dont le montant saisi comprend l'IVA (taux et part déductible). */
  const [cleMode, setCleMode] = useState<string>(modes[0].cle)
  // Le pays de la société peut arriver après le premier rendu (réglages lus) : un choix d'un autre pays revient au premier.
  const mode = modes.find(m => m.cle === cleMode) ?? modes[0]
  const [date, setDate] = useState(() => jourLocal(new Date()))
  const [enCours, setEnCours] = useState(false)

  const paye = lireMontantSaisi(montant)
  const valide = Number.isFinite(paye) && paye > 0 && !!date
  const horsIva = valide ? coutHorsIvaRecuperable(paye, mode) : 0
  const repartition = repartitionDepenses(depenses)
  // Détail par poste (matériaux, gasolina, portagens, autres) dès que la dépense n'est pas d'un seul poste.
  const postesSaisis = POSTES_DEPENSE.filter(p => repartition[p] !== 0)
  // L'estimation de 15 % tient tant qu'aucun achat n'est saisi dans la fiche ; les contas de matériaux ne la remplacent
  // que si elles la dépassent (lib/btp/rentabilite-obra.ts, `materiauxContasHT`).
  const aucunMateriau = !depenses.some(d => estMateriau(d) && !estDepenseDeConta(d))
  const materiauxDesContas = depenses.some(d => estMateriau(d) && estDepenseDeConta(d))
  const rappelIva = RAPPELS_IVA[paysIva][categorie]

  /**
   * Société portugaise : choisir la gasolina ou les portagens met la façon de compter l'IVA la plus courante pour elles,
   * et revenir ensuite à une autre catégorie remet le cas général (modifiables l'une et l'autre). Sinon, le choix reste.
   */
  const choisirCategorie = (nouvelle: CategorieObra) => {
    const parDefaut = (c: CategorieObra) => (paysIva === 'PT' ? MODE_PAR_CATEGORIE_PORTUGAL[c] : undefined)
    const modeSuivant = parDefaut(nouvelle) ?? (parDefaut(categorie) ? modes[0].cle : undefined)
    setCategorie(nouvelle)
    if (modeSuivant) setCleMode(modeSuivant)
  }

  const ajouter = async () => {
    if (!valide || enCours) return
    setEnCours(true)
    const note = mode.cle === '0' ? null : (isPt ? `Valor pago (${mode.pt}): ${euros(paye)}` : `Montant payé (${mode.fr}) : ${euros(paye)}`)
    const ok = await onAjouter({
      label: libelle.trim() || libelleCategorie(categorie, isPt),
      amount: horsIva, category: categorie, date, notes: note,
    })
    setEnCours(false)
    if (ok) { setLibelle(''); setMontant('') }
  }

  const retirer = async (depense: DepenseObra) => {
    if (!depense.id) return
    const question = isPt
      ? `Eliminar a despesa "${depense.label || ''}" (${euros(montantDepense(depense))} s/ IVA)?`
      : `Supprimer la dépense « ${depense.label || ''} » (${euros(montantDepense(depense))} HT) ?`
    if (!window.confirm(question)) return
    await onRetirer(depense.id)
  }

  const champ = isV5 ? 'v5-fi' : 'v22-input'
  return (
    <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
      <div id="depenses-obra-titre" className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <Package size={12} /> {isPt ? 'Despesas da obra (s/ IVA)' : 'Dépenses du chantier (HT)'}
      </div>
      <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)', marginBottom: 4 }}>
        {isPt
          ? 'Materiais, gasolina, portagens, aluguer, transporte… Contam na rentabilidade sem o IVA dedutível: o IVA que se recupera não é um custo. Se o IVA não for dedutível (ou só em parte), escolha a opção certa.'
          : 'Matériaux, carburant, péages, location, transport… Comptés dans la rentabilité hors TVA récupérable : la TVA qui se récupère n’est pas un coût. Si elle ne l’est pas (ou en partie), choisissez l’option qui convient.'}
        {' '}
        {isPt
          ? 'As contas da equipa ligadas a esta obra já contam aqui (marcadas «Conta»): não as volte a lançar; corrigem-se em Contas.'
          : 'Les notes de frais de l’équipe rattachées à ce chantier comptent déjà ici (marquées « Note de frais ») : ne les saisissez pas une seconde fois ; elles se corrigent dans Notes de frais.'}
      </div>

      {depenses.length > 0 && (
        <ul aria-labelledby="depenses-obra-titre" className="dep-liste" style={{ listStyle: 'none', margin: '0 0 6px', padding: 0, display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 160, overflowY: 'auto' }}>
          {depenses.map(d => (
            <li key={d.id ?? `${d.date}-${d.label}`} className="frais-ligne" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, padding: '3px 6px', border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 4 }}>
              <span style={{ color: 'var(--tv-text-mid, #999)', minWidth: 40 }}>{d.date ? new Date(`${d.date}T00:00:00Z`).toLocaleDateString(dl, { day: '2-digit', month: '2-digit', timeZone: 'UTC' }) : ''}</span>
              <span style={{ flex: 1 }} title={d.notes ?? undefined}>{d.label}</span>
              {estDepenseDeConta(d) && <OrigineConta depense={d as DepenseDeConta} isPt={isPt} euros={euros} />}
              <span style={{ color: 'var(--tv-text-mid, #999)' }}>{libelleCategorie(d.category, isPt)}</span>
              <span style={{ fontWeight: 600 }}>{euros(montantDepense(d))}</span>
              {d.id && !estDepenseDeConta(d) && (
                <button type="button" className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => { void retirer(d) }}
                  aria-label={isPt ? `Eliminar a despesa ${d.label ?? ''}` : `Supprimer la dépense ${d.label ?? ''}`}>
                  <Trash2 size={11} />
                </button>
              )}
            </li>
          ))}
          <li style={{ fontSize: 11, fontWeight: 600, textAlign: 'right', padding: '2px 6px' }}>
            {isPt ? 'Total s/ IVA: ' : 'Total HT : '}{euros(repartition.total)}
            {postesSaisis.length > 1 && ` (${postesSaisis.map(p => `${(isPt ? LIBELLES_POSTES_DEPENSE[p].pt : LIBELLES_POSTES_DEPENSE[p].fr).toLowerCase()} ${euros(repartition[p])}`).join(' · ')})`}
          </li>
        </ul>
      )}
      {aucunMateriau && (
        <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', padding: '2px 6px 6px' }}>
          {isPt ? 'Nenhuma compra de materiais registada: a rentabilidade usa uma estimativa de 15% do valor.' : 'Aucun achat de matériaux saisi : la rentabilité prend une estimation de 15 % du budget.'}
          {materiauxDesContas && (isPt
            ? ' As contas de materiais substituem-na quando a ultrapassam.'
            : ' Les notes de frais de matériaux la remplacent quand elles la dépassent.')}
        </div>
      )}

      {/* Trois rangées (décision de Frédéric du 18/12/2026, puis relecture du même soir) : type, description et montant ;
          la TVA seule ; la date et le bouton. Sur une seule ligne, la date et la TVA étaient tronquées dans la fenêtre de
          600 px. Sur deux, la TVA gardait 152 à 158 px quand sa plus longue option (gazole à 50 % au Portugal, carburant à
          80 % en France) en demande de 309 à 513 selon la langue et le design ; seule sur sa rangée, étirée à la largeur
          de la fenêtre, elle s'affiche en entier dès 600 px. Sur un écran étroit, chaque rangée passe encore à la ligne
          plutôt que de rogner un champ : la date garde au moins 155 px (sa largeur naturelle est de 152 px dans le
          nouveau design). minWidth 0 : sans lui, une liste imposerait la largeur de sa plus longue option et la rangée
          déborderait. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'flex-end' }}>
          <select className={isV5 ? 'v5-filter-sel' : 'v22-filter-sel'} value={categorie} onChange={e => choisirCategorie(e.target.value as CategorieObra)}
            aria-label={isPt ? 'Tipo de despesa' : 'Type de dépense'} style={{ flex: '1 1 100px', minWidth: 0 }}>
            {CATEGORIES_DEPENSE_OBRA.map(c => <option key={c} value={c}>{libelleCategorie(c, isPt)}</option>)}
          </select>
          <input className={champ} value={libelle} onChange={e => setLibelle(e.target.value)} maxLength={120} style={{ flex: '2 1 160px', minWidth: 0 }}
            aria-label={isPt ? 'Descrição da despesa' : 'Description de la dépense'} placeholder={isPt ? LIBELLES[categorie].exemplePt : LIBELLES[categorie].exempleFr} />
          <input className={champ} value={montant} onChange={e => setMontant(e.target.value)} inputMode="decimal" style={{ flex: '1 1 80px', minWidth: 0 }}
            aria-label={isPt ? 'Valor pago (€)' : 'Montant payé (€)'} placeholder="0,00" />
        </div>
        <select className={isV5 ? 'v5-filter-sel' : 'v22-filter-sel'} value={mode.cle} onChange={e => setCleMode(e.target.value)}
          aria-label={isPt ? 'O valor inclui IVA?' : 'Le montant comprend-il la TVA ?'}>
          {modes.map(m => <option key={m.cle} value={m.cle}>{isPt ? m.pt : m.fr}</option>)}
        </select>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'flex-end' }}>
          <input type="date" className={champ} value={date} onChange={e => setDate(e.target.value)} style={{ flex: '1 1 155px', minWidth: 0 }}
            aria-label={isPt ? 'Data da despesa' : 'Date de la dépense'} />
          <button type="button" className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => { void ajouter() }} disabled={!valide || enCours}>
            {enCours ? <Loader2 size={11} className="animate-spin" /> : '+'} {isPt ? 'Adicionar' : 'Ajouter'}
          </button>
        </div>
      </div>
      {rappelIva && (
        <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #666)', marginTop: 3 }}>{isPt ? rappelIva.pt : rappelIva.fr}</div>
      )}
      <output aria-live="polite" className="aide-champ" style={{ display: 'block', fontSize: 10, color: 'var(--tv-green, #2E7D32)', marginTop: 3, minHeight: 13 }}>
        {valide && paye > horsIva && (isPt
          ? `Conta ${euros(horsIva)} (os ${euros(paye - horsIva)} de IVA recuperável não contam).`
          : `Compte ${euros(horsIva)} HT (les ${euros(paye - horsIva)} de TVA récupérable ne comptent pas).`)}
        {valide && paye === horsIva && (isPt ? `Conta ${euros(horsIva)}.` : `Compte ${euros(horsIva)}.`)}
        {montant.trim() !== '' && !Number.isFinite(paye) && (
          <span style={{ color: 'var(--tv-red, #C62828)' }}>{isPt ? 'Valor inválido.' : 'Montant invalide.'}</span>
        )}
      </output>
    </div>
  )
}
