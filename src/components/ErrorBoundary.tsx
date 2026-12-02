import React from 'react';
import {
  Appearance,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Root-level React error boundary providing a clean Apple-style Korean fallback UI.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught error:', error, errorInfo);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isDark = Appearance.getColorScheme() === 'dark';
    const bgColor = isDark ? '#000000' : '#F2F2F7';
    const cardColor = isDark ? '#1C1C1E' : '#FFFFFF';
    const textPrimary = isDark ? '#FFFFFF' : '#1C1C1E';
    const textSecondary = isDark ? '#AEAEB2' : '#6C6C70';
    const accentColor = isDark ? '#FF6B4A' : '#FF5A36';
    const iconBg = isDark ? 'rgba(255, 107, 74, 0.18)' : 'rgba(255, 90, 54, 0.12)';

    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: bgColor }]}>
        <View style={styles.container}>
          <View style={[styles.card, { backgroundColor: cardColor }]}>
            <View style={[styles.iconWrap, { backgroundColor: iconBg }]}>
              <Ionicons name="alert-circle-outline" size={34} color={accentColor} />
            </View>
            <Text style={[styles.title, { color: textPrimary }]}>
              화면을 불러오는 중 문제가 발생했어요
            </Text>
            <Text style={[styles.subtitle, { color: textSecondary }]}>
              일시적인 오류가 발생했습니다.{'\n'}다시 시도하면 정상 화면으로 복구됩니다.
            </Text>
            {__DEV__ && this.state.error?.message ? (
              <Text
                style={[styles.devError, { color: textSecondary }]}
                numberOfLines={3}
              >
                {this.state.error.message}
              </Text>
            ) : null}
            <Pressable
              onPress={this.handleReset}
              style={({ pressed }) => [
                styles.retryButton,
                { backgroundColor: accentColor, opacity: pressed ? 0.85 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="다시 시도"
            >
              <Text style={styles.retryButtonText}>다시 시도</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    paddingHorizontal: 24,
    paddingVertical: 28,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 4,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 22,
  },
  devError: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    marginBottom: 18,
  },
  retryButton: {
    minWidth: 160,
    height: 46,
    paddingHorizontal: 24,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
});
