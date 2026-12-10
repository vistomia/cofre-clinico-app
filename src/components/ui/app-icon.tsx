import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const ICON_MAP = {
  'arrow.counterclockwise': 'refresh',
  'arrow.down.doc': 'file_download',
  'arrow.left.arrow.right': 'swap_horiz',
  'arrow.up.arrow.down': 'sort',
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
  clock: 'schedule',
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
  icloud: 'cloud',
  'info.circle': 'info',
  internaldrive: 'hard_drive',
  'lock.fill': 'lock',
  magnifyingglass: 'search',
  'mappin.and.ellipse': 'add_location_alt',
  minus: 'remove',
  pencil: 'edit',
  person: 'person',
  'person.badge.plus': 'person_add',
  'person.crop.circle.badge.questionmark': 'person_search',
  phone: 'phone',
  'photo.stack': 'photo_library',
  plus: 'add',
  'questionmark.circle': 'help_outline',
  'rectangle.split.2x1': 'compare',
  ruler: 'straighten',
  'server.rack': 'dns',
  square: 'check_box_outline_blank',
  'square.and.arrow.up': 'share',
  star: 'star_outline',
  'star.fill': 'star',
  'text.alignleft': 'notes',
  touchid: 'fingerprint',
  trash: 'delete',
  viewfinder: 'center_focus_strong',
  whatsapp: 'chat',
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

const WHATSAPP_PATH =
  'M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2zm5.82 14.01c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-2.99 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.78-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.75 1.24 1.61 2 1.11.99 2.04 1.29 2.33 1.44.29.14.46.12.63-.07.17-.19.73-.85.92-1.14.19-.29.39-.24.65-.14.27.1 1.69.8 1.98.94.29.15.48.22.55.34.07.12.07.7-.17 1.38z';

export function AppIcon({ name, size = 20, color, weight, style }: AppIconProps) {
  if (name === 'whatsapp') {
    const fillColor = typeof color === 'string' ? color : '#25D366';
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>
        <Path d={WHATSAPP_PATH} fill={fillColor} />
      </Svg>
    );
  }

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
