import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
  shine?: boolean;
}

interface BrandBannerProps {
  className?: string;
  shine?: boolean;
}

interface BrandCoverProps {
  className?: string;
  shine?: boolean;
}

const BRAND_ASSET_VERSION = '2.2.0';

export const BrandMark: React.FC<{ className?: string; style?: React.CSSProperties }> = ({ className = '', style }) => (
  <img
    src={`/mineriot-logo-hd.jpg?v=${BRAND_ASSET_VERSION}`}
    alt=""
    aria-hidden="true"
    className={className}
    style={style}
  />
);

/**
 * High-definition AMOLED MINERIOT wordmark banner (Titanium M + Cyan/Copper PCB).
 */
export const BrandBanner: React.FC<BrandBannerProps> = ({ className = '', shine = true }) => {
  return (
    <div
      className={`brand-banner-frame ${shine ? 'brand-shine-surface' : ''} ${className}`.trim()}
    >
      <img
        src={`/mineriot-banner-hd.jpg?v=${BRAND_ASSET_VERSION}`}
        alt="MINERIOT — Blockchain · Data · Automation"
        className="brand-banner-img"
      />
    </div>
  );
};

/**
 * Widescreen high-definition AMOLED cover artwork for hero headers & backdrops.
 */
export const BrandCover: React.FC<BrandCoverProps> = ({ className = '', shine = true }) => {
  return (
    <div
      className={`brand-cover-frame ${shine ? 'brand-shine-surface' : ''} ${className}`.trim()}
    >
      <img
        src={`/mineriot-cover-hd.jpg?v=${BRAND_ASSET_VERSION}`}
        alt="MINERIOT — Blockchain · Data · Automation"
        className="brand-cover-img"
      />
    </div>
  );
};

/** Shared MINERIOT titanium ASIC M brand mark for in-app surfaces. */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 28, className = '', shine = false }) => {
  const radius = Math.max(6, Math.round(size * 0.22));
  return (
    <span
      className={`brand-logo-frame ${shine ? 'brand-shine-surface' : ''} ${className}`.trim()}
      style={{ width: size, height: size, borderRadius: radius }}
    >
      <BrandMark
        className="brand-logo-img"
        style={{
          width: size,
          height: size,
        }}
      />
    </span>
  );
};
