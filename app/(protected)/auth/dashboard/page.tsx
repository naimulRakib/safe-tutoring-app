import { createClient } from '@/app/utils/supabase/server';
import { redirect } from 'next/navigation';
import TutorDashboard from './TutorDashboard';
import { User } from '@supabase/supabase-js';

export default async function DashboardPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  return <TutorDashboard user={user as User} />;
}
