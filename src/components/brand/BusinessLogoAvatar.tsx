import React, { useEffect, useState } from 'react';

export interface BusinessLogoAvatarProps {
  src?: string | null;
  businessName?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  testId?: string;
}

const SIZE_CLASSES: Record<NonNullable<BusinessLogoAvatarProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-10 h-10',
};

/**
 * Displays the restaurant's uploaded shop logo when available.
 * When no logo is uploaded (or the image cannot be loaded), renders a clean
 * WhatsApp-style neutral circular silhouette avatar rather than a personal
 * email/Google profile photo.
 */
export function BusinessLogoAvatar({
  src,
  businessName,
  size = 'md',
  className = '',
  testId,
}: BusinessLogoAvatarProps) {
  const normalizedSrc = typeof src === 'string' ? src.trim() : '';
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [normalizedSrc]);

  const showLogo = Boolean(normalizedSrc) && !imageError;
  const sizeClass = SIZE_CLASSES[size];
  const label = businessName?.trim() || 'Business logo';

  if (showLogo) {
    return (
      <span
        data-testid={testId}
        data-avatar-mode="logo"
        className={`${sizeClass} rounded-full overflow-hidden border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 inline-flex items-center justify-center shrink-0 ${className}`}
      >
        <img
          src={normalizedSrc}
          alt={label}
          onError={() => setImageError(true)}
          className="w-full h-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      data-testid={testId}
      data-avatar-mode="default"
      role="img"
      aria-label={`${label} default avatar`}
      className={`${sizeClass} rounded-full overflow-hidden bg-[#DFE5E7] dark:bg-[#2A3942] ring-1 ring-inset ring-black/5 dark:ring-white/10 inline-flex items-end justify-center shrink-0 select-none ${className}`}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="w-full h-full text-white dark:text-[#8696A0]"
      >
        <circle cx="32" cy="24" r="11.5" fill="currentColor" />
        <path
          d="M11.5 58.5C13.6 46.8 21.8 40 32 40C42.2 40 50.4 46.8 52.5 58.5C53 61.3 50.8 64 47.9 64H16.1C13.2 64 11 61.3 11.5 58.5Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}
