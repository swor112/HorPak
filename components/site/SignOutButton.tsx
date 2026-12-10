'use client';

import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import Icon from './Icon';

export default function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  return (
    <button type="button" className={className} onClick={async () => { await createClient().auth.signOut(); router.push('/'); router.refresh(); }}><Icon name="logout" /><span>ออกจากระบบ</span></button>
  );
}
