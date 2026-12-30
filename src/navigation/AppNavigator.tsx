import React from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  Home,
  IndianRupee,
  Menu,
  Plus,
  Users,
} from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AuthStackParamList, BottomTabParamList, RootStackParamList } from './types';

// Auth screens
import { LoginScreen } from '../screens/auth/LoginScreen';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';

// Tab screens
import { DashboardScreen } from '../screens/dashboard/DashboardScreen';
import { FarmersListScreen } from '../screens/farmers/FarmersListScreen';
import { AddEditWorkScreen } from '../screens/work/AddEditWorkScreen';
import { PaymentsScreen } from '../screens/payments/PaymentsScreen';
import { MoreScreen } from '../screens/more/MoreScreen';

// Stack screens
import { FarmerSearchScreen } from '../screens/farmers/FarmerSearchScreen';
import { AddEditFarmerScreen } from '../screens/farmers/AddEditFarmerScreen';
import { FarmerProfileScreen } from '../screens/farmers/FarmerProfileScreen';
import { FarmerStatementScreen } from '../screens/farmers/FarmerStatementScreen';
import { WorkHistoryScreen } from '../screens/work/WorkHistoryScreen';
import { WorkDetailScreen } from '../screens/work/WorkDetailScreen';
import { RecordPaymentScreen } from '../screens/payments/RecordPaymentScreen';
import { BulkAllocationScreen } from '../screens/payments/BulkAllocationScreen';
import { PaymentDetailScreen } from '../screens/payments/PaymentDetailScreen';
import { AnalyticsScreen } from '../screens/dashboard/AnalyticsScreen';
import { ReportsExportScreen } from '../screens/more/ReportsExportScreen';
import { SettingsScreen } from '../screens/more/SettingsScreen';
import { AdminProfileScreen } from '../screens/more/AdminProfileScreen';
import { ChangePasswordScreen } from '../screens/more/ChangePasswordScreen';
import { DiagnosticsScreen } from '../screens/dev/DiagnosticsScreen';
import { IS_DEV_DIAGNOSTICS_ENABLED } from '../config/env';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const RootStack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<BottomTabParamList>();

function MainTabs() {
  const { colors } = useTheme();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.tabBg,
          borderTopColor: colors.border,
          height: Platform.OS === 'ios' ? 84 : 66,
          paddingBottom: Platform.OS === 'ios' ? 24 : 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name="DashboardTab"
        component={DashboardScreen}
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color, size }) => <Home size={size - 1} color={color} />,
        }}
      />
      <Tab.Screen
        name="FarmersTab"
        component={FarmersListScreen}
        options={{
          title: 'Farmers',
          tabBarIcon: ({ color, size }) => <Users size={size - 1} color={color} />,
        }}
      />
      <Tab.Screen
        name="AddWorkTab"
        component={AddEditWorkScreen}
        options={{
          title: 'Add Work',
          tabBarIcon: ({ focused }) => (
            <View
              style={{
                width: 46,
                height: 46,
                borderRadius: 23,
                backgroundColor: focused ? colors.primaryDark : colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
                shadowColor: '#000',
                shadowOpacity: 0.25,
                shadowRadius: 6,
                shadowOffset: { width: 0, height: 3 },
                elevation: 5,
              }}
            >
              <Plus size={25} color="#FFFFFF" strokeWidth={2.8} />
            </View>
          ),
        }}
      />
      <Tab.Screen
        name="PaymentsTab"
        component={PaymentsScreen}
        options={{
          title: 'Payments',
          tabBarIcon: ({ color, size }) => <IndianRupee size={size - 1} color={color} />,
        }}
      />
      <Tab.Screen
        name="MoreTab"
        component={MoreScreen}
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => <Menu size={size - 1} color={color} />,
        }}
      />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const { isAuthenticated, isBootstrapping } = useAuth();
  const { colors, isDark } = useTheme();

  if (isBootstrapping) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: colors.bg,
      card: colors.card,
      text: colors.text,
      border: colors.border,
      primary: colors.primary,
    },
  };

  const screenOptions = {
    headerStyle: { backgroundColor: colors.card },
    headerTintColor: colors.text,
    headerShadowVisible: false,
    headerTitleStyle: { fontWeight: '700' as const },
  };

  return (
    <NavigationContainer theme={navTheme}>
      {!isAuthenticated ? (
        <AuthStack.Navigator screenOptions={screenOptions}>
          <AuthStack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
          <AuthStack.Screen
            name="ForgotPassword"
            component={ForgotPasswordScreen}
            options={{ title: 'Forgot Password' }}
          />
          <AuthStack.Screen
            name="ResetPassword"
            component={ResetPasswordScreen}
            options={{ title: 'Reset Password' }}
          />
          {IS_DEV_DIAGNOSTICS_ENABLED ? (
            <AuthStack.Screen
              name="Diagnostics"
              component={DiagnosticsScreen}
              options={{ title: 'Dev Connectivity Diagnostics' }}
            />
          ) : null}
        </AuthStack.Navigator>
      ) : (
        <RootStack.Navigator screenOptions={screenOptions}>
          <RootStack.Screen
            name="MainTabs"
            component={MainTabs}
            options={{ headerShown: false }}
          />
          <RootStack.Screen
            name="FarmerSearch"
            component={FarmerSearchScreen}
            options={{ headerShown: false, animation: 'fade' }}
          />
          <RootStack.Screen
            name="AddEditFarmer"
            component={AddEditFarmerScreen}
            options={({ route }) => ({
              title: route.params?.farmerId ? 'Edit Farmer' : 'Add Farmer',
            })}
          />
          <RootStack.Screen
            name="FarmerProfile"
            component={FarmerProfileScreen}
            options={{ title: 'Farmer Profile' }}
          />
          <RootStack.Screen
            name="FarmerStatement"
            component={FarmerStatementScreen}
            options={{ title: 'Farmer Statement' }}
          />
          <RootStack.Screen
            name="AddEditWork"
            component={AddEditWorkScreen}
            options={({ route }) => ({
              title: route.params?.workId ? 'Edit Work' : 'Add Work',
            })}
          />
          <RootStack.Screen
            name="WorkHistory"
            component={WorkHistoryScreen}
            options={{ title: 'Work History' }}
          />
          <RootStack.Screen
            name="WorkDetail"
            component={WorkDetailScreen}
            options={{ title: 'Work Details' }}
          />
          <RootStack.Screen
            name="RecordPayment"
            component={RecordPaymentScreen}
            options={{ title: 'Record Payment' }}
          />
          <RootStack.Screen
            name="BulkAllocation"
            component={BulkAllocationScreen}
            options={{ title: 'Allocate Payment' }}
          />
          <RootStack.Screen
            name="PaymentDetail"
            component={PaymentDetailScreen}
            options={{ title: 'Payment Receipt' }}
          />
          <RootStack.Screen
            name="Analytics"
            component={AnalyticsScreen}
            options={{ title: 'Business Analytics' }}
          />
          <RootStack.Screen
            name="ReportsExport"
            component={ReportsExportScreen}
            options={{ title: 'Reports, Export & Backup' }}
          />
          <RootStack.Screen
            name="Settings"
            component={SettingsScreen}
            options={{ title: 'Settings' }}
          />
          <RootStack.Screen
            name="AdminProfile"
            component={AdminProfileScreen}
            options={{ title: 'Admin Profile' }}
          />
          <RootStack.Screen
            name="ChangePassword"
            component={ChangePasswordScreen}
            options={{ title: 'Change Password' }}
          />
          {IS_DEV_DIAGNOSTICS_ENABLED ? (
            <RootStack.Screen
              name="Diagnostics"
              component={DiagnosticsScreen}
              options={{ title: 'Dev Connectivity Diagnostics' }}
            />
          ) : null}
        </RootStack.Navigator>
      )}
    </NavigationContainer>
  );
}
