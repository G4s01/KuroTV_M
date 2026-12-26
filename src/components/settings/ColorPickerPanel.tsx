import React from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  PanResponder,
  type LayoutChangeEvent,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import {
  QUICK_SWATCH_COLORS,
  colorToOpaqueHex,
  formatRgba,
  getContrastBadge,
  getContrastRatio,
  getContrastTextColor,
  hsvToRgb,
  parseColorToRgba,
  rgbToHex,
  rgbToHsv,
  type HsvColor,
  type Theme,
  type ThemeTokenMeta,
} from '@/theme';
import { appearanceStyles as styles } from './appearance.styles';

const HUE_GRADIENT_COLORS = [
  '#FF0000',
  '#FFFF00',
  '#00FF00',
  '#00FFFF',
  '#0000FF',
  '#FF00FF',
  '#FF0000',
] as const;

const ALPHA_QUICK_PERCENTS = [0, 25, 50, 75, 85, 100] as const;
const GRADIENT_THUMB_SIZE = 26;
const GRADIENT_THUMB_RADIUS = GRADIENT_THUMB_SIZE / 2;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function formatTokenOutput(
  rgb: { r: number; g: number; b: number },
  alpha: number,
  allowAlpha: boolean
): string {
  if (allowAlpha && alpha < 1) {
    return formatRgba({ ...rgb, a: alpha });
  }
  return rgbToHex(rgb);
}

export const CheckerboardPattern: React.FC<{ rows?: number; cols?: number }> = React.memo(
  ({ rows = 4, cols = 4 }) => {
    const rowItems = React.useMemo(() => Array.from({ length: rows }), [rows]);
    const colItems = React.useMemo(() => Array.from({ length: cols }), [cols]);
    return (
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: '#2B2B2B',
        }}
      >
        {rowItems.map((_, r) => (
          <View key={`cr-${r}`} style={{ flex: 1, flexDirection: 'row' }}>
            {colItems.map((__, c) => (
              <View
                key={`cc-${c}`}
                style={{
                  flex: 1,
                  backgroundColor: (r + c) % 2 === 0 ? '#454545' : '#2B2B2B',
                }}
              />
            ))}
          </View>
        ))}
      </View>
    );
  }
);

CheckerboardPattern.displayName = 'CheckerboardPattern';

export interface ColorPickerPanelProps {
  meta: ThemeTokenMeta;
  value: string;
  isOverridden: boolean;
  paletteColors: readonly string[];
  theme: Theme;
  onChange: (nextValue: string, options?: { commit?: boolean }) => void;
  onCommit: () => void;
  onReset: () => void;
  onInteractionStart?: () => void;
  onInteractionEnd?: () => void;
  onDone?: () => void;
}

export const ColorPickerPanel: React.FC<ColorPickerPanelProps> = ({
  meta,
  value,
  isOverridden,
  paletteColors,
  theme,
  onChange,
  onCommit,
  onReset,
  onInteractionStart,
  onInteractionEnd,
  onDone,
}) => {
  const parsedInitial = React.useMemo(
    () => parseColorToRgba(value) ?? { r: 59, g: 130, b: 246, a: 1 },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meta.key]
  );

  // Keep HSV in local state so Hue does not jump to 0 when saturation/value reaches 0
  const [hsv, setHsv] = React.useState<HsvColor>(() => rgbToHsv(parsedInitial));
  const [alpha, setAlpha] = React.useState<number>(meta.allowAlpha ? parsedInitial.a : 1);
  const [inputError, setInputError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  // IME-safe uncontrolled TextInput keys & refs (AGENTS.md §1.9)
  const [hexInputDefault, setHexInputDefault] = React.useState(value);
  const [hexInputKey, setHexInputKey] = React.useState(0);
  const [rgbInputKey, setRgbInputKey] = React.useState(0);
  const lastEmittedRef = React.useRef<string>(value);
  const prevTokenKeyRef = React.useRef<string>(meta.key);

  const hsvRef = React.useRef(hsv);
  const alphaRef = React.useRef(alpha);
  const metaRef = React.useRef(meta);
  const onChangeRef = React.useRef(onChange);
  const onCommitRef = React.useRef(onCommit);
  const onStartRef = React.useRef(onInteractionStart);
  const onEndRef = React.useRef(onInteractionEnd);
  hsvRef.current = hsv;
  alphaRef.current = alpha;
  metaRef.current = meta;
  onChangeRef.current = onChange;
  onCommitRef.current = onCommit;
  onStartRef.current = onInteractionStart;
  onEndRef.current = onInteractionEnd;

  // Layout dimensions for SV Pad, Hue slider, Alpha slider
  const [padLayout, setPadLayout] = React.useState({ width: 0, height: 176 });
  const padSizeRef = React.useRef({ width: 0, height: 176 });
  const padStartRef = React.useRef({ x: 0, y: 0 });

  const [hueWidth, setHueWidth] = React.useState(0);
  const hueWidthRef = React.useRef(0);
  const hueStartXRef = React.useRef(0);

  const [alphaWidth, setAlphaWidth] = React.useState(0);
  const alphaWidthRef = React.useRef(0);
  const alphaStartXRef = React.useRef(0);

  // Trailing throttle (~50ms) during drags to keep UI smooth and avoid MMKV writes
  const throttleTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingEmitRef = React.useRef<string | null>(null);
  const copiedTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = React.useRef(true);

  const clearThrottle = React.useCallback(() => {
    if (throttleTimerRef.current !== null) {
      clearTimeout(throttleTimerRef.current);
      throttleTimerRef.current = null;
    }
    pendingEmitRef.current = null;
  }, []);

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copiedTimerRef.current !== null) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      if (throttleTimerRef.current !== null) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
        if (pendingEmitRef.current) {
          onChangeRef.current(pendingEmitRef.current, { commit: true });
          pendingEmitRef.current = null;
        } else {
          onCommitRef.current();
        }
      }
    };
  }, []);

  // Sync external updates (switching token or pressing reset)
  React.useEffect(() => {
    const tokenChanged = prevTokenKeyRef.current !== meta.key;
    prevTokenKeyRef.current = meta.key;

    if (tokenChanged || value !== lastEmittedRef.current) {
      const nextParsed = parseColorToRgba(value) ?? { r: 59, g: 130, b: 246, a: 1 };
      setHsv(rgbToHsv(nextParsed));
      setAlpha(meta.allowAlpha ? nextParsed.a : 1);
      setHexInputDefault(value);
      setHexInputKey((k) => k + 1);
      setRgbInputKey((k) => k + 1);
      setInputError(null);
      lastEmittedRef.current = value;
    }
  }, [meta.key, meta.allowAlpha, value]);

  const emitFromHsvAlpha = React.useCallback(
    (
      nextHsv: HsvColor,
      nextAlpha: number,
      commit: boolean,
      syncInputs: boolean
    ) => {
      const allowAlpha = metaRef.current.allowAlpha;
      const safeAlpha = allowAlpha ? clamp(nextAlpha, 0, 1) : 1;
      const rgb = hsvToRgb(nextHsv);
      const formatted = formatTokenOutput(rgb, safeAlpha, allowAlpha);

      lastEmittedRef.current = formatted;
      hsvRef.current = nextHsv;
      alphaRef.current = safeAlpha;
      setHsv(nextHsv);
      setAlpha(safeAlpha);
      setInputError(null);

      if (syncInputs) {
        setHexInputDefault(formatted);
        setHexInputKey((k) => k + 1);
        setRgbInputKey((k) => k + 1);
      }

      if (commit) {
        clearThrottle();
        onChangeRef.current(formatted, { commit: true });
      } else {
        pendingEmitRef.current = formatted;
        if (throttleTimerRef.current === null) {
          onChangeRef.current(formatted, { commit: false });
          pendingEmitRef.current = null;
          throttleTimerRef.current = setTimeout(() => {
            throttleTimerRef.current = null;
            if (pendingEmitRef.current !== null) {
              const trailing = pendingEmitRef.current;
              pendingEmitRef.current = null;
              onChangeRef.current(trailing, { commit: false });
            }
          }, 50);
        }
      }
    },
    [clearThrottle]
  );

  // 2D Saturation / Value Pad PanResponder
  const updateSvFromPos = React.useCallback(
    (x: number, y: number, commit: boolean) => {
      const { width, height } = padSizeRef.current;
      if (width <= 0 || height <= 0) return;
      const s = clamp((x / width) * 100, 0, 100);
      const v = clamp((1 - y / height) * 100, 0, 100);
      emitFromHsvAlpha({ h: hsvRef.current.h, s, v }, alphaRef.current, commit, commit);
    },
    [emitFromHsvAlpha]
  );

  const svPanResponder = React.useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        onStartRef.current?.();
        padStartRef.current = {
          x: evt.nativeEvent.locationX,
          y: evt.nativeEvent.locationY,
        };
        updateSvFromPos(padStartRef.current.x, padStartRef.current.y, false);
      },
      onPanResponderMove: (_, gesture) => {
        updateSvFromPos(
          padStartRef.current.x + gesture.dx,
          padStartRef.current.y + gesture.dy,
          false
        );
      },
      onPanResponderRelease: (_, gesture) => {
        updateSvFromPos(
          padStartRef.current.x + gesture.dx,
          padStartRef.current.y + gesture.dy,
          true
        );
        onEndRef.current?.();
      },
      onPanResponderTerminate: () => {
        const formatted = formatTokenOutput(
          hsvToRgb(hsvRef.current),
          alphaRef.current,
          metaRef.current.allowAlpha
        );
        clearThrottle();
        setHexInputDefault(formatted);
        setHexInputKey((k) => k + 1);
        setRgbInputKey((k) => k + 1);
        onChangeRef.current(formatted, { commit: true });
        onEndRef.current?.();
      },
    })
  ).current;

  // Hue Slider PanResponder
  const updateHueFromPos = React.useCallback(
    (x: number, commit: boolean) => {
      const w = hueWidthRef.current;
      if (w <= GRADIENT_THUMB_SIZE) return;
      const usable = w - GRADIENT_THUMB_SIZE;
      const clampedX = clamp(x - GRADIENT_THUMB_RADIUS, 0, usable);
      const nextH = Math.round((clampedX / usable) * 360);
      emitFromHsvAlpha(
        { h: nextH % 360, s: hsvRef.current.s, v: hsvRef.current.v },
        alphaRef.current,
        commit,
        commit
      );
    },
    [emitFromHsvAlpha]
  );

  const huePanResponder = React.useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        onStartRef.current?.();
        hueStartXRef.current = evt.nativeEvent.locationX;
        updateHueFromPos(hueStartXRef.current, false);
      },
      onPanResponderMove: (_, gesture) => {
        updateHueFromPos(hueStartXRef.current + gesture.dx, false);
      },
      onPanResponderRelease: (_, gesture) => {
        updateHueFromPos(hueStartXRef.current + gesture.dx, true);
        onEndRef.current?.();
      },
      onPanResponderTerminate: () => {
        const formatted = formatTokenOutput(
          hsvToRgb(hsvRef.current),
          alphaRef.current,
          metaRef.current.allowAlpha
        );
        clearThrottle();
        setHexInputDefault(formatted);
        setHexInputKey((k) => k + 1);
        setRgbInputKey((k) => k + 1);
        onChangeRef.current(formatted, { commit: true });
        onEndRef.current?.();
      },
    })
  ).current;

  // Alpha Slider PanResponder
  const updateAlphaFromPos = React.useCallback(
    (x: number, commit: boolean) => {
      const w = alphaWidthRef.current;
      if (w <= GRADIENT_THUMB_SIZE) return;
      const usable = w - GRADIENT_THUMB_SIZE;
      const clampedX = clamp(x - GRADIENT_THUMB_RADIUS, 0, usable);
      const nextA = Math.round((clampedX / usable) * 100) / 100;
      emitFromHsvAlpha(hsvRef.current, nextA, commit, commit);
    },
    [emitFromHsvAlpha]
  );

  const alphaPanResponder = React.useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        onStartRef.current?.();
        alphaStartXRef.current = evt.nativeEvent.locationX;
        updateAlphaFromPos(alphaStartXRef.current, false);
      },
      onPanResponderMove: (_, gesture) => {
        updateAlphaFromPos(alphaStartXRef.current + gesture.dx, false);
      },
      onPanResponderRelease: (_, gesture) => {
        updateAlphaFromPos(alphaStartXRef.current + gesture.dx, true);
        onEndRef.current?.();
      },
      onPanResponderTerminate: () => {
        const formatted = formatTokenOutput(
          hsvToRgb(hsvRef.current),
          alphaRef.current,
          metaRef.current.allowAlpha
        );
        clearThrottle();
        setHexInputDefault(formatted);
        setHexInputKey((k) => k + 1);
        setRgbInputKey((k) => k + 1);
        onChangeRef.current(formatted, { commit: true });
        onEndRef.current?.();
      },
    })
  ).current;

  const handlePadLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      padSizeRef.current = { width, height };
      setPadLayout({ width, height });
    }
  };

  const handleHueLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      hueWidthRef.current = w;
      setHueWidth(w);
    }
  };

  const handleAlphaLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      alphaWidthRef.current = w;
      setAlphaWidth(w);
    }
  };

  const applyParsedColorText = (raw: string, forceRemount: boolean) => {
    const parsed = parseColorToRgba(raw);
    if (!parsed) {
      setInputError(
        meta.allowAlpha
          ? 'USA #RRGGBB, RGBA(R, G, B, A) O TRANSPARENT'
          : 'INSERISCI UN CODICE HEX VALIDO (ES. #E50914)'
      );
      return false;
    }
    if (!meta.allowAlpha && parsed.a < 1) {
      setInputError('QUESTO TOKEN NON SUPPORTA TRASPARENZA.');
      return false;
    }
    const formatted =
      meta.allowAlpha && raw.trim().toLowerCase() === 'transparent'
        ? 'transparent'
        : formatTokenOutput(parsed, meta.allowAlpha ? parsed.a : 1, meta.allowAlpha);
    lastEmittedRef.current = formatted;
    const nextHsv = rgbToHsv(parsed);
    const nextAlpha = meta.allowAlpha ? parsed.a : 1;
    hsvRef.current = nextHsv;
    alphaRef.current = nextAlpha;
    setHsv(nextHsv);
    setAlpha(nextAlpha);
    setRgbInputKey((k) => k + 1);
    setInputError(null);
    if (forceRemount) {
      setHexInputDefault(formatted);
      setHexInputKey((k) => k + 1);
    }
    clearThrottle();
    onChangeRef.current(formatted, { commit: true });
    return true;
  };

  const handleRgbChange = (channel: 'r' | 'g' | 'b', raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return;
    const currentRgb = hsvToRgb(hsvRef.current);
    const nextRgb = { ...currentRgb, [channel]: Math.round(clamp(num, 0, 255)) };
    const nextHsv = rgbToHsv(nextRgb);
    const formatted = formatTokenOutput(nextRgb, alphaRef.current, meta.allowAlpha);
    lastEmittedRef.current = formatted;
    hsvRef.current = nextHsv;
    setHsv(nextHsv);
    setHexInputDefault(formatted);
    setHexInputKey((k) => k + 1);
    setInputError(null);
    clearThrottle();
    onChangeRef.current(formatted, { commit: true });
  };

  const handleAlphaNumberChange = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return;
    const nextAlpha = clamp(num / 100, 0, 1);
    const formatted = formatTokenOutput(hsvToRgb(hsvRef.current), nextAlpha, meta.allowAlpha);
    lastEmittedRef.current = formatted;
    alphaRef.current = nextAlpha;
    setAlpha(nextAlpha);
    setHexInputDefault(formatted);
    setHexInputKey((k) => k + 1);
    setInputError(null);
    clearThrottle();
    onChangeRef.current(formatted, { commit: true });
  };

  const handleCopy = async () => {
    Haptics.selectionAsync().catch(() => {});
    try {
      await Clipboard.setStringAsync(value);
      if (!isMountedRef.current) return;
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = setTimeout(() => {
        copiedTimerRef.current = null;
        setCopied(false);
      }, 1400);
    } catch {
      if (isMountedRef.current) {
        setCopied(false);
      }
    }
  };

  const handlePaste = async () => {
    Haptics.selectionAsync().catch(() => {});
    try {
      const clip = await Clipboard.getStringAsync();
      if (clip && clip.trim()) {
        applyParsedColorText(clip.trim(), true);
      }
    } catch {
      setInputError('IMPOSSIBILE LEGGERE GLI APPUNTI.');
    }
  };

  const handleSwatchSelect = (swatchHex: string) => {
    Haptics.selectionAsync().catch(() => {});
    const parsed = parseColorToRgba(swatchHex);
    if (!parsed) return;
    emitFromHsvAlpha(rgbToHsv(parsed), alphaRef.current, true, true);
  };

  const currentRgb = hsvToRgb(hsv);
  const opaqueHex = rgbToHex(currentRgb);
  const hueHex = rgbToHex(hsvToRgb({ h: hsv.h, s: 100, v: 100 }));
  const alphaPercent = Math.round(alpha * 100);
  const currentPreviewValue = formatTokenOutput(currentRgb, alpha, meta.allowAlpha);

  const hueUsable = Math.max(0, hueWidth - GRADIENT_THUMB_SIZE);
  const hueThumbLeft = (clamp(hsv.h, 0, 360) / 360) * hueUsable;

  const alphaUsable = Math.max(0, alphaWidth - GRADIENT_THUMB_SIZE);
  const alphaThumbLeft = clamp(alpha, 0, 1) * alphaUsable;

  const svThumbLeft = (clamp(hsv.s, 0, 100) / 100) * padLayout.width;
  const svThumbTop = (1 - clamp(hsv.v, 0, 100) / 100) * padLayout.height;

  // Contextual contrast badge inside picker header
  const contrastBadge = React.useMemo(() => {
    if (!meta.contrastAgainst) return null;
    if (meta.contrastAgainst === 'primaryContrast') {
      return getContrastBadge(getContrastRatio(getContrastTextColor(opaqueHex), opaqueHex));
    }
    return getContrastBadge(
      getContrastRatio(currentPreviewValue, theme.colors[meta.contrastAgainst])
    );
  }, [meta.contrastAgainst, opaqueHex, currentPreviewValue, theme.colors]);

  const badgeColor =
    contrastBadge?.level === 'AAA' || contrastBadge?.level === 'AA'
      ? theme.colors.success
      : contrastBadge?.level === 'AA*'
        ? theme.colors.warning
        : theme.colors.error;

  const uniquePaletteSwatches = React.useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of paletteColors) {
      const hex = colorToOpaqueHex(c, '');
      if (!hex || seen.has(hex)) continue;
      seen.add(hex);
      out.push(hex);
      if (out.length >= 8) break;
    }
    return out;
  }, [paletteColors]);

  return (
    <View style={styles.pickerRoot}>
      {/* Header */}
      <View style={styles.pickerHeader}>
        <View style={styles.pickerHeaderLeft}>
          <View style={styles.pickerBigSwatch}>
            <CheckerboardPattern rows={4} cols={4} />
            <View style={[styles.tokenSwatchFill, { backgroundColor: currentPreviewValue }]} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={styles.pickerTokenTitleRow}>
              <Text
                style={[styles.pickerTokenTitle, { color: theme.colors.text }]}
                numberOfLines={1}
              >
                {meta.label}
              </Text>
              {contrastBadge && (
                <View style={[styles.tokenContrastMini, { borderColor: badgeColor }]}>
                  <Text style={[styles.tokenContrastMiniText, { color: badgeColor }]}>
                    {contrastBadge.ratioText} {contrastBadge.level}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.pickerTokenVar, { color: theme.colors.textMuted }]} numberOfLines={1}>
              {meta.tokenPath}
            </Text>
          </View>
        </View>

        {isOverridden && (
          <Pressable
            style={({ pressed }) => [
              styles.tokenResetBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onReset();
            }}
            accessibilityRole="button"
            accessibilityLabel={`RIPRISTINA ${meta.label}`}
          >
            <Ionicons name="refresh" size={18} color={theme.colors.textSecondary} />
          </Pressable>
        )}
      </View>

      <Text style={[styles.pickerDesc, { color: theme.colors.textSecondary }]}>
        {meta.description}
      </Text>

      {/* 2D Saturation / Value Pad */}
      <View
        style={[
          styles.svPad,
          { backgroundColor: hueHex, borderColor: theme.colors.border },
        ]}
        onLayout={handlePadLayout}
        {...svPanResponder.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel={`GRADIENTE SATURAZIONE E LUMINOSITÀ ${meta.label}`}
      >
        <LinearGradient
          pointerEvents="none"
          colors={['#FFFFFF', 'rgba(255, 255, 255, 0)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(0, 0, 0, 0)', '#000000']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />
        {padLayout.width > 0 && (
          <View
            pointerEvents="none"
            style={[
              styles.svThumb,
              {
                left: svThumbLeft,
                top: svThumbTop,
                backgroundColor: opaqueHex,
              },
            ]}
          >
            <View style={styles.svThumbInnerRing} />
          </View>
        )}
      </View>

      {/* Hue Slider */}
      <View style={styles.sliderGroup}>
        <View style={styles.sliderLabelRow}>
          <Text style={[styles.sliderLabel, { color: theme.colors.textMuted }]}>
            TONALITÀ (HUE)
          </Text>
          <Text style={[styles.sliderValue, { color: theme.colors.text }]}>
            {Math.round(hsv.h)}°
          </Text>
        </View>
        <View
          style={styles.gradientTouchArea}
          onLayout={handleHueLayout}
          {...huePanResponder.panHandlers}
        >
          <View pointerEvents="none" style={styles.gradientTrackWrap}>
            <LinearGradient
              colors={[...HUE_GRADIENT_COLORS]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{ flex: 1 }}
            />
          </View>
          {hueWidth > 0 && (
            <View
              pointerEvents="none"
              style={[
                styles.gradientThumb,
                { left: hueThumbLeft, backgroundColor: hueHex },
              ]}
            >
              <View style={styles.gradientThumbInnerRing} />
            </View>
          )}
        </View>
      </View>

      {/* Alpha Slider (only for alpha-enabled tokens) */}
      {meta.allowAlpha && (
        <View style={styles.sliderGroup}>
          <View style={styles.sliderLabelRow}>
            <Text style={[styles.sliderLabel, { color: theme.colors.textMuted }]}>
              OPACITÀ (ALPHA)
            </Text>
            <Text style={[styles.sliderValue, { color: theme.colors.text }]}>
              {alphaPercent}%
            </Text>
          </View>
          <View
            style={styles.gradientTouchArea}
            onLayout={handleAlphaLayout}
            {...alphaPanResponder.panHandlers}
          >
            <View pointerEvents="none" style={styles.gradientTrackWrap}>
              <CheckerboardPattern rows={2} cols={28} />
              <LinearGradient
                colors={[`rgba(${currentRgb.r}, ${currentRgb.g}, ${currentRgb.b}, 0)`, opaqueHex]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
              />
            </View>
            {alphaWidth > 0 && (
              <View
                pointerEvents="none"
                style={[
                  styles.gradientThumb,
                  { left: alphaThumbLeft, backgroundColor: currentPreviewValue },
                ]}
              >
                <View style={styles.gradientThumbInnerRing} />
              </View>
            )}
          </View>

          <View style={styles.alphaQuickRow}>
            {ALPHA_QUICK_PERCENTS.map((pct) => {
              const active = alphaPercent === pct;
              return (
                <Pressable
                  key={pct}
                  style={({ pressed }) => [
                    styles.alphaPillBtn,
                    {
                      backgroundColor: active ? theme.colors.primary : theme.colors.surface,
                      borderColor: active ? theme.colors.primary : theme.colors.border,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    emitFromHsvAlpha(hsvRef.current, pct / 100, true, true);
                  }}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={pct === 0 ? 'OPACITÀ TRASPARENTE' : `OPACITÀ ${pct}%`}
                >
                  <Text
                    style={[
                      styles.alphaPillText,
                      {
                        color: active
                          ? getContrastTextColor(theme.colors.primary)
                          : theme.colors.textSecondary,
                      },
                    ]}
                  >
                    {pct === 0 ? 'TRASP.' : `${pct}%`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {/* Direct HEX / RGBA Input + Copy / Paste (IME-safe uncontrolled) */}
      <View style={styles.sliderGroup}>
        <View style={styles.hexInputRow}>
          <View
            style={[
              styles.hexInputWrap,
              {
                backgroundColor: theme.colors.background,
                borderColor: inputError ? theme.colors.error : theme.colors.border,
              },
            ]}
          >
            <Text style={[styles.hexInputPrefix, { color: theme.colors.textMuted }]}>
              {meta.allowAlpha ? 'HEX/RGBA' : 'HEX'}
            </Text>
            <TextInput
              key={`hex-${meta.key}-${hexInputKey}`}
              defaultValue={hexInputDefault}
              onChangeText={(raw) => {
                applyParsedColorText(raw, false);
              }}
              onBlur={() => {
                if (inputError) {
                  setHexInputDefault(currentPreviewValue);
                  setHexInputKey((k) => k + 1);
                  setInputError(null);
                }
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              spellCheck={false}
              placeholder={meta.allowAlpha ? 'rgba(0,0,0,0.85)' : '#E50914'}
              placeholderTextColor={theme.colors.textMuted}
              style={[styles.hexTextInput, { color: theme.colors.text }]}
              accessibilityLabel={`VALORE COLORE ${meta.label}`}
            />
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.iconSquareBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
            onPress={handlePaste}
            accessibilityRole="button"
            accessibilityLabel="INCOLLA COLORE DAGLI APPUNTI"
          >
            <Ionicons name="clipboard-outline" size={18} color={theme.colors.text} />
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.iconSquareBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: copied ? theme.colors.success : theme.colors.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
            onPress={handleCopy}
            accessibilityRole="button"
            accessibilityLabel="COPIA VALORE COLORE"
          >
            <Ionicons
              name={copied ? 'checkmark' : 'copy-outline'}
              size={18}
              color={copied ? theme.colors.success : theme.colors.text}
            />
          </Pressable>
        </View>
        {inputError && (
          <Text style={[styles.pickerHintError, { color: theme.colors.error }]}>
            {inputError}
          </Text>
        )}
      </View>

      {/* Numeric RGB (and Alpha%) Inputs */}
      <View style={styles.rgbGrid}>
        {(['r', 'g', 'b'] as const).map((channel) => (
          <View key={`rgb-${meta.key}-${channel}-${rgbInputKey}`} style={styles.rgbField}>
            <Text style={[styles.rgbFieldLabel, { color: theme.colors.textMuted }]}>
              {channel.toUpperCase()}
            </Text>
            <TextInput
              defaultValue={String(currentRgb[channel])}
              onChangeText={(raw) => handleRgbChange(channel, raw)}
              keyboardType="number-pad"
              maxLength={3}
              selectTextOnFocus
              style={[
                styles.rgbNumberInput,
                {
                  backgroundColor: theme.colors.background,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                },
              ]}
              accessibilityLabel={`CANALE ${channel.toUpperCase()} ${meta.label}`}
            />
          </View>
        ))}
        {meta.allowAlpha && (
          <View key={`alpha-${meta.key}-${rgbInputKey}`} style={styles.rgbField}>
            <Text style={[styles.rgbFieldLabel, { color: theme.colors.textMuted }]}>A%</Text>
            <TextInput
              defaultValue={String(alphaPercent)}
              onChangeText={handleAlphaNumberChange}
              keyboardType="number-pad"
              maxLength={3}
              selectTextOnFocus
              style={[
                styles.rgbNumberInput,
                {
                  backgroundColor: theme.colors.background,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                },
              ]}
              accessibilityLabel={`OPACITÀ PERCENTUALE ${meta.label}`}
            />
          </View>
        )}
      </View>

      {/* Quick Swatches */}
      <View style={styles.swatchSection}>
        <Text style={[styles.sectionMicroLabel, { color: theme.colors.textMuted }]}>
          PALETTE RAPIDA
        </Text>
        <View style={styles.swatchGrid}>
          {QUICK_SWATCH_COLORS.map((swatch) => {
            const isSelected = opaqueHex.toUpperCase() === swatch.toUpperCase();
            return (
              <Pressable
                key={swatch}
                style={({ pressed }) => [
                  styles.swatchBtn,
                  {
                    backgroundColor: swatch,
                    borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                    transform: [{ scale: pressed ? 0.92 : 1 }],
                  },
                ]}
                onPress={() => handleSwatchSelect(swatch)}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`IMPOSTA COLORE ${swatch}`}
                accessibilityState={{ selected: isSelected }}
              >
                {isSelected && (
                  <Ionicons name="checkmark" size={16} color={getContrastTextColor(swatch)} />
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      {uniquePaletteSwatches.length > 0 && (
        <View style={styles.swatchSection}>
          <Text style={[styles.sectionMicroLabel, { color: theme.colors.textMuted }]}>
            COLORI GIÀ NEL TEMA
          </Text>
          <View style={styles.swatchGrid}>
            {uniquePaletteSwatches.map((swatch) => (
              <Pressable
                key={`theme-swatch-${swatch}`}
                style={({ pressed }) => [
                  styles.swatchBtn,
                  {
                    backgroundColor: swatch,
                    borderColor: theme.colors.border,
                    transform: [{ scale: pressed ? 0.92 : 1 }],
                  },
                ]}
                onPress={() => handleSwatchSelect(swatch)}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`RIUSA COLORE TEMA ${swatch}`}
              />
            ))}
          </View>
        </View>
      )}

      {onDone && (
        <Pressable
          style={({ pressed }) => [
            styles.doneBtn,
            { backgroundColor: theme.colors.primary, opacity: pressed ? 0.85 : 1 },
          ]}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            onDone();
          }}
          accessibilityRole="button"
          accessibilityLabel="FATTO"
        >
          <Text
            style={[
              styles.doneBtnText,
              { color: getContrastTextColor(theme.colors.primary) },
            ]}
          >
            FATTO
          </Text>
        </Pressable>
      )}
    </View>
  );
};
