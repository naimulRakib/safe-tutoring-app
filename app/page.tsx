import HomeUI from './component/Ui';
import { searchTutors } from '@/lib/portal/queries';

// Re-render at most once a minute so the featured tutors stay current without a query per visitor.
export const revalidate = 60;

export default async function Home() {
  // The landing page must still load if the database is briefly unreachable.
  const featured = await searchTutors(null, {}).then((t) => t.slice(0, 4)).catch(() => []);
  return <HomeUI featured={featured} />;
}
