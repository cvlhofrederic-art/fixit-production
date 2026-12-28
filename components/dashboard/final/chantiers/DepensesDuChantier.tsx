'use client'

import { useId, useState, type KeyboardEvent } from 'react'
import { Car, Construction, Map as Carte, Package, Plus, Receipt, Trash2, Truck, type LucideIcon } from 'lucide-react'
import type { SaisieDepenseObra } from '@/hooks/dashboard/useSaisieDepenseObra'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { estDepenseDeConta, type DepenseDeConta } from '@/lib/btp/contas-obra'
import { CATEGORIES_DEPENSE_OBRA, depensesDeLObra, LIBELLES_POSTES_DEPENSE, montantDepense, type DepenseObra } from '@/lib/btp/rentabilite-obra'
import {
  exempleDescription, libelleCategorie, lirePaiement, questionSuppressionDepense, resumeDepenses, type CategorieObra,
} from '@/lib/btp/saisie-depense-obra'
import { useLocale } from '@/lib/i18n/context'
import { Saisie } from '../commun/Champ'
import { Confirmation } from '../commun/Confirmation'
import { BoutonAction, Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { euros, INSECABLE, jourMoisAnnee } from '../commun/formats'
import { phraseDuManque, type Manque } from '../commun/manque'
import type { FenetreProps } from './FenetresDesChantiers'

const TUILES: Readonly<Record<CategorieObra, { icone: LucideIcon; couleur: TeinteTuile }>> = {
  materiaux: { icone: Package, couleur: 'a' }, carburant: { icone: Car, couleur: 'b' }, peage: { icone: Carte, couleur: 'v' },
  location: { icone: Construction, couleur: 'y' }, transport: { icone: Truck, couleur: 't' }, autre: { icone: Receipt, couleur: 'm' },
}
/** Une ancienne catégorie de matériaux porte un autre nom ; une catégorie inconnue se range avec les autres dépenses. */
const tuileDe = (categorie: unknown) => TUILES[categorie === 'materiel' ? 'materiaux' : categorie as CategorieObra] ?? TUILES.autre

const AIDE = {
  pt: 'Contam na rentabilidade sem o IVA dedutível: o IVA que se recupera não é um custo. Se o IVA não for dedutível (ou só em parte), escolha a opção certa. As contas da equipa ligadas a esta obra já contam aqui: não as volte a lançar; corrigem-se em Contas.',
  fr: "Comptées dans la rentabilité hors TVA récupérable : la TVA qui se récupère n'est pas un coût. Si elle ne l'est pas (ou en partie), choisissez l'option qui convient. Les notes de frais de l'équipe rattachées à ce chantier comptent déjà ici : ne les saisissez pas une seconde fois ; elles se corrigent dans Notes de frais.",
}
const A_LA_CREATION = {
  pt: 'Crie a obra e depois abra-a para registar materiais e outras despesas.',
  fr: 'Créez le chantier, puis rouvrez-le pour saisir matériaux et autres dépenses.',
}
const COLONNES = {
  pt: ['Tipo', 'Valor pago', 'IVA', 'Data'],
  fr: ['Type', 'Montant payé', 'TVA', 'Date'],
}

interface DepensesProps {
  /** Absent à la création : une dépense se rattache à un chantier enregistré. */
  idChantier?: string
  depenses: FenetreProps['ecran']['depenses']
  /** Pourquoi la liste n'est pas entière : son total serait faux. */
  manque: Manque | false
  saisie: SaisieDepenseObra
  /** Une dépense tapée n'a pas été ajoutée. */
  enErreur: boolean
}

/** Ce que le chantier a déjà coûté, et une ligne pour ajouter une dépense, enregistrée tout de suite. */
export function DepensesDuChantier({ idChantier, depenses, manque, saisie, enErreur }: Readonly<DepensesProps>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const id = useId()
  const lignes = idChantier === undefined ? [] : depensesDeLObra(depenses.toutes, idChantier)
  return (
    <div className="fld" role="group" aria-labelledby={id} aria-describedby={`${id}-aide`}>
      <span className="lbl jn-h" id={id} title={AIDE[langue]}><Tuile icone={Receipt} teinte="y" />{isPt ? 'Despesas da obra (s/ IVA)' : 'Dépenses du chantier (HT)'}</span>
      <span id={`${id}-aide`} className="ax-sr">{AIDE[langue]}</span>
      {idChantier === undefined ? <small className="cap">{A_LA_CREATION[langue]}</small> : (
        <>
          <div className="dsp-h" aria-hidden="true">{COLONNES[langue].map((colonne) => <span key={colonne}>{colonne}</span>)}</div>
          {manque && <p className="cap">{phraseDuManque(manque, isPt)}</p>}
          {lignes.length > 0 && (
            <ul className="dsp-l">
              {lignes.map((depense, i) => <LigneDepense key={depense.id ?? i} depense={depense} supprimer={depenses.supprimer} isPt={isPt} />)}
            </ul>
          )}
          <Ajout saisie={saisie} enErreur={enErreur} isPt={isPt} />
          {!manque && <Resume lignes={lignes} isPt={isPt} />}
        </>
      )}
    </div>
  )
}

interface LigneDepenseProps { depense: DepenseObra; supprimer: DepensesProps['depenses']['supprimer']; isPt: boolean }

function LigneDepense({ depense, supprimer, isPt }: Readonly<LigneDepenseProps>) {
  const [aSupprimer, setASupprimer] = useState(false)
  const { id, category, date } = depense
  const { icone, couleur } = tuileDe(category)
  const type = libelleCategorie(category, isPt)
  // Sans description, la dépense a pris le nom de son type dans la langue du moment : il se lit dans celle de l'écran.
  const description = depense.label ?? ''
  const sansDescription = ['', libelleCategorie(category, true), libelleCategorie(category, false)].includes(description)
  const libelle = sansDescription ? type : description
  const { montant, taxe, note } = paiementDe(depense, isPt)
  const coute = `${type} · ${euros(montantDepense(depense))} ${isPt ? 's/ IVA' : 'HT'}`
  const aSupprimerIci = id !== undefined && !estDepenseDeConta(depense)
  return (
    <li>
      <div className="dsp" title={[coute, note].filter(Boolean).join(' · ')}>
        <span className="perm-n"><Tuile icone={icone} teinte={couleur} /><span>{libelle}</span></span>
        <span className="perm-n"><span>{euros(montant)}</span></span>
        <span className="perm-n"><span className="cap">{taxe}</span></span>
        <span className="cf-a">
          <span className="cap num">{date && dateValide(date) ? jourMoisAnnee(dateDeCle(date)) : ''}</span>
          {aSupprimerIci && <BoutonAction icone={Trash2} libelle={isPt ? 'Eliminar a despesa' : 'Supprimer la dépense'} objet={libelle} danger aria-expanded={aSupprimer} onClick={() => setASupprimer(true)} />}
        </span>
      </div>
      {aSupprimer && id !== undefined && (
        <Confirmation
          question={questionSuppressionDepense(depense, isPt)} action={isPt ? 'Eliminar' : 'Supprimer'}
          // Une suppression refusée laisse la question : un message a dit pourquoi.
          confirmer={async () => { if (await supprimer(id)) setASupprimer(false) }} annuler={() => setASupprimer(false)}
        />
      )}
    </li>
  )
}

/** Montant payé et façon dont il compte la taxe ; une note de frais dit de qui elle vient, et où elle se corrige. */
function paiementDe(depense: DepenseObra, isPt: boolean): { montant: number; taxe: string; note?: string | null } {
  const horsTaxe = montantDepense(depense)
  if (estDepenseDeConta(depense)) {
    const { employe, valeur_paga: paye } = depense as Partial<DepenseDeConta>
    return { montant: paye || horsTaxe, taxe: [isPt ? 'Conta' : 'Note de frais', employe].filter(Boolean).join(' · '), note: isPt ? 'Corrige-se em Contas.' : 'Elle se corrige dans Notes de frais.' }
  }
  const paiement = lirePaiement(depense.notes)
  // Note écrite ailleurs que dans cette fenêtre : montrée telle quelle.
  if (!paiement) return { montant: horsTaxe, taxe: isPt ? 's/ IVA' : 'HT', note: depense.notes }
  return { montant: paiement.paye, taxe: isPt ? paiement.mode.pt : paiement.mode.fr }
}

type AjoutProps = Pick<DepensesProps, 'saisie' | 'enErreur'> & { isPt: boolean }

function Ajout({ saisie, enErreur, isPt }: Readonly<AjoutProps>) {
  const { categorie, montant, valide, paye, horsIva, rappel, enCours, modes, mode } = saisie
  const [refusee, setRefusee] = useState(false)
  const id = useId()
  const illisible = montant.trim() !== '' && !Number.isFinite(paye)
  const invalide = illisible || (refusee && !valide)
  const ajouter = async () => {
    setRefusee(!valide)
    if (await saisie.ajouter()) setRefusee(false)
  }
  const { icone, couleur } = tuileDe(categorie)
  return (
    <>
      <div
        className="dsp" role="presentation"
        // Entrée ajoute la dépense, sans enregistrer toute la fiche.
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
          e.preventDefault()
          if (!e.repeat) void ajouter()
        }}
      >
        <Saisie
          genre="liste" className="d-tipo fi-s" icone={icone} couleur={couleur} aria-label={isPt ? 'Tipo de despesa' : 'Type de dépense'}
          value={categorie} onChange={(e) => saisie.choisirCategorie(e.target.value as CategorieObra)}
        >
          {CATEGORIES_DEPENSE_OBRA.map((autre) => <option key={autre} value={autre}>{libelleCategorie(autre, isPt)}</option>)}
        </Saisie>
        <input
          className="d-val" inputMode="decimal" autoComplete="off" placeholder="0,00" aria-label={isPt ? 'Valor pago (€)' : 'Montant payé (€)'}
          aria-invalid={invalide || enErreur || undefined} aria-describedby={`${id}-compte`} value={montant} onChange={(e) => saisie.setMontant(e.target.value)}
        />
        <select className="d-iva" aria-label={isPt ? 'O valor inclui IVA?' : 'Le montant comprend-il la TVA ?'} value={mode.cle} onChange={(e) => saisie.choisirMode(e.target.value)}>
          {modes.map(({ cle, pt, fr }) => <option key={cle} value={cle}>{isPt ? pt : fr}</option>)}
        </select>
        <input className="d-data" type="date" aria-label={isPt ? 'Data da despesa' : 'Date de la dépense'} value={saisie.date} onChange={(e) => saisie.setDate(e.target.value)} />
        <input
          maxLength={120} autoComplete="off" aria-label={isPt ? 'Descrição da despesa' : 'Description de la dépense'} placeholder={exempleDescription(categorie, isPt)}
          value={saisie.libelle} onChange={(e) => saisie.setLibelle(e.target.value)}
        />
      </div>
      <button type="button" className="btn btn-sm" disabled={enCours} onClick={() => { void ajouter() }}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}</button>
      {rappel && <small className="cap">{isPt ? rappel.pt : rappel.fr}</small>}
      <output id={`${id}-compte`} className={valide || invalide ? 'cap' : 'ax-sr'} aria-live="polite">
        {valide && compteRetenu(paye, horsIva, isPt)}
        {invalide && (isPt ? 'Indique um valor válido e uma data.' : 'Indiquez un montant valide et une date.')}
      </output>
    </>
  )
}

/** « Compte 1 000 € HT (les 230 € de TVA récupérable ne comptent pas). » */
function compteRetenu(paye: number, horsIva: number, isPt: boolean): string {
  const retenu = euros(horsIva)
  if (paye === horsIva) return isPt ? `Conta ${retenu}.` : `Compte ${retenu}.`
  const recupere = euros(paye - horsIva)
  return isPt ? `Conta ${retenu} (os ${recupere} de IVA recuperável não contam).` : `Compte ${retenu} HT (les ${recupere} de TVA récupérable ne comptent pas).`
}

/** Total hors taxe, son détail par famille, et l'estimation prise tant qu'aucun matériau n'est saisi. */
function Resume({ lignes, isPt }: Readonly<{ lignes: readonly DepenseObra[]; isPt: boolean }>) {
  const { repartition, postesSaisis, aucunMateriau, materiauxDesContas } = resumeDepenses(lignes)
  const langue = isPt ? 'pt' : 'fr'
  const detail = postesSaisis.map((poste) => `${LIBELLES_POSTES_DEPENSE[poste][langue].toLowerCase()} ${euros(repartition[poste])}`).join(' · ')
  return (
    <>
      {lignes.length > 0 && (
        <p className="cap" role="status">{isPt ? 'Total s/ IVA: ' : `Total HT${INSECABLE}: `}{euros(repartition.total)}{postesSaisis.length > 1 && ` (${detail})`}</p>
      )}
      {aucunMateriau && (
        <small className="cap">
          {isPt ? 'Nenhuma compra de materiais registada: a rentabilidade usa uma estimativa de 15% do valor.' : 'Aucun achat de matériaux saisi : la rentabilité prend une estimation de 15 % du montant.'}
          {materiauxDesContas && (isPt ? ' As contas de materiais substituem-na quando a ultrapassam.' : ' Les notes de frais de matériaux la remplacent quand elles la dépassent.')}
        </small>
      )}
    </>
  )
}
