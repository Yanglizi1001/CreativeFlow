const kinds = ['today', 'plan', 'feedback'];
const gap = 8;
const minWidth = 240;
const minHeight = 160;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

function fit(rect, area) {
  const width = clamp(rect.width, Math.min(minWidth, area.width), area.width);
  const height = clamp(rect.height, Math.min(minHeight, area.height), area.height);
  return {
    width, height,
    x: clamp(rect.x, area.x, area.x + area.width - width),
    y: clamp(rect.y, area.y, area.y + area.height - height)
  };
}

const right = r => r.x + r.width;
const bottom = r => r.y + r.height;
const overlaps = (a, b) => a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;

function position(card, display, edge) {
  const area = display.workArea;
  const rect = {...card.rect};
  if (card.dock) rect.x = edge === 'left' ? area.x : right(area) - rect.width;
  return fit(rect, area);
}

function suggested(kind, cards, display, edge, id = kind) {
  const area = display.workArea;
  const size = {width: Math.min(336, area.width), height: Math.min(244, area.height)};
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 4; row++) {
      const card = {
        id, tabs: [kind], active: kind, locked: false, dock: col === 0, display: display.id,
        rect: {...size, x: edge === 'left' ? area.x + col * (size.width + gap) : right(area) - size.width - col * (size.width + gap), y: area.y + 24 + row * (size.height + gap)}
      };
      const bounds = position(card, display, edge);
      if (!cards.some(other => other.display === display.id && overlaps(bounds, position(other, display, edge)))) {
        return {...card, rect: bounds};
      }
    }
  }
  return null;
}

function nextDrop(rect, area, peers, point, bypass, previous) {
  if (bypass) return {rect: fit(rect, area)};
  const target = peers.find(peer => !peer.locked && point.x >= peer.rect.x + 12 &&
    point.x <= right(peer.rect) - 12 && point.y >= peer.rect.y + 4 && point.y <= peer.rect.y + 38);
  if (target) return {rect: fit(rect, area), merge: target.id};

  const candidates = [
    {axis: 'x', value: area.x, key: 'screen:left'},
    {axis: 'x', value: right(area) - rect.width, key: 'screen:right'},
    {axis: 'y', value: area.y, key: 'screen:top'},
    {axis: 'y', value: bottom(area) - rect.height, key: 'screen:bottom'}
  ];
  for (const {id, rect: peer} of peers) {
    if (rect.y < bottom(peer) + 20 && bottom(rect) > peer.y - 20) {
      candidates.push({axis: 'x', value: peer.x - rect.width - gap, key: id + ':left'},
        {axis: 'x', value: right(peer) + gap, key: id + ':right'});
    }
    if (rect.x < right(peer) + 20 && right(rect) > peer.x - 20) {
      candidates.push({axis: 'y', value: peer.y - rect.height - gap, key: id + ':top'},
        {axis: 'y', value: bottom(peer) + gap, key: id + ':bottom'});
    }
    candidates.push({axis: 'x', value: peer.x, key: id + ':align-x'},
      {axis: 'y', value: peer.y, key: id + ':align-y'});
  }
  const bounds = fit(rect, area);
  const snapped = {};
  for (const axis of ['x', 'y']) {
    const nearest = candidates.filter(c => c.axis === axis &&
      Math.abs(c.value - rect[axis]) <= (previous?.[axis] === c.key ? 20 : 12))
      .sort((a,b) => (previous?.[axis] === b.key) - (previous?.[axis] === a.key) ||
        Math.abs(a.value - rect[axis]) - Math.abs(b.value - rect[axis]));
    if (nearest.length) {
      bounds[axis] = nearest[0].value;
      snapped[axis] = nearest[0].key;
    }
  }
  return {rect: fit(bounds, area), snapped};
}

function validateCards(cards) {
  const ids = new Set(), tabs = new Set();
  return Array.isArray(cards) && cards.length <= kinds.length && cards.every(card => {
    if (!card || typeof card.id !== 'string' || ids.has(card.id) || !Number.isInteger(card.display) ||
        !Array.isArray(card.tabs) || !card.tabs.length || !card.tabs.includes(card.active) ||
        !['x','y','width','height'].every(key => Number.isSafeInteger(card.rect?.[key])) ||
        card.rect.width < 1 || card.rect.height < 1) return false;
    ids.add(card.id);
    return card.tabs.every(kind => {
      if (!kinds.includes(kind) || tabs.has(kind)) return false;
      tabs.add(kind);
      return true;
    });
  });
}

module.exports = {kinds, fit, overlaps, position, suggested, nextDrop, validateCards};
