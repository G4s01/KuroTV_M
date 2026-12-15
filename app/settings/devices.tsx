import React, { useCallback, useState } from 'react';
import { BackHandler, RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/theme';
import { useResponsiveLayout } from '@/hooks';
import {
  SettingsHeader,
  SyncDevicesCard,
  settingsStyles as styles,
} from '@/components/settings';

export default function SyncDevicesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { isTablet } = useResponsiveLayout();
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleBack = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/settings/sync' as any);
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
        handleBack();
        return true;
      });
      return () => backSub.remove();
    }, [handleBack])
  );

  const handlePullToRefresh = useCallback(() => {
    setIsRefreshing(true);
    setRefreshSignal((prev) => prev + 1);
  }, []);

  const handleRefreshComplete = useCallback(() => {
    setIsRefreshing(false);
  }, []);

  const handleDisconnected = useCallback(() => {
    router.replace('/settings/sync' as any);
  }, [router]);

  return (
    <View style={[styles.root, { paddingTop: insets.top, backgroundColor: theme.colors.background }]}>
      <SettingsHeader
        title="GESTIONE ACCESSI"
        subtitle="DISPOSITIVI E SESSIONI PER PROFILO"
        onBack={handleBack}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          isTablet && { maxWidth: 840, width: '100%', alignSelf: 'center' },
          { paddingBottom: Math.max(24, insets.bottom + 16) },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handlePullToRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
      >
        <SyncDevicesCard
          theme={theme}
          refreshSignal={refreshSignal}
          onRefreshComplete={handleRefreshComplete}
          onDisconnected={handleDisconnected}
        />
      </ScrollView>
    </View>
  );
}
