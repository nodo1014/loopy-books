import * as VideoThumbnails from 'expo-video-thumbnails';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { YouTubeService } from './youtube';

export const ThumbnailService = {
  /**
   * ⭐️ 1초 단위 정확한 비디오 프레임 추출 + 중앙 기준 1:1 정사각(Square) 크롭
   * - 로컬 비디오(videoUri가 file://, / 등)인 경우 디바이스에서 직접 해당 타임스탬프의 프레임 추출
   * - YouTube/웹 스트림인 경우 HLS 스트림 또는 스트림 URL을 통해 해당 지점의 프레임 추출
   * - 가로 영상: 좌우 여백을 균등하게 잘라내어 중앙 1:1 추출
   * - 세로 영상(쇼츠/릴스): 상하 여백을 균등하게 잘라내어 화자/자막 중심 1:1 추출
   */
  async captureExactFrame(
    videoId: string,
    timeInSeconds: number,
    durationSeconds?: number,
    videoUri?: string
  ): Promise<string> {
    try {
      // ⭐️ 웹 비디오(web- 접두사)는 원격 스트림을 네이티브 AVAssetImageGenerator로 직접 파싱 시
      //    iOS AVFoundation 에러(-11800 The operation could not be completed)가 발생하므로,
      //    불필요한 네이티브 시도를 스킵하고 기본 웹 썸네일(또는 탭 스냅샷)을 유지합니다.
      if (videoId && videoId.startsWith('web-')) {
        return '';
      }

      const timeInMs = Math.max(0, Math.floor(timeInSeconds * 1000));

      // 1) 로컬 파일 경로이거나 직접 제공된 재생 스트림 URL이 있는 경우 우선 사용
      const directTargetUri = videoUri && (
        videoUri.startsWith('file://') ||
        (videoUri.startsWith('/') && !videoUri.startsWith('//')) ||
        videoUri.startsWith('http://') ||
        videoUri.startsWith('https://')
      ) ? videoUri : null;

      let targetStreamOrFile = directTargetUri;

      // 2) directTargetUri가 없고 YouTube videoId인 경우 HLS 스트림 주소 조회
      if (!targetStreamOrFile && videoId) {
        const vid = YouTubeService.extractVideoId(videoId);
        if (vid) {
          targetStreamOrFile = YouTubeService.getCachedStreamUrl(vid) || await YouTubeService.fetchStreamUrl(vid);
        }
      }

      if (targetStreamOrFile) {
        const rawThumb = await VideoThumbnails.getThumbnailAsync(targetStreamOrFile, {
          time: timeInMs,
          quality: 0.85,
        });

        if (rawThumb?.uri) {
          const w = rawThumb.width || 0;
          const h = rawThumb.height || 0;

          // ⭐️ 1:1 Center Square Crop (가로 영상 및 쇼츠 모두 중앙 기준 1:1 정사각 크롭)
          if (w > 0 && h > 0 && Math.abs(w - h) > 10) {
            try {
              const squareSize = Math.min(w, h);
              const originX = Math.max(0, Math.round((w - squareSize) / 2));
              const originY = Math.max(0, Math.round((h - squareSize) / 2));

              const cropped = await manipulateAsync(
                rawThumb.uri,
                [
                  {
                    crop: {
                      originX,
                      originY,
                      width: squareSize,
                      height: squareSize,
                    },
                  },
                ],
                { compress: 0.85, format: SaveFormat.JPEG }
              );

              if (cropped?.uri) {
                return cropped.uri;
              }
            } catch (cropErr) {
              console.warn('[ThumbnailService] 1:1 Square Crop failed, using raw frame:', cropErr);
            }
          }

          return rawThumb.uri;
        }
      }
    } catch (err) {
      console.warn('[ThumbnailService] Exact frame capture failed, falling back:', err);
    }

    // 실패 시 지점별 프레임 스냅샷 폴백 (YouTube 유효 ID인 경우에만)
    const isYt = Boolean(videoId && YouTubeService.extractVideoId(videoId));
    if (isYt) {
      return YouTubeService.getTimeframeThumbnail(videoId, timeInSeconds, durationSeconds);
    }

    return '';
  },

  /**
   * ⭐️ 저장된 썸네일이 대표 썸네일(hqdefault.jpg)이거나 누락된 경우,
   * 해당 시간대의 고유 스냅샷으로 똑똑하게 폴백하여 썸네일 중복을 방지합니다.
   */
  getEffectiveThumb(
    thumb?: string,
    videoId?: string,
    timeInSeconds?: number,
    durationSeconds?: number
  ): string | undefined {
    if (thumb && !thumb.includes('hqdefault.jpg')) {
      return thumb;
    }
    const isYt = Boolean(videoId && YouTubeService.extractVideoId(videoId));
    if (isYt && videoId) {
      return YouTubeService.getTimeframeThumbnail(videoId, timeInSeconds || 0, durationSeconds);
    }
    return thumb;
  },
};
