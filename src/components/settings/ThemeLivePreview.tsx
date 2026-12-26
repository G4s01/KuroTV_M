import React from 'react';
import { View, Text } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  getContrastBadge,
  getContrastRatio,
  getContrastTextColor,
  type ContrastLevel,
  type Theme,
} from '@/theme';
import { settingsStyles } from './settings.styles';
import { appearanceStyles as styles } from './appearance.styles';

export interface ThemeLivePreviewProps {
  theme: Theme;
  compact?: boolean;
}

function getLevelColor(level: ContrastLevel, theme: Theme): string {
  if (level === 'AAA' || level === 'AA') return theme.colors.success;
  if (level === 'AA*') return theme.colors.warning;
  return theme.colors.error;
}

function getLevelIconName(level: ContrastLevel): keyof typeof Ionicons.glyphMap {
  if (level === 'AAA' || level === 'AA') return 'checkmark-circle';
  if (level === 'AA*') return 'warning';
  return 'close-circle';
}

export const ThemeLivePreview: React.FC<ThemeLivePreviewProps> = React.memo(
  ({ theme, compact = false }) => {
  const { colors } = theme;
  const primaryContrast = getContrastTextColor(colors.primary);

  const textBgBadge = getContrastBadge(getContrastRatio(colors.text, colors.background));
  const textCardBadge = getContrastBadge(getContrastRatio(colors.text, colors.card));
  const ctaBadge = getContrastBadge(getContrastRatio(primaryContrast, colors.primary));

  const contrastItems = [
    { label: 'TESTO / SFONDO', badge: textBgBadge },
    { label: 'TESTO / CARD', badge: textCardBadge },
    { label: 'TESTO / CTA', badge: ctaBadge },
  ];

  return (
    <View
      style={[
        settingsStyles.card,
        compact && styles.previewCardCompact,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
      accessibilityLabel="ANTEPRIMA LIVE E CONTRASTO WCAG"
    >
      <Text
        style={[
          settingsStyles.cardTitle,
          compact && styles.previewTitleCompact,
          { color: colors.text },
        ]}
      >
        ANTEPRIMA LIVE &amp; CONTRASTO WCAG
      </Text>

      <View
        style={[
          styles.previewShell,
          { backgroundColor: colors.background, borderColor: colors.border },
        ]}
      >
        <View
          style={[
            styles.previewMain,
            compact && styles.previewMainCompact,
            { backgroundColor: colors.background },
          ]}
        >
          {/* Mini Search Bar */}
          <View
            style={[
              styles.previewSearchBar,
              compact && styles.previewSearchBarCompact,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.previewSearchText, { color: colors.textMuted }]} numberOfLines={1}>
              CERCA ANIME...
            </Text>
            <Ionicons name="search" size={compact ? 11 : 12} color={colors.textMuted} />
          </View>

          {/* Mini Content Card */}
          <View style={[styles.previewContentRow, compact && styles.previewContentRowCompact]}>
            <LinearGradient
              colors={[colors.surfaceSubtle, colors.card]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[
                styles.previewPoster,
                compact && styles.previewPosterCompact,
                { borderColor: colors.borderActive },
              ]}
            >
              <View style={[styles.previewPosterBadge, { backgroundColor: colors.primary }]}>
                <Text style={[styles.previewPosterBadgeText, { color: primaryContrast }]}>
                  SUB ITA
                </Text>
              </View>
              <Text style={[styles.previewPosterTitle, { color: colors.text }]}>EP 12</Text>
            </LinearGradient>

            <View style={[styles.previewDetails, compact && styles.previewDetailsCompact]}>
              <View>
                <Text style={[styles.previewHeading, { color: colors.text }]} numberOfLines={1}>
                  SCHEDA ANIME
                </Text>
                <Text style={[styles.previewSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  24 EP • 1080P • FHD
                </Text>
              </View>

              <View style={styles.previewBtnRow}>
                <View
                  style={[
                    styles.previewCta,
                    compact && styles.previewCtaCompact,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text style={[styles.previewCtaText, { color: primaryContrast }]}>RIPRODUCI</Text>
                </View>
                <View
                  style={[
                    styles.previewGhostBtn,
                    compact && styles.previewGhostBtnCompact,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.previewGhostBtnText, { color: colors.text }]}>LISTA</Text>
                </View>
              </View>

              <View style={styles.previewStatusRow}>
                <View
                  style={[
                    styles.previewStatusChip,
                    { borderColor: colors.success, backgroundColor: colors.card },
                  ]}
                >
                  <Ionicons name="checkmark-circle" size={9} color={colors.success} />
                  <Text style={[styles.previewStatusText, { color: colors.success }]}>OK</Text>
                </View>
                <View
                  style={[
                    styles.previewStatusChip,
                    { borderColor: colors.warning, backgroundColor: colors.card },
                  ]}
                >
                  <Ionicons name="warning" size={9} color={colors.warning} />
                  <Text style={[styles.previewStatusText, { color: colors.warning }]}>WAIT</Text>
                </View>
                <View
                  style={[
                    styles.previewStatusChip,
                    { borderColor: colors.error, backgroundColor: colors.card },
                  ]}
                >
                  <Ionicons name="close-circle" size={9} color={colors.error} />
                  <Text style={[styles.previewStatusText, { color: colors.error }]}>ERR</Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* Mini Mobile Bottom Tab Bar */}
        <View
          style={[
            styles.previewBottomNav,
            compact && styles.previewBottomNavCompact,
            { backgroundColor: colors.background, borderTopColor: colors.border },
          ]}
        >
          <View
            style={[
              styles.previewNavPill,
              compact && styles.previewNavPillCompact,
              { backgroundColor: colors.focusCard, borderColor: colors.borderActive },
            ]}
          >
            <Ionicons name="home" size={compact ? 11 : 12} color={colors.primary} />
          </View>
          <Ionicons name="heart-outline" size={compact ? 11 : 12} color={colors.textMuted} />
          <Ionicons name="time-outline" size={compact ? 11 : 12} color={colors.textMuted} />
          <Ionicons name="person-outline" size={compact ? 11 : 12} color={colors.textMuted} />
          <Ionicons name="settings-outline" size={compact ? 11 : 12} color={colors.textMuted} />
        </View>
      </View>

      {/* WCAG Contrast Strip */}
      <View style={[styles.contrastGrid, compact && styles.contrastGridCompact]}>
        {contrastItems.map((item) => {
          const levelColor = getLevelColor(item.badge.level, theme);
          return (
            <View
              key={item.label}
              style={[
                styles.contrastItem,
                compact && styles.contrastItemCompact,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text
                style={[styles.contrastItemLabel, { color: colors.textMuted }]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
              <View style={styles.contrastItemValueRow}>
                <Ionicons name={getLevelIconName(item.badge.level)} size={11} color={levelColor} />
                <Text
                  style={[styles.contrastItemValue, { color: levelColor }]}
                  numberOfLines={1}
                >
                  {item.badge.ratioText} {item.badge.level}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
});

ThemeLivePreview.displayName = 'ThemeLivePreview';
