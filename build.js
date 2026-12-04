// Combines the source files into dist/mfl-league.js, the single file the league loads.
// Usage: node build.js
const fs = require('fs');
const path = require('path');

const SOURCES = ['src/email-template.js', 'src/mfl-trades.js'];
const pkgVersion = '0.2.0';

const parts = SOURCES.map((f) => {
  const code = fs.readFileSync(path.join(__dirname, f), 'utf8');
  return `// ---- ${f} ----\n${code.trim()}\n`;
});

const banner = `/*! mfl-league v${pkgVersion} | built ${new Date().toISOString()} */\n`;
const out = banner + parts.join('\n');

fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'mfl-league.js'), out);
console.log(`dist/mfl-league.js  ${(out.length / 1024).toFixed(1)} KB`);
