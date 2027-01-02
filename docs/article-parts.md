# Shared article parts

Paste a block into an article under `content/`, wherever the part should appear. Use the usual site head with `styles.min.css`. Run `npm run build`. The build adds `article-parts.css` and `article-parts.js` once and replaces the JSON with HTML and SVG. Keep the blocks outside any legacy article styles that reset descendants with `all: revert`.

All examples below use fictional sample data. See the [sample source](../content/data/_article-parts/index.html) and the full-page previews at [1280 px](article-parts/desktop.png) and [375 px](article-parts/phone.png). The built test page at `/data/_article-parts/` is unlisted.

## Range bars

Use one unit and one scale per figure. Supply the median from the source data. The ring marks that value. For an open-ended wait set `openEnd: true` on the row. The high value is then a plotting threshold. Explain the median and threshold in the accompanying text.

A calculator can call `window.ArticleParts.updateRange(figure, data)` with the built figure and the same data format after a valid input change. Keep the default JSON in the page so the chart still works without JavaScript.

```html
<script type="application/json" data-article-part="range">
{"title":"Sample flow","unit":"L/s","rows":[
  {"label":"East","low":32,"median":48,"high":64,"source":"Sample log","year":2024}
]}
</script>
```

## Timeline

Give the events in reading order. Keep each date short.

```html
<script type="application/json" data-article-part="timeline">
{"title":"Sample trial","rows":[
  {"date":"May 2024","text":"Trial began."},
  {"date":"Jun 2024","text":"Trial ended."}
]}
</script>
```

## Bubble chart

Position gives the year. Area gives the size, which must be positive. Name each group and mark exactly one worked case. For a second distinction such as supply type, give every row a `category`. Up to three categories appear in the colour key and the text labels. Add `"refs":[1,2]` to link a row to the article’s numbered references.

```html
<script type="application/json" data-article-part="bubble">
{"title":"Sample trials","unit":"L/s","rows":[
  {"label":"North","group":"River","year":2023,"size":32},
  {"label":"East","group":"Basin","year":2024,"size":48,"worked":true}
]}
</script>
```

## History

The latest year sets the end of all three windows. Omit an unavailable year or use `null`. Zero counts as a reading. Each mean uses only reported years. The trailing average needs three consecutive readings ending in that year, including earlier readings outside the selected window.

```html
<script type="application/json" data-article-part="history">
{"title":"Sample yearly flow","unit":"L/s",
 "values":{"2021":40,"2022":null,"2023":44,"2024":48,"2025":52}}
</script>
```

## Schematic

Supply the SVG path data in a 320 by 144 frame. Coordinates start at the top left. Keep the centres of the numbered markers at least 12 units from each edge.

```html
<script type="application/json" data-article-part="schematic">
{"title":"Sample pipe","path":"M40 64H280 M40 80H280 M152 67l10 5-10 5","rows":[
  {"x":40,"y":42,"text":"Inlet"},{"x":280,"y":42,"text":"Outlet"}
]}
</script>
```

## Series map

List the parts in order. Mark one current part and give each other part a site path starting with `/`. The sample uses local anchors to keep the test on one page.

```html
<script type="application/json" data-article-part="series">
{"title":"Sample series","rows":[
  {"label":"Station layout","href":"#layout"},{"label":"Flow rates","current":true}
]}
</script>
```

The AI data center series shares one ordered map. Set `part` to the current number when including it.

```html
<include src="partials/ai-data-center-series.html" locals='{"part":6}'></include>
```

## Appendix

Place each block first inside its own `details` at the end of the article. Use a unique capital letter and link to the lowercase fragment. Keep the contents in normal HTML so tables, equations and references can have their own links.

```html
<a href="#appendix-a">Appendix A</a>
<details class="ap-appendix">
  <script type="application/json" data-article-part="appendix">
  {"letter":"A","title":"Sample method"}
  </script>
  <p>The sample mean uses the years with readings.</p>
</details>
```

## Continual improvement

Keep keyboard, print, contrast and phone checks in `tests/visual/article-parts.spec.js` as the site theme evolves. Use the sample to check that text still conveys each mark's meaning without colour or scripting.
