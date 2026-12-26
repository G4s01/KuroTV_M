import React from 'react';
import { DownloadService, type DownloadStatus } from '@/services/downloads';

export interface UsePlayerDownloadStatusParams {
  animeId: string;
  episodeNumber: number;
  offlineParam?: string;
}

export interface UsePlayerDownloadStatusResult {
  isOffline: boolean;
  setIsOffline: React.Dispatch<React.SetStateAction<boolean>>;
  downloadStatus: DownloadStatus | 'none';
  downloadProgress: number;
}

export function usePlayerDownloadStatus({
  animeId,
  episodeNumber,
  offlineParam,
}: UsePlayerDownloadStatusParams): UsePlayerDownloadStatusResult {
  const [isOffline, setIsOffline] = React.useState<boolean>(() => {
    return offlineParam === '1' || DownloadService.isEpisodeDownloaded(animeId, episodeNumber);
  });
  const [downloadStatus, setDownloadStatus] = React.useState<DownloadStatus | 'none'>(() => {
    return DownloadService.getEpisodeDownloadStatus(animeId, episodeNumber);
  });
  const [downloadProgress, setDownloadProgress] = React.useState<number>(() => {
    const item = DownloadService.getDownloadItem(`${animeId}-ep-${episodeNumber}`);
    return item ? item.progress : 0;
  });

  React.useEffect(() => {
    const currentId = `${animeId}-ep-${episodeNumber}`;
    setDownloadStatus(DownloadService.getEpisodeDownloadStatus(animeId, episodeNumber));
    setIsOffline(offlineParam === '1' || DownloadService.isEpisodeDownloaded(animeId, episodeNumber));

    const unsubProgress = DownloadService.addProgressListener((item) => {
      if (item.id === currentId) {
        setDownloadStatus(item.status);
        setDownloadProgress(item.progress);
        if (item.status === 'completed') {
          setIsOffline(true);
        }
      }
    });

    const unsubList = DownloadService.addListListener(() => {
      setDownloadStatus(DownloadService.getEpisodeDownloadStatus(animeId, episodeNumber));
      setIsOffline(offlineParam === '1' || DownloadService.isEpisodeDownloaded(animeId, episodeNumber));
    });

    return () => {
      unsubProgress();
      unsubList();
    };
  }, [animeId, episodeNumber, offlineParam]);

  return {
    isOffline,
    setIsOffline,
    downloadStatus,
    downloadProgress,
  };
}
