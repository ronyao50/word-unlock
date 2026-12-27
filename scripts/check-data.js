/**
 * 离线数据体检：node scripts/check-data.js
 * 检查 words.json 字段、重复 idx、音频是否存在、总大小。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const words = JSON.parse(fs.readFileSync(path.join(root, 'src/data/words.json'), 'utf8'));
const problems = [];

if (!Array.isArray(words) || words.length === 0) {
  console.error('words.json 为空或不是数组');
  process.exit(1);
}

const required = ['idx', 'unit', 'section', 'word', 'clean', 'ipa', 'pos', 'meaning'];
const seen = new Set();
let totalBytes = 0;
const missing = { gb: [], us: [] };

for (const w of words) {
  for (const k of required) {
    if (w[k] === undefined || w[k] === null || w[k] === '') problems.push(`idx=${w.idx} 缺少字段 ${k}`);
  }
  if (seen.has(w.idx)) problems.push(`idx 重复: ${w.idx}`);
  seen.add(w.idx);
  for (const acc of ['gb', 'us']) {
    const f = path.join(root, `assets/audio/${acc}/${String(w.idx).padStart(4, '0')}.mp3`);
    if (fs.existsSync(f)) totalBytes += fs.statSync(f).size;
    else missing[acc].push(w.idx);
  }
}

const hasExample = words.some((w) => w.example || w.examples || w.sentence);
console.log('字段:', Object.keys(words[0]).join(', '));
console.log('词数:', words.length, '| 单元:', [...new Set(words.map((w) => w.unit))].join(' / '));
console.log('例句字段:', hasExample ? '有' : '无（卡片隐藏例句区）');
console.log('音频: gb 缺失', missing.gb.length, '| us 缺失', missing.us.length, '| 总大小', (totalBytes / 1048576).toFixed(2), 'MB');
if (problems.length) {
  console.log('问题:', problems.join('; '));
  process.exit(1);
}
console.log('数据检查通过');
