import Link from 'next/link';
import NavPending from '@/app/component/portal/NavPending';
import type { ReactNode } from 'react';
import { GraduationCap } from 'lucide-react';
import { requireUser, type AuthedUser } from '@/lib/auth';
import { signOut } from '@/lib/portal/actions';
import { btnGhost, btnPrimary } from '@/app/component/portal/ui';
import { sosStatus } from '@/lib/portal/queries';
import SosButton from '@/app/component/portal/SosButton';
import NotificationBell from '@/app/component/portal/NotificationBell';
import { LanguageToggle } from '@/app/component/LangProvider';
import { getT } from '@/lib/i18n/server';
import type { TKey } from '@/lib/i18n/dict';

const NAV: Record<'student' | 'tutor', Array<{ href: string; label: TKey }>> = {
  student: [
    { href: '/student', label: 'nav.myRequests' },
    { href: '/student/posts/new', label: 'nav.newRequest' },
    { href: '/tutors', label: 'nav.findTutors' },
    { href: '/map', label: 'nav.map' },
    { href: '/classes', label: 'nav.classes' },
    { href: '/profile', label: 'nav.profile' },
  ],
  tutor: [
    { href: '/tutor', label: 'nav.feed' },
    { href: '/map', label: 'nav.map' },
    { href: '/tutor/applications', label: 'nav.myApplications' },
    { href: '/classes', label: 'nav.classes' },
    { href: '/profile', label: 'nav.profile' },
  ],
};

/** Shared shell. Browsing tutors is public, so signed-out visitors get a login/signup header instead. */
export default async function PortalLayout({ children }: { children: ReactNode }) {
  let user: AuthedUser | null = null;
  try {
    user = await requireUser();
  } catch {
    user = null;
  }

  const t = await getT();
  const sos = user ? await sosStatus(user.id).catch(() => ({ alertId: null, hasContact: true, unread: 0 })) : null;

  return (
    <div className="min-h-screen bg-[#050505] text-white">
      <header className="border-b border-zinc-800 bg-black/60 backdrop-blur sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <Link href={user ? '/home' : '/'} className="flex items-center gap-2 font-black tracking-tight">
            <span className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <GraduationCap size={18} className="text-emerald-400" />
            </span>
            ScholarGrid
          </Link>

          {user ? (
            <nav className="flex items-center gap-1 sm:gap-2 text-sm overflow-x-auto">
              {(user.isAdmin ? [...NAV[user.role], { href: '/admin', label: 'nav.admin' as TKey }] : NAV[user.role]).map((item) => (
                <Link key={item.href} href={item.href} className="px-3 py-2 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800/70 whitespace-nowrap">
                  {t(item.label)}<NavPending />
                </Link>
              ))}
              <NotificationBell initial={sos?.unread ?? 0} label={t('nav.notifications')} unreadWord={t('nav.unread')} />
              <LanguageToggle />
              <form action={signOut}>
                <button className="px-3 py-2 rounded-lg text-zinc-500 hover:text-red-300 whitespace-nowrap">{t('nav.signout')}</button>
              </form>
            </nav>
          ) : (
            <div className="flex items-center gap-2">
              <LanguageToggle />
              <Link href="/login" className={btnGhost}>{t('nav.login')}</Link>
              <Link href="/signup" className={btnPrimary}>{t('nav.signup')}</Link>
            </div>
          )}
        </div>
      </header>
      {/* overflow-wrap:anywhere is inherited by everything inside, so a long unbroken
          string a user typed (a link, a name, a title) wraps instead of stretching the
          page wider than a phone screen. break-words alone does not do this in flex rows.
          pb-28 leaves room at the end of every page so the floating SOS button never
          sits on top of the last button (e.g. "Save profile"). */}
      {user && sos && <SosButton activeAlertId={sos.alertId} hasContact={sos.hasContact} />}
      <main className="max-w-5xl mx-auto px-4 pt-8 pb-28 [overflow-wrap:anywhere]">{children}</main>
      <footer className="pb-24 text-center text-xs text-zinc-600">
        <Link href="/terms" className="hover:text-zinc-400">{t('footer.terms')}</Link> · <Link href="/privacy" className="hover:text-zinc-400">{t('footer.privacy')}</Link>
      </footer>
    </div>
  );
}
