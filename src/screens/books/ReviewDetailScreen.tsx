import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBooks } from '../../context/BooksContext';
import { ReviewScreen } from '../../components/ReviewScreen';
import { useBooksPalette } from '../../components/books/booksTheme';
import { BooksStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<BooksStackParamList, 'ReviewDetail'>;

export const ReviewDetailScreen: React.FC<Props> = ({ navigation }) => {
  const p = useBooksPalette();
  const insets = useSafeAreaInsets();
  const {
    sentenceBookmarks,
    trackmarks,
    savedLoops,
    onPlayBookmark,
    onRemoveBookmark,
    onPlayTrackmark,
    onRemoveTrackmark,
    onPlayLoop,
    onRemoveLoop,
  } = useBooks();

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: p.bgPrimary, paddingTop: insets.top },
      ]}
    >
      <View style={[styles.navBar, { borderBottomColor: p.separator }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
        >
          <Ionicons name="chevron-back" size={24} color={p.accent} />
          <Text style={[styles.backText, { color: p.accent }]}>홈</Text>
        </Pressable>

        <Text style={[styles.navTitle, { color: p.textPrimary }]}>
          오늘의 복습
        </Text>

        <View style={styles.rightPlaceholder} />
      </View>

      <View style={styles.body}>
        <ReviewScreen
          bookmarks={sentenceBookmarks}
          trackmarks={trackmarks}
          savedLoops={savedLoops}
          onPlayBookmark={onPlayBookmark}
          onRemoveBookmark={onRemoveBookmark}
          onPlayTrackmark={onPlayTrackmark}
          onRemoveTrackmark={onRemoveTrackmark}
          onPlayLoop={onPlayLoop}
          onRemoveLoop={onRemoveLoop}
        />
      </View>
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
    fontSize: 17,
    fontWeight: '600',
  },
  rightPlaceholder: {
    minWidth: 68,
  },
  body: {
    flex: 1,
  },
});
