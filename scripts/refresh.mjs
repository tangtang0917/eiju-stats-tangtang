import fs from 'node:fs';
import {readOfficial} from './official.mjs';
const old=JSON.parse(fs.readFileSync('snapshot.json','utf8'));
const data=await readOfficial();
if(!data.live||data.rows.length!==288||new Set(data.rows.map(r=>r.bureau)).size!==12||new Set(data.rows.map(r=>r.month)).size!==24||data.latest<old.latest)throw Error('Invalid or older official data; previous snapshot retained');
fs.writeFileSync('snapshot.json.tmp',JSON.stringify(data));
fs.renameSync('snapshot.json.tmp','snapshot.json');
console.log('Official check succeeded:',data.latest,data.checkedAt);
