/* Solar Replacement: documentos em PDF (jsPDF, A4 em mm). 1.10.105.
   - dossie(): dossiê de garantia de um chamado para o fabricante (equipamento, usina, testes, datas e fotos).
     Não leva anotações internas nem o ressarcimento: é o que vai para a marca.
   - etiquetas(): folha A4 adesiva 3 × 8 (70 × 37 mm), com QR do serial. Dá para começar numa posição já usada da folha.
   Precisa de window.jspdf (e de window.qrcode para as etiquetas), carregados pelo app. */
(function(root){'use strict';
const W=210,H=297,M=16,CINZA=[92,111,99],TINTA=[22,36,29],LINHA=[221,229,218],VERDE=[27,77,62];
const texto=s=>String(s??'').replace(/[\u00a0\u202f]/g,' ').replace(/[—–−]/g,'-').replace(/→/g,'->').replace(/[“”]/g,'"').replace(/[‘’]/g,"'");
const dataBr=s=>s?String(s).split('-').reverse().join('/'):'-';
function novoDoc(){return new root.jspdf.jsPDF({unit:'mm',format:'a4'});}

/* fotos: [{tipo:'Foto do equipamento', dataUrl, w, h}] já baixadas e reduzidas pelo app. */
function dossie({ch,us,testes,etapa,fotos,quando}){
 const doc=novoDoc();let y=M;
 const quebra=h=>{if(y+h>H-M){doc.addPage();y=M;}};
 const titulo=t=>{quebra(12);doc.setFont('helvetica','bold');doc.setFontSize(11.5);doc.setTextColor(...VERDE);doc.text(texto(t),M,y+5);y+=8;doc.setDrawColor(...LINHA);doc.line(M,y,W-M,y);y+=4;};
 const linha=(k,v)=>{const val=doc.splitTextToSize(texto(v||'-'),W-2*M-58);quebra(5.5*val.length+1);doc.setFont('helvetica','normal');doc.setFontSize(9.5);doc.setTextColor(...CINZA);doc.text(texto(k),M,y+4);doc.setTextColor(...TINTA);doc.text(val,M+58,y+4);y+=5.5*val.length+0.5;};
 doc.setFont('helvetica','bold');doc.setFontSize(17);doc.setTextColor(...TINTA);doc.text(texto('Dossiê de garantia'),M,y+7);
 doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(...CINZA);doc.text(texto('Chamado '+ch.codigo+' · gerado em '+new Date(quando||Date.now()).toLocaleDateString('pt-BR')),M,y+13);
 doc.setFont('helvetica','bold');doc.setFontSize(10);doc.setTextColor(...VERDE);doc.text(texto(etapa||''),W-M,y+7,{align:'right'});y+=22;
 titulo('Equipamento com defeito');
 linha('Serial',ch.serialDefeito);linha('Marca / modelo',[ch.marca,ch.modelo].filter(Boolean).join(' '));
 linha('Potência afetada',ch.potenciaAfetadaKw!=null?String(ch.potenciaAfetadaKw).replace('.',',')+' kW':'-');
 titulo('Usina');
 linha('ID no monitoramento',us&&us.idMonitoramento);linha('Nome',us&&us.nome);linha('Cliente',us&&us.cliente);linha('Marca',us&&us.marca);
 titulo('Testes feitos em campo');
 for(const [k,t] of testes){quebra(6);doc.setFont('helvetica','bold');doc.setFontSize(9.5);doc.setTextColor(...(ch.testes&&ch.testes[k]?VERDE:CINZA));doc.text(ch.testes&&ch.testes[k]?'Feito':'Não feito',M,y+4);doc.setFont('helvetica','normal');doc.setTextColor(...TINTA);const l=doc.splitTextToSize(texto(k.slice(1)+'  '+t),W-2*M-24);doc.text(l,M+24,y+4);y+=5.5*l.length+0.5;}
 linha('Perda de geração confirmada',ch.perdaGeracao?'Sim':'Não');
 titulo('Caso e datas');
 linha('Nº do caso no fabricante',ch.casoFabricante);linha('Visita / abertura',dataBr(ch.datas&&ch.datas.abertura));linha('Abertura do caso',dataBr(ch.datas&&ch.datas.caso));
 if(ch.serialBackup)linha('Backup instalado',ch.serialBackup+' em '+dataBr(ch.datas&&ch.datas.backup));
 linha('Peça no depósito',ch.datas&&ch.datas.deposito?dataBr(ch.datas.deposito)+' · destino: '+(ch.destino==='SUCATA'?'sucata':'garantia / RMA'):'-');
 if(ch.datas&&ch.datas.conclusao)linha('Troca concluída',dataBr(ch.datas.conclusao)+' · serial novo '+(ch.serialNovo||'-'));
 const lista=(fotos||[]).filter(f=>f&&f.dataUrl);
 if(lista.length){titulo('Fotos ('+lista.length+')');const col=(W-2*M-6)/2,maxH=78;let x=0,alt=0;
  for(const f of lista){const k=Math.min(col/(f.w||1),maxH/(f.h||1)),w=(f.w||1)*k,h=(f.h||1)*k;
   if(x===0){quebra(h+8);alt=0;}else if(y+h+8>H-M){doc.addPage();y=M;x=0;}
   const px=M+x*(col+6)+(col-w)/2;try{doc.addImage(f.dataUrl,'JPEG',px,y,w,h);}catch(e){doc.setTextColor(...CINZA);doc.text('(foto não pôde ser incluída)',px,y+5);}
   doc.setFont('helvetica','normal');doc.setFontSize(8.5);doc.setTextColor(...CINZA);doc.text(texto(f.tipo||'Foto'),M+x*(col+6),y+h+4);
   alt=Math.max(alt,h+7);if(x===1){y+=alt;x=0;}else x=1;}
  if(x===1)y+=alt;}
 else{titulo('Fotos');linha('','Nenhuma foto no chamado.');}
 const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(...CINZA);doc.text(texto('Chamado '+ch.codigo+(ch.serialDefeito.length>40?'':' · serial '+ch.serialDefeito)+' · página '+i+' de '+n),W/2,H-8,{align:'center'});}
 return doc;}

/* QR desenhado em quadrados (nítido em qualquer impressora). */
function qr(doc,valor,x,y,lado){const q=root.qrcode(0,'M');q.addData(String(valor));q.make();const n=q.getModuleCount(),m=lado/n;doc.setFillColor(0,0,0);
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))doc.rect(x+c*m,y+r*m,m+0.02,m+0.02,'F');}
const COLS=3,ROWS=8,LW=70,LH=37,TOPO=(H-ROWS*LH)/2;
/* itens: [{titulo, serial, linhas:[...]}]; inicio: posição 1..24 da primeira etiqueta livre na folha. */
function etiquetas(itens,inicio=1){const doc=novoDoc();let pos=Math.min(Math.max(1,Math.floor(inicio)||1),COLS*ROWS)-1;
 itens.forEach((it,i)=>{if(i>0&&pos>=COLS*ROWS){doc.addPage();pos=0;}const c=pos%COLS,r=Math.floor(pos/COLS),x=c*LW,y=TOPO+r*LH,pad=4,lado=LH-2*pad;
  qr(doc,it.serial,x+pad,y+pad,lado);const tx=x+pad+lado+3,larg=LW-(tx-x)-pad;
  doc.setFont('helvetica','bold');doc.setFontSize(8.5);doc.setTextColor(...TINTA);doc.text(doc.splitTextToSize(texto(it.titulo),larg).slice(0,1),tx,y+pad+3);
  doc.setFont('courier','bold');doc.setFontSize(8.8);doc.text(texto(it.serial),tx,y+pad+8.5);
  doc.setFont('helvetica','normal');doc.setFontSize(7.4);doc.setTextColor(...CINZA);let ly=y+pad+13;
  for(const l of it.linhas||[]){if(!l)continue;const t=doc.splitTextToSize(texto(l),larg).slice(0,2);if(ly+3.2*t.length>y+LH-pad+1)break;doc.text(t,tx,ly);ly+=3.2*t.length;}
  pos++;});
 return doc;}
const api={dossie,etiquetas,COLS,ROWS};root.SolarReplacementDocs=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
