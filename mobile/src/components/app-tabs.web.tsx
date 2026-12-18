import { Image } from 'expo-image';
import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import { useEffect, useRef, type ComponentProps } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="index" href="/" asChild>
            <TabButton>Feed</TabButton>
          </TabTrigger>
          <TabTrigger name="hardware" href="/hardware" asChild>
            <TabButton>Hardware</TabButton>
          </TabTrigger>
          <TabTrigger name="plans" href="/plans" asChild>
            <TabButton>Plans</TabButton>
          </TabTrigger>
          <TabTrigger name="account" href="/account" asChild>
            <TabButton>Account</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & Pick<ComponentProps<typeof Pressable>, 'ref'>;

export function TabButton({ children, isFocused, ...props }: TabButtonProps) {
  const theme = useTheme();
  return (
    <Pressable {...props} style={({ pressed }) => [pressed && styles.pressed]}>
      <View
        style={[
          styles.tabButtonView,
          {
            backgroundColor: isFocused ? theme.accent : theme.backgroundSelected,
            borderColor: isFocused ? theme.accent : theme.border,
          },
        ]}
      >
        <Text
          style={{
            fontSize: 12.5,
            fontWeight: '700',
            color: isFocused ? '#020617' : theme.textSecondary,
          }}
        >
          {children}
        </Text>
      </View>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  const theme = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 2200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 2200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const animatedLogoStyle = {
    transform: [
      {
        scale: pulse.interpolate({
          inputRange: [0, 1],
          outputRange: [0.96, 1.06],
        }),
      },
      {
        rotate: pulse.interpolate({
          inputRange: [0, 1],
          outputRange: ['-4deg', '4deg'],
        }),
      },
    ],
  };

  return (
    <View {...props} style={styles.tabListContainer}>
      <View
        style={[
          styles.innerContainer,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: theme.border,
          },
        ]}
      >
        <View style={styles.brandRow}>
          <Animated.View
            style={[
              styles.brandLogoRing,
              {
                backgroundColor: 'transparent',
                borderColor: '#38bdf8',
                shadowColor: '#38bdf8',
                shadowOpacity: 0.45,
                shadowRadius: 8,
              },
              animatedLogoStyle,
            ]}
          >
            <Image
              source={require('@/assets/images/mineriot-logo-transparent.png')}
              style={styles.brandLogo}
              contentFit="contain"
            />
          </Animated.View>
          <Text
            style={[
              styles.brandText,
              {
                color: theme.text,
                textShadowColor: 'rgba(56, 189, 248, 0.35)',
                textShadowRadius: 8,
              },
            ]}
          >
            MINERIOT
          </Text>
        </View>

        <View style={styles.navGroup}>{props.children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabListContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    padding: Spacing.two,
    alignItems: 'center',
    zIndex: 30,
  },
  innerContainer: {
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandLogoRing: {
    padding: 2,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  brandLogo: {
    width: 28,
    height: 28,
    borderRadius: 7,
  },
  brandText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  navGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  pressed: {
    opacity: 0.78,
  },
  tabButtonView: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
});
