import React from 'react';
import { Cpu } from 'lucide-react';
import { createChipReadings } from '../../services/telemetrySimulator';
import type { HashboardTelemetry, SimulationScenario } from '../../types/mineriot';

interface ChipMatrixProps {
  board: HashboardTelemetry;
  scenario: SimulationScenario;
  minerIndex: number;
  tick: number;
}

function chipClass(temperatureC: number): string {
  if (temperatureC > 85) return 'chip-cell chip-fault';
  if (temperatureC >= 75) return 'chip-cell chip-hot';
  if (temperatureC >= 65) return 'chip-cell chip-warm';
  return 'chip-cell chip-cool';
}

export const ChipMatrix: React.FC<ChipMatrixProps> = ({ board, scenario, minerIndex, tick }) => {
  const chips = createChipReadings(board, scenario, minerIndex, tick);
  return (
    <section className="noc-board">
      <div className="noc-board-heading">
        <span><Cpu size={13} /> HASHBOARD {board.boardId}</span>
        <span className="noc-board-rate">{board.hashrateKSol.toFixed(1)} kSol/s</span>
      </div>
      <div className="noc-board-metrics">
        <span>INLET <b>{board.inletTempC.toFixed(1)}°C</b></span>
        <span>OUTLET <b>{board.outletTempC.toFixed(1)}°C</b></span>
        <span>VCORE <b>{board.voltageV.toFixed(2)} V</b></span>
        <span>HW ERR <b>{board.hwErrors}</b></span>
      </div>
      <div
        className="noc-chip-grid"
        role="group"
        aria-label={`72 simulated chip temperatures for hashboard ${board.boardId}`}
      >
        {chips.map(chip => (
          <span
            key={chip.id}
            className={chipClass(chip.temperatureC)}
            title={`${chip.id} · ${chip.temperatureC.toFixed(1)}°C · ${chip.hashrateSol.toFixed(2)} Sol/s`}
            aria-label={`${chip.id}, ${chip.temperatureC.toFixed(1)} degrees Celsius, ${chip.hashrateSol.toFixed(2)} solutions per second`}
          />
        ))}
      </div>
      <div className="noc-chip-legend" aria-label="Chip temperature legend">
        <span><i className="chip-cool" /> &lt;65°</span>
        <span><i className="chip-warm" /> 65–74°</span>
        <span><i className="chip-hot" /> 75–85°</span>
        <span><i className="chip-fault" /> &gt;85°</span>
      </div>
    </section>
  );
};
