'use client'

import { useState } from 'react'
import { CalendarClock, CalendarDays, Layers, Lock, Timer } from 'lucide-react'
import { echeanceImprimee, documentsLisibles } from '@/lib/btp/factures'
import { cleDate, dateDeCle, dateValide, joursEntre } from '@/lib/agenda/dates'
import { formatDelaiExecution } from '@/lib/devis-btp-libelles'
import { Champ } from '../../commun/Champ'
import { compte } from '../../commun/formats'
import { inviteDuChamp, useCadre } from '../cadre'
import { Section } from '../Section'
import { ChampDate, ChampNombre } from './ChampsDuDocument'
import { useTextes } from './textes'

/** Dernier jour de validité : `jours` après l'émission ; '' sans date d'émission. */
export function finDeValidite(emission: string, jours: number): string {
  if (!dateValide(emission)) return ''
  const jour = dateDeCle(emission)
  jour.setDate(jour.getDate() + jours)
  return Number.isNaN(jour.getTime()) ? '' : cleDate(jour)
}

/**
 * Validité d'un devis. Le document garde un nombre de jours, écrit tel quel au PDF ; l'écran montre la date où il s'arrête. Une
 * date encore à moitié tapée, ou avant l'émission, reste à l'écran sans rien changer au document.
 */
function Validite() {
  const { ed } = useCadre()
  const { isPt } = useTextes()
  const [frappe, setFrappe] = useState<string | null>(null)
  const jours = frappe === null || !dateValide(frappe) || !dateValide(ed.docDate) ? 0 : joursEntre(ed.docDate, frappe)
  return (
    <Champ
      libelle={isPt ? 'Validade' : 'Validité'} required icone={CalendarClock} couleur="a" type="date" min={finDeValidite(ed.docDate, 1)} max="9999-12-31"
      title={compte(ed.docValidity, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)} disabled={!dateValide(ed.docDate)}
      enErreur={frappe !== null && jours < 1} value={frappe ?? finDeValidite(ed.docDate, ed.docValidity)}
      onChange={({ target: { value } }) => {
        setFrappe(value)
        const choisis = dateValide(value) ? joursEntre(ed.docDate, value) : 0
        if (choisis >= 1) ed.setDocValidity(choisis)
      }}
      onBlur={() => setFrappe(null)}
    />
  )
}

/** Échéance d'une facture : celle que le PDF imprime, d'après le délai de la section Paiement. Elle ne se choisit pas ici. */
function Echeance() {
  const { ed, documents, lecture } = useCadre()
  const { isPt, tx } = useTextes()
  // Facture émise : l'échéance de la liste des factures, qui lit aussi celle que d'anciens documents gardent à part.
  const enregistree = lecture ? documents.find(({ id }) => id === ed.docId) : undefined
  const [facture] = documentsLisibles([enregistree ?? { docDate: ed.docDate, paymentDelay: ed.paymentDelay }])
  const jour = echeanceImprimee(facture)
  const nom = <>{isPt ? 'Vencimento' : 'Échéance'} <Lock className="i" aria-hidden="true" /></>
  const commun = {
    libelle: nom, icone: CalendarClock, couleur: 'a', readOnly: true,
    title: isPt ? `Calculado a partir do prazo de pagamento: ${tx(ed.paymentDelay)}` : `Calculée d'après le délai de paiement : ${ed.paymentDelay}`,
  } as const
  // Un délai sans date (« à convenir ») se lit tel quel, comme au PDF.
  return jour === null ? <Champ {...commun} value={tx(ed.paymentDelay)} /> : <Champ {...commun} type="date" value={cleDate(jour)} />
}

const UNITES = [['ouvres', 'jours ouvrés'], ['calendaires', 'jours calendaires'], ['semaines', 'semaines'], ['mois', 'mois']] as const

function DelaiDExecution() {
  const { ed, lecture } = useCadre()
  const { isPt, tx } = useTextes()
  const libelle = tx("Délai d'exécution")
  const delaiEcrit = (nombre: number): string => formatDelaiExecution(nombre, ed.executionDelayType, isPt ? 'pt' : 'fr')
  if (!lecture) {
    return (
      <ChampNombre
        libelle={libelle} requis icone={Timer} couleur="b" entier min={0} zeroVide exemple={`${isPt ? 'Ex.: ' : 'Ex.\u00a0: '}${delaiEcrit(7)}`}
        valeur={ed.executionDelayDays} changer={(jours) => ed.setExecutionDelayDays(jours ?? 0)}
      />
    )
  }
  return <Champ libelle={libelle} icone={Timer} couleur="b" readOnly value={ed.executionDelayDays > 0 ? delaiEcrit(ed.executionDelayDays) : ''} placeholder={inviteDuChamp(lecture, isPt)} />
}

function UniteDuDelai() {
  const { ed } = useCadre()
  const { isPt, tx } = useTextes()
  return (
    <Champ genre="liste" libelle={isPt ? 'Unidade do prazo' : 'Unité du délai'} icone={Layers} couleur="v" value={ed.executionDelayType} onChange={(e) => ed.setExecutionDelayType(e.target.value)}>
      {UNITES.map(([unite, nom]) => <option key={unite} value={unite}>{tx(nom)}</option>)}
    </Champ>
  )
}

/** Rappels de la section : la date qui peut rester vide, et la rétractation d'un consommateur, que la loi portugaise n'accorde pas aux travaux. */
function Rappels() {
  const { ed } = useCadre()
  const { tx, enPortugal } = useTextes()
  const devis = ed.docType === 'devis'
  const consommateur = devis && !enPortugal && ed.clientSiret.trim() === ''
  return (
    <p className="cap ft-sub">
      <b>{devis ? tx('Début du chantier') : tx('Date de prestation')}</b> {tx('(optionnel — si vide : « À convenir » sur le PDF)')}
      {consommateur && (
        <><br /><b>{tx('Droit de rétractation 14 jours inclus')}</b> {tx('Contrat hors établissement (domicile du client, chantier, démarchage, à distance) — Mention obligatoire art. L. 221-18 C. conso.')}</>
      )}
    </p>
  )
}

/** Dates et délai du document. */
export function Dates() {
  const { ed, lecture } = useCadre()
  const { isPt, tx } = useTextes()
  const devis = ed.docType === 'devis'
  const prestation = isPt ? 'Data da prestação' : 'Date de la prestation'
  return (
    <Section cle="document" titre={isPt ? 'INFORMAÇÕES DO DOCUMENTO' : 'INFORMATIONS DU DOCUMENT'}>
      <div className="oc-g4">
        <ChampDate libelle={tx("Date d'émission")} requis icone={CalendarDays} couleur="b" valeur={ed.docDate} changer={ed.setDocDate} />
        {devis ? <Validite /> : <Echeance />}
        <DelaiDExecution />
        <ChampDate
          libelle={devis ? tx('Début du chantier') : prestation} icone={CalendarDays} couleur="b"
          valeur={ed.prestationDate} changer={ed.setPrestationDate}
        />
        {!lecture && <UniteDuDelai />}
      </div>
      {!lecture && <Rappels />}
    </Section>
  )
}
