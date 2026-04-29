import streamlit as st
from maximum_clearing_time import MaximumClearingTimeMaster


st.set_page_config(
    page_title="Arc Flash – Incident Energy",
    layout="centered",
)


st.markdown(
    """
# Arc Flash
## Incident Energy Calculator
"""
)


# -------------------------
# Load model
# -------------------------

@st.cache_resource
def load_model():
    return MaximumClearingTimeMaster(
        filename="Maximum_clearing_time_cycles.xlsx",
        sheet_name="Sheet1",
    )

master = load_model()

# -------------------------
# User inputs
# -------------------------

voltage_ranges = list(master.dfs.keys())

cols = st.columns(4)
with cols[0]:
    selected_voltage_range = st.selectbox(
        "Voltage range (kV)",
        voltage_ranges,
    )
with cols[1]:
    fault_current_ka = st.number_input(
        "Fault current (kA)",
        min_value=0.1,
        value=5.0,
        step=0.1,
    )
with cols[2]:
    time_cycles = st.number_input(
        "Clearing time (cycles)",
        min_value=1.0,
        value=30.0,
        step=1.0,
    )
with cols[3]:
    real_work_distance_mm = st.number_input(
        "Working distance (mm)",
        min_value=100.0,
        value=1000.0,
        step=50.0,
    )

# -------------------------
# Calculation
# -------------------------

if st.button("Calculate incident energy"):
    df_selected, arc_length_mm, work_distance_mm = master.extract_voltage_range(
        selected_voltage_range
    )

    fault_currents = df_selected["Fault current (kA)"].astype(float)
    subdfs = master.build_fault_current_subdfs(df_selected, fault_currents)

    coeffs = master.linear_fit_subdfs(subdfs)
    df_slope, df_intercept = master.build_coefficients_dataframes(coeffs, df_selected)

    m_interp, b_interp = master.interpolate_coefficients(
        fault_current_ka=fault_current_ka,
        df_slope=df_slope,
        df_intercept=df_intercept,
    )

    incident_energy_default = master.compute_incident_energy(
        m_interp=m_interp,
        b_interp=b_interp,
        time_cycles=time_cycles,
    )

    incident_energy_real = master.apply_distance_correction(
        incident_energy_default_work_distance=incident_energy_default,
        default_work_distance_mm=float(work_distance_mm),
        real_work_distance_mm=float(real_work_distance_mm),
        arc_length_mm=float(arc_length_mm),
    )

    # -------------------------
    # Results
    # -------------------------

    st.subheader("Results")

    cols = st.columns(3)
    with cols[0]:
        st.metric(
            "Incident energy (default distance)",
            f"{incident_energy_default:.2f} cal/cm²",
        )
    with cols[1]:
        st.metric(
            "Incident energy (real distance)",
            f"{incident_energy_real:.2f} cal/cm²",
        )
    with cols[2]:
        st.metric(
            "Incident energy (open box)",
            f"{6.5*incident_energy_real:.2f} cal/cm²",
        )

    st.caption(f"Arc length: {arc_length_mm} mm")
    st.caption(f"Default working distance: {work_distance_mm} mm")

    # Optional tables
    with st.expander("Show base table"):
        st.dataframe(df_selected)

    with st.expander("Show slope/intercept tables"):
        st.dataframe(df_slope)
        st.dataframe(df_intercept)
