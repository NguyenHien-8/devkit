---
type: C4 Component
title: Map rendering
status: stable
tags:
  - architecture
  - web
groma:
  id: groma-rendering
  parent: web-ui
  code:
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/bar-names.ts
      symbol: bindBarNames
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/bar.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/control.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/facts-form.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/gestures.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/ground.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/grouping.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/hand.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/keys.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/name-tag.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/pane.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/pieces.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/session.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/drawing/tools.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/button.ts
      symbol: chromeButton
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/chrome.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/escape.ts
      symbol: escaped
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/fact-row.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/floating-bar.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/fonts/index.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/kind-marks.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/marks.ts
      symbol: MARKS
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/popover.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/settings-dialog.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/text.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/theme.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/write-form.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/glyph-element.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects.ts
      symbol: iconObjects
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/ai.ts
      symbol: aiIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/clients.ts
      symbol: clientsIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/commerce.ts
      symbol: commerceIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/compute.ts
      symbol: computeIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/data.ts
      symbol: dataIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/media.ts
      symbol: mediaIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/messaging.ts
      symbol: messagingIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/people.ts
      symbol: peopleIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/security.ts
      symbol: securityIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/shapes.ts
      symbol: shapesIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/shared-outlines.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/tooling.ts
      symbol: toolingIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/traffic.ts
      symbol: trafficIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/objects/watching.ts
      symbol: watchingIcons
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/icons/parts.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/camera/camera.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/camera/focus.ts
      symbol: createCameraFocus
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/camera/layer.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/camera/motion.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/camera/pointer.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/camera/session.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/grid.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/highlights.ts
      symbol: createMapHighlights
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/buildings.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/drafts.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/glow.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/ground.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/icon-camera.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/icon-faces.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/icons.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/layer-planes.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/map.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/names.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/routes.ts
      symbol: routesSvg
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/scale.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/style.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/svg.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/painting/text.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/projection/blueprint.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/projection/project.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/projection/separation.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/view-motion/morph.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/view-motion/orbit.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/iso/view-motion/presentation.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/choice-field.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/code-lists.ts
      symbol: codeList
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/color-swatches.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/commands.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/details.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/group-details.ts
      symbol: paintGroup
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/hierarchy.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/icon-picker.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/record-panes.ts
      symbol: createRecordPanes
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/record-rows.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/relationship-card.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/relationship-details.ts
      symbol: paintRelationship
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/selection-details.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/sidebar-row.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/sidebar-section.ts
      symbol: sectionHeading
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/tip.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/write-view.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/organisms/writes.ts
  color: violet
  icon: layers
description: Draws architecture views, connections and interactive overlays
---

The browser draws the C4 model in isometric, two-dimensional and layered views. Camera controls, selection and drawing tools operate on the shared layout.

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/features/visualization/web/atoms/settings-dialog.ts](../../../../../../../../engines/groma/src/features/visualization/web/atoms/settings-dialog.ts) | [engines/groma/src/features/validation/web/review/control.ts](../../../../../../../../engines/groma/src/features/validation/web/review/control.ts) | Invokes supplied callback: onClose | typescript |
| [engines/groma/src/features/drafts/web/drawing/control.ts](../../../../../../../../engines/groma/src/features/drafts/web/drawing/control.ts) | [engines/groma/src/features/visualization/web/render.ts](../../../../../../../../engines/groma/src/features/visualization/web/render.ts) | Invokes supplied callbacks: isPhone, onToggle, selection, show, stored | typescript |
| [engines/groma/src/features/visualization/web/iso/camera/pointer.ts](../../../../../../../../engines/groma/src/features/visualization/web/iso/camera/pointer.ts) | [engines/groma/src/features/visualization/web/render.ts](../../../../../../../../engines/groma/src/features/visualization/web/render.ts) | Invokes supplied callbacks: orbit, orbiting, select, tool | typescript |
| [engines/groma/src/features/visualization/web/iso/camera/session.ts](../../../../../../../../engines/groma/src/features/visualization/web/iso/camera/session.ts) | [engines/groma/src/features/visualization/web/render.ts](../../../../../../../../engines/groma/src/features/visualization/web/render.ts) | Invokes supplied callbacks: bounds, focus, frame, move | typescript |
