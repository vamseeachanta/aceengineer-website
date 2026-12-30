"""An incomplete OGOR-A download must not replace either zero-production file."""

import json
import sys
import zipfile
from pathlib import Path

import pytest


@pytest.mark.parametrize("months", [["202701"], [f"2026{m:02}" for m in range(1, 10) if m != 2]])
def test_missing_month_preserves_both_files(tmp_path, monkeypatch, months):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "scripts/mcp"))
    import build_bsee_zero_records as builder

    monkeypatch.setattr(builder, "DATA", tmp_path)
    monkeypatch.setattr(sys, "argv", ["build", "--files", str(tmp_path), "--out", str(tmp_path),
                                      "--retrieved", "2026-12-19T18:34:07Z"])
    name = "ogoradelimit.zip"
    source = {"file": name, "first_month": "202601", "last_month": "202609", "source_url": name}
    table = {"years": {"2026": source}, "publisher": "BSEE", "licence": "public"}
    (tmp_path / "bsee_annual_production.json").write_text(json.dumps(table))
    (tmp_path / "bsee_annual_production.csv").write_text("lease,field,year\n")

    def download(dates):
        with zipfile.ZipFile(tmp_path / name, "w") as archive:
            archive.writestr("records.txt", "".join(f"00062,,{m},,,0,0,0,,,,,,SS087\n" for m in dates))

    download([f"2026{m:02}" for m in range(1, 11)])
    builder.main()
    csv = tmp_path / "bsee_zero_production.csv"
    meta = tmp_path / "bsee_zero_production.json"
    before = csv.read_bytes(), meta.read_bytes()
    assert b"00062,SS087,2026,9\n" in before[0]

    download(months)
    with pytest.raises(SystemExit, match="202602"):
        builder.main()
    assert (csv.read_bytes(), meta.read_bytes()) == before
