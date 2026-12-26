'use client'

import { useMemo, type ReactNode } from 'react'
import { Plus, SquareKanban } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { douzeDerniersMois, seriesDesFactures, type FacturePainel } from '@/lib/btp/painel'
import { chiffresDesDevis } from '@/lib/btp/statistiques'
import { cartesDuPipeline } from '@/lib/documents/pipeline'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { compte, euros } from '../commun/formats'
import { donneeOuManque, estManque, phraseDuManque, type Manque } from '../commun/manque'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { Colonnes } from './Colonnes'
import { IndicateursDuPipeline } from './IndicateursDuPipeline'
import { affairesDe, deLaFamille, documentsLisibles, montantHT, totalDe, type Affaire } from './lignes'

type PipelineFinalProps = EntreeEcran & EntreeFacturation & {
  /** Ouvre un devis vierge dans l'écran Devis. */
  nouveauDevis: () => void
}

/** Écran Pipeline commercial du design final : chaque devis et chaque facture dans l'étape que dit son statut. */
export default function PipelineFinal({ rubrique, aller, nouveauDevis, ...entree }: Readonly<PipelineFinalProps>) {
  const isPt = useLocale() === 'pt'
  const { documents: recus, droits } = entree
  const jour = jourLocal(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const patienceEpuisee = usePatienceEpuisee()
  const lecture = useFacturation(entree, patienceEpuisee)
  // Calculées pendant le rendu : rangées après lui, l'écran dirait un instant « 0 affaire » à l'arrivée des documents.
  const affaires = useMemo(() => {
    const documents = documentsLisibles(recus)
    return affairesDe(cartesDuPipeline(documents, isPt, montantHT), documents, aujourdhui)
  }, [recus, isPt, aujourdhui])

  // La base ne répond pas : la copie du navigateur sert aussi à une société qui n'a encore que des devis.
  const lues = lecture.lues || (lecture.surLaCopie && recus.length > 0)
  const devis = donneeOuManque(droits.ouvre('devis'), lues, deLaFamille(affaires, 'devis'))
  const factures = donneeOuManque(droits.ouvre('factures'), lues, deLaFamille(affaires, 'factures'))
  const bilan = useMemo(() => chiffresDesDevis(recus as FacturePainel[], [aujourdhui]).parMois[0], [recus, aujourdhui])
  const mois = estManque(factures) ? douzeDerniersMois(aujourdhui).slice(-6) : seriesDesFactures(lecture.facturation, aujourdhui).mois

  const pret = patienceEpuisee || lecture.repondu
  const modifiable = droits.modifie('devis')
  const rienASuivre = !estManque(devis) && affaires.length === 0
  const creer = (libelle: string) => modifiable && (
    <button type="button" className="btn btn-y" onClick={nouveauDevis}><Plus className="i" aria-hidden="true" />{libelle}</button>
  )
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Pipeline comercial' : 'Pipeline commercial'} sousTitre={pret && resumeDe(devis, factures, isPt)}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable} actions={creer(isPt ? 'Novo negócio' : 'Nouvelle affaire')}
      />
      {!pret && <EnLecture />}
      {pret && !(rienASuivre && bilan.emis === 0) && (
        <IndicateursDuPipeline devis={estManque(devis) ? devis : { affaires: devis, bilan, mois }} />
      )}
      {pret && rienASuivre && <RienASuivre>{creer(isPt ? 'Criar negócio' : 'Créer une affaire')}</RienASuivre>}
      {pret && !rienASuivre && <Colonnes affaires={{ devis, factures }} aller={aller} />}
    </EcranFinal>
  )
}

/** À la place des colonnes d'une société qui commence, avec le bouton de son premier devis. */
function RienASuivre({ children }: Readonly<{ children: ReactNode }>) {
  const isPt = useLocale() === 'pt'
  return (
    <EtatVide
      carte icone={SquareKanban} titre={isPt ? 'Nenhum negócio no pipeline' : 'Aucune affaire dans le pipeline'}
      phrase={isPt ? 'Crie o seu primeiro orçamento para o ver aqui' : "Créez votre premier devis pour l'afficher ici"}
    >
      {children}
    </EtatVide>
  )
}

/** « 3 affaires · 1 234 € HT ». Un compte qui n'a droit qu'aux devis, ou qu'aux factures, lit que le total s'arrête là. */
function resumeDe(devis: readonly Affaire[] | Manque, factures: readonly Affaire[] | Manque, isPt: boolean): string {
  if (estManque(devis) && estManque(factures)) return phraseDuManque(devis === 'ferme' ? factures : devis, isPt)
  const visibles = [devis, factures].flatMap((famille) => (estManque(famille) ? [] : famille))
  const resume = `${compte(visibles.length, isPt ? 'negócio' : 'affaire', isPt ? 'negócios' : 'affaires', isPt)} · ${euros(totalDe(visibles))} ${isPt ? 's/ IVA' : 'HT'}`
  const seulement = isPt ? { devis: 'só orçamentos', factures: 'só faturas' } : { devis: 'devis seulement', factures: 'factures seulement' }
  if (estManque(devis)) return `${resume} · ${seulement.factures}`
  return estManque(factures) ? `${resume} · ${seulement.devis}` : resume
}
