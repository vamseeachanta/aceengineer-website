# `mooring_chain_mbl`

`mooring_chain_mbl` returns the class minimum breaking load (MBL) and proof load of offshore mooring chain in kN, from MBL = k_b d² (44 − 0.08 d) and proof load = k_p d² (44 − 0.08 d), d in mm (IACS UR W22 Rev.6, June 2016, clause 3.2.7.1, Table 5). Supply `grade` (R3, R3S, R4, R4S or R5), `diameter_mm` (50 to 222 mm) and `link_type` (`stud-link` or `studless`). The constants are those of the worldenergydata curated table `data/modules/subsea/curated/mooring_components.csv`, which holds the class formula next to each row; the rows round the loads to whole kN, the tool does not. R6 is refused: the table holds no R6 row. The loads are class minimums of new chain, not a maker's rating, with no wear, corrosion or fatigue allowance and no safety factor. No mass per metre is given.

Prompt:

> What are the class minimum breaking load and proof load of 120 mm R4 studless mooring chain?

Arguments:

```json
{
  "grade": "R4",
  "diameter_mm": 120,
  "link_type": "studless"
}
```

Result:

```json
{
  "mbl_kn": 13572.864000000001,
  "proof_load_kn": 9510.911999999998,
  "proof_to_mbl_ratio": 0.7007299270072991,
  "mbl_formula": "0.0274*d^2*(44-0.08*d)",
  "proof_formula": "0.0192*d^2*(44-0.08*d)",
  "mbl_constant": 0.0274,
  "proof_constant": 0.0192,
  "grade": "R4",
  "link_type": "studless",
  "clause": "IACS UR W22 Rev.6 (June 2016), clause 3.2.7.1, Table 5"
}
```

Check: 0.0274 × 120² × (44 − 0.08 × 120) = 0.0274 × 14,400 × 34.4 = 13,572.864 kN, against the table row MC-CH-R4-SL-120 of 13,573 kN; 0.0192 × 14,400 × 34.4 = 9,510.912 kN, against 9,511 kN.
