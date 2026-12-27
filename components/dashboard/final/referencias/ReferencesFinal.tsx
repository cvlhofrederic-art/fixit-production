'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import { Images, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useConditionsIntervention } from '@/hooks/dashboard/useConditionsIntervention'
import { useReferencesChantier } from '@/hooks/dashboard/useReferencesChantier'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { useLocale } from '@/lib/i18n/context'
import { refusDuFichier } from '@/lib/references-chantier'
import type { Artisan } from '@/lib/types'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { rendreLeFocus } from '../commun/focus'
import { usePatienceEpuisee } from '../commun/useFacturation'
import CarteConditions from './CarteConditions'
import FenetreReference from './FenetreReference'
import GalerieReferences from './GalerieReferences'
import IndicateursDesReferences from './IndicateursDesReferences'
import { lignesDesReferences, type LigneReference } from './lignes'
import { nomDeLEcran, refusDeLaPhoto } from './messages'
import NouvelleReference, { brouillonPour, type BrouillonReference } from './NouvelleReference'
import ProfilPublic, { LienDuProfil } from './ProfilPublic'
import RetirerReference from './RetirerReference'

/** La clé d'une référence, pas sa ligne : le lien frais de sa photo arrive parfois après l'ouverture, et elle peut être retirée dans un autre onglet. */
type Ouverte = { vue: 'ajout' } | { vue: 'détail' | 'retrait'; cle: string }

/** Conditions de la société reçues avec le tableau de bord d'un membre de l'équipe ; le titulaire relit les siennes. */
function conditionsRecues(artisan: Artisan): unknown {
  if (!estSousCompteSociete(artisan) || !('conditions_intervention' in artisan)) return undefined
  return artisan.conditions_intervention ?? null
}

/** Écran Références de chantier du design final : le portfolio du compte, et ce que la page publique dit de la société. */
export default function ReferencesFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const { photos, lienPhoto, illisible, uploading, ajouter, retirer } = useReferencesChantier({ artisan, liensFrais: true, relire: true })
  const conditions = useConditionsIntervention({ ficheId: idFicheDocuments(artisan), conditionsDeLaSociete: conditionsRecues(artisan) })
  const patienceEpuisee = usePatienceEpuisee()
  const champPhoto = useRef<HTMLInputElement>(null)
  const voisine = useRef<HTMLElement>(null)
  const [filtre, setFiltre] = useState('')
  const [brouillon, setBrouillon] = useState<BrouillonReference>()
  const [ouverte, setOuverte] = useState<Ouverte>()

  const lignes = lignesDesReferences({ photos, lienPhoto }, isPt)
  const montree = ouverte && 'cle' in ouverte ? lignes.find(({ cle }) => cle === ouverte.cle) : undefined
  const invite = estSousCompteSociete(artisan)
  const modifiable = droits.modifie('portfolio')
  const fermer = () => setOuverte(undefined)

  const recevoirLaPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const photo = e.target.files?.[0]
    // Vidé tout de suite : la même photo peut être choisie de nouveau.
    e.target.value = ''
    if (!photo) return
    const refus = refusDuFichier(photo)
    if (refus) { toast.error(refusDeLaPhoto(photo.name, refus, isPt)); return }
    setBrouillon((precedent) => brouillonPour(photo, precedent))
    setOuverte({ vue: 'ajout' })
  }
  const retirerDepuis = (ligne: LigneReference, croix: HTMLElement) => {
    const carte = croix.closest('.rf-c')
    voisine.current = (carte?.nextElementSibling ?? carte?.previousElementSibling)?.querySelector<HTMLElement>('.rf-img') ?? null
    setOuverte({ vue: 'retrait', cle: ligne.cle })
  }
  const apresLAjout = () => {
    setBrouillon(undefined)
    // La référence ajoutée peut être d'une autre catégorie que celle choisie.
    setFiltre('')
    fermer()
  }
  // La fenêtre rend d'abord le focus à la croix, qui part avec sa carte : il va ensuite à la carte voisine.
  const apresLeRetrait = () => { requestAnimationFrame(() => rendreLeFocus(voisine.current)) }
  const choisirUnePhoto = () => champPhoto.current?.click()

  // L'écran s'ouvre une seule fois, avec les conditions de la fiche ; une lecture trop longue ne retient pas le portfolio.
  const pret = conditions.pret || conditions.lectureImpossible || patienceEpuisee
  const ajoutPossible = modifiable && !illisible
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={nomDeLEcran(isPt)} sousTitre={sousTitreDe(artisan, isPt)} rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        actions={ajoutPossible && (
          <button type="button" className="btn btn-y" onClick={choisirUnePhoto}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar projeto' : 'Ajouter un projet'}</button>
        )}
      />
      {ajoutPossible && <input type="file" accept="image/*" hidden aria-label={isPt ? 'Fotografia da obra' : 'Photo du chantier'} ref={champPhoto} onChange={recevoirLaPhoto} />}
      {!pret && <EnLecture />}
      {pret && lignes.length > 0 && <IndicateursDesReferences lignes={lignes} conditions={conditions} />}
      {pret && (
        <div className="pp-two">
          <ProfilPublic artisan={artisan} conditions={conditions} />
          <CarteConditions conditions={conditions} modifiable={!invite || droits.modifie('settings')} />
        </div>
      )}
      {pret && illisible && <ListeIllisible />}
      {pret && lignes.length > 0 && (
        <>
          <GalerieReferences
            lignes={lignes} filtre={filtre} onFiltrer={setFiltre} agrandir={(ligne) => setOuverte({ vue: 'détail', cle: ligne.cle })}
            retirer={modifiable ? retirerDepuis : undefined}
          />
          <OuSontCesReferences artisan={artisan} invite={invite} />
        </>
      )}
      {pret && !illisible && lignes.length === 0 && (
        <div className="card rf-vazio">
          <div className="rf-vi"><Images className="i" aria-hidden="true" /></div>
          <h2>{isPt ? 'Nenhuma obra de referência' : 'Aucun chantier de référence'}</h2>
          {modifiable && (
            <button type="button" className="btn btn-y" onClick={choisirUnePhoto}><Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar a primeira obra' : 'Ajouter le premier chantier'}</button>
          )}
          <OuSontCesReferences artisan={artisan} invite={invite} />
        </div>
      )}
      {ouverte?.vue === 'ajout' && brouillon && <NouvelleReference brouillon={brouillon} onChanger={setBrouillon} enEnvoi={uploading} ajouter={ajouter} apres={apresLAjout} fermer={fermer} />}
      {ouverte?.vue === 'détail' && montree && <FenetreReference ligne={montree} fermer={fermer} />}
      {ouverte?.vue === 'retrait' && montree && <RetirerReference ligne={montree} retirer={retirer} apres={apresLeRetrait} fermer={fermer} />}
    </EcranFinal>
  )
}

const sousTitreDe = ({ company_name: societe }: Artisan, isPt: boolean): string =>
  [isPt ? 'Portefólio de trabalhos realizados' : 'Portfolio des travaux réalisés', societe].filter(Boolean).join(' · ')

/** Les références ne sont publiées nulle part : l'écran le dit, et mène à la page que voient les clients. */
function OuSontCesReferences({ artisan, invite }: Readonly<{ artisan: Artisan; invite: boolean }>) {
  const isPt = useLocale() === 'pt'
  const debut = isPt ? 'Estas referências ficam no seu espaço profissional: não aparecem no seu' : "Ces références restent dans votre espace pro : elles n'apparaissent pas sur votre"
  const siennes = isPt ? 'Estas referências são as da sua conta.' : 'Ces références sont celles de votre compte.'
  return (
    <p className="cap mt">
      {invite && `${siennes} `}{debut}{' '}
      <LienDuProfil artisan={artisan} className="dm-lk">{isPt ? 'perfil público' : 'profil public'}</LienDuProfil>.
    </p>
  )
}

/** Quelque chose est rangé dans le navigateur, mais ne se lit pas : ni « aucune référence », ni place libre pour en écrire. */
function ListeIllisible() {
  const isPt = useLocale() === 'pt'
  return (
    <div className="card">
      <p className="vazio" role="alert">
        {isPt ? 'Não foi possível ler as referências guardadas neste navegador. Nada foi apagado.' : "Les références gardées dans ce navigateur n'ont pas pu être lues. Rien n'a été effacé."}
      </p>
    </div>
  )
}
