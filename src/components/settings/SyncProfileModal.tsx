import React, { useState, useEffect, useRef } from 'react';
import {
  Text,
  View,
  Modal,
  Pressable,
  TextInput,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { settingsStyles as styles } from './settings.styles';
import { SyncManager, type ProfileItem } from '@/services/sync';
import { getContrastTextColor } from '@/theme';
import { ProfileColorPicker, PROFILE_AVATAR_COLORS } from './ProfileColorPicker';

interface SyncProfileModalProps {
  visible: boolean;
  activeProfileId: string;
  theme: any;
  onClose: () => void;
  onProfileSelected: (profile: ProfileItem) => void;
  onProposeLogin?: () => void;
}

export const SyncProfileModal: React.FC<SyncProfileModalProps> = React.memo(({
  visible,
  activeProfileId,
  theme,
  onClose,
  onProfileSelected,
  onProposeLogin,
}) => {
  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [switchingProfileId, setSwitchingProfileId] = useState<string | null>(null);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isProxyBlocked, setIsProxyBlocked] = useState(false);
  const [isPausedPrompt, setIsPausedPrompt] = useState(false);

  // In-app profile creation state (IME-safe uncontrolled TextInput)
  const [viewMode, setViewMode] = useState<'list' | 'create'>('list');
  const [selectedColor, setSelectedColor] = useState<string>(PROFILE_AVATAR_COLORS[0]);
  const [isCreating, setIsCreating] = useState(false);
  const [createInputKey, setCreateInputKey] = useState(0);
  const [hasProfileName, setHasProfileName] = useState(false);
  const profileNameRef = useRef('');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onProposeLoginRef = useRef(onProposeLogin);
  onProposeLoginRef.current = onProposeLogin;

  const primaryContrast = getContrastTextColor(theme.colors.primary);
  const warningColor = theme.colors.warning || '#F59E0B';
  const errorColor = theme.colors.error || '#EF4444';
  const isBusy = Boolean(switchingProfileId) || isCreating;

  const loadProfiles = React.useCallback(async (): Promise<boolean> => {
    setIsLoading(true);
    setErrorMsg(null);
    setIsProxyBlocked(false);
    setIsPausedPrompt(false);
    setRetryFeedback(null);
    try {
      const res = await SyncManager.listProfilesWithRetries(2, (attempt, max) => {
        setRetryFeedback(`Connessione a KuroSync... (tentativo ${attempt} di ${max})`);
      });
      if (res.ok) {
        setProfiles(res.profiles);
        return true;
      }
      setIsProxyBlocked(Boolean(res.isProxyBlocked));
      setErrorMsg(res.error || 'Impossibile recuperare i profili');
      if (res.wasLoggedOut) {
        onCloseRef.current();
        onProposeLoginRef.current?.();
      }
      return false;
    } catch (err: any) {
      setErrorMsg(err?.message || 'Impossibile recuperare i profili');
      return false;
    } finally {
      setIsLoading(false);
      setRetryFeedback(null);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setViewMode('list');
      setSelectedColor(PROFILE_AVATAR_COLORS[0]);
      setIsCreating(false);
      profileNameRef.current = '';
      setHasProfileName(false);
      setCreateInputKey((k) => k + 1);
      setErrorMsg(null);
      setIsProxyBlocked(false);
      if (SyncManager.isPaused()) {
        setProfiles([]);
        setIsPausedPrompt(true);
      } else {
        setIsPausedPrompt(false);
        loadProfiles();
      }
    }
  }, [visible, loadProfiles]);

  const handleSelect = async (profile: ProfileItem) => {
    if (isBusy) return;
    if (profile.id === activeProfileId) {
      onClose();
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSwitchingProfileId(profile.id);
    setErrorMsg(null);
    setRetryFeedback(null);

    try {
      const res = await SyncManager.switchProfileWithRetries(profile.id, profile.name, 2, (attempt, max) => {
        setRetryFeedback(`Passaggio al profilo... (tentativo ${attempt} di ${max})`);
      });
      if (res.ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onProfileSelected(profile);
        onClose();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setIsProxyBlocked(Boolean(res.isProxyBlocked));
        setErrorMsg(res.error || 'Passaggio al profilo fallito');
        if (res.wasLoggedOut) {
          onClose();
          onProposeLogin?.();
        }
      }
    } catch (err: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setErrorMsg(err?.message || 'Errore durante il cambio profilo');
    } finally {
      setSwitchingProfileId(null);
      setRetryFeedback(null);
    }
  };

  const handleOpenCreateForm = () => {
    if (isLoading || isBusy) return;
    Haptics.selectionAsync().catch(() => {});
    profileNameRef.current = '';
    setHasProfileName(false);
    setSelectedColor(PROFILE_AVATAR_COLORS[profiles.length % PROFILE_AVATAR_COLORS.length]);
    setCreateInputKey((k) => k + 1);
    setErrorMsg(null);
    setViewMode('create');
  };

  const handleCancelCreate = () => {
    if (isBusy) return;
    Haptics.selectionAsync().catch(() => {});
    profileNameRef.current = '';
    setHasProfileName(false);
    setCreateInputKey((k) => k + 1);
    setErrorMsg(null);
    setViewMode('list');
  };

  const handleCreateAndActivate = async () => {
    if (isBusy) return;
    const trimmedName = profileNameRef.current.trim();
    if (!trimmedName) {
      setErrorMsg('INSERISCI UN NOME PER IL PROFILO');
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsCreating(true);
    setErrorMsg(null);
    setRetryFeedback('CREAZIONE PROFILO...');

    try {
      const createRes = await SyncManager.createProfile({
        name: trimmedName,
        avatarColor: selectedColor,
      });

      if (!createRes.ok || !createRes.profile) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setIsProxyBlocked(Boolean(createRes.isProxyBlocked));
        setErrorMsg(createRes.error || 'Impossibile creare il profilo');
        if (createRes.wasLoggedOut) {
          onClose();
          onProposeLogin?.();
        }
        return;
      }

      const createdProfile = createRes.profile;
      const listRes = await SyncManager.listProfilesWithRetries(1);
      if (listRes.ok) {
        setProfiles(listRes.profiles);
      } else {
        setProfiles((prev) => [...prev, createdProfile]);
      }

      setRetryFeedback(`ATTIVAZIONE PROFILO ${createdProfile.name}...`);
      const switchRes = await SyncManager.switchProfileWithRetries(
        createdProfile.id,
        createdProfile.name,
        2,
        (attempt, max) => {
          setRetryFeedback(`Passaggio al profilo... (tentativo ${attempt} di ${max})`);
        }
      );

      if (switchRes.ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onProfileSelected(createdProfile);
        onClose();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setIsProxyBlocked(Boolean(switchRes.isProxyBlocked));
        setErrorMsg(switchRes.error || 'Profilo creato, ma passaggio non riuscito');
        if (switchRes.wasLoggedOut) {
          onClose();
          onProposeLogin?.();
        } else {
          setViewMode('list');
        }
      }
    } catch (err: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setErrorMsg(err?.message || 'Errore durante la creazione del profilo');
    } finally {
      setIsCreating(false);
      setRetryFeedback(null);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      statusBarTranslucent={true}
      onRequestClose={() => {
        if (!isBusy) onClose();
      }}
    >
      <Pressable
        style={styles.syncModalOverlay}
        onPress={() => {
          if (!isBusy) onClose();
        }}
        accessibilityRole="none"
      >
        <Pressable
          style={[
            styles.syncModalCard,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <View style={styles.syncModalHeader}>
            <View style={styles.syncModalTitleRow}>
              <Ionicons
                name={
                  viewMode === 'create'
                    ? 'person-add-outline'
                    : isPausedPrompt
                      ? 'pause-circle-outline'
                      : errorMsg && profiles.length === 0
                        ? 'cloud-offline-outline'
                        : 'people-outline'
                }
                size={18}
                color={
                  viewMode === 'create'
                    ? theme.colors.primary
                    : isPausedPrompt
                      ? warningColor
                      : errorMsg && profiles.length === 0
                        ? isProxyBlocked
                          ? warningColor
                          : errorColor
                        : theme.colors.primary
                }
              />
              <Text style={[styles.syncModalTitle, { color: theme.colors.text }]}>
                {viewMode === 'create'
                  ? 'NUOVO PROFILO'
                  : isPausedPrompt
                    ? 'KUROSYNC IN PAUSA'
                    : errorMsg && profiles.length === 0
                      ? 'ERRORE KUROSYNC'
                      : 'CAMBIA PROFILO'}
              </Text>
            </View>
            <Pressable
              style={styles.syncModalCloseBtn}
              onPress={onClose}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel="CHIUDI"
            >
              <Ionicons name="close-outline" size={22} color={theme.colors.textMuted} />
            </Pressable>
          </View>

          {isLoading || switchingProfileId || isCreating ? (
            <View style={{ paddingVertical: 24, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              {retryFeedback ? (
                <Text
                  style={{
                    fontFamily: 'monospace',
                    fontSize: 12,
                    fontWeight: '700',
                    color: theme.colors.textMuted,
                    textTransform: 'uppercase',
                    textAlign: 'center',
                  }}
                >
                  {retryFeedback}
                </Text>
              ) : null}
            </View>
          ) : viewMode === 'create' ? (
            <View style={styles.profileCreateForm}>
              <View style={styles.syncFieldGroup}>
                <Text style={[styles.syncFieldLabel, { color: theme.colors.textMuted }]}>
                  NOME PROFILO
                </Text>
                <TextInput
                  key={`profile-name-${createInputKey}`}
                  style={[
                    styles.syncInput,
                    {
                      backgroundColor: theme.colors.card,
                      borderColor: errorMsg ? theme.colors.error || '#EF4444' : theme.colors.border,
                      color: theme.colors.text,
                    },
                  ]}
                  defaultValue=""
                  onChangeText={(text) => {
                    profileNameRef.current = text;
                    const nonEmpty = text.trim().length > 0;
                    if (nonEmpty !== hasProfileName) {
                      setHasProfileName(nonEmpty);
                    }
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Es. Marco, Salotto, Ospiti"
                  placeholderTextColor={theme.colors.textMuted}
                  maxLength={40}
                  autoCapitalize="words"
                  autoCorrect={false}
                  spellCheck={false}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  disableFullscreenUI={true}
                  returnKeyType="done"
                  onSubmitEditing={handleCreateAndActivate}
                  accessibilityLabel="NOME PROFILO"
                />
              </View>

              <View style={styles.syncFieldGroup}>
                <Text style={[styles.syncFieldLabel, { color: theme.colors.textMuted }]}>
                  COLORE AVATAR
                </Text>
                <ProfileColorPicker
                  selectedColor={selectedColor}
                  onSelectColor={setSelectedColor}
                  disabled={isBusy}
                  borderColor={theme.colors.text}
                />
              </View>

              {errorMsg ? (
                <View
                  style={[
                    styles.syncNoticeBox,
                    {
                      backgroundColor: `${theme.colors.error || '#EF4444'}18`,
                      borderColor: theme.colors.error || '#EF4444',
                    },
                  ]}
                >
                  <Ionicons name="alert-circle" size={15} color={theme.colors.error || '#EF4444'} />
                  <Text style={[styles.syncNoticeText, { color: theme.colors.error || '#EF4444' }]}>
                    {errorMsg}
                  </Text>
                </View>
              ) : null}

              <View style={styles.profileCreateActions}>
                <Pressable
                  style={[
                    styles.syncBtn,
                    {
                      flex: 1,
                      backgroundColor: theme.colors.card,
                      borderColor: theme.colors.border,
                    },
                  ]}
                  onPress={handleCancelCreate}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel="ANNULLA CREAZIONE PROFILO"
                >
                  <Text style={[styles.syncBtnText, { color: theme.colors.text }]}>
                    INDIETRO
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.syncBtn,
                    {
                      flex: 1.4,
                      backgroundColor: theme.colors.primary,
                      borderColor: theme.colors.primary,
                      opacity: hasProfileName ? 1 : 0.7,
                    },
                  ]}
                  onPress={handleCreateAndActivate}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel="CREA E ATTIVA PROFILO"
                >
                  <Ionicons name="checkmark-circle-outline" size={16} color={primaryContrast} />
                  <Text style={[styles.syncBtnText, { color: primaryContrast }]}>
                    CREA E ATTIVA
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : isPausedPrompt ? (
            <View style={{ gap: 12 }}>
              <View
                style={[
                  styles.syncNoticeBox,
                  {
                    backgroundColor: `${warningColor}18`,
                    borderColor: warningColor,
                    marginTop: 0,
                  },
                ]}
              >
                <Ionicons name="pause-circle-outline" size={16} color={warningColor} />
                <Text style={[styles.syncNoticeText, { color: warningColor }]}>
                  SINCRONIZZAZIONE IN PAUSA. RIPRENDI LA SYNC O CARICA I PROFILI MANUALMENTE.
                </Text>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  style={[
                    styles.syncBtn,
                    {
                      flex: 1,
                      backgroundColor: theme.colors.card,
                      borderColor: theme.colors.border,
                    },
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    loadProfiles();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="CARICA PROFILI"
                >
                  <Ionicons name="refresh-outline" size={15} color={theme.colors.text} />
                  <Text style={[styles.syncBtnText, { color: theme.colors.text }]} numberOfLines={1}>
                    CARICA
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.syncBtn,
                    {
                      flex: 1.2,
                      backgroundColor: theme.colors.primary,
                      borderColor: theme.colors.primary,
                    },
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    SyncManager.setPaused(false);
                    loadProfiles();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="RIPRENDI SINCRONIZZAZIONE"
                >
                  <Ionicons name="play-circle-outline" size={15} color={primaryContrast} />
                  <Text style={[styles.syncBtnText, { color: primaryContrast }]} numberOfLines={1}>
                    RIPRENDI SYNC
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              {errorMsg ? (
                <View style={{ gap: 12 }}>
                  <View
                    style={[
                      styles.syncNoticeBox,
                      {
                        backgroundColor: `${isProxyBlocked ? warningColor : errorColor}18`,
                        borderColor: isProxyBlocked ? warningColor : errorColor,
                        marginTop: 0,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isProxyBlocked ? 'cloud-offline-outline' : 'alert-circle'}
                      size={16}
                      color={isProxyBlocked ? warningColor : errorColor}
                    />
                    <Text
                      style={[
                        styles.syncNoticeText,
                        { color: isProxyBlocked ? warningColor : errorColor },
                      ]}
                    >
                      {errorMsg}
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {isProxyBlocked && !SyncManager.isPaused() ? (
                      <Pressable
                        style={[
                          styles.syncBtn,
                          {
                            flex: 1,
                            backgroundColor: warningColor,
                            borderColor: warningColor,
                          },
                        ]}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          SyncManager.setPaused(true);
                          onClose();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="PAUSA SINCRONIZZAZIONE"
                      >
                        <Ionicons
                          name="pause-circle-outline"
                          size={15}
                          color={getContrastTextColor(warningColor)}
                        />
                        <Text
                          style={[
                            styles.syncBtnText,
                            { color: getContrastTextColor(warningColor) },
                          ]}
                          numberOfLines={1}
                        >
                          PAUSA SYNC
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      style={[
                        styles.syncBtn,
                        {
                          flex: 1,
                          backgroundColor: theme.colors.card,
                          borderColor: isProxyBlocked ? warningColor : errorColor,
                        },
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        loadProfiles();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="RIPROVA"
                    >
                      <Ionicons
                        name="refresh-outline"
                        size={15}
                        color={isProxyBlocked ? warningColor : errorColor}
                      />
                      <Text
                        style={[
                          styles.syncBtnText,
                          { color: isProxyBlocked ? warningColor : errorColor },
                        ]}
                        numberOfLines={1}
                      >
                        RIPROVA
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}

              {profiles.length === 0 && !errorMsg ? (
                <Text style={[styles.syncDesc, { color: theme.colors.textMuted }]}>
                  NESSUN PROFILO DISPONIBILE
                </Text>
              ) : profiles.length > 0 ? (
                <ScrollView style={{ maxHeight: 260 }} showsVerticalScrollIndicator={false}>
                  <View style={{ gap: 8 }}>
                    {profiles.map((p) => {
                      const isSelected = p.id === activeProfileId;
                      const isSwitchingThis = switchingProfileId === p.id;
                      const color = p.avatarColor || p.avatar_color || theme.colors.primary;

                      return (
                        <Pressable
                          key={p.id}
                          style={[
                            styles.syncProfileItem,
                            {
                              backgroundColor: isSelected
                                ? `${theme.colors.primary}18`
                                : theme.colors.card,
                              borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                            },
                          ]}
                          onPress={() => handleSelect(p)}
                          disabled={isBusy}
                          accessibilityRole="button"
                          accessibilityLabel={`PROFILO ${p.name}`}
                        >
                          <View style={styles.syncProfileItemLeft}>
                            <View
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 8,
                                backgroundColor: color,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Ionicons name="person" size={18} color="#FFFFFF" />
                            </View>
                            <View>
                              <Text style={[styles.syncProfileItemText, { color: theme.colors.text }]}>
                                {p.name}
                              </Text>
                              {isSelected ? (
                                <Text
                                  style={{
                                    color: theme.colors.primary,
                                    fontFamily: 'monospace',
                                    fontSize: 9,
                                    fontWeight: '800',
                                  }}
                                >
                                  ATTIVO SU QUESTO DISPOSITIVO
                                </Text>
                              ) : null}
                            </View>
                          </View>

                          {isSwitchingThis ? (
                            <ActivityIndicator size="small" color={theme.colors.primary} />
                          ) : isSelected ? (
                            <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              ) : null}

              {!errorMsg ? (
                <Pressable
                  style={[
                    styles.profileCreateBtn,
                    {
                      backgroundColor: `${theme.colors.primary}18`,
                      borderColor: `${theme.colors.primary}66`,
                    },
                  ]}
                  onPress={handleOpenCreateForm}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel="NUOVO PROFILO"
                >
                  <Ionicons name="add-circle-outline" size={17} color={theme.colors.primary} />
                  <Text style={[styles.profileCreateBtnText, { color: theme.colors.primary }]}>
                    + NUOVO PROFILO
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
});
