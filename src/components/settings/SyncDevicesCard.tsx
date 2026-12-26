import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { settingsStyles as styles } from './settings.styles';
import { ConfirmModal } from '@/components/ConfirmModal';
import { SyncManager, type DeviceItem, type SyncStatus } from '@/services/sync';
import { getContrastTextColor } from '@/theme';
import {
  computeDeviceSummaryCounts,
  formatDevicePlatformDetail,
  formatDeviceTimestamp,
  getDeviceTypeLabel,
  getOtherActiveDevices,
  groupAndSortDevices,
  isCurrentSyncDevice,
  isDeviceRevoked,
} from './sync-devices-utils';

interface SyncDevicesCardProps {
  theme: any;
  refreshSignal?: number;
  onRefreshComplete?: () => void;
  onDisconnected?: () => void;
}

interface PendingConfirmState {
  visible: boolean;
  title: string;
  message: string;
  confirmText: string;
  confirmColor: string;
  onConfirm: () => Promise<void>;
}

export const SyncDevicesCard: React.FC<SyncDevicesCardProps> = React.memo(({
  theme,
  refreshSignal = 0,
  onRefreshComplete,
  onDisconnected,
}) => {
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [currentDeviceId, setCurrentDeviceId] = useState<string>(() => SyncManager.getCurrentDeviceId());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => SyncManager.getStatus());
  const [isLoading, setIsLoading] = useState(true);
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);
  const [isBulkBusy, setIsBulkBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Custom OLED Rename Modal state (uncontrolled IME-safe TextInput)
  const [renamingDevice, setRenamingDevice] = useState<DeviceItem | null>(null);
  const [renameInputKey, setRenameInputKey] = useState(0);
  const [isSavingRename, setIsSavingRename] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const renameValueRef = useRef('');

  const onRefreshCompleteRef = useRef(onRefreshComplete);
  onRefreshCompleteRef.current = onRefreshComplete;
  const onDisconnectedRef = useRef(onDisconnected);
  onDisconnectedRef.current = onDisconnected;
  const isMountedRef = useRef(true);
  const loadRequestIdRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      loadRequestIdRef.current += 1;
    };
  }, []);

  // Unified ConfirmModal state
  const [confirmState, setConfirmState] = useState<PendingConfirmState>({
    visible: false,
    title: '',
    message: '',
    confirmText: 'CONFERMA',
    confirmColor: '#EF4444',
    onConfirm: async () => {},
  });

  const primaryContrast = getContrastTextColor(theme.colors.primary);

  useEffect(() => {
    const unsub = SyncManager.addSyncListener(setSyncStatus);
    return unsub;
  }, []);

  const loadDevices = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await SyncManager.listDevices();
      if (!isMountedRef.current || requestId !== loadRequestIdRef.current) return;
      if (res.ok) {
        setDevices(res.devices);
        setCurrentDeviceId(res.currentDeviceId || SyncManager.getCurrentDeviceId());
      } else {
        setErrorMsg(res.error || 'IMPOSSIBILE RECUPERARE I DISPOSITIVI');
        if (res.wasLoggedOut) {
          onDisconnectedRef.current?.();
        }
      }
    } catch (err: any) {
      if (!isMountedRef.current || requestId !== loadRequestIdRef.current) return;
      setErrorMsg(err?.message || 'ERRORE DI RETE NEL CARICAMENTO DISPOSITIVI');
    } finally {
      if (isMountedRef.current && requestId === loadRequestIdRef.current) {
        setIsLoading(false);
        onRefreshCompleteRef.current?.();
      }
    }
  }, []);

  useEffect(() => {
    loadDevices();
  }, [loadDevices, refreshSignal]);

  const profileGroups = useMemo(
    () =>
      groupAndSortDevices(devices, {
        activeProfileId: syncStatus.profileId,
        activeProfileName: syncStatus.profileName,
        currentDeviceId,
      }),
    [devices, syncStatus.profileId, syncStatus.profileName, currentDeviceId]
  );

  const counts = useMemo(
    () => computeDeviceSummaryCounts(devices, profileGroups.length),
    [devices, profileGroups.length]
  );

  const otherActiveDevices = useMemo(
    () => getOtherActiveDevices(devices, currentDeviceId),
    [devices, currentDeviceId]
  );

  const closeConfirm = () => {
    setConfirmState((prev) => ({ ...prev, visible: false }));
  };

  const handleOpenRename = (device: DeviceItem) => {
    if (busyDeviceId || isBulkBusy) return;
    Haptics.selectionAsync().catch(() => {});
    renameValueRef.current = device.name || '';
    setRenameError(null);
    setRenameInputKey((k) => k + 1);
    setRenamingDevice(device);
  };

  const handleCloseRename = () => {
    if (isSavingRename) return;
    setRenamingDevice(null);
    setRenameError(null);
  };

  const handleSaveRename = async () => {
    if (!renamingDevice || isSavingRename) return;
    const trimmed = renameValueRef.current.trim();
    if (!trimmed) {
      setRenameError('INSERISCI UN NOME VALIDO');
      return;
    }

    setIsSavingRename(true);
    setRenameError(null);
    setFeedbackMsg(null);
    setErrorMsg(null);

    try {
      const res = await SyncManager.updateDevice(renamingDevice.id, { name: trimmed.slice(0, 50) });
      if (res.ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setRenamingDevice(null);
        setFeedbackMsg(`DISPOSITIVO RINOMINATO IN "${trimmed.slice(0, 50)}"`);
        await loadDevices();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setRenameError(res.error || 'IMPOSSIBILE RINOMINARE IL DISPOSITIVO');
        if (res.wasLoggedOut) {
          setRenamingDevice(null);
          onDisconnectedRef.current?.();
        }
      }
    } catch (err: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setRenameError(err?.message || 'ERRORE DURANTE LA MODIFICA');
    } finally {
      setIsSavingRename(false);
    }
  };

  const handleConfirmRevokeDevice = (device: DeviceItem, isCurrentDevice: boolean) => {
    if (busyDeviceId || isBulkBusy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    const message = isCurrentDevice
      ? `ATTENZIONE: "${device.name}" È QUESTO DISPOSITIVO ATTUALMENTE IN USO.\n\nREVOCANDO QUESTA SESSIONE IL TOKEN LOCALE VERRÀ INVALIDATO E SARAI DISCONNESSO DA KUROSYNC SU QUESTO SMARTPHONE. CONTINUARE?`
      : `DISCONNETTERE "${device.name}" (${getDeviceTypeLabel(device.device_type)})?\n\nLA SESSIONE VERRÀ REVOCATA IMMEDIATAMENTE E LE SUCCESSIVE RICHIESTE SARANNO BLOCCATE.`;

    setConfirmState({
      visible: true,
      title: isCurrentDevice ? 'DISCONNETTI QUESTO DISPOSITIVO' : 'DISCONNETTI DISPOSITIVO',
      message,
      confirmText: 'DISCONNETTI',
      confirmColor: '#EF4444',
      onConfirm: async () => {
        closeConfirm();
        setBusyDeviceId(device.id);
        setErrorMsg(null);
        setFeedbackMsg(null);
        try {
          const res = await SyncManager.revokeDevice(device.id);
          if (res.ok) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            if (isCurrentDevice) {
              await SyncManager.disconnect();
              onDisconnectedRef.current?.();
              return;
            }
            setFeedbackMsg(`SESSIONE "${device.name}" DISCONNESSA`);
            await loadDevices();
          } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            setErrorMsg(res.error || 'IMPOSSIBILE DISCONNETTERE IL DISPOSITIVO');
            if (res.wasLoggedOut) {
              onDisconnectedRef.current?.();
            }
          }
        } catch (err: any) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          setErrorMsg(err?.message || 'ERRORE DURANTE LA DISCONNESSIONE');
        } finally {
          setBusyDeviceId(null);
        }
      },
    });
  };

  const handleConfirmDeletePermanent = (device: DeviceItem) => {
    if (busyDeviceId || isBulkBusy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    setConfirmState({
      visible: true,
      title: 'ELIMINA DEFINITIVAMENTE',
      message: `ELIMINARE DEFINITIVAMENTE IL RECORD DI "${device.name}"?\n\nL'OPERAZIONE RIMUOVERÀ LA VOCE DALLA CRONOLOGIA ACCESSI DI KUROSYNC.`,
      confirmText: 'ELIMINA',
      confirmColor: '#EF4444',
      onConfirm: async () => {
        closeConfirm();
        setBusyDeviceId(device.id);
        setErrorMsg(null);
        setFeedbackMsg(null);
        try {
          const res = await SyncManager.deleteDevicePermanently(device.id);
          if (res.ok) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setFeedbackMsg(`"${device.name}" ELIMINATO DEFINITIVAMENTE`);
            await loadDevices();
          } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            setErrorMsg(res.error || 'IMPOSSIBILE ELIMINARE IL DISPOSITIVO');
            if (res.wasLoggedOut) {
              onDisconnectedRef.current?.();
            }
          }
        } catch (err: any) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          setErrorMsg(err?.message || 'ERRORE DURANTE L\'ELIMINAZIONE');
        } finally {
          setBusyDeviceId(null);
        }
      },
    });
  };

  const handleConfirmRevokeAllOtherDevices = () => {
    const targets = getOtherActiveDevices(devices, currentDeviceId);
    if (busyDeviceId || isBulkBusy || targets.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    const targetCount = targets.length;
    const message =
      targetCount === 1
        ? `DISCONNETTERE L'ALTRO DISPOSITIVO ATTIVO ("${targets[0].name}"), MANTENENDO CONNESSO SOLO QUESTO DISPOSITIVO?`
        : `DISCONNETTERE TUTTI GLI ALTRI ${targetCount} DISPOSITIVI ATTIVI (MOBILE, TV E WEB), MANTENENDO CONNESSO SOLO QUESTO DISPOSITIVO?`;

    setConfirmState({
      visible: true,
      title: 'DISCONNETTI TUTTI',
      message,
      confirmText: 'DISCONNETTI TUTTI',
      confirmColor: '#EF4444',
      onConfirm: async () => {
        closeConfirm();
        setIsBulkBusy(true);
        setErrorMsg(null);
        setFeedbackMsg(null);
        try {
          const webTargets = targets.filter(
            (device) => (device.device_type || '').trim().toLowerCase() === 'web'
          );
          const nonWebTargets = targets.filter(
            (device) => (device.device_type || '').trim().toLowerCase() !== 'web'
          );

          let revokedCount = 0;
          let failedCount = 0;
          let firstError: string | undefined;

          if (webTargets.length > 0) {
            const webRes = await SyncManager.revokeWebSessions({ includeCurrent: false });
            if (webRes.ok) {
              revokedCount += webRes.revokedCount;
            } else {
              if (webRes.wasLoggedOut) {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
                setErrorMsg(webRes.error || 'SESSIONE NON VALIDA');
                onDisconnectedRef.current?.();
                return;
              }
              failedCount += webTargets.length;
              firstError = firstError || webRes.error;
            }
          }

          for (const device of nonWebTargets) {
            const devRes = await SyncManager.revokeDevice(device.id);
            if (devRes.ok) {
              revokedCount += 1;
            } else {
              if (devRes.wasLoggedOut) {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
                setErrorMsg(devRes.error || 'SESSIONE NON VALIDA');
                onDisconnectedRef.current?.();
                return;
              }
              failedCount += 1;
              firstError = firstError || devRes.error;
            }
          }

          if (failedCount === 0) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setFeedbackMsg(
              revokedCount === 1
                ? '1 DISPOSITIVO DISCONNESSO'
                : `${revokedCount} DISPOSITIVI DISCONNESSI`
            );
          } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            setErrorMsg(
              revokedCount > 0
                ? `${revokedCount} DISCONNESSI, ${failedCount} NON RIUSCITI`
                : firstError || 'IMPOSSIBILE DISCONNETTERE GLI ALTRI DISPOSITIVI'
            );
          }

          await loadDevices();
        } catch (err: any) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          setErrorMsg(err?.message || 'ERRORE DURANTE LA DISCONNESSIONE');
        } finally {
          setIsBulkBusy(false);
        }
      },
    });
  };

  const handleConfirmPurgeRevoked = () => {
    if (isBulkBusy || counts.revokedTotal === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    setConfirmState({
      visible: true,
      title: 'PULISCI DISCONNESSI',
      message: `ELIMINARE DEFINITIVAMENTE TUTTI I ${counts.revokedTotal} DISPOSITIVI E SESSIONI DISCONNESSI DALLO STORICO?`,
      confirmText: 'PULISCI TUTTO',
      confirmColor: '#EF4444',
      onConfirm: async () => {
        closeConfirm();
        setIsBulkBusy(true);
        setErrorMsg(null);
        setFeedbackMsg(null);
        try {
          const res = await SyncManager.purgeRevokedDevices();
          if (res.ok) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setFeedbackMsg(`${res.purgedCount} RECORD DISCONNESSI RIMOSSI`);
            await loadDevices();
          } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            setErrorMsg(res.error || 'IMPOSSIBILE PULIRE I DISPOSITIVI DISCONNESSI');
            if (res.wasLoggedOut) {
              onDisconnectedRef.current?.();
            }
          }
        } catch (err: any) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          setErrorMsg(err?.message || 'ERRORE DURANTE LA PULIZIA');
        } finally {
          setIsBulkBusy(false);
        }
      },
    });
  };

  const errorColor = theme.colors.error || '#EF4444';
  const successColor = theme.colors.success || '#10B981';

  return (
    <View style={{ gap: 14 }}>
      {/* Minimal Summary Strip (Pull-down gesture refreshes; no filter/refresh clutter) */}
      {devices.length > 0 ? (
        <View style={styles.deviceStatsRow}>
          <View
            style={[
              styles.deviceStatPill,
              {
                backgroundColor: `${successColor}18`,
                borderColor: `${successColor}55`,
              },
            ]}
          >
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: successColor }} />
            <Text style={[styles.deviceStatText, { color: successColor }]}>
              ATTIVI: {counts.activeTotal}
            </Text>
          </View>

          <View
            style={[
              styles.deviceStatPill,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Ionicons name="people-outline" size={12} color={theme.colors.textMuted} />
            <Text style={[styles.deviceStatText, { color: theme.colors.textMuted }]}>
              PROFILI: {counts.profileCount}
            </Text>
          </View>

          {counts.revokedTotal > 0 ? (
            <View
              style={[
                styles.deviceStatPill,
                {
                  backgroundColor: `${errorColor}15`,
                  borderColor: `${errorColor}44`,
                },
              ]}
            >
              <Text style={[styles.deviceStatText, { color: errorColor }]}>
                DISCONNESSI: {counts.revokedTotal}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Top Bulk Logout Action (Disconnects all other active devices, preserving current device) */}
      {otherActiveDevices.length > 0 ? (
        <Pressable
          style={[
            styles.deviceBulkBtn,
            {
              backgroundColor: `${errorColor}18`,
              borderColor: `${errorColor}66`,
              opacity: isBulkBusy || Boolean(busyDeviceId) ? 0.65 : 1,
            },
          ]}
          onPress={handleConfirmRevokeAllOtherDevices}
          disabled={isBulkBusy || Boolean(busyDeviceId)}
          accessibilityRole="button"
          accessibilityLabel="DISCONNETTI TUTTI"
        >
          {isBulkBusy ? (
            <ActivityIndicator size="small" color={errorColor} />
          ) : (
            <Ionicons name="log-out-outline" size={16} color={errorColor} />
          )}
          <Text
            style={[styles.deviceBulkBtnText, { color: errorColor }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            DISCONNETTI TUTTI
          </Text>
        </Pressable>
      ) : null}

      {/* Feedback & Error Notices */}
      {feedbackMsg ? (
        <View
          style={[
            styles.syncNoticeBox,
            {
              backgroundColor: `${successColor}18`,
              borderColor: successColor,
              marginTop: 0,
            },
          ]}
        >
          <Ionicons name="checkmark-circle" size={15} color={successColor} />
          <Text style={[styles.syncNoticeText, { color: successColor }]}>
            {feedbackMsg}
          </Text>
        </View>
      ) : null}

      {errorMsg ? (
        <View
          style={[
            styles.syncNoticeBox,
            {
              backgroundColor: `${errorColor}18`,
              borderColor: errorColor,
              marginTop: 0,
            },
          ]}
        >
          <Ionicons name="alert-circle" size={15} color={errorColor} />
          <Text style={[styles.syncNoticeText, { color: errorColor }]}>
            {errorMsg}
          </Text>
        </View>
      ) : null}

      {/* Devices List Grouped by Profile -> Platform -> Alphabetical Name */}
      {isLoading && devices.length === 0 ? (
        <View
          style={[
            styles.card,
            { borderColor: theme.colors.border, alignItems: 'center', paddingVertical: 28, gap: 10 },
          ]}
        >
          <ActivityIndicator size="small" color={theme.colors.primary} />
          <Text style={[styles.deviceMetaText, { color: theme.colors.textMuted }]}>
            CARICAMENTO DISPOSITIVI...
          </Text>
        </View>
      ) : profileGroups.length === 0 ? (
        <View
          style={[
            styles.card,
            { borderColor: theme.colors.border, alignItems: 'center', paddingVertical: 28, gap: 8 },
          ]}
        >
          <Ionicons name="desktop-outline" size={28} color={theme.colors.textMuted} />
          <Text style={[styles.deviceSectionTitle, { color: theme.colors.textMuted, textAlign: 'center' }]}>
            NESSUN DISPOSITIVO COLLEGATO
          </Text>
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          {profileGroups.map((profileGroup) => {
            const profileInitial = (profileGroup.profileName || 'P').charAt(0).toUpperCase();
            return (
              <View
                key={profileGroup.profileId}
                style={[
                  styles.deviceProfileSection,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: profileGroup.isActiveProfile
                      ? `${theme.colors.primary}66`
                      : theme.colors.border,
                  },
                ]}
              >
                {/* Tier 1: Profile Header */}
                <View style={styles.deviceProfileHeader}>
                  <View style={styles.deviceProfileHeaderLeft}>
                    <View
                      style={[
                        styles.deviceProfileAvatar,
                        {
                          backgroundColor: profileGroup.isActiveProfile
                            ? `${theme.colors.primary}20`
                            : theme.colors.card,
                          borderColor: profileGroup.isActiveProfile
                            ? theme.colors.primary
                            : theme.colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.deviceProfileAvatarText,
                          {
                            color: profileGroup.isActiveProfile
                              ? theme.colors.primary
                              : theme.colors.text,
                          },
                        ]}
                      >
                        {profileInitial}
                      </Text>
                    </View>

                    <Text
                      style={[styles.deviceProfileTitle, { color: theme.colors.text }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {profileGroup.profileName}
                    </Text>
                  </View>

                  <View style={styles.deviceProfileHeaderRight}>
                    {profileGroup.isActiveProfile ? (
                      <View
                        style={[
                          styles.deviceBadge,
                          {
                            backgroundColor: `${theme.colors.primary}20`,
                            borderColor: theme.colors.primary,
                          },
                        ]}
                      >
                        <Text style={[styles.deviceBadgeText, { color: theme.colors.primary }]}>
                          ATTIVO
                        </Text>
                      </View>
                    ) : null}

                    <View
                      style={[
                        styles.deviceBadge,
                        {
                          backgroundColor: theme.colors.card,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.deviceBadgeText, { color: theme.colors.textMuted }]}>
                        {profileGroup.totalCount}
                      </Text>
                    </View>
                  </View>
                </View>

                <View
                  style={[styles.deviceProfileDivider, { backgroundColor: theme.colors.border }]}
                />

                {/* Tier 2: Platform Sub-groups */}
                <View style={{ gap: 12 }}>
                  {profileGroup.platforms.map((platformGroup) => {
                    const isWebPlatform = platformGroup.key === 'web';
                    const platformAccent = isWebPlatform
                      ? '#60A5FA'
                      : theme.colors.textSecondary || theme.colors.textMuted;

                    return (
                      <View
                        key={`${profileGroup.profileId}:${platformGroup.key}`}
                        style={styles.devicePlatformGroup}
                      >
                        <View style={styles.devicePlatformHeader}>
                          <View style={styles.devicePlatformHeaderLeft}>
                            <Ionicons name={platformGroup.icon} size={14} color={platformAccent} />
                            <Text
                              style={[styles.devicePlatformTitle, { color: platformAccent }]}
                              numberOfLines={1}
                              ellipsizeMode="tail"
                            >
                              {platformGroup.label}
                            </Text>
                          </View>
                          <Text style={[styles.devicePlatformCount, { color: theme.colors.textMuted }]}>
                            {platformGroup.devices.length}
                          </Text>
                        </View>

                        {/* Tier 3: Individual Device Cards (sorted A->Z by name) */}
                        <View style={{ gap: 8 }}>
                          {platformGroup.devices.map((device) => {
                            const isCurrent = isCurrentSyncDevice(device, currentDeviceId);
                            const isRevoked = isDeviceRevoked(device);
                            const isBusy = busyDeviceId === device.id || isBulkBusy;

                            return (
                              <View
                                key={device.id}
                                style={[
                                  styles.deviceCard,
                                  {
                                    backgroundColor: theme.colors.card,
                                    borderColor: isCurrent
                                      ? `${theme.colors.primary}99`
                                      : isWebPlatform && !isRevoked
                                        ? '#3B82F644'
                                        : theme.colors.border,
                                    opacity: isRevoked ? 0.72 : 1,
                                  },
                                ]}
                              >
                                <View style={styles.deviceCardTop}>
                                  <View style={styles.deviceInfoCol}>
                                    <Text
                                      style={[styles.deviceName, { color: theme.colors.text }]}
                                      numberOfLines={2}
                                      ellipsizeMode="tail"
                                    >
                                      {device.name || 'DISPOSITIVO SENZA NOME'}
                                    </Text>

                                    {isCurrent ? (
                                      <View style={styles.deviceBadgeRow}>
                                        <View
                                          style={[
                                            styles.deviceBadge,
                                            {
                                              backgroundColor: `${theme.colors.primary}20`,
                                              borderColor: theme.colors.primary,
                                            },
                                          ]}
                                        >
                                          <Text
                                            style={[
                                              styles.deviceBadgeText,
                                              { color: theme.colors.primary },
                                            ]}
                                          >
                                            QUESTO DISPOSITIVO
                                          </Text>
                                        </View>
                                      </View>
                                    ) : null}

                                    <Text
                                      style={[styles.deviceMetaText, { color: theme.colors.textMuted }]}
                                      numberOfLines={1}
                                      ellipsizeMode="tail"
                                    >
                                      SISTEMA: {formatDevicePlatformDetail(device.platform)}
                                    </Text>
                                    <Text
                                      style={[styles.deviceMetaText, { color: theme.colors.textMuted }]}
                                      numberOfLines={1}
                                      ellipsizeMode="tail"
                                    >
                                      ACCESSO: {formatDeviceTimestamp(device.last_seen_at || device.created_at)}
                                    </Text>
                                  </View>

                                  <View
                                    style={[
                                      styles.deviceBadge,
                                      {
                                        backgroundColor: isRevoked
                                          ? `${errorColor}18`
                                          : `${successColor}18`,
                                        borderColor: isRevoked ? errorColor : successColor,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.deviceBadgeText,
                                        { color: isRevoked ? errorColor : successColor },
                                      ]}
                                    >
                                      {isRevoked ? 'DISCONNESSO' : 'ATTIVO'}
                                    </Text>
                                  </View>
                                </View>

                                <View style={styles.deviceActionsRow}>
                                  {!isRevoked ? (
                                    <>
                                      <Pressable
                                        style={[
                                          styles.deviceActionBtn,
                                          {
                                            backgroundColor: theme.colors.surface,
                                            borderColor: theme.colors.border,
                                          },
                                        ]}
                                        onPress={() => handleOpenRename(device)}
                                        disabled={isBusy}
                                        accessibilityRole="button"
                                        accessibilityLabel={`RINOMINA ${device.name}`}
                                      >
                                        <Ionicons
                                          name="create-outline"
                                          size={15}
                                          color={theme.colors.text}
                                        />
                                        <Text
                                          style={[
                                            styles.deviceActionBtnText,
                                            { color: theme.colors.text },
                                          ]}
                                          numberOfLines={1}
                                          adjustsFontSizeToFit
                                          minimumFontScale={0.85}
                                        >
                                          RINOMINA
                                        </Text>
                                      </Pressable>

                                      <Pressable
                                        style={[
                                          styles.deviceActionBtn,
                                          {
                                            backgroundColor: `${errorColor}18`,
                                            borderColor: `${errorColor}66`,
                                          },
                                        ]}
                                        onPress={() => handleConfirmRevokeDevice(device, isCurrent)}
                                        disabled={isBusy}
                                        accessibilityRole="button"
                                        accessibilityLabel={`DISCONNETTI ${device.name}`}
                                      >
                                        {busyDeviceId === device.id ? (
                                          <ActivityIndicator size="small" color={errorColor} />
                                        ) : (
                                          <Ionicons
                                            name="log-out-outline"
                                            size={15}
                                            color={errorColor}
                                          />
                                        )}
                                        <Text
                                          style={[
                                            styles.deviceActionBtnText,
                                            { color: errorColor },
                                          ]}
                                          numberOfLines={1}
                                          adjustsFontSizeToFit
                                          minimumFontScale={0.85}
                                        >
                                          DISCONNETTI
                                        </Text>
                                      </Pressable>
                                    </>
                                  ) : (
                                    <Pressable
                                      style={[
                                        styles.deviceActionBtn,
                                        {
                                          minWidth: 180,
                                          backgroundColor: `${errorColor}15`,
                                          borderColor: `${errorColor}55`,
                                        },
                                      ]}
                                      onPress={() => handleConfirmDeletePermanent(device)}
                                      disabled={isBusy}
                                      accessibilityRole="button"
                                      accessibilityLabel={`ELIMINA DEFINITIVAMENTE ${device.name}`}
                                    >
                                      {busyDeviceId === device.id ? (
                                        <ActivityIndicator size="small" color={errorColor} />
                                      ) : (
                                        <Ionicons
                                          name="trash-outline"
                                          size={15}
                                          color={errorColor}
                                        />
                                      )}
                                      <Text
                                        style={[
                                          styles.deviceActionBtnText,
                                          { color: errorColor },
                                        ]}
                                        numberOfLines={1}
                                        adjustsFontSizeToFit
                                        minimumFontScale={0.85}
                                      >
                                        ELIMINA DEFINITIVAMENTE
                                      </Text>
                                    </Pressable>
                                  )}
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Compact Bulk Quick Actions Footer (Only when applicable) */}
      {counts.revokedTotal > 0 ? (
        <View
          style={[
            styles.deviceBulkSection,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Text style={[styles.deviceSectionTitle, { color: theme.colors.textMuted }]}>
            AZIONI RAPIDE
          </Text>

          <Pressable
            style={[
              styles.deviceBulkBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: `${errorColor}55`,
                opacity: isBulkBusy ? 0.65 : 1,
              },
            ]}
            onPress={handleConfirmPurgeRevoked}
            disabled={isBulkBusy}
            accessibilityRole="button"
            accessibilityLabel="PULISCI DISCONNESSI"
          >
            <Ionicons name="trash-outline" size={16} color={errorColor} />
            <Text
              style={[styles.deviceBulkBtnText, { color: errorColor }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              PULISCI DISCONNESSI ({counts.revokedTotal})
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Custom OLED Rename Modal (Uncontrolled IME-safe TextInput) */}
      <Modal
        visible={Boolean(renamingDevice)}
        transparent={true}
        animationType="fade"
        statusBarTranslucent={true}
        onRequestClose={handleCloseRename}
      >
        <Pressable
          style={styles.syncModalOverlay}
          onPress={handleCloseRename}
          accessibilityRole="none"
        >
          <Pressable
            style={[
              styles.syncModalCard,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.syncModalHeader}>
              <View style={[styles.syncModalTitleRow, { flex: 1, minWidth: 0 }]}>
                <Ionicons name="create-outline" size={18} color={theme.colors.primary} />
                <Text
                  style={[styles.syncModalTitle, { color: theme.colors.text, flexShrink: 1 }]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  RINOMINA DISPOSITIVO
                </Text>
              </View>
              <Pressable
                style={styles.syncModalCloseBtn}
                onPress={handleCloseRename}
                disabled={isSavingRename}
                accessibilityRole="button"
                accessibilityLabel="CHIUDI"
              >
                <Ionicons name="close-outline" size={22} color={theme.colors.textMuted} />
              </Pressable>
            </View>

            <View style={styles.syncFieldGroup}>
              <Text style={[styles.syncFieldLabel, { color: theme.colors.textMuted }]}>
                NOME DISPOSITIVO
              </Text>
              <TextInput
                key={`rename-device-${renameInputKey}`}
                style={[
                  styles.syncInput,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: renameError ? errorColor : theme.colors.border,
                    color: theme.colors.text,
                  },
                ]}
                defaultValue={renamingDevice?.name || ''}
                onChangeText={(text) => {
                  renameValueRef.current = text;
                  if (renameError) setRenameError(null);
                }}
                placeholder="Es. Firefox Desktop, Pixel 9 Pro"
                placeholderTextColor={theme.colors.textMuted}
                maxLength={50}
                autoCapitalize="words"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                textContentType="none"
                importantForAutofill="no"
                disableFullscreenUI={true}
                editable={!isSavingRename}
                returnKeyType="done"
                onSubmitEditing={handleSaveRename}
                accessibilityLabel="NUOVO NOME DISPOSITIVO"
              />
            </View>

            {renameError ? (
              <View
                style={[
                  styles.syncNoticeBox,
                  {
                    backgroundColor: `${errorColor}18`,
                    borderColor: errorColor,
                  },
                ]}
              >
                <Ionicons name="alert-circle" size={15} color={errorColor} />
                <Text style={[styles.syncNoticeText, { color: errorColor }]}>
                  {renameError}
                </Text>
              </View>
            ) : null}

            <View style={styles.profileCreateActions}>
              <Pressable
                style={[
                  styles.syncBtn,
                  {
                    flex: 1,
                    backgroundColor: theme.colors.card,
                    borderColor: theme.colors.border,
                  },
                ]}
                onPress={handleCloseRename}
                disabled={isSavingRename}
                accessibilityRole="button"
                accessibilityLabel="ANNULLA RINOMINA"
              >
                <Text
                  style={[styles.syncBtnText, { color: theme.colors.text, flexShrink: 1 }]}
                  numberOfLines={1}
                >
                  ANNULLA
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.syncBtn,
                  {
                    flex: 1.3,
                    backgroundColor: theme.colors.primary,
                    borderColor: theme.colors.primary,
                    opacity: isSavingRename ? 0.7 : 1,
                  },
                ]}
                onPress={handleSaveRename}
                disabled={isSavingRename}
                accessibilityRole="button"
                accessibilityLabel="SALVA NOME DISPOSITIVO"
              >
                {isSavingRename ? (
                  <ActivityIndicator size="small" color={primaryContrast} />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle-outline" size={16} color={primaryContrast} />
                    <Text
                      style={[styles.syncBtnText, { color: primaryContrast, flexShrink: 1 }]}
                      numberOfLines={1}
                    >
                      SALVA
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ConfirmModal for all destructive/disconnect actions */}
      <ConfirmModal
        visible={confirmState.visible}
        title={confirmState.title}
        message={confirmState.message}
        confirmText={confirmState.confirmText}
        confirmColor={confirmState.confirmColor}
        cancelText="ANNULLA"
        icon="warning-outline"
        iconColor={confirmState.confirmColor}
        onConfirm={() => {
          confirmState.onConfirm().catch(() => {});
        }}
        onCancel={closeConfirm}
      />
    </View>
  );
});
