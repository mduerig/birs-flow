(function () {
  "use strict";

  const MIN_SURFABLE = 60;
  const MAX_SURFABLE = 150;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const chart = document.getElementById("flow-chart");
  const tooltip = document.getElementById("chart-tooltip");
  const data = window.FLOW_DATA;
  const margin = { top: 16, right: 22, bottom: 40, left: 54 };
  const chartWidth = 1100;
  const chartHeight = 430;
  const plotWidth = chartWidth - margin.left - margin.right;
  const plotHeight = chartHeight - margin.top - margin.bottom;
  let visibleData = [];
  let activeRange = "all";
  let pendingWheelPan = 0;

  function formatDate(dateString, options) {
    return new Intl.DateTimeFormat("en-GB", options).format(new Date(`${dateString}T12:00:00`));
  }

  function element(name, attributes, text) {
    const node = document.createElementNS(SVG_NS, name);
    Object.entries(attributes || {}).forEach(([key, value]) => node.setAttribute(key, value));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function calculatePeriodStats(entries) {
    const validEntries = entries.filter((entry) => Number.isFinite(entry.value));
    const sortedValues = validEntries.map((entry) => entry.value).sort((a, b) => a - b);
    const percentile = (fraction) => {
      if (!sortedValues.length) return null;
      const position = (sortedValues.length - 1) * fraction;
      const lower = Math.floor(position);
      const upper = Math.ceil(position);
      return sortedValues[lower] + (sortedValues[upper] - sortedValues[lower]) * (position - lower);
    };

    return {
      sortedValues,
      validCount: validEntries.length,
      surfableDays: validEntries.filter((entry) => entry.value >= MIN_SURFABLE && entry.value <= MAX_SURFABLE).length,
      highEntry: validEntries.reduce(
        (maximum, entry) => !maximum || entry.value > maximum.value ? entry : maximum,
        null
      ),
      mean: sortedValues.length
        ? sortedValues.reduce((total, value) => total + value, 0) / sortedValues.length
        : null,
      median: percentile(0.5),
      p80: percentile(0.8),
      p95: percentile(0.95),
      p99: percentile(0.99)
    };
  }

  function updateView() {
    document.querySelectorAll("[data-range]").forEach((button) => {
      const selected = button.dataset.range === activeRange;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });

    const statistics = calculatePeriodStats(visibleData);
    renderChart(statistics);
    renderSummary(statistics);
    const dateFormat = { day: "numeric", month: "short", year: "numeric" };
    document.getElementById("chart-date-range").textContent =
      `${formatDate(visibleData[0].date, dateFormat)} — ${formatDate(visibleData[visibleData.length - 1].date, dateFormat)}`;
    tooltip.hidden = true;
  }

  function setRange(range) {
    pendingWheelPan = 0;
    const latest = new Date(`${data[data.length - 1].date}T12:00:00`);
    const start = new Date(latest);
    if (range !== "all") start.setFullYear(start.getFullYear() - Number(range));
    const startDate = range === "all" ? data[0].date : start.toISOString().slice(0, 10);
    visibleData = data.filter((entry) => entry.date >= startDate);
    activeRange = range;
    updateView();
  }

  function setCustomRange(startIndex, endIndex) {
    const first = Math.min(startIndex, endIndex);
    const last = Math.max(startIndex, endIndex);
    if (last - first < 1) return;

    pendingWheelPan = 0;
    const startDate = visibleData[first].date;
    const endDate = visibleData[last].date;
    visibleData = data.filter((entry) => entry.date >= startDate && entry.date <= endDate);
    activeRange = null;
    updateView();
  }

  function panVisibleWindow(dayOffset) {
    const windowSize = visibleData.length;
    const currentStart = data.findIndex((entry) => entry.date === visibleData[0].date);
    const maximumStart = Math.max(0, data.length - windowSize);
    const nextStart = Math.max(0, Math.min(maximumStart, currentStart + Math.trunc(dayOffset)));
    const actualOffset = nextStart - currentStart;
    if (!actualOffset) return 0;

    visibleData = data.slice(nextStart, nextStart + windowSize);
    updateView();
    return actualOffset;
  }

  function renderSummary(statistics) {
    const latest = data[data.length - 1];
    const isInRange = latest.value >= MIN_SURFABLE && latest.value <= MAX_SURFABLE;

    document.getElementById("latest-flow").textContent = Number.isFinite(latest.value) ? latest.value.toFixed(1) : "—";
    document.getElementById("latest-context").textContent =
      `${formatDate(latest.date, { day: "numeric", month: "short", year: "numeric" })} · ${isInRange ? "within surfable range" : latest.value < MIN_SURFABLE ? "below surfable range" : "above surfable range"}`;
    document.getElementById("surfable-days").textContent = statistics.surfableDays.toLocaleString("en-GB");
    document.getElementById("period-high").textContent = statistics.highEntry ? statistics.highEntry.value.toFixed(1) : "—";
    document.getElementById("period-high-date").textContent = statistics.highEntry
      ? formatDate(statistics.highEntry.date, { day: "numeric", month: "short", year: "numeric" })
      : "No data";
    document.getElementById("surfable-period").textContent = `days in selected period · ${statistics.validCount.toLocaleString("en-GB")} total`;
  }

  function renderChart(statistics) {
    chart.replaceChildren();
    if (!visibleData.length) return;

    const values = statistics.sortedValues;
    const maximum = Math.max(175, Math.ceil(Math.max(...values) / 50) * 50);
    const y = (value) => margin.top + (maximum - value) / maximum * plotHeight;
    const x = (index) => margin.left + index / Math.max(visibleData.length - 1, 1) * plotWidth;
    const inRange = (entry) => entry.value !== null && entry.value >= MIN_SURFABLE && entry.value <= MAX_SURFABLE;

    const band = element("rect", {
      x: margin.left,
      y: y(MAX_SURFABLE),
      width: plotWidth,
      height: y(MIN_SURFABLE) - y(MAX_SURFABLE),
      fill: "rgba(155, 217, 132, 0.11)"
    });
    chart.append(band);

    const tickValues = new Set([0, MIN_SURFABLE, MAX_SURFABLE, maximum]);
    for (let tick = 50; tick < maximum; tick += 50) tickValues.add(tick);
    [...tickValues].sort((a, b) => a - b).forEach((tick) => {
      const threshold = tick === MIN_SURFABLE || tick === MAX_SURFABLE;
      chart.append(element("line", {
        x1: margin.left,
        x2: chartWidth - margin.right,
        y1: y(tick),
        y2: y(tick),
        class: "grid-line",
        stroke: threshold ? "rgba(155, 217, 132, 0.38)" : undefined
      }));
      chart.append(element("text", {
        x: margin.left - 10,
        y: y(tick) + 3,
        "text-anchor": "end",
        class: threshold ? "threshold-label" : "axis-label"
      }, String(tick)));
    });

    const pathFor = (entries) => entries.map((entry, index) =>
      `${index === 0 ? "M" : "L"}${x(entry.index).toFixed(2)},${y(entry.value).toFixed(2)}`
    ).join(" ");
    const points = visibleData.map((entry, index) => ({ ...entry, index, command: index === 0 || visibleData[index - 1].value === null ? "M" : "L" }));
    let flowPath = "";
    points.forEach((point) => {
      if (point.value === null) {
        flowPath += " ";
      } else {
        flowPath += `${point.command}${x(point.index).toFixed(2)},${y(point.value).toFixed(2)} `;
      }
    });
    chart.append(element("path", { d: flowPath, class: "flow-path" }));

    let segment = [];
    const flushSegment = () => {
      if (segment.length > 1) chart.append(element("path", { d: pathFor(segment), class: "surfable-path" }));
      segment = [];
    };
    points.forEach((point, index) => {
      if (!inRange(point)) {
        flushSegment();
        return;
      }
      if (segment.length && point.index !== segment[segment.length - 1].index + 1) flushSegment();
      segment.push(point);
      if (index === points.length - 1) flushSegment();
    });

    const statLines = [
      { label: "Mean", value: statistics.mean, color: "#fff07a", dash: "" },
      { label: "Median", value: statistics.median, color: "#f39cd6", dash: "8 3" },
      { label: "P80", value: statistics.p80, color: "#79d8f6", dash: "6 3" },
      { label: "P95", value: statistics.p95, color: "#b9a2ff", dash: "2 4" },
      { label: "P99", value: statistics.p99, color: "#ffae83", dash: "2 4" }
    ].filter((line) => Number.isFinite(line.value));
    const legend = document.getElementById("stat-legend");
    legend.replaceChildren();
    statLines.forEach((line) => {
      const item = document.createElement("span");
      item.className = "stat-legend-item";
      item.setAttribute("role", "listitem");
      const swatch = document.createElement("span");
      swatch.className = "stat-legend-swatch";
      swatch.style.backgroundColor = line.color;
      item.append(swatch, document.createTextNode(`${line.label} ${line.value.toFixed(1)}`));
      legend.append(item);
    });
    const statLineEnd = chartWidth - margin.right;
    statLines.forEach((line) => {
      chart.append(element("line", {
        x1: margin.left,
        x2: statLineEnd,
        y1: y(line.value),
        y2: y(line.value),
        class: "stat-reference",
        stroke: line.color,
        "stroke-dasharray": line.dash
      }));
    });

    const labelIndexes = new Set([0, Math.floor((visibleData.length - 1) / 2), visibleData.length - 1]);
    [...labelIndexes].forEach((index) => {
      const label = formatDate(visibleData[index].date, { month: "short", year: "numeric" });
      chart.append(element("text", {
        x: x(index),
        y: chartHeight - 12,
        "text-anchor": index === 0 ? "start" : index === visibleData.length - 1 ? "end" : "middle",
        class: "axis-label"
      }, label));
    });

    const brush = element("rect", {
      y: margin.top,
      width: 0,
      height: plotHeight,
      class: "chart-brush-selection",
      visibility: "hidden"
    });
    const cursor = element("line", { y1: margin.top, y2: chartHeight - margin.bottom, class: "chart-cursor", visibility: "hidden" });
    const point = element("circle", { r: 4, class: "chart-point", visibility: "hidden" });
    const hitarea = element("rect", {
      x: margin.left,
      y: margin.top,
      width: plotWidth,
      height: plotHeight,
      class: "chart-hitarea",
      "aria-label": "Hover over the chart to inspect daily flow values"
    });
    chart.append(brush, cursor, point, hitarea);

    const xFromPointer = (event) => {
      const bounds = chart.getBoundingClientRect();
      return Math.max(
        margin.left,
        Math.min(chartWidth - margin.right, (event.clientX - bounds.left) / bounds.width * chartWidth)
      );
    };
    const indexFromX = (svgX) => Math.max(
      0,
      Math.min(visibleData.length - 1, Math.round((svgX - margin.left) / plotWidth * (visibleData.length - 1)))
    );

    const inspectIndex = (index) => {
      const entry = visibleData[index];
      if (entry.value === null) {
        tooltip.hidden = true;
        return;
      }
      const pointX = x(index);
      const pointY = y(entry.value);
      cursor.setAttribute("x1", pointX);
      cursor.setAttribute("x2", pointX);
      cursor.setAttribute("visibility", "visible");
      point.setAttribute("cx", pointX);
      point.setAttribute("cy", pointY);
      point.setAttribute("visibility", "visible");
      tooltip.innerHTML = `<strong>${entry.value.toFixed(1)} m³/s</strong><span>${formatDate(entry.date, { day: "numeric", month: "short", year: "numeric" })} daily mean</span>`;
      tooltip.hidden = false;
      const chartRect = chart.getBoundingClientRect();
      const tooltipLeft = (pointX / chartWidth) * chartRect.width;
      const tooltipTop = (pointY / chartHeight) * chartRect.height;
      tooltip.style.left = `${tooltipLeft}px`;
      tooltip.style.top = `${tooltipTop}px`;
    };

    let dragStartX = null;
    let dragPointerId = null;
    let isDragging = false;
    let isPanning = false;
    hitarea.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      dragStartX = xFromPointer(event);
      dragPointerId = event.pointerId;
      isDragging = false;
      isPanning = event.shiftKey;
      brush.setAttribute("x", dragStartX);
      brush.setAttribute("width", "0");
      brush.setAttribute("visibility", "hidden");
      hitarea.setPointerCapture(event.pointerId);
    });
    hitarea.addEventListener("pointermove", (event) => {
      if (dragStartX !== null && event.pointerId === dragPointerId) {
        const currentX = xFromPointer(event);
        if (isPanning) {
          tooltip.hidden = true;
          return;
        }
        if (Math.abs(currentX - dragStartX) > 6) {
          isDragging = true;
          brush.setAttribute("x", Math.min(currentX, dragStartX));
          brush.setAttribute("width", Math.abs(currentX - dragStartX));
          brush.setAttribute("visibility", "visible");
          tooltip.hidden = true;
        }
        return;
      }
      inspectIndex(indexFromX(xFromPointer(event)));
    });
    hitarea.addEventListener("pointerup", (event) => {
      if (dragStartX === null || event.pointerId !== dragPointerId) return;
      const endX = xFromPointer(event);
      const shouldZoom = isDragging;
      const shouldPan = isPanning;
      const dayOffset = Math.round((dragStartX - endX) / plotWidth * (visibleData.length - 1));
      const startIndex = indexFromX(dragStartX);
      const endIndex = indexFromX(endX);
      dragStartX = null;
      dragPointerId = null;
      isDragging = false;
      isPanning = false;
      brush.setAttribute("visibility", "hidden");
      if (shouldPan) {
        pendingWheelPan = 0;
        panVisibleWindow(dayOffset);
      }
      else if (shouldZoom) setCustomRange(startIndex, endIndex);
    });
    hitarea.addEventListener("pointercancel", () => {
      dragStartX = null;
      dragPointerId = null;
      isDragging = false;
      isPanning = false;
      brush.setAttribute("visibility", "hidden");
    });
    hitarea.addEventListener("pointerleave", () => {
      if (dragStartX === null) {
        cursor.setAttribute("visibility", "hidden");
        point.setAttribute("visibility", "hidden");
        tooltip.hidden = true;
      }
    });
    hitarea.addEventListener("dblclick", (event) => {
      event.preventDefault();
      setRange("all");
    });
    hitarea.addEventListener("wheel", (event) => {
      const delta = event.deltaX || (event.shiftKey ? event.deltaY : 0);
      if (!delta) return;

      const bounds = chart.getBoundingClientRect();
      const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? bounds.width : 1;
      if (visibleData.length === data.length) return;

      pendingWheelPan += delta * scale / bounds.width * chartWidth / plotWidth * (visibleData.length - 1);
      const dayOffset = Math.trunc(pendingWheelPan);
      if (!dayOffset) {
        event.preventDefault();
        return;
      }

      const actualOffset = panVisibleWindow(dayOffset);
      pendingWheelPan = actualOffset === dayOffset ? pendingWheelPan - actualOffset : 0;
      event.preventDefault();
    }, { passive: false });
  }

  if (!Array.isArray(data) || data.length === 0) {
    document.getElementById("data-error").textContent = "The discharge history is unavailable. Please try again after the bundled data has been generated.";
    document.getElementById("data-error").hidden = false;
    return;
  }

  document.getElementById("data-updated").textContent = window.FLOW_META.generatedAt;
  document.querySelectorAll("[data-range]").forEach((button) => {
    button.addEventListener("click", () => setRange(button.dataset.range));
  });
  setRange("all");
})();
