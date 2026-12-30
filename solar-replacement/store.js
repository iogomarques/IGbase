/* Solar Replacement: a mesma base para toda a equipe (1.10.122; tabelas monit_* e rep_*, MONITORAMENTO/sql/16).
   Lê direto das tabelas e grava só pelas funções do banco, campo por campo: duas pessoas podem mexer no mesmo chamado,
   e se as duas mudarem o mesmo campo ninguém é apagado em silêncio (o banco recusa e a tela mostra os dois valores).
   Os dados antigos da conta (configuracoes_documento, área "solarReplacement") não são lidos nem alterados. */
(function(root){'use strict';
const dia=t=>t?new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(t)):null;
const num=v=>v===null||v===undefined||v===''?null:Number(v);
const FONTES={apsystems:'APsystems',solaredge:'SolarEdge'};
/* campo da tela → coluna do banco */
const COLUNAS={chamado:{origem:'origem',casoFabricante:'numero',serialDefeito:'serial',status:'status',modeloId:'modelo_id',marca:'marca',modelo:'modelo',tipo:'tipo',potenciaKw:'potencia_kw',potenciaAfetadaKw:'potencia_afetada_kw',
  'testes.t01':'testes.t01','testes.t02':'testes.t02','testes.t03':'testes.t03','testes.t04':'testes.t04',perdaGeracao:'perda_geracao',destino:'destino',fator:'fator',tarifa:'tarifa',carenciaDias:'carencia_dias',
  'datas.abertura':'datas.abertura','datas.caso':'datas.caso','datas.deposito':'datas.deposito',observacoes:'observacoes'},
 usina:{idMonitoramento:'id_monitoramento',nome:'nome',cliente:'cliente',marca:'marca',kwp:'kwp',fator:'fator',tarifa:'tarifa',observacoes:'observacoes'},
 modelo:{marca:'marca',modelo:'modelo',tipo:'tipo',potenciaKw:'potencia_kw',entradas:'entradas'},
 config:{carenciaDias:'carencia_dias',contarAte:'contar_ate',fatorPadrao:'fator_padrao'}};
const FUNCAO={chamado:'rep_salvar_chamado',usina:'rep_salvar_usina',modelo:'rep_salvar_modelo',config:'rep_salvar_config'};
const pega=(o,c)=>c.split('.').reduce((x,k)=>x?.[k],o);
function poe(o,c,v){const [a,b]=c.split('.');if(b)o[a]={...o[a],[b]:v};else o[a]=v;}
const paraBanco=v=>v===''||v===undefined?null:v;

function chamado(c,r){const abertura=dia(c.aberto_em);return {id:String(c.id),numero:r?.numero_interno??null,usinaId:c.usina_id?'m'+c.usina_id:r?.usina_extra_id||null,
 origem:c.origem,casoFabricante:c.numero||'',painel:c.painel||'',status:c.status||'',aberto:c.aberto!==false,encerradoEm:dia(c.encerrado_em),assunto:c.assunto||'',resumo:c.resumo||'',ultimoEmailEm:dia(c.ultimo_email_em),serialDefeito:c.serial||'',ecu:c.ecu||'',
 atualizadoEm:r&&Date.parse(r.atualizado_em)>Date.parse(c.atualizado_em)?r.atualizado_em:c.atualizado_em,atualizadoPor:(r&&Date.parse(r.atualizado_em)>Date.parse(c.atualizado_em)?r.atualizado_por:c.atualizado_por)||'',
 modeloId:r?.modelo_id||null,marca:r?.marca||'',modelo:r?.modelo||'',tipo:r?.tipo||'MICROINVERSOR',potenciaKw:num(r?.potencia_kw),potenciaAfetadaKw:num(r?.potencia_afetada_kw),
 testes:{t01:false,t02:false,t03:false,t04:false,...r?.testes},perdaGeracao:!!r?.perda_geracao,fotos:r?.fotos||[],backupId:r?.backup_id||null,serialBackup:r?.serial_backup||'',serialNovo:r?.serial_novo||'',destino:r?.destino||'GARANTIA',
 fator:num(r?.fator),tarifa:num(r?.tarifa),carenciaDias:num(r?.carencia_dias),observacoes:r?.observacoes||'',
 /* sem nada gravado pelo Replacement: os mesmos valores iniciais que o banco usa (rep_chamado_travado) */
 datas:{abertura:null,caso:null,backup:null,deposito:null,conclusao:null,...(r?r.datas:{abertura,caso:c.numero?abertura:null})}};}
const deMonit=(u,r)=>({id:'m'+u.id,monitId:u.id,fonte:u.fonte,idMonitoramento:u.codigo||'',nome:u.nome||u.codigo||'',cidade:u.cidade||'',kwp:num(u.potencia_kw),ecus:u.ecus||[],cliente:r?.cliente||'',marca:r?.marca||FONTES[u.fonte]||'',fator:num(r?.fator),tarifa:num(r?.tarifa),observacoes:r?.observacoes||''});
const extra=r=>({id:r.id,monitId:null,fonte:'',idMonitoramento:r.id_monitoramento||'',nome:r.nome||'',cidade:'',kwp:num(r.kwp),ecus:[],cliente:r.cliente||'',marca:r.marca||'',fator:num(r.fator),tarifa:num(r.tarifa),observacoes:r.observacoes||''});
const modelo=m=>({id:m.id,marca:m.marca,modelo:m.modelo,tipo:m.tipo,potenciaKw:num(m.potencia_kw),entradas:m.entradas});
const equipamento=e=>({id:e.id,serial:e.serial,tipo:e.tipo,marca:e.marca||'',modelo:e.modelo||'',potenciaKw:num(e.potencia_kw),backup:e.backup,status:e.status,usinaId:e.usina_id,chamadoId:e.chamado_id?String(e.chamado_id):null});
const visita=v=>({id:v.id,usinaId:v.usina_id?'m'+v.usina_id:v.usina_extra_id||null,chamadoId:v.chamado_id?String(v.chamado_id):null,data:v.data,tecnico:v.tecnico||'',resumo:v.resumo,criadoPor:v.criado_por||''});
const config=c=>({carenciaDias:c?.carencia_dias??30,contarAte:c?.contar_ate||'backup',fatorPadrao:num(c?.fator_padrao)??4.8});
/* Microinversores que o e-mail diário da APsystems aponta (foto de até 7 dias), por usina, com o texto dela. */
function sugestoes(linhas,hoje){const limite=dia(Date.parse(hoje+'T12:00:00Z')-7*86400000),por={};for(const l of linhas||[]){if(!l.inversor||l.data_relatorio<limite)continue;const u=por['m'+l.usina_id]??=[],s=u.find(x=>x.serial===l.inversor);if(!s)u.push({serial:l.inversor,motivos:[l.motivo],data:l.data_relatorio});else if(!s.motivos.includes(l.motivo))s.motivos.push(l.motivo);}return por;}
/* Alertas abertos da SolarEdge, por usina, como vêm do banco (1.10.123). A tradução é a do Solar Monitoring. */
function porUsina(linhas){const por={};for(const a of linhas||[])(por['m'+a.usina_id]??=[]).push(a);return por;}
function montar(b,hoje=dia(Date.now())){const rep=new Map((b.rep_usinas||[]).map(r=>[r.id,r])),rc=new Map((b.rep_chamados||[]).map(r=>[r.chamado_id,r]));
 return {config:config((b.rep_config||[])[0]),usinas:[...(b.monit_usinas||[]).map(u=>deMonit(u,rep.get('m'+u.id))),...(b.rep_usinas||[]).filter(r=>!r.monit_usina_id).map(extra)].sort((x,y)=>x.nome.localeCompare(y.nome,'pt-BR')),
  modelos:(b.rep_modelos||[]).map(modelo),equipamentos:(b.rep_equipamentos||[]).map(equipamento),chamados:(b.monit_chamados||[]).map(c=>chamado(c,rc.get(c.id))),visitas:(b.rep_visitas||[]).map(visita),sugestoes:sugestoes(b.monit_aps_diagnostico,hoje),alertas:porUsina(b.monit_alertas)};}

function service(db){let data=null,voo=null,revisao=0;const fila=new Map(),problemas=new Map();
 const erroDe=e=>Object.assign(Error(e.code==='42501'?'sua conta não tem permissão para gravar.':/fetch|network|load failed/i.test(e.message||'')||!e.message?'sem conexão com a internet':e.message),{code:e.code||'',details:e.details,hint:e.hint});
 async function rpc(f,args){let r;revisao++;try{r=await db.rpc(f,args);}catch(e){throw erroDe(e);}finally{revisao++;}if(r.error)throw erroDe(r.error);return r.data;}
 async function todas(tabela,colunas,ordem,filtro=q=>q){const out=[];for(let n=0;;n++){const r=await filtro(db.from(tabela).select(colunas)).order(ordem).range(n*1000,n*1000+999);if(r.error)throw erroDe(r.error);out.push(...r.data);if(r.data.length<1000)return out;}} /* o Supabase entrega no máximo 1.000 linhas por vez */
 async function ler(){const t=[['monit_usinas','id,fonte,codigo,nome,cidade,potencia_kw,ecus','id'],['monit_chamados','*','id'],['monit_aps_diagnostico','id,usina_id,inversor,motivo,data_relatorio','id'],['monit_alertas','id,usina_id,tipo,impacto,componente,serial,erros,aberto_em,ultima_em','id',q=>q.is('fechado_em',null)],['rep_chamados','*','chamado_id'],['rep_visitas','*','id'],['rep_usinas','*','id'],['rep_equipamentos','*','id'],['rep_modelos','*','id'],['rep_config','*','id']];
  const r=await Promise.all(t.map(x=>todas(...x)));return montar(Object.fromEntries(t.map(([n],i)=>[n,r[i]])));}
 async function load(){data=await ler();problemas.clear();return data;}
 /* Atualização automática: só troca os dados se ninguém mudou nada enquanto carregava e a tela deixar (pode). */
 async function atualizar(pode=()=>true){const antes=revisao,novos=await ler();if(antes!==revisao||fila.size||voo||problemas.size||!pode())return null;data=novos;return data;}

 const lista={chamado:()=>data.chamados,usina:()=>data.usinas,modelo:()=>data.modelos},acha=(tipo,id)=>tipo==='config'?data.config:lista[tipo]().find(x=>x.id===id);
 function mudar(tipo,obj,campo,valor){const id=tipo==='config'?'1':obj.id,chave=tipo+'|'+id,antes=pega(obj,campo);if(paraBanco(antes)===paraBanco(valor))return;revisao++;
  const it=fila.get(chave)||{tipo,id,campos:{}};fila.set(chave,it);
  it.campos[campo]={valor,antes:it.campos[campo]?it.campos[campo].antes:antes};poe(obj,campo,valor);if(tipo==='chamado')problemas.delete(id);}
 /* A usina são duas colunas (do monitoramento ou cadastrada à mão); o banco esvazia a outra sozinho. */
 function colunas(it){const dados={},antes={};for(const [campo,{valor,antes:a}] of Object.entries(it.campos)){
   if(it.tipo==='chamado'&&campo==='usinaId'){const ref=valor||a||'m',col=ref[0]==='m'?'usina_id':'usina_extra_id',v=x=>!x||(x[0]==='m')!==(col==='usina_id')?null:col==='usina_id'?Number(x.slice(1)):x;dados[col]=v(valor);antes[col]=v(a);}
   else{const col=COLUNAS[it.tipo][campo];dados[col]=paraBanco(valor);antes[col]=paraBanco(a);}}return {dados,antes};}
 function aplicar(tipo,id,r){const obj=acha(tipo,id);if(!obj)return;Object.assign(obj,tipo==='chamado'?chamado(r.chamado,r.rep):tipo==='usina'?(obj.monitId?{cliente:r.cliente||'',marca:r.marca||FONTES[obj.fonte]||'',fator:num(r.fator),tarifa:num(r.tarifa),observacoes:r.observacoes||''}:extra(r)):tipo==='modelo'?modelo(r):config(r));
  /* o que a pessoa mudou enquanto salvava continua na tela e vai na próxima vez */
  for(const [campo,x] of Object.entries(fila.get(tipo+'|'+id)?.campos||{})){x.antes=pega(obj,campo);poe(obj,campo,x.valor);}}
 async function enviar(it){const {dados,antes}=colunas(it);return rpc(FUNCAO[it.tipo],it.tipo==='config'?{p_dados:dados}:it.tipo==='chamado'?{p_id:Number(it.id),p_dados:dados,p_antes:antes}:{p_id:it.id,p_dados:dados});}
 const recusado=e=>/^(22|23|PT|P0)/.test(e.code);
 async function doBanco(id){const [c,r]=await Promise.all([db.from('monit_chamados').select('*').eq('id',Number(id)).maybeSingle(),db.from('rep_chamados').select('*').eq('chamado_id',Number(id)).maybeSingle()]);if(c.error||r.error)throw erroDe(c.error||r.error);return c.data&&{chamado:c.data,rep:r.data};}
 async function resolver(it){try{aplicar(it.tipo,it.id,await enviar(it));return;}catch(e){if(!recusado(e))throw e;
   const campos=Object.keys(it.campos);
   if(campos.length>1){while(campos.length){const c=campos.shift(),um={...it,campos:{[c]:it.campos[c]}};try{await resolver(um);}catch(x){throw Object.assign(x,{resto:Object.fromEntries([c,...campos].map(k=>[k,it.campos[k]]))});}}return;} /* um campo recusado não segura os outros */
   const campo=campos[0],{valor,antes}=it.campos[campo],obj=acha(it.tipo,it.id);
   if(it.tipo==='chamado'){const atual=await doBanco(it.id);if(!atual)throw erroDe({code:'',message:'este chamado foi excluído por outra pessoa. Clique em Recarregar.'});aplicar('chamado',it.id,atual);
    problemas.set(it.id,{codigo:e.code,campo,meu:valor,deles:pega(obj,campo),quem:e.hint||'',mensagem:e.message,outro:e.code==='23505'?e.details:null});}
   else{if(obj)poe(obj,campo,antes);problemas.set('geral',{codigo:e.code,campo,mensagem:e.message});}}}
 async function gravar(){if(voo)return voo;voo=(async()=>{while(fila.size){const [chave,it]=fila.entries().next().value;fila.delete(chave);
   try{await resolver(it);}catch(e){const novo=fila.get(chave),campos={...(e.resto||it.campos)};for(const [k,x] of Object.entries(novo?.campos||{}))campos[k]={valor:x.valor,antes:campos[k]?campos[k].antes:x.antes};fila.set(chave,{...it,campos});const obj=acha(it.tipo,it.id);if(obj)for(const [k,x] of Object.entries(campos))poe(obj,k,x.valor);throw e;}}})();
  try{await voo;}finally{voo=null;}}
 /* Ações (backup, troca, visita...): primeiro sai o que está na fila, depois a ação. */
 async function acao(f,args){await gravar();return rpc(f,args);}
 const pacote=async(f,args,id)=>{const r=await acao(f,args);aplicar('chamado',id,r);return r;};
 async function equipamentos(){data.equipamentos=(await todas('rep_equipamentos','*','id')).map(equipamento);}
 async function visitas(){data.visitas=(await todas('rep_visitas','*','id')).map(visita);}
 const api={load,atualizar,mudar,gravar,acao,problemas,
  get data(){return data;},get pendente(){return fila.size>0||!!voo;},
  async recarregar(){await gravar();return load();},
  async novoChamado(d){const dados={};for(const [k,v] of Object.entries(d)){if(k==='usinaId'){if(v)dados[v[0]==='m'?'usina_id':'usina_extra_id']=v[0]==='m'?Number(v.slice(1)):v;}else if(paraBanco(v)!==null)dados[COLUNAS.chamado[k]]=v;}
   const r=await acao('rep_salvar_chamado',{p_id:null,p_dados:dados}),c=chamado(r.chamado,r.rep);data.chamados.push(c);return c;},
  async instalarBackup(id,eq,quando){await pacote('rep_instalar_backup',{p_chamado:Number(id),p_equipamento:eq,p_data:quando||null},id);await equipamentos();},
  async retirarBackup(id){await pacote('rep_retirar_backup',{p_chamado:Number(id)},id);await equipamentos();},
  async concluirTroca(id,seriais,quando){await pacote('rep_concluir_troca',{p_chamado:Number(id),p_seriais:seriais,p_data:quando||null},id);await equipamentos();},
  async encerrar(id){await acao('monit_encerrar_chamado',{p_chamado:Number(id)});aplicar('chamado',id,await doBanco(id));},
  async excluirChamado(id,confirma){const fotos=await acao('rep_excluir_chamado',{p_id:Number(id),p_confirma:!!confirma});data.chamados=data.chamados.filter(c=>c.id!==id);await Promise.all([equipamentos(),visitas()]);return fotos||[];},
  salvarFoto:(id,foto)=>pacote('rep_salvar_foto',{p_chamado:Number(id),p_foto:foto},id),
  excluirFoto:(id,foto)=>pacote('rep_excluir_foto',{p_chamado:Number(id),p_foto:foto},id),
  async salvarVisita({chamadoId,usinaId,data:quando,tecnico,resumo}){const monit=!chamadoId&&usinaId?.[0]==='m';const v=await acao('rep_salvar_visita',{p_chamado:chamadoId?Number(chamadoId):null,p_usina:monit?Number(usinaId.slice(1)):null,p_usina_extra:!chamadoId&&!monit?usinaId:null,p_data:quando||null,p_tecnico:tecnico||null,p_resumo:resumo});data.visitas.push(visita(v));},
  async excluirVisita(id){await acao('rep_excluir_visita',{p_id:id});data.visitas=data.visitas.filter(v=>v.id!==id);},
  novaUsina(o={}){const u={...extra({id:'x'+root.SolarReplacement.uid()}),...o};data.usinas.push(u);return u;},
  async excluirUsina(id){fila.delete('usina|'+id);await acao('rep_excluir_usina',{p_id:id});data.usinas=data.usinas.filter(u=>u.id!==id);},
  async novoBackup(serial,mod){data.equipamentos.push(equipamento(await acao('rep_salvar_equipamento',{p_serial:serial,p_modelo:mod||null})));},
  async excluirEquipamento(id){await acao('rep_excluir_equipamento',{p_id:id});data.equipamentos=data.equipamentos.filter(e=>e.id!==id);},
  novoModelo(){const m=root.SolarReplacement.modelo();data.modelos.push(m);return m;},
  async excluirModelo(id){fila.delete('modelo|'+id);await acao('rep_excluir_modelo',{p_id:id});data.modelos=data.modelos.filter(m=>m.id!==id);},
  async emails(id){const r=await db.from('monit_chamado_emails').select('email_id,recebido_em,remetente,assunto,resumo').eq('chamado_id',Number(id)).order('recebido_em',{ascending:false}).limit(5);if(r.error)throw erroDe(r.error);return r.data;}};
 return api;}
const api={service,montar};root.IGReplacementStore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
