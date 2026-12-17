import { memo } from 'react';
import { iconMarkup, type IconName, type IconSize } from '../icons/icons';

export interface AppIconProps {
  name: IconName;
  size?: IconSize;
  variant?: 'outline' | 'filled';
  className?: string;
}

/** Cầu nối hiển thị bộ icon SVG "Nét Yêu" sẵn có của Check IN Love bên trong React Islands. */
export const AppIcon = memo(function AppIcon({
  name,
  size = 16,
  variant = 'outline',
  className = '',
}: AppIconProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center leading-none ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: iconMarkup(name, { size, variant }) }}
    />
  );
});
