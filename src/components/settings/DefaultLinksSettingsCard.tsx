import React from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import Constants from 'expo-constants';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { getContrastTextColor, type Theme } from '@/theme';
import { settingsStyles } from './settings.styles';

const ANDROID_OPEN_BY_DEFAULT_SETTINGS_ACTION = 'android.settings.APP_OPEN_BY_DEFAULT_SETTINGS';
const ANDROID_APP_DETAILS_SETTINGS_ACTION = 'android.settings.APPLICATION_DETAILS_SETTINGS';

/**
 * Opens Android's "Open by default" settings page for KuroTV (API 31+),
 * falling back to Application Details or generic App Settings on older/OEM ROMs.
 */
export async function openAndroidDefaultLinksSettings(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }

  const packageName = Constants.expoConfig?.android?.package || 'com.kurotv.mobile';
  const packageUri = `package:${packageName}`;
  const sdkVersion = Number(Platform.Version) || 0;

  if (sdkVersion >= 31) {
    try {
      await IntentLauncher.startActivityAsync(ANDROID_OPEN_BY_DEFAULT_SETTINGS_ACTION, {
        data: packageUri,
      });
      return true;
    } catch {
      // Fallback for OEMs that restrict direct APP_OPEN_BY_DEFAULT_SETTINGS launch
    }
  }

  try {
    await IntentLauncher.startActivityAsync(ANDROID_APP_DETAILS_SETTINGS_ACTION, {
      data: packageUri,
    });
    return true;
  } catch {
    try {
      await Linking.openSettings();
      return true;
    } catch {
      return false;
    }
  }
}

export interface DefaultLinksSettingsCardProps {
  theme: Theme;
}

/**
 * In-app settings card providing one-tap access to Android's "Open by default"
 * link preferences and explaining browser Share ("Condividi → KuroTV") fallback.
 */
export function DefaultLinksSettingsCard({ theme }: DefaultLinksSettingsCardProps) {
  if (Platform.OS !== 'android') {
    return null;
  }

  const primaryContrast = getContrastTextColor(theme.colors.primary);
  const isAndroid12Plus = (Number(Platform.Version) || 0) >= 31;

  const handleOpenDefaultLinks = () => {
    Haptics.selectionAsync().catch(() => {});
    openAndroidDefaultLinksSettings().catch(() => {});
  };

  return (
    <View
      style={[
        settingsStyles.card,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      <Text style={[settingsStyles.cardTitle, { color: theme.colors.text }]}>
        COLLEGAMENTI PREDEFINITI
      </Text>

      <Text
        style={[
          settingsStyles.navBarHelpText,
          { color: theme.colors.textSecondary, marginTop: 0, marginBottom: 12 },
        ]}
      >
        {isAndroid12Plus
          ? 'ABILITA I DOMINI ANIMEWORLD NELLE IMPOSTAZIONI DI SISTEMA PER APRIRE I LINK DIRETTAMENTE IN KUROTV, OPPURE USA CONDIVIDI → KUROTV DAL BROWSER.'
          : 'GESTISCI L\'APERTURA PREDEFINITA DEI LINK ANIMEWORLD NELLE IMPOSTAZIONI DI SISTEMA O USA CONDIVIDI → KUROTV DAL BROWSER.'}
      </Text>

      <Pressable
        style={({ pressed }) => [
          settingsStyles.applyBtn,
          {
            backgroundColor: theme.colors.primary,
            minHeight: 44,
            flexDirection: 'row',
            gap: 8,
            opacity: pressed ? 0.88 : 1,
          },
        ]}
        onPress={handleOpenDefaultLinks}
        accessibilityRole="button"
        accessibilityLabel="APRI COLLEGAMENTI PREDEFINITI"
      >
        <Ionicons name="link-outline" size={16} color={primaryContrast} />
        <Text style={[settingsStyles.applyBtnText, { color: primaryContrast }]}>
          APRI COLLEGAMENTI PREDEFINITI
        </Text>
      </Pressable>
    </View>
  );
}
