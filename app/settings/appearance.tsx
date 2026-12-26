import React, { useState, useCallback, useRef } from 'react';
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
import { useTheme, getContrastTextColor } from '@/theme';
import { AppStorage, type NavBarMode } from '@/services/storage';
import { useResponsiveLayout } from '@/hooks';
import {
  SettingsHeader,
  ThemeLivePreview,
  ThemeSettingsCard,
  CustomThemeStudio,
  settingsStyles as styles,
  appearanceStyles,
} from '@/components/settings';

export default function AppearanceSettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, family } = useTheme();
  const { width, isTablet, isLandscape } = useResponsiveLayout();
  const isWide = isTablet && isLandscape;

  const scrollRef = useRef<ScrollView>(null);
  const studioOffsetYRef = useRef<number>(0);
  const [isDraggingDockedPicker, setIsDraggingDockedPicker] = useState(false);

  const galleryColumns: 2 | 3 | 4 = isTablet ? 4 : width >= 380 ? 3 : 2;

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

  const handleUpdateNavBarMode = (mode: NavBarMode) => {
    Haptics.selectionAsync().catch(() => {});
    AppStorage.setNavBarMode(mode);
    setNavBarMode(mode);
  };

  const handleScrollToStudio = useCallback(() => {
    setTimeout(() => {
      if (studioOffsetYRef.current > 0) {
        scrollRef.current?.scrollTo({
          y: Math.max(0, studioOffsetYRef.current - 12),
          animated: true,
        });
      }
    }, 120);
  }, []);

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

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          isTablet && {
            maxWidth: isWide ? 1040 : 840,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
        scrollEnabled={!isDraggingDockedPicker}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Area: Live Preview + Unified Theme Gallery (side-by-side on tablet landscape) */}
        <View style={[appearanceStyles.topGrid, isWide && appearanceStyles.topGridWide]}>
          {!isWide && <ThemeLivePreview theme={theme} />}

          <View style={isWide ? appearanceStyles.topGridGalleryCol : undefined}>
            <ThemeSettingsCard
              columns={galleryColumns}
              onRequestScrollToStudio={handleScrollToStudio}
            />
          </View>

          {isWide && (
            <View style={appearanceStyles.topGridPreviewCol}>
              <ThemeLivePreview theme={theme} />
            </View>
          )}
        </View>

        {/* Expandable Custom Theme Studio (only when CUSTOM is selected) */}
        {family === 'custom' && (
          <View
            onLayout={(e: LayoutChangeEvent) => {
              studioOffsetYRef.current = e.nativeEvent.layout.y;
            }}
          >
            <CustomThemeStudio
              isMasterDetail={isWide}
              onPickerInteractionStart={() => setIsDraggingDockedPicker(true)}
              onPickerInteractionEnd={() => setIsDraggingDockedPicker(false)}
            />
          </View>
        )}

        {/* NAVBAR DI SISTEMA ANDROID */}
        {Platform.OS === 'android' && (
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
        )}
      </ScrollView>
    </View>
  );
}
