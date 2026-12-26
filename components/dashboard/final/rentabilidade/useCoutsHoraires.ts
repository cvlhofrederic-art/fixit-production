import { useEffect, useMemo, useState } from 'react'
import { cleCoutsHoraires } from '@/hooks/dashboard/useRentabiliteChantiers'
import { COUTS_HORAIRES_PAR_DEFAUT, DEFAULT_COUT_HORAIRE, type CoutsHoraires } from '@/lib/rentabilite/chantiers'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import { ecrireOuRien } from '../commun/stockage'

/** Les coûts gardés par ce navigateur ont pu changer sans cet écran : remis par le miroir du serveur, ou écrits par un autre onglet. */
const ARRIVEES = [EVENEMENT_STOCKAGE_RESTAURE, 'storage']

/** Coût réglé pour chaque fonction. Un coût absent est celui proposé ; illisible ou nul, il vaut celui que le calcul prend. */
function lisibles(brut: string | null): CoutsHoraires {
  if (!brut) return { ...COUTS_HORAIRES_PAR_DEFAUT }
  try {
    const regles: unknown = JSON.parse(brut)
    if (regles === null || typeof regles !== 'object' || Array.isArray(regles)) return { ...COUTS_HORAIRES_PAR_DEFAUT }
    const couts = Object.entries({ ...COUTS_HORAIRES_PAR_DEFAUT, ...regles }).map(([fonction, cout]) => {
      const lu = Number(cout)
      return [fonction, Number.isFinite(lu) && lu > 0 ? lu : DEFAULT_COUT_HORAIRE]
    })
    return Object.fromEntries(couts)
  } catch (error_) {
    console.warn('[rentabilité] coûts horaires illisibles, valeurs proposées :', error_)
    return { ...COUTS_HORAIRES_PAR_DEFAUT }
  }
}

function lire(cle: string): string | null {
  try {
    return localStorage.getItem(cle)
  } catch (error_) {
    console.warn('[rentabilité] stockage du navigateur bloqué, coûts horaires proposés :', error_)
    return null
  }
}

/** Coûts horaires de ce compte, sous la même clé que l'écran d'avant. `enregistrer` rend faux si le navigateur refuse. */
export function useCoutsHoraires(artisanId: string) {
  const cle = cleCoutsHoraires(artisanId)
  const [brut, setBrut] = useState(() => lire(cle))
  useEffect(() => {
    const relire = () => setBrut(lire(cle))
    ARRIVEES.forEach((arrivee) => window.addEventListener(arrivee, relire))
    return () => ARRIVEES.forEach((arrivee) => window.removeEventListener(arrivee, relire))
  }, [cle])
  const couts = useMemo(() => lisibles(brut), [brut])
  const enregistrer = (nouveaux: CoutsHoraires): boolean => {
    // Relus à cet instant : un autre onglet a pu en changer d'autres.
    const texte = JSON.stringify({ ...lisibles(lire(cle)), ...nouveaux })
    const garde = ecrireOuRien([cle], () => localStorage.setItem(cle, texte))
    if (garde) setBrut(texte)
    return garde
  }
  return { couts, enregistrer }
}
