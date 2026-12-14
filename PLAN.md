# Number System Converter: Project Plan

## 1. The assignment

One main program and three subroutines (plus one stretch routine), sharing a fixed memory layout:

| Address | Role | Notes |
|---|---|---|
| `8200H` | **Code byte** picks the routine | `00` Hex→BCD · `01` BCD→Hex · `02` Hex→ASCII · `03` ASCII→Hex (stretch) |
| `8201H` | **Input** byte | |
| `8202H`+ | **Result** | 1 or 2 bytes, depending on the routine |

Required tests:

| Routine | Input | Expected output |
|---|---|---|
| Hex → BCD | `FFH` | `8202H = 02H`, `8203H = 55H` (255) |
| BCD → Hex | `99H` | `8202H = 63H` |
| Hex → ASCII | `3AH` | `8202H = 33H ('3')`, `8203H = 41H ('A')` |
| ASCII → Hex (stretch) | `'B'` (42H) | `8202H = 0BH`; `'G'` → rejected |

**Setup (confirmed):** Intel **8085**. The lab uses **GNUSim8085** and an 8085 trainer kit. The program is loaded at `8000H`, the stack is at `8FFFH`, and the program ends with `HLT`.

**GNUSim8085 compatibility:** the `.asm` uses no directives (`ORG`/`EQU`); you set the load address in GNUSim8085's "Load me at" box. Every label ends with a colon, every hex number starts with a digit (`0FFH`), and comments start with `;`.

**Error convention (my addition, applies to every routine):** invalid input writes `FFH` to `8202H`. That value can never be a valid result for BCD→Hex (max 63H) or ASCII→Hex (max 0FH), so it is unambiguous. An unknown code byte (≥ 04H) also writes `FFH`.

---

## 2. Deliverables

1. **`asm/converter.asm`**: the real 8085 program. It runs as-is in GNUSim8085 / Sim8085 and on a trainer kit. This is the graded core.
2. **A web app, "8085 Converter Lab"**: assembles and runs that same `.asm` file on a built-in 8085 emulator, with a clear, attractive UI and debugging and verification tools. The UI never fakes the result in JavaScript: it runs the actual machine code.
3. **Automated tests** for the emulator and every routine.
4. **Short report** (`docs/REPORT.md` plus a printable page from the app): algorithms, flowcharts, listing with opcodes, and test evidence.

---

## 3. The 8085 program: algorithms

### Main program (dispatcher)
Read the code byte, compare it with 00H, 01H, 02H and 03H in turn, `CALL` the matching routine, then `HLT`. Any other code writes FFH. The final code is in `asm/converter.asm`.

### 00: Hex → BCD (repeated subtraction)
Subtract 100 (64H) while possible and count the hundreds in B. Then subtract 10 (0AH) and count the tens in C. What remains is the units.
Store `B` → 8202H and `(C << 4) | units` → 8203H.
*FFH: 255 → 2 hundreds, 5 tens, 5 units → `02 55`* ✓

### 01: BCD → Hex (repeated addition)
Split the nibbles. **Validate that both nibbles are ≤ 9** (else FFH). Then start with the units digit and add 10 once for every ten. This mirrors the repeated subtraction in Hex→BCD, which makes it easy to explain.
*99H: 9×10 + 9 = 99 = 63H* ✓

### 02: Hex → ASCII
Rotate the high nibble down with 4×`RRC` and mask it. A shared helper `TOCHAR` turns a nibble into a character: if the nibble is < 0AH it adds 30H, otherwise it adds 37H. Apply it to the high nibble → 8202H and to the low nibble → 8203H.
*3AH: '3' = 33H, 'A' = 41H* ✓

### 03: ASCII → Hex (stretch)
Range checks with `CPI` / `JC` / `JNC`:
- `< 30H` → reject
- `30H–39H` → subtract 30H
- `3AH–40H` → reject
- `41H–46H` → subtract 37H
- `> 46H` → reject (lowercase is rejected too, as the spec says)

The result goes to 8202H, or FFH on rejection.

**Code style rule: simple and explainable.** We will be questioned on the code, so the code uses plain loops, no tricks, no optional extras (no PUSH/POP register saving), and short plain-English comments.

> **Phase 1 status: done.** `asm/converter.asm` is written (217 bytes, `8000H`–`80D8H`). A machine check passed all 17 tests and all 1,276 possible cases (4 routines × 256 inputs + 252 bad codes). The opcode listing for hand entry is in `docs/LISTING.md`. **Checked in real GNUSim8085 (2026-12-14):** all 5 cases pass. FFH→02 55, 99H→63, 3AH→33 41, 'B'→0B, 'G'→FF. The program stopped at HLT each time. GNUSim8085's input boxes take **decimal** (Load me at = 32768 for 8000H); `docs/LISTING.md` has the steps and a decimal table. **Still to do:** a run on the trainer kit when you have it.

---

## 4. Web app architecture (no frameworks, works offline)

```
Numbering system converter/
├── asm/converter.asm          ← single source of truth
├── web/
│   ├── index.html
│   ├── css/styles.css
│   └── js/
│       ├── cpu8085.js         8085 emulator: registers, flags, 64 KB memory, T-state counts
│       ├── assembler.js       two-pass 8085 assembler → bytes + listing + labels + errors by line
│       ├── reference.js       plain-JS conversions, used only to double-check the CPU
│       ├── program.js         GENERATED copy of converter.asm (so the page works from file://)
│       ├── converter.js       puts code + input in memory, runs the program, reads 8202H
│       └── app.js             UI wiring
├── tools/build.js             npm run build → regenerates program.js and docs/LISTING.md
├── tests/                     npm test → emulator, assembler and converter tests
└── docs/LISTING.md, docs/REPORT.md
```

Why plain HTML/JS: you open `index.html` and it works on any lab PC, it has no install, and you hand in one folder. Node is only needed to run the tests and the build.

**Emulator scope:** the full 8085 instruction set, organised by opcode pattern (MOV block, ALU block, MVI/INR/DCR, register pairs, jumps/calls/returns, then the rest one by one). Every instruction records its T-states.

> **Phase 2 status: done.** The engine (`cpu8085.js`, `assembler.js`, `reference.js`, `converter.js`) is written, plus `tools/build.js`. `npm test` runs 42 tests and all pass: 23 for the emulator, 7 for the assembler and 12 for the converter, including every input to every routine. The new assembler produces exactly the same 217 bytes as the separate Phase 1 checker. The listing is now generated, so it can never go out of date with the `.asm`.

---

## 5. UI design: a "modern trainer kit"

Visual concept: a clean, professional dark dashboard (with a light theme as well), modelled on **our lab's 8085 trainer kit** (from the photos). It copies:
- the **8-digit red 7-segment display** in two groups of 4, showing `ADDR DATA` (for example `8202 02`)
- a **16×2 green LCD-style status line** (for example `HEX>BCD  IN:FF` / `RESULT: 02 55`)
- the **kit's keypad layout**: 0–F plus ADDR, DATA, INC, DEC, GO, STEP, RST

The idea is that what you see in the app looks like what you will see on the real kit. It uses no brand name or logo. Hex values use a monospace font. Colour coding is the same everywhere: **purple = code byte, blue = input, green = output, red = error**.

```
┌───────────────────────────────────────────────────────────────────────┐
│  8085 Converter Lab                          [Theme] [Self-test] [?]  │
├───────────────────────────┬───────────────────────────────────────────┤
│ ① Choose conversion       │  7-SEG:  8 2 0 2 │ 0 2                    │
│ [Hex→BCD][BCD→Hex]        │                                           │
│ [Hex→ASCII][ASCII→Hex]    │  Result  02H 55H   = 255 decimal  ✓ CPU   │
│                           │                     matches reference     │
│ ② Input   [ F F ] H       │  How it works: 255 = 2×100 + 5×10 + 5     │
│   live validation +       │                                           │
│   on-screen hex keypad    │  ⏱ 142 T-states · 47.3 µs @ 3 MHz          │
│ ③ [▶ Run] [⏭ Step] [↺]    │                                           │
├───────────────────────────┴──────────────┬────────────────────────────┤
│ Memory 8200H–820FH (click a cell to edit) │ Registers A B C D E H L   │
│ 8200: [00] [FF] [02] [55] 00 00 …         │ SP PC · Flags S Z AC P CY │
├───────────────────────────────────────────┴────────────────────────────┤
│ Assembly listing (current line highlighted while stepping)            │
│ 8000  31 FF 8F   START: LXI SP,8FFFH                                  │
└───────────────────────────────────────────────────────────────────────┘
```

> **Phase 3 status: done.** `web/index.html` with the kit look: mode cards, an input checked as you type, Run/Reset, a result panel with a plain-English explanation and timing, the 7-segment display (Data | Address), the 16×2 LCD, the kit keypad and the 8200H–820FH memory strip.
> - Keypad keys that work: 0–F (digits shift in like on the kit), GO, RST, MODE, INC, DEC, HOME. STEP was added in Phase 4; ADDR/DATA arrive in Phase 6.
> - New logic files: `input.js` (input checking) and `describe.js` (result explanations), both covered by tests. 48 tests pass.
> - Checked in a browser: all 4 modes, the error path ('G', invalid BCD), the keypad, and the layout on desktop and phone.
> - Run it with `python -m http.server 8085 --directory web`, or open `web/index.html` directly.

> **Phase 4 status: done.** A **Debugger** zone with registers (A B C D E H L SP PC), flags (S Z AC P CY) and the program source with each instruction's address and opcode bytes.
> - **Step** (button, F10 or the keypad STEP key): the first press stops at the first instruction; each press after that runs one instruction. The line about to run is highlighted, and registers or flags changed by the last step turn amber and flash.
> - While stepping, the 7-segment display shows PC and the opcode there (like the kit's STEP mode) and the LCD shows `STEP n PC:xxxx`. **Run** finishes the program from where it is.
> - Logic lives in `web/js/debugger.js` (startDebug, stepDebug, finishDebug, lineAt). 6 tests check it, including that stepping to HLT gives exactly the same result, instruction count and T-states as a normal run. 54 tests pass.

> **Phase 5 status: done.** One **Verification** section, kept compact: results only appear when you press a button.
> - **Run self-tests**: 26 hand-checked cases (the 3 assignment tests, the stretch tests, loop edges such as 09H/0AH/63H/64H, invalid BCD 9AH/A0H, the characters around each valid ASCII range, lowercase 'a', bad code 05H). It shows "✓ 26 / 26 passed", with the full table folded away.
> - **Check all 256 inputs**: four 16×16 grids, one per routine, comparing every input with the JavaScript reference. Green = converted, brown = rejected with FFH, red = wrong. Results: 256/256 for every routine; BCD→Hex converts 100 and rejects 156, ASCII→Hex converts 16 and rejects 240. Clicking a square runs that input in the converter.
> - The "how it works" explainer was already in the Result panel (Phase 3).
> - Logic lives in `web/js/verify.js`; 4 tests cover it. 58 tests pass.

> **Phase 6 status: done.** Kept to two extras, as agreed, so the page stays clean:
> - **Kit practice mode**: a tick box under the keypad (pressing ADDR also turns it on). ADDR → address → DATA → byte → INC, exactly like the kit. Each byte is checked against the program, e.g. "8002H: you typed 00, expected 8F", and there is a progress count out of 217. Logic in `web/js/practice.js`, 7 tests.
> - **Print lab report**: in the Verification section. It builds a print-only page with a team line, the memory map, self-test results, the sweep summary and the full listing; "Save as PDF" in the print dialog gives the hand-in file.
> - The Verification section now **folds closed** by default.
> - **On GitHub (public):** https://github.com/laila2005/8085-number-converter
> - **Live on Vercel:** https://8085-number-converter.vercel.app (public; redeploy with `vercel deploy --prod --project 8085-number-converter`).
> - Docs: `docs/TEAM_GUIDE.md` (file tour, algorithms, team split, demo script, Q&A) and `README.md`. 65 tests pass.

Ease-of-use rules:
- A 3-step flow: **choose → enter → run**. The first screen needs no instructions.
- Inputs are validated as you type: the field shows *why* something is wrong ("9A is not valid BCD: the low digit A > 9") and Run stays disabled until the input is valid.
- In ASCII→Hex mode you can type the character itself (`B`) or its code (`42H`).
- Keyboard shortcuts: `Enter` runs, `F10` steps, `1`–`4` pick the mode, `Esc` resets.
- Responsive layout (laptop and projector) and accessible (labels, focus rings, contrast ≥ 4.5:1).

---

## 6. Bonus features (each one solves a real problem)

| # | Feature | Why it's useful |
|---|---|---|
| 1 | **Step-through debugger**: Run / Step / Reset; registers, flags, PC and SP update live; the current line is highlighted; changed registers flash | Shows *how* the routine works. It's the best way to demo and explain it to the examiner. |
| 2 | **One-click self-test suite** runs the 3 required tests, the stretch tests and edge cases (00H, 09H, 0AH, 64H, invalid BCD 9AH/A0H, `'G'`, `'a'`, `'/'`, bad code 05H) and shows a ✓/✗ table | Proves correctness live, in one click. |
| 3 | **Exhaustive verification**: runs all 256 inputs through a routine on the CPU and compares each with the JS reference, as a heat-map grid of passes and failures | Catches edge-case bugs a hand test would miss. Strong evidence for the report. |
| 4 | **"How it works" explainer**: shows the maths for the current input (e.g. `9×10 + 9 = 99 = 63H`, `3 → 30H+3 = 33H`) | It's the teaching value, and it links the algorithm to the result. |
| 5 | **Trainer-kit export**: an address/opcode table (`8000 31`, `8001 FF`…) ready to key into a real kit, plus copy-to-clipboard and `.hex` download | Saves the error-prone manual hand-assembly step. |
| 6 | **Performance meter**: instruction count, T-states and execution time at 3 MHz per run, plus a comparison chart per routine | Real microprocessor analysis (timing) that most submissions skip. |
| 7 | **Editable memory and code**: click any memory cell to poke a value; edit the `.asm` in the app and reassemble, with assembler errors shown by line | Works like a real kit, and lets you try variants. |
| 8 | **Printable lab report**: one button produces a clean page with the listing, memory map, flowchart and self-test results → print to PDF | Direct use for the hand-in. |
| 9 | **Conversion history** (last 20 runs, saved in localStorage) | Easy to recall results during the demo. |
| 10 | **Kit practice mode**: a virtual copy of the trainer kit's keypad and display. Key in the program with ADDR / DATA / INC exactly as on the real kit, then press GO. The app checks each byte against the listing and points out typos (e.g. "8045: you typed 3C, expected 3A") | Keying 217 bytes by hand is where most lab time is lost. Practising first and catching typos saves it. |

Deliberately left out: sounds, animations for their own sake, logins and cloud anything. They add risk and no value.

---

## 7. Build order (milestones)

| Phase | Work | Done when |
|---|---|---|
| **1. Assembly** ✅ | Write `converter.asm`; check by hand in GNUSim8085 | All 3 required tests + stretch pass in a real simulator |
| **2. Engine** ✅ | `cpu8085.js`, `assembler.js`, `reference.js`, `converter.js`; node tests | `npm test` is green: opcodes, flags, and all routines on the spec tests |
| **3. Core UI** ✅ | Mode cards, input + validation, Run, result panel, memory view, 7-seg display | A non-technical user can do a conversion with no help |
| **4. Debugger** ✅ | Step, registers/flags, highlighted listing | You can step through FFH→BCD and watch B, C and A change |
| **5. Verification** ✅ | Self-test suite, 256-input sweep, explainer | Every test ✓; the sweep shows 256/256 for each routine |
| **6. Extras** ✅ | **Only a few high-impact extras**, so the kit stays clean and easy to use (user's request). Pick from: kit export, kit practice mode, print report | Each chosen feature works offline; the page still looks uncluttered |
| **7. Polish & docs** | Themes, shortcuts, accessibility pass, REPORT.md, demo script | Rehearsed 3-minute demo |

Suggested **3-minute demo script**: run the 3 spec tests → show ASCII→Hex rejecting `G` → step through Hex→BCD in the debugger → run the self-test suite → show the 256-input sweep → print the report.

---

## 8. Risks & mitigations

- **GNUSim8085 rejects something in the `.asm`** → the program only uses plain instructions and labels. If it complains anyway, the error line points at what to change, and the web app's assembler gets the same rule.
- **Emulator bug hides an assembly bug** → JS reference cross-check, plus running the 5 test cases in GNUSim8085 independently.
- **Scope creep** → features 1–5 come first. Do 6–9 only after Phase 5 is green.

---

## 9. Questions

Answered:
- **Processor:** 8085 ✅
- **Simulator:** GNUSim8085 ✅ (see `docs/LISTING.md` for the steps)
- **Hardware:** an 8085 trainer kit with a 0–F keypad, ADDR/DATA/INC/DEC/GO/STEP/RST keys, an 8-digit 7-segment display and a 16×2 LCD ✅

- **Ending the program on the kit:** keep `HLT`. On the kit you then press the **RST** key (reset), which keeps RAM, and read 8202H ✅
- **ASCII→Hex:** **one character → one hex digit** (`'B'` → `0BH`), because it fits "input at 8201H, result at 8202H" ✅. If the teacher wants two characters → one byte (`'3' 'A'` → `3AH`) instead, that is a small change to `ASCHEX` only.
