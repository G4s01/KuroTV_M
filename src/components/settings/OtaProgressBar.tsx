import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useTheme } from '@/theme';
import { formatBytes, type DownloadProgress } from '@/services/updater';

export interface OtaProgressBarProps {
  progress: DownloadProgress | null;
}

const INDETERMINATE_WIDTH_RATIO = 0.36;

export const OtaProgressBar = React.memo<OtaProgressBarProps>(function OtaProgressBar({
  progress,
}) {
  const { theme, mode } = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);

  const written = progress?.totalBytesWritten ?? 0;
  const expected = progress?.totalBytesExpectedToWrite ?? 0;
  const isDeterminate = expected > 0;
  const rawFraction = isDeterminate ? Math.min(1, Math.max(0, written / expected)) : 0;
  const percentage = isDeterminate
    ? Math.min(100, Math.max(0, progress?.percentage ?? Math.round(rawFraction * 100)))
    : 0;

  const progressAnim = useRef(new Animated.Value(rawFraction)).current;
  const indeterminateAnim = useRef(new Animated.Value(0)).current;
  const hasInitializedRef = useRef(false);

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const nextWidth = Math.round(e.nativeEvent.layout.width);
    if (nextWidth > 0 && nextWidth !== trackWidth) {
      setTrackWidth(nextWidth);
    }
  };

  useEffect(() => {
    if (!isDeterminate) {
      return;
    }

    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      progressAnim.setValue(rawFraction);
      return;
    }

    const anim = Animated.timing(progressAnim, {
      toValue: rawFraction,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => {
      anim.stop();
    };
  }, [isDeterminate, rawFraction, progressAnim]);

  useEffect(() => {
    if (isDeterminate || trackWidth <= 0) {
      indeterminateAnim.stopAnimation();
      indeterminateAnim.setValue(0);
      return;
    }

    const loop = Animated.loop(
      Animated.timing(indeterminateAnim, {
        toValue: 1,
        duration: 1150,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    loop.start();

    return () => {
      loop.stop();
    };
  }, [isDeterminate, trackWidth, indeterminateAnim]);

  const indicatorWidth = Math.max(32, Math.round(trackWidth * INDETERMINATE_WIDTH_RATIO));
  const determinateTranslateX =
    trackWidth > 0
      ? progressAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [-trackWidth, 0],
          extrapolate: 'clamp',
        })
      : 0;

  const indeterminateTranslateX =
    trackWidth > 0
      ? indeterminateAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [-indicatorWidth, trackWidth],
          extrapolate: 'clamp',
        })
      : 0;

  const trackBg = mode === 'light' ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.1)';

  return (
    <View
      style={[
        barStyles.wrapper,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
        },
      ]}
      accessibilityRole="progressbar"
      accessibilityValue={
        isDeterminate
          ? { min: 0, max: 100, now: percentage }
          : { text: 'Scaricamento in corso' }
      }
    >
      <View style={barStyles.headerRow}>
        <Text style={[barStyles.label, { color: theme.colors.text }]}>
          SCARICAMENTO APK
        </Text>
        <Text style={[barStyles.percent, { color: theme.colors.primary }]}>
          {isDeterminate ? `${percentage}%` : '...'}
        </Text>
      </View>

      <View
        style={[barStyles.track, { backgroundColor: trackBg }]}
        onLayout={handleTrackLayout}
      >
        {trackWidth > 0 ? (
          isDeterminate ? (
            <Animated.View
              style={[
                barStyles.fill,
                {
                  backgroundColor: theme.colors.primary,
                  transform: [{ translateX: determinateTranslateX }],
                },
              ]}
            />
          ) : (
            <Animated.View
              style={[
                barStyles.indeterminateFill,
                {
                  width: indicatorWidth,
                  backgroundColor: theme.colors.primary,
                  transform: [{ translateX: indeterminateTranslateX }],
                },
              ]}
            />
          )
        ) : null}
      </View>

      <Text style={[barStyles.bytesText, { color: theme.colors.textMuted }]}>
        {written > 0
          ? isDeterminate
            ? `${formatBytes(written)} / ${formatBytes(expected)}`
            : formatBytes(written)
          : 'PREPARAZIONE DOWNLOAD...'}
      </Text>
    </View>
  );
});

const barStyles = StyleSheet.create({
  wrapper: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  percent: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: 'monospace',
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 8,
    width: '100%',
    borderRadius: 4,
    overflow: 'hidden',
    position: 'relative',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '100%',
    borderRadius: 4,
  },
  indeterminateFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 4,
  },
  bytesText: {
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'right',
    fontFamily: 'monospace',
    fontVariant: ['tabular-nums'],
  },
});
