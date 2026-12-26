import React, { useState, useEffect } from 'react';
import {
  Text,
  View,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import * as Linking from 'expo-linking';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { settingsStyles as styles } from './settings.styles';
import { SyncManager, KUROSYNC_GITHUB_REPO_URL, type SyncStatus } from '@/services/sync';
import { ConfirmModal } from '@/components/ConfirmModal';
import { SyncConnectModal } from './SyncConnectModal';
import { AuthorizeTvModal } from './AuthorizeTvModal';
import { SyncProfileModal } from './SyncProfileModal';
import { SyncPendingChangesModal } from './SyncPendingChangesModal';
import { syncPendingStyles } from './sync-pending.styles';
import { getContrastTextColor } from '@/theme';

interface SyncSettingsCardProps {
  theme: any;
}

function formatSyncTime(timestamp: number | null): string {
  if (!timestamp) return 'MAI';
  const date = new Date(timestamp);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  if (isToday) {
    return `OGGI ALLE ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString([], { day: '2-digit', month: '2-digit' });
  return `${dateStr} ALLE ${timeStr}`;
}

export const SyncSettingsCard: React.FC<SyncSettingsCardProps> = React.memo(({ theme }) => {
  const router = useRouter();
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => SyncManager.getStatus());
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [connectModalInitialTab, setConnectModalInitialTab] = useState<'choose' | 'qr' | 'manual'>('choose');
  const [isAuthorizeTvModalOpen, setIsAuthorizeTvModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isPendingModalOpen, setIsPendingModalOpen] = useState(false);
  const [isDisconnectConfirmOpen, setIsDisconnectConfirmOpen] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    text: string;
    tone: 'success' | 'warning' | 'error';
  } | null>(null);

  const primaryContrast = getContrastTextColor(theme.colors.primary);
  const warningColor = theme.colors.warning || '#F59E0B';
  const successColor = theme.colors.success || '#10B981';
  const errorColor = theme.colors.error || '#EF4444';

  const isProxyBlockedVisible = Boolean(
    syncStatus.isConnected &&
      !syncStatus.isPaused &&
      syncStatus.lastErrorKind === 'proxy_blocked' &&
      !syncStatus.isErrorDismissed
  );
  const statusPillColor = !syncStatus.isConnected
    ? theme.colors.textMuted
    : syncStatus.isPaused || isProxyBlockedVisible
      ? warningColor
      : successColor;
  const statusPillText = !syncStatus.isConnected
    ? 'NON ATTIVO'
    : syncStatus.isPaused
      ? 'IN PAUSA'
      : isProxyBlockedVisible
        ? 'ERRORE SYNC'
        : 'CONNESSO';

  useEffect(() => {
    const unsub = SyncManager.addSyncListener((status) => {
      setSyncStatus(status);
    });
    return unsub;
  }, []);

  const handleSyncNow = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSyncFeedback(null);
    const res = await SyncManager.performFullSync(undefined, false, { manual: true });
    if (res.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSyncFeedback({
        text: `SINCRONIZZAZIONE COMPLETATA (+${res.upserts} AGGIORNATI, -${res.deletions} RIMOSSI)`,
        tone: 'success',
      });
      setTimeout(() => setSyncFeedback(null), 3500);
    } else if (res.skipped) {
      setSyncFeedback({
        text: res.error || 'SINCRONIZZAZIONE GIÀ IN CORSO',
        tone: 'warning',
      });
      setTimeout(() => setSyncFeedback(null), 3000);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setSyncFeedback({
        text: res.error || 'ERRORE DI SINCRONIZZAZIONE',
        tone: res.isProxyBlocked ? 'warning' : 'error',
      });
      setTimeout(() => setSyncFeedback(null), 4000);
    }
  };

  const handleTogglePause = () => {
    Haptics.selectionAsync().catch(() => {});
    setSyncFeedback(null);
    SyncManager.setPaused(!syncStatus.isPaused);
  };

  const handleDisconnectConfirm = async () => {
    setIsDisconnectConfirmOpen(false);
    await SyncManager.disconnect();
    setSyncFeedback(null);
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      {/* Header */}
      <View style={styles.syncHeaderRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons
            name={
              !syncStatus.isConnected
                ? 'cloud-offline-outline'
                : syncStatus.isPaused
                  ? 'pause-circle-outline'
                  : isProxyBlockedVisible
                    ? 'shield-outline'
                    : 'cloud-done-outline'
            }
            size={18}
            color={statusPillColor}
          />
          <Text style={[styles.cardTitle, { color: theme.colors.text, marginBottom: 0 }]}>
            KUROSYNC
          </Text>
        </View>

        {/* Status Pill */}
        <View
          style={[
            styles.syncStatusPill,
            {
              backgroundColor: `${statusPillColor}18`,
              borderColor: syncStatus.isConnected ? statusPillColor : theme.colors.border,
            },
          ]}
        >
          <View
            style={[
              styles.syncStatusDot,
              {
                backgroundColor: statusPillColor,
              },
            ]}
          />
          <Text
            style={[
              styles.syncStatusPillText,
              {
                color: statusPillColor,
              },
            ]}
          >
            {statusPillText}
          </Text>
        </View>
      </View>

      {/* Body: Connected vs Disconnected */}
      {syncStatus.isConnected ? (
        <View>
          {/* Server Endpoint */}
          <View style={[styles.syncRow, { borderBottomColor: theme.colors.border }]}>
            <Text style={[styles.syncRowLabel, { color: theme.colors.textMuted }]}>SERVER</Text>
            <Text
              style={[styles.syncRowValue, { color: theme.colors.text }]}
              numberOfLines={1}
              ellipsizeMode="middle"
            >
              {syncStatus.serverUrl.replace(/^https?:\/\//, '')}
            </Text>
          </View>

          {/* Interactive Profile Row with CAMBIA action */}
          <Pressable
            style={[styles.syncRow, { borderBottomColor: theme.colors.border, minHeight: 48 }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setIsProfileModalOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`CAMBIA PROFILO. ATTUALE: ${syncStatus.profileName}`}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.syncRowLabel, { color: theme.colors.textMuted }]}>PROFILO</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0 }}>
              <Text
                style={[styles.syncRowValue, { color: theme.colors.primary, flexShrink: 1 }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {syncStatus.profileName}
              </Text>
              <View
                style={{
                  backgroundColor: `${theme.colors.primary}20`,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: `${theme.colors.primary}40`,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Ionicons name="swap-horizontal" size={12} color={theme.colors.primary} />
                <Text
                  style={{
                    color: theme.colors.primary,
                    fontFamily: 'monospace',
                    fontSize: 10,
                    fontWeight: '800',
                    letterSpacing: 0.5,
                  }}
                >
                  CAMBIA
                </Text>
              </View>
            </View>
          </Pressable>

          {/* Last Sync Timestamp */}
          <View style={[styles.syncRow, { borderBottomColor: theme.colors.border }]}>
            <Text style={[styles.syncRowLabel, { color: theme.colors.textMuted }]}>
              ULTIMO SYNC
            </Text>
            <Text style={[styles.syncRowValue, { color: theme.colors.text }]}>
              {formatSyncTime(syncStatus.lastSyncTime)}
            </Text>
          </View>

          {/* Pending Local Queue (when offline / paused / under VPN) */}
          {syncStatus.pendingCount > 0 ? (
            <Pressable
              style={[styles.syncRow, { borderBottomColor: theme.colors.border, minHeight: 48 }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsPendingModalOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`MODIFICHE IN CODA: ${syncStatus.pendingCount} IN ATTESA. TOCCA PER VISUALIZZARE.`}
            >
              <Text style={[styles.syncRowLabel, { color: theme.colors.textMuted }]}>
                MODIFICHE IN CODA
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0 }}>
                <Text style={[styles.syncRowValue, { color: warningColor, maxWidth: '100%', flexShrink: 1 }]}>
                  {syncStatus.pendingCount} IN ATTESA
                </Text>
                <View
                  style={[
                    syncPendingStyles.pendingTriggerPill,
                    {
                      backgroundColor: `${warningColor}20`,
                      borderColor: `${warningColor}40`,
                    },
                  ]}
                >
                  <Ionicons name="eye-outline" size={12} color={warningColor} />
                  <Text
                    style={[
                      syncPendingStyles.pendingTriggerPillText,
                      { color: warningColor },
                    ]}
                  >
                    VEDI
                  </Text>
                </View>
              </View>
            </Pressable>
          ) : null}

          {/* Pause Sync Toggle Row */}
          <Pressable
            style={[
              styles.syncPauseRow,
              {
                backgroundColor: theme.colors.card,
                borderColor: syncStatus.isPaused ? warningColor : theme.colors.border,
              },
            ]}
            onPress={handleTogglePause}
            accessibilityRole="switch"
            accessibilityLabel="PAUSA SINCRONIZZAZIONE"
            accessibilityState={{ checked: syncStatus.isPaused }}
          >
            <View style={styles.syncPauseLeft}>
              <Ionicons
                name={syncStatus.isPaused ? 'pause-circle' : 'pause-circle-outline'}
                size={20}
                color={syncStatus.isPaused ? warningColor : theme.colors.textMuted}
              />
              <View style={styles.syncPauseTextBox}>
                <Text style={[styles.syncPauseTitle, { color: theme.colors.text }]}>
                  PAUSA SINCRONIZZAZIONE
                </Text>
                <Text
                  style={[
                    styles.syncPauseSubtitle,
                    { color: syncStatus.isPaused ? warningColor : theme.colors.textMuted },
                  ]}
                  numberOfLines={2}
                >
                  {syncStatus.isPaused
                    ? 'SOSPESA • DATI SALVATI IN LOCALE'
                    : 'SOSPENDI SINCRONIZZAZIONE AUTOMATICA'}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.syncSwitchPill,
                {
                  backgroundColor: syncStatus.isPaused ? warningColor : theme.colors.surface,
                  borderColor: syncStatus.isPaused ? warningColor : theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.syncSwitchPillText,
                  {
                    color: syncStatus.isPaused
                      ? getContrastTextColor(warningColor)
                      : theme.colors.textMuted,
                  },
                ]}
              >
                {syncStatus.isPaused ? 'ON' : 'OFF'}
              </Text>
            </View>
          </Pressable>

          {/* Dedicated Devices & Access Management Entry */}
          <Pressable
            style={({ pressed }) => [
              styles.syncNavRow,
              {
                backgroundColor: pressed ? `${theme.colors.primary}15` : theme.colors.card,
                borderColor: theme.colors.border,
              },
            ]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              router.push('/settings/devices' as any);
            }}
            accessibilityRole="button"
            accessibilityLabel="GESTIONE ACCESSI"
          >
            <View style={styles.syncNavRowLeft}>
              <Ionicons name="shield-checkmark-outline" size={18} color={theme.colors.primary} />
              <Text
                style={[styles.syncNavRowTitle, { color: theme.colors.text }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                GESTIONE ACCESSI
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>

          {/* Feedback or error notice */}
          {syncFeedback ? (
            (() => {
              const feedbackColor =
                syncFeedback.tone === 'success'
                  ? successColor
                  : syncFeedback.tone === 'warning'
                    ? warningColor
                    : errorColor;
              const feedbackIcon =
                syncFeedback.tone === 'success'
                  ? 'checkmark-circle'
                  : syncFeedback.tone === 'warning'
                    ? 'cloud-offline-outline'
                    : 'alert-circle';
              return (
                <View
                  style={[
                    styles.syncNoticeBox,
                    {
                      backgroundColor: `${feedbackColor}18`,
                      borderColor: feedbackColor,
                    },
                  ]}
                >
                  <Ionicons name={feedbackIcon} size={15} color={feedbackColor} />
                  <Text style={[styles.syncNoticeText, { color: feedbackColor }]}>
                    {syncFeedback.text}
                  </Text>
                </View>
              );
            })()
          ) : syncStatus.lastError && !syncStatus.isErrorDismissed ? (
            <View
              style={[
                styles.syncNoticeBox,
                {
                  backgroundColor: `${isProxyBlockedVisible ? warningColor : errorColor}18`,
                  borderColor: isProxyBlockedVisible ? warningColor : errorColor,
                },
              ]}
            >
              <Ionicons
                name={isProxyBlockedVisible ? 'cloud-offline-outline' : 'alert-circle'}
                size={15}
                color={isProxyBlockedVisible ? warningColor : errorColor}
              />
              <Text
                style={[
                  styles.syncNoticeText,
                  { color: isProxyBlockedVisible ? warningColor : errorColor },
                ]}
              >
                {syncStatus.lastError}
              </Text>
            </View>
          ) : null}

          {/* Symmetrical Action Buttons Row: Sync (flex: 1) | Authorize TV (flex: 1) | Disconnect (44x44 icon) */}
          <View style={styles.syncActionsRow}>
            {/* Sync Now */}
            <Pressable
              style={[
                styles.syncBtn,
                {
                  backgroundColor: theme.colors.primary,
                  borderColor: theme.colors.primary,
                  flex: 1,
                },
              ]}
              onPress={handleSyncNow}
              disabled={syncStatus.isSyncing}
              accessibilityRole="button"
              accessibilityLabel="SINCRONIZZA"
            >
              {syncStatus.isSyncing ? (
                <ActivityIndicator size="small" color={primaryContrast} />
              ) : (
                <>
                  <Ionicons name="sync" size={16} color={primaryContrast} />
                  <Text style={[styles.syncBtnText, { color: primaryContrast }]} numberOfLines={1}>
                    SINCRONIZZA
                  </Text>
                </>
              )}
            </Pressable>

            {/* Authorize TV */}
            <Pressable
              style={[
                styles.syncBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.border,
                  flex: 1,
                },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsAuthorizeTvModalOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="AUTORIZZA ANDROID TV"
            >
              <Ionicons name="tv-outline" size={16} color={theme.colors.text} />
              <Text style={[styles.syncBtnText, { color: theme.colors.text }]} numberOfLines={1}>
                AUTORIZZA TV
              </Text>
            </Pressable>

            {/* Disconnect - Touch-Safe Icon Button */}
            <Pressable
              style={[
                styles.syncIconBtn,
                {
                  backgroundColor: `${theme.colors.error || '#EF4444'}18`,
                  borderColor: theme.colors.error || '#EF4444',
                },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsDisconnectConfirmOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="DISCONNETTI KUROSYNC"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="log-out-outline" size={18} color={theme.colors.error || '#EF4444'} />
            </Pressable>
          </View>
        </View>
      ) : (
        <View>
          <Text style={[styles.syncDesc, { color: theme.colors.textMuted }]}>
            SINCRONIZZA PREFERITI, CRONOLOGIA E PROGRESSI TRA SMARTPHONE E ANDROID TV.
          </Text>

          {/* Symmetrical 50/50 Connection Buttons */}
          <View style={styles.syncActionsRow}>
            {/* Connect with QR */}
            <Pressable
              style={[
                styles.syncBtn,
                {
                  backgroundColor: theme.colors.primary,
                  borderColor: theme.colors.primary,
                  flex: 1,
                },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setConnectModalInitialTab('qr');
                setIsConnectModalOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="COLLEGA CON QR CODE"
            >
              <Ionicons name="qr-code-outline" size={16} color={primaryContrast} />
              <Text style={[styles.syncBtnText, { color: primaryContrast }]} numberOfLines={1}>
                QR CODE
              </Text>
            </Pressable>

            {/* Manual Connection */}
            <Pressable
              style={[
                styles.syncBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.border,
                  flex: 1,
                },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setConnectModalInitialTab('manual');
                setIsConnectModalOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="COLLEGAMENTO MANUALE"
            >
              <Ionicons name="key-outline" size={16} color={theme.colors.text} />
              <Text style={[styles.syncBtnText, { color: theme.colors.text }]} numberOfLines={1}>
                MANUALE
              </Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* GitHub Repository / Self-hosting Link */}
      <Pressable
        style={[
          styles.syncGithubBtn,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
          },
        ]}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          Linking.openURL(KUROSYNC_GITHUB_REPO_URL).catch(() => {});
        }}
        accessibilityRole="link"
        accessibilityLabel="GUIDA & REPO GITHUB KUROTV_S"
      >
        <Ionicons name="logo-github" size={16} color={theme.colors.text} />
        <Text style={[styles.syncGithubBtnText, { color: theme.colors.text }]}>
          REPO & SELF-HOSTING (KUROTV_S)
        </Text>
        <Ionicons name="open-outline" size={13} color={theme.colors.textMuted} />
      </Pressable>

      {/* Disconnect Confirmation Modal */}
      <ConfirmModal
        visible={isDisconnectConfirmOpen}
        title="DISCONNETTI KUROSYNC"
        message="Vuoi davvero disconnettere KuroSync da questo dispositivo? I preferiti e la cronologia rimarranno salvati in locale."
        icon="cloud-offline-outline"
        confirmText="DISCONNETTI"
        confirmColor={theme.colors.error || '#EF4444'}
        onConfirm={handleDisconnectConfirm}
        onCancel={() => setIsDisconnectConfirmOpen(false)}
      />

      {/* Connect Modal */}
      <SyncConnectModal
        visible={isConnectModalOpen}
        initialTab={connectModalInitialTab}
        theme={theme}
        onClose={() => setIsConnectModalOpen(false)}
        onSuccess={() => {
          setIsConnectModalOpen(false);
        }}
      />

      {/* Authorize TV Modal */}
      <AuthorizeTvModal
        visible={isAuthorizeTvModalOpen}
        activeProfileName={syncStatus.profileName}
        activeProfileId={syncStatus.profileId}
        theme={theme}
        onClose={() => setIsAuthorizeTvModalOpen(false)}
      />

      {/* Pending Changes Inspection Modal */}
      <SyncPendingChangesModal
        visible={isPendingModalOpen}
        theme={theme}
        onClose={() => setIsPendingModalOpen(false)}
      />

      {/* Profile Switch Modal */}
      <SyncProfileModal
        visible={isProfileModalOpen}
        activeProfileId={syncStatus.profileId}
        theme={theme}
        onClose={() => setIsProfileModalOpen(false)}
        onProfileSelected={(p) => {
          setSyncFeedback({
            text: `PROFILO ATTIVO: ${p.name.toUpperCase()}`,
            tone: 'success',
          });
          setTimeout(() => setSyncFeedback(null), 3500);
        }}
        onProposeLogin={() => {
          setConnectModalInitialTab('choose');
          setIsConnectModalOpen(true);
        }}
      />
    </View>
  );
});
