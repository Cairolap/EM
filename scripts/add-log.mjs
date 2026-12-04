import fs from 'node:fs';

let content = fs.readFileSync('tests/db.mjs', 'utf8');
content = content.replace(
  'for(const s of statements)out.push(await s.run());',
  'for(const s of statements) { try { out.push(await s.run()); } catch(e) { console.error("Statement fail:", s); throw e; } }'
);
fs.writeFileSync('tests/db.mjs', content, 'utf8');
console.log('Added logging to tests/db.mjs');
