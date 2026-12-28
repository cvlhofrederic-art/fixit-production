'use client'

import { useId, type FormEvent } from 'react'
import { CircleCheck, Eye } from 'lucide-react'
import { isValidIban, type PaiementDuPro, type PaymentMode, type ReglagesDePaiement } from '@/hooks/dashboard/useModesDePaiement'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { COUPER } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { phraseDuManque } from '../commun/manque'
import { BoutonEnregistrer, NonLu } from './Boutons'
import { dansSaLangue, dire } from './messages'
import { modeDecrit } from './modes'

/** Moyens de paiement imprimés sur les devis et les factures. */
export default function Paiement({ paiement, pays, modifiable }: Readonly<{ paiement: PaiementDuPro; pays: Country; modifiable: boolean }>) {
  const isPt = useLocale() === 'pt'
  const idTitre = useId()
  const { reglages, enregistres, saving, illisible, modifier, updateMode, enregistrer, relire } = paiement
  // Le serveur ne lit pas les moyens de paiement à qui n'imprime pas de document : pas de carte, plutôt qu'une carte vide.
  if (illisible && !modifiable) return null

  const surEnvoi = async (e: FormEvent) => {
    e.preventDefault()
    // Sans bouton, un formulaire part encore par Entrée depuis son seul champ, même en lecture seule.
    if (modifiable && !saving) dire(dansSaLangue(await enregistrer(), isPt))
  }
  const { paiement_modes: modes, paiement_mention_devis: surDevis, paiement_mention_facture: surFactures } = reglages
  return (
    <form className="card pf-card" aria-labelledby={idTitre} noValidate onSubmit={(e) => { void surEnvoi(e) }}>
      <h2 className="oc-h" id={idTitre}>{isPt ? 'Informações de pagamento' : 'Informations de paiement'}</h2>
      {illisible && <NonLu relire={relire} texte={isPt ? 'Não foi possível ler as informações de pagamento: não podem ser alteradas por agora.' : "Les informations de paiement n'ont pas pu être lues : elles ne peuvent pas être modifiées pour l'instant."} />}
      {!illisible && !enregistres && <p className="cap" role="status">{phraseDuManque('non lue', isPt)}</p>}
      {!illisible && enregistres && (
        <>
          {modes.map((mode, rang) => <Mode key={mode.type} mode={mode} pays={pays} modifiable={modifiable} changer={(changements) => updateMode(rang, changements)} isPt={isPt} />)}
          <Mention coche={surDevis} modifiable={modifiable} libelle={isPt ? 'Mostrar nos orçamentos' : 'Afficher sur les devis'} changer={(coche) => modifier({ paiement_mention_devis: coche })} />
          <Mention coche={surFactures} modifiable={modifiable} libelle={isPt ? 'Mostrar nas faturas' : 'Afficher sur les factures'} changer={(coche) => modifier({ paiement_mention_facture: coche })} />
          <ApercuDuDocument modes={modes} isPt={isPt} />
          {modifiable && <div><BoutonEnregistrer enCours={saving} libelle={isPt ? 'Guardar os meios de pagamento' : 'Enregistrer les moyens de paiement'} /></div>}
        </>
      )}
    </form>
  )
}

/** L'IBAN et le BIC s'écrivent en capitales. */
const EN_CAPITALES = new Set(['iban', 'bic'])

interface ModeProps {
  mode: PaymentMode
  pays: Country
  modifiable: boolean
  changer: (changements: Partial<PaymentMode>) => void
  isPt: boolean
}

function Mode({ mode, pays, modifiable, changer, isPt }: Readonly<ModeProps>) {
  const decrit = modeDecrit(mode.type)
  if (!decrit) return null
  const langue = isPt ? 'pt' : 'fr'
  const champs = decrit.champs.map(({ cle, libelle, icone, couleur, exemple, aide }) => (
    <Champ
      key={cle} icone={icone} couleur={couleur} libelle={libelle[langue]} placeholder={exemple?.(pays, isPt)} readOnly={!modifiable} type={cle === 'lien' ? 'url' : 'text'}
      value={mode[cle] ?? ''} onChange={(e) => changer({ [cle]: EN_CAPITALES.has(cle) ? e.target.value.toUpperCase() : e.target.value })}
      aide={cle === 'iban' ? doute(mode.iban, isPt) : aide?.[langue]}
    />
  ))
  return (
    <div className="pf-pm">
      <label className="ck-c pf-l">
        <input type="checkbox" checked={Boolean(mode.actif)} disabled={!modifiable} onChange={(e) => changer({ actif: e.target.checked })} />
        <Tuile icone={decrit.icone} teinte={decrit.couleur} />
        <span><b>{decrit.nom[langue]}</b></span>
      </label>
      {mode.actif && champs.length > 0 && <div className="pf-pmf">{champs.length > 1 ? <div className="oc-g2">{champs}</div> : champs}</div>}
    </div>
  )
}

/** Un IBAN d'une forme inhabituelle se signale, sans empêcher d'enregistrer. */
function doute(iban: string | undefined, isPt: boolean): string | undefined {
  if (!iban || iban.replaceAll(/\s/g, '').length <= 4 || isValidIban(iban)) return undefined
  return isPt ? 'Este IBAN parece incompleto ou mal escrito.' : 'Cet IBAN semble incomplet ou mal écrit.'
}

interface MentionProps {
  coche: ReglagesDePaiement['paiement_mention_devis']
  modifiable: boolean
  libelle: string
  changer: (coche: boolean) => void
}

function Mention({ coche, modifiable, libelle, changer }: Readonly<MentionProps>) {
  return (
    <label className="ck-c pf-most pf-l">
      <input type="checkbox" checked={coche} disabled={!modifiable} onChange={(e) => changer(e.target.checked)} />
      <Tuile icone={Eye} teinte="b" />
      <span><b>{libelle}</b></span>
    </label>
  )
}

/** Ce que le client lira sous « Mode de règlement ». */
function ApercuDuDocument({ modes, isPt }: Readonly<{ modes: readonly PaymentMode[]; isPt: boolean }>) {
  const lignes = modes.filter(({ actif }) => actif).flatMap((mode) => {
    const texte = modeDecrit(mode.type)?.apercu(mode, isPt)
    return texte ? [{ type: mode.type, texte }] : []
  })
  if (lignes.length === 0) return null
  return (
    <>
      <h3 className="oc-h3">{isPt ? 'Pré-visualização no documento' : 'Aperçu sur le document'}</h3>
      <ul className="cd-prev">{lignes.map(({ type, texte }) => <li key={type}><CircleCheck className="i" aria-hidden="true" /><span style={COUPER}>{texte}</span></li>)}</ul>
    </>
  )
}
