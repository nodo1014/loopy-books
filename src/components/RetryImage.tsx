import React, { useState } from 'react';
import { Image, ImageStyle, StyleProp, StyleSheet, View } from 'react-native';
import { Headphones } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

interface RetryImageProps {
  uri?: string;
  style: StyleProp<ImageStyle>;
  maxRetries?: number;
}

export function RetryImage({ uri, style, maxRetries = 2 }: RetryImageProps) {
  const { colors } = useTheme();
  const [prevUri, setPrevUri] = useState(uri);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);

  if (prevUri !== uri) {
    setPrevUri(uri);
    setAttempt(0);
    setLoaded(false);
  }

  return (
    <View style={[styles.wrap, style]}>
      {!loaded ? (
        <View style={[styles.placeholder, { backgroundColor: colors.bgGrouped }]}>
          <Headphones size={22} color={colors.textSecondary} />
        </View>
      ) : null}
      {uri ? (
        <Image
          key={`${uri}-${attempt}`}
          source={{ uri }}
          style={[StyleSheet.absoluteFill, styles.img]}
          onLoad={() => setLoaded(true)}
          onError={() => {
            if (attempt < maxRetries) {
              setTimeout(() => setAttempt((a) => a + 1), 350 * (attempt + 1));
            }
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    position: 'relative',
  },
  placeholder: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  img: {
    width: '100%',
    height: '100%',
  },
});
