import fs from 'node:fs';
const snapshot=JSON.parse(fs.readFileSync('snapshot.json','utf8'));
const html=fs.readFileSync('page.html','utf8').replace('/*CLIENT*/','const INITIAL='+JSON.stringify(snapshot)+';\n'+fs.readFileSync('client.js','utf8'));
fs.mkdirSync('public',{recursive:true});
fs.writeFileSync('public/index.html',html);
for(const f of ['snapshot.json','xiaohongshu-qr.jpg','.nojekyll'])fs.copyFileSync(f,'public/'+f);
