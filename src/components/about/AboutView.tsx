import React from 'react';
import { ExternalLink, FileArchive, GitBranch, Layers, Radio, Zap } from 'lucide-react';
import { useLiveTelemetry } from '../../context/LiveTelemetryContext';
import { BrandCover, BrandLogo } from '../common/BrandLogo';

export const AboutView: React.FC = () => {
  const { liveFeed, clearZipProject } = useLiveTelemetry();
  const zipProject = liveFeed?.zip_project;

  return (
    <div className="unified-stack">
      <section className="noc-panel">
        <div className="home-hero-grid">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <BrandLogo size={42} shine />
              <div>
                <div className="noc-kicker">ABOUT MINERIOT</div>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', color: '#22d3ee' }}>
                  BLOCKCHAIN • DATA • AUTOMATION
                </div>
              </div>
            </div>
            <h2 style={{ margin: '4px 0 8px', fontSize: 18 }}>Mining operations, in one AMOLED workspace.</h2>
            <p style={{ maxWidth: 760, margin: 0, color: 'var(--noc-muted)', fontSize: 12, lineHeight: 1.65 }}>
              MINERIOT brings fleet health, live device telemetry, market benchmarks, profitability, energy tracking,
              and operational records together so mining teams can understand what is happening and act from one place.
            </p>
          </div>
          <div className="home-hero-banner-slot">
            <BrandCover shine className="about-brand-banner" />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <article className="noc-panel about-watermark-card">
          <Radio size={16} className="txt-accent" />
          <h3 style={{ margin: '8px 0 4px', fontSize: 12 }}>Fleet visibility</h3>
          <p style={{ margin: 0, color: 'var(--noc-muted)', fontSize: 11 }}>Monitor device health and operating telemetry.</p>
        </article>
        <article className="noc-panel about-watermark-card">
          <Zap size={16} className="txt-accent" />
          <h3 style={{ margin: '8px 0 4px', fontSize: 12 }}>Operational economics</h3>
          <p style={{ margin: 0, color: 'var(--noc-muted)', fontSize: 11 }}>Review energy, rewards, and profitability in context.</p>
        </article>
        <article className="noc-panel about-watermark-card">
          <Layers size={16} className="txt-accent" />
          <h3 style={{ margin: '8px 0 4px', fontSize: 12 }}>One workspace</h3>
          <p style={{ margin: 0, color: 'var(--noc-muted)', fontSize: 11 }}>Move between fleet, network, finance, and audit views.</p>
        </article>
      </div>

      <section className="noc-panel">
        <div className="noc-panel-heading" style={{ marginBottom: 10 }}>
          <h2><FileArchive size={15} /> Project resources</h2>
        </div>

        <details className="unified-accordion">
          <summary>
            <span><FileArchive size={12} style={{ display: 'inline', marginRight: 6 }} /> Local ZIP inspector</span>
            <span style={{ color: 'var(--noc-muted)', fontSize: 9 }}>
              {zipProject ? `${zipProject.total_files} files` : 'No archive inspected'}
            </span>
          </summary>
          <div className="unified-accordion-body">
            {zipProject ? (
              <>
                <div><b>{zipProject.filename}</b></div>
                <div style={{ marginTop: 5 }}>Files: {zipProject.total_files} · Types: {zipProject.top_types}</div>
                {zipProject.detected_urls.length > 0 && (
                  <div style={{ marginTop: 5 }}>External link references detected: {zipProject.detected_urls.length}</div>
                )}
                <button
                  type="button"
                  className="unified-pill-btn"
                  style={{ marginTop: 10 }}
                  onClick={() => void clearZipProject()}
                >
                  Clear archive analysis
                </button>
              </>
            ) : (
              <p style={{ margin: 0 }}>No local archive has been inspected. ZIP analysis can be requested from Settings.</p>
            )}
          </div>
        </details>

        <details className="unified-accordion" style={{ marginTop: 8 }}>
          <summary>
            <span><GitBranch size={12} style={{ display: 'inline', marginRight: 6 }} /> Git repository</span>
            <span style={{ color: 'var(--noc-muted)', fontSize: 9 }}>Project source and history</span>
          </summary>
          <div className="unified-accordion-body">
            <p style={{ margin: '0 0 8px' }}>
              MINERIOT is a mining operations dashboard for device telemetry, fleet management, profitability,
              energy, and reporting.
            </p>
            <a
              className="unified-pill-btn"
              href="https://github.com/ADHDAvII-Organisation/MINERIOT"
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
            >
              Open MINERIOT repository <ExternalLink size={11} />
            </a>
          </div>
        </details>
      </section>
    </div>
  );
};
