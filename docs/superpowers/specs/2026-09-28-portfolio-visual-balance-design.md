# Portfolio Visual Balance Design

## Context

The portfolio already has a strong homepage language: a dark evidence map, thin structural lines, restrained lavender and green signals, and a clear left-copy/right-visual composition. The secondary pages currently carry useful content, but several desktop views are left-heavy and read more like a dashboard than a product-manager case study.

## Goal

Rebalance the four secondary routes (`demo`, `evaluation`, `architecture`, `about`) so the project presents as a polished product-management portfolio. The first scan should reveal the product question, the evidence or decision model behind it, and the practical result or boundary. The pages should feel related to the homepage without repeating its hero illustration.

## Visual Direction

- Keep the existing dark foundation, fine rules, near-white type, muted gray body copy, lavender primary signal, green approval signal, and amber caution signal.
- Use asymmetric editorial grids. Keep long copy in a readable measure and use the open right side for semantic visual modules rather than decorative filler.
- Use lightweight CSS/SVG linework, nodes, meters, and route labels that correspond to each page's content.
- Keep surfaces mostly flat and quiet. Framing is reserved for a few decision modules; avoid adding card stacks or a generic dashboard treatment.

## Page Treatments

### Online Analysis

Keep the existing input and workflow behavior. Add a right-side `Live Evidence Map` module in the page header that visualizes Issue, Evidence, Sufficiency, and Admission as connected nodes. Runtime status remains text, while the map supplies visual weight and reinforces the product proposition.

### Evaluation

Keep the metric data and route breakdown. Treat the decision signal as the page's visual anchor: show the three headline signals as a compact right-side meter cluster, with a subtle baseline and colored state markers. Let the calibration section read as a two-column product finding, with the next priority clearly called out.

### Architecture

Preserve the existing architecture diagram and stack table. Add quiet canvas texture, route labels, and a stronger central Gate emphasis so the diagram reads from left input to right decision. The page heading remains a left title/right thesis composition.

### Project Introduction

Keep the editorial case-study content. Move the product path graphic into the right side of the opening composition and use the metadata as a compact vertical signal block. Keep chapters as a readable narrative column with numbered anchors and a few highlighted findings.

## Responsive Rules

- At desktop widths, use two-column compositions with the visual module aligned to the header or principal section.
- At tablet widths, reduce the visual module width and preserve the main text measure.
- At mobile widths, stack visual modules after the relevant title or metric group; remove nonessential decorative lines but keep labels and state colors.
- No text, controls, or diagrams may overlap or force horizontal scrolling.

## Scope and Non-goals

This change is limited to portfolio presentation HTML/CSS and any small inline SVG/CSS visual helpers required by the layout. Do not change analysis behavior, data, navigation, API calls, or evaluation values. Do not introduce a new design system or external asset dependency.

## Verification

Verify the four routes at desktop and narrow viewports in a real browser. Check visual balance, heading wrapping, diagram readability, responsive stacking, and that existing navigation and analysis controls still work.
