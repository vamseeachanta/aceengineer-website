'use strict';

// A layout budget for page 1 that needs no browser, so that `npm test` can fail when
// page 1 would run over one A4 page. The CI job that runs `npm test` has no Chromium.
//
// Each block of page 1 is given a height in millimetres from its line count: text is
// broken at a stated number of characters per line, plots take their SVG height at
// the column width. The constants were set on 20 Dec 2026 against Chromium's print
// layout of every recorded case and tool example (A4, 12 mm and 14 mm margins, the
// report's own CSS, Inter and Liberation fonts in place of Segoe UI and Helvetica),
// and each estimate is at least the measured height there. The characters per line
// are about 8 % below the longest text that fitted on one line in that layout, so a
// somewhat wider font still fits.
//
// The printable height of A4 with the report's margins is 297 − 12 − 13 = 272 mm.
const PAGE_MM = 272;
const PX = 25.4 / 96; // mm per CSS pixel
const WIDTH_PX = (210 - 28) / PX; // 688 px: the A4 text width
const HALF_PX = (WIDTH_PX - 18) / 2; // one of two columns, with the column gap

const lines = (text, perLine) => (text ? String(text).split('\n')
  .reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / perLine)), 0) : 0);

// Characters per line and line height (mm) of each kind of text on page 1.
const TEXT = {
  title: { perLine: 44, height: 7.0, extra: 2.5 },
  summary: { perLine: 102, height: 4.15 },
  edition: { perLine: 96, height: 4.15 },
  attention: { perLine: 110, height: 4.0 },
  caption: { perLine: 66, height: 3.7 },
  note: { perLine: 56, height: 3.9 },
  inputName: { perLine: 24, height: 4.1 },
  inputWhy: { perLine: 50, height: 3.9 },
  others: { perLine: 60, height: 4.0 },
  whereCaption: { perLine: 64, height: 3.5 },
};
const FIXED = {
  stamp: 9.0, summaryFrame: 8.0, attentionFrame: 8.5, editionFrame: 0.6, figuresFrame: 0.8,
  inputsFrame: 4.8, review: 27.3, certification: 6.8, pointer: 3.8,
  gaps: 11.8, // the margins between the blocks
};

function textMm(kind, text) {
  const t = TEXT[kind];
  return lines(text, t.perLine) * t.height;
}

/** Estimated height of page 1 in mm from the layout that buildReport returns. */
function estimate(layout) {
  const parts = {};
  parts.stamp = FIXED.stamp;
  parts.title = lines(layout.title, TEXT.title.perLine) * TEXT.title.height + TEXT.title.extra;
  parts.summary = FIXED.summaryFrame + layout.summary.reduce((sum, [, text]) => sum + textMm('summary', text), 0);
  parts.edition = layout.edition ? FIXED.editionFrame + textMm('edition', layout.edition) : 0;
  parts.attention = layout.attention.length
    ? FIXED.attentionFrame + layout.attention.reduce((sum, text) => sum + textMm('attention', text), 0)
    : textMm('attention', 'none') + 2;
  const scale = HALF_PX * PX / 360;
  const plots = layout.figures.map(f => f.height * scale + textMm('caption', f.caption));
  // Beside a plot the note takes one column; alone it takes the full width.
  if (layout.plotNote) {
    plots.push(layout.figures.length ? textMm('note', layout.plotNote) + 9 : lines(layout.plotNote, TEXT.note.perLine * 2) * TEXT.note.height + 4);
  }
  parts.figures = plots.length ? FIXED.figuresFrame + Math.max(...plots) : 0;
  // Without a catalogue plot the inputs take the full width.
  const wide = layout.where.length ? 1 : 2;
  // A marked input takes its name and value on one line and the reason below.
  const rows = layout.inputs.rows.reduce((sum, [name, , why]) => sum + 1.2
    + lines(name, TEXT.inputName.perLine * wide) * TEXT.inputName.height + lines(why, TEXT.inputWhy.perLine * wide) * TEXT.inputWhy.height, 0);
  const left = rows + layout.inputs.lines.reduce((sum, text) => sum + lines(text, TEXT.others.perLine * wide) * TEXT.others.height + 1.5, 0);
  const right = layout.where.reduce((sum, f) => sum + f.height * scale + textMm('whereCaption', f.caption) + 2, 0);
  parts.inputs = FIXED.inputsFrame + Math.max(left, right);
  parts.inputsLeft = left;
  parts.inputsRight = right;
  parts.plots = plots;
  parts.review = FIXED.review + (layout.review.comment.length > 110 ? 4.2 : 0);
  parts.certification = FIXED.certification;
  parts.pointer = FIXED.pointer;
  parts.gaps = FIXED.gaps;
  const total = ['gaps', 'stamp', 'title', 'summary', 'edition', 'attention', 'figures', 'inputs', 'review', 'certification', 'pointer']
    .reduce((sum, key) => sum + parts[key], 0);
  return { total, parts, limit: PAGE_MM };
}

module.exports = { estimate, PAGE_MM, TEXT, FIXED };
