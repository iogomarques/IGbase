/* Solar Replacement: motor puro, sem tela. Usinas, catálogo de modelos, equipamentos (estoque de backup),
   chamados de garantia com as cinco etapas e o ressarcimento da energia perdida.
   Base da ideia do sócio (20/11/2026), adaptada ao IG Base: dados na conta do usuário, área "solarReplacement". */
(function(root){'use strict';
const VERSION=1;
const uid=()=>globalThis.crypto?.randomUUID?.()||'g-'+Date.now()+'-'+Math.random().toString(36).slice(2);
const clone=x=>JSON.parse(JSON.stringify(x));
const num=v=>{if(v===null||v===undefined||v==='')return null;if(typeof v==='number')return Number.isFinite(v)?v:null;const s=String(v).trim().replace(/\s/g,'');if(!s)return null;const n=Number(/,/.test(s)?s.replace(/\./g,'').replace(',','.'):s);return Number.isFinite(n)?n:null;};
const round2=v=>Math.round((v+Number.EPSILON)*100)/100;
const hojeIso=()=>new Date().toISOString().slice(0,10);
/* Diferença em dias corridos entre duas datas AAAA-MM-DD (fuso não interfere: compara meio-dia UTC). */
function dias(a,b){if(!a||!b)return null;const x=Date.parse(a+'T12:00:00Z'),y=Date.parse(b+'T12:00:00Z');if(!Number.isFinite(x)||!Number.isFinite(y))return null;return Math.round((y-x)/86400000);}
const fmt=(v,d=0)=>v===null||v===undefined||!Number.isFinite(v)?'—':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const soSerial=s=>String(s||'').replace(/\D/g,'');

const TIPOS={MICROINVERSOR:'Microinversor',PLACA:'Placa',OTIMIZADOR:'Otimizador'};
const STATUS={ATIVO:'Ativo na usina',EM_GARANTIA:'Em garantia',AGUARDANDO_RMA:'Aguardando envio (RMA)',BACKUP_DISPONIVEL:'Backup disponível',BACKUP_EM_USO:'Backup em uso',SUCATA:'Sucata / retirado'};
const ETAPAS=[[1,'Visita e testes'],[2,'Aguardando o fabricante'],[3,'Backup instalado'],[4,'Peça no depósito'],[5,'Troca concluída']];
/* Legenda fixa do checklist de campo (texto da ideia original). */
const TESTES=[['t01','Verificação de tensão CC/CA e conectores MC4'],['t02','Teste de isolamento, continuidade e aterramento'],['t03','Inversão de porta/canal ou módulo para isolar a falha'],['t04','Reinício da comunicação (ECU/DTU) e leitura dos LEDs de erro']];
/* Catálogo inicial: os dois modelos citados na ideia. Potência e entradas editáveis; o usuário cadastra os demais. */
const MODELOS_INICIAIS=[{marca:'APsystems',modelo:'DS3-D',tipo:'MICROINVERSOR',potenciaKw:2.0,entradas:2},{marca:'APsystems',modelo:'QS1-A',tipo:'MICROINVERSOR',potenciaKw:1.5,entradas:4}];

function fresh(){return {version:VERSION,config:{carenciaDias:30,contarAte:'backup',fatorPadrao:4.8},usinas:[],modelos:MODELOS_INICIAIS.map(m=>Object.assign({id:uid()},m)),equipamentos:[],chamados:[],proximoNumero:1};}
function usina(o={}){return Object.assign({id:uid(),idMonitoramento:'',nome:'',cliente:'',marca:'',kwp:null,fator:null,tarifa:null,observacoes:''},o);}
function modelo(o={}){return Object.assign({id:uid(),marca:'',modelo:'',tipo:'MICROINVERSOR',potenciaKw:null,entradas:1},o);}
function equipamento(o={}){return Object.assign({id:uid(),serial:'',tipo:'MICROINVERSOR',marca:'',modelo:'',potenciaKw:null,backup:false,status:'ATIVO',usinaId:null,chamadoId:null},o);}
function chamado(d,o={}){const n=d.proximoNumero||1;d.proximoNumero=n+1;return Object.assign({id:uid(),numero:n,usinaId:null,serialDefeito:'',modeloId:null,marca:'',modelo:'',tipo:'MICROINVERSOR',potenciaKw:null,potenciaAfetadaKw:null,
 testes:{t01:false,t02:false,t03:false,t04:false},perdaGeracao:false,fabricante:'',casoFabricante:'',fotos:[],observacoes:'',
 serialBackup:'',backupId:null,serialNovo:'',destino:'GARANTIA',fator:null,tarifa:null,carenciaDias:null,
 datas:{abertura:hojeIso(),caso:null,backup:null,deposito:null,conclusao:null}},o);}

function validate(d){if(!d||typeof d!=='object')throw Error('Dados do Solar Replacement inválidos.');for(const k of ['usinas','modelos','equipamentos','chamados'])if(!Array.isArray(d[k]))throw Error('Dados do Solar Replacement incompletos ('+k+').');d.config=Object.assign({carenciaDias:30,contarAte:'backup',fatorPadrao:4.8},d.config||{});for(const c of d.chamados)if(!Array.isArray(c.fotos))c.fotos=[];if(!(d.proximoNumero>0))d.proximoNumero=d.chamados.reduce((m,c)=>Math.max(m,c.numero||0),0)+1;return d;}

/* Etapa atual, pelo que já aconteceu (o backup é opcional: sem perda de geração, pula a etapa 3). */
function etapa(ch){const t=ch.datas||{};if(t.conclusao)return 5;if(t.deposito)return 4;if(t.backup)return 3;if(String(ch.casoFabricante||'').trim()||t.caso)return 2;return 1;}
const etapaNome=n=>(ETAPAS.find(e=>e[0]===n)||[])[1]||'';
const testesFeitos=ch=>TESTES.filter(([k])=>ch.testes&&ch.testes[k]).length;

/* Ressarcimento da energia perdida (fórmula da ideia, centavo por centavo):
   perda por dia = potência afetada (kW) × fator de geração (kWh/kWp/dia)
   dias parados  = do dia da abertura até o fim da perda (instalação do backup ou troca final, conforme a configuração; aberto = hoje)
   dias indenizáveis = dias parados − carência (nunca negativo)
   valor = dias indenizáveis × perda por dia × tarifa, arredondado em centavos. */
function ressarcimento(ch,d,us){const cfg=(d&&d.config)||{},hoje=hojeIso();
 const potencia=num(ch.potenciaAfetadaKw),fator=num(ch.fator)??num(us&&us.fator)??num(cfg.fatorPadrao),tarifa=num(ch.tarifa)??num(us&&us.tarifa),carencia=num(ch.carenciaDias)??num(cfg.carenciaDias)??30;
 const t=ch.datas||{},fimPorBackup=cfg.contarAte==='backup'&&t.backup,fim=fimPorBackup?t.backup:(t.conclusao||null),emAberto=!fim;
 const parados=dias(t.abertura,fim||hoje);const faltam=[];if(potencia===null)faltam.push('potência afetada');if(fator===null)faltam.push('fator de geração');if(tarifa===null)faltam.push('tarifa');if(!t.abertura)faltam.push('data de abertura');
 const perdaDia=potencia!==null&&fator!==null?potencia*fator:null,diasInd=parados===null?null:Math.max(0,parados-carencia);
 const valor=perdaDia!==null&&tarifa!==null&&diasInd!==null?round2(diasInd*perdaDia*tarifa):null;
 return {potencia,fator,tarifa,carencia,parados,diasIndenizaveis:diasInd,perdaDia,valor,fim:fim||null,emAberto,ateBackup:!!fimPorBackup,faltam};}

/* Potência afetada: total do equipamento, uma entrada (potência ÷ entradas) ou personalizada. */
function potenciaPorEntrada(m){const p=num(m&&m.potenciaKw),e=num(m&&m.entradas);return p!==null&&e>0?Math.round(p/e*1000)/1000:null;}

/* Instalar backup: o equipamento reserva passa a "em uso" na usina do chamado. */
function instalarBackup(d,chId,eqId,data){const ch=d.chamados.find(c=>c.id===chId),eq=d.equipamentos.find(e=>e.id===eqId);if(!ch||!eq)throw Error('Chamado ou backup não encontrado.');
 if(eq.status!=='BACKUP_DISPONIVEL')throw Error('Este equipamento não está disponível como backup.');if(ch.backupId)throw Error('Este chamado já tem um backup instalado.');
 eq.status='BACKUP_EM_USO';eq.usinaId=ch.usinaId;eq.chamadoId=ch.id;ch.backupId=eq.id;ch.serialBackup=eq.serial;ch.datas.backup=data||hojeIso();return ch;}
/* Desfazer o backup (instalado por engano): volta ao estoque. */
function retirarBackup(d,chId){const ch=d.chamados.find(c=>c.id===chId);if(!ch||!ch.backupId)return;const eq=d.equipamentos.find(e=>e.id===ch.backupId);if(eq){eq.status='BACKUP_DISPONIVEL';eq.usinaId=null;eq.chamadoId=null;}ch.backupId=null;ch.serialBackup='';ch.datas.backup=null;}
/* Troca final: o serial novo da garantia fica ativo na usina e o backup volta sozinho ao estoque. */
function concluirTroca(d,chId,serialNovo,data){const ch=d.chamados.find(c=>c.id===chId);if(!ch)throw Error('Chamado não encontrado.');const s=soSerial(serialNovo);
 if(s.length<12||s.length>15)throw Error('O serial novo precisa ter de 12 a 15 dígitos.');
 if(ch.backupId){const eq=d.equipamentos.find(e=>e.id===ch.backupId);if(eq){eq.status='BACKUP_DISPONIVEL';eq.usinaId=null;eq.chamadoId=null;}}
 let novo=d.equipamentos.find(e=>soSerial(e.serial)===s);if(!novo){novo=equipamento({serial:s,tipo:ch.tipo,marca:ch.marca,modelo:ch.modelo,potenciaKw:num(ch.potenciaKw)});d.equipamentos.push(novo);}
 novo.status='ATIVO';novo.backup=false;novo.usinaId=ch.usinaId;novo.chamadoId=null;
 const velho=d.equipamentos.find(e=>soSerial(e.serial)===soSerial(ch.serialDefeito));if(velho){velho.status=ch.destino==='SUCATA'?'SUCATA':'EM_GARANTIA';velho.usinaId=null;}
 ch.serialNovo=s;ch.datas.conclusao=data||hojeIso();return ch;}
/* Serial com 12 a 15 dígitos (leitores de código de barras e prints do monitoramento). */
const serialValido=s=>{const n=soSerial(s).length;return n>=12&&n<=15;};
/* Situação de um serial lido (base para a conferência de prints): ativo, em garantia, substituído ou backup de outra usina. */
function situacaoSerial(d,serial,usinaId){const s=soSerial(serial);if(!s)return {cor:'cinza',texto:'Serial vazio'};
 const ch=d.chamados.find(c=>soSerial(c.serialDefeito)===s);if(ch&&!ch.datas.conclusao)return {cor:'amarelo',texto:'Em garantia (chamado nº '+ch.numero+')',chamadoId:ch.id};
 if(ch&&ch.datas.conclusao)return {cor:'cinza',texto:'Substituído na troca do chamado nº '+ch.numero,chamadoId:ch.id};
 const eq=d.equipamentos.find(e=>soSerial(e.serial)===s);if(eq&&eq.backup&&eq.usinaId&&usinaId&&eq.usinaId!==usinaId)return {cor:'roxo',texto:'Backup de outra usina'};
 if(eq&&eq.status==='BACKUP_EM_USO')return {cor:'roxo',texto:'Backup em uso'};
 return {cor:'verde',texto:eq?'Ativo (cadastrado)':'Ativo (não cadastrado)'};}

/* 1.10.105: importar uma planilha de garantias (XLSX ou CSV já lidos em linhas). A primeira linha com uma coluna de serial é o
   cabeçalho. Cada linha vira um chamado; serial inválido ou já existente fica de fora, com o motivo. Usinas são achadas pelo ID do
   monitoramento ou pelo nome (sem achar, são criadas). Com serial novo e data da troca, a troca é concluída como na tela. */
const COLUNAS={usina:['usina','id usina','id monitoramento','id do monitoramento','monitoramento','planta'],cliente:['cliente','titular','proprietario'],
 serial:['serial','serial com defeito','serial defeito','serial do defeito','sn','numero de serie','n de serie','serial antigo'],modelo:['modelo','equipamento','microinversor'],
 abertura:['abertura','data abertura','data de abertura','data da visita','data visita','visita','data'],caso:['caso','n caso','numero do caso','caso fabricante','rma','protocolo'],
 dataCaso:['data caso','data do caso','abertura do caso','data rma'],deposito:['deposito','data deposito','data do deposito','retirada','data retirada'],destino:['destino'],
 serialNovo:['serial novo','novo serial','serial substituto','serial da troca'],troca:['troca','data troca','data da troca','conclusao','data conclusao'],observacoes:['observacoes','observacao','obs','anotacoes']};
const semAcento=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[º°ª.#:]/g,' ').replace(/\s+/g,' ').trim();
function dataPlanilha(v){if(v===null||v===undefined||v==='')return null;const s=String(v).trim();let m;
 if(/^\d{4,6}(\.\d+)?$/.test(s)){const n=Number(s);if(n>20000&&n<80000){const d=new Date(Date.UTC(1899,11,30)+Math.floor(n)*86400000);return d.toISOString().slice(0,10);}}
 if((m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s)))return m[1]+'-'+m[2]+'-'+m[3];
 if((m=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/.exec(s))){const a=m[3].length===2?'20'+m[3]:m[3],mes=+m[2],dia=+m[1];if(mes>=1&&mes<=12&&dia>=1&&dia<=31)return a+'-'+String(mes).padStart(2,'0')+'-'+String(dia).padStart(2,'0');}
 return null;}
function importarGarantias(d,linhas){const res={novos:0,usinasNovas:0,trocas:0,ignorados:[]};if(!Array.isArray(linhas))return res;
 let ih=-1,mapa=null;for(let i=0;i<Math.min(linhas.length,20)&&ih<0;i++){const h=(linhas[i]||[]).map(semAcento),m={};
  for(const [k,nomes] of Object.entries(COLUNAS)){const j=h.findIndex(c=>nomes.includes(c));if(j>=0)m[k]=j;}
  if(m.serial!==undefined){ih=i;mapa=m;}}
 if(ih<0)throw Error('Não achei a coluna do serial. A primeira linha precisa ter os títulos, por exemplo: Usina, Serial, Modelo, Abertura.');
 const existe=new Set(d.chamados.map(c=>soSerial(c.serialDefeito)).filter(Boolean));
 for(let i=ih+1;i<linhas.length;i++){const l=linhas[i]||[],pega=k=>mapa[k]===undefined?'':String(l[mapa[k]]??'').trim();
  if(!l.some(v=>String(v??'').trim()))continue;const n=i+1,bruto=pega('serial'),s=soSerial(bruto);
  if(/^\d+([.,]\d+)?e[+]?\d+$/i.test(bruto.replace(/\s/g,''))){res.ignorados.push({linha:n,motivo:'serial em notação científica ('+bruto+'): formate a coluna como texto na planilha e exporte de novo'});continue;} /* revisão M3 */
  if(s.length<12||s.length>15){res.ignorados.push({linha:n,motivo:'serial com '+s.length+' dígitos (o esperado é de 12 a 15)'});continue;}
  if(existe.has(s)){res.ignorados.push({linha:n,motivo:'já existe um chamado com o serial '+s});continue;}
  const nomeUs=pega('usina');let us=null;
  if(nomeUs){const k=semAcento(nomeUs);us=d.usinas.find(u=>semAcento(u.idMonitoramento)===k||semAcento(u.nome)===k)||null;
   if(!us){us=usina({idMonitoramento:nomeUs,nome:nomeUs,cliente:pega('cliente')});d.usinas.push(us);res.usinasNovas++;}}
  const nm=semAcento(pega('modelo')),mod=nm?d.modelos.find(m=>semAcento(m.modelo)===nm||nm.includes(semAcento(m.modelo))&&semAcento(m.modelo).length>=3):null;
  const dest=semAcento(pega('destino')).includes('sucata')?'SUCATA':'GARANTIA',ab=dataPlanilha(pega('abertura'));
  const ch=chamado(d,{usinaId:us?us.id:null,serialDefeito:s,modeloId:mod?mod.id:null,marca:mod?mod.marca:'',modelo:mod?mod.modelo:pega('modelo'),tipo:mod?mod.tipo:'MICROINVERSOR',potenciaKw:mod?num(mod.potenciaKw):null,potenciaAfetadaKw:mod?num(mod.potenciaKw):null,
   casoFabricante:pega('caso'),destino:dest,observacoes:pega('observacoes')});
  ch.datas.abertura=ab||ch.datas.abertura;ch.datas.caso=dataPlanilha(pega('dataCaso'));ch.datas.deposito=dataPlanilha(pega('deposito'));
  d.chamados.push(ch);existe.add(s);res.novos++;
  const sn=pega('serialNovo'),dt=dataPlanilha(pega('troca'));
  if(sn&&dt){try{concluirTroca(d,ch.id,sn,dt);res.trocas++;}catch(e){ch.serialNovo=soSerial(sn);res.ignorados.push({linha:n,motivo:'chamado criado, mas a troca não foi concluída: '+e.message});}}}
 return res;}
const api={VERSION,TIPOS,STATUS,ETAPAS,TESTES,uid,clone,num,round2,dias,fmt,soSerial,hojeIso,fresh,usina,modelo,equipamento,chamado,validate,etapa,etapaNome,testesFeitos,ressarcimento,potenciaPorEntrada,instalarBackup,retirarBackup,concluirTroca,serialValido,situacaoSerial,importarGarantias,dataPlanilha};
root.SolarReplacement=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
