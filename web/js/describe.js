// =====================================================================
//  Result descriptions
//
//  Turns the bytes the 8085 program produced into plain sentences:
//    summary : what the answer means
//    detail  : how the program got there (matches the .asm comments)
//  Uses hex2() from input.js.
// =====================================================================

const charName = v => (v >= 0x20 && v < 0x7F ? `'${String.fromCharCode(v)}'` : `${hex2(v)}H`);

function describeResult(code, input, result) {
  const inHex = `${hex2(input)}H`;

  // ---- errors (8202H = FFH)
  if (code > 0x03) {
    return { summary: `Unknown code byte ${hex2(code)}H`, detail: 'Only 00H, 01H, 02H and 03H are valid, so the program stored FFH.' };
  }
  if (code === 0x01 && result[0] === 0xFF) {
    const high = input >> 4;
    const low = input & 0x0F;
    const bad = [high > 9 ? `the high digit ${hex2(high).slice(1)}` : null, low > 9 ? `the low digit ${hex2(low).slice(1)}` : null]
      .filter(Boolean).join(' and ');
    return { summary: `${inHex} is not valid BCD`, detail: `In BCD every digit must be 0-9, but ${bad} ${bad.includes(' and ') ? 'are' : 'is'} above 9. The program stored FFH.` };
  }
  if (code === 0x03 && result[0] === 0xFF) {
    return { summary: `${charName(input)} is rejected`, detail: `Only '0'-'9' (30H-39H) and 'A'-'F' (41H-46H) are accepted, and ${charName(input)} is ${inHex}. The program stored FFH.` };
  }

  // ---- normal results
  if (code === 0x00) {
    const [hundreds, packed] = result;
    const tens = packed >> 4;
    const units = packed & 0x0F;
    return {
      summary: `${inHex} = ${input} decimal  →  BCD ${hex2(hundreds)} ${hex2(packed)}`,
      detail: `${input} = ${hundreds} hundreds + ${tens} tens + ${units} units. Hundreds go to 8202H; tens and units are packed into 8203H.`,
    };
  }
  if (code === 0x01) {
    const tens = input >> 4;
    const units = input & 0x0F;
    return {
      summary: `BCD ${hex2(input)} = ${result[0]} decimal  →  ${hex2(result[0])}H`,
      detail: `Start with the units digit (${units}) and add 10 once for each ten (${tens} times): ${units} + ${tens} × 10 = ${result[0]}.`,
    };
  }
  if (code === 0x02) {
    const digitText = n => {
      const d = n.toString(16).toUpperCase();
      return n < 10 ? `${d} + 30H = ${hex2(n + 0x30)}H` : `${d} + 30H + 07H = ${hex2(n + 0x37)}H`;
    };
    return {
      summary: `${inHex}  →  characters ${charName(result[0])} ${charName(result[1])}  (${hex2(result[0])} ${hex2(result[1])})`,
      detail: `High digit: ${digitText(input >> 4)}. Low digit: ${digitText(input & 0x0F)}.`,
    };
  }
  if (code === 0x03) {
    const isDigit = input <= 0x39;
    return {
      summary: `${charName(input)} (${inHex})  →  ${hex2(result[0])}H = ${result[0]} decimal`,
      detail: isDigit
        ? `${charName(input)} is a digit, so subtract 30H: ${inHex} - 30H = ${hex2(result[0])}H.`
        : `${charName(input)} is a letter A-F, so subtract 37H: ${inHex} - 37H = ${hex2(result[0])}H.`,
    };
  }
  return { summary: '', detail: '' };
}

if (typeof module !== 'undefined') module.exports = { describeResult };
