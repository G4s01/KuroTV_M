import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { AnimeComment } from '@/types';
import type { Theme } from '@/theme';
import {
  splitHighlightMatches,
  type CommentAuthorFilter,
} from './comment-filters';
import { commentsStyles as styles } from './comments.styles';

export interface CommentCardProps {
  comment: AnimeComment;
  searchQuery: string;
  isAuthorFiltered: boolean;
  theme: Theme;
  onFilterAuthor: (author: CommentAuthorFilter) => void;
}

function renderHighlighted(
  text: string,
  query: string,
  highlightTextColor: string
): React.ReactNode {
  if (!query.trim()) return text;
  const parts = splitHighlightMatches(text, query);
  return parts.map((part, idx) =>
    part.isMatch ? (
      <Text
        key={idx}
        style={[styles.highlightText, { color: highlightTextColor }]}
      >
        {part.text}
      </Text>
    ) : (
      part.text
    )
  );
}

export const CommentCard = React.memo<CommentCardProps>(function CommentCard({
  comment,
  searchQuery,
  isAuthorFiltered,
  theme,
  onFilterAuthor,
}) {
  const [avatarFailed, setAvatarFailed] = React.useState(false);

  React.useEffect(() => {
    setAvatarFailed(false);
  }, [comment.avatarUrl]);

  const initial = (comment.authorName.trim().charAt(0) || '?').toUpperCase();

  const handleAuthorPress = React.useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    onFilterAuthor({
      name: comment.authorName,
      id: comment.authorId,
    });
  }, [comment.authorName, comment.authorId, onFilterAuthor]);

  return (
    <View
      style={[
        styles.commentCard,
        {
          backgroundColor: theme.colors.card,
          borderColor: isAuthorFiltered
            ? theme.colors.primary
            : theme.colors.border,
        },
      ]}
    >
      <View style={styles.commentHead}>
        <View
          style={[
            styles.avatarWrap,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          {comment.avatarUrl && !avatarFailed ? (
            <Image
              source={{ uri: comment.avatarUrl }}
              style={styles.avatarImg}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={comment.id}
              onError={() => setAvatarFailed(true)}
            />
          ) : (
            <Text
              style={[
                styles.avatarFallback,
                { color: theme.colors.textSecondary },
              ]}
            >
              {initial}
            </Text>
          )}
        </View>

        <View style={styles.commentMeta}>
          <View style={styles.authorRow}>
            <Pressable
              onPress={handleAuthorPress}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`FILTRA COMMENTI DI ${comment.authorName.toUpperCase()}`}
            >
              <Text
                style={[styles.authorNameText, { color: theme.colors.text }]}
                numberOfLines={1}
              >
                {renderHighlighted(
                  comment.authorName,
                  searchQuery,
                  theme.colors.text
                )}
              </Text>
            </Pressable>

            {comment.isSupporter && (
              <View style={styles.supporterBadge}>
                <Ionicons name="star" size={9} color="#FBBF24" />
                <Text style={styles.supporterBadgeText}>SUPPORTER</Text>
              </View>
            )}
          </View>

          {Boolean(comment.dateText) && (
            <Text
              style={[styles.commentDate, { color: theme.colors.textMuted }]}
              numberOfLines={1}
            >
              {comment.dateText}
            </Text>
          )}
        </View>
      </View>

      <Text
        style={[styles.commentBody, { color: theme.colors.textSecondary }]}
        selectable
      >
        {comment.segments.map((seg, idx) => {
          if (seg.type === 'mention') {
            const targetName =
              seg.username.trim().replace(/^@+/, '') || seg.username;
            return (
              <Text
                key={`${comment.id}-m-${idx}`}
                style={[styles.mentionText, { color: theme.colors.primary }]}
                suppressHighlighting={false}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onFilterAuthor({
                    name: targetName,
                    id: seg.userId,
                  });
                }}
              >
                {renderHighlighted(seg.username, searchQuery, theme.colors.text)}
              </Text>
            );
          }
          return (
            <React.Fragment key={`${comment.id}-t-${idx}`}>
              {renderHighlighted(seg.text, searchQuery, theme.colors.text)}
            </React.Fragment>
          );
        })}
      </Text>
    </View>
  );
});
