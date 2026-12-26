import React from 'react';
import { View, Text, Pressable, type LayoutChangeEvent } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  CUSTOM_THEME_PRESETS,
  THEME_PALETTES,
  getContrastTextColor,
  resolveTheme,
  useTheme,
  type ThemeColors,
  type ThemeFamily,
  type ThemeMode,
} from '@/theme';
import { settingsStyles } from './settings.styles';
import { appearanceStyles as styles } from './appearance.styles';

import themeOledSvg from '../../../assets/icons/theme-oled.svg';
import themePikachuSvg from '../../../assets/icons/theme-pikachu.svg';
import themeOrchidSvg from '../../../assets/icons/theme-orchid.svg';
import themeRainbowSvg from '../../../assets/icons/theme-rainbow.svg';
import themeCustomSvg from '../../../assets/icons/theme-custom.svg';

const THEME_ICONS: Record<ThemeFamily, any> = {
  oled: themeOledSvg,
  pikachu: themePikachuSvg,
  orchid: themeOrchidSvg,
  rainbow: themeRainbowSvg,
  custom: themeCustomSvg,
};

export const THEMES = [
  { id: 'oled', icon: themeOledSvg, accessibilityLabel: 'TEMA OLED' },
  { id: 'pikachu', icon: themePikachuSvg, accessibilityLabel: 'TEMA PIKACHU' },
  { id: 'orchid', icon: themeOrchidSvg, accessibilityLabel: 'TEMA ORCHIDEA' },
  { id: 'rainbow', icon: themeRainbowSvg, accessibilityLabel: 'TEMA RAINBOW' },
];

interface UnifiedThemeCardProps {
  label: string;
  accessibilityLabel: string;
  colors: ThemeColors;
  isActive: boolean;
  mode: ThemeMode;
  cardWidth: string;
  surfaceColor: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  primaryColor: string;
  iconSource?: any;
  onPress: () => void;
  onLayout?: (e: LayoutChangeEvent) => void;
}

const UnifiedThemeCard: React.FC<UnifiedThemeCardProps> = React.memo(
  ({
    label,
    accessibilityLabel,
    colors,
    isActive,
    mode,
    cardWidth,
    surfaceColor,
    textColor,
    mutedColor,
    borderColor,
    primaryColor,
    iconSource,
    onPress,
    onLayout,
  }) => {
    const badgeContrast = getContrastTextColor(colors.primary);

    return (
      <Pressable
        onLayout={onLayout}
        style={({ pressed }) => [
          styles.paletteCard,
          {
            width: cardWidth as any,
            backgroundColor: surfaceColor,
            borderColor: isActive ? primaryColor : borderColor,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel}${isActive ? ` (ATTIVO ${mode === 'dark' ? 'DARK' : 'LIGHT'})` : ''}`}
        accessibilityState={{ selected: isActive }}
      >
        <View
          style={[
            styles.paletteMiniStage,
            { backgroundColor: colors.background, borderBottomColor: colors.border },
          ]}
        >
          <View style={styles.paletteMiniTopRow}>
            {iconSource ? (
              <Image source={iconSource} style={styles.paletteMiniIcon} contentFit="contain" />
            ) : (
              <View style={styles.palettePresetSwatches}>
                <View
                  style={[
                    styles.palettePresetSwatchDot,
                    { backgroundColor: colors.surface, zIndex: 1 },
                  ]}
                />
                <View
                  style={[
                    styles.palettePresetSwatchDot,
                    { backgroundColor: colors.accent, marginLeft: -4, zIndex: 2 },
                  ]}
                />
                <View
                  style={[
                    styles.palettePresetSwatchDot,
                    { backgroundColor: colors.primary, marginLeft: -4, zIndex: 3 },
                  ]}
                />
              </View>
            )}
            <View style={[styles.paletteMiniPill, { backgroundColor: colors.primary }]} />
          </View>

          <View style={styles.paletteMiniWireframe}>
            <View
              style={[
                styles.paletteMiniCard,
                { backgroundColor: colors.card, borderColor: colors.borderActive },
              ]}
            >
              <View style={[styles.paletteMiniDot, { backgroundColor: colors.primary }]} />
              <View style={[styles.paletteMiniBar, { backgroundColor: colors.textSecondary }]} />
            </View>
          </View>

          {isActive && (
            <View style={[styles.paletteModeBadge, { backgroundColor: colors.primary }]}>
              <Ionicons
                name={mode === 'dark' ? 'moon' : 'sunny'}
                size={8}
                color={badgeContrast}
              />
              <Text style={[styles.paletteModeBadgeText, { color: badgeContrast }]}>
                {mode === 'dark' ? 'DARK' : 'LIGHT'}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.paletteCardMeta}>
          <Text style={[styles.paletteCardName, { color: textColor }]} numberOfLines={1}>
            {label}
          </Text>
          <Text style={[styles.paletteCardHex, { color: mutedColor }]} numberOfLines={1}>
            {colors.primary.toUpperCase()}
          </Text>
        </View>
      </Pressable>
    );
  }
);

UnifiedThemeCard.displayName = 'UnifiedThemeCard';

export interface ThemeSettingsCardProps {
  columns?: 2 | 3 | 4;
  onRequestScrollToStudio?: () => void;
}

export function ThemeSettingsCard({
  columns = 3,
  onRequestScrollToStudio,
}: ThemeSettingsCardProps) {
  const {
    theme,
    family,
    mode,
    activePresetId,
    customPalettes,
    selectThemeFamily,
    selectPresetTheme,
    toggleThemeMode,
    cloneCurrentThemeToCustom,
  } = useTheme();

  const corePalettes = React.useMemo(
    () => THEME_PALETTES.filter((p) => p.id !== 'custom'),
    []
  );
  const darkPresetCount = React.useMemo(
    () => CUSTOM_THEME_PRESETS.filter((p) => p.mode === 'dark').length,
    []
  );
  const lightPresetCount = React.useMemo(
    () => CUSTOM_THEME_PRESETS.filter((p) => p.mode === 'light').length,
    []
  );
  const modePresets = React.useMemo(
    () => CUSTOM_THEME_PRESETS.filter((p) => p.mode === mode),
    [mode]
  );

  // Measure real card height once so Dark (12 cards) and Light (8 cards) occupy identical vertical height,
  // preventing any scroll offset jump or button shift when toggling Dark <-> Light.
  const [measuredCardHeight, setMeasuredCardHeight] = React.useState(106);
  const handleFirstCardLayout = React.useCallback((e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h > 60) {
      setMeasuredCardHeight((prev) => (Math.abs(prev - h) > 1 ? h : prev));
    }
  }, []);

  const maxCardCount = corePalettes.length + Math.max(darkPresetCount, lightPresetCount);
  const currentCardCount = corePalettes.length + modePresets.length;
  const maxRows = Math.ceil(maxCardCount / columns);
  const currentRows = Math.ceil(currentCardCount / columns);
  const extraRows = Math.max(0, maxRows - currentRows);
  const extraDarkCount = Math.max(0, darkPresetCount - lightPresetCount);
  const extraHintHeight =
    extraRows > 0 ? extraRows * measuredCardHeight + (extraRows - 1) * 8 : 0;
  const reservedGridHeight = maxRows * measuredCardHeight + (maxRows - 1) * 8;

  const customPreviewColors = React.useMemo(
    () => resolveTheme('custom', mode, customPalettes[mode]).colors,
    [mode, customPalettes]
  );
  const customOverrideCount = Object.keys(customPalettes[mode]).length;
  const isCustomActive = family === 'custom';

  // Exact percentage minus gap allowance so rows wrap neatly with zero rounding overflow
  const cardWidth =
    columns === 4 ? '23.2%' : columns === 3 ? '31.4%' : '48.6%';

  const handleSelectCore = (id: ThemeFamily) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    selectThemeFamily(id);
  };

  const handleSelectPreset = (presetId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    selectPresetTheme(presetId);
  };

  const handleSelectCustom = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    selectThemeFamily('custom');
    if (!isCustomActive) {
      onRequestScrollToStudio?.();
    }
  };

  const handleToggleMode = () => {
    Haptics.selectionAsync().catch(() => {});
    toggleThemeMode();
  };

  const handleCloneToCustom = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    cloneCurrentThemeToCustom();
    onRequestScrollToStudio?.();
  };

  return (
    <View
      style={[
        settingsStyles.card,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      <Text style={[settingsStyles.cardTitle, { color: theme.colors.text }]}>
        TEMI &amp; PALETTE DINAMICA
      </Text>
      <Text style={[styles.gallerySubtitle, { color: theme.colors.textSecondary }]}>
        TOCCA UN TEMA. TOCCA DI NUOVO QUELLO ATTIVO PER INVERTIRE DARK / LIGHT.
      </Text>

      {/* Mode Toggle & Clone Action Bar (pinned above grid so height changes never move it) */}
      <View style={styles.themeActionBar}>
        <Pressable
          style={({ pressed }) => [
            styles.modeToggleBtn,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
          onPress={handleToggleMode}
          accessibilityRole="button"
          accessibilityLabel={`MODALITÀ ${mode === 'dark' ? 'DARK' : 'LIGHT'}. TOCCA PER CAMBIARE.`}
        >
          <Ionicons
            name={mode === 'dark' ? 'moon' : 'sunny'}
            size={15}
            color={theme.colors.text}
          />
          <Text style={[styles.modeToggleText, { color: theme.colors.text }]}>
            MODALITÀ: {mode === 'dark' ? 'DARK' : 'LIGHT'}
          </Text>
        </Pressable>

        {!isCustomActive && (
          <Pressable
            style={({ pressed }) => [
              styles.cloneBtn,
              {
                backgroundColor: `${theme.colors.primary}20`,
                borderColor: theme.colors.primary,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
            onPress={handleCloneToCustom}
            accessibilityRole="button"
            accessibilityLabel="PERSONALIZZA COPIA DEL TEMA ATTIVO"
          >
            <Ionicons name="copy-outline" size={15} color={theme.colors.primary} />
            <Text style={[styles.cloneBtnText, { color: theme.colors.text }]}>
              PERSONALIZZA COPIA
            </Text>
          </Pressable>
        )}
      </View>

      <View style={[styles.paletteGridLockedWrap, { minHeight: reservedGridHeight }]}>
        <View style={styles.paletteGrid}>
          {corePalettes.map((palette, idx) => {
            const isActive = family === palette.id && !activePresetId;
            const previewTheme = resolveTheme(palette.id, mode);

            return (
              <UnifiedThemeCard
                key={palette.id}
                label={palette.name.split(' ')[0]}
                accessibilityLabel={`TEMA ${palette.name}`}
                colors={previewTheme.colors}
                isActive={isActive}
                mode={mode}
                cardWidth={cardWidth}
                surfaceColor={theme.colors.card}
                textColor={theme.colors.text}
                mutedColor={theme.colors.textMuted}
                borderColor={theme.colors.border}
                primaryColor={theme.colors.primary}
                iconSource={THEME_ICONS[palette.id]}
                onPress={() => handleSelectCore(palette.id)}
                onLayout={idx === 0 ? handleFirstCardLayout : undefined}
              />
            );
          })}

          {modePresets.map((preset) => {
            const isActive = family !== 'custom' && activePresetId === preset.id;

            return (
              <UnifiedThemeCard
                key={preset.id}
                label={preset.name}
                accessibilityLabel={`TEMA ${preset.name}`}
                colors={preset.colors}
                isActive={isActive}
                mode={preset.mode}
                cardWidth={cardWidth}
                surfaceColor={theme.colors.card}
                textColor={theme.colors.text}
                mutedColor={theme.colors.textMuted}
                borderColor={theme.colors.border}
                primaryColor={theme.colors.primary}
                onPress={() => handleSelectPreset(preset.id)}
              />
            );
          })}
        </View>

        {extraRows > 0 && extraDarkCount > 0 && (
          <Pressable
            style={({ pressed }) => [
              styles.lightExtraHint,
              {
                height: extraHintHeight,
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
            onPress={handleToggleMode}
            accessibilityRole="button"
            accessibilityLabel={`PASSA A MODALITÀ DARK PER VEDERE ALTRI ${extraDarkCount} TEMI`}
          >
            <Ionicons name="moon-outline" size={14} color={theme.colors.textMuted} />
            <Text style={[styles.lightExtraHintText, { color: theme.colors.textMuted }]}>
              +{extraDarkCount} TEMI IN MODALITÀ DARK
            </Text>
          </Pressable>
        )}
      </View>

      {/* Full-width Custom Theme Card */}
      <Pressable
        style={({ pressed }) => [
          styles.customFullCard,
          !isCustomActive && styles.customFullCardDashed,
          {
            backgroundColor: isCustomActive ? theme.colors.focusCard : theme.colors.card,
            borderColor: isCustomActive ? theme.colors.primary : theme.colors.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
        onPress={handleSelectCustom}
        accessibilityRole="button"
        accessibilityLabel={`TEMA PERSONALIZZATO (${isCustomActive ? `ATTIVO ${mode.toUpperCase()}` : 'APRI STUDIO'})`}
        accessibilityState={{ selected: isCustomActive }}
      >
        <View style={styles.customFullLeft}>
          <View
            style={[
              styles.customFullIconBox,
              {
                backgroundColor: customPreviewColors.background,
                borderColor: customPreviewColors.border,
              },
            ]}
          >
            <Image
              source={THEME_ICONS.custom}
              style={styles.customFullIcon}
              contentFit="contain"
            />
          </View>
          <View style={styles.customFullTextCol}>
            <View style={styles.customFullTitleRow}>
              <Text style={[styles.customFullTitle, { color: theme.colors.text }]} numberOfLines={1}>
                PERSONALIZZATO
              </Text>
              {isCustomActive && (
                <View
                  style={[
                    styles.paletteModeBadge,
                    { position: 'relative', top: 0, right: 0, backgroundColor: theme.colors.primary },
                  ]}
                >
                  <Ionicons
                    name={mode === 'dark' ? 'moon' : 'sunny'}
                    size={8}
                    color={getContrastTextColor(theme.colors.primary)}
                  />
                  <Text
                    style={[
                      styles.paletteModeBadgeText,
                      { color: getContrastTextColor(theme.colors.primary) },
                    ]}
                  >
                    {mode === 'dark' ? 'DARK' : 'LIGHT'}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.customFullSub, { color: theme.colors.textMuted }]} numberOfLines={1}>
              {customOverrideCount > 0
                ? `${customOverrideCount} TOKEN PERSONALIZZATI • ${customPreviewColors.primary.toUpperCase()}`
                : `STUDIO 19 COLORI • ${customPreviewColors.primary.toUpperCase()}`}
            </Text>
          </View>
        </View>

        <View style={styles.customFullRight}>
          <View style={styles.customSwatchStrip}>
            <View style={[styles.customMiniSwatch, { backgroundColor: customPreviewColors.background }]} />
            <View style={[styles.customMiniSwatch, { backgroundColor: customPreviewColors.surface }]} />
            <View style={[styles.customMiniSwatch, { backgroundColor: customPreviewColors.accent }]} />
            <View style={[styles.customMiniSwatch, { backgroundColor: customPreviewColors.primary }]} />
          </View>
          <Ionicons
            name={isCustomActive ? 'chevron-down' : 'chevron-forward'}
            size={16}
            color={isCustomActive ? theme.colors.primary : theme.colors.textMuted}
          />
        </View>
      </Pressable>
    </View>
  );
}
