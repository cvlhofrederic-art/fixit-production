'use client'

import { useState } from 'react'
import { Euro, Info } from 'lucide-react'
import { toast } from 'sonner'
import type { CoutsHoraires } from '@/lib/rentabilite/chantiers'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { NON_ENREGISTRE } from '../commun/stockage'

const FONCTIONS = [
  { cle: 'ouvrier', pt: 'Operário', fr: 'Ouvrier' },
  { cle: 'chef_chantier', pt: 'Encarregado', fr: "Chef d'équipe" },
  { cle: 'conducteur_travaux', pt: 'Diretor de obra', fr: 'Conducteur de travaux' },
  { cle: 'secretaire', pt: 'Administrativo(a)', fr: 'Assistant(e) administratif(ve)' },
  { cle: 'gerant', pt: 'Gerente', fr: 'Gérant' },
] as const

interface FenetreCoutsProps {
  couts: CoutsHoraires
  /** Reçoit les seuls coûts modifiés ; faux si le navigateur refuse l'écriture. */
  enregistrer: (couts: CoutsHoraires) => boolean
  lectureSeule: boolean
  fermer: () => void
}

const enNombre = (texte: string): number => Number.parseFloat(texte)
/** Un coût vide ou nul serait remplacé en silence par un coût moyen dans le calcul. */
const estUnCout = (texte: string): boolean => enNombre(texte) > 0

/** Coût d'une heure de chaque fonction : il chiffre la main-d'œuvre de tous les chantiers. */
export default function FenetreCouts({ couts, enregistrer, lectureSeule, fermer }: Readonly<FenetreCoutsProps>) {
  const isPt = useLocale() === 'pt'
  // Seulement ce qui est tapé ici : un coût changé dans un autre onglet pendant ce temps se montre, et ne s'écrase pas.
  const [saisies, setSaisies] = useState<Readonly<Record<string, string>>>({})
  const [fautives, setFautives] = useState<ReadonlySet<string>>(new Set())
  const [erreur, setErreur] = useState<string>()
  const valeurDe = (cle: string): string => saisies[cle] ?? String(couts[cle])
  const titre = isPt ? 'Custos horários' : 'Coûts horaires'

  const saisir = (cle: string, valeur: string) => {
    setSaisies((avant) => ({ ...avant, [cle]: valeur }))
    setFautives((avant) => new Set([...avant].filter((autre) => autre !== cle)))
  }
  const valider = () => {
    if (lectureSeule) return fermer()
    const aCorriger = FONCTIONS.filter(({ cle }) => !estUnCout(valeurDe(cle))).map(({ cle }) => cle)
    setFautives(new Set(aCorriger))
    if (aCorriger.length > 0) return setErreur(isPt ? 'Indique um custo superior a zero para cada função.' : 'Indiquez un coût supérieur à zéro pour chaque fonction.')
    if (!enregistrer(Object.fromEntries(Object.entries(saisies).map(([cle, saisie]) => [cle, enNombre(saisie)])))) return setErreur(NON_ENREGISTRE[isPt ? 'pt' : 'fr'])
    toast.success(isPt ? 'Custos horários atualizados' : 'Coûts horaires mis à jour')
    fermer()
  }
  const enregistrerOuFermer = isPt ? ['Fechar', 'Guardar'] : ['Fermer', 'Enregistrer']
  return (
    <Fenetre
      icone={Euro} couleur="g" titre={titre} ecran={isPt ? 'Rentabilidade' : 'Rentabilité'} erreur={erreur}
      action={enregistrerOuFermer[lectureSeule ? 0 : 1]} avecAnnuler={!lectureSeule} fermer={fermer} valider={valider}
    >
      <p className="cap jn-nt">
        <Info className="i" aria-hidden="true" />
        {isPt ? 'Custo por hora registada e por função, encargos incluídos.' : 'Coût par heure pointée et par fonction, charges comprises.'}
      </p>
      <div className="oc-g2">
        {FONCTIONS.map(({ cle, pt, fr }) => (
          <Champ
            key={cle} icone={Euro} couleur="g" libelle={`${isPt ? pt : fr} (€/h)`} type="number" min="0" step="any" value={valeurDe(cle)}
            disabled={lectureSeule} enErreur={fautives.has(cle)} onChange={(e) => saisir(cle, e.target.value)}
          />
        ))}
      </div>
    </Fenetre>
  )
}
