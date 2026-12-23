import type { Metadata } from 'next'
import { getServerTranslation } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getServerTranslation()
  return {
    ...(locale === 'pt' ? {
      title: 'Pedir acesso à administração de condomínios — VITFIX',
      description: 'Administradores de condomínios: peça acesso ao espaço de gestão VITFIX. A nossa equipa responde-lhe.',
    } : {
      title: 'Demander un accès syndic — VITFIX',
      description: 'Syndics et gestionnaires d’immeubles : demandez un accès à l’espace de gestion VITFIX. Notre équipe vous répond.',
    }),
    alternates: { canonical: 'https://vitfix.io/syndic/register/' },
  }
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
