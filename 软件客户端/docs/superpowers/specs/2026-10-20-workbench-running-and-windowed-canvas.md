# Workbench Running State and Windowed Canvas

## Goal

Keep the workbench visually stable while an analysis is running and while the native window is resized.

## Approved behavior

- Starting analysis changes only the existing primary action in the intake footer to a disabled `分析中…` button.
- The intake form, analysis flow, built-in example card, recent analyses, and the two-column layout remain visible while the request runs.
- The workbench uses the same 1624 CSS px canvas, 940 px and 660 px columns, 24 px gap, art dimensions, and type scale in maximized and windowed modes.
- A narrower or shorter window reveals less of the fixed canvas through the existing scrollable viewport. Window size must not trigger workbench reflow, scaling, or changes to artwork dimensions.
- Maximized presentation remains visually unchanged.

## Root causes

`ui/pages/workbench.js` adds `is-analyzing` classes, inserts a separate progress panel, and removes the intake footer while `context.running` is true. `ui/styles.css` responds by changing the grid to one column, hiding the built-in example card, and hiding input controls. Separately, viewport media rules reflow the workbench and change component sizes below several width and height thresholds. The fixed 1624 px canvas currently applies only to `data-layout="maximized"`, so windowed layouts fall back to those responsive rules.

## Scope

Only workbench markup, workbench-specific layout rules, and regression checks are in scope. The desktop window manager, other page layouts, API behavior, and analysis lifecycle remain unchanged.
