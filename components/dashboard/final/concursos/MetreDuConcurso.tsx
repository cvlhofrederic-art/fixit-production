'use client'

import { useLayoutEffect, useRef } from 'react'
import { ArrowLeft, Download } from 'lucide-react'
import { toast } from 'sonner'
import type { Concursos } from '@/hooks/dashboard/useConcursos'
import { dateDeCle } from '@/lib/agenda/dates'
import { numeroDuProchainLot, referenceDuConcurso, STATUTS_CONCURSO, taxeDuPays, type ConcursoLu, type StatutConcurso } from '@/lib/btp/concursos'
import { somme } from '@/lib/btp/painel'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { EcranFinal, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, INSECABLE, jourMoisAnnee } from '../commun/formats'
import { AjouterLot } from './AjouterLot'
import { CartesDuMetre } from './CartesDuMetre'
import { IndicateursDuMetre } from './IndicateursDuMetre'
import { nomDeLEcran, STATUTS, statutDe } from './statuts'
import { TableauDesLots } from './TableauDesLots'

interface MetreDuConcursoProps extends Pick<EntreeEcran, 'rubrique' | 'aller'>, Pick<Concursos, 'ajouterLot' | 'changerStatut' | 'exporter'> {
  concurso: ConcursoLu
  /** Pays de la société : il fixe la taxe, quelle que soit la langue. */
  pays: Country
  /** Revient à la liste. */
  retour: () => void
}

/** Métré d'un appel d'offres : ses lots chiffrés, son statut, son export. */
export function MetreDuConcurso({ concurso, pays, retour, rubrique, aller, ajouterLot, changerStatut, exporter }: Readonly<MetreDuConcursoProps>) {
  const isPt = useLocale() === 'pt'
  const boutonRetour = useRef<HTMLButtonElement>(null)
  // La ligne qui a ouvert ce métré n'est plus là : le clavier repart du bouton qui ramène à la liste, en haut de l'écran.
  useLayoutEffect(() => {
    const zone = boutonRetour.current?.closest('.v5-ct')
    if (zone) zone.scrollTop = 0
    boutonRetour.current?.focus({ preventScroll: true })
  }, [])

  const { id, titre, client, dateRemise, lots, total } = concurso
  const { nom, ton } = statutDe(concurso, isPt)
  const taxe = taxeDuPays(pays)
  const totalTaxeComprise = somme([total * (1 + taxe.taux)])
  const date = dateRemise ? jourMoisAnnee(dateDeCle(dateRemise)) : ABSENT
  const reference = referenceDuConcurso(id)
  const metre = isPt ? 'Mapa de quantidades:' : `Métré${INSECABLE}:`
  return (
    <EcranFinal>
      <EnTeteEcran
        titre={`${metre} ${titre || ABSENT}`} suite={<Statut ton={ton}>{nom}</Statut>}
        sousTitre={<span style={couperUnMotLong(client)}>{`${reference} · ${client || ABSENT} · ${isPt ? 'entrega' : 'remise le'} ${date}`}</span>}
        rubrique={rubrique} aller={aller} parent={{ nom: nomDeLEcran(isPt), vers: 'dpgf', aller: retour }}
        actions={(
          <>
            <button type="button" className="btn" ref={boutonRetour} onClick={retour}><ArrowLeft className="i" aria-hidden="true" />{isPt ? 'Voltar' : 'Retour'}</button>
            <button type="button" className="btn" onClick={() => exporter(concurso, pays, isPt)}><Download className="i" aria-hidden="true" />{isPt ? 'Exportar' : 'Exporter'}</button>
          </>
        )}
      />
      <IndicateursDuMetre concurso={concurso} totalTaxeComprise={totalTaxeComprise} />
      <ChoixDuStatut concurso={concurso} changerStatut={changerStatut} />
      <TableauDesLots concurso={concurso} taxe={taxe} totalTaxeComprise={totalTaxeComprise}>
        <AjouterLot propose={numeroDuProchainLot(lots)} ajouter={(lot) => ajouterLot(id, lot)} />
      </TableauDesLots>
      <CartesDuMetre concurso={concurso} />
    </EcranFinal>
  )
}

/** Les quatre statuts, dans les deux sens. Celui qui est choisi à l'écran ne change qu'une fois enregistré. */
function ChoixDuStatut({ concurso: { id, statut: actuel }, changerStatut }: Readonly<{ concurso: ConcursoLu; changerStatut: Concursos['changerStatut'] }>) {
  const isPt = useLocale() === 'pt'
  const enCours = useRef(false)
  const nomDe = (statut: StatutConcurso) => STATUTS[statut][isPt ? 'pt' : 'fr'].toLowerCase()
  const choisir = async (statut: StatutConcurso) => {
    if (enCours.current || statut === actuel) return
    enCours.current = true
    const enregistre = await changerStatut(id, statut)
    enCours.current = false
    // Un refus est déjà expliqué par un message.
    if (!enregistre) return
    const reference = referenceDuConcurso(id)
    toast.success(isPt ? `${reference}: estado «${nomDe(statut)}» guardado` : `${reference} : statut « ${nomDe(statut)} » enregistré`)
  }
  return (
    <div className="co-est" role="group" aria-label={isPt ? 'Estado do concurso' : "Statut de l'appel d'offres"}>
      {STATUTS_CONCURSO.map((statut) => (
        <button key={statut} type="button" className={statut === actuel ? 'chip on' : 'chip'} aria-pressed={statut === actuel} onClick={() => void choisir(statut)}>
          {nomDe(statut)}
        </button>
      ))}
    </div>
  )
}
