import { hierarchyRows } from './analyticsContract.js';
import { color, format } from 'echarts/core';
import { formatValue } from '../ui/format.js';

const WIDTH = 244;
const HEIGHT = 104;
const COLUMN = WIDTH + 72;
const LEVEL = HEIGHT + 96;
const glyphs = { '+': '+', '-': '−', '*': '×', '/': '÷', '=': '=' };

export function initialTreeDepth(dependency = {}, view = {}, width = Infinity) {
  return view.treeDepth ?? (width < 600 ? 0 : (dependency.initialDepth ?? 2));
}

// One top-down layout for every tree. Hidden descendants keep stable data IDs
// for transitions, but reserve no space in the visible bounds.
export function arrangeTree(root, dependency = {}, view = {}) {
  const open = view.expanded && new Set(view.expanded);
  const limit = view.treeDepth ?? dependency.initialDepth ?? 2;
  const items = [];
  const next = [];
  function place(node, parent, depth, index, lowerBound) {
    const start = Math.max(lowerBound, next[depth] ?? 0);
    const item = {
      node,
      parent,
      depth,
      expanded: open ? open.has(node.id) : depth < limit,
      x: start,
      y: depth * LEVEL,
      sign: index > 0 && dependency.operator ? glyphs[parent.node.row[dependency.operator]] : null,
    };
    items.push(item);
    if (parent && (parent.hidden || !parent.expanded)) {
      item.hidden = true;
      item.x = parent.x;
      item.y = parent.y + (parent.hidden ? 0 : HEIGHT / 2 + 12);
      node.children.forEach((child, i) => place(child, item, depth + 1, i, start));
      return item;
    }
    if (node.children.length) {
      const children = node.children.map((child, i) => place(child, item, depth + 1, i, start));
      children.forEach((child, i) => {
        child.previous = children[i - 1];
      });
      if (item.expanded) item.x = (children[0].x + children.at(-1).x) / 2;
    }
    next[depth] = item.x + COLUMN;
    return item;
  }
  if (root) place(root, null, 0, 0, 0);
  const visible = items.filter((item) => !item.hidden);
  const minX = visible.length ? Math.min(...visible.map((item) => item.x)) : 0;
  const maxX = visible.length ? Math.max(...visible.map((item) => item.x)) : 0;
  const maxY = visible.length ? Math.max(...visible.map((item) => item.y)) : 0;
  return { items, minX, maxX, width: maxX - minX + WIDTH, height: maxY + HEIGHT, maxY };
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
    x: width / 2 - ((layout.minX + layout.maxX) / 2) * scale + dx,
    y: height / 2 - (layout.maxY / 2) * scale + dy,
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
function truncate(value, width, font) {
  if (format.getTextRect(value, font).width <= width) return value;
  let end = value.length;
  while (end && format.getTextRect(value.slice(0, end) + '…', font).width > width) end--;
  return value.slice(0, end).trimEnd() + '…';
}
function caption(name) {
  const font = '500 15px system-ui, sans-serif';
  const words = String(name).split(/\s+/);
  let first = '';
  while (
    words.length &&
    format.getTextRect((first + ' ' + words[0]).trim(), font).width <= WIDTH - 32
  )
    first = (first + ' ' + words.shift()).trim();
  if (!first) first = words.shift() || '';
  return (
    truncate(first, WIDTH - 32, font) +
    (words.length ? '\n' + truncate(words.join(' '), WIDTH - 32, font) : '')
  );
}
function card(item, theme) {
  const { node, parent, expanded } = item;
  const accent = theme.palette[0],
    base = theme.tooltip;
  const total = !parent || node.category === 'total';
  const fullValue = formatValue(node.value, node.unit);
  const value =
    format.getTextRect(fullValue, '650 22px system-ui, sans-serif').width > WIDTH - 32
      ? formatValue(node.value, node.unit, true)
      : fullValue;
  const children = [
    {
      type: 'rect',
      shape: { x: -WIDTH / 2, y: -HEIGHT / 2, width: WIDTH, height: HEIGHT, r: 12 },
      style: {
        fill: total ? color.lerp(0.1, [base, accent]) : base,
        stroke: total ? accent : color.lerp(0.38, [theme.border, theme.axis]),
        lineWidth: total ? 2 : 1.5,
        strokeNoScale: true,
        lineDash: node.category === 'auxiliary' ? [4, 3] : undefined,
      },
    },
    text(item.caption, -26, '500 15px', total ? accent : theme.text),
    text(
      truncate(value, WIDTH - 32, '650 22px system-ui, sans-serif'),
      9,
      '650 22px',
      node.value < 0 ? theme.palette[4] : theme.tooltipText,
    ),
  ];
  children[1].style.lineHeight = 18;
  if (node.children.length)
    children.push(
      text(
        (expanded ? 'Свернуть' : 'Раскрыть') + ' · ' + node.children.length,
        35,
        '500 11px',
        theme.axis,
      ),
    );
  return children;
}

function renderNode(item, viewport, theme) {
  const { parent, node } = item;
  const { scale, x, y } = viewport;
  const cx = x + item.x * scale,
    cy = y + item.y * scale;
  const children = [];
  if (parent) {
    const px = x + parent.x * scale;
    const from = y + (parent.y + HEIGHT / 2) * scale;
    const to = cy - (HEIGHT / 2) * scale;
    const mid = (from + to) / 2;
    children.push({
      name: 'hierarchy-link',
      type: 'polyline',
      silent: true,
      transition: ['shape'],
      shape: {
        points: item.hidden
          ? Array.from({ length: 4 }, () => [cx, cy])
          : [
              [px, from],
              [px, mid],
              [cx, mid],
              [cx, to],
            ],
      },
      style: {
        stroke: color.lerp(0.75, [theme.border, theme.axis]),
        lineWidth: Math.max(1.5, 2 * scale),
        fill: null,
        opacity: item.hidden ? 0 : 1,
        lineJoin: 'round',
      },
    });
  }
  // Operators belong to the gap between ordered sibling operands, never to a link or card.
  if (item.sign && item.previous) {
    const tint =
      item.sign === '−'
        ? theme.palette[4]
        : ['×', '÷'].includes(item.sign)
          ? theme.palette[2]
          : theme.palette[0];
    children.push({
      name: 'operand-operator',
      type: 'group',
      silent: true,
      x: item.hidden ? cx : x + ((item.previous.x + item.x) / 2) * scale,
      y: cy,
      scaleX: item.hidden ? 0 : scale,
      scaleY: item.hidden ? 0 : scale,
      transition: ['x', 'y', 'scaleX', 'scaleY'],
      children: [
        {
          type: 'circle',
          shape: { cx: 0, cy: 0, r: 14 },
          style: { fill: theme.tooltip, stroke: tint, lineWidth: 1.5, strokeNoScale: true },
        },
        text(item.sign, -1, '600 20px', tint),
      ],
    });
  }
  children.push({
    name: 'metric-card',
    type: 'group',
    x: cx,
    y: cy,
    scaleX: item.hidden ? 0 : scale,
    scaleY: item.hidden ? 0 : scale,
    transition: ['x', 'y', 'scaleX', 'scaleY'],
    cursor: node.children.length ? 'pointer' : 'default',
    children: card(item, theme),
  });
  return { type: 'group', silent: Boolean(item.hidden), transition: [], children };
}

export function fittedTreeOption(root, dependency = {}, theme, view = {}) {
  const nodes = arrangeTree(root, dependency, view).items;
  return {
    animationDuration: 0,
    animationDurationUpdate: 300,
    animationEasingUpdate: 'cubicInOut',
    tooltip: {
      // ECharts does not cancel delayed item tooltips on dispose. Keep tree
      // tooltips synchronous so switching to the table leaves no pending show.
      showDelay: 0,
      hideDelay: 60,
      formatter: ({ dataIndex }) => {
        const { node } = nodes[dataIndex];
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
        data: nodes.map(({ node }) => ({ id: node.id, name: node.name, value: node.value })),
        renderItem(params, api) {
          if (!params.context.layout) {
            params.context.layout = arrangeTree(root, dependency, {
              ...view,
              treeDepth: initialTreeDepth(dependency, view, api.getWidth()),
            });
            for (const item of params.context.layout.items) item.caption = caption(item.node.name);
            params.context.viewport = treeViewport(
              params.context.layout,
              api.getWidth(),
              api.getHeight(),
              view.zoom,
            );
          }
          return renderNode(
            params.context.layout.items[params.dataIndex],
            params.context.viewport,
            theme,
          );
        },
      },
    ],
  };
}

export function bindFittedTree(session, action, save, update) {
  const { chart, definition: d, view } = session;
  const dependency = d.dependency || {};
  const plot = chart.getDom();
  const model = hierarchyRows(
    session.rows,
    { id: d.dimension, parent: d.parent, maxDepth: 20 },
    true,
  );
  const root = model.roots[0];
  const controls = plot.parentElement.querySelector('.analytics-controls');
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Ветка дерева');
  select.style.maxWidth = 'min(260px, 100%)';
  const status = document.createElement('output');
  status.setAttribute('aria-live', 'polite');
  let selected = root.id;
  const layout = () =>
    arrangeTree(root, dependency, {
      ...view,
      treeDepth: initialTreeDepth(dependency, view, chart.getWidth()),
    });
  function sync() {
    const visible = layout().items.filter((item) => !item.hidden);
    const branches = visible.filter((item) => item.node.children.length);
    if (!branches.some((item) => item.node.id === selected)) selected = root.id;
    select.replaceChildren(
      ...branches.map((item) => {
        const option = document.createElement('option');
        option.value = item.node.id;
        option.textContent = '› '.repeat(item.depth) + item.node.row[d.pointLabel || d.dimension];
        return option;
      }),
    );
    select.value = selected;
    select.disabled = branches.length === 0;
    toggle.disabled = branches.length === 0;
    toggle.textContent = branches.find((item) => item.node.id === selected)?.expanded
      ? 'Свернуть выбранную ветку'
      : 'Раскрыть выбранную ветку';
    const message = 'Видно ' + visible.length + ' из ' + model.nodes.size + ' показателей';
    if (status.textContent !== message) status.textContent = message;
  }
  function fit(depth) {
    if (depth !== undefined) {
      view.treeDepth = depth;
      delete view.expanded;
    }
    delete view.zoom;
    save();
    update();
    sync();
  }
  function toggleBranch(id) {
    const node = model.nodes.get(id);
    if (!node?.children.length) return;
    const expanded = new Set(
      view.expanded ??
        [...model.nodes.values()]
          .filter(
            (n) =>
              n.children.length && n.depth < initialTreeDepth(dependency, view, chart.getWidth()),
          )
          .map((n) => n.id),
    );
    if (!expanded.delete(id)) expanded.add(id);
    view.expanded = [...expanded];
    selected = id;
    fit();
  }
  action('Раскрыть всё', () => fit(20));
  action('Свернуть всё', () => fit(0));
  action('Вписать дерево', () => fit());
  function move(zoom, dx, dy) {
    const current = layout(),
      fitScale = treeViewport(current, chart.getWidth(), chart.getHeight()).scale;
    const clamp = (n, extent, viewport) => {
      const limit =
        Math.max(0, (extent * fitScale * zoom - viewport) / 2) + Math.min(48, viewport / 4);
      return Math.max(-limit, Math.min(limit, n));
    };
    view.zoom = {
      zoom,
      center: [
        clamp(dx, current.width, chart.getWidth()),
        clamp(dy, current.height, chart.getHeight()),
      ],
    };
    chart.getZr().clearAnimation();
    update(false);
  }
  function magnify(factor) {
    const [dx, dy] = view.zoom?.center ?? [0, 0];
    move(Math.max(0.5, Math.min(10, (view.zoom?.zoom ?? 1) * factor)), dx, dy);
    save();
  }
  action('Увеличить', () => magnify(1.25));
  action('Уменьшить', () => magnify(0.8));
  controls.append(select);
  const toggle = action('Раскрыть выбранную ветку', () => toggleBranch(selected));
  select.addEventListener('change', () => {
    selected = select.value;
    sync();
  });
  controls.append(status);
  const hint = document.createElement('span');
  hint.textContent =
    'Ctrl/⌘ + колесо — масштаб. Перетаскивание — панорама. Полные значения доступны в таблице.';
  hint.style.cssText = 'flex-basis:100%;font-size:12px;line-height:1.4;color:var(--muted)';
  controls.append(hint);
  plot.style.touchAction = 'pan-y';
  let dragged = false,
    drag;
  const click = ({ data }) => {
    if (!dragged && data) toggleBranch(data.id);
  };
  chart.on('click', click);
  const wheel = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const previous = view.zoom?.zoom ?? 1;
    const zoom = Math.max(0.5, Math.min(10, previous * Math.exp(-e.deltaY * 0.0015)));
    const [dx, dy] = view.zoom?.center ?? [0, 0];
    const rect = plot.getBoundingClientRect();
    const x = e.clientX - rect.x - rect.width / 2,
      y = e.clientY - rect.y - rect.height / 2;
    move(zoom, x + ((dx - x) * zoom) / previous, y + ((dy - y) * zoom) / previous);
    save();
  };
  const down = (e) => {
    dragged = false;
    if (e.button === 0)
      drag = {
        x: e.clientX,
        y: e.clientY,
        center: view.zoom?.center ?? [0, 0],
        touch: e.pointerType === 'touch',
      };
  };
  const pointer = (e) => {
    if (!drag || !e.buttons) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (
      (!dragged && Math.hypot(dx, dy) < 5) ||
      (drag.touch && !dragged && Math.abs(dy) > Math.abs(dx))
    )
      return;
    dragged = true;
    plot.setPointerCapture(e.pointerId);
    move(view.zoom?.zoom ?? 1, drag.center[0] + dx, drag.center[1] + dy);
  };
  const end = (e) => {
    if (drag && dragged) save();
    if (plot.hasPointerCapture(e.pointerId)) plot.releasePointerCapture(e.pointerId);
    drag = null;
  };
  plot.addEventListener('wheel', wheel, { passive: false });
  plot.addEventListener('pointerdown', down);
  plot.addEventListener('pointermove', pointer);
  plot.addEventListener('pointerup', end);
  plot.addEventListener('pointercancel', end);
  const resize = new ResizeObserver(sync);
  resize.observe(plot);
  sync();
  return () => {
    resize.disconnect();
    chart.off('click', click);
    plot.removeEventListener('wheel', wheel);
    plot.removeEventListener('pointerdown', down);
    plot.removeEventListener('pointermove', pointer);
    plot.removeEventListener('pointerup', end);
    plot.removeEventListener('pointercancel', end);
  };
}
