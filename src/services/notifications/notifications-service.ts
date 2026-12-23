import { Platform, Linking } from 'react-native';
import {
  AndroidImportance,
  AndroidNotificationPriority,
  addNotificationResponseReceivedListener,
  getLastNotificationResponseAsync,
  getPermissionsAsync as getExpoPermissionsAsync,
  requestPermissionsAsync as requestExpoPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import {
  NOTIFICATION_CHANNELS,
  type NotificationPayloadData,
  type NotificationPermissionInfo,
} from './types';

export interface EpisodeNotificationInput {
  animeId: string;
  title: string;
  episodeNumber: number;
  episodeId?: string;
}

export interface UpdateNotificationInput {
  version: string;
  versionCode: number;
  releaseNotes?: string;
}

export interface NotificationsNativeAdapter {
  getPermissionsAsync: () => Promise<NotificationPermissionInfo>;
  requestPermissionsAsync: () => Promise<NotificationPermissionInfo>;
  scheduleImmediate: (input: {
    title: string;
    body: string;
    channelId: string;
    data: NotificationPayloadData;
  }) => Promise<string | null>;
  ensureChannelsAsync: () => Promise<void>;
  setForegroundHandler: () => void;
}

let testAdapter: NotificationsNativeAdapter | null = null;
let channelsInitialized = false;
let foregroundHandlerConfigured = false;

function mapPermissionStatus(
  res: { status?: string; granted?: boolean; canAskAgain?: boolean } | null | undefined
): NotificationPermissionInfo {
  if (!res) {
    return { status: 'unavailable', canAskAgain: false, granted: false };
  }
  const granted = Boolean(res.granted || res.status === 'granted');
  if (granted) {
    return { status: 'granted', canAskAgain: Boolean(res.canAskAgain ?? true), granted: true };
  }
  if (res.status === 'denied') {
    return { status: 'denied', canAskAgain: Boolean(res.canAskAgain ?? false), granted: false };
  }
  return { status: 'undetermined', canAskAgain: Boolean(res.canAskAgain ?? true), granted: false };
}

export function resolveNotificationTapRoute(
  rawData: unknown
): { pathname: '/anime/[id]'; params: { id: string } } | { pathname: '/settings/about'; params: { scrollTo: string } } | null {
  if (!rawData || typeof rawData !== 'object') return null;
  const data = rawData as Partial<NotificationPayloadData>;

  if (data.type === 'episode' && typeof data.animeId === 'string' && data.animeId.trim()) {
    return {
      pathname: '/anime/[id]',
      params: { id: data.animeId.trim() },
    };
  }

  if (data.type === 'update') {
    return {
      pathname: '/settings/about',
      params: { scrollTo: 'update' },
    };
  }

  return null;
}

class NotificationsServiceImpl {
  setAdapterForTest(adapter: NotificationsNativeAdapter | null): void {
    testAdapter = adapter;
    if (adapter) {
      channelsInitialized = false;
      foregroundHandlerConfigured = false;
    }
  }

  configureForegroundHandler(): void {
    if (foregroundHandlerConfigured) return;
    if (testAdapter) {
      testAdapter.setForegroundHandler();
      foregroundHandlerConfigured = true;
      return;
    }
    try {
      if (typeof setNotificationHandler === 'function') {
        setNotificationHandler({
          handleNotification: async () => ({
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: false,
            priority: AndroidNotificationPriority.HIGH,
          }),
        });
        foregroundHandlerConfigured = true;
      }
    } catch {
      // Safe fallback when native module is unavailable
    }
  }

  async ensureChannelsAsync(): Promise<void> {
    if (channelsInitialized) return;
    if (testAdapter) {
      await testAdapter.ensureChannelsAsync();
      channelsInitialized = true;
      return;
    }
    if (Platform.OS !== 'android') {
      channelsInitialized = true;
      return;
    }
    try {
      if (typeof setNotificationChannelAsync === 'function') {
        await setNotificationChannelAsync(NOTIFICATION_CHANNELS.EPISODES, {
          name: 'Nuovi Episodi',
          description: 'Avvisi quando esce un nuovo episodio degli anime che stai guardando',
          importance: AndroidImportance.HIGH,
          vibrationPattern: [0, 200, 120, 200],
          enableVibrate: true,
          showBadge: true,
        });

        await setNotificationChannelAsync(NOTIFICATION_CHANNELS.UPDATES, {
          name: 'Aggiornamenti App',
          description: 'Avvisi quando è disponibile una nuova versione di KuroTV',
          importance: AndroidImportance.DEFAULT,
          enableVibrate: false,
          showBadge: true,
        });

        channelsInitialized = true;
      }
    } catch {
      // Safe fallback
    }
  }

  async getPermissionsAsync(): Promise<NotificationPermissionInfo> {
    if (testAdapter) {
      return testAdapter.getPermissionsAsync();
    }
    if (Platform.OS === 'web') {
      return { status: 'unavailable', canAskAgain: false, granted: false };
    }
    try {
      if (typeof getExpoPermissionsAsync === 'function') {
        const res = await getExpoPermissionsAsync();
        return mapPermissionStatus(res);
      }
    } catch {
      // Safe fallback
    }
    return { status: 'unavailable', canAskAgain: false, granted: false };
  }

  async requestPermissionsAsync(): Promise<NotificationPermissionInfo> {
    if (testAdapter) {
      return testAdapter.requestPermissionsAsync();
    }
    if (Platform.OS === 'web') {
      return { status: 'unavailable', canAskAgain: false, granted: false };
    }
    try {
      await this.ensureChannelsAsync();
      if (typeof requestExpoPermissionsAsync === 'function') {
        const res = await requestExpoPermissionsAsync();
        return mapPermissionStatus(res);
      }
    } catch {
      // Safe fallback
    }
    return { status: 'unavailable', canAskAgain: false, granted: false };
  }

  async openNotificationSettingsAsync(): Promise<void> {
    try {
      await Linking.openSettings();
    } catch {
      // Safe fallback
    }
  }

  async sendNotification(input: {
    title: string;
    body: string;
    channelId: string;
    data: NotificationPayloadData;
  }): Promise<string | null> {
    const permission = await this.getPermissionsAsync();
    if (!permission.granted) {
      return null;
    }

    await this.ensureChannelsAsync();

    if (testAdapter) {
      return testAdapter.scheduleImmediate(input);
    }

    try {
      if (typeof scheduleNotificationAsync === 'function') {
        return await scheduleNotificationAsync({
          content: {
            title: input.title,
            body: input.body,
            data: input.data as unknown as Record<string, unknown>,
            sound: true,
          },
          trigger: Platform.OS === 'android' ? { channelId: input.channelId } : null,
        });
      }
    } catch {
      // Safe fallback
    }
    return null;
  }

  async sendEpisodeNotification(item: EpisodeNotificationInput): Promise<string | null> {
    return this.sendNotification({
      title: 'Nuovo episodio disponibile',
      body: `${item.title} — Episodio ${item.episodeNumber}`,
      channelId: NOTIFICATION_CHANNELS.EPISODES,
      data: {
        type: 'episode',
        animeId: item.animeId,
        episodeNumber: item.episodeNumber,
        episodeId: item.episodeId,
        title: item.title,
      },
    });
  }

  async sendNewEpisodesBatch(items: EpisodeNotificationInput[]): Promise<number> {
    if (items.length === 0) return 0;

    if (items.length <= 3) {
      let sent = 0;
      for (const item of items) {
        const id = await this.sendEpisodeNotification(item);
        if (id) sent += 1;
      }
      return sent;
    }

    // Batch summary if >= 4 new episodes dropped together to avoid spamming the tray
    const preview = items
      .slice(0, 3)
      .map((i) => `${i.title} (Ep. ${i.episodeNumber})`)
      .join(', ');
    const remaining = items.length - 3;
    const body = `${preview} e altri ${remaining}`;

    const id = await this.sendNotification({
      title: `${items.length} nuovi episodi disponibili`,
      body,
      channelId: NOTIFICATION_CHANNELS.EPISODES,
      data: {
        type: 'episode',
        animeId: items[0].animeId,
        episodeNumber: items[0].episodeNumber,
        episodeId: items[0].episodeId,
        title: items[0].title,
      },
    });
    return id ? items.length : 0;
  }

  async sendUpdateNotification(input: UpdateNotificationInput): Promise<string | null> {
    const cleanNotes = (input.releaseNotes || '').trim().split('\n')[0] || '';
    const body = cleanNotes
      ? `Versione v${input.version} (build ${input.versionCode}) — ${cleanNotes.slice(0, 90)}`
      : `È disponibile la versione v${input.version} (build ${input.versionCode}). Tocca per aggiornare.`;

    return this.sendNotification({
      title: 'Aggiornamento KuroTV disponibile',
      body,
      channelId: NOTIFICATION_CHANNELS.UPDATES,
      data: {
        type: 'update',
        version: input.version,
        versionCode: input.versionCode,
      },
    });
  }

  async sendTestNotification(): Promise<string | null> {
    return this.sendNotification({
      title: 'Notifiche KuroTV attive',
      body: 'Le notifiche per nuovi episodi e aggiornamenti funzionano correttamente.',
      channelId: NOTIFICATION_CHANNELS.EPISODES,
      data: { type: 'test' },
    });
  }

  subscribeToNotificationResponses(
    onNavigate: (route: NonNullable<ReturnType<typeof resolveNotificationTapRoute>>) => void
  ): () => void {
    if (testAdapter) {
      return () => {};
    }
    try {
      if (typeof addNotificationResponseReceivedListener !== 'function') {
        return () => {};
      }
      const sub = addNotificationResponseReceivedListener((response) => {
        const data = response?.notification?.request?.content?.data;
        const route = resolveNotificationTapRoute(data);
        if (route) {
          onNavigate(route);
        }
      });
      return () => {
        try {
          sub.remove();
        } catch {
          // Safe cleanup
        }
      };
    } catch {
      return () => {};
    }
  }

  async getInitialNotificationRoute(): Promise<
    ReturnType<typeof resolveNotificationTapRoute>
  > {
    if (testAdapter) return null;
    try {
      if (typeof getLastNotificationResponseAsync !== 'function') {
        return null;
      }
      const last = await getLastNotificationResponseAsync();
      if (!last) return null;
      const data = last?.notification?.request?.content?.data;
      return resolveNotificationTapRoute(data);
    } catch {
      return null;
    }
  }
}

export const NotificationsService = new NotificationsServiceImpl();
