import { AVATARS_AGENTS_BTP } from '@/lib/btp/agents/avatars'

/** Portrait de l'assistante comptable. */
export function Lea() {
  // eslint-disable-next-line @next/next/no-img-element -- petite image déjà à sa taille
  return <span className="cia-av has-img"><img className="av-img" src={AVATARS_AGENTS_BTP.lea} alt="" /></span>
}
