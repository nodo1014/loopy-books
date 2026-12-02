import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Network from 'expo-network';

export interface NetworkStatus {
  isConnected: boolean;
  isInternetReachable: boolean;
  isOffline: boolean;
}

function getInitialNetworkStatus(): NetworkStatus {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    const online = navigator.onLine !== false;
    return {
      isConnected: online,
      isInternetReachable: online,
      isOffline: !online,
    };
  }
  return {
    isConnected: true,
    isInternetReachable: true,
    isOffline: false,
  };
}

function normalizeExpoNetworkState(state: Network.NetworkState): NetworkStatus {
  const isConnected = state.isConnected !== false;
  const isInternetReachable = state.isInternetReachable !== false;
  const webOffline =
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false;

  const connected = webOffline ? false : isConnected;
  const reachable = webOffline ? false : isInternetReachable;

  return {
    isConnected: connected,
    isInternetReachable: reachable,
    isOffline: !connected || !reachable,
  };
}

/**
 * Tracks network connectivity using expo-network with web navigator.onLine fallback.
 */
export function useNetworkStatus(): NetworkStatus {
  const [status, setStatus] = useState<NetworkStatus>(getInitialNetworkStatus);

  useEffect(() => {
    let mounted = true;

    Network.getNetworkStateAsync()
      .then((next) => {
        if (!mounted) return;
        setStatus(normalizeExpoNetworkState(next));
      })
      .catch(() => {});

    let subscription: { remove?: () => void } | null = null;
    try {
      subscription = Network.addNetworkStateListener((next) => {
        if (!mounted) return;
        setStatus(normalizeExpoNetworkState(next));
      });
    } catch {
      subscription = null;
    }

    const handleOnline = () => {
      if (!mounted) return;
      setStatus({
        isConnected: true,
        isInternetReachable: true,
        isOffline: false,
      });
    };

    const handleOffline = () => {
      if (!mounted) return;
      setStatus({
        isConnected: false,
        isInternetReachable: false,
        isOffline: true,
      });
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }

    return () => {
      mounted = false;
      subscription?.remove?.();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  }, []);

  return status;
}
