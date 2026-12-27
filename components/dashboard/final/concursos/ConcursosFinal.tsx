'use client'

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { useConcursos } from '@/hooks/dashboard/useConcursos'
import { cleDate } from '@/lib/agenda/dates'
import { bilanDesConcursos, lireConcurso, lireConcursos } from '@/lib/btp/concursos'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { donneeOuManque, estManque, phraseDuManque } from '../commun/manque'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useRetourFerme } from '../commun/useRetourFerme'
import { CartesConcursos } from './CartesConcursos'
import { IndicateursConcursos } from './IndicateursConcursos'
import { ListeDesConcursos, type Retour } from './ListeDesConcursos'
import { MetreDuConcurso } from './MetreDuConcurso'
import NouveauConcurso, { type SaisieDuConcurso } from './NouveauConcurso'
import { nomDeLEcran } from './statuts'

/** Une remise se prépare d'habitude en trois semaines. */
const JOURS_PROPOSES = 21

function saisieVide(): SaisieDuConcurso {
  const jour = new Date()
  jour.setDate(jour.getDate() + JOURS_PROPOSES)
  return { titre: '', client: '', date: cleDate(jour), montant: '' }
}

/** Écran Appels d'offres du design final : la liste, puis le métré de celui qu'on ouvre. */
export default function ConcursosFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const { concursos, enLecture, lue, coupee, ouvert, ouvrir, creer, ajouterLot, changerStatut, exporter } = useConcursos({
    userId: artisan.id, authUserId: artisan.user_id, relireAvantEcriture: true,
  })
  const patienceEpuisee = usePatienceEpuisee()
  const [creation, setCreation] = useState(false)
  const [saisie, setSaisie] = useState(saisieVide)
  const [retour, setRetour] = useState<Retour | null>(null)

  const aujourdhui = cleDate(new Date())
  const lus = useMemo(() => lireConcursos(concursos, aujourdhui), [concursos, aujourdhui])
  const fermer = () => {
    if (!ouvert) return
    const { id } = ouvert
    setRetour((depart) => ({ id, hauteur: depart?.hauteur ?? 0 }))
    ouvrir(null)
  }
  useRetourFerme(ouvert !== null, fermer)

  if (ouvert) {
    return (
      <MetreDuConcurso
        key={ouvert.id} concurso={lireConcurso(ouvert, aujourdhui)} pays={paysDeLaSociete(artisan, isPt)} retour={fermer} rubrique={rubrique} aller={aller}
        ajouterLot={ajouterLot} changerStatut={changerStatut} exporter={exporter}
      />
    )
  }

  const montrer = (id: string, hauteur: number) => {
    setRetour({ id, hauteur })
    ouvrir(concursos.find((concurso) => concurso.id === id) ?? null)
  }
  const modifiable = droits.modifie('dpgf')
  // Une liste coupée se montre quand même ; ce sont ses totaux qui seraient faux.
  const liste = donneeOuManque(modifiable, lue, lus)
  const pret = patienceEpuisee || !enLecture
  const contenu = () => {
    if (estManque(liste)) {
      return (
        <>
          <IndicateursConcursos bilan={liste} concursos={[]} />
          <div className="card"><p className="vazio">{phraseDuManque(liste, isPt)}</p></div>
        </>
      )
    }
    const bilan = bilanDesConcursos(liste)
    return (
      <>
        {liste.length > 0 && <IndicateursConcursos bilan={coupee ? 'incomplète' : bilan} concursos={liste} />}
        <ListeDesConcursos concursos={liste} retour={retour} onOuvrir={montrer} />
        {!coupee && <CartesConcursos bilan={bilan} />}
      </>
    )
  }
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={nomDeLEcran(isPt)} sousTitre={isPt ? 'Mapas de quantidades e preços por lote' : 'Métrés et prix par lot'}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        actions={modifiable && (
          <button type="button" className="btn btn-y" onClick={() => setCreation(true)}>
            <Plus className="i" aria-hidden="true" />{isPt ? 'Novo concurso' : "Nouvel appel d'offres"}
          </button>
        )}
      />
      {pret ? contenu() : <EnLecture />}
      {creation && (
        <NouveauConcurso
          saisie={saisie} setSaisie={setSaisie} creer={creer} fermer={() => setCreation(false)}
          cree={() => { setCreation(false); setRetour(null); setSaisie(saisieVide()) }}
        />
      )}
    </EcranFinal>
  )
}
