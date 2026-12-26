import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ConfirmModal } from '@/components/ConfirmModal';
import {
  CUSTOM_THEME_PRESETS,
  MAX_CUSTOM_THEMES,
  THEME_PALETTES,
  getContrastTextColor,
  getCustomThemePresetById,
  getUserCustomThemeById,
  resolveTheme,
  useTheme,
  type CustomThemeEntry,
  type CustomThemePreset,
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
  isSingleMode?: boolean;
  cardWidth: string;
  surfaceColor: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  primaryColor: string;
  iconSource?: any;
  onPress: () => void;
}

const UnifiedThemeCard: React.FC<UnifiedThemeCardProps> = React.memo(
  ({
    label,
    accessibilityLabel,
    colors,
    isActive,
    mode,
    isSingleMode = false,
    cardWidth,
    surfaceColor,
    textColor,
    mutedColor,
    borderColor,
    primaryColor,
    iconSource,
    onPress,
  }) => {
    const badgeContrast = getContrastTextColor(colors.primary);

    return (
      <Pressable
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
        accessibilityLabel={`${accessibilityLabel}${isSingleMode ? ` (SOLO ${mode === 'dark' ? 'DARK' : 'LIGHT'})` : ''}${isActive ? ` (ATTIVO ${mode === 'dark' ? 'DARK' : 'LIGHT'})` : ''}`}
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

          {isActive ? (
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
          ) : isSingleMode ? (
            <View
              style={[
                styles.paletteSingleModeIcon,
                { backgroundColor: `${colors.surface}E6`, borderColor: colors.border },
              ]}
            >
              <Ionicons
                name={mode === 'dark' ? 'moon' : 'sunny'}
                size={9}
                color={colors.textSecondary}
              />
            </View>
          ) : null}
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
  isStudioOpen?: boolean;
  onRequestScrollToStudio?: () => void;
  onOpenCustomStudio?: () => void;
  onCloseStudio?: () => void;
  onOpenCreateTheme?: () => void;
  onEditCustomTheme?: (entry: CustomThemeEntry) => void;
  onDeleteCustomTheme?: (id: string) => void;
}

export function ThemeSettingsCard({
  columns = 3,
  isStudioOpen = false,
  onRequestScrollToStudio,
  onOpenCustomStudio,
  onCloseStudio,
  onOpenCreateTheme,
  onEditCustomTheme,
  onDeleteCustomTheme,
}: ThemeSettingsCardProps) {
  const {
    theme,
    family,
    mode,
    activePresetId,
    customPalettes,
    customThemes,
    selectThemeFamily,
    selectPresetTheme,
    selectCustomTheme,
    deleteCustomTheme,
    toggleThemeMode,
    cloneCurrentThemeToCustom,
  } = useTheme();

  const [themePendingDelete, setThemePendingDelete] = React.useState<CustomThemeEntry | null>(
    null
  );

  const corePalettes = React.useMemo(
    () => THEME_PALETTES.filter((p) => p.id !== 'custom'),
    []
  );

  // Build a stable, always-visible gallery with constant card count (14 cards total):
  // - 4 core themes (dual-mode)
  // - 2 paired preset slots (reflecting current mode, toggling on repeat tap)
  // - 6 dark-only presets (always visible; repeat tap is a no-op)
  // - 2 light-only presets (always visible; repeat tap is a no-op)
  const galleryPresets = React.useMemo<CustomThemePreset[]>(() => {
    const seenPairs = new Set<string>();
    const paired: CustomThemePreset[] = [];
    const darkOnly: CustomThemePreset[] = [];
    const lightOnly: CustomThemePreset[] = [];

    for (const preset of CUSTOM_THEME_PRESETS) {
      if (preset.pairedPresetId) {
        const pairKey = [preset.id, preset.pairedPresetId].sort().join('::');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        const counterpart = getCustomThemePresetById(preset.pairedPresetId);
        const preferred =
          preset.mode === mode
            ? preset
            : counterpart && counterpart.mode === mode
              ? counterpart
              : preset;
        paired.push(preferred);
      } else if (preset.mode === 'dark') {
        darkOnly.push(preset);
      } else {
        lightOnly.push(preset);
      }
    }

    return [...paired, ...darkOnly, ...lightOnly];
  }, [mode]);

  const activeCuratedPreset = React.useMemo(
    () =>
      family !== 'custom' && activePresetId
        ? getCustomThemePresetById(activePresetId)
        : undefined,
    [family, activePresetId]
  );
  const activeUserTheme = React.useMemo(
    () =>
      family !== 'custom' && activePresetId && !activeCuratedPreset
        ? getUserCustomThemeById(customThemes, activePresetId)
        : undefined,
    [family, activePresetId, activeCuratedPreset, customThemes]
  );
  const isSingleModePreset = Boolean(
    (activeCuratedPreset && !activeCuratedPreset.pairedPresetId) || activeUserTheme
  );

  const customPreviewColors = React.useMemo(
    () => resolveTheme('custom', mode, customPalettes[mode]).colors,
    [mode, customPalettes]
  );
  const customOverrideCount = Object.keys(customPalettes[mode]).length;
  const isCustomActive = family === 'custom';
  const isLimitReached = customThemes.length >= MAX_CUSTOM_THEMES;

  // Exact percentage minus gap allowance so rows wrap neatly with zero rounding overflow
  const cardWidth =
    columns === 4 ? '23.2%' : columns === 3 ? '31.4%' : '48.6%';
  // Wider cards for user-created themes so MODIFICA + ELIMINA buttons keep >=44dp touch targets cleanly
  const userThemeCardWidth = columns === 4 ? '31.8%' : '48.6%';

  const handleSelectCore = (id: ThemeFamily) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onCloseStudio?.();
    selectThemeFamily(id);
  };

  const handleSelectPreset = (preset: CustomThemePreset) => {
    const isAlreadyActive = family !== 'custom' && activePresetId === preset.id;
    // Unpaired preset already active: deliberate no-op (no fallback to default OLED, no haptic change).
    if (isAlreadyActive && !preset.pairedPresetId) {
      onCloseStudio?.();
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onCloseStudio?.();
    selectPresetTheme(preset.id);
  };

  const handleSelectUserTheme = (entry: CustomThemeEntry) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onCloseStudio?.();
    selectCustomTheme(entry.id);
  };

  const handleEditUserTheme = (entry: CustomThemeEntry) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    selectCustomTheme(entry.id);
    onEditCustomTheme?.(entry);
    onRequestScrollToStudio?.();
  };

  const handleSelectCustom = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    selectThemeFamily('custom');
    onOpenCustomStudio?.();
    onRequestScrollToStudio?.();
  };

  const handleToggleMode = () => {
    if (isSingleModePreset) return;
    Haptics.selectionAsync().catch(() => {});
    toggleThemeMode();
  };

  const handleCloneToCustom = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    cloneCurrentThemeToCustom();
    onOpenCustomStudio?.();
    onRequestScrollToStudio?.();
  };

  const handleConfirmDelete = () => {
    if (!themePendingDelete) return;
    const targetId = themePendingDelete.id;
    setThemePendingDelete(null);
    deleteCustomTheme(targetId);
    onDeleteCustomTheme?.(targetId);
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
        TOCCA UN TEMA. I TEMI CON DOPPIA VARIANTE SI INVERTONO DARK / LIGHT AL SECONDO TOCCO.
      </Text>

      {/* Mode Toggle & Action Bar */}
      <View style={styles.themeActionBar}>
        <Pressable
          style={({ pressed }) => [
            styles.modeToggleBtn,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              opacity: isSingleModePreset ? 0.6 : pressed ? 0.8 : 1,
            },
          ]}
          onPress={handleToggleMode}
          disabled={isSingleModePreset}
          accessibilityRole="button"
          accessibilityState={{ disabled: isSingleModePreset }}
          accessibilityLabel={
            isSingleModePreset
              ? `QUESTO TEMA È DISPONIBILE SOLO IN MODALITÀ ${mode === 'dark' ? 'DARK' : 'LIGHT'}`
              : `MODALITÀ ${mode === 'dark' ? 'DARK' : 'LIGHT'}. TOCCA PER CAMBIARE.`
          }
        >
          <Ionicons
            name={mode === 'dark' ? 'moon' : 'sunny'}
            size={15}
            color={isSingleModePreset ? theme.colors.textMuted : theme.colors.text}
          />
          <Text
            style={[
              styles.modeToggleText,
              { color: isSingleModePreset ? theme.colors.textMuted : theme.colors.text },
            ]}
          >
            {isSingleModePreset
              ? `SOLO ${mode === 'dark' ? 'DARK' : 'LIGHT'}`
              : `MODALITÀ: ${mode === 'dark' ? 'DARK' : 'LIGHT'}`}
          </Text>
        </Pressable>

        {activeUserTheme ? (
          <Pressable
            style={({ pressed }) => [
              styles.cloneBtn,
              {
                backgroundColor: `${theme.colors.primary}20`,
                borderColor: theme.colors.primary,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
            onPress={() => handleEditUserTheme(activeUserTheme)}
            accessibilityRole="button"
            accessibilityLabel={`MODIFICA TEMA ${activeUserTheme.name}`}
          >
            <Ionicons name="create-outline" size={15} color={theme.colors.primary} />
            <Text style={[styles.cloneBtnText, { color: theme.colors.text }]}>
              MODIFICA TEMA
            </Text>
          </Pressable>
        ) : !isCustomActive ? (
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
        ) : null}
      </View>

      {/* Curated 14-Card Gallery */}
      <View style={styles.paletteGrid}>
        {corePalettes.map((palette) => {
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
            />
          );
        })}

        {galleryPresets.map((preset) => {
          const isActive = family !== 'custom' && activePresetId === preset.id;
          const isSingleMode = !preset.pairedPresetId;

          return (
            <UnifiedThemeCard
              key={
                preset.pairedPresetId
                  ? [preset.id, preset.pairedPresetId].sort().join('::')
                  : preset.id
              }
              label={preset.name}
              accessibilityLabel={`TEMA ${preset.name}`}
              colors={preset.colors}
              isActive={isActive}
              mode={preset.mode}
              isSingleMode={isSingleMode}
              cardWidth={cardWidth}
              surfaceColor={theme.colors.card}
              textColor={theme.colors.text}
              mutedColor={theme.colors.textMuted}
              borderColor={theme.colors.border}
              primaryColor={theme.colors.primary}
              onPress={() => handleSelectPreset(preset)}
            />
          );
        })}
      </View>

      {/* User-Created Additional Themes Section (Synced with KuroTV_S & KuroTV_D) */}
      <View
        style={[
          styles.customThemesSection,
          { borderTopColor: theme.colors.border },
        ]}
      >
        <View style={styles.customThemesHeader}>
          <View style={styles.customThemesTitleCol}>
            <Text style={[styles.customThemesTitle, { color: theme.colors.text }]}>
              TEMI AGGIUNTIVI CREATI ({customThemes.length} / {MAX_CUSTOM_THEMES})
            </Text>
            <Text style={[styles.customThemesSub, { color: theme.colors.textMuted }]}>
              SINCRONIZZATI CON KUROSYNC SU TUTTI I DISPOSITIVI
            </Text>
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.newThemeBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: isLimitReached ? theme.colors.border : theme.colors.success,
                opacity: isLimitReached ? 0.5 : pressed ? 0.8 : 1,
              },
            ]}
            onPress={() => {
              if (isLimitReached) return;
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onOpenCreateTheme?.();
            }}
            disabled={isLimitReached}
            accessibilityRole="button"
            accessibilityState={{ disabled: isLimitReached }}
            accessibilityLabel="CREA NUOVO TEMA"
          >
            <Ionicons
              name="add"
              size={16}
              color={isLimitReached ? theme.colors.textMuted : theme.colors.success}
            />
            <Text
              style={[
                styles.newThemeBtnText,
                { color: isLimitReached ? theme.colors.textMuted : theme.colors.text },
              ]}
            >
              + NUOVO TEMA
            </Text>
          </Pressable>
        </View>

        {customThemes.length === 0 ? (
          <View
            style={[
              styles.customThemesEmptyBox,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text style={[styles.customThemesEmptyText, { color: theme.colors.textMuted }]}>
              NESSUN TEMA AGGIUNTIVO CREATO. AGGIUNGI IL TUO PRIMO TEMA PERSONALIZZATO O CREANE UNO DALLA CONSOLE WEB.
            </Text>
          </View>
        ) : (
          <View style={styles.paletteGrid}>
            {customThemes.map((entry) => {
              const isActive = family !== 'custom' && activePresetId === entry.id;
              const badgeContrast = getContrastTextColor(entry.colors.primary);

              return (
                <View
                  key={entry.id}
                  style={[
                    styles.userThemeCard,
                    {
                      width: userThemeCardWidth as any,
                      backgroundColor: theme.colors.card,
                      borderColor: isActive ? theme.colors.primary : theme.colors.border,
                    },
                  ]}
                >
                  <Pressable
                    style={({ pressed }) => [
                      styles.userThemeSelectArea,
                      { opacity: pressed ? 0.85 : 1 },
                    ]}
                    onPress={() => handleSelectUserTheme(entry)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={`TEMA AGGIUNTIVO ${entry.name} (${entry.mode.toUpperCase()})${isActive ? ' ATTIVO' : ''}`}
                  >
                    <View
                      style={[
                        styles.paletteMiniStage,
                        {
                          backgroundColor: entry.colors.background,
                          borderBottomColor: entry.colors.border,
                        },
                      ]}
                    >
                      <View style={styles.paletteMiniTopRow}>
                        <View style={styles.palettePresetSwatches}>
                          <View
                            style={[
                              styles.palettePresetSwatchDot,
                              { backgroundColor: entry.colors.surface, zIndex: 1 },
                            ]}
                          />
                          <View
                            style={[
                              styles.palettePresetSwatchDot,
                              { backgroundColor: entry.colors.accent, marginLeft: -4, zIndex: 2 },
                            ]}
                          />
                          <View
                            style={[
                              styles.palettePresetSwatchDot,
                              { backgroundColor: entry.colors.primary, marginLeft: -4, zIndex: 3 },
                            ]}
                          />
                        </View>

                        <View
                          style={[
                            styles.paletteModeBadge,
                            {
                              position: 'relative',
                              top: 0,
                              right: 0,
                              backgroundColor: isActive
                                ? entry.colors.primary
                                : entry.colors.surface,
                            },
                          ]}
                        >
                          <Ionicons
                            name={entry.mode === 'dark' ? 'moon' : 'sunny'}
                            size={8}
                            color={isActive ? badgeContrast : entry.colors.textSecondary}
                          />
                          <Text
                            style={[
                              styles.paletteModeBadgeText,
                              { color: isActive ? badgeContrast : entry.colors.textSecondary },
                            ]}
                          >
                            {entry.mode === 'dark' ? 'DARK' : 'LIGHT'}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.paletteMiniWireframe}>
                        <View
                          style={[
                            styles.paletteMiniCard,
                            {
                              backgroundColor: entry.colors.card,
                              borderColor: entry.colors.borderActive,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.paletteMiniDot,
                              { backgroundColor: entry.colors.primary },
                            ]}
                          />
                          <View
                            style={[
                              styles.paletteMiniBar,
                              { backgroundColor: entry.colors.textSecondary },
                            ]}
                          />
                        </View>
                      </View>
                    </View>

                    <View style={styles.paletteCardMeta}>
                      <Text
                        style={[styles.paletteCardName, { color: theme.colors.text }]}
                        numberOfLines={1}
                      >
                        {entry.name}
                      </Text>
                      <Text
                        style={[styles.paletteCardHex, { color: theme.colors.textMuted }]}
                        numberOfLines={1}
                      >
                        {entry.colors.primary.toUpperCase()}
                      </Text>
                    </View>
                  </Pressable>

                  <View
                    style={[
                      styles.userThemeActionsRow,
                      { borderTopColor: theme.colors.border },
                    ]}
                  >
                    <Pressable
                      style={({ pressed }) => [
                        styles.userThemeEditBtn,
                        {
                          borderRightColor: theme.colors.border,
                          opacity: pressed ? 0.7 : 1,
                        },
                      ]}
                      onPress={() => handleEditUserTheme(entry)}
                      accessibilityRole="button"
                      accessibilityLabel={`MODIFICA TEMA ${entry.name}`}
                    >
                      <Ionicons name="create-outline" size={14} color={theme.colors.primary} />
                      <Text
                        style={[styles.userThemeActionText, { color: theme.colors.primary }]}
                        numberOfLines={1}
                      >
                        MODIFICA
                      </Text>
                    </Pressable>

                    <Pressable
                      style={({ pressed }) => [
                        styles.userThemeDeleteBtn,
                        { opacity: pressed ? 0.7 : 1 },
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setThemePendingDelete(entry);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`ELIMINA TEMA ${entry.name}`}
                    >
                      <Ionicons name="trash-outline" size={15} color={theme.colors.error} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Full-width Custom Theme Scratchpad Card */}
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
            name={isStudioOpen && isCustomActive ? 'chevron-down' : 'chevron-forward'}
            size={16}
            color={isCustomActive ? theme.colors.primary : theme.colors.textMuted}
          />
        </View>
      </Pressable>

      {/* Delete Custom Theme ConfirmModal (AGENTS.md §1.4) */}
      <ConfirmModal
        visible={Boolean(themePendingDelete)}
        title="ELIMINA TEMA AGGIUNTIVO"
        message={`VUOI ELIMINARE "${themePendingDelete?.name || ''}"? LA RIMOZIONE VERRÀ SINCRONIZZATA CON KUROSYNC SU TUTTI I DISPOSITIVI.`}
        icon="trash-outline"
        iconColor={theme.colors.error}
        confirmText="ELIMINA"
        confirmColor={theme.colors.error}
        cancelText="ANNULLA"
        onConfirm={handleConfirmDelete}
        onCancel={() => setThemePendingDelete(null)}
      />
    </View>
  );
}
