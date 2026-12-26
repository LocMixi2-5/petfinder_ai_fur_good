import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { twins } from './core/contract'

export type Lang = 'en' | 'ms'
const Language = createContext<{ lang: Lang; change: (l: Lang) => void }>({ lang: 'en', change: () => {} })

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, change] = useState<Lang>(() => {
    const query = new URLSearchParams(location.search).get('lang')
    try { return (query ?? localStorage.getItem('tajaekor-lang')) === 'ms' ? 'ms' : 'en' }
    catch { return query === 'ms' ? 'ms' : 'en' }
  })
  useEffect(() => {
    document.documentElement.lang = lang
    try { localStorage.setItem('tajaekor-lang', lang) } catch { /* storage disabled */ }
  }, [lang])
  return <Language.Provider value={{ lang, change }}>{children}</Language.Provider>
}

export function useLanguage() {
  const { lang, change } = useContext(Language)
  const t = (en: string, ms: string) => lang === 'ms' ? ms : en
  return { lang, change, t, speciesName: (species: string) =>
    species === 'Dog' ? t('Dog','Anjing') : t('Cat','Kucing'), milestone: (id: string) => milestoneName(id, lang) }
}

export function milestoneName(id: string, lang: Lang) {
  const rule = twins.discrete_milestones_rules.find(m => m.id === id)
  return (lang === 'ms' ? rule?.label_ms : rule?.label) ?? id
}
export const rm = (value: number) => 'RM ' + value.toLocaleString('en-MY', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })

export function LanguageSwitch() {
  const { lang, change } = useLanguage()
  return <div className="languages" translate="no" role="group" aria-label="Language / Bahasa">
    {(['en','ms'] as const).map(l => <button key={l} lang={l} aria-pressed={l === lang}
      onClick={() => change(l)}><span>{l === 'ms' ? 'BM' : 'EN'}</span></button>)}
  </div>
}
