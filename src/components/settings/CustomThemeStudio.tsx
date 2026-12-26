import React from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ConfirmModal } from '@/components/ConfirmModal';
import {
  THEME_TOKEN_GROUPS,
  THEME_TOKEN_META,
  deriveAccentTokens,
  getContrastBadge,
  getContrastRatio,
  getContrastTextColor,
  useTheme,
  type ThemeTokenGroupId,
  type ThemeTokenKey,
} from '@/theme';
import { CheckerboardPattern, ColorPickerPanel } from './ColorPickerPanel';
import { ColorPickerBottomSheet } from './ColorPickerBottomSheet';
import { JsonPaletteModal } from './JsonPaletteModal';
import { appearanceStyles as styles } from './appearance.styles';

type FilterGroup = 'all' | ThemeTokenGroupId;

export interface CustomThemeStudioProps {
  /** When true (tablet landscape), renders the picker inline side-by-side instead of a bottom sheet. */
  isMasterDetail?: boolean;
  onPickerInteractionStart?: () => void;
  onPickerInteractionEnd?: () => void;
}

export const CustomThemeStudio: React.FC<CustomThemeStudioProps> = ({
  isMasterDetail = false,
  onPickerInteractionStart,
  onPickerInteractionEnd,
}) => {
  const {
    theme,
    mode,
    customColors,
    setCustomToken,
    commitCustomPalette,
    setCustomPalette,
    resetCustomToken,
    resetCustomPalette,
  } = useTheme();

  const [selectedTokenKey, setSelectedTokenKey] = React.useState<ThemeTokenKey>('primary');
  const [activeGroup, setActiveGroup] = React.useState<FilterGroup>('all');
  const [isPickerSheetOpen, setIsPickerSheetOpen] = React.useState(false);
  const [isJsonModalOpen, setIsJsonModalOpen] = React.useState(false);
  const [showResetConfirm, setShowResetConfirm] = React.useState(false);

  const primaryContrast = getContrastTextColor(theme.colors.primary);
  const overriddenKeys = React.useMemo(
    () => new Set(Object.keys(customColors) as ThemeTokenKey[]),
    [customColors]
  );

  const filteredTokens = React.useMemo(() => {
    if (activeGroup === 'all') return THEME_TOKEN_META;
    return THEME_TOKEN_META.filter((token) => token.group === activeGroup);
  }, [activeGroup]);

  const selectedMeta = React.useMemo(
    () =>
      THEME_TOKEN_META.find((token) => token.key === selectedTokenKey) ?? THEME_TOKEN_META[0],
    [selectedTokenKey]
  );

  const paletteColors = React.useMemo(
    () => [
      theme.colors.primary,
      theme.colors.accent,
      theme.colors.background,
      theme.colors.card,
      theme.colors.surface,
      theme.colors.border,
      theme.colors.text,
      theme.colors.success,
    ],
    [theme.colors]
  );

  const handleAutoDerive = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const derived = deriveAccentTokens(theme.colors.primary, mode);
    setCustomPalette(
      {
        ...customColors,
        ...derived,
      },
      mode
    );
  };

  const handleTokenPress = (key: ThemeTokenKey) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedTokenKey(key);
    if (!isMasterDetail) {
      setIsPickerSheetOpen(true);
    }
  };

  const getTokenContrastBadge = (tokenKey: ThemeTokenKey) => {
    const meta = THEME_TOKEN_META.find((t) => t.key === tokenKey);
    if (!meta?.contrastAgainst) return null;
    if (meta.contrastAgainst === 'primaryContrast') {
      const ratio = getContrastRatio(
        getContrastTextColor(theme.colors.primary),
        theme.colors.primary
      );
      return getContrastBadge(ratio);
    }
    return getContrastBadge(
      getContrastRatio(theme.colors[tokenKey], theme.colors[meta.contrastAgainst])
    );
  };

  const isResetDisabled = overriddenKeys.size === 0;

  return (
    <View
      style={[
        styles.studioCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.primary,
        },
      ]}
    >
      {/* Header & Quick Actions */}
      <View style={styles.studioHeader}>
        <View style={{ gap: 4 }}>
          <View style={styles.studioTitleRow}>
            <Text style={[styles.studioTitle, { color: theme.colors.text }]}>
              STUDIO PERSONALIZZATO
            </Text>
            <View style={[styles.studioModePill, { backgroundColor: theme.colors.primary }]}>
              <Ionicons
                name={mode === 'dark' ? 'moon' : 'sunny'}
                size={10}
                color={primaryContrast}
              />
              <Text style={[styles.studioModePillText, { color: primaryContrast }]}>
                {mode === 'dark' ? 'MODIFICA DARK' : 'MODIFICA LIGHT'}
              </Text>
            </View>
          </View>
          <Text style={[styles.studioSubtitle, { color: theme.colors.textSecondary }]}>
            {overriddenKeys.size} / {THEME_TOKEN_META.length} TOKEN PERSONALIZZATI •{' '}
            {isMasterDetail ? 'SELEZIONA UNA VOCE PER MODIFICARLA' : 'TOCCA UN COLORE PER APRIRE L’EDITOR'}
          </Text>
        </View>

        <View style={styles.studioActionsRow}>
          <Pressable
            style={({ pressed }) => [
              styles.studioActionBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
            onPress={handleAutoDerive}
            accessibilityRole="button"
            accessibilityLabel="AUTO-DERIVA ACCENTI DAL PRIMARIO"
          >
            <Ionicons name="sparkles-outline" size={14} color={theme.colors.primary} />
            <Text style={[styles.studioActionBtnText, { color: theme.colors.text }]}>
              AUTO-DERIVA
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.studioActionBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setIsJsonModalOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="IMPORTA O ESPORTA JSON"
          >
            <Ionicons name="code-slash-outline" size={14} color={theme.colors.text} />
            <Text style={[styles.studioActionBtnText, { color: theme.colors.text }]}>JSON</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.studioActionBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: isResetDisabled ? theme.colors.border : theme.colors.error,
                opacity: isResetDisabled ? 0.45 : pressed ? 0.8 : 1,
              },
            ]}
            onPress={() => {
              if (isResetDisabled) return;
              Haptics.selectionAsync().catch(() => {});
              setShowResetConfirm(true);
            }}
            disabled={isResetDisabled}
            accessibilityRole="button"
            accessibilityLabel="RIPRISTINA TUTTI I COLORI PERSONALIZZATI"
          >
            <Ionicons name="refresh" size={14} color={theme.colors.error} />
            <Text style={[styles.studioActionBtnText, { color: theme.colors.error }]}>RESET</Text>
          </Pressable>
        </View>
      </View>

      {/* Body: Token List (+ docked ColorPickerPanel on tablet landscape) */}
      <View style={[styles.studioBody, isMasterDetail && styles.studioBodyWide]}>
        <View style={styles.tokenListPane}>
          {/* Horizontal Group Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.groupTabsContent}
          >
            <Pressable
              style={[
                styles.groupTab,
                {
                  backgroundColor:
                    activeGroup === 'all' ? theme.colors.primary : theme.colors.card,
                  borderColor:
                    activeGroup === 'all' ? theme.colors.primary : theme.colors.border,
                },
              ]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setActiveGroup('all');
              }}
              hitSlop={4}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeGroup === 'all' }}
            >
              <Text
                style={[
                  styles.groupTabText,
                  {
                    color:
                      activeGroup === 'all' ? primaryContrast : theme.colors.textSecondary,
                  },
                ]}
              >
                TUTTI ({THEME_TOKEN_META.length})
              </Text>
            </Pressable>

            {THEME_TOKEN_GROUPS.map((group) => {
              const count = THEME_TOKEN_META.filter((t) => t.group === group.id).length;
              const isSelected = activeGroup === group.id;
              return (
                <Pressable
                  key={group.id}
                  style={[
                    styles.groupTab,
                    {
                      backgroundColor: isSelected ? theme.colors.primary : theme.colors.card,
                      borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                    },
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setActiveGroup(group.id);
                  }}
                  hitSlop={4}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text
                    style={[
                      styles.groupTabText,
                      {
                        color: isSelected ? primaryContrast : theme.colors.textSecondary,
                      },
                    ]}
                  >
                    {group.shortLabel} ({count})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Flat Token List (no nested vertical ScrollView) */}
          <View style={styles.tokenRowsList}>
            {filteredTokens.map((token) => {
              const tokenValue = theme.colors[token.key];
              const isSelected = isMasterDetail && selectedMeta.key === token.key;
              const isOverridden = overriddenKeys.has(token.key);
              const contrastBadge = getTokenContrastBadge(token.key);
              const badgeColor =
                contrastBadge?.level === 'AAA' || contrastBadge?.level === 'AA'
                  ? theme.colors.success
                  : contrastBadge?.level === 'AA*'
                    ? theme.colors.warning
                    : theme.colors.error;

              return (
                <View key={token.key} style={styles.tokenRowWrap}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.tokenRow,
                      {
                        backgroundColor: isSelected ? theme.colors.focusCard : theme.colors.card,
                        borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                    onPress={() => handleTokenPress(token.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`${token.label}: ${tokenValue}${isOverridden ? ' (PERSONALIZZATO)' : ''}`}
                  >
                    <View style={styles.tokenRowLeft}>
                      <View style={styles.tokenSwatch}>
                        <CheckerboardPattern rows={3} cols={3} />
                        <View
                          style={[styles.tokenSwatchFill, { backgroundColor: tokenValue }]}
                        />
                      </View>
                      <View style={styles.tokenTextGroup}>
                        <View style={styles.tokenLabelLine}>
                          <Text
                            style={[styles.tokenLabel, { color: theme.colors.text }]}
                            numberOfLines={1}
                          >
                            {token.label}
                          </Text>
                          {isOverridden && (
                            <View
                              style={[
                                styles.tokenModifiedDot,
                                { backgroundColor: theme.colors.primary },
                              ]}
                            />
                          )}
                        </View>
                        <Text
                          style={[styles.tokenPath, { color: theme.colors.textMuted }]}
                          numberOfLines={1}
                        >
                          {token.tokenPath}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.tokenRowRight}>
                      {contrastBadge && (
                        <View style={[styles.tokenContrastMini, { borderColor: badgeColor }]}>
                          <Text style={[styles.tokenContrastMiniText, { color: badgeColor }]}>
                            {contrastBadge.level}
                          </Text>
                        </View>
                      )}
                      <Text
                        style={[styles.tokenValueChip, { color: theme.colors.textSecondary }]}
                        numberOfLines={1}
                      >
                        {tokenValue.toUpperCase()}
                      </Text>
                    </View>
                  </Pressable>

                  {isOverridden && (
                    <Pressable
                      style={({ pressed }) => [
                        styles.tokenResetBtn,
                        {
                          backgroundColor: theme.colors.card,
                          borderColor: theme.colors.border,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        resetCustomToken(token.key);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`RIPRISTINA ${token.label}`}
                    >
                      <Ionicons name="refresh" size={17} color={theme.colors.textSecondary} />
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        </View>

        {/* Tablet Landscape: docked ColorPickerPanel */}
        {isMasterDetail && (
          <View
            style={[
              styles.dockedPickerPane,
              { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
            ]}
          >
            <ColorPickerPanel
              meta={selectedMeta}
              value={theme.colors[selectedMeta.key]}
              isOverridden={overriddenKeys.has(selectedMeta.key)}
              paletteColors={paletteColors}
              theme={theme}
              onChange={(nextVal, options) => setCustomToken(selectedMeta.key, nextVal, options)}
              onCommit={commitCustomPalette}
              onReset={() => resetCustomToken(selectedMeta.key)}
              onInteractionStart={onPickerInteractionStart}
              onInteractionEnd={onPickerInteractionEnd}
            />
          </View>
        )}
      </View>

      {/* Smartphone & Tablet Portrait: Color Picker Bottom Sheet */}
      {!isMasterDetail && (
        <ColorPickerBottomSheet
          visible={isPickerSheetOpen}
          meta={selectedMeta}
          value={theme.colors[selectedMeta.key]}
          isOverridden={overriddenKeys.has(selectedMeta.key)}
          paletteColors={paletteColors}
          theme={theme}
          onChange={(nextVal, options) => setCustomToken(selectedMeta.key, nextVal, options)}
          onCommit={commitCustomPalette}
          onReset={() => resetCustomToken(selectedMeta.key)}
          onClose={() => setIsPickerSheetOpen(false)}
        />
      )}

      {/* JSON Import / Export Bottom Sheet */}
      <JsonPaletteModal
        visible={isJsonModalOpen}
        mode={mode}
        colors={theme.colors}
        theme={theme}
        onImport={(sanitized, targetMode) => setCustomPalette(sanitized, targetMode)}
        onClose={() => setIsJsonModalOpen(false)}
      />

      {/* Reset All ConfirmModal (AGENTS.md §1.4 - no Alert.alert) */}
      <ConfirmModal
        visible={showResetConfirm}
        title="RIPRISTINA TEMA PERSONALIZZATO"
        message={`VUOI AZZERARE TUTTI I COLORI PERSONALIZZATI DELLA MODALITÀ ${mode === 'dark' ? 'DARK' : 'LIGHT'} E TORNARE AI VALORI PREDEFINITI?`}
        icon="refresh-outline"
        iconColor={theme.colors.error}
        confirmText="RIPRISTINA"
        confirmColor={theme.colors.error}
        cancelText="ANNULLA"
        onConfirm={() => {
          resetCustomPalette(mode);
          setShowResetConfirm(false);
        }}
        onCancel={() => setShowResetConfirm(false)}
      />
    </View>
  );
};
