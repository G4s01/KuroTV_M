import { Platform } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import {
  NOTIFICATION_BACKGROUND_TASK_NAME,
  computeBackgroundMinimumIntervalMinutes,
  type NotificationSettings,
} from './types';
import { readNotificationSettings, runPeriodicNotificationCheck } from './background-check';
import { NotificationsService } from './notifications-service';

// Define the background task in global scope so Android WorkManager can execute it headlessly.
function definePeriodicTaskSafely(): void {
  if (Platform.OS === 'web') return;
  try {
    if (
      typeof TaskManager.defineTask === 'function' &&
      (typeof TaskManager.isTaskDefined !== 'function' ||
        !TaskManager.isTaskDefined(NOTIFICATION_BACKGROUND_TASK_NAME))
    ) {
      TaskManager.defineTask(NOTIFICATION_BACKGROUND_TASK_NAME, async () => {
        try {
          const settings = readNotificationSettings();
          if (!settings.enabled || (!settings.episodesEnabled && !settings.updatesEnabled)) {
            return BackgroundTask.BackgroundTaskResult.Success;
          }

          await runPeriodicNotificationCheck({ force: false });
          return BackgroundTask.BackgroundTaskResult.Success;
        } catch {
          return BackgroundTask.BackgroundTaskResult.Failed;
        }
      });
    }
  } catch {
    // Safe fallback when native TaskManager module is unavailable (e.g. unit tests)
  }
}

definePeriodicTaskSafely();

export interface BackgroundTaskDiagnostics {
  available: boolean;
  isRegistered: boolean;
  minimumIntervalMinutes: number | null;
}

let lastRegisteredIntervalMinutes: number | null = null;

/**
 * Registers, updates, or unregisters the Android WorkManager background task
 * so its `minimumInterval` always matches the active notification settings.
 */
export async function syncBackgroundTaskRegistrationAsync(
  settings: NotificationSettings = readNotificationSettings()
): Promise<BackgroundTaskDiagnostics> {
  if (Platform.OS === 'web') {
    return { available: false, isRegistered: false, minimumIntervalMinutes: null };
  }

  const desiredInterval = computeBackgroundMinimumIntervalMinutes(settings);

  try {
    if (
      typeof BackgroundTask.getStatusAsync !== 'function' ||
      typeof BackgroundTask.registerTaskAsync !== 'function' ||
      typeof BackgroundTask.unregisterTaskAsync !== 'function'
    ) {
      return { available: false, isRegistered: false, minimumIntervalMinutes: null };
    }

    const status = await BackgroundTask.getStatusAsync();
    const available = status === BackgroundTask.BackgroundTaskStatus.Available;

    const permission = await NotificationsService.getPermissionsAsync();
    const shouldBeRegistered = available && desiredInterval !== null && permission.granted;

    let currentlyRegistered = false;
    try {
      if (typeof TaskManager.isTaskRegisteredAsync === 'function') {
        currentlyRegistered = await TaskManager.isTaskRegisteredAsync(
          NOTIFICATION_BACKGROUND_TASK_NAME
        );
      }
    } catch {
      currentlyRegistered = false;
    }

    if (!shouldBeRegistered) {
      if (currentlyRegistered) {
        await BackgroundTask.unregisterTaskAsync(NOTIFICATION_BACKGROUND_TASK_NAME);
      }
      lastRegisteredIntervalMinutes = null;
      return { available, isRegistered: false, minimumIntervalMinutes: null };
    }

    // Re-register if not yet registered or if the user changed the minimum interval
    if (!currentlyRegistered || lastRegisteredIntervalMinutes !== desiredInterval) {
      await BackgroundTask.registerTaskAsync(NOTIFICATION_BACKGROUND_TASK_NAME, {
        minimumInterval: desiredInterval,
      });
      lastRegisteredIntervalMinutes = desiredInterval;
    }

    return {
      available,
      isRegistered: true,
      minimumIntervalMinutes: desiredInterval,
    };
  } catch {
    return { available: false, isRegistered: false, minimumIntervalMinutes: null };
  }
}

export async function getBackgroundTaskDiagnosticsAsync(): Promise<BackgroundTaskDiagnostics> {
  if (Platform.OS === 'web') {
    return { available: false, isRegistered: false, minimumIntervalMinutes: null };
  }
  try {
    if (typeof BackgroundTask.getStatusAsync !== 'function') {
      return { available: false, isRegistered: false, minimumIntervalMinutes: null };
    }
    const status = await BackgroundTask.getStatusAsync();
    const available = status === BackgroundTask.BackgroundTaskStatus.Available;
    let isRegistered = false;
    if (typeof TaskManager.isTaskRegisteredAsync === 'function') {
      isRegistered = await TaskManager.isTaskRegisteredAsync(NOTIFICATION_BACKGROUND_TASK_NAME);
    }
    const settings = readNotificationSettings();
    return {
      available,
      isRegistered,
      minimumIntervalMinutes: isRegistered
        ? computeBackgroundMinimumIntervalMinutes(settings)
        : null,
    };
  } catch {
    return { available: false, isRegistered: false, minimumIntervalMinutes: null };
  }
}

export async function triggerBackgroundTaskForTestingAsync(): Promise<boolean> {
  try {
    if (typeof BackgroundTask.triggerTaskWorkerForTestingAsync === 'function') {
      return await BackgroundTask.triggerTaskWorkerForTestingAsync();
    }
  } catch {
    // Only available in debug/dev builds
  }
  return false;
}
