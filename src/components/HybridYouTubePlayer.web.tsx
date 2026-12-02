import React from 'react';
import { RealYouTubePlayer, YouTubePlayerProps } from './RealYouTubePlayer.web';

/**
 * Web implementation: delegates to RealYouTubePlayer (IFrame API)
 */
export const HybridYouTubePlayer: React.FC<YouTubePlayerProps> = (props) => {
  return <RealYouTubePlayer {...props} />;
};

export type { YouTubePlayerProps };
