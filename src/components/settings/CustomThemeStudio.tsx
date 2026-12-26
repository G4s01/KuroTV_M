import React from 'react';
import { View, Text, Pressable, ScrollView, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ConfirmModal } from '@/components/ConfirmModal';
import {
  DEFAULT_LIGHT_COLORS,
  DEFAULT_OLED_COLORS,
  THEME_TOKEN_GROUPS,
  THEME_TOKEN_META,
  deriveAccentTokens,
  getContrastBadge,
  getContrastRatio,
  getContrastTextColor,
  sanitizeCustomThemeName,
  useTheme,
  type CustomThemeEntry,
  type ThemeColors,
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
  /** When set, edits this user-created theme instead of the global `customPalettes` scratchpad. */
  editingCustomTheme?: CustomThemeEntry | null;
  onCloseStudio?: () => void;
  onImportDual?: (palettes: {
    dark: Partial<ThemeColors>;
    light: Partial<ThemeColors>;
  }) => void;
  onPickerInteractionStart?: () => void;
  onPickerInteractionEnd?: () => void;
}

export const CustomThemeStudio: React.FC<CustomThemeStudioProps> = ({
  isMasterDetail = false,
  editingCustomTheme = null,
  onCloseStudio,
  onImportDual,
  onPickerInteractionStart,
  onPickerInteractionEnd,
}) => {
  const {
    theme,
    mode,
    customColors,
    customPalettes,
    setCustomToken,
    commitCustomPalette,
    setCustomPalette,
    resetCustomToken,
    resetCustomPalette,
    updateCustomTheme,
    renameCustomTheme,
    deleteCustomTheme,
  } = useTheme();

  const [selectedTokenKey, setSelectedTokenKey] = React.useState<ThemeTokenKey>('primary');
  const [activeGroup, setActiveGroup] = React.useState<FilterGroup>('all');
  const [isPickerSheetOpen, setIsPickerSheetOpen] = React.useState(false);
  const [isJsonModalOpen, setIsJsonModalOpen] = React.useState(false);
  const [showResetConfirm, setShowResetConfirm] = React.useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = React.useState(false);

  // IME-safe uncontrolled rename input for user-created themes
  const renameDraftRef = React.useRef('');
  const [renameInputKey, setRenameInputKey] = React.useState(0);

  React.useEffect(() => {
    if (editingCustomTheme) {
      renameDraftRef.current = editingCustomTheme.name;
      setRenameInputKey((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingCustomTheme?.id]);

  const effectiveMode = editingCustomTheme ? editingCustomTheme.mode : mode;
  const effectiveColors: ThemeColors = editingCustomTheme
    ? editingCustomTheme.colors
    : theme.colors;
  const modeDefaults = effectiveMode === 'light' ? DEFAULT_LIGHT_COLORS : DEFAULT_OLED_COLORS;

  const primaryContrast = getContrastTextColor(effectiveColors.primary);
  const overriddenKeys = React.useMemo(() => {
    if (editingCustomTheme) {
      const changed = new Set<ThemeTokenKey>();
      for (const meta of THEME_TOKEN_META) {
        if (editingCustomTheme.colors[meta.key] !== modeDefaults[meta.key]) {
          changed.add(meta.key);
        }
      }
      return changed;
    }
    return new Set(Object.keys(customColors) as ThemeTokenKey[]);
  }, [editingCustomTheme, customColors, modeDefaults]);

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
      effectiveColors.primary,
      effectiveColors.accent,
      effectiveColors.background,
      effectiveColors.card,
      effectiveColors.surface,
      effectiveColors.border,
      effectiveColors.text,
      effectiveColors.success,
    ],
    [effectiveColors]
  );

  const handleTokenChange = (
    key: ThemeTokenKey,
    nextVal: string,
    options?: { commit?: boolean }
  ) => {
    if (editingCustomTheme) {
      updateCustomTheme(editingCustomTheme.id, { colors: { [key]: nextVal } }, options);
      return;
    }
    setCustomToken(key, nextVal, options);
  };

  const handleTokenCommit = () => {
    if (editingCustomTheme) {
      // Pass empty patch so updateCustomTheme commits the latest colors from customThemesRef.current
      updateCustomTheme(editingCustomTheme.id, {}, { commit: true });
      return;
    }
    commitCustomPalette();
  };

  const handleTokenReset = (key: ThemeTokenKey) => {
    if (editingCustomTheme) {
      updateCustomTheme(
        editingCustomTheme.id,
        { colors: { [key]: modeDefaults[key] } },
        { commit: true }
      );
      return;
    }
    resetCustomToken(key);
  };

  const handleAutoDerive = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const derived = deriveAccentTokens(effectiveColors.primary, effectiveMode);
    if (editingCustomTheme) {
      updateCustomTheme(editingCustomTheme.id, { colors: derived }, { commit: true });
      return;
    }
    setCustomPalette(
      {
        ...customColors,
        ...derived,
      },
      effectiveMode
    );
  };

  const handleRenameSubmit = () => {
    if (!editingCustomTheme) return;
    const clean = sanitizeCustomThemeName(renameDraftRef.current);
    if (!clean) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    renameCustomTheme(editingCustomTheme.id, clean);
    renameDraftRef.current = clean;
    setRenameInputKey((k) => k + 1);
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
        getContrastTextColor(effectiveColors.primary),
        effectiveColors.primary
      );
      return getContrastBadge(ratio);
    }
    return getContrastBadge(
      getContrastRatio(effectiveColors[tokenKey], effectiveColors[meta.contrastAgainst])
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
              {editingCustomTheme
                ? `MODIFICA: ${editingCustomTheme.name}`
                : 'STUDIO PERSONALIZZATO'}
            </Text>
            <View style={[styles.studioModePill, { backgroundColor: effectiveColors.primary }]}>
              <Ionicons
                name={effectiveMode === 'dark' ? 'moon' : 'sunny'}
                size={10}
                color={primaryContrast}
              />
              <Text style={[styles.studioModePillText, { color: primaryContrast }]}>
                {effectiveMode === 'dark' ? 'MODIFICA DARK' : 'MODIFICA LIGHT'}
              </Text>
            </View>
          </View>
          <Text style={[styles.studioSubtitle, { color: theme.colors.textSecondary }]}>
            {overriddenKeys.size} / {THEME_TOKEN_META.length} TOKEN DIVERSI DAL DEFAULT •{' '}
            {isMasterDetail
              ? 'SELEZIONA UNA VOCE PER MODIFICARLA'
              : 'TOCCA UN COLORE PER APRIRE L’EDITOR'}
          </Text>
        </View>

        {editingCustomTheme && (
          <View style={styles.studioRenameRow}>
            <TextInput
              key={`studio-rename-${editingCustomTheme.id}-${renameInputKey}`}
              defaultValue={editingCustomTheme.name}
              onChangeText={(txt) => {
                renameDraftRef.current = txt;
              }}
              onSubmitEditing={handleRenameSubmit}
              placeholder="NOME TEMA"
              placeholderTextColor={theme.colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              autoComplete="off"
              textContentType="none"
              importantForAutofill="no"
              maxLength={32}
              style={[
                styles.studioRenameInput,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                },
              ]}
              accessibilityLabel="RINOMINA TEMA PERSONALIZZATO"
            />
            <Pressable
              style={({ pressed }) => [
                styles.studioRenameSaveBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.primary,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
              onPress={handleRenameSubmit}
              accessibilityRole="button"
              accessibilityLabel="SALVA NOME TEMA"
            >
              <Ionicons name="checkmark" size={16} color={theme.colors.primary} />
              <Text style={[styles.studioActionBtnText, { color: theme.colors.text }]}>
                RINOMINA
              </Text>
            </Pressable>
          </View>
        )}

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
            accessibilityLabel="RIPRISTINA TUTTI I COLORI"
          >
            <Ionicons name="refresh" size={14} color={theme.colors.error} />
            <Text style={[styles.studioActionBtnText, { color: theme.colors.error }]}>RESET</Text>
          </Pressable>

          {editingCustomTheme && (
            <Pressable
              style={({ pressed }) => [
                styles.studioActionBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.error,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setShowDeleteConfirm(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`ELIMINA TEMA ${editingCustomTheme.name}`}
            >
              <Ionicons name="trash-outline" size={14} color={theme.colors.error} />
              <Text style={[styles.studioActionBtnText, { color: theme.colors.error }]}>
                ELIMINA
              </Text>
            </Pressable>
          )}

          {onCloseStudio && (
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
                onCloseStudio();
              }}
              accessibilityRole="button"
              accessibilityLabel="CHIUDI STUDIO"
            >
              <Ionicons name="close" size={15} color={theme.colors.textSecondary} />
              <Text style={[styles.studioActionBtnText, { color: theme.colors.textSecondary }]}>
                CHIUDI STUDIO
              </Text>
            </Pressable>
          )}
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
                      activeGroup === 'all'
                        ? getContrastTextColor(theme.colors.primary)
                        : theme.colors.textSecondary,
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
                        color: isSelected
                          ? getContrastTextColor(theme.colors.primary)
                          : theme.colors.textSecondary,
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
              const tokenValue = effectiveColors[token.key];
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
                        handleTokenReset(token.key);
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
              value={effectiveColors[selectedMeta.key]}
              isOverridden={overriddenKeys.has(selectedMeta.key)}
              paletteColors={paletteColors}
              theme={theme}
              onChange={(nextVal, options) =>
                handleTokenChange(selectedMeta.key, nextVal, options)
              }
              onCommit={handleTokenCommit}
              onReset={() => handleTokenReset(selectedMeta.key)}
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
          value={effectiveColors[selectedMeta.key]}
          isOverridden={overriddenKeys.has(selectedMeta.key)}
          paletteColors={paletteColors}
          theme={theme}
          onChange={(nextVal, options) =>
            handleTokenChange(selectedMeta.key, nextVal, options)
          }
          onCommit={handleTokenCommit}
          onReset={() => handleTokenReset(selectedMeta.key)}
          onClose={() => setIsPickerSheetOpen(false)}
        />
      )}

      {/* JSON Import / Export Bottom Sheet (Single / Flat / Dual-Mode) */}
      <JsonPaletteModal
        visible={isJsonModalOpen}
        mode={effectiveMode}
        colors={effectiveColors}
        customPalettes={customPalettes}
        theme={theme}
        onImport={(sanitized, targetMode) => {
          if (editingCustomTheme) {
            updateCustomTheme(editingCustomTheme.id, { colors: sanitized }, { commit: true });
            return;
          }
          setCustomPalette(sanitized, targetMode);
        }}
        onImportDual={(palettes) => {
          if (onImportDual) {
            onImportDual(palettes);
            return;
          }
          setCustomPalette(palettes.dark, 'dark');
          setCustomPalette(palettes.light, 'light');
        }}
        onClose={() => setIsJsonModalOpen(false)}
      />

      {/* Reset All ConfirmModal (AGENTS.md §1.4) */}
      <ConfirmModal
        visible={showResetConfirm}
        title={editingCustomTheme ? 'RIPRISTINA COLORI TEMA' : 'RIPRISTINA TEMA PERSONALIZZATO'}
        message={
          editingCustomTheme
            ? `VUOI RIPRISTINARE TUTTI I 19 COLORI DI "${editingCustomTheme.name}" AI VALORI BASE ${effectiveMode.toUpperCase()}?`
            : `VUOI AZZERARE TUTTI I COLORI PERSONALIZZATI DELLA MODALITÀ ${effectiveMode === 'dark' ? 'DARK' : 'LIGHT'} E TORNARE AI VALORI PREDEFINITI?`
        }
        icon="refresh-outline"
        iconColor={theme.colors.error}
        confirmText="RIPRISTINA"
        confirmColor={theme.colors.error}
        cancelText="ANNULLA"
        onConfirm={() => {
          if (editingCustomTheme) {
            updateCustomTheme(
              editingCustomTheme.id,
              { colors: { ...modeDefaults } },
              { commit: true }
            );
          } else {
            resetCustomPalette(effectiveMode);
          }
          setShowResetConfirm(false);
        }}
        onCancel={() => setShowResetConfirm(false)}
      />

      {/* Delete Custom Theme ConfirmModal (AGENTS.md §1.4) */}
      <ConfirmModal
        visible={showDeleteConfirm && Boolean(editingCustomTheme)}
        title="ELIMINA TEMA AGGIUNTIVO"
        message={`VUOI ELIMINARE "${editingCustomTheme?.name || ''}"? LA RIMOZIONE VERRÀ SINCRONIZZATA CON KUROSYNC SU TUTTI I DISPOSITIVI.`}
        icon="trash-outline"
        iconColor={theme.colors.error}
        confirmText="ELIMINA"
        confirmColor={theme.colors.error}
        cancelText="ANNULLA"
        onConfirm={() => {
          const targetId = editingCustomTheme?.id;
          setShowDeleteConfirm(false);
          if (targetId) {
            deleteCustomTheme(targetId);
            onCloseStudio?.();
          }
        }}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </View>
  );
};
