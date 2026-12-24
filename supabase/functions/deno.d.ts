/** ส่วนของ Deno ที่ Edge Functions ใช้ (ให้ tsc ตรวจชนิดข้อมูลได้โดยไม่ต้องติดตั้ง Deno) */
declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};
