const $=id=>document.getElementById(id),nf=new Intl.NumberFormat('zh-CN'),fmt=v=>v==null?'—':nf.format(Math.round(v)),short=n=>n==='総数'?'全国（除空港）':n==='東京出入国在留管理局管内'?'东京入管局（不包括横滨）':n==='大阪出入国在留管理局管内'?'大阪入管局（不包括神户）':n==='福岡出入国在留管理局管内'?'福冈入管局（不包括那霸）':n.replace('出入国在留管理局管内','入管局'),pct=r=>r.approved+r.denied>0?r.denied/(r.approved+r.denied)*100:null,showpct=v=>v==null?'—':v.toFixed(1)+'%';
let waitEffectTimer,waitContext='today';
let applicationMonth=localStorage.getItem('eiju-stats-month')||'';
let dataset=INITIAL,selected=localStorage.getItem('eiju-stats-bureau')||'東京出入国在留管理局管内';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const scenarios=[{key:'fast',label:'较快',description:'最快3个月平均'},{key:'average',label:'平均',description:'全部24个月平均'},{key:'median',label:'中位',description:'每月先取整到百位，再取中位数'},{key:'slow',label:'较慢',description:'最慢3个月平均'}];
function processingSpeeds(rows){
 const a=[...rows].sort((x,y)=>y.month.localeCompare(x.month)).slice(0,24);
 if(a.length!==24||a.some(r=>!Number.isFinite(r.done)||r.done<0||!Number.isFinite(r.new)))return null;
 const ym=m=>Number(m.slice(0,4))*12+Number(m.slice(5))-1;
 if(a.some((r,i)=>i&&ym(a[i-1].month)-ym(r.month)!==1))return null;
 const ranked=[...a].sort((x,y)=>y.done-x.done),mean=rs=>rs.reduce((sum,r)=>sum+r.done,0)/rs.length;
 const rounded=a.map(r=>Math.round(r.done/100)*100).sort((x,y)=>x-y),median=(rounded[11]+rounded[12])/2;
 return {fast:mean(ranked.slice(0,3)),average:mean(a),median,slow:mean(ranked.slice(-3)),incoming:a.reduce((sum,r)=>sum+r.new,0)/24,latest:a[0],months:{fast:ranked.slice(0,3).map(r=>r.month),slow:ranked.slice(-3).map(r=>r.month)}};
}
function estimate(rows,date=today(),mode='average'){
 const speeds=processingSpeeds(rows);if(!speeds)return null;
 const done=speeds[mode],incoming=speeds.incoming,r=speeds.latest,pending=r.old+r.new-r.done;
 if(done<=0||pending<0)return null;
 const end=new Date(Date.UTC(Number(r.month.slice(0,4)),Number(r.month.slice(5)),1)),now=new Date(date+'T00:00:00Z');
 const lag=Math.max(0,(now-end)/86400000/30.4375),projected=Math.max(0,pending+(incoming-done)*lag),months=(projected+1)/done;
 return {done,incoming,pending,projected,months,finish:new Date(+now+months*30.4375*86400000).toISOString().slice(0,10)};
}
function estimatedYearMonth(months,date=today()){
 const [year,month]=date.split('-').map(Number),end=new Date(Date.UTC(year,month-1+Math.ceil(months),1));
 return '预计'+end.getUTCFullYear()+'年'+(end.getUTCMonth()+1)+'月';
}
function scenarioMarkup(rows,month){
 return scenarios.map(({key,label,description})=>{
  const result=month?historicalEstimate(rows,month,today(),key):estimate(rows,today(),key);
  return '<div class="scenario '+key+'"><div class="scenario-title">'+label+'</div><div class="scenario-months">'+(result?Math.ceil(result.months)+'<small> 个月左右</small>':(processingSpeeds(rows)?.[key]===0?'无法推算<small>取整后处理量为0</small>':'暂无法估算'))+'</div>'+(result?'<div class="scenario-date">'+estimatedYearMonth(result.months)+'</div>':'')+'<div class="scenario-speed">'+description+'<br>每月处理 '+(result?fmt(result.done):fmt(processingSpeeds(rows)?.[key]))+' 件</div></div>';
 }).join('');
}
function historicalEstimate(rows,month,date=today(),mode='average'){
 const ordered=[...rows].sort((a,b)=>a.month.localeCompare(b.month)),latest=ordered.at(-1),start=ordered.find(r=>r.month===month),speed=estimate(rows,date,mode);
 if(!start||!latest||month>=latest.month||!speed)return null;
 const after=ordered.filter(r=>r.month>month),ym=m=>Number(m.slice(0,4))*12+Number(m.slice(5))-1;
 if(after.length!==ym(latest.month)-ym(month)||after.some(r=>r.done==null)||['old','new','done'].some(k=>start[k]==null))return null;
 const initial=start.old+start.new-start.done;if(initial<0)return null;
 const processed=after.reduce((sum,r)=>sum+r.done,0),end=new Date(Date.UTC(Number(latest.month.slice(0,4)),Number(latest.month.slice(5)),1)),now=new Date(date+'T00:00:00Z'),projectedProcessed=speed.done*Math.max(0,(now-end)/86400000/30.4375);
 const remaining=Math.max(0,initial-processed-projectedProcessed),months=remaining/speed.done;
 const appliedOn=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).toISOString().slice(0,10);
 return {start,initial,processed,projectedProcessed,remaining,months,appliedOn,finish:new Date(+now+months*30.4375*86400000).toISOString().slice(0,10),done:speed.done};
}
function renderHistory(rows){
 const available=rows.filter(r=>r.month<dataset.latest).map(r=>r.month).sort().reverse();
 if(!available.includes(applicationMonth))applicationMonth=available.includes('2025-04')?'2025-04':available[0];
 $('applicationMonth').replaceChildren(...available.map(m=>{const o=document.createElement('option');o.value=m;o.textContent=m.replace('-','年')+'月';return o}));$('applicationMonth').value=applicationMonth||'';
 $('monthHint').textContent='统一按所选月份最后一天申请计算。支持 '+available.at(-1)+' 至 '+available[0]+'。';
 const h=historicalEstimate(rows,applicationMonth);
 if(!h){$('historyWait').textContent='暂无估算';$('historyRemaining').textContent='这个月份的数据不全，或最近没有处理记录';$('historyFinish').textContent='';$('historyMath').textContent='请更换申请月份或入管局';return;}
 $('historyWait').innerHTML=scenarioMarkup(rows,applicationMonth);
 $('historyRemaining').textContent='按 '+h.appliedOn+' 申请计算，截至 '+today()+'，按平均速度推算前面剩余 '+fmt(h.remaining)+' 件';
 $('historyFinish').textContent=h.remaining===0?'不能据此判断前面已审完，或你的申请即将出结果。':'四种情况分别按对应速度推算，0个月也不代表实际审查已完成。';
 $('historyMath').replaceChildren(...[
 '所选申请日：'+h.appliedOn+'（当月最后一天）。',
 '当月月底还没处理完的申请：'+fmt(h.start.old)+'＋'+fmt(h.start.new)+'－'+fmt(h.start.done)+'＝'+fmt(h.initial)+' 件。',
 '从下个月到最新统计月，已处理 '+fmt(h.processed)+' 件。',
 '从最新统计月底到今天，按24个月平均速度估计又处理了 '+fmt(h.projectedProcessed)+' 件。',
 '将上面两项从月底排队数量中扣除，估算前面还剩 '+fmt(h.remaining)+' 件。',
 '以上过程对应“平均”一档；较快、较慢分别使用最快、最慢3个月的平均处理量；中位先将各月处理量四舍五入到百位，再取排序后第12、13个数的平均值，从统计月底推算至今天，再计算剩余等待时间。后来的新申请不加到前面。',
 '这里假设按申请先后处理；官方没有公布结案者的申请月份，所以这些不是实际排队人数。'
 ].map(t=>{const div=document.createElement('div');div.textContent=t;return div}));
}
function waitMessage(months){
 if(!Number.isFinite(months)||months<0)return null;
 months=Math.ceil(months);
 return months<3?{text:'快了',icon:'✨',tone:'soon'}:months<=12?{text:'再耐心等等，别焦虑',icon:'☁️',tone:'patience'}:{text:'专心生活，明年再来看吧',icon:'🌿',tone:'life'};
}
function showCurrentWaitEffect(){
 clearTimeout(waitEffectTimer);document.querySelector('.wait-drop')?.remove();
 const rows=dataset.rows.filter(r=>r.bureau===selected),historical=waitContext==='history',result=historical?historicalEstimate(rows,applicationMonth):estimate(rows),message=result&&waitMessage(result.months);
 if(!message)return;
 const drop=document.createElement('aside');drop.className='wait-drop '+message.tone;drop.setAttribute('role','status');drop.setAttribute('aria-live','polite');
 const icon=document.createElement('span');icon.className='wait-drop-icon';icon.setAttribute('aria-hidden','true');icon.textContent=message.icon;
 const content=document.createElement('div'),title=document.createElement('strong'),detail=document.createElement('p');title.textContent=message.text;
 detail.textContent=historical&&result.remaining===0?'只是数量估算扣到了0，不代表实际审查已完成。':(historical?'按你选择的申请月份估算':'按今天申请的等待时间估算')+' · 按24个月平均速度，仅供参考';content.append(title,detail);
 const close=document.createElement('button');close.className='wait-drop-close';close.type='button';close.setAttribute('aria-label','关闭等待提示');close.textContent='×';close.onclick=()=>{clearTimeout(waitEffectTimer);drop.remove()};drop.append(icon,content,close);document.body.append(drop);waitEffectTimer=setTimeout(()=>drop.remove(),6200);
}
function chart(data,type){
 const W=460,H=190,L=42,T=15,B=30,iw=W-L-10,ih=H-T-B,step=iw/data.length,vals=type==='rate'?data.map(pct):data.flatMap(r=>[r.new,r.done]),max=type==='rate'?100:Math.max(...vals.filter(x=>x!=null),1)*1.1;
 let svg='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+(type==='rate'?'近24个月每月拒签率':'近24个月新申请与已处理数量')+'">';
 for(let i=0;i<=4;i++){let y=T+ih*i/4,v=max*(1-i/4);svg+='<line x1="'+L+'" x2="'+(W-10)+'" y1="'+y+'" y2="'+y+'" stroke="#edf1f7"/><text x="'+(L-7)+'" y="'+(y+4)+'" text-anchor="end">'+(type==='rate'?v.toFixed(0)+'%':v>=1000?(v/1000).toFixed(1)+'k':Math.round(v))+'</text>'}
 if(type==='rate'){
 let segments=[],seg=[];data.forEach((r,i)=>{let v=pct(r);if(v==null){if(seg.length)segments.push(seg);seg=[];return}seg.push([L+step*(i+.5),T+ih*(1-v/max)]);});if(seg.length)segments.push(seg);
 for(const s of segments)svg+='<polyline fill="none" stroke="#2563eb" stroke-width="2.5" points="'+s.map(p=>p.join(',')).join(' ')+'"/>';
 data.forEach((r,i)=>{const v=pct(r);if(v!=null)svg+='<circle cx="'+(L+step*(i+.5))+'" cy="'+(T+ih*(1-v/max))+'" r="3.5" fill="#2563eb"><title>'+r.month+'：'+showpct(v)+'</title></circle>'});
 }else data.forEach((r,i)=>{[r.new,r.done].forEach((v,j)=>{if(v==null)return;const h=v/max*ih;svg+='<rect x="'+(L+step*i+step*.15+j*step*.35)+'" y="'+(T+ih-h)+'" width="'+(step*.29)+'" height="'+h+'" rx="2" fill="'+(j?'#2563eb':'#93b8fa')+'"><title>'+r.month+' '+(j?'已处理':'新申请')+'：'+fmt(v)+'</title></rect>'})});
 data.forEach((r,i)=>{if(i%4===0||i===data.length-1)svg+='<text x="'+(L+step*(i+.5))+'" y="'+(H-8)+'" text-anchor="middle">'+r.month.slice(2).replace('-','/')+'</text>'});return svg+'</svg>';
}
function renderOverview(){
 const names=[...new Set(dataset.rows.map(r=>r.bureau))].filter(n=>!n.includes('空港'));
 $('overviewPeriod').textContent='最新公布统计 · '+dataset.latest+' · '+(names.length-1)+'个入管局 / 支局＋全国合计';
 $('overviewRows').replaceChildren(...names.map(n=>{
  const r=dataset.rows.filter(r=>r.bureau===n).sort((a,b)=>b.month.localeCompare(a.month))[0],tr=document.createElement('tr');
  const label=document.createElement('th');label.scope='row';label.textContent=short(n);label.style.textAlign='left';tr.append(label);
  for(const value of [r.month,fmt(r.new),fmt(r.done),fmt(r.approved),fmt(r.denied),fmt(r.old==null||r.new==null||r.done==null?null:r.old+r.new-r.done),showpct(pct(r))]){const td=document.createElement('td');td.textContent=value;tr.append(td);}return tr;
 }));
}
function render(){
 const names=[...new Set(dataset.rows.map(r=>r.bureau))];
 renderOverview();if(!names.includes(selected))selected=names[0];
 $('bureau').replaceChildren(...names.map(n=>{const o=document.createElement('option');o.value=n;o.textContent=short(n);return o}));$('bureau').value=selected;
 const rows=dataset.rows.filter(r=>r.bureau===selected).sort((a,b)=>b.month.localeCompare(a.month));if(!rows.length)return;
 const latest=rows[0],e=estimate(rows),chrono=[...rows].reverse();
 $('period').textContent=chrono[0].month+' — '+latest.month+' · '+rows.length+'个月';
 $('wait').innerHTML=scenarioMarkup(rows);
 $('finish').textContent='从最近24个月中选取；最快、最慢的3个月不要求连续。';
 $('applydate').textContent='申请日：'+today()+'（日本时间） · 仅供参考';
 $('rate').innerHTML=showpct(pct(latest));$('rateInfo').textContent=latest.month+' · 不许可 '+fmt(latest.denied)+' / 批准或拒绝共 '+fmt(latest.approved+latest.denied);
 $('pending').innerHTML=fmt(latest.old+latest.new-latest.done)+' <small>件</small>';
 $('speed').textContent=e?'最近24个月平均处理 '+fmt(e.done)+' 件 / 月':'处理速度：暂无';
 $('flow').textContent=e?'按24个月平均速度推算，今天仍在排队约 '+fmt(e.projected)+' 件':'';
 $('ratechart').innerHTML=chart(chrono,'rate');$('flowchart').innerHTML=chart(chrono,'flow');$('tablename').textContent=selected==='総数'?'全国（不含空港，支局不会重复相加）':short(selected);
 $('rows').innerHTML=rows.map(r=>'<tr><td>'+r.month+'</td>'+[r.old,r.new,r.done,r.approved,r.denied,r.other,r.old==null||r.new==null||r.done==null?null:r.old+r.new-r.done].map(v=>'<td>'+fmt(v)+'</td>').join('')+'<td class="rate">'+showpct(pct(r))+'</td></tr>').join('');
 $('checked').textContent=' · 核对：'+new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(dataset.checkedAt));
 renderHistory(rows);
 $('bureaugrid').replaceChildren(...names.filter(n=>n!=='総数').map(n=>{const rr=dataset.rows.filter(r=>r.bureau===n),ee=estimate(rr),r=rr.sort((a,b)=>b.month.localeCompare(a.month))[0],b=document.createElement('button');b.className='bureaubtn'+(n===selected?' active':'');b.innerHTML='<b>'+short(n)+'</b><span>约 '+(ee?Math.ceil(ee.months)+'个月':'—')+' · 拒签 '+showpct(pct(r))+'</span>';b.onclick=()=>{selected=n;localStorage.setItem('eiju-stats-bureau',n);render();$('bureau').focus();window.scrollTo({top:0,behavior:'smooth'})};return b}));
}
async function load(force=false){
 const button=$('refresh'),status=$('status'),previous=dataset.latest;
 button.disabled=true;button.textContent='正在检查…';status.className='status';status.textContent='正在读取最新发布的官方数据…';
 try{
  const res=await fetch('./snapshot.json'+(force?'?t='+Date.now():''),{cache:'no-store',signal:AbortSignal.timeout(45000)}),d=await res.json();
  if(!res.ok||!Array.isArray(d.rows)||!d.rows.length)throw Error('unavailable');
  dataset=d;render();status.className='status'+(d.live?'':' warning');
  const checked=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(d.checkedAt));
  status.textContent=d.live?(force?(d.latest===previous?'已读取，暂无新月份':'已更新数据'):'已读取官方数据快照')+' · 最新 '+d.latest+' · 官方核对 '+checked+' JST':'本次检查失败 · 显示已保存的数据 '+d.latest+'，请稍后重试';
 }catch(e){status.className='status warning';status.textContent=(e.name==='TimeoutError'?'检查超时':'本次检查失败')+' · 显示已保存的数据 '+dataset.latest+'，请稍后重试';}
 finally{button.disabled=false;button.textContent='↻ 检查最新数据';}
}
$('applicationMonth').onchange=()=>{applicationMonth=$('applicationMonth').value;localStorage.setItem('eiju-stats-month',applicationMonth);renderHistory(dataset.rows.filter(r=>r.bureau===selected));waitContext='history';showCurrentWaitEffect();};
$('bureau').onchange=()=>{selected=$('bureau').value;localStorage.setItem('eiju-stats-bureau',selected);render()};$('refresh').onclick=()=>load(true);
$('csv').onclick=()=>{const rows=dataset.rows.filter(r=>r.bureau===selected).sort((a,b)=>b.month.localeCompare(a.month));const lines=[['入管局','月份','旧受（上月留下）','新受（本月新申请）','既済（本月已处理）','许可（批准）','不许可（拒绝）','其他处理结果','月底还没处理完（由表中数字算出）','拒签率（%）'],...rows.map(r=>[short(r.bureau),r.month,r.old,r.new,r.done,r.approved,r.denied,r.other,r.old+r.new-r.done,pct(r)?.toFixed(4)??''])];const text='\uFEFF'+lines.map(a=>a.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');const u=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='永住统计_'+short(selected)+'_'+dataset.latest+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
render();load();

function openQR(){const dialog=document.createElement('dialog');dialog.className='qr-dialog';dialog.innerHTML='<button class="close-qr" aria-label="关闭二维码">×</button><img src="xiaohongshu-qr.jpg" alt="糖糖的小红书二维码，小红书号3871424098"><p>用小红书扫一扫，或保存图片后识别</p>';document.body.append(dialog);dialog.showModal();dialog.querySelector('button').onclick=()=>dialog.close();dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});dialog.addEventListener('close',()=>dialog.remove());}
document.querySelector('.qr-open').onclick=openQR;$('openQR').onclick=openQR;
