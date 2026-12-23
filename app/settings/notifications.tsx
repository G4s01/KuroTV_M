import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme, getContrastTextColor } from '@/theme';
import { useResponsiveLayout } from '@/hooks';
import {
  NotificationsService,
  NotificationStore,
  formatIntervalLabel,
  getBackgroundTaskDiagnosticsAsync,
  runEpisodeNotificationCheck,
  runUpdateNotificationCheck,
  syncBackgroundTaskRegistrationAsync,
  useNotificationPermission,
  useNotificationSettings,
  useNotificationState,
  type BackgroundTaskDiagnostics,
  type EpisodeCheckIntervalMinutes,
  type UpdateCheckIntervalMinutes,
} from '@/services/notifications';
import { useBatteryOptimization } from '@/services/battery';
import { ConfirmModal } from '@/components/ConfirmModal';
import {
  EpisodeIntervalSlider,
  NotificationToggleRow,
  SettingsHeader,
  UpdateIntervalSlider,
  notificationSettingsStyles as nStyles,
  settingsStyles as styles,
} from '@/components/settings';

function formatTimestamp(ts: number): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return 'MAI ESEGUITO';
  try {
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return 'MAI ESEGUITO';
  }
}

export default function NotificationsSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { isTablet } = useResponsiveLayout();
  const primaryContrast = getContrastTextColor(theme.colors.primary);

  const settings = useNotificationSettings();
  const runtimeState = useNotificationState();
  const permission = useNotificationPermission();
  const batteryState = useBatteryOptimization();

  const [bgDiagnostics, setBgDiagnostics] = useState<BackgroundTaskDiagnostics>({
    available: false,
    isRegistered: false,
    minimumIntervalMinutes: null,
  });
  const [isCheckingEpisodes, setIsCheckingEpisodes] = useState(false);
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);

  const refreshDiagnostics = useCallback(() => {
    getBackgroundTaskDiagnosticsAsync()
      .then(setBgDiagnostics)
      .catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
        Haptics.selectionAsync().catch(() => {});
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(tabs)/settings' as any);
        }
        return true;
      });
      NotificationStore.refreshPermission()
        .then(() => syncBackgroundTaskRegistrationAsync())
        .then(setBgDiagnostics)
        .catch(() => {});
      return () => backSub.remove();
    }, [router])
  );

  const handleRequestPermission = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const res = await NotificationStore.requestPermission();
    refreshDiagnostics();
    if (res.granted) {
      setFeedback({ kind: 'success', text: 'PERMESSO NOTIFICHE CONCESSO.' });
    } else if (!res.canAskAgain) {
      setFeedback({
        kind: 'info',
        text: 'PERMESSO BLOCCATO DAL SISTEMA: APRI LE IMPOSTAZIONI ANDROID PER ABILITARLO.',
      });
    } else {
      setFeedback({ kind: 'error', text: 'PERMESSO NOTIFICHE NON CONCESSO.' });
    }
  };

  const handleToggleMaster = async (enabled: boolean) => {
    NotificationStore.updateSettings({ enabled });
    if (enabled && !permission.granted) {
      await handleRequestPermission();
    } else {
      setTimeout(refreshDiagnostics, 150);
    }
  };

  const handleToggleEpisodes = (episodesEnabled: boolean) => {
    NotificationStore.updateSettings({ episodesEnabled });
    setTimeout(refreshDiagnostics, 150);
  };

  const handleToggleIncludeFavorites = (includeFavorites: boolean) => {
    NotificationStore.updateSettings({ includeFavorites });
  };

  const handleEpisodeIntervalChange = (episodeCheckIntervalMinutes: EpisodeCheckIntervalMinutes) => {
    NotificationStore.updateSettings({ episodeCheckIntervalMinutes });
    setTimeout(refreshDiagnostics, 150);
  };

  const handleToggleUpdates = (updatesEnabled: boolean) => {
    NotificationStore.updateSettings({ updatesEnabled });
    setTimeout(refreshDiagnostics, 150);
  };

  const handleUpdateIntervalChange = (updateCheckIntervalMinutes: UpdateCheckIntervalMinutes) => {
    NotificationStore.updateSettings({ updateCheckIntervalMinutes });
    setTimeout(refreshDiagnostics, 150);
  };

  const handleCheckEpisodesNow = async () => {
    if (isCheckingEpisodes) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsCheckingEpisodes(true);
    setFeedback(null);
    try {
      const res = await runEpisodeNotificationCheck({ force: true, notify: true });
      if (res.summary.error) {
        setFeedback({ kind: 'error', text: `ERRORE CONTROLLO EPISODI: ${res.summary.error}` });
      } else if (res.summary.foundCount > 0) {
        setFeedback({
          kind: 'success',
          text:
            res.summary.foundCount === 1
              ? 'TROVATO 1 NUOVO EPISODIO!'
              : `TROVATI ${res.summary.foundCount} NUOVI EPISODI!`,
        });
      } else if (res.summary.checkedCount === 0) {
        setFeedback({
          kind: 'info',
          text: 'NESSUNA SERIE IN PARI DA CONTROLLARE AL MOMENTO.',
        });
      } else {
        setFeedback({
          kind: 'info',
          text: `CONTROLLATE ${res.summary.checkedCount} SERIE: NESSUN NUOVO EPISODIO.`,
        });
      }
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        text: err?.message || 'IMPOSSIBILE VERIFICARE I NUOVI EPISODI.',
      });
    } finally {
      setIsCheckingEpisodes(false);
    }
  };

  const handleCheckUpdatesNow = async () => {
    if (isCheckingUpdates) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsCheckingUpdates(true);
    setFeedback(null);
    try {
      const res = await runUpdateNotificationCheck({ force: true, notify: true });
      if (res.summary.error) {
        setFeedback({ kind: 'error', text: `ERRORE AGGIORNAMENTI: ${res.summary.error}` });
      } else if (res.summary.isUpdateAvailable && res.summary.version) {
        setFeedback({
          kind: 'success',
          text: `AGGIORNAMENTO DISPONIBILE: V${res.summary.version}!`,
        });
      } else {
        setFeedback({ kind: 'info', text: 'APP GIÀ AGGIORNATA ALL’ULTIMA VERSIONE.' });
      }
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        text: err?.message || 'IMPOSSIBILE VERIFICARE GLI AGGIORNAMENTI.',
      });
    } finally {
      setIsCheckingUpdates(false);
    }
  };

  const handleSendTest = async () => {
    if (isSendingTest) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsSendingTest(true);
    setFeedback(null);
    try {
      if (!permission.granted) {
        const res = await NotificationStore.requestPermission();
        if (!res.granted) {
          setFeedback({
            kind: 'error',
            text: 'CONCEDI IL PERMESSO NOTIFICHE PER INVIARE UN TEST.',
          });
          return;
        }
      }
      const id = await NotificationsService.sendTestNotification();
      if (id) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setFeedback({ kind: 'success', text: 'NOTIFICA DI TEST INVIATA.' });
      } else {
        setFeedback({ kind: 'error', text: 'IMPOSSIBILE INVIARE LA NOTIFICA DI TEST.' });
      }
    } finally {
      setIsSendingTest(false);
    }
  };

  const successColor = theme.colors.success || '#22C55E';
  const warningColor = theme.colors.warning || '#F59E0B';
  const errorColor = theme.colors.error || '#EF4444';

  const permissionColor = permission.granted
    ? successColor
    : permission.status === 'denied'
      ? errorColor
      : warningColor;

  const permissionLabel = permission.granted
    ? 'CONCESSO'
    : permission.status === 'denied'
      ? 'NEGATO'
      : permission.status === 'unavailable'
        ? 'NON DISPONIBILE'
        : 'NON RICHIESTO';

  const showBatteryTip =
    Platform.OS === 'android' &&
    batteryState.status.isSupported &&
    !batteryState.status.isUnrestricted &&
    settings.enabled;

  const episodesActive = settings.enabled && settings.episodesEnabled;
  const updatesActive = settings.enabled && settings.updatesEnabled;

  return (
    <View style={[styles.root, { paddingTop: insets.top, backgroundColor: theme.colors.background }]}>
      <SettingsHeader
        title="NOTIFICHE"
        subtitle="NUOVI EPISODI, AGGIORNAMENTI APP E CONTROLLI IN BACKGROUND"
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          isTablet && { maxWidth: 840, width: '100%', alignSelf: 'center' },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* FEEDBACK BANNER */}
        {feedback ? (
          <View
            style={[
              nStyles.metaBox,
              {
                backgroundColor:
                  feedback.kind === 'success'
                    ? `${successColor}18`
                    : feedback.kind === 'error'
                      ? `${errorColor}18`
                      : theme.colors.surface,
                borderColor:
                  feedback.kind === 'success'
                    ? successColor
                    : feedback.kind === 'error'
                      ? errorColor
                      : theme.colors.primary,
              },
            ]}
          >
            <Ionicons
              name={
                feedback.kind === 'success'
                  ? 'checkmark-circle-outline'
                  : feedback.kind === 'error'
                    ? 'alert-circle-outline'
                    : 'information-circle-outline'
              }
              size={16}
              color={
                feedback.kind === 'success'
                  ? successColor
                  : feedback.kind === 'error'
                    ? errorColor
                    : theme.colors.primary
              }
            />
            <Text
              style={[
                nStyles.metaText,
                {
                  color:
                    feedback.kind === 'success'
                      ? successColor
                      : feedback.kind === 'error'
                        ? errorColor
                        : theme.colors.text,
                },
              ]}
            >
              {feedback.text}
            </Text>
          </View>
        ) : null}

        {/* 1. GENERALE & PERMESSO */}
        <View
          style={[
            nStyles.card,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <View style={nStyles.cardHeaderRow}>
            <View style={nStyles.cardHeaderLeft}>
              <Ionicons name="notifications-outline" size={18} color={theme.colors.primary} />
              <Text style={[nStyles.cardTitle, { color: theme.colors.text }]}>
                STATO &amp; PERMESSO
              </Text>
            </View>
            <View
              style={[
                nStyles.statusPill,
                {
                  backgroundColor: `${permissionColor}18`,
                  borderColor: permissionColor,
                },
              ]}
            >
              <View style={[nStyles.statusDot, { backgroundColor: permissionColor }]} />
              <Text style={[nStyles.statusPillText, { color: permissionColor }]}>
                {permissionLabel}
              </Text>
            </View>
          </View>

          <NotificationToggleRow
            icon={settings.enabled ? 'notifications' : 'notifications-off-outline'}
            title="NOTIFICHE IN BACKGROUND"
            subtitle={
              settings.enabled
                ? 'ATTIVE: CONTROLLO PERIODICO AUTOMATICO'
                : 'DISATTIVATE: NESSUN AVVISO IN BACKGROUND'
            }
            value={settings.enabled}
            onToggle={handleToggleMaster}
          />

          {!permission.granted ? (
            <View style={nStyles.actionRow}>
              <Pressable
                style={[
                  nStyles.actionBtn,
                  nStyles.actionBtnFlex,
                  {
                    backgroundColor: theme.colors.primary,
                    borderColor: theme.colors.primary,
                  },
                ]}
                onPress={handleRequestPermission}
                accessibilityRole="button"
                accessibilityLabel="ABILITA PERMESSO NOTIFICHE"
              >
                <Ionicons name="shield-checkmark-outline" size={16} color={primaryContrast} />
                <Text style={[nStyles.actionBtnText, { color: primaryContrast }]}>
                  RICHIEDI PERMESSO
                </Text>
              </Pressable>

              <Pressable
                style={[
                  nStyles.actionBtn,
                  nStyles.actionBtnFlex,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: theme.colors.border,
                  },
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  NotificationsService.openNotificationSettingsAsync().catch(() => {});
                }}
                accessibilityRole="button"
                accessibilityLabel="APRI IMPOSTAZIONI NOTIFICHE DI SISTEMA"
              >
                <Ionicons name="settings-outline" size={16} color={theme.colors.text} />
                <Text style={[nStyles.actionBtnText, { color: theme.colors.text }]}>
                  IMPOSTAZIONI APP
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View
            style={[
              nStyles.metaBox,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Ionicons
              name={bgDiagnostics.isRegistered ? 'pulse-outline' : 'pause-circle-outline'}
              size={15}
              color={bgDiagnostics.isRegistered ? successColor : theme.colors.textMuted}
            />
            <Text style={[nStyles.metaText, { color: theme.colors.textSecondary }]}>
              {bgDiagnostics.isRegistered && bgDiagnostics.minimumIntervalMinutes
                ? `TASK BACKGROUND ATTIVO (MIN. ${formatIntervalLabel(bgDiagnostics.minimumIntervalMinutes)}). ANDROID GESTISCE L’ORARIO ESATTO PER RISPARMIARE BATTERIA.`
                : 'TASK BACKGROUND NON ATTIVO. ABILITA LE NOTIFICHE E CONCEDI IL PERMESSO.'}
            </Text>
          </View>
        </View>

        {/* 2. NUOVI EPISODI */}
        <View
          style={[
            nStyles.card,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <View style={nStyles.cardHeaderRow}>
            <View style={nStyles.cardHeaderLeft}>
              <Ionicons name="tv-outline" size={18} color={theme.colors.primary} />
              <Text style={[nStyles.cardTitle, { color: theme.colors.text }]}>
                NUOVI EPISODI
              </Text>
            </View>
            <Text style={[nStyles.statusPillText, { color: theme.colors.textMuted }]}>
              ULTIMO: {formatTimestamp(runtimeState.lastEpisodeCheckAt)}
            </Text>
          </View>

          <NotificationToggleRow
            icon="sparkles-outline"
            title="AVVISI EPISODI IN USCITA"
            subtitle="NOTIFICA QUANDO ESCE UN NUOVO EPISODIO DELLE SERIE CHE STAI GUARDANDO"
            value={settings.episodesEnabled}
            disabled={!settings.enabled}
            onToggle={handleToggleEpisodes}
          />

          <NotificationToggleRow
            icon="heart-outline"
            title="INCLUDI ANIME NEI PREFERITI"
            subtitle="MONITORA ANCHE LE SERIE IN CORSO NEI TUOI PREFERITI"
            value={settings.includeFavorites}
            disabled={!episodesActive}
            onToggle={handleToggleIncludeFavorites}
          />

          <Text style={[nStyles.sectionLabel, { color: theme.colors.textSecondary }]}>
            INTERVALLO DI CONTROLLO EPISODI
          </Text>
          <EpisodeIntervalSlider
            value={settings.episodeCheckIntervalMinutes}
            onChange={handleEpisodeIntervalChange}
            theme={theme}
            disabled={!episodesActive}
          />

          <Pressable
            style={[
              nStyles.actionBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                opacity: isCheckingEpisodes ? 0.7 : 1,
              },
            ]}
            onPress={handleCheckEpisodesNow}
            disabled={isCheckingEpisodes}
            accessibilityRole="button"
            accessibilityLabel="CONTROLLA NUOVI EPISODI ADESSO"
          >
            {isCheckingEpisodes ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : (
              <Ionicons name="refresh" size={16} color={theme.colors.primary} />
            )}
            <Text style={[nStyles.actionBtnText, { color: theme.colors.text }]}>
              {isCheckingEpisodes ? 'CONTROLLO IN CORSO...' : 'CONTROLLA EPISODI ORA'}
            </Text>
          </Pressable>
        </View>

        {/* 3. AGGIORNAMENTI APP */}
        <View
          style={[
            nStyles.card,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <View style={nStyles.cardHeaderRow}>
            <View style={nStyles.cardHeaderLeft}>
              <Ionicons name="arrow-up-circle-outline" size={18} color={theme.colors.primary} />
              <Text style={[nStyles.cardTitle, { color: theme.colors.text }]}>
                AGGIORNAMENTI APP
              </Text>
            </View>
            <Text style={[nStyles.statusPillText, { color: theme.colors.textMuted }]}>
              ULTIMO: {formatTimestamp(runtimeState.lastUpdateCheckAt)}
            </Text>
          </View>

          <NotificationToggleRow
            icon="cloud-download-outline"
            title="AVVISI NUOVE VERSIONI"
            subtitle="NOTIFICA QUANDO È DISPONIBILE UN AGGIORNAMENTO DI KUROTV"
            value={settings.updatesEnabled}
            disabled={!settings.enabled}
            onToggle={handleToggleUpdates}
          />

          <Text style={[nStyles.sectionLabel, { color: theme.colors.textSecondary }]}>
            INTERVALLO DI CONTROLLO AGGIORNAMENTI
          </Text>
          <UpdateIntervalSlider
            value={settings.updateCheckIntervalMinutes}
            onChange={handleUpdateIntervalChange}
            theme={theme}
            disabled={!updatesActive}
          />

          <Pressable
            style={[
              nStyles.actionBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                opacity: isCheckingUpdates ? 0.7 : 1,
              },
            ]}
            onPress={handleCheckUpdatesNow}
            disabled={isCheckingUpdates}
            accessibilityRole="button"
            accessibilityLabel="CONTROLLA AGGIORNAMENTI APP ADESSO"
          >
            {isCheckingUpdates ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : (
              <Ionicons name="cloud-done-outline" size={16} color={theme.colors.primary} />
            )}
            <Text style={[nStyles.actionBtnText, { color: theme.colors.text }]}>
              {isCheckingUpdates ? 'VERIFICA IN CORSO...' : 'CONTROLLA AGGIORNAMENTI ORA'}
            </Text>
          </Pressable>
        </View>

        {/* 4. TEST & MANUTENZIONE */}
        <View
          style={[
            nStyles.card,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <View style={nStyles.cardHeaderLeft}>
            <Ionicons name="construct-outline" size={18} color={theme.colors.primary} />
            <Text style={[nStyles.cardTitle, { color: theme.colors.text }]}>
              TEST &amp; MANUTENZIONE
            </Text>
          </View>

          <View style={nStyles.actionRow}>
            <Pressable
              style={[
                nStyles.actionBtn,
                nStyles.actionBtnFlex,
                {
                  backgroundColor: theme.colors.primary,
                  borderColor: theme.colors.primary,
                  opacity: isSendingTest ? 0.7 : 1,
                },
              ]}
              onPress={handleSendTest}
              disabled={isSendingTest}
              accessibilityRole="button"
              accessibilityLabel="INVIA NOTIFICA DI TEST"
            >
              {isSendingTest ? (
                <ActivityIndicator size="small" color={primaryContrast} />
              ) : (
                <Ionicons name="paper-plane-outline" size={15} color={primaryContrast} />
              )}
              <Text style={[nStyles.actionBtnText, { color: primaryContrast }]}>
                NOTIFICA DI TEST
              </Text>
            </Pressable>

            <Pressable
              style={[
                nStyles.actionBtn,
                nStyles.actionBtnFlex,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.border,
                },
              ]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setIsClearConfirmOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="AZZERA MEMORIA AVVISI INVIATI"
            >
              <Ionicons name="trash-outline" size={15} color={theme.colors.textMuted} />
              <Text style={[nStyles.actionBtnText, { color: theme.colors.textMuted }]}>
                AZZERA STORICO
              </Text>
            </Pressable>
          </View>

          {showBatteryTip ? (
            <Pressable
              style={[
                nStyles.metaBox,
                {
                  backgroundColor: `${warningColor}18`,
                  borderColor: warningColor,
                },
              ]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.push('/settings/about' as any);
              }}
              accessibilityRole="button"
              accessibilityLabel="APRI IMPOSTAZIONI RISPARMIO ENERGETICO"
            >
              <Ionicons name="battery-half-outline" size={16} color={warningColor} />
              <Text style={[nStyles.metaText, { color: warningColor }]}>
                RISPARMIO ENERGETICO ATTIVO: IMPOSTA &apos;NESSUNA RESTRIZIONE&apos; IN APPLICAZIONE PER NOTIFICHE PUNTUALI.
              </Text>
              <Ionicons name="chevron-forward" size={14} color={warningColor} />
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <ConfirmModal
        visible={isClearConfirmOpen}
        title="AZZERA STORICO NOTIFICHE"
        message="VUOI AZZERARE LA MEMORIA DEGLI EPISODI E DEGLI AGGIORNAMENTI GIÀ NOTIFICATI? AL PROSSIMO CONTROLLO POTRESTI RICEVERE NUOVAMENTE AVVISI."
        icon="trash-outline"
        confirmText="AZZERA"
        cancelText="ANNULLA"
        onConfirm={() => {
          NotificationStore.clearHistory();
          setIsClearConfirmOpen(false);
          setFeedback({ kind: 'info', text: 'STORICO NOTIFICHE AZZERATO.' });
        }}
        onCancel={() => setIsClearConfirmOpen(false)}
      />
    </View>
  );
}
