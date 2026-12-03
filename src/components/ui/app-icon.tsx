import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const ICON_MAP = {
  'arrow.counterclockwise': 'refresh',
  'arrow.left.arrow.right': 'swap_horiz',
  'arrow.triangle.2.circlepath.camera.fill': 'cameraswitch',
  'arrow.up.left.and.arrow.down.right': 'open_in_full',
  aspectratio: 'aspect_ratio',
  'bed.double': 'bed',
  'bolt.badge.a.fill': 'flash_auto',
  'bolt.fill': 'flash_on',
  'bolt.slash.fill': 'flash_off',
  calendar: 'calendar_today',
  camera: 'photo_camera',
  'camera.aperture': 'camera',
  'camera.fill': 'photo_camera',
  checkmark: 'check',
  'checkmark.circle': 'check_circle',
  'checkmark.shield.fill': 'verified_user',
  'checkmark.square.fill': 'check_box',
  'chevron.down': 'expand_more',
  'chevron.left': 'chevron_left',
  'chevron.left.chevron.right': 'compare_arrows',
  'chevron.right': 'chevron_right',
  'cross.case': 'medical_services',
  'doc.text': 'description',
  ellipsis: 'more_vert',
  'exclamationmark.shield': 'gpp_maybe',
  eye: 'visibility',
  'eye.slash': 'visibility_off',
  folder: 'folder',
  'folder.badge.plus': 'create_new_folder',
  'folder.badge.questionmark': 'folder_off',
  grid: 'grid_on',
  'info.circle': 'info',
  internaldrive: 'hard_drive',
  magnifyingglass: 'search',
  'mappin.and.ellipse': 'add_location_alt',
  minus: 'remove',
  pencil: 'edit',
  person: 'person',
  'person.badge.plus': 'person_add',
  'person.crop.circle.badge.questionmark': 'person_search',
  'photo.stack': 'photo_library',
  plus: 'add',
  'rectangle.split.2x1': 'compare',
  ruler: 'straighten',
  square: 'check_box_outline_blank',
  star: 'star_outline',
  'star.fill': 'star',
  'text.alignleft': 'notes',
  trash: 'delete',
  viewfinder: 'center_focus_strong',
  xmark: 'close',
  'xmark.circle.fill': 'cancel',
} as const;

export type AppIconName = keyof typeof ICON_MAP;

export interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: ColorValue;
  weight?: SymbolViewProps['weight'];
  style?: StyleProp<ViewStyle>;
}

const STAR_PATH =
  'M12 2.4l2.92 5.92 6.53.95-4.73 4.61 1.12 6.51L12 17.31 6.16 20.39l1.12-6.51-4.73-4.61 6.53-.95L12 2.4z';

export function AppIcon({ name, size = 20, color, weight, style }: AppIconProps) {
  if (name === 'star' || name === 'star.fill') {
    const strokeColor = typeof color === 'string' ? color : '#036259';
    const isFilled = name === 'star.fill';
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>
        <Path
          d={STAR_PATH}
          fill={isFilled ? strokeColor : 'none'}
          stroke={strokeColor}
          strokeWidth={1.9}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </Svg>
    );
  }

  const materialName = ICON_MAP[name];

  return (
    <SymbolView
      name={{
        ios: name,
        android: materialName,
        web: materialName,
      }}
      size={size}
      tintColor={color}
      weight={weight}
      style={style}
    />
  );
}
