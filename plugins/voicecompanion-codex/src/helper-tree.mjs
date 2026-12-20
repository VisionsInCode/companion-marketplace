const canonical = id => typeof id === 'string' && /^\/root(?:\/[a-z0-9_]{1,60}){1,3}$/.test(id);
const parentOf = id => canonical(id) ? id.slice(0, id.lastIndexOf('/')) : null;

// A connector represents an exact observed parent. Never infer relatives from
// a similar prefix, create placeholder agents, or join an orphan to a sibling.
export function helperTree(helpers, maximum = 4) {
  const byId = new Map(helpers.map(helper => [helper.id, helper]));
  const priority = [...helpers.filter(helper => helper.status === 'working').sort((a, b) => a.startedAt - b.startedAt),
    ...helpers.filter(helper => helper.status !== 'working').sort((a, b) => b.endedAt - a.endedAt)];
  const selected = new Map();
  for (const helper of priority) {
    const chain = []; let next = helper;
    while (next && !selected.has(next.id)) { chain.unshift(next); next = byId.get(parentOf(next.id)); }
    if (selected.size + chain.length <= maximum) for (const item of chain) selected.set(item.id, item);
  }
  const nodes = new Map([...selected.values()].map(helper => [helper.id, { helper, children: [], orphan: parentOf(helper.id) !== '/root' && !selected.has(parentOf(helper.id)) }]));
  const roots = [];
  for (const node of nodes.values()) {
    const parent = nodes.get(parentOf(node.helper.id));
    (parent ? parent.children : roots).push(node);
  }
  return { roots, shown: [...selected.values()], hidden: helpers.length - selected.size };
}
