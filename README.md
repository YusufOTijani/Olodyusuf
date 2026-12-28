# Yusuf O. Tijani: academic website

Static HTML, one stylesheet, two small scripts. Nothing to build: GitHub Pages serves the folder as it is.

| File | Page |
|---|---|
| `index.html` | Home: bio, interests, recent news, background |
| `publication.html` | Publications, with search, year and topic filters, and BibTeX |
| `talks.html` | Talks |
| `Teachings.html` | Teaching, courses, graduated students |
| `portfolio.html` | Portfolio, awards, memberships |
| `interactive.html` | Browser demonstrations |
| `blog-post.html` | News |
| `Olympiad_Interactive/` | Slides for "The Power of Counterexamples" |
| `assets/style.css` | The whole design; colours are the variables at the top and in the dark-mode block |
| `assets/site.js` | Dark mode, mobile menu, publication filters |
| `assets/demos.js` | The two demonstrations on `interactive.html` |
| `assets/tijani-publications.bib` | All publications as BibTeX |

## Adding a publication

1. In `publication.html`, copy one `<li class="entry entry--pub">` block to the top of its year.
2. Change the number, title, authors, journal, DOI link and the text inside `<pre class="bib">`.
3. Set `data-year`, and `data-themes` to one or more of `n` (numerical analysis), `f` (fluids and heat),
   `m` (modelling), `l` (machine learning and data).
4. Update that year's number in the `<div class="years">` row, and add the entry to `assets/tijani-publications.bib`.

## Adding a talk, student or news item

Copy an existing `<li class="entry">` block and edit it. Newest first.

The sidebar, menu and footer are repeated in every page, so change them in all seven files.
