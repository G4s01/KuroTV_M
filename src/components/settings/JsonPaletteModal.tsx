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
  parseThemePaletteJson,
  serializeThemePaletteJson,
  type Theme,
  type ThemeColors,
  type ThemeMode,
} from '@/theme';
import { appearanceStyles as styles } from './appearance.styles';

type ExportScope = 'single' | 'dual';

export interface JsonPaletteModalProps {
  visible: boolean;
  mode: ThemeMode;
  colors: ThemeColors;
  customPalettes: {
    dark: Partial<ThemeColors>;
    light: Partial<ThemeColors>;
  };
  theme: Theme;
  onImport: (sanitizedColors: Partial<ThemeColors>, targetMode: ThemeMode) => void;
  onImportDual?: (palettes: {
    dark: Partial<ThemeColors>;
    light: Partial<ThemeColors>;
  }) => void;
  onClose: () => void;
}

export const JsonPaletteModal: React.FC<JsonPaletteModalProps> = ({
  visible,
  mode,
  colors,
  customPalettes,
  theme,
  onImport,
  onImportDual,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [scope, setScope] = React.useState<ExportScope>('single');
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

  const buildPayload = React.useCallback(
    (targetScope: ExportScope): string =>
      targetScope === 'dual'
        ? serializeThemePaletteJson({ kind: 'dual', customPalettes })
        : serializeThemePaletteJson({ kind: 'single', mode, colors }),
    [colors, customPalettes, mode]
  );

  React.useEffect(() => {
    if (visible) {
      const payload = buildPayload('single');
      setScope('single');
      draftRef.current = payload;
      setDefaultText(payload);
      setInputKey((k) => k + 1);
      setJsonError(null);
      setJsonNotice(null);
      setCopied(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const handleScopeChange = (nextScope: ExportScope) => {
    Haptics.selectionAsync().catch(() => {});
    const payload = buildPayload(nextScope);
    setScope(nextScope);
    draftRef.current = payload;
    setDefaultText(payload);
    setInputKey((k) => k + 1);
    setJsonError(null);
    setJsonNotice(null);
    setCopied(false);
  };

  const handleClose = () => {
    Haptics.selectionAsync().catch(() => {});
    onClose();
  };

  const handleCopy = async () => {
    Haptics.selectionAsync().catch(() => {});
    const payload = draftRef.current.trim().length > 0 ? draftRef.current : buildPayload(scope);
    draftRef.current = payload;
    setDefaultText(payload);
    setInputKey((k) => k + 1);
    try {
      await Clipboard.setStringAsync(payload);
      setCopied(true);
      setJsonNotice(
        scope === 'dual'
          ? 'PALETTE DUAL-MODE JSON COPIATA NEGLI APPUNTI.'
          : 'PALETTE JSON COPIATA NEGLI APPUNTI.'
      );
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

    const parsed = parseThemePaletteJson(draftRef.current, mode);
    if (!parsed.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setJsonError(parsed.error);
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (parsed.kind === 'dual') {
      if (onImportDual) {
        onImportDual(parsed.customPalettes);
      } else {
        if (parsed.darkCount > 0) onImport(parsed.customPalettes.dark, 'dark');
        if (parsed.lightCount > 0) onImport(parsed.customPalettes.light, 'light');
      }
      setJsonNotice(
        `IMPORTATI ${parsed.tokenCount} TOKEN (DARK: ${parsed.darkCount}, LIGHT: ${parsed.lightCount}).`
      );
      return;
    }

    onImport(parsed.colors, parsed.mode);
    setJsonNotice(
      `IMPORTATI ${parsed.tokenCount} TOKEN IN ${parsed.mode.toUpperCase()}.`
    );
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
                  SINGOLO, MAPPA PIATTA O DUAL-MODE • KUROTV &amp; KUROSYNC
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
              <View style={styles.jsonScopeRow}>
                {(
                  [
                    { id: 'single' as const, label: `SINGOLO (${mode.toUpperCase()})` },
                    { id: 'dual' as const, label: 'DUAL-MODE (DARK + LIGHT)' },
                  ] as const
                ).map((item) => {
                  const active = scope === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      style={({ pressed }) => [
                        styles.jsonScopeBtn,
                        {
                          backgroundColor: active ? theme.colors.focusCard : theme.colors.card,
                          borderColor: active ? theme.colors.primary : theme.colors.border,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                      onPress={() => handleScopeChange(item.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`ESPORTA ${item.label}`}
                    >
                      <Text
                        style={[
                          styles.jsonScopeBtnText,
                          { color: active ? theme.colors.text : theme.colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.sectionMicroLabel, { color: theme.colors.textMuted }]}>
                {scope === 'dual'
                  ? 'FORMATO DUAL-MODE ({ version: 1, customPalettes: { dark, light } })'
                  : 'PALETTE COMPLETA (JSON SINGOLO O MAPPA PIATTA)'}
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
