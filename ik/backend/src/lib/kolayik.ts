// Kolay İK dışa aktarımını (tarayıcı konsolundaki extractPerson çıktısı) Rita modeline çevirir.
// Kolay İK'nın iç API alan adları belgelenmediği için alanlar aday adlarla, büyük/küçük harf ve _ farkı
// gözetmeden aranır. Çevrilemeyen değerler uyarı olarak döner; ham kayıt ayrıca şifreli arşivlenir. Test edilir.

export type Raw = Record<string, any>;

export interface KolayLeave {
  ext_id: string;
  code: string;          // Rita izin türü kodu (annual, sick…) ya da k_<ad>
  type_name: string;     // Kolay İK'daki tür adı
  start_date: string;
  end_date: string;
  half_day: boolean;
  days: number;
  status: 'approved' | 'rejected' | 'cancelled' | 'pending';
  note: string | null;
  decided_by: string | null;
  decided_at: number | null;
  created_at: number | null;
  status_unknown?: string | null;
}

export interface KolayPerson {
  ext_id: string;
  employee: {
    first_name: string; last_name: string; email: string | null; phone: string | null; title: string | null;
    hire_date: string | null; birth_date: string | null; employment_type: string | null; contract_end_date: string | null;
    work_mode: string | null; status: 'active' | 'passive'; termination_date: string | null; termination_reason: string | null;
  };
  department: string | null;
  parent_department: string | null;
  workplace: string | null;
  manager_ext_id: string | null;
  profile: Record<string, string | number | null>;
  secret: { national_id?: string; disability?: string; account_no?: string; iban?: string };
  education: { level: string; status: string; school: string; department: string | null; start_year: number | null; end_year: number | null }[];
  leaves: KolayLeave[];
  annual_remaining: number | null;
  archived: string[];      // Rita'da karşılığı olmayan, yalnızca arşivlenen bölümler (maaş, zimmet, özel alanlar…)
  warnings: string[];
}

// ---------------------------------------------------------------- yardımcılar
const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const empty = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/** Nesnede (en fazla `depth` iç içe) aday adlardan ilk dolu değeri bulur. Diziler gezilmez. */
export function find(obj: unknown, names: string[], depth = 2): any {
  if (!isObj(obj)) return undefined;
  const want = names.map(norm);
  for (const w of want) {
    for (const [k, v] of Object.entries(obj)) if (norm(k) === w && !empty(v) && !isObj(v) && !Array.isArray(v)) return v;
  }
  for (const w of want) {
    for (const [k, v] of Object.entries(obj)) if (norm(k) === w && isObj(v)) {
      const label = find(v, ['name', 'title', 'label', 'value', 'text', 'description'], 0);
      if (label !== undefined) return label;
    }
  }
  if (depth > 0) for (const v of Object.values(obj)) if (isObj(v)) { const r = find(v, names, depth - 1); if (r !== undefined) return r; }
  return undefined;
}
const str = (v: unknown, max = 200): string | null => (empty(v) ? null : String(v).trim().slice(0, max));

/** Dizi döndürür: kendisi diziyse o, değilse içindeki ilk nesne dizisi (items/list/data…). */
export function listOf(v: unknown): Raw[] {
  if (Array.isArray(v)) return v.filter(isObj);
  if (isObj(v)) {
    for (const k of ['items', 'list', 'data', 'rows', 'records', 'results', 'content']) if (Array.isArray(v[k])) return v[k].filter(isObj);
    for (const x of Object.values(v)) if (Array.isArray(x) && x.some(isObj)) return x.filter(isObj);
  }
  return [];
}

const TZ = 'Europe/Istanbul';
const localDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/** "2021-03-15", "2021-03-14T21:00:00.000Z", "15.03.2021", "15/03/2021", unix sn/ms → YYYY-MM-DD (İstanbul). */
export function toDate(v: unknown): string | null {
  if (empty(v)) return null;
  if (typeof v === 'number') {
    const ms = v > 1e11 ? v : v * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : localDate(d);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return s;
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (m) {
    // Saat dilimi bilgisi (Z / +03:00) varsa İstanbul gününe çevir; yoksa yazılan gün
    if (/(Z|[+-]\d{2}:?\d{2})$/.test(s)) { const d = new Date(s); if (!Number.isNaN(d.getTime())) return localDate(d); }
    return `${m[1]}-${m[2]}-${m[3]}`;
  }
  if (/^\d{10,13}$/.test(s)) return toDate(Number(s));
  return null;
}
const toTs = (v: unknown): number | null => {
  if (empty(v)) return null;
  if (typeof v === 'number') return Math.floor(v > 1e11 ? v / 1000 : v);
  const s = String(v).trim();
  const tr = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  const d = tr ? new Date(`${tr[3]}-${tr[2].padStart(2, '0')}-${tr[1].padStart(2, '0')}T${(tr[4] ?? '12').padStart(2, '0')}:${tr[5] ?? '00'}:00+03:00`)
    : new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00+03:00` : s);
  return Number.isNaN(d.getTime()) ? null : Math.floor(d.getTime() / 1000);
};
const toNum = (v: unknown): number | null => {
  if (empty(v)) return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const year = (v: unknown): number | null => {
  if (empty(v)) return null;
  const s = String(v);
  const y = /^\d{4}$/.test(s.trim()) ? Number(s) : Number(toDate(v)?.slice(0, 4));
  return Number.isInteger(y) && y >= 1940 && y <= 2100 ? y : null;
};
/** Türkçe karakterleri sadeleştirip küçük harfe çevirir (eşleme için). */
export const fold = (s: unknown) => String(s ?? '').toLocaleLowerCase('tr-TR')
  .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
  .normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();
const has = (s: unknown, ...words: string[]) => { const f = fold(s); return words.some((w) => f.includes(w)); };

// ---------------------------------------------------------------- değer eşlemeleri
export function mapGender(v: unknown): string | null {
  if (empty(v)) return null;
  const f = fold(v);
  if (['e', 'm', 'male', 'erkek', 'bay', '1'].includes(f) || f.startsWith('erkek') || f === 'man') return 'erkek';
  if (['k', 'f', 'female', 'kadin', 'bayan', '2'].includes(f) || f.startsWith('kadin') || f === 'woman') return 'kadin';
  return 'belirtilmemis';
}
export function mapMarital(v: unknown): string | null {
  if (empty(v)) return null;
  if (has(v, 'bosan', 'divorc')) return 'bosanmis';
  if (has(v, 'dul', 'widow')) return 'dul';
  if (has(v, 'bekar', 'single', 'unmarried')) return 'bekar';
  if (has(v, 'evli', 'married')) return 'evli';
  return null;
}
export function mapMilitary(v: unknown): string | null {
  if (empty(v)) return null;
  if (has(v, 'muaf', 'exempt')) return 'muaf';
  if (has(v, 'tecil', 'postpon', 'deferr')) return 'tecilli';
  if (has(v, 'yapilmadi', 'yapmadi', 'not done', 'notdone')) return 'yapilmadi';
  if (has(v, 'yapildi', 'tamam', 'done', 'complet')) return 'tamamlandi';
  return null;
}
export function mapEmploymentType(v: unknown): string | null {
  if (empty(v)) return null;
  if (has(v, 'staj', 'intern')) return 'stajyer';
  if (has(v, 'part', 'yari zaman', 'kismi')) return 'part_time';
  if (has(v, 'belirsiz', 'indefinite', 'permanent', 'full')) return 'belirsiz_sureli';
  if (has(v, 'belirli', 'definite', 'fixed', 'temporary', 'sozlesmeli')) return 'belirli_sureli';
  return null;
}
export function mapWorkMode(v: unknown): string | null {
  if (empty(v)) return null;
  if (has(v, 'hibrit', 'hybrid')) return 'hibrit';
  if (has(v, 'uzak', 'remote', 'evden')) return 'uzaktan';
  if (has(v, 'saha', 'field')) return 'saha';
  if (has(v, 'ofis', 'office')) return 'ofis';
  return null;
}
export function mapDisability(v: unknown): string | null {
  if (empty(v) || v === false) return null;
  if (v === true) return null;
  const f = fold(v);
  if (['yok', 'none', 'no', 'hayir', '0'].includes(f)) return 'yok';
  const m = f.match(/[123]/);
  return m ? m[0] : null;
}
export function mapEduLevel(v: unknown): string | null {
  if (empty(v)) return null;
  if (has(v, 'doktora', 'phd', 'doctor')) return 'doktora';
  if (has(v, 'yuksek lisans', 'yukseklisans', 'master', 'msc', 'mba')) return 'yuksek_lisans';
  if (has(v, 'onlisans', 'on lisans', 'associate', 'meslek yuksek')) return 'onlisans';
  if (has(v, 'lisans', 'bachelor', 'universite', 'university', 'fakulte')) return 'lisans';
  if (has(v, 'lise', 'high school', 'highschool')) return 'lise';
  if (has(v, 'ortaokul', 'middle', 'secondary')) return 'ortaokul';
  if (has(v, 'ilkokul', 'ilkogretim', 'primary', 'elementary')) return 'ilkokul';
  return null;
}
export function mapLeaveCode(name: unknown): string {
  if (has(name, 'yillik', 'annual')) return 'annual';
  if (has(name, 'rapor', 'hastalik', 'saglik', 'sick', 'medical')) return 'sick';
  if (has(name, 'ucretsiz', 'unpaid')) return 'unpaid';
  if (has(name, 'evlilik', 'marriage', 'wedding')) return 'marriage';
  if (has(name, 'olum', 'vefat', 'bereave', 'death')) return 'bereavement';
  if (has(name, 'babalik', 'paternity')) return 'paternity';
  if (has(name, 'dogum', 'analik', 'maternity')) return 'maternity';
  if (has(name, 'mazeret', 'excuse')) return 'excuse';
  const slug = fold(name).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
  return slug ? `k_${slug}` : 'k_diger';
}
export function mapLeaveStatus(v: unknown): KolayLeave['status'] | null {
  if (empty(v)) return 'approved';
  if (typeof v === 'number' || /^\d+$/.test(String(v))) return null; // sayısal kodların anlamı belgelenmemiş
  if (has(v, 'iptal', 'cancel', 'geri cek', 'withdraw', 'silin', 'delete')) return 'cancelled';
  if (has(v, 'red', 'reject', 'declin', 'deny')) return 'rejected';
  if (has(v, 'bekl', 'pending', 'waiting', 'onay sur', 'in progress', 'inprogress', 'request')) return 'pending';
  if (has(v, 'onay', 'approv', 'accept', 'kabul', 'complet', 'tamam', 'kullanil', 'used')) return 'approved';
  return null;
}
const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');

// ---------------------------------------------------------------- dönüştürme
const N = {
  first: ['firstName', 'first_name', 'givenName', 'ad', 'adi'],
  last: ['lastName', 'last_name', 'surname', 'soyad', 'soyadi'],
  full: ['fullName', 'full_name', 'displayName', 'nameSurname', 'adSoyad'],
  email: ['workEmail', 'businessEmail', 'companyEmail', 'email', 'eMail', 'mail'],
  phone: ['workPhone', 'businessPhone', 'mobilePhone', 'workMobilePhone', 'phone', 'gsm', 'mobile', 'telefon'],
  title: ['title', 'jobTitle', 'positionName', 'position', 'unvan', 'roleName'],
  hire: ['employmentStartDate', 'hireDate', 'jobStartDate', 'workStartDate', 'startDate', 'startedAt', 'iseGirisTarihi', 'seniorityDate'],
  birth: ['birthday', 'birthDate', 'dateOfBirth', 'dogumTarihi', 'birth'],
  term: ['terminationDate', 'employmentEndDate', 'leaveDate', 'exitDate', 'quitDate', 'istenCikisTarihi'],
  termReason: ['terminationReason', 'exitReason', 'leaveReason', 'quitReason', 'terminationReasonName', 'cikisNedeni'],
  active: ['isActive', 'active', 'status', 'employmentStatus', 'state'],
  empType: ['employmentType', 'contractType', 'workType', 'employeeType', 'calismaTipi'],
  contractEnd: ['contractEndDate', 'contractExpireDate', 'contractExpiryDate'],
  mode: ['workMode', 'workingModel', 'workPlaceType', 'workLocationType'],
  nid: ['identityNumber', 'idNumber', 'nationalId', 'tcNo', 'tckn', 'tcKimlikNo', 'citizenshipNumber', 'identityNo', 'tcIdentityNumber'],
  gender: ['gender', 'sex', 'cinsiyet'],
  nationality: ['nationality', 'citizenship', 'uyruk', 'nationalityName'],
  marital: ['maritalStatus', 'marriageStatus', 'medeniHal', 'medeniDurum'],
  military: ['militaryStatus', 'militaryServiceStatus', 'askerlik', 'askerlikDurumu'],
  children: ['childrenCount', 'numberOfChildren', 'childCount', 'cocukSayisi'],
  disability: ['disabilityDegree', 'disabilityLevel', 'disability', 'disabilityRate', 'engelDerecesi'],
  addr1: ['address', 'addressLine1', 'homeAddress', 'adres', 'street'],
  addr2: ['addressLine2', 'address2'],
  city: ['city', 'cityName', 'province', 'il', 'sehir'],
  country: ['country', 'countryName', 'ulke'],
  postal: ['postalCode', 'zipCode', 'postCode', 'postaKodu'],
  homePhone: ['homePhone', 'evTelefonu'],
  pEmail: ['personalEmail', 'privateEmail', 'personalMail', 'kisiselEposta'],
  pPhone: ['personalPhone', 'privatePhone', 'personalMobilePhone', 'personalGsm'],
  emName: ['emergencyContactName', 'emergencyName', 'emergencyPerson', 'acilDurumKisi'],
  emPhone: ['emergencyContactPhone', 'emergencyPhone', 'acilDurumTelefon'],
  emRel: ['emergencyContactRelation', 'emergencyRelation', 'emergencyContactRelationship', 'yakinlik'],
  bank: ['bankName', 'bank', 'banka'],
  iban: ['iban', 'ibanNo', 'ibanNumber'],
  account: ['accountNumber', 'bankAccountNumber', 'accountNo', 'hesapNo'],
  accType: ['accountType', 'bankAccountType'],
  unit: ['unitName', 'departmentName', 'department', 'unit', 'birim', 'departman', 'teamName', 'name'],
  parentUnit: ['parentUnitName', 'parentDepartmentName', 'parentName', 'upperUnitName'],
  place: ['workplaceName', 'workPlaceName', 'locationName', 'branchName', 'officeName', 'workplace', 'location', 'branch', 'sube'],
  managerId: ['managerId', 'managerPersonId', 'lineManagerId', 'reportsToId', 'superiorId', 'parentPersonId'],
};

/** Yöneticinin Kolay İK kimliği: düz alan ya da manager: { id } nesnesi. */
function managerOf(...objs: unknown[]): string | null {
  for (const o of objs) {
    if (!isObj(o)) continue;
    const direct = find(o, N.managerId, 1);
    if (!empty(direct)) return String(direct);
    for (const k of ['manager', 'lineManager', 'reportsTo', 'superior', 'yonetici']) {
      const m = Object.entries(o).find(([key]) => norm(key) === norm(k))?.[1];
      if (isObj(m)) { const id = m.id ?? m.personId ?? m.uuid; if (!empty(id)) return String(id); }
    }
  }
  return null;
}

/** Bir öğe izin kaydına benziyor mu: başlangıç + bitiş tarihi ve tür/gün bilgisi. */
function asLeave(x: Raw, typeNames: Map<string, string>, i: number): KolayLeave | null {
  const start = toDate(find(x, ['startDate', 'beginDate', 'start', 'fromDate', 'from', 'baslangic', 'baslangicTarihi', 'leaveStartDate'], 1));
  const end = toDate(find(x, ['endDate', 'finishDate', 'end', 'toDate', 'to', 'bitis', 'bitisTarihi', 'leaveEndDate'], 1)) ?? start;
  if (!start || !end) return null;
  // Tür: { type: { id, name } } / leaveType nesnesi önce (kayıttaki kişi adı "name" ile karışmasın), sonra düz alanlar
  const typeObj = [x.type, x.leaveType, x.leaveTypeDto, x.typeInfo].find(isObj);
  const typeId = typeObj?.id ?? find(x, ['leaveTypeId', 'typeId'], 1);
  const typeName = str(typeObj ? find(typeObj, ['name', 'title', 'label', 'leaveTypeName'], 0) : undefined)
    ?? str(find(x, ['leaveTypeName', 'typeName', 'leaveType', 'type', 'izinTuru'], 1))
    ?? (typeId !== undefined ? typeNames.get(String(typeId)) ?? null : null)
    ?? str(find(x, ['name', 'title'], 0));
  const days = toNum(find(x, ['usedDays', 'dayCount', 'days', 'totalDays', 'duration', 'amount', 'leaveDays', 'count', 'gun', 'value'], 1));
  if (!typeName && days === null) return null;
  const statusRaw = find(x, ['statusName', 'status', 'state', 'approvalStatus', 'durum'], 1);
  // Anlaşılamayan durum kaydı düşürmez: onaylı sayılır, ham değer uyarıda gösterilir
  const status = mapLeaveStatus(statusRaw) ?? 'approved';
  const status_unknown = mapLeaveStatus(statusRaw) === null ? String(statusRaw) : null;
  const unit = fold(find(x, ['unit', 'durationType', 'amountType'], 1) ?? '');
  const hours = unit.includes('hour') || unit.includes('saat');
  const id = find(x, ['id', 'leaveId', 'requestId', 'uuid'], 0);
  const name = typeName ?? 'İzin';
  return {
    ext_id: !empty(id) ? String(id) : `${fold(name)}|${start}|${end}|${i}`,
    code: mapLeaveCode(name), type_name: name, start_date: start, end_date: end < start ? start : end,
    half_day: start === end && (days === 0.5 || !!find(x, ['isHalfDay', 'halfDay'], 1)),
    days: days === null ? 0 : hours ? Math.round((days / 8) * 10) / 10 : days,
    status,
    note: str(find(x, ['description', 'note', 'comment', 'reason', 'aciklama'], 1), 500),
    decided_by: str(find(x, ['approverName', 'approvedByName', 'approvedBy', 'decidedBy', 'onaylayan'], 1), 120),
    decided_at: toTs(find(x, ['approvedAt', 'approveDate', 'approvalDate', 'decidedAt', 'updatedAt'], 1)),
    created_at: toTs(find(x, ['createdAt', 'requestDate', 'createDate', 'created'], 1)),
    status_unknown,
  };
}

const START_KEYS = ['startdate', 'begindate', 'fromdate', 'leavestartdate', 'baslangic', 'baslangictarihi'];
/** İzin kaydına benzeyen nesneleri toplar: düz dizi, { items } ya da sayfa dizisi ([{ items: [...] }, …]). */
export function leaveRecords(v: unknown, depth = 3): Raw[] {
  if (depth < 0 || v === null || v === undefined) return [];
  if (Array.isArray(v)) return v.flatMap((x) => leaveRecords(x, depth - 1));
  if (!isObj(v)) return [];
  if (Object.keys(v).some((k) => START_KEYS.includes(norm(k)))) return [v];
  return Object.values(v).flatMap((x) => (Array.isArray(x) || isObj(x) ? leaveRecords(x, depth - 1) : []));
}

/** Kolay İK'daki "kalan yıllık izin". leave-days yanıtı dizi (tür başına) ya da tek nesne olabilir. */
export function annualRemaining(leaveDays: unknown, typeNames: Map<string, string>): number | null {
  const REM = ['remainingDays', 'remaining', 'remainingLeaveDays', 'balance', 'availableDays', 'available', 'kalan', 'remainingDay'];
  const items = listOf(leaveDays);
  for (const it of items) {
    const tid = find(it, ['leaveTypeId', 'typeId'], 1);
    const name = find(it, ['leaveTypeName', 'typeName', 'name', 'type', 'title'], 1) ?? (tid !== undefined ? typeNames.get(String(tid)) : undefined);
    if (has(name, 'yillik', 'annual')) { const n = toNum(find(it, REM, 1)); if (n !== null) return n; }
  }
  if (isObj(leaveDays)) {
    for (const [k, v] of Object.entries(leaveDays)) if (/annual|yillik/i.test(k) && isObj(v)) { const n = toNum(find(v, REM, 1)); if (n !== null) return n; }
    if (!items.length) { const n = toNum(find(leaveDays, ['annualRemainingDays', 'remainingAnnualLeave', ...REM], 1)); if (n !== null) return n; }
  }
  return null;
}

export function normalizePerson(p: Raw): KolayPerson {
  const warnings: string[] = [];
  const ext_id = String(p.id ?? find(p.general, ['id', 'personId'], 0) ?? '');
  if (!ext_id) throw new Error('Kişi kimliği (id) yok');
  const S = [p.general, p.pub, p.personal, p.other].filter(isObj);
  const get = (names: string[]) => { for (const s of S) { const v = find(s, names); if (v !== undefined) return v; } return undefined; };

  let last = str(get(N.last), 80);
  // "name" yalnızca soyadıyla aynı düzeyde ise ad sayılır (iç içe nesnelerdeki birim/unvan adı karışmasın)
  let first = str(get(N.first), 80) ?? (last ? str(S.map((s) => (find(s, N.last, 0) !== undefined ? find(s, ['name'], 0) : undefined)).find((v) => v !== undefined), 80) : null);
  if (!first || !last) {
    const full = str(get(N.full), 160);
    if (full) { const parts = full.split(/\s+/); last ??= parts.pop() ?? null; first ??= parts.join(' ') || null; }
  }
  if (!first || !last) throw new Error(`${ext_id}: ad / soyad bulunamadı`);

  // Birim, unvan, işyeri, yönetici: person-unit kaydından (varsa en güncel / birincil olan)
  const units = listOf(p.units);
  const unit = units.find((u) => u.isPrimary || u.primary || u.isMain || u.main) ?? units.find((u) => !toDate(find(u, ['endDate'], 0))) ?? units[0];
  const department = str(unit ? find(unit, N.unit) : get(['departmentName', 'unitName', 'department']), 120);
  const parent_department = str(unit ? find(unit, N.parentUnit) : undefined, 120);
  const title = str(get(N.title) ?? (unit ? find(unit, ['positionName', 'title', 'jobTitle', 'position']) : undefined), 120);
  const workplace = str(get(['workplaceName', 'workPlaceName', 'locationName', 'branchName']) ?? (unit ? find(unit, N.place) : undefined), 120);
  const manager_ext_id = managerOf(unit, ...S);

  const email = str(get(N.email), 160)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) warnings.push(`E-posta geçersiz: ${email}`);
  const term = toDate(get(N.term));
  const activeRaw = get(N.active);
  const passive = term ? term <= localDate(new Date()) : activeRaw === false || has(activeRaw, 'pasif', 'passive', 'inactive', 'terminat', 'ayril', 'left');
  const hire = toDate(get(N.hire));
  if (!hire) warnings.push('İşe giriş tarihi yok: yıllık izin hakkı hesaplanamaz');

  const employee: KolayPerson['employee'] = {
    first_name: first, last_name: last, email: email && !warnings.some((w) => w.startsWith('E-posta')) ? email : null,
    phone: str(get(N.phone), 40), title, hire_date: hire, birth_date: toDate(get(N.birth)),
    employment_type: mapEmploymentType(get(N.empType)), contract_end_date: toDate(get(N.contractEnd)),
    work_mode: mapWorkMode(get(N.mode)), status: passive ? 'passive' : 'active',
    termination_date: passive ? term : null, termination_reason: passive ? str(get(N.termReason), 300) : null,
  };

  const profile: KolayPerson['profile'] = {
    gender: mapGender(get(N.gender)), nationality: str(get(N.nationality), 80), marital_status: mapMarital(get(N.marital)),
    military_status: mapMilitary(get(N.military)),
    children_count: (() => { const n = toNum(get(N.children)); return n !== null && Number.isInteger(n) && n >= 0 && n < 30 ? n : null; })(),
    address_line1: str(get(N.addr1), 200), address_line2: str(get(N.addr2), 200), city: str(get(N.city), 80),
    country: str(get(N.country), 80), postal_code: str(get(N.postal), 20), home_phone: str(get(N.homePhone), 40),
    personal_email: str(get(N.pEmail), 160), personal_phone: str(get(N.pPhone), 40),
    emergency_name: str(get(N.emName), 120), emergency_phone: str(get(N.emPhone), 40), emergency_relation: str(get(N.emRel), 60),
    bank_name: str(get(N.bank), 80),
    account_type: (() => { const v = get(N.accType); return empty(v) ? null : has(v, 'maas', 'salary', 'payroll') ? 'maas' : has(v, 'vadesiz', 'current', 'checking') ? 'vadesiz' : 'diger'; })(),
  };
  for (const k of Object.keys(profile)) if (profile[k] === null) delete profile[k];

  const secret: KolayPerson['secret'] = {};
  const nid = digits(get(N.nid));
  if (nid) { if (nid.length === 11) secret.national_id = nid; else warnings.push('TC kimlik no 11 hane değil, aktarılmadı'); }
  const iban = String(get(N.iban) ?? '').replace(/\s+/g, '').toUpperCase();
  if (iban) secret.iban = iban;
  const acc = str(get(N.account), 40);
  if (acc) secret.account_no = acc;
  const dis = mapDisability(get(N.disability));
  if (dis) secret.disability = dis;

  // Eğitim
  const education: KolayPerson['education'] = [];
  for (const e of listOf(p.edu)) {
    const school = str(find(e, ['schoolName', 'school', 'university', 'universityName', 'institution', 'institutionName', 'okul', 'name']), 160);
    const levelRaw = find(e, ['educationLevel', 'educationLevelName', 'level', 'levelName', 'degree', 'degreeName', 'type', 'seviye']);
    const level = mapEduLevel(levelRaw);
    if (!school || !level) { warnings.push(`Eğitim kaydı atlandı${school ? ` (${school})` : ''}: seviye anlaşılamadı`); continue; }
    const statusRaw = find(e, ['status', 'statusName', 'graduationStatus', 'durum']);
    const end_year = year(find(e, ['endYear', 'graduationYear', 'endDate', 'graduationDate', 'finishYear']));
    education.push({
      level, school,
      status: has(statusRaw, 'devam', 'ongoing', 'continu', 'student') ? 'devam' : has(statusRaw, 'terk', 'drop', 'left') ? 'terk' : 'mezun',
      department: str(find(e, ['department', 'departmentName', 'major', 'field', 'fieldOfStudy', 'bolum', 'program']), 160),
      start_year: year(find(e, ['startYear', 'startDate', 'beginYear'])), end_year,
    });
  }

  // İzinler: tür adları + işlem geçmişi (transactions) içindeki izin kayıtları
  const typeNames = new Map<string, string>();
  for (const t of listOf(p.leaveTypes)) { const id = t.id ?? t.leaveTypeId; const n = find(t, ['name', 'title', 'leaveTypeName'], 0); if (!empty(id) && n) typeNames.set(String(id), String(n)); }
  const leaves: KolayLeave[] = [];
  const seen = new Set<string>();
  // İzin kayıtları: v1/person/leave-days (leaveDays), işlem geçmişi (transactions) ya da leaves alanı
  const candidates = [...leaveRecords(p.leaveDays), ...leaveRecords(p.leaves), ...leaveRecords(p.leaveRequests), ...leaveRecords(p.transactions)];
  const unknownStatus = new Set<string>();
  candidates.forEach((x, i) => {
    const kind = find(x, ['transactionType', 'module', 'kind', 'category'], 0);
    if (kind && /salary|maas|asset|zimmet|expense|masraf|overtime|mesai/i.test(fold(kind))) return;
    const l = asLeave(x, typeNames, i);
    if (l && !seen.has(l.ext_id)) { seen.add(l.ext_id); leaves.push(l); if (l.status_unknown) unknownStatus.add(l.status_unknown); }
  });
  if (unknownStatus.size) warnings.push(`İzin durumu anlaşılamadı (${[...unknownStatus].slice(0, 5).join(', ')}): onaylı sayıldı`);
  const annual_remaining = annualRemaining(p.leaveBalances ?? p.leaveBalance ?? p.balances ?? p.leaveDays, typeNames);
  if (annual_remaining === null && hire) warnings.push('Kalan yıllık izin bulunamadı: bakiye Rita’nın yasal hesabıyla başlar');

  const archived = (['salary', 'assets', 'custom', 'social', 'files', 'managed', 'subs', 'leaveYears'] as const)
    .filter((k) => { const v = p[k]; return Array.isArray(v) ? v.length > 0 : isObj(v) && Object.keys(v).length > 0; });

  return { ext_id, employee, department, parent_department, workplace, manager_ext_id, profile, secret, education, leaves, annual_remaining, archived, warnings };
}

/** Dışa aktarım dosyası: { persons: [...] } ya da doğrudan dizi. */
export function personsOf(file: unknown): Raw[] {
  if (Array.isArray(file)) return file.filter(isObj);
  if (isObj(file)) for (const k of ['persons', 'people', 'all', 'data', 'employees']) if (Array.isArray(file[k])) return file[k].filter(isObj);
  return [];
}
