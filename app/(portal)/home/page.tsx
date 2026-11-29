import { redirect } from 'next/navigation';
import { requirePage, portalHome } from '@/lib/portal/session';
import { getMyProfile } from '@/lib/portal/queries';

/** Signed-in landing: send people to their own portal, or to finish their profile first. */
export default async function HomePage() {
  const user = await requirePage();
  const me = await getMyProfile(user.id);
  if (!me?.fullName || !me.areaId) redirect('/profile?welcome=1');
  redirect(portalHome(user.role));
}
