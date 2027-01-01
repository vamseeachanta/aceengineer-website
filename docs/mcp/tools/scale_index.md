# `scale_index`

`scale_index` returns the saturation index SI = log10(IAP / Ksp_cond) of calcite, gypsum, hemihydrate, anhydrite, barite, celestite and halite for one produced or mixed water at one temperature and pressure. SI above 0 marks a scaling tendency; it is not an amount of scale. A family whose ion pair is absent has no index (`null`), and a warning names it.

The form is a conditional-solubility framework that digitalmodel attributes to Oddo and Tomson (1994), SPE Production & Facilities 9(1), SPE-21710-PA. This attribution is assumed: the paper's equations were not compared. The coefficients are the digitalmodel defaults. The carbonate and barite temperature terms are fitted to the USGS PHREEQC databases over 77-302 °F. The other terms are constructed to be physically consistent. digitalmodel records that none of them are the values printed in the paper. Calibrate them against trusted data before any quantitative use. The tool does not take a coefficient override.

## Inputs

- `temperature_f` from 32 to 400 °F and `pressure_psia` above 0 and at most 30,000 psia. Outside 77-302 °F a warning says the carbonate and barite temperature terms are extrapolated.
- Ion concentrations `na_mg_l`, `k_mg_l`, `mg_mg_l`, `ca_mg_l`, `sr_mg_l`, `ba_mg_l`, `fe_mg_l`, `cl_mg_l`, `so4_mg_l` and `hco3_mg_l` from 0 to 400,000 mg/L; an omitted ion is 0. `hco3_mg_l` is the bicarbonate alkalinity as mg/L HCO3-.
- `tds_mg_l`, else the sum of the ions. A given TDS below 0.95 of the dried residue of the listed ions is refused by name. The residue counts each ion in full except bicarbonate, which dries to carbonate (2 HCO3- → CO3²- + CO2 + H2O), so 60.008 / (2 × 61.016) = 0.49174 of its mass stays. The 5 % allowance for rounding and analytical error is our own choice. Example: 126,445 mg/L Na and 194,991.5 mg/L Cl give a floor of 0.95 × 321,436.5 = 305,364.7 mg/L, so `tds_mg_l: 0` is refused.
- Calcite needs `co2_mole_fraction_gas` above 0 (gas-CO2 route, in-situ pH from CO2 partitioning) or a measured `ph` from 0 to 14 (measured-pH route). With neither, the call is refused.
- `density_g_ml`, else the McCain correlation from TDS (Tomaszewska and Pajak, 2012, eq. 3). The water mass, density minus TDS/1e6, must be in (0, 1.05] kg/L.

## Method

The tool ports `saturation_indices` from digitalmodel `production_chemistry.scale_si`. Ionic strength is 0.5 sum(m z²) in mol/L. Each conditional constant is a0 + a_t T + a_t2 T² + a_t3 T³ + a_p P + a_sqrt_i √I + a_i I. For the sulfates and halite that polynomial is pKsp_cond = −log10(Ksp_cond), so SI = log10(IAP) + pKsp_cond (`pk_cond` in the result). For barite in the hand check below it is 9.71978, so Ksp_cond = 10^−9.71978 = 1.906 × 10⁻¹⁰. Calcite has two constants of the same form. When `co2_mole_fraction_gas` is above 0, SI = log10([Ca][HCO3]² / fCO2) + K_co2 with fCO2 = y_CO2 P, and the in-situ pH is log10([HCO3] / fCO2) + K_pH. Otherwise the measured pH is required and SI = log10([Ca][HCO3]) + pH − K_ph. mol/L stands for molality except for halite, which uses mol/kg water. The composition is held fixed (no precipitation), and the CO2 fugacity coefficient is 1. The report's answer names only the families that have an index; with none it says that no family could be assessed. The tool omits `si_profile`, `mix_brines` and `mixing_sweep`.

## Hand calculation

Prompt:

> A formation water at 200 degF and 3000 psia carries 30000 mg/L sodium, 500 mg/L potassium, 400 mg/L magnesium, 3000 mg/L calcium, 300 mg/L strontium, 200 mg/L barium, 52000 mg/L chloride, 50 mg/L sulfate and 800 mg/L bicarbonate. The associated gas holds a carbon dioxide mole fraction of 0.02. Which scales are supersaturated?

Arguments:

```json
{
  "temperature_f": 200,
  "pressure_psia": 3000,
  "na_mg_l": 30000,
  "k_mg_l": 500,
  "mg_mg_l": 400,
  "ca_mg_l": 3000,
  "sr_mg_l": 300,
  "ba_mg_l": 200,
  "cl_mg_l": 52000,
  "so4_mg_l": 50,
  "hco3_mg_l": 800,
  "co2_mole_fraction_gas": 0.02
}
```

Result:

```json
{
  "ionic_strength_mol_l": 1.5921973679836987,
  "tds_mg_l": 87250,
  "solution_density_g_ml": 1.0586828835285675,
  "water_kg_per_l": 0.9714328835285675,
  "calcite_route": "gas_co2",
  "f_co2_psia": 60,
  "estimated_ph": 5.672104466515006,
  "families": [
    {
      "family": "calcite",
      "si": -0.11508694010913878,
      "log10_iap": -6.668643529378545,
      "pk_cond": 6.553556589269406
    },
    {
      "family": "gypsum",
      "si": -2.188913972790514,
      "log10_iap": -4.409357364184398,
      "pk_cond": 2.2204433913938844
    },
    {
      "family": "hemihydrate",
      "si": -1.8869139727905142,
      "log10_iap": -4.409357364184398,
      "pk_cond": 2.522443391393884
    },
    {
      "family": "anhydrite",
      "si": -1.5259139727905136,
      "log10_iap": -4.409357364184398,
      "pk_cond": 2.8834433913938846
    },
    {
      "family": "barite",
      "si": 0.9041448763828797,
      "log10_iap": -6.1202985150110045,
      "pk_cond": 7.024443391393884
    },
    {
      "family": "celestite",
      "si": -1.210611180695535,
      "log10_iap": -5.749054572089419,
      "pk_cond": 4.5384433913938835
    },
    {
      "family": "halite",
      "si": -1.2938929645633186,
      "log10_iap": 0.3071070354366814,
      "pk_cond": -1.601
    }
  ]
}
```

Warning: the coefficients are the engine defaults: the carbonate and barite temperature terms are fitted to the USGS PHREEQC databases over 77-302 degF; the other terms are constructed to be physically consistent and are not the values printed by Oddo and Tomson (1994); calibrate them against trusted data before any quantitative use

Warning: mol/L is used as molality for every family but halite; the composition is held fixed (no precipitation); fugacity coefficient of CO2 = 1

Hand check (parity case 2: 10 mg/L Ca, 10 mg/L Ba, 100 mg/L SO4, 100 mg/L HCO3, pH 7, 77 °F, 14.7 psia): I = 0.5 (4 × 10/40.078 + 4 × 10/137.327 + 4 × 100/96.06 + 100/61.016) / 1000 = 0.0035462 mol/L. Barite pK = 10.618 − 0.010597 × 77 + 2.541e-5 × 77² − 5e-5 × 14.7 − 4 √I + 1.7 I = 9.71978. log10(Ba × SO4) = −7.12030, so SI = 2.59948. This checks the arithmetic with the default coefficients, not the coefficients.

## Continual improvement

Pin a published worked example with its source and locator, and calibrated coefficients, before the results are used quantitatively.
