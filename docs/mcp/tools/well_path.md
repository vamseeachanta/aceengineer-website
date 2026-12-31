# `well_path`

`well_path` returns true vertical depth, north, east, vertical section and dogleg severity at each station of a directional survey by the minimum-curvature method, with the largest dogleg severity and its depth, the total vertical depth and the horizontal displacement. It is a port of digitalmodel `well.wellpath.workflow.minimum_curvature_survey` (digitalmodel #9332 and #9336; aceengineer-website #767).

Prompt:

> A well is vertical to 500 m, builds at a constant rate to 30 deg inclination at azimuth 90 deg by 800 m, turns to azimuth 120 deg by 1,100 m holding 30 deg and holds to 2,000 m. Give TVD, north, east, the vertical section on azimuth 100 deg and the dogleg severity per 30 m at each station.

All lengths must be in metres. Convert measured depths, tie-in coordinates and the dogleg course length before calling the tool. For surveys in feet, multiply by [0.3048 m/ft](https://www.nist.gov/pml/us-surveyfoot/revised-unit-conversion-factors). A 100 ft course is 30.48 m.

Arguments:

```json
{
  "survey": [
    {
      "measured_depth_m": 0,
      "inclination_deg": 0,
      "azimuth_deg": 0
    },
    {
      "measured_depth_m": 500,
      "inclination_deg": 0,
      "azimuth_deg": 90
    },
    {
      "measured_depth_m": 800,
      "inclination_deg": 30,
      "azimuth_deg": 90
    },
    {
      "measured_depth_m": 1100,
      "inclination_deg": 30,
      "azimuth_deg": 120
    },
    {
      "measured_depth_m": 2000,
      "inclination_deg": 30,
      "azimuth_deg": 120
    }
  ],
  "vertical_section_azimuth_deg": 100
}
```

Result (digitalmodel main, the golden case):

```json
{
  "stations": [
    {
      "measured_depth_m": 0.0,
      "inclination_deg": 0.0,
      "azimuth_deg": 0.0,
      "tvd_m": 0.0,
      "north_m": 0.0,
      "east_m": 0.0,
      "vertical_section_m": 0.0,
      "dls_deg_per_course": 0.0
    },
    {
      "measured_depth_m": 500.0,
      "inclination_deg": 0.0,
      "azimuth_deg": 90.0,
      "tvd_m": 500.0,
      "north_m": 0.0,
      "east_m": 0.0,
      "vertical_section_m": 0.0,
      "dls_deg_per_course": 0.0
    },
    {
      "measured_depth_m": 800.0,
      "inclination_deg": 30.0,
      "azimuth_deg": 90.0,
      "tvd_m": 786.4788975654117,
      "north_m": 4.700303975165923e-15,
      "east_m": 76.76178925121035,
      "vertical_section_m": 75.59560518968112,
      "dls_deg_per_course": 2.999999999999999
    },
    {
      "measured_depth_m": 1100.0,
      "inclination_deg": 30.0,
      "azimuth_deg": 120.0,
      "tvd_m": 1047.7548978921689,
      "north_m": -37.71194228036046,
      "east_m": 217.50467389362058,
      "vertical_section_m": 220.74889922009461,
      "dls_deg_per_course": 1.48709444522637
    },
    {
      "measured_depth_m": 2000.0,
      "inclination_deg": 30.0,
      "azimuth_deg": 120.0,
      "tvd_m": 1827.1777612981637,
      "north_m": -262.71194228036035,
      "east_m": 607.2161055966179,
      "vertical_section_m": 643.6105785737533,
      "dls_deg_per_course": 0.0
    }
  ],
  "max_dls_deg_per_course": 2.999999999999999,
  "max_dls_measured_depth_m": 800.0,
  "total_tvd_m": 1827.1777612981637,
  "horizontal_displacement_m": 661.610885273695,
  "dls_course_length_m": 30.0,
  "vertical_section_azimuth_deg": 100.0
}
```

In round figures: true vertical depth 1827.2 m and horizontal displacement 661.6 m at 2,000 m measured depth; the largest dogleg severity is 3.00 deg per 30 m, first reached at 800 m (the build).

Checks, by hand in `tests/js/mcp-tool-well-path.test.js`: USGS WRI 83-4275 (Kierstein 1984), Example 2, p. 21, five stations converted to metres. The printed 400 ft row transposes departure and latitude (35.38 ft and 97.35 ft); the test uses 97.35 ft east and 35.38 ft north. With that correction the tool agrees to 0.01 ft in TVD, departure and latitude at every station (largest difference 0.0068 ft). A constant build from vertical to 60 deg over 600 m gives TVD = R sin 60 = 496.193 m and displacement R (1 - cos 60) = 286.479 m with R = 600 / (pi/3), and 3 deg per 30 m. A turn from azimuth 0 to 90 deg at 90 deg inclination over 300 pi/2 m gives 300 m north and 300 m east at constant TVD. A dogleg of zero and one of 1e-9 deg give the straight-line answer.

Method: minimum curvature (USGS WRI 83-4275, equations 1 to 5): a circular arc between stations, each interval scaled by the ratio factor RF = (2/D) tan(D/2) of its dogleg D. Dogleg severity is D per `dls_course_length_m`; vertical section is the horizontal position projected on `vertical_section_azimuth_deg`.

Limits: no position uncertainty (error model) and no anti-collision check; azimuths are used as given (grid and magnetic corrections are the user's). Depths must increase, inclination stays within 0 to 180 deg, and a dogleg of 180 deg between two stations is refused: add intermediate stations.
