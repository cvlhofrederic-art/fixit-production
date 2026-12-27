'use client'

import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CalendarDays, CircleCheck, Euro, Layers, ShieldCheck, Timer } from 'lucide-react'
import { toast } from 'sonner'
import type { ConditionsDuPro } from '@/hooks/dashboard/useConditionsIntervention'
import { DELAI_VISITE_MAX, formaterDelaiVisite, UNITES_DELAI_VISITE, type UniteDelaiVisite } from '@/lib/conditions-intervention'
import { dateDansTroisAns, type ErreurFormulaireConditions, type FormulaireConditions } from '@/lib/conditions-intervention-formulaire'
import { messageDeLIssue } from '@/lib/conditions-intervention-messages'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from './Champ'
import { apercuDeLaSaisie, phrasesDesConditions } from './conditions'
import { apostropheDroite } from './formats'

interface CarteConditionsProps {
  conditions: ConditionsDuPro
  /** Faux : ce compte ne modifie pas la fiche de sa société. */
  modifiable: boolean
}

/** Délais proposés d'un seul geste ; tout autre se compose dessous. */
const DELAIS_COURANTS: ReadonlyArray<{ valeur: number; unite: UniteDelaiVisite }> = [
  { valeur: 24, unite: 'heures' }, { valeur: 48, unite: 'heures' }, { valeur: 72, unite: 'heures' }, { valeur: 1, unite: 'semaines' },
]
const AUTRE = 'autre'
const cleDuDelai = (valeur: number | string, unite: UniteDelaiVisite): string => `${valeur}-${unite}`

/** Conditions d'intervention de la société : le même enregistrement que dans Mon profil. */
export default function CarteConditions({ conditions, modifiable }: Readonly<CarteConditionsProps>) {
  const isPt = useLocale() === 'pt'
  const { formulaire, pret, lectureImpossible, enregistrement, aujourdhui, enregistrer, relire } = conditions
  const cadre = useRef<HTMLFormElement>(null)
  const idTitre = useId()
  const [enFaute, setEnFaute] = useState<ErreurFormulaireConditions>()
  const ouvert = modifiable && pret && !lectureImpossible

  const modifier: ConditionsDuPro['modifier'] = (cle, valeur) => {
    setEnFaute(undefined)
    conditions.modifier(cle, valeur)
  }
  const refuser = (erreur: ErreurFormulaireConditions) => {
    setEnFaute(erreur)
    toast.warning(apostropheDroite(messageDeLIssue({ issue: 'saisie', erreur }, isPt)))
    cadre.current?.querySelector<HTMLElement>(`[name="${erreur}"]`)?.focus()
  }
  const envoyer = async () => {
    if (enregistrement) return
    // Un nombre ou une date mal tapés (« 12e ») arrivent vides, comme un champ laissé libre : le navigateur, lui, le sait.
    const malRempli = Array.from(cadre.current?.querySelectorAll('input') ?? []).find(({ validity }) => validity.badInput || validity.valueMissing)
    if (malRempli) { refuser(malRempli.name as ErreurFormulaireConditions); return }
    const issue = await enregistrer()
    if (issue.issue === 'saisie') refuser(issue.erreur)
    else if (issue.issue === 'enregistrées') toast.success(apostropheDroite(messageDeLIssue(issue, isPt)))
    else if (issue.issue !== 'fermé') toast.error(apostropheDroite(messageDeLIssue(issue, isPt)))
  }
  const surEnvoi = (e: FormEvent) => {
    e.preventDefault()
    if (ouvert) void envoyer()
  }

  const champs = { formulaire, modifier, enFaute, desactive: !ouvert, isPt }
  const phrases = phrasesDesConditions(apercuDeLaSaisie(formulaire, aujourdhui), aujourdhui, isPt)
  return (
    <form className="card pf-card cd-card" aria-labelledby={idTitre} noValidate ref={cadre} onSubmit={surEnvoi}>
      <h2 className="oc-h" id={idTitre}>{isPt ? 'Condições de intervenção' : "Conditions d'intervention"}</h2>
      <Visite {...champs} />
      <DebutEtRapport {...champs} aujourdhui={aujourdhui} />
      {lectureImpossible || !pret ? <NonLues relire={relire} isPt={isPt} /> : phrases.length > 0 && (
        <ul className="cd-prev">{phrases.map((phrase) => <li key={phrase}><CircleCheck className="i" aria-hidden="true" />{phrase}</li>)}</ul>
      )}
      {ouvert && (
        <div><button type="submit" className="btn btn-y" aria-disabled={enregistrement} aria-busy={enregistrement}>{libelleDuBouton(enregistrement, isPt)}</button></div>
      )}
    </form>
  )
}

function libelleDuBouton(enregistrement: boolean, isPt: boolean): string {
  if (enregistrement) return isPt ? 'A guardar…' : 'Enregistrement…'
  return isPt ? 'Guardar as condições' : 'Enregistrer les conditions'
}

/** Lecture en échec, ou trop longue. Enregistrer un formulaire vide effacerait les conditions que l'on n'a pas pu lire : il reste fermé. */
function NonLues({ relire, isPt }: Readonly<{ relire: () => void; isPt: boolean }>) {
  return (
    <>
      <p className="cap bad" role="alert">{isPt ? 'Não foi possível ler as condições: não podem ser alteradas por agora.' : "Les conditions n'ont pas pu être lues : elles ne peuvent pas être modifiées pour l'instant."}</p>
      <div><button type="button" className="btn" onClick={relire}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>
    </>
  )
}

interface ChampsProps {
  formulaire: FormulaireConditions
  modifier: ConditionsDuPro['modifier']
  enFaute?: ErreurFormulaireConditions
  desactive: boolean
  isPt: boolean
}

const Rangee = ({ children }: Readonly<{ children: ReactNode }>) => <div className="oc-g2">{children}</div>

/** Délai et prix de la visite ; un délai peu courant et le prix se saisissent dessous. */
function Visite(champs: Readonly<ChampsProps>) {
  const { formulaire, modifier, desactive, isPt } = champs
  const [autre, setAutre] = useState(false)
  const { delaiValeur, delaiUnite, visite } = formulaire
  const cle = cleDuDelai(delaiValeur, delaiUnite)
  const courant = DELAIS_COURANTS.some(({ valeur, unite }) => cleDuDelai(valeur, unite) === cle)
  const compose = autre || (delaiValeur !== '' && !courant)

  const choisirLeDelai = (choix: string) => {
    setAutre(choix === AUTRE)
    if (choix === AUTRE) return
    const retenu = DELAIS_COURANTS.find(({ valeur, unite }) => cleDuDelai(valeur, unite) === choix)
    modifier('delaiValeur', retenu ? String(retenu.valeur) : '')
    if (retenu) modifier('delaiUnite', retenu.unite)
  }
  const choixVide = isPt ? 'Não indicar' : 'Ne pas indiquer'
  const delaiAffiche = delaiValeur === '' ? '' : cle
  return (
    <>
      <Rangee>
        <Champ
          genre="liste" icone={Timer} couleur="b" libelle={isPt ? 'Prazo de visita' : 'Délai de visite'} disabled={desactive}
          value={compose ? AUTRE : delaiAffiche} onChange={(e) => choisirLeDelai(e.target.value)}
        >
          {DELAIS_COURANTS.map((delai) => <option key={delai.valeur} value={cleDuDelai(delai.valeur, delai.unite)}>{formaterDelaiVisite(delai, isPt ? 'pt' : 'fr')}</option>)}
          <option value={AUTRE}>{isPt ? 'Outro prazo' : 'Autre délai'}</option>
          <option value="">{choixVide}</option>
        </Champ>
        <Champ
          genre="liste" icone={Layers} couleur="v" libelle={isPt ? 'Visita' : 'Visite'} disabled={desactive}
          value={visite} onChange={(e) => modifier('visite', e.target.value as FormulaireConditions['visite'])}
        >
          <option value="gratuite">{isPt ? 'Gratuita' : 'Gratuite'}</option>
          <option value="payante">{isPt ? 'Paga' : 'Payante'}</option>
          <option value="">{choixVide}</option>
        </Champ>
      </Rangee>
      {compose && <DelaiCompose {...champs} />}
      {visite === 'payante' && <PrixDeLaVisite {...champs} />}
    </>
  )
}

const UNITES: Readonly<Record<UniteDelaiVisite, { pt: string; fr: string }>> = {
  heures: { pt: 'Horas', fr: 'Heures' }, jours: { pt: 'Dias', fr: 'Jours' }, semaines: { pt: 'Semanas', fr: 'Semaines' },
}

function DelaiCompose({ formulaire, modifier, enFaute, desactive, isPt }: Readonly<ChampsProps>) {
  return (
    <Rangee>
      <Champ
        required name="delai" type="number" min={1} max={DELAI_VISITE_MAX} step={1} inputMode="numeric" icone={Timer} couleur="b" enErreur={enFaute === 'delai'}
        libelle={isPt ? 'Visita no prazo de' : 'Visite sous'} disabled={desactive} value={formulaire.delaiValeur} onChange={(e) => modifier('delaiValeur', e.target.value)}
      />
      <Champ
        genre="liste" icone={Timer} couleur="b" libelle={isPt ? 'Unidade' : 'Unité'} disabled={desactive}
        value={formulaire.delaiUnite} onChange={(e) => modifier('delaiUnite', e.target.value as UniteDelaiVisite)}
      >
        {UNITES_DELAI_VISITE.map((unite) => <option key={unite} value={unite}>{UNITES[unite][isPt ? 'pt' : 'fr']}</option>)}
      </Champ>
    </Rangee>
  )
}

function PrixDeLaVisite({ formulaire, modifier, enFaute, desactive, isPt }: Readonly<ChampsProps>) {
  return (
    <div className="cd-pg">
      <Rangee>
        <Champ
          name="prix" inputMode="decimal" icone={Euro} couleur="g" enErreur={enFaute === 'prix'} disabled={desactive}
          libelle={isPt ? 'Valor da visita (€, IVA incluído)' : 'Montant de la visite (€, TVA incluse)'}
          value={formulaire.prix} onChange={(e) => modifier('prix', e.target.value)}
        />
        <label className="ck-c cd-ds">
          <input type="checkbox" checked={formulaire.deduite} disabled={desactive} onChange={(e) => modifier('deduite', e.target.checked)} />
          <TexteDeduction isPt={isPt} />
        </label>
      </Rangee>
    </div>
  )
}

function TexteDeduction({ isPt }: Readonly<{ isPt: boolean }>) {
  return (
    <span>
      <b>{isPt ? 'Descontado no valor da obra' : 'Déduit du montant des travaux'}</b>
      <small>{isPt ? 'se o orçamento for aceite' : 'si le devis est accepté'}</small>
    </span>
  )
}

/** Sans date, un choix apparaît dessous : tout de suite, ou rien d'indiqué. */
function DebutEtRapport({ formulaire, modifier, enFaute, desactive, isPt, aujourdhui }: Readonly<ChampsProps & { aujourdhui: string }>) {
  const { debutMode, debutDate, rapport } = formulaire
  // Une date à moitié tapée est vide elle aussi : le choix n'apparaît pas pendant la frappe.
  const [enFrappe, setEnFrappe] = useState(false)
  const changerLaDate = (e: { target: HTMLInputElement }) => {
    const { value, validity } = e.target
    setEnFrappe(validity.badInput)
    modifier('debutDate', value)
    modifier('debutMode', value || validity.badInput ? 'date' : '')
  }
  // Le navigateur ne signale pas une date à moitié tapée que l'on efface : on regarde en quittant le champ.
  const quitterLaDate = (e: { target: HTMLInputElement }) => { if (enFrappe) changerLaDate(e) }
  const sansDate = debutMode !== 'date'
  const autresChoix = isPt ? 'Apague a data para escolher «De imediato» ou não indicar nada' : 'Effacez la date pour choisir « Dès maintenant » ou ne rien indiquer'
  return (
    <>
      <Rangee>
        <Champ
          name="date" type="date" min={aujourdhui} max={dateDansTroisAns(aujourdhui)} icone={CalendarDays} couleur="b" enErreur={enFaute === 'date'} disabled={desactive}
          libelle={isPt ? 'Disponível para iniciar a obra a partir de' : 'Disponible pour démarrer les travaux à partir du'}
          title={autresChoix} aide={enFaute === 'date' && autresChoix}
          value={sansDate ? '' : debutDate} onChange={changerLaDate} onBlur={quitterLaDate}
        />
        <Champ
          genre="liste" icone={ShieldCheck} couleur="t" libelle={isPt ? 'Relatório técnico para a sua seguradora' : 'Rapport technique pour votre assureur'} disabled={desactive}
          value={rapport ? 'oui' : 'non'} onChange={(e) => modifier('rapport', e.target.value === 'oui')}
        >
          <option value="oui">{isPt ? 'Sim' : 'Oui'}</option>
          <option value="non">{isPt ? 'Não' : 'Non'}</option>
        </Champ>
      </Rangee>
      {sansDate && !enFrappe && (
        <Rangee>
          <Champ
            genre="liste" icone={CalendarDays} couleur="b" libelle={isPt ? 'Sem data' : 'Sans date'} disabled={desactive}
            value={debutMode} onChange={(e) => modifier('debutMode', e.target.value as FormulaireConditions['debutMode'])}
          >
            <option value="immediat">{isPt ? 'De imediato' : 'Dès maintenant'}</option>
            <option value="">{isPt ? 'Não indicar' : 'Ne pas indiquer'}</option>
          </Champ>
        </Rangee>
      )}
    </>
  )
}
