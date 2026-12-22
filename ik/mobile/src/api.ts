import * as SecureStore from './storage';

import { API_URL as BASE_URL, DEMO } from './config';
import { createDemoApi } from './demo';
const TOKEN_KEY = 'ik_token';

export type Role = 'admin' | 'hr' | 'manager' | 'employee';

export interface Me {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  title: string | null;
  role: Role;
  company_name: string;
  department_name: string | null;
  workplace_id: string | null;
  workplace_name: string | null;
  login_email: string;
  plan: string | null;
  subscription_status: string | null;
  subscription_ok: boolean;
  trial_ends_at: number | null;
  kvkk_required: boolean;
  is_platform_admin: boolean;
  /** Şirketin Ayarlar → Roller ve yetkiler seçimine göre bu kullanıcının yapabildikleri */
  permissions?: Action[];
}

export type Action = 'review' | 'devices' | 'report' | 'employees' | 'visa' | 'settings' | 'leaves';

/** Eski sunucu sürümü permissions göndermezse role göre varsayılan. */
export function can(me: Pick<Me, 'role' | 'permissions'>, a: Action): boolean {
  if (me.permissions) return me.permissions.includes(a);
  if (me.role === 'admin' || me.role === 'hr') return true;
  return me.role === 'manager' && (a === 'review' || a === 'devices' || a === 'leaves');
}

export interface TenantSettings {
  id: string;
  name: string;
  timezone: string;
  workdays: number[];
  work_start: string;
  work_end: string;
  late_tolerance_min: number;
  morning_reminder_enabled: boolean;
  morning_reminder_time: string;
  evening_reminder_enabled: boolean;
  evening_reminder_time: string;
  auto_attendance_enabled: boolean;
  kvkk_version: number;
  kvkk_custom: boolean;
  plan: string;
  plan_name: string;
  subscription_status: string;
  seat_limit: number;
  active_employees: number;
  trial_ends_at: number | null;
  current_period_end: number | null;
}

export interface Invite {
  code: string;
  expires_at: number;
  share_text: string;
}

export interface EmployeeDetail extends Employee {
  phone: string | null;
  hire_date: string | null;
  manager_name: string | null;
  workplace_name: string | null;
  login_email: string | null;
  termination_date: string | null;
}

export interface AttendanceEvent {
  id: string;
  employee_id: string;
  employee_name?: string;
  type: 'in' | 'out';
  ts: number;
  status: 'accepted' | 'flagged' | 'approved' | 'rejected';
  source: 'app' | 'manual';
  /** Bölge izleme ile otomatik alınan kayıt */
  auto?: boolean;
  /** Yönetici saati düzelttiyse ilk kaydedilen saat */
  original_ts?: number | null;
  edited_at?: number | null;
  reasons: string[];
  reason_labels: string[];
  signals: {
    ip_match?: boolean;
    bssid_match?: boolean;
    gps?: { distance_m: number; accuracy_m: number | null; within: boolean } | null;
    device?: string;
    mocked?: boolean;
  };
  note: string | null;
}

export type DayKind = 'workday' | 'half_day' | 'weekend' | 'holiday';

export interface Day {
  date: string;
  kind: DayKind;
  holiday_name: string | null;
  late_minutes: number;
  first_in: number | null;
  last_out: number | null;
  worked_seconds: number;
  open: boolean;
  missing_out: boolean;
  flagged: number;
  events: AttendanceEvent[];
}

export type SignoffStatus = 'not_due' | 'pending' | 'approved' | 'disputed' | 'changed' | 'answered';
export interface Signoff {
  id: string;
  decision: 'approved' | 'disputed';
  note: string | null;
  hash: string;
  created_at: number;
  ip: string | null;
  user_agent: string | null;
  resolved_at: number | null;
  resolution_note: string | null;
  resolved_by_name: string | null;
}
export interface MonthTotals {
  workdays: number; days_present: number; days_absent: number; worked_seconds: number;
  late_days: number; late_minutes: number; missing_out: number; flagged: number;
  days_leave?: number;
}
/** Onaylı izin günü (puantajda "gelmedi" yerine gösterilir) */
export interface DayLeave { code: string; name: string; paid: boolean; half: boolean }

export interface LeaveType {
  id: string; code: string; name: string; paid: number; counting: 'workdays' | 'calendar';
  uses_balance: number; max_days: number | null; active: number; sort: number;
}
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export interface LeaveRequest {
  id: string; employee_id: string; type_id: string; type_code: string; type_name: string;
  start_date: string; end_date: string; half_day: number; days: number; note: string | null;
  status: LeaveStatus; decision_note: string | null; decided_by_name: string | null; created_at: number;
  first_name?: string; last_name?: string; title?: string | null; department_name?: string | null; can_decide?: boolean;
  /** Hastalık raporu eki (yoksa null) */
  report_id?: string | null; report_name?: string | null; report_type?: string | null; report_size?: number | null;
  report_institution?: string | null; report_uploaded_at?: number | null;
}
export interface SickReportInput { start_date: string; end_date: string; institution?: string; note?: string }
export interface LeaveBalance {
  hire_date: string | null; birth_date: string | null; service_years: number;
  earned: number; adjustments: number; used: number; pending: number; remaining: number; available: number;
  next: { year: number; date: string; days: number } | null;
}
export interface MyLeaves { today: string; balance: LeaveBalance; types: LeaveType[]; requests: LeaveRequest[] }
export interface NewLeave { type_id: string; start_date: string; end_date: string; half_day?: boolean; note?: string }

/** Aylık puantaj: çalışan ay sonunda inceleyip onaylar ya da itiraz eder */
export interface MonthSheet {
  month: string;
  month_name: string;
  from: string;
  to: string;
  today: string;
  due: boolean;
  hash: string;
  status: SignoffStatus;
  signoff: Signoff | null;
  history?: Signoff[];
  totals: MonthTotals;
  days: (Omit<Day, 'open' | 'events'> & { future: boolean; leave?: DayLeave | null; events: Pick<AttendanceEvent, 'id' | 'type' | 'ts' | 'status' | 'source' | 'reason_labels'>[] })[];
}

export interface Today extends Day {
  next_action: 'in' | 'out';
  open_since: number | null;
  /** Son 7 günde çıkışı eksik kalan ve düzeltme talebi bırakılmamış günler */
  missing_out_days: string[];
  auto_attendance: boolean;
}

export type CorrectionStatus = 'open' | 'done' | 'rejected' | 'cancelled';
export interface Correction {
  id: string; employee_id: string; employee_name: string; department_name: string | null;
  date: string; message: string; proposed_in: string | null; proposed_out: string | null;
  status: CorrectionStatus; response: string | null; resolved_by_name: string | null; resolved_at: number | null; created_at: number;
}
export interface NewCorrection { date: string; message: string; proposed_in?: string; proposed_out?: string }
export type PunchSkipped = {
  skipped: true; message: string; disabled?: boolean; resumed?: boolean; unverified?: boolean;
  /** Otomatik kayıt için koşul henüz oluşmadı: şirket Wi-Fi'si / konum bekleniyor ya da hâlâ işyerinde */
  waiting?: 'wifi' | 'location' | 'leave';
};

export interface DailyRow {
  id: string;
  first_name: string;
  last_name: string;
  title: string | null;
  department_name: string | null;
  first_in: number | null;
  last_out: number | null;
  worked_seconds: number;
  open: boolean;
  missing_out: boolean;
  flagged: number;
  late_minutes: number;
  kind: DayKind;
  state: 'iceride' | 'cikti' | 'gelmedi' | 'izinli';
  leave?: DayLeave | null;
}

export interface Birthday { id: string; first_name: string; last_name: string; title: string | null; day: string; in_days: number }

type HPerson = { id: string; first_name: string; last_name: string; title: string | null; department_name: string | null };
/** Ana ekran: yaklaşan doğum günleri (14 gün), iş yıldönümleri, bugün izinli olanlar (şirket geneli) */
export interface Highlights {
  birthdays: (HPerson & { day: string; in_days: number })[];
  anniversaries: (HPerson & { day: string; in_days: number; years: number })[];
  on_leave: (HPerson & { until: string; half_day: boolean; leave_name: string | null })[];
}

export interface Daily {
  date: string;
  kind: DayKind | null;
  holiday_name: string | null;
  totals: { employees: number; present: number; inside: number; absent: number; late: number; flagged: number; leave?: number };
  rows: DailyRow[];
  /** Bugün ve sonraki 7 günde doğum günü olanlar (ekip kapsamı) */
  birthdays?: Birthday[];
}

export interface Employee {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  title: string | null;
  department_id: string | null;
  department_name: string | null;
  status: 'active' | 'passive';
  role?: Role | null;
  has_account?: number;
  invite_pending?: number;
  phone?: string | null;
  hire_date?: string | null;
  manager_id?: string | null;
}

export interface Department {
  id: string;
  name: string;
  employee_count: number;
}

export interface Workplace {
  id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  radius_m: number;
  allowed_ips: string[];
  wifi_bssids: string[];
  require_device_binding: boolean;
}

export interface Device {
  id: string;
  employee_id: string;
  employee_name: string;
  platform: string | null;
  model: string | null;
  status: 'pending' | 'approved' | 'revoked';
  created_at: number;
}

export interface PunchInput {
  type?: 'in' | 'out';
  device_uid: string;
  lat?: number;
  lng?: number;
  accuracy_m?: number | null;
  is_mocked?: boolean;
  ssid?: string | null;
  bssid?: string | null;
  /** 'geofence': arka planda otomatik kayıt */
  trigger?: 'geofence';
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Çalışana özel belge (vize). İçeriği yalnızca çalışan açabilir; yöneticiler yalnızca bu bilgileri görür. */
export interface EmployeeDocument {
  id: string;
  category: 'visa';
  title: string;
  country: string | null;
  valid_until: string | null;
  file_name: string;
  content_type: string;
  size: number;
  created_at: number;
  first_downloaded_at: number | null;
  download_count: number;
  uploaded_by_name: string | null;
}

/** Seçilen dosya: telefonda uri, web'de File nesnesi. */
export interface PickedFile { uri: string; name: string; mimeType?: string; file?: Blob }

export interface DocumentUpload { title: string; country?: string; valid_until?: string }

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}


// ── Özlük bilgileri
export type Education = { id: string; level: string; status: string; school: string; department: string | null; start_year: number | null; end_year: number | null };
export type EducationInput = Omit<Education, 'id'>;
export type PersonalProfile = {
  access: 'full' | 'self' | 'limited';
  profile: Record<string, string | number | null>;
  education: Education[];
  summary: { status: string | null; highest_level: string | null; last_school: string | null; last_department: string | null } | null;
  completion: { total: number; done: number; percent: number; missing: { key: string; label: string }[] } | null;
  editable: string[];
};
const prof = (eid?: string) => (eid ? `/employees/${eid}` : '/me');

async function request<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = await SecureStore.getItem(TOKEN_KEY);
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        // FormData'da içerik türünü (sınır değeriyle) fetch kendisi koyar
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized?.();
  if (!res.ok) throw new ApiError(res.status, (data as any).error ?? (data as any).message ?? 'İstek başarısız');
  return data as T;
}

const q = (params: Record<string, string | undefined>) => {
  const s = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
    .join('&');
  return s ? `?${s}` : '';
};

function formWithFile(file: PickedFile) {
  const fd = new FormData();
  if (file.file) fd.append('file', file.file, file.name);
  else fd.append('file', { uri: file.uri, name: file.name, type: file.mimeType ?? 'application/octet-stream' } as any);
  return fd;
}

const realApi = {
  auth: {
    async login(email: string, password: string) {
      const r = await request<{ token: string }>('/auth/login', { method: 'POST', body: { email, password } });
      await SecureStore.setItem(TOKEN_KEY, r.token);
    },
    async setup(body: { company_name: string; first_name: string; last_name: string; email: string; password: string; accept_terms: boolean }) {
      const r = await request<{ token: string }>('/auth/setup', { method: 'POST', body });
      await SecureStore.setItem(TOKEN_KEY, r.token);
    },
    inviteInfo: (code: string) =>
      request<{ company: string; first_name: string; last_name: string; email: string | null; is_reset: boolean }>(
        '/auth/invite-info', { method: 'POST', body: { code } }
      ),
    async acceptInvite(body: { code: string; password: string; email?: string }) {
      const r = await request<{ token: string }>('/auth/accept-invite', { method: 'POST', body });
      await SecureStore.setItem(TOKEN_KEY, r.token);
    },
    logout: () => SecureStore.deleteItem(TOKEN_KEY),
    hasSession: async () => !!(await SecureStore.getItem(TOKEN_KEY)),
  },
  me: () => request<Me>('/me'),
  highlights: () => request<Highlights>('/me/highlights'),
  consent: {
    get: () => request<{ version: number; text: string }>('/me/consent'),
    accept: (version: number) => request('/me/consent', { method: 'POST', body: { version } }),
  },
  account: {
    changePassword: (current_password: string, new_password: string) =>
      request('/me/password', { method: 'PUT', body: { current_password, new_password } }),
    delete: (password: string) => request('/me/delete', { method: 'POST', body: { password } }),
    setPushToken: (token: string, platform: string) =>
      request('/me/push-token', { method: 'PUT', body: { token, platform } }),
    clearPushToken: (token?: string) => request('/me/push-token', { method: 'DELETE', body: token ? { token } : {} }),
  },
  tenant: {
    get: () => request<TenantSettings>('/tenant'),
    update: (body: Partial<TenantSettings>) => request<TenantSettings>('/tenant', { method: 'PUT', body }),
    delete: (password: string, confirm_name: string) =>
      request('/tenant/delete', { method: 'POST', body: { password, confirm_name } }),
  },
  reports: {
    link: (month: string) => request<{ url: string }>('/reports/link', { method: 'POST', body: { month } }),
    /** Çalışan raporu (künye + yetkiye göre kişisel bilgiler); sensitive: kimlik no, IBAN vb. (yalnızca İK, denetime yazılır). */
    employeesLink: (sensitive = false) => request<{ url: string }>('/reports/link', { method: 'POST', body: { kind: 'employees', sensitive } }),
  },
  timesheet: {
    mine: (month?: string) => request<MonthSheet>(`/me/timesheet${q({ month })}`),
    sign: (b: { month: string; decision: 'approve' | 'dispute'; hash: string; note?: string }) =>
      request<MonthSheet>('/me/timesheet/sign', { method: 'POST', body: b }),
  },
  leaves: {
    types: () => request<LeaveType[]>('/leaves/types'),
    mine: () => request<MyLeaves>('/me/leaves'),
    preview: (b: NewLeave) => request<{ days: number; available: number | null }>('/me/leaves/preview', { method: 'POST', body: b }),
    create: (b: NewLeave) => request<LeaveRequest>('/me/leaves', { method: 'POST', body: b }),
    cancel: (id: string) => request<LeaveRequest>(`/me/leaves/${id}/cancel`, { method: 'POST' }),
    list: (status?: LeaveStatus) => request<LeaveRequest[]>(`/leaves${q({ status })}`),
    decide: (id: string, decision: 'approve' | 'reject', note?: string) =>
      request<LeaveRequest>(`/leaves/${id}/decide`, { method: 'POST', body: { decision, note } }),
    /** Hastalık raporu: yeni "Hastalık (rapor)" izin talebi + dosya */
    uploadReport: (file: PickedFile, b: SickReportInput) => {
      const fd = formWithFile(file);
      fd.append('start_date', b.start_date);
      fd.append('end_date', b.end_date);
      if (b.institution) fd.append('institution', b.institution);
      if (b.note) fd.append('note', b.note);
      return request<LeaveRequest>('/me/leaves/report', { method: 'POST', body: fd });
    },
    /** Var olan izne rapor ekler / değiştirir (sahibi ya da onaylayabilen) */
    attachReport: (id: string, file: PickedFile, institution?: string) => {
      const fd = formWithFile(file);
      if (institution) fd.append('institution', institution);
      return request<LeaveRequest>(`/leaves/${id}/report`, { method: 'POST', body: fd });
    },
    reportLink: (id: string) => request<{ url: string; expires_in: number }>(`/leaves/${id}/report/link`),
  },
  profile: {
    get: (eid?: string) => request<PersonalProfile>(`${prof(eid)}/profile`),
    save: (eid: string | undefined, patch: Record<string, unknown>) => request<PersonalProfile>(`${prof(eid)}/profile`, { method: 'PUT', body: patch }),
    reveal: (eid: string | undefined, field: string) =>
      request<{ field: string; value: string | null }>(`${prof(eid)}/profile/reveal`, { method: 'POST', body: { field } }).then((r) => r.value),
    addEducation: (eid: string, e: EducationInput) => request<PersonalProfile>(`/employees/${eid}/education`, { method: 'POST', body: e }),
    updateEducation: (eid: string, id: string, e: EducationInput) => request<PersonalProfile>(`/employees/${eid}/education/${id}`, { method: 'PUT', body: e }),
    removeEducation: (eid: string, id: string) => request<PersonalProfile>(`/employees/${eid}/education/${id}`, { method: 'DELETE' }),
  },
  network: () => request<{ ip: string | null }>('/me/network'),
  devices: {
    register: (body: { device_uid: string; platform: string; model: string | null }) =>
      request<{ id: string; status: Device['status'] }>('/devices/register', { method: 'POST', body }),
    list: (status?: string) => request<Device[]>(`/devices${q({ status })}`),
    approve: (id: string) => request(`/devices/${id}/approve`, { method: 'POST' }),
    revoke: (id: string) => request(`/devices/${id}/revoke`, { method: 'POST' }),
  },
  attendance: {
    punch: (body: PunchInput) => request<AttendanceEvent | PunchSkipped>('/attendance/punch', { method: 'POST', body }),
    geofences: () => request<{ enabled: boolean; regions: { id: string; name: string; lat: number; lng: number; radius_m: number }[] }>('/me/geofences'),
    /** Yönetici: kayıt ekle / saatini düzelt / geçersiz say (gerekçe zorunlu) */
    manual: (body: { employee_id: string; type: 'in' | 'out'; date: string; time: string; note: string }) =>
      request<{ id: string }>('/attendance/manual', { method: 'POST', body }),
    edit: (id: string, body: { time?: string; type?: 'in' | 'out'; note: string }) =>
      request<AttendanceEvent>(`/attendance/${id}`, { method: 'PATCH', body }),
    remove: (id: string, note: string) => request<{ ok: true }>(`/attendance/${id}`, { method: 'DELETE', body: { note } }),
    corrections: {
      mine: () => request<Correction[]>('/attendance/corrections?mine=1'),
      list: (p: { status?: string; employee_id?: string } = {}) => request<Correction[]>(`/attendance/corrections${q(p)}`),
      create: (body: NewCorrection) => request<Correction>('/attendance/corrections', { method: 'POST', body }),
      cancel: (id: string) => request<Correction>(`/attendance/corrections/${id}/cancel`, { method: 'POST' }),
      resolve: (id: string, decision: 'done' | 'rejected', response: string) =>
        request<Correction>(`/attendance/corrections/${id}/resolve`, { method: 'POST', body: { decision, response } }),
    },
    today: () => request<Today>('/attendance/today'),
    history: (p: { employee_id?: string; from?: string; to?: string } = {}) =>
      request<Day[]>(`/attendance/history${q(p)}`),
    daily: (date?: string) => request<Daily>(`/attendance/daily${q({ date })}`),
    review: () => request<AttendanceEvent[]>('/attendance/review'),
    decide: (id: string, decision: 'approve' | 'reject') =>
      request(`/attendance/${id}/review`, { method: 'POST', body: { decision } }),
  },
  documents: {
    mine: () => request<EmployeeDocument[]>('/me/documents'),
    link: (id: string) => request<{ url: string; expires_in: number }>(`/me/documents/${id}/link`),
    listFor: (employeeId: string) => request<EmployeeDocument[]>(`/employees/${employeeId}/documents`),
    upload: (employeeId: string, file: PickedFile, meta: DocumentUpload) => {
      const fd = new FormData();
      if (file.file) fd.append('file', file.file, file.name);
      else fd.append('file', { uri: file.uri, name: file.name, type: file.mimeType ?? 'application/octet-stream' } as any);
      fd.append('title', meta.title);
      if (meta.country) fd.append('country', meta.country);
      if (meta.valid_until) fd.append('valid_until', meta.valid_until);
      return request<EmployeeDocument>(`/employees/${employeeId}/documents`, { method: 'POST', body: fd });
    },
    remove: (employeeId: string, id: string) =>
      request<{ ok: true }>(`/employees/${employeeId}/documents/${id}`, { method: 'DELETE' }),
  },
  employees: {
    list: (p: { q?: string; status?: string } = {}) => request<Employee[]>(`/employees${q(p)}`),
    create: (body: Record<string, unknown>) =>
      request<{ id: string; invite: Invite | null }>('/employees', { method: 'POST', body }),
    get: (id: string) => request<EmployeeDetail>(`/employees/${id}`),
    update: (id: string, body: Record<string, unknown>) => request(`/employees/${id}`, { method: 'PUT', body }),
    invite: (id: string, role?: Role) => request<Invite>(`/employees/${id}/invite`, { method: 'POST', body: role ? { role } : {} }),
    terminate: (id: string, date: string, reason: string) =>
      request(`/employees/${id}/terminate`, { method: 'POST', body: { date, reason } }),
  },
  departments: {
    list: () => request<Department[]>('/departments'),
    create: (name: string) => request<{ id: string }>('/departments', { method: 'POST', body: { name } }),
  },
  workplaces: {
    list: () => request<Workplace[]>('/workplaces'),
    save: (w: Partial<Workplace> & { name: string }) =>
      w.id
        ? request(`/workplaces/${w.id}`, { method: 'PUT', body: w })
        : request<{ id: string }>('/workplaces', { method: 'POST', body: w }),
  },
};

export const api: typeof realApi = DEMO ? (createDemoApi() satisfies typeof realApi) : realApi;
