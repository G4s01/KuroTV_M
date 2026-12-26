export const Constants = {
  expoConfig: {
    version: '1.0.0',
    extra: {},
  },
};

const mockNativeModules = new Map();
export const setMockNativeModule = (name, mod) => {
  if (mod === undefined) {
    mockNativeModules.delete(name);
  } else {
    mockNativeModules.set(name, mod);
  }
};
export const requireOptionalNativeModule = (name) =>
  mockNativeModules.has(name) ? mockNativeModules.get(name) : null;
export const requireNativeModule = () => ({});
export class NativeModule {
  addListener() {
    return { remove: () => {} };
  }
}
export const registerWebModule = (cls) => new cls();

export const documentDirectory = '/mock/documents/';

export let mockFileContent = '';
let mockGetInfoAsyncHandler = null;
let mockDeleteAsyncHandler = null;
let mockDownloadHandler = null;
let mockNetworkStateHandler = null;
let mockMakeDirectoryAsyncHandler = null;
export const setMockFileContent = (content) => { mockFileContent = content; };
export const setMockGetInfoAsyncHandler = (fn) => {
  mockGetInfoAsyncHandler = typeof fn === 'function' ? fn : null;
};
export const setMockDeleteAsyncHandler = (fn) => {
  mockDeleteAsyncHandler = typeof fn === 'function' ? fn : null;
};
export const setMockDownloadHandler = (fn) => {
  mockDownloadHandler = typeof fn === 'function' ? fn : null;
};
export const setMockNetworkStateHandler = (fn) => {
  mockNetworkStateHandler = typeof fn === 'function' ? fn : null;
};
export const setMockMakeDirectoryAsyncHandler = (fn) => {
  mockMakeDirectoryAsyncHandler = typeof fn === 'function' ? fn : null;
};
export const readAsStringAsync = async () => mockFileContent;
export const makeDirectoryAsync = async (...args) => {
  if (mockMakeDirectoryAsyncHandler) {
    return await mockMakeDirectoryAsyncHandler(...args);
  }
};
export const getInfoAsync = async (...args) =>
  mockGetInfoAsyncHandler
    ? await mockGetInfoAsyncHandler(...args)
    : { exists: true, size: 104857600 };
export const deleteAsync = async (...args) => {
  if (mockDeleteAsyncHandler) {
    return await mockDeleteAsyncHandler(...args);
  }
};
export const getFreeDiskStorageAsync = async () => 50000000000;
export const StorageAccessFramework = {
  requestDirectoryPermissionsAsync: async () => ({ granted: true, directoryUri: 'content://mock/dir' }),
};

export const getNetworkStateAsync = async () =>
  mockNetworkStateHandler
    ? await mockNetworkStateHandler()
    : {
        isConnected: true,
        isInternetReachable: true,
        type: 'WIFI',
      };
export const NetworkStateType = {
  NONE: 'NONE',
  UNKNOWN: 'UNKNOWN',
  CELLULAR: 'CELLULAR',
  WIFI: 'WIFI',
  ETHERNET: 'ETHERNET',
};

export const createDownloadResumable = (uri, fileUri, options, callback, resumeData) => {
  if (mockDownloadHandler) {
    return mockDownloadHandler(uri, fileUri, options, callback, resumeData);
  }
  return {
    downloadAsync: async () => ({ uri: '/mock/downloaded.apk' }),
    pauseAsync: async () => ({ fileUri: '/mock/downloaded.apk' }),
  };
};

export const startActivityAsync = async () => {};

export const Stack = ({ children }) => children;
Stack.Screen = () => null;

export const Tabs = ({ children }) => children;
Tabs.Screen = () => null;

export const useRouter = () => ({
  push: () => {},
  replace: () => {},
  back: () => {},
  navigate: () => {},
});

export const useNavigation = () => ({
  addListener: () => () => {},
  navigate: () => {},
  dispatch: () => {},
});

export const useFocusEffect = (cb) => {
  if (typeof cb === 'function') {
    try {
      const res = cb();
      if (typeof res === 'function') res();
    } catch {
      // ignore
    }
  }
};

export const useLocalSearchParams = () => ({ id: '1' });
export const usePathname = () => '/';
export const useSegments = () => ['(tabs)'];

export const StatusBar = () => null;

export const Image = () => null;
export const LinearGradient = ({ children }) => children || null;
export const VideoView = () => null;
export const useVideoPlayer = () => ({
  play: () => {},
  pause: () => {},
  replace: () => {},
  replaceAsync: async () => {},
  addListener: () => ({ remove: () => {} }),
  generateThumbnailsAsync: async (times) =>
    (Array.isArray(times) ? times : [times]).map((t) => ({ actualTime: t, width: 160, height: 90 })),
  currentTime: 0,
  duration: 0,
  playing: false,
});
export const useEventListener = () => {};
export const lockAsync = async () => {};
export const unlockAsync = async () => {};
export const setVisibilityAsync = async () => {};
export const setBehaviorAsync = async () => {};
export const setBackgroundColorAsync = async () => {};
export const getVisibilityAsync = async () => 'visible';
export const setHidden = async () => {};
export const setStyle = () => {};
export const NavigationBar = ({ children }) => children;
NavigationBar.setStyle = () => {};
NavigationBar.setHidden = () => {};
NavigationBar.NavigationBar = NavigationBar;
export const OrientationLock = { LANDSCAPE: 'LANDSCAPE', PORTRAIT_UP: 'PORTRAIT_UP', DEFAULT: 'DEFAULT' };
export const selectionAsync = async () => {};
export const impactAsync = async () => {};
export const notificationAsync = async () => {};
export const ImpactFeedbackStyle = { Light: 'light', Medium: 'medium', Heavy: 'heavy' };
export const NotificationFeedbackType = { Success: 'success', Warning: 'warning', Error: 'error' };

export const openURL = async () => {};
export const canOpenURL = async () => true;
export const openSettings = async () => {};
export const getInitialURL = async () => null;
export const addEventListener = () => ({ remove: () => {} });

export const WebBrowserResultType = {
  CANCEL: 'cancel',
  DISMISS: 'dismiss',
  OPENED: 'opened',
  LOCKED: 'locked',
};
let mockOpenAuthSessionHandler = null;
export const setMockOpenAuthSessionHandler = (fn) => {
  mockOpenAuthSessionHandler = typeof fn === 'function' ? fn : null;
};
export const openBrowserAsync = async () => ({ type: 'opened' });
export const dismissBrowser = async () => ({ type: 'dismiss' });
export const openAuthSessionAsync = async (url, redirectUrl) => {
  if (mockOpenAuthSessionHandler) {
    return await mockOpenAuthSessionHandler(url, redirectUrl);
  }
  return { type: 'cancel' };
};

export const setStringAsync = async () => true;
export const getStringAsync = async () => '';
export const hasStringAsync = async () => false;

export const CameraView = ({ children }) => children || null;
export const useCameraPermissions = () => [
  { granted: true, canAskAgain: true, status: 'granted' },
  async () => ({ granted: true, canAskAgain: true, status: 'granted' }),
  async () => ({ granted: true, canAskAgain: true, status: 'granted' }),
];
export const Camera = {
  getCameraPermissionsAsync: async () => ({ granted: true, canAskAgain: true, status: 'granted' }),
  requestCameraPermissionsAsync: async () => ({ granted: true, canAskAgain: true, status: 'granted' }),
};

export const AndroidImportance = {
  UNKNOWN: 0,
  UNSPECIFIED: 1,
  NONE: 2,
  MIN: 3,
  LOW: 4,
  DEFAULT: 5,
  HIGH: 6,
  MAX: 7,
};
export const AndroidNotificationPriority = {
  MIN: 'min',
  LOW: 'low',
  DEFAULT: 'default',
  HIGH: 'high',
  MAX: 'max',
};
export const setNotificationHandler = () => {};
export const setNotificationChannelAsync = async () => null;
export const getPermissionsAsync = async () => ({ granted: true, canAskAgain: true, status: 'granted' });
export const requestPermissionsAsync = async () => ({ granted: true, canAskAgain: true, status: 'granted' });
export const scheduleNotificationAsync = async () => 'mock-notification-id';
export const addNotificationResponseReceivedListener = () => ({ remove: () => {} });
export const getLastNotificationResponseAsync = async () => null;

export const defineTask = () => {};
export const isTaskDefined = () => false;
export const isTaskRegisteredAsync = async () => false;

export const BackgroundTaskStatus = { Restricted: 1, Available: 2 };
export const BackgroundTaskResult = { Success: 1, Failed: 2 };
export const getStatusAsync = async () => 2;
export const registerTaskAsync = async () => {};
export const unregisterTaskAsync = async () => {};
export const triggerTaskWorkerForTestingAsync = async () => true;

export default {
  Constants,
  Stack,
  Tabs,
  useRouter,
  useFocusEffect,
  useLocalSearchParams,
  usePathname,
  useSegments,
  StatusBar,
  Image,
  LinearGradient,
  VideoView,
  CameraView,
  useCameraPermissions,
  Camera,
  AndroidImportance,
  AndroidNotificationPriority,
  setNotificationHandler,
  setNotificationChannelAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  addNotificationResponseReceivedListener,
  getLastNotificationResponseAsync,
  defineTask,
  isTaskDefined,
  isTaskRegisteredAsync,
  BackgroundTaskStatus,
  BackgroundTaskResult,
  getStatusAsync,
  registerTaskAsync,
  unregisterTaskAsync,
  triggerTaskWorkerForTestingAsync,
  useVideoPlayer,
  useEventListener,
  lockAsync,
  unlockAsync,
  setVisibilityAsync,
  setBehaviorAsync,
  setBackgroundColorAsync,
  getVisibilityAsync,
  NavigationBar,
  OrientationLock,
  selectionAsync,
  impactAsync,
  notificationAsync,
  ImpactFeedbackStyle,
  NotificationFeedbackType,
  makeDirectoryAsync,
  readAsStringAsync,
  setMockFileContent,
  setMockNativeModule,
  setMockGetInfoAsyncHandler,
  setMockDeleteAsyncHandler,
  setMockDownloadHandler,
  setMockNetworkStateHandler,
  setMockMakeDirectoryAsyncHandler,
  requireOptionalNativeModule,
  getInfoAsync,
  deleteAsync,
  createDownloadResumable,
  getFreeDiskStorageAsync,
  StorageAccessFramework,
  getNetworkStateAsync,
  NetworkStateType,
  WebBrowserResultType,
  setMockOpenAuthSessionHandler,
  openBrowserAsync,
  dismissBrowser,
  openAuthSessionAsync,
  setStringAsync,
  getStringAsync,
  hasStringAsync,
};
