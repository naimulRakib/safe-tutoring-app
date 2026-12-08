/**
 * Shared safety net for the browser tests: they create real accounts in the real
 * database (e2e-…@example.com). If a run is cut off (closed terminal, crash,
 * timeout) its own cleanup never runs and test accounts are left behind, one of
 * them possibly with admin rights. So:
 *   - removeStale(): at the START of every run, delete test accounts (and their
 *     uploaded files) left by an earlier run that is clearly over (> 20 min old);
 *   - onInterrupt(): if THIS run is stopped with Ctrl-C / kill, clean up first.
 * Only accounts matching e2e-%@example.com are ever touched.
 */
export async function removeStale(admin, sql, olderThanMinutes = 20) {
  const users = await sql`select id, email from auth.users where email like 'e2e-%@example.com' and created_at < now() - make_interval(mins => ${olderThanMinutes})`;
  if (!users.length) return 0;
  const files = (await sql`select name from storage.objects where bucket_id = 'verification' and (storage.foldername(name))[1] = any(${users.map((u) => String(u.id))})`).map((f) => f.name);
  if (files.length) await admin.storage.from('verification').remove(files);
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
  console.log(`(removed ${users.length} test account(s) left over from an earlier interrupted run)`);
  return users.length;
}

export function onInterrupt(cleanup) {
  let done = false;
  const run = async (signal) => {
    if (done) return;
    done = true;
    console.log(`\n${signal}: cleaning up test accounts before exiting…`);
    try { await cleanup(); } finally { process.exit(130); }
  };
  process.once('SIGINT', () => run('SIGINT'));
  process.once('SIGTERM', () => run('SIGTERM'));
}
