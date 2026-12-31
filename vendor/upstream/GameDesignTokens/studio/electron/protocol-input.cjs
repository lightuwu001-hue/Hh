/**
 * @gdt/studio — Pointer and keyboard events for the DevTools protocol
 *
 * Owns: the keys that can be pressed, and how an event is written for the protocol.
 * Must not know: which page gets an event, how it is sent, or why.
 */

/** What the protocol needs to know about a key, by its KeyboardEvent.key: .code, .keyCode, and the text it types */
const NAMED_KEYS = {
  Enter: ['Enter', 13, '\r'],
  ' ': ['Space', 32, ' '],
  Tab: ['Tab', 9],
  Escape: ['Escape', 27],
  Backspace: ['Backspace', 8],
  Delete: ['Delete', 46],
  Home: ['Home', 36],
  End: ['End', 35],
  PageUp: ['PageUp', 33],
  PageDown: ['PageDown', 34],
  ArrowUp: ['ArrowUp', 38],
  ArrowDown: ['ArrowDown', 40],
  ArrowLeft: ['ArrowLeft', 37],
  ArrowRight: ['ArrowRight', 39],
};
const KEY_NAMES = Object.keys(NAMED_KEYS);

/** @returns null for a key that is neither named above nor a letter or digit */
function findKey(name) {
  if (Object.hasOwn(NAMED_KEYS, name)) return NAMED_KEYS[name];
  if (!/^[a-z0-9]$/i.test(name)) return null;
  const upper = name.toUpperCase();
  return [`${/\d/.test(name) ? 'Digit' : 'Key'}${upper}`, upper.charCodeAt(0), name];
}

const MOUSE = { move: 'mouseMoved', down: 'mousePressed', up: 'mouseReleased' };

/**
 * @param event { type: 'move' | 'down' | 'up', x, y, held } for the pointer, where `held` is whether its button is
 * down after the event; or { type: 'key', key } for a key that is pressed and let go
 * @returns [method, params][] to send in this order
 */
function describeInput({ type, x, y, held, key }) {
  if (type === 'key') {
    const [code, windowsVirtualKeyCode, text] = findKey(key);
    const send = (step, more) => ['Input.dispatchKeyEvent', { type: step, key, code, windowsVirtualKeyCode, ...more }];
    return [send('rawKeyDown'), ...(text ? [send('char', { text })] : []), send('keyUp')];
  }
  const button = type !== 'move' || held ? 'left' : 'none';
  return [
    ['Input.dispatchMouseEvent', { type: MOUSE[type], x, y, button, buttons: held ? 1 : 0, clickCount: type === 'move' ? 0 : 1 }],
  ];
}

module.exports = { KEY_NAMES, describeInput, findKey };
