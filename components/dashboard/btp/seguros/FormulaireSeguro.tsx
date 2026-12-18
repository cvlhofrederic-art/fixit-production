'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  LIMITES_SEGURO,
  PERIODICITES,
  TYPES_SEGURO,
  dateValide,
  seguroSchema,
  type CategorieSeguro,
  type ContexteSeguros,
  type Periodicite,
  type SeguroEcran,
  type SeguroSaisi,
} from '@/lib/btp/seguros-regles'
import type { EnvoyerSeguros } from './useSeguros'
import { libellePeriodicite, libelleType, messageErreurSeguros } from './textes'

// Formulaire d'une assurance (04/12/2026) : viatura du répertoire (ou une autre, écrite en clair) pour l'onglet
// Viaturas, ce qui est assuré (facultatif) pour l'onglet Empresa ; type, assureur, police, dates, prime, mediador.

/** Choix « une viatura qui n'est pas au répertoire » : l'objet assuré s'écrit en clair. */
export const AUTRE_VIATURA = '__autre'

export interface BrouillonSeguro {
  viatura: string
  objet: string
  typeAssurance: string
  assureur: string
  numeroPolice: string
  dateDebut: string
  echeance: string
  prime: string
  periodicite: Periodicite
  intermediaire: string
  notes: string
}

export function brouillonDe(categorie: CategorieSeguro, seguro: SeguroEcran | null, viaturaId: string | null = null): BrouillonSeguro {
  if (!seguro) {
    return {
      viatura: viaturaId ?? '', objet: '', typeAssurance: TYPES_SEGURO[categorie][0], assureur: '', numeroPolice: '',
      dateDebut: '', echeance: '', prime: '', periodicite: 'annuelle', intermediaire: '', notes: '',
    }
  }
  let viatura = ''
  if (categorie === 'vehicule') viatura = seguro.viaturaId ?? AUTRE_VIATURA
  return {
    viatura,
    objet: seguro.objet ?? '',
    typeAssurance: seguro.typeAssurance,
    assureur: seguro.assureur,
    numeroPolice: seguro.numeroPolice ?? '',
    dateDebut: seguro.dateDebut ?? '',
    echeance: seguro.echeance,
    prime: montantSaisi(seguro.prime),
    periodicite: seguro.periodicite,
    intermediaire: seguro.intermediaire ?? '',
    notes: seguro.notes ?? '',
  }
}

/** Montant tel qu'il se présente dans un champ (virgule décimale, deux décimales) ; vide sans montant. */
export const montantSaisi = (montant: number | null): string => (montant === null ? '' : montant.toFixed(2).replace('.', ','))

/** Montant saisi (virgule ou point décimal, espaces tolérés) ; null si vide ; NaN si illisible. */
export function lireMontant(texte: string): number | null {
  const propre = texte.replaceAll(/[\s €]/g, '').replaceAll(',', '.')
  if (!propre) return null
  return /^\d+(\.\d{1,2})?$/.test(propre) ? Number(propre) : Number.NaN
}

export type RefusBrouillon = 'viatura' | 'assureur' | 'echeance' | 'dates' | 'prime' | 'saisie'

/** Saisie à envoyer, ou ce qui manque. Mêmes règles que le serveur (seguroSchema). */
export function versSaisie(categorie: CategorieSeguro, b: BrouillonSeguro): { saisie: SeguroSaisi } | { refus: RefusBrouillon } {
  const vehicule = categorie === 'vehicule'
  const viaturaId = vehicule && b.viatura && b.viatura !== AUTRE_VIATURA ? b.viatura : null
  if (vehicule && !viaturaId && !b.objet.trim()) return { refus: 'viatura' }
  if (!b.assureur.trim()) return { refus: 'assureur' }
  if (!dateValide(b.echeance)) return { refus: 'echeance' }
  if (b.dateDebut && (!dateValide(b.dateDebut) || b.dateDebut > b.echeance)) return { refus: 'dates' }
  const prime = lireMontant(b.prime)
  if (prime !== null && (Number.isNaN(prime) || prime > LIMITES_SEGURO.primeMax)) return { refus: 'prime' }
  const lu = seguroSchema.safeParse({
    categorie,
    viaturaId,
    // Une viatura du répertoire est nommée par lui : l'objet ne sert qu'à une autre viatura, ou à l'entreprise.
    objet: viaturaId ? null : b.objet,
    typeAssurance: b.typeAssurance,
    assureur: b.assureur,
    numeroPolice: b.numeroPolice,
    dateDebut: b.dateDebut || null,
    echeance: b.echeance,
    prime,
    periodicite: b.periodicite,
    intermediaire: b.intermediaire,
    notes: b.notes,
  })
  return lu.success ? { saisie: lu.data } : { refus: 'saisie' }
}

const MESSAGES_REFUS: Readonly<Record<RefusBrouillon, [string, string]>> = {
  viatura: ['Choisissez le véhicule (ou décrivez-le s’il n’est pas dans le répertoire).', 'Escolha a viatura (ou descreva-a se não estiver no inventário).'],
  assureur: ['Indiquez l’assureur.', 'Indique a seguradora.'],
  echeance: ['Indiquez la date de renouvellement.', 'Indique a data de renovação.'],
  dates: ['La date de début doit être avant la date de renouvellement.', 'A data de início tem de ser anterior à data de renovação.'],
  prime: ['Montant de la prime illisible (ex. : 350,00).', 'Valor do prémio inválido (ex.: 350,00).'],
  saisie: ['Vérifiez les champs du formulaire.', 'Verifique os campos do formulário.'],
}

interface Props {
  categorie: CategorieSeguro
  seguro: SeguroEcran | null
  /** Nouvelle assurance ajoutée depuis la carte d'une viatura : elle est déjà choisie. */
  viaturaId?: string | null
  contexte: ContexteSeguros
  isPt: boolean
  envoyer: EnvoyerSeguros
  onFini: (enregistre: boolean) => void
}

export function FormulaireSeguro({ categorie, seguro, viaturaId = null, contexte, isPt, envoyer, onFini }: Readonly<Props>) {
  const [b, setB] = useState<BrouillonSeguro>(() => brouillonDe(categorie, seguro, viaturaId))
  const [envoi, setEnvoi] = useState(false)
  const cadre = useRef<HTMLDivElement>(null)
  // Ouvert depuis le bas d'une longue liste : le formulaire, en tête de l'onglet, vient sous les yeux.
  useEffect(() => { cadre.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) }, [])
  const modifier = (valeur: Partial<BrouillonSeguro>) => setB(x => ({ ...x, ...valeur }))
  const vehicule = categorie === 'vehicule'
  // Les viaturas au répertoire, et celle que l'assurance cite encore si elle en a été retirée depuis.
  const viaturas = contexte.viaturas
    .filter(v => !v.retiree || v.id === seguro?.viaturaId)
    .sort((x, y) => x.nom.localeCompare(y.nom, 'pt'))
  const types = TYPES_SEGURO[categorie] as readonly string[]

  async function enregistrer() {
    if (envoi) return
    const resultat = versSaisie(categorie, b)
    if ('refus' in resultat) {
      const [fr, pt] = MESSAGES_REFUS[resultat.refus]
      toast.error(isPt ? pt : fr)
      return
    }
    setEnvoi(true)
    const reponse = await envoyer(seguro
      ? { action: 'modifier', id: seguro.id, seguro: resultat.saisie }
      : { action: 'creer', seguro: resultat.saisie })
    setEnvoi(false)
    if (!reponse.ok) {
      toast.error(messageErreurSeguros(reponse.code, isPt))
      if (reponse.code === 'seguro_introuvable') onFini(true)
      return
    }
    toast.success(isPt ? 'Seguro guardado.' : 'Assurance enregistrée.')
    onFini(true)
  }

  let titre: string
  if (seguro) titre = isPt ? 'Editar o seguro' : 'Modifier l’assurance'
  else if (vehicule) titre = isPt ? 'Novo seguro de viatura' : 'Nouvelle assurance de véhicule'
  else titre = isPt ? 'Novo seguro da empresa' : 'Nouvelle assurance de la société'

  return (
    <div className="v5-card" ref={cadre}>
      <div className="v5-st">{titre}</div>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
        {vehicule && (
          <label className="v5-fl">{isPt ? 'Viatura' : 'Véhicule'} *
            <select className="v5-fi" value={b.viatura} onChange={e => modifier({ viatura: e.target.value })}>
              {!b.viatura && <option value="" disabled>{isPt ? 'Escolher a viatura' : 'Choisir le véhicule'}</option>}
              {/* Viatura citée mais absente de la liste (répertoire illisible) : sans cette option, la liste afficherait une autre viatura. */}
              {b.viatura && b.viatura !== AUTRE_VIATURA && !viaturas.some(v => v.id === b.viatura) && (
                <option value={b.viatura}>{isPt ? 'Viatura registada (nome indisponível)' : 'Véhicule enregistré (nom indisponible)'}</option>
              )}
              {viaturas.map(v => (
                <option key={v.id} value={v.id}>
                  {[v.nom, v.reference].filter(Boolean).join(' · ')}{v.retiree ? (isPt ? ' (retirada do inventário)' : ' (retiré du répertoire)') : ''}
                </option>
              ))}
              <option value={AUTRE_VIATURA}>{isPt ? 'Outra viatura (fora do inventário)' : 'Autre véhicule (hors répertoire)'}</option>
            </select>
          </label>
        )}
        {(!vehicule || b.viatura === AUTRE_VIATURA) && (
          <label className="v5-fl">{vehicule ? (isPt ? 'Viatura (modelo e matrícula) *' : 'Véhicule (modèle et immatriculation) *') : (isPt ? 'O que está seguro' : 'Ce qui est assuré')}
            <input className="v5-fi" value={b.objet} maxLength={LIMITES_SEGURO.objet} onChange={e => modifier({ objet: e.target.value })}
              placeholder={vehicule ? (isPt ? 'Ex.: Renault Kangoo AA-00-BB' : 'Ex. : Renault Kangoo AA-000-BB') : (isPt ? 'Ex.: Armazém de Águeda' : 'Ex. : Dépôt de Marseille')} />
          </label>
        )}
        <label className="v5-fl">{isPt ? 'Tipo de seguro' : 'Type d’assurance'}
          <select className="v5-fi" value={b.typeAssurance} onChange={e => modifier({ typeAssurance: e.target.value })}>
            {!types.includes(b.typeAssurance) && <option value={b.typeAssurance}>{libelleType(b.typeAssurance, isPt)}</option>}
            {types.map(t => <option key={t} value={t}>{libelleType(t, isPt)}</option>)}
          </select>
        </label>
        <label className="v5-fl">{isPt ? 'Seguradora' : 'Assureur'} *
          <input className="v5-fi" value={b.assureur} maxLength={LIMITES_SEGURO.assureur} onChange={e => modifier({ assureur: e.target.value })}
            placeholder={isPt ? 'Ex.: Fidelidade' : 'Ex. : AXA'} />
        </label>
        <label className="v5-fl">{isPt ? 'N.º da apólice' : 'N° de police'}
          <input className="v5-fi" value={b.numeroPolice} maxLength={LIMITES_SEGURO.numeroPolice} onChange={e => modifier({ numeroPolice: e.target.value })} />
        </label>
        <label className="v5-fl">{isPt ? 'Início' : 'Début'}
          <input className="v5-fi" type="date" value={b.dateDebut} onChange={e => modifier({ dateDebut: e.target.value })} />
        </label>
        <label className="v5-fl">{isPt ? 'Data de renovação' : 'Date de renouvellement'} *
          <input className="v5-fi" type="date" value={b.echeance} onChange={e => modifier({ echeance: e.target.value })} />
        </label>
        <label className="v5-fl">{isPt ? 'Prémio (€)' : 'Prime (€)'}
          <input className="v5-fi" inputMode="decimal" value={b.prime} onChange={e => modifier({ prime: e.target.value })} placeholder="350,00" />
        </label>
        <label className="v5-fl">{isPt ? 'Pagamento do prémio' : 'Paiement de la prime'}
          <select className="v5-fi" value={b.periodicite} onChange={e => modifier({ periodicite: e.target.value as Periodicite })}>
            {(Object.keys(PERIODICITES) as Periodicite[]).map(p => <option key={p} value={p}>{libellePeriodicite(p, isPt)}</option>)}
          </select>
        </label>
        <label className="v5-fl">{isPt ? 'Mediador / contacto' : 'Intermédiaire / contact'}
          <input className="v5-fi" value={b.intermediaire} maxLength={LIMITES_SEGURO.intermediaire} onChange={e => modifier({ intermediaire: e.target.value })} />
        </label>
      </div>
      <label className="v5-fl" style={{ display: 'block', marginTop: 8 }}>{isPt ? 'Notas' : 'Notes'}
        <textarea className="v5-fi" rows={2} style={{ width: '100%' }} value={b.notes} maxLength={LIMITES_SEGURO.notes} onChange={e => modifier({ notes: e.target.value })} />
      </label>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button type="button" className="v5-btn v5-btn-p" disabled={envoi} onClick={() => { void enregistrer() }}>{isPt ? 'Guardar' : 'Enregistrer'}</button>
        <button type="button" className="v5-btn" disabled={envoi} onClick={() => onFini(false)}>{isPt ? 'Cancelar' : 'Annuler'}</button>
      </div>
    </div>
  )
}
