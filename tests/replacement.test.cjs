/* Solar Replacement: ressarcimento, etapas, importação e gravação na base da equipe. Dados fictícios. */
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('fs');const path=require('path');
const G=require('../solar-replacement/engine.js');
const B=require('../solar-replacement/store.js');
const app=fs.readFileSync(path.join(__dirname,'..','solar-replacement','app.js'),'utf8');

function base(){const d=G.fresh();const us=G.usina({idMonitoramento:'TESTE/001',nome:'Usina teste',fator:4.83,tarifa:1.25});d.usinas.push(us);return {d,us};}

test('ressarcimento: exemplo da ideia, 2,0 kW parado 75 dias com 30 de carência = R$ 543,38; uma entrada de 0,5 kW = R$ 135,84',()=>{
 const {d,us}=base();const ch=G.chamado({usinaId:us.id,potenciaAfetadaKw:2.0,datas:{abertura:'2026-01-01',conclusao:'2026-03-17'}});
 const r=G.ressarcimento(ch,d,us);assert.equal(r.parados,75);assert.equal(r.diasIndenizaveis,45);assert.equal(r.valor,543.38);assert.equal(Math.round(r.perdaDia*100)/100,9.66);
 ch.potenciaAfetadaKw=0.5;assert.equal(G.ressarcimento(ch,d,us).valor,135.84);});

test('ressarcimento: dentro da carência é zero; aberto conta até hoje; sem tarifa avisa o que falta',()=>{
 const {d,us}=base();const ch=G.chamado({usinaId:us.id,potenciaAfetadaKw:2,datas:{abertura:'2026-01-01',conclusao:'2026-01-20'}});
 assert.equal(G.ressarcimento(ch,d,us).valor,0);
 const aberto=G.chamado({usinaId:us.id,potenciaAfetadaKw:2,datas:{abertura:G.hojeIso()}});const r=G.ressarcimento(aberto,d,us);assert.equal(r.emAberto,true);assert.equal(r.parados,0);
 const r2=G.ressarcimento(G.chamado({usinaId:us.id,potenciaAfetadaKw:2}),d,G.usina({fator:4.8}));assert.equal(r2.valor,null);assert.ok(r2.faltam.includes('tarifa'));});

test('ressarcimento: padrão conta até a instalação do backup (decisão de 20/11/2026); opção "até a troca final" conta até a troca',()=>{
 const {d,us}=base();const ch=G.chamado({usinaId:us.id,potenciaAfetadaKw:2,datas:{abertura:'2026-01-01',backup:'2026-02-15',conclusao:'2026-03-17'}});
 const r=G.ressarcimento(ch,d,us);assert.equal(d.config.contarAte,'backup');assert.equal(r.parados,45);assert.equal(r.diasIndenizaveis,15);assert.equal(r.ateBackup,true);
 d.config.contarAte='troca';assert.equal(G.ressarcimento(ch,d,us).parados,75);});

test('1.10.122: visitas não mudam o ressarcimento; encerrado no Monitoring para de contar no encerramento',()=>{
 const {d,us}=base();const ch=G.chamado({usinaId:us.id,potenciaAfetadaKw:2,datas:{abertura:'2026-01-01'}});const antes=G.ressarcimento(ch,d,us);
 for(const data of ['2026-01-05','2026-02-01','2026-03-01'])d.visitas.push({id:data,chamadoId:ch.id,usinaId:us.id,data,resumo:'x'});
 assert.deepEqual(G.ressarcimento(ch,d,us),antes);
 ch.aberto=false;ch.encerradoEm='2026-02-10';const r=G.ressarcimento(ch,d,us);assert.deepEqual([r.parados,r.emAberto],[40,false]);});

test('etapa pelo que já aconteceu; com número já está no fabricante; encerrado sem troca diz isso',()=>{
 const a=G.chamado();assert.equal(G.etapa(a),1);a.casoFabricante='LR-123456';assert.equal(G.etapa(a),2);assert.equal(G.codigo(a),'#123456');a.datas.deposito='2026-02-01';assert.equal(G.etapa(a),4);
 a.aberto=false;assert.equal(G.etapa(a),5);assert.equal(G.etapaTexto(a),'Encerrado no Monitoring');a.datas.conclusao='2026-02-02';assert.equal(G.etapaTexto(a),'Troca concluída');
 assert.equal(G.codigo({origem:'solaredge',casoFabricante:'CASE-1234567'}),'#CASE-1234567');assert.equal(G.codigo({numero:3}),'nº 3');
 assert.equal(G.potenciaPorEntrada({potenciaKw:2,entradas:2}),1);assert.equal(G.potenciaPorEntrada({potenciaKw:1.5,entradas:4}),0.375);});

test('seriais: vários no mesmo chamado; letras só na SolarEdge',()=>{
 assert.deepEqual(G.seriais('706000000001, 706 000 000 002;\n7b03b6df-13'),['706000000001','706000000002','7B03B6DF13']);
 assert.equal(G.serialValido('7B03B6DF-13'),false);assert.equal(G.serialValido('7B03B6DF-13',G.usaLetras({origem:'solaredge'})),true);assert.equal(G.serialValido('123',true),false);});

test('importar planilha de garantias: não grava, devolve o que entra e o motivo do que fica de fora',()=>{
  const d=G.fresh();d.usinas.push(G.usina({idMonitoramento:'IOGO',nome:'Usina Iogo'}));d.chamados.push(G.chamado({serialDefeito:'706000000001, 706000000002',casoFabricante:'LR-222222'}));
  const r=G.importarGarantias(d,[
    ['Planilha de garantias'],
    ['Usina','Cliente','Nº de série','Modelo','Data da visita','Caso','Destino','Serial novo','Data da troca'],
    ['iogo','','703 000 123 456','DS3-D','05/11/2026','RMA-1','','',''],
    ['EMA','Ema Souza','704000999888','QS1A','46000','LR 333333','Sucata','705000111222','2026-12-01'],
    ['','','123','','','','','',''],
    ['IOGO','','703000123456','','','','','',''],
    ['','','','','','','','',''],
    ['IOGO','','706000000002','','','','','',''],
    ['IOGO','','706000000009','','','222222','','',''],
    ['IOGO','','706000000010','','','','','99','2026-12-01'],
  ]);
  assert.deepEqual([r.novos,r.usinasNovas,r.trocas],[3,1,1]);
  assert.deepEqual(r.ignorados.map((x)=>x.linha),[5,6,8,9,10]);
  assert.match(r.ignorados[3].motivo,/já está em outro chamado/);
  const [a,b,c]=r.lista;
  assert.equal(a.usinaId,d.usinas[0].id);assert.equal(a.modelo,'DS3-D');assert.equal(a.potenciaKw,2);assert.equal(a.potenciaAfetadaKw,2);
  assert.equal(a.datas.abertura,'2026-11-05');assert.deepEqual([a.casoFabricante,a.origem],['RMA-1','interno']);
  assert.equal(r.usinas[0].idMonitoramento,'EMA');assert.equal(r.usinas[0].cliente,'Ema Souza');
  assert.deepEqual([b.origem,b.destino,b.datas.conclusao,b.datas.abertura,b.serialNovo],['ecori','SUCATA','2026-12-01','2025-12-09','705000111222']);
  assert.equal(b.modelo,'QS1A','modelo desconhecido fica como texto');
  assert.equal(c.datas.conclusao,null);
  assert.throws(()=>G.importarGarantias(d,[['nada','aqui']]),/coluna do serial/);
});

test('1.10.105 (revisão M3): serial em notação científica do Excel fica de fora com o motivo',()=>{
  const r=G.importarGarantias(G.fresh(),[['Serial'],['7,03E+11'],['7.03e11'],['703000123456']]);
  assert.equal(r.novos,1);assert.deepEqual(r.ignorados.map((x)=>x.linha),[2,3]);assert.match(r.ignorados[0].motivo,/notação científica/);
});

/* ---------- Base da equipe (1.10.122) ---------- */
const linha=(id,extra)=>({id,usina_id:12,origem:'ecori',numero:'LR-111111',painel:'Logística Reversa',status:'Novo',aberto:true,assunto:null,resumo:'texto da Ecori',ecu:null,serial:'706000000001',aberto_em:'2026-08-01T01:00:00Z',encerrado_em:null,atualizado_por:'e-mail',atualizado_em:'2026-12-01T00:00:00Z',...extra});
const bruto=()=>({monit_usinas:[{id:12,fonte:'apsystems',codigo:'C12',nome:'Sítio',cidade:'GOIANIA',potencia_kw:10,ecus:['216200000001']}],rep_usinas:[{id:'m12',monit_usina_id:12,tarifa:1.15},{id:'xh1',monit_usina_id:null,nome:'Hoymiles 1'}],
 monit_chamados:[linha(1),linha(2,{numero:null,aberto:false,encerrado_em:'2026-12-02T12:00:00Z'}),linha(3,{usina_id:null})],rep_chamados:[{chamado_id:3,numero_interno:7,usina_extra_id:'xh1',testes:{t01:true},datas:{abertura:'2026-09-09'},fotos:[],atualizado_em:'2026-12-05T00:00:00Z',atualizado_por:'ana'}],
 monit_aps_diagnostico:[{usina_id:12,inversor:'706000000005',motivo:'Inverter off grid',data_relatorio:'2026-12-29'},{usina_id:12,inversor:'706000000005',motivo:'Low power',data_relatorio:'2026-12-29'},{usina_id:12,inversor:null,motivo:'ECU',data_relatorio:'2026-12-29'},{usina_id:12,inversor:'706000000006',motivo:'x',data_relatorio:'2026-12-10'}]});

test('todas as usinas e chamados do Monitoring aparecem prontos',()=>{
 const d=B.montar(bruto(),'2026-12-30');
 assert.deepEqual(d.usinas.map(u=>[u.id,u.nome,u.tarifa]),[['xh1','Hoymiles 1',null],['m12','Sítio',1.15]]);
 const [a,b,c]=d.chamados;
 assert.deepEqual([a.id,a.usinaId,G.etapa(a),a.datas.abertura,a.datas.caso],['1','m12',2,'2026-07-31','2026-07-31'],'dia de Brasília');
 assert.deepEqual([G.etapaTexto(b),b.encerradoEm],['Encerrado no Monitoring','2026-12-02']);
 assert.deepEqual([c.usinaId,c.datas.abertura,c.testes.t01,c.testes.t02,c.atualizadoPor],['xh1','2026-09-09',true,false,'ana']);
 assert.deepEqual(d.sugestoes,{m12:[{serial:'706000000005',motivos:['Inverter off grid','Low power'],data:'2026-12-29'}]},'só a foto de até 7 dias');
});

/* Banco de mentira: guarda as chamadas e responde como as funções do sql/16. */
async function aberto(responder){const b=bruto(),chamadas=[];globalThis.SolarReplacement=G;
 const db={rpc:async(f,a)=>{chamadas.push([f,JSON.parse(JSON.stringify(a))]);return responder(f,a,b);},from:t=>{let um=null;const p={select:()=>p,is:()=>p,order:()=>p,limit:()=>p,eq:(k,v)=>{um=[k,v];return p;},range:async()=>({data:b[t]||[],error:null}),maybeSingle:async()=>({data:(b[t]||[]).find(x=>x[um[0]]===um[1])||null,error:null})};return p;}};
 const s=B.service(db);const d=await s.load();return {s,d,chamadas,b};}
const ok=(b,a)=>{const c=b.monit_chamados.find(x=>x.id===a.p_id);let r=b.rep_chamados.find(x=>x.chamado_id===a.p_id);if(!r){r={chamado_id:a.p_id,datas:{abertura:'2026-07-31',caso:'2026-07-31'},testes:{},fotos:[],atualizado_em:'2026-12-30T00:00:00Z',atualizado_por:'ana'};b.rep_chamados.push(r);}
 for(const [k,v] of Object.entries(a.p_dados)){if(['numero','serial','status','usina_id'].includes(k))c[k]=v;else if(k.includes('.')){const [x,y]=k.split('.');r[x]={...r[x],[y]:v};}else r[k]=v;}return {data:{chamado:{...c},rep:{...r}},error:null};};

test('grava só os campos mudados, com o valor que a pessoa via; nada manda o resumo do fabricante',async()=>{
 const {s,d,chamadas}=await aberto((f,a,b)=>ok(b,a));const ch=d.chamados[0];
 s.mudar('chamado',ch,'tarifa',1.2);s.mudar('chamado',ch,'tarifa',1.3);s.mudar('chamado',ch,'testes.t02',true);s.mudar('chamado',ch,'observacoes','');s.mudar('chamado',ch,'usinaId','xh1');
 assert.equal(s.pendente,true);await s.gravar();assert.equal(s.pendente,false);
 assert.deepEqual(chamadas,[['rep_salvar_chamado',{p_id:1,p_dados:{tarifa:1.3,'testes.t02':true,usina_extra_id:'xh1'},p_antes:{tarifa:null,'testes.t02':false,usina_extra_id:null}}]]);
 assert.equal(ch.resumo,'texto da Ecori');
});

test('o que muda durante a gravação não se perde e vai com o valor certo de antes',async()=>{
 let soltar;const espera=new Promise(r=>soltar=r);let n=0;
 const {s,d,chamadas}=await aberto(async(f,a,b)=>{if(!n++)await espera;return ok(b,{...a,p_dados:'fator' in a.p_dados?{...a.p_dados,fator:Math.round(a.p_dados.fator*1000)/1000}:a.p_dados});});const ch=d.chamados[0];
 s.mudar('chamado',ch,'fator',4.83333);const g=s.gravar();s.mudar('chamado',ch,'fator',5);s.mudar('chamado',ch,'marca','X');soltar();await g;
 assert.deepEqual(chamadas[1][1].p_antes,{fator:4.833,marca:null});assert.deepEqual([ch.fator,ch.marca,s.pendente],[5,'X',false]);
});

test('conflito e número repetido: só o campo recusado volta; os outros são salvos e a tela explica',async()=>{
 const {s,d}=await aberto((f,a,b)=>{if('numero' in a.p_dados)return {data:null,error:{code:'23505',message:'este número já está em outro chamado aberto, na usina Sítio',details:'3'}};
  if('fator' in a.p_dados){b.rep_chamados.push({chamado_id:1,fator:4.5,datas:{abertura:'2026-07-31'},testes:{},fotos:[],atualizado_em:'2026-12-30T00:00:00Z',atualizado_por:'bia'});return {data:null,error:{code:'PT409',message:'alterado por outra pessoa',details:'fator',hint:'bia'}};}return ok(b,a);});
 const [a,b]=d.chamados;s.mudar('chamado',a,'fator',5);s.mudar('chamado',a,'tarifa',1.1);s.mudar('chamado',b,'casoFabricante','LR-1');s.mudar('chamado',b,'serialDefeito','706000000077');await s.gravar();
 assert.deepEqual([a.fator,a.tarifa],[4.5,1.1]);const p=s.problemas.get('1');assert.deepEqual([p.campo,p.meu,p.deles,p.quem],['fator',5,4.5,'bia']);
 assert.deepEqual([b.casoFabricante,b.serialDefeito,s.problemas.get('2').outro],['','706000000077','3']);
});

test('sem internet: nada se perde e tenta de novo depois',async()=>{
 let fora=true;const {s,d,chamadas}=await aberto((f,a,b)=>{if(fora)throw new TypeError('Failed to fetch');return ok(b,a);});const ch=d.chamados[0];
 s.mudar('chamado',ch,'tarifa',1.4);await assert.rejects(s.gravar(),/sem conexão/);assert.deepEqual([s.pendente,ch.tarifa],[true,1.4]);
 await assert.rejects(s.concluirTroca('1',['706000000009']));assert.ok(chamadas.every(c=>c[0]==='rep_salvar_chamado'),'a ação só sai depois do que está pendente');
 fora=false;await s.gravar();assert.deepEqual([s.pendente,chamadas.at(-1)[1].p_antes.tarifa],[false,null]);
});

test('tela: links do Monitoring, volta depois do login, pasta da equipe e texto de fora sempre escapado',()=>{
 assert.match(app,/\^#\(chamado\|nova-usina\)-\(\\d\+\)\$/);
 assert.match(app,/encodeURIComponent\('\/solar-replacement\/'\+location\.hash\)/);
 assert.match(app,/path='equipe\/'\+ch\.id/);assert.doesNotMatch(app,/configuracoes_documento/);
 const mau='"><img src=x onerror=alert(1)>',parte=(de,ate)=>{const i=app.indexOf(de),f=app.indexOf(ate,i);assert.ok(i>=0&&f>i,de);return app.slice(i,f);};
 const f=new Function('G','data','chamadoById','ORIGENS',['const '+parte('esc=x=>','\n'),parte('const dataBr','\n'),parte('const field=','\n'),'const ras={},emails=new Map([["1",[{assunto:data.mau,remetente:data.mau,resumo:data.mau,recebido_em:"2026-12-01T00:00:00Z"}]]]);',parte('const campoRas','\n'),parte('const pillEtapa','\n'),'const nomeUs=G.nomeUsina,'+parte('serialCurto=','\n'),parte('const motivosAps','function renderNovo'),parte('function visitasHtml','async function carregarEmails'),parte('const STATUS=','\n'),parte('function campoStatus','function renderChamado')].join('\n')+'\nreturn [sugestoesHtml("m1",""),avisoSerial(data.mau),visitasHtml([{id:1,data:"2026-12-01",tecnico:data.mau,resumo:data.mau,chamadoId:"1"}],"u"+data.mau,"T","B"),emailsHtml({id:"1"}),campoStatus({status:data.mau}),linhaChamado(data.ch)];');
 const ch=G.chamado({id:mau,casoFabricante:mau,status:mau,serialDefeito:mau});
 for(const html of f(G,{mau,ch,sugestoes:{m1:[{serial:mau,motivos:[mau],data:'2026-12-29'}]}},()=>ch,{ecori:'Ecori'})){assert.ok(html.length>20);assert.ok(!html.includes('<img'),html);}
});

/* ---------- 1.10.123: o que os fabricantes dizem, dentro do chamado ---------- */
test('defeito de cada serial em português e alertas da SolarEdge da usina, sempre escapados',()=>{
 const S=require('../solar-monitoring/alertas.js'),M=require('../solar-monitoring/dados.js'),mau='<img src=x>';
 const parte=(de,ate)=>{const i=app.indexOf(de),f=app.indexOf(ate,i);assert.ok(i>=0&&f>i,de);return app.slice(i,f);};
 const data={sugestoes:{m1:[{serial:'706000000005',motivos:['channel 1 Low power alarms','channel 2 Low power alarms',mau],data:'2026-12-29'}]},
  alertas:{m1:[{usina_id:1,tipo:'PANEL_COMMUNICATION_FAULT',impacto:3,componente:'Optimizer 2.0.10',serial:mau,erros:[],aberto_em:'2026-12-01T12:00:00Z',ultima_em:'2026-12-29T12:00:00Z'}]}};
 const f=mundo=>new Function('G','data','globalThis','SolarAlertas','SolarMonitoring','const '+parte('esc=x=>','\n')+parte('const dataBr','\n')+'\n'+parte('const motivosAps','const campoSerial')+'return [defeitosHtml("m1","706000000005"),sugestoesHtml("m1",""),alertasHtml("m1"),defeitosHtml("m1","1"),alertasHtml("m9")];')(G,data,mundo,S,M);
 const [defeito,sugestao,alerta,...nada]=f({SolarAlertas:S,SolarMonitoring:M});
 assert.match(defeito,/e-mail de 29\/12\/2026/);for(const h of [defeito,sugestao])assert.match(h,/Baixa potência nos canais 1 e 2; &lt;img/);
 assert.match(alerta,/Otimizador sem comunicação<\/b>, desde 01\/12\/2026/);assert.match(alerta,/Otimizador 2\.0\.10 · Série &lt;img src=x&gt; · Gravidade baixa · Última ocorrência em 29\/12\/2026/);
 assert.deepEqual(nada,['','']);assert.match(f({})[0],/channel 1 Low power alarms/,'sem o dicionário, o texto original');assert.match(f({})[2],/PANEL_COMMUNICATION_FAULT/);
});
test('atualização automática: nunca troca os dados se alguém mudou algo enquanto carregava',async()=>{
 const {s,d,b}=await aberto((f,a,x)=>ok(x,a));b.monit_chamados[0].status='Equipamento enviado';
 let carga=s.atualizar();s.mudar('chamado',d.chamados[0],'tarifa',1.2);assert.equal(await carga,null);assert.equal(s.data,d);
 carga=s.atualizar();await s.gravar();assert.equal(await carga,null,'gravou no meio: a resposta pode ser velha');
 assert.equal(await s.atualizar(()=>false),null);assert.equal(s.data,d);
 const novo=await s.atualizar();assert.equal(s.data,novo);assert.deepEqual([novo.chamados[0].status,novo.chamados[0].tarifa],['Equipamento enviado',1.2]);
});
test('atualização automática: a tela espera rascunho, fotos, conflito e janela aberta',()=>{
 const i=app.indexOf('function ocupado()'),codigo=app.slice(i,app.indexOf('\n',i));
 const ocupado=x=>{const e={store:{pendente:false,problemas:new Map()},enviandoFotos:false,novo:null,importacao:null,ras:{},digitando:()=>false,usoEm:0,document:{hidden:false,querySelector:()=>null},...x};return new Function(...Object.keys(e),codigo+'return ocupado();')(...Object.values(e));};
 assert.equal(ocupado({}),false);
 for(const x of [{store:{pendente:true,problemas:new Map()}},{store:{pendente:false,problemas:new Map([['1',{}]])}},{enviandoFotos:true},{novo:{}},{importacao:{}},{ras:{a:'x'}},{digitando:()=>true},{usoEm:Date.now()},{document:{hidden:true,querySelector:()=>null}},{document:{hidden:false,querySelector:()=>({})}}])assert.equal(ocupado(x),true);
});

test('1.10.124: cadastro de backup guarda o que foi digitado, e o modelo sozinho não segura a atualização',()=>{
 const i=app.indexOf('function ocupado()'),codigo=app.slice(i,app.indexOf('\n',i));
 const ocupado=ras=>new Function('store','enviandoFotos','novo','importacao','ras','digitando','usoEm','document',codigo+'return ocupado();')({pendente:false,problemas:new Map()},false,null,null,ras,()=>false,0,{hidden:false,querySelector:()=>null});
 assert.deepEqual([ocupado({'eq-serial':'7060'}),ocupado({'eq-modelo':'ds3'}),ocupado({})],[true,false,false]);
 assert.match(app,/data-ras="eq-serial"',ras\['eq-serial'\]/);assert.match(app,/us\?\.fonte==='solaredge'\?alertasHtml/);
});
