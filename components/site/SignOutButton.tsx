'use client';

import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import Icon from './Icon';
import { useT } from './LangProvider';

export default function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const { t } = useT();
  return (
    <button type="button" className={className} onClick={async () => { await createClient().auth.signOut(); router.push('/'); router.refresh(); }}><Icon name="logout" /><span>{t('ออกจากระบบ', 'Log out')}</span></button>
  );
}
