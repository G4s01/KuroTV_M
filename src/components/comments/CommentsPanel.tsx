import React from 'react';
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  Linking,
  TouchableWithoutFeedback,
  type GestureResponderHandlers,
} from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAnimeComments } from '@/services/queries';
import { useTheme } from '@/theme';
import type {
  AnimeComment,
  AnimeCommentInfo,
  CommentScope,
  CommentSortOrder,
  Episode,
} from '@/types';
import {
  extractCommentAuthors,
  filterAndSortComments,
  matchesAuthorFilter,
  normalizeAuthorName,
  type CommentAuthorFilter,
  type CommentAuthorOption,
} from './comment-filters';
import { CommentCard } from './CommentCard';
import { CommentsToolbar } from './CommentsToolbar';
import { commentsStyles as styles } from './comments.styles';

export interface CommentsPanelProps {
  isActive: boolean;
  onClose: () => void;
  animeId: string;
  animeTitle: string;
  animeCommentInfo?: AnimeCommentInfo | null;
  initialScope?: CommentScope;
  episode?: Episode | null;
  episodes?: Episode[];
  onSelectEpisode?: (episode: Episode) => void;
  dragStripHandlers?: GestureResponderHandlers;
  headerPanHandlers?: GestureResponderHandlers;
  topPadding?: number;
  bottomPadding?: number;
  extraListBottomPadding?: number;
  horizontalPadding?: number;
}

const ItemSeparator = () => <View style={styles.cardSpacer} />;

export const CommentsPanel: React.FC<CommentsPanelProps> = ({
  isActive,
  onClose,
  animeId,
  animeTitle,
  animeCommentInfo,
  initialScope = 'anime',
  episode,
  episodes = [],
  onSelectEpisode,
  dragStripHandlers,
  headerPanHandlers,
  topPadding = 0,
  bottomPadding = 0,
  extraListBottomPadding = 0,
  horizontalPadding = 0,
}) => {
  const { theme } = useTheme();
  const listRef = React.useRef<FlashListRef<AnimeComment>>(null);

  const hasEpisodeScope = Boolean(episode);
  const [scope, setScope] = React.useState<CommentScope>(
    initialScope === 'episode' && hasEpisodeScope ? 'episode' : 'anime'
  );
  const [appliedSearch, setAppliedSearch] = React.useState('');
  const [searchResetToken, setSearchResetToken] = React.useState(0);
  const [authorFilter, setAuthorFilter] =
    React.useState<CommentAuthorFilter | null>(null);
  const [sortOrder, setSortOrder] = React.useState<CommentSortOrder>('newest');
  const [isAuthorPickerOpen, setIsAuthorPickerOpen] = React.useState(false);

  // Reset filters when switching to a different anime
  React.useEffect(() => {
    setAppliedSearch('');
    setSearchResetToken((t) => t + 1);
    setAuthorFilter(null);
    setSortOrder('newest');
    setIsAuthorPickerOpen(false);
  }, [animeId]);

  const prevActiveRef = React.useRef(false);

  // Align active scope when opening panel
  React.useEffect(() => {
    const justOpened = isActive && !prevActiveRef.current;
    prevActiveRef.current = isActive;
    if (justOpened) {
      setScope(initialScope === 'episode' && episode ? 'episode' : 'anime');
      setIsAuthorPickerOpen(false);
    }
  }, [isActive, initialScope, episode]);

  React.useEffect(() => {
    if (!isActive) return;
    setScope(initialScope === 'episode' && episode ? 'episode' : 'anime');
  }, [animeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const effectiveScope: CommentScope =
    scope === 'episode' && episode ? 'episode' : 'anime';

  const {
    data: comments = [],
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useAnimeComments({
    animeId,
    scope: effectiveScope,
    episodeNumber: episode?.number ?? null,
    episodeCommentId: episode?.commentId ?? null,
    commentInfo: animeCommentInfo ?? null,
    enabled: isActive,
  });

  const authors = React.useMemo(
    () => extractCommentAuthors(comments),
    [comments]
  );

  const filteredComments = React.useMemo(
    () =>
      filterAndSortComments(comments, {
        searchQuery: appliedSearch,
        authorFilter,
        sortOrder,
      }),
    [comments, appliedSearch, authorFilter, sortOrder]
  );

  React.useEffect(() => {
    if (!isActive) return;
    listRef.current?.scrollToOffset?.({ offset: 0, animated: false });
  }, [
    isActive,
    effectiveScope,
    episode?.number,
    appliedSearch,
    authorFilter,
    sortOrder,
    comments.length,
  ]);

  const episodeIdx = React.useMemo(() => {
    if (!episode || episodes.length === 0) return -1;
    return episodes.findIndex(
      (ep) => ep.id === episode.id || ep.number === episode.number
    );
  }, [episode, episodes]);

  const prevEp = episodeIdx > 0 ? episodes[episodeIdx - 1] : undefined;
  const nextEp =
    episodeIdx >= 0 && episodeIdx < episodes.length - 1
      ? episodes[episodeIdx + 1]
      : undefined;

  const externalTargetUrl =
    effectiveScope === 'episode' && episode?.referer
      ? episode.referer
      : animeCommentInfo?.referer;

  const hasActiveFilters = Boolean(appliedSearch.trim() || authorFilter);

  const handleOpenExternal = React.useCallback(() => {
    if (!externalTargetUrl) return;
    if (!/^https?:\/\//i.test(externalTargetUrl)) return;
    Haptics.selectionAsync().catch(() => {});
    Linking.openURL(externalTargetUrl).catch(() => {});
  }, [externalTargetUrl]);

  const handleClearSearch = React.useCallback(() => {
    setAppliedSearch('');
    setSearchResetToken((t) => t + 1);
  }, []);

  const handleResetAllFilters = React.useCallback(() => {
    setAppliedSearch('');
    setSearchResetToken((t) => t + 1);
    setAuthorFilter(null);
  }, []);

  const handleFilterAuthor = React.useCallback((next: CommentAuthorFilter) => {
    setAuthorFilter(next);
  }, []);

  const authorPickerItems = React.useMemo(() => {
    const allOption: CommentAuthorOption = {
      key: '__all__',
      name: `TUTTI GLI UTENTI`,
      count: comments.length,
    };
    return [allOption, ...authors];
  }, [authors, comments.length]);

  const renderCommentItem = React.useCallback(
    ({ item }: { item: AnimeComment }) => (
      <CommentCard
        comment={item}
        searchQuery={appliedSearch}
        isAuthorFiltered={Boolean(
          authorFilter && matchesAuthorFilter(item, authorFilter)
        )}
        theme={theme}
        onFilterAuthor={handleFilterAuthor}
      />
    ),
    [appliedSearch, authorFilter, theme, handleFilterAuthor]
  );

  return (
    <View
      style={[
        styles.panelRoot,
        {
          backgroundColor: theme.colors.background,
          paddingTop: topPadding,
          paddingLeft: horizontalPadding,
          paddingRight: horizontalPadding,
        },
      ]}
    >
      {dragStripHandlers && (
        <View {...dragStripHandlers} style={styles.dragStripArea}>
          <View style={styles.dragIndicator} />
        </View>
      )}

      {/* Header */}
      <View
        {...(headerPanHandlers || {})}
        style={[
          styles.header,
          {
            backgroundColor: theme.colors.card,
            borderBottomColor: theme.colors.border,
          },
        ]}
      >
        <View style={styles.headerTitleWrap}>
          <Ionicons
            name="chatbubble-ellipses-outline"
            size={18}
            color={theme.colors.primary}
          />
          <View style={styles.headerTextGroup}>
            <View style={styles.headerTopLine}>
              <Text
                style={[styles.headerTitle, { color: theme.colors.text }]}
                numberOfLines={1}
              >
                COMMENTI
              </Text>
              <View
                style={[
                  styles.readOnlyBadge,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.readOnlyBadgeText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  SOLA LETTURA
                </Text>
              </View>
            </View>
            <Text
              style={[
                styles.headerSubtitle,
                { color: theme.colors.textSecondary },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {animeTitle.toUpperCase()}
              {effectiveScope === 'episode' && episode
                ? ` • EP. ${episode.number}`
                : ' • SERIE'}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            style={[
              styles.headerIconBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                opacity: isFetching ? 0.55 : 1,
              },
            ]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              refetch().catch(() => {});
            }}
            disabled={isFetching}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="AGGIORNA COMMENTI"
          >
            <Ionicons
              name="refresh"
              size={17}
              color={theme.colors.text}
            />
          </Pressable>

          {Boolean(externalTargetUrl) && (
            <Pressable
              style={[
                styles.headerIconBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
              onPress={handleOpenExternal}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel="APRI SU ANIMEWORLD"
            >
              <Ionicons
                name="open-outline"
                size={17}
                color={theme.colors.text}
              />
            </Pressable>
          )}

          <Pressable
            style={[
              styles.headerIconBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onClose();
            }}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="CHIUDI COMMENTI"
          >
            <Ionicons name="close" size={20} color={theme.colors.text} />
          </Pressable>
        </View>
      </View>

      {/* Toolbar */}
      <CommentsToolbar
        scope={effectiveScope}
        hasEpisodeScope={hasEpisodeScope}
        episodeNumber={episode?.number}
        canSwitchPrevEpisode={Boolean(prevEp && onSelectEpisode)}
        canSwitchNextEpisode={Boolean(nextEp && onSelectEpisode)}
        onScopeChange={setScope}
        onPrevEpisode={
          prevEp && onSelectEpisode ? () => onSelectEpisode(prevEp) : undefined
        }
        onNextEpisode={
          nextEp && onSelectEpisode ? () => onSelectEpisode(nextEp) : undefined
        }
        appliedSearch={appliedSearch}
        resetToken={searchResetToken}
        onSubmitSearch={(query) => setAppliedSearch(query)}
        onClearSearch={handleClearSearch}
        authors={authors}
        authorFilter={authorFilter}
        onOpenAuthorPicker={() => setIsAuthorPickerOpen(true)}
        onClearAuthorFilter={() => setAuthorFilter(null)}
        sortOrder={sortOrder}
        onToggleSort={() =>
          setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
        }
        totalCount={comments.length}
        filteredCount={filteredComments.length}
        onResetAllFilters={handleResetAllFilters}
        theme={theme}
      />

      {/* List / States */}
      <View style={styles.listArea}>
        {isLoading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={[styles.stateTitle, { color: theme.colors.text }]}>
              CARICAMENTO COMMENTI...
            </Text>
          </View>
        ) : isError ? (
          <View style={styles.stateBox}>
            <Ionicons
              name="alert-circle-outline"
              size={34}
              color={theme.colors.error}
            />
            <Text style={[styles.stateTitle, { color: theme.colors.text }]}>
              IMPOSSIBILE CARICARE I COMMENTI
            </Text>
            <Text
              style={[styles.stateText, { color: theme.colors.textSecondary }]}
            >
              {error instanceof Error
                ? error.message
                : 'Errore di rete durante il recupero dei commenti.'}
            </Text>
            <Pressable
              style={[
                styles.stateActionBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                refetch().catch(() => {});
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="RIPROVA CARICAMENTO COMMENTI"
            >
              <Ionicons name="refresh" size={14} color={theme.colors.text} />
              <Text
                style={[styles.stateActionBtnText, { color: theme.colors.text }]}
              >
                RIPROVA
              </Text>
            </Pressable>
          </View>
        ) : comments.length === 0 ? (
          <View style={styles.stateBox}>
            <Ionicons
              name="chatbubble-outline"
              size={34}
              color={theme.colors.textMuted}
            />
            <Text style={[styles.stateTitle, { color: theme.colors.text }]}>
              NESSUN COMMENTO PRESENTE
            </Text>
            <Text
              style={[styles.stateText, { color: theme.colors.textSecondary }]}
            >
              {effectiveScope === 'episode' && episode
                ? `Non ci sono ancora commenti per l'episodio ${episode.number}.`
                : 'Non ci sono ancora commenti per questa serie.'}
            </Text>
          </View>
        ) : filteredComments.length === 0 ? (
          <View style={styles.stateBox}>
            <Ionicons
              name="filter-outline"
              size={32}
              color={theme.colors.textMuted}
            />
            <Text style={[styles.stateTitle, { color: theme.colors.text }]}>
              NESSUN RISULTATO PER I FILTRI ATTIVI
            </Text>
            <Text
              style={[styles.stateText, { color: theme.colors.textSecondary }]}
            >
              Prova a cambiare parola chiave o rimuovere il filtro utente.
            </Text>
            {hasActiveFilters && (
              <Pressable
                style={[
                  styles.stateActionBtn,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                ]}
                onPress={handleResetAllFilters}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="AZZERA FILTRI"
              >
                <Text
                  style={[
                    styles.stateActionBtnText,
                    { color: theme.colors.text },
                  ]}
                >
                  AZZERA FILTRI
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          <FlashList
            ref={listRef}
            data={filteredComments}
            keyExtractor={(item) => item.id}
            renderItem={renderCommentItem}
            ItemSeparatorComponent={ItemSeparator}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            maintainVisibleContentPosition={{ disabled: true }}
            contentContainerStyle={[
              styles.listContent,
              {
                paddingBottom: 24 + bottomPadding + extraListBottomPadding,
              },
            ]}
          />
        )}
      </View>

      {/* Inline Author Picker Overlay (zero nested Android Modal dialogs) */}
      {isAuthorPickerOpen && (
        <View style={styles.authorOverlayBackdrop}>
          <TouchableWithoutFeedback
            onPress={() => setIsAuthorPickerOpen(false)}
          >
            <View style={{ flex: 1 }} />
          </TouchableWithoutFeedback>

          <View
            style={[
              styles.authorOverlaySheet,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.border,
                paddingBottom: Math.max(16, bottomPadding),
              },
            ]}
          >
            <View
              style={[
                styles.authorOverlayHeader,
                { borderBottomColor: theme.colors.border },
              ]}
            >
              <Text
                style={[
                  styles.authorOverlayTitle,
                  { color: theme.colors.text },
                ]}
              >
                FILTRA PER UTENTE ({authors.length})
              </Text>
              <Pressable
                onPress={() => setIsAuthorPickerOpen(false)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="CHIUDI FILTRO UTENTI"
              >
                <Ionicons
                  name="close"
                  size={20}
                  color={theme.colors.textMuted}
                />
              </Pressable>
            </View>

            <View
              style={{
                height: Math.min(340, Math.max(120, authorPickerItems.length * 48)),
              }}
            >
              <FlashList
                data={authorPickerItems}
                keyExtractor={(item) => item.key}
                keyboardShouldPersistTaps="handled"
                maintainVisibleContentPosition={{ disabled: true }}
                renderItem={({ item }) => {
                  const isAll = item.key === '__all__';
                  const isSelected = isAll
                    ? !authorFilter
                    : Boolean(
                        authorFilter &&
                          ((authorFilter.id && item.id === authorFilter.id) ||
                            normalizeAuthorName(item.name) ===
                              normalizeAuthorName(authorFilter.name))
                      );
                  return (
                    <Pressable
                      style={[
                        styles.authorOptionRow,
                        {
                          borderBottomColor: theme.colors.border,
                          backgroundColor: isSelected
                            ? `${theme.colors.primary}20`
                            : 'transparent',
                        },
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setAuthorFilter(
                          isAll ? null : { name: item.name, id: item.id }
                        );
                        setIsAuthorPickerOpen(false);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                    >
                      <Text
                        style={[
                          styles.authorOptionName,
                          {
                            color: isSelected
                              ? theme.colors.primary
                              : theme.colors.text,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {isAll ? item.name : `@${item.name}`}
                      </Text>
                      <Text
                        style={[
                          styles.authorOptionCount,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        ({item.count})
                      </Text>
                      {isSelected && (
                        <Ionicons
                          name="checkmark"
                          size={16}
                          color={theme.colors.primary}
                        />
                      )}
                    </Pressable>
                  );
                }}
              />
            </View>
          </View>
        </View>
      )}
    </View>
  );
};
