export type VoltageRange = [number, number];

export interface VoltageBandRow {
  voltageRangeKv: string;
  faultCurrentKa: number;
  cycles4: number;
  cycles5: number;
  cycles8: number;
  cycles12: number;
  arcLengthMm: number;
  workDistanceMm: number;
}

export interface SelectedRow {
  faultCurrentKa: number;
  cycles4: number;
  cycles5: number;
  cycles8: number;
  cycles12: number;
}

export interface SubtableRow {
  maxClearingTimeCycles: number;
  incidentEnergyCalCm2: number;
}

export interface FaultCurrentSubtable {
  label: string;
  faultCurrentKa: number;
  rows: SubtableRow[];
}

export interface CoefficientRow {
  faultCurrentKa: number;
  value: number;
}

export interface VoltageBandSummary {
  key: string;
  arcLengthMm: number;
  defaultWorkDistanceMm: number;
  minimumRealWorkDistanceMm: number;
  minimumFaultCurrentKa: number;
  maximumFaultCurrentKa: number;
}

export interface CalculationResult {
  selectedVoltageRange: string;
  arcLengthMm: number;
  defaultWorkDistanceMm: number;
  incidentEnergyDefault: number;
  incidentEnergyReal: number;
  incidentEnergyOpenBox: number;
  selectedRows: SelectedRow[];
  subtables: FaultCurrentSubtable[];
  slopeRows: CoefficientRow[];
  interceptRows: CoefficientRow[];
}

export interface CalculationInput {
  selectedVoltageRange: string;
  faultCurrentKa: number;
  timeCycles: number;
  realWorkDistanceMm: number;
}

export interface FormValues {
  selectedVoltageRange: string;
  faultCurrentKa: string;
  timeCycles: string;
  realWorkDistanceMm: string;
}
