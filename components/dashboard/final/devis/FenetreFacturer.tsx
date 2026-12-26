'use client'

import { useId } from 'react'
import { CalendarDays, ReceiptText, Wallet, type LucideIcon } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import type { DevisSuivi } from '@/lib/btp/devis'
import { Champ } from '../commun/Champ'
import { ChampsDAcompte } from '../commun/ChampsDAcompte'
import { classes, COUPER, couperUnMotLong } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { ABSENT, euros, INSECABLE, jourMoisAnnee, pourcent } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { horsTaxes } from './libelles'
import { dansLaLangue, useFacturerUnDevis, type ActionsDeFacturation, type Facturer, type GenreAEmettre } from './useFacturerUnDevis'

interface FenetreFacturerProps {
  devis: DevisSuivi
  actions: ActionsDeFacturation
  fermer: () => void
}

/** « Facturer » : la facture totale du devis, ou un acompte selon son échéancier, émis tout de suite avec leur numéro. */
export function FenetreFacturer({ devis: { doc, objet, client, montant }, actions, fermer }: Readonly<FenetreFacturerProps>) {
  const facturer = useFacturerUnDevis(doc, actions, fermer)
  const isPt = facturer.langue === 'pt'
  const { icone, teinte } = metierDe(objet)
  return (
    <Fenetre
      icone={ReceiptText} couleur="g" ecran={isPt ? 'Orçamentos' : 'Devis'} titre={<>{isPt ? 'Faturar' : 'Facturer'} <span className="nb">{doc.docNumber}</span></>}
      action={isPt ? 'Emitir a fatura' : 'Émettre la facture'} erreur={facturer.refus?.message} fermer={fermer} valider={facturer.emettre}
    >
      <div className="jn-cx">
        <Tuile icone={icone} teinte={teinte} grande />
        <span className="c2"><b style={couperUnMotLong(objet)}>{objet || ABSENT}</b><small style={couperUnMotLong(client)}>{client}</small></span>
        <span className="jn-v">{horsTaxes(euros(montant), isPt)}</span>
      </div>
      <FinDuChantier facturer={facturer} isPt={isPt} />
      <ChoixDuDocument facturer={facturer} isPt={isPt} />
      <Echeances facturer={facturer} isPt={isPt} />
    </Fenetre>
  )
}

interface PartieProps {
  facturer: Facturer
  isPt: boolean
}

function FinDuChantier({ facturer: { dateFin, borne, refus, choisirDate, ...suite }, isPt }: Readonly<PartieProps>) {
  const aide = useId()
  const { texte, alerte } = consigneDeLaDate({ dateFin, borne, ...suite }, isPt)
  return (
    <>
      <Champ
        libelle={isPt ? 'Obra concluída em' : 'Chantier terminé le'} icone={CalendarDays} couleur="b" type="date" min={borne?.date} aria-describedby={aide}
        value={dateFin} enErreur={refus?.champ === 'date'} onChange={(e) => choisirDate(e.target.value)}
      />
      <p className={classes('cap oc-cmsg', alerte && 'bad')} id={aide}>{texte}</p>
    </>
  )
}

/** Ce que la date saisie permet. */
function consigneDeLaDate({ dateFin, borne, pasCommence, aujourdhui }: Pick<Facturer, 'dateFin' | 'borne' | 'pasCommence' | 'aujourdhui'>, isPt: boolean) {
  const limite = borne && jourMoisAnnee(dateDeCle(borne.date))
  if (pasCommence) {
    return { texte: isPt ? `A obra começa a ${limite}: por agora, só uma fatura de adiantamento.` : `Le chantier commence le ${limite} : pour l'instant, uniquement une facture d'acompte.` }
  }
  if (dateFin > aujourdhui) {
    return {
      alerte: true,
      texte: isPt
        ? 'Data futura: a obra ainda não está concluída. Proponho uma fatura de adiantamento.'
        : "Date future : le chantier n'est pas encore terminé. Je propose une facture d'acompte.",
    }
  }
  if (borne === null) return { texte: isPt ? 'Hoje por omissão.' : "Aujourd'hui par défaut." }
  if (borne.motif === 'fin_avant_debut') return { texte: isPt ? `Nunca antes do início da obra (${limite}).` : `Jamais avant le début du chantier (${limite}).` }
  return { texte: isPt ? `Nunca antes da data do orçamento (${limite}).` : `Jamais avant la date du devis (${limite}).` }
}

/** La facture totale dit son montant avant de partir ; si elle ne peut pas partir, pourquoi. */
function detailDeLaTotale({ totale, acomptes, langue }: Facturer): string {
  const isPt = langue === 'pt'
  if (!totale.ok) return dansLaLangue(totale.message, langue)
  const montant = horsTaxes(euros(totale.totalHtCents / 100), isPt)
  const phrase = isPt ? `Emitida diretamente com as linhas do orçamento: ${montant}` : `Émise directement avec les lignes du devis : ${montant}`
  if (acomptes.numeros.length === 0) return phrase
  const deduits = `${acomptes.numeros.join(', ')} · ${euros(acomptes.montant)}`
  return isPt ? `${phrase} (adiantamentos já faturados deduzidos: ${deduits})` : `${phrase} (acomptes déjà facturés déduits : ${deduits})`
}

interface Option {
  id: GenreAEmettre
  /** Lue par la feuille : les échéances pâlissent sous « total ». */
  valeur: 'total' | 'adi'
  icone: LucideIcon
  teinte: 'g' | 'a'
  titre: string
  detail: string
}

function ChoixDuDocument({ facturer, isPt }: Readonly<PartieProps>) {
  const groupe = useId()
  const options: readonly Option[] = [
    { id: 'totale', valeur: 'total', icone: ReceiptText, teinte: 'g', titre: isPt ? 'Fatura total' : 'Facture totale', detail: detailDeLaTotale(facturer) },
    {
      id: 'acompte', valeur: 'adi', icone: Wallet, teinte: 'a', titre: isPt ? 'Fatura de adiantamento' : "Facture d'acompte",
      detail: isPt ? 'Uma percentagem, segundo o escalonamento do orçamento' : "Un pourcentage, selon l'échéancier du devis",
    },
  ]
  return options.map(({ id, valeur, icone, teinte, titre, detail }) => (
    <label className="oc-opt jn-op" key={id}>
      <input type="radio" name={groupe} value={valeur} checked={facturer.genre === id} onChange={() => facturer.choisirGenre(id)} />
      <Tuile icone={icone} teinte={teinte} grande />
      <span><b>{titre}</b><small>{detail}</small></span>
    </label>
  ))
}

/** L'échéance proposée est déjà cochée quand « Facture totale » l'est aussi : la cliquer ne change rien pour le navigateur, mais la choisit. */
const auClic = (choisir: () => void) => ({ onChange: choisir, onClick: choisir })

/** Échéances du devis, chacune avec le montant de l'acompte qui partirait. Une échéance déjà émise se reprend, après un avoir par exemple. */
function Echeances({ facturer, isPt }: Readonly<PartieProps>) {
  const groupe = useId()
  const { etapes, acomptes, part, pourcentage, montantSaisi, refus, saisie } = facturer
  return (
    <div className="oc-adi" role="radiogroup" aria-label={isPt ? 'Parte a faturar' : 'Part à facturer'}>
      {etapes.map((etape, i) => {
        const emise = acomptes.ordres.includes(etape.ordre)
        return (
          // Deux étapes d'un vieux devis peuvent porter le même rang.
          <label className={classes('oc-chk jn-ec', emise && 'ja')} key={`${etape.ordre}-${i}`}>
            <input type="radio" name={groupe} checked={part === i} {...auClic(() => facturer.choisirPart(i))} />
            <em className="jn-pc">{pourcent(etape.pourcentage).replace('%', `${INSECABLE}%`)}</em>
            <span style={COUPER}>{facturer.nomDeLEtape(etape)}</span>
            {emise && <span className="st ok">{isPt ? 'Já emitido' : 'Déjà émise'}</span>}
            <b>{horsTaxes(euros(facturer.montantDe(etape.pourcentage)), isPt)}</b>
          </label>
        )
      })}
      <label className="oc-chk jn-ec">
        <input type="radio" name={groupe} checked={part === 'autre'} {...auClic(() => facturer.choisirPart('autre'))} />
        {isPt ? 'Outra percentagem' : 'Autre pourcentage'}
        <input
          id="oc-fpx" type="number" min="1" max="100" step="any" inputMode="decimal" placeholder="%" aria-label={isPt ? 'Percentagem' : 'Pourcentage'}
          aria-invalid={refus?.champ === 'part' || undefined} value={pourcentage} onChange={(e) => facturer.saisirPourcentage(e.target.value)}
        />
        %
        {montantSaisi !== null && <b style={{ marginLeft: 'auto' }}>{horsTaxes(euros(montantSaisi), isPt)}</b>}
      </label>
      {part === 'autre' && <div className="oc-g2"><ChampsDAcompte saisie={saisie} essaye={refus !== null} /></div>}
    </div>
  )
}
