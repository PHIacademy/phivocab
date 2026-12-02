import { redirect } from 'next/navigation';
import { supabaseServer } from '../lib/supabaseServer';

export default async function Home() {
  const supabase = supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  redirect(profile?.role === 'teacher' ? '/dashboard' : '/drill');
}
