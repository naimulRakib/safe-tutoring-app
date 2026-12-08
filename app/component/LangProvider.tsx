'use client';

import { createContext, useContext, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Languages } from 'lucide-react';
import { translator, type Lang, type TKey } from '@/lib/i18n/dict';
import { setLang } from '@/lib/i18n/actions';

const LangContext = createContext<Lang>('en');

export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

/** For client components: const t = useT(); t('login.submit') */
export function useT(): (key: TKey) => string {
  return translator(useContext(LangContext));
}
export const useLang = () => useContext(LangContext);

/** "বাংলা" / "English" switch. */
export function LanguageToggle({ className = '' }: { className?: string }) {
  const lang = useLang();
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" data-testid="lang-toggle" aria-label={t('lang.switchLabel')} title={t('lang.switchLabel')} disabled={pending}
      onClick={() => start(async () => { await setLang(lang === 'en' ? 'bn' : 'en'); router.refresh(); })}
      className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm text-zinc-300 hover:text-white hover:bg-zinc-800/70 shrink-0 disabled:opacity-50 ${className}`}>
      <Languages size={16} aria-hidden /> <span lang={lang === 'en' ? 'bn' : 'en'}>{t('lang.switch')}</span>
    </button>
  );
}
