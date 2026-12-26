import React from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  ScrollView,
  Animated,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useBottomSheetDragDismiss } from '@/components/useBottomSheetDragDismiss';
import type { Theme, ThemeTokenMeta } from '@/theme';
import { ColorPickerPanel } from './ColorPickerPanel';
import { appearanceStyles as styles } from './appearance.styles';

export interface ColorPickerBottomSheetProps {
  visible: boolean;
  meta: ThemeTokenMeta;
  value: string;
  isOverridden: boolean;
  paletteColors: readonly string[];
  theme: Theme;
  onChange: (nextValue: string, options?: { commit?: boolean }) => void;
  onCommit: () => void;
  onReset: () => void;
  onClose: () => void;
}

export const ColorPickerBottomSheet: React.FC<ColorPickerBottomSheetProps> = ({
  visible,
  meta,
  value,
  isOverridden,
  paletteColors,
  theme,
  onChange,
  onCommit,
  onReset,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [isDraggingControl, setIsDraggingControl] = React.useState(false);

  const { translateY, dragStripHandlers, headerPanHandlers } = useBottomSheetDragDismiss({
    isVisible: visible,
    onClose,
  });

  React.useEffect(() => {
    if (!visible) {
      setIsDraggingControl(false);
    }
  }, [visible]);

  const handleClose = () => {
    Haptics.selectionAsync().catch(() => {});
    onCommit();
    onClose();
  };

  const bottomPadding = Math.max(18, insets.bottom + 10);

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      statusBarTranslucent={true}
      onRequestClose={handleClose}
    >
      <View
        style={[
          styles.sheetOverlay,
          { backgroundColor: theme.colors.overlay || 'rgba(0, 0, 0, 0.78)' },
        ]}
      >
        <Pressable
          style={styles.sheetBackdropTap}
          onPress={handleClose}
          accessibilityRole="none"
        />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.sheetKeyboardWrap}
        >
          <Animated.View
            style={[
              styles.sheetContainer,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                transform: [{ translateY }],
              },
            ]}
          >
            {/* Dedicated full-width drag handle strip (AGENTS.md §2) */}
            <View style={styles.sheetDragStrip} {...dragStripHandlers}>
              <View
                style={[styles.sheetDragHandle, { backgroundColor: theme.colors.border }]}
              />
            </View>

            {/* Capture-phase header row */}
            <View
              style={[styles.sheetHeaderRow, { borderBottomColor: theme.colors.border }]}
              {...headerPanHandlers}
            >
              <View style={styles.sheetHeaderTitleCol}>
                <Text
                  style={[styles.sheetHeaderTitle, { color: theme.colors.text }]}
                  numberOfLines={1}
                >
                  EDITOR COLORE
                </Text>
                <Text
                  style={[styles.sheetHeaderSub, { color: theme.colors.textMuted }]}
                  numberOfLines={1}
                >
                  {meta.label}
                </Text>
              </View>
              <Pressable
                style={({ pressed }) => [
                  styles.sheetCloseBtn,
                  { backgroundColor: pressed ? `${theme.colors.text}14` : 'transparent' },
                ]}
                onPress={handleClose}
                accessibilityRole="button"
                accessibilityLabel="CHIUDI EDITOR COLORE"
                hitSlop={6}
              >
                <Ionicons name="close" size={22} color={theme.colors.text} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={[
                styles.sheetScrollContent,
                { paddingBottom: bottomPadding },
              ]}
              scrollEnabled={!isDraggingControl}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <ColorPickerPanel
                meta={meta}
                value={value}
                isOverridden={isOverridden}
                paletteColors={paletteColors}
                theme={theme}
                onChange={onChange}
                onCommit={onCommit}
                onReset={onReset}
                onInteractionStart={() => setIsDraggingControl(true)}
                onInteractionEnd={() => setIsDraggingControl(false)}
                onDone={handleClose}
              />
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};
