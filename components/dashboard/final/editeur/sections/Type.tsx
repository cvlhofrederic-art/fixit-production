'use client'

import { useState, type ReactNode } from 'react'
import { CircleCheck, FileText, Gauge, Layers, ListChecks, Pencil, Percent, Receipt, ReceiptText, Undo2, Wallet, type LucideIcon } from 'lucide-react'
import type { FactureSubType } from '@/hooks/dashboard/devis-btp/types'
import { Champ } from '../../commun/Champ'
import { classes } from '../../commun/classes'
import { Tuile, type TeinteTuile } from '../../commun/Etiquettes'
import { useCadre } from '../cadre'
import { Section } from '../Section'
import { ChampNombre } from './ChampsDuDocument'
import { FactureDOrigine } from './FactureDOrigine'
import { AIDES_DES_TYPES, LIMITES_DU_MOTIF, useTextes } from './textes'

interface CarteDeType {
  cle: string
  icone: LucideIcon
  teinte: TeinteTuile
  nom: string
  detail: string
  choisie: boolean
  choisir: () => void
  /** Règle de droit, au survol. */
  title?: string
  disabled?: boolean
}

/** Types proposés, une carte chacun. Sur un document émis, seul le sien se lit. */
function CartesDeType({ nom, choixUnique = false, cartes }: Readonly<{ nom: string; choixUnique?: boolean; cartes: readonly CarteDeType[] }>) {
  const { lecture } = useCadre()
  return (
    <div className="oc-seg oc-tipos" role={choixUnique ? 'radiogroup' : 'group'} aria-label={nom}>
      {cartes.filter(({ choisie }) => choisie || !lecture).map(({ cle, icone, teinte, nom: titre, detail, choisie, choisir, ...bouton }) => (
        <button
          type="button" key={cle} className={classes(choisie && 'on', `tom-${teinte}`)} {...bouton}
          {...(choixUnique ? { role: 'radio', 'aria-checked': choisie } : { 'aria-pressed': choisie })} onClick={choisir}
        >
          <Tuile icone={icone} teinte={teinte} grande />
          <span><b>{titre}</b><small>{detail}</small></span>
          <CircleCheck className="i tp-ok" aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

/** Devis, ou facture pro forma : un autre document, avec son identifiant et, une fois validé, un numéro de facture. */
function TypeDeDocument() {
  const { ed, droits } = useCadre()
  const { isPt } = useTextes()
  const sansFacture = { disabled: true, title: isPt ? 'A sua conta não pode criar faturas.' : 'Votre compte ne peut pas créer de facture.' }
  const devis = ed.docType === 'devis'
  return (
    <CartesDeType
      nom={isPt ? 'Tipo de documento' : 'Type de document'}
      cartes={[
        {
          cle: 'devis', icone: FileText, teinte: 'y', choisie: devis, choisir: () => ed.changerDeType('devis'), ...ed.ongletFige('devis'),
          nom: isPt ? 'Orçamento' : 'Devis', detail: isPt ? 'Proposta de preço a aceitar' : 'Prix proposé, à faire accepter',
        },
        {
          cle: 'facture', icone: ReceiptText, teinte: 'b', choisie: !devis, choisir: () => ed.changerDeType('facture'), ...(droits.modifie('factures') ? ed.ongletFige('facture') : sansFacture),
          nom: isPt ? 'Fatura pró-forma' : 'Facture pro forma', detail: isPt ? 'Pedido de pagamento antecipado' : 'Demande de paiement anticipé',
        },
      ]}
    />
  )
}

const TYPES_DE_FACTURE: ReadonlyArray<Pick<CarteDeType, 'icone' | 'teinte'> & { cle: FactureSubType; fr: readonly [string, string]; pt: readonly [string, string] }> = [
  { cle: 'standard', icone: Receipt, teinte: 'y', fr: ['Facture normale', 'Travaux ou prestation terminés'], pt: ['Fatura normal', 'Trabalhos concluídos'] },
  { cle: 'acompte', icone: Wallet, teinte: 'g', fr: ["Facture d'acompte", 'Avance avant les travaux'], pt: ['Fatura de adiantamento', 'Antes de começar os trabalhos'] },
  { cle: 'situation', icone: Gauge, teinte: 'b', fr: ['Facture de situation', 'Avancement du chantier en cours'], pt: ['Fatura de situação', 'Avanço da obra em curso'] },
  { cle: 'avoir', icone: Undo2, teinte: 'p', fr: ['Avoir', 'Annule ou corrige une facture'], pt: ['Nota de crédito', 'Anula ou corrige uma fatura'] },
]

const partDuChantier = (avancement = 0): number => Math.min(100, Math.max(0, avancement))

/** Rang et avancement d'une situation de travaux. */
function Situation() {
  const { ed } = useCadre()
  const { tx, exempleDe } = useTextes()
  return (
    <div className="oc-g2 ft-sub">
      <ChampNombre libelle={tx('N° de situation')} icone={ListChecks} couleur="b" entier min={1} exemple={exempleDe('Ex : 1, 2, 3…')} valeur={ed.situationNumber} changer={ed.setSituationNumber} />
      <ChampNombre
        libelle={tx('Avancement (%)')} icone={Percent} couleur="y" min={0} max={100} step="any" exemple={exempleDe('Ex : 30')}
        valeur={ed.situationAvancement} changer={ed.setSituationAvancement}
      />
      <div className="oc-av"><i style={{ width: `${partDuChantier(ed.situationAvancement)}%` }} /></div>
    </div>
  )
}

/** Rang d'un acompte, et sa part du prix : la changer recalcule les lignes depuis leur prix entier. */
function Acompte() {
  const { ed } = useCadre()
  const { tx, exempleDe } = useTextes()
  return (
    <div className="oc-g3 ft-sub">
      <ChampNombre libelle={tx("N° d'acompte")} icone={ListChecks} couleur="b" entier min={1} exemple={exempleDe('Ex : 1, 2…')} valeur={ed.acompteOrdre} changer={ed.setAcompteOrdre} />
      <ChampNombre libelle={tx('Sur (total)')} icone={Layers} couleur="v" entier min={1} exemple={exempleDe('Ex : 3')} valeur={ed.acompteTotal} changer={ed.setAcompteTotal} />
      <ChampNombre
        libelle={tx('Pourcentage')} icone={Percent} couleur="y" min={1} max={100} step="0.01" exemple={exempleDe('Ex : 30')}
        valeur={ed.acomptePourcentage} changer={ed.changerPourcentageAcompte}
      />
    </div>
  )
}

/** Ce qu'un avoir change au document : prix négatifs, et la facture qu'il cite. */
function effetDeLAvoir(numero: string, isPt: boolean, enPortugal: boolean): string {
  const suite = numero && `${isPt ? ': ' : ' : '}${numero}`
  if (isPt) return `Modo NOTA DE CRÉDITO: os preços unitários negativos são permitidos. O total final será negativo (crédito a favor do cliente). O documento indica a fatura de origem${suite}.`
  const effet = 'Mode AVOIR : les prix unitaires négatifs sont autorisés. Le total final sera négatif (créance en faveur du client).'
  if (enPortugal) return `${effet} Le document indique la facture d'origine${suite}.`
  return `${effet} Référence légale : art. 272 CGI + BOI-TVA-DECLA-30-20-20-30 §70 (rectification TVA collectée par l'émetteur / déductible par le preneur). Le PDF affichera la mention « AVOIR sur facture ${numero || 'FACT-...'} ».`
}

/** Facture annulée et motif d'un avoir. */
function Avoir() {
  const { ed, lecture } = useCadre()
  const { tx, droit, exempleDe } = useTextes()
  const motifVide = ed.avoirMotif.trim() === ''
  return (
    <>
      <FactureDOrigine />
      {!(lecture && motifVide) && (
        <div className="ft-sub">
          <Champ
            genre="texte" rows={2} libelle={tx("Motif d'annulation")} required icone={Pencil} couleur="a" value={ed.avoirMotif}
            title={lecture ? undefined : droit(LIMITES_DU_MOTIF).slice(1, -1)} placeholder={exempleDe('Ex : erreur de facturation client, retour matériel, sortie comptable annulée…')}
            onChange={(e) => ed.setAvoirMotif(e.target.value)}
          />
        </div>
      )}
    </>
  )
}

const PRECISIONS: Readonly<Partial<Record<FactureSubType, () => ReactNode>>> = { situation: Situation, acompte: Acompte, avoir: Avoir }

/** Type de facture, puis ce que ce type demande. `versDevis` : facture ouverte depuis la liste des factures, qui peut encore devenir un devis. */
function TypeDeFacture({ versDevis }: Readonly<{ versDevis: boolean }>) {
  const { ed, lecture, droits } = useCadre()
  const { isPt, enPortugal, droit } = useTextes()
  // Les règles se lisent au survol et à la voix : écrites dessous, elles décaleraient toutes les sections suivantes.
  const regleDe = (cle: FactureSubType) => [droit(AIDES_DES_TYPES[cle]), !lecture && cle === 'avoir' && effetDeLAvoir(ed.parentInvoiceNumber, isPt, enPortugal)].filter(Boolean).join('\n')
  const Precisions = PRECISIONS[ed.factureSubType]
  return (
    <Section cle="type" titre={isPt ? 'TIPO DE FATURA *' : 'TYPE DE FACTURE *'}>
      <CartesDeType
        nom={isPt ? 'Tipo de fatura' : 'Type de facture'} choixUnique
        cartes={TYPES_DE_FACTURE.map(({ cle, fr, pt, ...carte }) => {
          const [nom, detail] = isPt ? pt : fr
          return { ...carte, cle, nom, detail, title: regleDe(cle), choisie: ed.factureSubType === cle, choisir: () => ed.handleSelectSubType(cle) }
        })}
      />
      {Precisions && <Precisions />}
      {versDevis && droits.modifie('devis') && (
        <button type="button" className="link ft-sub" onClick={() => ed.changerDeType('devis')}>
          <FileText className="i" aria-hidden="true" />{isPt ? 'Fazer antes um orçamento' : 'Faire plutôt un devis'}
        </button>
      )}
    </Section>
  )
}

/** Type du document : devis ou pro forma, puis les quatre types d'une facture. */
export function Type() {
  const { ed, lecture } = useCadre()
  // Ouvert en devis : passé en pro forma, le choix reste à l'écran pour revenir au devis.
  const [ouvertEnDevis, setOuvertEnDevis] = useState(ed.docType === 'devis')
  if (ed.docType === 'devis' && !ouvertEnDevis) setOuvertEnDevis(true)
  return (
    <>
      {ouvertEnDevis && <TypeDeDocument />}
      {ed.docType !== 'devis' && <TypeDeFacture versDevis={!ouvertEnDevis && !lecture && !ed.typeFige} />}
    </>
  )
}
