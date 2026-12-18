/* IG Base 1.10.102: pasta comum das faturas da Equatorial (o PDF original).
   Uma cópia por conta, UC e mês, no balde privado "faturas-equatorial": <usuário>/<UC só dígitos>/<AAAA-MM>.pdf.
   Usada pelo Solar Distribution e pelo Solar Organization; se o Solar Monitoring já guardou a mesma fatura
   (balde "monit-faturas", <UC>/<AAAA-MM>.pdf), ela é aproveitada e não é enviada de novo.
   Guarda por 3 anos (decisão do Iogo em 18/12/2026): o próprio site apaga as mais antigas uma vez por mês.
   Nunca impede o salvamento do processo: sem espaço ou sem rede, só o PDF original deixa de ser guardado.
   Uso:
     IGFaturasEquatorial.guardar(db,userId,{uc,referencia,arquivo}) -> {ok,balde,caminho,jaTinha,motivo}
     IGFaturasEquatorial.abrir(db,userId,{uc,referencia,balde,caminho},botao) abre o PDF numa aba nova.
     IGFaturasEquatorial.manutencao(db,userId,avisar) limpeza (3 anos) e aviso de espaço (80%). */
(function(root){'use strict';
 const BALDE='faturas-equatorial',BALDE_MONIT='monit-faturas',MESES_GUARDA=36,LIMITE_BYTES=1024*1024*1024,AVISO_PCT=80,MAX_BYTES=15*1024*1024;
 const MESES=['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
 const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
 /* Revisão R1: sem zeros à esquerda, como o Monitoring (digitos) e o Distribution (E.ucKey). */
 function uc(v){const d=String(v??'').replace(/\D/g,'').replace(/^0+/,'');return /^\d{5,15}$/.test(d)?d:null;}
 /* "NOV/2026", "Novembro/2026", "11/2026" ou "2026-11" -> "2026-11". */
 function mes(ref){const s=norm(ref);let m=/^(\d{4})-(\d{2})/.exec(s);if(m&&+m[2]>=1&&+m[2]<=12)return m[1]+'-'+m[2];
  m=/^(\d{1,2})\/(\d{4})$/.exec(s);if(m&&+m[1]>=1&&+m[1]<=12)return m[2]+'-'+String(+m[1]).padStart(2,'0');
  m=/^([A-Z]{3,})\/(\d{4})$/.exec(s);if(m){const i=MESES.indexOf(m[1].slice(0,3));if(i>=0)return m[2]+'-'+String(i+1).padStart(2,'0');}return null;}
 function caminho(userId,u,ref){const a=uc(u),b=mes(ref);return userId&&a&&b?userId+'/'+a+'/'+b+'.pdf':null;}
 async function existe(db,balde,pasta,nome){try{const r=await db.storage.from(balde).list(pasta,{search:nome,limit:5});return !r.error&&(r.data||[]).some(x=>x.name===nome);}catch(e){return false;}}
 async function guardar(db,userId,{uc:u,referencia,arquivo}){
  const cam=caminho(userId,u,referencia);if(!db||!cam)return {ok:false,motivo:'sem UC ou mês da fatura'};
  if(!arquivo||typeof arquivo.size!=='number')return {ok:false,motivo:'sem o arquivo'};
  if(arquivo.size>MAX_BYTES)return {ok:false,motivo:'PDF maior que 15 MB'};
  const a=uc(u),b=mes(referencia);
  if(await existe(db,BALDE,userId+'/'+a,b+'.pdf'))return {ok:true,jaTinha:true,balde:BALDE,caminho:cam};
  if(await existe(db,BALDE_MONIT,a,b+'.pdf'))return {ok:true,jaTinha:true,balde:BALDE_MONIT,caminho:a+'/'+b+'.pdf'};
  try{const r=await db.storage.from(BALDE).upload(cam,arquivo,{contentType:'application/pdf',upsert:false});
   if(r.error){if(/exist|duplicate|409/i.test(String(r.error.message||r.error.statusCode||'')))return {ok:true,jaTinha:true,balde:BALDE,caminho:cam};return {ok:false,motivo:r.error.message||'erro ao enviar'};}
   return {ok:true,jaTinha:false,balde:BALDE,caminho:cam};}catch(e){return {ok:false,motivo:(e&&e.message)||'sem conexão'};}}
 /* Link privado (1 hora): pelo caminho guardado; senão procura na pasta comum e na do Monitoring. */
 async function link(db,userId,{uc:u,referencia,balde,caminho:cam}){const tentar=[];if(balde&&cam)tentar.push([balde,cam]);
  const c=caminho(userId,u,referencia);if(c)tentar.push([BALDE,c]);const a=uc(u),b=mes(referencia);if(a&&b)tentar.push([BALDE_MONIT,a+'/'+b+'.pdf']);
  for(const [bl,p] of tentar){try{const r=await db.storage.from(bl).createSignedUrl(p,3600);if(!r.error&&r.data&&r.data.signedUrl)return r.data.signedUrl;}catch(e){}}return null;}
 /* Abre no clique (o navegador não bloqueia a janela) e põe o link depois; sem acesso de volta a esta página. */
 async function abrir(db,userId,ref,botao){if(botao&&botao.disabled)return false;
  const janela=window.open('','_blank');if(janela)janela.opener=null;const rotulo=botao?botao.textContent:'';
  if(botao){botao.disabled=true;botao.textContent='Abrindo…';}
  let url=null;try{url=await link(db,userId,ref||{});}catch(e){url=null;}
  if(botao){botao.disabled=false;botao.textContent=rotulo;}
  if(url&&janela){janela.location.href=url;return true;}
  if(janela)janela.close();
  if(!url){if(botao){botao.textContent='PDF original não guardado';botao.disabled=true;}return false;}
  if(botao){const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.className=botao.className;a.textContent='Abrir PDF (o navegador bloqueou a janela)';botao.replaceWith(a);}
  return false;}
 /* Uma vez por mês (por navegador e conta): apaga as faturas com mais de 3 anos. Uma vez por dia: confere o espaço. */
 async function manutencao(db,userId,avisar){if(!db||!userId)return;const agora=Date.now(),k='igbase-faturas-eq:'+userId;let marca={};
  try{marca=JSON.parse(localStorage.getItem(k)||'{}')||{};}catch(e){marca={};}
  if(!(agora-(marca.limpeza||0)<30*864e5)){try{const r=await db.rpc('igbase_faturas_antigas',{meses:MESES_GUARDA});
    if(!r.error){const nomes=(r.data||[]).map(x=>typeof x==='string'?x:x&&x.igbase_faturas_antigas).filter(Boolean);
     let ok=true;for(let i=0;i<nomes.length;i+=100){const rm=await db.storage.from(BALDE).remove(nomes.slice(i,i+100));if(rm&&rm.error)ok=false;}if(ok)marca.limpeza=agora;}}catch(e){}} /* revisão M2: com erro, tenta de novo na próxima abertura */
  if(!(agora-(marca.uso||0)<864e5)){try{const r=await db.rpc('igbase_uso_arquivos');if(!r.error&&r.data!=null){marca.uso=agora;const pct=Math.round(Number(r.data)/LIMITE_BYTES*100);
    if(pct>=AVISO_PCT&&typeof avisar==='function')avisar('Os arquivos guardados já usam '+pct+'% do espaço do plano (1 GB). Quando acabar, o site continua salvando tudo, mas para de guardar os PDFs originais da Equatorial.');}}catch(e){}}
  try{localStorage.setItem(k,JSON.stringify(marca));}catch(e){}}
 const api={BALDE,BALDE_MONIT,MESES_GUARDA,LIMITE_BYTES,uc,mes,caminho,guardar,link,abrir,manutencao};
 root.IGFaturasEquatorial=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
