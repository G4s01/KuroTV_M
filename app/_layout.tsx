import React from 'react';
import { Platform, AppState, Dimensions, View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as NavigationBar from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SystemUI from 'expo-system-ui';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider, useTheme } from '@/theme';
import { AppStorage, type NavBarMode } from '@/services/storage';
import { UpdaterService, UpdateStore } from '@/services/updater';
import {
  SyncManager,
  isAnimeWorldDeepLink,
  parseKuroSyncDeepLink,
  isKuroSyncActionDeepLink,
  isMalAuthCallbackDeepLink,
} from '@/services/sync';
import { MalAuthService, MalSyncService } from '@/services/mal';
import {
  NotificationsService,
  NotificationStore,
  syncBackgroundTaskRegistrationAsync,
} from '@/services/notifications';
import * as Linking from 'expo-linking';
import { UpdateModal, ConfirmModal, BatteryOptimizationModal } from '@/components';
import { SyncConnectModal } from '@/components/settings';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 5 * 60 * 1000,
    },
  },
});

function RootNavigation() {
  const { theme, mode } = useTheme();
  const isLight = mode === 'light';
  const pathname = usePathname();
  const router = useRouter();
  const isPlayerRouteRef = React.useRef(false);
  isPlayerRouteRef.current = Boolean(pathname?.startsWith('/player'));

  React.useEffect(() => {
    if (theme.colors.background) {
      SystemUI.setBackgroundColorAsync(theme.colors.background).catch(() => {});
    }
  }, [theme.colors.background]);

  const [navBarMode, setNavBarMode] = React.useState<NavBarMode>(() => AppStorage.getNavBarMode());

  React.useEffect(() => {
    let wasTablet = Math.min(Dimensions.get('window').width, Dimensions.get('window').height) >= 600;
    if (wasTablet) {
      ScreenOrientation.unlockAsync().catch(() => {});
    } else {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }

    const dimSub = Dimensions.addEventListener(
      'change',
      ({ window }: { window: { width: number; height: number } }) => {
        const isTablet = Math.min(window.width, window.height) >= 600;
        if (isTablet !== wasTablet) {
          wasTablet = isTablet;
          if (isTablet) {
            ScreenOrientation.unlockAsync().catch(() => {});
          } else {
            ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
          }
        }
      }
    );
    return () => {
      dimSub.remove();
    };
  }, []);

  React.useEffect(() => {
    if (Platform.OS !== 'android') return;

    const applyNavBarVisibility = (targetMode: NavBarMode) => {
      if (isPlayerRouteRef.current) return;
      NavigationBar.setVisibilityAsync(targetMode === 'auto-hide' ? 'hidden' : 'visible').catch(
        () => {}
      );
    };

    applyNavBarVisibility(navBarMode);

    const unsubSettings = AppStorage.addSettingsListener(() => {
      const latest = AppStorage.getNavBarMode();
      setNavBarMode(latest);
      applyNavBarVisibility(latest);
    });

    return () => {
      unsubSettings();
    };
  }, [navBarMode]);

  React.useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subAppState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (!isPlayerRouteRef.current) {
          const latest = AppStorage.getNavBarMode();
          NavigationBar.setVisibilityAsync(latest === 'auto-hide' ? 'hidden' : 'visible').catch(
            () => {}
          );
        }
        if (SyncManager.isConnected() && !SyncManager.isBackgroundSyncSuppressed()) {
          SyncManager.pullDelta().catch(() => {});
          SyncManager.startPeriodicSync(60000);
        }
        if (MalAuthService.isConnected() && MalSyncService.getPendingUpdatesCount() > 0) {
          MalSyncService.flushPendingUpdates().catch(() => {});
        }
        NotificationStore.refreshPermission()
          .then(() => syncBackgroundTaskRegistrationAsync())
          .catch(() => {});
      } else if (state === 'background' || state === 'inactive') {
        if (SyncManager.isConnected()) {
          SyncManager.stopPeriodicSync();
          SyncManager.pushPending(true).catch(() => {});
        }
      }
    });

    return () => {
      subAppState.remove();
      SyncManager.stopPeriodicSync();
    };
  }, []);

  const [syncAlert, setSyncAlert] = React.useState<{
    visible: boolean;
    title: string;
    message: string;
  } | null>(null);

  const [startupSyncFeedback, setStartupSyncFeedback] = React.useState<string | null>(null);
  const [connectionFailurePrompt, setConnectionFailurePrompt] = React.useState<{
    visible: boolean;
    title: string;
    message: string;
  } | null>(null);
  const [proxyBlockPrompt, setProxyBlockPrompt] = React.useState<{
    visible: boolean;
    title: string;
    message: string;
  } | null>(null);
  const hasShownProxyBlockPromptRef = React.useRef(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = React.useState(false);
  const [deepLinkPrompt, setDeepLinkPrompt] = React.useState<{
    type: 'pair' | 'connect';
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  // Initial KuroSync delta pull on app startup with automated retry feedback & safe error handling
  React.useEffect(() => {
    let isMounted = true;
    const syncTimer = setTimeout(async () => {
      if (!isMounted || !SyncManager.isConnected() || SyncManager.isBackgroundSyncSuppressed()) {
        return;
      }

      const res = await SyncManager.performFullSyncWithRetries(2, (attempt, max) => {
        if (!isMounted) return;
        setStartupSyncFeedback(`Connessione a KuroSync... (tentativo ${attempt} di ${max})`);
      });

      if (!isMounted) return;
      setStartupSyncFeedback(null);

      if (res.ok) {
        SyncManager.startPeriodicSync(60000);
      } else if (res.wasLoggedOut) {
        setConnectionFailurePrompt({
          visible: true,
          title: 'SESSIONE KUROSYNC SCADUTA',
          message:
            'La sessione o il token di KuroSync è scaduto o non è più valido. Vuoi accedere nuovamente?',
        });
      } else if (res.isProxyBlocked && !hasShownProxyBlockPromptRef.current) {
        hasShownProxyBlockPromptRef.current = true;
        setProxyBlockPrompt({
          visible: true,
          title: 'ERRORE KUROSYNC',
          message:
            'Impossibile comunicare con il server. Credenziali e dati locali restano al sicuro.\n\nPuoi ignorare per ora o mettere in pausa la sincronizzazione.',
        });
      }
    }, 1500);

    return () => {
      isMounted = false;
      clearTimeout(syncTimer);
    };
  }, []);

  const lastDeepLinkRef = React.useRef<{ url: string; timestamp: number }>({
    url: '',
    timestamp: 0,
  });

  // KuroSync deep-link handling (e.g. kurosync://connect?url=...&token=...&profile=..., kurosync://pair?code=..., kurotv://sync?...)
  React.useEffect(() => {
    let isMounted = true;
    const processDeepLink = async (url: string) => {
      if (!url || !isMounted) return;
      const trimmedUrl = url.trim();
      if (!trimmedUrl) return;

      const now = Date.now();
      if (
        lastDeepLinkRef.current.url === trimmedUrl &&
        now - lastDeepLinkRef.current.timestamp < 800
      ) {
        return;
      }
      lastDeepLinkRef.current = { url: trimmedUrl, timestamp: now };

      if (isMalAuthCallbackDeepLink(trimmedUrl)) {
        const wasLoginInFlight = MalAuthService.isLoginInFlight();
        try {
          const malRes = await MalAuthService.handleCallbackUrl(trimmedUrl);
          if (
            !wasLoginInFlight &&
            !malRes.ok &&
            !malRes.alreadyHandled &&
            !malRes.cancelled &&
            malRes.error &&
            isMounted
          ) {
            setSyncAlert({
              visible: true,
              title: 'LOGIN MYANIMELIST FALLITO',
              message: malRes.error,
            });
          }
        } catch {
          // Safe fallback
        }
        return;
      }

      if (isAnimeWorldDeepLink(trimmedUrl)) {
        return;
      }

      const parsed = parseKuroSyncDeepLink(trimmedUrl);
      if (parsed?.token) {
        const targetServer = (parsed.url || SyncManager.getServerUrl() || '').trim();
        if (!targetServer) {
          setSyncAlert({
            visible: true,
            title: 'LINK NON VALIDO',
            message: 'Il link o codice QR KuroSync non specifica l\'URL del server di destinazione.',
          });
          return;
        }
        setDeepLinkPrompt({
          type: 'connect',
          title: 'COLLEGA KUROSYNC',
          message: `Vuoi collegare l'applicazione al server KuroSync "${targetServer}"?`,
          onConfirm: async () => {
            setDeepLinkPrompt(null);
            try {
              const res = await SyncManager.connectFromDeepLink(trimmedUrl);
              if (!res.ok) {
                const isExpired =
                  res.isExpiredQr ||
                  res.message?.includes('410') ||
                  res.message?.toLowerCase().includes('scaduto');
                const isCredentialsSaved =
                  !isExpired && res.errorKind !== 'auth' && SyncManager.isConnected();
                setSyncAlert({
                  visible: true,
                  title: isExpired
                    ? 'CODICE QR SCADUTO'
                    : isCredentialsSaved
                      ? 'ERRORE SYNC INIZIALE'
                      : 'CONNESSIONE FALLITA',
                  message: isExpired
                    ? 'Il codice QR è scaduto o è già stato utilizzato. Generane uno nuovo dalla console Web.'
                    : res.message || 'Connessione fallita',
                });
              } else {
                setSyncAlert({
                  visible: true,
                  title: 'KUROSYNC COLLEGATO',
                  message: 'Dispositivo collegato con successo.',
                });
              }
            } catch (err: any) {
              const isExpired =
                err?.status === 410 ||
                String(err?.message).includes('410') ||
                String(err?.message).toLowerCase().includes('scaduto');
              setSyncAlert({
                visible: true,
                title: isExpired ? 'CODICE QR SCADUTO' : 'ERRORE DI RETE',
                message: isExpired
                  ? 'Il codice QR è scaduto o è già stato utilizzato. Generane uno nuovo dalla console Web.'
                  : err?.message || 'Errore di connessione',
              });
            }
          },
        });
      } else if (parsed?.code) {
        if (!SyncManager.isConnected()) {
          setSyncAlert({
            visible: true,
            title: 'NON CONNESSO',
            message: 'Devi prima collegare il tuo account KuroSync prima di poter autorizzare un Android TV.',
          });
          return;
        }
        const tvCode = parsed.code.toUpperCase();
        setDeepLinkPrompt({
          type: 'pair',
          title: 'AUTORIZZA ANDROID TV',
          message: `Vuoi associare e autorizzare l'Android TV con codice "${tvCode}" a questo account KuroSync?`,
          onConfirm: async () => {
            setDeepLinkPrompt(null);
            try {
              const res = await SyncManager.approveTvPairing(parsed.code!);
              setSyncAlert({
                visible: true,
                title: res.ok ? 'TV COLLEGATA' : 'ASSOCIAZIONE FALLITA',
                message: res.ok
                  ? `L'Android TV (${tvCode}) è stata autorizzata con successo.`
                  : res.message || 'Codice non valido o scaduto.',
              });
            } catch (err: any) {
              setSyncAlert({
                visible: true,
                title: 'ASSOCIAZIONE FALLITA',
                message: err?.message || 'Impossibile autorizzare la TV.',
              });
            }
          },
        });
      } else if (isKuroSyncActionDeepLink(trimmedUrl)) {
        setSyncAlert({
          visible: true,
          title: 'LINK NON VALIDO',
          message: 'Il link o codice QR KuroSync non contiene token o parametri di associazione validi.',
        });
      }
    };

    const handleUrl = (event: { url: string }) => {
      if (event?.url) {
        processDeepLink(event.url);
      }
    };

    Linking.getInitialURL()
      .then((initialUrl) => {
        if (initialUrl) {
          processDeepLink(initialUrl);
        }
      })
      .catch(() => {});

    const subLinking = Linking.addEventListener('url', handleUrl);
    return () => {
      isMounted = false;
      subLinking.remove();
    };
  }, []);

  // Notification channels, foreground handler, background task registration, and tap navigation
  React.useEffect(() => {
    let isMounted = true;
    let initialRouteTimer: ReturnType<typeof setTimeout> | null = null;
    NotificationsService.configureForegroundHandler();
    NotificationsService.ensureChannelsAsync().catch(() => {});
    NotificationStore.refreshPermission()
      .then(() => syncBackgroundTaskRegistrationAsync())
      .catch(() => {});

    const navigateFromNotification = (route: {
      pathname: '/anime/[id]' | '/settings/about';
      params: Record<string, string>;
    }) => {
      if (!isMounted) return;
      router.push(route as any);
    };

    NotificationsService.getInitialNotificationRoute()
      .then((route) => {
        if (route && isMounted) {
          initialRouteTimer = setTimeout(() => {
            initialRouteTimer = null;
            navigateFromNotification(route);
          }, 300);
        }
      })
      .catch(() => {});

    const unsubscribeResponses =
      NotificationsService.subscribeToNotificationResponses(navigateFromNotification);

    return () => {
      isMounted = false;
      if (initialRouteTimer) {
        clearTimeout(initialRouteTimer);
        initialRouteTimer = null;
      }
      unsubscribeResponses();
    };
  }, [router]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar style={isLight ? 'dark' : 'light'} />
      {Platform.OS === 'android' && (
        <NavigationBar.NavigationBar
          hidden={navBarMode === 'auto-hide'}
          style={isLight ? 'dark' : 'light'}
        />
      )}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
          animation: 'default',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="settings"
          options={{
            headerShown: false,
            animation: 'slide_from_right',
          }}
        />
        <Stack.Screen
          name="downloads/index"
          options={{
            headerShown: false,
            animation: 'slide_from_right',
          }}
        />
        <Stack.Screen
          name="mal/index"
          options={{
            headerShown: false,
            animation: 'slide_from_right',
          }}
        />
        <Stack.Screen
          name="anime/[id]"
          options={{
            headerShown: false,
            animation: 'slide_from_right',
          }}
        />
        <Stack.Screen
          name="player/[id]"
          options={{
            headerShown: false,
            animation: 'fade',
          }}
        />
        <Stack.Screen
          name="+not-found"
          options={{
            headerShown: false,
            animation: 'fade',
          }}
        />
      </Stack>
      <UpdateModal
        hasBlockingModal={Boolean(
          connectionFailurePrompt?.visible ||
          proxyBlockPrompt?.visible ||
          isConnectModalOpen ||
          deepLinkPrompt ||
          syncAlert?.visible
        )}
      />
      <BatteryOptimizationModal
        hasBlockingModal={Boolean(
          connectionFailurePrompt?.visible ||
          proxyBlockPrompt?.visible ||
          isConnectModalOpen ||
          deepLinkPrompt ||
          syncAlert?.visible
        )}
      />
      {startupSyncFeedback && (
        <View
          style={[
            styles.startupSyncBanner,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.primary,
            },
          ]}
        >
          <ActivityIndicator size="small" color={theme.colors.primary} />
          <Text style={[styles.startupSyncText, { color: theme.colors.text }]} numberOfLines={1}>
            {startupSyncFeedback}
          </Text>
        </View>
      )}
      {connectionFailurePrompt?.visible && (
        <ConfirmModal
          visible={connectionFailurePrompt.visible}
          title={connectionFailurePrompt.title}
          message={connectionFailurePrompt.message}
          icon="cloud-offline-outline"
          iconColor={theme.colors.warning || '#F59E0B'}
          confirmText="ACCEDI (QR / MANUALE)"
          cancelText="ANNULLA"
          confirmColor={theme.colors.primary}
          onConfirm={() => {
            setConnectionFailurePrompt(null);
            setIsConnectModalOpen(true);
          }}
          onCancel={() => setConnectionFailurePrompt(null)}
        />
      )}
      {proxyBlockPrompt?.visible && (
        <ConfirmModal
          visible={proxyBlockPrompt.visible}
          title={proxyBlockPrompt.title}
          message={proxyBlockPrompt.message}
          icon="shield-outline"
          iconColor={theme.colors.warning || '#F59E0B'}
          confirmText="PAUSA SYNC"
          cancelText="IGNORA"
          confirmColor={theme.colors.warning || '#F59E0B'}
          onConfirm={() => {
            setProxyBlockPrompt(null);
            SyncManager.setPaused(true);
          }}
          onCancel={() => {
            setProxyBlockPrompt(null);
            SyncManager.dismissError();
          }}
        />
      )}
      <SyncConnectModal
        visible={isConnectModalOpen}
        initialTab="choose"
        theme={theme}
        onClose={() => setIsConnectModalOpen(false)}
        onSuccess={() => setIsConnectModalOpen(false)}
      />
      {deepLinkPrompt && (
        <ConfirmModal
          visible={!!deepLinkPrompt}
          title={deepLinkPrompt.title}
          message={deepLinkPrompt.message}
          icon={deepLinkPrompt.type === 'pair' ? 'tv-outline' : 'sync-outline'}
          iconColor={theme.colors.primary}
          confirmText={deepLinkPrompt.type === 'pair' ? 'AUTORIZZA' : 'COLLEGA'}
          cancelText="ANNULLA"
          confirmColor={theme.colors.primary}
          onConfirm={deepLinkPrompt.onConfirm}
          onCancel={() => setDeepLinkPrompt(null)}
        />
      )}
      {syncAlert?.visible && (
        <ConfirmModal
          visible={syncAlert.visible}
          title={syncAlert.title}
          message={syncAlert.message}
          icon="alert-circle-outline"
          iconColor={theme.colors.error || '#EF4444'}
          confirmText="HO CAPITO"
          confirmColor={theme.colors.primary}
          singleAction={true}
          onConfirm={() => setSyncAlert(null)}
          onCancel={() => setSyncAlert(null)}
        />
      )}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  startupSyncBanner: {
    position: 'absolute',
    top: Platform.OS === 'android' ? 44 : 54,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1.5,
    zIndex: 9999,
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
  },
  startupSyncText: {
    fontFamily: 'monospace',
    fontWeight: '700',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});

export default function RootLayout() {
  React.useEffect(() => {
    // Non-blocking background storage maintenance on startup
    const timer = setTimeout(() => {
      try {
        AppStorage.pruneOldProgress();
        AppStorage.cleanupExpiredHistory();
      } catch {
        // Safe fallback
      }
    }, 2000);

    // Automatic update check on app launch
    const updateTimer = setTimeout(() => {
      UpdaterService.checkForUpdates()
        .then((result) => {
          if (result.isUpdateAvailable && result.manifest) {
            UpdateStore.setPendingUpdate(result);
          }
        })
        .catch(() => {})
        .finally(() => {
          UpdateStore.setStartupCheckFinished(true);
        });
    }, 1200);

    return () => {
      clearTimeout(timer);
      clearTimeout(updateTimer);
    };
  }, []);

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <RootNavigation />
        </SafeAreaProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
