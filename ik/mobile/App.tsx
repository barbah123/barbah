import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api, can, Me, setUnauthorizedHandler } from './src/api';
import { onNotificationTap, registerForPush, unregisterPush } from './src/push';
import { colors } from './src/theme';
import AuthScreen from './src/screens/AuthScreen';
import ConsentScreen from './src/screens/ConsentScreen';
import HomeScreen from './src/screens/HomeScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import CorrectionsScreen from './src/screens/CorrectionsScreen';
import { stopAutoAttendance } from './src/autoAttendance';
import { migrateKeychain } from './src/storage';
import TeamScreen from './src/screens/TeamScreen';
import ReviewScreen from './src/screens/ReviewScreen';
import EmployeesScreen, { AddEmployeeScreen } from './src/screens/EmployeesScreen';
import EmployeeDetailScreen from './src/screens/EmployeeDetailScreen';
import TimesheetScreen from './src/screens/TimesheetScreen';
import WorkplaceScreen from './src/screens/WorkplaceScreen';
import AccountScreen from './src/screens/AccountScreen';
import CompanySettingsScreen from './src/screens/CompanySettingsScreen';
import { MyDocumentsScreen } from './src/screens/DocumentsScreens';
import LeavesScreen from './src/screens/LeavesScreen';
import LeaveApprovalsScreen from './src/screens/LeaveApprovalsScreen';
import PersonalInfoScreen from './src/screens/PersonalInfoScreen';

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<any>();
const MANAGER_SCREENS = ['Corrections', 'Review', 'Team', 'EmployeeDetail', 'LeaveApprovals'];

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  const loadMe = useCallback(async () => {
    if (!(await api.auth.hasSession())) return setMe(null);
    try {
      setMe(await api.me());
    } catch (e: any) {
      if (e.status === 401) await api.auth.logout();
      setMe(null);
    }
  }, []);

  const clearSession = useCallback(async () => {
    await stopAutoAttendance();
    await api.auth.logout();
    setMe(null);
  }, []);

  const logout = useCallback(async () => {
    await unregisterPush();
    await clearSession();
  }, [clearSession]);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    // Otomatik kayıt kilitli telefonda da çalışsın diye anahtarlar yeni erişim sınıfına taşınır
    migrateKeychain(['ik_token', 'ik_device_uid']).catch(() => {}).finally(loadMe);
  }, [loadMe, clearSession]);

  // Oturum açıldıktan ve KVKK onaylandıktan sonra bildirim izni iste ve anahtarı kaydet
  const ready = !!me && !me.kvkk_required;
  useEffect(() => {
    if (ready) registerForPush();
  }, [ready]);

  // Bildirime dokununca ilgili ekranı aç
  useEffect(
    () =>
      onNotificationTap((screen, data) => {
        if (!screen || !nav.isReady() || screen === 'Home') return;
        if (MANAGER_SCREENS.includes(screen) && me?.role === 'employee') return;
        // Vize bitiş uyarısı İK'yı doğrudan çalışanın "Vize belgeleri" sekmesine götürür
        if (screen === 'EmployeeDetail') {
          if (typeof data.employeeId === 'string') nav.navigate('EmployeeDetail', { id: data.employeeId, tab: data.tab === 'visa' ? 'visa' : 'info' }); // puantaj itirazı: Bilgiler sekmesi
          return;
        }
        if (screen === 'LeaveApprovals') {
          nav.navigate('LeaveApprovals', typeof data.leaveId === 'string' ? { leaveId: data.leaveId } : undefined);
          return;
        }
        if (screen === 'Timesheet') {
          nav.navigate('Timesheet', typeof data.month === 'string' ? { month: data.month } : undefined);
          return;
        }
        nav.navigate(screen);
      }),
    [me?.role]
  );

  if (me === undefined) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const needConsent = () => setMe(me ? { ...me, kvkk_required: true } : me);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <WebFrame>
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          {!me ? (
            <Stack.Screen name="Auth">{() => <AuthScreen onAuthed={loadMe} />}</Stack.Screen>
          ) : me.kvkk_required ? (
            <Stack.Screen name="Consent">
              {() => <ConsentScreen onDone={() => setMe({ ...me, kvkk_required: false })} onLogout={logout} />}
            </Stack.Screen>
          ) : (
            <>
              <Stack.Screen name="Home">
                {({ navigation }) => <HomeScreen me={me} go={(n, p) => navigation.navigate(n, p)} onNeedConsent={needConsent} />}
              </Stack.Screen>
              <Stack.Screen name="History">
                {({ navigation, route }) => {
                  const p = route.params as { employeeId?: string; title?: string } | undefined;
                  return <HistoryScreen me={me} onBack={() => navigation.goBack()} employeeId={p?.employeeId} title={p?.title} />;
                }}
              </Stack.Screen>
              <Stack.Screen name="Team">
                {({ navigation }) => (
                  <TeamScreen
                    canReport={can(me, 'report')}
                    onBack={() => navigation.goBack()}
                    onOpen={(r) => navigation.navigate('History', { employeeId: r.id, title: `${r.first_name} ${r.last_name}` })}
                  />
                )}
              </Stack.Screen>
              <Stack.Screen name="Review">{({ navigation }) => <ReviewScreen onBack={() => navigation.goBack()} />}</Stack.Screen>
              <Stack.Screen name="Employees">
                {({ navigation }) => (
                  <EmployeesScreen
                    me={me}
                    onBack={() => navigation.goBack()}
                    onAdd={() => navigation.navigate('AddEmployee')}
                    onOpen={(e) => navigation.navigate('EmployeeDetail', { id: e.id })}
                  />
                )}
              </Stack.Screen>
              <Stack.Screen name="EmployeeDetail">
                {({ navigation, route }) => {
                  const { id, tab } = route.params as { id: string; tab?: 'info' | 'personal' | 'visa' };
                  return (
                    <EmployeeDetailScreen
                      key={`${id}-${tab ?? ''}`}
                      id={id}
                      initialTab={tab}
                      me={me}
                      onBack={() => navigation.goBack()}
                      onHistory={(title) => navigation.navigate('History', { employeeId: id, title })}
                    />
                  );
                }}
              </Stack.Screen>
              <Stack.Screen name="AddEmployee">
                {({ navigation }) => <AddEmployeeScreen me={me} onBack={() => navigation.goBack()} onSaved={() => navigation.goBack()} />}
              </Stack.Screen>
              <Stack.Screen name="Timesheet">
                {({ navigation, route }) => (
                  <TimesheetScreen onBack={() => navigation.goBack()} initialMonth={(route.params as { month?: string } | undefined)?.month} />
                )}
              </Stack.Screen>
              <Stack.Screen name="Leaves">{({ navigation }) => <LeavesScreen onBack={() => navigation.goBack()} />}</Stack.Screen>
              <Stack.Screen name="LeaveApprovals">
                {({ navigation, route }) => (
                  <LeaveApprovalsScreen onBack={() => navigation.goBack()} focusId={(route.params as { leaveId?: string } | undefined)?.leaveId} />
                )}
              </Stack.Screen>
              <Stack.Screen name="Personal">{({ navigation }) => <PersonalInfoScreen me={me} onBack={() => navigation.goBack()} />}</Stack.Screen>
              <Stack.Screen name="Documents">{({ navigation }) => <MyDocumentsScreen onBack={() => navigation.goBack()} />}</Stack.Screen>
              <Stack.Screen name="Workplace">{({ navigation }) => <WorkplaceScreen onBack={() => navigation.goBack()} />}</Stack.Screen>
              <Stack.Screen name="Corrections">{({ navigation }) => <CorrectionsScreen onBack={() => navigation.goBack()} />}</Stack.Screen>
              <Stack.Screen name="Company">
                {({ navigation }) => <CompanySettingsScreen me={me} onBack={() => navigation.goBack()} onDeleted={clearSession} />}
              </Stack.Screen>
              <Stack.Screen name="Account">
                {({ navigation }) => (
                  <AccountScreen me={me} onBack={() => navigation.goBack()} onLogout={logout} onDeleted={clearSession} />
                )}
              </Stack.Screen>
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>
      </WebFrame>
    </SafeAreaProvider>
  );
}

// Web önizlemesinde masaüstünde telefon genişliğinde ortala
function WebFrame({ children }: { children: React.ReactNode }) {
  if (Platform.OS !== 'web') return <>{children}</>;
  return (
    <View style={{ flex: 1, alignItems: 'center', backgroundColor: '#dfe7e4' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 430, backgroundColor: colors.bg, overflow: 'hidden' }}>{children}</View>
    </View>
  );
}
