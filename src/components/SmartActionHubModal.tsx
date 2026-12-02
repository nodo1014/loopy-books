import React, { useMemo, useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  Pressable,
  PanResponder,
  ScrollView,
  Animated,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { BrowserContentType, PageContentInfo } from '../types';
import { useTheme } from '../theme';
import { ACCENT_COLORS } from '../theme/tokens';

export interface MenuItemConfig {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  statusText?: string;
  statusColor?: string;
  showChevron?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}

interface BuildSafariMenuItemsParams {
  contentType: BrowserContentType;
  isYouTubeSite: boolean;
  isVod: boolean;
  isLive: boolean;
  canOpenDedicatedPlayer?: boolean;
  onOpenDedicatedPlayer?: () => void;
  isRadioMode?: boolean;
  onToggleRadioMode?: () => void;
  isChatHidden?: boolean;
  onToggleChat?: () => void;
  onSyncLive?: () => void;
  isPageTranslating?: boolean;
  isPageTranslated?: boolean;
  isWebTranslateEnabled?: boolean;
  onToggleInlineTranslate?: () => void;
  isBookmarked?: boolean;
  onToggleBookmark?: () => void;
  onCopyUrl?: () => void;
  onShareUrl?: () => void;
  desktopMode?: boolean;
  onToggleDesktopMode?: () => void;
  onAddToPlaylist?: () => void;
  onOpenPlaylist?: () => void;
  onHardReload?: () => void;
  onGoHome?: () => void;
  textSecondaryColor?: string;
}

function buildSafariMenuItems({
  isYouTubeSite,
  isVod,
  isLive,
  canOpenDedicatedPlayer = false,
  onOpenDedicatedPlayer,
  isRadioMode = false,
  onToggleRadioMode,
  isChatHidden = false,
  onToggleChat,
  onSyncLive,
  isPageTranslating = false,
  isPageTranslated = false,
  isWebTranslateEnabled = true,
  onToggleInlineTranslate,
  isBookmarked = false,
  onToggleBookmark,
  onCopyUrl,
  onShareUrl,
  desktopMode = false,
  onToggleDesktopMode,
  onAddToPlaylist,
  onOpenPlaylist,
  onHardReload,
  onGoHome,
  textSecondaryColor = '#8e8e93',
}: BuildSafariMenuItemsParams): {
  translationGroupItems: MenuItemConfig[];
  mediaGroupItems: MenuItemConfig[];
  commonGroupItems: MenuItemConfig[];
} {
  const translationGroupItems: MenuItemConfig[] = [];

  if (onToggleInlineTranslate && isWebTranslateEnabled) {
    translationGroupItems.push({
      id: 'inlineTranslate',
      icon: isPageTranslating
        ? 'hourglass-outline'
        : isPageTranslated
        ? 'arrow-undo-outline'
        : 'earth-outline',
      title: '웹페이지 번역',
      statusText: isPageTranslating
        ? '번역 중...'
        : isPageTranslated
        ? '원문 보기'
        : '한국어로 번역',
      statusColor: isPageTranslated
        ? ACCENT_COLORS.sky.primary
        : ACCENT_COLORS.emerald.primary,
      showChevron: !isPageTranslating,
      disabled: isPageTranslating,
      onPress: onToggleInlineTranslate,
    });
  }

  let mediaGroupItems: MenuItemConfig[] = [];

  if (isVod) {
    mediaGroupItems = [
      {
        id: 'player',
        icon: 'repeat',
        title: isYouTubeSite ? '루프 플레이어로 전환' : '전용 플레이어에서 열기',
        disabled: !canOpenDedicatedPlayer,
        showChevron: true,
        onPress: onOpenDedicatedPlayer,
      },
      ...(onAddToPlaylist
        ? [
            {
              id: 'addToPlaylist' as const,
              icon: 'add-circle-outline' as const,
              title: '재생목록에 추가',
              showChevron: true,
              onPress: onAddToPlaylist,
            },
          ]
        : []),
    ];
  } else if (isLive) {
    mediaGroupItems = [
      {
        id: 'radio',
        icon: isRadioMode ? 'radio' : 'radio-outline',
        title: '라디오 모드',
        statusText: isRadioMode ? '켜짐' : '꺼짐',
        statusColor: isRadioMode ? ACCENT_COLORS.amber.primary : textSecondaryColor,
        showChevron: true,
        onPress: onToggleRadioMode,
      },
      {
        id: 'chat',
        icon: isChatHidden ? 'chatbubble-ellipses-outline' : 'chatbubble-outline',
        title: '실시간 채팅',
        statusText: isChatHidden ? '숨김' : '표시',
        statusColor: textSecondaryColor,
        showChevron: true,
        onPress: onToggleChat,
      },
      {
        id: 'sync',
        icon: 'refresh-outline',
        title: '실시간 싱크 맞추기',
        showChevron: true,
        onPress: onSyncLive,
      },
    ];
  }

  const commonGroupItems: MenuItemConfig[] = [
    ...(onGoHome
      ? [
          {
            id: 'goHome' as const,
            icon: 'home-outline' as const,
            title: '홈으로 이동',
            showChevron: true,
            onPress: onGoHome,
          },
        ]
      : []),
    {
      id: 'bookmark',
      icon: isBookmarked ? 'star' : 'star-outline',
      title: isBookmarked ? '즐겨찾기에서 제거' : '즐겨찾기에 추가',
      statusText: isBookmarked ? '등록됨' : undefined,
      statusColor: isBookmarked ? ACCENT_COLORS.amber.primary : undefined,
      showChevron: true,
      onPress: onToggleBookmark,
    },
    {
      id: 'copyUrl',
      icon: 'link-outline',
      title: '링크 복사',
      showChevron: true,
      onPress: onCopyUrl,
    },
    {
      id: 'shareUrl',
      icon: 'share-outline',
      title: '공유...',
      showChevron: true,
      onPress: onShareUrl,
    },
    {
      id: 'desktopMode',
      icon: 'desktop-outline',
      title: desktopMode ? '모바일 웹사이트 요청' : '데스크톱 웹사이트 요청',
      statusText: desktopMode ? '데스크톱' : '모바일',
      statusColor: desktopMode ? ACCENT_COLORS.sky.primary : textSecondaryColor,
      showChevron: true,
      onPress: onToggleDesktopMode,
    },
    {
      id: 'reload',
      icon: 'reload-outline',
      title: '페이지 새로고침',
      showChevron: true,
      onPress: onHardReload,
    },
    ...(onOpenPlaylist
      ? [
          {
            id: 'playlist' as const,
            icon: 'list-outline' as const,
            title: '재생 큐 목록 열기',
            showChevron: true,
            onPress: onOpenPlaylist,
          },
        ]
      : []),
  ];

  return { translationGroupItems, mediaGroupItems, commonGroupItems };
}

export interface SmartActionHubModalProps {
  visible: boolean;
  onClose: () => void;
  contentInfo: PageContentInfo;
  currentUrl?: string;
  isBookmarked?: boolean;
  onToggleBookmark?: () => void;
  onShareUrl?: () => void;
  onCopyUrl?: () => void;
  onHardReload?: () => void;
  desktopMode?: boolean;
  onToggleDesktopMode?: () => void;
  onAddToPlaylist?: () => void;
  onToggleLoop?: () => void;
  isLoopActive?: boolean;
  onCaptureFrame?: () => void;
  onCycleSpeed?: () => void;
  currentSpeed?: number;
  canOpenDedicatedPlayer?: boolean;
  onOpenDedicatedPlayer?: () => void;
  onEnterPiP?: () => void;
  onToggleRadioMode?: () => void;
  isRadioMode?: boolean;
  onToggleChat?: () => void;
  isChatHidden?: boolean;
  onSyncLive?: () => void;
  isPageTranslated?: boolean;
  isPageTranslating?: boolean;
  isWebTranslateEnabled?: boolean;
  onToggleInlineTranslate?: () => void;
  onOpenPlaylist?: () => void;
  onGoHome?: () => void;
}

export const SmartActionHubModal: React.FC<SmartActionHubModalProps> = ({
  visible,
  onClose,
  contentInfo,
  currentUrl = '',
  isBookmarked = false,
  onToggleBookmark,
  onShareUrl,
  onCopyUrl,
  onHardReload,
  desktopMode = false,
  onToggleDesktopMode,
  onToggleRadioMode,
  isRadioMode = false,
  onToggleChat,
  isChatHidden = false,
  onSyncLive,
  isPageTranslated = false,
  isPageTranslating = false,
  isWebTranslateEnabled = true,
  onToggleInlineTranslate,
  onAddToPlaylist,
  onOpenPlaylist,
  onGoHome,
  canOpenDedicatedPlayer = false,
  onOpenDedicatedPlayer,
}) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  // ⭐️ 핸들바 터치 및 하향 스와이프로 닫기 애니메이션 & 제스처
  const [translateY] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  const handleDismissWithAnimation = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.timing(translateY, {
      toValue: 500,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      onClose();
      translateY.setValue(0);
    });
  }, [onClose, translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: (_, gestureState) => gestureState.dy > 2,
        onMoveShouldSetPanResponderCapture: (_, gestureState) => gestureState.dy > 2,
        onPanResponderGrant: () => {
          translateY.stopAnimation();
        },
        onPanResponderMove: (_, gestureState) => {
          if (gestureState.dy > 0) {
            translateY.setValue(gestureState.dy);
          } else {
            translateY.setValue(gestureState.dy * 0.15);
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          const { dy, vy, dx } = gestureState;
          // 1. 단순 탭 (이동 거리 6px 미만): 탭으로 즉시 닫기
          if (Math.abs(dy) < 6 && Math.abs(dx) < 6) {
            handleDismissWithAnimation();
            return;
          }
          // 2. 아래로 50px 이상 끌어내렸거나 빠른 플릭: 닫기
          if (dy > 50 || vy > 0.4) {
            handleDismissWithAnimation();
          } else {
            // 3. 임계값 미만: 제자리 복귀
            Animated.spring(translateY, {
              toValue: 0,
              damping: 20,
              mass: 0.8,
              stiffness: 280,
              useNativeDriver: true,
            }).start();
          }
        },
      }),
    [handleDismissWithAnimation, translateY]
  );

  const contentType: BrowserContentType = contentInfo.contentType || 'web';

  const pageUrl = currentUrl || contentInfo.url || '';
  const domain = useMemo(() => {
    try {
      const match = pageUrl.match(/^(?:https?:\/\/)?([^/?#:]+)/i);
      return match ? match[1].toLowerCase().replace(/^www\./, '').replace(/:\d+$/, '') : '';
    } catch {
      return '';
    }
  }, [pageUrl]);

  const isYouTubeSite =
    domain === 'youtube.com' ||
    domain.endsWith('.youtube.com') ||
    domain === 'youtu.be';

  const isLive =
    contentType === 'live' ||
    (isYouTubeSite && (pageUrl.includes('/live') || pageUrl.includes('/live/')));

  const isVod =
    !isLive &&
    (contentType === 'vod' ||
      (isYouTubeSite &&
        (pageUrl.includes('/watch') ||
          pageUrl.includes('/shorts') ||
          pageUrl.includes('youtu.be/') ||
          Boolean(contentInfo.hasVideo))));

  const isGenericTitle =
    !contentInfo.title ||
    contentInfo.title === 'YouTube' ||
    contentInfo.title === '현재 웹페이지' ||
    contentInfo.title === 'YouTube Video';
  const title = isGenericTitle
    ? isVod
      ? 'YouTube 비디오'
      : isLive
      ? 'YouTube 실시간 방송'
      : 'YouTube'
    : contentInfo.title;

  const handleAction = (callback?: () => void) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onClose();
    if (callback) {
      setTimeout(callback, 120);
    }
  };

  const { translationGroupItems, mediaGroupItems, commonGroupItems } = useMemo(() => {
    return buildSafariMenuItems({
      contentType,
      isYouTubeSite,
      isVod,
      isLive,
      canOpenDedicatedPlayer,
      onOpenDedicatedPlayer,
      isRadioMode,
      onToggleRadioMode,
      isChatHidden,
      onToggleChat,
      onSyncLive,
      isPageTranslating,
      isPageTranslated,
      isWebTranslateEnabled,
      onToggleInlineTranslate,
      isBookmarked,
      onToggleBookmark,
      onCopyUrl,
      onShareUrl,
      desktopMode,
      onToggleDesktopMode,
      onAddToPlaylist,
      onOpenPlaylist,
      onHardReload,
      onGoHome,
      textSecondaryColor: colors.textSecondary,
    });
  }, [
    contentType,
    isYouTubeSite,
    isVod,
    isLive,
    canOpenDedicatedPlayer,
    onOpenDedicatedPlayer,
    isRadioMode,
    onToggleRadioMode,
    isChatHidden,
    onToggleChat,
    onSyncLive,
    isPageTranslating,
    isPageTranslated,
    isWebTranslateEnabled,
    onToggleInlineTranslate,
    isBookmarked,
    onToggleBookmark,
    onCopyUrl,
    onShareUrl,
    desktopMode,
    onToggleDesktopMode,
    onAddToPlaylist,
    onOpenPlaylist,
    onHardReload,
    onGoHome,
    colors.textSecondary,
  ]);

  if (!visible) return null;

  const cardBg = isDark ? '#1c1c1e' : '#ffffff';
  const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';

  const renderMenuGroup = (items: MenuItemConfig[]) => {
    if (items.length === 0) return null;
    return (
      <View
        style={[
          styles.menuGroupCard,
          {
            backgroundColor: cardBg,
            borderColor: cardBorder,
          },
        ]}
      >
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <React.Fragment key={item.id}>
              <TouchableOpacity
                style={[styles.menuRow, item.disabled && styles.disabledRow]}
                onPress={() => handleAction(item.onPress)}
                disabled={item.disabled}
                activeOpacity={0.65}
                accessibilityRole="button"
                accessibilityLabel={item.title}
              >
                <View style={styles.iconWrap}>
                  <Ionicons
                    name={item.icon}
                    size={21}
                    color={item.statusColor || colors.textPrimary}
                  />
                </View>

                <Text
                  style={[
                    styles.menuTitle,
                    { color: item.statusColor || colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>

                <View style={styles.rightCol}>
                  {item.statusText && (
                    <Text
                      style={[
                        styles.statusText,
                        { color: item.statusColor || colors.textSecondary },
                      ]}
                    >
                      {item.statusText}
                    </Text>
                  )}
                  {item.showChevron && (
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={colors.textSecondary}
                    />
                  )}
                </View>
              </TouchableOpacity>
              {!isLast && (
                <View
                  style={[
                    styles.menuRowDivider,
                    { backgroundColor: dividerColor },
                  ]}
                />
              )}
            </React.Fragment>
          );
        })}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Animated.View
          style={[
            styles.sheetContainer,
            {
              backgroundColor: isDark ? '#141416' : '#f2f2f7',
              paddingBottom: Math.max(insets.bottom + 8, 20),
              transform: [{ translateY }],
            },
          ]}
          onStartShouldSetResponder={() => true}
        >
          {/* 상단 미니 드래그 핸들 (터치 또는 아래로 쓸어내려 닫기) */}
          <View
            style={styles.dragHandleWrap}
            {...panResponder.panHandlers}
            accessibilityRole="button"
            accessibilityLabel="핸들바 터치 또는 아래로 쓸어내려 닫기"
          >
            <View
              style={[
                styles.dragHandle,
                { backgroundColor: isDark ? '#3f3f46' : '#d4d4d8' },
              ]}
            />
          </View>

          {/* 컴팩트 헤더: 타이틀 & 도메인 & 상단 닫기 원형 버튼 */}
          <View style={styles.headerRow}>
            <View style={styles.headerInfoWrap}>
              <Text
                style={[styles.headerTitle, { color: colors.textPrimary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {title}
              </Text>
              {domain.length > 0 && (
                <Text
                  style={[styles.headerDomain, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {domain}
                </Text>
              )}
            </View>

            <TouchableOpacity
              style={[
                styles.topCloseBtn,
                { backgroundColor: isDark ? '#27272a' : '#e4e4e7' },
              ]}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="닫기"
            >
              <Ionicons name="close" size={17} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* ⭐️ 사파리형 순정 인셋 그룹 리스트 */}
          <ScrollView
            style={styles.listScrollView}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {/* 그룹 1: 읽기 & 번역 */}
            {renderMenuGroup(translationGroupItems)}

            {/* 그룹 2: 미디어 특화 (영상/라이브) */}
            {renderMenuGroup(mediaGroupItems)}

            {/* 그룹 3: 브라우저 공통 도구 */}
            {renderMenuGroup(commonGroupItems)}
          </ScrollView>
        </Animated.View>
      </Pressable>
    </Modal>
  );
};

SmartActionHubModal.displayName = 'SmartActionHubModal';

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    width: '100%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(128, 128, 128, 0.25)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 24,
  },
  dragHandleWrap: {
    width: '100%',
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 4,
    paddingBottom: 8,
  },
  dragHandle: {
    width: 38,
    height: 5,
    borderRadius: 2.5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    paddingBottom: 12,
  },
  headerInfoWrap: {
    flex: 1,
    paddingRight: 12,
  },
  headerTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  headerDomain: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
    fontWeight: '400',
  },
  topCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listScrollView: {
    maxHeight: 520,
  },
  menuGroupCard: {
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 12,
    borderWidth: 1,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: 16,
  },
  menuRowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 52,
  },
  iconWrap: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  menuTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    flex: 1,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  disabledRow: {
    opacity: 0.4,
  },
});
