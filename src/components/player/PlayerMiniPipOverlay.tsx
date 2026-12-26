import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  Pressable,
  PanResponder,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { oledTheme, getContrastTextColor } from '@/theme';
import {
  clampPipPosition,
  computeNearestPipCorner,
  getPipCornerPosition,
  resolvePipCornerForKeyboard,
  type PipBounds,
  type PipCorner,
} from './comments-pip';

export interface PlayerMiniPipOverlayProps {
  episodeNumber: number;
  isPlaying: boolean;
  isBuffering: boolean;
  primaryColor: string;
  bounds: PipBounds;
  keyboardHeight: number;
  pan: Animated.ValueXY;
  onTogglePlayPause: () => void;
  onExpand: () => void;
  onDraggingChange?: (dragging: boolean) => void;
  onCornerChange?: (corner: PipCorner) => void;
}

export const PlayerMiniPipOverlay = React.memo<PlayerMiniPipOverlayProps>(
  function PlayerMiniPipOverlay({
    episodeNumber,
    isPlaying,
    isBuffering,
    primaryColor,
    bounds,
    keyboardHeight,
    pan,
    onTogglePlayPause,
    onExpand,
    onDraggingChange,
    onCornerChange,
  }) {
    const [showControls, setShowControls] = React.useState(false);
    const hideTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const preferredCornerRef = React.useRef<PipCorner>('bottom-right');
    const boundsRef = React.useRef(bounds);
    boundsRef.current = bounds;
    const onDraggingChangeRef = React.useRef(onDraggingChange);
    onDraggingChangeRef.current = onDraggingChange;
    const onCornerChangeRef = React.useRef(onCornerChange);
    onCornerChangeRef.current = onCornerChange;

    const currentPosRef = React.useRef(
      getPipCornerPosition('bottom-right', bounds)
    );
    const dragStartRef = React.useRef(currentPosRef.current);
    const isFirstLayoutRef = React.useRef(true);

    const scheduleAutoHide = React.useCallback(() => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000);
    }, []);

    React.useEffect(() => {
      return () => {
        if (hideTimerRef.current) {
          clearTimeout(hideTimerRef.current);
        }
      };
    }, []);

    const useSyncLayoutEffect =
      typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

    // Keep mini-player docked within safe bounds on open, rotation, resize, or keyboard toggle
    useSyncLayoutEffect(() => {
      const effectiveCorner = resolvePipCornerForKeyboard(
        preferredCornerRef.current,
        keyboardHeight
      );
      const target = getPipCornerPosition(effectiveCorner, bounds);
      currentPosRef.current = target;
      onCornerChangeRef.current?.(effectiveCorner);

      if (isFirstLayoutRef.current) {
        isFirstLayoutRef.current = false;
        pan.stopAnimation();
        pan.setValue(target);
      } else {
        Animated.spring(pan, {
          toValue: target,
          bounciness: 3,
          speed: 22,
          useNativeDriver: true,
        }).start();
      }
    }, [
      bounds.minX,
      bounds.maxX,
      bounds.minY,
      bounds.maxY,
      keyboardHeight,
      pan,
    ]);

    const panResponder = React.useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder: () => false,
          onMoveShouldSetPanResponder: (_, gesture) =>
            Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6,
          // Capture drag before inner Pressable consumes touch sequence
          onMoveShouldSetPanResponderCapture: (_, gesture) =>
            Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6,
          onPanResponderTerminationRequest: () => false,
          onPanResponderGrant: () => {
            pan.stopAnimation();
            dragStartRef.current = { ...currentPosRef.current };
            onDraggingChangeRef.current?.(true);
            Haptics.selectionAsync().catch(() => {});
          },
          onPanResponderMove: (_, gesture) => {
            const clamped = clampPipPosition(
              dragStartRef.current.x + gesture.dx,
              dragStartRef.current.y + gesture.dy,
              boundsRef.current
            );
            currentPosRef.current = clamped;
            pan.setValue(clamped);
          },
          onPanResponderRelease: (_, gesture) => {
            onDraggingChangeRef.current?.(false);
            const nextCorner = computeNearestPipCorner({
              x: currentPosRef.current.x,
              y: currentPosRef.current.y,
              vx: gesture.vx,
              vy: gesture.vy,
              bounds: boundsRef.current,
            });
            preferredCornerRef.current = nextCorner;
            onCornerChangeRef.current?.(nextCorner);
            const target = getPipCornerPosition(nextCorner, boundsRef.current);
            currentPosRef.current = target;
            Animated.spring(pan, {
              toValue: target,
              bounciness: 5,
              speed: 18,
              useNativeDriver: true,
            }).start();
          },
          onPanResponderTerminate: () => {
            onDraggingChangeRef.current?.(false);
            const target = getPipCornerPosition(
              preferredCornerRef.current,
              boundsRef.current
            );
            currentPosRef.current = target;
            Animated.spring(pan, {
              toValue: target,
              bounciness: 4,
              speed: 18,
              useNativeDriver: true,
            }).start();
          },
        }),
      [pan]
    );

    const handleSurfacePress = React.useCallback(() => {
      setShowControls((prev) => {
        const next = !prev;
        if (next) {
          scheduleAutoHide();
        } else if (hideTimerRef.current) {
          clearTimeout(hideTimerRef.current);
        }
        return next;
      });
    }, [scheduleAutoHide]);

    const handlePlayPause = React.useCallback(() => {
      onTogglePlayPause();
      scheduleAutoHide();
    }, [onTogglePlayPause, scheduleAutoHide]);

    const handleExpand = React.useCallback(() => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
      onExpand();
    }, [onExpand]);

    return (
      <View style={styles.root} {...panResponder.panHandlers}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleSurfacePress}
          accessibilityRole="button"
          accessibilityLabel="CONTROLLI MINI PLAYER"
        />

        {isBuffering && !showControls && (
          <View style={styles.bufferingCenter} pointerEvents="none">
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        )}

        {showControls && (
          <View style={styles.controlsOverlay} pointerEvents="box-none">
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={handleSurfacePress}
            />

            <Pressable
              style={styles.expandBtn}
              onPress={handleExpand}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="ESPANDI VIDEO A SCHERMO INTERO"
            >
              <Ionicons name="expand" size={16} color="#FFFFFF" />
            </Pressable>

            <Pressable
              style={[
                styles.playPauseBtn,
                { backgroundColor: `${primaryColor}E6` },
              ]}
              onPress={handlePlayPause}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={
                isBuffering ? 'CARICAMENTO' : isPlaying ? 'PAUSA' : 'RIPRODUCI'
              }
            >
              {isBuffering ? (
                <ActivityIndicator
                  size="small"
                  color={getContrastTextColor(primaryColor)}
                />
              ) : (
                <Ionicons
                  name={isPlaying ? 'pause' : 'play'}
                  size={20}
                  color={getContrastTextColor(primaryColor)}
                />
              )}
            </Pressable>

            <View style={styles.epBadge} pointerEvents="none">
              <Text style={styles.epBadgeText}>EP {episodeNumber}</Text>
            </View>
          </View>
        )}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 25,
  },
  bufferingCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  controlsOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  playPauseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    zIndex: 2,
  },
  epBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  epBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    fontFamily: oledTheme.typography.caption.fontFamily,
  },
});
