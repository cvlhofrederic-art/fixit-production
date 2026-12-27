'use client'

import { useChoixDuDesign } from '@/hooks/dashboard/useChoixDuDesign'
import type { DesignPro } from '@/lib/design-pro/preference'

/** Aperçu dessiné de chaque design (menu, carte, accent), pour choisir sans essayer. Final reprend celui de Nouveau. */
function Apercu({ valeur }: Readonly<{ valeur: DesignPro }>) {
  return (
    <span className={`choix-design-apercu ${valeur === 'final' ? 'nouveau' : valeur}`} aria-hidden="true">
      <span className="cda-menu"><i /><i className="on" /><i /><i /></span>
      <span className="cda-page"><i className="cda-barre" /><i className="cda-carte" /><i className="cda-carte" /></span>
    </span>
  )
}

/**
 * Carte « Design » de Mon profil (artisan et société BTP, 06/12/2026) : le nouveau design (maquette « Vitfix Pro
 * Painel ») ou le design Rétro (V5). Le choix vaut pour le compte connecté, sur tous ses appareils, et s'applique tout
 * de suite. Le super admin y a en plus le design final, dans l'espace société (23/12/2026).
 */
export default function CarteDesign({ isPt, finalPermis = false }: Readonly<{ isPt: boolean; finalPermis?: boolean }>) {
  const { design, choix: proposes, choisir } = useChoixDuDesign(isPt, finalPermis)

  return (
    <div className="v5-card">
      <div>
        <div className="v5-st"><span className="emoji-retro emoji-titre">🎨</span> Design</div>
      </div>
      <div>
        <fieldset className="choix-design">
          <legend className="choix-design-legende">
            {isPt ? 'Escolha o aspeto do painel.' : 'Choisissez l’apparence du tableau de bord.'}
          </legend>
          {proposes.map(choix => {
            const actif = design === choix.valeur
            return (
              <label key={choix.valeur} className={`choix-design-option${actif ? ' actif' : ''}`}>
                <input
                  type="radio"
                  name="design-tableau-de-bord"
                  value={choix.valeur}
                  checked={actif}
                  onChange={() => choisir(choix.valeur)}
                />
                <Apercu valeur={choix.valeur} />
                <span className="choix-design-texte">
                  <b>{choix.nom}</b>
                  <small>{choix.description}</small>
                </span>
              </label>
            )
          })}
        </fieldset>
        <p className="choix-design-note">
          {isPt ? 'Esta escolha aplica-se à sua conta, em todos os seus dispositivos.' : 'Ce choix vaut pour votre compte, sur tous vos appareils.'}
        </p>
      </div>
    </div>
  )
}
