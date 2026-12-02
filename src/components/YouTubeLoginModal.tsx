import { Platform } from 'react-native';
import { YouTubeLoginModal as WebLoginModal, YouTubeLoginModalProps } from './YouTubeLoginModal.web';

let ModalComponent: React.FC<YouTubeLoginModalProps>;

if (Platform.OS === 'web') {
  ModalComponent = WebLoginModal;
} else {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ModalComponent = require('./YouTubeLoginModal.native').YouTubeLoginModal;
}

export const YouTubeLoginModal = ModalComponent;
export type { YouTubeLoginModalProps };
