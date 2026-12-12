const ORIGIN='https://www.e-stat.go.jp';
async function official(path,data){const r=await fetch(ORIGIN+path,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},body:new URLSearchParams(data),signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error('Official HTTP '+r.status);return r.json();}
async function zipped(data){const stream=new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip'));const a=new Uint8Array(await new Response(stream).arrayBuffer());let s='';for(const n of a)s+=String.fromCharCode(n);return btoa(s);}
function clean(s){return s.replace(/<[^>]*>/g,'').trim();}
function parseTable(table){
 const out=[];for(const tr of table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)){const hs=[...tr[1].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(x=>clean(x[1]));const vs=[...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x=>clean(x[1]));if(!vs.length)continue;if(hs.length!==2||vs.length!==7)throw Error('Table schema changed');const [bureau,date]=hs,match=date.match(/^(\d{4})年(\d{1,2})月$/);if(!match)throw Error('Unknown month');const month=match[1]+'-'+match[2].padStart(2,'0');const nums=vs.map(v=>/^[\d,]+$/.test(v)?Number(v.replaceAll(',','')):null);const [received,old,incoming,done,approved,denied,other]=nums;if(nums.some(v=>v==null)||received!==old+incoming||done!==approved+denied+other||received<done)throw Error('Accounting check failed');out.push({bureau,month,received,old,new:incoming,done,approved,denied,other});}
 if(!out.length)throw Error('No data');return out;
}
function normalize(rows){
 const months=[...new Set(rows.map(r=>r.month))].sort().slice(-24),all=rows.filter(r=>months.includes(r.month)),result=all.filter(r=>r.bureau!=='総数'&&!r.bureau.includes('空港')).map(r=>({...r}));
 for(const month of months){const rs=all.filter(r=>r.month===month),national=rs.find(r=>r.bureau==='総数'),regions=rs.filter(r=>r.bureau.includes('管内')),airports=rs.filter(r=>r.bureau.includes('空港'));if(!national||regions.length!==8||airports.length!==4)throw Error('Bureau schema changed');const n={bureau:'総数',month};for(const k of ['received','old','new','done','approved','denied','other']){const sum=regions.reduce((s,r)=>s+r[k],0);if(sum!==national[k])throw Error('National reconciliation failed');n[k]=sum-airports.reduce((s,r)=>s+r[k],0);}result.push(n);}
 // National totals use the original regional totals, without counting branches twice.
 const exclusions=[['東京出入国在留管理局管内','横浜支局'],['大阪出入国在留管理局管内','神戸支局'],['福岡出入国在留管理局管内','那覇支局']];
 for(const month of months)for(const [parent,branch] of exclusions){
  const region=result.find(r=>r.month===month&&r.bureau===parent),child=result.find(r=>r.month===month&&r.bureau===branch);
  if(!region||!child)throw Error('Missing regional or branch data');
  for(const k of ['received','old','new','done','approved','denied','other']){region[k]-=child[k];if(region[k]<0)throw Error('Regional subtraction failed');}
 }
 const names=[...new Set(result.map(r=>r.bureau))];if(months.length!==24||names.length!==12||result.length!==288)throw Error('Incomplete 24-month data');const order=['総数',...names.filter(n=>n!=='総数')];return result.sort((a,b)=>order.indexOf(a.bureau)-order.indexOf(b.bureau)||b.month.localeCompare(a.month));
}
async function readOfficial(){
 const sid='0003449073',model=await official('/dbview/api_get_model?sid='+sid,{}),m=model.matters;if(!m)throw Error('Missing model');
 const spec=[['表章項目','tops',1],['在留資格審査','tops',2],['地方出入国在留管理局・支局','rows',1],['時間軸（月次）','rows',2],['在留資格審査の受理・処理','cols',1]],params={graphType:'barChart',graphTitle:'',graphBasis:'head',graphAxis:'horizontal',graphSort:'asc',rightMoveFlg:0,underMoveFlg:0,leftMoveFlg:0,upMoveFlg:0,level_code_value:'0',legend_value:'1',rows:[],cols:[],tops:[],apiTops:[],annotationFlg:1,rowNoDataDispFlg:0,colNoDataDispFlg:0,commaType:0,replaceSpChars:0,inputNumberOfCols:20,inputNumberOfRows:500,movementId:0,currentCols:'',currentRows:'',mode:'table'};
 for(const [name,position,num] of spec){const h=Object.values(m).find(v=>v.matterName===name);if(!h)throw Error('Metadata schema changed');let ls=Object.values(h.listData);if(name==='在留資格審査')ls=ls.filter(x=>x.name==='永住');if(name==='時間軸（月次）')ls=ls.filter(x=>/^\d{4}年\d{1,2}月$/.test(x.name)).slice(0,24);params[position].push({matterId:h.matterId,tableName:h.tableName,dispTableName:h.dispTableName,positionNum:num,allSelected:0,listData:ls.map(x=>({name:x.name,code:x.code,explanation:x.explanation||''}))});}
 for(const k of ['rows','cols','tops','apiTops'])params[k]=await zipped(params[k]);
 const data=await official('/dbview/api_get_result?sid='+sid,params),rows=normalize(parseTable(data.table||(()=>{throw Error(JSON.stringify(data).slice(0,800))})()));return {rows,latest:rows.map(r=>r.month).sort().at(-1),checkedAt:new Date().toISOString(),source:'https://www.e-stat.go.jp/dbview?sid=0003449073',live:true};
}

export {parseTable,normalize,readOfficial};
