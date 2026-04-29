# Comments in English only

from __future__ import annotations

from typing import Dict, Tuple, Optional, List
import os
import re

import pandas as pd
import numpy as np
import matplotlib.pyplot as plt


VoltageRange = Tuple[float, float]


class MaximumClearingTimeMaster:
    """
    Single-class implementation:
    - Reads Excel
    - Builds dfs by voltage band
    - Validates consistency
    - Extracts df_selected + arc/work distance
    - Builds sub-dataframes per fault current
    - Plots curves
    - Fits each curve by a line (y = m*x + b)
    - Builds df_slope and df_intercept
    - Plots slope/intercept
    - Interpolates m and b for any fault current
    - Computes incident energy and distance correction
    """

    _BANDS: List[VoltageRange] = [(4.0, 15.0), (15.1, 25.0), (25.1, 36.0), (36.1, 46.0)]
    _RAW_COLUMNS: List[str] = [
        "voltage_range_kv",
        "fault_current_ka",
        "cycles_4",
        "cycles_5",
        "cycles_8",
        "cycles_12",
        "arc_length_mm",
        "work_distance_mm",
    ]
    _SELECTED_COLUMNS: List[str] = ["fault_current_ka", "cycles_4", "cycles_5", "cycles_8", "cycles_12"]
    _SELECTED_COLUMNS_NICE: List[str] = ["Fault current (kA)", "4 cal/cm²", "5 cal/cm²", "8 cal/cm²", "12 cal/cm²"]
    _ENERGY_LEVELS: List[int] = [4, 5, 8, 12]
    _ENERGY_COLS_NICE: List[str] = ["4 cal/cm²", "5 cal/cm²", "8 cal/cm²", "12 cal/cm²"]

    def __init__(self, filename: str = "Maximum_clearing_time_cycles.xlsx", sheet_name: str = "Sheet1") -> None:
        self.filename = filename
        self.sheet_name = sheet_name

        self.xlsx_path = self._resolve_xlsx_path(filename)
        self.dfs = self._build_voltage_band_dataframes(self.xlsx_path, sheet_name)

    # -----------------------
    # Public API
    # -----------------------

    def extract_voltage_range(self, selected_voltage_range: str) -> Tuple[pd.DataFrame, int, int]:
        """
        Returns:
            df_selected, arc_length_mm, work_distance_mm
        """
        self._validate_range_exists(selected_voltage_range)

        df_full = self.dfs[selected_voltage_range].copy()
        self._validate_required_columns(df_full, selected_voltage_range)
        self._validate_consistency(df_full, selected_voltage_range)

        df_selected = self._build_selected_df(df_full)
        arc_length_mm = int(df_full["arc_length_mm"].iloc[0])
        work_distance_mm = int(df_full["work_distance_mm"].iloc[0])

        return df_selected, arc_length_mm, work_distance_mm

    def build_fault_current_subdfs(
        self,
        df_selected: pd.DataFrame,
        fault_currents_ka: pd.Series,
    ) -> Dict[str, pd.DataFrame]:
        """
        Builds sub-dataframes for each fault current.

        Returns:
            dict with keys like 'df_5kA', 'df_10kA', ...
        """
        self._validate_df_selected(df_selected)

        subdfs: Dict[str, pd.DataFrame] = {}

        for I in fault_currents_ka.astype(float).tolist():
            row = df_selected[df_selected["Fault current (kA)"] == I]
            if row.empty:
                raise ValueError(f"Fault current {I} kA not found in df_selected.")

            values = row[self._ENERGY_COLS_NICE].iloc[0].astype(int).tolist()

            df_sub = pd.DataFrame(
                {
                    "Max clearing time (cycles)": values,
                    "Incident energy (cal/cm²)": self._ENERGY_LEVELS,
                }
            )

            subdfs[f"df_{int(I)}kA"] = df_sub

        return subdfs

    def plot_subdfs_same_figure(self, subdfs: Dict[str, pd.DataFrame]) -> None:
        plt.figure(figsize=(10, 6))

        for name, df in subdfs.items():
            x = df.iloc[:, 0].astype(float).to_numpy()
            y = df.iloc[:, 1].astype(float).to_numpy()
            plt.plot(x, y, marker="o", label=name.replace("df_", "").replace("kA", " kA"))

        plt.xlabel("Max clearing time (cycles)")
        plt.ylabel("Incident energy (cal/cm²)")
        plt.grid(True)
        plt.legend()
        plt.tight_layout()
        plt.show()

    def linear_fit_subdfs(self, subdfs: Dict[str, pd.DataFrame]) -> Dict[str, Tuple[float, float]]:
        """
        Performs linear regression (y = m*x + b) for each sub-dataframe.
        """
        coeffs: Dict[str, Tuple[float, float]] = {}

        for name, df in subdfs.items():
            x = df.iloc[:, 0].astype(float).to_numpy()
            y = df.iloc[:, 1].astype(float).to_numpy()
            m, b = np.polyfit(x, y, 1)
            coeffs[name] = (m, b)

        return coeffs

    def build_coefficients_dataframes(
        self,
        coeffs: Dict[str, Tuple[float, float]],
        df_selected: pd.DataFrame,
    ) -> Tuple[pd.DataFrame, pd.DataFrame]:
        """
        Builds:
        - df_slope: fault current vs slope (m)
        - df_intercept: fault current vs intercept (b)
        """
        fault_currents = df_selected["Fault current (kA)"].astype(float).tolist()
        keys = [f"df_{int(I)}kA" for I in fault_currents]

        df_slope = pd.DataFrame(
            {
                "Fault current (kA)": fault_currents,
                "Slope (m)": [coeffs[k][0] for k in keys],
            }
        )

        df_intercept = pd.DataFrame(
            {
                "Fault current (kA)": fault_currents,
                "Intercept (b)": [coeffs[k][1] for k in keys],
            }
        )

        return df_slope, df_intercept

    def plot_slope_and_intercept(self, df_slope: pd.DataFrame, df_intercept: pd.DataFrame) -> None:
        x = df_slope["Fault current (kA)"].astype(float)
        y_m = df_slope["Slope (m)"].astype(float)
        y_b = df_intercept["Intercept (b)"].astype(float)

        plt.figure(figsize=(10, 6))
        plt.plot(x, y_m, marker="o", linestyle="-", label="Slope (m)")
        plt.plot(x, y_b, marker="s", linestyle="--", label="Intercept (b)")
        plt.xlabel("Fault current (kA)")
        plt.ylabel("Coefficient value")
        plt.grid(True)
        plt.legend()
        plt.tight_layout()
        plt.show()

    def interpolate_coefficients(
        self,
        fault_current_ka: float,
        df_slope: pd.DataFrame,
        df_intercept: pd.DataFrame,
    ) -> Tuple[float, float]:
        x = df_slope["Fault current (kA)"].astype(float).to_numpy()
        m_vals = df_slope["Slope (m)"].astype(float).to_numpy()
        b_vals = df_intercept["Intercept (b)"].astype(float).to_numpy()

        m_interp = np.interp(fault_current_ka, x, m_vals)
        b_interp = np.interp(fault_current_ka, x, b_vals)

        return m_interp, b_interp

    def compute_incident_energy(self, m_interp: float, b_interp: float, time_cycles: float) -> float:
        return m_interp * time_cycles + b_interp

    def apply_distance_correction(
            self,
            incident_energy_default_work_distance: float,
            default_work_distance_mm: float,
            real_work_distance_mm: float,
            arc_length_mm: float,
            ) -> float:
        
        distance = real_work_distance_mm - 2 * arc_length_mm

        if distance <= 0.0:
            raise ValueError(
                "Invalid working distance: real_work_distance_mm must be greater than 2 * arc_length_mm."
            )

        return incident_energy_default_work_distance * (default_work_distance_mm / distance) ** 2


    # -----------------------
    # Internal helpers
    # -----------------------

    def _resolve_xlsx_path(self, filename: str) -> str:
        base_dir = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
        path = os.path.join(base_dir, filename)
        if not os.path.exists(path):
            raise FileNotFoundError(
                f"Excel file not found: '{path}'. "
                f"Put '{filename}' in the same folder as this script, or pass an absolute path."
            )
        return path

    def _parse_voltage_range(self, text: object) -> Optional[VoltageRange]:
        if pd.isna(text):
            return None
        s = str(text).strip()
        m = re.match(r"^\s*([0-9.]+)\s*to\s*([0-9.]+)\s*$", s)
        if not m:
            return None
        return float(m.group(1)), float(m.group(2))

    def _normalize_voltage_band(self, vmin: float) -> VoltageRange:
        if abs(vmin - 4.0) < 1e-9:
            return 4.0, 15.0
        if abs(vmin - 15.1) < 1e-9:
            return 15.1, 25.0
        if abs(vmin - 25.1) < 1e-9:
            return 25.1, 36.0
        if abs(vmin - 36.1) < 1e-9:
            return 36.1, 46.0
        return vmin, float("nan")

    def _band_key(self, band: VoltageRange) -> str:
        return f"{band[0]:.1f} to {band[1]:.1f}"

    def _build_voltage_band_dataframes(self, xlsx_path: str, sheet_name: str) -> Dict[str, pd.DataFrame]:
        raw = pd.read_excel(xlsx_path, sheet_name=sheet_name, header=None)

        header_row = 1
        df = raw.iloc[header_row + 1 :, :8].copy()
        df.columns = self._RAW_COLUMNS

        df = df.dropna(subset=["voltage_range_kv", "fault_current_ka"], how="any").copy()

        v_parsed = df["voltage_range_kv"].apply(self._parse_voltage_range)
        df = df[v_parsed.notna()].copy()

        df["vmin"] = v_parsed.loc[df.index].apply(lambda x: x[0])
        df["band"] = df["vmin"].apply(self._normalize_voltage_band)

        df["fault_current_ka"] = df["fault_current_ka"].astype(float)

        for col in ["cycles_4", "cycles_5", "cycles_8", "cycles_12", "arc_length_mm", "work_distance_mm"]:
            df[col] = df[col].astype(int)

        dfs: Dict[str, pd.DataFrame] = {}
        for band in self._BANDS:
            key = self._band_key(band)
            sub = df[df["band"].apply(lambda x: x == band)].copy()
            sub = sub.drop(columns=["vmin", "band"])
            sub["voltage_range_kv"] = key
            sub = sub.sort_values("fault_current_ka").reset_index(drop=True)
            dfs[key] = sub

        return dfs

    def _validate_range_exists(self, selected_voltage_range: str) -> None:
        if selected_voltage_range not in self.dfs:
            available = ", ".join(sorted(self.dfs.keys()))
            raise KeyError(f"Voltage range '{selected_voltage_range}' not found. Available: {available}")

    def _validate_required_columns(self, df: pd.DataFrame, selected_voltage_range: str) -> None:
        missing = [c for c in self._RAW_COLUMNS if c not in df.columns]
        if len(missing) > 0:
            raise KeyError(
                f"Missing columns for '{selected_voltage_range}': {missing}. Found: {list(df.columns)}"
            )

    def _validate_consistency(self, df: pd.DataFrame, selected_voltage_range: str) -> None:
        if len(df.index) == 0:
            raise ValueError(f"DataFrame for '{selected_voltage_range}' is empty.")

        arc_unique = df["arc_length_mm"].dropna().unique()
        work_unique = df["work_distance_mm"].dropna().unique()

        if len(arc_unique) != 1:
            raise ValueError(f"Inconsistent arc_length_mm for '{selected_voltage_range}': {arc_unique}")
        if len(work_unique) != 1:
            raise ValueError(f"Inconsistent work_distance_mm for '{selected_voltage_range}': {work_unique}")

        cycle_cols = ["cycles_4", "cycles_5", "cycles_8", "cycles_12"]
        for col in cycle_cols:
            if df[col].isna().any():
                raise ValueError(f"NaN detected in '{col}' for '{selected_voltage_range}'.")
            if (df[col].astype(float) < 0.0).any():
                raise ValueError(f"Negative values detected in '{col}' for '{selected_voltage_range}'.")
            as_float = df[col].astype(float)
            if (as_float % 1.0 != 0.0).any():
                raise ValueError(f"Non-integer values detected in '{col}' for '{selected_voltage_range}'.")

        sorted_fault = df["fault_current_ka"].astype(float).sort_values().reset_index(drop=True)
        diffs = sorted_fault.diff().dropna()
        if (diffs <= 0.0).any():
            raise ValueError(
                f"'fault_current_ka' has duplicates or non-increasing values for '{selected_voltage_range}'."
            )

    def _build_selected_df(self, df_full: pd.DataFrame) -> pd.DataFrame:
        df_selected = df_full[self._SELECTED_COLUMNS].copy()
        df_selected.columns = self._SELECTED_COLUMNS_NICE
        df_selected = df_selected.sort_values("Fault current (kA)").reset_index(drop=True)
        return df_selected

    def _validate_df_selected(self, df_selected: pd.DataFrame) -> None:
        expected = self._SELECTED_COLUMNS_NICE
        missing = [c for c in expected if c not in df_selected.columns]
        if len(missing) > 0:
            raise KeyError(f"df_selected is missing columns: {missing}. Found: {list(df_selected.columns)}")
