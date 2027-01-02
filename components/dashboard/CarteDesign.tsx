'use client'

import { saisiesAPerdre } from '@/hooks/dashboard/saisiesDuProfil'
import { useChoixDuDesign } from '@/hooks/dashboard/useChoixDuDesign'
import type { DesignPro, EspaceDesign } from '@/lib/design-pro/preference'

/** Aperçu dessiné de chaque design (menu, carte, accent), pour choisir sans essayer. Même dessin pour les deux « Nouveau ». */
function Apercu({ valeur }: Readonly<{ valeur: DesignPro }>) {
  return (
    <span className={`choix-design-apercu ${valeur === 'final' ? 'nouveau' : valeur}`} aria-hidden="true">
      <span className="cda-menu"><i /><i className="on" /><i /><i /></span>
      <span className="cda-page"><i className="cda-barre" /><i className="cda-carte" /><i className="cda-carte" /></span>
    </span>
  )
}

/** Vrai si changer d'écran ne perd aucune saisie de Mon profil, ou si la personne l'accepte. */
function quitterSansEnregistrer(isPt: boolean): boolean {
  const perdues = saisiesAPerdre(isPt ? 'pt' : 'fr').join(', ')
  if (!perdues) return true
  return globalThis.confirm(isPt
    ? `Mudar de design sem guardar? Alterações que não foram guardadas: ${perdues}.`
    : `Changer de design sans enregistrer ? Changements qui n’ont pas été enregistrés : ${perdues}.`)
}

/**
 * Carte « Design » de Mon profil (artisan et société BTP, 06/12/2026) : le nouveau design de l'espace (celui de la
 * maquette « Vitfix Pro Painel » pour l'artisan, le design final pour la société) ou le design Rétro (V5). Le choix vaut
 * pour le compte connecté, sur tous ses appareils, et s'applique tout de suite. Une société change alors d'écran Mon
 * profil : une saisie à enregistrer se dit d'abord. L'artisan garde le même écran, et sa saisie avec lui.
 */
export default function CarteDesign({ isPt, espace }: Readonly<{ isPt: boolean; espace: EspaceDesign }>) {
  const { design, choix: proposes, choisir, coche } = useChoixDuDesign(isPt, espace)
  const changer = (valeur: DesignPro) => {
    if (espace === 'artisan' || quitterSansEnregistrer(isPt)) choisir(valeur)
  }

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
                  ref={actif ? coche : undefined}
                  type="radio"
                  name="design-tableau-de-bord"
                  value={choix.valeur}
                  checked={actif}
                  onChange={() => changer(choix.valeur)}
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
