'use client'

import { modulesDuRole } from '@/lib/btp/modules-des-autorisations'
import { useLocale } from '@/lib/i18n/context'
import type { ProTeamRole } from '@/lib/permissions'
import { Role } from '../commun/Etiquettes'
import { nomDuRoleDuCompte } from './lignes'

/** Les deux responsables de chantier ont les mêmes droits par défaut (`ecransDuSalarieDeTerrain`, lib/permissions.ts). */
const RANGEES: ReadonlyArray<readonly ProTeamRole[]> = [['GERANT'], ['SECRETAIRE'], ['COMPTABLE'], ['CONDUCTEUR_TRAVAUX', 'CHEF_CHANTIER'], ['OUVRIER']]

/** Ce que les noms des modules ne disent pas : de chaque écran, un salarié de terrain ne voit que ce qui le concerne. */
const PORTEE: Readonly<Partial<Record<ProTeamRole, { pt: string; fr: string }>>> = {
  CONDUCTEUR_TRAVAUX: {
    pt: 'Só as suas obras (consulta), o seu registo de horas e as suas contas, e a verificação das ferramentas e viaturas à sexta-feira.',
    fr: "Seulement ses chantiers (consultation), son pointage et ses notes de frais, et la vérification de l'outillage et des véhicules le vendredi.",
  },
  OUVRIER: { pt: 'Só as suas obras (consulta), o seu registo de horas e as suas contas.', fr: 'Seulement ses chantiers (consultation), son pointage et ses notes de frais.' },
}

/** Ce que chaque rôle ouvre par défaut. */
export default function CarteDesRoles({ noms }: Readonly<{ noms: ReadonlyMap<string, string> }>) {
  const isPt = useLocale() === 'pt'
  return (
    <article className="card mt">
      <h2 className="oc-h">{isPt ? 'Papéis & permissões' : 'Rôles et autorisations'}</h2>
      <div className="roles-l">
        {RANGEES.map((roles) => (
          <div className="role-i" key={roles[0]}>
            <div className="role-b">{roles.map((role) => <Role key={role} type={role}>{nomDuRoleDuCompte(role, isPt)}</Role>)}</div>
            <div>
              <DroitsParDefaut role={roles[0]} noms={noms} />
              {PORTEE[roles[0]] && <p className="pr-t">{PORTEE[roles[0]]?.[isPt ? 'pt' : 'fr']}</p>}
            </div>
          </div>
        ))}
      </div>
      <p className="cap">
        {isPt
          ? 'Só o gerente titular cria ou retira gerentes. Estes são os acessos por defeito: o botão «Editar» de cada membro abre ou fecha outros módulos. Para quem não é gerente, este ecrã fica só em leitura, mesmo com acesso completo.'
          : "Seul le gérant titulaire crée ou retire un gérant. Ce sont les droits par défaut : le bouton « Modifier » de chaque membre ouvre ou ferme d'autres modules. Pour qui n'est pas gérant, cet écran reste en lecture seule, même avec un accès complet."}
      </p>
    </article>
  )
}

/** Plus de modules fermés que cela : la phrase « sauf… » serait plus longue que la liste des modules ouverts. */
const EXCEPTIONS_EN_PHRASE = 3

function DroitsParDefaut({ role, noms }: Readonly<{ role: ProTeamRole; noms: ReadonlyMap<string, string> }>) {
  const isPt = useLocale() === 'pt'
  const nommes = (niveau: 'FULL' | 'READ' | 'NONE') => modulesDuRole(role, niveau).map((id) => ({ id, nom: noms.get(id) ?? id }))
  const [complets, enLecture, fermes] = [nommes('FULL'), nommes('READ'), nommes('NONE')]
  if (enLecture.length === 0 && fermes.length <= EXCEPTIONS_EN_PHRASE) {
    const tout = isPt ? 'Acesso completo a todos os módulos' : 'Accès complet à tous les modules'
    const sauf = isPt ? 'exceto' : 'sauf'
    const exceptions = fermes.map(({ nom }) => nom).join(', ')
    return <p className="pr-t">{exceptions ? `${tout}, ${sauf} ${exceptions}.` : `${tout}.`}</p>
  }
  const rangees = [{ libelle: isPt ? 'Completo' : 'Complet', modules: complets }, { libelle: isPt ? 'Leitura' : 'Lecture', modules: enLecture }]
  return rangees.filter(({ modules }) => modules.length > 0).map(({ libelle, modules }) => (
    <div className="pr" key={libelle}><span className="pr-l">{libelle}</span>{modules.map(({ id, nom }) => <span className="mchip" key={id}>{nom}</span>)}</div>
  ))
}
