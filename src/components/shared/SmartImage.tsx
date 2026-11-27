import React, { useEffect, useState } from 'react';
import { Package } from 'lucide-react';

interface SmartImageProps {
  primaryUrl?: string | null;
  backupUrl?: string | null;
  alt: string;
  className?: string;
  fallbackClassName?: string;
}

export const SmartImage: React.FC<SmartImageProps> = ({
  primaryUrl,
  backupUrl,
  alt,
  className = 'w-full h-full object-cover',
  fallbackClassName = 'w-full h-full flex items-center justify-center bg-[#f5f5f5] text-[#9e9e9e]',
}) => {
  const [src, setSrc] = useState<string | null>(primaryUrl || backupUrl || null);
  const [triedBackup, setTriedBackup] = useState(false);

  useEffect(() => {
    setSrc(primaryUrl || backupUrl || null);
    setTriedBackup(false);
  }, [primaryUrl, backupUrl]);

  if (!src) {
    return (
      <div className={fallbackClassName} aria-label={alt}>
        <Package className="w-8 h-8 opacity-40" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (!triedBackup && backupUrl && src !== backupUrl) {
          setTriedBackup(true);
          setSrc(backupUrl);
        } else {
          setSrc(null);
        }
      }}
    />
  );
};
