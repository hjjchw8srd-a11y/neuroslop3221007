// Adapted from posttech-hak's MapBranchNavigator.tsx and mapGeometry.ts.
// The original map uses cyclic browsing and screen-space marker grouping.
(() => {
  function adjacentNode(nodes, activeId, direction) {
    if (nodes.length === 0) return null;
    const index = nodes.findIndex(node => node.id === activeId);
    const next = index < 0
      ? (direction > 0 ? 0 : nodes.length - 1)
      : (index + direction + nodes.length) % nodes.length;
    return nodes[next];
  }

  function clusterNodes(nodes, project, radius = 38) {
    const groups = [];
    const cells = new Map();
    for (const node of nodes) {
      const { x, y } = project(node.latitude, node.longitude);
      const cx = Math.floor(x / radius);
      const cy = Math.floor(y / radius);
      let found;
      for (let dx = -1; dx <= 1 && !found; dx++) {
        for (let dy = -1; dy <= 1 && !found; dy++) {
          found = cells.get(`${cx + dx}:${cy + dy}`)
            ?.find(group => Math.hypot(group.x - x, group.y - y) < radius);
        }
      }
      if (found) {
        found.nodes.push(node);
      } else {
        const key = `${cx}:${cy}`;
        const group = { x, y, nodes: [node] };
        cells.set(key, [...(cells.get(key) ?? []), group]);
        groups.push(group);
      }
    }
    return groups.map(group => group.nodes);
  }

  window.mapNavigation = { adjacentNode, clusterNodes };
})();
