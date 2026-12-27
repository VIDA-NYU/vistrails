# Proposal: comparing the results of two versions

Status: steps 1 to 4 are built. `app.comparison` is what this calls `ComparisonPage`, and is in `app`, because the drawing is there. Not built: a table of changed values, a click on a count that outlines its rows, and the trial in another app. The numbers are from a trial with the modules of the VisFlow example.

## The problem

> The average mileage of American cars went from 26.1 to 29.5. Why?

The panel compares two versions today, but only their pictures and settings: _Filter: min 20 → 25_. It does not say what that did to the
result, or which cars are behind it. People have to go back and forth between the versions and remember what they saw.

## What the user does

1. In the panel, choose a version and click **Compare**, then click another one. This is as it is now.
2. The charts of both versions appear side by side, with the same axes. Moving over a point or a bar on one side marks the same rows
   on the other.
3. Below them is what differs: first the settings, as now, and then the data.

| Aggregate | Without the change | With it | Behind it |
| --- | --- | --- | --- |
| USA | 26.1 | 29.5 | 48 cars are only on the left |
| Europe | 28.9 | 30.9 | 15 cars are only on the left |
| Japan | 30.9 | 32.9 | 15 cars are only on the left |

4. Click **48 cars**, and they get an outline in every chart that has them.

## The idea: go back to what both versions share

Rows of two results cannot be compared by their positions, and the library knows nothing about tables. But two branches mostly
start from the same data, and every module says which elements became which. So the library can follow both results back to the
data that they share, and compare them there. In the trial:

- **It found the reason.** Behind the results are 169 cars on both sides, and 78 only on the left. The table above came from the same
  calls, once for each group.
- **It was quick.** Each comparison took less than a millisecond. Showing the second version ran two modules, because the data was
  read only once.
- **It has a limit.** When the file with the cars was replaced by a shorter one, the two versions shared nothing, and there was no
  answer. The library has to say so, and not guess.

This works for anything with relations, such as the vertices of a surface, and not only for tables.

## What has to be new

### 1. `compareData`, in `dataflow`

```js
const { sources, isComplete } = await compareData(engine, {
  left: before.output('groups.out'),
  right: after.output('groups.out'),
  set: 'rows',
});
// sources: [{ ref, set, both, left, right }], where the last three are elements of the shared data
```

It uses `trace` twice. With `elements`, it compares only some, such as one group on each side. `isComplete` is false if a part of
either result comes from data that the other does not have, or from a module without relations, such as a script. It has no
interface, so it can be tested alone and used in scripts.

### 2. Drawing a version that is not the current one

The app draws the current version. For the other side, `ViewDrawer` needs a second set of elements. Views in `viewTypes` get their
element from the library, so that works for them. Views in `views` draw straight into the page, so for those the panel keeps showing the
saved pictures.

The grid of results on the [roadmap](ROADMAP.md) needs the same, so this part would serve both.

### 3. The same axes on both sides

Two charts with different axes mislead. The drawing function gets the inputs of the other side as a fourth argument:

```js
drawScatterplot(element, inputs, parameters, { beside });
```

A chart that ignores it still works. The charts of the VisFlow example already use the range of the whole table, so they agree when
both sides have the same one. `beside` is for the other cases, such as averages.

### 4. A place for it

Two charts side by side are too small in the panel, which is about 420 pixels wide. So there is a `ComparisonPage` in
`provenance-view`, which the app places over its own views, and the panel opens it. The list of differences stays in the panel.

## What the app adds

The library can say which elements are behind a difference, but not what they mean. So the app can give one function, from two values
of a data type to a few lines, such as "USA: 26.1 → 29.5". Without it, there are the counts that `elements` of a data type
already gives. For the VisFlow example, this matches rows by their key, which its aggregates have since the
[selections](GUIDE.md#charts-with-outputs) were fixed.

## What it does not say

- **That a row caused a difference.** The 78 cars are behind the left result and not the right one. That is usually the reason, but a
  changed formula can give another result from the same rows. Then the answer is "the same 247 cars", which is useful too.
- **What a module learned from.** The neural network does not say that every training row is behind every prediction. So two
  predictions can differ although the comparison shows the same rows.

## Not in the first version

- More than two versions
- Putting both versions into one chart
- Matching rows of different data by similarity
- Saving a comparison. The two versions are saved, and comparing them again is quick

## Steps

Each one can be committed alone.

1. `compareData`, with unit tests: a filter, an aggregate, two sources, replaced data, and a module without relations
2. The second set of elements in `ViewDrawer`, and `beside`
3. `ComparisonPage`, in the VisFlow example first, with one browser test
4. A section in the user's guide and one in the guide
5. A trial in birdvis-js or Faceta before calling it done

## To decide

1. **Is the first step enough for now?** I suggest building it alone and showing its answer as a line in the panel, such as "78 rows only on
   the left". That is small, and shows whether people want the rest.
2. **Which result is compared?** I suggest the inputs of each chart, because that is what people look at. The alternative is to let them
   choose a module.
3. **Does comparing run modules?** Results from a file can be missing. I suggest running what is missing, but asking first if a module
   is marked as slow.
