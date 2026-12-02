import React from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import {
  FileText,
  Info,
  Languages,
  ListOrdered,
  RedoDot,
} from 'lucide-react-native';
import type { PlayerStageTab, PlayerStageTabsProps } from './types';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface StageItemConfig {
  key: PlayerStageTab;
  label: string;
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
}

const STAGE_ITEMS: StageItemConfig[] = [
  { key: 'shownotes', label: '책정보', Icon: Info },
  { key: 'toc', label: '목차', Icon: ListOrdered },
  { key: 'trackmarks', label: 'Jump', Icon: RedoDot },
  { key: 'script', label: '스크립트', Icon: FileText },
  { key: 'translate', label: '번역', Icon: Languages },
];

export const PlayerStageTabs = React.memo(function PlayerStageTabs({
  stageTab,
  colors,
  onSelectTab,
}: PlayerStageTabsProps) {
  const handlePressTab = (key: PlayerStageTab) => {
    if (key !== stageTab) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      onSelectTab(key);
    }
  };

  return (
    <View style={styles.row}>
      <View
        style={[
          styles.stageSegment,
          { backgroundColor: colors.bgGrouped },
        ]}
        accessibilityRole="tablist"
      >
        {STAGE_ITEMS.map((item) => {
          const active = stageTab === item.key;
          const IconComponent = item.Icon;

          return (
            <Pressable
              key={item.key}
              onPress={() => handlePressTab(item.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
              style={[
                styles.stageSegmentBtn,
                active ? styles.activeSegmentBtn : styles.inactiveSegmentBtn,
                active && {
                  backgroundColor: colors.bgElevated,
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 1 },
                  shadowOpacity: 0.1,
                  shadowRadius: 2,
                  elevation: 2,
                },
              ]}
            >
              <IconComponent
                size={active ? 15 : 17}
                color={active ? colors.textPrimary : colors.textSecondary}
                strokeWidth={active ? 2.4 : 2}
              />
              {active ? (
                <Text
                  style={[
                    styles.activeText,
                    { color: colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 4,
  },
  stageSegment: {
    flex: 1,
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    height: 36,
  },
  stageSegmentBtn: {
    height: 30,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeSegmentBtn: {
    flex: 1.7,
    gap: 4,
    paddingHorizontal: 8,
  },
  inactiveSegmentBtn: {
    flex: 1,
  },
  activeText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
});
