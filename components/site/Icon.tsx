/** ไอคอนเส้น (stroke) ชุดเดียวทั้งเว็บ · ใช้ currentColor จึงเปลี่ยนสีตามตัวหนังสือ */
const P: Record<string, React.ReactNode> = {
  home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v9.5h13V10" /><path d="M10 19.5v-5h4v5" /></>,
  building: <><path d="M4 20.5V5.5l8-2.5v17.5" /><path d="M12 8.5l8 2.5v9.5" /><path d="M2.5 20.5h19" /><path d="M7 8h2M7 11.5h2M7 15h2M15 13.5h2M15 17h2" /></>,
  house: <><path d="M2.5 12 12 4l9.5 8" /><path d="M16.5 6.5V4h2.5v4.6" /><path d="M5 10.5v10h14v-10" /><rect x="7.5" y="13" width="3.5" height="3" /><path d="M14 20.5v-6h2.5v6" /></>,
  truck: <><path d="M2.5 6.5h11v10h-11z" /><path d="M13.5 10h4l3.5 3.5v3h-7.5" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>,
  wrench: <path d="M20 7.2a4.8 4.8 0 0 1-6.4 5.6l-6.9 6.9a1.9 1.9 0 0 1-2.7-2.7l6.9-6.9A4.8 4.8 0 0 1 16.8 4l-3 3 .7 2.5 2.5.7z" />,
  shirt: <><path d="M8.5 3.5 3 6.5l2 4 2-1v11h10v-11l2 1 2-4-5.5-3" /><path d="M8.5 3.5a3.5 3.5 0 0 0 7 0" /></>,
  phone: <path d="M5 3.5h3.5l1.5 4.5-2.2 1.4a11 11 0 0 0 4.8 4.8l1.4-2.2 4.5 1.5V17a2 2 0 0 1-2 2A15.5 15.5 0 0 1 3 5.5a2 2 0 0 1 2-2z" />,
  facebook: <path d="M14.5 21v-7.5h2.8l.5-3.3h-3.3V8.1c0-1 .5-1.8 1.8-1.8h1.6V3.4c-.6-.1-1.4-.2-2.2-.2-2.6 0-4.3 1.6-4.3 4.4v2.6H8.5v3.3h2.9V21z" />,
  bed: <><path d="M3 18.5V6" /><path d="M3 14h18v4.5" /><path d="M21 14v-2.5a3 3 0 0 0-3-3h-7v5.5" /><circle cx="7" cy="11" r="1.8" /></>,
  swap: <><path d="M4 9a8 8 0 0 1 14-3.5L20 8" /><path d="M20 3.5V8h-4.5" /><path d="M20 15a8 8 0 0 1-14 3.5L4 16" /><path d="M4 20.5V16h4.5" /></>,
  tag: <><path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9z" /><circle cx="8.5" cy="8.5" r="1.6" /></>,
  heart: <path d="M12 20.5s-7.5-4.6-9.6-9.2C.9 7.9 2.9 4 6.6 4c2.1 0 3.7 1.1 4.6 2.6.9-1.5 2.5-2.6 4.6-2.6 3.7 0 5.7 3.9 4.2 7.3-2 4.6-8 9.2-8 9.2z" />,
  bolt: <path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12z" />,
  shield: <><path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z" /><path d="m8.8 12 2.2 2.2 4.3-4.4" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></>,
  filter: <path d="M3.5 5h17l-6.5 8v6l-4 1.5V13z" />,
  megaphone: <><path d="M3.5 10v4a1 1 0 0 0 1 1h2.5l8.5 4.5v-15L7 9H4.5a1 1 0 0 0-1 1z" /><path d="M7.5 15l1.5 5h2.5l-1-4.5" /><path d="M19 9.5a3.5 3.5 0 0 1 0 5" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4.5V11h-6.5" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="m9 15 2 2 4-4" /></>,
  list: <><path d="M9 6.5h11.5M9 12h11.5M9 17.5h11.5" /><circle cx="4.5" cy="6.5" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="17.5" r="1" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6" /></>,
  login: <><path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5" /><path d="M10 16.5 14.5 12 10 7.5M14.5 12H3.5" /></>,
  down: <path d="m6 9 6 6 6-6" />,
  right: <path d="m9 6 6 6-6 6" />,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></>,
  news: <><rect x="3.5" y="4.5" width="14" height="15" rx="2" /><path d="M17.5 8.5h3v9a2 2 0 0 1-4 0M7 8.5h7M7 12h7M7 15.5h4" /></>,
  sparkles: <><path d="M12 3.5l1.6 4.4 4.4 1.6-4.4 1.6L12 15.5l-1.6-4.4L6 9.5l4.4-1.6z" /><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></>,
  userplus: <><circle cx="10" cy="8" r="4" /><path d="M2.5 21c.8-4 3.8-6 7.5-6 1.5 0 2.9.3 4 .9" /><path d="M18.5 14v7M15 17.5h7" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />,
  logout: <><path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5" /><path d="M15 16.5 19.5 12 15 7.5M19.5 12H9" /></>,
  send: <><path d="M21 3 3 10.5l7 3.5 3.5 7z" /><path d="M21 3 10 14" /></>,
  edit: <><path d="M4 20h4L19.5 8.5l-4-4L4 16z" /><path d="m13 7 4 4" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  store: <><path d="M4 4h16l1.5 5.5a3.1 3.1 0 0 1-6.3 0 3.2 3.2 0 0 1-6.4 0 3.1 3.1 0 0 1-6.3 0z" /><path d="M4.5 13v7.5h15V13" /><path d="M9.5 20.5V16h5v4.5" /></>,
  link: <><path d="M10 14a4 4 0 0 0 6 .4l3-3a4.1 4.1 0 0 0-5.8-5.8l-1.5 1.5" /><path d="M14 10a4 4 0 0 0-6-.4l-3 3a4.1 4.1 0 0 0 5.8 5.8l1.5-1.5" /></>,
  chat: <><path d="M4 5.5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-5 3.5v-3.5H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z" /><path d="M8 10.5h8M8 13.5h5" /></>,
  pin: <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
};

export type IconName = keyof typeof P;

export default function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`ic${className ? ` ${className}` : ''}`} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>
  );
}
