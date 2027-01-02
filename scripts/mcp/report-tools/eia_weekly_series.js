'use strict';

// Report entries for eia_weekly_series (format in README.md). series, unit, start_date, end_date, value and
// retrieved_utc use the shared entries.
module.exports = {
  labels: {
    feed: ['EIA weekly feed', '—', '—'],
    series_name: ['EIA series name', '—', '—'],
    covered: ['Weeks held for the series', '—', '—'],
    first_week_ending: ['First week held', '—', '—'],
    last_week_ending: ['Last week held', '—', '—'],
    n_weeks: ['Number of weeks with a value', 'n', '—'],
    weeks: ['Published value per week', '—', '—'],
    week_ending: ['Week ending (EIA)', '—', '—'],
    weeks_without_value: ['Weeks with no published value', '—', '—'],
    inventory_definitions: ['What each period of the weeks measures', '—', '—'],
    definition: ['Inventory definition', '—', '—'],
    release_date: ['EIA release date of the file', '—', '—'],
    last_week_on_file: ['Last week on file', '—', '—'],
    file_sha256: ['SHA-256 of the EIA bulk file', '—', '—'],
    licence_url: ['Reuse terms', '—', '—'],
  },
  plot: () => ({
    checked: i => `EIA weekly series ${i.series} from ${i.start_date} to ${i.end_date}`,
    still: 'whether EIA has published later weeks or revised these since the retrieval date',
    limit: { none: 'No limit is an input: the tool reports published values, it gives no verdict.' },
    sweep: { none: 'No input is swept: the tool reads published values.' },
  }),
  primary: 'n_weeks',
  // The sentence names what each period measures (inventory_definitions), not only the EIA series name, so
  // WPRSTUS1 weeks before 2015-01-02 are not described as excluding propylene at terminals.
  answer: (i, r, n) => {
    const defs = r.inventory_definitions;
    const what = defs.length === 1 && defs[0].definition === r.series_name
      ? r.series_name
      : `${r.series} (${defs.map(d => `${d.first_week_ending} to ${d.last_week_ending}: ${d.definition}`).join('; ')})`;
    return `${what}: ${r.n_weeks} week${r.n_weeks === 1 ? '' : 's'} from ${r.weeks[0].week_ending} (${n(r.weeks[0].value)}) to `
      + `${r.weeks[r.weeks.length - 1].week_ending} (${n(r.weeks[r.weeks.length - 1].value)}), in ${r.unit}.`;
  },
};
