import React from 'react';
import { StyleSheet, View } from 'react-native';
import { PodnyangiLogo } from '../../../components/PodnyangiLogo';
import { SPACING } from '../../../theme/tokens';

export function MyHomeHeader() {
  return (
    <View style={styles.topBar}>
      <PodnyangiLogo size={36} variant="full" showSubtitle />
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    paddingHorizontal: SPACING.screenPadding,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});

