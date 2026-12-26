import React from 'react';
import {
  View,
  Modal,
  TouchableWithoutFeedback,
  Animated,
  Keyboard,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme';
import { useResponsiveLayout } from '@/hooks';
import type { AnimeCommentInfo, CommentScope, Episode } from '@/types';
import { useBottomSheetDragDismiss } from '../useBottomSheetDragDismiss';
import { CommentsPanel } from './CommentsPanel';
import { commentsStyles as styles } from './comments.styles';

export interface CommentsModalProps {
  isVisible: boolean;
  onClose: () => void;
  animeId: string;
  animeTitle: string;
  animeCommentInfo?: AnimeCommentInfo | null;
  initialScope?: CommentScope;
  episode?: Episode | null;
  episodes?: Episode[];
  onSelectEpisode?: (episode: Episode) => void;
}

export const CommentsModal: React.FC<CommentsModalProps> = ({
  isVisible,
  onClose,
  animeId,
  animeTitle,
  animeCommentInfo,
  initialScope = 'anime',
  episode,
  episodes = [],
  onSelectEpisode,
}) => {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { isTablet } = useResponsiveLayout();
  const { height: windowHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = React.useState(0);

  const { translateY, dragStripHandlers, headerPanHandlers } =
    useBottomSheetDragDismiss({
      isVisible,
      onClose,
    });

  React.useEffect(() => {
    if (!isVisible) {
      setKeyboardHeight(0);
      return;
    }
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height || 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [isVisible]);

  const sheetHeight = Math.max(
    280,
    Math.min(
      Math.round(windowHeight * 0.9),
      windowHeight - Math.max(insets.top + 12, 24) - keyboardHeight
    )
  );

  return (
    <Modal
      visible={isVisible}
      transparent={true}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent={true}
      navigationBarTranslucent={true}
    >
      <View style={styles.modalOverlay}>
        <TouchableWithoutFeedback onPress={onClose}>
          <View style={styles.modalBackdrop} />
        </TouchableWithoutFeedback>

        <Animated.View
          style={[
            styles.modalSheet,
            {
              height: sheetHeight,
              backgroundColor: theme.colors.background,
              borderColor: theme.colors.border,
              marginBottom: keyboardHeight,
              transform: [{ translateY }],
            },
            isTablet && {
              borderLeftWidth: 1,
              borderRightWidth: 1,
            },
          ]}
        >
          <CommentsPanel
            isActive={isVisible}
            onClose={onClose}
            animeId={animeId}
            animeTitle={animeTitle}
            animeCommentInfo={animeCommentInfo}
            initialScope={initialScope}
            episode={episode}
            episodes={episodes}
            onSelectEpisode={onSelectEpisode}
            dragStripHandlers={dragStripHandlers}
            headerPanHandlers={headerPanHandlers}
            bottomPadding={keyboardHeight > 0 ? 8 : Math.max(12, insets.bottom)}
            horizontalPadding={Math.max(insets.left, insets.right)}
          />
        </Animated.View>
      </View>
    </Modal>
  );
};
