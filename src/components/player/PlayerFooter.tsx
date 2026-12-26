import React from 'react';
import { StyleSheet, View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useEventListener } from 'expo';
import { oledTheme } from '@/theme';
import type { AniSkipResult } from '@/types';
import { PlayerTimeline, PlayerTimeDisplay } from './PlayerTimeline';

export interface PlayerFooterProps {
  insets: {
    bottom: number;
    left: number;
    right: number;
  };
  player: any;
  duration: number;
  initialTime?: number;
  playbackSpeed: number;
  isLandscape: boolean;
  primaryColor: string;
  cardColor: string;
  borderColor: string;
  textColor: string;
  thumbnail?: string;
  onSeek: (targetTime: number) => void;
  onCycleSpeed: () => void;
  onOpenSpeedSheet: () => void;
  onToggleFullscreen: () => void;
  onOpenEpisodes?: () => void;
  onOpenComments?: () => void;
  onScrubbingChange?: (isScrubbing: boolean) => void;
  aniSkipResults?: AniSkipResult[];
  isLocalSource?: boolean;
  videoUrl?: string;
}

export const PlayerFooter = React.memo<PlayerFooterProps>(function PlayerFooter({
  insets,
  player,
  duration,
  initialTime = 0,
  playbackSpeed,
  isLandscape,
  primaryColor,
  cardColor,
  borderColor,
  textColor,
  thumbnail,
  onSeek,
  onCycleSpeed,
  onOpenSpeedSheet,
  onToggleFullscreen,
  onOpenEpisodes,
  onOpenComments,
  onScrubbingChange,
  aniSkipResults,
  isLocalSource = false,
  videoUrl,
}) {
  const [currentTime, setCurrentTime] = React.useState<number>(() => {
    if (typeof player?.currentTime === 'number' && !isNaN(player.currentTime)) {
      return player.currentTime;
    }
    return initialTime;
  });

  const isScrubbingRef = React.useRef(false);

  React.useEffect(() => {
    if (typeof initialTime === 'number' && !isNaN(initialTime)) {
      setCurrentTime(initialTime);
    }
  }, [initialTime]);

  useEventListener(player, 'timeUpdate', ({ currentTime: time }) => {
    if (!isScrubbingRef.current) {
      setCurrentTime(time);
    }
  });

  const handleScrubbingChange = React.useCallback(
    (isScrubbing: boolean) => {
      isScrubbingRef.current = isScrubbing;
      onScrubbingChange?.(isScrubbing);
    },
    [onScrubbingChange]
  );

  const handleTimelineSeek = (targetTime: number) => {
    setCurrentTime(targetTime);
    onSeek(targetTime);
  };

  return (
    <View
      style={[
        styles.osdFooter,
        {
          paddingBottom: Math.max(8, insets.bottom),
          paddingLeft: Math.max(14, insets.left),
          paddingRight: Math.max(14, insets.right),
        },
      ]}
    >
      <PlayerTimeline
        player={player}
        duration={duration}
        primaryColor={primaryColor}
        onSeek={handleTimelineSeek}
        currentTime={currentTime}
        initialTime={initialTime}
        thumbnail={thumbnail}
        onScrubbingChange={handleScrubbingChange}
        aniSkipResults={aniSkipResults}
        isLocalSource={isLocalSource}
        videoUrl={videoUrl}
      />

      <View style={styles.footerControls}>
        <PlayerTimeDisplay
          player={player}
          duration={duration}
          currentTime={currentTime}
          initialTime={initialTime}
        />

        <View style={[styles.footerRight, !isLandscape && styles.footerRightCompact]}>
          {onOpenComments && (
            <Pressable
              style={styles.fullscreenBtn}
              onPress={onOpenComments}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel="COMMENTI EPISODIO E ANIME"
            >
              <Ionicons name="chatbubble-outline" size={18} color="#FFFFFF" />
            </Pressable>
          )}

          {onOpenEpisodes && (
            <Pressable
              style={styles.fullscreenBtn}
              onPress={onOpenEpisodes}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityLabel="LISTA EPISODI"
            >
              <Ionicons name="list-outline" size={20} color="#FFFFFF" />
            </Pressable>
          )}

          <Pressable
            style={[
              styles.speedBtn,
              { backgroundColor: cardColor, borderColor: borderColor },
            ]}
            onPress={onCycleSpeed}
            onLongPress={onOpenSpeedSheet}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            accessibilityLabel={`VELOCITÀ ${playbackSpeed}X. TOCCA PER CAMBIARE, TIENI PREMUTO PER OPZIONI`}
          >
            <Text style={[styles.speedBtnText, { color: textColor }]}>
              {playbackSpeed}X
            </Text>
          </Pressable>

          <Pressable
            style={styles.fullscreenBtn}
            onPress={onToggleFullscreen}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            accessibilityLabel={
              isLandscape
                ? 'PASSA A VISUALIZZAZIONE VERTICALE'
                : 'PASSA A VISUALIZZAZIONE ORIZZONTALE'
            }
          >
            <Ionicons
              name={isLandscape ? 'phone-portrait-outline' : 'phone-landscape-outline'}
              size={19}
              color="#FFFFFF"
            />
          </Pressable>
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  osdFooter: {
    paddingTop: 2,
  },
  footerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 0,
    minHeight: 36,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerRightCompact: {
    gap: 6,
  },
  speedBtn: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: oledTheme.radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  speedBtnText: {
    fontSize: 11,
    fontWeight: 'bold',
    fontFamily: oledTheme.typography.caption.fontFamily,
  },
  fullscreenBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
