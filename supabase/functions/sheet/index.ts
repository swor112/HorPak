// ส่งข้อมูลให้ Google Sheets (=IMPORTDATA) อ่านอย่างเดียว · ตรวจรหัสในฐานข้อมูล (sheet_feed)
const TABS = new Set(['bookings', 'complaints', 'verifications', 'users']);
const H = { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
Deno.serve(async (req: Request) => {
  const u = new URL(req.url);
  const k = u.searchParams.get('k') ?? '';
  const t = u.searchParams.get('t') ?? '';
  if (req.method !== 'GET' || k.length !== 43 || !TABS.has(t)) return new Response('not found', { status: 404 });
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/sheet_feed', {
    method: 'POST',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: k, p_tab: t }),
  });
  if (!r.ok) { console.error('sheet_feed', r.status); return new Response('error', { status: 500 }); }
  const csv = await r.json();
  if (csv === null) return new Response('not found', { status: 404 });
  return new Response(csv === '' ? '""' : csv, { headers: H });
});
