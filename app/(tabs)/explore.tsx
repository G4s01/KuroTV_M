import React from 'react';
import {
  Text,
  View,
  ScrollView,
  Pressable,
  RefreshControl,
  BackHandler,
} from 'react-native';
import { useRouter, useNavigation, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { scheduleQueryOptions } from '@/services/queries';
import { useTheme, getContrastTextColor } from '@/theme';
import { ScheduleScreenSkeleton } from '@/components/skeleton';
import { useResponsiveLayout } from '@/hooks';
import { exploreStyles as styles } from '@/components/explore/explore.styles';
import {
  buildScheduleItemKey,
  findNextReleaseTarget,
  findTodayScheduleDay,
} from '@/components/explore/schedule-utils';
import type { ScheduleItem } from '@/types';

interface PendingScrollTarget {
  dayId: string;
  itemIndex: number;
  itemKey: string;
}

export default function ExploreScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { isTablet } = useResponsiveLayout();
  const { theme } = useTheme();
  const primaryContrast = getContrastTextColor(theme.colors.primary);

  const {
    data: scheduleData,
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery(scheduleQueryOptions());

  // Current clock used to resolve today & next release accurately even with cached data
  const [now, setNow] = React.useState<Date>(() => new Date());

  // Active selected day: 'mon' | 'tue' | ...
  const [selectedDayId, setSelectedDayId] = React.useState<string>('');
  const [pendingScrollTarget, setPendingScrollTarget] = React.useState<PendingScrollTarget | null>(null);
  const [highlightedItemKey, setHighlightedItemKey] = React.useState<string | null>(null);

  const flashListRef = React.useRef<FlashListRef<ScheduleItem>>(null);
  const dayScrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const dayTabLayoutsRef = React.useRef<Record<string, { x: number; width: number }>>({});
  const dayScrollWidthRef = React.useRef<number>(0);
  const highlightTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const isReturningFromDetailRef = React.useRef<boolean>(false);
  const daysRef = React.useRef(scheduleData?.days);
  daysRef.current = scheduleData?.days;

  const todayMatch = React.useMemo(
    () => findTodayScheduleDay(scheduleData?.days, now),
    [scheduleData?.days, now]
  );
  const todayDay = todayMatch?.day;

  const nextRelease = React.useMemo(
    () => findNextReleaseTarget(scheduleData?.days, now),
    [scheduleData?.days, now]
  );

  const scrollToDayTab = React.useCallback((dayId: string, animated = true) => {
    const layout = dayTabLayoutsRef.current[dayId];
    if (!layout || !dayScrollRef.current) return;
    const containerWidth = dayScrollWidthRef.current;
    const targetX =
      containerWidth > 0
        ? Math.max(0, layout.x - (containerWidth - layout.width) / 2)
        : Math.max(0, layout.x - 14);
    dayScrollRef.current.scrollTo({ x: targetX, animated });
  }, []);

  // Automatically select today when schedule data loads or becomes invalid
  React.useEffect(() => {
    if (scheduleData?.days && scheduleData.days.length > 0 && todayDay) {
      setSelectedDayId((prev) => {
        if (prev && scheduleData.days.some((d) => d.dayId === prev)) return prev;
        return todayDay.dayId;
      });
    }
  }, [scheduleData?.days, todayDay]);

  // Keep selected day tab scrolled into view
  React.useEffect(() => {
    if (selectedDayId) {
      scrollToDayTab(selectedDayId, true);
    }
  }, [selectedDayId, scrollToDayTab]);

  // Clear highlight timer on unmount
  React.useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current) {
        clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, []);

  // Proactive image prefetching of next release and initial releases
  React.useEffect(() => {
    if (scheduleData?.days) {
      const urls: string[] = [];
      if (nextRelease?.item.poster) urls.push(nextRelease.item.poster);
      for (const d of scheduleData.days) {
        for (const it of d.items.slice(0, 4)) {
          if (it.poster) urls.push(it.poster);
        }
      }
      if (urls.length > 0) {
        Image.prefetch(urls.slice(0, 16)).catch(() => {});
      }
    }
  }, [scheduleData?.days, nextRelease?.item.poster]);

  const navigateToAnime = (animeId: string, title?: string) => {
    if (!animeId) return;
    Haptics.selectionAsync().catch(() => {});
    isReturningFromDetailRef.current = true;
    router.push({
      pathname: '/anime/[id]',
      params: { id: animeId, title: title || '' },
    });
  };

  const handleSelectDay = (dayId: string) => {
    Haptics.selectionAsync().catch(() => {});
    setPendingScrollTarget(null);
    setHighlightedItemKey(null);
    setSelectedDayId(dayId);
  };

  const handleJumpToNextRelease = React.useCallback(() => {
    if (!nextRelease) return;
    Haptics.selectionAsync().catch(() => {});
    const itemKey = buildScheduleItemKey(nextRelease.item, nextRelease.itemIndex);
    setSelectedDayId(nextRelease.day.dayId);
    setPendingScrollTarget({
      dayId: nextRelease.day.dayId,
      itemIndex: nextRelease.itemIndex,
      itemKey,
    });
  }, [nextRelease]);

  const onRefresh = React.useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setNow(new Date());
    refetch();
  }, [refetch]);

  const activeDay =
    scheduleData?.days?.find((d) => d.dayId === selectedDayId) ||
    todayDay ||
    scheduleData?.days?.[0];

  const isViewingToday = Boolean(
    activeDay && todayDay ? activeDay.dayId === todayDay.dayId : activeDay?.isToday
  );
  const showHero = Boolean(nextRelease) && isViewingToday;

  // Execute pending scroll jump once the target day is active in the FlashList
  React.useEffect(() => {
    if (!pendingScrollTarget) return;
    if (!activeDay || activeDay.dayId !== pendingScrollTarget.dayId) return;
    if (activeDay.items.length <= pendingScrollTarget.itemIndex) {
      setPendingScrollTarget(null);
      return;
    }

    const { itemIndex, itemKey } = pendingScrollTarget;
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        if (cancelled) return;
        flashListRef.current
          ?.scrollToIndex({
            index: itemIndex,
            animated: true,
            viewPosition: 0.25,
          })
          .catch(() => {});

        setHighlightedItemKey(itemKey);
        if (highlightTimeoutRef.current) {
          clearTimeout(highlightTimeoutRef.current);
        }
        highlightTimeoutRef.current = setTimeout(() => {
          setHighlightedItemKey((prev) => (prev === itemKey ? null : prev));
        }, 2200);

        setPendingScrollTarget(null);
      }, 80);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (timerId) clearTimeout(timerId);
    };
  }, [pendingScrollTarget, activeDay]);

  useFocusEffect(
    React.useCallback(() => {
      const freshNow = new Date();
      setNow(freshNow);

      if (isReturningFromDetailRef.current) {
        isReturningFromDetailRef.current = false;
      } else {
        const freshToday = findTodayScheduleDay(daysRef.current, freshNow)?.day;
        if (freshToday) {
          setSelectedDayId(freshToday.dayId);
        }
        setPendingScrollTarget(null);
        setHighlightedItemKey(null);
      }

      const clockInterval = setInterval(() => {
        setNow(new Date());
      }, 60 * 1000);

      const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
        Haptics.selectionAsync().catch(() => {});
        isReturningFromDetailRef.current = false;
        if (router.canGoBack()) {
          router.back();
        } else {
          (navigation as any).navigate('index');
          router.replace('/(tabs)');
        }
        return true;
      });
      return () => {
        clearInterval(clockInterval);
        backSub.remove();
      };
    }, [router, navigation])
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top, backgroundColor: theme.colors.background }]}>
      {/* App Bar */}
      <View
        style={[
          styles.appBar,
          { borderBottomColor: theme.colors.border },
          isTablet && { maxWidth: 960, width: '100%', alignSelf: 'center' },
        ]}
      >
        <View style={styles.appBarHeader}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              isReturningFromDetailRef.current = false;
              if (router.canGoBack()) {
                router.back();
              } else {
                (navigation as any).navigate('index');
                router.replace('/(tabs)');
              }
            }}
            hitSlop={10}
            style={styles.touchTarget}
            accessibilityRole="button"
            accessibilityLabel="TORNA INDIETRO"
          >
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
              ]}
            >
              <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
            </View>
          </Pressable>

          <View style={styles.headerTitleBlock}>
            <View style={styles.titleRow}>
              <Ionicons name="calendar" size={16} color={theme.colors.primary} />
              <Text style={[styles.appBarTitle, { color: theme.colors.text }]} numberOfLines={1}>
                PALINSESTO
              </Text>
            </View>
            {scheduleData?.weekLabel ? (
              <Text
                style={[styles.weekSubtitle, styles.weekLabel, { color: theme.colors.textSecondary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {scheduleData.weekLabel.toUpperCase()}
              </Text>
            ) : null}
          </View>
        </View>
      </View>

      {isLoading && !scheduleData ? (
        <ScheduleScreenSkeleton />
      ) : isError && !scheduleData ? (
        <View style={styles.centerContainer}>
          <View style={[styles.errorIconCircle, { backgroundColor: `${theme.colors.error || '#EF4444'}18` }]}>
            <Ionicons name="alert-circle-outline" size={44} color={theme.colors.error || '#EF4444'} />
          </View>
          <Text style={[styles.errorTitle, { color: theme.colors.text }]}>
            IMPOSSIBILE CARICARE IL PALINSESTO
          </Text>
          <Text style={[styles.errorSubtitle, { color: theme.colors.textSecondary }]}>
            VERIFICA LA CONNESSIONE O LA SORGENTE E RIPROVA.
          </Text>
          <Pressable
            style={[styles.retryBtn, { backgroundColor: theme.colors.primary }]}
            onPress={onRefresh}
            accessibilityRole="button"
            accessibilityLabel="RIPROVA"
          >
            <Ionicons name="refresh" size={16} color={primaryContrast} />
            <Text style={[styles.retryBtnText, { color: primaryContrast }]}>RIPROVA</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.contentContainer}>
          {/* Day Selector Tabs (Horizontal Scroll) */}
          <View
            style={[
              styles.daySelectorWrapper,
              { borderBottomColor: theme.colors.border },
              isTablet && { maxWidth: 900, width: '100%', alignSelf: 'center' },
            ]}
          >
            <ScrollView
              ref={dayScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.daySelectorScroll}
              onLayout={(e) => {
                dayScrollWidthRef.current = e.nativeEvent.layout.width;
                if (selectedDayId) {
                  scrollToDayTab(selectedDayId, false);
                }
              }}
            >
              {scheduleData?.days?.map((d) => {
                const isActive = activeDay ? activeDay.dayId === d.dayId : selectedDayId === d.dayId;
                const isTodayTab = todayDay ? d.dayId === todayDay.dayId : Boolean(d.isToday);
                const tabContrast = isActive ? primaryContrast : theme.colors.text;
                const dayAbbr = d.dayName.slice(0, 3).toUpperCase();
                const dayNum = d.dayLabel.split(' ')[0] || '';
                const dayTitle = dayNum ? `${dayAbbr} ${dayNum}` : dayAbbr;

                return (
                  <Pressable
                    key={d.dayId}
                    onLayout={(e) => {
                      const { x, width } = e.nativeEvent.layout;
                      dayTabLayoutsRef.current[d.dayId] = { x, width };
                      if (d.dayId === selectedDayId) {
                        scrollToDayTab(d.dayId, false);
                      }
                    }}
                    style={[
                      styles.dayTabBtn,
                      {
                        backgroundColor: isActive ? theme.colors.primary : theme.colors.surface,
                        borderColor: isActive ? theme.colors.primary : theme.colors.border,
                      },
                    ]}
                    onPress={() => handleSelectDay(d.dayId)}
                    accessibilityRole="tab"
                    accessibilityLabel={`${dayTitle}${isTodayTab ? ' (Oggi)' : ''}`}
                    accessibilityState={{ selected: isActive }}
                  >
                    <Text style={[styles.dayTabLabel, { color: tabContrast }]}>
                      {dayTitle}
                    </Text>
                    {isTodayTab && (
                      <View
                        style={[
                          styles.todayDot,
                          { backgroundColor: isActive ? tabContrast : theme.colors.primary },
                        ]}
                      />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* List of Scheduled Items for Active Day */}
          <FlashList
            ref={flashListRef}
            data={activeDay?.items || []}
            extraData={highlightedItemKey}
            keyExtractor={(item, index) => buildScheduleItemKey(item, index)}
              renderItem={({ item, index }) => {
                const isDone = Boolean(item.isDone);
                const isPause = Boolean(item.isPause);
                const itemKey = buildScheduleItemKey(item, index);
                const isHighlighted = highlightedItemKey === itemKey;

                return (
                  <View style={styles.scheduleRowWrapper}>
                    {/* Time Column */}
                    <View style={styles.timeColumn}>
                      <View
                        style={[
                          styles.timeBadge,
                          {
                            backgroundColor: theme.colors.card,
                            borderColor: isHighlighted
                              ? theme.colors.primary
                              : isDone
                              ? theme.colors.success
                              : isPause
                              ? '#F59E0B'
                              : theme.colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.timeText,
                            {
                              color: isHighlighted
                                ? theme.colors.primary
                                : isDone
                                ? theme.colors.success
                                : isPause
                                ? '#F59E0B'
                                : theme.colors.text,
                            },
                          ]}
                        >
                          {item.time || '--:--'}
                        </Text>
                      </View>
                      <View style={[styles.timelineTrack, { backgroundColor: theme.colors.border }]} />
                    </View>

                    {/* Anime Card */}
                    <Pressable
                      style={[
                        styles.itemCard,
                        styles.scheduleItemCard,
                        {
                          backgroundColor: isHighlighted
                            ? `${theme.colors.primary}14`
                            : theme.colors.surface,
                          borderColor: isHighlighted
                            ? theme.colors.primary
                            : theme.colors.border,
                        },
                      ]}
                      onPress={() => navigateToAnime(item.id, item.title)}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.title}, ${item.episode || ''}, alle ${item.time}`}
                    >
                      <Image
                        source={{ uri: item.poster }}
                        style={styles.itemPoster}
                        contentFit="cover"
                        transition={200}
                      />
                      <View style={styles.itemInfo}>
                        <Text style={[styles.itemTitle, { color: theme.colors.text }]} numberOfLines={2}>
                          {item.title}
                        </Text>
                        {item.japaneseTitle ? (
                          <Text
                            style={[styles.itemJTitle, { color: theme.colors.textMuted }]}
                            numberOfLines={1}
                          >
                            {item.japaneseTitle}
                          </Text>
                        ) : null}

                        <View style={styles.itemMetaRow}>
                          {item.episode ? (
                            <View
                              style={[
                                styles.episodeBadge,
                                {
                                  backgroundColor: theme.colors.card,
                                  borderColor: theme.colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.episodeBadgeText,
                                  { color: theme.colors.textSecondary },
                                ]}
                              >
                                {item.episode.toUpperCase()}
                              </Text>
                            </View>
                          ) : null}

                          {item.status ? (
                            <View
                              style={[
                                styles.statusBadge,
                                {
                                  backgroundColor: isDone
                                    ? `${theme.colors.success}18`
                                    : isPause
                                    ? '#F59E0B18'
                                    : `${theme.colors.primary}18`,
                                  borderColor: isDone
                                    ? theme.colors.success
                                    : isPause
                                    ? '#F59E0B'
                                    : theme.colors.primary,
                                },
                              ]}
                            >
                              {isDone && (
                                <Ionicons
                                  name="checkmark-circle"
                                  size={11}
                                  color={theme.colors.success}
                                  style={{ marginRight: 3 }}
                                />
                              )}
                              <Text
                                style={[
                                  styles.statusBadgeText,
                                  {
                                    color: isDone
                                      ? theme.colors.success
                                      : isPause
                                      ? '#F59E0B'
                                      : theme.colors.primary,
                                  },
                                ]}
                                numberOfLines={1}
                              >
                                {item.status.toUpperCase()}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                    </Pressable>
                  </View>
                );
              }}
              contentContainerStyle={[
                styles.listContent,
                isTablet && { maxWidth: 900, width: '100%', alignSelf: 'center' },
              ]}
              ListHeaderComponent={
                showHero && nextRelease ? (
                  <Pressable
                    style={[
                      styles.heroBanner,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.primary,
                      },
                    ]}
                    onPress={handleJumpToNextRelease}
                    accessibilityRole="button"
                    accessibilityLabel={`Prossima uscita: ${nextRelease.item.title}${nextRelease.timeLabel ? `, ${nextRelease.timeLabel}` : ''}. Tocca per andare alla posizione in lista`}
                  >
                    <Image
                      source={{ uri: nextRelease.item.poster }}
                      style={styles.heroPoster}
                      contentFit="cover"
                      transition={200}
                    />
                    <View style={styles.heroInfo}>
                      <View style={styles.heroBadgeRow}>
                        <View
                          style={[
                            styles.heroBadge,
                            {
                              backgroundColor: theme.colors.primary,
                            },
                          ]}
                        >
                          <Ionicons
                            name="flame"
                            size={12}
                            color={primaryContrast}
                            style={{ marginRight: 3 }}
                          />
                          <Text style={[styles.heroBadgeText, { color: primaryContrast }]}>
                            PROSSIMA USCITA
                          </Text>
                        </View>
                        {nextRelease.timeLabel ? (
                          <Text style={[styles.heroTimeLabel, { color: theme.colors.textMuted }]}>
                            {nextRelease.timeLabel.toUpperCase()}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[styles.heroTitle, { color: theme.colors.text }]} numberOfLines={2}>
                        {nextRelease.item.title}
                      </Text>
                      {nextRelease.item.episode ? (
                        <Text style={[styles.heroEpisode, { color: theme.colors.primary }]}>
                          {nextRelease.item.episode.toUpperCase()}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons
                      name={nextRelease.isToday ? 'arrow-down-circle' : 'arrow-forward-circle'}
                      size={26}
                      color={theme.colors.primary}
                    />
                  </Pressable>
                ) : null
              }
              refreshControl={
                <RefreshControl
                  refreshing={isRefetching}
                  onRefresh={onRefresh}
                  tintColor={theme.colors.primary}
                  colors={[theme.colors.primary]}
                />
              }
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Ionicons name="calendar-outline" size={40} color={theme.colors.textMuted} />
                  <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>
                    NESSUNA USCITA IN PROGRAMMA PER QUESTO GIORNO
                  </Text>
                </View>
              }
            />
        </View>
      )}
    </View>
  );
}
