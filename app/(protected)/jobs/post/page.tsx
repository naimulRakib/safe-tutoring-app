import { createClient } from '@/app/utils/supabase/server';
import { redirect } from 'next/navigation';
import PostJobForm from './PostJobForm';

export default async function PostJobPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  const role = profile?.role as string | undefined;
  if (role !== 'student') redirect('/dashboard');

  return <PostJobForm />;
}
