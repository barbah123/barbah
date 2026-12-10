import { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';
import type { Role } from './api';

export function Header({ title, onBack, left, right }: { title: string; onBack?: () => void; left?: ReactNode; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: insets.top + 8 }]}>
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={12} style={s.headerSide}>
          <Text style={s.back}>‹ Geri</Text>
        </Pressable>
      ) : (
        <View style={s.headerSide}>{left}</View>
      )}
      <Text style={s.headerTitle} numberOfLines={1}>{title}</Text>
      <View style={[s.headerSide, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({
  title, onPress, loading, color = colors.primary, variant = 'solid', disabled, style,
}: {
  title: string; onPress: () => void; loading?: boolean; color?: string;
  variant?: 'solid' | 'outline'; disabled?: boolean; style?: ViewStyle;
}) {
  const solid = variant === 'solid';
  return (
    <Pressable
      onPress={onPress}
      disabled={loading || disabled}
      style={({ pressed }) => [
        s.btn,
        solid ? { backgroundColor: color } : { borderColor: color, borderWidth: 1.5 },
        (pressed || loading || disabled) && { opacity: 0.6 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={solid ? colors.primaryText : color} />
      ) : (
        <Text style={[s.btnText, { color: solid ? colors.primaryText : color }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label?: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      {props.label && <Text style={s.label}>{props.label}</Text>}
      <TextInput placeholderTextColor={colors.sub} {...props} style={[s.input, props.style]} />
    </View>
  );
}

export function Badge({ text, color }: { text: string; color: string }) {
  return (
    <View style={[s.badge, { backgroundColor: color + '1f' }]}>
      <Text style={[s.badgeText, { color }]}>{text}</Text>
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return <Text style={s.empty}>{text}</Text>;
}

export function ErrorText({ text }: { text: string | null }) {
  return text ? <Text style={s.error}>{text}</Text> : null;
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12,
    backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  headerSide: { width: 70 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.text },
  back: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  card: {
    backgroundColor: colors.card, borderRadius: 14, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: colors.border,
  },
  btn: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center' },
  btnText: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 13, color: colors.sub, marginBottom: 6, fontWeight: '600' },
  input: {
    backgroundColor: colors.card, color: colors.text, borderWidth: 1, borderColor: colors.border,
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16,
  },
  badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  empty: { textAlign: 'center', color: colors.sub, marginTop: 32 },
  error: { color: colors.danger, marginBottom: 8, textAlign: 'center' },
  h2: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  sub: { color: colors.sub, fontSize: 13 },
  text: { color: colors.text, fontSize: 15 },
});

export const ROLE_LABEL: Record<Role, string> = { admin: 'Yönetici', hr: 'İK', manager: 'Müdür', employee: 'Çalışan' };

export function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1,
        borderColor: active ? colors.primary : colors.border,
        backgroundColor: active ? colors.primary : colors.card,
      }}
    >
      <Text style={{ color: active ? colors.primaryText : colors.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}
