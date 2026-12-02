import { Platform } from 'react-native';
import { RealYouTubePlayer as WebPlayer, YouTubePlayerProps } from './RealYouTubePlayer.web';

let PlayerComponent: React.FC<YouTubePlayerProps>;

if (Platform.OS === 'web') {
  PlayerComponent = WebPlayer;
} else {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  PlayerComponent = require('./RealYouTubePlayer.native').RealYouTubePlayer;
}

export const RealYouTubePlayer = PlayerComponent;
export type { YouTubePlayerProps };
