# Sources and reuse

This directory contains the open edition of the 1918–1991 film catalogue. Each line of the compressed UTF-8 file `films.jsonl.gz` is one film. The `sources` array credits the contributors by linking to the original item, list or article revision. The same links appear on the film cards.

* The structured data in the Wikidata namespace comes from [Wikidata contributors](https://www.wikidata.org/wiki/Wikidata:Licensing) under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
* Russian-language introductions, summaries and film lists come from [Russian Wikipedia contributors](https://ru.wikipedia.org/) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Each `wp` URL identifies the revision. The history tab on the article or list credits its contributors. Keep the source links and credit when redistributing the material. See the [Wikimedia terms on reuse](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use#7._Licensing_of_Content).
* The assembled open database and our modifications to Wikipedia material are available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Contributions to this compilation are by L3G5 and contributors. We joined claims by film, selected fields, normalized labels, inferred some categories and studio regions, removed markup and shortened some passages. Sources can disagree. Dates are catalogue years.
* The `videos` field holds Wikidata identifiers for external links. Rights to linked pages, images, recordings, and other third-party works stay with their holders.
* The [0BSD licence](../../../LICENSE) covers the project code. [Bundled notices](../src/vendor/LICENSES.txt) apply to fflate, Golos Text and Oswald.

The snapshot has 8,734 cards. It includes 8,517 with Wikidata claims, 6,966 with Russian Wikipedia articles and 120 with early film lists. These groups overlap. A further 85 candidate IDs lacked a usable catalogue year in the permitted sources. Catalogue identifiers are stable so the same bookmarks can work with different editions.
