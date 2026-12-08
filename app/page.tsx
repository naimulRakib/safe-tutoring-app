import { unstable_cache } from 'next/cache';
import HomeUI from './component/Ui';
import { searchTutors } from '@/lib/portal/queries';
import { getLang } from '@/lib/i18n/server';

// Featured tutors are cached for a minute (the page itself depends on the visitor's language).
const featuredTutors = unstable_cache(async () => (await searchTutors(null, {})).slice(0, 4), ['featured-tutors'], { revalidate: 60 });

export default async function Home() {
  // The landing page must still load if the database is briefly unreachable.
  const [featured, lang] = await Promise.all([featuredTutors().catch(() => []), getLang()]);
  return <HomeUI featured={featured} lang={lang} />;
}
