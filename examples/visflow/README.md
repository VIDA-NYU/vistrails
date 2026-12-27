# VisFlow with vistrails-js

An experiment: the subset flow of [VisFlow](https://github.com/yubowenok/visflow), written again as modules of vistrails-js. No code is
from VisFlow. Open it with `npm run dev`, at `/examples/visflow/`.

Drag over points in the scatterplot. They become red in the histogram, and the table shows their averages. Click on a row of that
table, and the cars behind it get an outline. Then select something else, and go back in the version tree.

| VisFlow | Here |
| --- | --- |
| A chart has an output with the selected rows | The same. The selected rows are a parameter |
| Undo is a stack | Each selection is a version in a tree. A new axis is not, because it computes nothing |
| Colors and selections end where a node makes a new table | Colors do too, but a selection can be traced to the rows behind it |
| VisMode shows only the charts | Dashboard |
| Set operators take any number of inputs | Combine takes two |

Missing are maps, networks, heatmaps, line charts, scripts, FlowSense, accounts and the server.

`cars.csv` is made from `cars.json` in [vega-datasets](https://github.com/vega/vega-datasets). The data was collected for the 1983 exposition
of the American Statistical Association.
