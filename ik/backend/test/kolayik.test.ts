import { test } from 'node:test';
import assert from 'node:assert/strict';
import { annualRemaining, mapLeaveCode, mapLeaveStatus, normalizePerson, personsOf, toDate } from '../src/lib/kolayik.ts';

// Kurgusal kişi: extractPerson çıktısına benzer biçim
const person = {
  id: 'p-100',
  general: { data: undefined, firstName: 'Deniz', lastName: 'Yılmaz', workEmail: 'Deniz.Yilmaz@ornek.com', mobilePhone: '0532 000 00 00',
    employmentStartDate: '2019-04-01T00:00:00+03:00', isActive: true, employmentType: { id: 1, name: 'Belirsiz Süreli' } },
  pub: { title: 'Satış Uzmanı', birthday: '14.06.1988' },
  units: [
    { unitName: 'Eski Birim', endDate: '2020-01-01', managerId: 'p-1' },
    { unitName: 'Satış', parentUnitName: 'Ticari', workplaceName: 'Merkez Ofis', manager: { id: 'p-7', name: 'Yönetici Kişi' } },
  ],
  personal: { identityNumber: '10000000146', gender: 'Kadın', maritalStatus: 'Evli', childrenCount: '2', militaryStatus: null,
    iban: 'TR33 0006 1005 1978 6457 8413 26', bankName: 'Örnek Bank', nationality: 'Türkiye', disabilityDegree: 'Yok' },
  other: { address: 'Örnek Mah. 1. Sk. No:1', city: 'İstanbul', emergencyContactName: 'Ali Yılmaz', emergencyContactPhone: '05320000001', emergencyContactRelation: 'Eşi' },
  edu: [{ schoolName: 'Örnek Üniversitesi', educationLevel: 'Lisans', department: 'İşletme', startDate: '2006-09-01', endDate: '2010-06-30' },
        { schoolName: 'Bilinmeyen', educationLevel: '???' }],
  salary: [{ amount: 1, currency: 'TRY', startDate: '2024-01-01' }],
  assets: [], custom: {}, files: [{ name: 'sozlesme.pdf' }],
  leaveTypes: [{ id: 11, name: 'Yıllık İzin' }, { id: 12, name: 'Hastalık İzni (Rapor)' }, { id: 13, name: 'Kan Bağışı İzni' }],
  leaveYears: [2024, 2025],
  leaveDays: [{ leaveTypeId: 11, remainingDays: '12,5', usedDays: 9 }, { leaveTypeId: 12, remainingDays: null }],
  transactions: { items: [
    { id: 501, leaveTypeId: 11, startDate: '2025-07-14', endDate: '2025-07-18', usedDays: 5, status: 'Onaylandı', approverName: 'Yönetici Kişi', description: 'Tatil' },
    { id: 502, leaveTypeName: 'Hastalık İzni (Rapor)', startDate: '2025-03-03T00:00:00Z', endDate: '2025-03-04T00:00:00Z', days: 2, status: 'approved' },
    { id: 503, leaveTypeId: 13, startDate: '2025-09-01', endDate: '2025-09-01', days: 1, status: 'Reddedildi' },
    { id: 504, transactionType: 'Salary', startDate: '2025-01-01', endDate: '2025-12-31', amount: 1 },
  ] },
};

test('kişi: künye, birim, yönetici, özlük ve hassas alanlar', () => {
  const p = normalizePerson(person);
  assert.equal(p.ext_id, 'p-100');
  assert.equal(p.employee.first_name, 'Deniz');
  assert.equal(p.employee.last_name, 'Yılmaz');
  assert.equal(p.employee.email, 'deniz.yilmaz@ornek.com');
  assert.equal(p.employee.hire_date, '2019-04-01');
  assert.equal(p.employee.birth_date, '1988-06-14');
  assert.equal(p.employee.employment_type, 'belirsiz_sureli');
  assert.equal(p.employee.title, 'Satış Uzmanı');
  assert.equal(p.employee.status, 'active');
  assert.equal(p.department, 'Satış');
  assert.equal(p.parent_department, 'Ticari');
  assert.equal(p.workplace, 'Merkez Ofis');
  assert.equal(p.manager_ext_id, 'p-7');
  assert.equal(p.profile.gender, 'kadin');
  assert.equal(p.profile.marital_status, 'evli');
  assert.equal(p.profile.children_count, 2);
  assert.equal(p.profile.city, 'İstanbul');
  assert.equal(p.profile.emergency_relation, 'Eşi');
  assert.equal(p.secret.national_id, '10000000146');
  assert.equal(p.secret.iban, 'TR330006100519786457841326');
  assert.equal(p.secret.disability, 'yok');
  assert.deepEqual(p.education, [{ level: 'lisans', school: 'Örnek Üniversitesi', status: 'mezun', department: 'İşletme', start_year: 2006, end_year: 2010 }]);
  assert.ok(p.warnings.some((w) => w.includes('Bilinmeyen')));
  assert.deepEqual(p.archived.sort(), ['files', 'leaveYears', 'salary'].sort());
});

test('izinler ve kalan yıllık izin', () => {
  const p = normalizePerson(person);
  assert.equal(p.leaves.length, 3);
  const [a, s, k] = p.leaves;
  assert.deepEqual([a.code, a.type_name, a.days, a.status, a.decided_by, a.note], ['annual', 'Yıllık İzin', 5, 'approved', 'Yönetici Kişi', 'Tatil']);
  assert.deepEqual([s.code, s.start_date, s.end_date], ['sick', '2025-03-03', '2025-03-04']);
  assert.deepEqual([k.code, k.status], ['k_kan_bagisi_izni', 'rejected']);
  assert.equal(p.annual_remaining, 12.5);
});

test('ayrılmış çalışan ve ad soyad tek alanda', () => {
  const p = normalizePerson({ id: 9, general: { fullName: 'Ayşe Nur Demir', terminationDate: '2023-05-31', terminationReason: 'İstifa' } });
  assert.deepEqual([p.employee.first_name, p.employee.last_name, p.employee.status, p.employee.termination_date, p.employee.termination_reason],
    ['Ayşe Nur', 'Demir', 'passive', '2023-05-31', 'İstifa']);
  assert.throws(() => normalizePerson({ id: 10, general: {} }), /ad \/ soyad/);
});

test('yardımcılar', () => {
  assert.equal(toDate('2024-02-28T21:00:00.000Z'), '2024-02-29');
  assert.equal(toDate('1.3.2024'), '2024-03-01');
  assert.equal(toDate(1709251200), '2024-03-01');
  assert.equal(mapLeaveCode('Doğum İzni'), 'maternity');
  assert.equal(mapLeaveCode('Mazeret İzni'), 'excuse');
  assert.equal(mapLeaveStatus('İptal Edildi'), 'cancelled');
  assert.equal(mapLeaveStatus('Onay Bekliyor'), 'pending');
  assert.equal(annualRemaining({ annual: { remaining: 7 } }, new Map()), 7);
  assert.equal(personsOf({ persons: [{ id: 1 }] }).length, 1);
});
