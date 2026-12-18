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

const BRAND_ASSET_VERSION = '2.3.0';

export const BrandWorkflowOverlay: React.FC = () => (
  <svg className="m-workflow-svg" viewBox="0 0 100 100" aria-hidden="true">
    <path className="m-workflow-path" d="M 10 84 L 10 14 L 50 54 L 90 14 L 90 84" />
    <path className="m-workflow-path is-inner" d="M 17 76 L 17 26 L 44 50 L 56 50 L 83 26 L 83 76" />
    <circle className="m-workflow-core" cx="50" cy="51" r="3.4" />
  </svg>
);

export const BrandMark: React.FC<{ className?: string; style?: React.CSSProperties }> = ({ className = '', style }) => (
  <img
    src={`/mineriot-logo-transparent.png?v=${BRAND_ASSET_VERSION}`}
    alt=""
    aria-hidden="true"
    className={`brand-mark-animated ${className}`.trim()}
    style={style}
  />
);

/**
 * Multi-theme crisp vector PCB backdrop shared by BrandBanner and BrandCover.
 */
const BrandVectorBackdrop: React.FC = () => (
  <svg
    className="brand-vector-pcb"
    viewBox="0 0 1000 180"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <path className="brand-pcb-trace" d="M 0 38 H 120 L 155 68 H 285" />
    <path className="brand-pcb-pulse" d="M 0 38 H 120 L 155 68 H 285" />
    <path className="brand-pcb-trace is-copper" d="M 0 92 H 95 L 130 118 H 265" />
    <path className="brand-pcb-pulse is-copper" d="M 0 92 H 95 L 130 118 H 265" />
    <path className="brand-pcb-trace" d="M 20 145 H 145 L 185 110 H 300" />
    <circle className="brand-pcb-node" cx="120" cy="38" r="3.2" />
    <circle className="brand-pcb-node is-copper" cx="95" cy="92" r="3.2" />
    <circle className="brand-pcb-node" cx="145" cy="145" r="3" />
    <path className="brand-pcb-trace" d="M 1000 42 H 875 L 835 72 H 715" />
    <path className="brand-pcb-pulse" d="M 1000 42 H 875 L 835 72 H 715" />
    <path className="brand-pcb-trace is-copper" d="M 1000 96 H 895 L 855 122 H 735" />
    <path className="brand-pcb-pulse is-copper" d="M 1000 96 H 895 L 855 122 H 735" />
    <path className="brand-pcb-trace" d="M 980 146 H 850 L 810 112 H 705" />
    <circle className="brand-pcb-node" cx="875" cy="42" r="3.2" />
    <circle className="brand-pcb-node is-copper" cx="895" cy="96" r="3.2" />
    <circle className="brand-pcb-node" cx="850" cy="146" r="3" />
  </svg>
);

/**
 * Multi-theme crisp vector PCB MINERIOT wordmark banner (Titanium M + Cyan/Copper PCB).
 */
export const BrandBanner: React.FC<BrandBannerProps> = ({ className = '', shine = true }) => {
  return (
    <div
      className={`brand-banner-frame brand-vector-stage ${shine ? 'brand-shine-surface' : ''} ${className}`.trim()}
      role="img"
      aria-label="MINERIOT"
    >
      <BrandVectorBackdrop />
      <div className="brand-vector-core">
        <div className="brand-vector-emblem" aria-hidden="true">
          <BrandMark />
          <BrandWorkflowOverlay />
        </div>
        <div className="brand-vector-copy">
          <strong className="brand-vector-title mineriot-metal-name">MINERIOT</strong>
        </div>
      </div>
    </div>
  );
};

/**
 * Widescreen vector PCB cover artwork for hero headers & backdrops across all themes.
 */
export const BrandCover: React.FC<BrandCoverProps> = ({ className = '', shine = true }) => {
  return (
    <div
      className={`brand-cover-frame brand-vector-stage is-cover ${shine ? 'brand-shine-surface' : ''} ${className}`.trim()}
      role="img"
      aria-label="MINERIOT"
    >
      <BrandVectorBackdrop />
      <div className="brand-vector-core is-cover">
        <div className="brand-vector-emblem is-cover" aria-hidden="true">
          <BrandMark />
          <BrandWorkflowOverlay />
        </div>
        <div className="brand-vector-copy">
          <strong className="brand-vector-title mineriot-metal-name">MINERIOT</strong>
        </div>
      </div>
    </div>
  );
};

/** Shared MINERIOT titanium ASIC M brand mark for in-app surfaces. */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 28, className = '', shine = true }) => {
  const radius = Math.max(6, Math.round(size * 0.22));
  return (
    <span
      className={`brand-logo-frame brand-logo-animated ${shine ? 'brand-shine-surface' : ''} ${className}`.trim()}
      style={{ width: size, height: size, borderRadius: radius }}
    >
      <BrandMark
        className="brand-logo-img"
        style={{
          width: size,
          height: size,
        }}
      />
      <BrandWorkflowOverlay />
    </span>
  );
};
