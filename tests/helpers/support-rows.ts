/** ฐานข้อมูลปลอมของแชททีมงาน: ตอบตาม gt / order / limit ที่โค้ดจริงส่งมา (ลำดับผิดหรือตัดผิดด้าน เทสต์จะจับได้) */
export type FakeMsg = { id: number; from_admin: boolean; body: string; created_at: string };
export type Ops = [string, ...unknown[]][];

export function pickRows(rows: FakeMsg[], ops: Ops): FakeMsg[] {
  const arg = (name: string) => ops.find((o) => o[0] === name);
  const gt = arg('gt')?.[2] as number | undefined;
  const newestFirst = (arg('order')?.[2] as { ascending?: boolean } | undefined)?.ascending === false;
  const out = rows.filter((r) => gt === undefined || r.id > gt)
    .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at) || a.id - b.id);
  if (newestFirst) out.reverse();
  return out.slice(0, (arg('limit')?.[1] as number | undefined) ?? 1000); // PostgREST ตัดที่ 1,000 แถว
}
