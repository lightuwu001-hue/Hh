/**
 * @gdt/studio — State check of a rendered page
 * Finds controls that are disabled and still change their look under the pointer. It sees :disabled and aria-disabled
 * controls and rules that hover the control itself, not a class that only looks disabled or a hovered ancestor.
 *
 * Owns: how that is found out.
 * Must not know: how the page is opened, or what is done about a finding.
 */

/**
 * Runs inside the page, so it uses nothing from outside itself. Every :hover also accepts a marker attribute
 * for a moment, which keeps specificity and order, so the page's own cascade gives the answer.
 */
function findHoveredDisabled() {
  const MARK = 'data-gdt-check-hover';
  const LOOK = [
    'color', 'background-color', 'background-image', 'border-top-color', 'border-bottom-color', 'box-shadow',
    'outline-style', 'outline-color', 'opacity', 'filter', 'transform', 'scale', 'translate', 'text-shadow', 'fill', 'stroke',
  ];
  const changed = [];
  const openHover = (rules) => {
    for (const rule of rules) {
      if (rule.selectorText?.includes(':hover')) {
        changed.push([rule, rule.selectorText]);
        rule.selectorText = rule.selectorText.replace(/:hover(?![\w-])/g, `:is(:hover, [${MARK}])`);
      }
      if (rule.cssRules) openHover(rule.cssRules);
    }
  };
  const look = (control) =>
    [control, ...control.querySelectorAll('*')].flatMap((el) =>
      [null, '::before', '::after'].map((pseudo) => {
        const style = getComputedStyle(el, pseudo);
        // A border or outline without a colour of its own follows the text, which is reported already
        return LOOK.map((name) => {
          const value = style.getPropertyValue(name);
          return name !== 'color' && value === style.color ? 'currentcolor' : value;
        });
      })
    );

  const still = document.createElement('style');
  still.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
  document.head.append(still);
  const found = new Map();
  try {
    for (const sheet of document.styleSheets) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        // A font stylesheet of another host cannot be read, and styles no control
        continue;
      }
      openHover(rules);
    }
    for (const control of document.querySelectorAll(':disabled, [aria-disabled="true"]')) {
      if (!control.checkVisibility() || getComputedStyle(control).pointerEvents === 'none') continue;
      const before = look(control);
      control.setAttribute(MARK, '');
      const after = look(control);
      control.removeAttribute(MARK);
      const names = new Set();
      before.forEach((values, part) =>
        values.forEach((value, i) => {
          if (value !== after[part][i]) names.add(LOOK[i]);
        })
      );
      if (names.size === 0) continue;
      const name = control.getAttribute('class') || control.tagName.toLowerCase();
      found.set(name, `비활성인데 마우스를 올리면 모습이 바뀝니다: ${name} (${[...names].join(', ')})`);
    }
  } finally {
    for (const [rule, selector] of changed) rule.selectorText = selector;
    still.remove();
  }
  return [...found.values()].slice(0, 10);
}

module.exports = { findHoveredDisabled };
