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
import { SyncManager, type DeviceItem } from '@/services/sync';
import { getContrastTextColor } from '@/theme';

type DeviceFilter = 'web' | 'all' | 'tv' | 'mobile';

interface SyncDevicesCardProps {
  theme: any;
  refreshSignal?: number;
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

function normalizeTimestampMs(timestamp: number): number {
  if (!timestamp || timestamp <= 0) return 0;
  return timestamp > 10_000_000_000 ? timestamp : timestamp * 1000;
}

function formatDeviceTimestamp(timestamp: number | null | undefined): string {
  if (!timestamp) return 'MAI';
  const ms = normalizeTimestampMs(timestamp);
  if (!ms) return 'MAI';
  const date = new Date(ms);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (isToday) {
    return `OGGI ALLE ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString([], {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
  return `${dateStr} • ${timeStr}`;
}

function getDeviceTypeIcon(deviceType: string): React.ComponentProps<typeof Ionicons>['name'] {
  const normalized = (deviceType || '').toLowerCase();
  if (normalized === 'web') return 'globe-outline';
  if (normalized === 'tv') return 'tv-outline';
  if (normalized === 'mobile') return 'phone-portrait-outline';
  return 'hardware-chip-outline';
}

function getDeviceTypeLabel(deviceType: string): string {
  const normalized = (deviceType || '').toLowerCase();
  if (normalized === 'web') return 'WEB';
  if (normalized === 'tv') return 'TV';
  if (normalized === 'mobile') return 'MOBILE';
  return (normalized || 'ALTRO').toUpperCase();
}

export const SyncDevicesCard: React.FC<SyncDevicesCardProps> = React.memo(({
  theme,
  refreshSignal = 0,
  onDisconnected,
}) => {
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [currentDeviceId, setCurrentDeviceId] = useState<string>(() => SyncManager.getCurrentDeviceId());
  const [activeFilter, setActiveFilter] = useState<DeviceFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [busyDeviceId, setBusyDeviceId] = useState<string | null>(null);
  const [isBulkBusy, setIsBulkBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Custom OLED Rename Modal state (uncontrolled TextInput)
  const [renamingDevice, setRenamingDevice] = useState<DeviceItem | null>(null);
  const [renameInputKey, setRenameInputKey] = useState(0);
  const [isSavingRename, setIsSavingRename] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const renameValueRef = useRef('');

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

  const loadDevices = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await SyncManager.listDevices();
      if (res.ok) {
        setDevices(res.devices);
        setCurrentDeviceId(res.currentDeviceId || SyncManager.getCurrentDeviceId());
      } else {
        setErrorMsg(res.error || 'IMPOSSIBILE RECUPERARE I DISPOSITIVI');
        if (res.wasLoggedOut) {
          onDisconnected?.();
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'ERRORE DI RETE NEL CARICAMENTO DISPOSITIVI');
    } finally {
      setIsLoading(false);
    }
  }, [onDisconnected]);

  useEffect(() => {
    loadDevices();
  }, [loadDevices, refreshSignal]);

  const sortedDevices = useMemo(() => {
    const copy = [...devices];
    copy.sort((a, b) => {
      const aRevoked = a.revoked_at !== null && a.revoked_at !== undefined;
      const bRevoked = b.revoked_at !== null && b.revoked_at !== undefined;
      if (aRevoked !== bRevoked) return aRevoked ? 1 : -1;

      const aTs = normalizeTimestampMs(a.last_seen_at || a.created_at);
      const bTs = normalizeTimestampMs(b.last_seen_at || b.created_at);
      return bTs - aTs;
    });
    return copy;
  }, [devices]);

  const counts = useMemo(() => {
    let activeTotal = 0;
    let revokedTotal = 0;
    let activeWeb = 0;
    let activeTv = 0;
    let activeMobile = 0;

    for (const item of devices) {
      const isRevoked = item.revoked_at !== null && item.revoked_at !== undefined;
      const typeLower = (item.device_type || '').toLowerCase();
      if (isRevoked) {
        revokedTotal += 1;
      } else {
        activeTotal += 1;
        if (typeLower === 'web') activeWeb += 1;
        else if (typeLower === 'tv') activeTv += 1;
        else if (typeLower === 'mobile') activeMobile += 1;
      }
    }

    return { activeTotal, revokedTotal, activeWeb, activeTv, activeMobile };
  }, [devices]);

  const activeWebSessions = useMemo(
    () =>
      sortedDevices.filter(
        (d) =>
          (d.device_type || '').toLowerCase() === 'web' &&
          (d.revoked_at === null || d.revoked_at === undefined)
      ),
    [sortedDevices]
  );

  const filteredDevices = useMemo(() => {
    if (activeFilter === 'all') return sortedDevices;
    return sortedDevices.filter(
      (d) => (d.device_type || '').toLowerCase() === activeFilter
    );
  }, [activeFilter, sortedDevices]);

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
          onDisconnected?.();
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
              onDisconnected?.();
              return;
            }
            setFeedbackMsg(`SESSIONE "${device.name}" DISCONNESSA`);
            await loadDevices();
          } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            setErrorMsg(res.error || 'IMPOSSIBILE DISCONNETTERE IL DISPOSITIVO');
            if (res.wasLoggedOut) {
              onDisconnected?.();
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
              onDisconnected?.();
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

  const handleConfirmRevokeAllWeb = () => {
    if (isBulkBusy || counts.activeWeb === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    setConfirmState({
      visible: true,
      title: 'DISCONNETTI ACCESSI WEB',
      message: `DISCONNETTERE TUTTE LE ${counts.activeWeb} SESSIONI WEB ATTIVE DELLA CONSOLE KUROTV_S?`,
      confirmText: 'DISCONNETTI WEB',
      confirmColor: '#EF4444',
      onConfirm: async () => {
        closeConfirm();
        setIsBulkBusy(true);
        setErrorMsg(null);
        setFeedbackMsg(null);
        try {
          const res = await SyncManager.revokeWebSessions();
          if (res.ok) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setFeedbackMsg(`${res.revokedCount} ACCESSI WEB DISCONNESSI`);
            await loadDevices();
          } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            setErrorMsg(res.error || 'IMPOSSIBILE DISCONNETTERE GLI ACCESSI WEB');
            if (res.wasLoggedOut) {
              onDisconnected?.();
            }
          }
        } catch (err: any) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          setErrorMsg(err?.message || 'ERRORE DURANTE LA DISCONNESSIONE WEB');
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
              onDisconnected?.();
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

  const filterChips: Array<{ id: DeviceFilter; label: string; count?: number }> = [
    { id: 'web', label: 'ACCESSI WEB', count: counts.activeWeb },
    { id: 'all', label: 'TUTTI', count: devices.length },
    { id: 'tv', label: 'TV', count: counts.activeTv },
    { id: 'mobile', label: 'MOBILE', count: counts.activeMobile },
  ];

  const errorColor = theme.colors.error || '#EF4444';
  const successColor = theme.colors.success || '#10B981';

  return (
    <View style={{ gap: 14 }}>
      {/* Summary Header Card */}
      <View style={[styles.card, { borderColor: theme.colors.border }]}>
        <View style={styles.deviceWebHighlightHeader}>
          <View style={styles.deviceSectionTitleRow}>
            <Ionicons name="shield-checkmark-outline" size={18} color={theme.colors.primary} />
            <Text style={[styles.deviceSectionTitle, { color: theme.colors.text }]}>
              SESSIONI E DISPOSITIVI COLLEGATI
            </Text>
          </View>
          <Pressable
            style={[
              styles.syncIconBtn,
              { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
            ]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              loadDevices();
            }}
            disabled={isLoading || isBulkBusy}
            accessibilityRole="button"
            accessibilityLabel="AGGIORNA DISPOSITIVI"
          >
            {isLoading ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : (
              <Ionicons name="refresh-outline" size={18} color={theme.colors.text} />
            )}
          </Pressable>
        </View>

        <View style={[styles.deviceStatsRow, { marginTop: 10 }]}>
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
                backgroundColor: counts.activeWeb > 0 ? '#3B82F618' : theme.colors.card,
                borderColor: counts.activeWeb > 0 ? '#3B82F666' : theme.colors.border,
              },
            ]}
          >
            <Ionicons
              name="globe-outline"
              size={12}
              color={counts.activeWeb > 0 ? '#60A5FA' : theme.colors.textMuted}
            />
            <Text
              style={[
                styles.deviceStatText,
                { color: counts.activeWeb > 0 ? '#60A5FA' : theme.colors.textMuted },
              ]}
            >
              WEB: {counts.activeWeb}
            </Text>
          </View>

          <View
            style={[
              styles.deviceStatPill,
              {
                backgroundColor: counts.revokedTotal > 0 ? `${errorColor}15` : theme.colors.card,
                borderColor: counts.revokedTotal > 0 ? `${errorColor}44` : theme.colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.deviceStatText,
                { color: counts.revokedTotal > 0 ? errorColor : theme.colors.textMuted },
              ]}
            >
              DISCONNESSI: {counts.revokedTotal}
            </Text>
          </View>
        </View>

        {/* Quick Filter Chips */}
        <View style={[styles.deviceFilterRow, { marginTop: 12 }]}>
          {filterChips.map((chip) => {
            const isSelected = activeFilter === chip.id;
            const chipTextColor = isSelected ? primaryContrast : theme.colors.textMuted;
            return (
              <Pressable
                key={chip.id}
                style={[
                  styles.deviceFilterChip,
                  {
                    backgroundColor: isSelected ? theme.colors.primary : theme.colors.card,
                    borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                  },
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setActiveFilter(chip.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`FILTRO ${chip.label}`}
                accessibilityState={{ selected: isSelected }}
              >
                <Text style={[styles.deviceFilterChipText, { color: chipTextColor }]}>
                  {chip.label}
                  {typeof chip.count === 'number' ? ` (${chip.count})` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Dedicated Highlighted Web Sessions Card */}
      {counts.activeWeb > 0 ? (
        <View
          style={[
            styles.deviceWebHighlightCard,
            {
              backgroundColor: '#3B82F612',
              borderColor: '#3B82F666',
            },
          ]}
        >
          <View style={styles.deviceWebHighlightHeader}>
            <View style={styles.deviceSectionTitleRow}>
              <Ionicons name="globe-outline" size={18} color="#60A5FA" />
              <Text style={[styles.deviceSectionTitle, { color: theme.colors.text }]}>
                ACCESSI CONSOLE WEB ATTIVI ({activeWebSessions.length})
              </Text>
            </View>
          </View>

          <Text style={[styles.deviceMetaText, { color: theme.colors.textMuted }]}>
            {activeWebSessions
              .slice(0, 3)
              .map((w) => `${w.name} (${formatDeviceTimestamp(w.last_seen_at || w.created_at)})`)
              .join(' • ')}
          </Text>

          <Pressable
            style={[
              styles.deviceBulkBtn,
              {
                backgroundColor: `${errorColor}18`,
                borderColor: `${errorColor}66`,
                opacity: isBulkBusy ? 0.65 : 1,
              },
            ]}
            onPress={handleConfirmRevokeAllWeb}
            disabled={isBulkBusy}
            accessibilityRole="button"
            accessibilityLabel="DISCONNETTI TUTTI GLI ACCESSI WEB"
          >
            {isBulkBusy ? (
              <ActivityIndicator size="small" color={errorColor} />
            ) : (
              <Ionicons name="log-out-outline" size={16} color={errorColor} />
            )}
            <Text style={[styles.deviceBulkBtnText, { color: errorColor }]}>
              DISCONNETTI TUTTI GLI ACCESSI WEB
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Bulk Cleanup Revoked Button */}
      {counts.revokedTotal > 0 ? (
        <Pressable
          style={[
            styles.deviceBulkBtn,
            {
              backgroundColor: theme.colors.surface,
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
          <Text style={[styles.deviceBulkBtnText, { color: errorColor }]}>
            PULISCI DISCONNESSI ({counts.revokedTotal})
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
            },
          ]}
        >
          <Ionicons name="alert-circle" size={15} color={errorColor} />
          <Text style={[styles.syncNoticeText, { color: errorColor }]}>
            {errorMsg}
          </Text>
        </View>
      ) : null}

      {/* Devices List */}
      {isLoading && devices.length === 0 ? (
        <View style={[styles.card, { borderColor: theme.colors.border, alignItems: 'center', paddingVertical: 28, gap: 10 }]}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
          <Text style={[styles.deviceMetaText, { color: theme.colors.textMuted }]}>
            CARICAMENTO SESSIONI E DISPOSITIVI...
          </Text>
        </View>
      ) : filteredDevices.length === 0 ? (
        <View style={[styles.card, { borderColor: theme.colors.border, alignItems: 'center', paddingVertical: 24, gap: 8 }]}>
          <Ionicons name="desktop-outline" size={28} color={theme.colors.textMuted} />
          <Text style={[styles.deviceSectionTitle, { color: theme.colors.textMuted, textAlign: 'center' }]}>
            {activeFilter === 'web'
              ? 'NESSUN ACCESSO WEB RILEVATO'
              : 'NESSUN DISPOSITIVO IN QUESTA CATEGORIA'}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {filteredDevices.map((device) => {
            const isCurrent = Boolean(
              device.is_current || (currentDeviceId && device.id === currentDeviceId)
            );
            const isRevoked = device.revoked_at !== null && device.revoked_at !== undefined;
            const isBusy = busyDeviceId === device.id || isBulkBusy;
            const typeLabel = getDeviceTypeLabel(device.device_type);
            const isWeb = (device.device_type || '').toLowerCase() === 'web';
            const iconColor = isRevoked
              ? theme.colors.textMuted
              : isWeb
                ? '#60A5FA'
                : isCurrent
                  ? theme.colors.primary
                  : theme.colors.text;

            return (
              <View
                key={device.id}
                style={[
                  styles.deviceCard,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: isCurrent
                      ? `${theme.colors.primary}88`
                      : isWeb && !isRevoked
                        ? '#3B82F655'
                        : theme.colors.border,
                    opacity: isRevoked ? 0.78 : 1,
                  },
                ]}
              >
                <View style={styles.deviceCardTop}>
                  <View
                    style={[
                      styles.deviceIconBox,
                      {
                        backgroundColor: isWeb && !isRevoked ? '#3B82F618' : theme.colors.card,
                        borderColor: isCurrent ? theme.colors.primary : theme.colors.border,
                      },
                    ]}
                  >
                    <Ionicons name={getDeviceTypeIcon(device.device_type)} size={20} color={iconColor} />
                  </View>

                  <View style={styles.deviceInfoCol}>
                    <View style={styles.deviceTitleRow}>
                      <Text style={[styles.deviceName, { color: theme.colors.text }]}>
                        {device.name}
                      </Text>

                      <View
                        style={[
                          styles.deviceBadge,
                          {
                            backgroundColor: isWeb ? '#3B82F620' : theme.colors.card,
                            borderColor: isWeb ? '#3B82F666' : theme.colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.deviceBadgeText,
                            { color: isWeb ? '#60A5FA' : theme.colors.textMuted },
                          ]}
                        >
                          {typeLabel}
                        </Text>
                      </View>

                      {isCurrent ? (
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
                            QUESTO DISPOSITIVO
                          </Text>
                        </View>
                      ) : null}

                      <View
                        style={[
                          styles.deviceBadge,
                          {
                            backgroundColor: isRevoked ? `${errorColor}18` : `${successColor}18`,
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

                    <Text style={[styles.deviceMetaText, { color: theme.colors.textMuted }]}>
                      PROFILO: {(device.profile_name || 'SCONOSCIUTO').toUpperCase()}
                    </Text>
                    <Text style={[styles.deviceMetaText, { color: theme.colors.textMuted }]}>
                      PIATTAFORMA: {(device.platform || 'SCONOSCIUTA').toUpperCase()}
                    </Text>
                    <Text style={[styles.deviceMetaText, { color: theme.colors.textMuted }]}>
                      ULTIMO ACCESSO: {formatDeviceTimestamp(device.last_seen_at || device.created_at)}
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
                            backgroundColor: theme.colors.card,
                            borderColor: theme.colors.border,
                          },
                        ]}
                        onPress={() => handleOpenRename(device)}
                        disabled={isBusy}
                        accessibilityRole="button"
                        accessibilityLabel={`RINOMINA ${device.name}`}
                      >
                        <Ionicons name="create-outline" size={15} color={theme.colors.text} />
                        <Text style={[styles.deviceActionBtnText, { color: theme.colors.text }]}>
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
                          <Ionicons name="log-out-outline" size={15} color={errorColor} />
                        )}
                        <Text style={[styles.deviceActionBtnText, { color: errorColor }]}>
                          DISCONNETTI
                        </Text>
                      </Pressable>
                    </>
                  ) : (
                    <Pressable
                      style={[
                        styles.deviceActionBtn,
                        {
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
                        <Ionicons name="trash-outline" size={15} color={errorColor} />
                      )}
                      <Text style={[styles.deviceActionBtnText, { color: errorColor }]}>
                        ELIMINA DEFINITIVAMENTE
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}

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
              <View style={styles.syncModalTitleRow}>
                <Ionicons name="create-outline" size={18} color={theme.colors.primary} />
                <Text style={[styles.syncModalTitle, { color: theme.colors.text }]}>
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
                <Text style={[styles.syncBtnText, { color: theme.colors.text }]}>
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
                    <Text style={[styles.syncBtnText, { color: primaryContrast }]}>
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
