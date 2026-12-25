const modifiers = ['Ctrl', 'Alt', 'Shift'];
const mainKey = /^(?:[A-Z0-9]|F(?:[1-9]|1[0-2]))$/;

function validWidgetShortcut(value) {
  if (value === '') return true;
  if (typeof value !== 'string') return false;
  const parts = value.split('+');
  const key = parts.pop();
  return parts.length >= 1 && parts.length <= modifiers.length &&
    parts.every(part => modifiers.includes(part)) && new Set(parts).size === parts.length && mainKey.test(key);
}

function widgetShortcutFromEvent(event) {
  if (event.metaKey || event.isComposing || event.repeat) return null;
  const code = event.code || '';
  const physicalKey = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(code);
  const key = physicalKey ? physicalKey[1] || physicalKey[2] : event.key?.toUpperCase();
  if (!key || !mainKey.test(key)) return null;
  const held = [event.ctrlKey, event.altKey, event.shiftKey];
  const value = [...modifiers.filter((_, index) => held[index]), key].join('+');
  return validWidgetShortcut(value) ? value : null;
}

module.exports = { validWidgetShortcut, widgetShortcutFromEvent };
