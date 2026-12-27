# VisFlow with VisTrails 3

The subset flow of [VisFlow](https://github.com/yubowenok/visflow), written again as modules of VisTrails 3. No code is from
VisFlow. [Open it in your browser](https://vida-nyu.github.io/vistrails/examples/visflow/index.html), or with `npm run dev`, at
`/examples/visflow/`.

Choose an example at the top:

- **Cars**: drag over points in the scatterplot. They become red in the histogram, and the table shows their averages. Click on
  a row of that table, and the cars behind it get an outline. Then select something else, and go back in the version tree.
- **Countries over time**: select lines, then press play. The same countries are red in the scatterplot in every year.
- **Airports and flights**: drag over airports on the map. They become red in the network of flights.
- **Learning from cars**: a neural network learns the mileage from most of the cars and predicts it for the rest. Clusters give
  the colors at the side of the heatmap.

## What became what

| VisFlow | Here |
| --- | --- |
| Data source | Data |
| Attribute filter | Filter, Sample |
| Visual editor | Color, Size and border |
| Set operator | Combine, for up to four subsets |
| Linker | Link |
| Constants generator | Values |
| Series player | Player |
| Data reservoir | Reservoir |
| Aggregation, join, series transpose | Aggregate, Join, Columns to rows |
| Script editor | Script. **Edit code** opens it below the diagram, with CodeMirror, and shows its inputs and its result. It is a function of one or two tables, `(first, second) => ({ columns, rows })` |
| k-means, neural network | Clusters, Neural network |
| Scatterplot, histogram, parallel coordinates, table | The same |
| Heatmap, line chart, network, map | The same. [D3](https://d3js.org) draws the charts, and [Autark](https://autarkjs.org) the map |

## Comparing two versions

Click a version in the panel, then **Compare**, and then another version. The charts that differ are next to each other, with the same
axes and the same bars, for example the cars from the USA and those from Europe. Drag over points on one side, and the same rows
are outlined on both. Nothing that you do there makes a version.

## What is different

| VisFlow | Here |
| --- | --- |
| A chart has an output with the selected rows | The same. The selected rows are a parameter |
| A selection is remembered by the positions of rows | Also by the table, so nothing else gets selected when the data changes. In the table of an aggregate, the group is remembered, and found again |
| Undo is a stack | Each selection is a version in a tree. A new axis is not, because it computes nothing |
| Colors and selections end where a node makes a new table | Colors do too, but a selection can be traced to the rows behind it. Only a script ends that |
| VisMode shows only the charts | Dashboard |
| Scripts run in the page, can draw, and can keep a state | They run in a sandbox without the page and the network, for at most five seconds. They only make tables, so the same input always gives the same result |
| The reservoir can close a loop | It holds rows, but a pipeline has no loops |
| Selected edges of a network are chosen by hand | They are those between the selected points |

Missing are FlowSense, accounts and the server.

A chart also passes on all of its rows, at `out`. What is connected there runs again after each selection, although its data is the
same. Before something slow, such as the neural network, connect what is before the chart.

The map needs WebGPU. It loads its background from the servers of OpenStreetMap, so these see which area is shown.

## Data

All of it is made from files in [vega-datasets](https://github.com/vega/vega-datasets):

- `cars.csv` from `cars.json`, collected for the 1983 exposition of the American Statistical Association
- `countries.csv` from `gapminder.json`, with data of [Gapminder](https://www.gapminder.org)
- `airports.csv` and `flights.csv` from `airports.csv` and `flights-airport.csv`, for the United States
