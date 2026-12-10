'use client';

import { useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useT } from '@/components/site/LangProvider';

type Props = { postId: number; liked: boolean; uid: string | null; label?: boolean };

/** ปุ่มหัวใจถูกใจประกาศ · ยังไม่ล็อกอิน → ไปหน้าเข้าสู่ระบบแล้วกลับมาหน้าเดิม */
export default function FavButton({ postId, liked: init, uid, label }: Props) {
  const { t } = useT();
  const router = useRouter();
  const path = usePathname();
  const sb = useMemo(() => createClient(), []);
  const [liked, setLiked] = useState(init);
  const [busy, setBusy] = useState(false);
  const [bump, setBump] = useState(0);

  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (!uid) return router.push(`/login?next=${encodeURIComponent(path)}`);
    if (busy) return;
    const next = !liked;
    setLiked(next); setBusy(true); if (next) setBump((n) => n + 1);
    const { error } = next
      ? await sb.from('favorites').insert({ user_id: uid, post_id: postId })
      : await sb.from('favorites').delete().eq('user_id', uid).eq('post_id', postId);
    setBusy(false);
    // กดซ้ำเร็วๆ จนได้ "มีอยู่แล้ว" ถือว่าถูกใจอยู่แล้ว · error อื่นคืนค่าเดิม
    if (error && !(next && error.code === '23505')) { setLiked(!next); return; }
    router.refresh();
  };

  return (
    <button type="button" className={`fav${liked ? ' on' : ''}${label ? ' lbl' : ''}`} onClick={toggle}
      aria-pressed={liked} aria-label={liked ? t('เลิกถูกใจ', 'Unsave') : t('ถูกใจ เก็บไว้ดูทีหลัง', 'Save for later')} title={liked ? t('เลิกถูกใจ', 'Unsave') : t('ถูกใจ เก็บไว้ดูทีหลัง', 'Save for later')}>
      <svg key={bump} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 4.5 6.6 4.5c2.1 0 3.7 1.1 4.6 2.6.9-1.5 2.5-2.6 4.6-2.6 3.7 0 5.7 3.9 4.2 7.3C19.5 16.4 12 21 12 21z" />
      </svg>
      {label && <span>{liked ? t('ถูกใจแล้ว', 'Saved') : t('ถูกใจ', 'Save')}</span>}
    </button>
  );
}
