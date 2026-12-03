import { attendanceRoutes } from './routes/attendance.ts';
import { authRoutes } from './routes/auth.ts';
import { departmentRoutes } from './routes/departments.ts';
import { deviceRoutes } from './routes/devices.ts';
import { employeeRoutes } from './routes/employees.ts';
import { meRoutes } from './routes/me.ts';
import { workplaceRoutes } from './routes/workplaces.ts';
import { corsHeaders, HttpError, json } from './lib/http.ts';

export interface Env {
  DB: D1Database;
  JWT_SECRET: string;
}

type Handler = (request: Request, env: Env, path: string) => Promise<Response>;

const ROUTES: [string, Handler][] = [
  ['/auth', authRoutes],
  ['/me', meRoutes],
  ['/employees', employeeRoutes],
  ['/departments', departmentRoutes],
  ['/workplaces', workplaceRoutes],
  ['/devices', deviceRoutes],
  ['/attendance', attendanceRoutes],
];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
    try {
      if (path === '/' || path === '/health') return json({ ok: true, service: 'ik-api' });
      for (const [prefix, handler] of ROUTES) {
        if (path === prefix || path.startsWith(prefix + '/')) return await handler(request, env, path);
      }
      return json({ error: 'Bulunamadı' }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Sunucu hatası' }, 500);
    }
  },
};
