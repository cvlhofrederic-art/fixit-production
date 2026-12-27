'use client'

import { memo, type CSSProperties } from 'react'
import { ListPlus, Plus, X } from 'lucide-react'
import { DecimalInput } from '@/components/common/DecimalInput'
import { fmtN4, fmtQty } from '@/lib/devis-format'
import type { ProductLine } from '@/lib/devis-types'
import { useLocale } from '@/lib/i18n/context'
import { parseDecimalInput } from '@/lib/money'
import { lireRemise, montantNetLigne } from '@/lib/remise-commerciale'
import { tauxTvaSelecteur, type TvaLocale } from '@/lib/tva-calculator'
import { COUPER } from '../../../commun/classes'
import { euros, INSECABLE, pourcent } from '../../../commun/formats'
import { passerLeClavier } from '../../passerLeClavier'
import { avecUneEtape, ETAPES_MAXIMUM, EtapesDeLigne } from './EtapesDeLigne'
import {
  montantHT, montantTTC, prixPourUnTotalHT, prixPourUnTotalTTC, prixUnitaireLu, placeDuNombre, tailleDuTotal, tauxApplique, uniteDeLaLigne, type ModificationDeLigne,
  type Unite,
} from './ligne'
import { nombreSaisi, RemiseDeLigne } from './RemiseDeLigne'
import { ZoneDeTexte } from './ZoneDeTexte'

/** Ce qui vaut pour toutes les lignes d'un tableau. Le même objet d'un affichage à l'autre : seule la ligne touchée se redessine. */
export interface ReglesDeTable {
  lecture: boolean
  /** Taux proposés : ceux du pays de la société. */
  paysTva: TvaLocale
  /** Vrai : le client règle la taxe lui-même, chaque ligne est à 0 %. */
  autoliquidation: boolean
  /** Faux : la société ne facture pas de taxe. */
  taxee: boolean
  /** Faux : société portugaise (le logiciel n'y propose pas de remise), ou déduction d'acomptes (hors de la base d'une remise). */
  remises: boolean
  /** Déduction d'acomptes ou avoir : les montants sont négatifs. */
  negatifs: boolean
  /** Étapes d'une prestation : ni pour un matériau ni pour un frais. */
  etapes: boolean
  lirePrix: (texte: string) => number
  unites: readonly Unite[]
}

export interface GestesDeTable {
  modifier: (id: number, modification: ModificationDeLigne) => void
  retirer: (id: number) => void
}

interface LigneProps {
  ligne: ProductLine
  /** Rang affiché, à partir de 1. */
  rang: number
  regles: ReglesDeTable
  gestes: GestesDeTable
}

/** Étiquettes des cases : en tête de colonne sur grand écran, au-dessus de chaque valeur ailleurs. */
export const libellesDesCases = (isPt: boolean) => (isPt
  ? { designation: 'Designação', quantite: 'Qt.', unite: 'Un.', prix: 'P. unit. s/ IVA', taux: 'IVA', remise: 'Desc.', total: 'Total' }
  : { designation: 'Désignation', quantite: 'Qté', unite: 'Unité', prix: 'P.U. HT', taux: 'TVA', remise: 'Remise', total: 'Total HT' })

const nomsDesChamps = (isPt: boolean, rang: number) => (isPt
  ? {
      designation: `Designação, linha ${rang}`, description: `Descrição, linha ${rang}`, quantite: `Quantidade, linha ${rang}`,
      unite: `Unidade, linha ${rang}`, prix: `Preço unitário sem IVA, linha ${rang}`, taux: `Taxa de IVA, linha ${rang}`,
      remise: `Desconto, linha ${rang}`, totalHT: `Total sem IVA, linha ${rang}`, totalTTC: `Total com IVA, linha ${rang}`, retirer: `Eliminar linha ${rang}`,
    }
  : {
      designation: `Désignation, ligne ${rang}`, description: `Description, ligne ${rang}`, quantite: `Quantité, ligne ${rang}`,
      unite: `Unité, ligne ${rang}`, prix: `Prix unitaire HT, ligne ${rang}`, taux: `Taux de TVA, ligne ${rang}`,
      remise: `Remise, ligne ${rang}`, totalHT: `Total HT, ligne ${rang}`, totalTTC: `Total TTC, ligne ${rang}`, retirer: `Supprimer la ligne ${rang}`,
    })

const SUPERPOSES: CSSProperties = { display: 'grid' }
const MESURE: CSSProperties = { gridArea: '1 / 1', visibility: 'hidden' }
/** Le total se lit comme un texte et se corrige comme un champ. */
const COMME_UN_TEXTE: CSSProperties = {
  gridArea: '1 / 1', height: 'auto', padding: 0, border: 0, borderRadius: 6, background: 'none', color: 'inherit', textAlign: 'right',
  fontSize: 'inherit', fontWeight: 'inherit', lineHeight: 'inherit',
}
/** Le total taxe comprise se pose sous le total hors taxe, dans le blanc de la ligne : il ne la fait pas grandir. */
const SOUS_LE_TOTAL: CSSProperties = {
  display: 'flex', justifyContent: 'flex-end', gap: 4, height: 0, overflow: 'visible', fontSize: 11.5, fontWeight: 500, color: 'var(--ink-2)', whiteSpace: 'nowrap',
}

interface MontantProps {
  valeur: number
  negatifs: boolean
  nom: string
  titre: string
  changer: (valeur: number) => void
}

/** Total saisissable. Le texte caché dessous donne sa largeur à la colonne : un grand montant n'est jamais coupé. */
function Montant({ valeur, negatifs, nom, titre, changer }: Readonly<MontantProps>) {
  return (
    <span style={SUPERPOSES}>
      <span aria-hidden="true" style={MESURE}>{euros(valeur)}</span>
      <DecimalInput
        aria-label={nom} title={titre} value={valeur} format={euros} onChangeNumber={changer} style={COMME_UN_TEXTE}
        parse={(texte) => parseDecimalInput(texte, undefined, { allowNegative: negatifs })}
      />
    </span>
  )
}

const avecTaxe = (isPt: boolean): string => (isPt ? 'c/ IVA' : 'TTC')

/** Total hors taxe, et total taxe comprise quand il diffère. */
function Totaux({ ligne, rang, regles, gestes }: Readonly<LigneProps>) {
  const isPt = useLocale() === 'pt'
  const taux = tauxApplique(ligne, regles.taxee && !regles.autoliquidation)
  const ht = montantHT(ligne)
  const ttc = montantTTC(ligne, taux)
  const remisee = lireRemise(ligne.remise) !== null
  if (regles.lecture || remisee) {
    // Avec une remise, un total saisi ne dirait pas s'il faut changer le prix ou la remise.
    const apresRemise = isPt ? 'Total depois do desconto' : 'Total après remise'
    return (
      <>
        <b title={remisee ? apresRemise : undefined} style={tailleDuTotal(euros(ht))}>{euros(ht)}</b>
        {taux > 0 && <small style={SOUS_LE_TOTAL}>{euros(ttc)} {avecTaxe(isPt)}</small>}
      </>
    )
  }
  const noms = nomsDesChamps(isPt, rang)
  const titre = isPt ? 'Escreva o total: o preço unitário é recalculado' : 'Saisissez le total : le prix unitaire est recalculé'
  return (
    <>
      <b style={tailleDuTotal(euros(ht))}>
        <Montant valeur={ht} negatifs={regles.negatifs} nom={noms.totalHT} titre={titre} changer={(total) => gestes.modifier(ligne.id, { priceHT: prixPourUnTotalHT(ligne, total) })} />
      </b>
      {taux > 0 && (
        <small style={SOUS_LE_TOTAL}>
          <Montant valeur={ttc} negatifs={regles.negatifs} nom={noms.totalTTC} titre={titre} changer={(total) => gestes.modifier(ligne.id, { priceHT: prixPourUnTotalTTC(ligne, total, taux) })} />
          {avecTaxe(isPt)}
        </small>
      )}
    </>
  )
}

/** Case de la remise, toujours présente : sans elle, les cases suivantes prendraient la largeur d'une autre. */
function CaseDeRemise({ ligne, rang, regles, gestes }: Readonly<LigneProps>) {
  const isPt = useLocale() === 'pt'
  if (!regles.remises) return <td />
  const remise = lireRemise(ligne.remise)
  const enEuros = remise?.type === 'montant'
  const etiquette = `${libellesDesCases(isPt).remise} ${enEuros ? '€' : '%'}`
  if (regles.lecture) {
    return <td data-l={etiquette}><span className="oc-vl">{enEuros ? euros(remise.valeur) : `${nombreSaisi(remise?.valeur ?? 0)}${INSECABLE}%`}</span></td>
  }
  return (
    <td data-l={etiquette} style={enEuros ? { minWidth: 76 } : undefined}>
      <RemiseDeLigne
        remise={ligne.remise} base={montantNetLigne(ligne.qty || 0, ligne.priceHT || 0)} nom={nomsDesChamps(isPt, rang).remise}
        changer={(nouvelle) => gestes.modifier(ligne.id, { remise: nouvelle })}
      />
    </td>
  )
}

/** Description et étapes d'un document émis, à la suite, dans une seule zone de texte. */
function detailLu(ligne: ProductLine): string {
  const etapes = (ligne.etapes ?? []).filter(({ designation }) => designation.trim()).map(({ designation }, i) => `${i + 1}. ${designation}`)
  return [ligne.lineDetail?.trim(), ...etapes].filter(Boolean).join('\n')
}

function LigneLue({ ligne, rang, regles, gestes }: Readonly<LigneProps>) {
  const isPt = useLocale() === 'pt'
  const cases = libellesDesCases(isPt)
  const detail = detailLu(ligne)
  return (
    <tr>
      <td className="d" data-l={cases.designation}>
        <em className="oc-num">{rang}</em>
        <div className="oc-tx" style={COUPER}>{ligne.description}</div>
        {detail && <ZoneDeTexte value={detail} aria-label={nomsDesChamps(isPt, rang).description} disabled />}
      </td>
      <td data-l={cases.quantite}><span className="oc-vl">{quantiteSaisie(ligne.qty)}</span></td>
      <td data-l={cases.unite}><span className="oc-vl">{uniteDeLaLigne(ligne, regles.unites).court}</span></td>
      <td data-l={cases.prix}><span className="oc-vl">{prixUnitaireLu(ligne.priceHT || 0)}</span></td>
      <td data-l={cases.taux}><span className="oc-vl">{pourcent(regles.autoliquidation ? 0 : ligne.tvaRate, INSECABLE)}</span></td>
      <CaseDeRemise ligne={ligne} rang={rang} regles={regles} gestes={gestes} />
      <td className="n" data-l={cases.total}><Totaux ligne={ligne} rang={rang} regles={regles} gestes={gestes} /></td>
      <td />
    </tr>
  )
}

const quantiteSaisie = (n: number): string => fmtQty(n) || '0'
const prixSaisi = (n: number): string => fmtN4(n) || '0'

function LigneSaisie({ ligne, rang, regles, gestes }: Readonly<LigneProps>) {
  const isPt = useLocale() === 'pt'
  const cases = libellesDesCases(isPt)
  const noms = nomsDesChamps(isPt, rang)
  const modifier = (modification: ModificationDeLigne) => gestes.modifier(ligne.id, modification)
  const etapes = ligne.etapes ?? []
  const uniteActuelle = uniteDeLaLigne(ligne, regles.unites)
  const unites = regles.unites.includes(uniteActuelle) ? regles.unites : [uniteActuelle, ...regles.unites]
  const taux = regles.autoliquidation ? 0 : ligne.tvaRate
  const verrouillee = isPt ? 'IVA bloqueado a 0 % em autoliquidação' : 'TVA verrouillée à 0 % en autoliquidation BTP (art. 283, 2 nonies CGI)'
  const ajoutPossible = regles.etapes && etapes.length < ETAPES_MAXIMUM
  const ajouterUneEtape = () => modifier({ etapes: avecUneEtape(etapes) })
  return (
    <tr>
      <td className="d" data-l={cases.designation}>
        <em className="oc-num">{rang}</em>
        <ZoneDeTexte
          className="oc-dz" value={ligne.description || ''} maxLength={200} placeholder={cases.designation} aria-label={noms.designation}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            e.currentTarget.blur()
          }}
          // Sur le document, la désignation tient d'un bloc : un texte collé sur plusieurs lignes n'en fait qu'une.
          onChange={(e) => modifier({ description: e.target.value.replaceAll(/\r?\n/g, ' ') })}
        />
        <ZoneDeTexte
          value={ligne.lineDetail || ''} maxLength={500} aria-label={noms.description}
          placeholder={isPt ? 'Descrição e etapas (opcional)' : 'Description et étapes (facultatif)'}
          onChange={(e) => modifier({ lineDetail: e.target.value })}
        />
        {regles.etapes && <EtapesDeLigne etapes={etapes} rang={rang} changer={(nouvelles) => modifier({ etapes: nouvelles })} />}
        {ajoutPossible && etapes.length > 0 && <AjoutDEtape rang={rang} ajouter={ajouterUneEtape} />}
      </td>
      <td data-l={cases.quantite}>
        <DecimalInput
          className="n" aria-label={noms.quantite} value={ligne.qty || 0} format={quantiteSaisie} parse={parseDecimalInput} onChangeNumber={(qty) => modifier({ qty })}
          style={placeDuNombre(quantiteSaisie(ligne.qty), 5)}
        />
      </td>
      <td data-l={cases.unite}>
        <select value={ligne.unit} aria-label={noms.unite} title={uniteActuelle.long} onChange={(e) => modifier({ unit: e.target.value })}>
          {unites.map(({ valeur, court, long }) => <option key={valeur} value={valeur} title={long}>{court}</option>)}
        </select>
      </td>
      <td data-l={cases.prix}>
        <DecimalInput
          className="n" aria-label={noms.prix} value={ligne.priceHT || 0} format={prixSaisi} parse={regles.lirePrix} onChangeNumber={(priceHT) => modifier({ priceHT })}
          style={placeDuNombre(prixSaisi(ligne.priceHT), 10)}
          title={isPt ? 'Preço unitário s/ IVA: vírgula ou ponto aceites, até 4 casas decimais' : "Prix unitaire HT : virgule ou point acceptés, jusqu'à 4 décimales"}
        />
      </td>
      <td data-l={cases.taux}>
        <select
          value={taux} aria-label={noms.taux} disabled={!regles.taxee || regles.autoliquidation} title={regles.autoliquidation ? verrouillee : undefined}
          onChange={(e) => modifier({ tvaRate: Number.parseFloat(e.target.value) })}
        >
          {tauxTvaSelecteur(regles.paysTva, taux).map((propose) => <option key={propose} value={propose}>{pourcent(propose, INSECABLE)}</option>)}
        </select>
      </td>
      <CaseDeRemise ligne={ligne} rang={rang} regles={regles} gestes={gestes} />
      <td className="n" data-l={cases.total}><Totaux ligne={ligne} rang={rang} regles={regles} gestes={gestes} /></td>
      <td>
        <button
          type="button" className="oc-x" data-oc-del="" aria-label={noms.retirer} title={isPt ? 'Eliminar linha' : 'Supprimer la ligne'}
          onClick={(e) => {
            passerLeClavier(e.currentTarget, '.oc-tab', '[data-oc-del]', '[data-oc-lin]')
            gestes.retirer(ligne.id)
          }}
        >
          <X className="i" aria-hidden="true" />
        </button>
        {ajoutPossible && etapes.length === 0 && <AjoutDEtape rang={rang} ajouter={ajouterUneEtape} premiere />}
      </td>
    </tr>
  )
}

/** Ajoute une étape. La première : une icône sous la croix, face à la description, là où la ligne a de la place. */
function AjoutDEtape({ rang, ajouter, premiere = false }: Readonly<{ rang: number; ajouter: () => void; premiere?: boolean }>) {
  const isPt = useLocale() === 'pt'
  const nom = isPt ? 'Etapa' : 'Étape'
  const Icone = premiere ? ListPlus : Plus
  return (
    <button
      type="button" className="oc-x" onClick={ajouter} aria-label={isPt ? `Acrescentar uma etapa à linha ${rang}` : `Ajouter une étape à la ligne ${rang}`}
      title={premiere ? premiereEtape(isPt) : undefined}
      style={premiere ? { display: 'block', marginTop: 8 } : { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600 }}
    >
      <Icone className="i" aria-hidden="true" />{premiere ? '' : nom}
    </button>
  )
}

const premiereEtape = (isPt: boolean): string => (isPt ? 'Acrescentar etapas numeradas' : 'Ajouter des étapes numérotées')

/** Une ligne du document. Dans un tableau de soixante lignes, une frappe ne redessine que la sienne. */
export const LigneDeTable = memo(function LigneDeTable(props: Readonly<LigneProps>) {
  return props.regles.lecture ? <LigneLue {...props} /> : <LigneSaisie {...props} />
})
