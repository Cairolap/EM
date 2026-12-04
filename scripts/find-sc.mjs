import fs from 'fs';
const html = fs.readFileSync('public/bom/index.html', 'utf8');

const lines = html.split('\n');
lines.forEach((l, i) => {
  if (l.includes('.search-control')) {
    console.log(`L${i+1}: ${l}`);
  }
});
