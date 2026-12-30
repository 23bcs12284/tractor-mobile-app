import React from 'react';
import { Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  BarChart3,
  ChevronRight,
  DatabaseBackup,
  History,
  KeyRound,
  LogOut,
  Settings,
  User,
  Wifi,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { AppCard } from '../../components/ui/AppCard';
import { OfflineBanner } from '../../components/ui/OfflineBanner';
import { IS_DEV_DIAGNOSTICS_ENABLED } from '../../config/env';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function MoreScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const { admin, signOut } = useAuth();

  const items = [
    {
      title: 'Work History',
      subtitle: 'All tractor work entries & filters',
      icon: <History size={20} color={colors.primary} />,
      onPress: () => navigation.navigate('WorkHistory'),
    },
    {
      title: 'Business Analytics',
      subtitle: 'Monthly revenue, collections & trends',
      icon: <BarChart3 size={20} color={colors.info} />,
      onPress: () => navigation.navigate('Analytics'),
    },
    {
      title: 'Reports, Export & Backup',
      subtitle: 'CSV, Excel, JSON exports & safe restore',
      icon: <DatabaseBackup size={20} color={colors.amber} />,
      onPress: () => navigation.navigate('ReportsExport'),
    },
    {
      title: 'Business Settings & Theme',
      subtitle: 'Business details, invoice prefix, dark mode',
      icon: <Settings size={20} color={colors.textSecondary} />,
      onPress: () => navigation.navigate('Settings'),
    },
    {
      title: 'Admin Profile',
      subtitle: admin?.email ?? '',
      icon: <User size={20} color={colors.primary} />,
      onPress: () => navigation.navigate('AdminProfile'),
    },
    {
      title: 'Change Password',
      subtitle: 'Update password & revoke active sessions',
      icon: <KeyRound size={20} color={colors.amber} />,
      onPress: () => navigation.navigate('ChangePassword'),
    },
    ...(IS_DEV_DIAGNOSTICS_ENABLED
      ? [
          {
            title: 'Connectivity Diagnostics (Dev)',
            subtitle: 'Check API URL, backend & database health',
            icon: <Wifi size={20} color={colors.info} />,
            onPress: () => navigation.navigate('Diagnostics'),
          },
        ]
      : []),
  ];

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => void signOut(false) },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <OfflineBanner />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text, marginBottom: 14 }}>
          More
        </Text>

        <AppCard style={{ marginBottom: 14 }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
            {admin?.fullName ?? 'Owner'}
          </Text>
          <Text style={{ fontSize: 13, color: colors.textMuted, marginTop: 2 }}>
            {admin?.email}
          </Text>
        </AppCard>

        <AppCard padded={false} style={{ overflow: 'hidden', marginBottom: 16 }}>
          {items.map((item, idx) => (
            <TouchableOpacity
              key={item.title}
              onPress={item.onPress}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderBottomWidth: idx < items.length - 1 ? 1 : 0,
                borderBottomColor: colors.border,
                gap: 12,
              }}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  backgroundColor: colors.cardAlt,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {item.icon}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                  {item.title}
                </Text>
                <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 1 }}>
                  {item.subtitle}
                </Text>
              </View>
              <ChevronRight size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ))}
        </AppCard>

        <TouchableOpacity
          onPress={handleLogout}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            paddingVertical: 14,
            borderRadius: 14,
            backgroundColor: colors.dangerSoft,
          }}
        >
          <LogOut size={18} color={colors.danger} />
          <Text style={{ color: colors.danger, fontSize: 15, fontWeight: '700' }}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
