// Tarih seçici: telefonda sistemin takvimi (Android diyalog, iOS çark), web önizlemesinde tarayıcının tarih alanı.
// Değer her yerde "YYYY-AA-GG" metnidir; boş = seçilmedi.
import { createElement, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { colors } from './theme';
import { s } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = (v: string) => new Date(`${v}T12:00:00`);
const longDate = (v: string) => fromISO(v).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

export function DateField({ label, value, onChange, min, max, placeholder = 'Tarih seçin', initial, clearable = true }: {
  label: string; value: string; onChange: (v: string) => void; min?: string; max?: string;
  placeholder?: string; initial?: string; clearable?: boolean;
}) {
  const [open, setOpen] = useState(false); // iOS çarkı
  const start = value || initial || max || toISO(new Date());

  if (Platform.OS === 'web') {
    return (
      <View style={{ marginBottom: 12 }}>
        <Text style={s.label}>{label}</Text>
        {createElement('input', {
          type: 'date', value, min, max, 'aria-label': label,
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
          style: {
            font: 'inherit', fontSize: 16, color: colors.text, backgroundColor: colors.card, border: `1px solid ${colors.border}`,
            borderRadius: 10, padding: '10px 12px', width: '100%', boxSizing: 'border-box',
          },
        })}
      </View>
    );
  }

  const pick = (_e: DateTimePickerEvent, d?: Date) => { if (d) onChange(toISO(d)); };
  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: fromISO(start), mode: 'date', minimumDate: min ? fromISO(min) : undefined, maximumDate: max ? fromISO(max) : undefined,
        onChange: (e, d) => { if (e.type === 'set') pick(e, d); },
      });
    } else setOpen((x) => !x);
  };

  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.row, { gap: 12 }]}>
        <Pressable onPress={press} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? longDate(value) : 'seçilmedi'}`}
          style={[s.input, { flex: 1, justifyContent: 'center' }]}>
          <Text style={{ fontSize: 16, color: value ? colors.text : colors.sub }}>{value ? longDate(value) : placeholder}</Text>
        </Pressable>
        {clearable && !!value && (
          <Pressable onPress={() => onChange('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${label} temizle`}>
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>Temizle</Text>
          </Pressable>
        )}
      </View>
      {open && Platform.OS === 'ios' && (
        <View style={{ marginTop: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.card }}>
          <DateTimePicker value={fromISO(start)} mode="date" display="spinner" locale="tr-TR"
            minimumDate={min ? fromISO(min) : undefined} maximumDate={max ? fromISO(max) : undefined}
            onChange={pick} />
          <Pressable onPress={() => { if (!value) onChange(start); setOpen(false); }} style={{ alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
            <Text style={{ color: colors.primary, fontWeight: '700' }}>Tamam</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** Bugünden n yıl önce (doğum tarihi seçicide çark buradan başlar, ileri tarih seçilemez). */
export const yearsAgo = (n: number) => { const d = new Date(); d.setFullYear(d.getFullYear() - n); return toISO(d); };
export const todayIso = () => toISO(new Date());

/** Saat seçici ("SS:DD"): Android'de sistemin saat diyaloğu, iOS'ta çark; klavye açılmaz. */
export function TimeField({ label, value, onChange, placeholder = 'Saat seçin', initial = '09:00', clearable = true }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; initial?: string; clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const start = /^\d{2}:\d{2}$/.test(value) ? value : initial;
  const asDate = (hhmm: string) => { const d = new Date(); d.setHours(Number(hhmm.slice(0, 2)), Number(hhmm.slice(3)), 0, 0); return d; };
  const toHHMM = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

  if (Platform.OS === 'web') {
    return (
      <View style={{ marginBottom: 12 }}>
        <Text style={s.label}>{label}</Text>
        {createElement('input', {
          type: 'time', value, 'aria-label': label,
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
          style: {
            font: 'inherit', fontSize: 16, color: colors.text, backgroundColor: colors.card, border: `1px solid ${colors.border}`,
            borderRadius: 10, padding: '10px 12px', width: '100%', boxSizing: 'border-box',
          },
        })}
      </View>
    );
  }

  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: asDate(start), mode: 'time', is24Hour: true,
        onChange: (e, d) => { if (e.type === 'set' && d) onChange(toHHMM(d)); },
      });
    } else setOpen((x) => !x);
  };

  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.row, { gap: 8 }]}>
        <Pressable onPress={press} accessibilityRole="button" accessibilityLabel={`${label}: ${value || 'seçilmedi'}`}
          style={[s.input, { flex: 1, justifyContent: 'center' }]}>
          <Text style={{ fontSize: 16, color: value ? colors.text : colors.sub }}>{value || placeholder}</Text>
        </Pressable>
        {clearable && !!value && (
          <Pressable onPress={() => onChange('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${label} temizle`}>
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 18 }}>×</Text>
          </Pressable>
        )}
      </View>
      {open && Platform.OS === 'ios' && (
        <View style={{ marginTop: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.card }}>
          <DateTimePicker value={asDate(start)} mode="time" display="spinner" locale="tr-TR" is24Hour
            onChange={(_e: DateTimePickerEvent, d?: Date) => { if (d) onChange(toHHMM(d)); }} />
          <Pressable onPress={() => { if (!value) onChange(start); setOpen(false); }} style={{ alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
            <Text style={{ color: colors.primary, fontWeight: '700' }}>Tamam</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
