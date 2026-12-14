// =====================================================================
//  7-segment display
//
//  Draws characters as 7-segment digits, like the trainer kit display.
//  Segment names:        a
//                      f   b
//                        g
//                      e   c
//                        d
// =====================================================================

const SEGMENTS_FOR = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg',
  '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
  'A': 'abcefg', 'B': 'cdefg', 'C': 'adef', 'D': 'bcdeg', 'E': 'adefg', 'F': 'aefg',
  'H': 'bcefg', 'L': 'def', 'P': 'abefg', 'R': 'eg', 'U': 'bcdef',
  '-': 'g', ' ': '',
};

// Position of each segment inside a 60 x 100 box.
const SEGMENT_SHAPES = {
  a: '<rect x="14" y="4" width="32" height="8" rx="4"/>',
  b: '<rect x="46" y="12" width="8" height="35" rx="4"/>',
  c: '<rect x="46" y="53" width="8" height="35" rx="4"/>',
  d: '<rect x="14" y="88" width="32" height="8" rx="4"/>',
  e: '<rect x="6" y="53" width="8" height="35" rx="4"/>',
  f: '<rect x="6" y="12" width="8" height="35" rx="4"/>',
  g: '<rect x="14" y="46" width="32" height="8" rx="4"/>',
};

// SVG for one digit. Lit segments get class "on", the rest "off".
function digitSvg(char, withDot = false) {
  const lit = SEGMENTS_FOR[char.toUpperCase()] ?? '';
  let shapes = '';
  for (const [name, shape] of Object.entries(SEGMENT_SHAPES)) {
    const cls = lit.includes(name) ? 'on' : 'off';
    shapes += shape.replace('<rect', `<rect class="${cls}"`);
  }
  shapes += `<circle class="${withDot ? 'on' : 'off'}" cx="62" cy="92" r="4.5"/>`;
  return `<svg class="digit" viewBox="0 0 70 100" aria-hidden="true"><g transform="skewX(-6) translate(8 0)">${shapes}</g></svg>`;
}

// Draw a whole string (e.g. "8202") into an element.
function renderSevenSeg(element, text) {
  element.innerHTML = [...text].map(ch => digitSvg(ch)).join('');
  element.setAttribute('aria-label', text.trim() || 'blank');
}
