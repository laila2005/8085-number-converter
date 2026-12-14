// =====================================================================
//  Input checking
//
//  Reads what the user typed and turns it into the byte for 8201H.
//  Returns an object:
//    ok      : false = cannot run yet (message says why)
//    value   : the input byte (when ok)
//    note    : extra information, e.g. "Character 'B' = 42H"
//    warning : the program can run, but it will reject this input
//              with FFH (useful to show the error handling)
// =====================================================================

const hex2 = v => v.toString(16).toUpperCase().padStart(2, '0');

const isHexDigitChar = ch => /^[0-9A-F]$/.test(ch);

// Hex -> BCD, BCD -> Hex and Hex -> ASCII take a hex byte: "FF", "ffh", "0FFH".
function readHexInput(code, text) {
  const digits = text.toUpperCase().replace(/H$/, '').replace(/^0(?=[0-9A-F]{2}$)/, '');
  if (!/^[0-9A-F]{1,2}$/.test(digits)) {
    return { ok: false, message: 'Type a hex byte: 1 or 2 digits, 0-9 and A-F (for example FF).' };
  }
  const value = parseInt(digits, 16);

  if (code === 0x01 && ((value >> 4) > 9 || (value & 0x0F) > 9)) {
    return {
      ok: true,
      value,
      warning: `${hex2(value)}H is not valid BCD (each digit must be 0-9). The program will reject it with FFH.`,
    };
  }
  return { ok: true, value };
}

// ASCII -> Hex takes one character ("B") or its code with an H ("42H").
function readAsciiInput(text) {
  let value;
  if (text.length === 1) {
    value = text.charCodeAt(0);
    if (value > 0xFF) return { ok: false, message: 'That character does not fit in one byte.' };
  } else if (/^0?[0-9A-F]{1,2}H$/i.test(text)) {
    value = parseInt(text.slice(0, -1), 16);
  } else {
    return { ok: false, message: 'Type one character (for example B) or its ASCII code with an H (for example 42H).' };
  }

  const ch = String.fromCharCode(value);
  const shown = value >= 0x20 && value < 0x7F ? `'${ch}'` : 'a control character';
  const note = `Character ${shown} = ${hex2(value)}H`;
  if (!isHexDigitChar(ch)) {
    return { ok: true, value, note, warning: `${shown} is not 0-9 or A-F. The program will reject it with FFH.` };
  }
  return { ok: true, value, note };
}

function readInput(code, text) {
  const t = text.trim();
  if (t === '') return { ok: false, message: 'Type a value.' };
  return code === 0x03 ? readAsciiInput(t) : readHexInput(code, t);
}

if (typeof module !== 'undefined') module.exports = { readInput, hex2 };
