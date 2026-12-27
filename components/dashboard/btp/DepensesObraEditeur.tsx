'use client'

import { Loader2, Package, Trash2 } from 'lucide-react'
import {
  CATEGORIES_DEPENSE_OBRA, LIBELLES_POSTES_DEPENSE, coutHorsIvaRecuperable, montantDepense, type DepenseObra,
} from '@/lib/btp/rentabilite-obra'
import { estDepenseDeConta, type DepenseDeConta } from '@/lib/btp/contas-obra'
import {
  eurosAuCentime, exempleDescription, libelleCategorie, questionSuppressionDepense, resumeDepenses,
  type CategorieObra, type DepenseSaisie,
} from '@/lib/btp/saisie-depense-obra'
import { useSaisieDepenseObra } from '@/hooks/dashboard/useSaisieDepenseObra'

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

/** Coût réel hors IVA récupérable (lib/btp/rentabilite-obra.ts, commun avec les contas rattachées à une obra). */
export { coutHorsIvaRecuperable }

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
  const {
    categorie, choisirCategorie, libelle, setLibelle, montant, setMontant, modes, mode, choisirMode, date, setDate,
    paye, valide, horsIva, rappel, enCours, ajouter,
  } = useSaisieDepenseObra({ onAjouter, isPt, pays: pays ?? (isPt ? 'PT' : 'FR') })
  const { repartition, postesSaisis, aucunMateriau, materiauxDesContas } = resumeDepenses(depenses)
  const euros = (n: number) => eurosAuCentime(n, isPt)

  const retirer = async (depense: DepenseObra) => {
    if (!depense.id || !window.confirm(questionSuppressionDepense(depense, isPt))) return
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
            aria-label={isPt ? 'Descrição da despesa' : 'Description de la dépense'} placeholder={exempleDescription(categorie, isPt)} />
          <input className={champ} value={montant} onChange={e => setMontant(e.target.value)} inputMode="decimal" style={{ flex: '1 1 80px', minWidth: 0 }}
            aria-label={isPt ? 'Valor pago (€)' : 'Montant payé (€)'} placeholder="0,00" />
        </div>
        <select className={isV5 ? 'v5-filter-sel' : 'v22-filter-sel'} value={mode.cle} onChange={e => choisirMode(e.target.value)}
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
      {rappel && (
        <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #666)', marginTop: 3 }}>{isPt ? rappel.pt : rappel.fr}</div>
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
