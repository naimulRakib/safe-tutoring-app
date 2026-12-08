import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { signOut } from '@/lib/portal/actions';

/** Where a suspended person lands: what happened, and what they can still do. */
export default async function SuspendedPage() {
  const user = await requireUser({ allowSuspended: true }).catch(() => null);
  if (!user) redirect('/login');
  if (user.suspendedReason === null) redirect('/home');
  return (
    <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center p-6">
      <div className="max-w-md space-y-4 text-center">
        <ShieldAlert className="mx-auto text-red-400" size={40} />
        <h1 className="text-2xl font-black">Your account is suspended</h1>
        <p className="text-zinc-400">An admin suspended this account, so you cannot post, apply, message or agree terms for now.</p>
        <p className="text-sm bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-zinc-300" data-testid="suspended-reason">Reason: {user.suspendedReason}</p>
        <p className="text-xs text-zinc-500">If you think this is a mistake, contact the ScholarGrid team. See our <Link href="/terms" className="underline">terms</Link>.</p>
        <form action={signOut}><button className="text-sm text-zinc-400 hover:text-white underline">Sign out</button></form>
      </div>
    </div>
  );
}
