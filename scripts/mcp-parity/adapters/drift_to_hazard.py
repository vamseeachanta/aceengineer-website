"""Map a constant drift track to JSON. Infinite time has no finite JSON value."""

from datetime import datetime


def drift_to_hazard(a):
    from digitalmodel.data_systems.drift_trajectory import ConstantDriftCase
    from digitalmodel.tug.jackup_wet_tow import drift_to_hazard as track

    # The velocity is independent of place, epoch and interval in this model.
    flow = ConstantDriftCase(
        longitude_deg=0, latitude_deg=0, release_time=datetime(2000, 1, 1),
        duration_s=1, time_step_s=1,
        current_east_m_s=a["current_east_m_s"], current_north_m_s=a["current_north_m_s"],
        wind_east_m_s=a["wind_east_m_s"], wind_north_m_s=a["wind_north_m_s"],
        wind_drift_factor=a["wind_drift_factor"],
    )
    result = track(
        flow, wave_east_m_s=a["wave_east_m_s"], wave_north_m_s=a["wave_north_m_s"],
        hazard_distance_m=a["hazard_distance_m"],
    )
    return {
        "east_m_s": result.east_m_s, "north_m_s": result.north_m_s,
        "speed_m_s": result.speed_m_s, "bearing_deg": result.bearing_deg,
        "hazard_min": None if result.speed_m_s == 0 else result.hazard_min,
    }
