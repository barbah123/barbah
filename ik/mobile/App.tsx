import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api, Me, setUnauthorizedHandler } from './src/api';
import { colors } from './src/theme';
import AuthScreen from './src/screens/AuthScreen';
import HomeScreen from './src/screens/HomeScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import TeamScreen from './src/screens/TeamScreen';
import ReviewScreen from './src/screens/ReviewScreen';
import EmployeesScreen, { AddEmployeeScreen } from './src/screens/EmployeesScreen';
import WorkplaceScreen from './src/screens/WorkplaceScreen';

const Stack = createNativeStackNavigator();

export default function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  const loadMe = useCallback(async () => {
    if (!(await api.auth.hasSession())) return setMe(null);
    try {
      setMe(await api.me());
    } catch (e: any) {
      if (e.status === 401) {
        await api.auth.logout();
        setMe(null);
      } else setMe(null);
    }
  }, []);

  const logout = useCallback(async () => {
    await api.auth.logout();
    setMe(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    loadMe();
  }, [loadMe, logout]);

  if (me === undefined) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          {me ? (
            <>
              <Stack.Screen name="Home">
                {({ navigation }) => <HomeScreen me={me} go={(n) => navigation.navigate(n)} onLogout={logout} />}
              </Stack.Screen>
              <Stack.Screen name="History">
                {({ navigation, route }) => {
                  const p = route.params as { employeeId?: string; title?: string } | undefined;
                  return <HistoryScreen onBack={() => navigation.goBack()} employeeId={p?.employeeId} title={p?.title} />;
                }}
              </Stack.Screen>
              <Stack.Screen name="Team">
                {({ navigation }) => (
                  <TeamScreen
                    onBack={() => navigation.goBack()}
                    onOpen={(r) => navigation.navigate('History', { employeeId: r.id, title: `${r.first_name} ${r.last_name}` })}
                  />
                )}
              </Stack.Screen>
              <Stack.Screen name="Review">
                {({ navigation }) => <ReviewScreen onBack={() => navigation.goBack()} />}
              </Stack.Screen>
              <Stack.Screen name="Employees">
                {({ navigation }) => (
                  <EmployeesScreen
                    onBack={() => navigation.goBack()}
                    onAdd={() => navigation.navigate('AddEmployee')}
                    onOpen={(e) => navigation.navigate('History', { employeeId: e.id, title: `${e.first_name} ${e.last_name}` })}
                  />
                )}
              </Stack.Screen>
              <Stack.Screen name="AddEmployee">
                {({ navigation }) => <AddEmployeeScreen onBack={() => navigation.goBack()} onSaved={() => navigation.goBack()} />}
              </Stack.Screen>
              <Stack.Screen name="Workplace">
                {({ navigation }) => <WorkplaceScreen onBack={() => navigation.goBack()} />}
              </Stack.Screen>
            </>
          ) : (
            <Stack.Screen name="Auth">{() => <AuthScreen onAuthed={loadMe} />}</Stack.Screen>
          )}
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
