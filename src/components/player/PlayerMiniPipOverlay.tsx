import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  Pressable,
  PanResponder,
  Animated,
  ActivityIndicator,
  type GestureResponderEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { oledTheme, getContrastTextColor } from '@/theme';
import {
  clampPipPosition,
  computeNearestPipCorner,
  computePinchPipScale,
  computeScaledPipTranslate,
  getPipCornerPosition,
  resolvePipCornerForKeyboard,
  type PipBounds,
  type PipCorner,
  type PipInsets,
  type PipSize,
  type PipWidthLimits,
} from './comments-pip';

function getTouchDistance(evt: GestureResponderEvent): number | null {
  const touches = evt.nativeEvent.touches;
  if (!touches || touches.length < 2) return null;
  const dx = touches[1].pageX - touches[0].pageX;
  const dy = touches[1].pageY - touches[0].pageY;
  const dist = Math.hypot(dx, dy);
  return dist > 8 ? dist : null;
}

export interface PlayerMiniPipOverlayProps {
  episodeNumber: number;
  isPlaying: boolean;
  isBuffering: boolean;
  primaryColor: string;
  pipSize: PipSize;
  widthLimits: PipWidthLimits;
  containerWidth: number;
  containerHeight: number;
  insets: PipInsets;
  topSafeOffset?: number;
  bounds: PipBounds;
  keyboardHeight: number;
  pan: Animated.ValueXY;
  scaleAnim: Animated.Value;
  onCommitScale: (scaleFactor: number) => void;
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
    pipSize,
    widthLimits,
    containerWidth,
    containerHeight,
    insets,
    topSafeOffset = 58,
    bounds,
    keyboardHeight,
    pan,
    scaleAnim,
    onCommitScale,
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
    const pipSizeRef = React.useRef(pipSize);
    pipSizeRef.current = pipSize;
    const widthLimitsRef = React.useRef(widthLimits);
    widthLimitsRef.current = widthLimits;
    const containerRef = React.useRef({
      width: containerWidth,
      height: containerHeight,
      insets,
      keyboardHeight,
      topSafeOffset,
    });
    containerRef.current = {
      width: containerWidth,
      height: containerHeight,
      insets,
      keyboardHeight,
      topSafeOffset,
    };
    const onDraggingChangeRef = React.useRef(onDraggingChange);
    onDraggingChangeRef.current = onDraggingChange;
    const onCornerChangeRef = React.useRef(onCornerChange);
    onCornerChangeRef.current = onCornerChange;
    const onCommitScaleRef = React.useRef(onCommitScale);
    onCommitScaleRef.current = onCommitScale;

    const currentPosRef = React.useRef(
      getPipCornerPosition('bottom-right', bounds)
    );
    const dragStartRef = React.useRef(currentPosRef.current);
    const isFirstLayoutRef = React.useRef(true);
    const isPinchingRef = React.useRef(false);
    const pinchStartDistRef = React.useRef<number | null>(null);
    const pinchStartCenterRef = React.useRef({ x: 0, y: 0 });
    const pinchCommittedFactorRef = React.useRef<number | null>(null);
    const pinchHitLimitRef = React.useRef(false);
    const pendingSnapAfterPinchRef = React.useRef(false);
    const shouldIgnoreDragAfterPinchRef = React.useRef(false);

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

    // Keep mini-player docked within safe bounds on open, resize commit, rotation, or keyboard toggle
    useSyncLayoutEffect(() => {
      const effectiveCorner = resolvePipCornerForKeyboard(
        preferredCornerRef.current,
        keyboardHeight
      );
      const target = getPipCornerPosition(effectiveCorner, bounds);
      currentPosRef.current = target;
      onCornerChangeRef.current?.(effectiveCorner);

      if (isFirstLayoutRef.current || pendingSnapAfterPinchRef.current) {
        isFirstLayoutRef.current = false;
        pendingSnapAfterPinchRef.current = false;
        scaleAnim.stopAnimation();
        scaleAnim.setValue(1);
        pan.stopAnimation();
        pan.setValue(target);
      } else {
        scaleAnim.stopAnimation();
        scaleAnim.setValue(1);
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
      pipSize.width,
      pipSize.height,
      keyboardHeight,
      pan,
      scaleAnim,
    ]);

    const finalizePinch = React.useCallback(() => {
      if (!isPinchingRef.current) return;
      isPinchingRef.current = false;
      pinchStartDistRef.current = null;
      pinchHitLimitRef.current = false;

      const committedFactor = pinchCommittedFactorRef.current;
      pinchCommittedFactorRef.current = null;

      if (committedFactor !== null) {
        const nextFactor = committedFactor;
        const currentFactor =
          pipSizeRef.current.width /
          Math.max(1, widthLimitsRef.current.defaultWidth);
        if (Math.abs(nextFactor - currentFactor) > 0.01) {
          pendingSnapAfterPinchRef.current = true;
          onCommitScaleRef.current(nextFactor);
          return;
        }
      }

      scaleAnim.stopAnimation();
      scaleAnim.setValue(1);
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
    }, [pan, scaleAnim]);

    const beginPinch = React.useCallback(
      (distance: number) => {
        pan.stopAnimation();
        scaleAnim.stopAnimation();
        isPinchingRef.current = true;
        shouldIgnoreDragAfterPinchRef.current = true;
        pinchStartDistRef.current = distance;
        pinchHitLimitRef.current = false;
        pinchCommittedFactorRef.current = null;
        pinchStartCenterRef.current = {
          x: currentPosRef.current.x + pipSizeRef.current.width / 2,
          y: currentPosRef.current.y + pipSizeRef.current.height / 2,
        };
        setShowControls(false);
        Haptics.selectionAsync().catch(() => {});
      },
      [pan, scaleAnim]
    );

    const panResponder = React.useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder: () => false,
          onStartShouldSetPanResponderCapture: (evt) =>
            (evt.nativeEvent.touches?.length || 0) >= 2,
          onMoveShouldSetPanResponder: (evt, gesture) =>
            (evt.nativeEvent.touches?.length || 0) >= 2 ||
            Math.abs(gesture.dx) > 6 ||
            Math.abs(gesture.dy) > 6,
          // Capture drag or two-finger pinch before inner Pressable consumes touch sequence
          onMoveShouldSetPanResponderCapture: (evt, gesture) =>
            (evt.nativeEvent.touches?.length || 0) >= 2 ||
            Math.abs(gesture.dx) > 6 ||
            Math.abs(gesture.dy) > 6,
          onPanResponderTerminationRequest: () => false,
          onPanResponderGrant: (evt) => {
            shouldIgnoreDragAfterPinchRef.current = false;
            pan.stopAnimation();
            dragStartRef.current = { ...currentPosRef.current };
            onDraggingChangeRef.current?.(true);

            const pinchDist = getTouchDistance(evt);
            if (pinchDist !== null) {
              beginPinch(pinchDist);
            } else {
              Haptics.selectionAsync().catch(() => {});
            }
          },
          onPanResponderMove: (evt, gesture) => {
            const touchCount = evt.nativeEvent.touches?.length || 0;
            if (touchCount >= 2) {
              const dist = getTouchDistance(evt);
              if (dist === null) return;
              if (!isPinchingRef.current || pinchStartDistRef.current === null) {
                beginPinch(dist);
                return;
              }
              const pinchRes = computePinchPipScale({
                startWidth: pipSizeRef.current.width,
                pinchRatio: dist / pinchStartDistRef.current,
                limits: widthLimitsRef.current,
              });
              pinchCommittedFactorRef.current = pinchRes.committedScaleFactor;

              if (pinchRes.hitLimit && !pinchHitLimitRef.current) {
                pinchHitLimitRef.current = true;
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              } else if (!pinchRes.hitLimit) {
                pinchHitLimitRef.current = false;
              }

              const nextTranslate = computeScaledPipTranslate({
                startCenterX: pinchStartCenterRef.current.x,
                startCenterY: pinchStartCenterRef.current.y,
                baseWidth: pipSizeRef.current.width,
                baseHeight: pipSizeRef.current.height,
                visualScale: pinchRes.visualScale,
                containerWidth: containerRef.current.width,
                containerHeight: containerRef.current.height,
                insets: containerRef.current.insets,
                keyboardHeight: containerRef.current.keyboardHeight,
                margin: 12,
                topSafeOffset: containerRef.current.topSafeOffset,
              });
              currentPosRef.current = nextTranslate;
              scaleAnim.setValue(pinchRes.visualScale);
              pan.setValue(nextTranslate);
              return;
            }

            if (isPinchingRef.current) {
              finalizePinch();
              return;
            }
            if (shouldIgnoreDragAfterPinchRef.current) {
              return;
            }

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
            if (isPinchingRef.current) {
              shouldIgnoreDragAfterPinchRef.current = false;
              finalizePinch();
              return;
            }
            if (shouldIgnoreDragAfterPinchRef.current) {
              shouldIgnoreDragAfterPinchRef.current = false;
              return;
            }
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
            if (isPinchingRef.current) {
              shouldIgnoreDragAfterPinchRef.current = false;
              finalizePinch();
              return;
            }
            shouldIgnoreDragAfterPinchRef.current = false;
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
      [pan, scaleAnim, beginPinch, finalizePinch]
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
