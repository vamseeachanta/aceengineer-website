'use strict';

// Issue #374: current edition of each standard the tools cite, as printed on the
// publisher's public page on the date in `checked`. A null edition means that no
// publisher page could be read: the later edition was not checked. This table says
// what the publisher lists today. It does not say that a tool follows that edition.
const PUBLISHER_EDITIONS = {
  'API RP 1111': {
    edition: '5th edition, September 2015, reaffirmed April 2026',
    url: 'https://www.apiwebstore.org/standards/1111', checked: '2026-12-19',
  },
  'API RP 2GEO': {
    edition: '2nd edition, August 2026',
    url: 'https://www.apiwebstore.org/standards/2GEO', checked: '2026-12-19',
  },
  'API STD 650': {
    edition: '14th edition, August 2025',
    url: 'https://www.apiwebstore.org/standards/650', checked: '2026-12-19',
  },
  'ASME B31.1': {
    edition: '2026',
    url: 'https://www.asme.org/codes-standards/find-codes-standards/b31-1-power-piping', checked: '2026-12-19',
  },
  'ASME B31.3': {
    edition: '2024',
    url: 'https://www.asme.org/codes-standards/find-codes-standards/b31-3-process-piping', checked: '2026-12-19',
  },
  'ASME B31.4': {
    edition: '2025',
    url: 'https://www.asme.org/codes-standards/find-codes-standards/b31-4-pipeline-transportation-systems-liquids-slurries',
    checked: '2026-12-19',
  },
  'ASME B31.8': {
    edition: '2025',
    url: 'https://www.asme.org/codes-standards/find-codes-standards/b31-8-gas-transmission-distribution-piping-systems',
    checked: '2026-12-19',
  },
  'DNV-OS-C301': { edition: null },
  'DNV-RP-B401': {
    edition: '2021-05',
    url: 'https://www.dnv.com/energy/standards-guidelines/dnv-rp-b401-cathodic-protection-design/', checked: '2026-12-19',
  },
  'DNV-RP-C203': {
    edition: '2024-10, amended 2025-10',
    url: 'https://www.dnv.com/energy/standards-guidelines/dnv-rp-c203-fatigue-design-of-offshore-steel-structures/',
    checked: '2026-12-19',
  },
  'DNV-RP-C205': {
    edition: '2025-04, amended 2026-03',
    url: 'https://www.dnv.com/energy/standards-guidelines/dnv-rp-c205-environmental-conditions-and-environmental-loads/',
    checked: '2026-12-19',
  },
  'DNV-RP-C212': {
    edition: '2026-09',
    url: 'https://www.dnv.com/energy/standards-guidelines/dnv-rp-c212-offshore-soil-mechanics-and-geotechnical-engineering/',
    checked: '2026-12-19',
  },
  'DNV-RP-F101': {
    edition: '2019-09, amended 2025-09',
    url: 'https://www.dnv.com/energy/standards-guidelines/dnv-rp-f101-corroded-pipelines/', checked: '2026-12-19',
  },
  'DNV-RP-F109': {
    edition: '2021-05, amended 2025-09',
    url: 'https://www.dnv.com/energy/standards-guidelines/dnv-rp-f109-on-bottom-stability-design-of-submarine-pipelines/',
    checked: '2026-12-19',
  },
  'DNV-RP-H103': { edition: null },
  'DNV-ST-F101': {
    edition: '2021-08, amended 2021-12',
    url: 'https://www.dnv.com/energy/standards-guidelines/dnv-st-f101-submarine-pipeline-systems/', checked: '2026-12-19',
  },
  'DNV-ST-N001': {
    edition: '2023-12',
    url: 'https://www.dnv.com/energy/standards-guidelines/dnv-st-n001-marine-operations-and-marine-warranty/',
    checked: '2026-12-19',
  },
  'PIANC WG33': { edition: null },
};

module.exports = { PUBLISHER_EDITIONS };
