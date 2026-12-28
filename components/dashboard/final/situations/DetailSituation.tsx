'use client'

import { useRef } from 'react'
import { Check } from 'lucide-react'
import { toast } from 'sonner'
import type { Situations } from '@/hooks/dashboard/useSituations'
import { dateDeCle } from '@/lib/agenda/dates'
import {
  cumulDeLaSituation, ETAPES_SITUATION, montantDuPoste, uniteAffichee, type ChantierSitue, type EtapeSituation, type PosteSituation, type SituationChiffree,
} from '@/lib/btp/situations'
import { useLocale } from '@/lib/i18n/context'
import { classes, COUPER } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, euros, INSECABLE, jourMoisAnnee, nombre, nomCourt, pourcent } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { COULEURS } from '../commun/traces'
import { AjouterPoste } from './AjouterPoste'
import { ETAPES, etapeDe, numeroDe } from './etapes'

interface DetailSituationProps extends Pick<Situations, 'changerEtape' | 'ajouterPoste'> {
  chantier: ChantierSitue
  /** Situation affichée, une de celles du chantier. */
  id: string
  /** « CH-001 », s'il est connu. */
  numero: string | undefined
  /** Les situations les plus anciennes manquent : le cumul du chantier serait faux. */
  coupee: boolean
  modifiable: boolean
}

/** Une situation : son étape, ce que son chantier a déjà facturé, ses postes. */
export function DetailSituation({ chantier, id, numero, coupee, modifiable, changerEtape, ajouterPoste }: Readonly<DetailSituationProps>) {
  const isPt = useLocale() === 'pt'
  const situation = chantier.situations.find((s) => s.id === id) ?? chantier.situations[0]
  const { nom: etape, ton } = etapeDe(situation, isPt)
  const { contrat } = chantier
  const infos = [
    [isPt ? 'Obra' : 'Chantier', [numero, nomCourt(chantier.nom)].filter(Boolean).join(' · ')],
    [isPt ? 'Cliente' : 'Client', situation.client],
    [isPt ? 'Data' : 'Date', situation.date && jourMoisAnnee(dateDeCle(situation.date))],
    [isPt ? 'Contrato' : 'Contrat', contrat > 0 && euros(contrat)],
  ] as const
  return (
    <article className="card am-det">
      <div className="am-dh">
        <h2>{isPt ? 'Auto de medição' : 'Situation de travaux'} {numeroDe(situation.numero, isPt)}</h2>
        <Statut ton={ton}>{etape}</Statut>
      </div>
      <dl className="am-meta">
        {/* Les deux premiers sont des noms ; une date ou un montant ne se coupe pas. */}
        {infos.map(([titre, valeur], i) => <div key={titre}><dt>{titre}</dt><dd style={i < 2 ? COUPER : undefined}>{valeur || ABSENT}</dd></div>)}
      </dl>
      <Etapes situation={situation} changerEtape={modifiable ? changerEtape : undefined} />
      {contrat > 0 && <Cumul {...cumulDeLaSituation(chantier, id)} coupee={coupee} />}
      <Postes situation={situation} />
      {modifiable && <AjouterPoste ajouter={(poste) => ajouterPoste(id, poste)} />}
    </article>
  )
}

/** Les quatre étapes, cliquables dans les deux sens. L'étape affichée ne change qu'une fois enregistrée. */
function Etapes({ situation, changerEtape }: Readonly<{ situation: SituationChiffree; changerEtape: Situations['changerEtape'] | undefined }>) {
  const isPt = useLocale() === 'pt'
  const enCours = useRef(false)
  const rang = ETAPES_SITUATION.indexOf(situation.statut)
  const choisir = async (etape: EtapeSituation) => {
    if (!changerEtape || enCours.current || etape === situation.statut) return
    enCours.current = true
    const enregistree = await changerEtape(situation.id, etape)
    enCours.current = false
    // Un refus est déjà expliqué par un message.
    if (!enregistree) return
    const numero = numeroDe(situation.numero, isPt)
    toast.success(isPt ? `Auto ${numero}: estado «${ETAPES[etape].pt}» guardado` : `Situation ${numero} : étape « ${ETAPES[etape].fr} » enregistrée`)
  }
  return (
    <ol className="am-steps" aria-label={isPt ? 'Estado do auto' : 'Statut de la situation'}>
      {ETAPES_SITUATION.map((etape, i) => {
        const actuelle = i === rang
        const faite = i < rang || (actuelle && i === ETAPES_SITUATION.length - 1)
        const { pt, fr, classe } = ETAPES[etape]
        return (
          <li key={etape} className={classes(faite && 'done', actuelle && !faite && `cur ${classe}`)}>
            <button type="button" className="am-s" aria-pressed={actuelle} disabled={!changerEtape} onClick={() => void choisir(etape)}>
              <span className="dot">{faite && <Check className="i" aria-hidden="true" />}</span><span>{isPt ? pt : fr}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

/** Facturé au chantier jusqu'à cette situation, face à son contrat. Au-delà, le vrai pourcentage, et la barre pleine en orange. */
function Cumul({ montant, part, coupee }: Readonly<{ montant: number; part: number | null; coupee: boolean }>) {
  const isPt = useLocale() === 'pt'
  if (part === null) return null
  const depasse = !coupee && part > 100
  const duContrat = `${pourcent(part)} ${isPt ? 'do contrato' : 'du contrat'}`
  return (
    <div className={classes('am-cum', !coupee && part >= 100 && (depasse ? 'av-o' : 'av-g'))}>
      <div className="am-cum-t">
        <span>{isPt ? 'Faturado acumulado' : 'Cumul facturé'}</span><b>{coupee ? ABSENT : euros(montant)}</b>
        <small>{coupee ? phraseDuManque('incomplète', isPt) : duContrat}</small>
      </div>
      {/* La feuille ne colore en orange que la barre d'un indicateur. */}
      {!coupee && <div className="meter-w"><div className="meter"><i style={{ width: `${Math.min(100, Math.max(0, part))}%`, background: depasse ? COULEURS.a : undefined }} /></div></div>}
    </div>
  )
}

type LignePoste = PosteSituation & { rang: number }

/** « 100 », « 12,50 » : deux décimales dès qu'il y en a une. */
const quantiteEcrite = (valeur: number): string => nombre(valeur, Number.isInteger(valeur) ? 0 : 2)
/** Une quantité ou un prix unitaire au millième (0,125 €) s'écrit en entier : arrondi, il ne donnerait plus le montant de sa ligne. */
const auMillieme = (valeur: number, ecrire: (valeur: number) => string, unite = ''): string =>
  (Math.round(valeur * 1000) % 10 === 0 ? ecrire(valeur) : nombre(valeur, 3) + unite)

/** Un mot si long pousserait les montants hors du tableau : lui seul se coupe. */
const MOT_SANS_FIN = /\S{25}/
const posteEcrit = (poste: string) => (MOT_SANS_FIN.test(poste) ? <span style={COUPER}>{poste}</span> : poste || ABSENT)

function Postes({ situation: { travaux, total } }: Readonly<{ situation: SituationChiffree }>) {
  const isPt = useLocale() === 'pt'
  const colonnes: readonly Colonne<LignePoste>[] = [
    { id: 'poste', titre: isPt ? 'Rubrica' : 'Poste', telephone: ['titre'], cellule: ({ poste }) => posteEcrit(poste) },
    { id: 'quantite', titre: isPt ? 'Qtd' : 'Qté', classe: 'num', telephone: ['tiers', 4], cellule: ({ quantite }) => auMillieme(quantite, quantiteEcrite) },
    { id: 'unite', titre: 'U', telephone: ['tiers', 5], cellule: ({ unite }) => uniteAffichee(unite, isPt) },
    { id: 'prix', titre: 'P.U. €', classe: 'num', telephone: ['tiers', 6], cellule: ({ prixUnit }) => auMillieme(prixUnit, euros, `${INSECABLE}€`) },
    { id: 'avancement', titre: 'Av. %', classe: 'num', telephone: ['moitie', 7], cellule: ({ avancement }) => `${quantiteEcrite(avancement)}${INSECABLE}%` },
    { id: 'montant', titre: isPt ? 'Montante €' : 'Montant €', classe: 'num', telephone: ['moitie', 8], total: euros(total), cellule: (poste) => euros(montantDuPoste(poste)) },
  ]
  return (
    <TableauAdaptatif
      libelle={isPt ? 'Rubricas' : 'Postes'} className="tbl am-tbl" colonnes={colonnes} lignes={travaux.map((poste, rang) => ({ ...poste, rang }))} cleDe={({ rang }) => rang}
      libelleTotal={isPt ? 'Total do auto' : 'Total de la situation'} vide={isPt ? 'Sem rubricas' : 'Aucun poste'}
    />
  )
}
