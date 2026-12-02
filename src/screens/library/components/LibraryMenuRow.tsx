import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Bookmark,
  CheckCircle2,
  ChevronRight,
  Circle,
  Download,
  LayoutGrid,
  Sparkles,
} from 'lucide-react-native';
import { useTheme } from '../../../context/ThemeContext';
import { FONTS, HIT_SLOP_44, TYPOGRAPHY } from '../../../theme/tokens';
import { LibraryMenuItemId } from '../types';

interface LibraryMenuRowProps {
  id: LibraryMenuItemId;
  label: string;
  count?: number;
  activeBadge?: number;
  isLast?: boolean;
  editMode?: boolean;
  visible?: boolean;
  onPress: () => void;
  onToggleVisible?: () => void;
}

const ICON_CONFIG: Record<
  LibraryMenuItemId,
  { icon: typeof LayoutGrid; bgLight: string; bgDark: string; fgLight: string; fgDark: string }
> = {
  shows: {
    icon: LayoutGrid,
    bgLight: '#EDE9FE',
    bgDark: '#2E1065',
    fgLight: '#7C3AED',
    fgDark: '#A78BFA',
  },
  saved: {
    icon: Bookmark,
    bgLight: '#FEF3C7',
    bgDark: '#451A03',
    fgLight: '#D97706',
    fgDark: '#FBBF24',
  },
  downloads: {
    icon: Download,
    bgLight: '#DBEAFE',
    bgDark: '#1E3A8A',
    fgLight: '#2563EB',
    fgDark: '#60A5FA',
  },
  latest: {
    icon: Sparkles,
    bgLight: '#D1FAE5',
    bgDark: '#064E3B',
    fgLight: '#059669',
    fgDark: '#34D399',
  },
};

export function LibraryMenuRow({
  id,
  label,
  count,
  activeBadge,
  isLast = false,
  editMode = false,
  visible = true,
  onPress,
  onToggleVisible,
}: LibraryMenuRowProps) {
  const { colors, isDark } = useTheme();
  const iconCfg = ICON_CONFIG[id];
  const IconComponent = iconCfg.icon;

  const iconBg = isDark ? iconCfg.bgDark : iconCfg.bgLight;
  const iconFg = isDark ? iconCfg.fgDark : iconCfg.fgLight;

  return (
    <Pressable
      onPress={editMode ? onToggleVisible : onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? (isDark ? '#2C2C2E' : '#E5E7EB') : 'transparent',
          opacity: editMode && !visible ? 0.45 : 1,
        },
      ]}
      hitSlop={HIT_SLOP_44}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${count !== undefined ? `${count}개` : ''}`}
    >
      {/* Edit Mode Checkbox on the left */}
      {editMode ? (
        <View style={styles.editToggleBox}>
          {visible ? (
            <CheckCircle2 size={22} color={colors.brandAccent} fill={colors.brandAccent + '22'} />
          ) : (
            <Circle size={22} color={colors.textSecondary} />
          )}
        </View>
      ) : null}

      {/* Leading Icon in Rounded Box (Apple iOS style) */}
      <View style={[styles.iconBox, { backgroundColor: iconBg }]}>
        <IconComponent size={18} color={iconFg} />
      </View>

      {/* Content Label */}
      <View style={styles.textContainer}>
        <Text
          style={[
            TYPOGRAPHY.headline,
            styles.label,
            { color: colors.textPrimary },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </View>

      {/* Trailing Info / Chevron */}
      {!editMode ? (
        <View style={styles.trailing}>
          {/* Active downloading indicator */}
          {activeBadge !== undefined && activeBadge > 0 ? (
            <View style={[styles.badgePill, { backgroundColor: colors.brandAccent }]}>
              <Text style={styles.badgeText}>{activeBadge}</Text>
            </View>
          ) : count !== undefined && count > 0 ? (
            <Text style={[TYPOGRAPHY.subhead, { color: colors.textSecondary }]}>
              {count}
            </Text>
          ) : null}

          <ChevronRight size={18} color={colors.textSecondary} style={styles.chevron} />
        </View>
      ) : null}

      {/* Hairline Divider */}
      {!isLast ? (
        <View
          style={[
            styles.divider,
            {
              backgroundColor: colors.borderSubtle,
              left: editMode ? 88 : 56,
            },
          ]}
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 16,
    position: 'relative',
    minHeight: 52,
  },
  editToggleBox: {
    marginRight: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  textContainer: {
    flex: 1,
  },
  label: {
    fontWeight: '600',
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badgePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    fontFamily: FONTS.bold,
  },
  chevron: {
    marginLeft: 2,
    opacity: 0.65,
  },
  divider: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
});
