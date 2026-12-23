import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme, getContrastTextColor } from '@/theme';
import { notificationSettingsStyles as styles } from './notifications.styles';

export interface NotificationToggleRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  value: boolean;
  disabled?: boolean;
  onToggle: (next: boolean) => void;
}

export const NotificationToggleRow: React.FC<NotificationToggleRowProps> = React.memo(
  ({ icon, title, subtitle, value, disabled = false, onToggle }) => {
    const { theme } = useTheme();
    const primaryContrast = getContrastTextColor(theme.colors.primary);
    const active = value && !disabled;

    const handlePress = () => {
      if (disabled) return;
      Haptics.selectionAsync().catch(() => {});
      onToggle(!value);
    };

    return (
      <Pressable
        style={({ pressed }) => [
          styles.toggleRow,
          {
            backgroundColor: theme.colors.card,
            borderColor: active ? theme.colors.primary : theme.colors.border,
            opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
          },
        ]}
        onPress={handlePress}
        disabled={disabled}
        accessibilityRole="switch"
        accessibilityLabel={title}
        accessibilityState={{ checked: value, disabled }}
      >
        <View style={styles.toggleLeft}>
          <Ionicons
            name={icon}
            size={18}
            color={active ? theme.colors.primary : theme.colors.textMuted}
          />
          <View style={styles.toggleTextBox}>
            <Text style={[styles.toggleTitle, { color: theme.colors.text }]}>{title}</Text>
            <Text style={[styles.toggleSubtitle, { color: theme.colors.textMuted }]}>
              {subtitle}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.switchPill,
            {
              backgroundColor: active ? theme.colors.primary : theme.colors.surface,
              borderColor: active ? theme.colors.primary : theme.colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.switchText,
              { color: active ? primaryContrast : theme.colors.textMuted },
            ]}
          >
            {value ? 'ON' : 'OFF'}
          </Text>
        </View>
      </Pressable>
    );
  }
);
