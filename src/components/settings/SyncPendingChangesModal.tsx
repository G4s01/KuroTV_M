import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  Text,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useBottomSheetDragDismiss } from '@/components/useBottomSheetDragDismiss';
import { useResponsiveLayout } from '@/hooks';
import { getContrastTextColor } from '@/theme';
import { SyncManager, type SyncStatus } from '@/services/sync';
import {
  buildPendingSyncEntries,
  filterPendingSyncEntries,
  formatPendingTimestamp,
  type PendingSyncCategoryKey,
  type PendingSyncEntry,
  type PendingSyncFilter,
} from './sync-pending-utils';
import { syncPendingStyles as styles } from './sync-pending.styles';

export interface SyncPendingChangesModalProps {
  visible: boolean;
  theme: any;
  onClose: () => void;
}

function getEntryIconName(
  category: PendingSyncCategoryKey,
  action: PendingSyncEntry['action']
): keyof typeof Ionicons.glyphMap {
  if (action === 'delete') return 'trash-outline';
  switch (category) {
    case 'favorites':
      return 'heart-outline';
    case 'continueWatching':
      return 'play-circle-outline';
    case 'watchHistory':
      return 'time-outline';
    case 'watchProgress':
      return 'film-outline';
    case 'searchHistory':
      return 'search-outline';
    case 'sharedSettings':
      return 'settings-outline';
    case 'malAuth':
      return 'link-outline';
    default:
      return 'cloud-upload-outline';
  }
}

export const SyncPendingChangesModal: React.FC<SyncPendingChangesModalProps> = React.memo(
  ({ visible, theme, onClose }) => {
    const insets = useSafeAreaInsets();
    const { isTablet } = useResponsiveLayout();
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();
    const isLandscape = windowWidth > windowHeight;

    const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => SyncManager.getStatus());
    const [pendingResult, setPendingResult] = useState(() =>
      buildPendingSyncEntries(SyncManager.getPendingChanges())
    );
    const [activeFilter, setActiveFilter] = useState<PendingSyncFilter>('all');
    const [feedback, setFeedback] = useState<{
      text: string;
      tone: 'success' | 'warning' | 'error';
    } | null>(null);
    const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const primaryContrast = getContrastTextColor(theme.colors.primary);
    const warningColor = theme.colors.warning || '#F59E0B';
    const successColor = theme.colors.success || '#10B981';
    const errorColor = theme.colors.error || '#EF4444';

    const clearFeedbackTimer = useCallback(() => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    }, []);

    const refreshSnapshot = useCallback(() => {
      setPendingResult(buildPendingSyncEntries(SyncManager.getPendingChanges()));
    }, []);

    useEffect(() => {
      if (!visible) {
        clearFeedbackTimer();
        return;
      }
      setActiveFilter('all');
      setFeedback(null);
      refreshSnapshot();
      const unsub = SyncManager.addSyncListener((nextStatus) => {
        setSyncStatus(nextStatus);
        refreshSnapshot();
      });
      return () => {
        unsub();
        clearFeedbackTimer();
      };
    }, [visible, refreshSnapshot, clearFeedbackTimer]);

    useEffect(() => {
      if (
        (activeFilter === 'upsert' && pendingResult.mutationCount === 0) ||
        (activeFilter === 'delete' && pendingResult.deletionCount === 0)
      ) {
        setActiveFilter('all');
      }
    }, [activeFilter, pendingResult.mutationCount, pendingResult.deletionCount]);

    const { translateY, dragStripHandlers, headerPanHandlers } = useBottomSheetDragDismiss({
      isVisible: visible,
      onClose,
    });

    const filteredEntries = useMemo(
      () => filterPendingSyncEntries(pendingResult.entries, activeFilter),
      [pendingResult.entries, activeFilter]
    );

    const showFilters = pendingResult.mutationCount > 0 && pendingResult.deletionCount > 0;
    const isProxyBlockedVisible = Boolean(
      syncStatus.isConnected &&
        !syncStatus.isPaused &&
        syncStatus.lastErrorKind === 'proxy_blocked' &&
        !syncStatus.isErrorDismissed
    );

    const safeHorizontalInset = Math.max(insets.left, insets.right);
    const horizontalPadding = Math.max(16, safeHorizontalInset);
    const listHeight = isLandscape
      ? Math.min(210, Math.max(130, windowHeight * 0.42))
      : Math.min(380, Math.max(220, windowHeight * 0.48));

    const handleSyncNow = useCallback(async () => {
      if (syncStatus.isSyncing) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      clearFeedbackTimer();
      setFeedback(null);

      const res = await SyncManager.performFullSync(undefined, false, { manual: true });
      refreshSnapshot();

      if (res.ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setFeedback({
          text: `SINCRONIZZAZIONE COMPLETATA (+${res.upserts} AGGIORNATI, -${res.deletions} RIMOSSI)`,
          tone: 'success',
        });
        feedbackTimerRef.current = setTimeout(() => setFeedback(null), 3500);
      } else if (res.skipped) {
        setFeedback({
          text: res.error || 'SINCRONIZZAZIONE GIÀ IN CORSO',
          tone: 'warning',
        });
        feedbackTimerRef.current = setTimeout(() => setFeedback(null), 3000);
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setFeedback({
          text: res.error || 'ERRORE DI SINCRONIZZAZIONE',
          tone: res.isProxyBlocked ? 'warning' : 'error',
        });
        feedbackTimerRef.current = setTimeout(() => setFeedback(null), 4000);
      }
    }, [syncStatus.isSyncing, refreshSnapshot, clearFeedbackTimer]);

    const handleSelectFilter = useCallback((nextFilter: PendingSyncFilter) => {
      Haptics.selectionAsync().catch(() => {});
      setActiveFilter(nextFilter);
    }, []);

    const renderEntry = useCallback(
      ({ item }: { item: PendingSyncEntry }) => {
        const isDelete = item.action === 'delete';
        const accentColor = isDelete ? errorColor : theme.colors.primary;
        const iconName = getEntryIconName(item.category, item.action);

        return (
          <View
            style={[
              styles.entryCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: isDelete ? `${errorColor}55` : theme.colors.border,
              },
            ]}
          >
            {item.thumbnail ? (
              <Image
                source={{ uri: item.thumbnail }}
                style={[styles.entryThumb, { borderColor: isDelete ? `${errorColor}55` : theme.colors.border }]}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : (
              <View
                style={[
                  styles.entryIconBadge,
                  {
                    backgroundColor: `${accentColor}18`,
                    borderColor: `${accentColor}55`,
                  },
                ]}
              >
                <Ionicons name={iconName} size={18} color={accentColor} />
              </View>
            )}

            <View style={styles.entryContent}>
              <View style={styles.entryTopRow}>
                <Text
                  style={[styles.entryTitle, { color: theme.colors.text }]}
                  numberOfLines={2}
                >
                  {item.title}
                </Text>
                <View
                  style={[
                    styles.entryBadge,
                    {
                      backgroundColor: `${accentColor}18`,
                      borderColor: `${accentColor}55`,
                    },
                  ]}
                >
                  <Text style={[styles.entryBadgeText, { color: accentColor }]}>
                    {item.badgeLabel}
                  </Text>
                </View>
              </View>

              <Text
                style={[
                  styles.entrySubtitle,
                  { color: isDelete ? errorColor : theme.colors.textSecondary },
                ]}
                numberOfLines={2}
              >
                {item.subtitle}
              </Text>

              {item.details && item.details.length > 0 ? (
                <View style={[styles.detailsBox, { borderTopColor: theme.colors.border }]}>
                  {item.details.map((line, idx) => (
                    <Text
                      key={`${item.id}:detail:${idx}`}
                      style={[styles.detailLine, { color: theme.colors.textMuted }]}
                      numberOfLines={2}
                    >
                      • {line}
                    </Text>
                  ))}
                </View>
              ) : null}

              <Text style={[styles.entryTimestamp, { color: theme.colors.textMuted }]}>
                {formatPendingTimestamp(item.timestamp)}
              </Text>
            </View>
          </View>
        );
      },
      [theme, errorColor]
    );

    const headerSubtitle =
      pendingResult.totalCount === 0
        ? 'CODA VUOTA'
        : showFilters
          ? `${pendingResult.totalCount} IN ATTESA • ${pendingResult.mutationCount} MOD. • ${pendingResult.deletionCount} RIM.`
          : `${pendingResult.totalCount} IN ATTESA`;

    return (
      <Modal
        visible={visible}
        transparent={true}
        animationType="fade"
        statusBarTranslucent={true}
        onRequestClose={onClose}
      >
        <View style={styles.sheetOverlay}>
          <TouchableWithoutFeedback onPress={onClose}>
            <View style={styles.sheetBackdrop} />
          </TouchableWithoutFeedback>

          <Animated.View
            style={[
              styles.sheetContainer,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                transform: [{ translateY }],
                paddingHorizontal: horizontalPadding,
                paddingBottom: Math.max(20, insets.bottom + 12),
              },
              isTablet && {
                maxWidth: 620,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
              },
            ]}
          >
            {/* Dedicated full-width drag handle strip (AGENTS.md §2) */}
            <View {...dragStripHandlers} style={styles.dragStripArea}>
              <View
                style={[styles.dragIndicator, { backgroundColor: theme.colors.border }]}
              />
            </View>

            {/* Capture-phase header row */}
            <View
              {...headerPanHandlers}
              style={[styles.sheetHeaderRow, { borderBottomColor: theme.colors.border }]}
            >
              <View style={styles.sheetHeaderLeft}>
                <Ionicons name="layers-outline" size={18} color={warningColor} />
                <View style={styles.sheetHeaderTitleCol}>
                  <Text style={[styles.sheetTitle, { color: theme.colors.text }]} numberOfLines={1}>
                    MODIFICHE IN ATTESA
                  </Text>
                  <Text
                    style={[
                      styles.sheetSubtitle,
                      { color: pendingResult.totalCount > 0 ? warningColor : successColor },
                    ]}
                    numberOfLines={1}
                  >
                    {headerSubtitle}
                  </Text>
                </View>
              </View>

              <Pressable
                style={styles.sheetCloseBtn}
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="CHIUDI MODIFICHE IN ATTESA"
              >
                <Ionicons name="close" size={22} color={theme.colors.textMuted} />
              </Pressable>
            </View>

            <View style={styles.body}>
              {syncStatus.isPaused ? (
                <View
                  style={[
                    styles.statusBanner,
                    {
                      backgroundColor: `${warningColor}18`,
                      borderColor: warningColor,
                    },
                  ]}
                >
                  <Ionicons name="pause-circle-outline" size={15} color={warningColor} />
                  <Text style={[styles.statusBannerText, { color: warningColor }]}>
                    SYNC IN PAUSA • LE MODIFICHE RESTANO SALVATE IN LOCALE
                  </Text>
                </View>
              ) : isProxyBlockedVisible && syncStatus.lastError ? (
                <View
                  style={[
                    styles.statusBanner,
                    {
                      backgroundColor: `${warningColor}18`,
                      borderColor: warningColor,
                    },
                  ]}
                >
                  <Ionicons name="cloud-offline-outline" size={15} color={warningColor} />
                  <Text style={[styles.statusBannerText, { color: warningColor }]} numberOfLines={3}>
                    {syncStatus.lastError}
                  </Text>
                </View>
              ) : null}

              {showFilters ? (
                <View style={styles.filterRow}>
                  {(
                    [
                      { key: 'all', label: `TUTTE (${pendingResult.totalCount})` },
                      { key: 'upsert', label: `MODIFICHE (${pendingResult.mutationCount})` },
                      { key: 'delete', label: `RIMOZIONI (${pendingResult.deletionCount})` },
                    ] as const
                  ).map((chip) => {
                    const isActive = activeFilter === chip.key;
                    const chipColor = chip.key === 'delete' ? errorColor : theme.colors.primary;
                    return (
                      <Pressable
                        key={chip.key}
                        style={[
                          styles.filterChip,
                          {
                            backgroundColor: isActive ? `${chipColor}20` : theme.colors.surface,
                            borderColor: isActive ? chipColor : theme.colors.border,
                          },
                        ]}
                        onPress={() => handleSelectFilter(chip.key)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isActive }}
                        accessibilityLabel={chip.label}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            { color: isActive ? chipColor : theme.colors.textMuted },
                          ]}
                          numberOfLines={1}
                        >
                          {chip.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              {filteredEntries.length > 0 ? (
                <View style={{ height: listHeight, width: '100%' }}>
                  <FlashList
                    data={filteredEntries}
                    keyExtractor={(item) => item.id}
                    renderItem={renderEntry}
                    maintainVisibleContentPosition={{ disabled: true }}
                    nestedScrollEnabled={true}
                    showsVerticalScrollIndicator={false}
                  />
                </View>
              ) : (
                <View style={styles.emptyBox}>
                  <Ionicons name="checkmark-circle-outline" size={36} color={successColor} />
                  <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>
                    NESSUNA MODIFICA IN ATTESA
                  </Text>
                  <Text style={[styles.emptySubtitle, { color: theme.colors.textMuted }]}>
                    TUTTE LE MODIFICHE LOCALI SONO GIÀ ALLINEATE CON KUROSYNC.
                  </Text>
                </View>
              )}

              {feedback ? (
                (() => {
                  const toneColor =
                    feedback.tone === 'success'
                      ? successColor
                      : feedback.tone === 'warning'
                        ? warningColor
                        : errorColor;
                  const toneIcon =
                    feedback.tone === 'success'
                      ? 'checkmark-circle'
                      : feedback.tone === 'warning'
                        ? 'cloud-offline-outline'
                        : 'alert-circle';
                  return (
                    <View
                      style={[
                        styles.statusBanner,
                        {
                          backgroundColor: `${toneColor}18`,
                          borderColor: toneColor,
                        },
                      ]}
                    >
                      <Ionicons name={toneIcon} size={15} color={toneColor} />
                      <Text style={[styles.statusBannerText, { color: toneColor }]}>
                        {feedback.text}
                      </Text>
                    </View>
                  );
                })()
              ) : null}

              {pendingResult.totalCount > 0 && syncStatus.isConnected ? (
                <Pressable
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: theme.colors.primary,
                      opacity: syncStatus.isSyncing ? 0.75 : 1,
                    },
                  ]}
                  onPress={handleSyncNow}
                  disabled={syncStatus.isSyncing}
                  accessibilityRole="button"
                  accessibilityLabel="SINCRONIZZA ORA"
                >
                  {syncStatus.isSyncing ? (
                    <ActivityIndicator size="small" color={primaryContrast} />
                  ) : (
                    <>
                      <Ionicons name="sync" size={16} color={primaryContrast} />
                      <Text style={[styles.primaryBtnText, { color: primaryContrast }]}>
                        SINCRONIZZA ORA
                      </Text>
                    </>
                  )}
                </Pressable>
              ) : null}
            </View>
          </Animated.View>
        </View>
      </Modal>
    );
  }
);
