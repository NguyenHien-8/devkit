---
type: C4 Component
title: Charts
status: stable
tags:
  - web
  - controls
groma:
  id: charts
  parent: web-ui
  code:
    - scanner: react
      file: src/shared/web/components/charts/ActivityHeatmap.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/ActivityHeatmap.tsx
    - scanner: react
      file: src/shared/web/components/charts/DonutChart.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/DonutChart.tsx
    - scanner: react
      file: src/shared/web/components/charts/GaugeRing.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/GaugeRing.tsx
    - scanner: react
      file: src/shared/web/components/charts/HistogramChart.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/HistogramChart.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/index.ts
    - scanner: typescript
      file: src/shared/web/components/charts/scales.ts
    - scanner: react
      file: src/shared/web/components/charts/Sparkline.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/Sparkline.tsx
    - scanner: react
      file: src/shared/web/components/charts/StackedBar.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/StackedBar.tsx
    - scanner: react
      file: src/shared/web/components/charts/StackedMatrixChart.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/StackedMatrixChart.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/treemap-layout.ts
    - scanner: react
      file: src/shared/web/components/charts/TreemapChart.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/TreemapChart.tsx
    - scanner: react
      file: src/shared/web/components/charts/TrendComboChart.tsx
    - scanner: typescript
      file: src/shared/web/components/charts/TrendComboChart.tsx
  technology: SVG, CSS
  color: pink
  icon: chart
description: Chart components for the Statistics page
---

Draws the heatmap, donut, gauge, histogram, sparkline, stacked bar, matrix, treemap and trend charts in the colours of the app. A chart gets its numbers, labels and click actions from the page and loads no data.
