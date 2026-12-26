import React from 'react';
import { Dimensions, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as NavigationBar from 'expo-navigation-bar';
import * as Haptics from 'expo-haptics';
import { AppStorage } from '@/services/storage';
import KuroDeviceControls from '../../../../modules/kuro-device-controls';

export type PlayerOrientation = 'landscape' | 'portrait';

// Module-level transition state preserved across episode route replacements
let isNavigatingToEpisode = false;
let lastPlayerOrientation: PlayerOrientation | null = null;

export function getIsNavigatingToEpisode(): boolean {
  return isNavigatingToEpisode;
}

export function setIsNavigatingToEpisode(value: boolean): void {
  isNavigatingToEpisode = value;
}

export function getLastPlayerOrientation(): PlayerOrientation | null {
  return lastPlayerOrientation;
}

export function setLastPlayerOrientation(value: PlayerOrientation | null): void {
  lastPlayerOrientation = value;
}

export interface UsePlayerOrientationParams {
  initialOrientationParam?: PlayerOrientation;
  isLandscape: boolean;
  isAnySheetOpen: boolean;
  hasNavigatedRef: React.MutableRefObject<boolean>;
  enforcePlayerImmersiveBars: () => void;
}

export interface UsePlayerOrientationResult {
  ownOrientationRef: React.MutableRefObject<PlayerOrientation>;
  toggleOrientationFullscreen: () => Promise<void>;
}

export function usePlayerOrientation({
  initialOrientationParam,
  isLandscape,
  isAnySheetOpen,
  hasNavigatedRef,
  enforcePlayerImmersiveBars,
}: UsePlayerOrientationParams): UsePlayerOrientationResult {
  const initialOrientationParamRef = React.useRef(initialOrientationParam);
  const ownOrientationRef = React.useRef<PlayerOrientation>('landscape');

  // Open in full horizontal screen (landscape) on start & preserve orientation across episode transitions
  React.useEffect(() => {
    const wasNavigating = isNavigatingToEpisode;
    isNavigatingToEpisode = false;

    // Determine target orientation:
    // If transitioning within player (wasNavigating or initial orientation param), preserve active orientation.
    // If opening fresh from outside the player, lock to LANDSCAPE.
    const targetOrientation =
      initialOrientationParamRef.current || (wasNavigating ? lastPlayerOrientation : null);

    let lockPromise: Promise<void>;
    if (targetOrientation === 'portrait') {
      lastPlayerOrientation = 'portrait';
      ownOrientationRef.current = 'portrait';
      lockPromise = ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    } else if (targetOrientation === 'landscape') {
      lastPlayerOrientation = 'landscape';
      ownOrientationRef.current = 'landscape';
      lockPromise = ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    } else {
      // Immediately request landscape fullscreen on fresh open from outside
      lastPlayerOrientation = 'landscape';
      ownOrientationRef.current = 'landscape';
      lockPromise = ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    }

    enforcePlayerImmersiveBars();
    lockPromise
      .catch(() => {})
      .finally(() => {
        if (!hasNavigatedRef.current) {
          enforcePlayerImmersiveBars();
        }
      });
    const postMountBarTimer = setTimeout(() => {
      if (!hasNavigatedRef.current) {
        enforcePlayerImmersiveBars();
      }
    }, 220);

    return () => {
      clearTimeout(postMountBarTimer);
      // Intentional: read live navigation flag at unmount time, not mount-time snapshot
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (hasNavigatedRef.current || isNavigatingToEpisode) {
        // Episode transition within player: retain active orientation and hidden navbar
        return;
      }
      lastPlayerOrientation = null;
      isNavigatingToEpisode = false;
      const { width: curW, height: curH } = Dimensions.get('window');
      const isTabletDevice = Math.min(curW, curH) >= 600;
      if (isTabletDevice) {
        ScreenOrientation.unlockAsync().catch(() => {});
      } else {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      }
      if (Platform.OS === 'android') {
        const mode = AppStorage.getNavBarMode();
        KuroDeviceControls?.setImmersiveMode?.(false, mode === 'auto-hide');
        NavigationBar.setVisibilityAsync(mode === 'auto-hide' ? 'hidden' : 'visible').catch(() => {});
      }
    };
  }, [enforcePlayerImmersiveBars, hasNavigatedRef]);

  // Video playback always maintains hidden navigation bar for full immersion (including after orientation relayout)
  React.useEffect(() => {
    if (Platform.OS !== 'android') return;
    enforcePlayerImmersiveBars();
    const postRotateBarTimer = setTimeout(enforcePlayerImmersiveBars, 180);
    return () => clearTimeout(postRotateBarTimer);
  }, [isLandscape, enforcePlayerImmersiveBars]);

  // Re-enforce transient immersive bars whenever a bottom sheet modal closes
  const wasSheetOpenRef = React.useRef(false);
  React.useEffect(() => {
    if (wasSheetOpenRef.current && !isAnySheetOpen) {
      enforcePlayerImmersiveBars();
    }
    wasSheetOpenRef.current = isAnySheetOpen;
  }, [isAnySheetOpen, enforcePlayerImmersiveBars]);

  const toggleOrientationFullscreen = React.useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      if (isLandscape) {
        lastPlayerOrientation = 'portrait';
        ownOrientationRef.current = 'portrait';
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      } else {
        lastPlayerOrientation = 'landscape';
        ownOrientationRef.current = 'landscape';
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      }
      enforcePlayerImmersiveBars();
    } catch (err) {
      console.warn('[VideoPlayer] toggleOrientationFullscreen error:', err);
    }
  }, [isLandscape, enforcePlayerImmersiveBars]);

  return {
    ownOrientationRef,
    toggleOrientationFullscreen,
  };
}
