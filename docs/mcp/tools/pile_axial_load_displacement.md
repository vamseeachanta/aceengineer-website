# `pile_axial_load_displacement`

`pile_axial_load_displacement` traces the axial load-displacement curve of a single pile in static compression. Sand uses the legacy linear t-z spring in digitalmodel. Friction rises to tmax at 2.54 mm and stays constant. The API RP 2GEO Sec. 8.4 attribution is assumed, not checked, for clay t-z and tip Q-z only. Clay reaches tmax at 0.01 D and a residual ratio of 0.70 to 0.90 at 0.02 D. The tip reaches q A at 0.1 D.

The digitalmodel load-transfer march starts at the tip and adds the friction and elastic shortening of each element. Each layer has equal elements no longer than 0.5 m or 0.1/λ, whichever is smaller. Here λ = sqrt(k π D / EA) and k is the initial t-z slope. The tool refuses piles that need more than 3,000 elements.

The tool reports 40 points at tip displacements spaced logarithmically from 1e-4 D to 0.1 D. It refines local peaks between samples and bisects the tip displacement on the first rising branch that reaches `head_load_kn`. Bisection stops when the bracket width falls to 1e-13 of its upper bound or after 200 steps. A load above the refined peak and a load the search cannot match within 1e-9 relative error both return `not established` with a null head displacement. The warning distinguishes the two cases.

The caller supplies tmax and q. The inputs below are made up.

Prompt:

> A pile of 1.2 m diameter with an axial stiffness EA of 15,000,000 kN has 5 m of clay with a peak unit shaft friction of 15 kPa over 10 m of clay at 35 kPa, both with a residual ratio of 0.8, over 10 m of sand at 60 kPa. The unit end bearing is 3,000 kPa on 1.131 m². Trace the load-displacement curve and give the head settlement at 5,000 kN.

Arguments:

```json
{
  "ea_kn": 15000000,
  "diameter_m": 1.2,
  "tip_area_m2": 1.131,
  "end_bearing_kpa": 3000,
  "layers": [
    {
      "thickness_m": 5,
      "soil_type": "clay",
      "tmax_kpa": 15,
      "residual_ratio": 0.8
    },
    {
      "thickness_m": 10,
      "soil_type": "clay",
      "tmax_kpa": 35,
      "residual_ratio": 0.8
    },
    {
      "thickness_m": 10,
      "soil_type": "sand",
      "tmax_kpa": 60
    }
  ],
  "head_load_kn": 5000
}
```

Result:

```json
{
  "peak_head_load_kn": 6936.716513249283,
  "element_count": 50,
  "points": [
    {
      "tip_displacement_m": 0.00012,
      "tip_kn": 42.41250000000001,
      "shaft_kn": 198.66797254356223,
      "head_load_kn": 241.08047254356222,
      "mudline_displacement_m": 0.00039760723553524454,
      "head_displacement_m": 0.00039760723553524454
    },
    {
      "tip_displacement_m": 0.00014325319700573243,
      "tip_kn": 50.63105181671356,
      "shaft_kn": 237.1651850792696,
      "head_load_kn": 287.7962368959832,
      "mudline_displacement_m": 0.0004746542303586252,
      "head_displacement_m": 0.0004746542303586252
    },
    {
      "tip_displacement_m": 0.00017101232043635972,
      "tip_kn": 60.44216700422589,
      "shaft_kn": 283.1222581755131,
      "head_load_kn": 343.564425179739,
      "mudline_displacement_m": 0.0005666311330930697,
      "head_displacement_m": 0.0005666311330930697
    },
    {
      "tip_displacement_m": 0.0002041505135823107,
      "tip_kn": 72.15444714424794,
      "shaft_kn": 337.9847385593718,
      "head_load_kn": 410.1391857036197,
      "mudline_displacement_m": 0.0006764310111546908,
      "head_displacement_m": 0.0006764310111546908
    },
    {
      "tip_displacement_m": 0.00024371011450856816,
      "tip_kn": 86.13629359662207,
      "shaft_kn": 403.47828614813835,
      "head_load_kn": 489.6145797447604,
      "mudline_displacement_m": 0.0008075075408477467,
      "head_displacement_m": 0.0008075075408477467
    },
    {
      "tip_displacement_m": 0.00029093544204987937,
      "tip_kn": 102.82749529950425,
      "shaft_kn": 481.66295344262153,
      "head_load_kn": 584.4904487421256,
      "mudline_displacement_m": 0.0009639836402723071,
      "head_displacement_m": 0.0009639836402723071
    },
    {
      "tip_displacement_m": 0.0003473119349660102,
      "tip_kn": 122.75306201454926,
      "shaft_kn": 574.9979829989899,
      "head_load_kn": 697.7510450135389,
      "mudline_displacement_m": 0.0011507811527519322,
      "head_displacement_m": 0.0011507811527519322
    },
    {
      "tip_displacement_m": 0.0004146128753510662,
      "tip_kn": 146.53973813189248,
      "shaft_kn": 686.4191611371082,
      "head_load_kn": 832.9588992690009,
      "mudline_displacement_m": 0.0013737756598804695,
      "head_displacement_m": 0.0013737756598804695
    },
    {
      "tip_displacement_m": 0.0004949551659481623,
      "tip_kn": 174.93571646480362,
      "shaft_kn": 819.4311609906983,
      "head_load_kn": 994.3668774555019,
      "mudline_displacement_m": 0.0016399812937211414,
      "head_displacement_m": 0.0016399812937211414
    },
    {
      "tip_displacement_m": 0.0005908659158048089,
      "tip_kn": 208.83417211726217,
      "shaft_kn": 978.1947313057497,
      "head_load_kn": 1187.028903423012,
      "mudline_displacement_m": 0.001957770977156623,
      "head_displacement_m": 0.001957770977156623
    },
    {
      "tip_displacement_m": 0.0007053619286729894,
      "tip_kn": 249.3013566653597,
      "shaft_kn": 1165.3706198221146,
      "head_load_kn": 1414.671976487474,
      "mudline_displacement_m": 0.0023368982712347235,
      "head_displacement_m": 0.0023368982712347235
    },
    {
      "tip_displacement_m": 0.0008420445944044595,
      "tip_kn": 297.61013633482617,
      "shaft_kn": 1383.3666036488505,
      "head_load_kn": 1680.9767399836771,
      "mudline_displacement_m": 0.0027877043851393165,
      "head_displacement_m": 0.0027877043851393165
    },
    {
      "tip_displacement_m": 0.001005213168081951,
      "tip_kn": 355.2800290939646,
      "shaft_kn": 1635.6306263090473,
      "head_load_kn": 1990.910655403012,
      "mudline_displacement_m": 0.003321589464884514,
      "head_displacement_m": 0.003321589464884514
    },
    {
      "tip_displacement_m": 0.0012,
      "tip_kn": 424.12499999999994,
      "shaft_kn": 1929.0165827309534,
      "head_load_kn": 2353.1415827309534,
      "mudline_displacement_m": 0.003953329198492368,
      "head_displacement_m": 0.003953329198492368
    },
    {
      "tip_displacement_m": 0.0014325319700573234,
      "tip_kn": 506.3105181671353,
      "shaft_kn": 2270.846723293555,
      "head_load_kn": 2777.157241460691,
      "mudline_displacement_m": 0.004703039529461513,
      "head_displacement_m": 0.004703039529461513
    },
    {
      "tip_displacement_m": 0.0017101232043635973,
      "tip_kn": 604.4216700422589,
      "shaft_kn": 2663.893838454011,
      "head_load_kn": 3268.3155084962686,
      "mudline_displacement_m": 0.005588320956604292,
      "head_displacement_m": 0.005588320956604292
    },
    {
      "tip_displacement_m": 0.002041505135823107,
      "tip_kn": 721.5444714424794,
      "shaft_kn": 3013.7992104572686,
      "head_load_kn": 3735.343681899748,
      "mudline_displacement_m": 0.006523891123849267,
      "head_displacement_m": 0.006523891123849267
    },
    {
      "tip_displacement_m": 0.0024371011450856827,
      "tip_kn": 850.6341701756766,
      "shaft_kn": 3244.5693792886655,
      "head_load_kn": 4095.2035494643424,
      "mudline_displacement_m": 0.007400164829366419,
      "head_displacement_m": 0.007400164829366419
    },
    {
      "tip_displacement_m": 0.002909354420498794,
      "tip_kn": 880.9818096354622,
      "shaft_kn": 3316.4214024449134,
      "head_load_kn": 4197.403212080377,
      "mudline_displacement_m": 0.007972778924141683,
      "head_displacement_m": 0.007972778924141683
    },
    {
      "tip_displacement_m": 0.0034731193496601,
      "tip_kn": 917.2101127537258,
      "shaft_kn": 3389.696803190201,
      "head_load_kn": 4306.906915943929,
      "mudline_displacement_m": 0.008640756906386604,
      "head_displacement_m": 0.008640756906386604
    },
    {
      "tip_displacement_m": 0.004146128753510663,
      "tip_kn": 960.4586147852591,
      "shaft_kn": 3470.7518551714834,
      "head_load_kn": 4431.210469956743,
      "mudline_displacement_m": 0.009435298423014387,
      "head_displacement_m": 0.009435298423014387
    },
    {
      "tip_displacement_m": 0.004949551659481623,
      "tip_kn": 1012.0876662996429,
      "shaft_kn": 3557.2208865848884,
      "head_load_kn": 4569.308552884531,
      "mudline_displacement_m": 0.01037768253824527,
      "head_displacement_m": 0.01037768253824527
    },
    {
      "tip_displacement_m": 0.005908659158048087,
      "tip_kn": 1073.7212220313857,
      "shaft_kn": 3645.7469652144932,
      "head_load_kn": 4719.4681872458805,
      "mudline_displacement_m": 0.011492169351200449,
      "head_displacement_m": 0.011492169351200449
    },
    {
      "tip_displacement_m": 0.007053619286729895,
      "tip_kn": 1147.2979212097448,
      "shaft_kn": 3738.3749613961295,
      "head_load_kn": 4885.6728826058725,
      "mudline_displacement_m": 0.012817094297699451,
      "head_displacement_m": 0.012817094297699451
    },
    {
      "tip_displacement_m": 0.008420445944044595,
      "tip_kn": 1235.1320660633203,
      "shaft_kn": 3811.524551283678,
      "head_load_kn": 5046.656617346998,
      "mudline_displacement_m": 0.014384043850505889,
      "head_displacement_m": 0.014384043850505889
    },
    {
      "tip_displacement_m": 0.010052131680819504,
      "tip_kn": 1339.9864165344807,
      "shaft_kn": 3823.9232976387298,
      "head_load_kn": 5163.90971417321,
      "mudline_displacement_m": 0.016212503324968146,
      "head_displacement_m": 0.016212503324968146
    },
    {
      "tip_displacement_m": 0.012,
      "tip_kn": 1465.159090909091,
      "shaft_kn": 3769.85275525825,
      "head_load_kn": 5235.01184616734,
      "mudline_displacement_m": 0.01833843419725963,
      "head_displacement_m": 0.01833843419725963
    },
    {
      "tip_displacement_m": 0.014325319700573243,
      "tip_kn": 1614.5873057584283,
      "shaft_kn": 3703.678431216201,
      "head_load_kn": 5318.2657369746275,
      "mudline_displacement_m": 0.020874729798349468,
      "head_displacement_m": 0.020874729798349468
    },
    {
      "tip_displacement_m": 0.017101232043635974,
      "tip_kn": 1733.092531063627,
      "shaft_kn": 3626.4154688172584,
      "head_load_kn": 5359.507999880884,
      "mudline_displacement_m": 0.02380359785007351,
      "head_displacement_m": 0.02380359785007351
    },
    {
      "tip_displacement_m": 0.02041505135823107,
      "tip_kn": 1813.8668768568823,
      "shaft_kn": 3553.8516188475833,
      "head_load_kn": 5367.718495704463,
      "mudline_displacement_m": 0.027204372335976813,
      "head_displacement_m": 0.027204372335976813
    },
    {
      "tip_displacement_m": 0.024371011450856815,
      "tip_kn": 1910.293404114635,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 5454.009917363917,
      "mudline_displacement_m": 0.03131217860474126,
      "head_displacement_m": 0.03131217860474126
    },
    {
      "tip_displacement_m": 0.02909354420498794,
      "tip_kn": 2025.405139996581,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 5569.121653245864,
      "mudline_displacement_m": 0.03622656425200897,
      "head_displacement_m": 0.03622656425200897
    },
    {
      "tip_displacement_m": 0.03473119349660102,
      "tip_kn": 2162.82284147965,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 5706.539354728932,
      "mudline_displacement_m": 0.042093243046093826,
      "head_displacement_m": 0.042093243046093826
    },
    {
      "tip_displacement_m": 0.04146128753510662,
      "tip_kn": 2326.868883668224,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 5870.585396917507,
      "mudline_displacement_m": 0.04909674715491371,
      "head_displacement_m": 0.04909674715491371
    },
    {
      "tip_displacement_m": 0.04949551659481623,
      "tip_kn": 2522.7032169986455,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 6066.419730247928,
      "mudline_displacement_m": 0.05745736677017403,
      "head_displacement_m": 0.05745736677017403
    },
    {
      "tip_displacement_m": 0.05908659158048089,
      "tip_kn": 2663.595182389402,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 6207.311695638685,
      "mudline_displacement_m": 0.0672832616981566,
      "head_displacement_m": 0.0672832616981566
    },
    {
      "tip_displacement_m": 0.07053619286729894,
      "tip_kn": 2820.2423483820376,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 6363.95886163132,
      "mudline_displacement_m": 0.07899394159496238,
      "head_displacement_m": 0.07899394159496238
    },
    {
      "tip_displacement_m": 0.08420445944044595,
      "tip_kn": 3007.244076134811,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 6550.9605893840935,
      "mudline_displacement_m": 0.09297387771436404,
      "head_displacement_m": 0.09297387771436404
    },
    {
      "tip_displacement_m": 0.10052131680819498,
      "tip_kn": 3189.014901019153,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 6732.731414268435,
      "mudline_displacement_m": 0.1095936864569203,
      "head_displacement_m": 0.1095936864569203
    },
    {
      "tip_displacement_m": 0.12,
      "tip_kn": 3393,
      "shaft_kn": 3543.716513249291,
      "head_load_kn": 6936.716513249283,
      "mudline_displacement_m": 0.12941234481369338,
      "head_displacement_m": 0.12941234481369338
    }
  ],
  "at_head_load": {
    "status": "established",
    "head_load_kn": 5000.00000000006,
    "head_displacement_m": 0.013873147344295145,
    "tip_displacement_m": 0.007972252312136635,
    "tip_kn": 1206.3305321037803,
    "shaft_kn": 3793.669467896279,
    "mudline_displacement_m": 0.013873147344295145
  }
}
```

Warning: The traced head load decreases as the clay t-z springs soften to the residual ratio beyond 0.01 D.

The 25 m pile has 50 elements of 0.5 m. Under 5,000 kN the tip moves 0.007972 m (0.00664 D), so the tip carries 1,206.331 kN on the Q-z curve and the shaft carries 3,793.669 kN; the head settles 0.013873 m. The peak traced head load is 6,936.717 kN, at the last point (tip displacement 0.1 D): the clay shaft is at its residual, 0.8 x π x 1.2 x (5 x 15 + 10 x 35) = 1,281.770 kN, the sand shaft is fully mobilised, π x 1.2 x 10 x 60 = 2,261.947 kN, and the tip carries q A = 3,393.000 kN. It is below the sum of the peak shaft friction (3,864.159 kN) and q A because the clay has softened before the tip is fully mobilised.

## Continual improvement

Extend the comparison with digitalmodel to compressible piles that need shorter elements, including loads that barely move the tip.
