// Loads the web/js files into Node in the same order as the <script>
// tags in index.html, so the tests use exactly the code the page uses.

const path = require('node:path');

const files = ['reference.js', 'cpu8085.js', 'assembler.js', 'program.js', 'converter.js', 'debugger.js', 'verify.js', 'practice.js', 'input.js', 'describe.js'];

for (const file of files) {
  Object.assign(globalThis, require(path.join(__dirname, '..', 'web', 'js', file)));
}

module.exports = globalThis;
