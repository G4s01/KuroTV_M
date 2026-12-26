import React from 'react';
import { View, Text, TextInput, Pressable, Keyboard } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { getContrastTextColor, type Theme } from '@/theme';
import type { CommentScope, CommentSortOrder } from '@/types';
import type {
  CommentAuthorFilter,
  CommentAuthorOption,
} from './comment-filters';
import { commentsStyles as styles } from './comments.styles';

export interface CommentsToolbarProps {
  scope: CommentScope;
  hasEpisodeScope: boolean;
  episodeNumber?: number;
  canSwitchPrevEpisode?: boolean;
  canSwitchNextEpisode?: boolean;
  onScopeChange: (scope: CommentScope) => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  appliedSearch: string;
  resetToken: number;
  onSubmitSearch: (query: string) => void;
  onClearSearch: () => void;
  authors: CommentAuthorOption[];
  authorFilter: CommentAuthorFilter | null;
  onOpenAuthorPicker: () => void;
  onClearAuthorFilter: () => void;
  sortOrder: CommentSortOrder;
  onToggleSort: () => void;
  totalCount: number;
  filteredCount: number;
  onResetAllFilters: () => void;
  theme: Theme;
}

export const CommentsToolbar = React.memo<CommentsToolbarProps>(
  function CommentsToolbar({
    scope,
    hasEpisodeScope,
    episodeNumber,
    canSwitchPrevEpisode = false,
    canSwitchNextEpisode = false,
    onScopeChange,
    onPrevEpisode,
    onNextEpisode,
    appliedSearch,
    resetToken,
    onSubmitSearch,
    onClearSearch,
    authors,
    authorFilter,
    onOpenAuthorPicker,
    onClearAuthorFilter,
    sortOrder,
    onToggleSort,
    totalCount,
    filteredCount,
    onResetAllFilters,
    theme,
  }) {
    const primaryContrast = getContrastTextColor(theme.colors.primary);
    const inputRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
    // Uncontrolled TextInput per AGENTS.md Rule 9: prevents Android IME SPAN_COMPOSING drops
    const lastNativeTextRef = React.useRef(appliedSearch);
    const isTypingRef = React.useRef(false);
    const [hasText, setHasText] = React.useState(appliedSearch.length > 0);
    const [inputKey, setInputKey] = React.useState(0);
    const lastResetTokenRef = React.useRef(resetToken);

    React.useEffect(() => {
      if (resetToken !== lastResetTokenRef.current) {
        lastResetTokenRef.current = resetToken;
        isTypingRef.current = false;
        lastNativeTextRef.current = appliedSearch;
        setHasText(appliedSearch.length > 0);
        setInputKey((k) => k + 1);
      }
    }, [resetToken, appliedSearch]);

    const handleChangeText = React.useCallback((text: string) => {
      lastNativeTextRef.current = text;
      isTypingRef.current = true;
      setHasText((prev) => {
        const next = text.length > 0;
        return prev === next ? prev : next;
      });
    }, []);

    const handleSubmit = React.useCallback(() => {
      isTypingRef.current = false;
      const trimmed = lastNativeTextRef.current.trim();
      Keyboard.dismiss();
      onSubmitSearch(trimmed);
    }, [onSubmitSearch]);

    const handleClear = React.useCallback(() => {
      isTypingRef.current = false;
      lastNativeTextRef.current = '';
      setHasText(false);
      inputRef.current?.clear();
      onClearSearch();
    }, [onClearSearch]);

    const hasActiveFilters = Boolean(appliedSearch.trim() || authorFilter);
    const showEpNav =
      scope === 'episode' &&
      hasEpisodeScope &&
      Boolean(onPrevEpisode || onNextEpisode);

    return (
      <View
        style={[
          styles.toolbar,
          {
            backgroundColor: theme.colors.background,
            borderBottomColor: theme.colors.border,
          },
        ]}
      >
        <View style={styles.scopeRow}>
          <View style={styles.scopeTabs}>
            {hasEpisodeScope && (
              <Pressable
                style={[
                  styles.scopeTab,
                  {
                    backgroundColor:
                      scope === 'episode'
                        ? theme.colors.primary
                        : theme.colors.card,
                    borderColor:
                      scope === 'episode'
                        ? theme.colors.primary
                        : theme.colors.border,
                  },
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onScopeChange('episode');
                }}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityState={{ selected: scope === 'episode' }}
              >
                <Text
                  style={[
                    styles.scopeTabText,
                    {
                      color:
                        scope === 'episode'
                          ? primaryContrast
                          : theme.colors.text,
                    },
                  ]}
                >
                  EPISODIO{typeof episodeNumber === 'number' ? ` ${episodeNumber}` : ''}
                </Text>
              </Pressable>
            )}

            <Pressable
              style={[
                styles.scopeTab,
                {
                  backgroundColor:
                    scope === 'anime'
                      ? theme.colors.primary
                      : theme.colors.card,
                  borderColor:
                    scope === 'anime'
                      ? theme.colors.primary
                      : theme.colors.border,
                },
              ]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                onScopeChange('anime');
              }}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityState={{ selected: scope === 'anime' }}
            >
              <Text
                style={[
                  styles.scopeTabText,
                  {
                    color:
                      scope === 'anime' ? primaryContrast : theme.colors.text,
                  },
                ]}
              >
                SERIE
              </Text>
            </Pressable>
          </View>

          {showEpNav && (
            <View style={styles.epNavGroup}>
              <Pressable
                style={[
                  styles.epNavBtn,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: theme.colors.border,
                  },
                  !canSwitchPrevEpisode && styles.epNavBtnDisabled,
                ]}
                disabled={!canSwitchPrevEpisode}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onPrevEpisode?.();
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="COMMENTI EPISODIO PRECEDENTE"
              >
                <Ionicons
                  name="chevron-back"
                  size={16}
                  color={theme.colors.text}
                />
              </Pressable>

              <Pressable
                style={[
                  styles.epNavBtn,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: theme.colors.border,
                  },
                  !canSwitchNextEpisode && styles.epNavBtnDisabled,
                ]}
                disabled={!canSwitchNextEpisode}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onNextEpisode?.();
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="COMMENTI EPISODIO SUCCESSIVO"
              >
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={theme.colors.text}
                />
              </Pressable>
            </View>
          )}
        </View>

        <View style={styles.searchRow}>
          <View
            style={[
              styles.searchInputWrap,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Ionicons
              name="search"
              size={14}
              color={theme.colors.textMuted}
            />
            <TextInput
              key={inputKey}
              ref={inputRef}
              style={[styles.searchInput, { color: theme.colors.text }]}
              placeholder="CERCA NEI COMMENTI..."
              placeholderTextColor={theme.colors.textMuted}
              defaultValue={lastNativeTextRef.current}
              onChangeText={handleChangeText}
              onSubmitEditing={handleSubmit}
              returnKeyType="search"
              inputMode="search"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              autoComplete="off"
              textContentType="none"
              importantForAutofill="no"
              disableFullscreenUI={true}
              accessibilityLabel="CERCA NEI COMMENTI"
            />
            {(hasText || appliedSearch.length > 0) && (
              <Pressable
                style={styles.searchClearBtn}
                onPress={handleClear}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="PULISCI RICERCA COMMENTI"
              >
                <Ionicons
                  name="close-circle"
                  size={16}
                  color={theme.colors.textMuted}
                />
              </Pressable>
            )}
          </View>

          <Pressable
            style={[
              styles.searchSubmitBtn,
              {
                backgroundColor: theme.colors.primary,
                borderColor: theme.colors.primary,
              },
            ]}
            onPress={handleSubmit}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="ESEGUI RICERCA NEI COMMENTI"
          >
            <Text
              style={[styles.searchSubmitText, { color: primaryContrast }]}
            >
              CERCA
            </Text>
          </Pressable>
        </View>

        <View style={styles.filtersRow}>
          <Pressable
            style={[
              styles.userFilterBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: authorFilter
                  ? theme.colors.primary
                  : theme.colors.border,
              },
            ]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              Keyboard.dismiss();
              onOpenAuthorPicker();
            }}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="FILTRA PER UTENTE"
          >
            <Ionicons
              name="person-outline"
              size={13}
              color={
                authorFilter
                  ? theme.colors.primary
                  : theme.colors.textSecondary
              }
            />
            <Text
              style={[styles.userFilterBtnText, { color: theme.colors.text }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {authorFilter
                ? `@${authorFilter.name}`
                : `TUTTI GLI UTENTI (${authors.length})`}
            </Text>
            <Ionicons
              name="chevron-down"
              size={13}
              color={theme.colors.textMuted}
            />
          </Pressable>

          <Pressable
            style={[
              styles.sortBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
              },
            ]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onToggleSort();
            }}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={
              sortOrder === 'newest'
                ? 'ORDINE PIÙ RECENTI'
                : 'ORDINE MENO RECENTI'
            }
          >
            <Ionicons
              name="swap-vertical"
              size={13}
              color={theme.colors.textSecondary}
            />
            <Text style={[styles.sortBtnText, { color: theme.colors.text }]}>
              {sortOrder === 'newest' ? 'RECENTI' : 'MENO RECENTI'}
            </Text>
          </Pressable>

          <Text
            style={[styles.countLabel, { color: theme.colors.textSecondary }]}
          >
            {hasActiveFilters
              ? `${filteredCount}/${totalCount}`
              : `${totalCount}`}
          </Text>
        </View>

        {hasActiveFilters && (
          <View style={styles.activeChipsRow}>
            {authorFilter && (
              <Pressable
                style={[
                  styles.activeChip,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.primary,
                  },
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onClearAuthorFilter();
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`RIMUOVI FILTRO UTENTE ${authorFilter.name.toUpperCase()}`}
              >
                <Text
                  style={[styles.activeChipText, { color: theme.colors.text }]}
                  numberOfLines={1}
                >
                  UTENTE: @{authorFilter.name}
                </Text>
                <Ionicons name="close" size={12} color={theme.colors.text} />
              </Pressable>
            )}

            {appliedSearch.trim().length > 0 && (
              <Pressable
                style={[
                  styles.activeChip,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.primary,
                  },
                ]}
                onPress={handleClear}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="RIMUOVI FILTRO RICERCA"
              >
                <Text
                  style={[styles.activeChipText, { color: theme.colors.text }]}
                  numberOfLines={1}
                >
                  &ldquo;{appliedSearch.trim()}&rdquo;
                </Text>
                <Ionicons name="close" size={12} color={theme.colors.text} />
              </Pressable>
            )}

            <Pressable
              style={styles.resetFiltersBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                onResetAllFilters();
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="AZZERA TUTTI I FILTRI"
            >
              <Text
                style={[
                  styles.resetFiltersText,
                  { color: theme.colors.primary },
                ]}
              >
                AZZERA
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  }
);
