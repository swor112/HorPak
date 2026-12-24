'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import Icon from './Icon';
import { useT } from './LangProvider';

/** ออกจากระบบ · เน็ตหลุด = ยังอยู่ในระบบ ต้องบอกให้กดใหม่ (ไม่งั้นคนใช้เครื่องรวมจะเข้าใจว่าออกแล้ว) */
export default function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const { t } = useT();
  const [failed, setFailed] = useState(false);
  const out = async () => {
    setFailed(false);
    const { error } = await createClient().auth.signOut();
    if (error) return setFailed(true);
    router.push('/');
    router.refresh();
  };
  return (
    <button type="button" className={className} onClick={out}><Icon name="logout" /><span role={failed ? 'alert' : undefined}>{failed ? t('ยังออกไม่สำเร็จ กดอีกครั้ง', 'Not logged out yet. Tap again') : t('ออกจากระบบ', 'Log out')}</span></button>
  );
}
