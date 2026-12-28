'use client'

import { useState, type SubmitEvent } from 'react'
import { CalendarDays, Euro, FileText, Layers, Percent, Plus, Receipt, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { JOURS_OUVRES_PAR_MOIS } from '@/lib/btp/compta-btp'
import { useLocale } from '@/lib/i18n/context'
import { MOIS_PERIODE_MAX } from '@/lib/rentabilite/periode-frais-structure'
import { Champ } from '../commun/Champ'
import { COUPER } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { ABSENT, compteInsecable, euros, nombre, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { reprendreLeFocus } from '../commun/focus'
import { estManque, indicateurAbsent } from '../commun/manque'
import { Suppression } from '../commun/Suppression'
import type { useEnvois } from '../commun/useEnvois'
import { useSaisie, type ChangerSaisie } from '../commun/useSaisie'
import { CATEGORIES, FREQUENCES, GROUPES, lignesDuGroupe, totalDesCharges, type Groupe, type LigneDeCharge } from './charges'
import { NonLu } from './Manques'
import { bulle, nomDeLEcran } from './mots'
import type { Contabilidade } from './useContabilidade'

/** Charge en cours de saisie, tenue par l'écran : changer d'onglet ne la perd pas. */
export interface SaisieCharge { label: string; montant: string; frequence: string; categorie: string }
export const CHARGE_VIDE: SaisieCharge = { label: '', montant: '', frequence: 'mensuel', categorie: 'autre' }

interface ChargesFixesProps {
  donnees: Contabilidade
  saisie: SaisieCharge
  setSaisie: ChangerSaisie<SaisieCharge>
  envois: ReturnType<typeof useEnvois>
}

type Langue = 'pt' | 'fr'

/** Remplace l'échec que `useBTPData` vient d'annoncer, quand la liste relue montre que l'écriture est passée. */
const REPONSE = { id: 'btp-ecriture-charges_fixes' } as const

/** Onglet Charges fixes : ce que la société paie quel que soit le nombre de ses chantiers. */
export default function ChargesFixes({ donnees, saisie, setSaisie, envois }: Readonly<ChargesFixesProps>) {
  const isPt = useLocale() === 'pt'
  const { chargesFixes: charges, supprimerUneCharge, relire } = donnees
  const [aSupprimer, setASupprimer] = useState<LigneDeCharge>()
  if (estManque(charges)) return <article className="card"><NonLu manque={charges} relire={relire} /></article>
  const langue: Langue = isPt ? 'pt' : 'fr'
  const supprimer = async ({ id }: LigneDeCharge): Promise<boolean> => {
    const faite = await supprimerUneCharge(id)
    if (faite) toast.success(isPt ? 'Encargo eliminado' : 'Charge supprimée', REPONSE)
    return faite
  }
  const manquante = assuranceManquante(donnees.pays, charges, isPt)
  return (
    <>
      <Indicateurs charges={charges} donnees={donnees} />
      {manquante && <p className="cia-a bad"><TriangleAlert className="i" aria-hidden="true" />{manquante}</p>}
      <div className="cia-ef">
        {GROUPES.map((groupe) => <CarteDuGroupe key={groupe.pt} groupe={groupe} lignes={lignesDuGroupe(groupe, charges)} langue={langue} supprimer={setASupprimer} />)}
      </div>
      <NouvelleCharge saisie={saisie} setSaisie={setSaisie} envois={envois} ajouter={donnees.ajouterUneCharge} />
      <p className="cap">{tauxEnMots(donnees.structure, isPt)}{tauxAuPlus(donnees.structure, isPt)}</p>
      {aSupprimer && (
        <Suppression
          ecran={nomDeLEcran(isPt)} titre={isPt ? 'Eliminar encargo fixo' : 'Supprimer la charge fixe'} action={isPt ? 'Eliminar' : 'Supprimer'} avecAnnuler
          supprimer={() => supprimer(aSupprimer)} fermer={() => setASupprimer(undefined)}
        >
          <b>{nomDe(aSupprimer, langue)}</b>{` · ${montantDit(aSupprimer, langue)}. `}
          {isPt ? 'Deixa de contar na tesouraria e na rentabilidade das obras.' : 'Elle ne comptera plus dans la trésorerie ni dans la rentabilité des chantiers.'}
        </Suppression>
      )}
    </>
  )
}

const nomDe = ({ label, categorie }: LigneDeCharge, langue: Langue): string => label || CATEGORIES[categorie][langue]
const montantDit = ({ montant, frequence }: LigneDeCharge, langue: Langue): string => [euros(montant), FREQUENCES[frequence]?.[langue].toLowerCase()].filter(Boolean).join(' ')

/** Décennale en France, où elle est obligatoire ; responsabilité civile au Portugal, où elle est recommandée. */
function assuranceManquante(pays: Contabilidade['pays'], charges: readonly LigneDeCharge[], isPt: boolean): string | undefined {
  const attendue = pays === 'FR' ? 'decennale' : 'rc_pro'
  if (charges.some(({ categorie }) => categorie === attendue)) return undefined
  if (pays === 'FR') {
    return isPt ? 'Seguro decenal não registado: é obrigatório na construção em França.' : "Vous n'avez pas renseigné d'assurance décennale : elle est obligatoire dans le bâtiment."
  }
  return isPt ? 'Seguro de responsabilidade civil não registado: recomendado na construção.' : "Vous n'avez pas renseigné d'assurance de responsabilité civile : elle est recommandée dans le bâtiment."
}

// ── Indicateurs ──────────────────────────────────────────────────────────────

/** Échelle de couleur de la jauge, celle de la maquette : au-delà elle passe à l'orange, sans qu'aucune phrase en fasse une règle. */
const TAUX_CORRECT = 12

function Indicateurs({ charges, donnees: { structure } }: Readonly<{ charges: readonly LigneDeCharge[]; donnees: Contabilidade }>) {
  const isPt = useLocale() === 'pt'
  const langue: Langue = isPt ? 'pt' : 'fr'
  const total = totalDesCharges(charges)
  const groupes = GROUPES.map((groupe) => ({ ...groupe, parMois: totalDesCharges(lignesDuGroupe(groupe, charges)) }))
    .filter(({ parMois }) => parMois > 0).sort((a, b) => b.parMois - a.parMois)
  const taux = (): Chiffres => {
    if (estManque(structure)) return indicateurAbsent(structure, isPt)
    const { sansFacturation } = structure
    const manquants = compteInsecable(sansFacturation, isPt ? 'obra sem faturação conhecida' : 'chantier sans facturation connue', isPt ? 'obras sem faturação conhecida' : 'chantiers sans facturation connue', isPt)
    if (structure.taux === null) {
      const rien = isPt ? 'nada faturado em 12 meses' : 'rien de facturé en 12 mois'
      return { valeur: ABSENT, absent: true, legende: sansFacturation > 0 ? manquants : rien }
    }
    const entier = isPt ? 'da faturação das obras' : "du chiffre d'affaires"
    const plafond = isPt ? 'no máximo' : 'au plus'
    const libelle = sansFacturation > 0 ? `${plafond} · ${manquants}` : entier
    const correct = structure.taux <= TAUX_CORRECT
    return {
      ton: correct ? 'ok' : 'warn', valeur: pourcent(structure.taux), legende: libelle,
      graphique: { type: 'graduations', pourcentage: structure.taux, maximum: 25, couleur: correct ? 'g' : 'a', bulle: bulle(pourcent(structure.taux), libelle) },
    }
  }
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={Receipt} libelle={isPt ? 'Total mensal' : 'Total mensuel'} valeur={euros(total)}
        legende={compteInsecable(charges.length, isPt ? 'encargo fixo' : 'charge fixe', isPt ? 'encargos fixos' : 'charges fixes', isPt)}
        graphique={{ type: 'barres', valeurs: charges.map(({ parMois }) => parMois), bulle: (i) => bulle(nomDe(charges[i], langue), euros(charges[i].parMois)) }}
      />
      <Indicateur
        icone={CalendarDays} ton="info" libelle={isPt ? 'Por dia útil' : 'Par jour ouvré'} valeur={euros(total / JOURS_OUVRES_PAR_MOIS)} legende={isPt ? 'a cobrir pelas obras' : 'à couvrir par les chantiers'}
        graphique={{ type: 'parts', elements: groupes.map(({ parMois, couleur, ...groupe }) => ({ valeur: parMois, couleur, bulle: bulle(groupe[langue], euros(parMois / JOURS_OUVRES_PAR_MOIS)) })) }}
      />
      <Indicateur icone={Percent} libelle={isPt ? 'Taxa de estrutura' : 'Taux de frais de structure'} {...taux()} />
      <Indicateur
        icone={Layers} ton="warn" libelle={isPt ? 'Maior grupo' : 'Premier poste'} valeur={groupes[0] ? euros(groupes[0].parMois) : ABSENT} absent={!groupes[0]}
        legende={groupes[0] ? <span>{groupes[0][langue]}</span> : undefined}
        graphique={{ type: 'barres', valeurs: groupes.map(({ parMois }) => parMois), bulle: (i) => bulle(groupes[i][langue], euros(groupes[i].parMois)) }}
      />
    </RangeeIndicateurs>
  )
}

function tauxEnMots(structure: Contabilidade['structure'], isPt: boolean): string {
  const [charges, ca] = estManque(structure) ? [ABSENT, ABSENT] : [euros(structure.charges), euros(structure.caPeriode)]
  if (!estManque(structure) && structure.mois < MOIS_PERIODE_MAX) {
    const mois = nombre(structure.mois, 1)
    return isPt
      ? `Taxa = encargos fixos de ${mois} meses, desde a primeira obra (${charges}) ÷ faturação das obras (${ca}). Em Rentabilidade, cada obra suporta a taxa do seu próprio período.`
      : `Taux = charges fixes de ${mois} mois, depuis le premier chantier (${charges}) ÷ chiffre d'affaires des chantiers (${ca}). Dans Rentabilité, chaque chantier porte le taux de sa propre période.`
  }
  return isPt
    ? `Taxa = encargos fixos anuais (${charges}) ÷ faturação das obras dos últimos 12 meses (${ca}). Em Rentabilidade, cada obra suporta a taxa do seu próprio período.`
    : `Taux = charges fixes annuelles (${charges}) ÷ chiffre d'affaires des chantiers des 12 derniers mois (${ca}). Dans Rentabilité, chaque chantier porte le taux de sa propre période.`
}

/** Un chantier de facturation inconnue ne compte pour rien dans le diviseur : le taux dit est un plafond. */
function tauxAuPlus(structure: Contabilidade['structure'], isPt: boolean): string {
  if (estManque(structure) || structure.sansFacturation === 0) return ''
  return isPt
    ? ' A taxa real é mais baixa: falta a faturação das obras em curso sem datas nem fatura.'
    : ' Le vrai taux est plus bas : il manque la facturation des chantiers en cours sans dates ni facture.'
}

// ── Listes et saisie ─────────────────────────────────────────────────────────

interface CarteDuGroupeProps { groupe: Groupe; lignes: readonly LigneDeCharge[]; langue: Langue; supprimer: (charge: LigneDeCharge) => void }

function CarteDuGroupe({ groupe, lignes, langue, supprimer }: Readonly<CarteDuGroupeProps>) {
  const parMois = langue === 'pt' ? '/mês' : '/mois'
  return (
    <article className="card cia-g">
      <h2 className="oc-h">{groupe[langue]}</h2>
      <span className="cap oc-act"><b>{euros(totalDesCharges(lignes))}</b>{parMois}</span>
      {lignes.length === 0 && <p className="cap">{langue === 'pt' ? 'Nenhum encargo' : 'Aucune charge'}</p>}
      {lignes.map((charge) => {
        const { icone, teinte, ...categorie } = CATEGORIES[charge.categorie]
        const nom = nomDe(charge, langue)
        return (
          <div key={charge.id} className="cia-l">
            <Tuile icone={icone} teinte={teinte} />
            <span><b style={COUPER}>{nom}</b><small>{`${categorie[langue]} · ${montantDit(charge, langue)}`}</small></span>
            <em>{euros(charge.parMois)}{parMois}</em>
            <button type="button" className="oc-x" aria-label={`${langue === 'pt' ? 'Eliminar' : 'Supprimer'} ${nom}`} onClick={() => supprimer(charge)}>×</button>
          </div>
        )
      })}
    </article>
  )
}

interface NouvelleChargeProps extends Pick<ChargesFixesProps, 'saisie' | 'setSaisie' | 'envois'> { ajouter: Contabilidade['ajouterUneCharge'] }

function NouvelleCharge({ saisie, setSaisie, envois, ajouter }: Readonly<NouvelleChargeProps>) {
  const isPt = useLocale() === 'pt'
  const langue: Langue = isPt ? 'pt' : 'fr'
  const { formulaire, champ, illisible, refuser } = useSaisie(saisie, setSaisie)
  const enregistrer = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    const bouton = formulaire.current?.querySelector<HTMLButtonElement>('[type=submit]') ?? null
    const montant = Number.parseFloat(saisie.montant)
    const label = saisie.label.trim()
    const message = isPt ? 'Indique a descrição e o montante' : 'Indiquez la description et le montant'
    if (!label) return refuser({ champ: 'label', message })
    if (illisible('montant') || Number.isNaN(montant) || montant <= 0) return refuser({ champ: 'montant', message })
    const ajoutee = await envois.envoyer('charge', () => ajouter({ label, montant, frequence: saisie.frequence, categorie: saisie.categorie }))
    reprendreLeFocus(bouton)
    if (!ajoutee) return undefined
    toast.success(isPt ? 'Encargo fixo adicionado' : 'Charge fixe ajoutée', REPONSE)
    // Une charge commencée pendant l'envoi reste à l'écran.
    return setSaisie((avant) => (avant === saisie ? CHARGE_VIDE : avant))
  }
  return (
    <article className="card se-form cia-add">
      <h2 className="oc-h">{isPt ? 'Novo encargo fixo' : 'Nouvelle charge fixe'}</h2>
      <form className="cia-addg" ref={formulaire} noValidate onSubmit={(e) => { void enregistrer(e) }}>
        <Champ {...champ('label')} type="text" libelle={isPt ? 'Descrição' : 'Description'} icone={FileText} couleur="a" />
        <Champ {...champ('montant')} type="number" min="0" step="any" libelle={isPt ? 'Montante (€)' : 'Montant (€)'} icone={Euro} couleur="g" />
        <Champ {...champ('frequence')} genre="liste" libelle={isPt ? 'Frequência' : 'Fréquence'} icone={Layers} couleur="v">
          {Object.entries(FREQUENCES).map(([cle, frequence]) => <option key={cle} value={cle}>{frequence[langue]}</option>)}
        </Champ>
        <Champ {...champ('categorie')} genre="liste" libelle={isPt ? 'Categoria' : 'Catégorie'} icone={Layers} couleur="v">
          {Object.entries(CATEGORIES).map(([cle, categorie]) => <option key={cle} value={cle}>{categorie[langue]}</option>)}
        </Champ>
        <button type="submit" className="btn btn-y" disabled={envois.enCours.has('charge')}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar' : 'Ajouter'}</button>
      </form>
    </article>
  )
}
