"""Parity adapter for the `sea_state_response` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def _share_recorder_class():
    from digitalmodel.hydrodynamics.wave_spectra import WaveSpectra

    class ShareRecorder(WaveSpectra):
        """WaveSpectra that keeps the share _check_band_coverage computes and returns none of.

        The share is band m0 / reference m0, from the two spectral_moment calls the check
        makes (reference band first, then the sampled band). Nothing is recomputed here.
        """

        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.shares = []

        def _check_band_coverage(self, frequencies, spectrum, tp, raw_shape):
            moments = []
            original = self.spectral_moment

            def recording(*args, **kwargs):
                value = original(*args, **kwargs)
                moments.append(value)
                return value

            self.spectral_moment = recording
            try:
                super()._check_band_coverage(frequencies, spectrum, tp, raw_shape)
            finally:
                del self.spectral_moment
            full_m0, band_m0 = moments
            self.shares.append(band_m0 / full_m0)

    return ShareRecorder


def _ShareRecorder():
    return _share_recorder_class()()


def sea_state_response(a):
    import numpy as np

    from digitalmodel.hydrodynamics.seakeeping import (
        SPECTRUM_STEP_PER_PEAK,
        compute_response_spectrum,
        operability_analysis,
        significant_amplitude,
    )
    from digitalmodel.hydrodynamics.wave_spectra import WaveSpectra
    from digitalmodel.orcawave.motion_statistics import ResponseSpectrum, short_term_statistics

    # unit: the table gives periods (s); digitalmodel reads frequencies (rad/s), ascending.
    rows = sorted(a["rao"], key=lambda r: -r["period_s"])
    rao_freqs = np.array([2.0 * math.pi / r["period_s"] for r in rows])
    rao_amps = np.array([float(r["amplitude"]) for r in rows])
    hs, tp = a["hs_m"], a["tp_s"]

    # The spectrum grid of seakeeping.operability_analysis for one sea state: the RAO band, a step of at most
    # SPECTRUM_STEP_PER_PEAK of the peak frequency (lines copied from that function, not arithmetic on a result).
    freq_min, freq_max = float(rao_freqs[0]), float(rao_freqs[-1])
    step = SPECTRUM_STEP_PER_PEAK * 2.0 * math.pi / tp
    n_points = max(len(rao_freqs), math.ceil((freq_max - freq_min) / step) + 1)
    ws = _ShareRecorder()
    if a["spectrum"] == "jonswap":
        omega, s_wave = ws.jonswap(hs=hs, tp=tp, gamma=a["gamma"], freq_min=freq_min, freq_max=freq_max, n_points=n_points)
    else:
        omega, s_wave = ws.pierson_moskowitz(hs=hs, tp=tp, freq_min=freq_min, freq_max=freq_max, n_points=n_points)
    # Union of both grids, both factors interpolated linearly by frequency (operability_analysis).
    grid = np.union1d(omega, rao_freqs)
    rao_on_grid = np.interp(grid, rao_freqs, rao_amps)
    s_on_grid = np.interp(grid, omega, s_wave)

    s_resp = compute_response_spectrum(rao_on_grid, s_on_grid)

    # m0: digitalmodel operability_analysis for this one sea state. It integrates |H|^2 S, cubic between the
    # union-grid points, exactly (Simpson on each interval; seakeeping.py, digitalmodel#4275). The limit is
    # set so high that only m0 is read.
    state = operability_analysis(
        rao_freqs, rao_amps, [{"hs": hs, "tp": tp, "probability": 1.0}], {"response": 1e300},
        spectrum_type="jonswap" if a["spectrum"] == "jonswap" else "pm",
        gamma=a.get("gamma", 3.3),
    )["sea_state_results"][0]
    m0 = state["m0"]
    # m2 and m4: digitalmodel has no exact integral of w^n |H|^2 S (spectral_moments uses the trapezoid
    # rule on the nodes, which overestimates a narrow resonance). The adapter integrates the same
    # interpolated factors exactly instead: w^4 |H|^2 S has degree 7 on each interval, and numpy's
    # 4-point Gauss-Legendre rule is exact to degree 7. This is the one integral the adapter computes itself.
    nodes, weights = np.polynomial.legendre.leggauss(4)
    t = (nodes + 1.0) / 2.0
    lo_w, h = grid[:-1, None], np.diff(grid)[:, None]
    w = lo_w + t * h
    rao_q = rao_on_grid[:-1, None] + t * np.diff(rao_on_grid)[:, None]
    s_q = s_on_grid[:-1, None] + t * np.diff(s_on_grid)[:, None]
    f = weights * h / 2.0 * compute_response_spectrum(rao_q.ravel(), s_q.ravel()).reshape(w.shape)
    m = {2: float(np.sum(f * w**2)), 4: float(np.sum(f * w**4))}
    if not math.isclose(float(np.sum(f)), m0, rel_tol=1e-12):
        raise AssertionError("the Gauss-Legendre m0 disagrees with digitalmodel's exact m0")
    m[0] = m0
    stats = short_term_statistics(
        ResponseSpectrum(frequencies=grid.tolist(), spectral_density=s_resp.tolist(), m0=m[0], m2=m[2], m4=m[4]),
        duration_s=a["exposure_hours"] * 3600.0,
    )
    return {
        "response_m0": m[0],
        "response_m2": m[2],
        "significant_amplitude": significant_amplitude(m[0]),
        "significant_double_amplitude": stats.significant_double_amplitude,
        "rms": stats.rms,
        "response_period_tz_s": stats.mean_zero_crossing_period,
        "most_probable_largest": stats.most_probable_maximum,
        "expected_largest": stats.expected_maximum,
        "bandwidth_epsilon": stats.spectral_bandwidth,
        "spectrum_share_covered": ws.shares[0],
    }
