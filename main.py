
from maximum_clearing_time import MaximumClearingTimeMaster


master = MaximumClearingTimeMaster(filename="Maximum_clearing_time_cycles.xlsx", sheet_name="Sheet1")

selected_voltage_range = "4.0 to 15.0"
real_work_distance_mm = 1000.0
fault_current_ka = 5.0

df_selected, arc_length_mm, work_distance_mm = master.extract_voltage_range(selected_voltage_range)

fault_currents = df_selected["Fault current (kA)"].astype(float)

subdfs = master.build_fault_current_subdfs(df_selected, fault_currents)

subdfs_4 = {
    "df_5kA": subdfs["df_5kA"],
    "df_10kA": subdfs["df_10kA"],
    "df_15kA": subdfs["df_15kA"],
    "df_20kA": subdfs["df_20kA"],
}

master.plot_subdfs_same_figure(subdfs_4)

coeffs = master.linear_fit_subdfs(subdfs)
df_slope, df_intercept = master.build_coefficients_dataframes(coeffs, df_selected)

master.plot_slope_and_intercept(df_slope, df_intercept)

m_interp, b_interp = master.interpolate_coefficients(
    fault_current_ka=fault_current_ka,
    df_slope=df_slope,
    df_intercept=df_intercept,
)

incident_energy_default_work_distance_mm = master.compute_incident_energy(
    m_interp=m_interp,
    b_interp=b_interp,
    time_cycles=30.0,
)

real_incident_energy = master.apply_distance_correction(
    incident_energy_default_work_distance=incident_energy_default_work_distance_mm,
    default_work_distance_mm=float(work_distance_mm),
    real_work_distance_mm=float(real_work_distance_mm),
)


