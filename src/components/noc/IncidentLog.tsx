import React, { useState } from 'react';
import { AlertTriangle, Bell, CheckCircle2 } from 'lucide-react';
import { useMineriot } from '../../context/MineriotContext';
import type { AlertIncident } from '../../types/mineriot';

interface IncidentLogProps {
  alertsMuted: boolean;
}

const severityRank: Record<AlertIncident['severity'], number> = {
  CRITICAL: 0,
  WARNING: 1,
  INFO: 2,
};

export const IncidentLog: React.FC<IncidentLogProps> = ({ alertsMuted }) => {
  const { incidents, acknowledgeIncident, resolveIncident } = useMineriot();
  const [actionError, setActionError] = useState('');
  const orderedIncidents = [...incidents].sort((a, b) =>
    Number(a.resolved) - Number(b.resolved) || severityRank[a.severity] - severityRank[b.severity],
  ).slice(0, 8);

  const runAction = async (action: 'acknowledge' | 'resolve', id: string) => {
    setActionError('');
    try {
      if (action === 'acknowledge') await acknowledgeIncident(id);
      else await resolveIncident(id);
    } catch {
      setActionError(`Could not ${action} this incident. Verify access and connection, then retry.`);
    }
  };

  return (
    <section className="noc-panel" aria-labelledby="incident-log-title">
      <div className="noc-panel-heading">
        <div>
          <div className="noc-kicker">RULE EVALUATION · SCENARIO-DRIVEN EVENTS</div>
          <h2 id="incident-log-title"><Bell size={15} /> Incident triage</h2>
        </div>
        <span className="noc-outline-tag">{incidents.filter(incident => !incident.resolved).length} OPEN</span>
      </div>
      {actionError && <p className="noc-inline-warning" role="alert">{actionError}</p>}
      <div className="noc-incident-list">
        {orderedIncidents.length === 0 ? (
          <p className="noc-empty-state"><CheckCircle2 size={16} /> No incident records. Scenario inputs are simulated.</p>
        ) : orderedIncidents.map(incident => (
          <article key={incident.id} className={`noc-incident severity-${incident.severity.toLowerCase()} ${incident.resolved ? 'is-resolved' : ''}`}>
            <div className="noc-incident-icon"><AlertTriangle size={15} /></div>
            <div className="noc-incident-body">
              <div className="noc-incident-title">
                <strong>{incident.title}</strong>
                <span>{incident.severity}</span>
              </div>
              <p>{incident.message}</p>
              <small>{incident.timestamp} · RULE {incident.ruleId} {incident.minerId ? `· ${incident.minerId}` : ''}</small>
            </div>
            {!incident.resolved && (
              <div className="noc-incident-actions">
                {!incident.acknowledged && (
                  <button type="button" className="noc-control noc-button" onClick={() => void runAction('acknowledge', incident.id)}>ACK</button>
                )}
                <button type="button" className="noc-control noc-button" onClick={() => void runAction('resolve', incident.id)}>RESOLVE</button>
              </div>
            )}
          </article>
        ))}
      </div>
      <p className={`noc-footnote ${alertsMuted ? '' : 'noc-green'}`}>
        {alertsMuted ? 'Audio siren muted. Visual status indicators remain active.' : 'Audio siren enabled for critical simulated incidents.'}
      </p>
    </section>
  );
};
