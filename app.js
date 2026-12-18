(() => {
  const element = id => document.getElementById(id);
  const collection = window.ecoMapData?.objects;
  const geography = window.ecoMapData?.geography;
  if (!window.L || !window.mapNavigation || !collection || !geography) {
    element("load-error").hidden = false;
    return;
  }

  const categories = { water: "Качество воды", waste: "Место накопления ТКО" };
  const statuses = { confirmed: "Подтверждено источником", needs_check: "Требует проверки" };
  const nodes = collection.features.map(({ properties, geometry }) => ({
    ...properties, longitude: geometry.coordinates[0], latitude: geometry.coordinates[1],
  }));
  const bounds = L.latLngBounds(collection.study_bounds);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const map = L.map("map", {
    maxZoom: 17, minZoom: 11, zoomSnap: .25, scrollWheelZoom: true, zoomControl: false,
    fadeAnimation: !reducedMotion, maxBounds: [[55.604, 37.645], [55.69, 37.837]], maxBoundsViscosity: 1,
  });
  L.control.zoom({ zoomInTitle: "Приблизить", zoomOutTitle: "Отдалить" }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com/" target="_blank" rel="noopener noreferrer">Leaflet</a>');

  const osmCredit = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
  const baseStyles = {
    water: { stroke: false, fillRule: "nonzero", fillColor: "#95cde8", fillOpacity: 1 },
    building: { stroke: false, fillRule: "nonzero", fillColor: "#d7d9d4", fillOpacity: 1 },
    park: { stroke: false, fillRule: "nonzero", fillColor: "#bcdeb8", fillOpacity: 1 },
    trunk: { color: "#ffe2a5", weight: 4, opacity: 1 },
    road: { color: "#fffefd", weight: 2, opacity: .94 },
  };
  L.geoJSON(geography, {
    attribution: `${osmCredit} · <a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · © OpenMapTiles`,
    renderer: L.canvas({ padding: .18 }),
    interactive: false,
    style: feature => baseStyles[feature.properties.kind],
  }).addTo(map);
  const labels = L.layerGroup().addTo(map);
  // Place text in screen space, reserving room around visible markers and controls.
  const names = geography.labels.map(([kind, name, line]) => {
    const coords = line.map(([x, y]) => L.latLng(y, x));
    return { kind, name, coords, size: coords[0].distanceTo(coords.at(-1)) };
  }).sort((a,b) => b.size - a.size);
  const labelOrder = ["place", "poi", "transportation_name"];
  const measure = document.createElement("canvas").getContext("2d");
  function drawLabels() {
    labels.clearLayers();
    const zoom = map.getZoom();
    const size = map.getSize();
    const used = new Set();
    const occupied = [[0, 0, 53, 91]];
    layer.eachLayer(marker => {
      const {x,y} = map.latLngToContainerPoint(marker.getLatLng());
      occupied.push([x-21, y-21, x+21, y+21]);
    });
    function add(name, point, kind, angle = 0) {
      measure.font = kind === "place" ? "bold 14px Segoe UI" : "12px Segoe UI";
      const w = measure.measureText(name).width / 2 + 6;
      const dx = Math.abs(Math.cos(angle))*w + 5, dy = Math.abs(Math.sin(angle))*w + 10;
      const {x,y} = point;
      if (x-dx<1 || x+dx>size.x || y-dy<0 || y+dy>size.y-24) return;
      if (occupied.some(([l,t,r,b]) => x+dx>l && x-dx<r && y+dy>t && y-dy<b)) return;
      occupied.push([x-dx,y-dy,x+dx,y+dy]);
      const el = document.createElement("span");
      el.textContent = name;
      el.style.transform = "translate(-50%, -50%) rotate(" + angle + "rad)";
      L.marker(map.containerPointToLatLng(point), {
        icon: L.divIcon({ className: "area-label " + kind, html: el, iconSize:[0,0] }),
        interactive:false, keyboard:false, zIndexOffset:-2000
      }).addTo(labels);
      used.add(name);
    }
    for (const kind of labelOrder) {
      if (kind === "poi" && zoom < 13.75) continue;
      if (kind === "transportation_name" && zoom < 12.75) continue;
      for (const item of names) {
        const {coords, name} = item;
        if (kind !== item.kind || used.has(name)) continue;
        const start = map.latLngToContainerPoint(coords[0]);
        if (kind === "place") {
          for (const dy of [0,-30,30,-52,52]) {
            if (!used.has(name)) add(name, start.add([0,dy]), kind);
          }
        } else if (kind === "poi") {
          add(name, start, kind);
        } else {
          const end = map.latLngToContainerPoint(coords.at(-1));
          if (start.distanceTo(end) < name.length*6 + 14) continue;
          let angle = Math.atan2(end.y-start.y,end.x-start.x);
          if (angle > Math.PI/2) angle -= Math.PI;
          if (angle < -Math.PI/2) angle += Math.PI;
          add(name, start.add(end).divideBy(2), kind, angle);
        }
      }
    }
  }

  const layer = L.layerGroup().addTo(map);
  const date = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "UTC" });
  const datum = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 5, useGrouping: false });
  const search = element("search");
  const status = element("status");
  const buttons = [...document.querySelectorAll(".chip")];
  const params = new URLSearchParams(location.search);
  let category = Object.hasOwn(categories, params.get("category")) ? params.get("category") : "";
  status.value = Object.hasOwn(statuses, params.get("status")) ? params.get("status") : "";
  search.value = params.get("q") || "";
  let visibleNodes = [];
  let selected = null;
  const workspace = document.querySelector(".workspace");
  const expand = element("expand");
  function toggleExpanded() {
    const active = workspace.classList.toggle("expanded");
    document.body.classList.toggle("lock", active);
    expand.textContent = active ? "Свернуть" : "Развернуть";
    expand.setAttribute("aria-pressed", String(active));
    map.invalidateSize({pan:false});
    if (selected) map.panTo([selected.latitude, selected.longitude], {animate:false});
    else fitTerritory();
  }
  expand.addEventListener("click", toggleExpanded);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || dialog.open) return;
    if (selected) setSelected(null);
    else if (workspace.classList.contains("expanded")) toggleExpanded();
  });

  function updateUrl() {
    if (location.protocol === "file:") return;
    const url = new URL(location.href);
    const filters = { category, status: status.value, q: search.value.trim(), object: selected?.id };
    for (const [key, value] of Object.entries(filters)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, "", url);
  }

  function card(node) {
    const root = document.createElement("article");
    root.className = "feature-card";
    const badge = document.createElement("span");
    badge.className = `badge ${node.verification_status}`;
    badge.textContent = statuses[node.verification_status];
    const title = document.createElement("h3");
    title.textContent = node.title;
    const description = document.createElement("p");
    description.textContent = node.description;
    const details = document.createElement("dl");
    for (const [name, value] of [
      ["Тип", categories[node.category]],
      ["Ориентир", node.landmark],
      ["Дата сведений", node.observed_date.length === 4 ? node.observed_date + " год" : date.format(new Date(node.observed_date))],
      ["Координаты", `${datum.format(node.latitude)}° с. ш., ${datum.format(node.longitude)}° в. д.`],
    ]) {
      const key = document.createElement("dt");
      key.textContent = name;
      const item = document.createElement("dd");
      item.textContent = value;
      details.append(key, item);
    }
    const note = document.createElement("p");
    note.className = "meta";
    note.textContent = node.note;
    const source = document.createElement("a");
    source.href = node.source_url;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.textContent = node.source_name + " ↗";
    const locator = document.createElement("small");
    locator.textContent = node.source_locator;
    const sourceTitle = document.createElement("strong");
    sourceTitle.textContent = "Источник";
    root.append(badge, title, description, details, note, sourceTitle, source, locator);
    return root;
  }

  const mobile = matchMedia("(max-width: 790px)");
  const dialog = element("object-dialog");
  const detail = element("detail");
  const back = element("back");
  const listHead = document.querySelector(".catalogue-head");
  dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
  element("locate").addEventListener("click", () => {
    dialog.close();
    document.querySelector(".map-panel").scrollIntoView({block:"center"});
  });
  dialog.addEventListener("close", () => {
    if (selected && !dialog.open) setSelected(null);
  });
  mobile.addEventListener("change", () => setSelected(null));
  back.addEventListener("click", () => {
    const old = selected;
    setSelected(null);
    applyFilters();
    const button = element("results").children[visibleNodes.indexOf(old)]?.firstChild;
    button?.focus({preventScroll:true});
    button?.scrollIntoView({block:"nearest"});
  });
  map.on("click", () => { if (selected) setSelected(null); });

  function setSelected(node, action = {}) {
    selected = node;
    const sidebar = Boolean(node && !mobile.matches);
    detail.hidden = !sidebar;
    listHead.hidden = element("results").hidden = sidebar;
    element("detail-content").replaceChildren();
    element("dialog-content").replaceChildren();
    renderList();
    renderMarkers();
    updateUrl();
    if (!node) {
      if (dialog.open) dialog.close();
      return;
    }
    const point = [node.latitude, node.longitude];
    const content = card(node);
    map.setView(point, Math.max(map.getZoom(), action.fromList ? 15 : 14), { animate:false });
    if (mobile.matches) {
      content.querySelector("h3").id = "dialog-title";
      element("dialog-content").replaceChildren(content);
      if (!dialog.open) dialog.showModal();
    } else {
      element("detail-content").replaceChildren(content);
      detail.scrollTop = 0;
      back.focus({preventScroll:true});
    }
  }

  function markerAt(point, inner, label) {
    return L.marker(point, {
      title: label, alt: label, bubblingMouseEvents: false,
      icon: L.divIcon({ className: "eco-marker", html: inner, iconSize: [36, 36], iconAnchor: [18, 18] }),
    }).addTo(layer);
  }

  const recyclingIcon = [0, 120, 240].map(angle =>
    `<path transform="rotate(${angle} 12 12)" stroke-width="2.3" d="M19.9 12.7l1.9 3.3q1.45 2.5-1.6 2.5h-7.5m2.8-2.8-2.8 2.8 2.8 2.8"/>`
  ).join("");

  function renderMarkers() {
    layer.clearLayers();
    const groups = window.mapNavigation.clusterNodes(
      visibleNodes.filter(node => node !== selected),
      (latitude, longitude) => map.project([latitude, longitude]), 44,
    );
    if (selected) groups.push([selected]);
    for (const group of groups) {
      const node = group[0];
      const inner = document.createElement("span");
      inner.setAttribute("aria-hidden", "true");
      if (group.length > 1) {
        const groupBounds = L.latLngBounds(group.map(item => [item.latitude, item.longitude]));
        inner.className = "cluster";
        inner.textContent = group.length;
        const marker = markerAt(groupBounds.getCenter(), inner, `Группа из ${group.length} объектов. Приблизить.`);
        marker.on("click", () => {
          if (map.getZoom() === map.getMaxZoom() || groupBounds.getSouthWest().equals(groupBounds.getNorthEast())) {
            setSelected(group[0]);
          } else {
            map.fitBounds(groupBounds, { maxZoom: map.getMaxZoom(), padding: [52, 52], animate: !reducedMotion });
          }
        });
      } else {
        inner.className = `marker ${node.category} ${node.verification_status}${node === selected ? " selected" : ""}`;
        inner.innerHTML = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">' +
          (node.category === "water" ? '<path d="M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0c0-5-5-9-7-13Z M9 15a3 3 0 0 0 3 3"/>' : recyclingIcon) + '</svg>';
        const marker = markerAt([node.latitude, node.longitude], inner, node.title);
        marker.getElement().dataset.node = node.id;
        marker.getElement().setAttribute("aria-label", node.title + ". " + statuses[node.verification_status]);
        if (node === selected) marker.setZIndexOffset(1000);
        marker.on("click", () => setSelected(node));
      }
    }
    drawLabels();
  }

  function renderList() {
    const list = element("results");
    const scrollTop = list.scrollTop;
    list.replaceChildren();
    for (const node of visibleNodes) {
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "result";
      if (selected === node) button.setAttribute("aria-current", "true");
      const swatch = document.createElement("i");
      swatch.className = `swatch ${node.category}`;
      swatch.setAttribute("aria-hidden", "true");
      const text = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = node.title;
      const subtitle = document.createElement("small");
      subtitle.className = node.verification_status === "needs_check" ? "check" : "";
      subtitle.textContent = statuses[node.verification_status];
      text.append(title, subtitle);
      button.append(swatch, text);
      button.addEventListener("click", () => setSelected(node, { fromList: true }));
      li.append(button);
      list.append(li);
    }
    list.scrollTop = scrollTop;
    const index = visibleNodes.indexOf(selected);
    element("count").textContent = `${visibleNodes.length} / ${nodes.length}`;
    element("count").setAttribute("aria-label", `Показано ${visibleNodes.length} из ${nodes.length}`);
    element("empty").hidden = visibleNodes.length > 0;
    element("position").textContent = selected ? `Объект ${index + 1} из ${visibleNodes.length}` : "Выберите объект";
    element("previous").disabled = element("next").disabled = visibleNodes.length === 0;
  }

  const normalize = value => value.trim().toLocaleLowerCase("ru").replaceAll("ё", "е");
  function applyFilters() {
    const query = normalize(search.value);
    visibleNodes = nodes.filter(node =>
      (!category || node.category === category) &&
      (!status.value || node.verification_status === status.value) &&
      normalize(`${node.title} ${node.landmark} ${node.source_locator}`).includes(query)
    );
    if (selected) setSelected(null);
    element("reset-all").hidden = !(query || status.value || category);
    if (visibleNodes.length === nodes.length || !visibleNodes.length) fitTerritory();
    else map.fitBounds(visibleNodes.map(n => [n.latitude, n.longitude]), {maxZoom:15, padding:[36,40],animate:false});
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.category === category));
    }
    renderList();
    renderMarkers();
    updateUrl();
  }

  function fitTerritory() {
    map.setMinZoom(11);
    map.fitBounds(bounds, { padding: [19, 20], maxZoom: 14, animate: false });
    map.setMinZoom(map.getZoom());
  }

  for (const button of buttons) {
    button.addEventListener("click", () => {
      category = button.dataset.category;
      applyFilters();
    });
  }
  status.addEventListener("change", applyFilters);
  search.addEventListener("input", applyFilters);
  element("reset-all").addEventListener("click", () => element("clear").click());
  element("clear").addEventListener("click", () => {
    category = status.value = search.value = "";
    applyFilters();
    search.focus();
  });
  element("reset-view").addEventListener("click", () => {
    setSelected(null);
    fitTerritory();
  });
  element("previous").addEventListener("click", () => {
    setSelected(window.mapNavigation.adjacentNode(visibleNodes, selected?.id, -1), { fromList: true });
  });
  element("next").addEventListener("click", () => {
    setSelected(window.mapNavigation.adjacentNode(visibleNodes, selected?.id, 1), { fromList: true });
  });
  element("updated").dateTime = collection.updated_at;
  element("updated").textContent = date.format(new Date(collection.updated_at));
  fitTerritory();
  map.on("zoomend", renderMarkers);
  map.on("moveend", drawLabels);
  map.on("resize", () => {
    if (!selected) fitTerritory();
  });
  applyFilters();
  const first = visibleNodes.find(node => node.id === params.get("object"));
  if (first) setSelected(first);
})();
