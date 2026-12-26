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
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useBottomSheetDragDismiss } from '@/components/useBottomSheetDragDismiss';
import {
  getContrastTextColor,
  sanitizeCustomThemeColors,
  type Theme,
  type ThemeColors,
  type ThemeMode,
} from '@/theme';
import { appearanceStyles as styles } from './appearance.styles';

export interface JsonPaletteModalProps {
  visible: boolean;
  mode: ThemeMode;
  colors: ThemeColors;
  theme: Theme;
  onImport: (sanitizedColors: Partial<ThemeColors>, targetMode: ThemeMode) => void;
  onClose: () => void;
}

export const JsonPaletteModal: React.FC<JsonPaletteModalProps> = ({
  visible,
  mode,
  colors,
  theme,
  onImport,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [jsonError, setJsonError] = React.useState<string | null>(null);
  const [jsonNotice, setJsonNotice] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  // IME-safe uncontrolled multiline TextInput
  const [defaultText, setDefaultText] = React.useState('');
  const [inputKey, setInputKey] = React.useState(0);
  const draftRef = React.useRef('');

  const { translateY, dragStripHandlers, headerPanHandlers } = useBottomSheetDragDismiss({
    isVisible: visible,
    onClose,
  });

  React.useEffect(() => {
    if (visible) {
      const payload = JSON.stringify({ version: 1, mode, colors }, null, 2);
      draftRef.current = payload;
      setDefaultText(payload);
      setInputKey((k) => k + 1);
      setJsonError(null);
      setJsonNotice(null);
      setCopied(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const handleClose = () => {
    Haptics.selectionAsync().catch(() => {});
    onClose();
  };

  const handleCopy = async () => {
    Haptics.selectionAsync().catch(() => {});
    const payload = JSON.stringify({ version: 1, mode, colors }, null, 2);
    draftRef.current = payload;
    setDefaultText(payload);
    setInputKey((k) => k + 1);
    try {
      await Clipboard.setStringAsync(payload);
      setCopied(true);
      setJsonNotice('PALETTE JSON COPIATA NEGLI APPUNTI.');
      setJsonError(null);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setJsonNotice('IMPOSSIBILE COPIARE AUTOMATICAMENTE. USA SELEZIONA TUTTO.');
    }
  };

  const handlePaste = async () => {
    Haptics.selectionAsync().catch(() => {});
    try {
      const clip = await Clipboard.getStringAsync();
      if (!clip || !clip.trim()) {
        setJsonError('GLI APPUNTI SONO VUOTI.');
        setJsonNotice(null);
        return;
      }
      draftRef.current = clip.trim();
      setDefaultText(clip.trim());
      setInputKey((k) => k + 1);
      setJsonError(null);
      setJsonNotice('TESTO INCOLLATO. PREMI APPLICA JSON PER IMPORTARE.');
    } catch {
      setJsonError('IMPOSSIBILE LEGGERE GLI APPUNTI.');
      setJsonNotice(null);
    }
  };

  const handleApply = () => {
    setJsonError(null);
    setJsonNotice(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(draftRef.current);
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setJsonError('JSON NON VALIDO. CONTROLLA PARENTESI E VIRGOLE.');
      return;
    }

    const rawObj =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    if (!rawObj) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setJsonError('IL JSON DEVE ESSERE UN OGGETTO CON I COLORI DEL TEMA.');
      return;
    }

    const candidateColors =
      rawObj.colors && typeof rawObj.colors === 'object' && !Array.isArray(rawObj.colors)
        ? rawObj.colors
        : rawObj;
    const sanitized = sanitizeCustomThemeColors(candidateColors);
    const count = Object.keys(sanitized).length;
    if (count === 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setJsonError('NESSUN TOKEN COLORE VALIDO TROVATO NEL JSON.');
      return;
    }

    const targetMode: ThemeMode =
      rawObj.mode === 'light' || rawObj.mode === 'dark' ? rawObj.mode : mode;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onImport(sanitized, targetMode);
    setJsonNotice(`IMPORTATI ${count} COLORI IN CUSTOM ${targetMode.toUpperCase()}.`);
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
                  IMPORTA / ESPORTA JSON
                </Text>
                <Text style={[styles.sheetHeaderSub, { color: theme.colors.textMuted }]}>
                  COMPATIBILE CON KUROTV DESKTOP
                </Text>
              </View>
              <Pressable
                style={({ pressed }) => [
                  styles.sheetCloseBtn,
                  { backgroundColor: pressed ? `${theme.colors.text}14` : 'transparent' },
                ]}
                onPress={handleClose}
                accessibilityRole="button"
                accessibilityLabel="CHIUDI PANNELLO JSON"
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
              <Text style={[styles.sectionMicroLabel, { color: theme.colors.textMuted }]}>
                PALETTE COMPLETA (JSON)
              </Text>

              <TextInput
                key={`json-editor-${inputKey}`}
                defaultValue={defaultText}
                onChangeText={(txt) => {
                  draftRef.current = txt;
                }}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                style={[
                  styles.jsonTextInput,
                  {
                    backgroundColor: theme.colors.background,
                    borderColor: jsonError ? theme.colors.error : theme.colors.border,
                    color: theme.colors.text,
                  },
                ]}
                accessibilityLabel="JSON PALETTE TEMA PERSONALIZZATO"
              />

              {jsonError && (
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
                    {jsonError}
                  </Text>
                </View>
              )}

              {jsonNotice && (
                <View
                  style={[
                    styles.jsonFeedbackBox,
                    {
                      backgroundColor: `${theme.colors.success}1A`,
                      borderColor: theme.colors.success,
                    },
                  ]}
                >
                  <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} />
                  <Text style={[styles.jsonFeedbackText, { color: theme.colors.success }]}>
                    {jsonNotice}
                  </Text>
                </View>
              )}

              <View style={styles.jsonActionsRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.jsonActionBtn,
                    {
                      backgroundColor: theme.colors.card,
                      borderColor: copied ? theme.colors.success : theme.colors.border,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                  onPress={handleCopy}
                  accessibilityRole="button"
                  accessibilityLabel="COPIA JSON"
                >
                  <Ionicons
                    name={copied ? 'checkmark' : 'copy-outline'}
                    size={15}
                    color={copied ? theme.colors.success : theme.colors.text}
                  />
                  <Text
                    style={[
                      styles.jsonActionBtnText,
                      { color: copied ? theme.colors.success : theme.colors.text },
                    ]}
                  >
                    {copied ? 'COPIATO' : 'COPIA'}
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.jsonActionBtn,
                    {
                      backgroundColor: theme.colors.card,
                      borderColor: theme.colors.border,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                  onPress={handlePaste}
                  accessibilityRole="button"
                  accessibilityLabel="INCOLLA JSON DAGLI APPUNTI"
                >
                  <Ionicons name="clipboard-outline" size={15} color={theme.colors.text} />
                  <Text style={[styles.jsonActionBtnText, { color: theme.colors.text }]}>
                    INCOLLA
                  </Text>
                </Pressable>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.doneBtn,
                  { backgroundColor: theme.colors.primary, opacity: pressed ? 0.85 : 1 },
                ]}
                onPress={handleApply}
                accessibilityRole="button"
                accessibilityLabel="APPLICA JSON"
              >
                <Text style={[styles.doneBtnText, { color: primaryContrast }]}>
                  APPLICA JSON
                </Text>
              </Pressable>
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};
