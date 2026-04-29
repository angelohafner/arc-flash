import { FormEvent, useEffect, useState } from "react";

import { MaximumClearingTimeMaster } from "./maximumClearingTime";
import {
  CalculationInput,
  CalculationResult,
  FormValues,
  VoltageBandSummary,
} from "./types";

const WORKBOOK_URL = "/Maximum_clearing_time_cycles.xlsx";

export default function App() {
  const [master, setMaster] = useState<MaximumClearingTimeMaster | null>(null);
  const [voltageRanges, setVoltageRanges] = useState<string[]>([]);
  const [formValues, setFormValues] = useState<FormValues>({
    selectedVoltageRange: "",
    faultCurrentKa: "",
    timeCycles: "",
    realWorkDistanceMm: "",
  });
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string>("");

  useEffect(() => {
    let cancelled = false;

    async function loadWorkbook() {
      try {
        const loadedMaster = await MaximumClearingTimeMaster.loadFromWorkbook(WORKBOOK_URL);
        if (cancelled) {
          return;
        }

        const availableRanges = loadedMaster.getVoltageRangeKeys();
        const firstRange = availableRanges[0];
        const initialValues = buildInitialFormValues(
          loadedMaster.getVoltageBandSummary(firstRange),
        );

        setMaster(loadedMaster);
        setVoltageRanges(availableRanges);
        setFormValues(initialValues);
        setErrorMessage("");
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error ? error.message : "Unable to load the calculator workbook.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadWorkbook();

    return () => {
      cancelled = true;
    };
  }, []);

  const bandSummary =
    master && formValues.selectedVoltageRange
      ? master.getVoltageBandSummary(formValues.selectedVoltageRange)
      : null;

  function handleVoltageRangeChange(nextVoltageRange: string) {
    if (!master) {
      return;
    }

    const nextSummary = master.getVoltageBandSummary(nextVoltageRange);
    setFormValues((currentValues) => ({
      selectedVoltageRange: nextVoltageRange,
      faultCurrentKa: clampNumberString(
        currentValues.faultCurrentKa,
        nextSummary.minimumFaultCurrentKa,
        nextSummary.maximumFaultCurrentKa,
      ),
      timeCycles: currentValues.timeCycles || "30",
      realWorkDistanceMm: ensureMinimumString(
        currentValues.realWorkDistanceMm,
        nextSummary.minimumRealWorkDistanceMm,
      ),
    }));
    setResult(null);
    setErrorMessage("");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!master || !bandSummary) {
      return;
    }

    try {
      const input = parseFormValues(formValues);
      const nextResult = master.calculate(input);
      setResult(nextResult);
      setErrorMessage("");
    } catch (error) {
      setResult(null);
      setErrorMessage(error instanceof Error ? error.message : "Unexpected calculation error.");
    }
  }

  return (
    <main className="page-shell">
      <section className="hero-panel">
        <div className="hero-copy">
          <p className="kicker">Arc Flash</p>
          <h1>Incident Energy Calculator</h1>
          <p className="hero-text">
            React + Vite version of the calculator, reading the same workbook and reproducing the
            same interpolation flow used in Python.
          </p>
        </div>
        <div className="hero-badge">
          <span>Frontend</span>
          <strong>React / Vite / TypeScript</strong>
        </div>
      </section>

      <section className="workspace-card">
        <div className="card-header">
          <div>
            <p className="section-tag">Inputs</p>
            <h2>Configure the calculation</h2>
          </div>
          {bandSummary ? (
            <div className="card-note">
              <span>Arc length: {bandSummary.arcLengthMm} mm</span>
              <span>Default distance: {bandSummary.defaultWorkDistanceMm} mm</span>
            </div>
          ) : null}
        </div>

        {loading ? <p className="status-message">Loading workbook...</p> : null}

        {!loading && master && bandSummary ? (
          <form className="calculator-form" onSubmit={handleSubmit}>
            <div className="field-grid">
              <label className="field">
                <span>Voltage range (kV)</span>
                <select
                  value={formValues.selectedVoltageRange}
                  onChange={(event) => handleVoltageRangeChange(event.target.value)}
                >
                  {voltageRanges.map((voltageRange) => (
                    <option key={voltageRange} value={voltageRange}>
                      {voltageRange}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Fault current (kA)</span>
                <input
                  type="number"
                  min={bandSummary.minimumFaultCurrentKa}
                  max={bandSummary.maximumFaultCurrentKa}
                  step="0.1"
                  value={formValues.faultCurrentKa}
                  onChange={(event) =>
                    setFormValues((currentValues) => ({
                      ...currentValues,
                      faultCurrentKa: event.target.value,
                    }))
                  }
                />
                <small>
                  Valid range: {bandSummary.minimumFaultCurrentKa} to{" "}
                  {bandSummary.maximumFaultCurrentKa} kA
                </small>
              </label>

              <label className="field">
                <span>Clearing time (cycles)</span>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={formValues.timeCycles}
                  onChange={(event) =>
                    setFormValues((currentValues) => ({
                      ...currentValues,
                      timeCycles: event.target.value,
                    }))
                  }
                />
              </label>

              <label className="field">
                <span>Working distance (mm)</span>
                <input
                  type="number"
                  min={bandSummary.minimumRealWorkDistanceMm}
                  step="1"
                  value={formValues.realWorkDistanceMm}
                  onChange={(event) =>
                    setFormValues((currentValues) => ({
                      ...currentValues,
                      realWorkDistanceMm: event.target.value,
                    }))
                  }
                />
                <small>
                  Must be greater than 2 x arc length. Minimum for this band:{" "}
                  {bandSummary.minimumRealWorkDistanceMm} mm
                </small>
              </label>
            </div>

            <div className="action-row">
              <button type="submit">Calculate incident energy</button>
              <p className="action-hint">
                The frontend validates the same current and distance limits before calculating.
              </p>
            </div>
          </form>
        ) : null}

        {!loading && errorMessage ? <p className="status-message error">{errorMessage}</p> : null}
      </section>

      {result ? <ResultsPanel result={result} /> : null}
    </main>
  );
}

function ResultsPanel({ result }: { result: CalculationResult }) {
  return (
    <section className="workspace-card results-card">
      <div className="card-header">
        <div>
          <p className="section-tag">Results</p>
          <h2>{result.selectedVoltageRange} kV band</h2>
        </div>
        <div className="card-note">
          <span>Arc length: {result.arcLengthMm} mm</span>
          <span>Default distance: {result.defaultWorkDistanceMm} mm</span>
        </div>
      </div>

      <div className="metrics-grid">
        <Metric
          label="Incident energy (default distance)"
          value={`${result.incidentEnergyDefault.toFixed(2)} cal/cm^2`}
        />
        <Metric
          label="Incident energy (real distance)"
          value={`${result.incidentEnergyReal.toFixed(2)} cal/cm^2`}
        />
        <Metric
          label="Incident energy (open box)"
          value={`${result.incidentEnergyOpenBox.toFixed(2)} cal/cm^2`}
        />
      </div>

      <div className="table-stack">
        <details open>
          <summary>Show base table</summary>
          <table>
            <thead>
              <tr>
                <th>Fault current (kA)</th>
                <th>4 cal/cm^2</th>
                <th>5 cal/cm^2</th>
                <th>8 cal/cm^2</th>
                <th>12 cal/cm^2</th>
              </tr>
            </thead>
            <tbody>
              {result.selectedRows.map((row) => (
                <tr key={row.faultCurrentKa}>
                  <td>{row.faultCurrentKa}</td>
                  <td>{row.cycles4}</td>
                  <td>{row.cycles5}</td>
                  <td>{row.cycles8}</td>
                  <td>{row.cycles12}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>

        <details>
          <summary>Show slope table</summary>
          <CoefficientTable label="Slope (m)" rows={result.slopeRows} />
        </details>

        <details>
          <summary>Show intercept table</summary>
          <CoefficientTable label="Intercept (b)" rows={result.interceptRows} />
        </details>
      </div>
    </section>
  );
}

function CoefficientTable({
  label,
  rows,
}: {
  label: string;
  rows: Array<{ faultCurrentKa: number; value: number }>;
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>Fault current (kA)</th>
          <th>{label}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${label}-${row.faultCurrentKa}`}>
            <td>{row.faultCurrentKa}</td>
            <td>{row.value.toFixed(6)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <article className="metric-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function buildInitialFormValues(bandSummary: VoltageBandSummary): FormValues {
  return {
    selectedVoltageRange: bandSummary.key,
    faultCurrentKa: String(bandSummary.minimumFaultCurrentKa),
    timeCycles: "30",
    realWorkDistanceMm: String(Math.max(1000, bandSummary.minimumRealWorkDistanceMm)),
  };
}

function parseFormValues(values: FormValues): CalculationInput {
  return {
    selectedVoltageRange: values.selectedVoltageRange,
    faultCurrentKa: readFiniteNumber(values.faultCurrentKa, "Fault current"),
    timeCycles: readFiniteNumber(values.timeCycles, "Clearing time"),
    realWorkDistanceMm: readFiniteNumber(values.realWorkDistanceMm, "Working distance"),
  };
}

function readFiniteNumber(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${label} must be a valid number.`);
  }

  return parsed;
}

function clampNumberString(value: string, minimum: number, maximum: number): string {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return String(minimum);
  }

  return String(Math.min(Math.max(parsed, minimum), maximum));
}

function ensureMinimumString(value: string, minimum: number): string {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return String(minimum);
  }

  return String(Math.max(parsed, minimum));
}
