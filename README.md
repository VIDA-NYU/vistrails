# VisTrails 3

<img src="public/pictures/splash.svg" width="640" alt="VisTrails 3">

[VisTrails](https://www.vistrails.org/) and the VisTrails SDK, modernized and in one: provenance for workflows and for any other
application, now also on the web.

An application that uses it remembers how everything in it was made. People can go back to any version, continue from there in
another direction, and ask where a result came from. The application gets this without writing it.

The history and the engine do not need a browser, so they also work in Node, for example in a script or on a server. For web
apps, there are a version tree, forms and an editor. The files are JSON, which other languages can read.

It opens the files of the original VisTrails, with their versions. On your own computer, it can also
[run many of their workflows](docs/PYTHON-COMPATIBILITY.md) with the old engine.

This is a workflow in the [VisFlow example](examples/visflow). The cars that someone selected in the scatterplot are red in the
histogram, and the table has their averages. Each selection is a version, so the one before is still there, on a branch of its own:

<img src="public/pictures/workflow.jpg" width="800" alt="A workflow of connected modules. Data leads to a scatterplot, and from there to a histogram and a table. Next to it is a tree of versions, with two selections that both come from Start.">

**[Try the tutorials and examples](https://vida-nyu.github.io/vistrails/)** in your browser.

## What provenance is

For a painting, provenance is the record of where it came from and whose hands it passed through. A result on a computer has such
a history too: the data that it started from, each step that led to it, and the people who chose those steps. It lets others
understand a result, check it, and make it again.

Scientists kept it in laboratory notebooks. On a computer, people try so many things so quickly that nobody writes them all
down. Then simple questions become hard to answer:

- Who made this, and when? Who changed it since?
- What was done to get it, with which data and which settings?
- Do these two results come from the same data?
- One of the inputs was wrong. Which results depend on it?
- What else was tried, and why was it given up?

So the software should keep the record while people work. There are several kinds of it:

| Kind | Says | Here |
| --- | --- | --- |
| Prospective | the recipe: what should be done | the pipeline, or any other state of an app |
| Retrospective | the log: what ran, when, for whom, and whether it failed | runs |
| Evolution | how the recipe itself changed, with everything that was tried | versions, in a tree |
| Causality | what depends on what | the links between all of these |
| Notes by people | why | labels and notes |

VisTrails was built around the third one. Exploring data means going back and forth, so the way to a result is worth as much as
the result. The VisTrails SDK brought versions to applications without workflows. Here, both are one.

These questions and kinds follow a survey, which is a good introduction: J. Freire, D. Koop, E. Santos and C. T. Silva,
[Provenance for Computational Tasks: A Survey](https://doi.org/10.1109/MCSE.2008.79), _Computing in Science & Engineering_ 10(3),
2008.

## The model

All of this fits in one idea: **a step says that something led to something else.** Here Ana draws, and Ben tries something different:

```js
import { History } from '@vistrails/history';

const drawing = History.start([], { who: 'Ana' });
drawing.change('Add box', ['box']);
drawing.change('Add circle', ['box', 'circle']);

drawing.undo();
drawing.change('Add triangle', ['box', 'triangle'], { who: 'Ben' });

const picture = drawing.record({
  label: 'Picture',
  from: { drawing: drawing.current },
  to: { file: 'drawing.png' },
});

console.log(drawing.versions.length); // 4
console.log(drawing.trace(picture).map(({ label }) => label)); // ['Start', 'Add box', 'Add triangle', 'Picture']
```

Nothing was lost. Ana's circle is on a branch of its own, and the picture knows what it was made from:

```text
Start ── Add box ─┬─ Add circle
                  └─ Add triangle ── Picture
```

The same kind of step describes everything that happens in an app:

| What happened | From | To |
| --- | --- | --- |
| Someone changed something | the version before | a new version |
| Someone went back and tried something else | the same version again | another version, so there is a branch |
| A module ran | a version, and the results that it used | its results |
| A change failed | a version | what was tried, and why it failed |
| A picture or a file was made | a version | the picture |

Each step can say **how** it was done, in the words of the app, **who** did it, and **when**. An assistant is a "who" like any
other.

A step cannot be changed, because its name is a hash of what it says. So histories that people made apart can be put together, and
the same step is there only once. Names and notes are kept beside the steps, and can change.

This is a small app that uses nothing else, the [Shapes example](examples/shapes). Ben's versions are orange, and the last
line is where the picture came from:

<img src="public/pictures/shapes-example.jpg" width="720" alt="A drawing with three shapes. Next to it is a tree of versions with two branches, one of them by Ben, and below it the versions that led to the picture.">

## If your app computes something

Then describe the work as a **pipeline** of modules, such as "read, smooth, count". This adds four things:

- **It runs only what changed.** Going back to an earlier version runs nothing again.
- **It records each run**: which module, with which parameters, on which data, how long it took, and why it failed.
- **It traces single elements.** Click a bar, and see the rows of the table behind it.
- **It can pack the data.** A `.vt` file has the workflow, its history and the data, so it also works for
  someone who has the app but not the data.

The runs are steps in the same history. The [Birds example](examples/birds) shows what this is good for: it finds out which
observation disappeared from a chart.

## Packages

| Package | Does |
| --- | --- |
| `@vistrails/app` | The short way: `startApp` connects all the others, and `bind` connects a form |
| `@vistrails/dataflow` | Pipelines, the engine, the record of what ran, tracing and sessions. Depends only on `@vistrails/history`. Works in browsers, workers and Node. |
| `@vistrails/history` | Versions of anything, and what came from what. For apps without a pipeline, this is all they need. No dependencies |
| `@vistrails/runner` | Runs pipelines in a Web Worker, and decides when: quick changes at once, slow ones when asked |
| `@vistrails/provenance-view` | A panel with the version tree, gallery, search, notes and comparisons, for any history. With a pipeline, also previews and the dataflow |
| `@vistrails/editor` | Optional: lets people build the pipeline themselves, from a list of modules |

They work on any kind of data, and in plain JavaScript or TypeScript. No framework is needed.

This is an early version. The API still changes, and the packages are not on npm.

## Start

It needs Node 24 or later.

```sh
git clone https://github.com/VIDA-NYU/vistrails.git
cd vistrails
npm install
npm run example   # which sightings are behind each bar?
npm run dev       # then open the address that it prints
```

The page of `npm run dev` has all tutorials and examples. It is also [online](https://vida-nyu.github.io/vistrails/). In the tutorials, you can change the code and run it:

- **Just enough JavaScript**: what the other tutorials use, for people who know another language
- **Your first app**: modules, a pipeline, a form and versions, step by step
- **An app that you have**: adds versions, files and tracing to an app that works, step by step
- **Provenance with shapes**: a drawing app that remembers everything, without a pipeline. It explains the model above
- **Your own modules**: modules for images, and the editor in which people connect them
- **Maps with Autark**: a map linked with a chart, and the data behind each number

Also:

- [File format](docs/FILE-FORMAT.md): what `app.save()` and `app.pack()` write
- [Guide](docs/GUIDE.md): the concepts, with an example that runs
- [User's guide](docs/USERS-GUIDE.md): for people who use an app, without programming
- [Cookbook](docs/COOKBOOK.md): why didn't my module run, and other questions
- [Compatibility with the Python VisTrails](docs/PYTHON-COMPATIBILITY.md): run old workflows and packages
- [examples/temperatures.mjs](examples/temperatures.mjs): the shortest complete pipeline
- [examples/birds](examples/birds): a small app with a pipeline and the panel, and a question that it answers
- [examples/tables](examples/tables): the editor, with modules for tables
- [examples/visflow](examples/visflow): linked charts, maps and networks that follow subsets of tables, as in VisFlow
- [examples/shapes](examples/shapes): a drawing app with versions and no pipeline, whose files can be merged
- [examples/original](examples/original): opens files of the original VisTrails, and runs them in the window for your computer
- [Comparison](docs/COMPARISON.md): how related systems keep provenance
- [Changelog](CHANGELOG.md): what is new
- [Roadmap](docs/ROADMAP.md): what is next, and known gaps

## Use it in an app

The folder [starter](starter) is a complete project for [Vite](https://vite.dev), with the app of the first tutorial.
Copy it to a place next to this repository, whose folder has to be called `vistrails`:

```sh
npm install && npm run build:libs   # in vistrails
cp -r starter ../my-app
cd ../my-app
npm install
npm run dev
```

To add the packages to a project that you have, put it next to this repository too, and take those that you need:

```json
"dependencies": {
  "@vistrails/app": "file:../vistrails/packages/app",
  "@vistrails/dataflow": "file:../vistrails/packages/dataflow",
  "@vistrails/history": "file:../vistrails/packages/history",
  "@vistrails/runner": "file:../vistrails/packages/runner",
  "@vistrails/provenance-view": "file:../vistrails/packages/provenance-view"
}
```

Either run `npm run build:libs` here after each change, or use the sources directly, with the condition
`vistrails-source`: in Vite as `resolve.conditions`, in TypeScript as `customConditions`, and in Node as
`--conditions=vistrails-source`.

An app that computes nothing needs only `@vistrails/history`, and the panel if it should show the versions:

```js
import { History } from '@vistrails/history';

const history = History.start([], { who: 'Ana' }); // any JSON data
history.subscribe(() => draw(history.state));
history.change('Add box', [...history.state, box]); // a new version
history.undo();
const file = history.save();

const panel = new ProvenancePanel(); // from @vistrails/provenance-view
panel.show(history);
document.body.append(panel.element);
```

## Apps

- **Faceta** aligns range scans and reconstructs surfaces. This code started there.
- **birdvis-js** is BirdVis, for the occurrence of bird species, in the browser. It has pipelines of up to 500 modules.

## Where it comes from

Juliana Freire and Claudio Silva first had the idea of VisTrails at OGI/OHSU in Portland, Oregon, in research discussions with
[António Baptista](https://www.ohsu.edu/people/antonio-m-baptista). A student there, Lorena Rocha, helped them try out some early
ideas in a Java prototype, which came before VisTrails itself. They then built VisTrails with their students and colleagues at the
University of Utah.

The first version of VisTrails was written in C++ and only supported VTK. It showed many visualizations side by side, and kept the
specification of a pipeline apart from its runs. It also kept results in a cache, so that pipelines with steps in common did not
compute them again [1]. Caching has been an important part of the system ever since. This first version also showed how much the
workflows themselves matter, and the need for interfaces that make it easy to compare results, and for a system that is not tied to
one library. So VisTrails was written again in Python, which made it easier to support packages of any kind [2, 3]. Carlos
Scheidegger, Emanuele Santos, Steven Callahan and Huy Vo led the writing of this first Python version. Many people followed, and
David Koop, who joined a bit later, was another major contributor to the system. All five were PhD students of Juliana Freire and
Claudio Silva at Utah. Several [theses](https://ctsilva.github.io/theses/) are about VisTrails or build on it:

- Carlos Scheidegger, [Provenance of Exploratory Tasks in Scientific Visualization: Management and Applications](https://ctsilva.github.io/thesis/carlos-scheidegger-thesis-draft.pdf), 2009
- Emanuele Santos, [Simplifying the Creation and Deployment of Collaborative Data Analysis and Visualization Tools](https://ctsilva.github.io/thesis/emanuele-santos-thesis.pdf), 2010
- Erik Anderson, [The Analysis and Visualization of Electroencephalography Data Using a Provenance-Enabled Environment and Its Applications to Visualization](https://ctsilva.github.io/thesis/erik-anderson-phd-thesis.pdf), 2011
- David Koop, [Managing Provenance for Knowledge Discovery and Reuse](https://ctsilva.github.io/thesis/david-koop-thesis.pdf), 2012

Tommy Ellqvist and Rémi Rampin wrote much of the later code. Erik Anderson, Fernando Chirigati, Lauro Lins, Phillip Mates and
[many others](https://github.com/VisTrails) contributed too.

Many scientists who worked with us also had a great impact on the system. Among them are Matthias Troyer, Bela Bauer and Brigitte
Surer, of the ALPS project in quantum physics, Joel Tohline in astrophysics, and Dean Williams in climate science. With them and
Philippe Bonnet, we wrote
[A Provenance-Based Infrastructure to Support the Life Cycle of Executable Papers](https://doi.org/10.1016/j.procs.2011.04.068)
(Koop et al., Procedia Computer Science 4, 2011, pages 648–657).

James Ahrens worked with us on VisMashup and on visualizations for cosmology, and Bill Howe, with António Baptista, on the use of VisTrails
at an ocean observatory.

In ecology, Jeffrey Morisette's group at the US Geological Survey built SAHM, the Software for Assisted Habitat Modeling, on
VisTrails. Colin Talbert wrote much of the code. We wrote about it with them, Catherine Jarnevich, Tracy Holcombe, Drew Ignizio,
Marian Talbert, Alan Swanson and Nicholas Young, in
[VisTrails SAHM: visualization and workflow management for species habitat modeling](https://doi.org/10.1111/j.1600-0587.2012.07815.x)
(Morisette et al., Ecography 36, 2013, pages 129–135).

For climate science, UV-CDAT combined VisTrails with CDAT and ParaView, and Thomas Maxwell at NASA wrote its package for 3D
visualization, vtDV3D. The old website lists more of the [people](https://www.vistrails.org/index.php/People) who worked on VisTrails,
and of the [projects](https://www.vistrails.org/index.php/Projects_using_VisTrails) that used it.

Workflow systems were made to repeat the same work, but people who explore data hardly ever repeat anything. The C++ system
only kept snapshots of workflows. The new VisTrails recorded each change of a workflow instead, and kept all versions in a tree: this is
change-based provenance [2]. It was widely used, among others for climate data, habitats and quantum physics. The VisTrails SDK, from
2009 to 2011, brought the version tree to any desktop application, without the workflows.

The rewritten VisTrails used Python 2 and Qt 4. Version 1.0 came out in 2007, and the last release, 2.2.4, in 2016. For
many years, we built it for Mac and Windows, so that nobody had to install Python or the libraries. These programs can still be
[downloaded](https://www.vistrails.org/index.php/Downloads), and the one for Windows still ran when we tried it recently. Python 2 and Qt 4
have since come to their end, but the idea of provenance has spread widely. Many systems keep it in ways of their own, such as
[ReproZip](https://www.reprozip.org/) and [noWorkflow](https://github.com/gems-uff/noworkflow), and more recently
[GeoJupyter](https://github.com/geojupyter/prototype-trail), [Curio](https://github.com/urban-toolkit/curio) and
[MeshLab2](https://github.com/cnr-isti-vclab/meshlab2). The [comparison](docs/COMPARISON.md) looks at some of them.

Until recently, we only implemented the original concepts again. This project is a unified approach, from the ground up: one model for
workflows, for the versions of any application, and for what ran. `@vistrails/history` has this model, and the dataflow is one user of it.

We thank the authors of the papers that VisTrails, and so this project, started from:

1. Louis Bavoil, Steven P. Callahan, Patricia J. Crossno, Juliana Freire, Carlos E. Scheidegger, Cláudio T. Silva and Huy T. Vo.
   [VisTrails: Enabling Interactive Multiple-View Visualizations](https://doi.org/10.1109/VISUAL.2005.1532788).
   IEEE Visualization 2005, pages 135–142.
2. Juliana Freire, Cláudio T. Silva, Steven P. Callahan, Emanuele Santos, Carlos E. Scheidegger and Huy T. Vo.
   [Managing Rapidly-Evolving Scientific Workflows](https://doi.org/10.1007/11890850_2).
   International Provenance and Annotation Workshop (IPAW) 2006, LNCS 4145, pages 10–18.
3. Steven P. Callahan, Juliana Freire, Emanuele Santos, Carlos E. Scheidegger, Cláudio T. Silva and Huy T. Vo.
   [VisTrails: Visualization meets Data Management](https://doi.org/10.1145/1142473.1142574).
   ACM SIGMOD 2006, pages 745–747.

Many agencies funded the original VisTrails, and we are grateful to all of them:

- the National Science Foundation, with grants IIS-0746500, CNS-0751152, IIS-0713637, OCE-0424602, IIS-0534628, CNS-0514485,
  IIS-0513692, CNS-0524096, CCF-0401498, OISE-0405402, CCF-0528201, CNS-0551724, EIA-0323604,
  CNS-0541560, IIS-0905385 and IIS-0844572;
- the Department of Energy, with the SciDAC program (the VACET and SDM centers), the VIEWS program, UV-CDAT, and the Office of Mathematical,
  Information, and Computational Sciences;
- the Army Research Office;
- IBM, with Faculty Awards from 2005 to 2008;
- the University of Utah, with a Seed Grant;
- CAPES and Fulbright, with a fellowship for Emanuele Santos.

## Compared with VisTrails

- A pipeline is a specification, the engine always gets all of it, and results are found by signature, as there.
- The dataflow is drawn as there, with ports and the same colors for modules that have to run or cannot.
- VisTrails made a version for each action. Here, the app chooses: a version for each result that someone accepts, or, with
  `app.perform` or `history.change`, one for each action, as in a drawing.
- A version is a whole state, and not the actions that lead to it, so nothing has to be replayed. A file still keeps long states as the
  difference from the version before.
- Users change a pipeline through the interface of an app. The editor is optional.
- It opens the `.vt` files of VisTrails, with their notes, pictures and logs, and each old action is a version.
- It runs many old workflows, in a window on your own computer, with the old engine and packages on Python 3. Of the 124 examples of
  VisTrails, 86 run without an error. A browser cannot run them, because their modules are Python code.
  [Compatibility](docs/PYTHON-COMPATIBILITY.md) says what works, also for packages that you wrote.
- New versions can be added to an old file as actions, so that VisTrails can open them. Its own `.vt` files, which can also have the data,
  are of another kind, and VisTrails cannot open those.
- Parameter explorations, mashups, analogies and queries by example are not there. Explorations and mashups stay in an old file.

## Development

```sh
npm test               # unit tests
npm run test:browser   # needs `npx playwright install chromium` once
npm run typecheck
npm run lint           # `npm run format` fixes the formatting
npm run build          # the packages, and the examples in dist/
```

The code follows the conventions of [Autark](https://autarkjs.org/): each file starts with a `@module` comment, a
class holds anything with state, constants have names and units, and comments say why.

## License and acknowledgements

MIT. See [LICENSE](LICENSE). The data of the maps tutorial comes from New York City. See
[its description](public/tutorial/data/README.md).

This project is part of [OSCUR](https://oscur.org/), the Open-Source Cyberinfrastructure for Urban Computing project, supported by
the National Science Foundation under Awards [#2411221](https://www.nsf.gov/awardsearch/show-award/?AWD_ID=2411221),
[#2411222](https://www.nsf.gov/awardsearch/show-award/?AWD_ID=2411222) and
[#2411223](https://www.nsf.gov/awardsearch/show-award/?AWD_ID=2411223). It is also supported by the Defense Advanced Research
Projects Agency (DARPA). Any opinions, findings, and conclusions or recommendations expressed in this material are those of the
authors and do not necessarily reflect the views of the National Science Foundation or DARPA.

The people and agencies behind the original VisTrails are in [Where it comes from](#where-it-comes-from).

<a href="https://oscur.org/"><img src="public/pictures/oscur-logo-gray.png" alt="OSCUR: Open-Source Cyberinfrastructure for Urban Computing" width="220"></a>
