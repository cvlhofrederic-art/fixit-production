'use client'

import { useLocale } from '@/lib/i18n/context'
import type { AnnonceLue, BilanDesAnnonces, DemandeLue } from '@/lib/marketplace/annonces'
import { Carte } from '../commun/Carte'
import { CarteAnneau } from '../commun/CarteAnneau'
import { CarteBarres } from '../commun/CarteBarres'
import { EtatVide } from '../commun/EtatVide'
import { ABSENT, nombre, POINT } from '../commun/formats'
import { estManque, type Manque } from '../commun/manque'
import { FAMILLES } from '../commun/metiers'
import { aucuneVue, IndicateursDuCompte, type NommerLaDemande } from './IndicateursMarketplace'
import { annoncesEnMots, demandesEnMots, nomDeLaCategorie, nomDuStatut, reperesDe } from './textes'

/** Une couleur par part, dans l'ordre : deux catégories de la même famille ne se confondent pas. */
const COULEURS = (['a', 't', 'b', 'g', 'v', 'p'] as const).map((famille) => FAMILLES[famille].couleur)

interface StatistiquesProps {
  bilan: BilanDesAnnonces | Manque
  demandes: readonly DemandeLue[] | Manque
  demandesDe: (annonceId: string) => number | undefined
  nommer: NommerLaDemande
}

/** Ce que les annonces de ce compte ont donné. */
export function StatistiquesMarketplace({ bilan, demandes, demandesDe, nommer }: Readonly<StatistiquesProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <>
      <IndicateursDuCompte bilan={bilan} demandes={demandes} nommer={nommer} />
      {!estManque(bilan) && bilan.total === 0 && <EtatVide carte titre={isPt ? 'Ainda não publicou anúncios' : "Vous n'avez pas encore publié d'annonces"} />}
      {!estManque(bilan) && bilan.total > 0 && (
        <section className="es-r2 mt2">
          <VuesParAnnonce bilan={bilan} demandesDe={demandesDe} isPt={isPt} />
          <CarteAnneau
            titre={isPt ? 'Anúncios por categoria' : 'Annonces par catégorie'} total={nombre(bilan.total)} legende={isPt ? 'anúncios' : 'annonces'}
            parts={bilan.parCategorie.map(({ categorie, nombre: n }, i) => ({
              cle: categorie ?? '', libelle: nomDeLaCategorie(categorie, isPt), texte: annoncesEnMots(n, isPt), couleur: COULEURS[i % COULEURS.length], valeur: n,
            }))}
          />
        </section>
      )}
    </>
  )
}

function VuesParAnnonce({ bilan: { vues, parVues }, demandesDe, isPt }: Readonly<{ bilan: BilanDesAnnonces; demandesDe: (annonceId: string) => number | undefined; isPt: boolean }>) {
  const titre = isPt ? 'Visualizações por anúncio' : 'Vues par annonce'
  if (vues === 0) return <Carte titre={titre} fort><p className="vazio">{aucuneVue(isPt)}</p></Carte>
  return (
    <CarteBarres
      titre={titre}
      barres={parVues.map((annonce) => ({
        cle: annonce.id, ...reperesDe(annonce.categorie), libelle: annonce.titre || ABSENT, precision: precisionDe(annonce, demandesDe(annonce.id), isPt),
        texte: nombre(annonce.vues), valeur: annonce.vues,
      }))}
    />
  )
}

const precisionDe = ({ statut }: AnnonceLue, demandes: number | undefined, isPt: boolean) => (
  <><span>{nomDuStatut(statut, isPt)}</span>{demandes !== undefined && <>{POINT}{demandesEnMots(demandes, isPt)}</>}</>
)
