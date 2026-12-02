/**
 * ⭐️ 플레이어 제스처 및 무선 이어폰 리모컨 매핑 타입 및 기본값
 */

export type PlayerGestureAction =
  | 'none'                // 동작 없음 (중복 허용)
  | 'togglePlay'          // 재생 / 일시정지
  | 'toggleControls'      // 메뉴(컨트롤) 표시 / 숨기기
  | 'prevSection'         // 자동찾기 뒤로 (이전 구간)
  | 'nextSection'         // 자동찾기 앞으로 (다음 구간)
  | 'replayCurrent'       // 스마트 다시듣기 (구간 처음부터)
  | 'toggleRepeat'        // 구간 반복 ON/OFF
  | 'cycleRepeatMode'     // 반복 모드 순환 (꺼짐 / 1곡 / AB 반복)
  | 'prevTrack'           // 이전 파일 (대기열 이전 곡)
  | 'nextTrack'           // 다음 파일 (대기열 다음 곡)
  | 'toggleSubtitles'     // 자막 표시 / 숨기기 (모드 순환)
  | 'addBookmark'         // 북마크 (트랙마크 추가)
  | 'speedHold2x'         // 2.0x 고속 재생 (누르고 있는 동안)
  | 'seekBackward'        // 5초 뒤로 점프
  | 'seekForward';        // 5초 앞으로 점프

export type OneFingerGestureKey =
  | 'singleTap'
  | 'doubleTap'
  | 'longPress'
  | 'swipeLeft'
  | 'swipeRight'
  | 'swipeUp'
  | 'swipeDown';

export type TwoFingerGestureKey =
  | 'twoFingerTap'
  | 'twoFingerSwipeLeft'
  | 'twoFingerSwipeRight'
  | 'twoFingerSwipeUp'
  | 'twoFingerSwipeDown';

export type GestureKey = OneFingerGestureKey | TwoFingerGestureKey;

export type PlayerGestureSettings = Record<GestureKey, PlayerGestureAction>;

export type EarphonePreset = 'study' | 'media' | 'custom';

export type EarphoneRemoteKey = 'singleClick' | 'doubleClick' | 'tripleClick';

export interface EarphoneRemoteSettings {
  preset: EarphonePreset;
  singleClick: PlayerGestureAction;
  doubleClick: PlayerGestureAction;
  tripleClick: PlayerGestureAction;
}

export const DEFAULT_GESTURE_SETTINGS: PlayerGestureSettings = {
  singleTap: 'toggleControls',
  doubleTap: 'none',
  longPress: 'speedHold2x',
  swipeLeft: 'prevSection',
  swipeRight: 'nextSection',
  swipeUp: 'toggleRepeat',
  swipeDown: 'togglePlay',
  twoFingerTap: 'togglePlay',
  twoFingerSwipeLeft: 'prevTrack',
  twoFingerSwipeRight: 'nextTrack',
  twoFingerSwipeUp: 'cycleRepeatMode',
  twoFingerSwipeDown: 'toggleSubtitles',
};

export const DEFAULT_EARPHONE_SETTINGS: EarphoneRemoteSettings = {
  preset: 'study',
  singleClick: 'togglePlay',
  doubleClick: 'nextSection',
  tripleClick: 'prevSection',
};

export const GESTURE_METADATA: Record<
  GestureKey,
  { label: string; icon: string; category: 'oneFinger' | 'twoFinger' }
> = {
  singleTap: { label: '싱글 탭', icon: 'hand-left-outline', category: 'oneFinger' },
  doubleTap: { label: '더블 탭 (투터치)', icon: 'finger-print-outline', category: 'oneFinger' },
  longPress: { label: '누르고 있음 (롱프레스)', icon: 'timer-outline', category: 'oneFinger' },
  swipeLeft: { label: '왼쪽 밀기', icon: 'arrow-back-outline', category: 'oneFinger' },
  swipeRight: { label: '오른쪽 밀기', icon: 'arrow-forward-outline', category: 'oneFinger' },
  swipeUp: { label: '위로 밀기', icon: 'arrow-up-outline', category: 'oneFinger' },
  swipeDown: { label: '아래로 밀기', icon: 'arrow-down-outline', category: 'oneFinger' },
  twoFingerTap: { label: '두 손가락 탭', icon: 'hand-left-outline', category: 'twoFinger' },
  twoFingerSwipeLeft: { label: '두 손가락 왼쪽 밀기', icon: 'play-back-outline', category: 'twoFinger' },
  twoFingerSwipeRight: { label: '두 손가락 오른쪽 밀기', icon: 'play-forward-outline', category: 'twoFinger' },
  twoFingerSwipeUp: { label: '두 손가락 위로 밀기', icon: 'repeat-outline', category: 'twoFinger' },
  twoFingerSwipeDown: { label: '두 손가락 아래로 밀기', icon: 'chatbubble-ellipses-outline', category: 'twoFinger' },
};

export const ACTION_METADATA: Record<
  PlayerGestureAction,
  { label: string; icon: string }
> = {
  none: { label: '동작 없음 (비활성화)', icon: 'close-circle-outline' },
  togglePlay: { label: '재생 / 일시정지', icon: 'play-circle-outline' },
  toggleControls: { label: '메뉴(컨트롤) 표시 / 숨기기', icon: 'eye-outline' },
  prevSection: { label: '이전 구간 (시간 단위 이동)', icon: 'play-skip-back-outline' },
  nextSection: { label: '다음 구간 (시간 단위 이동)', icon: 'play-skip-forward-outline' },
  replayCurrent: { label: '현재 구간 다시듣기', icon: 'refresh-outline' },
  toggleRepeat: { label: '이전 3초 퀵루프 ON / OFF', icon: 'repeat-outline' },
  cycleRepeatMode: { label: '퀵루프 순환 (끄기·3초·5초)', icon: 'infinite-outline' },
  prevTrack: { label: '이전 파일 (대기열 이전 곡)', icon: 'play-back-outline' },
  nextTrack: { label: '다음 파일 (대기열 다음 곡)', icon: 'play-forward-outline' },
  toggleSubtitles: { label: '자막 표시 / 숨기기 (모드 순환)', icon: 'chatbubble-ellipses-outline' },
  addBookmark: { label: '북마크 (트랙마크 추가)', icon: 'bookmark-outline' },
  speedHold2x: { label: '2.0x 고속 배속 (누르는 동안)', icon: 'flash-outline' },
  seekBackward: { label: '5초 되감기', icon: 'arrow-undo-outline' },
  seekForward: { label: '5초 빨리감기', icon: 'arrow-redo-outline' },
};

export const ALL_GESTURE_ACTIONS: readonly PlayerGestureAction[] = [
  'togglePlay',
  'toggleControls',
  'prevSection',
  'nextSection',
  'replayCurrent',
  'toggleRepeat',
  'cycleRepeatMode',
  'prevTrack',
  'nextTrack',
  'toggleSubtitles',
  'addBookmark',
  'speedHold2x',
  'seekBackward',
  'seekForward',
  'none',
];
