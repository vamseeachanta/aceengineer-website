---
title: "Choosing a riser tubular wall for burst, collapse and tension"
description: "Size a steel riser wall under operating pressure, axial tension and empty-bore collapse. Compare two software screens based on API STD 2RD and DNV F201 on the same section."
draft: true
series: The Deckhand Chronicles
month: January 2027
---

# Choosing a riser tubular wall for burst, collapse and tension

## Executive summary

<!-- decision -->

**Carry 17.000 mm nominal wall into detailed design** if both riser screens must pass. The API STD 2RD model first passes at 17.000 mm and the DNV F201 model at 15.000 mm, a spread of 2.000 mm. At 16.000 mm, burst, collapse and a pull at zero pressure each pass. With 24 MPa internal overpressure, the same 2.8 MN pull takes the API pull-to-capacity ratio to 1.110, above the limit of 1.000. The next wall brings it down to 0.943.

<!-- /decision -->

This preliminary choice for a straight steel tube uses the software factors below. The DNV screen combines methods from different editions. The governing project code, purchase thickness and fitness for service are not established.

## Design basis

Consider a riser joint during operation and again after draining. The steel carries axial tension while the bore is pressurised. With the bore empty, the sea loads the wall from outside. Combining the two pressure extremes into a single differential would hide the empty-bore case.

The dimensions, material properties, deductions and loads in both tables are illustrative assumptions. Their suitability for a particular riser is not established.

<!-- inputs -->

- **Section.** A seamless tube has a 300 mm outside diameter. Trial nominal walls run from 10.000 to 25.000 mm in 1.000 mm steps. Availability at these sizes is not established.
- **Material.** Minimum yield and tensile strengths are 450 and 540 MPa. Young’s modulus is 207 GPa and Poisson’s ratio is 0.30. Temperature derating is zero.
- **Operation.** Internal pressure exceeds external pressure by 24 MPa. The input is that difference, with outside pressure set to zero. Effective tension is 2.8 MN. A separate pull at zero pressure isolates the axial effect.
- **Drained condition.** External pressure is 14 MPa above an empty bore at zero gauge pressure. Take zero effective tension in this idealised case. All cases have zero bending moment.

Deduct 10% of nominal wall for mill under-tolerance, then 2.000 mm for uniform loss. For example, 0.90 × 16.000 − 2.000 gives 12.400 mm of steel.

<!-- /inputs -->

Pass that remaining wall to both methods with further deductions set to zero. This common section isolates the calculation methods. A project review should apply the thickness definition for each limit state and derive its own load factors. Here both methods receive the same design actions, including already factored tension for DNV.

## Worked selection

Start with the thinnest candidate. Check burst in operation, collapse when drained, the isolated pull and the operating pressure with tension. Keep the first wall for which every unrounded index is at most 1.000. Repeat for the second method. For this exercise the selected wall must satisfy both.

<!-- checks -->

| Screen | Nominal (mm) | Remaining (mm) | Burst | Collapse | Pull alone | Pressure + pull |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| API | 16.000 | 12.400 | 0.780 | 0.960 | 0.694 | 1.110 |
| API | 17.000 | 13.300 | 0.725 | 0.830 | 0.649 | 0.943 |
| DNV | 14.000 | 10.600 | 0.860 | 1.086 | 0.282 | 0.870 |
| DNV | 15.000 | 11.500 | 0.790 | 0.711 | 0.203 | 0.738 |

<!-- /checks -->

*Table 1. The last rejected wall and first passing wall for each method. All four indices are dimensionless. Compare each with unity. The methods scale their indices differently.*

<!-- tension -->

At 16.000 mm the API screen leaves 2.522 MN of axial capacity at operating pressure. The demand is 2.8 MN. At 17.000 mm the capacity rises to 2.969 MN.

To check the thinner wall by hand, multiply the steel area by the yield strength. The yield pull is 5.042 MN. The characteristic burst pressure is 38.440 MPa. Method 1 leaves a fraction √(0.80² − (24/38.440)²) ≈ 0.5002 of the yield pull available. Dividing the applied pull by that reduced capacity gives 2.8 / 2.522 ≈ 1.110.

<!-- /tension -->

An independent check uses [Orcina’s API Method 1 equation](https://www.orcina.com/webhelp/OrcaFlex/Content/html/Codechecks%2CAPISTD2RD.htm). With no bending, square the burst and pull-alone indices, add them and take the square root. Using unrounded inputs gives **1.045 at 16.000 mm** and **0.973 at 17.000 mm**. Table 1 instead divides pull by the capacity left after pressure. Both forms cross unity at the same load.

Collapse sets the DNV wall. The thinner candidate fails when drained. External pressure can buckle a thin wall before the steel reaches yield. The elastic pressure varies with the cube of the wall-to-diameter ratio. Solving the [collapse equation](https://www.orcina.com/webhelp/OrcaFlex/Content/html/Codechecks%2CDNVOSF201.htm) for the smallest positive root gives 17.613 and 21.762 MPa at 14.000 and 15.000 mm nominal respectively. With no pull or bending, square the ratio of factored external pressure (1.15 × 1.14 × 14 MPa) to that resistance. This gives the two drained indices in Table 1.

## Sensitivity to the design basis

<!-- sensitivity -->

| One change from base | API (mm) | DNV (mm) | Larger wall (mm) |
| --- | ---: | ---: | ---: |
| Base case | 17.000 | 15.000 | 17.000 |
| Operating overpressure from 24 to 30 MPa | 19.000 | 15.000 | 19.000 |
| Drained external pressure from 14 to 20 MPa | 19.000 | 17.000 | 19.000 |
| Effective tension from 2.8 to 3.5 MN | 19.000 | 15.000 | 19.000 |
| Wall loss from 2.000 to 3.000 mm | 18.000 | 16.000 | 18.000 |
| Mill under-tolerance from 10.0% to 12.5% | 18.000 | 15.000 | 18.000 |
| Yield strength from 450 to 400 MPa | 18.000 | 15.000 | 18.000 |

<!-- /sensitivity -->

*Table 2. First passing nominal walls. Each row resets the other inputs to the base case. The last column gives the wall that passes both screens.*

Higher operating pressure and a larger pull each increase the required API wall through the same interaction. Raising external pressure instead moves the controlling API check to collapse. The same final thickness can call for different evidence. For operation, confirm the simultaneous pressure and pull. For collapse, establish how low bore pressure can fall during draining.

A change that leaves the DNV wall unchanged can still consume margin within a trial step. The spread measures the effect of these implementations, factors and wall increments. It gives no basis for switching the governing code.

## Calculation record and public sources

- [API STD 2RD implementation](https://github.com/vamseeachanta/digitalmodel/blob/d28bf0239fae441a7765cf08872ff8d55380aed7/src/digitalmodel/structural/analysis/wall_thickness_codes/api_std_2rd.py). For the [2013 edition](https://www.api.org/~/media/files/publications/whats%20new/2rd%20e2%20pa.pdf), Orcina describes logarithmic burst (§5.3.2), two collapse options (§5.3.3.1) and Method 1 (§5.4.3.2). The software uses a burst coefficient of 0.45 and the API RP 1111 blend of elastic and yield pressures. It uses 0.80 for burst and Method 1, and 0.60 for the separate collapse check. The applicability of those choices to a project load case is not established.
- [DNV F201 implementation](https://github.com/vamseeachanta/digitalmodel/blob/d28bf0239fae441a7765cf08872ff8d55380aed7/src/digitalmodel/structural/analysis/wall_thickness_codes/dnv_st_f201.py). The software labels containment as ST-F201 section 5. [DNV lists the January 2020 edition with an October 2021 amendment](https://www.dnv.com/energy/standards-guidelines/dnv-st-f201-riser-systems/). The precise containment clause and the use of 1.138 as a normal-class factor in that edition are not established by the public listing.
- **DNV interaction.** [Orcina’s references](https://www.orcina.com/webhelp/OrcaFlex/Content/html/Referencesandlinks.htm) identify OS-F201 (October 2010). Its section 5 D 500 load and resistance factor design equations are the basis for the [interaction calculation](https://github.com/vamseeachanta/digitalmodel/blob/d28bf0239fae441a7765cf08872ff8d55380aed7/src/digitalmodel/structural/pipe_capacity/custom/DNV_OS_F201/dnv_os_f201_lrfd_wsd.py). The interaction uses a normal-class factor of 1.14 and an implicit condition factor of 1.00. The pressure amplification factor of 1.00 applies only to containment. Both calculations use a material resistance factor of 1.15 and a strength multiplier of 0.96. It uses [F101 collapse resistance](https://github.com/vamseeachanta/digitalmodel/blob/d28bf0239fae441a7765cf08872ff8d55380aed7/src/digitalmodel/structural/analysis/wall_thickness_codes/dnv_st_f101.py) with 0.5% ovality and a [seamless fabrication factor](https://github.com/vamseeachanta/digitalmodel/blob/d28bf0239fae441a7765cf08872ff8d55380aed7/src/digitalmodel/structural/analysis/wall_thickness.py) of 1.00.
- **Containment cross-check.** [Keprate, Tables 6.6 and 6.7 and the bursting check](https://uis.brage.unit.no/uis-xmlui/bitstream/handle/11250/219655/Keprate_Arvind.pdf?isAllowed=y&sequence=1#page=98) gives 1.14 for normal class and 1.15 for ultimate limit state resistance under OS-F201 (2010). Substituting 1.14 for 1.138 in containment alone gives burst indices of **0.861 and 0.791** at 14.000 and 15.000 mm respectively. The first passing wall stays at 15.000 mm. Both tables retain the software defaults.
- **Independent check.** From the website repository, run `python3.12 -m pytest tests/python/test_tubular_wall.py`. The tests use millimetres, megapascals and newtons. They check the collapse polynomial at the required pressure and bracket its root using the displayed precision. They do not call the article script or digitalmodel.
- **Reproduction.** With the linked digitalmodel revision on the Python import path, run `python3.12 scripts/articles/tubular_wall.py --check` from the website repository. Omit `--check` to refresh the figures. The script calls `ApiStd2rdStrategy.run_checks` and `DnvStF201Strategy.run_checks` in metres, pascals and newtons. The factors above describe the software assumptions. Compliance with a project edition is not established.

## Continual improvement

First obtain coincident pressure, effective tension and bending histories at the same riser station, including evacuation. Recheck the rejected and selected walls with those combinations. Record any change in the controlling case.

Next replace the assumed section with mill thickness and ovality records and a documented loss allowance. Check available sizes, connections and fatigue before specifying a tube. At each revision, retain the input source, engine revision, first passing wall and reason the adjacent thinner wall failed. Repeat the hand check when the controlling case changes.
