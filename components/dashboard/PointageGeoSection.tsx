'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { paysOuLangue } from '@/lib/btp/pays-societe'
import { useContextePointage } from './btp/pointage/useContextePointage'
import { OngletPointer } from './btp/pointage/OngletPointer'
import { OngletAffectations } from './btp/pointage/OngletAffectations'
import { OngletHistorique } from './btp/pointage/OngletHistorique'

// ═══════════════════════════════════════════════════════════════════════════════
// POINTAGE (société BTP) — sur le modèle du pointage terrain du Syndic et de l'Administrateur judiciaire :
// le pointage démarre quand l'employé arrive dans le rayon d'un de ses chantiers et s'arrête quand il en part,
// page ouverte sur son téléphone, connecté avec son propre compte ; ou à la main.
//   - Pointer      : tout compte de la société relié à sa fiche employé (même adresse e-mail que dans Équipes).
//   - Affectations : gérant — employés et équipes reliés aux chantiers en cours, rayon et position GPS.
//   - Historique   : gérant — tous les pointages, saisie à la main, résumé de la semaine, export CSV.
// Données : /api/btp/pointage (société résolue côté serveur) et /api/btp pour le gérant.
// ═══════════════════════════════════════════════════════════════════════════════

type Onglet = 'pointer' | 'affectations' | 'historique'

export function PointageGeoSection({ artisan, pays, saisieDemandee = false, saisieServie }: {
  artisan: Artisan
  orgRole?: string
  /** Pays de la fiche de la société (onglet Affectations). */
  pays?: PaysObra
  /**
   * « Registar horas » de la recherche rapide (nouveau design, 06/12/2026) : le gérant arrive sur Historique, saisie à la
   * main ouverte ; un salarié sur son onglet Pointer. Le gérant qui a des affectations modifiées et pas encore
   * enregistrées reste sur Affectations, pour ne pas les perdre. saisieServie prévient le tableau de bord que la demande
   * est prise (ou sans objet : registo de horas illisible, affectations à enregistrer).
   */
  saisieDemandee?: boolean
  saisieServie?: () => void
}) {
  const isPt = useLocale() === 'pt'
  const { contexte, chargement, erreur, recharger, envoyer } = useContextePointage()
  const [onglet, setOnglet] = useState<Onglet>('pointer')
  // Saisie à la main demandée à l'onglet Historique (gérant), le temps qu'il l'ouvre.
  const [saisieHistorique, setSaisieHistorique] = useState(false)
  // Affectations modifiées mais pas enregistrées (signalées par l'onglet) : quitter l'onglet les perdrait.
  const [affectationsNonEnregistrees, setAffectationsNonEnregistrees] = useState(false)
  const gerant = contexte?.gerant === true

  // La demande est servie pendant le rendu où elle devient possible (état ajusté sur changement de prop, sans effet qui
  // rendrait l'écran deux fois). Elle attend la fin du chargement : on ne sait qu'alors si le compte est gérant.
  const saisiePrete = saisieDemandee && !chargement
  const [saisieVue, setSaisieVue] = useState(false)
  if (saisiePrete !== saisieVue) {
    setSaisieVue(saisiePrete)
    if (saisiePrete && contexte?.gerant === true) {
      if (onglet !== 'affectations' || !affectationsNonEnregistrees) {
        setOnglet('historique')
        setSaisieHistorique(true)
      }
    } else if (saisiePrete && contexte) {
      setOnglet('pointer')
    }
  }
  // Le tableau de bord est prévenu ensuite que la demande est prise (ou sans objet).
  useEffect(() => {
    if (saisiePrete) saisieServie?.()
  }, [saisiePrete, saisieServie])

  const onglets: Array<[Onglet, string]> = [
    ['pointer', isPt ? 'Registar ponto' : 'Pointer'],
    ['affectations', isPt ? 'Atribuições' : 'Affectations'],
    ['historique', isPt ? 'Histórico' : 'Historique'],
  ]

  let contenu: ReactNode
  if (chargement) {
    contenu = (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <Loader2 size={24} className="animate-spin" style={{ display: 'inline-block', color: '#999' }} />
      </div>
    )
  } else if (!contexte) {
    const reserve = isPt ? 'Módulo reservado às empresas de construção.' : 'Module réservé aux sociétés du BTP.'
    const echec = isPt ? 'Não foi possível carregar o registo de horas.' : 'Le pointage n’a pas pu être chargé.'
    contenu = (
      <div className="v5-al warn" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span>{erreur === 'acces' ? reserve : echec}</span>
        {erreur !== 'acces' && (
          <button type="button" className="v5-btn v5-btn-sm" onClick={() => { void recharger() }}>
            {isPt ? 'Tentar novamente' : 'Réessayer'}
          </button>
        )}
      </div>
    )
  } else {
    contenu = (
      <>
        {gerant && (
          <div className="v5-tabs" style={{ marginBottom: '.75rem' }}>
            {onglets.map(([cle, libelle]) => (
              <button
                key={cle}
                type="button"
                aria-pressed={onglet === cle}
                className={`v5-tab-b${onglet === cle ? ' active' : ''}`}
                onClick={() => setOnglet(cle)}
              >
                {libelle}
              </button>
            ))}
          </div>
        )}
        {/* Toujours monté : le pointage automatique continue pendant que le gérant consulte un autre onglet. */}
        <div style={gerant && onglet !== 'pointer' ? { display: 'none' } : undefined}>
          <OngletPointer contexte={contexte} isPt={isPt} envoyer={envoyer} recharger={recharger} />
        </div>
        {gerant && onglet === 'affectations' && (
          <OngletAffectations
            artisan={artisan}
            isPt={isPt}
            pays={paysOuLangue(pays, isPt)}
            comptes={contexte.comptesIncertains ? null : (contexte.comptes ?? {})}
            affectationIndividuelle={contexte.affectationIndividuelle !== false}
            pointageAutoActive={contexte.pointageAutoActive}
            reglageDisponible={contexte.reglageDisponible}
            envoyer={envoyer}
            onModifie={recharger}
            signalerNonEnregistre={setAffectationsNonEnregistrees}
          />
        )}
        {gerant && onglet === 'historique' && (
          <OngletHistorique artisan={artisan} isPt={isPt} saisieDemandee={saisieHistorique} saisieServie={() => setSaisieHistorique(false)} />
        )}
      </>
    )
  }

  return (
    <div>
      <div className="v5-pg-t">
        <h1>{isPt ? 'Registo de horas' : 'Pointage'}</h1>
        <p>
          {isPt
            ? 'Registo automático à chegada à obra (GPS), ou manual'
            : 'Pointage automatique à l’arrivée sur le chantier (GPS), ou à la main'}
        </p>
      </div>
      {contenu}
    </div>
  )
}
