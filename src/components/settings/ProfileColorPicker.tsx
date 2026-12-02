import React from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { settingsStyles as styles } from './settings.styles';
import { getContrastTextColor } from '@/theme';

export const PROFILE_AVATAR_COLORS = [
  '#E50914',
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#14B8A6',
  '#64748B',
] as const;

interface ProfileColorPickerProps {
  selectedColor: string;
  onSelectColor: (color: string) => void;
  disabled?: boolean;
  borderColor?: string;
}

export const ProfileColorPicker: React.FC<ProfileColorPickerProps> = React.memo(({
  selectedColor,
  onSelectColor,
  disabled = false,
  borderColor = '#FFFFFF',
}) => {
  return (
    <View style={styles.profileColorGrid}>
      {PROFILE_AVATAR_COLORS.map((color) => {
        const isSelected = selectedColor.toUpperCase() === color.toUpperCase();
        const iconColor = getContrastTextColor(color);
        return (
          <Pressable
            key={color}
            style={[
              styles.profileColorSwatch,
              {
                backgroundColor: color,
                borderColor: isSelected ? borderColor : 'rgba(255, 255, 255, 0.16)',
                opacity: disabled ? 0.6 : 1,
              },
            ]}
            onPress={() => {
              if (disabled) return;
              Haptics.selectionAsync().catch(() => {});
              onSelectColor(color);
            }}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`COLORE AVATAR ${color}`}
            accessibilityState={{ selected: isSelected }}
          >
            {isSelected ? <Ionicons name="checkmark" size={20} color={iconColor} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
});
