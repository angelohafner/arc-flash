import type { WorkSheet } from "xlsx";

import {
  CalculationInput,
  CalculationResult,
  CoefficientRow,
  FaultCurrentSubtable,
  SelectedRow,
  VoltageBandRow,
  VoltageBandSummary,
  VoltageRange,
} from "./types";

const BANDS: VoltageRange[] = [
  [4.0, 15.0],
  [15.1, 25.0],
  [25.1, 36.0],
  [36.1, 46.0],
];

const ENERGY_LEVELS = [4, 5, 8, 12] as const;

type CoefficientsByFaultCurrent = Map<number, { slope: number; intercept: number }>;
type XLSXModule = typeof import("xlsx");

export class MaximumClearingTimeMaster {
  private readonly bandRows: Map<string, VoltageBandRow[]>;

  private constructor(bandRows: Map<string, VoltageBandRow[]>) {
    this.bandRows = bandRows;
  }

  static async loadFromWorkbook(
    workbookUrl = "/Maximum_clearing_time_cycles.xlsx",
    sheetName = "Sheet1",
  ): Promise<MaximumClearingTimeMaster> {
    const XLSX = await import("xlsx");
    const response = await fetch(workbookUrl);
    if (!response.ok) {
      throw new Error(`Unable to load workbook from "${workbookUrl}".`);
    }

    const workbookData = await response.arrayBuffer();
    const workbook = XLSX.read(workbookData, { type: "array" });
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) {
      throw new Error(`Sheet "${sheetName}" was not found in the workbook.`);
    }

    return new MaximumClearingTimeMaster(this.buildVoltageBandRows(worksheet, XLSX));
  }

  getVoltageRangeKeys(): string[] {
    return [...this.bandRows.keys()];
  }

  getVoltageBandSummary(selectedVoltageRange: string): VoltageBandSummary {
    const bandRows = this.extractVoltageRange(selectedVoltageRange);
    const faultCurrents = bandRows.rows.map((row) => row.faultCurrentKa);

    return {
      key: selectedVoltageRange,
      arcLengthMm: bandRows.arcLengthMm,
      defaultWorkDistanceMm: bandRows.workDistanceMm,
      minimumRealWorkDistanceMm: bandRows.arcLengthMm * 2 + 1,
      minimumFaultCurrentKa: Math.min(...faultCurrents),
      maximumFaultCurrentKa: Math.max(...faultCurrents),
    };
  }

  calculate(input: CalculationInput): CalculationResult {
    const extracted = this.extractVoltageRange(input.selectedVoltageRange);
    const selectedRows = extracted.rows.map((row) => this.toSelectedRow(row));
    const subtables = this.buildFaultCurrentSubtables(selectedRows);
    const coefficients = this.linearFitSubtables(subtables);
    const slopeRows = this.buildCoefficientRows(selectedRows, coefficients, "slope");
    const interceptRows = this.buildCoefficientRows(selectedRows, coefficients, "intercept");
    const [slope, intercept] = this.interpolateCoefficients(
      input.faultCurrentKa,
      slopeRows,
      interceptRows,
    );

    const incidentEnergyDefault = this.computeIncidentEnergy(slope, intercept, input.timeCycles);
    const incidentEnergyReal = this.applyDistanceCorrection(
      incidentEnergyDefault,
      extracted.workDistanceMm,
      input.realWorkDistanceMm,
      extracted.arcLengthMm,
    );

    return {
      selectedVoltageRange: input.selectedVoltageRange,
      arcLengthMm: extracted.arcLengthMm,
      defaultWorkDistanceMm: extracted.workDistanceMm,
      incidentEnergyDefault,
      incidentEnergyReal,
      incidentEnergyOpenBox: incidentEnergyReal * 6.5,
      selectedRows,
      subtables,
      slopeRows,
      interceptRows,
    };
  }

  private extractVoltageRange(selectedVoltageRange: string): {
    rows: VoltageBandRow[];
    arcLengthMm: number;
    workDistanceMm: number;
  } {
    const rows = this.bandRows.get(selectedVoltageRange);
    if (!rows) {
      const available = this.getVoltageRangeKeys().join(", ");
      throw new Error(
        `Voltage range "${selectedVoltageRange}" not found. Available: ${available}.`,
      );
    }

    if (rows.length === 0) {
      throw new Error(`No rows found for voltage range "${selectedVoltageRange}".`);
    }

    const arcLengths = [...new Set(rows.map((row) => row.arcLengthMm))];
    const workDistances = [...new Set(rows.map((row) => row.workDistanceMm))];

    if (arcLengths.length !== 1) {
      throw new Error(
        `Inconsistent arc length values for "${selectedVoltageRange}": ${arcLengths.join(", ")}.`,
      );
    }

    if (workDistances.length !== 1) {
      throw new Error(
        `Inconsistent work distance values for "${selectedVoltageRange}": ${workDistances.join(", ")}.`,
      );
    }

    const sortedRows = [...rows].sort((left, right) => left.faultCurrentKa - right.faultCurrentKa);
    for (let index = 1; index < sortedRows.length; index += 1) {
      if (sortedRows[index].faultCurrentKa <= sortedRows[index - 1].faultCurrentKa) {
        throw new Error(
          `Fault current values must be strictly increasing for "${selectedVoltageRange}".`,
        );
      }
    }

    return {
      rows: sortedRows,
      arcLengthMm: arcLengths[0],
      workDistanceMm: workDistances[0],
    };
  }

  private buildFaultCurrentSubtables(selectedRows: SelectedRow[]): FaultCurrentSubtable[] {
    return selectedRows.map((row) => ({
      label: `${row.faultCurrentKa} kA`,
      faultCurrentKa: row.faultCurrentKa,
      rows: [
        { maxClearingTimeCycles: row.cycles4, incidentEnergyCalCm2: ENERGY_LEVELS[0] },
        { maxClearingTimeCycles: row.cycles5, incidentEnergyCalCm2: ENERGY_LEVELS[1] },
        { maxClearingTimeCycles: row.cycles8, incidentEnergyCalCm2: ENERGY_LEVELS[2] },
        { maxClearingTimeCycles: row.cycles12, incidentEnergyCalCm2: ENERGY_LEVELS[3] },
      ],
    }));
  }

  private linearFitSubtables(subtables: FaultCurrentSubtable[]): CoefficientsByFaultCurrent {
    const coefficients: CoefficientsByFaultCurrent = new Map();

    for (const subtable of subtables) {
      const xValues = subtable.rows.map((row) => row.maxClearingTimeCycles);
      const yValues = subtable.rows.map((row) => row.incidentEnergyCalCm2);
      const slope = this.calculateSlope(xValues, yValues);
      const intercept = this.calculateIntercept(xValues, yValues, slope);
      coefficients.set(subtable.faultCurrentKa, { slope, intercept });
    }

    return coefficients;
  }

  private buildCoefficientRows(
    selectedRows: SelectedRow[],
    coefficients: CoefficientsByFaultCurrent,
    valueKey: "slope" | "intercept",
  ): CoefficientRow[] {
    return selectedRows.map((row) => {
      const coefficient = coefficients.get(row.faultCurrentKa);
      if (!coefficient) {
        throw new Error(`Missing coefficients for fault current ${row.faultCurrentKa} kA.`);
      }

      return {
        faultCurrentKa: row.faultCurrentKa,
        value: coefficient[valueKey],
      };
    });
  }

  private interpolateCoefficients(
    faultCurrentKa: number,
    slopeRows: CoefficientRow[],
    interceptRows: CoefficientRow[],
  ): [number, number] {
    const xValues = slopeRows.map((row) => row.faultCurrentKa);
    const minFaultCurrentKa = xValues[0];
    const maxFaultCurrentKa = xValues[xValues.length - 1];

    if (faultCurrentKa < minFaultCurrentKa || faultCurrentKa > maxFaultCurrentKa) {
      throw new RangeError(
        `Fault current must stay between ${minFaultCurrentKa} and ${maxFaultCurrentKa} kA.`,
      );
    }

    const slope = this.interpolateLinearly(
      faultCurrentKa,
      xValues,
      slopeRows.map((row) => row.value),
    );
    const intercept = this.interpolateLinearly(
      faultCurrentKa,
      xValues,
      interceptRows.map((row) => row.value),
    );

    return [slope, intercept];
  }

  private computeIncidentEnergy(slope: number, intercept: number, timeCycles: number): number {
    if (timeCycles <= 0) {
      throw new RangeError("Clearing time must be greater than zero.");
    }

    return slope * timeCycles + intercept;
  }

  private applyDistanceCorrection(
    incidentEnergyDefaultWorkDistance: number,
    defaultWorkDistanceMm: number,
    realWorkDistanceMm: number,
    arcLengthMm: number,
  ): number {
    const distance = realWorkDistanceMm - 2 * arcLengthMm;

    if (distance <= 0) {
      throw new RangeError(
        "Working distance must be greater than two times the arc length.",
      );
    }

    return incidentEnergyDefaultWorkDistance * (defaultWorkDistanceMm / distance) ** 2;
  }

  private static buildVoltageBandRows(
    worksheet: WorkSheet,
    xlsx: XLSXModule,
  ): Map<string, VoltageBandRow[]> {
    const rows = xlsx.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      raw: true,
      defval: null,
    });

    const bandRows = new Map<string, VoltageBandRow[]>();
    for (const band of BANDS) {
      bandRows.set(this.bandKey(band), []);
    }

    for (const rawRow of rows.slice(2)) {
      const cells = [...rawRow].slice(0, 8);
      if (cells.every((value) => value === null || value === "")) {
        continue;
      }

      const voltageRangeValue = cells[0];
      const faultCurrentValue = cells[1];

      if (!voltageRangeValue || faultCurrentValue === null || faultCurrentValue === "") {
        continue;
      }

      const parsedRange = this.parseVoltageRange(voltageRangeValue);
      if (!parsedRange) {
        continue;
      }

      const normalizedBand = this.normalizeVoltageBand(parsedRange[0]);
      if (!normalizedBand) {
        continue;
      }

      const voltageRangeKv = this.bandKey(normalizedBand);
      const row: VoltageBandRow = {
        voltageRangeKv,
        faultCurrentKa: this.toNumber(cells[1], "fault_current_ka"),
        cycles4: this.toInteger(cells[2], "cycles_4"),
        cycles5: this.toInteger(cells[3], "cycles_5"),
        cycles8: this.toInteger(cells[4], "cycles_8"),
        cycles12: this.toInteger(cells[5], "cycles_12"),
        arcLengthMm: this.toInteger(cells[6], "arc_length_mm"),
        workDistanceMm: this.toInteger(cells[7], "work_distance_mm"),
      };

      bandRows.get(voltageRangeKv)?.push(row);
    }

    return bandRows;
  }

  private static parseVoltageRange(value: unknown): VoltageRange | null {
    const text = String(value).trim();
    const match = text.match(/^\s*([0-9.]+)\s*to\s*([0-9.]+)\s*$/i);

    if (!match) {
      return null;
    }

    return [Number(match[1]), Number(match[2])];
  }

  private static normalizeVoltageBand(vmin: number): VoltageRange | null {
    for (const band of BANDS) {
      if (Math.abs(band[0] - vmin) < 1e-9) {
        return band;
      }
    }

    return null;
  }

  private static bandKey(band: VoltageRange): string {
    return `${band[0].toFixed(1)} to ${band[1].toFixed(1)}`;
  }

  private toSelectedRow(row: VoltageBandRow): SelectedRow {
    return {
      faultCurrentKa: row.faultCurrentKa,
      cycles4: row.cycles4,
      cycles5: row.cycles5,
      cycles8: row.cycles8,
      cycles12: row.cycles12,
    };
  }

  private calculateSlope(xValues: number[], yValues: number[]): number {
    const xMean = this.average(xValues);
    const yMean = this.average(yValues);

    let numerator = 0;
    let denominator = 0;
    for (let index = 0; index < xValues.length; index += 1) {
      numerator += (xValues[index] - xMean) * (yValues[index] - yMean);
      denominator += (xValues[index] - xMean) ** 2;
    }

    if (denominator === 0) {
      throw new Error("Cannot calculate slope because all x values are identical.");
    }

    return numerator / denominator;
  }

  private calculateIntercept(xValues: number[], yValues: number[], slope: number): number {
    return this.average(yValues) - slope * this.average(xValues);
  }

  private average(values: number[]): number {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  private interpolateLinearly(
    value: number,
    xValues: number[],
    yValues: number[],
  ): number {
    for (let index = 0; index < xValues.length; index += 1) {
      if (value === xValues[index]) {
        return yValues[index];
      }
    }

    for (let index = 0; index < xValues.length - 1; index += 1) {
      const leftX = xValues[index];
      const rightX = xValues[index + 1];
      if (value > leftX && value < rightX) {
        const leftY = yValues[index];
        const rightY = yValues[index + 1];
        const ratio = (value - leftX) / (rightX - leftX);
        return leftY + ratio * (rightY - leftY);
      }
    }

    throw new Error(`Unable to interpolate value ${value}.`);
  }

  private static toNumber(value: unknown, label: string): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid numeric value for "${label}": ${String(value)}.`);
    }

    return parsed;
  }

  private static toInteger(value: unknown, label: string): number {
    const parsed = this.toNumber(value, label);
    if (!Number.isInteger(parsed)) {
      throw new Error(`Expected an integer for "${label}", received ${parsed}.`);
    }

    if (parsed < 0) {
      throw new Error(`Expected a non-negative integer for "${label}", received ${parsed}.`);
    }

    return parsed;
  }
}
