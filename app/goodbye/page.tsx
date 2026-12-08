import Link from 'next/link';

export default function GoodbyePage() {
  return (
    <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center p-6">
      <div className="max-w-md space-y-4 text-center">
        <h1 className="text-2xl font-black" data-testid="goodbye">Your account has been deleted</h1>
        <p className="text-zinc-400">Your personal details were removed and you have been signed out. Thank you for using ScholarGrid.</p>
        <Link href="/" className="inline-block text-emerald-400 font-bold">Back to the home page</Link>
      </div>
    </div>
  );
}
