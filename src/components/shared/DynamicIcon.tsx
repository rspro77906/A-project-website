import React from 'react';
import * as LucideIcons from 'lucide-react';
import { useStore } from '../../context/StoreContext.tsx';

interface DynamicIconProps {
  slotKey: string;
  defaultIcon: keyof typeof LucideIcons;
  className?: string;
}

export const DynamicIcon: React.FC<DynamicIconProps> = ({ slotKey, defaultIcon, className = 'w-5 h-5' }) => {
  const { iconOverrides } = useStore();
  const customUrl = iconOverrides[slotKey];

  if (customUrl) {
    return (
      <img
        src={customUrl}
        alt={slotKey}
        referrerPolicy="no-referrer"
        className={`${className} object-contain inline-block`}
      />
    );
  }

  const IconComp = LucideIcons[defaultIcon] as React.ComponentType<{ className?: string }>;
  if (!IconComp) return null;
  return <IconComp className={className} />;
};
