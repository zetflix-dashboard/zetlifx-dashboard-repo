import { hierarchyRows } from './analyticsContract.js';
import { color, format } from 'echarts/core';
import { formatValue } from '../ui/format.js';

const WIDTH = 244;
const HEIGHT = 84;
const STEP = WIDTH + 96;
const PITCH = HEIGHT + 22;
const glyphs = { '+': '+', '-': '−', '*': '×', '/': '÷', '=': '=' };

// Reserve space only at shared depths. A short branch can use free rows
// beside a deep branch, without changing the order of siblings.
export function arrangeTree(root, dependency, view) {
  const open = view.expanded && new Set(view.expanded);
  const limit = view.treeDepth ?? dependency.initialDepth ?? 2;
  const items = [];
  const next = [];
  function place(node, parent, depth, index, lowerBound) {
    const start = Math.max(lowerBound, next[depth] ?? 0);
    const expanded = open ? open.has(node.id) : depth < limit;
    const item = {
      node,
      parent,
      expanded,
      x: depth * STEP,
      y: start,
      sign: index > 0 && dependency.operator ? glyphs[parent.node.row[dependency.operator]] : null,
    };
    items.push(item);
    // Keep a stable ECharts item for every node. Hidden subtrees shrink to
    // the visible parent's right edge and never participate in the bounds.
    if (parent && (parent.hidden || !parent.expanded)) {
      item.hidden = true;
      item.x = parent.x + (parent.hidden ? 0 : WIDTH / 2 + 14);
      item.y = parent.y;
      node.children.forEach((child, i) => place(child, item, depth + 1, i, start));
      return item;
    }
    if (node.children.length) {
      const children = node.children.map((child, i) => place(child, item, depth + 1, i, start));
      if (expanded) item.y = (children[0].y + children.at(-1).y) / 2;
    }
    next[depth] = item.y + PITCH;
    return item;
  }
  place(root, null, 0, 0, 0);
  return {
    items,
    width: (next.length - 1) * STEP + WIDTH,
    height: Math.max(...next) - PITCH + HEIGHT,
  };
}

export function treeViewport(layout, width, height, zoom) {
  const fit = Math.min(
    1.16,
    Math.max(1, width - 40) / layout.width,
    Math.max(1, height - 24) / layout.height,
  );
  const scale = fit * (zoom?.zoom ?? 1);
  const [dx, dy] = zoom?.center ?? [0, 0];
  return {
    scale,
    x: (width - (layout.width - WIDTH) * scale) / 2 + dx,
    y: (height - (layout.height - HEIGHT) * scale) / 2 + dy,
  };
}

function text(value, y, font, fill) {
  return {
    type: 'text',
    silent: true,
    style: {
      text: value,
      y,
      fill,
      font: font + ' system-ui, sans-serif',
      align: 'center',
      verticalAlign: 'middle',
    },
  };
}
function badge(x, r, glyph, tint, background) {
  return {
    type: 'group',
    silent: true,
    x,
    children: [
      {
        type: 'circle',
        shape: { cx: 0, cy: 0, r },
        style: { fill: background, stroke: tint, lineWidth: 1.5 },
      },
      text(glyph, -1, '600 20px', tint),
    ],
  };
}
function caption(name) {
  const width = (str) => format.getTextRect(str, '500 15px system-ui, sans-serif').width;
  let lines = [name];
  if (width(name) > WIDTH - 30 && name.includes(' ')) {
    const words = name.split(' ');
    const split = words
      .slice(1)
      .map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
    lines = split.reduce((best, pair) =>
      Math.max(...pair.map(width)) < Math.max(...best.map(width)) ? pair : best,
    );
  }
  const size = 15 * Math.min(1, (WIDTH - 30) / Math.max(...lines.map(width)));
  return { title: lines.join('\n'), size };
}
function card(item, theme) {
  const { node, parent, sign, expanded } = item;
  const accent = theme.palette[0];
  const base = theme.tooltip;
  const tint =
    sign === '−' ? theme.palette[4] : sign === '×' || sign === '÷' ? theme.palette[2] : accent;
  const mixed = (ink) => color.lerp(0.15, [base, ink]);
  const children = [
    {
      type: 'rect',
      shape: { x: -WIDTH / 2, y: -HEIGHT / 2, width: WIDTH, height: HEIGHT, r: 12 },
      style: {
        fill: parent ? base : mixed(accent),
        stroke: parent ? color.lerp(0.38, [theme.border, theme.axis]) : accent,
        lineWidth: parent ? 1.5 : 2,
        strokeNoScale: true,
      },
    },
  ];
  const { title: label, size } = item.caption;
  const title = text(label, -15, '500 ' + size + 'px', parent ? theme.text : accent);
  title.style.lineHeight = 18;
  const value = formatValue(node.value, node.unit);
  const width = format.getTextRect(value, '650 22px system-ui, sans-serif').width;
  const fontSize = 22 * Math.min(1, (WIDTH - 30) / width);
  children.push(title, text(value, 16, '650 ' + fontSize + 'px', theme.tooltipText));
  if (sign) children.push(badge(-WIDTH / 2 - 24, 14, sign, tint, mixed(tint)));
  if (!expanded && node.children.length) children.push(badge(WIDTH / 2, 11, '›', theme.axis, base));
  return children;
}

function renderNode(item, viewport, theme) {
  const { parent, node } = item;
  const { scale, x, y } = viewport;
  const cx = x + item.x * scale,
    cy = y + item.y * scale;
  const children = [];
  if (parent) {
    const from = x + (parent.x + WIDTH / 2) * scale;
    const mid = cx - (STEP / 2) * scale;
    const py = y + parent.y * scale;
    const points = item.hidden
      ? Array.from({ length: 4 }, () => [cx, cy])
      : [
          [from, py],
          [mid, py],
          [mid, cy],
          [cx - (WIDTH / 2) * scale, cy],
        ];
    children.push({
      type: 'polyline',
      silent: true,
      transition: ['shape'],
      shape: { points },
      style: {
        stroke: color.lerp(0.75, [theme.border, theme.axis]),
        lineWidth: Math.max(1.5, 2.4 * scale),
        fill: null,
        lineJoin: 'round',
      },
    });
  }
  // One transform for the entire card, including text and operator.
  children.push({
    type: 'group',
    x: cx,
    y: cy,
    scaleX: item.hidden ? 0 : scale,
    scaleY: item.hidden ? 0 : scale,
    transition: ['x', 'y', 'scaleX', 'scaleY'],
    cursor: node.children.length ? 'pointer' : 'default',
    children: card(item, theme),
  });
  return {
    type: 'group',
    silent: Boolean(item.hidden),
    transition: [],
    children,
  };
}

export function fittedTreeOption(root, dependency, theme, view) {
  const layout = arrangeTree(root, dependency, view);
  for (const item of layout.items) item.caption = caption(item.node.name);
  return {
    animationDuration: 0,
    animationDurationUpdate: 380,
    animationEasingUpdate: 'cubicInOut',
    tooltip: {
      showDelay: 320,
      hideDelay: 60,
      formatter: ({ dataIndex }) => {
        const { node } = layout.items[dataIndex];
        return [
          node.name,
          formatValue(node.value, node.unit),
          node.row[dependency.description],
          node.row[dependency.formula],
        ]
          .filter((v) => v != null)
          .join('\n');
      },
    },
    series: [
      {
        id: 'fitted-tree',
        type: 'custom',
        coordinateSystem: 'none',
        emphasis: { disabled: true },
        data: layout.items.map(({ node }) => ({ id: node.id, name: node.name, value: node.value })),
        renderItem(params, api) {
          // A resize is immediate. Interrupt the old scale before it can overwrite the new fit.
          if (params.actionType === 'resize' && !params.context.viewport)
            api.getZr().clearAnimation();
          params.context.viewport ??= treeViewport(
            layout,
            api.getWidth(),
            api.getHeight(),
            view.zoom,
          );
          return renderNode(layout.items[params.dataIndex], params.context.viewport, theme);
        },
      },
    ],
  };
}

// A manual inspection (pan / wheel) lasts until the next structural change.
export function bindFittedTree(session, action, save, update) {
  const { chart, definition: d, view } = session;
  const plot = chart.getDom();
  const { nodes } = hierarchyRows(
    session.rows,
    { id: d.dimension, parent: d.parent, maxDepth: 20 },
    true,
  );
  function fit(depth) {
    if (depth !== undefined) {
      view.treeDepth = depth;
      delete view.expanded;
    }
    delete view.zoom;
    save();
    update();
  }
  action('Раскрыть всё', () => fit(20));
  action('Свернуть всё', () => fit(0));
  action('Вписать дерево', () => fit());

  let dragged = false;
  chart.on('click', ({ data }) => {
    if (dragged || !data) return;
    const node = nodes.get(data.id);
    if (!node?.children.length) return;
    const expanded = new Set(
      view.expanded ??
        [...nodes.values()]
          .filter(
            (n) =>
              n.children.length && n.depth < (view.treeDepth ?? d.dependency.initialDepth ?? 2),
          )
          .map((n) => n.id),
    );
    if (!expanded.delete(node.id)) expanded.add(node.id);
    view.expanded = [...expanded];
    fit();
  });
  function move(zoom, dx, dy) {
    const clamp = (n, limit) => Math.max(-limit, Math.min(limit, n));
    view.zoom = {
      zoom,
      center: [clamp(dx, (chart.getWidth() * zoom) / 2), clamp(dy, (chart.getHeight() * zoom) / 2)],
    };
    chart.getZr().clearAnimation();
    update(false);
  }
  plot.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const previous = view.zoom?.zoom ?? 1;
      const zoom = Math.max(0.5, Math.min(10, previous * Math.exp(-e.deltaY * 0.0015)));
      const [dx, dy] = view.zoom?.center ?? [0, 0];
      const rect = plot.getBoundingClientRect();
      const x = e.clientX - rect.x - rect.width / 2,
        y = e.clientY - rect.y - rect.height / 2;
      move(zoom, x + ((dx - x) * zoom) / previous, y + ((dy - y) * zoom) / previous);
      save();
    },
    { passive: false },
  );
  let drag;
  plot.addEventListener('pointerdown', (e) => {
    dragged = false;
    if (e.button === 0) drag = { x: e.clientX, y: e.clientY, center: view.zoom?.center ?? [0, 0] };
  });
  plot.addEventListener('pointermove', (e) => {
    if (!drag || !e.buttons) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    dragged = true;
    plot.setPointerCapture(e.pointerId);
    move(view.zoom?.zoom ?? 1, drag.center[0] + dx, drag.center[1] + dy);
  });
  const end = () => {
    if (drag && dragged) save();
    drag = null;
  };
  plot.addEventListener('pointerup', end);
  plot.addEventListener('pointercancel', end);
}
