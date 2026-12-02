import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { useTheme } from '@/hooks/use-theme';

export interface OutlinedTextFieldProps
  extends Omit<TextInputProps, 'placeholder' | 'placeholderTextColor'> {
  label: string;
  required?: boolean;
  leadingIcon?: AppIconName;
  /** Cor de fundo atrás do rótulo flutuante para recortar a borda superior. */
  surfaceBackgroundColor?: string;
  containerStyle?: StyleProp<ViewStyle>;
}

const SINGLE_LINE_HEIGHT = 56;
const MULTILINE_MIN_HEIGHT = 104;

export function OutlinedTextField({
  label,
  required = false,
  leadingIcon,
  surfaceBackgroundColor,
  containerStyle,
  value = '',
  onFocus,
  onBlur,
  multiline = false,
  editable = true,
  style,
  ...rest
}: OutlinedTextFieldProps) {
  const theme = useTheme();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [isFocused, setIsFocused] = useState(false);

  const hasValue = value.length > 0;
  const isFloating = isFocused || hasValue;

  const progress = useSharedValue(isFloating ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(isFloating ? 1 : 0, {
      duration: 160,
      easing: Easing.out(Easing.cubic),
    });
  }, [isFloating, progress]);

  const notchBackground = surfaceBackgroundColor ?? theme.background;
  const borderColor = isFocused ? theme.primary : `${theme.personName}75`;
  const borderWidth = isFocused ? 2 : 1;

  const restingTop = multiline ? 16 : 17;
  const restingLeft = leadingIcon ? 44 : 14;

  const animatedLabelContainerStyle = useAnimatedStyle(() => {
    const top = interpolate(progress.value, [0, 1], [restingTop, -9]);
    const left = interpolate(progress.value, [0, 1], [restingLeft, 10]);

    return {
      top,
      left,
    };
  }, [restingLeft, restingTop]);

  const animatedLabelTextStyle = useAnimatedStyle(() => {
    const fontSize = interpolate(progress.value, [0, 1], [16, 12]);
    const lineHeight = interpolate(progress.value, [0, 1], [20, 16]);
    const color = interpolateColor(
      progress.value,
      [0, 1],
      [`${theme.personName}B8`, theme.primary]
    );

    return {
      fontSize,
      lineHeight,
      color,
    };
  }, [theme.personName, theme.primary]);

  return (
    <Pressable
      onPress={() => {
        if (editable) {
          inputRef.current?.focus();
        }
      }}
      style={[styles.wrapper, containerStyle]}
    >
      <View
        style={[
          styles.box,
          multiline ? styles.boxMultiline : styles.boxSingleLine,
          {
            borderColor,
            borderWidth,
            backgroundColor: notchBackground,
            paddingHorizontal: isFocused ? 13 : 14,
          },
          !editable && styles.boxDisabled,
        ]}
      >
        {leadingIcon && (
          <View style={[styles.iconSlot, multiline && styles.iconSlotMultiline]}>
            <AppIcon
              name={leadingIcon}
              size={20}
              color={isFocused ? theme.primary : theme.personName}
            />
          </View>
        )}

        <TextInput
          ref={inputRef}
          value={value}
          editable={editable}
          multiline={multiline}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          selectionColor={theme.primary}
          cursorColor={theme.primary}
          textAlignVertical={multiline ? 'top' : 'center'}
          style={[
            styles.input,
            multiline ? styles.inputMultiline : styles.inputSingleLine,
            { color: theme.text },
            style,
          ]}
          {...rest}
        />

        <Animated.View
          pointerEvents="none"
          style={[
            styles.labelContainer,
            { backgroundColor: notchBackground },
            animatedLabelContainerStyle,
          ]}
        >
          <Animated.Text
            numberOfLines={1}
            style={[
              styles.labelText,
              isFocused && styles.labelTextFocused,
              animatedLabelTextStyle,
            ]}
          >
            {label}
            {required && <Text style={styles.requiredAsterisk}> *</Text>}
          </Animated.Text>
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    paddingTop: 6,
  },
  box: {
    position: 'relative',
    flexDirection: 'row',
    borderRadius: 8,
    overflow: 'visible',
  },
  boxSingleLine: {
    minHeight: SINGLE_LINE_HEIGHT,
    alignItems: 'center',
  },
  boxMultiline: {
    minHeight: MULTILINE_MIN_HEIGHT,
    alignItems: 'flex-start',
    paddingTop: 14,
    paddingBottom: 12,
  },
  boxDisabled: {
    opacity: 0.6,
  },
  iconSlot: {
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSlotMultiline: {
    marginTop: 2,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  inputSingleLine: {
    height: SINGLE_LINE_HEIGHT - 4,
  },
  inputMultiline: {
    minHeight: MULTILINE_MIN_HEIGHT - 28,
  },
  labelContainer: {
    position: 'absolute',
    paddingHorizontal: 4,
  },
  labelText: {
    fontWeight: '500',
  },
  labelTextFocused: {
    fontWeight: '600',
  },
  requiredAsterisk: {
    color: '#d94343',
  },
});
