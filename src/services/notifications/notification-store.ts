import React from 'react';
import {
  clearNotificationRuntimeHistory,
  readNotificationSettings,
  readNotificationState,
  subscribeNotificationState,
  writeNotificationSettings,
} from './background-check';
import { NotificationsService } from './notifications-service';
import { syncBackgroundTaskRegistrationAsync } from './background-task';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  normalizeNotificationSettings,
  type NotificationPermissionInfo,
  type NotificationRuntimeState,
  type NotificationSettings,
} from './types';

type Listener = () => void;

const settingsListeners = new Set<Listener>();
const permissionListeners = new Set<Listener>();

let cachedPermission: NotificationPermissionInfo = {
  status: 'undetermined',
  canAskAgain: true,
  granted: false,
};

function notifySettings(): void {
  for (const l of settingsListeners) {
    try {
      l();
    } catch {
      // Safe listener catch
    }
  }
}

function notifyPermission(): void {
  for (const l of permissionListeners) {
    try {
      l();
    } catch {
      // Safe listener catch
    }
  }
}

export const NotificationStore = {
  getSettings: (): NotificationSettings => readNotificationSettings(),

  getState: (): NotificationRuntimeState => readNotificationState(),

  getPermission: (): NotificationPermissionInfo => cachedPermission,

  updateSettings: (partial: Partial<NotificationSettings>): NotificationSettings => {
    const next = writeNotificationSettings(partial, false);
    notifySettings();
    syncBackgroundTaskRegistrationAsync(next).catch(() => {});
    return next;
  },

  applyRemoteSettings: (raw: unknown): NotificationSettings => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return readNotificationSettings();
    }
    const normalized = normalizeNotificationSettings({
      ...DEFAULT_NOTIFICATION_SETTINGS,
      ...readNotificationSettings(),
      ...(raw as Partial<NotificationSettings>),
    });
    const next = writeNotificationSettings(normalized, true);
    notifySettings();
    syncBackgroundTaskRegistrationAsync(next).catch(() => {});
    return next;
  },

  refreshPermission: async (): Promise<NotificationPermissionInfo> => {
    const perm = await NotificationsService.getPermissionsAsync();
    cachedPermission = perm;
    notifyPermission();
    return perm;
  },

  requestPermission: async (): Promise<NotificationPermissionInfo> => {
    const perm = await NotificationsService.requestPermissionsAsync();
    cachedPermission = perm;
    notifyPermission();
    if (perm.granted) {
      await syncBackgroundTaskRegistrationAsync(readNotificationSettings());
    }
    return perm;
  },

  clearHistory: (): void => {
    clearNotificationRuntimeHistory();
  },

  subscribeSettings: (listener: Listener): (() => void) => {
    settingsListeners.add(listener);
    return () => {
      settingsListeners.delete(listener);
    };
  },

  subscribePermission: (listener: Listener): (() => void) => {
    permissionListeners.add(listener);
    return () => {
      permissionListeners.delete(listener);
    };
  },

  subscribeState: (listener: Listener): (() => void) => {
    return subscribeNotificationState(listener);
  },
};

export function useNotificationSettings(): NotificationSettings {
  const [settings, setSettings] = React.useState<NotificationSettings>(() =>
    NotificationStore.getSettings()
  );

  React.useEffect(() => {
    return NotificationStore.subscribeSettings(() => {
      setSettings(NotificationStore.getSettings());
    });
  }, []);

  return settings;
}

export function useNotificationState(): NotificationRuntimeState {
  const [state, setState] = React.useState<NotificationRuntimeState>(() =>
    NotificationStore.getState()
  );

  React.useEffect(() => {
    return NotificationStore.subscribeState(() => {
      setState(NotificationStore.getState());
    });
  }, []);

  return state;
}

export function useNotificationPermission(): NotificationPermissionInfo {
  const [permission, setPermission] = React.useState<NotificationPermissionInfo>(() =>
    NotificationStore.getPermission()
  );

  React.useEffect(() => {
    NotificationStore.refreshPermission().catch(() => {});
    return NotificationStore.subscribePermission(() => {
      setPermission(NotificationStore.getPermission());
    });
  }, []);

  return permission;
}
