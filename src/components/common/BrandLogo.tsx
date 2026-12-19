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
    {/* Left Illustrative PCB Bus converging to Center M */}
    <path className="brand-pcb-trace" d="M 0 22 H 150 L 185 48 H 345 L 372 64 H 460" />
    <path className="brand-pcb-pulse" d="M 0 22 H 150 L 185 48 H 345 L 372 64 H 460" />
    <path className="brand-pcb-trace" d="M 0 48 H 105 L 145 72 H 310 L 348 80 H 462" />
    <path className="brand-pcb-pulse is-fast is-delay-1" d="M 0 48 H 105 L 145 72 H 310 L 348 80 H 462" />
    <path className="brand-pcb-trace is-copper" d="M 0 74 H 85 L 122 92 H 280 L 318 88 H 458" />
    <path className="brand-pcb-pulse is-copper" d="M 0 74 H 85 L 122 92 H 280 L 318 88 H 458" />
    <path className="brand-pcb-trace" d="M 0 94 H 135 L 165 112 H 335 L 368 98 H 462" />
    <path className="brand-pcb-pulse is-delay-2" d="M 0 94 H 135 L 165 112 H 335 L 368 98 H 462" />
    <path className="brand-pcb-trace is-copper" d="M 0 118 H 95 L 138 136 H 295 L 336 116 H 460" />
    <path className="brand-pcb-pulse is-copper is-fast is-delay-1" d="M 0 118 H 95 L 138 136 H 295 L 336 116 H 460" />
    <path className="brand-pcb-trace" d="M 0 144 H 165 L 205 124 H 370 L 405 132 H 465" />
    <path className="brand-pcb-pulse is-fast" d="M 0 144 H 165 L 205 124 H 370 L 405 132 H 465" />
    <path className="brand-pcb-trace is-copper" d="M 25 166 H 195 L 235 144 H 395 L 430 142 H 468" />
    <path className="brand-pcb-pulse is-copper is-delay-2" d="M 25 166 H 195 L 235 144 H 395 L 430 142 H 468" />
    <circle className="brand-pcb-node" cx="150" cy="22" r="3" />
    <circle className="brand-pcb-node" cx="310" cy="72" r="3" />
    <circle className="brand-pcb-node is-copper" cx="122" cy="92" r="3.2" />
    <circle className="brand-pcb-node" cx="335" cy="112" r="3.2" />
    <circle className="brand-pcb-node" cx="460" cy="64" r="3.4" />
    <circle className="brand-pcb-node is-copper" cx="458" cy="88" r="3.4" />
    <circle className="brand-pcb-node" cx="465" cy="132" r="3.4" />

    {/* Right Mirrored Illustrative PCB Bus converging to Center M */}
    <path className="brand-pcb-trace" d="M 1000 22 H 850 L 815 48 H 655 L 628 64 H 540" />
    <path className="brand-pcb-pulse" d="M 1000 22 H 850 L 815 48 H 655 L 628 64 H 540" />
    <path className="brand-pcb-trace" d="M 1000 48 H 895 L 855 72 H 690 L 652 80 H 538" />
    <path className="brand-pcb-pulse is-fast is-delay-1" d="M 1000 48 H 895 L 855 72 H 690 L 652 80 H 538" />
    <path className="brand-pcb-trace is-copper" d="M 1000 74 H 915 L 878 92 H 720 L 682 88 H 542" />
    <path className="brand-pcb-pulse is-copper" d="M 1000 74 H 915 L 878 92 H 720 L 682 88 H 542" />
    <path className="brand-pcb-trace" d="M 1000 94 H 865 L 835 112 H 665 L 632 98 H 538" />
    <path className="brand-pcb-pulse is-delay-2" d="M 1000 94 H 865 L 835 112 H 665 L 632 98 H 538" />
    <path className="brand-pcb-trace is-copper" d="M 1000 118 H 905 L 862 136 H 705 L 664 116 H 540" />
    <path className="brand-pcb-pulse is-copper is-fast is-delay-1" d="M 1000 118 H 905 L 862 136 H 705 L 664 116 H 540" />
    <path className="brand-pcb-trace" d="M 1000 144 H 835 L 795 124 H 630 L 595 132 H 535" />
    <path className="brand-pcb-pulse is-fast" d="M 1000 144 H 835 L 795 124 H 630 L 595 132 H 535" />
    <path className="brand-pcb-trace is-copper" d="M 975 166 H 805 L 765 144 H 605 L 570 142 H 532" />
    <path className="brand-pcb-pulse is-copper is-delay-2" d="M 975 166 H 805 L 765 144 H 605 L 570 142 H 532" />
    <circle className="brand-pcb-node" cx="850" cy="22" r="3" />
    <circle className="brand-pcb-node" cx="690" cy="72" r="3" />
    <circle className="brand-pcb-node is-copper" cx="878" cy="92" r="3.2" />
    <circle className="brand-pcb-node" cx="665" cy="112" r="3.2" />
    <circle className="brand-pcb-node" cx="540" cy="64" r="3.4" />
    <circle className="brand-pcb-node is-copper" cx="542" cy="88" r="3.4" />
    <circle className="brand-pcb-node" cx="535" cy="132" r="3.4" />
  </svg>
);

/**
 * Multi-theme crisp vector PCB MINERIOT emblem banner (Centered Titanium M + Cyan/Copper PCB).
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
      </div>
    </div>
  );
};

/**
 * Widescreen vector PCB cover artwork with centered animated M emblem across all themes.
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
