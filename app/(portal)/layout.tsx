import Link from 'next/link';
import type { ReactNode } from 'react';
import { GraduationCap } from 'lucide-react';
import { requireUser, type AuthedUser } from '@/lib/auth';
import { signOut } from '@/lib/portal/actions';
import { btnGhost, btnPrimary } from '@/app/component/portal/ui';

const NAV: Record<'student' | 'tutor', Array<{ href: string; label: string }>> = {
  student: [
    { href: '/student', label: 'My requests' },
    { href: '/student/posts/new', label: 'New request' },
    { href: '/tutors', label: 'Find tutors' },
    { href: '/map', label: 'Map' },
    { href: '/profile', label: 'Profile' },
  ],
  tutor: [
    { href: '/tutor', label: 'Tuition feed' },
    { href: '/map', label: 'Map' },
    { href: '/tutor/applications', label: 'My applications' },
    { href: '/profile', label: 'Profile' },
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
              {NAV[user.role].map((item) => (
                <Link key={item.href} href={item.href} className="px-3 py-2 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800/70 whitespace-nowrap">
                  {item.label}
                </Link>
              ))}
              <form action={signOut}>
                <button className="px-3 py-2 rounded-lg text-zinc-500 hover:text-red-300 whitespace-nowrap">Sign out</button>
              </form>
            </nav>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login" className={btnGhost}>Log in</Link>
              <Link href="/signup" className={btnPrimary}>Sign up</Link>
            </div>
          )}
        </div>
      </header>
      {/* overflow-wrap:anywhere is inherited by everything inside, so a long unbroken
          string a user typed (a link, a name, a title) wraps instead of stretching the
          page wider than a phone screen. break-words alone does not do this in flex rows. */}
      <main className="max-w-5xl mx-auto px-4 py-8 [overflow-wrap:anywhere]">{children}</main>
    </div>
  );
}
