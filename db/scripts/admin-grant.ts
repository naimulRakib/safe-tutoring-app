/**
 * db/scripts/admin-grant.ts — make an account an admin (or remove it).
 *
 *   npm run admin:grant -- someone@example.com
 *   npm run admin:grant -- someone@example.com --revoke
 *
 * The person must have signed up first. Admins can review tutor verification
 * documents and see SOS alerts. This is the ONLY way to become an admin: the
 * column cannot be written through the app or the public API.
 */
import postgres from 'postgres';

async function main() {
  const email = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const revoke = process.argv.includes('--revoke');
  if (!email) throw new Error('Usage: npm run admin:grant -- someone@example.com [--revoke]');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');

  const sql = postgres(url, { max: 1, prepare: false });
  try {
    const rows = await sql<{ id: string; role: string; is_admin: boolean }[]>`
      update app.profiles p set is_admin = ${!revoke}
        from auth.users u
       where u.id = p.id and lower(u.email) = lower(${email})
      returning p.id, p.role, p.is_admin`;
    if (rows.length === 0) throw new Error(`No account found for ${email}. They need to sign up first.`);
    console.log(`${email} is ${rows[0].is_admin ? 'now an ADMIN' : 'no longer an admin'} (role: ${rows[0].role}).`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
