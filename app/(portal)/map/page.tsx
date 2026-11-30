import { requirePage } from '@/lib/portal/session';
import { getMyProfile, listSubjects, mapPins, myOpenPosts } from '@/lib/portal/queries';
import { PageHeader } from '@/app/component/portal/ui';
import LocationCard from '@/app/component/portal/LocationCard';
import MapLoader from '@/app/component/portal/map/MapLoader';
import { redirect } from 'next/navigation';

/** The map: tutors for a student, requests for a tutor. Same page, the database decides what each role may see. */
export default async function MapPage() {
  const user = await requirePage();
  const me = await getMyProfile(user.id);
  if (!me?.fullName || !me.areaId) redirect('/profile?welcome=1');

  const [pins, subjects, myPosts] = await Promise.all([
    mapPins(user.id),
    listSubjects(),
    user.role === 'student' ? myOpenPosts(user.id) : Promise.resolve([]),
  ]);

  // Start the map on the first pin nearest to me (they are sorted by score; the area centre is a fine start)
  const start: [number, number] | null = pins.length ? [pins[0].lat, pins[0].lng] : null;

  return (
    <>
      <PageHeader
        title="Map"
        subtitle={user.role === 'student'
          ? 'Find tutors near you. Tap a pin to see why they match, then message them.'
          : 'Find requests near you that fit what you teach. Tap a pin to see the details and apply.'}
      />
      <div className="space-y-4">
        {user.role === 'tutor' && <LocationCard role="tutor" sharing={me.showOnMap} since={me.locationUpdatedAt} />}
        <MapLoader role={user.role} initialPins={pins} subjects={subjects} myPosts={myPosts} start={start} />
      </div>
    </>
  );
}
