import type { Metadata } from 'next'
import { getServerTranslation } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getServerTranslation()
  return {
    title: locale === 'pt' ? 'Abrir o seu espaço de residente — VITFIX' : 'Ouvrir votre espace de résident — VITFIX',
    robots: { index: false, follow: false },
  }
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
