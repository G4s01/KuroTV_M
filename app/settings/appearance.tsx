import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Platform,
  BackHandler,
  type LayoutChangeEvent,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  useTheme,
  getContrastTextColor,
  getUserCustomThemeById,
  type CustomThemeEntry,
  type ThemeColors,
  type ThemeMode,
} from '@/theme';
import { AppStorage, type NavBarMode } from '@/services/storage';
import { useResponsiveLayout } from '@/hooks';
import {
  SettingsHeader,
  ThemeLivePreview,
  ThemeSettingsCard,
  CustomThemeStudio,
  CreateCustomThemeModal,
  settingsStyles as styles,
  appearanceStyles,
} from '@/components/settings';

export default function AppearanceSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    theme,
    family,
    mode,
    customThemes,
    createCustomTheme,
  } = useTheme();
  const { width, isTablet, isLandscape } = useResponsiveLayout();
  const isWide = isTablet && isLandscape;

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const studioOffsetYRef = useRef<number>(0);
  const pendingScrollToStudioRef = useRef<boolean>(false);
  const [isDraggingDockedPicker, setIsDraggingDockedPicker] = useState(false);

  // Conditional Studio state: open ONLY while actively customizing
  const [studioOpen, setStudioOpen] = useState<boolean>(() => family === 'custom');
  const [editingCustomThemeId, setEditingCustomThemeId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const editingCustomTheme = useMemo<CustomThemeEntry | null>(
    () =>
      editingCustomThemeId
        ? getUserCustomThemeById(customThemes, editingCustomThemeId) ?? null
        : null,
    [customThemes, editingCustomThemeId]
  );

  // Close studio automatically if the edited custom theme is deleted (e.g. from KuroSync)
  useEffect(() => {
    if (editingCustomThemeId && !editingCustomTheme) {
      setEditingCustomThemeId(null);
      setStudioOpen(false);
    }
  }, [editingCustomThemeId, editingCustomTheme]);

  const isCustomActive = family === 'custom';
  const isStudioVisible = studioOpen && (isCustomActive || Boolean(editingCustomTheme));

  const galleryColumns: 2 | 3 | 4 = isTablet ? (isWide ? 3 : 4) : width >= 380 ? 3 : 2;

  useFocusEffect(
    useCallback(() => {
      const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
        Haptics.selectionAsync().catch(() => {});
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(tabs)/settings' as any);
        }
        return true;
      });
      return () => backSub.remove();
    }, [router])
  );

  const [navBarMode, setNavBarMode] = useState<NavBarMode>(() => AppStorage.getNavBarMode());

  useFocusEffect(
    useCallback(() => {
      setNavBarMode(AppStorage.getNavBarMode());
    }, [])
  );

  const handleUpdateNavBarMode = (nextMode: NavBarMode) => {
    Haptics.selectionAsync().catch(() => {});
    AppStorage.setNavBarMode(nextMode);
    setNavBarMode(nextMode);
  };

  const scrollToStudioPosition = useCallback(
    (studioY: number) => {
      const targetY = isWide ? Math.max(0, studioY - 12) : Math.max(0, studioY - 8);
      scrollRef.current?.scrollTo({
        y: targetY,
        animated: true,
      });
    },
    [isWide]
  );

  const handleScrollToStudio = useCallback(() => {
    pendingScrollToStudioRef.current = true;
    setTimeout(() => {
      if (pendingScrollToStudioRef.current && studioOffsetYRef.current > 0) {
        pendingScrollToStudioRef.current = false;
        scrollToStudioPosition(studioOffsetYRef.current);
      }
    }, 120);
  }, [scrollToStudioPosition]);

  const handleStudioLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const y = e.nativeEvent.layout.y;
      studioOffsetYRef.current = y;
      if (pendingScrollToStudioRef.current && y > 0) {
        pendingScrollToStudioRef.current = false;
        scrollToStudioPosition(y);
      }
    },
    [scrollToStudioPosition]
  );

  const handleCloseStudio = useCallback(() => {
    setStudioOpen(false);
    setEditingCustomThemeId(null);
  }, []);

  const handleOpenCustomStudio = useCallback(() => {
    setEditingCustomThemeId(null);
    setStudioOpen(true);
  }, []);

  const handleEditCustomTheme = useCallback((entry: CustomThemeEntry) => {
    setEditingCustomThemeId(entry.id);
    setStudioOpen(true);
  }, []);

  const handleDeleteCustomTheme = useCallback(
    (id: string) => {
      if (editingCustomThemeId === id) {
        setEditingCustomThemeId(null);
        setStudioOpen(false);
      }
    },
    [editingCustomThemeId]
  );

  const handleCreateCustomTheme = useCallback(
    (input: { name: string; mode: ThemeMode; base: 'active' | 'blank' }) => {
      const created = createCustomTheme({
        name: input.name,
        mode: input.mode,
        base: input.base,
      });
      if (!created) return false;
      setEditingCustomThemeId(created.id);
      setStudioOpen(true);
      handleScrollToStudio();
      return true;
    },
    [createCustomTheme, handleScrollToStudio]
  );

  const handleImportDual = useCallback(
    (palettes: { dark: Partial<ThemeColors>; light: Partial<ThemeColors> }) => {
      // Import dual-mode palettes atomically into scratchpad (dark + light) and keep Studio open
      setEditingCustomThemeId(null);
      setStudioOpen(true);
      const snapshot = AppStorage.getThemeSettingsSnapshot();
      AppStorage.applyThemeSettingsSnapshot(
        {
          ...snapshot,
          family: 'custom',
          presetId: null,
          customPalettes: {
            dark: palettes.dark,
            light: palettes.light,
          },
        },
        false
      );
    },
    []
  );

  // Local-only Android navbar preference (never synced via KuroSync)
  const navBarCard =
    Platform.OS === 'android' ? (
      <View
        style={[
          styles.card,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: theme.colors.text }]}>
          NAVBAR DI SISTEMA
        </Text>
        <Text style={[styles.aniskipSubTitle, { color: theme.colors.textSecondary }]}>
          COMPORTAMENTO BARRA ANDROID
        </Text>
        <View style={styles.navBarRow}>
          {[
            { mode: 'auto-hide' as NavBarMode, label: 'NASCONDI (SWIPE)' },
            { mode: 'visible' as NavBarMode, label: 'SEMPRE VISIBILE' },
          ].map((item) => {
            const active = navBarMode === item.mode;
            const contrastColor = active
              ? getContrastTextColor(theme.colors.primary)
              : theme.colors.text;
            return (
              <Pressable
                key={item.mode}
                style={[
                  styles.navBarChip,
                  {
                    backgroundColor: active ? theme.colors.primary : theme.colors.card,
                    borderColor: active ? theme.colors.primary : theme.colors.border,
                  },
                ]}
                onPress={() => handleUpdateNavBarMode(item.mode)}
                accessibilityRole="button"
                accessibilityLabel={`NAVBAR ${item.label}${active ? ' ATTIVA' : ''}`}
              >
                <Ionicons
                  name={
                    item.mode === 'auto-hide' ? 'phone-portrait-outline' : 'ellipsis-horizontal'
                  }
                  size={15}
                  color={contrastColor}
                />
                <Text
                  style={[
                    styles.navBarChipText,
                    { color: contrastColor },
                    active && styles.navBarChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.navBarHelpText, { color: theme.colors.textMuted }]}>
          {navBarMode === 'auto-hide'
            ? 'A SCOMPARSA, RICHIAMABILE CON SWIPE DAL BASSO.'
            : 'SEMPRE FISSA E VISIBILE IN-APP.'}
        </Text>
      </View>
    ) : null;

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top, backgroundColor: theme.colors.background },
      ]}
    >
      <SettingsHeader
        title="APPARENZA"
        subtitle="TEMI, STUDIO COLORI & BARRA ANDROID"
      />

      {!isWide ? (
        <ScrollView
          key="narrow"
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[
            appearanceStyles.stickyScrollContent,
            isTablet && {
              maxWidth: 840,
              width: '100%',
              alignSelf: 'center',
            },
          ]}
          stickyHeaderIndices={[0]}
          showsVerticalScrollIndicator={false}
        >
          {/* Child [0]: Pinned Live Preview always visible while selecting & editing */}
          <View
            style={[
              appearanceStyles.stickyPreviewContainer,
              {
                backgroundColor: theme.colors.background,
                borderBottomColor: theme.colors.border,
              },
            ]}
          >
            <ThemeLivePreview theme={theme} compact />
          </View>

          {/* Child [1]: Scrollable body */}
          <View style={appearanceStyles.stickyScrollBody}>
            <ThemeSettingsCard
              columns={galleryColumns}
              isStudioOpen={isStudioVisible}
              onRequestScrollToStudio={handleScrollToStudio}
              onOpenCustomStudio={handleOpenCustomStudio}
              onCloseStudio={handleCloseStudio}
              onOpenCreateTheme={() => setIsCreateModalOpen(true)}
              onEditCustomTheme={handleEditCustomTheme}
              onDeleteCustomTheme={handleDeleteCustomTheme}
            />

            {isStudioVisible && (
              <View onLayout={handleStudioLayout}>
                <CustomThemeStudio
                  isMasterDetail={false}
                  editingCustomTheme={editingCustomTheme}
                  onCloseStudio={handleCloseStudio}
                  onImportDual={handleImportDual}
                />
              </View>
            )}

            {navBarCard}
          </View>
        </ScrollView>
      ) : (
        <View style={appearanceStyles.wideSplitContainer}>
          {/* Left Pane: scrollable gallery, conditional studio, and local navbar card */}
          <ScrollView
            key="wide"
            ref={scrollRef}
            style={appearanceStyles.wideMainScrollCol}
            contentContainerStyle={appearanceStyles.wideMainScrollContent}
            scrollEnabled={!isDraggingDockedPicker}
            showsVerticalScrollIndicator={false}
          >
            <ThemeSettingsCard
              columns={galleryColumns}
              isStudioOpen={isStudioVisible}
              onRequestScrollToStudio={handleScrollToStudio}
              onOpenCustomStudio={handleOpenCustomStudio}
              onCloseStudio={handleCloseStudio}
              onOpenCreateTheme={() => setIsCreateModalOpen(true)}
              onEditCustomTheme={handleEditCustomTheme}
              onDeleteCustomTheme={handleDeleteCustomTheme}
            />

            {isStudioVisible && (
              <View onLayout={handleStudioLayout}>
                <CustomThemeStudio
                  isMasterDetail={true}
                  editingCustomTheme={editingCustomTheme}
                  onCloseStudio={handleCloseStudio}
                  onImportDual={handleImportDual}
                  onPickerInteractionStart={() => setIsDraggingDockedPicker(true)}
                  onPickerInteractionEnd={() => setIsDraggingDockedPicker(false)}
                />
              </View>
            )}

            {navBarCard}
          </ScrollView>

          {/* Right Pane: permanently pinned Live Preview & WCAG Contrast sidebar */}
          <View style={appearanceStyles.wideStickyPreviewCol}>
            <ThemeLivePreview theme={theme} />
          </View>
        </View>
      )}

      <CreateCustomThemeModal
        visible={isCreateModalOpen}
        defaultMode={mode}
        currentCount={customThemes.length}
        theme={theme}
        onCreate={handleCreateCustomTheme}
        onClose={() => setIsCreateModalOpen(false)}
      />
    </View>
  );
}
