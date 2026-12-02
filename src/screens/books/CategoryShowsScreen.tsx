import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getPodcastTaxonomyForRegion,
  LEVEL_LABELS,
  LevelCode,
  SUBCATEGORY_LABELS,
  SubCategoryCode,
} from '../../constants/taxonomy';
import { useBooks } from '../../context/BooksContext';
import { ShowArtworkCard } from '../../components/books/ShowArtworkCard';
import { useBooksPalette } from '../../components/books/booksTheme';
import { showActionSheet } from '../../components/settings/actionSheetHelper';
import { BooksStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<BooksStackParamList, 'CategoryShows'>;

type LevelFilter = LevelCode | 'ALL';
type SubFilter = SubCategoryCode | 'ALL';

export const CategoryShowsScreen: React.FC<Props> = ({ navigation, route }) => {
  const { primaryCode, subCode, publisherId, title } = route.params;
  const p = useBooksPalette();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { filteredShows, allEpisodes, publishersById, selectedRegion } = useBooks();

  const [levelFilter, setLevelFilter] = useState<LevelFilter>('ALL');
  const [subFilter, setSubFilter] = useState<SubFilter>(subCode ?? 'ALL');

  const categoryMeta = useMemo(
    () =>
      getPodcastTaxonomyForRegion(selectedRegion).find(
        (c) => c.code === primaryCode
      ),
    [primaryCode, selectedRegion]
  );

  const filteredByParams = useMemo(() => {
    return filteredShows.filter((show) => {
      if (primaryCode && show.primaryCategory !== primaryCode) return false;
      if (publisherId && show.publisherId !== publisherId) return false;
      if (
        subFilter !== 'ALL' &&
        show.subCategory !== subFilter &&
        !show.secondarySubCategories?.includes(subFilter)
      ) {
        return false;
      }
      if (levelFilter !== 'ALL' && show.level !== levelFilter) return false;
      return true;
    });
  }, [filteredShows, primaryCode, publisherId, subFilter, levelFilter]);

  const cardSize = Math.floor((windowWidth - 40 - 14) / 2);

  const handleOpenLevelPicker = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    showActionSheet<LevelFilter>({
      title: '난이도',
      currentValue: levelFilter,
      options: [
        { label: '전체', value: 'ALL' },
        { label: LEVEL_LABELS.LV1_STARTER, value: 'LV1_STARTER' },
        { label: LEVEL_LABELS.LV2_BASIC, value: 'LV2_BASIC' },
        { label: LEVEL_LABELS.LV3_INTERMEDIATE, value: 'LV3_INTERMEDIATE' },
        { label: LEVEL_LABELS.LV4_ADVANCED, value: 'LV4_ADVANCED' },
      ],
      onSelect: (val) => setLevelFilter(val),
    });
  };

  const handleOpenSubPicker = () => {
    if (!categoryMeta) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    showActionSheet<SubFilter>({
      title: '세부 분야',
      currentValue: subFilter,
      options: [
        { label: '전체', value: 'ALL' },
        ...categoryMeta.subcategories.map((sub) => ({
          label: sub.label,
          value: sub.code,
        })),
      ],
      onSelect: (val) => setSubFilter(val),
    });
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: p.bgPrimary, paddingTop: insets.top },
      ]}
    >
      {/* Clean iOS Nav Bar */}
      <View style={[styles.navBar, { borderBottomColor: p.separator }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
        >
          <Ionicons name="chevron-back" size={24} color={p.accent} />
          <Text style={[styles.backText, { color: p.accent }]}>탐색</Text>
        </Pressable>

        <Text style={[styles.navTitle, { color: p.textPrimary }]} numberOfLines={1}>
          {title}
        </Text>

        <Pressable
          onPress={handleOpenLevelPicker}
          style={styles.filterBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="난이도 필터"
        >
          <Text style={[styles.filterText, { color: p.accent }]}>
            {levelFilter === 'ALL' ? '레벨' : LEVEL_LABELS[levelFilter]}
          </Text>
        </Pressable>
      </View>

      {/* Single Clean Filter Row (ActionSheet driven, no chip sprawl) */}
      {categoryMeta && (
        <View style={[styles.subBar, { borderBottomColor: p.separator }]}>
          <Pressable
            onPress={handleOpenSubPicker}
            style={styles.subPickerBtn}
            accessibilityRole="button"
          >
            <Text style={[styles.subPickerText, { color: p.textSecondary }]}>
              분야: {subFilter === 'ALL' ? '전체' : SUBCATEGORY_LABELS[subFilter]}
            </Text>
            <Ionicons name="chevron-down" size={16} color={p.textSecondary} />
          </Pressable>
        </View>
      )}

      <FlatList
        data={filteredByParams}
        keyExtractor={(item) => item.showId}
        numColumns={2}
        contentContainerStyle={styles.gridContent}
        columnWrapperStyle={styles.gridRow}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const hasPdf =
            Boolean(item.defaultPdf) ||
            allEpisodes.some((ep) => ep.showId === item.showId && Boolean(ep.pdf));
          return (
            <ShowArtworkCard
              show={item}
              publisher={publishersById[item.publisherId]}
              hasPdf={hasPdf}
              size={cardSize}
              onPress={(show) =>
                navigation.navigate('ShowDetail', { showId: show.showId })
              }
            />
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: p.textSecondary }]}>
              해당 조건의 시리즈 없음
            </Text>
          </View>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  navBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    minWidth: 68,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backText: {
    fontSize: 17,
    fontWeight: '400',
  },
  navTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '600',
    marginHorizontal: 8,
  },
  filterBtn: {
    minWidth: 68,
    minHeight: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 4,
  },
  filterText: {
    fontSize: 17,
    fontWeight: '500',
  },
  subBar: {
    paddingHorizontal: 20,
    minHeight: 44,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  subPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    gap: 4,
  },
  subPickerText: {
    fontSize: 14,
    fontWeight: '500',
  },
  gridContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 32,
  },
  gridRow: {
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  emptyWrap: {
    paddingVertical: 64,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 17,
    fontWeight: '500',
  },
});
