# Team Guide: 8085 Number System Converter

Read this before the TA discussion. It explains what the project does, how every file works, and the questions you are likely to be asked, with answers.

**Live app:** https://8085-number-converter.vercel.app · **Code:** https://github.com/laila2005/8085-number-converter

**Contents**
1. [The project in one minute](#1-the-project-in-one-minute)
2. [How to run it](#2-how-to-run-it)
3. [Memory map](#3-memory-map)
4. [The 8085 program, routine by routine](#4-the-8085-program-routine-by-routine)
5. [The web app: how it works](#5-the-web-app-how-it-works)
6. [File-by-file tour](#6-file-by-file-tour)
7. [Testing and proof that it works](#7-testing-and-proof-that-it-works)
8. [Who presents what (team of 3)](#8-who-presents-what-team-of-3)
9. [3-minute demo script](#9-3-minute-demo-script)
10. [Q&A for the TA discussion](#10-qa-for-the-ta-discussion)
11. [Glossary](#11-glossary)

---

## 1. The project in one minute

**Goal.** Write an Intel 8085 assembly program with **one main program and subroutines** that converts numbers between number systems:

| Code byte (8200H) | Conversion | Assignment test | Result |
|---|---|---|---|
| `00H` | Hex → BCD | `FFH` | `02H 55H` (255) |
| `01H` | BCD → Hex | `99H` | `63H` |
| `02H` | Hex → ASCII | `3AH` | `33H 41H` ('3' 'A') |
| `03H` | ASCII → Hex (stretch) | `'B'` = `42H` | `0BH` |
| `03H` | ASCII → Hex (stretch) | `'G'` = `47H` | `FFH` (rejected) |

The main program reads the **code byte at 8200H**, calls the matching subroutine, and the subroutine reads the **input at 8201H** and writes the **result at 8202H** (and 8203H for two-byte results). Anything invalid gives **FFH at 8202H**.

**What we built:**
1. **`asm/converter.asm`**: the 8085 program (217 bytes, 8000H–80D8H). This is the graded core. It runs in GNUSim8085 and on the trainer kit.
2. **A web app** (`web/index.html`) that looks like our trainer kit. It **assembles and runs the same `.asm` file on an 8085 emulator** written in JavaScript, so every result on screen comes from the real machine code, not from a JavaScript shortcut. It has a step-by-step debugger, a verification section, a kit practice mode and a printable lab report.
3. **65 automated tests** and a check of all 256 inputs for every routine.

**Verified in real GNUSim8085 (14 Dec 2026):** all 5 tests above give the expected bytes.

---

## 2. How to run it

### In GNUSim8085 (the lab simulator)
> GNUSim8085's boxes take **decimal** numbers. 8000H = **32768**, 8200H = **33280**, 8201H = **33281**.

1. File → Open → `asm/converter.asm`.
2. **Load me at** = `32768` (that is 8000H).
3. Assembler → Assemble (F8). It should say *"Program assembled successfully"*.
4. Left **Memory** box: address `33280` → value = code byte (0–3) → **Update Memory**. Address `33281` → value = input in decimal (FFH = 255) → **Update Memory**.
5. Assembler → Execute (F9).
6. Right **Memory** tab → Start = `33282` → OK. Read 8202H/8203H. The Data column is decimal (85 = 55H).

The full table of decimal values for each test is in `docs/LISTING.md`.

### On the trainer kit
Key in the bytes from `docs/LISTING.md` starting at 8000H, put the code byte at 8200H and the input at 8201H, run from 8000H (GO), press RST, then read 8202H/8203H. RST does not clear RAM. If your kit needs `RST 1` instead of `HLT`, change the byte at **8037H** from `76` to `CF`.

### The web app
**Live:** https://8085-number-converter.vercel.app. Or double-click `web/index.html` (works offline). Or run `python -m http.server 8085 --directory web` and open http://localhost:8085.

### The tests (needs Node.js)
```
npm test          # runs all 65 tests
npm run build     # regenerates web/js/program.js and docs/LISTING.md from the .asm
```

---

## 3. Memory map

| Address | What is there |
|---|---|
| `8000H–80D8H` | The program (217 bytes) |
| `8037H` | `HLT`: where the program ends |
| `8200H` | Code byte: which conversion |
| `8201H` | Input byte |
| `8202H` | Result (or `FFH` = error) |
| `8203H` | Second result byte (Hex→BCD and Hex→ASCII only) |
| `8FFFH` | Stack pointer start (the stack grows down from here) |

**Subroutine addresses** (useful when stepping on the kit):

| Label | Address | Job |
|---|---|---|
| `START` | 8000H | main program |
| `HEXBCD` | 8038H | Hex → BCD |
| `BCDHEX` | 8064H | BCD → Hex |
| `HEXASC` | 808EH | Hex → ASCII |
| `TOCHAR` | 80A8H | one digit 0–F → its ASCII character (helper) |
| `ASCHEX` | 80B2H | ASCII → Hex |

---

## 4. The 8085 program, routine by routine

### 4.1 Main program (START, lines 18–44)
```
START:  LXI  SP,8FFFH    ; set up the stack: CALL/RET need it
        LDA  8200H       ; A = code byte
        CPI  00H         ; is it 00?
        JNZ  TRY1        ; no -> try the next code
        CALL HEXBCD      ; yes -> do Hex->BCD
        JMP  DONE
TRY1:   ... same for 01H, 02H, 03H ...
BADCOD: MVI  A,0FFH      ; any other code -> FFH
        STA  8202H
DONE:   HLT
```
- `CPI` compares A with a number by subtracting **without changing A**. If they are equal, the **Z flag** is set, so `JNZ` (jump if not zero) skips to the next test.
- This is a simple **if / else-if chain**. Each subroutine ends with `RET`, which returns to the `JMP DONE` after its `CALL`.

### 4.2 Hex → BCD (HEXBCD, lines 53–80)
**Idea:** count how many times 100 fits (hundreds), then how many times 10 fits (tens). What is left is the units.

**Worked example: FFH = 255**

| Step | A | B (hundreds) | C (tens) |
|---|---|---|---|
| start | 255 | 0 | – |
| subtract 100 | 155 | 1 | – |
| subtract 100 | 55 | 2 | – |
| 55 < 100 → tens loop | 55 | 2 | 0 |
| subtract 10 ×5 | 5 | 2 | 5 |
| 5 < 10 → units | **5** | **2** | **5** |

Then:
- `8202H = B = 02H` (hundreds)
- `8203H = (C shifted into the high nibble) OR units = 50H OR 05H = 55H`

**Key instructions:**
- `CPI 64H` / `JC TENS`: 64H = 100. After `CPI`, **CY = 1 means A < 100**, so we stop subtracting.
- `SUI 64H`: A = A − 100. `INR B`: count one hundred.
- `RLC` ×4: moves the tens digit from the low nibble to the high nibble (5 → 50H). Since the tens digit is 0–9, the top 4 bits are 0, so rotating left 4 times is the same as shifting left 4 times.
- `ORA D`: puts the units digit into the low nibble.

### 4.3 BCD → Hex (BCDHEX, lines 89–116)
**Idea:** split the two digits, check each is 0–9, then value = units + 10 × tens, done by **adding 10, tens times**.

**Worked example: 99H**
- Low digit: `ANI 0FH` → 09. `CPI 0AH` / `JNC BCDERR`: 9 < 10, so it's OK. D = 9.
- High digit: `ANI 0F0H` → 90H, then `RRC` ×4 → 09. 9 < 10, so it's OK. C = 9.
- Total: A = 9 (units), then add 10 nine times → 99 = **63H**.

**Key points:**
- `ANI 0FH` keeps only the low 4 bits (a **mask**). `ANI 0F0H` keeps only the high 4 bits.
- `CPI 0AH` / `JNC`: **CY = 0 means digit ≥ 10**, which is not BCD, so the result is FFH.
- `INR C` before the loop: the loop **decrements first** (`DCR C`, `JZ BCDOUT`), so starting at tens+1 makes it add 10 exactly *tens* times. It also works when tens = 0: DCR makes C = 0, and `JZ` exits at once.
- `BCDERR` falls straight through into `BCDOUT`, so both paths share one `STA 8202H`.

### 4.4 Hex → ASCII (HEXASC + TOCHAR, lines 123–148)
**Idea:** split the byte into two hex digits, and turn each digit into its ASCII character.

**Worked example: 3AH**
- High digit: `RRC` ×4 → A3H, `ANI 0FH` → 03. `TOCHAR` → 33H ('3') → 8202H.
- Low digit: `ANI 0FH` → 0AH. `TOCHAR` → 41H ('A') → 8203H.

**TOCHAR:**
- digit 0–9: add 30H ('0' is 30H).
- digit A–F: add 07H, then 30H. In the ASCII table, '9' is 39H but 'A' is 41H. There are 7 other characters in between (`: ; < = > ? @`), so letters need 7 more.

TOCHAR is a **subroutine called from a subroutine** (nested CALL). The stack holds two return addresses at that moment.

### 4.5 ASCII → Hex (ASCHEX, lines 156–175) — the stretch goal
**Idea:** check which range the character is in.

| Character | ASCII | Action |
|---|---|---|
| below '0' | < 30H | reject → FFH |
| '0'–'9' | 30H–39H | subtract 30H → 00–09 |
| between '9' and 'A' | 3AH–40H | reject |
| 'A'–'F' | 41H–46H | subtract 37H → 0A–0F |
| after 'F' | ≥ 47H | reject (this includes lowercase 'a'–'f' and 'G') |

Example: 'B' = 42H → 42H − 37H = **0BH**. 'G' = 47H is not below 47H, so `JNC ASCERR` rejects it → **FFH**.

Why 37H? 'A' = 41H must become 0AH, and 41H − 0AH = 37H.

### 4.6 Why FFH is a safe error marker
No correct result can have FFH at 8202H:
- Hex→BCD: hundreds are at most 02.
- BCD→Hex: the largest result is 99 = 63H.
- Hex→ASCII: characters are 30H–46H.
- ASCII→Hex: the largest result is 0FH.

So FFH at 8202H always means "invalid input or invalid code".

### 4.7 Speed (from the emulator, about 3 MHz clock)

| Test | Instructions | T-states | Time at 3 MHz |
|---|---|---|---|
| Hex→BCD FFH | 60 | 444 | ≈ 148 µs |
| BCD→Hex 99H | 66 | 471 | ≈ 157 µs |
| Hex→ASCII 3AH | 34 | 299 | ≈ 100 µs |
| ASCII→Hex 'B' | 26 | 230 | ≈ 77 µs |
| ASCII→Hex 'G' | 25 | 223 | ≈ 74 µs |

The loops make the time depend on the input. Hex→BCD 00H takes only 25 instructions; FFH takes 60.

---

## 5. The web app: how it works

```
asm/converter.asm ──(npm run build)──► web/js/program.js   (the .asm as text)
                                              │
            assembler.js  ◄───────────────────┘   two-pass assembler → machine code + listing
                 │
            cpu8085.js    ◄── loads the bytes at 8000H, puts code/input at 8200H/8201H
                 │             runs instruction by instruction until HLT
            converter.js  ──► reads 8202H/8203H
                 │
            reference.js  ──► the same conversions in plain JavaScript, ONLY to cross-check
                 │
            app.js        ──► draws the page: kit display, LCD, memory, result, debugger
```

**Important for the discussion:** the JavaScript **does not compute the answer**. It runs the 8085 machine code on an emulator. `reference.js` exists only to check the emulator's answer independently, which is how the 256-input sweep proves correctness.

**What is on the page:**
- **Converter**: pick the conversion, type the input, Run / Step / Reset.
- **Result**: the bytes, a plain-English explanation (e.g. *"255 = 2 hundreds + 5 tens + 5 units"*), a ✓ if it matches the reference, instructions and T-states.
- **Trainer kit**: red 7-segment display (Data | Address), green 16×2 LCD and the keypad, laid out like our kit. INC/DEC browse memory; GO runs; STEP steps; RST resets; MODE changes conversion.
- **Debugger**: registers, flags and the source with the current line highlighted. Changed registers turn amber.
- **Memory 8200H–820FH**, colour-coded: purple = code byte, blue = input, green = result, red = error.
- **Verification** (folded): run self-tests, check all 256 inputs, print the lab report.
- **Kit practice mode** (tick box under the keypad): practise keying in the 217 bytes with ADDR / DATA / INC. Each byte is checked, e.g. *"8002H: you typed 00, expected 8F"*.

---

## 6. File-by-file tour

### The 8085 program and its documents
| File | What it is |
|---|---|
| `asm/converter.asm` | **The assignment.** Main program + 5 subroutines, with comments on every line. |
| `docs/LISTING.md` | Generated. Every byte with its address, for keying into the kit, plus GNUSim8085 steps and a table of test values. |
| `docs/TEAM_GUIDE.md` | This guide. |
| `PLAN.md` | The project plan: decisions, phases and status. |

### The web app (`web/`)
| File | What it does | Key parts to know |
|---|---|---|
| `index.html` | The page layout: converter, result, kit display, LCD, keypad, debugger, memory, verification. | Script load order matters: each file uses the ones loaded before it. |
| `css/styles.css` | The look: matte black board, white outlines and label tags like our kit. | Colour variables at the top (`--code`, `--input`, `--result`, `--error`). |
| `js/cpu8085.js` | **The 8085 emulator.** Registers A B C D E H L, SP, PC, flags S Z AC P CY, 64 KB memory. Runs every 8085 instruction and counts T-states. | `step()` = fetch one opcode and execute it. `run()` = step until HLT. Flags are set exactly as the 8085 does (`setSZP`, `add`, `subtract`). |
| `js/assembler.js` | **A two-pass assembler**: turns the `.asm` text into machine code. | Pass 1 finds every label's address. Pass 2 writes the bytes. Two passes are needed because `JNZ TRY1` uses TRY1 before it is defined. |
| `js/program.js` | Generated: the `.asm` file as a JavaScript string. | Lets the page work from a double-click, where browsers block reading local files. |
| `js/converter.js` | Puts the code byte and input into memory, runs the program, reads the result. | `runConversion(code, input)`, `prepareCpu`, `readResult`. |
| `js/reference.js` | The four conversions written in plain JavaScript. | Used **only** to cross-check the emulator's answers. |
| `js/input.js` | Checks what the user typed (e.g. `FF`, `0FFH`, `'B'`). | Warns, but still runs, for inputs the program will reject (e.g. `9A` in BCD mode), so the error handling can be demonstrated. |
| `js/describe.js` | Writes the plain-English explanation of a result. | e.g. *"A + 30H + 07H = 41H"*. |
| `js/sevenseg.js` | Draws the 7-segment digits. | `SEGMENTS_FOR` lists which segments (a–g) light up for each character. |
| `js/debugger.js` | Step-by-step running. | `startDebug`, `stepDebug` (one instruction; notes which registers changed), `finishDebug`, `lineAt` (address → source line). |
| `js/verify.js` | Self-tests and the 256-input sweep. | `SELF_TESTS` (26 cases with hand-written answers), `runSelfTests`, `sweep(code)`. |
| `js/practice.js` | Kit practice mode. | `newPractice`, `practiceKey` (ADDR / DATA / INC / DEC / digits), `practiceProgress`. |
| `js/app.js` | Connects everything to the page. | `state` object → `render()` redraws everything from it. Actions: `run`, `step`, `reset`, `pressKey`, `printReport`. |

### Tools and tests
| File | What it does |
|---|---|
| `tools/build.js` | Regenerates `web/js/program.js` and `docs/LISTING.md` from the `.asm` (`npm run build`). |
| `tests/cpu.test.js` | 23 tests: instructions and flags of the emulator. |
| `tests/assembler.test.js` | 7 tests: labels, errors, the program's size (217 bytes) and label addresses. |
| `tests/converter.test.js` | 12 tests: the assignment tests, edge cases, all inputs vs the reference, and that the generated files are up to date. |
| `tests/debugger.test.js` | 6 tests: stepping gives the same result, instruction count and T-states as a normal run. |
| `tests/verify.test.js` | 4 tests: self-tests pass, 256/256 per routine, the right number of rejections. |
| `tests/practice.test.js` | 7 tests: keying in all 217 bytes gives 217/217, and typos are caught. |
| `tests/ui-logic.test.js` | 6 tests: input checking and result explanations. |
| `tests/load-web.js` | Loads the web files into Node so the tests use exactly the code the page uses. |
| `package.json` | `npm test` and `npm run build`. No outside libraries. |

---

## 7. Testing and proof that it works

1. **Real simulator:** all 5 assignment and stretch tests pass in **GNUSim8085** (checked 14 Dec 2026).
2. **Self-tests:** 26 hand-checked cases, all ✓. They include loop edges (09H, 0AH, 63H, 64H), invalid BCD (9AH, A0H), the characters just outside the valid ASCII ranges (`/` `:` `@`), lowercase `a` and a bad code byte 05H.
3. **Exhaustive sweep:** all 256 inputs × 4 routines = 1,024 runs, each compared with the reference. Results: **256/256 for every routine**.
   - BCD → Hex converts **100** inputs (00–99) and rejects **156**.
   - ASCII → Hex converts **16** inputs ('0'–'9', 'A'–'F') and rejects **240**.
4. **65 automated tests** (`npm test`), all passing.

---

## 8. Who presents what (team of 3)

Everyone must know: **the goal, the memory map, the main program (the CPI/JNZ chain) and the FFH error rule.**

| Member | Owns | Must be able to explain | Demo |
|---|---|---|---|
| **Member 1** | Main program, **Hex → BCD**, **BCD → Hex** | Repeated subtraction (100s, 10s), RLC ×4 packing, ANI masks, why `INR C` before the ADD10 loop, CPI + JC/JNC flag meaning | Run FFH and 99H; step through FFH in the debugger and watch A, B, C |
| **Member 2** | **Hex → ASCII**, **ASCII → Hex**, running on GNUSim8085 and the kit | RRC ×4 + ANI 0FH, TOCHAR (+30H, +07H), the ASCII ranges, why 37H, nested CALL and the stack, decimal entry in GNUSim | Run 3AH, 'B', 'G'; show GNUSim8085; show kit practice mode |
| **Member 3** | **The web app** and verification | Emulator (fetch–execute, flags, T-states), two-pass assembler, why JS doesn't compute the answer, the 256 sweep and its grid pattern | Self-tests 26/26, the 256-input grids, print report |

---

## 9. 3-minute demo script

1. **(30 s)** Goal and memory map: code byte 8200H, input 8201H, result 8202H. "One main program, four subroutines."
2. **(40 s)** Run the three assignment tests in the web app: FFH → 02 55, 99H → 63, 3AH → 33 41. Point at the 7-segment display and the LCD.
3. **(20 s)** Stretch: 'B' → 0B, then 'G' → FF REJECTED.
4. **(40 s)** Debugger: Reset, choose Hex → BCD, press Step (F10) through the hundreds loop and show A dropping by 100 while B counts.
5. **(30 s)** Verification: 26/26 self-tests, then the 256 grids. "BCD only converts the 10×10 block 00–99, everything else is rejected."
6. **(20 s)** Mention it was also checked in GNUSim8085 and that `docs/LISTING.md` is ready for the kit.

---

## 10. Q&A for the TA discussion

### About the 8085 basics
**Q: Why do you start with `LXI SP,8FFFH`?**
A: `CALL` saves the return address on the stack and `RET` takes it back. The stack pointer must point at free RAM, away from our program (8000H) and data (8200H). The stack grows **down**, so after one CALL, SP = 8FFDH (we can see this in the debugger).

**Q: What does `CPI` do, and how do you read the flags after it?**
A: It subtracts the number from A **without changing A**, only the flags. **Z = 1** if they are equal. **CY = 1** if A is smaller than the number. So `JZ`/`JNZ` test "equal", and `JC`/`JNC` test "less than" / "greater or equal".

**Q: What is the difference between `JC` and `JNC` here?**
A: After `CPI 64H`, `JC` jumps when A < 100. After `CPI 0AH`, `JNC` jumps when the digit ≥ 10.

**Q: What are the flags of the 8085?**
A: S (sign, bit 7 of the result), Z (zero), AC (auxiliary carry, from bit 3 to 4), P (even parity) and CY (carry/borrow).

**Q: What is a subroutine, and why use them?**
A: A block of code you `CALL` and that returns with `RET`. It keeps the main program short and readable, and code can be reused: `TOCHAR` is called twice.

**Q: What happens on the stack when HEXASC calls TOCHAR?**
A: There are two return addresses on the stack: one back into the main program, one back into HEXASC. That is a nested call.

**Q: Why `HLT` at the end?**
A: It stops the processor so the results can be read. On our kit we press RST afterwards, and RAM keeps the results. If a kit needs to return to its monitor, we change the `HLT` byte at 8037H (`76`) to `RST 1` (`CF`).

**Q: What is a T-state?**
A: One clock cycle. Each instruction takes a fixed number of them (e.g. `MOV` 4, `LDA` 13, `CALL` 18). Hex → BCD of FFH takes 444 T-states, about 148 µs at 3 MHz.

### About the conversions
**Q: What is BCD?**
A: Binary-Coded Decimal: each decimal digit is stored in its own 4 bits. Packed BCD puts two digits in one byte, so 55 is stored as 55H (0101 0101).

**Q: Why does Hex → BCD need two result bytes?**
A: The largest byte, FFH = 255, has 3 decimal digits. One byte of packed BCD holds only 2 digits, so the hundreds go to 8202H and the tens and units to 8203H.

**Q: Why repeated subtraction instead of division?**
A: The 8085 has no divide instruction. Subtracting 100 (and then 10) while counting is the simplest correct way. It runs at most 2 + 9 times.

**Q: What does `RLC` four times do?**
A: Each `RLC` rotates A left by one bit. Four times moves the low nibble into the high nibble. The tens digit (0–9) has its top 4 bits at 0, so nothing wraps around: 05H becomes 50H.

**Q: Why `ANI 0F0H` before `RRC` ×4 in BCD → Hex, but `ANI 0FH` after it in Hex → ASCII?**
A: Both clear the bits we don't want. In BCDHEX we clear the low nibble first, so after rotating only the high digit is left. In HEXASC we rotate first and then clear the high nibble. Both give the same result; they are just two orders of the same idea.

**Q: How is an invalid BCD input detected?**
A: Each digit is compared with 0AH. If a digit is 10 or more (A–F), `JNC BCDERR` jumps and the result is FFH. 9AH fails on the low digit, A0H on the high digit.

**Q: Why add 07H for letters in TOCHAR?**
A: '0'–'9' are 30H–39H, but 'A' is 41H. Between them are 7 other characters (3AH–40H). So A–F need 30H + 07H = 37H added.

**Q: Why subtract 37H in ASCII → Hex?**
A: It is the reverse of the above: 'A' = 41H must become 0AH, and 41H − 0AH = 37H.

**Q: Why is lowercase 'a' rejected?**
A: The assignment asks for 0–9 and A–F. Lowercase would need one more range check: 61H–66H, subtract 57H. It is a small, easy extension if asked.

**Q: Why FFH as the error value? Could it be confused with a real result?**
A: No. No valid result has FFH at 8202H (hundreds ≤ 02, BCD→Hex ≤ 63H, ASCII characters 30H–46H, hex digits ≤ 0FH).

**Q: What if the code byte is 04H?**
A: None of the four CPIs match, so the program reaches `BADCOD` and stores FFH at 8202H.

**Q: In BCD → Hex, why `INR C` before the loop?**
A: The loop does `DCR C` first and stops when C reaches 0. Starting from tens + 1 makes it add 10 exactly *tens* times. When tens = 0 it adds nothing.

**Q: What does `DCR` do to the carry flag?**
A: Nothing. `INR` and `DCR` change S, Z, AC and P but **not CY**. That's why the loop tests Z (`JZ`).

### About the web app
**Q: Does the JavaScript just calculate the answer?**
A: No. It assembles our `.asm` file and runs the machine code on an 8085 emulator, byte by byte, like a real chip. `reference.js` calculates the answers separately **only to check** the emulator, and the "✓ Matches the reference check" badge shows that check.

**Q: How do you know the emulator is right?**
A: There are three independent checks. 23 instruction and flag tests check the emulator itself. Its results match real GNUSim8085 on all 5 tests. And every one of the 1,024 sweep runs matches the reference.

**Q: Why a two-pass assembler?**
A: In `JNZ TRY1`, the label TRY1 is defined later in the file. Pass 1 walks the file and records every label's address. Pass 2 can then write the bytes with every address known.

**Q: Why no frameworks (React, etc.)?**
A: The page must work offline from a double-click in the lab. Plain HTML/CSS/JS also keeps every line explainable.

**Q: What does the 256-input grid show?**
A: Each square is one input: the row is the high digit, the column the low digit. Green = converted, brown = correctly rejected, red = wrong (there are none). The BCD grid shows a 10×10 green block because only 00–99 are valid BCD.

**Q: What is kit practice mode for?**
A: Keying 217 bytes by hand is where lab time is lost. You practise with ADDR / DATA / INC exactly like on the kit, and every byte is checked, e.g. *"8002H: you typed 00, expected 8F"*.

### Tricky "what if" questions
**Q: How would you make Hex → BCD faster?**
A: Most of the time is in the loops, and they run at most 2 + 9 times. A lookup table would be faster but uses far more memory. For one byte the loops are the better trade.

**Q: What if the input at 8201H is never set?**
A: The program uses whatever byte is there. Every byte is either converted or rejected with FFH, so it never crashes.

**Q: Could the stack overwrite the program?**
A: No. The stack starts at 8FFFH and uses at most 4 bytes here (two nested return addresses), far above 8000H–80D8H and 8200H–8203H.

**Q: Why not use DAA for Hex → BCD?**
A: DAA corrects the result of adding two BCD numbers; it does not convert binary to BCD by itself. Repeated subtraction is clearer to explain and easy to verify.

---

## 11. Glossary

| Term | Meaning |
|---|---|
| **Nibble** | 4 bits: one hex digit. A byte has a high and a low nibble. |
| **BCD** | Binary-Coded Decimal: one decimal digit per nibble. |
| **ASCII** | Text code: '0' = 30H, 'A' = 41H. |
| **Mask** | `ANI` with a pattern that keeps some bits and clears others. |
| **Opcode** | The byte that says which instruction to run (e.g. `3A` = LDA). |
| **T-state** | One clock cycle of the processor. |
| **Stack / SP** | RAM area for return addresses. SP points at the top and grows downward. |
| **Emulator** | A program that behaves like the 8085 chip, instruction by instruction. |
| **Assembler** | A program that turns assembly text into machine code bytes. |
