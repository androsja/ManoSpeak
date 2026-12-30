import React from 'react';
import Svg, {Circle, Path, Rect} from 'react-native-svg';

type IconProps = {
  color: string;
  size?: number;
  active?: boolean;
};

export const SpeakTabIcon: React.FC<IconProps> = ({color, size = 22, active = false}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 6.5C4 5.12 5.12 4 6.5 4h11C18.88 4 20 5.12 20 6.5v7c0 1.38-1.12 2.5-2.5 2.5H10l-4.5 3.5V16H6.5C5.12 16 4 14.88 4 13.5v-7Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={active ? 'rgba(56, 189, 248, 0.14)' : 'none'}
    />
    <Path
      d="M8.5 9.5h7M8.5 12.2h4.5"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

export const ListenTabIcon: React.FC<IconProps> = ({color, size = 22, active = false}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6.5 10.5a5.5 5.5 0 0 1 11 0c0 2.5-1.5 3.8-2.3 4.8-.6.8-.9 1.6-1.1 2.5-.3 1.3-1.4 2.2-2.7 2.2-1.4 0-2.5-1-2.7-2.3"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={active ? 'rgba(56, 189, 248, 0.12)' : 'none'}
    />
    <Path
      d="M9.5 10.5a2.5 2.5 0 0 1 5 0c0 1.1-.6 1.8-1.3 2.5"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
    <Path
      d="M19.5 8.5c1.1 1.4 1.1 3.6 0 5"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

export const SignsTabIcon: React.FC<IconProps> = ({color, size = 22, active = false}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M7.5 12.5V6.2a1.2 1.2 0 0 1 2.4 0V11M9.9 11V4.7a1.2 1.2 0 0 1 2.4 0V11M12.3 11V5.5a1.2 1.2 0 0 1 2.4 0V11.5M14.7 11.5V7.7a1.2 1.2 0 0 1 2.4 0v5.8c0 3.6-2.4 6.5-5.8 6.5-2.6 0-4.6-1.5-5.6-4l-1.3-3.1a1.2 1.2 0 0 1 2.1-1.1l1 1.7"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={active ? 'rgba(56, 189, 248, 0.14)' : 'none'}
    />
  </Svg>
);

export const MicIcon: React.FC<{color: string; size?: number}> = ({color, size = 18}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="9" y="3" width="6" height="11" rx="3" stroke={color} strokeWidth={2} />
    <Path
      d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
  </Svg>
);

export const StopIcon: React.FC<{color: string; size?: number}> = ({color, size = 18}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={2} />
    <Rect x="9" y="9" width="6" height="6" rx="1.2" fill={color} />
  </Svg>
);

export const RepeatIcon: React.FC<{color: string; size?: number}> = ({color, size = 15}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const NotificationBellIcon: React.FC<{color: string; size?: number}> = ({color, size = 18}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6 9.5a6 6 0 1 1 12 0c0 3.5 1.3 5 2 5.8H4c.7-.8 2-2.3 2-5.8Z"
      stroke={color}
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M9.8 18.2a2.4 2.4 0 0 0 4.4 0"
      stroke={color}
      strokeWidth={1.85}
      strokeLinecap="round"
    />
  </Svg>
);

export const SettingsGearIcon: React.FC<{color: string; size?: number}> = ({color, size = 18}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="12" r="3" stroke={color} strokeWidth={1.85} />
    <Path
      d="M19.4 13.5a7.7 7.7 0 0 0 .1-3l1.7-1.3-1.8-3.1-2 .6a7.6 7.6 0 0 0-2.6-1.5L14.3 3h-3.6l-.5 2.2a7.6 7.6 0 0 0-2.6 1.5l-2-.6-1.8 3.1L5.5 10.5a7.7 7.7 0 0 0 .1 3L3.9 14.8l1.8 3.1 2-.6c.7.6 1.6 1.1 2.6 1.5l.5 2.2h3.6l.5-2.2c1-.4 1.9-.9 2.6-1.5l2 .6 1.8-3.1-1.9-1.3Z"
      stroke={color}
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);
