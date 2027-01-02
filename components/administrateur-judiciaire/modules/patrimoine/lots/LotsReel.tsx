'use client'

import { useEffect, useState } from 'react'
import { RepriseFiches } from '@/components/administrateur-judiciaire/modules/finances/appels/RepriseFiches'
import { reprendreFiches } from '@/components/administrateur-judiciaire/modules/finances/appels/reprise-fiches'
import { AnnulationRattachementModal } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/AnnulationRattachementModal'
import { CleFormModal } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/CleFormModal'
import { LotFormModal } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/LotFormModal'
import {
  alertesLots,
  cleGenerale,
  indicateursLots,
  lignesCles,
  lignesLots,
  type DonneesLots,
  type IndicateursLots,
} from '@/components/administrateur-judiciaire/modules/patrimoine/lots/lots-vue'
import { OngletCles } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/OngletCles'
import { OngletLots } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/OngletLots'
import { RattachementModal, nomDe } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/RattachementModal'
import { naviguerVers } from '@/components/administrateur-judiciaire/shell/navigation'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { EmptyState } from '@/components/administrateur-judiciaire/ui/EmptyState'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Kpis } from '@/components/administrateur-judiciaire/ui/Kpis'
import { PageHead } from '@/components/administrateur-judiciaire/ui/PageHead'
import { Panel } from '@/components/administrateur-judiciaire/ui/Panel'
import { Tabs } from '@/components/administrateur-judiciaire/ui/Tabs'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import {
  annulerRattachement,
  enregistrerCle,
  enregistrerLot,
  lireAnnulationsPossibles,
  rattacherCoproprietaire,
  type AnnulationsLues,
  type RattachementAnnulable,
  type SaisieRattachement,
} from '@/lib/administrateur-judiciaire/db/lots'
import { useAppelsDeFonds } from '@/lib/administrateur-judiciaire/db/use-appels-de-fonds'
import { useDonneesLocales } from '@/lib/administrateur-judiciaire/db/hooks'
import type { CoproprieteVue } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import { formatNombre, formatTantiemes, libelleLot, lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'
import { cleVerrouillee, type SaisieCle } from '@/lib/administrateur-judiciaire/domain/saisie-cles'
import type { SaisieLot } from '@/lib/administrateur-judiciaire/domain/saisie-lots'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'
import { useCodeCoproCourant } from '@/lib/administrateur-judiciaire/selection'

/**
 * Écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026) : lots du syndicat choisi en haut de page,
 * contrôles signalés (jamais corrigés d'office), clés de répartition et leur verrou, rattachement minimal d'un lot à un
 * copropriétaire et son annulation, bandeau de reprise des fiches commun avec l'écran « Appels de fonds ». Tables lues
 * comme pour cet écran (db/appels-de-fonds.lireDonneesAppels) ; écritures dans db/lots.ts, chacune confirmée ou refusée
 * par un message, puis la base est relue. Le registre de démonstration (fiche du compte, locataire, soldes, export) n'a
 * pas de données réelles : il n'est pas affiché ici (écart). Mutation, indivision, démembrement, fiche de la personne : à
 * brancher.
 */

const messageErreur = (erreur: unknown): string => (erreur instanceof Error ? erreur.message : String(erreur))
const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? 's' : ''}`

const INDICATEURS_VIDES: IndicateursLots = {
  lots: 0,
  lotsSaisisSurLaFiche: 0,
  quotesParts: '—',
  quotesPartsEnEcart: false,
  sansCoproprietaire: 0,
  cles: 0,
  clesVerrouillees: 0,
}

function EnTeteLots({ indicateurs }: Readonly<{ indicateurs: IndicateursLots }>) {
  const { clesVerrouillees } = indicateurs
  return (
    <>
      <PageHead
        eyebrow="Patrimoine"
        title="Lots & copropriétaires"
        lede="Lots du syndicat, quotes-parts des parties communes, clés de répartition et copropriétaires en place."
      />
      <Kpis
        items={[
          {
            icon: 'building',
            num: formatNombre(indicateurs.lots),
            lbl: 'Lots enregistrés',
            sub: `${pluriel(indicateurs.lotsSaisisSurLaFiche, 'saisi')} sur la fiche de la copropriété`,
          },
          // Ambre, comme l'alerte qui l'explique ; la rouille reste à ce qui bloque l'appel (décision du 22/12/2026).
          { icon: 'chart', num: indicateurs.quotesParts, lbl: 'Quotes-parts des parties communes', accent: indicateurs.quotesPartsEnEcart ? 'amber' : 'gold' },
          { icon: 'users', num: formatNombre(indicateurs.sansCoproprietaire), lbl: 'Lots sans copropriétaire', accent: indicateurs.sansCoproprietaire > 0 ? 'rust' : 'sage' },
          {
            icon: 'key',
            num: formatNombre(indicateurs.cles),
            lbl: 'Clés de répartition',
            sub: clesVerrouillees > 0 ? `dont ${clesVerrouillees} verrouillée${clesVerrouillees > 1 ? 's' : ''} par un appel écrit` : undefined,
          },
        ]}
      />
    </>
  )
}

/** Fenêtre ouverte : saisie ou correction d'un lot, d'une clé, rattachement d'un lot ou son annulation. */
type Fenetre =
  | { type: 'lot'; id: string | null }
  | { type: 'cle'; id: string | null }
  | { type: 'rattachement'; lotId: string }
  | { type: 'annulation'; rattachement: RattachementAnnulable }
  | null

interface Succes {
  title: string
  desc: string
}

const AUCUNE_ANNULATION: AnnulationsLues = { possibles: [], motifs: new Map() }

/** Écran du syndicat choisi : lecture de ses tables, alertes, onglets, fenêtres. */
function LotsDuSyndicat({ copro }: Readonly<{ copro: CoproprieteVue }>) {
  const { push } = useToast()
  const { copros } = useDonneesLocales()
  const lus = useAppelsDeFonds(copro.id, copro.mandatId, (message) => push({ kind: 'warn', title: 'Lots illisibles', desc: message }))
  const [onglet, setOnglet] = useState('lots')
  const [fenetre, setFenetre] = useState<Fenetre>(null)
  const [annulations, setAnnulations] = useState(AUCUNE_ANNULATION)
  const lues = lus.donnees
  const donnees: DonneesLots | null = lues

  // Relu après chaque lecture de l'écran. La liste précédente reste affichée entre-temps : l'écriture refait le contrôle.
  useEffect(() => {
    if (!lues) return
    let abandonnee = false
    lireAnnulationsPossibles(copro.id).then(
      (lues) => {
        if (!abandonnee) setAnnulations(lues)
      },
      (erreur: unknown) => {
        if (!abandonnee) push({ kind: 'warn', title: 'Lots illisibles', desc: messageErreur(erreur) })
      },
    )
    return () => {
      abandonnee = true
    }
  }, [lues, copro.id, push])

  /** Chaque écriture est confirmée ou refusée par un message ; après un succès, la base est relue. */
  const lancer = async (refus: string, ecrire: () => Promise<Succes>): Promise<boolean> => {
    try {
      push({ kind: 'success', ...(await ecrire()) })
      lus.relire()
      return true
    } catch (erreur) {
      push({ kind: 'warn', title: refus, desc: messageErreur(erreur) })
      return false
    }
  }
  const fermerSiReussi = async (ecriture: Promise<boolean>): Promise<boolean> => {
    const reussi = await ecriture
    if (reussi) setFenetre(null)
    return reussi
  }

  const enregistrerLeLot = (id: string | null, saisie: SaisieLot) =>
    fermerSiReussi(
      lancer('Lot non enregistré', async () => {
        const lot = await enregistrerLot(copro.id, saisie, { id })
        return { title: 'Lot enregistré', desc: `${libelleLot(lot.numero)}\u00A0: ${formatTantiemes(lot.tantiemes)}.` }
      }),
    )
  const enregistrerLaCle = (id: string | null, saisie: SaisieCle) =>
    fermerSiReussi(
      lancer('Clé non enregistrée', async () => {
        const cle = await enregistrerCle(copro.id, saisie, { id })
        return { title: 'Clé enregistrée', desc: `Clé ${cle.code} «\u00A0${cle.libelle}\u00A0»\u00A0: ${pluriel(cle.lots.length, 'lot')}, ${formatNombre(cle.totalTantiemes)} tantièmes.` }
      }),
    )
  const rattacher = async (numero: string, saisie: SaisieRattachement, nom: string) => {
    const reussi = await fermerSiReussi(
      lancer('Rattachement impossible', async () => {
        const { compte, compteCree } = await rattacherCoproprietaire(copro.id, saisie, { aujourdhui: AUJOURDHUI_ISO })
        return {
          title: 'Copropriétaire rattaché',
          desc: `${nom}, ${lotDansUnePhrase(numero.trim())}, à compter du ${dateIsoVersFr(saisie.dateEntree)}\u00A0; compte ${compte.serie} ${compteCree ? 'créé' : 'repris'}.`,
        }
      }),
    )
    // Refus possible pour ce qu'un autre onglet a écrit depuis la lecture : l'écran relit et le montre (décision du 22/12/2026).
    if (!reussi) lus.relire()
    return reussi
  }

  const annulerLeRattachement = async (rattachement: RattachementAnnulable, numero: string, nom: string) => {
    const reussi = await lancer('Annulation impossible', async () => {
      const { compte, compteRetire } = await annulerRattachement(copro.id, rattachement.positionId)
      return { title: 'Rattachement annulé', desc: `${nom}, ${lotDansUnePhrase(numero.trim())}\u00A0; compte ${compte.serie} ${compteRetire ? 'retiré' : 'conservé'}.` }
    })
    // Refus : la base a changé depuis la lecture ; la fenêtre se ferme, l'écran relit et ne propose plus l'annulation.
    setFenetre(null)
    if (!reussi) lus.relire()
  }

  const lotDe = (id: string | null) => donnees?.lots.find((l) => l.id === id) ?? null
  const cleDe = (id: string | null) => donnees?.cles.find((c) => c.id === id) ?? null
  const lotARattacher = fenetre?.type === 'rattachement' ? lotDe(fenetre.lotId) : null
  const cleOuverte = fenetre?.type === 'cle' ? cleDe(fenetre.id) : null
  const demanderAnnulation = (lotId: string) => {
    const rattachement = annulations.possibles.find((a) => a.lotId === lotId)
    if (rattachement) setFenetre({ type: 'annulation', rattachement })
  }
  const fenetreAnnulation = (rattachement: RattachementAnnulable) => {
    const numero = lotDe(rattachement.lotId)?.numero ?? ''
    const personne = donnees?.identites.find((i) => i.id === rattachement.identiteId)
    const nom = personne ? nomDe(personne) : ''
    return (
      <AnnulationRattachementModal
        rattachement={rattachement}
        numero={numero}
        nom={nom}
        onClose={() => setFenetre(null)}
        onAnnuler={() => annulerLeRattachement(rattachement, numero, nom)}
      />
    )
  }

  return (
    <>
      <EnTeteLots indicateurs={donnees ? indicateursLots(donnees, copro.lots, AUJOURDHUI_ISO) : { ...INDICATEURS_VIDES, lotsSaisisSurLaFiche: copro.lots }} />
      {lus.chargement && (
        <p className="muted" style={{ fontSize: 13 }}>
          Chargement…
        </p>
      )}
      {lus.erreur && (
        <Panel title="Lots" icon="building">
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{`Données illisibles\u00A0: ${lus.erreur}`}</p>
        </Panel>
      )}
      {donnees && lues && (
        <>
          {alertesLots(donnees, copro.lots, AUJOURDHUI_ISO).map((alerte) => (
            <Alert key={alerte.cle} kind={alerte.kind} icon="alert" title={alerte.titre}>
              {alerte.detail}
            </Alert>
          ))}
          <RepriseFiches
            nombre={lues.fichesAReprendre}
            ecartees={lues.fichesEcartees}
            codeCopro={copro.code}
            onReprendre={() => void lancer('Reprise impossible', () => reprendreFiches((id) => copros.find((c) => c.id === id)?.code))}
          />
          <Tabs
            active={onglet}
            onChange={setOnglet}
            tabs={[
              { id: 'lots', label: 'Lots', icon: 'building', badge: donnees.lots.length },
              { id: 'cles', label: 'Clés de répartition', icon: 'key', badge: donnees.cles.length },
            ]}
          />
          {onglet === 'lots' && donnees.lots.length === 0 && (
            <Panel title="Lots" icon="building">
              <EmptyState
                icon="building"
                title="Aucun lot enregistré"
                desc={'L’import de la liste des copropriétaires, à l’écran «\u00A0Reprise judiciaire\u00A0», crée les lots\u00A0; un lot se saisit aussi ici.'}
                action={
                  <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                    <button type="button" className="btn ghost" onClick={() => naviguerVers('reprise')}>
                      <Icon name="upload" />
                      Ouvrir la reprise judiciaire
                    </button>
                    <button type="button" className="btn gold" onClick={() => setFenetre({ type: 'lot', id: null })}>
                      <Icon name="plus" />
                      Saisir un lot
                    </button>
                  </span>
                }
              />
            </Panel>
          )}
          {onglet === 'lots' && donnees.lots.length > 0 && (
            <OngletLots
              lignes={lignesLots(donnees, AUJOURDHUI_ISO)}
              annulables={new Set(annulations.possibles.map((a) => a.lotId))}
              motifs={annulations.motifs}
              onSaisir={() => setFenetre({ type: 'lot', id: null })}
              onCorriger={(id) => setFenetre({ type: 'lot', id })}
              onRattacher={(lotId) => setFenetre({ type: 'rattachement', lotId })}
              onAnnuler={demanderAnnulation}
            />
          )}
          {onglet === 'cles' && (
            <OngletCles lignes={lignesCles(donnees)} onSaisir={() => setFenetre({ type: 'cle', id: null })} onCorriger={(id) => setFenetre({ type: 'cle', id })} />
          )}
          {fenetre?.type === 'lot' && (
            <LotFormModal
              lot={lotDe(fenetre.id)}
              lotsDuSyndicat={donnees.lots}
              cleGeneraleExiste={cleGenerale(donnees.cles) !== null}
              onClose={() => setFenetre(null)}
              onEnregistrer={(saisie) => enregistrerLeLot(fenetre.id, saisie)}
            />
          )}
          {fenetre?.type === 'cle' && (
            <CleFormModal
              cle={cleOuverte}
              verrouillee={cleOuverte ? cleVerrouillee(cleOuverte, donnees.echeances) : false}
              codesPris={donnees.cles.map((c) => c.code)}
              lotsDuSyndicat={donnees.lots}
              onClose={() => setFenetre(null)}
              onEnregistrer={(saisie) => enregistrerLaCle(fenetre.id, saisie)}
            />
          )}
          {lotARattacher && (
            <RattachementModal
              coproprieteId={copro.id}
              lot={lotARattacher}
              onClose={() => setFenetre(null)}
              onErreur={(message) => push({ kind: 'warn', title: 'Personnes illisibles', desc: message })}
              onRattacher={(saisie, nom) => rattacher(lotARattacher.numero, saisie, nom)}
            />
          )}
          {fenetre?.type === 'annulation' && fenetreAnnulation(fenetre.rattachement)}
        </>
      )}
    </>
  )
}

export function LotsReel() {
  const code = useCodeCoproCourant()
  const { copros } = useDonneesLocales()
  const copro = copros.find((candidate) => candidate.code === code)
  if (copro) return <LotsDuSyndicat key={copro.id} copro={copro} />
  return (
    <>
      <EnTeteLots indicateurs={INDICATEURS_VIDES} />
      <Panel title="Lots" icon="building">
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Aucune copropriété choisie.
        </p>
      </Panel>
    </>
  )
}
