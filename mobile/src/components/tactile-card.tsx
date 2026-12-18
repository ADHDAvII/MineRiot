import React from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/hooks/use-theme';

interface TactileCardProps {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  highlighted?: boolean;
}

const PRESS_EASING = Easing.out(Easing.cubic);

export function TactileCard({ children, onPress, style, highlighted = false }: TactileCardProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (reducedMotion || !onPress) return;
    scale.value = withTiming(0.975, { duration: 110, easing: PRESS_EASING });
  };

  const handlePressOut = () => {
    if (reducedMotion || !onPress) return;
    scale.value = withTiming(1, { duration: 140, easing: PRESS_EASING });
  };

  const cardSurface: ViewStyle = {
    backgroundColor: theme.backgroundElement,
    borderWidth: 1,
    borderColor: highlighted ? theme.accent : theme.border,
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 16,
    gap: 8,
  };

  if (!onPress) {
    return (
      <Animated.View style={[cardSurface, style]}>
        {children}
      </Animated.View>
    );
  }

  return (
    <Pressable onPress={onPress} onPressIn={handlePressIn} onPressOut={handlePressOut}>
      <Animated.View style={[cardSurface, animatedStyle, style]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}
