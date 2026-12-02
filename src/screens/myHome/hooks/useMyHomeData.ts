import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { rootNavRef } from '../../../../App';
import { usePlayer } from '../../../context/PlayerContext';
import { StackParamList } from '../../../types/navigation';
import { PodcastChannel } from '../../../types/podcast';
import { useContinueListening } from './useContinueListening';
import { usePersonalizedRecommendations } from './usePersonalizedRecommendations';
import { useSubscriptionInbox } from './useSubscriptionInbox';

export function useMyHomeData() {
  const { currentEpisode } = usePlayer();
  const currentEpId = currentEpisode?.id;
  const prevEpIdRef = useRef<string | undefined>(currentEpId);
  const [guideExpanded, setGuideExpanded] = useState(false);

  const inbox = useSubscriptionInbox();
  const { reloadInbox, subs } = inbox;

  const continueListening = useContinueListening({
    subs,
  });
  const { reloadContinueListening, recentPlays } = continueListening;

  const recommendations = usePersonalizedRecommendations({
    subs,
    recentPlays,
  });

  const reload = useCallback(
    (refreshInbox = true) => {
      reloadContinueListening();
      reloadInbox(refreshInbox);
    },
    [reloadContinueListening, reloadInbox]
  );

  useFocusEffect(
    useCallback(() => {
      reload(true);
    }, [reload])
  );

  useEffect(() => {
    if (prevEpIdRef.current !== currentEpId) {
      prevEpIdRef.current = currentEpId;
      reload(false);
    }
  }, [currentEpId, reload]);

  const navigation = useNavigation<NativeStackNavigationProp<StackParamList>>();

  const openVoiceTab = useCallback(
    (channel?: PodcastChannel) => {
      if (channel) {
        navigation.navigate('ShowDetail', { channel });
        return;
      }
      if (rootNavRef.isReady()) {
        (rootNavRef as any).navigate('Voice');
      }
    },
    [navigation]
  );

  return useMemo(
    () => ({
      inbox,
      continueListening,
      recommendations,
      guideExpanded,
      setGuideExpanded,
      reload,
      openVoiceTab,
    }),
    [
      inbox,
      continueListening,
      recommendations,
      guideExpanded,
      reload,
      openVoiceTab,
    ]
  );
}
