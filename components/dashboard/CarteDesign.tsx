'use client'

import { toast } from 'sonner'
import { useDesignPro } from '@/hooks/useDesignPro'
import { useLibelleRaccourciRecherche } from '@/components/dashboard/menu-pro/raccourci-recherche'
import { useLienPanneauAdmin } from '@/lib/auth/panneau-admin'
import { designAffiche, designFinalPermis, type DesignPro } from '@/lib/design-pro/preference'

interface ChoixDesign {
  valeur: DesignPro
  fr: { nom: string; description: string }
  pt: { nom: string; description: string }
}

const CHOIX: ReadonlyArray<ChoixDesign> = [
  {
    valeur: 'nouveau',
    fr: { nom: 'Nouveau', description: 'Menu noir, cartes blanches, recherche rapide Ctrl K.' },
    pt: { nom: 'Novo', description: 'Menu preto, cartões brancos, pesquisa rápida Ctrl K.' },
  },
  {
    valeur: 'retro',
    fr: { nom: 'Rétro', description: 'Le design d’avant : menu clair, en-tête simple.' },
    pt: { nom: 'Retro', description: 'O design anterior: menu claro, cabeçalho simples.' },
  },
  // Proposé au super admin seul, dans l'espace société (designFinalPermis).
  {
    valeur: 'final',
    fr: { nom: 'Final', description: 'Visible de vous seul. Les écrans pas encore refaits gardent le design Nouveau.' },
    pt: { nom: 'Final', description: 'Visível só para si. Os ecrãs ainda por refazer mantêm o design Novo.' },
  },
]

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
export default function CarteDesign({ isPt, orgRole }: Readonly<{ isPt: boolean; orgRole?: string }>) {
  const [choixDuCompte, choisirDesign] = useDesignPro()
  const finalPermis = designFinalPermis(orgRole, useLienPanneauAdmin() !== null)
  const design = designAffiche(choixDuCompte, finalPermis)
  // ⌘K sur Mac, Ctrl K ailleurs : le raccourci que la barre du haut du nouveau design accepte.
  const raccourci = useLibelleRaccourciRecherche()

  const choisir = (valeur: DesignPro) => {
    if (valeur === design) return
    const enregistre = choisirDesign(valeur)
    if (!enregistre) {
      toast.info(isPt
        ? 'Design aplicado só a esta página: o navegador não deixa guardar a escolha.'
        : 'Design appliqué à cette page seulement : le navigateur ne permet pas d’enregistrer ce choix.')
    }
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
          {CHOIX.filter(choix => choix.valeur !== 'final' || finalPermis).map(choix => {
            const textes = isPt ? choix.pt : choix.fr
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
                  <b>{textes.nom}</b>
                  <small>{textes.description.replace('Ctrl K', raccourci)}</small>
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
