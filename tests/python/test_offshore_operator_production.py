"""Offline checks for the release filter and independent reference calculation."""

import csv
import datetime as dt
import io
import json
import sys
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from scripts.mcp import build_offshore_operator_production as builder


@pytest.fixture
def source_rows():
    # Reconstruct source-format records from the released CSV. The builder
    # should exclude an unapproved region even when the input contains it.
    meta = json.loads((builder.DATA / "offshore_operator_production.json").read_text())
    with (builder.DATA / meta["csv"]).open(newline="", encoding="utf-8") as stream:
        rows = [{key.upper(): value for key, value in row.items()}
                for row in csv.DictReader(stream) if row["region"] in ("US Gulf", "Norway")]
    for row in rows:
        row.update(BASIS="operated", SOURCE_TYPE="regulator", NOTES=meta["notes"][row.pop("NOTE_ID")])
    return rows


@pytest.fixture
def build_snapshot(source_rows, tmp_path, monkeypatch):
    monkeypatch.setattr(sys, "argv", ["build", "--worldenergydata", str(tmp_path)])
    monkeypatch.setattr(builder, "DATA", tmp_path)
    monkeypatch.setattr(builder, "GOLDEN", tmp_path / "expected.json")

    def run():
        stream = io.StringIO()
        writer = csv.DictWriter(stream, fieldnames=source_rows[0].keys())
        writer.writeheader()
        writer.writerows(source_rows)
        monkeypatch.setattr(builder.subprocess, "check_output", Mock(return_value=stream.getvalue().encode()))
        builder.main()

    return run


def test_build_excludes_unreleased_rows_before_collecting_notes(source_rows, build_snapshot, tmp_path):
    released = len(source_rows)
    source_rows.append(dict(source_rows[0], REGION="Brazil", NOTES="withheld", ACCESS_DATE="2020-01-01"))
    build_snapshot()
    meta = json.loads((tmp_path / "offshore_operator_production.json").read_text())
    assert meta["rows"] == released
    assert set(meta["regions"]) == {"Norway", "US Gulf"}
    assert "withheld" not in meta["notes"].values()
    assert "2020-01-01" not in meta["access_date"]
    assert "Brazil" not in (tmp_path / meta["csv"]).read_text()
    assert "Brazil" not in builder.GOLDEN.read_text()


@pytest.mark.parametrize("bad", ["", " ", "NaN", "1+2j", "1_000", "-1", "2025-01-01"])
def test_invalid_volume_outside_example_years_is_never_written(source_rows, build_snapshot, tmp_path, bad):
    next(r for r in source_rows if r["YEAR"] == "2021")["GAS_MMCFD"] = bad
    with pytest.raises(ValueError, match="GAS_MMCFD"):
        build_snapshot()
    assert not (tmp_path / "offshore_operator_production.csv").exists()


def test_reference_rejects_bad_arguments(source_rows):
    args = dict(region="US Gulf", year=2025, operator="Shell Offshore Inc.", top_n=1)
    for field in args:
        for bad in (True, False, None, float("nan"), 1j, dt.datetime(2025, 1, 1), dt.timedelta(1), " ", "2x"):
            with pytest.raises(ValueError, match=field):
                builder.golden_case(source_rows, **{**args, field: bad})
    for field, bad in (("region", "Brazil"), ("year", 2018), ("top_n", 0), ("top_n", 26)):
        with pytest.raises(ValueError, match=field):
            builder.golden_case(source_rows, **{**args, field: bad})


def test_reference_validates_volume_columns(source_rows, build_snapshot):
    for row in source_rows:
        del row["GAS_MMCFD"]
    with pytest.raises(ValueError, match="GAS_MMCFD"):
        builder.golden_case(source_rows, "US Gulf", 2025)
    with pytest.raises(ValueError, match="GAS_MMCFD"):
        build_snapshot()


def test_reference_numpy_scalars(source_rows):
    np = pytest.importorskip("numpy")
    args = dict(region="US Gulf", year=np.int32(2025), operator="Shell Offshore Inc.", top_n=np.int32(1))
    assert builder.golden_case(source_rows, **args)["operators"][0]["rank"] == 1
    for field in args:
        for bad in (np.bool_(True), np.ma.masked, np.ma.array(1, mask=True), np.timedelta64(1, "D"),
                    np.datetime64("2025-01-01"), np.complex64(1), np.nan):
            with pytest.raises(ValueError, match=field):
                builder.golden_case(source_rows, **{**args, field: bad})


@pytest.fixture
def parity(monkeypatch):
    monkeypatch.syspath_prepend(str(builder.ROOT / "scripts" / "mcp-parity"))
    from generate_worldenergydata import offshore_operator_production

    load = Mock(side_effect=AssertionError("invalid request reached load_operated"))
    engine = SimpleNamespace(production=SimpleNamespace(load_operated=load))
    monkeypatch.setitem(sys.modules, "worldenergydata.offshore_value_chain", engine)
    return offshore_operator_production, load


@pytest.mark.parametrize("selection", [
    {"year": 2023, "operator": "Equinor Brasil"},
    {"year": 2024, "top_n": 2},
    {"year": 2025, "top_n": 2},  # Withdrawn #921 example.
    {"year": 2025, "operator": "PRIO Tigris"},
])
def test_parity_refuses_brazil_before_loading_the_unfiltered_engine_table(parity, selection):
    query, load = parity
    with pytest.raises(ValueError, match="region"):
        query({"region": "Brazil", **selection})
    load.assert_not_called()


def test_parity_rejects_malformed_requests_before_loading(parity):
    query, _ = parity
    args = dict(region="US Gulf", year=2025, operator="Shell Offshore Inc.", top_n=1)
    for bad in (None, True, 1j, float("nan"), dt.datetime(2025, 1, 1), dt.timedelta(1), "bad", [], {},
                {"region": "US Gulf"}, {"year": 2025}, {**args, "extra": 1}):
        with pytest.raises(ValueError):
            query(bad)
    for field in args:
        for bad in (True, False, None, float("nan"), 1j, dt.datetime(2025, 1, 1), dt.timedelta(1), " "):
            with pytest.raises(ValueError, match=field):
                query({**args, field: bad})
    for field, bad in (("operator", "x" * 121), ("year", "2025x"), ("top_n", "2x"),
                       ("year", 2018), ("year", 2026), ("top_n", 0),
                       ("top_n", 26), ("top_n", 1.5)):
        with pytest.raises(ValueError, match=field):
            query({**args, field: bad})


def test_parity_numpy_scalars(parity):
    np = pytest.importorskip("numpy")
    query, _ = parity
    args = dict(region="Norway", year=2025, operator="Equinor Energy AS", top_n=1)
    for field in args:
        for bad in (np.bool_(True), np.ma.masked, np.ma.array(1, mask=True), np.timedelta64(1, "D"),
                    np.datetime64("2025-01-01"), np.complex64(1), np.nan):
            with pytest.raises(ValueError, match=field):
                query({**args, field: bad})


def test_parity_checks_the_released_selection(parity):
    pd = pytest.importorskip("pandas")
    np = pytest.importorskip("numpy")
    query, load = parity
    table = pd.read_csv(builder.DATA / "offshore_operator_production.csv").rename(columns=str.upper)
    load.side_effect = None
    load.return_value = table
    args = dict(region="US Gulf", year=np.int32(2025), top_n=np.int32(1))
    assert query({**args, "operator": " bp exploration & production inc. "})["operators"][0]["rank"] == 2
    for operator in ("PRIO Tigris", "2x"):
        with pytest.raises(ValueError, match="operator"):
            query({**args, "operator": operator})
    load.return_value = table.drop(columns="GAS_MMCFD")
    with pytest.raises(ValueError, match="GAS_MMCFD"):
        query(args)
    load.return_value = table
    table.loc[table.YEAR == 2025, "GAS_MMCFD"] = np.nan
    with pytest.raises(ValueError, match="GAS_MMCFD"):
        query(args)
