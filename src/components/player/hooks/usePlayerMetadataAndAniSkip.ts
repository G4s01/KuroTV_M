import React from 'react';
import { AnimeWorldScraper } from '@/services/scraper';
import { AniSkipService } from '@/services/aniskip';
import { getMappedMalIdForAnime, recordAnimeMalMapping } from '@/services/mal';
import type { AniSkipResult, AnimeDetail, Episode } from '@/types';

export interface UsePlayerMetadataAndAniSkipParams {
  animeId: string;
  episodeId: string;
  episodeNumber: number;
  setAnimeDetail: React.Dispatch<React.SetStateAction<AnimeDetail | null>>;
  setEpisodesList: React.Dispatch<React.SetStateAction<Episode[]>>;
  setThumbnail: React.Dispatch<React.SetStateAction<string>>;
  setAniSkipResults: React.Dispatch<React.SetStateAction<AniSkipResult[]>>;
  thumbnailRef: React.MutableRefObject<string>;
  totalEpisodesRef: React.MutableRefObject<number | string | undefined>;
  isOngoingRef: React.MutableRefObject<boolean>;
  nextEpisodeRef: React.MutableRefObject<{ id: string; number: number; dataId?: string } | null>;
  detailLoadedRef: React.MutableRefObject<boolean>;
  loadedAnimeIdRef: React.MutableRefObject<string>;
  malIdRef: React.MutableRefObject<number | null>;
  pureMalIdRef: React.MutableRefObject<number | null>;
  malDetailRetryPromiseRef: React.MutableRefObject<Promise<number | null> | null>;
  completedEpisodeNumberRef: React.MutableRefObject<number | null>;
  aniSkipResultsRef: React.MutableRefObject<AniSkipResult[]>;
  durationRef: React.MutableRefObject<number>;
  triggerMalAutoSyncIfCompleted: (epNum: number, malIdCandidate?: number | null) => void;
}

/**
 * Executes metadata and AniSkip fetching with staleness guards so rapid episode/anime
 * switches or unmounts never overwrite newer state or refs.
 */
export async function executePlayerMetadataAndAniSkipLoad(
  params: UsePlayerMetadataAndAniSkipParams,
  isStale: () => boolean
): Promise<void> {
  const {
    animeId,
    episodeId,
    episodeNumber,
    setAnimeDetail,
    setEpisodesList,
    setThumbnail,
    setAniSkipResults,
    thumbnailRef,
    totalEpisodesRef,
    isOngoingRef,
    nextEpisodeRef,
    detailLoadedRef,
    loadedAnimeIdRef,
    malIdRef,
    pureMalIdRef,
    malDetailRetryPromiseRef,
    completedEpisodeNumberRef,
    aniSkipResultsRef,
    durationRef,
    triggerMalAutoSyncIfCompleted,
  } = params;

  try {
    if (isStale()) return;

    if (loadedAnimeIdRef.current !== animeId) {
      detailLoadedRef.current = false;
      pureMalIdRef.current = getMappedMalIdForAnime(animeId);
      malIdRef.current = null;
      malDetailRetryPromiseRef.current = null;
    }

    if (!detailLoadedRef.current && animeId) {
      const detail = await AnimeWorldScraper.getAnimeDetail(animeId);
      if (isStale()) return;

      detailLoadedRef.current = true;
      loadedAnimeIdRef.current = animeId;
      if (detail) {
        setAnimeDetail(detail);
        const statusStr = (detail.status || detail.state || '').toLowerCase();
        const totalStr = String(detail.totalEpisodes || '').trim();
        isOngoingRef.current =
          totalStr.includes('?') || statusStr.includes('in corso') || statusStr.includes('ongoing');
        if (detail.image) {
          thumbnailRef.current = detail.image;
          setThumbnail((prev) => prev || detail.image || '');
        }
        if (detail.episodes && Array.isArray(detail.episodes)) {
          setEpisodesList(detail.episodes);
          totalEpisodesRef.current = detail.totalEpisodes ?? detail.episodes.length;
          const currIdx = detail.episodes.findIndex(
            (e) => e.id === episodeId || e.number === episodeNumber
          );
          if (currIdx >= 0 && currIdx + 1 < detail.episodes.length) {
            const nextEp = detail.episodes[currIdx + 1];
            nextEpisodeRef.current = {
              id: nextEp.id,
              number: nextEp.number,
              dataId: nextEp.dataId,
            };
          } else {
            nextEpisodeRef.current = null;
          }
        }
        if (typeof detail.malId === 'number' && Number.isFinite(detail.malId) && detail.malId > 0) {
          pureMalIdRef.current = Math.floor(detail.malId);
          recordAnimeMalMapping(detail);
        } else {
          pureMalIdRef.current = getMappedMalIdForAnime(animeId);
        }
        const malId = detail.malId || detail.anilistId;
        if (malId) {
          malIdRef.current = Number(malId);
        }
        if (completedEpisodeNumberRef.current !== null) {
          triggerMalAutoSyncIfCompleted(completedEpisodeNumberRef.current);
        }
      }
    }

    if (isStale()) return;

    if (malIdRef.current && aniSkipResultsRef.current.length === 0) {
      const skips = await AniSkipService.getSkipTimes({
        malId: malIdRef.current,
        episodeNumber,
        episodeLength: durationRef.current,
      });
      if (isStale()) return;
      aniSkipResultsRef.current = skips || [];
      setAniSkipResults(skips || []);
    }
  } catch {
    // AniSkip is optional, ignore failure
  }
}

/**
 * Fetches anime detail metadata (episodes list, MAL ID mapping, next episode ref)
 * and AniSkip intervals for the active episode using `durationRef.current` to avoid
 * refetching when playback duration updates.
 */
export function usePlayerMetadataAndAniSkip({
  animeId,
  episodeId,
  episodeNumber,
  setAnimeDetail,
  setEpisodesList,
  setThumbnail,
  setAniSkipResults,
  thumbnailRef,
  totalEpisodesRef,
  isOngoingRef,
  nextEpisodeRef,
  detailLoadedRef,
  loadedAnimeIdRef,
  malIdRef,
  pureMalIdRef,
  malDetailRetryPromiseRef,
  completedEpisodeNumberRef,
  aniSkipResultsRef,
  durationRef,
  triggerMalAutoSyncIfCompleted,
}: UsePlayerMetadataAndAniSkipParams): void {
  const requestIdRef = React.useRef(0);

  React.useEffect(() => {
    if (!animeId || !episodeNumber) return;

    let isCancelled = false;
    const requestId = ++requestIdRef.current;
    const isStale = () => isCancelled || requestId !== requestIdRef.current;

    executePlayerMetadataAndAniSkipLoad(
      {
        animeId,
        episodeId,
        episodeNumber,
        setAnimeDetail,
        setEpisodesList,
        setThumbnail,
        setAniSkipResults,
        thumbnailRef,
        totalEpisodesRef,
        isOngoingRef,
        nextEpisodeRef,
        detailLoadedRef,
        loadedAnimeIdRef,
        malIdRef,
        pureMalIdRef,
        malDetailRetryPromiseRef,
        completedEpisodeNumberRef,
        aniSkipResultsRef,
        durationRef,
        triggerMalAutoSyncIfCompleted,
      },
      isStale
    );

    return () => {
      isCancelled = true;
    };
  }, [
    animeId,
    episodeNumber,
    episodeId,
    setAnimeDetail,
    setEpisodesList,
    setThumbnail,
    setAniSkipResults,
    thumbnailRef,
    totalEpisodesRef,
    isOngoingRef,
    nextEpisodeRef,
    detailLoadedRef,
    loadedAnimeIdRef,
    malIdRef,
    pureMalIdRef,
    malDetailRetryPromiseRef,
    completedEpisodeNumberRef,
    aniSkipResultsRef,
    durationRef,
    triggerMalAutoSyncIfCompleted,
  ]);
}
