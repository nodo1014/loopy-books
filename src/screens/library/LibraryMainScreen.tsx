import React, { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Library, Sparkles } from 'lucide-react-native';
import { rootNavRef } from '../../../App';
import { useTheme } from '../../context/ThemeContext';
import { useDesktopLayout } from '../../hooks/useDesktopLayout';
import { FONTS, HIT_SLOP_44, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import type { StackParamList } from '../../types/navigation';
import type { PodcastChannel } from '../../types/podcast';
import { LibraryMenuRow } from './components/LibraryMenuRow';
import { LibraryPosterCard } from './components/LibraryPosterCard';
import { useLibraryData } from './hooks/useLibraryData';
import { LibraryMenuItemId } from './types';

const CARD_GAP = 14;

export function LibraryMainScreen() {
  const { colors } = useTheme();
  const { contentWidth } = useDesktopLayout();
  const navigation = useNavigation<NativeStackNavigationProp<StackParamList>>();
  const gridCols =
    contentWidth >= 960 ? 5 : contentWidth >= 700 ? 4 : contentWidth >= 520 ? 3 : 2;
  const posterWidth = Math.floor(
    (contentWidth - SPACING.screenPadding * 2 - CARD_GAP * (gridCols - 1)) /
      gridCols
  );

  const {
    showsCount,
    savedCount,
    downloadsCount,
    queueActiveCount,
    latestEpisodesCount,
    menuConfig,
    recentlyUpdatedShows,
    isRefreshing,
    handleRefresh,
    toggleMenuItemVisibility,
  } = useLibraryData();

  const [editMode, setEditMode] = useState(false);

  // Navigate to corresponding sub-screen
  const handleMenuPress = useCallback(
    (id: LibraryMenuItemId) => {
      switch (id) {
        case 'shows':
          navigation.navigate('LibraryShows');
          break;
        case 'saved':
          navigation.navigate('LibrarySaved');
          break;
        case 'downloads':
          navigation.navigate('LibraryDownloads');
          break;
        case 'latest':
          navigation.navigate('LibraryLatest');
          break;
      }
    },
    [navigation]
  );

  const handleOpenShow = useCallback(
    (channel: PodcastChannel) => {
      navigation.navigate('ShowDetail', { channel });
    },
    [navigation]
  );

  const handleSeeAllShows = useCallback(() => {
    navigation.navigate('LibraryShows');
  }, [navigation]);

  const handleExploreVoice = useCallback(() => {
    if (rootNavRef.isReady()) {
      (rootNavRef as any).navigate('Voice');
    }
  }, []);

  const visibleMenuItems = editMode
    ? menuConfig
    : menuConfig.filter((item) => item.visible);

  const getCountForMenuItem = (id: LibraryMenuItemId) => {
    switch (id) {
      case 'shows':
        return showsCount;
      case 'saved':
        return savedCount;
      case 'downloads':
        return downloadsCount;
      case 'latest':
        return latestEpisodesCount;
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bgPrimary }]}>
      {/* Top Header Row with Large Title & Edit Button */}
      <View style={styles.headerRow}>
        <Text
          style={[
            TYPOGRAPHY.largeTitle,
            styles.headerTitle,
            { color: colors.textPrimary },
          ]}
        >
          보관함
        </Text>

        <Pressable
          onPress={() => setEditMode((prev) => !prev)}
          hitSlop={HIT_SLOP_44}
          style={styles.editButton}
          accessibilityRole="button"
          accessibilityLabel={editMode ? '완료' : '편집'}
        >
          <Text
            style={[
              TYPOGRAPHY.headline,
              { color: colors.brandAccent, fontWeight: editMode ? '700' : '500' },
            ]}
          >
            {editMode ? '완료' : '편집'}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.brandAccent}
            colors={[colors.brandAccent]}
          />
        }
      >
        {/* Apple Podcasts Inset Grouped Menu Card */}
        <View
          style={[
            styles.menuCard,
            {
              backgroundColor: colors.bgElevated,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          {visibleMenuItems.map((item, index) => (
            <LibraryMenuRow
              key={item.id}
              id={item.id}
              label={item.label}
              count={getCountForMenuItem(item.id)}
              activeBadge={item.id === 'downloads' ? queueActiveCount : undefined}
              isLast={index === visibleMenuItems.length - 1}
              editMode={editMode}
              visible={item.visible}
              onPress={() => handleMenuPress(item.id)}
              onToggleVisible={() => toggleMenuItemVisibility(item.id)}
            />
          ))}
        </View>

        {/* Recently Updated Section (최근 업데이트된 항목) */}
        {recentlyUpdatedShows.length > 0 ? (
          <View style={styles.recentSection}>
            <View style={styles.sectionHeaderRow}>
              <Text
                style={[
                  TYPOGRAPHY.title3,
                  styles.sectionTitle,
                  { color: colors.textPrimary },
                ]}
              >
                최근 업데이트된 항목
              </Text>
              <Pressable
                onPress={handleSeeAllShows}
                hitSlop={HIT_SLOP_44}
                style={styles.seeAllBtn}
              >
                <Text
                  style={[
                    TYPOGRAPHY.subhead,
                    { color: colors.brandAccent, fontWeight: '600' },
                  ]}
                >
                  모두 보기
                </Text>
              </Pressable>
            </View>

            {/* Responsive Poster Grid */}
            <View style={styles.posterGrid}>
              {recentlyUpdatedShows.slice(0, 8).map((item) => (
                <LibraryPosterCard
                  key={item.channel.id}
                  channel={item.channel}
                  updateText={item.updateText}
                  width={posterWidth}
                  onPress={handleOpenShow}
                />
              ))}
            </View>
          </View>
        ) : (
          /* Empty Library State (Apple Podcasts Style) */
          <View style={styles.emptyContainer}>
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.bgGrouped, borderColor: colors.borderSubtle },
              ]}
            >
              <Library size={36} color={colors.brandAccent} />
            </View>
            <Text
              style={[
                TYPOGRAPHY.title3,
                styles.emptyTitle,
                { color: colors.textPrimary },
              ]}
            >
              보관함이 비어 있습니다
            </Text>
            <Text
              style={[
                TYPOGRAPHY.subhead,
                styles.emptySubtitle,
                { color: colors.textSecondary },
              ]}
            >
              좋아하는 프로그램을 팔로우하면 여기에 최신 에피소드와 최근 업데이트가 표시됩니다.
            </Text>
            <Pressable
              onPress={handleExploreVoice}
              style={[styles.exploreBtn, { backgroundColor: colors.brandAccent }]}
              hitSlop={HIT_SLOP_44}
            >
              <Sparkles size={16} color="#FFFFFF" />
              <Text style={styles.exploreBtnText}>인기 프로그램 찾아보기</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingTop: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: 14,
  },
  headerTitle: {
    fontWeight: '700',
  },
  editButton: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  scrollContent: {
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: 140,
    gap: 24,
  },
  menuCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  recentSection: {
    gap: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontWeight: '700',
  },
  seeAllBtn: {
    paddingVertical: 4,
    paddingLeft: 8,
  },
  posterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CARD_GAP,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 16,
  },
  emptyTitle: {
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  exploreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
  },
  exploreBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    fontFamily: FONTS.semiBold,
  },
});
