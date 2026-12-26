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
  const pendingScrollToStudioRef = useRef<boolean>(false);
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

  const scrollToStudioPosition = useCallback(
    (studioY: number) => {
      // On narrow layouts, studioY is relative to stickyScrollBody which starts directly
      // below the sticky preview header, so scrolling to studioY - 8 pins the studio
      // right below the sticky preview with breathing room.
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

  const navBarCard = Platform.OS === 'android' ? (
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
          {/* Child [0]: Pinned Live Preview that stays visible while scrolling */}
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
              onRequestScrollToStudio={handleScrollToStudio}
            />

            {family === 'custom' && (
              <View onLayout={handleStudioLayout}>
                <CustomThemeStudio isMasterDetail={false} />
              </View>
            )}

            {navBarCard}
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          key="wide"
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            {
              maxWidth: 1040,
              width: '100%',
              alignSelf: 'center',
            },
          ]}
          scrollEnabled={!isDraggingDockedPicker}
          showsVerticalScrollIndicator={false}
        >
          {/* Top Area: Gallery + Live Preview side-by-side */}
          <View style={[appearanceStyles.topGrid, appearanceStyles.topGridWide]}>
            <View style={appearanceStyles.topGridGalleryCol}>
              <ThemeSettingsCard
                columns={galleryColumns}
                onRequestScrollToStudio={handleScrollToStudio}
              />
            </View>

            <View style={appearanceStyles.topGridPreviewCol}>
              <ThemeLivePreview theme={theme} />
            </View>
          </View>

          {family === 'custom' && (
            <View onLayout={handleStudioLayout}>
              <CustomThemeStudio
                isMasterDetail={true}
                onPickerInteractionStart={() => setIsDraggingDockedPicker(true)}
                onPickerInteractionEnd={() => setIsDraggingDockedPicker(false)}
              />
            </View>
          )}

          {navBarCard}
        </ScrollView>
      )}
    </View>
  );
}
