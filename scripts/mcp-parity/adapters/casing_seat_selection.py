"""Parity adapter for the `casing_seat_selection` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def casing_seat_selection(a):
    from digitalmodel.well.drilling.casing_seats import CasingPressureProfile, select_casing_seats

    basis = "MCP parity case"  # digitalmodel requires a text for each; it does not enter the arithmetic
    profile = CasingPressureProfile(
        depths_ft=tuple(a["depths_ft"]),
        pore_ppg=tuple(a["pore_ppg"]),
        fracture_ppg=tuple(a["fracture_ppg"]),
        basis=basis,
    )
    r = select_casing_seats(
        profile,
        td_ft=a["td_ft"],
        trip_margin_ppg=a["trip_margin_ppg"],
        kick_margin_ppg=a["kick_margin_ppg"],
        trip_margin_basis=basis,
        kick_margin_basis=basis,
    )
    return {
        "seat_depths_ft": list(r.seat_depths_ft),
        "section_count": len(r.sections),
        "casing_sections": [
            {
                "shoe_tvd_ft": s.shoe_ft,
                "bottom_ft": s.bottom_ft,
                "mud_weight_ppg": s.mud_weight_ppg,
                "required_fracture_ppg": s.required_fracture_ppg,
                "fracture_at_shoe_ppg": s.fracture_at_shoe_ppg,
                "criterion": s.criterion,
            }
            for s in r.sections
        ],
    }
