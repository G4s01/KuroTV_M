import React from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  Animated,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useBottomSheetDragDismiss } from '@/components/useBottomSheetDragDismiss';
import {
  MAX_CUSTOM_THEMES,
  getContrastTextColor,
  sanitizeCustomThemeName,
  type Theme,
  type ThemeMode,
} from '@/theme';
import { appearanceStyles as styles } from './appearance.styles';

export type CreateCustomThemeBase = 'active' | 'blank';

export interface CreateCustomThemeModalProps {
  visible: boolean;
  defaultMode: ThemeMode;
  currentCount: number;
  theme: Theme;
  onCreate: (input: {
    name: string;
    mode: ThemeMode;
    base: CreateCustomThemeBase;
  }) => boolean;
  onClose: () => void;
}

export const CreateCustomThemeModal: React.FC<CreateCustomThemeModalProps> = ({
  visible,
  defaultMode,
  currentCount,
  theme,
  onCreate,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [selectedMode, setSelectedMode] = React.useState<ThemeMode>(defaultMode);
  const [selectedBase, setSelectedBase] = React.useState<CreateCustomThemeBase>('active');
  const [error, setError] = React.useState<string | null>(null);

  // IME-safe uncontrolled TextInput
  const [inputKey, setInputKey] = React.useState(0);
  const nameRef = React.useRef('');

  const { translateY, dragStripHandlers, headerPanHandlers } = useBottomSheetDragDismiss({
    isVisible: visible,
    onClose,
  });

  React.useEffect(() => {
    if (visible) {
      nameRef.current = '';
      setInputKey((k) => k + 1);
      setSelectedMode(defaultMode);
      setSelectedBase('active');
      setError(null);
    }
  }, [visible, defaultMode]);

  const handleClose = () => {
    Haptics.selectionAsync().catch(() => {});
    onClose();
  };

  const handleSubmit = () => {
    setError(null);
    if (currentCount >= MAX_CUSTOM_THEMES) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(`LIMITE MASSIMO RAGGIUNTO (${MAX_CUSTOM_THEMES} TEMI).`);
      return;
    }

    const cleanName = sanitizeCustomThemeName(nameRef.current);
    if (!cleanName) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError('INSERISCI UN NOME VALIDO PER IL TEMA.');
      return;
    }

    const created = onCreate({
      name: cleanName,
      mode: selectedMode,
      base: selectedBase,
    });
    if (!created) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError('IMPOSSIBILE CREARE IL TEMA. VERIFICA IL LIMITE E IL NOME.');
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onClose();
  };

  const primaryContrast = getContrastTextColor(theme.colors.primary);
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
            <View style={styles.sheetDragStrip} {...dragStripHandlers}>
              <View
                style={[styles.sheetDragHandle, { backgroundColor: theme.colors.border }]}
              />
            </View>

            <View
              style={[styles.sheetHeaderRow, { borderBottomColor: theme.colors.border }]}
              {...headerPanHandlers}
            >
              <View style={styles.sheetHeaderTitleCol}>
                <Text style={[styles.sheetHeaderTitle, { color: theme.colors.text }]}>
                  CREA NUOVO TEMA
                </Text>
                <Text style={[styles.sheetHeaderSub, { color: theme.colors.textMuted }]}>
                  {currentCount} / {MAX_CUSTOM_THEMES} TEMI • SINCRONIZZATO CON KUROSYNC
                </Text>
              </View>
              <Pressable
                style={({ pressed }) => [
                  styles.sheetCloseBtn,
                  { backgroundColor: pressed ? `${theme.colors.text}14` : 'transparent' },
                ]}
                onPress={handleClose}
                accessibilityRole="button"
                accessibilityLabel="CHIUDI CREAZIONE TEMA"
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
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {error && (
                <View
                  style={[
                    styles.jsonFeedbackBox,
                    {
                      backgroundColor: `${theme.colors.error}1A`,
                      borderColor: theme.colors.error,
                    },
                  ]}
                >
                  <Ionicons name="alert-circle" size={16} color={theme.colors.error} />
                  <Text style={[styles.jsonFeedbackText, { color: theme.colors.error }]}>
                    {error}
                  </Text>
                </View>
              )}

              <View style={styles.sliderGroup}>
                <Text style={[styles.sectionMicroLabel, { color: theme.colors.textMuted }]}>
                  NOME TEMA
                </Text>
                <TextInput
                  key={`create-theme-name-${inputKey}`}
                  defaultValue=""
                  onChangeText={(txt) => {
                    nameRef.current = txt;
                  }}
                  onSubmitEditing={handleSubmit}
                  placeholder="ES. MIDNIGHT GOLD, ARDESIA..."
                  placeholderTextColor={theme.colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  returnKeyType="done"
                  maxLength={32}
                  style={[
                    styles.createThemeNameInput,
                    {
                      backgroundColor: theme.colors.background,
                      borderColor: error ? theme.colors.error : theme.colors.border,
                      color: theme.colors.text,
                    },
                  ]}
                  accessibilityLabel="NOME DEL NUOVO TEMA"
                />
              </View>

              <View style={styles.sliderGroup}>
                <Text style={[styles.sectionMicroLabel, { color: theme.colors.textMuted }]}>
                  MODALITÀ TEMA
                </Text>
                <View style={styles.createThemeOptionRow}>
                  {(['dark', 'light'] as const).map((m) => {
                    const active = selectedMode === m;
                    return (
                      <Pressable
                        key={m}
                        style={({ pressed }) => [
                          styles.createThemeOptionBtn,
                          {
                            backgroundColor: active ? theme.colors.focusCard : theme.colors.card,
                            borderColor: active ? theme.colors.primary : theme.colors.border,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setSelectedMode(m);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`MODALITÀ ${m.toUpperCase()}`}
                      >
                        <Ionicons
                          name={m === 'dark' ? 'moon' : 'sunny'}
                          size={15}
                          color={active ? theme.colors.primary : theme.colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.createThemeOptionText,
                            { color: active ? theme.colors.text : theme.colors.textSecondary },
                          ]}
                        >
                          {m.toUpperCase()}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.sliderGroup}>
                <Text style={[styles.sectionMicroLabel, { color: theme.colors.textMuted }]}>
                  COLORI INIZIALI
                </Text>
                <View style={styles.createThemeOptionRow}>
                  {(
                    [
                      { id: 'active' as const, label: 'COPIA TEMA ATTIVO' },
                      {
                        id: 'blank' as const,
                        label: `BASE ${selectedMode.toUpperCase()}`,
                      },
                    ] as const
                  ).map((opt) => {
                    const active = selectedBase === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        style={({ pressed }) => [
                          styles.createThemeOptionBtn,
                          {
                            backgroundColor: active ? theme.colors.focusCard : theme.colors.card,
                            borderColor: active ? theme.colors.primary : theme.colors.border,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setSelectedBase(opt.id);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={opt.label}
                      >
                        <Text
                          style={[
                            styles.createThemeOptionText,
                            { color: active ? theme.colors.text : theme.colors.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.jsonActionsRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.jsonActionBtn,
                    {
                      backgroundColor: theme.colors.card,
                      borderColor: theme.colors.border,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                  onPress={handleClose}
                  accessibilityRole="button"
                  accessibilityLabel="ANNULLA CREAZIONE TEMA"
                >
                  <Text style={[styles.jsonActionBtnText, { color: theme.colors.text }]}>
                    ANNULLA
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.jsonActionBtn,
                    {
                      flex: 1.4,
                      backgroundColor: theme.colors.primary,
                      borderColor: theme.colors.primary,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                  onPress={handleSubmit}
                  accessibilityRole="button"
                  accessibilityLabel="CREA E APRI STUDIO"
                >
                  <Ionicons name="add-circle-outline" size={16} color={primaryContrast} />
                  <Text style={[styles.jsonActionBtnText, { color: primaryContrast }]}>
                    CREA E APRI STUDIO
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};
