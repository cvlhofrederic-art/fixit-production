'use client'

import { useMemo, useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { useAnalyseDce } from '@/hooks/dashboard/useAnalyseDce'
import { useSousTraitance } from '@/hooks/dashboard/useSousTraitance'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { lireSousTraitances, tauxDuPays } from '@/lib/btp/sous-traitance'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { rendreLeFocus } from '../commun/focus'
import { donneeOuManque, estManque } from '../commun/manque'
import { Onglets } from '../commun/Onglets'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useObras } from '../commun/useObras'
import { saisieVide, type SaisieDuFormulaire } from './FormulaireSousTraitant'
import { OngletAnalyse } from './OngletAnalyse'
import { OngletControle } from './OngletControle'
import { OngletMemoire } from './OngletMemoire'
import { OngletSousTraitants } from './OngletSousTraitants'
import { nomDeLEcran } from './statuts'
import { useChoixDAnalyse } from './useChoixDAnalyse'

type Onglet = 'contrats' | 'analyse' | 'memoire' | 'controle'

/**
 * Écran Sous-traitance et appels d'offres du design final. Ce qui se tape, se coche ou s'ouvre dans un onglet y est encore au
 * retour : tout est tenu ici.
 */
export default function SubempreitadasFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const pays = paysDeLaSociete(artisan, isPt)
  const compte = { userId: artisan.id, authUserId: artisan.user_id, pays }
  const sousTraitance = useSousTraitance(compte)
  const analyses = useAnalyseDce(compte)
  const { enLecture: obrasEnLecture, ...chantiers } = useObras({ artisan, droits })
  const patienceEpuisee = usePatienceEpuisee()

  const [onglet, setOnglet] = useState<Onglet>('contrats')
  const [formulaire, setFormulaire] = useState(() => ({ ouvert: false, saisie: saisieVide(tauxDuPays(pays)[0]) }))
  const envoi = useRef(false)
  const choix = useChoixDAnalyse(analyses)
  const [paysControle, setPaysControle] = useState(pays)
  const [coches, setCoches] = useState<ReadonlySet<string>>(new Set())
  const bouton = useRef<HTMLButtonElement>(null)

  const modifiable = droits.modifie('sous_traitance')
  const analysable = droits.modifie('dpgf')
  const contrats = useMemo(() => lireSousTraitances(sousTraitance.contrats), [sousTraitance.contrats])
  const liste = donneeOuManque(modifiable, sousTraitance.lue, contrats)
  const nombre = estManque(liste) || sousTraitance.coupee ? '' : ` (${liste.length})`
  const attendus = { contrats: sousTraitance.enLecture || obrasEnLecture, analyse: analyses.enLecture, memoire: false, controle: false }
  const pret = patienceEpuisee || !attendus[onglet]

  const basculer = () => {
    setFormulaire({ ...formulaire, ouvert: !formulaire.ouvert })
    // Le premier champ, une fois affiché.
    if (!formulaire.ouvert) requestAnimationFrame(() => document.querySelector<HTMLElement>('.se-form input')?.focus())
  }
  const ajoute = (envoyee: SaisieDuFormulaire) => {
    // Ce qui a été tapé pendant l'envoi est un autre sous-traitant : il reste, formulaire ouvert.
    setFormulaire((avant) => (avant.saisie === envoyee ? { ouvert: false, saisie: saisieVide(tauxDuPays(pays)[0]) } : avant))
    // Le formulaire parti avec le focus, celui-ci revient au bouton ; ailleurs, il ne bouge pas.
    requestAnimationFrame(() => { if (document.activeElement === document.body) rendreLeFocus(bouton.current) })
  }
  const contenu = () => {
    switch (onglet) {
      case 'contrats':
        return (
          <OngletSousTraitants
            contrats={liste} coupee={sousTraitance.coupee} pays={pays} chantiers={chantiers} agreer={sousTraitance.agreer} genererFiche={sousTraitance.genererFiche}
            envoi={envoi}
            formulaire={formulaire.ouvert && {
              saisie: formulaire.saisie, ajouter: sousTraitance.ajouter, ajoute,
              setSaisie: (changer) => setFormulaire((avant) => ({ ...avant, saisie: changer(avant.saisie) })),
            }}
          />
        )
      case 'analyse':
        return <OngletAnalyse ouvert={analysable} analyses={analyses} choix={choix} />
      case 'memoire':
        return <OngletMemoire pays={pays} />
      case 'controle':
        return <OngletControle pays={paysControle} setPays={setPaysControle} societe={pays} coches={coches} setCoches={setCoches} lectureSeule={!modifiable} />
    }
  }
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={nomDeLEcran(isPt)} rubrique={rubrique} aller={aller} lectureSeule={!modifiable && !(onglet === 'analyse' && analysable)}
        actions={modifiable && onglet === 'contrats' && (
          <button type="button" ref={bouton} className={formulaire.ouvert ? 'btn' : 'btn btn-y'} aria-expanded={formulaire.ouvert} onClick={basculer}>
            {formulaire.ouvert ? <X className="i" aria-hidden="true" /> : <Plus className="i" aria-hidden="true" />}
            {libelleDuBouton(formulaire.ouvert, isPt)}
          </button>
        )}
      />
      <Onglets
        genre="ecran" libelle={isPt ? 'Separadores' : 'Onglets'} actif={onglet} onChoisir={setOnglet}
        choix={[
          { id: 'contrats', libelle: `${isPt ? 'Subempreiteiros' : 'Sous-traitants'}${nombre}` },
          { id: 'analyse', libelle: isPt ? 'Análise do processo de concurso / IA' : "Analyse du dossier d'appel d'offres / IA" },
          { id: 'memoire', libelle: isPt ? 'Memória descritiva' : 'Mémoire technique' },
          { id: 'controle', libelle: isPt ? 'Lista de verificação' : 'Liste de contrôle' },
        ]}
      />
      {pret ? contenu() : <EnLecture />}
    </EcranFinal>
  )
}

function libelleDuBouton(formulaire: boolean, isPt: boolean): string {
  if (formulaire) return isPt ? 'Fechar' : 'Fermer'
  return isPt ? 'Novo subempreiteiro' : 'Nouveau sous-traitant'
}
