import { Platform } from 'react-native';
import { HybridYouTubePlayer as WebPlayer, YouTubePlayerProps } from './HybridYouTubePlayer.web';

let PlayerComponent: React.FC<YouTubePlayerProps>;

if (Platform.OS === 'web') {
  PlayerComponent = WebPlayer;
} else {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  PlayerComponent = require('./HybridYouTubePlayer.native').HybridYouTubePlayer;
}

export const HybridYouTubePlayer = PlayerComponent;
export type { YouTubePlayerProps };
