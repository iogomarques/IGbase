/* Solar Organization — aplicação: estado, motor de fórmulas, telas, gravação e exportações (separado do index.html na 1.10.105, sem mudança de conteúdo). */
(function(){
"use strict";

/* ============================================================
   UTILITÁRIOS
   ============================================================ */
function uid(){ return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,8); }

function parseNumUnico(str){
  var s = String(str).trim();
  if(s === '') return 0;
  if(s.indexOf(',') > -1){ s = s.replace(/\./g,'').replace(',', '.'); }
  /* Sem vírgula: um ponto é decimal (52.53); vários pontos em grupos de 3 são milhar (1.234.567). */
  else if(/^-?\d{1,3}(?:\.\d{3}){2,}$/.test(s)){ s = s.replace(/\./g,''); }
  var n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
function parseNumBR(str){
  if(str === null || str === undefined) return 0;
  var s = String(str).trim();
  if(s === '') return 0;
  /* Permite digitar somas/subtrações direto no campo, ex.: "45,20+12,30+8" ou
     "100,50-20,30" — útil quando a fatura tem várias multas/adicionais pra somar. */
  if(/[+-]/.test(s.slice(1))){
    var partes = s.match(/[+-]?[^+-]+/g) || [s];
    var soma = 0;
    partes.forEach(function(parte){
      var sinal = 1, termo = parte.trim();
      if(termo.charAt(0) === '-'){ sinal = -1; termo = termo.slice(1); }
      else if(termo.charAt(0) === '+'){ termo = termo.slice(1); }
      soma += sinal * parseNumUnico(termo);
    });
    return soma;
  }
  return parseNumUnico(s);
}
var fmtCurrency = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
function fmtBRL(n){ return fmtCurrency.format(n || 0); }
function fmtKwh(n){ return (n||0).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2}) + ' kWh'; }
function fmtPct(frac){ return ((frac||0)*100).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2}) + '%'; }
function fmtNum(n){
  if(n === undefined || n === null) return '0';
  var s = n.toLocaleString('pt-BR', {minimumFractionDigits:0, maximumFractionDigits:6});
  return s;
}
/* Formatação para reentrada: preserva a precisão do Number, sem separador de milhar.
   fmtNum/BRL continuam sendo apenas formatos de exibição. */
function numeroParaFormulario(n){
  if(n === undefined || n === null) return '';
  return Number(n).toLocaleString('pt-BR', {useGrouping:false, maximumSignificantDigits:21});
}
function copiarDados(valor){ return JSON.parse(JSON.stringify(valor)); }
/* Assinatura de conteúdo independente da ordem das chaves: o banco (jsonb) reordena
   as chaves ao salvar, então JSON.stringify direto acusaria diferença inexistente. */
function assinaturaDados(valor){
  if(Array.isArray(valor)) return '[' + valor.map(assinaturaDados).join(',') + ']';
  if(valor && typeof valor === 'object') return '{' + Object.keys(valor).sort().filter(function(k){ return valor[k] !== undefined; }).map(function(k){ return JSON.stringify(k) + ':' + assinaturaDados(valor[k]); }).join(',') + '}';
  return JSON.stringify(valor);
}
function perfilDoDocumento(d){ return d.perfilSnapshot || getProfile(d.profileId); }
function clienteDoDocumento(d){
  return d.clienteSnapshot || state.clients.find(function(c){ return c.id === d.clientId; });
}
function configDoDocumento(d){ return d.docConfigSnapshot || state.docConfig || docConfigPadrao(); }
function formatarValor(v, formato){
  if(v === undefined || v === null || isNaN(v)) return '—';
  switch(formato){
    case 'moeda': return fmtBRL(v);
    case 'tarifa': return 'R$ '+Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:6})+'/kWh';
    case 'kwh': return fmtKwh(v);
    case 'percentual': return fmtPct(v);
    case 'booleano': return v ? 'Sim' : 'Não';
    default: return (v||0).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
  }
}
function escapeHtml(s){ return String(s===undefined||s===null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function slugify(s){
  return (s||'').toString().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-zA-Z0-9]+/g,' ').trim().split(' ').filter(Boolean)
    .map(function(w,i){ return i===0 ? w.toLowerCase() : (w.charAt(0).toUpperCase()+w.slice(1).toLowerCase()); })
    .join('') || ('campo' + Math.floor(Math.random()*1000));
}
function parseAssignKey(line){
  var m = /^\s*([A-Za-zÀ-ÖØ-öø-ÿ_][A-Za-zÀ-ÖØ-öø-ÿ0-9_]*)\s*=/.exec(line||'');
  return m ? m[1] : null;
}
function linhasExecutaveis(arr){
  return (arr||[]).filter(function(l){
    var t = (l||'').trim();
    return t && t.charAt(0) !== '#' && t.substr(0,2) !== '//';
  });
}
var MESES_PT = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
function refPadrao(){
  var d = new Date();
  return MESES_PT[d.getMonth()] + '/' + d.getFullYear();
}
function refFieldsHtml(valorAtual){
  var partes = (valorAtual || refPadrao()).split('/');
  var mesAtual = partes[0];
  var anoAtual = partes[1] || String(new Date().getFullYear());
  var idxMes = MESES_PT.indexOf(mesAtual);
  if(idxMes === -1) idxMes = new Date().getMonth();
  return '<div class="field-row" style="gap:8px">' +
    '<div class="field" style="flex:1.4"><label>Mês</label><select id="f-ref-mes">' +
      MESES_PT.map(function(m, i){ return '<option value="' + i + '"' + (i === idxMes ? ' selected' : '') + '>' + m + '</option>'; }).join('') +
    '</select></div>' +
    '<div class="field" style="flex:1"><label>Ano</label><input type="number" id="f-ref-ano" value="' + escapeHtml(anoAtual) + '" step="1" inputmode="numeric"></div>' +
  '</div>';
}
function getReferenciaAtual(){
  var mesEl = document.getElementById('f-ref-mes');
  var anoEl = document.getElementById('f-ref-ano');
  if(!mesEl || !anoEl) return refPadrao();
  var idx = parseInt(mesEl.value, 10);
  var ano = (anoEl.value || '').trim() || String(new Date().getFullYear());
  return (MESES_PT[idx] || MESES_PT[0]) + '/' + ano;
}
function setReferenciaAtual(valor){
  if(!valor) return;
  var partes = valor.split('/');
  var idx = MESES_PT.indexOf(partes[0]);
  var mesEl = document.getElementById('f-ref-mes');
  var anoEl = document.getElementById('f-ref-ano');
  if(mesEl && idx > -1) mesEl.value = String(idx);
  if(anoEl && partes[1]) anoEl.value = partes[1];
}
/* Para o processo e leva ao campo que falta (shared/falta.js): aviso + destaque laranja no campo. */
function faltaCampo(alvo,msg){toast(msg);
  /* Campo dentro de blocos recolhidos (ex.: Opções avançadas do saldo): abre os blocos para o destaque e o foco aparecerem. */
  var el=typeof alvo==='string'?document.querySelector(alvo):alvo;for(var d=el && el.parentElement;d;d=d.parentElement)if(d.tagName==='DETAILS')d.open=true;
  if(window.IGFalta&&alvo)IGFalta.marcar(alvo,msg);}
var avisoVaziosCalculo='';
function toast(msg){
  var root = document.getElementById('toast-root');
  var el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.innerHTML = '';
  root.appendChild(el);
  setTimeout(function(){ if(el.parentNode) el.parentNode.removeChild(el); }, 3200);
}
function num(id){ var el = document.getElementById(id); return el ? parseNumBR(el.value) : 0; }
function txt(id){ var el = document.getElementById(id); return el ? el.value.trim() : ''; }
function chk(id){ var el = document.getElementById(id); return el ? el.checked : false; }
function setIf(id, value){ var el = document.getElementById(id); if(el) el.value = value; }
function setChecked(id, value){ var el = document.getElementById(id); if(el) el.checked = !!value; }

/* ============================================================
   MOTOR DE FÓRMULAS (tokenizer + parser + avaliador)
   ============================================================ */
function tokenize(expr){
  var tokens = [];
  var i = 0, n = expr.length;
  function isDigit(c){ return c >= '0' && c <= '9'; }
  function isIdentStart(c){ return /[A-Za-z_À-ÖØ-öø-ÿ]/.test(c); }
  function isIdentPart(c){ return /[A-Za-z0-9_À-ÖØ-öø-ÿ]/.test(c); }
  while(i < n){
    var c = expr[i];
    if(c === ' ' || c === '\t'){ i++; continue; }
    if(isDigit(c) || (c === '.' && isDigit(expr[i+1]))){
      var j = i;
      while(j<n && (isDigit(expr[j]) || expr[j]==='.')) j++;
      tokens.push({type:'NUM', value: parseFloat(expr.slice(i,j))});
      i = j; continue;
    }
    if(isIdentStart(c)){
      var j2 = i;
      while(j2<n && isIdentPart(expr[j2])) j2++;
      tokens.push({type:'ID', value: expr.slice(i,j2)});
      i = j2; continue;
    }
    var two = expr.substr(i,2);
    if(['>=','<=','==','!=','&&','||'].indexOf(two) > -1){ tokens.push({type:'OP', value: two}); i+=2; continue; }
    if('+-*/%^(),?:><=!'.indexOf(c) > -1){ tokens.push({type:'OP', value:c}); i++; continue; }
    throw new Error("Caractere inesperado: '"+c+"'");
  }
  return tokens;
}

function parseExprTokens(tokens){
  var pos = 0;
  function peek(){ return tokens[pos]; }
  function next(){ return tokens[pos++]; }
  function expectOp(v){ var t = next(); if(!t || t.type!=='OP' || t.value!==v) throw new Error("Esperado '"+v+"'"); }
  function parseAssignment(){
    if(peek() && peek().type==='ID' && tokens[pos+1] && tokens[pos+1].type==='OP' && tokens[pos+1].value==='='){
      var name = next().value; next();
      var expr = parseTernary();
      return {type:'Assign', name:name, expr:expr};
    }
    return parseTernary();
  }
  function parseTernary(){
    var cond = parseOr();
    if(peek() && peek().type==='OP' && peek().value==='?'){
      next(); var a = parseTernary(); expectOp(':'); var b = parseTernary();
      return {type:'Ternary', cond:cond, a:a, b:b};
    }
    return cond;
  }
  function parseOr(){ var left=parseAnd(); while(peek()&&peek().type==='OP'&&peek().value==='||'){ next(); var r=parseAnd(); left={type:'Bin',op:'||',left:left,right:r}; } return left; }
  function parseAnd(){ var left=parseEquality(); while(peek()&&peek().type==='OP'&&peek().value==='&&'){ next(); var r=parseEquality(); left={type:'Bin',op:'&&',left:left,right:r}; } return left; }
  function parseEquality(){ var left=parseComparison(); while(peek()&&peek().type==='OP'&&(peek().value==='=='||peek().value==='!=')){ var op=next().value; var r=parseComparison(); left={type:'Bin',op:op,left:left,right:r}; } return left; }
  function parseComparison(){ var left=parseAdditive(); while(peek()&&peek().type==='OP'&&['>','>=','<','<='].indexOf(peek().value)>-1){ var op=next().value; var r=parseAdditive(); left={type:'Bin',op:op,left:left,right:r}; } return left; }
  function parseAdditive(){ var left=parseMultiplicative(); while(peek()&&peek().type==='OP'&&(peek().value==='+'||peek().value==='-')){ var op=next().value; var r=parseMultiplicative(); left={type:'Bin',op:op,left:left,right:r}; } return left; }
  function parseMultiplicative(){ var left=parseUnary(); while(peek()&&peek().type==='OP'&&(peek().value==='*'||peek().value==='/'||peek().value==='%')){ var op=next().value; var r=parseUnary(); left={type:'Bin',op:op,left:left,right:r}; } return left; }
  function parseUnary(){ if(peek()&&peek().type==='OP'&&(peek().value==='-'||peek().value==='!')){ var op=next().value; var arg=parseUnary(); return {type:'Unary',op:op,arg:arg}; } return parsePower(); }
  function parsePower(){ var base=parsePrimary(); if(peek()&&peek().type==='OP'&&peek().value==='^'){ next(); var e=parseUnary(); return {type:'Bin',op:'^',left:base,right:e}; } return base; }
  function parsePrimary(){
    var t = peek();
    if(!t) throw new Error("Expressão incompleta");
    if(t.type==='NUM'){ next(); return {type:'Num', value:t.value}; }
    if(t.type==='OP' && t.value==='('){ next(); var e=parseTernary(); expectOp(')'); return e; }
    if(t.type==='ID'){
      next();
      if(peek() && peek().type==='OP' && peek().value==='('){
        next();
        var args = [];
        if(!(peek() && peek().type==='OP' && peek().value===')')){
          args.push(parseTernary());
          while(peek() && peek().type==='OP' && peek().value===','){ next(); args.push(parseTernary()); }
        }
        expectOp(')');
        if(t.value === 'se'){
          if(args.length !== 3) throw new Error("se(...) precisa de 3 argumentos: condição, se-verdadeiro, se-falso");
          return {type:'Ternary', cond:args[0], a:args[1], b:args[2]};
        }
        return {type:'Call', name:t.value, args:args};
      }
      return {type:'Var', name:t.value};
    }
    throw new Error("Token inesperado");
  }
  var ast = parseAssignment();
  if(pos < tokens.length) throw new Error("Caracteres inesperados no final da expressão");
  return ast;
}

function toNumOrThrow(v){ if(Array.isArray(v)) throw new Error("Era esperado um número, mas veio uma lista"); return v; }
function flattenArgs(args){
  if(args.length===1 && Array.isArray(args[0])) return args[0].slice();
  return args.map(function(a){ if(Array.isArray(a)) throw new Error("Lista não suportada aqui"); return a; });
}
var ENGINE_FUNCTIONS = {
  min: function(){ var xs=flattenArgs(Array.prototype.slice.call(arguments)); return Math.min.apply(null, xs); },
  max: function(){ var xs=flattenArgs(Array.prototype.slice.call(arguments)); return Math.max.apply(null, xs); },
  abs: function(a){ return Math.abs(a); },
  round: function(a, casas){ var m = Math.pow(10, casas||0); return Math.round(a*m)/m; },
  sum: function(){ var xs=flattenArgs(Array.prototype.slice.call(arguments)); return xs.reduce(function(s,x){return s+x;},0); },
  media: function(){ var xs=flattenArgs(Array.prototype.slice.call(arguments)); return xs.length? xs.reduce(function(s,x){return s+x;},0)/xs.length : 0; }
};

function evalNode(node, scope){
  switch(node.type){
    case 'Num': return node.value;
    case 'Var':
      if(!(node.name in scope)) throw new Error("Variável não definida: '"+node.name+"'");
      return scope[node.name];
    case 'Unary':{
      var v = evalNode(node.arg, scope);
      if(node.op==='-') return -toNumOrThrow(v);
      if(node.op==='!') return v ? 0 : 1;
      throw new Error("Operador desconhecido: "+node.op);
    }
    case 'Bin':{
      var l = evalNode(node.left, scope);
      /* Condições podem proteger operações inválidas no segundo operando. */
      if(node.op==='&&') return l ? (evalNode(node.right,scope) ? 1 : 0) : 0;
      if(node.op==='||') return l ? 1 : (evalNode(node.right,scope) ? 1 : 0);
      var r = evalNode(node.right, scope);
      switch(node.op){
        case '+': return toNumOrThrow(l)+toNumOrThrow(r);
        case '-': return toNumOrThrow(l)-toNumOrThrow(r);
        case '*': return toNumOrThrow(l)*toNumOrThrow(r);
        case '/': if(toNumOrThrow(r)===0) throw new Error("Divisão por zero"); return l/r;
        case '%': return l % r;
        case '^': return Math.pow(l,r);
        case '>': return (l>r)?1:0;
        case '>=': return (l>=r)?1:0;
        case '<': return (l<r)?1:0;
        case '<=': return (l<=r)?1:0;
        case '==': return (l===r)?1:0;
        case '!=': return (l!==r)?1:0;
        case '&&': return (l && r)?1:0;
        case '||': return (l || r)?1:0;
      }
      throw new Error("Operador desconhecido: "+node.op);
    }
    case 'Ternary':
      return evalNode(node.cond, scope) ? evalNode(node.a, scope) : evalNode(node.b, scope);
    case 'Call':{
      var fn = ENGINE_FUNCTIONS[node.name];
      if(!fn) throw new Error("Função desconhecida: '"+node.name+"'");
      var argVals = node.args.map(function(a){ return evalNode(a, scope); });
      return fn.apply(null, argVals);
    }
    case 'Assign':{
      var val = evalNode(node.expr, scope);
      if(typeof val!=='number' || !Number.isFinite(val)) throw new Error('A fórmula precisa produzir um número finito. Confira os valores e as operações.');
      scope[node.name] = val;
      return val;
    }
  }
  throw new Error("Nó de expressão desconhecido");
}

function runLine(line, scope){
  var trimmed = (line||'').trim();
  if(!trimmed) return null;
  var tokens = tokenize(trimmed);
  var ast = parseExprTokens(tokens);
  var value = evalNode(ast, scope);
  if(typeof value!=='number' || !Number.isFinite(value)) throw new Error('A fórmula precisa produzir um número finito. Confira os valores e as operações.');
  return value;
}

/* Roda um perfil inteiro (fórmulas + itens, se houver) a partir de valores de entrada. */
function avaliarPerfil(profile, valoresEntrada, itensInput){
  var scope = Object.assign({}, valoresEntrada);
  try{
    if(!profile.possuiItensMultiplos){
      linhasExecutaveis(profile.formulas).forEach(function(line, idx){
        try{ runLine(line, scope); }
        catch(e){ throw {linha: idx+1, texto: line, mensagem: e.message, secao:'formulas'}; }
      });
      return { ok:true, scope: scope, itensResultado: null };
    } else {
      linhasExecutaveis(profile.formulasCompartilhadas).forEach(function(line, idx){
        try{ runLine(line, scope); }
        catch(e){ throw {linha: idx+1, texto: line, mensagem: e.message, secao:'compartilhadas'}; }
      });
      var itemFormulasEfetivas = (profile.itemFormulas && profile.itemFormulas.length) ? profile.itemFormulas : (profile.itemFormula ? [profile.itemFormula] : []);
      var linhasItem = linhasExecutaveis(itemFormulasEfetivas);
      var itemKey = linhasItem.length ? parseAssignKey(linhasItem[linhasItem.length-1]) : null;
      var itensResultado = (itensInput||[]).map(function(itemVals, i){
        var itemScope = Object.assign({}, scope, itemVals);
        linhasItem.forEach(function(line, idx){
          try{ runLine(line, itemScope); }
          catch(e){ throw {linha: idx+1, texto: line, mensagem: e.message, secao:'item', itemIndex:i}; }
        });
        return itemScope;
      });
      var chavesItem = (profile.itemVariaveis||[]).map(function(v){ return v.chave; });
      linhasItem.forEach(function(line){ var k = parseAssignKey(line); if(k && chavesItem.indexOf(k)===-1) chavesItem.push(k); });
      chavesItem.forEach(function(k){
        scope['itens_'+k] = itensResultado.map(function(r){ return r[k]; });
      });
      linhasExecutaveis(profile.formulasFinais).forEach(function(line, idx){
        try{ runLine(line, scope); }
        catch(e){ throw {linha: idx+1, texto: line, mensagem: e.message, secao:'finais'}; }
      });
      return { ok:true, scope: scope, itensResultado: itensResultado, chaveItemValor: itemKey };
    }
  }catch(erro){
    return { ok:false, erro: erro };
  }
}
function mensagemErroAvaliacao(erro){
  var secaoLabel = { formulas:'Fórmulas', compartilhadas:'Fórmulas compartilhadas', item:'Fórmula do item', finais:'Fórmulas finais' }[erro.secao] || 'Fórmula';
  var onde = erro.secao === 'item' ? (secaoLabel) : (secaoLabel + ', linha ' + erro.linha);
  return onde + ' — "' + erro.texto + '": ' + erro.mensagem;
}

/* ============================================================
   ESTADO + ARMAZENAMENTO
   ============================================================ */
var state = {
  profiles: [], clients: [], quotes: [],
  docConfig: { nomeEmpresa: '', logoBase64: null, corPrimaria: '#1B4D3E', textoRodape: '', enderecoContato: '', email: '', telefones: [] },
  username: '',
  selectedClientId: null, activeTab: 'novo',
  editingProfileId: null, /* perfil sendo editado/criado no momento (id ou null=novo) */
  lastDraft: null,
  buscaCliente: '', buscaHistorico: '', tipoCliente:'', ordemCliente:'cliente-az', filtrosHistorico:null
};

/* ============================================================
   SUPABASE (autenticação + armazenamento por usuário)
   ============================================================
   Preencha os dois valores abaixo com os dados do SEU projeto Supabase
   (Painel do Supabase > Settings > API). O anon key é seguro para expor
   no navegador — a segurança real vem das políticas de Row Level Security
   configuradas no banco (veja o arquivo setup-supabase.sql), não deste valor.
*/
var SUPABASE_URL = 'https://zhkolwskpqhlovvdrbmv.supabase.co';
var SUPABASE_ANON_KEY = 'sb_publishable_3bqhMMM6CndF6MKl5N1FoA_GaS_mq7E';
var SUPABASE_CONFIGURADO = SUPABASE_URL.indexOf('COLE_AQUI') === -1 && SUPABASE_ANON_KEY.indexOf('COLE_AQUI') === -1;
var SUPABASE_SDK_OK = (typeof window !== 'undefined') && window.supabase && typeof window.supabase.createClient === 'function';
var supabaseClient = null;

var companyService = null;
var currentUser = null; /* preenchido após login; cada tabela é isolada por user_id via RLS no banco */

var TABLE_FOR_KEY = {
  'usinas:v2:profiles': 'perfis_faturamento',
  'usinas:v2:clients': 'clientes',
  'usinas:v2:quotes': 'orcamentos',
  'usinas:v2:docconfig': 'configuracoes_documento'
};

/* Mantém a MESMA interface de antes (storageGet/storageSet operando em "chaves" com um
   JSON como valor) para que todo o resto do app continue funcionando sem alterações —
   só a implementação por trás troca de localStorage para uma tabela do Supabase,
   uma linha por usuário, protegida por Row Level Security. */
/* 1.10.103: a logo da empresa de cada fatura do histórico (docConfigSnapshot.logoBase64, ~600 KB) é gravada uma vez
   por conta na tabela logos_documento; a fatura guarda só "logoRef" (SHA-256 da logo). Ao carregar, a logo volta para a
   memória, então o resto do app (PDF, prévia, Word) vê o mesmo de antes. Se a logo não puder ser gravada, a fatura
   continua com ela inteira: nada se perde. */
var logosGuardadas = {}; /* "<user_id>:<hash>" -> true, já confirmadas no banco para ESSA conta nesta aba (zerado em aoDeslogar; revisão R1 da 1.10.103) */
function chaveLogo(h){ return currentUser.id + ':' + h; }
async function hashLogo(texto){
  var bytes=new TextEncoder().encode(texto), d=await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d)).map(function(b){ return b.toString(16).padStart(2,'0'); }).join('');
}
function logoDoSnapshot(q){ var s=q && q.docConfigSnapshot; return s && typeof s.logoBase64==='string' && s.logoBase64.length>2000 ? s.logoBase64 : null; }
async function separarLogosHistorico(lista){
  if(!Array.isArray(lista) || !crypto || !crypto.subtle) return lista;
  var porHash={}, saida=[];
  for(var i=0;i<lista.length;i++){
    var q=lista[i], logo=logoDoSnapshot(q);
    if(!logo){ saida.push(q); continue; }
    var h=await hashLogo(logo); porHash[h]=logo;
    var c=Object.assign({}, q, { docConfigSnapshot:Object.assign({}, q.docConfigSnapshot, { logoRef:h }) }); delete c.docConfigSnapshot.logoBase64;
    saida.push(c);
  }
  var novas=Object.keys(porHash).filter(function(h){ return !logosGuardadas[chaveLogo(h)]; });
  if(novas.length){
    var uidLogo=currentUser.id, r;
    try{ r=await esperarComLimite(supabaseClient.from('logos_documento').upsert(novas.map(function(h){ return { user_id:uidLogo, hash:h, data:porHash[h] }; }), { onConflict:'user_id,hash', ignoreDuplicates:true }), 30000); }
    catch(e){ r={ error:e }; } /* revisão M2: tempo esgotado ou falha de rede também gravam a fatura inteira, como antes */
    if(r.error){ console.error('Logo do histórico não separada', r.error); return lista; } /* sem a tabela: grava como antes */
    if(!currentUser || currentUser.id!==uidLogo) return lista; /* conta trocou durante o envio: não marca nada */
    novas.forEach(function(h){ logosGuardadas[uidLogo+':'+h]=true; });
  }
  return saida;
}
async function juntarLogosHistorico(lista){
  if(!Array.isArray(lista)) return lista;
  var precisa={}; lista.forEach(function(q){ var s=q && q.docConfigSnapshot; if(s && s.logoRef && !s.logoBase64) precisa[s.logoRef]=true; });
  var hs=Object.keys(precisa); if(!hs.length) return lista;
  var r=await esperarComLimite(supabaseClient.from('logos_documento').select('hash,data').eq('user_id', currentUser.id).in('hash', hs), 30000);
  if(r.error) throw r.error; /* histórico sem as logos não abre: melhor tentar de novo que emitir PDF sem a logo da época */
  var mapa={}; (r.data||[]).forEach(function(x){ mapa[x.hash]=x.data; logosGuardadas[chaveLogo(x.hash)]=true; });
  var faltam=hs.filter(function(h){ return !mapa[h]; }); if(faltam.length) throw new Error('Logo de fatura do histórico não encontrada ('+faltam.length+').');
  return lista.map(function(q){ var s=q && q.docConfigSnapshot; if(!s || !s.logoRef || s.logoBase64) return q; var c=Object.assign({}, s, { logoBase64:mapa[s.logoRef] }); delete c.logoRef; /* revisão M1: em memória só a logo, como antes */ return Object.assign({}, q, { docConfigSnapshot:c }); });
}
/* 1.10.109: proteção contra duas abas (ou dois aparelhos) salvando a mesma coleção. Cada aba guarda o updated_at
   que leu; ao gravar, só atualiza a linha se o updated_at no banco ainda for o mesmo. Se outra aba gravou antes,
   nada é sobrescrito: aparece o aviso para recarregar. Sem leitura anterior (undefined), grava como antes. */
var versaoGravada = {}; /* "<user_id>|<chave>" -> updated_at da linha como esta aba conhece (null = linha ainda não existia) */
var ultimoConflito = false;
function avisarConflitoGravacao(){
  if(document.getElementById('aviso-conflito-gravacao')) return;
  var a=document.createElement('div'); a.id='aviso-conflito-gravacao'; a.setAttribute('role','alert');
  a.style.cssText='position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:10000;max-width:640px;width:calc(100% - 24px);background:#fff4e5;color:#5a3a00;border:1px solid #f0b357;border-radius:12px;padding:14px 16px;box-shadow:0 8px 24px rgba(0,0,0,.18);font-size:14.5px;line-height:1.45';
  a.innerHTML='<strong>Os dados mudaram em outra aba ou aparelho.</strong> Esta página não salvou a última alteração, para não apagar o que foi salvo lá. Recarregue para ver os dados atuais e refaça a alteração.<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-primary" data-recarregar-conflito>Recarregar agora</button><button type="button" class="btn" data-fechar-conflito>Fechar aviso</button></div>';
  a.addEventListener('click', function(e){ if(e.target.closest('[data-recarregar-conflito]')) location.reload(); else if(e.target.closest('[data-fechar-conflito]')) a.remove(); });
  document.body.appendChild(a);
}
async function storageGet(key, estrito){
  var table = TABLE_FOR_KEY[key];
  if(!table || !supabaseClient || !currentUser) return null;
  try{
    var uidLido = currentUser.id;
    var resp = await esperarComLimite(supabaseClient.from(table).select('data,updated_at').eq('user_id', uidLido).maybeSingle(), 15000);
    if(resp.error){ throw resp.error; }
    if(resp.data && !resp.data.updated_at) delete versaoGravada[uidLido + '|' + key]; /* revisão M1 (1.10.109): linha sem carimbo grava uma vez por upsert e passa a ter */
    else versaoGravada[uidLido + '|' + key] = resp.data ? resp.data.updated_at : null;
    if(resp.data && key==='usinas:v2:quotes') return JSON.stringify(await juntarLogosHistorico(resp.data.data));
    return resp.data ? JSON.stringify(resp.data.data) : null;
  }catch(e){ console.error(e); if(estrito) throw e; return null; }
}
async function storageSet(key, value){
  var table = TABLE_FOR_KEY[key]; ultimoConflito = false;
  if(!table || !supabaseClient || !currentUser) return false;
  try{
    var parsed = JSON.parse(value);
    if(key==='usinas:v2:docconfig'){var service=companyService||IGCompanies.service(supabaseClient,currentUser);await service.load();await service.saveLegacy(parsed);return true;}
    if(key==='usinas:v2:quotes') parsed=await separarLogosHistorico(parsed);
    var uid = currentUser.id, vk = uid + '|' + key, lida = versaoGravada[vk], agora = new Date().toISOString(), resp;
    if(lida && Date.parse(lida) >= Date.parse(agora)) agora = new Date(Date.parse(lida) + 1).toISOString(); /* revisão M3: carimbo novo sempre maior que o lido */
    if(lida === undefined){
      resp = await esperarComLimite(supabaseClient.from(table).upsert({ user_id: uid, data: parsed, updated_at: agora }, { onConflict: 'user_id' }).select('updated_at'), 15000);
    } else if(lida === null){ /* a linha não existia quando esta aba leu: se outra aba criou antes, é conflito */
      resp = await esperarComLimite(supabaseClient.from(table).insert({ user_id: uid, data: parsed, updated_at: agora }).select('updated_at'), 15000);
      if(resp.error && resp.error.code === '23505'){ ultimoConflito = true; avisarConflitoGravacao(); return false; }
    } else {
      resp = await esperarComLimite(supabaseClient.from(table).update({ data: parsed, updated_at: agora }).eq('user_id', uid).eq('updated_at', lida).select('updated_at'), 15000);
      if(!resp.error && (!resp.data || !resp.data.length)){ ultimoConflito = true; avisarConflitoGravacao(); return false; }
    }
    if(resp.error){ console.error(resp.error); return false; }
    versaoGravada[vk] = (resp.data && resp.data[0] && resp.data[0].updated_at) || agora;
    return true;
  }catch(e){ console.error(e); return false; }
}
async function saveProfiles(profiles){ return await storageSet('usinas:v2:profiles', JSON.stringify(profiles || state.profiles)); }
async function saveClients(clients){ return await storageSet('usinas:v2:clients', JSON.stringify(clients || state.clients)); }
async function saveQuotes(quotes){ var ok=await storageSet('usinas:v2:quotes', JSON.stringify(quotes || state.quotes)); if(ok) setTimeout(atualizarListaClientes,0); /* UX6: a situação do mês acompanha o histórico */ return ok; }
async function saveDocConfig(config){ return await storageSet('usinas:v2:docconfig', JSON.stringify(config || state.docConfig)); }
var salvandoColecoes = false;
async function salvarColecoesEstado(alteracoes){
  if(salvandoColecoes){toast('Aguarde a gravação em andamento.');return false;}
  salvandoColecoes=true;
  var gravadas=[],anteriores={};
  try{
    for(var i=0;i<alteracoes.length;i++){
      var item=alteracoes[i];anteriores[item.campo]=copiarDados(state[item.campo]);
      if(!await storageSet(item.chave,JSON.stringify(item.valor))){
        var restaurado=true;
        /* Uma resposta perdida pode esconder uma gravação concluída no servidor.
           Restaurar também a coleção cuja resposta falhou, além das anteriores. */
        var foiConflito=ultimoConflito; /* revisão M2: guardado antes das restaurações, que zeram o sinal */
        var restaurar=foiConflito?gravadas.slice():gravadas.concat([item]); /* 1.10.109: em conflito nada foi gravado nesta coleção */
        for(var j=restaurar.length-1;j>=0;j--){
          var anterior=restaurar[j];
          if(!await storageSet(anterior.chave,JSON.stringify(anteriores[anterior.campo])))restaurado=false;
        }
        if(!restaurado)renderInicio('A operação não foi concluída e a restauração não pôde ser confirmada. Recarregue o sistema para conferir os dados antes de continuar.',true);
        toast(foiConflito&&restaurado?'Nada foi salvo: os dados mudaram em outra aba ou aparelho. Recarregue a página.':restaurado?'Não foi possível concluir a gravação. Os dados anteriores foram mantidos. Confira a conexão e tente novamente.':'Falha de conexão. Confira os dados ao recarregar o sistema.');
        return false;
      }
      gravadas.push(item);
    }
    alteracoes.forEach(function(item){state[item.campo]=item.valor;});return true;
  }finally{salvandoColecoes=false;}
}
function docConfigPadrao(){
  return { nomeEmpresa: '', logoBase64: null, corPrimaria: '#1B4D3E', textoRodape: '', enderecoContato: '', email: '', telefones: [] };
}

/* ============================================================
   PRESETS (Perfis de Faturamento prontos)
   ============================================================ */
function presetGD1(){
  return {
    id: uid(), isPreset: true, nome: 'GD1 (padrão, sem Fio B)',
    descricao: 'Modelo padrão para geração distribuída ciclo GD1: um único ponto de consumo, sem cobrança de Fio B sobre a energia injetada.',
    possuiItensMultiplos: false,
    variaveis: [
      {chave:'precoBase', rotulo:'Preço do kWh (sem bandeira)', categoria:'fixo', valorPadrao:1.185396, formato:'moeda'},
      {chave:'taxaBandeira', rotulo:'Taxa de bandeira por kWh', categoria:'fixo', valorPadrao:0.025054, formato:'moeda'},
      {chave:'desconto', rotulo:'Desconto concedido (decimal — 0.10 = 10%)', categoria:'fixo', valorPadrao:0.10, formato:'percentual'},
      {chave:'injecaoTotal', rotulo:'Injeção total (kWh)', categoria:'mensal', valorPadrao:0, formato:'kwh'},
      {chave:'saldoDelta', rotulo:'Saldo — variação do mês (kWh)', categoria:'mensal', valorPadrao:0, formato:'kwh'},
      {chave:'saldoJaCobrado', rotulo:'Esse saldo usado já foi cobrado do cliente em meses anteriores (não cobrar de novo agora)', categoria:'mensal', tipo:'checkbox', valorPadrao:0, formato:'booleano'},
      {chave:'energiaAtiva', rotulo:'Energia ativa (kWh)', categoria:'mensal', valorPadrao:0, formato:'kwh'},
      {chave:'adicionalBandeira', rotulo:'Adicional de bandeira (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'},
      {chave:'gastoNaoCompensado', rotulo:'Gasto não compensado (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'},
      {chave:'iluminacao', rotulo:'Iluminação pública (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'},
      {chave:'adicionais', rotulo:'Adicionais (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'},
      {chave:'multas', rotulo:'Multas (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'},
      {chave:'valorFaturaImpresso', rotulo:'Valor da fatura (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'}
    ],
    formulas: [
      'precoSemDesconto = precoBase + taxaBandeira',
      'precoComDesconto = precoBase*(1-desconto) + taxaBandeira',
      'saldoDeltaEfetivo = se(saldoJaCobrado, max(saldoDelta, 0), saldoDelta)',
      'injecaoEfetiva = injecaoTotal - saldoDeltaEfetivo',
      'injecaoSemDescontoRS = precoSemDesconto * injecaoEfetiva',
      'injecaoComDescontoRS = precoComDesconto * injecaoEfetiva',
      'multasEAdicionais = multas + adicionais',
      'somaComponentes = adicionalBandeira + gastoNaoCompensado + iluminacao + adicionais + multas',
      'valorSemSolar = injecaoSemDescontoRS + valorFaturaImpresso',
      'valorComSolar = injecaoComDescontoRS',
      'descontoRS = injecaoSemDescontoRS - injecaoComDescontoRS',
      'descontoReal = se(valorSemSolar != 0, descontoRS / valorSemSolar, 0)',
      'valorFinal = valorComSolar - ajuste',
      'lucroFinal = injecaoComDescontoRS'
    ],
    chaveTotalFinal: 'valorFinal',
    rotuloTotalCliente: 'VALOR COM SOLAR E TOTAL A SER PAGO',
    camposVisiveisCliente: ['injecaoTotal','valorFaturaImpresso','multasEAdicionais','valorSemSolar'],
    rotulosCampos: {
      precoSemDesconto:'Preço do kWh sem desconto', precoComDesconto:'Preço do kWh com desconto',
      saldoDeltaEfetivo:'Saldo considerado na conta (kWh)',
      injecaoEfetiva:'Base de injeção ajustada do perfil',
      injecaoSemDescontoRS:'Injeção em R$ sem desconto',
      injecaoComDescontoRS:'Injeção em R$ com desconto', multasEAdicionais:'Multas e adicionais',
      somaComponentes:'Soma dos componentes da fatura (confere com o valor da fatura)', valorSemSolar:'Valor sem solar (conta sem solar)',
      valorComSolar:'Valor com solar (antes do ajuste)', descontoRS:'Desconto concedido em R$',
      descontoReal:'Desconto real', lucroFinal:'Receita da usina (lucro)'
    },
    formatosCampos: { descontoReal:'percentual' },
    textoIntroducao: 'O preço da geração foi calculado com base no consumo não compensado e na bandeira tarifária vigente. Segue o resumo da fatura de {referencia}:'
  };
}
function presetGD2ComFioBUnico(){
  var p = presetGD1();
  p.id = uid();
  p.nome = 'GD2 com Fio B (ponto único)';
  p.descricao = 'Um único ponto de consumo, com dedução do Fio B sobre o valor da energia injetada — a dedução só se aplica quando o cliente paga a fatura da concessionária direto; se for a locadora quem paga, o Fio B não é descontado do cliente (ver campo "Eu pago a fatura" no cadastro do cliente).';
  p.variaveis = p.variaveis.slice();
  p.variaveis.push({chave:'fioB', rotulo:'Fio B (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'});
  p.formulas = p.formulas.map(function(line){
    return line.indexOf('injecaoComDescontoRS =') === 0 ? 'injecaoComDescontoRS = precoComDesconto * injecaoEfetiva - fioB' : line;
  });
  p.rotulosCampos = Object.assign({}, p.rotulosCampos, {
    injecaoComDescontoRS: 'Injeção em R$ com desconto (líquido de Fio B quando o cliente paga a fatura)',
    fioB: 'Fio B'
  });
  return p;
}
function presetGD2ComFioBMultiplos(){
  return {
    id: uid(), isPreset: true, nome: 'GD2 com Fio B — múltiplos pontos',
    descricao: 'Vários pontos de consumo (ex.: casa + comercial), cada um com sua própria UC, dividindo a mesma injeção solar. Você lança só os dados da conta principal (iguais aos da planilha): Consumo Total, Injeção Solar, Saldo, Injeção que Aparece na Conta, Energia Ativa e Fio B. Marque qual ponto é o "principal" (o único cuja fatura já fechou) — o consumo e o Fio B de TODOS os pontos, inclusive o principal, são sempre calculados pelo sistema a partir desses dados da conta, nunca digitados ponto a ponto. O Fio B de cada ponto é sempre mostrado separadamente ao cliente.',
    possuiItensMultiplos: true,
    distribuicaoAutomaticaPontos: true,
    variaveis: [
      {chave:'precoBase', rotulo:'Preço do kWh (sem bandeira)', categoria:'fixo', valorPadrao:1.185396, formato:'moeda'},
      {chave:'taxaBandeira', rotulo:'Taxa de bandeira por kWh', categoria:'fixo', valorPadrao:0.025054, formato:'moeda'},
      {chave:'desconto', rotulo:'Desconto concedido (decimal — 0.10 = 10%)', categoria:'fixo', valorPadrao:0.20, formato:'percentual'},
      {chave:'consumoTotal', rotulo:'Leitura de consumo da conta principal (kWh)', categoria:'mensal', valorPadrao:0, formato:'kwh'},
      {chave:'injecaoTotal', rotulo:'Injeção solar sem saldo (kWh)', categoria:'mensal', valorPadrao:0, formato:'kwh'},
      {chave:'saldoDelta', rotulo:'Saldo — variação do mês (kWh)', categoria:'mensal', valorPadrao:0, formato:'kwh'},
      {chave:'injecaoNaConta', rotulo:'Injeção que aparece na conta (kWh)', categoria:'mensal', valorPadrao:0, formato:'kwh'},
      {chave:'energiaAtiva', rotulo:'Energia ativa (kWh)', categoria:'mensal', valorPadrao:0, formato:'kwh'},
      {chave:'fioB', rotulo:'Fio B (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'},
      {chave:'iluminacao', rotulo:'Iluminação pública (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'},
      {chave:'adicionais', rotulo:'Adicionais (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'},
      {chave:'valorFaturaInfo', rotulo:'Valor da fatura (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'},
      {chave:'saldoCobreNegativo', rotulo:'Esse saldo usado já foi cobrado do cliente em meses anteriores (não cobrar de novo agora)', categoria:'mensal', tipo:'checkbox', valorPadrao:0, formato:'booleano'}
    ],
    formulasCompartilhadas: [
      'precoSemDesconto = precoBase + taxaBandeira',
      'precoComDesconto = precoBase*(1-desconto) + taxaBandeira',
      'injecaoEfetiva = injecaoTotal - saldoDelta',
      'consumoEfetivo = consumoTotal - saldoDelta',
      'autoConsumo = consumoTotal - injecaoNaConta',
      'valorFioBPorKwh = se(energiaAtiva > 0, fioB/energiaAtiva, 0)',
      'injecaoSemDescontoRS = injecaoEfetiva * precoSemDesconto',
      'injecaoComDescontoRS = injecaoEfetiva * precoComDesconto',
      'valorSemSolar = consumoEfetivo * precoSemDesconto',
      'descontoRS = injecaoSemDescontoRS - injecaoComDescontoRS',
      'descontoReal = se(valorSemSolar != 0, descontoRS / valorSemSolar, 0)'
    ],
    itemVariaveis: [
      {chave:'pontoPrincipal', rotulo:'Ponto principal (o único com fatura fechada — só 1 por vez)', tipo:'checkbox', valorPadrao:0, formato:'booleano'},
      {chave:'consumoKwh', rotulo:'Consumo do ponto (kWh)', valorPadrao:0, formato:'kwh', calculado:true},
      {chave:'fioBPonto', rotulo:'Fio B deste ponto (R$)', valorPadrao:0, formato:'moeda', calculado:true}
    ],
    itemFormulas: [
      'valorItem = consumoKwh*precoComDesconto - fioBPonto'
    ],
    formulasFinais: [
      'consumoAlocadoTotal = sum(itens_consumoKwh)',
      'fioBAlocadoTotal = sum(itens_fioBPonto)',
      'liquidoTotal = sum(itens_valorItem)',
      'valorComSolar = liquidoTotal',
      'valorFinal = liquidoTotal - ajuste',
      'somaComponentes = adicionais + iluminacao + fioB'
    ],
    chaveTotalFinal: 'valorFinal',
    rotuloTotalCliente: 'VALOR A SER PAGO (TOTAL)',
    rotuloItemPrefixo: 'Injeção em ',
    chaveItemFioB: 'fioBPonto',
    rotuloItemFioBPrefixo: 'Fio B em ',
    camposVisiveisCliente: [],
    camposItemVisiveisCliente: ['fioBPonto'],
    rotulosCampos: {
      precoSemDesconto:'Preço do kWh sem desconto', precoComDesconto:'Preço do kWh com desconto',
      injecaoEfetiva:'Base de injeção ajustada do perfil', consumoEfetivo:'Base de consumo ajustada do perfil',
      autoConsumo:'Autoconsumo (consumo total - injeção na conta)', valorFioBPorKwh:'Fio B por kWh (taxa da conta)',
      injecaoSemDescontoRS:'Injeção em R$ sem desconto', injecaoComDescontoRS:'Injeção em R$ com desconto (antes do Fio B)',
      valorSemSolar:'Valor sem solar', descontoRS:'Desconto concedido em R$', descontoReal:'Desconto real',
      somaComponentes:'Soma dos componentes da fatura (confere com o valor da fatura)',
      consumoAlocadoTotal:'Consumo total alocado nos pontos (confere com a injeção solar)', fioBAlocadoTotal:'Fio B total alocado nos pontos (confere com o Fio B da conta)',
      liquidoTotal:'Total líquido (todos os pontos)', valorComSolar:'Valor com solar (líquido de Fio B)'
    },
    formatosCampos: { descontoReal:'percentual', autoConsumo:'kwh', consumoAlocadoTotal:'kwh' },
    textoIntroducao: 'Segue o resumo da injeção solar do mês de {referencia}, separado por ponto de consumo. Os valores já estão descontados do Fio B de cada ponto.'
  };
}
function presetsPadrao(){ return [ presetGD1(), presetGD2ComFioBUnico(), presetGD2ComFioBMultiplos() ]; }

function seedClients(profiles){
  /* No máximo UM cliente de exemplo, sempre fictício — nunca dados reais de clientes. */
  var gd1 = profiles.find(function(p){ return p.nome === 'GD1 (padrão, sem Fio B)'; });
  return [
    { id: uid(), nome:'Cliente Exemplo', uc:'', profileId: gd1.id,
      overridesFixos: { precoBase: gd1.variaveis.find(function(v){return v.chave==='precoBase';}).valorPadrao,
                        taxaBandeira: gd1.variaveis.find(function(v){return v.chave==='taxaBandeira';}).valorPadrao,
                        desconto: 0.10 },
      itensNomes: [], chavePix:'', banco:'', beneficiario:'', condicaoPagamento:'', locadorPagaFatura:false }
  ];
}

async function loadAll(){
  var userId = currentUser.id;
  var raw = await Promise.all([
    storageGet('usinas:v2:profiles',true), storageGet('usinas:v2:clients',true),
    storageGet('usinas:v2:quotes',true), storageGet('usinas:v2:docconfig',true)
  ]);
  if(!currentUser || currentUser.id !== userId) throw new Error('Sessão alterada durante o carregamento.');
  var perfis = raw[0] ? JSON.parse(raw[0]) : [];
  var clientes = raw[1] ? JSON.parse(raw[1]) : [];
  var faturas = raw[2] ? JSON.parse(raw[2]) : [];
  var config = raw[3] ? JSON.parse(raw[3]) : {};
  if(!Array.isArray(perfis) || !Array.isArray(clientes) || !Array.isArray(faturas) || !config || typeof config !== 'object' || Array.isArray(config))
    throw new Error('Os dados salvos não possuem o formato esperado.');
  state.profiles = perfis; state.clients = clientes; state.quotes = faturas;
  state.docConfig = Object.assign(docConfigPadrao(), config);
  try{companyService=IGCompanies.service(supabaseClient,currentUser);await companyService.load();var emissora=companyService.selected('solar-organization');state.docConfig=Object.assign(docConfigPadrao(),emissora||companyService.legacy);}catch(e){companyService=null;console.error('Cadastro central de empresas indisponível',e);}
  try{
    var uResp = await esperarComLimite(supabaseClient.from('perfis_usuario').select('username').eq('user_id', userId).maybeSingle(), 8000);
    state.username = (uResp && !uResp.error && uResp.data) ? (uResp.data.username || '') : '';
  }catch(e){ console.error(e); state.username = ''; }
  if(state.profiles.length === 0){
    state.profiles = presetsPadrao();
    if(!await saveProfiles())throw new Error('Não foi possível salvar os modelos iniciais. Tente novamente.');
  } else {
    /* Corrige automaticamente os modelos padrão (GD1/GD2) desatualizados a cada login,
       sem depender do usuário clicar em "Atualizar modelos padrão". Só mostra aviso se
       algo realmente mudou, pra não incomodar em todo login sem necessidade. */
    await sincronizarModelosPadrao('login');
  }
  if(state.clients.length === 0){
    state.clients = seedClients(state.profiles);
    if(!await saveClients())throw new Error('Não foi possível salvar os clientes iniciais. Tente novamente.');
  }
  if(state.clients.length){ state.selectedClientId = (state.clients.find(function(c){return !c.arquivado;}) || state.clients[0]).id; }
}

/* ============================================================
   HELPERS DE DOMÍNIO
   ============================================================ */
function getProfile(id){ return state.profiles.find(function(p){ return p.id === id; }) || null; }
function selectedClient(){ return state.clients.find(function(c){ return c.id === state.selectedClientId; }) || null; }

function camposDisponiveisPerfil(profile){
  /* retorna lista de {chave, rotulo, formato, editavel} disponíveis para o checklist de "visível ao cliente",
     excluindo a chave do total final (mostrada sempre, à parte). Campos vindos de "variaveis" já têm rótulo
     próprio (editavel:false); campos calculados pelas fórmulas usam rotulosCampos/formatosCampos do perfil
     como personalização, caindo para a própria chave / 'moeda' como padrão (editavel:true). */
  var lista = [];
  (profile.variaveis||[]).forEach(function(v){ lista.push({chave:v.chave, rotulo:v.rotulo, formato:v.formato, editavel:false}); });
  var linhasFormula = profile.possuiItensMultiplos
    ? linhasExecutaveis(profile.formulasCompartilhadas).concat(linhasExecutaveis(profile.formulasFinais))
    : linhasExecutaveis(profile.formulas);
  var rotulosCampos = profile.rotulosCampos || {};
  var formatosCampos = profile.formatosCampos || {};
  linhasFormula.forEach(function(line){
    var k = parseAssignKey(line);
    if(k) lista.push({chave:k, rotulo: rotulosCampos[k] || k, formato: formatosCampos[k] || 'moeda', editavel:true});
  });
  return lista.filter(function(c){ return c.chave !== profile.chaveTotalFinal; });
}
function rotuloCampo(profile, chave){ return (profile.rotulosCampos && profile.rotulosCampos[chave]) || chave; }
function formatoCampo(profile, chave){ return (profile.formatosCampos && profile.formatosCampos[chave]) || 'moeda'; }

/* ============================================================
   ÍCONES / SIDEBAR / TOPBAR / TABS
   ============================================================ */
/* Logo do site (IG Base, antiga Solar Organization) — usada só na interface (sidebar, tela de login,
   favicon). NUNCA usada nos PDFs, que usam a logo própria de cada locador
   configurada em Configurações > Personalização do documento. */
var LOGO_SITE_URL = '/assets/logo-ig-base.png';
function sunIconSvg(size){
  /* Aceita um número (px fixo, comportamento antigo) ou uma string CSS pronta
     (ex.: 'clamp(48px,9vw,68px)') para permitir tamanhos responsivos que
     crescem em telas largas sem nunca ficar menores que o mínimo definido. */
  var altura = (typeof size === 'number') ? (size + 'px') : size;
  return '<img draggable="false" width="713" height="340" src="' + LOGO_SITE_URL + '" alt="IG Base" style="height:' + altura + ';width:auto;max-width:100%;display:block">';
}

var ICON_SEARCH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg>';
var ICON_X = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

/* Funções integradas ao HTML existente; não carregar como outro script. */
function limparTextoExibicao(valor){
  return String(valor === undefined || valor === null ? '' : valor).normalize('NFC')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\uFEFF]/g,' ')
    .replace(/\s+/g,' ').trim();
}
function textoExibicao(valor){ return escapeHtml(limparTextoExibicao(valor)); }
function textoBusca(valor){
  return limparTextoExibicao(valor).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}
function correspondeBusca(termo, campos){
  var tokens = textoBusca(termo).split(/\s+/).filter(Boolean);
  var texto = campos.map(textoBusca).join(' ');
  return tokens.every(function(token){
    return texto.indexOf(token) !== -1 || (/^[\d.\/-]+$/.test(token) && /\d/.test(token) &&
      campos.some(function(c){return String(c || '').replace(/\D/g,'').indexOf(token.replace(/\D/g,'')) !== -1;}));
  });
}
function tipoGDDoPerfil(p){
  if(!p) return '';
  var tipo = textoBusca(p.tipoUsina || p.tipoGD || p.regime || p.nome).replace(/\s/g,'');
  if(/gd2/.test(tipo)) return 'GD2';
  if(/gd1/.test(tipo)) return 'GD1';
  if(p.chaveItemFioB || (p.variaveis || []).some(function(v){return /fioB/i.test(v.chave);})) return 'GD2';
  return perfilConsumoGD1(p) ? 'GD1' : '';
}
function dadosBuscaCliente(c){
  if(!c) return [];
  var campos = [c.nome,c.uc,c.documento,c.cpf,c.cnpj,c.local,c.endereco,c.cidade,c.uf,cidadeUfTexto(c)];
  (c.pontosPadrao || []).forEach(function(p){if(typeof p === 'string') campos.push(p);else campos.push(p.nome,p.uc);});
  return campos;
}
function localCliente(c){ return limparTextoExibicao(c && (c.local || c.endereco || c.cidade) || ''); }
/* 1.10.114 (pedido do Iogo): a lateral mostra só cidade e estado. Vem dos campos Cidade/Estado do cadastro ou do fim do
   endereço lido da fatura da Equatorial ("... CEP: 76520000 NOVA CRIXAS GO"). Sem isso, o cartão não mostra local. */
var UFS_BR='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
function nomeProprioLocal(t){return String(t||'').toLowerCase().replace(/(^|[\s\-'])([a-zà-ÿ])/g,function(m,a,b){return a+b.toUpperCase();}).replace(/\b(De|Da|Do|Das|Dos|E)\b/g,function(m){return m.toLowerCase();});}
function cidadeUfDoEndereco(t){var m=/CEP\s*:?\s*[\d.\-]{8,10}\s*,?\s*(.+?)\s*[,\-\/]?\s*([A-Za-z]{2})\s*$/.exec(limparTextoExibicao(t));if(!m || UFS_BR.indexOf(m[2].toUpperCase())<0)return null;var cidade=m[1].replace(/^[,\-\s]+|[,\-\s]+$/g,'');return cidade && !/\d/.test(cidade)?{cidade:nomeProprioLocal(cidade),uf:m[2].toUpperCase()}:null;}
function cidadeUfCliente(c){if(!c)return null;var cidade=limparTextoExibicao(c.cidade),uf=limparTextoExibicao(c.uf).toUpperCase();if(cidade || uf)return {cidade:cidade,uf:uf};return cidadeUfDoEndereco(c.local || c.endereco);}
function cidadeUfTexto(c){var x=cidadeUfCliente(c);return x?[x.cidade,x.uf].filter(Boolean).join('/'):'';}
function ordenarPorIdentificacao(lista, ordem, clienteFn){
  var local = /^local-/.test(ordem), inverso = /-za$/.test(ordem);
  var colador = new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});
  return lista.slice().sort(function(a,b){
    var ca=clienteFn(a) || {}, cb=clienteFn(b) || {};
    /* 1.10.114: "Local" ordena por cidade/UF (o endereço completo começava pela rua). */
    var ta=local ? cidadeUfTexto(ca) : limparTextoExibicao(ca.nome);
    var tb=local ? cidadeUfTexto(cb) : limparTextoExibicao(cb.nome);
    if(!ta && tb) return 1; if(ta && !tb) return -1;
    var resultado=colador.compare(ta,tb) || colador.compare(ca.nome || '',cb.nome || '');
    if(resultado) return inverso ? -resultado : resultado;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}
function opcoesFiltro(opcoes, valor){
  return opcoes.map(function(o){return '<option value="' + escapeHtml(o[0]) + '"' + (o[0] === valor ? ' selected' : '') + '>' + escapeHtml(o[1]) + '</option>';}).join('');
}
/* 1.10.95 (UX6, pedido do usuário): situação de cada cliente no mês do fechamento, lida do histórico já carregado.
   Falta faturar = nenhuma fatura do mês; Calculado = fatura do mês salva; Enviado = fatura do mês enviada por e-mail ao cliente. */
/* 1.10.114: o fechamento abre no mês anterior: no dia 1º (e durante o mês) se enviam as faturas do mês que passou. */
function mesAnteriorRef(){ var d=new Date(); var x=new Date(d.getFullYear(),d.getMonth()-1,1); return MESES_PT[x.getMonth()]+'/'+x.getFullYear(); }
function mesFechamento(){ return state.mesFechamento || mesAnteriorRef(); }
function situacoesDoMes(){
  var alvo=referenciaPeriodo(mesFechamento()), mapa={};
  if(!alvo) return mapa;
  (state.quotes||[]).forEach(function(q){
    if(!q || !q.clientId) return;
    var r=referenciaPeriodo(q.referencia);
    if(!r || r.ano!==alvo.ano || r.mes!==alvo.mes) return;
    var enviada=(q.envios||[]).some(function(e){return e && (e.para || e.empresa || e.fora);}); /* 1.10.114: envio à empresa conta; 1.10.116: marcada como enviada por fora também */
    if(mapa[q.clientId]!=='enviado') mapa[q.clientId]=enviada?'enviado':'calculado';
  });
  return mapa;
}
var TEXTO_SITUACAO_MES={falta:'Falta faturar',calculado:'Calculado',enviado:'Enviado'};
function opcoesMesFechamento(){
  var d=new Date(), lista=[], atual=mesFechamento();
  for(var i=1;i>=-12;i--){var x=new Date(d.getFullYear(),d.getMonth()+i,1);lista.push(MESES_PT[x.getMonth()]+'/'+x.getFullYear());}
  if(lista.indexOf(atual)<0) lista.push(atual);
  return lista.map(function(m){return [m,m];});
}
function resumoFechamentoTexto(){
  var mapa=situacoesDoMes(), ativos=state.clients.filter(function(c){return !c.arquivado;});
  var feitos=ativos.filter(function(c){return mapa[c.id];}).length, enviados=ativos.filter(function(c){return mapa[c.id]==='enviado';}).length;
  if(!ativos.length) return 'Nenhum cliente ativo.';
  return feitos+' de '+ativos.length+' faturado'+(ativos.length>1?'s':'')+' · '+enviados+' enviado'+(enviados===1?'':'s')+' · '+(ativos.length-feitos)+' pendente'+(ativos.length-feitos===1?'':'s');
}
function fechamentoMesHtml(){
  return '<div class="fechamento-mes"><label class="filter-label" for="mes-fechamento">Fechamento do mês</label>' +
    '<select id="mes-fechamento">' + opcoesFiltro(opcoesMesFechamento(),mesFechamento()) + '</select>' +
    '<div class="fechamento-resumo" id="fechamento-resumo" aria-live="polite">' + escapeHtml(resumoFechamentoTexto()) + '</div>' +
    '<div class="fechamento-acoes"><label><input type="checkbox" id="so-pendentes"' + (state.soPendentesMes?' checked':'') + '> Só pendentes</label>' +
    '<button type="button" class="btn btn-ghost" data-action="proximo-pendente">Próximo pendente →</button></div>' +
    '<button type="button" class="btn btn-primary fechamento-conferir" data-action="fm-abrir">Conferir e enviar faturas</button></div>';
}
function proximoPendente(){
  var mapa=situacoesDoMes();
  var lista=ordenarPorIdentificacao(state.clients.filter(function(c){return !c.arquivado;}),state.ordemCliente || 'cliente-az',function(c){return c;});
  var pend=lista.filter(function(c){return !mapa[c.id];});
  if(!pend.length){toast('Todos os clientes ativos já têm fatura de '+mesFechamento()+'.');return;}
  var pos=lista.findIndex(function(c){return c.id===state.selectedClientId;}), prox=null;
  for(var i=1;i<=lista.length && !prox;i++){var c=lista[(pos+i+lista.length)%lista.length];if(!mapa[c.id])prox=c;}
  selectClient((prox||pend[0]).id);
}
function clientesFiltrados(){
  var mapaMes=state.soPendentesMes ? situacoesDoMes() : {};
  var items=state.clients.filter(function(c){
    return correspondeBusca(state.buscaCliente,dadosBuscaCliente(c)) &&
      (!state.tipoCliente || tipoGDDoPerfil(getProfile(c.profileId)) === state.tipoCliente) &&
      (state.situacaoCliente==='todos' || (state.situacaoCliente==='arquivados' ? !!c.arquivado : !c.arquivado)) &&
      (!state.soPendentesMes || (!c.arquivado && !mapaMes[c.id]));
  });
  return ordenarPorIdentificacao(items,state.ordemCliente || 'cliente-az',function(c){return c;});
}
function clientRowsHtml(){
  var lista = clientesFiltrados(), mapaMes = situacoesDoMes();
  if(!lista.length && state.soPendentesMes && !state.buscaCliente) return '<div class="busca-vazio">Nenhum cliente pendente em '+escapeHtml(mesFechamento())+'. Desmarque "Só pendentes" para ver todos.</div>';
  if(!lista.length) return '<div class="busca-vazio">'+(state.situacaoCliente==='arquivados'?'Nenhum cliente arquivado.':'Nenhum cliente corresponde aos filtros. Limpe a busca ou altere o tipo de usina.')+(state.situacaoCliente!=='arquivados'&&state.clients.some(function(c){return c.arquivado;})?' Clientes arquivados ficam em Filtros → Situação.':'')+'</div>';
  return lista.map(function(c){
    var p=getProfile(c.profileId), tipo=tipoGDDoPerfil(p), local=cidadeUfTexto(c);
    var documento=limparTextoExibicao(c.documento || c.cpf || c.cnpj);
    var dotColor=p && p.possuiItensMultiplos ? 'var(--dot-multi)' : 'var(--dot-single)';
    return '<div class="client-row' + (c.id === state.selectedClientId ? ' active' : '') + '" data-action="select-client" data-id="' + escapeHtml(c.id) + '">' +
      '<span class="client-dot" style="background:' + dotColor + '"></span>' +
      '<span class="meta"><span class="nome">' + textoExibicao(c.nome) + '</span> ' +
      '<span class="uc">' + (c.uc ? 'UC: ' + textoExibicao(c.uc) : 'UC não informada') + (tipo ? ' · ' + tipo : '') + (c.arquivado ? ' · arquivado' : '') + '</span> ' +
      (documento ? '<span class="uc">Documento: ' + textoExibicao(documento) + '</span> ' : '') +
      (local ? '<span class="uc">Local: ' + textoExibicao(local) + '</span> ' : '') +
      (c.arquivado ? '' : (function(st){return '<span class="mes-linha"><span class="mes-status mes-' + st + '" title="' + escapeHtml(mesFechamento()) + '">' + TEXTO_SITUACAO_MES[st] + '</span></span>';})(mapaMes[c.id] || 'falta')) + '</span>' +
      '<button class="edit-btn" data-action="edit-client" data-id="' + escapeHtml(c.id) + '" title="Editar cliente" aria-label="Editar cliente">' +
      '<svg class="igi" width="17" height="17" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.124#editar"/></svg></button></div>';
  }).join('');
}
function buscaClienteInputHtml(){
  return '<div class="filtros-clientes"><label class="filter-label" for="busca-cliente">Buscar cliente</label>' +
    '<div class="busca-wrap">' + ICON_SEARCH + '<input type="search" id="busca-cliente" class="busca-input" placeholder="Nome, documento ou UC" value="' + escapeHtml(state.buscaCliente || '') + '" autocomplete="off">' +
    (state.buscaCliente ? '<button type="button" class="busca-clear" data-action="limpar-busca-cliente" aria-label="Limpar busca">' + ICON_X + '</button>' : '') + '</div>' +
    '<details class="filtros-mais" data-filtros-clientes' + (filtrosClientesAbertos() ? ' open' : '') + '><summary>Filtros</summary><div class="filtros-mais-corpo">' +
    '<label class="filter-label" for="tipo-cliente">Tipo de usina</label><select id="tipo-cliente">' + opcoesFiltro([['','Todos os tipos'],['GD1','GD1'],['GD2','GD2']],state.tipoCliente || '') + '</select>' +
    '<label class="filter-label" for="situacao-cliente">Situação</label><select id="situacao-cliente">' + opcoesFiltro([['','Ativos'],['arquivados','Arquivados'],['todos','Todos']],state.situacaoCliente || '') + '</select>' +
    '<label class="filter-label" for="ordem-cliente">Ordenar clientes</label><select id="ordem-cliente">' +
    opcoesFiltro([['cliente-az','Cliente: A–Z'],['cliente-za','Cliente: Z–A'],['local-az','Cidade: A–Z'],['local-za','Cidade: Z–A']],state.ordemCliente || 'cliente-az') + '</select>' +
    '<button type="button" class="btn btn-ghost" data-action="limpar-filtros-clientes">Limpar filtros</button></div></details></div>';
}
/* No celular os filtros da lateral ficam recolhidos para o lançamento aparecer logo; no computador, abertos.
   Depois que o usuário abre ou fecha, a escolha vale até recarregar a página. */
var filtrosClientesEscolha = null;
function filtrosClientesAbertos(){
  if(filtrosClientesEscolha !== null) return filtrosClientesEscolha;
  return !(window.matchMedia && window.matchMedia('(max-width: 900px)').matches);
}
document.addEventListener('toggle', function(e){
  if(e.target && e.target.matches && e.target.matches('[data-filtros-clientes]')) filtrosClientesEscolha = e.target.open;
}, true);


function limparBuscaCliente(){
  state.buscaCliente = '';
  atualizarListaClientes();
  var inp = document.getElementById('busca-cliente');
  if(inp){ inp.value=''; inp.focus(); }
}
/* Atualiza só a lista + o botão de limpar, sem recriar o campo de busca —
   assim o cursor/foco não se perde a cada letra digitada. */
function atualizarListaClientes(){
  var listEl = document.getElementById('client-list');
  if(listEl) listEl.innerHTML = clientRowsHtml();
  var resumoEl = document.getElementById('fechamento-resumo');
  if(resumoEl) resumoEl.textContent = resumoFechamentoTexto();
  var wrap = document.querySelector('#sidebar .busca-wrap');
  if(wrap){
    var existente = wrap.querySelector('.busca-clear');
    if(state.buscaCliente && !existente){
      wrap.insertAdjacentHTML('beforeend', '<button type="button" class="busca-clear" data-action="limpar-busca-cliente" aria-label="Limpar busca">' + ICON_X + '</button>');
    } else if(!state.buscaCliente && existente){
      existente.remove();
    }
  }
}
function renderSidebar(){
  var el = document.getElementById('sidebar');
  el.innerHTML =
    '<div class="brand" style="justify-content:space-between;align-items:center;margin-bottom:8px">' +
      '<a href="/" title="Voltar para o IG Base" aria-label="Voltar para o IG Base" style="display:block;line-height:0">' + sunIconSvg('clamp(44px,8vw,64px)') + '</a>' +
    '</div>' +
    fechamentoMesHtml() + /* pedido do Iogo (19/12/2026): em cima, logo abaixo de Sistemas, em destaque verde e compacto */
    buscaClienteInputHtml() +
    '<div class="side-label">Clientes</div>' +
    '<button class="btn-new-client" data-action="new-client">+ Iniciar novo aluguel</button>' +
    '<div class="client-list" id="client-list" aria-live="polite">' + clientRowsHtml() + '</div>';
}

function renderTopbar(){
  var el=document.getElementById('topbar'),c=selectedClient();
  var account=IGAccount.html(state.username || currentUser?.user_metadata?.username,'<button type="button" data-action="abrir-config">Configurações</button><button type="button" data-action="sign-out">Sair da conta</button>');
  if(state.activeTab==='mes'){el.innerHTML='<div><h1>Faturas do mês</h1><div class="sub">Conferência humana antes do envio · '+escapeHtml(mesFechamento())+'</div></div>'+account;return;}
  if(!c){el.innerHTML='<div><h1>Nenhum cliente selecionado</h1><div class="sub">Clique em "Iniciar novo aluguel" e comece pela fatura do cliente.</div></div>'+account;return;}
  var profile=getProfile(c.profileId),profileNome=profile?profile.nome:'(perfil não encontrado — edite o cliente)';
  el.innerHTML='<div class="client-heading"><div class="client-title-row"><h1>'+textoExibicao(c.nome)+'</h1><button type="button" class="btn edit-client-action" data-action="edit-client" data-id="'+escapeHtml(c.id)+'">Editar dados do cliente</button></div><div class="sub">'+(c.uc?'UC: '+textoExibicao(c.uc)+' · ':'')+'Perfil: '+textoExibicao(profileNome)+'</div>'+(localCliente(c)?'<div class="sub">Local: '+textoExibicao(localCliente(c))+'</div>':'')+'</div>'+account;
}

function renderTabs(){
  var el = document.getElementById('tabs');
  var hasClient = !!selectedClient();
  var pend = FaturasMes ? FaturasMes.pendentes() : 0;
  /* 1.10.114: "Faturas do mês" vale para todos os clientes, então fica ativa sem cliente selecionado. */
  var tabs = [ ['novo','Novo orçamento', !hasClient], ['historico','Histórico', !hasClient], ['mes','Faturas do mês' + (pend ? ' · ' + pend + ' a enviar' : ''), !FaturasMes] ];
  el.innerHTML = tabs.map(function(t){
    var disabled = t[2] ? ' disabled' : '';
    var active = state.activeTab === t[0] ? ' active' : '';
    return '<button class="tab-btn' + active + '" data-action="set-tab" data-tab="' + t[0] + '"' + disabled + '>' + t[1] + '</button>';
  }).join('');
  conferirAtualizacaoFatura();
}
function setTab(tab){ state.activeTab = tab; renderTopbar(); renderTabs(); renderTabContent(); }
function selectClient(id){ state.selectedClientId = id; state.activeTab = 'novo'; state.lastDraft = null; state.buscaHistorico = ''; state.filtrosHistorico=filtrosHistoricoPadrao(); renderAll(); }

/* ============================================================
   NOVO ORÇAMENTO
   ============================================================ */
function itemInputRowHtml(profile, nome, uc, valores){
  var rid = uid();
  var fieldsHtml = (profile.itemVariaveis||[]).map(function(v){
    if(v.tipo === 'checkbox'){
      var checked = (valores && valores[v.chave]!==undefined) ? !!valores[v.chave] : !!v.valorPadrao;
      return '<div class="field field-checkbox"><label class="checkbox-field"><input type="checkbox" class="item-val item-val-checkbox" data-chave="'+v.chave+'"'+(checked?' checked':'')+'> '+escapeHtml(v.rotulo)+'</label></div>';
    }
    var val = (valores && valores[v.chave]!==undefined) ? numeroParaFormulario(valores[v.chave]) : '';
    if(v.calculado){
      return '<div class="field field-calculado"><label>'+escapeHtml(v.rotulo)+' <span class="hint">(calculado)</span></label><input type="text" inputmode="decimal" class="item-val" data-chave="'+v.chave+'" value="'+val+'" placeholder="calculado ao clicar em Calcular" readonly title="Calculado automaticamente pelo sistema"></div>';
    }
    return '<div class="field"><label>'+escapeHtml(v.rotulo)+'</label><input type="text" inputmode="decimal" class="item-val" data-chave="'+v.chave+'" value="'+val+'" placeholder="0,00"></div>';
  }).join('');
  return '<div class="ponto-row" data-ponto-id="'+rid+'">' +
    '<div class="field f-nome"><label>Ponto</label><input type="text" class="item-nome" value="'+escapeHtml(nome||'')+'" placeholder="Ex.: Casa"></div>' +
    '<div class="field f-nome"><label>UC (unidade consumidora)</label><input type="text" class="item-uc" value="'+escapeHtml(uc||'')+'" placeholder="Ex.: 12345678"></div>' +
    fieldsHtml +
    '<button type="button" class="rm-btn" data-action="remove-ponto" data-id="'+rid+'" title="Remover ponto">✕</button>' +
  '</div>';
}
function addPontoRow(){
  var wrap = document.getElementById('pontos-container');
  var c = selectedClient(); var profile = getProfile(c.profileId);
  if(!wrap || !profile) return;
  wrap.insertAdjacentHTML('beforeend', itemInputRowHtml(profile, '', '', null));
}
function removePontoRow(id){
  var wrap = document.getElementById('pontos-container');
  if(!wrap) return;
  var rows = wrap.querySelectorAll('.ponto-row');
  if(rows.length <= 1){ toast('É preciso manter ao menos um ponto de consumo.'); return; }
  var row = wrap.querySelector('.ponto-row[data-ponto-id="' + id + '"]');
  if(row) row.remove();
}

function pontosPadraoDoCliente(client){
  if(client.pontosPadrao && client.pontosPadrao.length) return client.pontosPadrao;
  if(client.itensNomes && client.itensNomes.length){
    return client.itensNomes.map(function(n){ return { nome: n, uc: '' }; });
  }
  return [{ nome: 'Ponto 1', uc: '' }];
}
/* Tarifas por competência: extensão de configuração, fórmulas financeiras 1.06 preservadas. */
function validarVigenciasTarifarias(rows, profile){
  if(!Array.isArray(rows))return 'A programação de tarifas é inválida.';
  var datas={},fixos=(profile.variaveis || []).filter(function(v){return v.categoria==='fixo';});
  for(var i=0;i<rows.length;i++){
    var r=rows[i];
    if(!r || typeof r!=='object')return 'Há uma tarifa programada inválida.';
    if(r.perfilId!==profile.id)continue;
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.inicio || '') || !referenciaPeriodo(r.inicio))return 'Informe o mês de início de cada tarifa programada.';
    if(datas[r.inicio])return 'Use somente uma programação por mês para o mesmo perfil.';
    datas[r.inicio]=true;
    if(typeof r.confirmada!=='boolean')return 'Confira a confirmação da tarifa programada.';
    if(!r.valores || typeof r.valores!=='object' || Array.isArray(r.valores))return 'Confira os valores da tarifa programada.';
    var keys=Object.keys(r.valores);
    if(!keys.length)return 'Informe pelo menos um valor na tarifa programada.';
    for(var j=0;j<keys.length;j++){
      var k=keys[j],n=r.valores[k];
      if(!fixos.some(function(v){return v.chave===k;}) || typeof n!=='number' || !Number.isFinite(n))return 'Há um valor inválido ou incompatível com o perfil na programação.';
      if((k==='precoBase' || k==='taxaBandeira') && n<0)return 'Tarifas de energia e bandeira não podem ser negativas.';
      if(k==='desconto' && (n<0 || n>1))return 'Use desconto entre 0 e 1 (ex.: 0,20 para 20%).';
    }
  }
  return '';
}
function resolverTarifasPeriodo(client, profile, referencia){
  var valores={};
  (profile.variaveis || []).filter(function(v){return v.categoria==='fixo';}).forEach(function(v){
    var override=client.overridesFixos ? client.overridesFixos[v.chave] : undefined;
    valores[v.chave]=(override!==undefined && override!==null)?override:v.valorPadrao;
  });
  var rows=client.vigenciasTarifarias===undefined?[]:client.vigenciasTarifarias;
  var erro=validarVigenciasTarifarias(rows,profile),ref=referenciaPeriodo(referencia),aplicadas=[];
  if(erro)return {valores:valores,erro:erro,aplicadas:aplicadas};
  if(!ref && rows.some(function(r){return r.perfilId===profile.id;}))return {valores:valores,erro:'Confira o mês e ano antes de aplicar as tarifas programadas.',aplicadas:aplicadas};
  var periodo=ref ? ref.inicio.slice(0,7) : '';
  rows.filter(function(r){return r.perfilId===profile.id && r.confirmada && r.inicio<=periodo;}).slice().sort(function(a,b){return a.inicio.localeCompare(b.inicio);}).forEach(function(r){
    Object.keys(r.valores).forEach(function(k){valores[k]=r.valores[k];});
    aplicadas.push(copiarDados(r));
  });
  return {valores:valores,erro:'',aplicadas:aplicadas,referencia:referencia};
}
function vigenciaTarifariaLinhaHtml(profile, r){
  r=r || {id:uid(),perfilId:profile.id,inicio:'',valores:{},confirmada:false,observacao:''};
  var p=getProfile(r.perfilId) || profile;
  var campos=(p.variaveis || []).filter(function(v){return v.categoria==='fixo';}).map(function(v){
    return '<div class="field"><label>'+escapeHtml(v.rotulo)+'</label><input type="text" inputmode="decimal" class="vigencia-valor" data-chave="'+escapeHtml(v.chave)+'" value="'+escapeHtml(numeroParaFormulario(r.valores[v.chave]))+'" placeholder="Manter valor anterior"></div>';
  }).join('');
  return '<fieldset class="vigencia-linha" data-id="'+escapeHtml(r.id || uid())+'" data-perfil="'+escapeHtml(r.perfilId)+'"><legend>Tarifas por período</legend><p class="hint">Perfil: '+escapeHtml(p.nome)+'</p><div class="field"><label>Aplicar a partir de</label><input type="month" class="vigencia-inicio" aria-label="Mês de início da tarifa" value="'+escapeHtml(r.inicio)+'"></div>'+campos+'<div class="field"><label>Origem / comprovante / observação</label><input type="text" class="vigencia-origem" value="'+escapeHtml(r.observacao || '')+'" placeholder="Ex.: resolução tarifária ou fatura conferida"></div><label class="checkbox-field"><input type="checkbox" class="vigencia-confirmada"'+(r.confirmada?' checked':'')+'> Valores conferidos: aplicar a partir deste mês</label><button type="button" class="btn btn-sm vigencia-remover">Remover programação</button></fieldset>';
}
function vigenciasTarifariasHtml(profile,client){
  return '<details class="panel" id="m-vigencias"><summary>Tarifas por período (opcional)</summary><p class="hint">A preparação para 2027 não cria tarifas, impostos ou dados de geração. Nenhuma previsão é aplicada por conta própria. Programe somente alterações necessárias e comprovadas: os valores entram no cálculo apenas após sua confirmação e no mês de referência indicado. Campos vazios mantêm o valor anterior. Desconto em decimal: 0,20 = 20%. Fio B e tributos da conta não são multiplicados novamente.</p><div id="m-vigencias-lista">'+((client && client.vigenciasTarifarias) || []).map(function(r){return vigenciaTarifariaLinhaHtml(profile,r);}).join('')+'</div><button type="button" class="btn" id="m-vigencia-adicionar">Programar alteração de tarifas</button></details>';
}
function configurarVigenciasModal(){
  var host=document.getElementById('m-vigencias');if(!host)return;
  host.addEventListener('click',function(e){
    if(e.target.closest('#m-vigencia-adicionar')){
      var p=getProfile(document.getElementById('m-profile').value);
      if(!p){faltaCampo('#m-profile','Escolha um perfil antes de programar tarifas.');return;}
      document.getElementById('m-vigencias-lista').insertAdjacentHTML('beforeend',vigenciaTarifariaLinhaHtml(p));
    }
    var remover=e.target.closest('.vigencia-remover');if(remover)remover.closest('.vigencia-linha').remove();
  });
}
function lerVigenciasModal(){
  var rows=[],erro='';
  document.querySelectorAll('.vigencia-linha').forEach(function(el){
    var valores={};
    el.querySelectorAll('.vigencia-valor').forEach(function(inp){
      if(!inp.value.trim())return;
      var n=numeroDigitado(inp.value);if(n===null)erro='Use valores numéricos válidos nas tarifas programadas.';else valores[inp.dataset.chave]=n;
    });
    var row={id:el.dataset.id,perfilId:el.dataset.perfil,inicio:el.querySelector('.vigencia-inicio').value,valores:valores,confirmada:el.querySelector('.vigencia-confirmada').checked,observacao:el.querySelector('.vigencia-origem').value.trim()};
    var p=getProfile(row.perfilId);if(!p)erro='O perfil da tarifa programada não existe. Confira a programação.';
    rows.push(row);
  });
  state.profiles.forEach(function(p){erro=erro || validarVigenciasTarifarias(rows,p);});
  return {rows:rows,erro:erro};
}
function registroTarifarioHtml(d){
  var m=d.vigenciaTarifaria;if(!m)return '';
  return '<details class="panel"><summary>Conferência das tarifas do período</summary><p class="hint">Tarifas aplicadas a '+escapeHtml(m.referencia)+'. Fórmulas '+escapeHtml(d.versaoCalculo)+' preservadas.</p>'+m.aplicadas.map(function(r){return '<p class="hint">Vigência '+escapeHtml(r.inicio)+' · '+escapeHtml(r.observacao || 'Valores conferidos no cadastro')+'</p>';}).join('')+'<p class="hint">O histórico guarda os valores e a programação usados nesta fatura. Alterar o cadastro não recalcula documentos salvos.</p></details>';
}
function conferirTributosConta(texto){
  var linhas=String(texto || '').split(/\r?\n/),seen={},out=[];
  linhas.forEach(function(l){
    if(!/\b(?:CBS|IBS|ICMS|PIS|COFINS)\b/i.test(l))return;
    var s=l.trim();if(s && !seen[s] && out.length<20){seen[s]=true;out.push(s.slice(0,1000));}
  });
  return out;
}
function tributosConferenciaHtml(linhas){
  if(!linhas || !linhas.length)return '';
  return '<details class="panel"><summary>Tributos da conta — conferência</summary><p class="hint">Trechos identificados no PDF para conferência. Não criam cobranças nem ativam impostos de 2027. Podem já estar incluídos nos preços ou no total da conta; não são adicionados automaticamente. Confira a base e o repasse antes de lançar novos encargos.</p>'+linhas.map(function(l){return '<p class="hint">'+escapeHtml(l)+'</p>';}).join('')+'</details>';
}

function fixosEfetivos(client, profile, referencia){
  return resolverTarifasPeriodo(client,profile,referencia || getReferenciaAtual()).valores;
}

/* Dois caminhos de entrada, usando os mesmos campos e as mesmas fórmulas. */
var modoLancamentoFormulario='manual';
function modoLancamentoHtml(){
  return '<fieldset id="lancamento-escolha"><legend>Como vai lançar este mês?</legend><div class="modo-abas" role="group" aria-label="Forma de lançamento"><button type="button" class="modo-aba" data-action="modo-lancamento" data-modo="fatura">Com a fatura (PDF)</button><button type="button" class="modo-aba" data-action="modo-lancamento" data-modo="manual">Digitar os dados</button></div><div class="field" hidden><label for="lancamento-modo">Forma de lançamento</label><select id="lancamento-modo"><option value="manual">Lançamento manual</option><option value="fatura">Importar fatura da Equatorial</option></select></div><p class="hint" id="lancamento-orientacao"></p></fieldset>';
}
function organizarLancamento(){
  var col=document.querySelector('.quote-form-col'),c=selectedClient(),p=c && getProfile(c.profileId);if(!col || !p)return;
  var referencia=Array.from(col.querySelectorAll('fieldset')).find(function(f){return f.querySelector('legend') && f.querySelector('legend').textContent==='Referência';});
  var importar=document.getElementById('importacao-equatorial');if(referencia && importar)col.insertBefore(referencia,importar);
  function recolher(field,id,title){if(!field || document.getElementById(id))return;var d=document.createElement('details');d.id=id;d.className='panel';var s=document.createElement('summary');s.textContent=title;field.before(d);d.append(s,field);}
  var fields=Array.from(col.querySelectorAll('fieldset'));
  fields.forEach(function(f){var legend=f.querySelector('legend'),name=legend && legend.textContent;
    if(name==='Dados do mês' || name==='Dados compartilhados do mês')recolher(f,'lancamento-dados','Dados da conta — conferir ou ajustar');
    if(name==='Pontos de consumo')recolher(f,'lancamento-pontos','Pontos de consumo — escolher o principal e conferir UCs');
    if(name==='Consumo real')recolher(f,'lancamento-consumo','Conferência do consumo');
    if(name==='Observações / Adendo (entra no documento do cliente)')recolher(f,'lancamento-observacoes','Observações para o cliente');
  });
  /* 1.10.77 (pedido do usuário: tela mais simples, sobretudo para quem começa): o que muda o valor da fatura fica
     num quadro sempre aberto logo acima do botão Calcular. Só a organização muda; campos, fórmulas e eventos são os mesmos. */
  if(!document.getElementById('lancamento-checagem')){
    var quadro=document.createElement('fieldset');quadro.id='lancamento-checagem';
    quadro.innerHTML='<legend>Antes de calcular, confira</legend>'+
      '<p id="lancamento-avisos" role="status" aria-live="polite"></p><p id="saldo-alerta-topo" role="status" aria-live="polite" hidden></p>'+
      '<div id="chk-avisos-leitura" hidden></div><p id="chk-ajuste" hidden></p>'+
      '<div class="chk-bloco" id="chk-usinas" hidden><h3>Energia de mais de uma usina</h3><p class="hint">Confira o que entra na cobrança. Para mudar, escolha aqui.</p><div id="chk-usinas-corpo"></div></div>'+
      '<div class="chk-bloco" id="chk-modo" hidden><h3 id="chk-modo-titulo">Como cobrar a energia deste cliente</h3><div class="chk-opcoes" role="radiogroup" aria-labelledby="chk-modo-titulo"><label><input type="radio" name="chk-modo" value="consumido"> Pelo consumido (compensado; saldo cobrado quando usado)</label><label><input type="radio" name="chk-modo" value="enviado"> Pelo enviado no mês (inclui a sobra; saldo usado não é cobrado de novo)</label></div><p class="hint">Fica salvo no cadastro do cliente e pode ser trocado quando quiser, aqui ou em Editar cliente.</p></div>'+
      '<div class="chk-bloco"><h3>Saldo de energia</h3><dl class="chk-saldo" id="chk-saldo"></dl></div>'+
      '<div class="chk-bloco" id="chk-cobrar" hidden><h3 id="chk-cobrar-titulo">Cobrar o saldo usado neste mês?</h3>'+
        '<div class="chk-opcoes" role="radiogroup" aria-labelledby="chk-cobrar-titulo"><label><input type="radio" name="chk-cobrar" value="sim"> Sim, cobrar agora</label><label><input type="radio" name="chk-cobrar" value="nao"> Não cobrar (já foi cobrado antes ou não é saldo deste cliente)</label></div>'+
        '<p class="hint" id="lancamento-saldo-explicacao" role="status"></p><div id="lancamento-condicao-saldo" hidden></div></div>'+
      '<div class="chk-bloco"><h3>Preço aplicado</h3><p class="hint" id="lancamento-tarifas"></p><div id="chk-fixos"></div></div>';
    var check=col.querySelector('.in-mensal[data-chave="saldoCobreNegativo"],.in-mensal[data-chave="saldoJaCobrado"]');
    if(check){quadro.querySelector('#lancamento-condicao-saldo').append(check.closest('.field'));quadro.querySelector('#chk-cobrar').hidden=false;}
    var botoes=col.querySelector(':scope > .btn-row');if(botoes)botoes.before(quadro);else col.append(quadro);
  }
  var consumoBase=col.querySelector('[data-chave="consumoTotal"]');if(consumoBase && p.possuiItensMultiplos){var label=consumoBase.closest('.field').querySelector('label');if(label)label.textContent='Base de consumo do modelo de rateio (kWh)';}
  var variacao=col.querySelector('.in-mensal[data-chave="saldoDelta"]');if(variacao){var rotulo=variacao.closest('.field').querySelector('label');if(rotulo)rotulo.textContent=p.possuiItensMultiplos?'Compensação menos injeção do ciclo (kWh)':perfilConsumoGD1(p)?'Variação na conta (kWh): negativo = uso de saldo':'Injeção do ciclo menos compensação (kWh)';}
  var seletor=document.getElementById('lancamento-modo');if(seletor)seletor.value=modoLancamentoFormulario;
  /* 1.10.53 (pedido do usuário: só a organização da tela, sem mexer no cálculo): lançar → dados do mês → saldo →
     conferências → valores fixos → observações. Os blocos só mudam de lugar. */
  var dadosBloco=document.getElementById('lancamento-dados'),pontosBloco=document.getElementById('lancamento-pontos');
  var depoisDe=document.getElementById('gd2-geracao-dados')||document.getElementById('importacao-equatorial')||referencia;
  if(dadosBloco && depoisDe && depoisDe.parentNode===col){depoisDe.after(dadosBloco);if(pontosBloco)dadosBloco.after(pontosBloco);}
  var fixosBloco=document.getElementById('fixos-lancamento'),obsBloco=document.getElementById('lancamento-observacoes');fixosBloco=fixosBloco && fixosBloco.closest('details');
  var chkFixos=document.getElementById('chk-fixos');
  if(fixosBloco && chkFixos && !chkFixos.contains(fixosBloco)){fixosBloco.removeAttribute('style');fixosBloco.className='chk-mais';var sf=fixosBloco.querySelector('summary');if(sf){sf.removeAttribute('style');sf.textContent='Ver todos os valores do contrato';}chkFixos.append(fixosBloco);}
  var saldoField=document.getElementById('saldo-dados');
  if(saldoField && !document.getElementById('saldo-avancado')){
    var avancado=document.createElement('details');avancado.id='saldo-avancado';avancado.className='panel';avancado.innerHTML='<summary>Opções avançadas do saldo <span class="hint">(créditos novos, histórico e correções; raramente usadas)</span></summary>';
    ['saldo-creditos-detalhes','saldo-rastreio','saldo-ajustes'].forEach(function(id){var el=document.getElementById(id);if(el)avancado.append(el);});
    saldoField.append(avancado);
    var dicaSaldo=saldoField.querySelector(':scope > p.hint');if(dicaSaldo && /Confira o saldo inicial/.test(dicaSaldo.textContent))dicaSaldo.remove();
  }
  var ajusteCampo=document.getElementById('f-ajuste');ajusteCampo=ajusteCampo && ajusteCampo.closest('.field');
  var obsField=obsBloco && obsBloco.querySelector('fieldset');
  if(ajusteCampo && obsField && !obsField.contains(ajusteCampo)){obsField.prepend(ajusteCampo);var so=obsBloco.querySelector('summary');if(so)so.textContent='Ajuste em R$ e observações para o cliente (opcional)';}
  var consumoDet=document.getElementById('lancamento-consumo');if(consumoDet){var sc=consumoDet.querySelector('summary');if(sc)sc.textContent='Conferência do consumo (aparece depois de calcular)';}
  /* Ordem final: dados da conta → saldo → conferência do consumo → ajuste/observações → quadro → Calcular. */
  var quadroFim=document.getElementById('lancamento-checagem'),botoesFim=col.querySelector(':scope > .btn-row');
  if(quadroFim && botoesFim){['lancamento-consumo','lancamento-observacoes'].forEach(function(id){var el=document.getElementById(id);if(el && el.parentNode===col)botoesFim.before(el);});botoesFim.before(quadroFim);}
  /* Depois de editar o cliente: aviso com o botão de sempre para refazer a fatura do mês com os dados novos. */
  if(avisoClienteEditado && c && avisoClienteEditado===c.id && !document.getElementById('aviso-cliente-editado')){
    var aviso=document.createElement('div');aviso.id='aviso-cliente-editado';aviso.className='aviso-cliente-editado';aviso.setAttribute('role','status');
    var qAtualizar=faturaParaAtualizar(c.id);
    aviso.innerHTML=qAtualizar
      ?'<p><strong>Dados do cliente atualizados.</strong> Atualize a fatura de '+escapeHtml(qAtualizar.referencia||'')+' com os dados novos, sem importar a fatura de novo. Você confere antes e depois antes de salvar.</p><button type="button" class="btn btn-primary" data-action="atualizar-fatura" data-id="'+escapeHtml(qAtualizar.id)+'">Atualizar fatura de '+escapeHtml(qAtualizar.referencia||'')+'</button>'
      :'<p><strong>Dados do cliente atualizados.</strong> Para a fatura do mês usar os dados novos, calcule de novo: a fatura do mesmo mês é substituída no histórico, sem duplicar.</p><button type="button" class="btn btn-primary" data-action="calcular">Calcular orçamento agora</button>';
    col.prepend(aviso);
  }
  avisoClienteEditado=null;
  atualizarModoLancamento();
}
var avisoClienteEditado=null;
function atualizarModoLancamento(){
  renderExcedenteRecebido();
  var pdf=modoLancamentoFormulario==='fatura',importar=document.getElementById('importacao-equatorial');if(importar)importar.hidden=!pdf;
  var dados=document.getElementById('lancamento-dados');if(dados){dados.open=!pdf;var summary=dados.querySelector('summary');if(summary){summary.hidden=!pdf;summary.textContent=importacaoFormulario?'Dados da conta (preenchidos pela fatura) — ver ou ajustar':'Dados da conta — ver ou ajustar';}}
  document.querySelectorAll('[data-action="modo-lancamento"]').forEach(function(b){var ativo=b.dataset.modo===(pdf?'fatura':'manual');b.classList.toggle('ativo',ativo);b.setAttribute('aria-pressed',ativo?'true':'false');});
  var c0=selectedClient(),p0=c0 && getProfile(c0.profileId),dica=document.getElementById('lancamento-orientacao');if(dica)dica.textContent=pdf?'1. Leia a fatura e aplique os dados. 2. Confira o quadro "Antes de calcular". 3. Calcule.'+(p0 && !perfilConsumoGD1(p0)?' No GD2, informe também a geração do APsystems.':''):'1. Digite os dados do mês. 2. Confira o quadro "Antes de calcular". 3. Calcule.';
  var c=selectedClient(),p=c && getProfile(c.profileId),button=document.querySelector('[data-action="variacao-conta-gd2"]');if(button){button.hidden=!pdf && !(p && p.possuiItensMultiplos);button.textContent=pdf?'Aplicar geração ao modelo GD2':'Copiar geração para a base do rateio';}
  atualizarResumoLancamento();
}
/* 1.10.48 (pedido do usuário): no GD1, o preço do kWh e a bandeira do mês vêm da fatura importada e conferida.
   Valem só para o mês e a UC da fatura; o cadastro do cliente não muda. GD2 continua com os valores do cadastro. */
function tarifasDaFaturaAtivas(c,p,referencia){var m=importacaoFormulario;if(!m || !m.tarifasFatura || !p || !perfilConsumoGD1(p))return null;if(m.referencia!==referencia || m.identidade!==identidadeSaldoFormulario())return null;return m.tarifasFatura;}
function atualizarResumoLancamento(){
  atualizarPendenciasLancamento();
  var c=selectedClient(),p=c && getProfile(c.profileId),host=document.getElementById('lancamento-tarifas');if(!p || !host)return;
  var tarifasPeriodo=resolverTarifasPeriodo(c,p,getReferenciaAtual()),tf=tarifasDaFaturaAtivas(c,p,getReferenciaAtual());
  var fixos=tf?Object.assign({},tarifasPeriodo.valores,tf):Object.assign({},tarifasPeriodo.valores),dm=tarifasDoFormulario(),doMes=false;
  Object.keys(dm).forEach(function(k){if(isFinite(dm[k]) && dm[k]>=0){fixos[k]=dm[k];doMes=true;}});
  var preco=(fixos.precoBase || 0)*(1-(fixos.desconto || 0))+(fixos.taxaBandeira || 0);
  host.textContent=(doMes?'Tarifas do mês (em Dados da conta): energia R$ ':'Tarifas do cadastro: energia R$ ')+Number(fixos.precoBase || 0).toLocaleString('pt-BR',{minimumFractionDigits:6,maximumFractionDigits:6})+'/kWh; bandeira R$ '+Number(fixos.taxaBandeira || 0).toLocaleString('pt-BR',{minimumFractionDigits:6,maximumFractionDigits:6})+'/kWh; desconto '+fmtNum((fixos.desconto || 0)*100,2)+'%. Valor com desconto R$ '+Number(preco).toLocaleString('pt-BR',{minimumFractionDigits:6,maximumFractionDigits:6})+'/kWh (a bandeira não recebe desconto). Preço e bandeira mudam em Dados da conta; o desconto, em Editar dados do cliente.';
  if(tarifasPeriodo.aplicadas.length)host.textContent+=' Programação conferida aplicada desde '+tarifasPeriodo.aplicadas[tarifasPeriodo.aplicadas.length-1].inicio+'.';
  if(tarifasPeriodo.erro)host.textContent='Confira a programação de tarifas: '+tarifasPeriodo.erro;
  if(tf && !doMes)host.textContent='Tarifas da fatura de '+getReferenciaAtual()+' (lidas e conferidas na importação): energia R$ '+Number(fixos.precoBase || 0).toLocaleString('pt-BR',{minimumFractionDigits:6,maximumFractionDigits:6})+'/kWh; bandeira R$ '+Number(fixos.taxaBandeira || 0).toLocaleString('pt-BR',{minimumFractionDigits:6,maximumFractionDigits:6})+'/kWh; desconto '+fmtNum((fixos.desconto || 0)*100,2)+'%. Valem só para este mês; o cadastro do cliente não muda.';
  var lista=document.getElementById('fixos-lancamento');if(lista)lista.innerHTML=Object.keys(fixos).map(function(k){var def=p.variaveis.find(function(v){return v.chave===k;});return '<div class="breakdown-row"><span class="lbl">'+escapeHtml(apresentacaoCampoFatura(def,p,null).rotulo)+'</span><span class="val tabular">'+formatarValorFatura(fixos[k],apresentacaoCampoFatura(def,p,null).formato,true)+'</span></div>';}).join('');
  var el=document.getElementById('lancamento-saldo-explicacao');if(!el)return;
  var v=readMensaisFromForm(),uso=p.distribuicaoAutomaticaPontos?Math.max(0,(v.energiaAtiva || 0)+(v.consumoTotal || 0)-(v.injecaoNaConta || 0)-(v.injecaoTotal || 0)):Math.max(0,-(v.saldoDelta || 0));
  if(p.distribuicaoAutomaticaPontos && importacaoFormulario && document.getElementById('gd2-geracao-base') && document.getElementById('gd2-geracao-base').checked){uso=Math.max(0,(v.energiaAtiva || 0)-(v.injecaoNaConta || 0));}
  var ja=!!(v.saldoCobreNegativo || v.saldoJaCobrado),enviado=clienteCobraEnviado(selectedClient(),p);
  var blocoModo=document.getElementById('chk-modo');
  if(blocoModo){blocoModo.hidden=!clienteCobraEnviado({modoCobranca:'enviado'},p);blocoModo.querySelectorAll('input[name="chk-modo"]').forEach(function(r){r.checked=r.value===(enviado?'enviado':'consumido');});}
  var opcoesCobrar=document.querySelector('#chk-cobrar .chk-opcoes'),tituloCobrar=document.getElementById('chk-cobrar-titulo');
  if(opcoesCobrar)opcoesCobrar.hidden=enviado;
  if(tituloCobrar)tituloCobrar.textContent=enviado?'Cliente cobrado pelo enviado':'Cobrar o saldo usado neste mês?';
  if(enviado){var sobra=Math.max(0,v.saldoDelta || 0);el.textContent='Este cliente paga toda a energia enviada no mês ('+fmtKwh(v.injecaoTotal || 0)+')'+(sobra>0?', inclusive os '+fmtKwh(sobra)+' que sobraram e vão para o saldo':'')+'. '+(uso>0?'Os '+fmtKwh(uso)+' de saldo usados não entram de novo.':'Saldo usado nunca é cobrado de novo.')+' Para mudar, use "Como cobrar a energia deste cliente" acima.';atualizarQuadroChecagem(uso,true);return;}
  el.textContent=uso>0?(ja?'Os '+fmtKwh(uso)+' usados não entram na cobrança deste mês.':'Os '+fmtKwh(uso)+' usados entram na cobrança deste mês.')+(p.distribuicaoAutomaticaPontos && ja?' Redução automática no cálculo: '+fmtBRL(uso*preco)+'.':''):'Neste mês não há saldo usado (ou faltam dados). A escolha só muda o valor quando há uso de saldo. A fatura da Equatorial não informa se o saldo já foi cobrado.';
  atualizarQuadroChecagem(uso,ja);
}
/* Quadro "Antes de calcular" (1.10.77): mostra os números do saldo e repete a caixa "já cobrado" como pergunta Sim/Não.
   A caixa original continua sendo o dado salvo e usado pela fórmula; os botões só a marcam ou desmarcam. */
function atualizarQuadroChecagem(uso,ja){
  var lista=document.getElementById('chk-saldo');if(!lista)return;
  var blocoUsinas=document.getElementById('chk-usinas'),mi=importacaoFormulario,fontesQ=mi && mi.referencia===getReferenciaAtual() && mi.fontesInjecao && mi.fontesInjecao.length>1?mi.fontesInjecao:null;
  if(blocoUsinas){blocoUsinas.hidden=!fontesQ;var corpo=document.getElementById('chk-usinas-corpo');
    if(corpo){if(!fontesQ){corpo.innerHTML='';corpo.dataset.ucs='';}else{
      var fq=fontesComEscolha(fontesQ),compQ=mi.camposConferidos && mi.camposConferidos.compensadoKwh,ucs=fq.map(function(f){return f.uc;}).join('|');
      /* Revisão 1.10.81 (M1): mesma tabela: só marca as opções e troca os totais, sem perder o foco do teclado. */
      if(corpo.dataset.ucs===ucs && corpo.querySelector('[data-usinas-totais]')){fq.forEach(function(f,i){corpo.querySelectorAll('input[name="chk-usina-'+i+'"]').forEach(function(r){r.checked=(r.value==='sim')===(f.cobrar===true) && (f.cobrar===true || f.cobrar===false);});});corpo.querySelector('[data-usinas-totais]').innerHTML=usinasTotaisHtml(fq,compQ);}
      else{corpo.innerHTML=usinasCobrancaHtml(fq,compQ,'chk-usina');corpo.dataset.ucs=ucs;}}}}
  var d=lerEnergiaDocumento(),kwh=function(x){return x===null || x===undefined || !isFinite(x)?'—':fmtKwh(x);};
  /* Mesma conta de conciliarSaldoConfirmado: uso conferido (se informado) e créditos novos confirmados. */
  if(d.saldoUtilizadoKwh!==null && isFinite(d.saldoUtilizadoKwh))uso=d.saldoUtilizadoKwh;
  var novos=d.creditoNovoKwh!==null && isFinite(d.creditoNovoKwh)?d.creditoNovoKwh:0;
  var calc=d.saldoDisponivelKwh!==null && isFinite(d.saldoDisponivelKwh)?Math.max(0,d.saldoDisponivelKwh-uso)+novos:null;
  /* Com o saldo da Equatorial conferido (caixa marcada), é ele que segue para o próximo mês, como no cálculo. */
  var conf=document.getElementById('confirmar-saldo-conta'),usaConta=conf && conf.checked && d.saldoFinalContaKwh!==null && isFinite(d.saldoFinalContaKwh);
  var linhas=[['Saldo do mês anterior',kwh(d.saldoDisponivelKwh)],['Usado neste mês',kwh(uso)]];if(novos)linhas.push(['Créditos novos confirmados',kwh(novos)]);linhas.push(['Fica para o próximo mês',usaConta?kwh(d.saldoFinalContaKwh)+' (Equatorial)':kwh(calc)]);
  if(usaConta && calc!==null && Math.abs(calc-d.saldoFinalContaKwh)>0.5)linhas.push(['Pelo cálculo seria',kwh(calc)+': confira']);
  lista.innerHTML=linhas.map(function(l){return '<div><dt>'+escapeHtml(l[0])+'</dt><dd class="tabular">'+escapeHtml(l[1])+'</dd></div>';}).join('');
  document.querySelectorAll('input[name="chk-cobrar"]').forEach(function(r){r.checked=(r.value==='nao')===ja;});
  var titulo=document.getElementById('chk-cobrar-titulo'),opc=typeof document.querySelector==='function'?document.querySelector('#chk-cobrar .chk-opcoes'):null;if(titulo)titulo.textContent=opc && opc.hidden?'Saldo usado: já entra na cobrança pelo enviado':uso>0?'Cobrar os '+fmtKwh(uso)+' de saldo usados neste mês?':'Cobrar o saldo usado neste mês?';
  var ajEl=document.getElementById('f-ajuste'),obsEl=document.getElementById('f-observacoes'),aj=ajEl && ajEl.value.trim()?parseNumBR(ajEl.value):0,linhaAj=document.getElementById('chk-ajuste');
  if((ajEl && ajEl.value.trim()) || (obsEl && obsEl.value.trim())){var bo=document.getElementById('lancamento-observacoes');if(bo && !bo.open)bo.open=true;}
  if(linhaAj){linhaAj.hidden=!aj;linhaAj.textContent=aj?'Ajuste do mês: '+fmtBRL(Math.abs(aj))+(aj>0?' de desconto no valor final.':' acrescentado ao valor final.')+' Confira em "Ajuste em R$ e observações".':'';}
  var host=document.getElementById('chk-avisos-leitura'),m=importacaoFormulario,av=m && m.referencia===getReferenciaAtual() && m.avisosLeitura || [];
  if(host){host.hidden=!av.length;host.innerHTML=av.length?'<strong>A leitura da fatura deixou '+(av.length===1?'1 aviso':av.length+' avisos')+':</strong><ul>'+av.map(function(a){return '<li>'+escapeHtml(a)+(/Somado à injeção do mês/.test(a)?(m.fontesInjecao && m.fontesInjecao.length>1?' <b>Escolha abaixo, em "Energia de mais de uma usina", se cada usina entra na cobrança.</b>':' <b>Se essa energia não pertence a este contrato, ajuste "Geração/injeção do ciclo" em Dados da conta.</b>'):/GERAÇÃO CICLO/.test(a)?' <b>Se essa energia não é saldo deste cliente, escolha "Não cobrar" abaixo.</b>':'')+'</li>';}).join('')+'</ul>':'';}
}

function renderNovoOrcamento(){
  var container = document.getElementById('tab-content');
  var c = selectedClient();
  if(leituraEquatorial || leituraPreparando)cancelarLeituraConta();
  importacaoEquatorial=null;
  if(!c){
    container.innerHTML = '<div class="empty-state"><p>Você ainda não tem nenhum cliente cadastrado.</p><button class="btn btn-primary" data-action="new-client">Cadastrar primeiro cliente</button></div>';
    return;
  }
  var profile = getProfile(c.profileId);
  if(!profile){
    container.innerHTML = '<div class="empty-state"><p>O perfil de faturamento vinculado a este cliente não existe mais.</p><button class="btn btn-primary" data-action="edit-client" data-id="'+c.id+'">Escolher outro perfil</button></div>';
    return;
  }

  var fixos = fixosEfetivos(c, profile);
  var fixosHtml = Object.keys(fixos).map(function(chave){
    var def = profile.variaveis.find(function(v){ return v.chave === chave; });
    return '<div class="breakdown-row"><span class="lbl">' + escapeHtml(apresentacaoCampoFatura(def,profile,null).rotulo) + '</span><span class="val tabular">' + formatarValorFatura(fixos[chave],apresentacaoCampoFatura(def,profile,null).formato,true) + '</span></div>';
  }).join('');

  var mensalVars = (profile.variaveis||[]).filter(function(v){ return v.categoria === 'mensal'; });
  var camposComuns =
    '<fieldset><legend>Referência</legend>' +
      '<div class="field-row">' +
        refFieldsHtml(refPadrao()) +
        '<div class="field"><label>Ajuste do mês (R$)</label><input type="text" inputmode="decimal" id="f-ajuste" value="" placeholder="0,00"><span class="hint">Reduz o valor final. Use negativo para acrescentar.</span></div>' +
      '</div>' +
    '</fieldset>' +
    '<details class="panel" style="cursor:pointer"><summary style="font-weight:600;cursor:pointer">Valores aplicados a este cliente (preço e bandeira do mês em "Dados da conta"; desconto em "Editar dados do cliente")</summary>' +
      '<div id="fixos-lancamento" style="margin-top:10px">' + (fixosHtml || '<span style="color:var(--ink-soft);font-size:13px">Este perfil não possui variáveis fixas.</span>') + '</div>' +
    '</details>';

  var camposAdendo =
    '<fieldset><legend>Observações / Adendo (entra no documento do cliente)</legend>' +
      '<div class="field"><textarea id="f-observacoes" placeholder="Ex.: aviso de manutenção, ajuste pontual, condição do mês..."></textarea></div>' +
    '</fieldset>';

  var mensalFieldHtml = function(v){
    if(v.tipo === 'checkbox'){
      return '<div class="field field-checkbox"><label class="checkbox-field"><input type="checkbox" class="in-mensal in-mensal-checkbox" data-chave="' + v.chave + '"' + (v.valorPadrao?' checked':'') + '> ' + escapeHtml(apresentacaoCampoFatura(v,profile,null).rotulo) + '</label></div>';
    }
    var gd1Ativa = perfilConsumoGD1(profile) && v.chave === 'energiaAtiva';
    return '<div class="field"><label>' + escapeHtml(apresentacaoCampoFatura(v,profile,null).rotulo) + '</label><input type="text" inputmode="decimal" class="in-mensal" data-chave="' + v.chave + '" value="" placeholder="0,00">' +
      (gd1Ativa ? '<span class="hint">Informe somente a parcela não compensada, sem somar o consumo solar. Ex.: 384 kWh compensados + 306 kWh não compensados = 690 kWh de consumo total; aqui entram 306.</span>' : '') + '</div>';
  };

  var varsSaldo = mensalVars.filter(function(v){ return /saldo/i.test(v.chave); });
  var gd2= !perfilConsumoGD1(profile);
  var varsDados = mensalVars.filter(function(v){ return !/saldo/i.test(v.chave) && !(gd2 && v.chave==='injecaoTotal'); });
  var geracaoVar=gd2 && mensalVars.find(function(v){return v.chave==='injecaoTotal';});
  var geracaoHtml=geracaoVar?'<fieldset id="gd2-geracao-dados"><legend>Geração da usina GD2</legend><p class="hint" id="gd2-periodo">Consulte a geração total no APsystems para as datas de leitura da fatura.</p><div id="gd2-geracao-auto" role="status"></div><div class="field"><label for="gd2-geracao">Geração total no período (kWh) — informar do APsystems</label><input type="text" inputmode="decimal" class="in-mensal" data-chave="injecaoTotal" id="gd2-geracao" placeholder="Informe a geração, sem somar créditos antigos"><span class="hint">Este valor vem do monitor da usina. A energia compensada e a injeção na rede da fatura são dados diferentes.</span></div><a href="https://apsystemsema.com/ema/index.action" target="_blank" rel="noopener noreferrer">Consultar APsystems</a>'+(profile.possuiItensMultiplos?'<label class="checkbox-field"><input type="checkbox" id="gd2-geracao-base" checked> Usar essa geração também no campo Consumo total do modelo de rateio existente</label>':'')+'<button type="button" class="btn" data-action="variacao-conta-gd2">Aplicar geração ao modelo GD2</button><p class="hint" id="gd2-apuracao" role="status"></p></fieldset>':'';
  var saldoHtml = saldoDocumentoCamposHtml(profile, varsSaldo.map(mensalFieldHtml).join(''));
  var tarifasHtml = tarifasDoMesCamposHtml(c, profile);

  var formHtml;
  if(!profile.possuiItensMultiplos){
    var camposMensaisHtml = varsDados.map(mensalFieldHtml).join('');
    formHtml = camposComuns +
      '<fieldset><legend>Dados do mês</legend>' +
        '<p class="hint" style="margin:-4px 0 12px">Dica: em qualquer campo, pode digitar uma soma direto, ex.: <code class="mono">45,20+12,30+8</code></p>' +
        tarifasHtml + camposMensaisHtml + '</fieldset>' +
      energiaDocumentoCamposHtml(profile) + camposAdendo + saldoHtml;
  } else {
    var pontosSeed = pontosPadraoDoCliente(c);
    var pontosHtml = pontosSeed.map(function(p){ return itemInputRowHtml(profile, p.nome, p.uc, null); }).join('');
    var camposCompartilhadosHtml = varsDados.map(mensalFieldHtml).join('');
    formHtml = camposComuns +
      ((camposCompartilhadosHtml || tarifasHtml) ? '<fieldset><legend>Dados compartilhados do mês</legend>' +
        '<p class="hint" style="margin:-4px 0 12px">Dica: em qualquer campo, pode digitar uma soma direto, ex.: <code class="mono">45,20+12,30+8</code></p>' +
        tarifasHtml + camposCompartilhadosHtml + '</fieldset>' : '') +
      '<fieldset><legend>Pontos de consumo</legend>' +
        '<div id="pontos-container">' + pontosHtml + '</div>' +
        '<button type="button" class="add-ponto-btn" data-action="add-ponto">+ Adicionar ponto</button>' +
      '</fieldset>' +
      energiaDocumentoCamposHtml(profile) + camposAdendo + saldoHtml;
  }

  container.innerHTML =
    '<header class="launch-heading"><div><h2>Lançamento do mês</h2><p>Preencha os dados, confira a cobrança e emita a fatura.</p></div><ol class="launch-steps" aria-label="Etapas do lançamento"><li><span>1</span> Dados</li><li><span>2</span> Conferência</li><li><span>3</span> Emissão</li></ol></header>' +
    '<div class="quote-grid">' +
      '<div class="quote-form-col">' + modoLancamentoHtml() + importacaoContaHtml() + geracaoHtml + formHtml +
        '<div class="btn-row"><button class="btn btn-primary" data-action="calcular">Calcular orçamento</button></div>' +
      '</div>' +
      '<div class="quote-preview-col" id="preview-col">' +
        '<div class="panel preview-empty"><span class="preview-symbol" aria-hidden="true"><svg class="igi" width="44" height="44" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.124#fatura"/></svg></span><h2>Sua fatura aparece aqui</h2><p>Preencha os dados e clique em <b>Calcular orçamento</b>. Depois, confira a prévia, salve no histórico e baixe o PDF.</p></div>' +
      '</div>' +
    '</div>';

  saldoContextoFormulario=null;importacaoFormulario=null;modoLancamentoFormulario='manual';
  restaurarRascunhoSeExistir(c, profile);
  if(!saldoContextoFormulario)atualizarSaldoAnterior(true);
  renderOrigemSaldo();renderPeriodoConta();organizarLancamento();
}

/* 1.10.72 (pedido do usuário): preço do kWh e bandeira do mês ficam em "Dados da conta — conferir ou ajustar" (GD1 e GD2).
   Vêm preenchidos com os da última fatura salva deste cliente (ou do cadastro antigo, se ainda não houver fatura);
   a fatura importada da Equatorial os substitui depois da conferência. O cálculo usa o que estiver nesses campos. */
function perfilTemTarifasDoMes(p){var ks=(p && p.variaveis || []).filter(function(v){return v.categoria==='fixo';}).map(function(v){return v.chave;});return TARIFAS_DO_MES.filter(function(k){return ks.indexOf(k)>=0;});}
function tarifaInicialDoMes(c,p,chave){
  var ult=state.quotes.filter(function(q){return q.clientId===c.id && q.fixosEntrada && typeof q.fixosEntrada[chave]==='number' && isFinite(q.fixosEntrada[chave]);}).sort(function(a,b){
    return chaveReferenciaOrdem(b.referencia)-chaveReferenciaOrdem(a.referencia) || String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||''));})[0];
  if(ult)return {valor:ult.fixosEntrada[chave],origem:'fatura de '+ult.referencia};
  var v;try{v=resolverTarifasPeriodo(c,p,refPadrao()).valores[chave];}catch(e){}
  return {valor:v,origem:'cadastro'};
}
function tarifasDoMesCamposHtml(c,p){
  var chaves=perfilTemTarifasDoMes(p);if(!chaves.length)return '';
  var rotulos={precoBase:'Preço do kWh cobrado (R$/kWh)',taxaBandeira:'Bandeira cobrada (R$/kWh)'},origem='';
  var campos=chaves.map(function(k){var t=tarifaInicialDoMes(c,p,k);origem=t.origem;
    return '<div class="field"><label for="tarifa-'+k+'">'+rotulos[k]+'</label><input type="text" inputmode="decimal" class="in-mensal in-tarifa" id="tarifa-'+k+'" data-chave="'+k+'" value="'+escapeHtml(numeroParaFormulario(t.valor))+'" placeholder="0,000000"></div>';}).join('');
  /* 1.10.74 (pedido do usuário): os dois campos entram direto na grade de 2 colunas de "Dados do mês", como os demais. */
  return campos+'<p class="hint tarifas-mes-hint" id="tarifas-mes-origem">Cobrança: kWh × (preço × (1 − desconto) + bandeira). Preenchidos com '+(origem==='cadastro'?'os valores do cadastro':'os da '+escapeHtml(origem))+'; a fatura importada substitui pelos do mês. Confira todo mês.</p>';
}
function tarifasDoFormulario(){
  var out={};if(typeof document==='undefined')return out;
  document.querySelectorAll('.in-tarifa').forEach(function(inp){out[inp.dataset.chave]=inp.value.trim()===''?NaN:parseNumBR(inp.value);});
  return out;
}
function readMensaisFromForm(){
  var out = {};
  document.querySelectorAll('.in-mensal').forEach(function(inp){
    out[inp.dataset.chave] = (inp.type === 'checkbox') ? (inp.checked ? 1 : 0) : parseNumBR(inp.value);
  });
  return out;
}
function readItemRows(){
  var rows = document.querySelectorAll('#pontos-container .ponto-row');
  var itens = [];
  rows.forEach(function(row){
    var nome = row.querySelector('.item-nome').value.trim() || 'Ponto';
    var ucEl = row.querySelector('.item-uc');
    var uc = ucEl ? ucEl.value.trim() : '';
    var valores = {};
    row.querySelectorAll('.item-val').forEach(function(inp){
      valores[inp.dataset.chave] = (inp.type === 'checkbox') ? (inp.checked ? 1 : 0) : parseNumBR(inp.value);
    });
    itens.push(Object.assign({nome: nome, uc: uc}, valores));
  });
  return itens;
}

/* ============================================================
   RASCUNHO AUTOMÁTICO (recuperação se a página recarregar antes de salvar)
   ============================================================
   Guardado no localStorage do navegador (não no Supabase — é só uma rede de
   segurança local, temporária, até o usuário clicar em "Salvar no histórico"). */
function chaveRascunho(clientId){ return 'usinas:rascunho:' + clientId; }

function lerFormularioBruto(){
  var ajusteEl = document.getElementById('f-ajuste');
  var out = {
    referencia: getReferenciaAtual(),
    modoLancamento:modoLancamentoFormulario,
    ajusteRaw: ajusteEl ? ajusteEl.value : '',
    observacoes: txt('f-observacoes'),
    energiaDocumento: lerEnergiaDocumento(),
    saldoTransferencia: saldoContextoFormulario ? copiarDados(saldoContextoFormulario) : null,
    importacaoEquatorial:importacaoFormulario ? copiarDados(importacaoFormulario) : null,historicoId:historicoAutomatico ? historicoAutomatico.id : null,
    confirmarSaldoConta:!!(document.getElementById('confirmar-saldo-conta') && document.getElementById('confirmar-saldo-conta').checked),
    motivoConciliacaoSaldo:txt('motivo-conciliacao-saldo'),
    mensais: {}, itens: null
  };
  document.querySelectorAll('.in-mensal').forEach(function(inp){
    out.mensais[inp.dataset.chave] = (inp.type === 'checkbox') ? (inp.checked ? '1' : '0') : inp.value;
  });
  var pontosContainer = document.getElementById('pontos-container');
  if(pontosContainer){
    out.itens = [];
    pontosContainer.querySelectorAll('.ponto-row').forEach(function(row){
      var ucEl = row.querySelector('.item-uc');
      var item = { nome: row.querySelector('.item-nome').value, uc: ucEl ? ucEl.value : '' };
      row.querySelectorAll('.item-val').forEach(function(inp){
        item[inp.dataset.chave] = (inp.type === 'checkbox') ? (inp.checked ? '1' : '0') : inp.value;
      });
      out.itens.push(item);
    });
  }
  return out;
}
function salvarRascunhoAtual(){
  if(state.activeTab !== 'novo') return;
  var c = selectedClient();
  if(!c) return;
  try{ window.localStorage.setItem(chaveRascunho(c.id), JSON.stringify(lerFormularioBruto())); }
  catch(e){}
}
function lerRascunho(clientId){
  try{
    var raw = window.localStorage.getItem(chaveRascunho(clientId));
    return raw ? JSON.parse(raw) : null;
  }catch(e){ return null; }
}
function limparRascunho(clientId){
  try{ window.localStorage.removeItem(chaveRascunho(clientId)); }catch(e){}
}
function restaurarRascunhoSeExistir(client, profile){
  var rascunho = lerRascunho(client.id);
  if(!rascunho) return;
  setReferenciaAtual(rascunho.referencia || refPadrao());
  var ajusteEl = document.getElementById('f-ajuste');
  if(ajusteEl) ajusteEl.value = rascunho.ajusteRaw || '';
  setIf('f-observacoes', rascunho.observacoes || '');
  restaurarEnergiaDocumento(rascunho.energiaDocumento);
  Object.keys(rascunho.mensais || {}).forEach(function(chave){
    var el = document.querySelector('.in-mensal[data-chave="' + chave + '"]');
    if(!el) return;
    if(el.type === 'checkbox') el.checked = !!parseNumBR(rascunho.mensais[chave]);
    else el.value = rascunho.mensais[chave];
  });
  if(profile.possuiItensMultiplos && rascunho.itens && rascunho.itens.length){
    var wrap = document.getElementById('pontos-container');
    if(wrap){
      wrap.innerHTML = rascunho.itens.map(function(it){
        var valores = {};
        Object.keys(it).forEach(function(k){ if(k !== 'nome' && k !== 'uc') valores[k] = parseNumBR(it[k]); });
        return itemInputRowHtml(profile, it.nome, it.uc, valores);
      }).join('');
    }
  }
  saldoContextoFormulario=rascunho.saldoTransferencia ? copiarDados(rascunho.saldoTransferencia) : {modo:'manual',identidade:identidadeSaldoFormulario(),referencia:getReferenciaAtual(),motivo:'Rascunho anterior recuperado',aviso:'Saldo do rascunho preservado. Confira a origem antes de emitir.'};
  setIf('saldo-correcao-motivo',saldoContextoFormulario.motivo || '');
  importacaoFormulario=rascunho.importacaoEquatorial ? copiarDados(rascunho.importacaoEquatorial) : null;
  historicoAutomatico=rascunho.historicoId ? {id:rascunho.historicoId} : null;
  modoLancamentoFormulario=rascunho.modoLancamento || (importacaoFormulario?'fatura':'manual');
  document.getElementById('confirmar-saldo-conta').checked=!!rascunho.confirmarSaldoConta;
  setIf('motivo-conciliacao-saldo',rascunho.motivoConciliacaoSaldo || '');
  renderPeriodoConta();renderOrigemSaldo();
  /* 1.10.78: rascunho no modo fatura sem a fatura aplicada não é calculado ao abrir (o cálculo só avisaria
     "Leia a fatura…" sem o usuário ter clicado em Calcular). Fica a mensagem para ler a fatura. */
  if(modoLancamentoFormulario==='fatura' && !importacaoFormulario){toast('Recuperamos o último lançamento não salvo deste cliente. Para continuar, leia a fatura e aplique os dados.');return;}
  toast('Recuperamos os dados do seu último lançamento não salvo para este cliente.');
  onCalcular();
}

/* Para perfis com "distribuicaoAutomaticaPontos" ligado: NENHUM ponto tem consumo ou
   Fio B digitado diretamente — os dois são sempre calculados a partir dos campos da
   conta (iguais aos que já vinham da planilha). Só existe UM ponto "principal" por vez
   (marcado com o checkbox pontoPrincipal); os demais são sempre os "que sobram":
     consumo do principal   = energiaAtiva + (consumoTotal - injecaoNaConta)
     fio B do principal     = fioB (o valor da conta, sem cálculo — é o mesmo ponto da fatura)
     taxa de fio B por kWh  = fioB / energiaAtiva
     consumo de cada outro  = (injecaoTotal - consumo do principal) / nº de pontos não-principais
     fio B de cada outro    = seu consumo * taxa de fio B por kWh
   Isso assume 100% da energia sendo repartida só entre os pontos cadastrados. */
function aplicarDistribuicaoAutomatica(profile, itens, valoresEntrada){
  var vazio = { itens: itens, excedenteKwh: 0 };
  if(!profile.distribuicaoAutomaticaPontos || !itens || itens.length < 1) return vazio;
  var chaveConsumo = 'consumoKwh';
  var chaveFioB = profile.chaveItemFioB;
  if(!chaveFioB) return vazio;

  var indicesPrincipais = [];
  itens.forEach(function(it, i){ if(it.pontoPrincipal) indicesPrincipais.push(i); });
  if(indicesPrincipais.length === 0){
    indicesPrincipais = [0];
    toast('Nenhum ponto marcado como "principal" — usando "' + (itens[0].nome||'Ponto 1') + '" como referência para o cálculo automático.');
  } else if(indicesPrincipais.length > 1){
    indicesPrincipais = [indicesPrincipais[0]];
    toast('Só pode haver um ponto principal — usando "' + (itens[indicesPrincipais[0]].nome||'Ponto 1') + '" e ignorando as outras marcações.');
  }
  var iPrincipal = indicesPrincipais[0];

  var energiaAtiva = valoresEntrada.energiaAtiva || 0;
  var consumoTotal = valoresEntrada.consumoTotal || 0;
  var injecaoNaConta = valoresEntrada.injecaoNaConta || 0;
  var fioBConta = valoresEntrada.fioB || 0;
  var injecaoSolar = valoresEntrada.injecaoTotal || 0;

  var autoConsumo = consumoTotal - injecaoNaConta;
  var consumoPrincipal = energiaAtiva + autoConsumo;
  if(consumoPrincipal < 0 || energiaAtiva < 0 || consumoTotal < 0 || injecaoNaConta < 0 || injecaoSolar < 0){
    return {itens:itens,excedenteKwh:0,erro:'Os dados do mês resultam em consumo negativo no GD2. Confira a leitura de consumo, a energia ativa e a injeção que aparece na conta antes de calcular.'};
  }

  /* Um ponto de consumo NUNCA pode ter injeção negativa — não existe fisicamente
     "mandar energia negativa" pra um ponto. Quando o consumo do principal (naquele
     ciclo de fatura) é maior que a injeção total do mês, a diferença vem do SALDO
     acumulado da conta (crédito bancado em meses anteriores). Por padrão, isso é
     tratado como energia nova sendo vendida agora — cobra-se o valor cheio do
     principal, sem desconto nenhum (é a prática normal: "mandei 1.100, ele consumiu
     mais 100 do saldo, cobro 1.200"). SÓ quando esse saldo específico já foi cobrado
     do cliente em meses anteriores (checkbox marcado — ex.: caso do Aurélio) é que
     NÃO se cobra de novo: aí a diferença vira um AJUSTE PRÓPRIO que reduz o total,
     nunca disfarçado de "valor negativo" de um ponto — os pontos secundários ficam
     sempre zerados, nunca negativos, independente da opção marcada. */
  var restante = injecaoSolar - consumoPrincipal;
  var saldoJaCobrado = !!valoresEntrada.saldoCobreNegativo;
  var excedenteKwh = 0;
  if(restante < 0){
    excedenteKwh = saldoJaCobrado ? (-restante) : 0;
    if(saldoJaCobrado){
      toast('O consumo do principal ficou maior que a injeção do mês — como esse saldo já foi cobrado do cliente antes, o valor equivalente (' + fmtNum(-restante) + ' kWh) entrou como ajuste, reduzindo o total. Os pontos secundários ficaram zerados.');
    } else {
      toast('O consumo do ponto principal (' + fmtNum(consumoPrincipal) + ' kWh) ficou maior que a injeção solar do mês (' + fmtNum(injecaoSolar) + ' kWh) — a diferença veio do saldo da conta. Por padrão isso está sendo cobrado do cliente como consumo normal (sem desconto). Se esse saldo já tiver sido cobrado dele em meses anteriores, marque a opção pra não cobrar de novo. Se não for esperado, confira "Energia ativa" e "Injeção que aparece na conta".');
    }
    restante = 0;
  }
  var indicesSecundarios = itens.map(function(it,i){ return i; }).filter(function(i){ return i !== iPrincipal; });
  var fatia = indicesSecundarios.length ? (restante / indicesSecundarios.length) : 0;

  var itensProcessados = itens.map(function(it, i){
    if(i === iPrincipal){
      it.pontoPrincipal = 1;
      it[chaveConsumo] = consumoPrincipal;
      it[chaveFioB] = fioBConta;
    } else {
      /* Fio B nunca é cobrado dos pontos secundários — só o principal paga o Fio B
         (é a conta dele que realmente tem essa cobrança da concessionária). */
      it.pontoPrincipal = 0;
      it[chaveConsumo] = fatia;
      it[chaveFioB] = 0;
    }
    return it;
  });

  return { itens: itensProcessados, excedenteKwh: excedenteKwh };
}

/* Depois de calcular, escreve de volta nos campos da tela o consumo/Fio B que o sistema
   calculou para os pontos não-principais, para o usuário ver exatamente o que foi usado
   (os campos continuam editáveis, mas serão recalculados no próximo "Calcular orçamento"). */
function refletirValoresCalculadosNoFormulario(profile, itens){
  if(!profile.distribuicaoAutomaticaPontos) return;
  var chaveConsumo = 'consumoKwh';
  var chaveFioB = profile.chaveItemFioB;
  var rows = document.querySelectorAll('#pontos-container .ponto-row');
  rows.forEach(function(row, i){
    var item = itens[i]; if(!item) return;
    var consumoInp = row.querySelector('.item-val[data-chave="'+chaveConsumo+'"]');
    /* numeroParaFormulario (sem separador de milhar): fmtNum escrevia "1.500", que voltava como 1,5. */
    if(consumoInp) consumoInp.value = numeroParaFormulario(item[chaveConsumo] || 0);
    if(chaveFioB){
      var fioBInp = row.querySelector('.item-val[data-chave="'+chaveFioB+'"]');
      if(fioBInp) fioBInp.value = numeroParaFormulario(item[chaveFioB] || 0);
    }
  });
}

function onCalcular(){var opcoes=arguments[0];
  if(modoLancamentoFormulario==='fatura' && !importacaoFormulario){faltaCampo(document.getElementById('eq-arquivo')&&document.getElementById('eq-arquivo').closest('fieldset'),'Leia a fatura e aplique os dados conferidos antes de calcular, ou escolha Digitar os dados.');return;}
  if(completarVariacaoContaGd2(true)===false)return;
  /* Campo do mês vazio conta como 0. Antes de calcular, destaca os vazios: o usuário preenche ou clica de novo para usar 0. */
  var vazios=[].slice.call(document.querySelectorAll('.in-mensal:not(.in-tarifa)')).filter(function(i){return i.type!=='checkbox'&&!i.disabled&&i.offsetParent!==null&&!i.value.trim();}),assinaturaVazios=vazios.map(function(i){return i.dataset.chave;}).join(',');
  if(vazios.length&&assinaturaVazios!==avisoVaziosCalculo){avisoVaziosCalculo=assinaturaVazios;toast(vazios.length+(vazios.length>1?' campos do mês estão vazios':' campo do mês está vazio')+' (em laranja): vazio conta como 0. Preencha, ou clique em "Calcular orçamento" de novo para usar 0.');if(window.IGFalta)IGFalta.marcarTodos(vazios.map(function(i){return [i,'Vazio conta como 0. Preencha ou clique em Calcular de novo para usar 0.'];}));return;}
  if(!vazios.length)avisoVaziosCalculo='';
  var c = selectedClient(); if(!c) return;
  var profile = getProfile(c.profileId); if(!profile) return;

  if(!validarTransferenciaSaldo() || !validarConciliacaoSaldo())return;
  var referencia = getReferenciaAtual();
  var ajuste = num('f-ajuste');
  var observacoes = txt('f-observacoes');
  var tarifasPeriodo = resolverTarifasPeriodo(c,profile,referencia);
  if(tarifasPeriodo.erro){toast(tarifasPeriodo.erro);return;}
  var tarifasFatura = typeof tarifasDaFaturaAtivas === "function" ? tarifasDaFaturaAtivas(c,profile,referencia) : null; /* o teste de regressão roda só este trecho */
  var fixos = tarifasFatura ? Object.assign({},tarifasPeriodo.valores,tarifasFatura) : tarifasPeriodo.valores;
  var mensais = readMensaisFromForm();
  /* 1.10.72: preço do kWh e bandeira do mês (campos em Dados da conta) substituem os do cadastro e os da fatura. */
  if(typeof TARIFAS_DO_MES !== 'undefined'){
    var tarifasMes = {}, tarifaRuim = '';
    var brutas = typeof tarifasDoFormulario === 'function' ? tarifasDoFormulario() : {};
    TARIFAS_DO_MES.forEach(function(k){
      if(!Object.prototype.hasOwnProperty.call(mensais,k)) return;
      var n = Object.prototype.hasOwnProperty.call(brutas,k) ? brutas[k] : mensais[k];
      if(typeof n !== 'number' || !isFinite(n) || n < 0) tarifaRuim = tarifaRuim || k;
      else tarifasMes[k] = n;
      delete mensais[k];
    });
    if(tarifaRuim){ faltaCampo('#tarifa-'+tarifaRuim, tarifaRuim==='precoBase' ? 'Informe o preço do kWh do mês em Dados da conta.' : 'Informe a bandeira do mês em Dados da conta (R$ por kWh; use 0 se não houver).'); return; }
    fixos = Object.assign({}, fixos, tarifasMes);
  }
  if(perfilConsumoGD1(profile) && (mensais.energiaAtiva < 0 || mensais.injecaoTotal < 0)){
    toast('No GD1, o consumo não compensado e a injeção precisam ser iguais ou maiores que zero. A variação de saldo pode ser negativa.'); return;
  }
  var energiaDocumentoInputs = lerEnergiaDocumento();
  if(Object.keys(energiaDocumentoInputs).some(function(k){
    var n = energiaDocumentoInputs[k]; return n !== null && (!isFinite(n) || n < 0);
  })){ toast('Consumo, injeção e saldo do documento precisam ser números iguais ou maiores que zero.'); return; }
  var valoresEntrada = Object.assign({}, fixos, mensais, { ajuste: ajuste });
  /* 1.10.82 (pedido do usuário): cliente cobrado "pelo enviado" paga toda a injeção do mês, inclusive a sobra que vai
     para o saldo; o saldo usado depois não é cobrado de novo. A fórmula do perfil não muda: o cálculo recebe a sobra
     zerada e "saldo já cobrado" marcado; depois a variação real volta ao resultado (resumo e saldo usam a real). */
  var cobrarEnviado = clienteCobraEnviado(c, profile), saldoDeltaReal = valoresEntrada.saldoDelta;
  if(cobrarEnviado){ valoresEntrada.saldoDelta = Math.min(Number(saldoDeltaReal) || 0, 0); valoresEntrada.saldoJaCobrado = 1; }

  var itensInputRaw = profile.possuiItensMultiplos ? readItemRows() : null;
  var excedenteKwh = 0;
  if(profile.possuiItensMultiplos && profile.distribuicaoAutomaticaPontos){
    var distrib = aplicarDistribuicaoAutomatica(profile, itensInputRaw, valoresEntrada);
    if(distrib.erro){ toast(distrib.erro); return; }
    itensInputRaw = distrib.itens;
    excedenteKwh = distrib.excedenteKwh;
    refletirValoresCalculadosNoFormulario(profile, itensInputRaw);
  }

  var resultado = avaliarPerfil(profile, valoresEntrada, itensInputRaw);
  if(resultado.ok && cobrarEnviado){
    if(Math.abs((Number(resultado.scope.injecaoEfetiva) || 0) - (Number(valoresEntrada.injecaoTotal) || 0)) > 0.000001){
      toast('O perfil deste cliente não aceita a cobrança "pelo enviado". Troque para "pelo consumido" em Editar cliente ou use o perfil GD1 padrão.'); return;
    }
    resultado.scope.saldoDelta = saldoDeltaReal; resultado.scope.cobrancaPeloEnviado = 1;
  }
  if(!resultado.ok){
    toast('Erro na fórmula do perfil — ' + mensagemErroAvaliacao(resultado.erro));
    return;
  }
  if(!Number.isFinite(resultado.scope[profile.chaveTotalFinal])){
    toast('O perfil não produziu um valor final válido. Confira a variável do total nas fórmulas do perfil.');
    return;
  }

  /* Quando o consumo do ponto principal excede a injeção do mês e esse saldo JÁ foi
     cobrado anteriormente, a diferença vira seu próprio ajuste explícito no total —
     nunca um valor negativo disfarçado de "ponto de consumo" (não existe fisicamente
     enviar energia negativa pra um ponto). */
  var ajusteExcedenteRS = 0;
  if(excedenteKwh > 0.004 && resultado.scope.precoComDesconto !== undefined){
    ajusteExcedenteRS = excedenteKwh * resultado.scope.precoComDesconto;
    resultado.scope.ajusteConsumoExcedente = ajusteExcedenteRS;
    resultado.scope[profile.chaveTotalFinal] = (resultado.scope[profile.chaveTotalFinal] || 0) - ajusteExcedenteRS;
  }

  /* "Quem paga a fatura" é uma configuração do CLIENTE, não do perfil. O Fio B só existe
     em perfis GD2 e a fórmula do perfil sempre o desconta do valor da locação por padrão
     — isso está certo quando o CLIENTE paga a fatura direto pra concessionária (ele já
     paga o Fio B por lá). Quando é a locadora que paga a fatura, é o oposto: é ela quem
     arca com o Fio B, então ninguém desconta o Fio B do valor da locação (senão o
     cliente pagaria o Fio B duas vezes — uma pelo desconto que não teve, outra pelo
     repasse). Por isso, nesse caso, desfazemos o desconto de Fio B e o repasse da fatura
     exclui a parte do Fio B (só repassamos "as partes de fora": iluminação, adicionais
     etc. — o Fio B "fica" com a locadora, que é quem vai pagar a concessionária com ele). */
  var repasseFatura = 0;
  var ocultarFioBPorPonto = false;
  var chaveFatura = (resultado.scope.valorFaturaInfo !== undefined) ? 'valorFaturaInfo'
                   : (resultado.scope.valorFaturaImpresso !== undefined) ? 'valorFaturaImpresso' : null;
  if(c.locadorPagaFatura && chaveFatura){
    var valorFatura = resultado.scope[chaveFatura] || 0;
    var fioBTotal = profile.possuiItensMultiplos ? (resultado.scope.fioBAlocadoTotal || 0) : (resultado.scope.fioB || 0);
    if(fioBTotal > 0.004){
      if(profile.possuiItensMultiplos && resultado.itensResultado && profile.chaveItemFioB){
        resultado.itensResultado.forEach(function(item){
          item[resultado.chaveItemValor] = (item[resultado.chaveItemValor]||0) + (item[profile.chaveItemFioB]||0);
        });
        resultado.scope.liquidoTotal = resultado.itensResultado.reduce(function(s,it){ return s + (it[resultado.chaveItemValor]||0); }, 0);
        resultado.scope.valorComSolar = resultado.scope.liquidoTotal;
        resultado.scope['itens_' + resultado.chaveItemValor] = resultado.itensResultado.map(function(item){ return item[resultado.chaveItemValor]; });
        ocultarFioBPorPonto = true;
      } else if(resultado.scope.injecaoComDescontoRS !== undefined){
        resultado.scope.injecaoComDescontoRS += fioBTotal;
        resultado.scope.valorComSolar = resultado.scope.injecaoComDescontoRS;
      }
      resultado.scope[profile.chaveTotalFinal] = resultado.scope.valorComSolar - ajuste;
      repasseFatura = Math.max(0, valorFatura - fioBTotal);
    } else {
      repasseFatura = valorFatura;
    }
    resultado.scope[profile.chaveTotalFinal] = (resultado.scope[profile.chaveTotalFinal] || 0) + repasseFatura;
  }

  if(!Number.isFinite(resultado.scope[profile.chaveTotalFinal])){
    toast('O total da fatura ficou fora do limite numérico. Confira os valores e ajustes antes de calcular.');
    return;
  }

  var camposVisiveis = (c.camposVisiveisPadrao && c.camposVisiveisPadrao.length) ? c.camposVisiveisPadrao.slice()
                      : (profile.camposVisiveisCliente ? profile.camposVisiveisCliente.slice() : []);

  var novoDraft = {
    clientId: c.id, profileId: profile.id, referencia: referencia, modoLancamento:modoLancamentoFormulario,
    valoresEntrada: Object.assign({}, mensais), ajuste: ajuste, observacoes: observacoes,
    itens: itensInputRaw,
    camposVisiveisEscolhidos: camposVisiveis,
    ocultarFioBPorPonto: ocultarFioBPorPonto,
    scope: resultado.scope, itensResultado: resultado.itensResultado, chaveItemValor: resultado.chaveItemValor,
    repasseFatura: repasseFatura,
    ajusteExcedenteRS: ajusteExcedenteRS,
    /* Metadados de exibição: refletem o desconto que permaneceu no total,
       sem modificar o cálculo financeiro existente. */
    ajusteExcedenteAplicado: !(c.locadorPagaFatura && chaveFatura && fioBTotal > 0.004),
    saldoIsentoKwh: (excedenteKwh > 0.004 && resultado.scope.precoComDesconto !== undefined &&
      !(c.locadorPagaFatura && chaveFatura && fioBTotal > 0.004)) ? excedenteKwh : 0,
    perfilSnapshot: copiarDados(profile), clienteSnapshot: copiarDados(c),
    docConfigSnapshot: copiarDados(state.docConfig || docConfigPadrao()),
    fixosEntrada: copiarDados(fixos), versaoCalculo: '1.06',
    energiaDocumentoInputs: copiarDados(energiaDocumentoInputs)
  };
  if(tarifasPeriodo.aplicadas.length)novoDraft.vigenciaTarifaria={schema:'tarifas-por-periodo-v1',referencia:referencia,aplicadas:copiarDados(tarifasPeriodo.aplicadas),valores:copiarDados(fixos),origemFioB:'valor da conta em reais; sem multiplicação adicional'};
  if(saldoContextoFormulario)novoDraft.saldoTransferencia=copiarDados(saldoContextoFormulario);
  if(importacaoFormulario)novoDraft.importacaoEquatorial=copiarDados(importacaoFormulario);
  if(document.getElementById('confirmar-saldo-conta').checked)novoDraft.confirmarSaldoConta=true;
  var novosCreditos=valorEnergiaInformado(energiaDocumentoInputs.creditoNovoKwh);
  if(novoDraft.confirmarSaldoConta || novosCreditos !== null){novoDraft.motivoConciliacaoSaldo=txt('motivo-conciliacao-saldo');novoDraft.confirmacaoSaldoEm=new Date().toISOString();}
  novoDraft.resumoEnergia = construirResumoEnergia(profile, novoDraft);
  if(novoDraft.resumoEnergia.erroSaldo){ toast(novoDraft.resumoEnergia.erroSaldo); return; }
  state.lastDraft = novoDraft;
  state.faturaDesatualizada = false;
  renderPreview();
  conferirAtualizacaoFatura();
  if(opcoes && opcoes.salvar)salvarHistoricoAutomatico();
}
/* 1.10.48 (pedido do usuário): calcular já salva no histórico. Recalcular o mesmo cliente e mês nesta sessão (ou corrigir uma
   fatura pelo histórico) substitui o mesmo registro, sem duplicar. Em outra sessão, um novo cálculo vira um registro novo. */
var historicoAutomatico=null;
async function salvarHistoricoAutomatico(){
  var d=state.lastDraft;if(!d || salvandoHistorico)return;
  var alvo=historicoAutomatico && state.quotes.find(function(x){return x.id===historicoAutomatico.id && x.clientId===d.clientId && x.referencia===d.referencia;});
  /* 1.10.71 (pedido do usuário): o mesmo cliente não pode ter duas faturas do mesmo mês no histórico.
     Se já existir outra (de outra sessão, salva à mão ou de antes desta versão), pergunta: a nova substitui
     a anterior (fica valendo a última) ou nada é salvo. O histórico de envios das substituídas é mantido. */
  var repetidas=faturasMesmoMes(d.clientId,d.referencia,alvo?alvo.id:null);
  if(repetidas.length){
    if(!confirm(textoFaturaRepetida(d,repetidas))){statusHistorico('Não salvo: já existe fatura de '+(d.referencia||'')+' deste cliente no histórico. Abra a fatura salva no Histórico se quiser corrigi-la.',true);return;}
    if(!alvo)alvo=repetidas.shift();
  }
  var q=copiarDados(d);q.id=alvo?alvo.id:uid();q.createdAt=alvo?alvo.createdAt:new Date().toISOString();if(alvo){q.updatedAt=new Date().toISOString();if(alvo.envios && alvo.envios.length && !q.envios)q.envios=copiarDados(alvo.envios);}
  q.envios=juntarEnvios(q.envios,repetidas);if(!q.envios)delete q.envios;
  var idsFora=repetidas.map(function(x){return x.id;});
  var outros=state.quotes.filter(function(x){return (!alvo || x.id!==alvo.id) && idsFora.indexOf(x.id)<0;});
  if(q.saldoTransferencia && q.saldoTransferencia.modo === 'automatico' && verificarOrigemSaldo(q,[q].concat(outros),{})){statusHistorico('A origem do saldo mudou: calcule de novo com o saldo conferido para salvar no histórico.',true);return;}
  salvandoHistorico=true;
  try{
    var avisoPdf=await guardarPdfEquatorialNaFatura(q);
    var quotes=[q].concat(outros);
    if(!await saveQuotes(quotes)){statusHistorico('Calculado, mas não foi possível salvar no histórico. Confira a conexão e clique em "Salvar no histórico".',true);return;}
    var removidas=state.quotes.filter(function(x){return idsFora.indexOf(x.id)>=0;});
    state.quotes=quotes;historicoAutomatico={id:q.id};limparRascunho(q.clientId);
    /* 1.10.73 (revisão R3): o PDF da fatura substituída (alvo) também sai do Storage se não estiver mais em uso. */
    var candidatosPdf=(alvo?[alvo]:[]).concat(removidas);if(candidatosPdf.length)apagarPdfsEquatorialSemUso(candidatosPdf);
    statusHistorico((alvo?'Fatura atualizada no histórico.':'Calculado e salvo no histórico.')+(removidas.length?' A fatura repetida do mesmo mês foi substituída.':'')+(avisoPdf?' '+avisoPdf:''),false);
  }finally{salvandoHistorico=false;}
}
/* Mesmo mês: compara pelo período (11/2026 = nov/2026 = 2026-11); se a referência não for uma data, pelo texto. */
function mesmoMesReferencia(a,b){
  var pa=referenciaPeriodo(a),pb=referenciaPeriodo(b);
  if(pa && pb)return pa.ano===pb.ano && pa.mes===pb.mes;
  return textoBusca(a||'').trim()!=='' && textoBusca(a||'').trim()===textoBusca(b||'').trim();
}
function faturasMesmoMes(clientId,referencia,ignorarId,lista){
  return (lista||state.quotes).filter(function(x){return x.id!==ignorarId && x.clientId===clientId && mesmoMesReferencia(x.referencia,referencia);})
    .sort(function(a,b){return String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||''));});
}
function textoFaturaRepetida(d,repetidas){
  var nome=(clienteDoDocumento(d)||{}).nome||'este cliente',r=repetidas[0],dt=new Date(r.updatedAt||r.createdAt);
  var antes=totalDocumento(r),novo=totalDocumento(d);
  return (repetidas.length>1?'Já existem '+repetidas.length+' faturas':'Já existe uma fatura')+' de '+nome+' de '+(r.referencia||d.referencia)+' no histórico'+
    (isFinite(dt.getTime())?' (salva em '+dt.toLocaleDateString('pt-BR')+')':'')+'.\n\n'+
    'Total salvo: '+(antes===null?'—':fmtBRL(antes))+'\nTotal novo: '+(novo===null?'—':fmtBRL(novo))+
    (antes!==null && novo!==null && Math.abs(antes-novo)<0.005?' (igual)':'')+'\n\n'+
    'O mesmo mês não pode ter duas faturas no histórico.\nOK: a nova substitui '+(repetidas.length>1?'as anteriores':'a anterior')+' (fica valendo a última).\nCancelar: não salva.';
}
function juntarEnvios(envios,repetidas){
  var todos=(envios||[]).slice(),vistos={};
  repetidas.forEach(function(x){(x.envios||[]).forEach(function(e){todos.push(e);});});
  todos=todos.filter(function(e){var k=e.id||e.idEmpresa||(e.em+'|'+e.para);if(vistos[k])return false;vistos[k]=true;return true;})
    .sort(function(a,b){return String(a.em||'').localeCompare(String(b.em||''));});
  return todos.length?copiarDados(todos):undefined;
}
function statusHistorico(texto,erro){var b=document.querySelector('[data-action="salvar-historico"]');if(b){b.textContent=erro?'Salvar no histórico':'Salvo no histórico ✓';b.classList.toggle('btn-salvo',!erro);}var st=document.getElementById('emissao-status');if(st)st.textContent=texto;toast(texto);}

/* Grandezas físicas do documento. Não altera scope, fórmulas ou total em reais. */
function valorEnergiaInformado(v){
  if(v === null || v === undefined || v === '') return null;
  var n = Number(v);
  return isFinite(n) && n >= 0 ? n : null;
}
function lerEnergiaDocumento(){
  var dados = {};
  ['consumoRealKwh','consumoCompensadoKwh','injecaoMesKwh','saldoDisponivelKwh','saldoUtilizadoKwh','creditoNovoKwh','saldoFinalContaKwh'].forEach(function(chave){
    var el = document.querySelector('.energia-documento-input[data-chave="' + chave + '"]');
    dados[chave] = !el || !el.value.trim() ? null : /[^0-9.,+\-\s]/.test(el.value) ? NaN : parseNumBR(el.value);
  });
  return dados;
}
function restaurarEnergiaDocumento(dados){
  dados = dados || {};
  document.querySelectorAll('.energia-documento-input').forEach(function(el){
    el.value = dados[el.dataset.chave] === null || dados[el.dataset.chave] === undefined
      ? '' : numeroParaFormulario(dados[el.dataset.chave]);
  });
  atualizarLeituraPreservada();
  var resetSaldo = document.getElementById('saldo-reset-automatico');
  if(resetSaldo) resetSaldo.hidden = dados.saldoUtilizadoKwh === null || dados.saldoUtilizadoKwh === undefined;
}
function perfilTemConsumoAutomatico(profile){
  var chaves=(profile.variaveis || []).map(function(v){return v.chave;});
  return chaves.indexOf('consumoReal')!==-1 || chaves.indexOf('consumoTotal')!==-1 ||
    (chaves.indexOf('injecaoTotal')!==-1 && chaves.indexOf('saldoDelta')!==-1) ||
    (profile.possuiItensMultiplos && (profile.itemVariaveis || []).some(function(v){return v.chave==='consumoKwh';})) ||
    (profile.formulas || []).some(function(f){return /^\s*(consumoReal|consumoTotal)\s*=/.test(f);});
}
function energiaDocumentoCamposHtml(profile){
  var temInjecao=(profile.variaveis || []).some(function(v){return v.chave==='injecaoTotal';});
  var automatico=perfilTemConsumoAutomatico(profile);
  function campo(chave,rotulo,dica){return '<div class="field"><label>'+rotulo+'</label><input type="text" inputmode="decimal" class="energia-documento-input" data-chave="'+chave+'" placeholder="Não informado"><span class="hint">'+dica+'</span></div>';}
  return '<fieldset><legend>Consumo real</legend>'+
    '<div class="field"><label for="consumo-real-automatico">Consumo bruto real (automático)</label><input type="text" id="consumo-real-automatico" readonly aria-readonly="true" placeholder="Calculado ao gerar o orçamento"><span class="hint" id="consumo-real-dica">Preencha os dados do mês e clique em Calcular orçamento.</span></div>'+
    /* Metadados anteriores continuam restauráveis, sem dois lançamentos opcionais
       permanentes nos modelos GD1/GD2. Não apagar leituras já confirmadas. */
    '<input type="hidden" class="energia-documento-input" data-chave="consumoCompensadoKwh">'+
    (automatico?'<input type="hidden" class="energia-documento-input" data-chave="consumoRealKwh">':campo('consumoRealKwh','Consumo bruto real (kWh)','Este perfil não fornece a leitura de consumo. Informe o total bruto da conta para completar os dados de energia.'))+
    '<p class="hint" id="consumo-leitura-preservada" hidden></p><button type="button" class="btn" id="consumo-reset-automatico" data-action="reset-consumo-automatico" hidden>Usar consumo automático</button>'+
    (perfilConsumoGD1(profile)?'<details class="conferencia-consumo"><summary>Como o consumo foi apurado</summary><p class="hint" id="gd1-conferencia-consumo" role="status">Consumo total = parcela compensada + parcela não compensada.</p></details>':'')+
    (temInjecao?'':campo('injecaoMesKwh','Energia gerada/injetada no mês (kWh)','Informe somente a geração do mês, sem somar saldo acumulado.'))+'</fieldset>';
}
function atualizarLeituraPreservada(){
  var bruto=document.querySelector('.energia-documento-input[data-chave="consumoRealKwh"]'),comp=document.querySelector('.energia-documento-input[data-chave="consumoCompensadoKwh"]');
  var antiga=(bruto && bruto.type==='hidden' && bruto.value.trim()) || (comp && comp.value.trim());
  var aviso=document.getElementById('consumo-leitura-preservada'),botao=document.getElementById('consumo-reset-automatico');
  if(aviso){aviso.hidden=!antiga;aviso.textContent=antiga?'Leitura confirmada recuperada deste registro e preservada no consumo. Você pode voltar à apuração automática.':'';}
  if(botao)botao.hidden=!antiga;
}


/* Controle de origem de saldo. Não altera fórmulas nem regrava snapshots. */
var saldoContextoFormulario = null;
function chaveUcSaldo(valor){ return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g,''); }
function identidadeSaldo(client, profile, itens){
  if(!client || !client.id || !chaveUcSaldo(client.uc)) return null;
  var ponto = '';
  if(profile && profile.possuiItensMultiplos){
    var principais = (itens || []).filter(function(it){return !!it.pontoPrincipal;});
    if(!principais.length && profile.distribuicaoAutomaticaPontos && itens && itens.length)principais=[itens[0]];
    if(principais.length !== 1 || !chaveUcSaldo(principais[0].uc)) return null;
    ponto = chaveUcSaldo(principais[0].uc);
  }
  return client.id + '|' + chaveUcSaldo(client.uc) + '|' + ponto;
}
function identidadeSaldoQuote(q){
  /* Registros sem snapshot não comprovam qual UC existia na emissão. */
  if(!q.clienteSnapshot || !q.perfilSnapshot || q.clienteSnapshot.id !== q.clientId) return null;
  return identidadeSaldo(q.clienteSnapshot,q.perfilSnapshot,q.itens || q.itensResultado);
}
function identidadeSaldoFormulario(){
  var c=selectedClient();
  return c ? identidadeSaldo(c,getProfile(c.profileId),readItemRows()) : null;
}
function assinaturaOrigemSaldo(q){
  return JSON.stringify([q.id,identidadeSaldoQuote(q),q.referencia,
    q.resumoEnergia ? q.resumoEnergia.saldoRestanteKwh : null,
    q.saldoTransferencia ? [q.saldoTransferencia.modo,q.saldoTransferencia.origemId,q.saldoTransferencia.saldoOrigem,q.saldoTransferencia.motivo] : null]);
}
function procurarSaldoAnterior(identidade, referencia, quotes){
  var periodo=referenciaPeriodo(referencia);
  if(!periodo) return {erro:'Informe um mês e ano válidos para localizar o saldo anterior.'};
  if(!identidade) return {erro:'Preencha a UC do cliente e, nos modelos com vários pontos, a UC do ponto principal. O saldo é individual por conta.'};
  var candidatos=(quotes || []).filter(function(q){
    var p=referenciaPeriodo(q.referencia);
    return identidadeSaldoQuote(q) === identidade && p && p.inicio < periodo.inicio;
  }).sort(function(a,b){return referenciaPeriodo(b.referencia).inicio.localeCompare(referenciaPeriodo(a.referencia).inicio);});
  if(!candidatos.length) return {erro:'Nenhuma fatura anterior com UC e saldo comprovados. Informe o saldo inicial manualmente; vazio permanece desconhecido.'};
  var anterior=candidatos[0], p=referenciaPeriodo(anterior.referencia);
  if(candidatos.filter(function(q){return referenciaPeriodo(q.referencia).inicio === p.inicio;}).length !== 1)
    return {erro:'Há mais de uma fatura em '+anterior.referencia+'. Confira o histórico e informe o saldo correto manualmente.'};
  var saldo=anterior.resumoEnergia ? valorEnergiaInformado(anterior.resumoEnergia.saldoRestanteKwh) : null;
  if(saldo === null) return {erro:'A fatura de '+anterior.referencia+' não tem saldo final conhecido. Informe o saldo inicial manualmente.'};
  var aviso=verificarOrigemSaldo(anterior,quotes,{});
  if(aviso) return {erro:'O saldo de '+anterior.referencia+' precisa de revisão: '+aviso};
  var meses=(periodo.ano-p.ano)*12+periodo.mes-p.mes;
  return {quote:anterior,saldo:saldo,identidade:identidade,referencia:referencia,
    aviso:meses>1?'Existem meses sem fatura entre a origem e o período atual. Confira os movimentos não registrados.':''};
}
function verificarOrigemSaldo(q, quotes, visitados){
  var meta=q.saldoTransferencia;
  if(q.confirmarSaldoConta && q.energiaDocumentoInputs && valorEnergiaInformado(q.energiaDocumentoInputs.saldoFinalContaKwh) !== null && q.resumoEnergia && q.resumoEnergia.saldoRestanteKwh === q.energiaDocumentoInputs.saldoFinalContaKwh)return '';
  if(!meta || meta.modo !== 'automatico') return '';
  visitados=visitados || {};
  if(visitados[q.id]) return 'Cadeia de saldos inválida.';
  visitados[q.id]=true;
  if(meta.identidade !== identidadeSaldoQuote(q)) return 'A unidade consumidora da origem não corresponde à fatura.';
  var periodo=referenciaPeriodo(q.referencia), origem=(quotes || []).find(function(x){return x.id === meta.origemId;});
  if(!origem) return 'A fatura de origem foi excluída.';
  var po=referenciaPeriodo(origem.referencia);
  if(!periodo || !po || po.inicio >= periodo.inicio) return 'A referência da origem foi alterada.';
  if(assinaturaOrigemSaldo(origem) !== meta.assinatura) return 'A fatura de origem foi alterada.';
  var anteriores=(quotes || []).filter(function(x){var p=referenciaPeriodo(x.referencia);return identidadeSaldoQuote(x) === meta.identidade && p && p.inicio < periodo.inicio;});
  var recente=anteriores.reduce(function(max,x){return referenciaPeriodo(x.referencia).inicio>max?referenciaPeriodo(x.referencia).inicio:max;},'');
  if(recente !== po.inicio) return 'Uma fatura anterior mais próxima foi cadastrada fora de ordem.';
  if(anteriores.filter(function(x){return referenciaPeriodo(x.referencia).inicio === recente;}).length !== 1) return 'Há faturas duplicadas no período de origem.';
  return verificarOrigemSaldo(origem,quotes,visitados);
}
function atualizarSaldoAnterior(forcar){
  var campo=document.getElementById('saldo-disponivel-entrada');
  if(!campo) return;
  var id=identidadeSaldoFormulario(), ref=getReferenciaAtual();
  var mudou=!saldoContextoFormulario || saldoContextoFormulario.identidade !== id || saldoContextoFormulario.referencia !== ref;
  if(!mudou && !forcar) {renderOrigemSaldo();return;}
  if(mudou){['creditoNovoKwh','saldoFinalContaKwh'].forEach(function(k){var el=document.querySelector('.energia-documento-input[data-chave="'+k+'"]');if(el)el.value='';});var check=document.getElementById('confirmar-saldo-conta');if(check)check.checked=false;setIf('motivo-conciliacao-saldo','');
    if(importacaoFormulario && (importacaoFormulario.referencia !== ref || (importacaoFormulario.identidade && importacaoFormulario.identidade !== id))){importacaoFormulario=null;renderPeriodoConta();}}
  var anterior=procurarSaldoAnterior(id,ref,state.quotes);
  saldoContextoFormulario={identidade:id,referencia:ref,modo:anterior.quote?'automatico':'manual',
    origemId:anterior.quote ? anterior.quote.id : null,origemReferencia:anterior.quote ? anterior.quote.referencia : '',
    saldoOrigem:anterior.quote ? anterior.saldo : null,assinatura:anterior.quote ? assinaturaOrigemSaldo(anterior.quote) : '',
    aviso:anterior.erro || anterior.aviso || '',motivo:''};
  campo.value=anterior.quote ? numeroParaFormulario(anterior.saldo) : '';
  var motivo=document.getElementById('saldo-correcao-motivo');if(motivo)motivo.value='';
  /* Trocar mês/UC não reutiliza a leitura de uso de outro período. */
  var uso=document.querySelector('[data-chave="saldoUtilizadoKwh"]');if(uso)uso.value='';
  renderOrigemSaldo();atualizarResumoLancamento();
}
function renderOrigemSaldo(){
  var meta=saldoContextoFormulario, status=document.getElementById('saldo-origem-status');
  if(!meta || !status) return;
  status.textContent=(meta.origemId ? 'Origem: '+meta.origemReferencia+' · '+energiaTexto(meta.saldoOrigem)+'. '+
    (meta.modo === 'automatico'?'Saldo recuperado automaticamente.':'Saldo corrigido manualmente; valor original preservado no registro.') : '')+
    (meta.aviso ? ' '+meta.aviso : '');
  var motivo=document.getElementById('saldo-correcao-campo');
  if(motivo)motivo.hidden=meta.modo !== 'manual';
}
function registrarEdicaoSaldo(target){
  if(target.id === 'f-ref-mes' || target.id === 'f-ref-ano' || target.classList.contains('item-uc') ||
    (target.dataset.chave === 'pontoPrincipal')){ atualizarSaldoAnterior(false); }
  if(target.id === 'saldo-disponivel-entrada' && saldoContextoFormulario){
    saldoContextoFormulario.modo='manual';renderOrigemSaldo();
  }
  if(target.id === 'saldo-correcao-motivo' && saldoContextoFormulario)saldoContextoFormulario.motivo=target.value.trim();
}
function validarTransferenciaSaldo(){
  /* Chamadas programáticas e rascunhos legados continuam aceitando dados manuais. */
  var meta=saldoContextoFormulario;
  if(!meta) return true;
  var id=identidadeSaldoFormulario(),ref=getReferenciaAtual();
  if(!referenciaPeriodo(ref)){faltaCampo('#f-ref-mes','Informe mês e ano válidos para a fatura.');return false;}
  if(meta.identidade && meta.identidade !== id){atualizarSaldoAnterior(true);toast('A UC mudou. Confira o saldo da conta atual e calcule novamente.');return false;}
  if(meta.identidade !== id || meta.referencia !== ref){
    /* Não sobrescrever uma entrada feita por integração ou recuperação de rascunho. */
    meta=saldoContextoFormulario={modo:'manual',identidade:id,referencia:ref,motivo:'Entrada manual recuperada',aviso:''};
    renderOrigemSaldo();
  }
  var campo=document.getElementById('saldo-disponivel-entrada');
  if(meta.modo === 'automatico'){
    var origem=state.quotes.find(function(q){return q.id === meta.origemId;});
    var atual=procurarSaldoAnterior(id,ref,state.quotes);
    if(!atual.quote || atual.quote.id !== meta.origemId){toast('O histórico anterior mudou. Recupere e confira novamente o saldo.');return false;}
    if(!origem || assinaturaOrigemSaldo(origem) !== meta.assinatura || verificarOrigemSaldo(origem,state.quotes,{})){
      toast('A origem do saldo mudou. Recupere novamente o saldo ou registre uma correção manual.');return false;
    }
    if(valorEnergiaInformado(lerEnergiaDocumento().saldoDisponivelKwh) !== meta.saldoOrigem){meta.modo='manual';renderOrigemSaldo();}
  }
  meta.motivo=txt('saldo-correcao-motivo') || meta.motivo || '';
  if(meta.modo === 'manual' && meta.origemId && !meta.motivo){faltaCampo('#saldo-correcao-motivo','Informe o motivo da correção manual do saldo.');return false;}
  if(meta.modo === 'automatico' && (!campo || !campo.value.trim()))return false;
  return true;
}
function saldoRegistroHtml(d){
  var m=d.saldoTransferencia;if(!m)return '';
  return '<p class="hint">Saldo inicial: '+escapeHtml(energiaTexto(d.energiaDocumentoInputs ? d.energiaDocumentoInputs.saldoDisponivelKwh : null))+'. '+(m.origemId ? 'Origem: '+escapeHtml(m.origemReferencia)+' ('+escapeHtml(energiaTexto(m.saldoOrigem))+'). ' : 'Informado manualmente. ')+(m.modo === 'manual' && m.motivo ? 'Motivo: '+escapeHtml(m.motivo)+'.' : '')+'</p>';
}
function avisoSaldoHistorico(q){
  var aviso=verificarOrigemSaldo(q,state.quotes,{});
  return aviso ? '<p class="hint" role="status"><strong>Saldo requer revisão:</strong> '+escapeHtml(aviso)+' Os valores salvos foram preservados; confira antes de criar a próxima fatura.</p>' : '';
}

/* Importação local: dados extraídos só entram no formulário após conferência. */
var pdfEquatorialPendente=null;
var importacaoEquatorial=null, leituraEquatorial=null, importacaoSequencia=0, leituraPreparando=false;
function normalizarTextoConta(t){return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();}
function numeroConta(t){
  t=String(t || '').trim().replace(/\s/g,'').replace(/,$/,'');
  if(!/^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/.test(t))return null;
  var n=Number(t.replace(/\./g,'').replace(',','.'));return Number.isFinite(n)?n:null;
}
/* 1.10.76 (pedido do usuário): número DIGITADO aceita vírgula ou ponto como decimal (52,53 ou 52.53).
   Com vírgula, o ponto é milhar (8.086,97); sem vírgula, um ponto só é decimal e vários pontos são milhar (1.234.567).
   O texto do PDF continua lido por numeroConta, no padrão brasileiro da Equatorial. */
function numeroDigitado(t){
  t=String(t || '').trim().replace(/\s/g,'');
  if(t.indexOf(',')>-1)return numeroConta(t);
  if(/^-?\d{1,3}(?:\.\d{3}){2,}$/.test(t))t=t.replace(/\./g,'');
  else if(!/^-?\d+(?:\.\d+)?$/.test(t))return null;
  var n=Number(t);return Number.isFinite(n)?n:null;
}
function linhasPdfConta(items){
  var rows=[];
  (items || []).filter(function(it){return it.str && it.str.trim();}).sort(function(a,b){return b.transform[5]-a.transform[5] || a.transform[4]-b.transform[4];}).forEach(function(it){
    var y=it.transform[5],row=rows.find(function(r){return Math.abs(r.y-y)<2;});
    if(!row){row={y:y,items:[]};rows.push(row);}row.items.push(it);
  });
  var texto=rows.sort(function(a,b){return b.y-a.y;}).map(function(row){return row.items.sort(function(a,b){return a.transform[4]-b.transform[4];}).map(function(it){return it.str;}).join(' ');}).join('\n');
  return texto+lancamentosFinanceirosPdf(items);
}
/* Itens financeiros da conta (juros, multas, religação, correção monetária): o valor fica na coluna "Valor (R$)" e o
   histórico de consumo fica à direita, quase na mesma altura. Agrupar só pela altura misturava as colunas (ex.: Aurélio
   10/2026 leu 1.090,46 do histórico como adicional). Aqui o valor é procurado pela posição: mesma altura do rótulo e à
   esquerda do histórico ("MÊS/ANO"). O resultado vai em linhas próprias, que o leitor usa no lugar da leitura antiga. */
function lancamentosFinanceirosPdf(items){
  var its=(items || []).filter(function(it){return it.str && it.str.trim() && it.transform;});
  var hist=its.find(function(it){return /^M[ÊE]S\s*\/\s*ANO\b/i.test(it.str.trim());}),limite=hist?hist.transform[4]-10:Infinity,out=[];
  its.forEach(function(lab){
    /* 1.10.76: a iluminação pública também é lida pela posição (em algumas faturas o cabeçalho do histórico fica na mesma
       linha do rótulo e o 52,53 descia para a linha de baixo, então o valor não era identificado). */
    var nome=lab.str.trim(),ilum=/^CONTRIB\.?\s*(?:DE\s+)?ILUM/i.test(nome);if(!ilum && !/^(JUROS|MULTA|RELIGA[ÇC][ÃA]O|VALOR\s+CORRE[ÇC][ÃA]O|CORRE[ÇC][ÃA]O\s+MONET|ATUALIZA[ÇC][ÃA]O\s+MONET|ATUAL\.?\s+MONET)/i.test(nome))return;
    var x0=lab.transform[4],y0=lab.transform[5];
    var nums=its.filter(function(it){var x=it.transform[4];return it!==lab && Math.abs(it.transform[5]-y0)<=3 && x>x0+60 && x<limite && /^-?[\d.]*\d,\d{2}$/.test(it.str.trim());}).sort(function(a,b){return a.transform[4]-b.transform[4];});
    if(!nums.length)return;var valor=nums[nums.length-1].str.trim();
    out.push(ilum?'ILUMINACAO PUBLICA PDF | '+valor:'LANCAMENTO FINANCEIRO | '+nome.replace(/\|/g,' ')+' | '+valor);
  });
  return out.length?'\n'+out.join('\n'):'';
}
function analisarContaEquatorial(texto, profile){
  var raw=String(texto || ''), t=normalizarTextoConta(raw), linhas=t.split(/\r?\n/), valores={}, evidencias={}, avisos=[], ambiguos={};
  var titular='',originais=raw.split(/\r?\n/);for(var ni=1;ni<originais.length;ni++){if(/^\s*CNPJ\s*\/\s*CPF\s*:/i.test(originais[ni])){var nomeConta=originais[ni-1].trim();if(nomeConta.length>=3&&nomeConta.length<=180&&!/[\d<>]/.test(nomeConta))titular=nomeConta;break;}}
  var gd2=!!(profile && !perfilConsumoGD1(profile));
  function put(key,value,source){if(ambiguos[key] || value === null || value === undefined || value < 0)return;
    if(valores[key] !== undefined && Math.abs(valores[key]-value)>0.000001){delete valores[key];ambiguos[key]=true;evidencias[key]='Valores divergentes no documento — preencher manualmente';avisos.push('Mais de um valor para '+key+'.');return;}
    valores[key]=value;evidencias[key]=source;
  }
  function uniqueCapture(key,regex){var matches=Array.from(t.matchAll(regex));var nums=matches.map(function(m){return numeroConta(m[1]);}).filter(function(n){return n !== null;});
    var distinct=Array.from(new Set(nums));if(distinct.length===1)put(key,distinct[0],matches[0][0].slice(0,180).replace(/,\s*$/,''));else if(distinct.length>1)avisos.push('Valores divergentes em '+key+'.');}
  uniqueCapture('saldoFinalContaKwh',/\bSALDO\s+KWH\s*[:=]?\s*([\d.,]+)/g);
  /* CRÉDITO RECEBIDO não identifica sozinho novos créditos acumulados. */
  uniqueCapture('creditoRecebidoKwh',/CREDITO\s+RECEBIDO\s+KWH\s*[:=]?\s*([\d.,]+)/g);
  var ref=/\b(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\s*\/\s*(20\d{2})\b/.exec(t);
  if(ref){valores.referencia=MESES_PT[['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'].indexOf(ref[1])]+'/'+ref[2];evidencias.referencia=ref[0];}
  var ucLabel=/(?:UNIDADE\s+CONSUMIDORA|CONTA\s+CONTRATO|CODIGO\s+DO\s+CLIENTE)\s*[:\n]?\s*([\d.\-]{8,20})/.exec(t);
  if(ucLabel){valores.uc=ucLabel[1];evidencias.uc=ucLabel[0];}
  if(!valores.uc){var header=/RAMAL:\s*[\d.,]+%\s+([\d.\-]{8,20})/.exec(t);var footer=/EQUATORIAL[^\n]*?S\/A\s+([\d.\-]{8,20})/.exec(t);var code=header || footer;if(code){valores.uc=code[1];evidencias.uc='Código destinatário no cabeçalho/rodapé da distribuidora; conferir';}}
  var prices=Array.from(t.matchAll(/R\$\s*\*+\s*([\d.,]+)/g)).map(function(m){return numeroConta(m[1]);}).filter(function(v){return v !== null;});
  if(new Set(prices).size===1)put('valorFatura',prices[0],'Total da fatura, indicado por R$ no cabeçalho');
  else uniqueCapture('valorFatura',/(?:TOTAL\s+A\s+PAGAR|VALOR\s+DA\s+FATURA)\s*[:\s]*(?:R\$\s*)?([\d.,]+)/g);
  if(valores.valorFatura===undefined){var totalRef=/\b(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\s*\/\s*20\d{2}\s+R\$\s*\**\s*([\d.,]+)/.exec(t);if(totalRef)put('valorFatura',numeroConta(totalRef[1]),totalRef[0]);}
  var precosBandeira=[], sums={bandeira:[],fioB:[],multas:[],adicionais:[]}, generation=[], temLancamentosPdf=/^LANCAMENTO FINANCEIRO \|/m.test(t), temIluminacaoPdf=/^ILUMINACAO PUBLICA PDF \|/m.test(t);
  linhas.forEach(function(line){
    var medidor=/ENERGIA\s+ATIVA\s*-\s*KWH\s+\S+\s+([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)/.exec(line);
    if(medidor){var anterior=numeroConta(medidor[1]),atual=numeroConta(medidor[2]),coef=numeroConta(medidor[3]),medido=numeroConta(medidor[4]);
      if(anterior!==null && atual!==null && coef>0 && medido!==null && Math.abs((atual-anterior)*coef-medido)<0.02){put('consumoRealKwh',medido,line);if(profile && profile.possuiItensMultiplos)put('consumoTotal',medido,line);}}
    var row=/\bKWH\b\s+([\d.,]+)\s+([\d.,]+)\s+(-?[\d.,]+)/.exec(line);
    if(row){var qty=numeroConta(row[1]), amount=numeroConta(row[3]);
      /* 1.10.76: conta sem SCEE escreve "CONSUMO kWh"; é todo consumo não compensado. */
      if(/CONSUMO\s+NAO\s+COMPENSADO/.test(line) || (/^\s*CONSUMO\s+KWH\b/.test(line) && !/SCEE/.test(t))){put('energiaAtiva',qty,line);put('gastoNaoCompensado',amount,line);var unit=numeroConta(row[2]);if(unit!==null&&unit>0)put('precoKwhFatura',unit,'Preço unitário com tributos do CONSUMO NÃO COMPENSADO');}
      if(/CONSUMO\s+SCEE/.test(line))put('compensadoKwh',qty,line);
      if(/ADC\s+BANDEIRA|ADICIONAL\s+BANDEIRA/.test(line) && amount !== null){sums.bandeira.push(amount);var unitB=numeroConta(row[2]);if(unitB!==null && unitB>0)precosBandeira.push(unitB);}
      if(/PARC\s+INJET\s+S\s*\/\s*DESC|FIO\s*B/.test(line) && amount !== null)sums.fioB.push(amount);
    }
    var nonTable=/CONTRIB.*ILUM.*?(?:PUBLICA|MUNICIPAL)\s*[-:]?\s*([\d.,]+)/.exec(line);
    /* Com a leitura por posição disponível, ela manda: pela linha, o número do histórico de consumo podia virar
       iluminação (um valor do histórico maior que o total da conta). */
    if(nonTable && !temIluminacaoPdf)put('iluminacao',numeroConta(nonTable[1]),nonTable[0]);
    var ilumPdf=/^ILUMINACAO PUBLICA PDF \| (-?[\d.,]+)\s*$/.exec(line);
    if(ilumPdf){var vIlum=numeroConta(ilumPdf[1]);if(vIlum!==null && vIlum<0)avisos.push('Iluminação pública negativa na fatura ('+ilumPdf[1]+'): estorno ou crédito. Confira o PDF e informe o valor manualmente.');else put('iluminacao',vIlum,'CONTRIB. ILUM. PÚBLICA — valor na coluna Valor (R$) da linha');return;}
    var lanc=/^LANCAMENTO FINANCEIRO \| (.+?) \| (-?[\d.,]+)\s*$/.exec(line);
    if(lanc){var valorLanc=numeroConta(lanc[2]);if(valorLanc!==null && valorLanc>=0)(/^MULTA/.test(lanc[1])?sums.multas:sums.adicionais).push(valorLanc);else avisos.push('Lançamento financeiro exige revisão manual: '+lanc[1]+' '+lanc[2]+'.');return;}
    var fee=!temLancamentosPdf && /^\s*(MULTA|JUROS|CORRECAO\s+MONETARIA|ATUAL\.?\s+MONETARIA)\b(.*)$/.exec(line);
    if(fee){
      /* References in a label are not monetary values. Preserve negative credits for review. */
      var tail=fee[2].replace(/\([^)]*\)/g,' ').replace(/(?:-\s*)?\b(?:\d{1,2}\/)?\d{1,2}\/20\d{2}\.?/g,' ').replace(/\bLC\s*\d+\/\d+\b/g,' ');
      tail=tail.replace(/-\s+(?=\d)/g,'-');
      var feeValue=/(?:^|\s)(-?[\d][\d.,]*)(?=\s|$)/.exec(tail),amount=feeValue?numeroConta(feeValue[1]):null;
      if(amount !== null && amount >= 0)(fee[1]==='MULTA'?sums.multas:sums.adicionais).push(amount);
      else avisos.push('Lançamento financeiro exige revisão manual: '+line.slice(0,180)+'. Descontos e devoluções não são somados como cobranças.');
    }
    if((/^\s*(?:DEV\.?|DEVOLUCAO|DESCONTO|CREDITO|ESTORNO|RESSARC\w*)\b|^\s*OCH_\d+\s*:|DUPLICIDADE\s+DE\s+PAGAMENTO/.test(line))&&/-[\d][\d.,]*/.test(line))avisos.push('Desconto ou devolução na fatura: '+line.slice(0,180)+'. Confira o total e o repasse; não lançar novamente como adicional.');
    var dates=Array.from(line.matchAll(/\b(\d{2}\/\d{2}\/20\d{2})\b/g)).map(function(m){return m[1];});
    if(!valores.leituraInicio && dates.length>=3){var start=dates[0].split('/').reverse().join('-'),end=dates[1].split('/').reverse().join('-');
      var days=(Date.parse(end)-Date.parse(start))/86400000;
      if(dataFiltroValida(start)&&dataFiltroValida(end)&&days>0&&days<=90){valores.leituraInicio=start;valores.leituraFim=end;evidencias.leituraInicio=evidencias.leituraFim='Datas do cabeçalho — confirme anterior e atual';}}
  });
  Object.keys(sums).forEach(function(key){if(sums[key].length)put(key,sums[key].reduce(function(a,b){return a+b;},0),'Soma dos lançamentos identificados, conferência obrigatória');});
  /* 1.10.48: bandeira por kWh do mês = adicional de bandeira ÷ consumo não compensado (as linhas ADC usam essa mesma quantidade).
     Só quando há consumo não compensado, para ter a base. 1.10.66: sem linha de bandeira na fatura, a conferência propõe a
     bandeira padrão (BANDEIRA_SEM_LINHA_PADRAO), editável. 1.10.83: esse padrão passou a ser 0 (pode haver fatura sem bandeira). */
  if(valores.precoKwhFatura!==undefined&&valores.energiaAtiva>0){var adc=sums.bandeira.reduce(function(a,b){return a+b;},0);if(precosBandeira.length===1&&sums.bandeira.length===1)put('taxaBandeiraFatura',precosBandeira[0],'Preço unitário com tributos do ADC BANDEIRA');else if(sums.bandeira.length)put('taxaBandeiraFatura',Math.round(adc/valores.energiaAtiva*1e6)/1e6,'Mais de uma bandeira no mês: adicional total ÷ consumo não compensado');}
  var cycle=/GERACAO\s+CICLO[^\n]*?KWH\s*:\s*([\s\S]*?)(?=EXCEDENTE\s+RECEBIDO|CREDITO\s+RECEBIDO|SALDO\s+KWH|$)/.exec(t);
  if(cycle){Array.from(cycle[1].matchAll(/UC\s+([\d.\-]+)\s*:\s*([\d.,]+)/g)).forEach(function(m){var value=numeroConta(m[2]);if(value !== null)generation.push({uc:m[1],kwh:value});});}
  var excedentes=[],porUc={},conflitoExcedente=false;
  Array.from(t.matchAll(/EXCEDENTE\s+RECEBIDO\s+KWH\s*:\s*([\s\S]*?)(?=CREDITO\s+RECEBIDO|SALDO\s+KWH|CADASTRO\s+RATEIO|GERACAO\s+CICLO|EXCEDENTE\s+RECEBIDO|$)/g)).forEach(function(bloco){
    var secao=bloco[1].replace(/,\s*(?=UC\b)/g,' ');
    Array.from(secao.matchAll(/UC\s+([\d.\-]+)\s*:\s*([^\s]+)/g)).forEach(function(m){var n=numeroConta(m[2]),uc=m[1],key=uc.replace(/\D/g,'').replace(/^0+/,'');if(n===null || n<0 || !key){conflitoExcedente=true;return;}
      if(porUc[key] && Math.abs(porUc[key].kwh-n)>0.000001){conflitoExcedente=true;return;}
      if(!porUc[key]){porUc[key]={uc:uc,kwh:n};excedentes.push(porUc[key]);}
    });
  });
  if(conflitoExcedente){excedentes=[];avisos.push('Excedente recebido com valores inválidos ou divergentes: confira o PDF e informe o total na revisão.');}
  if(excedentes.length)put('excedenteRecebidoKwh',excedentes.reduce(function(a,b){return a+b.kwh;},0),'EXCEDENTE RECEBIDO KWH — soma das UCs identificadas; separado da geração e do crédito recebido');
  /* 1.10.79: crédito de mais de uma usina. A INJEÇÃO SCEE de uma UC que não está na GERAÇÃO CICLO é crédito recebido
     de outra usina neste mês (ex.: conta com rateio de duas usinas): soma à injeção do mês. Sem isso, a diferença para o
     CONSUMO SCEE virava "saldo utilizado", e o saldo não foi usado. Só no GD1: no GD2 a injeção na rede entra no autoconsumo. */
  var geradorasCiclo=generation.map(function(g){return g.uc.replace(/\D/g,'').replace(/^0+/,'');}),outrasUsinas=[];
  linhas.forEach(function(line){var inj=/INJECAO\s+SCEE\s*-\s*UC\s+([\d.\-]+)[^\n]*?\bKWH\b\s+([\d.,]+)/.exec(line);if(!inj)return;var k=inj[1].replace(/\D/g,'').replace(/^0+/,''),kwh=numeroConta(inj[2]);
    if(k && geradorasCiclo.indexOf(k)<0 && kwh!==null)outrasUsinas.push({uc:inj[1],kwh:kwh,texto:inj[2]});});
  var somaOutras=outrasUsinas.reduce(function(a,b){return a+b.kwh;},0),somaCiclo=generation.reduce(function(a,b){return a+b.kwh;},0);
  var textoOutras=outrasUsinas.length?' + INJEÇÃO SCEE de outra usina ('+outrasUsinas.map(function(o){return 'UC '+o.uc+': '+o.texto;}).join('; ')+')':'';
  if(generation.length){put('injecaoCicloKwh',somaCiclo,'Energia injetada na rede no ciclo, registrada no SCEE; não é a geração total APsystems');}
  /* Revisão 1.10.79 (R1): só soma quando o CRÉDITO RECEBIDO cobre o ciclo + a outra usina; sem essa confirmação
     a parcela fica como uso de saldo (pode ser saldo acumulado antigo) e o aviso pede conferência. */
  var somarOutras=!gd2 && generation.length>0 && outrasUsinas.length>0 && valores.creditoRecebidoKwh!==undefined && (somaCiclo+somaOutras)<=valores.creditoRecebidoKwh+0.02;
  if(!gd2 && generation.length){put('injecaoTotal',Math.round((somaCiclo+(somarOutras?somaOutras:0))*1e6)/1e6,'Geração ciclo informada no SCEE, por UC geradora'+(somarOutras?textoOutras+', confirmada pelo CRÉDITO RECEBIDO KWH':''));}
  /* 1.10.80: usinas que formam a injeção do GD1 (ciclo + outras somadas), agrupadas por UC e sem as zeradas; só com 2 ou mais. */
  var fontesInjecao=[],fontesPorUc={};
  if(!gd2 && generation.length)generation.map(function(g){return {uc:g.uc,kwh:g.kwh,origem:'ciclo'};}).concat(somarOutras?outrasUsinas.map(function(o){return {uc:o.uc,kwh:o.kwh,origem:'outra'};}):[]).forEach(function(f){var k=String(f.uc).replace(/\D/g,'').replace(/^0+/,'');if(!k || !(f.kwh>0))return;
    if(!fontesPorUc[k]){fontesPorUc[k]={uc:f.uc,kwh:0,origem:f.origem};fontesInjecao.push(fontesPorUc[k]);}fontesPorUc[k].kwh=Math.round((fontesPorUc[k].kwh+f.kwh)*1e6)/1e6;});
  if(fontesInjecao.length<2)fontesInjecao=[];
  if(gd2)avisos.push('GD2: consulte a geração total no APsystems para o intervalo de leitura. A energia injetada ou compensada da conta não substitui a produção total.');
  /* 1.10.76: sem CONSUMO SCEE e sem crédito recebido (ou sem SCEE nenhum), nada foi compensado neste mês. */
  if(valores.compensadoKwh===undefined && !ambiguos.compensadoKwh && !/CONSUMO\s+SCEE/.test(t) && valores.energiaAtiva!==undefined && (valores.consumoRealKwh===undefined || Math.abs(valores.consumoRealKwh-valores.energiaAtiva)<0.000001) && (valores.creditoRecebidoKwh===0 || !/SCEE/.test(t)))put('compensadoKwh',0,!/SCEE/.test(t)?'Fatura sem SCEE: nada compensado':'CRÉDITO RECEBIDO KWH 0,00 e nenhuma linha de CONSUMO SCEE');
  if(valores.compensadoKwh !== undefined){
    /* 1.10.76: sem linha CONSUMO NÃO COMPENSADO e o medidor mostrando exatamente o compensado, o não compensado é zero
       (kWh lidos no medidor = kWh de CONSUMO SCEE). Fora disso, continua o aviso para conferir. */
    if(valores.energiaAtiva === undefined && !ambiguos.energiaAtiva && !/CONSUMO\s+NAO\s+COMPENSADO/.test(t) && valores.consumoRealKwh!==undefined && Math.abs(valores.consumoRealKwh-valores.compensadoKwh)<0.000001){put('energiaAtiva',0,'Sem consumo não compensado: o medidor ('+valores.consumoRealKwh+' kWh) é igual ao CONSUMO SCEE compensado');put('gastoNaoCompensado',0,'Sem linha de CONSUMO NÃO COMPENSADO na fatura');}
    else if(valores.energiaAtiva === undefined && !(profile && profile.possuiItensMultiplos) && /CONSUMO\s+SCEE/.test(t)){avisos.push('Consumo não compensado não identificado: confira se é zero.');}
    if(valores.energiaAtiva !== undefined)put('consumoRealKwh',valores.compensadoKwh+valores.energiaAtiva,'Compensado + consumo não compensado');
    if(profile && profile.possuiItensMultiplos && valores.energiaAtiva !== undefined)put('consumoTotal',valores.compensadoKwh+valores.energiaAtiva,'Compensado + consumo não compensado: confira leitura da conta principal');
  }
  if(!valores.uc){
    /* Older automatic-debit PDFs have image-only labels. Require two agreeing locations. */
    var ucFiscal=/^\s*([\d.\-]{8,20})\s+https:\/\/dfe-portal\.[^\s]+/im.exec(raw);
    var debito=/^.*?\s+\d{10}\s+([\d.\-]{8,20})\s+(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\/(20\d{2})\s+\d{2}\/\d{2}\/20\d{2}\s+([\d.,]+)\s*$/m.exec(t);
    if(ucFiscal && debito && ucEquivalenteConta(ucFiscal[1],debito[1]) && ref && debito[2]===ref[1] && debito[3]===ref[2] && valores.valorFatura!==undefined && numeroConta(debito[4])===valores.valorFatura){valores.uc=debito[1];evidencias.uc='Código destinatário coincidente no cabeçalho fiscal e no débito automático; referência e total conferidos. Confirme no PDF.';}
  }
  if(!valores.uc)avisos.push('UC destinatária não identificada com segurança. Informe o código da conta na revisão; a UC geradora do SCEE não substitui a do cliente.');
  if(!/EQUATORIAL/.test(t))avisos.push('Distribuidora não identificada com segurança. Confirme que este documento é uma fatura da Equatorial.');
  if(generation.length>1)avisos.push('Há várias UCs geradoras no SCEE; a conta destinatária deve ser conferida separadamente.');
  /* 1.10.76/1.10.79: injeção compensada de UC que não está na GERAÇÃO CICLO (crédito de outra usina). Somada à injeção acima só com somarOutras; avisa para conferir. */
  outrasUsinas.forEach(function(o){avisos.push('A fatura compensou '+o.texto+' kWh da UC '+o.uc+' (INJEÇÃO SCEE), que não aparece na GERAÇÃO CICLO: '+(somarOutras?'crédito de outra usina, confirmado pelo CRÉDITO RECEBIDO. Somado à injeção do mês, não ao saldo utilizado. Confira o rateio antes de faturar.':'pode ser crédito de outra usina ou saldo acumulado. Não foi somado à injeção do mês: confira o rateio antes de faturar.'));});
  /* 1.10.76: tipo da usina pela fatura (linhas SCEE com "GD I"/"GD II"). Só avisa quando não bate com o perfil. */
  var tipoGd=tipoGdFatura(t);
  if(profile && tipoGd==='GD1' && gd2)avisos.push('A fatura indica usina GD1 ("GD I" nas linhas SCEE), mas o perfil deste cliente é de GD2. Confira o perfil em "Editar dados do cliente" antes de faturar.');
  if(tipoGd==='misto')avisos.push('A fatura tem linhas SCEE de usinas GD1 ("GD I") e GD2 ("GD II"). Confira com o contrato qual usina é deste aluguel e o perfil do cliente.');
  if(profile && tipoGd==='GD2' && !gd2)avisos.push('A fatura indica usina GD2 ("GD II" nas linhas SCEE), mas o perfil deste cliente é de GD1. Confira o perfil em "Editar dados do cliente" antes de faturar.');
  return {titular:titular,tributosConferencia:conferirTributosConta(texto),schema:'equatorial-v1',valores:valores,evidencias:evidencias,avisos:avisos,geradoras:generation,excedentesRecebidos:excedentes,fontesInjecao:fontesInjecao,gd2:gd2,tipoGd:tipoGd};
}
/* GD1/GD2 pela fatura: a Equatorial escreve a modalidade da usina no fim das linhas SCEE ("INJEÇÃO SCEE - UC ... - GD I").
   Devolve 'GD1', 'GD2', 'misto' (as duas na mesma conta) ou '' (a fatura não diz). Recebe texto já normalizado. */
function tipoGdFatura(t){
  var tipos={};
  String(t || '').split(/\r?\n/).forEach(function(line){if(!/SCEE/.test(line))return;
    Array.from(line.matchAll(/(?:^|[\s\-–])GD\s*(II|I|2|1)(?=\s|$|[^\w])/g)).forEach(function(m){tipos[(m[1]==='II' || m[1]==='2')?'GD2':'GD1']=true;});});
  var k=Object.keys(tipos);return k.length===2?'misto':(k[0] || '');
}
/* Dados para o cadastro do novo aluguel, lidos da fatura. Tudo é sugestão: o usuário confere no passo 2. */
function dadosCadastroFatura(texto){
  var raw=String(texto || ''),linhas=raw.split(/\r?\n/),out={titular:'',documento:'',endereco:'',uc:'',tipoGd:tipoGdFatura(normalizarTextoConta(raw))};
  for(var i=1;i<linhas.length;i++){var doc=/^\s*CNPJ\s*\/\s*CPF\s*:\s*([\d.\/\-]+)/i.exec(linhas[i]);if(!doc)continue;
    var nome=linhas[i-1].trim();if(nome.length>=3 && nome.length<=180 && !/[\d<>]/.test(nome))out.titular=nome;
    var dig=doc[1].replace(/\D/g,'');if(dig.length===11 || dig.length===14)out.documento=doc[1];
    var end=[];for(var j=i+1;j<linhas.length && j<=i+4;j++){/* Outras colunas caem na mesma linha: datas de leitura antes e números depois de "BRASIL". */
      var l=linhas[j].replace(/\s+(?:NOTA FISCAL|PERDAS DE|N[UÚ]MERO DA UC|CLASSIFICA).*$/i,'').replace(/^(?:[\d\/]+\s+)*\d{2}\/\d{2}\/\d{4}\s*/,'').replace(/(\bBRASIL)\b.*$/i,'').trim();if(!l)continue;end.push(l);if(/\bCEP\s*:/i.test(l))break;}
    if(end.length && /CEP\s*:/i.test(end[end.length-1]))out.endereco=end.join(', ').replace(/,?\s*BRASIL$/i,'').trim();
    break;}
  try{var r=analisarContaEquatorial(raw,null);out.uc=r.valores.uc || '';if(!out.titular)out.titular=r.titular || '';}catch(e){}
  return out;
}
function importacaoContaHtml(){
  var c=selectedClient(),p=c && getProfile(c.profileId),gd2=p && !perfilConsumoGD1(p);
  return '<fieldset id="importacao-equatorial"><legend>Importar fatura da Equatorial</legend><p class="hint">Selecione o PDF para extrair os dados e conferir antes de preencher. A fatura é lida neste navegador, sem envio do arquivo a um serviço de análise.</p>'+ 
    '<div class="field"><label for="eq-arquivo">Fatura em PDF</label><input type="file" id="eq-arquivo" accept="application/pdf,.pdf"></div>'+ 
    '<div class="btn-row"><button type="button" class="btn" data-action="ler-conta-equatorial">Ler PDF</button><button type="button" class="btn" data-action="ler-conta-ocr">Ler PDF escaneado (OCR)</button><button type="button" class="btn btn-ghost" data-action="cancelar-importacao">Cancelar leitura</button></div>'+ 
    '<p class="hint" id="eq-status" role="status">OCR pode demorar mais; revise os números reconhecidos.</p><div id="eq-revisao"></div>'+ 
    '<p class="hint" id="eq-periodo-aplicado" role="status"></p></fieldset>';
}
function statusImportacaoConta(texto){var el=document.getElementById('eq-status');if(el)el.textContent=texto;}
var promessaPdfConta=null;
async function carregarPdfConta(){
  if(promessaPdfConta)return promessaPdfConta;
  promessaPdfConta=(async function(){
    var bases=['https://cdn.jsdelivr.net/npm/pdfjs-dist@6.4.299/legacy/build/','https://unpkg.com/pdfjs-dist@6.4.299/legacy/build/'];
    for(var base of bases){try{var timer;var lib=await Promise.race([import(base+'pdf.mjs'),new Promise(function(_,reject){timer=setTimeout(function(){reject(new Error('Tempo limite ao carregar o leitor PDF.'));},20000);})]).finally(function(){clearTimeout(timer);});lib.GlobalWorkerOptions.workerSrc=base+'pdf.worker.mjs';return lib;}catch(e){}}
    throw new Error('Não foi possível carregar o leitor PDF. Confira a conexão e tente novamente.');
  })();
  try{return await promessaPdfConta;}catch(e){promessaPdfConta=null;throw e;}
}
async function carregarOcrConta(){
  var ok=await carregarBibliotecaExportacao('ocr-conta',['https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js','https://unpkg.com/tesseract.js@7.0.0/dist/tesseract.min.js'],function(){return !!window.Tesseract;});
  if(!ok)throw new Error('Não foi possível carregar o OCR. Confira a conexão e tente novamente.');return window.Tesseract;
}
async function cancelarLeituraConta(){
  importacaoSequencia++;leituraPreparando=false;var leitura=leituraEquatorial;leituraEquatorial=null;importacaoEquatorial=null;
  if(leitura){if(leitura.worker)try{await leitura.worker.terminate();}catch(e){};if(leitura.task)try{await leitura.task.destroy();}catch(e){}}
  var review=document.getElementById('eq-revisao');if(review)review.innerHTML='';statusImportacaoConta('Leitura cancelada. Os campos do orçamento foram preservados.');
}
async function lerContaEquatorial(ocr){
  if(leituraEquatorial || leituraPreparando){toast('Uma leitura já está em andamento. Cancele-a antes de escolher outro arquivo.');return;}
  var el=document.getElementById('eq-arquivo'),file=el && el.files && el.files[0], c=selectedClient();
  if(!file){faltaCampo('#eq-arquivo','Selecione uma fatura PDF.');return;}
  if(file.size>20*1024*1024){toast('O limite é 20 MB. Separe as páginas necessárias da fatura.');return;}
  var preparo=++importacaoSequencia;leituraPreparando=true;var bytes;
  try{bytes=new Uint8Array(await file.arrayBuffer());}catch(e){statusImportacaoConta('Não foi possível ler o arquivo selecionado.');leituraPreparando=false;return;}
  if(preparo !== importacaoSequencia)return;leituraPreparando=false;
  if(String.fromCharCode.apply(null,bytes.slice(0,5)) !== '%PDF-'){toast('O arquivo selecionado não é um PDF válido.');return;}
  var seq=preparo,perfil=getProfile(c.profileId),leitura={seq:seq,clientId:c.id,profileId:c.profileId,identity:identidadeSaldoFormulario(),referencia:getReferenciaAtual(),task:null,worker:null};
  leituraEquatorial=leitura;importacaoEquatorial=null;var review=document.getElementById('eq-revisao');if(review)review.innerHTML='';
  function atual(){return seq===importacaoSequencia && selectedClient() && selectedClient().id===leitura.clientId && selectedClient().profileId===leitura.profileId && identidadeSaldoFormulario()===leitura.identity && getReferenciaAtual()===leitura.referencia && document.getElementById('eq-revisao');}
  try{
    statusImportacaoConta('Carregando leitor PDF…');var lib=await carregarPdfConta();if(!atual())return;
    leitura.task=lib.getDocument({data:bytes,isEvalSupported:false,enableScripting:false,useSystemFonts:true,stopAtErrors:true});
    var pdf=await leitura.task.promise;if(pdf.numPages>6)throw new Error('Selecione um PDF com até 6 páginas para esta importação.');
    var textos=[];
    var usouOcr=false;
    for(var pageNo=1;pageNo<=pdf.numPages;pageNo++){
      if(!atual())return;statusImportacaoConta('Lendo página '+pageNo+' de '+pdf.numPages+'…');var page=await pdf.getPage(pageNo);
      var content=await page.getTextContent();var texto=linhasPdfConta(content.items);
      if(texto.replace(/\s/g,'').length<80 && ocr){
        if(!leitura.worker){var T=await carregarOcrConta();if(!atual())return;leitura.worker=await T.createWorker('por',1,{logger:function(m){if(atual())statusImportacaoConta('OCR: '+Math.round((m.progress || 0)*100)+'% — '+(m.status || 'processando'));}});if(!atual())return;}usouOcr=true;
        if(!leitura.worker)throw new Error('Este PDF tem pouco texto legível. Use Ler PDF escaneado (OCR).');
        var viewport=page.getViewport({scale:1});var scale=Math.min(2,Math.sqrt(2600000/(viewport.width*viewport.height)));viewport=page.getViewport({scale:scale});
        var canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        try{await page.render({canvasContext:canvas.getContext('2d'),viewport:viewport}).promise;var result=await leitura.worker.recognize(canvas);texto=result.data.text;}finally{canvas.width=0;canvas.height=0;}
      }
      textos.push(texto);page.cleanup();
    }
    if(!atual())return;
    if(textos.join('').replace(/\s/g,'').length<80)throw new Error('Este PDF tem pouco texto legível. Use Ler PDF escaneado (OCR).');
    var parsed=analisarContaEquatorial(textos.join('\n'),perfil);importacaoEquatorial={dados:parsed,nomeArquivo:file.name,arquivoPdf:file,metodo:usouOcr?'ocr':'texto-pdf',clientId:c.id,profileId:c.profileId,identity:leitura.identity,referencia:leitura.referencia};
    renderRevisaoConta();statusImportacaoConta('Leitura concluída. Confira os dados e selecione o que será preenchido.');
  }catch(e){if(seq===importacaoSequencia)statusImportacaoConta(e.name==='PasswordException'?'O PDF está protegido por senha. Abra uma cópia desbloqueada para importar.':(e.message || 'Falha ao ler a fatura. Tente novamente.'));}
  finally{if(leitura.worker)try{await leitura.worker.terminate();}catch(e){};if(leitura.task)try{await leitura.task.destroy();}catch(e){};if(leituraEquatorial===leitura)leituraEquatorial=null;}
}
var CAMPOS_CONTA=[['uc','UC da conta'],['referencia','Mês de referência'],['leituraInicio','Leitura anterior'],['leituraFim','Leitura atual'],['valorFatura','Total da fatura (R$)'],['energiaAtiva','Consumo não compensado (kWh)'],['compensadoKwh','Energia compensada na conta (kWh)'],['consumoTotal','Leitura total da conta principal (kWh)'],['consumoRealKwh','Consumo bruto real (kWh)'],['injecaoTotal','Geração/injeção do ciclo — GD1 (kWh)'],['injecaoCicloKwh','Injeção na rede no ciclo (kWh) — dado da conta'],['gastoNaoCompensado','Gasto não compensado (R$)'],['bandeira','Adicional de bandeira (R$)'],['fioB','Fio B (R$)'],['iluminacao','Iluminação pública (R$)'],['multas','Multas (R$)'],['adicionais','Juros e correção (R$)'],['excedenteRecebidoKwh','Excedente recebido (kWh)'],['saldoFinalContaKwh','Saldo final indicado na distribuidora (kWh)'],['precoKwhFatura','Preço do kWh sem bandeira deste mês (R$/kWh)'],['taxaBandeiraFatura','Bandeira por kWh deste mês (R$/kWh)']];
/* Comparação de importação apenas: preservar as chaves históricas do saldo. */
function ucEquivalenteConta(a,b){
  var x=chaveUcSaldo(a),y=chaveUcSaldo(b);
  if(!x || !y)return false;
  if(/^\d+$/.test(x) && /^\d+$/.test(y)){x=x.replace(/^0+/, '');y=y.replace(/^0+/, '');}
  return !!x && !!y && x===y;
}
function destinoUcConta(){
  var c=selectedClient(),p=c && getProfile(c.profileId);
  if(!c)return {uc:'',nome:'Cliente não selecionado'};
  if(p && p.possuiItensMultiplos){
    var items=readItemRows(),principais=items.filter(function(it){return !!it.pontoPrincipal;});
    if(principais.length>1)return {uc:'',nome:'Mais de um ponto principal marcado'};
    var main=principais[0] || (p.distribuicaoAutomaticaPontos?items[0]:null);
    return {uc:main?main.uc:'',nome:'Ponto principal'+(main && main.nome?' — '+main.nome:''),indice:main?items.indexOf(main):-1};
  }
  return {uc:c.uc,nome:'Cliente'+(c.nome?' — '+c.nome:'')};
}
function podeVincularUcConta(valor,dest){
  var c=selectedClient();dest=dest || destinoUcConta();
  return dest.indice>=0 && !chaveUcSaldo(dest.uc) && c && ucEquivalenteConta(valor,c.uc);
}
function atualizarConferenciaUcConta(){
  var el=document.querySelector('[data-eq-valor="uc"]'),host=document.getElementById('eq-uc-status');if(!el || !host)return;
  var dest=destinoUcConta(),ok=ucEquivalenteConta(el.value,dest.uc),opcao=document.getElementById('eq-vinculo-uc-opcao'),check=document.getElementById('eq-vincular-uc-ponto');if(opcao)opcao.hidden=!podeVincularUcConta(el.value,dest);if(check && !podeVincularUcConta(el.value,dest))check.checked=false;
  /* 1.10.76: cliente sem UC no cadastro. A leitura achou a UC; o que falta é o cadastro. */
  if(!ok && !chaveUcSaldo(dest.uc) && !(dest.indice>=0) && selectedClient()){host.textContent='A leitura achou a UC '+(el.value.trim() || '(não informada)')+', mas o cadastro de '+dest.nome.replace(/^Cliente — /,'')+' está sem UC. Se esta fatura é deste cliente, abra "Editar dados do cliente", informe essa UC, salve e leia o PDF de novo.';return;}
  host.textContent=(ok?'UC correspondente. ':'UC requer conferência. ')+'Fatura: '+(el.value.trim() || 'não informada')+'. '+dest.nome+': '+(dest.uc || 'UC não cadastrada')+'. '+(ok?'Pontos, traços e zeros à esquerda não alteram a identificação.':'Confira o número no PDF e o cadastro do cliente/ponto principal. Se trocar a unidade, leia o PDF novamente.');
}
/* 1.10.66 (pedido do usuário), só GD1: o preço do kWh e a bandeira vêm da fatura quando aparecem nela. Quando não aparecem,
   a conferência já traz um valor proposto e editável: bandeira R$ 0,00/kWh (1.10.83, pedido do usuário: não há mais bandeira
   mínima; antes era R$ 0,015/kWh) e, no preço, o valor do cadastro
   para o usuário conferir ou digitar o deste mês. Nada é aplicado sem a conferência do usuário. */
var BANDEIRA_SEM_LINHA_PADRAO=0;
function tarifasPropostasConta(data,c,p){
  var v=data.valores,out={};if(data.gd2 || !p)return out;
  if(v.taxaBandeiraFatura===undefined)out.taxaBandeiraFatura={valor:BANDEIRA_SEM_LINHA_PADRAO,texto:'Não veio na fatura: sem bandeira neste mês (R$ 0,00/kWh). Se a fatura tiver bandeira, digite o valor.'};
  if(v.precoKwhFatura===undefined){var pb;try{pb=resolverTarifasPeriodo(c,p,getReferenciaAtual()).valores.precoBase;}catch(e){}
    out.precoKwhFatura={valor:(typeof pb==='number' && isFinite(pb))?pb:undefined,texto:'Não veio na fatura: informe o preço do kWh deste mês'+((typeof pb==='number' && isFinite(pb))?' (veio preenchido com o valor do cadastro; confira).':'.')};}
  return out;
}
function renderRevisaoConta(){
  var data=importacaoEquatorial.dados,c=selectedClient(),p=getProfile(c.profileId),v=data.valores,propostas=tarifasPropostasConta(data,c,p);
  var rows=CAMPOS_CONTA.filter(function(pair){var keys=(p.variaveis || []).map(function(v){return v.chave;});if(data.gd2 && pair[0]==='consumoRealKwh')return false;if(['gastoNaoCompensado','multas','adicionais','fioB','iluminacao'].includes(pair[0]) && !keys.includes(pair[0]))return false;if(pair[0]==='bandeira' && !keys.includes('adicionalBandeira'))return false;if(pair[0]==='precoKwhFatura' && (data.gd2 || !keys.includes('precoBase')))return false;if(pair[0]==='taxaBandeiraFatura' && (data.gd2 || !keys.includes('taxaBandeira')))return false;return !((p.possuiItensMultiplos && pair[0]==='energiaAtiva') || (data.gd2 && pair[0]==='injecaoTotal') || (pair[0]==='consumoTotal') || (!data.gd2 && pair[0]==='injecaoCicloKwh'));}).map(function(pair){
    var key=pair[0],known=v[key] !== undefined,prop=!known && propostas[key],proposto=!!(prop && prop.valor!==undefined), value=known?(typeof v[key]==='number'?numeroParaFormulario(v[key]):v[key]):(proposto?numeroParaFormulario(prop.valor):'');
    var type=/^leitura/.test(key)?'date':'text';
    return '<div class="eq-revisao-campo'+(prop?' eq-proposto':'')+'"><label class="checkbox-field"><input type="checkbox" data-eq-usar="'+key+'"'+(key==='uc'?' checked disabled':((known || proposto)?' checked':''))+'> '+escapeHtml(pair[1])+'</label><input type="'+type+'" data-eq-valor="'+key+'" aria-label="Conferir '+escapeHtml(pair[1])+'" value="'+escapeHtml(value)+'"><small>'+escapeHtml(prop?prop.texto:(data.evidencias[key] || 'Não identificado: confira o PDF e complete somente se necessário.'))+'</small></div>';
  }).join('');
  rows=(data.titular?'<p class="hint"><strong>Titular na fatura:</strong> '+escapeHtml(data.titular)+'. Confira a UC para vincular ao cliente selecionado.</p>':'')+'<p class="hint"><strong>Excedente recebido:</strong> '+escapeHtml(v.excedenteRecebidoKwh===undefined?'não identificado':energiaTexto(v.excedenteRecebidoKwh))+'. Informação do SCEE; não será somada novamente ao saldo final da Equatorial.'+(data.fontesInjecao && data.fontesInjecao.length>1?' A fatura lista no EXCEDENTE RECEBIDO só as usinas da GERAÇÃO CICLO; o total enviado pelas '+data.fontesInjecao.length+' usinas é '+escapeHtml(energiaTexto(somaKwh(data.fontesInjecao)))+'.':'')+'</p>'+tributosConferenciaHtml(data.tributosConferencia)+rows;
  /* 1.10.81: energia de 2 ou mais usinas: escolha obrigatória, usina por usina, do que entra na cobrança. */
  importacaoEquatorial.usinasEscolha=!data.gd2 && data.fontesInjecao && data.fontesInjecao.length>1?copiarDados(data.fontesInjecao):null;
  var usinasHtml=importacaoEquatorial.usinasEscolha?'<fieldset class="usinas-cobranca" id="eq-usinas"><legend>Energia de '+data.fontesInjecao.length+' usinas: escolha o que cobrar</legend>'+
    '<p class="usinas-lead">Esta conta recebeu energia de '+data.fontesInjecao.length+' usinas diferentes. Para cada uma, diga se a energia entra na cobrança do cliente (ex.: usina própria do cliente = Não cobrar). <strong>A fatura só é aplicada depois dessa escolha.</strong></p>'+
    usinasCobrancaHtml(importacaoEquatorial.usinasEscolha,v.compensadoKwh,'eq-usina')+'</fieldset>':'';
  var host=document.getElementById('eq-revisao');if(!host)return;
  host.innerHTML='<details id="eq-revisao-detalhes" open><summary>Conferência da fatura</summary>'+data.avisos.map(function(a){return '<p class="hint">'+escapeHtml(a)+'</p>';}).join('')+usinasHtml+
    '<p class="hint">Crédito recebido: '+escapeHtml(v.creditoRecebidoKwh===undefined?'não identificado':energiaTexto(v.creditoRecebidoKwh))+'. Não é automaticamente tratado como crédito novo. Campos selecionados substituem os atuais; desmarque para preservar.</p>'+rows+
    '<p class="hint" id="eq-uc-status" role="status"></p><label class="checkbox-field" id="eq-vinculo-uc-opcao" hidden><input type="checkbox" id="eq-vincular-uc-ponto">O ponto principal está sem UC. Confirmo que esta é a conta desse ponto e autorizo usar a UC da fatura nele, neste orçamento.</label><label class="checkbox-field"><input type="checkbox" id="eq-confirmar-uc">Conferi a UC destinatária e os valores no PDF.</label><button type="button" class="btn btn-primary" data-action="aplicar-conta-equatorial">Aplicar dados conferidos</button></details>';
  var ucInput=host.querySelector('[data-eq-valor="uc"]');if(ucInput)ucInput.addEventListener('input',atualizarConferenciaUcConta);atualizarConferenciaUcConta();
}
function aplicarContaEquatorial(){
  var imported=importacaoEquatorial,c=selectedClient();if(!imported || !c)return;
  if(c.id!==imported.clientId || c.profileId!==imported.profileId || identidadeSaldoFormulario()!==imported.identity || getReferenciaAtual()!==imported.referencia){toast('Cliente, UC ou referência mudou após a leitura. Leia o PDF novamente.');return;}
  if(!document.getElementById('eq-confirmar-uc').checked){toast('Confirme a conferência da UC e dos valores antes de aplicar.');return;}
  var chosen={},error='';document.querySelectorAll('[data-eq-usar]:checked').forEach(function(check){var key=check.dataset.eqUsar,el=document.querySelector('[data-eq-valor="'+key+'"]'),raw=el.value.trim();
    if(!raw){error='Complete ou desmarque os campos vazios.';return;}
    if(['uc','referencia','leituraInicio','leituraFim'].includes(key)){chosen[key]=raw;return;}
    var n=numeroDigitado(raw);if(n===null || n<0)error='Use números válidos e não negativos nos campos da fatura.';else chosen[key]=n;
  });
  if(error){toast(error);return;}
  /* 1.10.81: com 2 ou mais usinas, cada uma precisa de Cobrar/Não cobrar, e a injeção conferida tem de ser a soma delas. */
  var usinas=imported.usinasEscolha,naoCobradaKwh=0;
  if(usinas && chosen.injecaoTotal!==undefined){
    if(usinas.some(function(f){return f.cobrar!==true && f.cobrar!==false;})){toast('Escolha, em cada usina, se a energia entra na cobrança do cliente. Nenhuma alteração foi aplicada.');if(window.IGFalta)IGFalta.marcar('#eq-usinas','Escolha Cobrar ou Não cobrar em cada usina.');var bloco=document.getElementById('eq-usinas');if(bloco && bloco.scrollIntoView)bloco.scrollIntoView({block:'center'});return;}
    if(Math.abs(somaKwh(usinas)-chosen.injecaoTotal)>=0.02){toast('A geração/injeção conferida ('+fmtKwh(chosen.injecaoTotal)+') não é a soma das usinas ('+fmtKwh(somaKwh(usinas))+'). Volte o campo ao valor da fatura ou desmarque-o e lance a injeção à mão em Dados da conta.');return;}
    naoCobradaKwh=somaKwh(usinas.filter(function(f){return f.cobrar===false;}));
  }else usinas=null;
  var p=getProfile(c.profileId),uc=chaveUcSaldo(chosen.uc),dest=destinoUcConta();
  var vincular=podeVincularUcConta(chosen.uc,dest) && document.getElementById('eq-vincular-uc-ponto').checked;
  if(!ucEquivalenteConta(chosen.uc,dest.uc) && !vincular){atualizarConferenciaUcConta();toast('UC da fatura: '+(chosen.uc || 'não informada')+'. '+dest.nome+': '+(dest.uc || 'não cadastrada')+'. Os números não correspondem; confira a UC no PDF e selecione/corrija o cliente ou ponto principal. Nenhuma alteração foi aplicada.');if(window.IGFalta)IGFalta.marcar('#eq-uc-status',!chaveUcSaldo(dest.uc)?'O cliente está sem UC no cadastro. Informe a UC em "Editar dados do cliente", salve e leia de novo.':'A UC da fatura não é a do cliente. Confira o PDF ou corrija a UC em "Editar dados do cliente" e leia de novo.');return;}
  if(chosen.referencia && !referenciaPeriodo(chosen.referencia)){toast('Informe referência válida, como Setembro/2026.');return;}
  if((chosen.leituraInicio && !dataFiltroValida(chosen.leituraInicio)) || (chosen.leituraFim && !dataFiltroValida(chosen.leituraFim)) || (chosen.leituraInicio && chosen.leituraFim && chosen.leituraInicio>=chosen.leituraFim)){toast('Confira as datas de leitura anterior e atual.');return;}
  if(vincular){var row=document.querySelectorAll('#pontos-container .ponto-row')[dest.indice];row.querySelector('.item-uc').value=chosen.uc;var principal=row.querySelector('[data-chave="pontoPrincipal"]');if(principal)principal.checked=true;}
  if(chosen.referencia){var ref=referenciaPeriodo(chosen.referencia);setReferenciaAtual(MESES_PT[ref.mes-1]+'/'+ref.ano);atualizarSaldoAnterior(true);}
  if(vincular)atualizarSaldoAnterior(true);
  function mensal(key,val){if(val===undefined)return;var el=document.querySelector('.in-mensal[data-chave="'+key+'"]');if(el)el.value=numeroParaFormulario(val);}
  ['energiaAtiva','injecaoTotal','gastoNaoCompensado','fioB','iluminacao','multas','adicionais'].forEach(function(k){if(k!=='energiaAtiva' || !p.possuiItensMultiplos)mensal(k,chosen[k]);});
  /* Usina não cobrada sai da injeção cobrada; a variação do saldo continua a da conta (total das usinas − compensado). */
  if(usinas && naoCobradaKwh>0)mensal('injecaoTotal',Math.round((chosen.injecaoTotal-naoCobradaKwh)*1e6)/1e6);
  mensal('adicionalBandeira',chosen.bandeira);mensal('valorFaturaImpresso',chosen.valorFatura);mensal('valorFaturaInfo',chosen.valorFatura);
  if(!imported.dados.gd2){mensal('precoBase',chosen.precoKwhFatura);mensal('taxaBandeira',chosen.taxaBandeiraFatura);var origemT=document.getElementById('tarifas-mes-origem');if(origemT && (chosen.precoKwhFatura!==undefined || chosen.taxaBandeiraFatura!==undefined))origemT.textContent='Cobrança: kWh × (preço × (1 − desconto) + bandeira). Preenchidos com os da fatura importada de '+getReferenciaAtual()+' (conferidos). Ajuste aqui se precisar.';}
  function energia(key,val){if(val===undefined)return;var el=document.querySelector('.energia-documento-input[data-chave="'+key+'"]');if(el)el.value=numeroParaFormulario(val);}
  energia('consumoCompensadoKwh',chosen.compensadoKwh);if(!imported.dados.gd2)energia('consumoRealKwh',chosen.consumoRealKwh);energia('saldoFinalContaKwh',chosen.saldoFinalContaKwh);
  if(chosen.saldoFinalContaKwh !== undefined){document.getElementById('confirmar-saldo-conta').checked=true;setIf('motivo-conciliacao-saldo','Saldo final conferido na fatura importada da Equatorial');}
  mensal('injecaoNaConta',chosen.injecaoCicloKwh);
  /* No rateio GD2, Energia Ativa é a energia compensada da conta principal. */
  if(p.possuiItensMultiplos)mensal('energiaAtiva',chosen.compensadoKwh);
  /* Base transparente para a variação, quando o perfil já usa esta relação. */
  if(!imported.dados.gd2 && chosen.injecaoTotal!==undefined && chosen.compensadoKwh!==undefined)mensal('saldoDelta',usinas && naoCobradaKwh>0?saldoDeltaUsinas(chosen.injecaoTotal,naoCobradaKwh,chosen.compensadoKwh):chosen.injecaoTotal-chosen.compensadoKwh);
  if(imported.dados.gd2){var oldBruto=document.querySelector('.energia-documento-input[data-chave="consumoRealKwh"]');if(oldBruto)oldBruto.value='';}
  if(imported.dados.gd2 && chosen.injecaoCicloKwh!==undefined && chosen.compensadoKwh!==undefined)mensal('saldoDelta',p.possuiItensMultiplos?chosen.compensadoKwh-chosen.injecaoCicloKwh:chosen.injecaoCicloKwh-chosen.compensadoKwh);
  importacaoFormulario={schema:'importacao-equatorial-v1',metodo:imported.metodo,arquivo:imported.nomeArquivo,titular:imported.dados.titular || '',uc:chosen.uc,identidade:identidadeSaldoFormulario(),referencia:getReferenciaAtual(),leituraInicio:chosen.leituraInicio || '',leituraFim:chosen.leituraFim || '',usarGeracaoBase:true,vinculoUcPonto:vincular?{indice:dest.indice,uc:chosen.uc,nome:dest.nome}:null,camposConferidos:copiarDados(chosen),conferidoEm:new Date().toISOString()};
  /* 1.10.68: o PDF original fica na memória até a fatura ser salva no histórico (aí vai para a pasta privada). */
  pdfEquatorialPendente=imported.arquivoPdf?{arquivo:imported.arquivoPdf,nome:imported.nomeArquivo,clientId:imported.clientId,referencia:importacaoFormulario.referencia}:null;
  if(imported.dados.avisos && imported.dados.avisos.length)importacaoFormulario.avisosLeitura=imported.dados.avisos.slice(0,12);
  /* 1.10.80/1.10.81: usinas do mês com a escolha de cobrança; o resumo mostra a parte de cada uma. */
  if(usinas){importacaoFormulario.fontesInjecao=copiarDados(usinas);importacaoFormulario.injecaoUsinasTotalKwh=chosen.injecaoTotal;importacaoFormulario.injecaoNaoCobradaKwh=naoCobradaKwh;
    if(naoCobradaKwh>0 && chosen.compensadoKwh!==undefined && chosen.injecaoTotal>chosen.compensadoKwh && !clienteCobraEnviado(selectedClient(),p))(importacaoFormulario.avisosLeitura=importacaoFormulario.avisosLeitura || []).push('Sobrou energia neste mês ('+fmtKwh(chosen.injecaoTotal-chosen.compensadoKwh)+'). A usina não cobrada foi usada primeiro; a cobrada entra só no que faltou para o compensado.');}
  if(imported.dados.tributosConferencia && imported.dados.tributosConferencia.length)importacaoFormulario.tributosConferencia=copiarDados(imported.dados.tributosConferencia);
  if(!imported.dados.gd2 && (chosen.precoKwhFatura!==undefined || chosen.taxaBandeiraFatura!==undefined)){importacaoFormulario.tarifasFatura={};if(chosen.precoKwhFatura!==undefined)importacaoFormulario.tarifasFatura.precoBase=chosen.precoKwhFatura;if(chosen.taxaBandeiraFatura!==undefined)importacaoFormulario.tarifasFatura.taxaBandeira=chosen.taxaBandeiraFatura;}
  if(chosen.excedenteRecebidoKwh!==undefined || usinas){importacaoFormulario.excedenteRecebidoKwh=chosen.excedenteRecebidoKwh;importacaoFormulario.excedentesRecebidos=copiarDados(imported.dados.excedentesRecebidos || []);importacaoFormulario.exibirExcedenteResumo=true;importacaoFormulario.exibirExcedenteInterno=true;}
  var detalhes=document.getElementById('eq-revisao-detalhes');if(detalhes)detalhes.open=false;
  modoLancamentoFormulario='fatura';var modo=document.getElementById('lancamento-modo');if(modo)modo.value='fatura';atualizarModoLancamento();renderPeriodoConta();marcarFaturaDesatualizada();salvarRascunhoAtual();toast('Dados conferidos aplicados. Complete os campos restantes e calcule o orçamento.');
}
var importacaoFormulario=null;
/* 1.10.81: cobrança por usina (conta que recebe energia de 2 ou mais usinas). */
/* Revisão 1.10.81 (R1): com sobra no mês, a usina não cobrada é usada primeiro; a sobra abate da injeção cobrada até zerar,
   nunca abaixo de zero. Cobrado = compensado − não cobrada (mínimo 0). */
function saldoDeltaUsinas(total,naoCobrada,compensado){var d=total-compensado;if(d>0)d=Math.min(d,Math.max(0,total-naoCobrada));return Math.round(d*1e6)/1e6;}
/* Revisão 1.10.81 (R2): registro da 1.10.80 tem as usinas sem a escolha; ali todas eram cobradas. */
function fontesComEscolha(fontes){return (fontes || []).every(function(f){return f.cobrar===undefined;})?(fontes || []).map(function(f){return Object.assign({},f,{cobrar:true});}):fontes;}
function somaKwh(lista){return Math.round((lista || []).reduce(function(a,b){return a+(Number(b.kwh) || 0);},0)*1e6)/1e6;}
function ucCurta(uc){return String(uc || '').replace(/^0+/,'') || String(uc || '');}
function usinasTotaisHtml(fontes,compensado){
  var escolhidas=fontes.every(function(f){return f.cobrar===true || f.cobrar===false;});
  var item=function(r,v,cls){return '<div'+(cls?' class="'+cls+'"':'')+'><dt>'+escapeHtml(r)+'</dt><dd class="tabular">'+escapeHtml(v)+'</dd></div>';};
  return item('Total enviado pelas usinas',energiaTexto(somaKwh(fontes)))+item('Compensado na conta',compensado===null || compensado===undefined?'—':energiaTexto(compensado))+
    item('Entra na cobrança',escolhidas?energiaTexto(somaKwh(fontes.filter(function(f){return f.cobrar===true;}))):'Falta escolher',escolhidas?'':'usinas-pendente')+
    item('Não cobrado',escolhidas?energiaTexto(somaKwh(fontes.filter(function(f){return f.cobrar===false;}))):'Falta escolher',escolhidas?'':'usinas-pendente');
}
function usinasCobrancaHtml(fontes,compensado,nome){
  return '<table class="usinas-tabela"><thead><tr><th scope="col">Usina</th><th scope="col" class="num">Enviado para esta conta</th><th scope="col">Cobrar do cliente?</th></tr></thead><tbody>'+fontes.map(function(f,i){
    var uc=escapeHtml(ucCurta(f.uc)),opc=function(valor,texto,marcado){return '<label><input type="radio" name="'+nome+'-'+i+'" value="'+valor+'" data-usina-idx="'+i+'"'+(marcado?' checked':'')+'> '+texto+'</label>';};
    return '<tr><th scope="row"><span class="usina-uc">UC '+uc+'</span><small>'+(f.origem==='outra'?'Outra usina (linha INJEÇÃO SCEE)':'Usina da GERAÇÃO CICLO')+'</small></th><td class="num tabular">'+escapeHtml(energiaTexto(f.kwh))+'</td>'+
      '<td><div class="usina-opcoes" role="radiogroup" aria-label="Cobrar a energia da UC '+uc+'?">'+opc('sim','Cobrar',f.cobrar===true)+opc('nao','Não cobrar',f.cobrar===false)+'</div></td></tr>';
  }).join('')+'</tbody></table><dl class="chk-saldo usinas-totais" data-usinas-totais>'+usinasTotaisHtml(fontes,compensado)+'</dl>';
}
/* Muda a escolha depois de aplicada (quadro "Antes de calcular"): ajusta a injeção cobrada se ela ainda é a da escolha anterior. */
function definirCobrancaUsina(i,cobrar){
  var m=importacaoFormulario;if(!m || !m.fontesInjecao || !m.fontesInjecao[i])return;
  m.fontesInjecao=fontesComEscolha(m.fontesInjecao);
  var el=document.querySelector('.in-mensal[data-chave="injecaoTotal"]'),total=isFinite(Number(m.injecaoUsinasTotalKwh)) && m.injecaoUsinasTotalKwh!==null && m.injecaoUsinasTotalKwh!==undefined?Number(m.injecaoUsinasTotalKwh):somaKwh(m.fontesInjecao),antes=Number(m.injecaoNaoCobradaKwh) || 0;
  var atual=el?numeroDigitado(el.value):null;
  if(!el || atual===null || !isFinite(total) || Math.abs(atual-(total-antes))>=0.02){toast('A injeção foi mudada à mão em Dados da conta. Para mudar a cobrança por usina, leia e aplique a fatura de novo.');atualizarResumoLancamento();return;}
  m.fontesInjecao[i].cobrar=cobrar;var nc=somaKwh(m.fontesInjecao.filter(function(f){return f.cobrar===false;}));
  m.injecaoNaoCobradaKwh=nc;m.injecaoUsinasTotalKwh=total;el.value=numeroParaFormulario(Math.round((total-nc)*1e6)/1e6);
  var comp=m.camposConferidos && m.camposConferidos.compensadoKwh,sd=document.querySelector('.in-mensal[data-chave="saldoDelta"]');
  if(sd && comp!==undefined && comp!==null)sd.value=numeroParaFormulario(saldoDeltaUsinas(total,nc,Number(comp)));
  renderExcedenteRecebido();marcarFaturaDesatualizada();salvarRascunhoAtual();atualizarResumoLancamento();
  toast(cobrar?'A energia da UC '+ucCurta(m.fontesInjecao[i].uc)+' entra na cobrança.':'A energia da UC '+ucCurta(m.fontesInjecao[i].uc)+' não entra na cobrança.');
}
function linhasExcedenteRecebido(m){
  if(!m)return [];
  if(m.fontesInjecao && m.fontesInjecao.length>1){
    var cobrancaDefinida=m.fontesInjecao.every(function(f){return f.cobrar===true || f.cobrar===false;});
    var porUsina=[{rotulo:'Energia enviada pelas '+m.fontesInjecao.length+' usinas (kWh)',valor:energiaTexto(somaKwh(m.fontesInjecao))}];
    m.fontesInjecao.forEach(function(f){porUsina.push({rotulo:'UC '+ucCurta(f.uc)+(cobrancaDefinida?(f.cobrar?' · cobrada':' · não cobrada'):''),valor:energiaTexto(f.kwh)});});
    var comp=m.camposConferidos && m.camposConferidos.compensadoKwh;
    if(comp!==undefined && comp!==null)porUsina.push({rotulo:'Compensado na conta (kWh)',valor:energiaTexto(comp)});
    return porUsina;
  }
  if(m.excedenteRecebidoKwh===undefined)return [];
  var linhas=[{rotulo:'Excedente recebido na Equatorial (kWh)',valor:energiaTexto(m.excedenteRecebidoKwh)}];
  (m.excedentesRecebidos || []).forEach(function(it){linhas.push({rotulo:'Excedente recebido · UC '+it.uc,valor:energiaTexto(it.kwh)});});
  return linhas;
}
function renderExcedenteRecebido(){
  var m=importacaoFormulario,host=document.getElementById('excedente-recebido-painel');
  var varias=!!(m && m.fontesInjecao && m.fontesInjecao.length>1);
  if(!m || (m.excedenteRecebidoKwh===undefined && !varias)){if(host)host.remove();return;}
  if(!host){host=document.createElement('fieldset');host.id='excedente-recebido-painel';var saldo=document.getElementById('saldo-dados');if(!saldo)return;saldo.before(host);}
  host.innerHTML=(varias?'<legend>Energia recebida das usinas — Equatorial</legend><p class="hint">Lido da fatura: quanto cada usina enviou para esta conta. A cobrança de cada uma é escolhida na conferência da fatura e no quadro "Antes de calcular".'+(m.excedenteRecebidoKwh!==undefined?' O EXCEDENTE RECEBIDO impresso na fatura ('+escapeHtml(energiaTexto(m.excedenteRecebidoKwh))+') lista só as usinas da GERAÇÃO CICLO.':'')+'</p>':'<legend>Excedente recebido — Equatorial</legend><p class="hint">Lido da fatura. Só informativo: não soma ao saldo.</p>')+
    '<label class="checkbox-field"><input type="checkbox" id="excedente-exibir-resumo"'+(m.exibirExcedenteResumo!==false?' checked':'')+'> Mostrar no resumo Equatorial</label>'+
    '<label class="checkbox-field"><input type="checkbox" id="excedente-exibir-interno"'+(m.exibirExcedenteInterno!==false?' checked':'')+'> Incluir no PDF interno</label>'+
    '<div id="excedente-resumo-equatorial"'+(m.exibirExcedenteResumo===false?' hidden':'')+'><strong>Resumo Equatorial</strong>'+linhasExcedenteRecebido(m).map(function(it){return '<p>'+escapeHtml(it.rotulo)+': <b>'+escapeHtml(it.valor)+'</b></p>';}).join('')+
    '<p class="hint">Fatura: '+escapeHtml(m.arquivo || '')+' · Referência: '+escapeHtml(m.referencia || '')+'. O total conferido prevalece; os valores por UC preservam a leitura original.</p></div>';
}
/* 1.10.115: geração do GD2 vinda do Solar Monitoring (pedido do Iogo, 19/12/2026; DECISOES §6).
   Período = do dia seguinte à leitura anterior até a leitura atual (o mesmo número de dias da fatura).
   Com todos os dias no banco (monit_geracao da usina ligada ao cliente), preenche o campo; se faltar dia, oferece buscar na
   APsystems/SolarEdge (gasta 1 consulta por mês do período, só depois de a pessoa confirmar); qualquer falha → a pessoa digita.
   Nunca troca um valor já digitado. */
var geracaoMonitCache={};
function diaIso(d){return d.toISOString().slice(0,10);}
function periodoGeracao(m){
  if(!m || !/^\d{4}-\d{2}-\d{2}$/.test(m.leituraInicio||'') || !/^\d{4}-\d{2}-\d{2}$/.test(m.leituraFim||''))return null;
  var de=new Date(m.leituraInicio+'T12:00:00Z'),ate=new Date(m.leituraFim+'T12:00:00Z');de.setUTCDate(de.getUTCDate()+1);
  if(!(de<=ate) || (ate-de)/864e5>45)return null;
  var dias=[];for(var d=new Date(de);d<=ate;d.setUTCDate(d.getUTCDate()+1))dias.push(diaIso(d));
  return {de:dias[0],ate:dias[dias.length-1],dias:dias};
}
function mesAno(d){return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');}
function mesesBuscaveis(meses,agora){var h=new Date((agora||Date.now())-3*36e5),atual=mesAno(h),minimo=mesAno(new Date(Date.UTC(h.getUTCFullYear(),h.getUTCMonth()-13,1)));return meses.length>=1 && meses.length<=2 && meses.every(function(m){return m>=minimo && m<=atual;});}
function mesesFaltando(faltam){return faltam.map(function(d){return d.slice(0,7);}).filter(function(m,i,a){return a.indexOf(m)===i;});}
async function lerGeracaoMonit(usina,per){
  var r=await supabaseClient.from('monit_geracao').select('dia,kwh').eq('usina_id',usina).gte('dia',per.de).lte('dia',per.ate);
  if(r.error)throw r.error;
  var por={};(r.data||[]).forEach(function(x){var v=Number(x.kwh);if(isFinite(v)&&v>=0)por[x.dia]=v;});
  var faltam=per.dias.filter(function(d){return !(d in por);});
  return {faltam:faltam,soma:Math.round(per.dias.reduce(function(t,d){return t+(por[d]||0);},0)*100)/100};
}
function statusGeracaoAuto(html){var el=document.getElementById('gd2-geracao-auto');if(el)el.innerHTML=html?'<p class="hint gd2-auto">'+html+'</p>':'';}
function dataBr(iso){return iso.split('-').reverse().join('/');}
async function geracaoDoMonitoramento(forcar){
  var c=selectedClient(),m=importacaoFormulario,gen=document.getElementById('gd2-geracao');
  if(!c || !c.usinaMonitId || !gen || !m || !supabaseClient)return statusGeracaoAuto('');
  var per=periodoGeracao(m);if(!per)return statusGeracaoAuto('');
  if(gen.value.trim() && !forcar)return;
  var chave=c.usinaMonitId+'|'+per.de+'|'+per.ate,clienteId=c.id,origem=m;
  var r=geracaoMonitCache[chave];
  if(!r || forcar){try{r=await lerGeracaoMonit(c.usinaMonitId,per);geracaoMonitCache[chave]=r;}catch(e){r={erro:true};}}
  if(!selectedClient() || selectedClient().id!==clienteId || importacaoFormulario!==origem)return;
  gen=document.getElementById('gd2-geracao');if(!gen || (gen.value.trim() && !forcar))return;
  var periodo='de '+dataBr(per.de)+' a '+dataBr(per.ate)+' ('+per.dias.length+' dias)';
  if(r.erro)return statusGeracaoAuto('Não foi possível ler a geração do Solar Monitoring agora. Consulte no portal o período '+periodo+' e digite a geração.');
  if(!r.faltam.length){
    gen.value=numeroParaFormulario(r.soma);gen.dispatchEvent(new Event('input',{bubbles:true}));
    return statusGeracaoAuto('<strong>Geração preenchida pelo Solar Monitoring:</strong> '+escapeHtml(fmtKwh(r.soma))+', '+escapeHtml(periodo)+'. Confira e clique em "Aplicar geração ao modelo GD2".');
  }
  var hoje=diaIso(new Date(Date.now()-3*36e5));
  var futuros=r.faltam.filter(function(d){return d>=hoje;});
  var lista=r.faltam.length<=6?r.faltam.map(dataBr).join(', '):r.faltam.length+' dias';
  if(futuros.length)return statusGeracaoAuto('O Solar Monitoring ainda não tem todos os dias '+escapeHtml(periodo)+' (faltam: '+escapeHtml(lista)+'). Consulte no portal e digite a geração.');
  /* Economia de consultas: só oferece o mês que ainda vale buscar (nunca buscado depois de fechado, nem nas últimas 20 h). */
  var meses=mesesFaltando(r.faltam),podem=[],semPermissao=false;
  /* Revisão R3: os mesmos limites do banco (1–2 meses, dos últimos 13 meses); fora disso nem oferece o botão. */
  if(!mesesBuscaveis(meses))return statusGeracaoAuto('Faltam no Solar Monitoring '+escapeHtml(lista)+' do período '+escapeHtml(periodo)+'. Esse período não pode ser buscado na usina pelo sistema: consulte no portal e digite a geração.');
  try{for(var i=0;i<meses.length;i++){var pb=await supabaseClient.rpc('monit_mes_pode_buscar',{p_usina:Number(c.usinaMonitId),p_mes:meses[i]});if(pb.error || pb.data===null){semPermissao=true;break;}if(pb.data===true)podem.push(meses[i]);}}catch(e){semPermissao=true;}
  if(!selectedClient() || selectedClient().id!==clienteId || importacaoFormulario!==origem)return;
  r.podem=semPermissao?[]:podem;
  if(semPermissao)return statusGeracaoAuto('Faltam no Solar Monitoring '+escapeHtml(lista)+' do período '+escapeHtml(periodo)+'. Só o administrador pode buscar na usina: consulte no portal e digite a geração.'); /* revisão M1 */
  if(!podem.length)return statusGeracaoAuto('Faltam no Solar Monitoring '+escapeHtml(lista)+' do período '+escapeHtml(periodo)+'. Esses dias já foram buscados na usina (ela não tem esses dados): consulte no portal e digite a geração.');
  statusGeracaoAuto('Faltam no Solar Monitoring '+escapeHtml(lista)+' do período '+escapeHtml(periodo)+'. '+
    '<button type="button" class="btn" data-action="gd2-buscar-geracao">Buscar na usina ('+podem.length+' consulta'+(podem.length===1?'':'s')+' da API)</button> ou consulte no portal e digite.');
}
/* Pede ao robô os meses que faltam (o banco confere: só administrador, no máximo 2 meses, dentro do limite do mês) e espera até ~90 s. */
async function buscarGeracaoNaUsina(botao){
  var c=selectedClient(),m=importacaoFormulario,per=periodoGeracao(m);if(!c || !c.usinaMonitId || !per)return;
  var chave=c.usinaMonitId+'|'+per.de+'|'+per.ate,r=geracaoMonitCache[chave];if(!r || !r.faltam || !r.faltam.length)return geracaoDoMonitoramento(true);
  var clienteId=c.id,origem=m,manual='Consulte no portal da usina o período de '+dataBr(per.de)+' a '+dataBr(per.ate)+' e digite a geração.';
  if(botao){botao.disabled=true;botao.textContent='Buscando…';}
  try{
    if(!r.podem || !r.podem.length)return geracaoDoMonitoramento(true);
    var p=await supabaseClient.rpc('monit_pedir_geracao',{p_usina:Number(c.usinaMonitId),p_meses:r.podem});
    if(p.error)throw p.error;
    if(Number(p.data)===0)return statusGeracaoAuto('Esses meses já foram buscados na usina; não vou gastar outra consulta. '+escapeHtml(manual)); /* o banco recusou repetir */
    for(var i=0;i<18;i++){
      await new Promise(function(ok){setTimeout(ok,5000);});
      if(!selectedClient() || selectedClient().id!==clienteId || importacaoFormulario!==origem)return;
      r=await lerGeracaoMonit(c.usinaMonitId,per);geracaoMonitCache[chave]=r;
      if(!r.faltam.length)return geracaoDoMonitoramento(true);
    }
    statusGeracaoAuto('A usina não devolveu todos os dias do período (faltam '+r.faltam.length+'). '+escapeHtml(manual));
  }catch(e){statusGeracaoAuto((/permiss/i.test((e && e.message)||'')?'Só o administrador pode buscar na usina. ':'Não foi possível buscar a geração agora. ')+escapeHtml(manual));}
}
function renderPeriodoConta(){renderExcedenteRecebido();setTimeout(geracaoDoMonitoramento,0);var gen=document.getElementById('gd2-periodo'),m=importacaoFormulario,base=document.getElementById('gd2-geracao-base');if(base && m)base.checked=m.usarGeracaoBase!==false;var perG=periodoGeracao(m);if(gen)gen.textContent=perG?'Geração do período: de '+dataBr(perG.de)+' a '+dataBr(perG.ate)+' ('+perG.dias.length+' dias: do dia seguinte à leitura anterior até a leitura atual).':(m && m.leituraInicio && m.leituraFim?'Informe no APsystems o período de '+m.leituraInicio.split('-').reverse().join('/')+' a '+m.leituraFim.split('-').reverse().join('/')+'.':'Consulte a geração total no APsystems para as datas de leitura da fatura.'); /* revisão M2: mesma regra da DECISOES §6 */var el=document.getElementById('eq-periodo-aplicado');if(!el)return;
  var m=importacaoFormulario;el.textContent=m ? 'Fatura conferida: '+m.referencia+' · UC '+m.uc+'. '+(m.leituraInicio&&m.leituraFim?'Período de leitura: '+m.leituraInicio.split('-').reverse().join('/')+' a '+m.leituraFim.split('-').reverse().join('/')+'. ':'')+(perfilConsumoGD1(getProfile(selectedClient().profileId))?'':'GD2: consulte a geração desse intervalo no APsystems e informe no campo de geração.'):'';}
function completarVariacaoContaGd2(silencioso){
  var c=selectedClient(),p=c && getProfile(c.profileId),m=importacaoFormulario;
  if(!p || perfilConsumoGD1(p))return;
  if(m && (m.referencia!==getReferenciaAtual() || m.identidade!==identidadeSaldoFormulario()))return;
  var gen=document.querySelector('.in-mensal[data-chave="injecaoTotal"]');if(!gen)return;if(!gen.value.trim()){faltaCampo(gen,'Informe a geração total do período no campo GD2. Zero deve ser informado explicitamente quando não houve geração.');return false;}
  var partes=gen.value.split('+').map(numeroDigitado);if(partes.some(function(v){return v===null || v<0;})){faltaCampo(gen,'Confira a geração informada. Use números válidos em kWh.');return false;}var n=partes.reduce(function(a,b){return a+b;},0);
  if(silencioso && (modoLancamentoFormulario!=='fatura' || !m))return;
  var total=document.querySelector('.in-mensal[data-chave="consumoTotal"]'),check=document.getElementById('gd2-geracao-base');
  if(p.possuiItensMultiplos && p.distribuicaoAutomaticaPontos && (p.formulasCompartilhadas || []).some(function(f){return /^\s*autoConsumo\s*=\s*consumoTotal\s*-\s*injecaoNaConta\s*$/.test(f);}) && total && check && check.checked)total.value=numeroParaFormulario(n);
  var status=document.getElementById('gd2-apuracao');if(status)status.textContent='Geração informada: '+fmtKwh(n)+'. '+(m?'Dados da conta preservados; variação e injeção na rede vêm da fatura conferida.':'Confira os demais dados do mês lançados manualmente.');
  atualizarResumoLancamento();
  if(!silencioso){marcarFaturaDesatualizada();salvarRascunhoAtual();toast('Geração aplicada ao modelo GD2 existente. Confira e calcule o orçamento.');}
}
/* Regra aprovada: saldo inicial − uso de créditos antigos + créditos novos confirmados. */
function conciliarSaldoConfirmado(resumo, draft){
  var dados=draft.energiaDocumentoInputs || {}, novos=valorEnergiaInformado(dados.creditoNovoKwh);
  var conta=valorEnergiaInformado(dados.saldoFinalContaKwh), confirmado=!!draft.confirmarSaldoConta;
  if(novos === null && (!confirmado || conta === null))return resumo;
  var inicial=resumo.saldoDisponivelKwh, uso=resumo.saldoUtilizadoKwh;
  var calculado=inicial !== null && uso !== null ? Math.max(0,inicial-uso)+(novos || 0) : null;
  var final=confirmado && conta !== null ? conta : calculado;
  var credito=novos;
  /* Diferença de conciliação não comprova a entrada de novos créditos. */
  resumo.saldoRestanteKwh=final;
  resumo.conciliacaoSaldo={schema:'saldo-confirmado-v1',saldoInicialKwh:inicial,usadoKwh:uso,
    creditosNovosConfirmadosKwh:credito,saldoCalculadoKwh:calculado,saldoFinalContaKwh:confirmado?conta:null,
    diferencaKwh:confirmado && calculado !== null ? conta-calculado : null,
    origem:confirmado?'saldo final conferido na distribuidora':'créditos novos informados e confirmados',
    motivo:draft.motivoConciliacaoSaldo || '',confirmadoEm:draft.confirmacaoSaldoEm || ''};
  return resumo;
}
function conciliacaoSaldoCamposHtml(){
  return '<div class="field"><label for="saldo-final-conta">Saldo final na Equatorial (kWh) — se disponível</label><input type="text" inputmode="decimal" id="saldo-final-conta" class="energia-documento-input" data-chave="saldoFinalContaKwh" placeholder="Opcional: conferir na fatura"></div>'+
    '<label class="checkbox-field"><input type="checkbox" id="confirmar-saldo-conta">Conferi o saldo final e quero usá-lo no próximo mês.</label>'+
    '<details class="panel" id="saldo-creditos-detalhes"><summary>Registrar novos créditos confirmados</summary><p class="hint">Preencha somente quando a distribuidora confirmar novos créditos. Geração e excedente estimado não entram automaticamente no saldo.</p>'+
    '<div class="field"><label for="credito-novo-entrada">Créditos novos confirmados (kWh)</label><input type="text" inputmode="decimal" id="credito-novo-entrada" class="energia-documento-input" data-chave="creditoNovoKwh" placeholder="Vazio: nenhum acréscimo confirmado"></div>'+
    '<div class="field"><label for="motivo-conciliacao-saldo">Origem / comprovante / observação</label><input type="text" id="motivo-conciliacao-saldo" placeholder="Ex.: créditos confirmados na fatura de outubro"></div></details>';
}
function validarConciliacaoSaldo(){
  var dados=lerEnergiaDocumento(),check=document.getElementById('confirmar-saldo-conta');
  if(check && check.checked && (dados.saldoFinalContaKwh===null || !Number.isFinite(dados.saldoFinalContaKwh))){faltaCampo('#saldo-final-conta','Informe um saldo final válido da distribuidora ou desmarque a confirmação.');return false;}
  return true;
}
function notaConciliacaoSaldo(r){
  var m=r.conciliacaoSaldo;if(!m)return '';
  return ' Saldo final '+(m.saldoFinalContaKwh !== null?'conferido na distribuidora':'com novos créditos confirmados')+': '+energiaTexto(r.saldoRestanteKwh)+'. '+
    (m.creditosNovosConfirmadosKwh !== null?'Novos créditos confirmados: '+energiaTexto(m.creditosNovosConfirmadosKwh)+'. ':'')+
    (m.diferencaKwh !== null && Math.abs(m.diferencaKwh)>0.000001?'Diferença em relação ao saldo calculado registrada para conferência. ':'');
}

function saldoDocumentoCamposHtml(profile, camposPerfil){
  return '<fieldset id="saldo-dados"><legend>Saldo de energia (kWh)</legend>'+
    '<p class="hint">Confira o saldo inicial. O uso será calculado com os dados do mês.</p>'+
    '<div class="field"><label for="saldo-disponivel-entrada">Saldo inicial — mês anterior (kWh)</label><input type="text" inputmode="decimal" id="saldo-disponivel-entrada" class="energia-documento-input" data-chave="saldoDisponivelKwh" placeholder="Informe se não houver histórico"></div>'+
    '<p class="hint" id="saldo-origem-status" role="status"></p>'+camposPerfil+
    conciliacaoSaldoCamposHtml()+
    '<div class="field"><label for="saldo-final-automatico">Saldo para o próximo mês (kWh)</label><input type="text" id="saldo-final-automatico" readonly aria-readonly="true" placeholder="Clique em Calcular orçamento"><p class="hint" id="saldo-resumo-uso" role="status">Calcule para conferir entradas, uso e saldo final.</p></div>'+
    '<details class="panel" id="saldo-rastreio"><summary>Ver movimentos e origem do saldo</summary><div id="saldo-movimentos"></div><p class="hint">A data registrada é a da conferência no sistema. O momento do crédito na distribuidora só é conhecido pelo comprovante; não há consulta automática.</p></details>'+
    '<details class="panel" id="saldo-ajustes"><summary>Corrigir ou recuperar saldo</summary>'+
    '<button type="button" class="btn" data-action="recuperar-saldo-anterior">Recuperar saldo do histórico</button>'+
    '<div class="field" id="saldo-correcao-campo"><label for="saldo-correcao-motivo">Motivo da correção do saldo inicial</label><input type="text" id="saldo-correcao-motivo" placeholder="Informe a origem do valor"></div>'+
    '<div class="field"><label for="saldo-utilizado-entrada">Uso de créditos antigos conferido (kWh)</label><input type="text" inputmode="decimal" id="saldo-utilizado-entrada" class="energia-documento-input" data-chave="saldoUtilizadoKwh" placeholder="Vazio: cálculo automático"><span class="hint">Preencha apenas para substituir a apuração do mês por um uso conferido.</span></div>'+
    '<button type="button" class="btn" id="saldo-reset-automatico" data-action="reset-saldo-automatico" hidden>Usar apuração automática de saldo</button></details></fieldset>';
}
function atualizarPendenciasLancamento(){
  var el=document.getElementById('lancamento-avisos');if(!el)return;
  var passos=[],pdf=modoLancamentoFormulario==='fatura',campo=document.getElementById('saldo-disponivel-entrada'),geracao=document.getElementById('gd2-geracao');
  if(pdf && !importacaoFormulario)passos.push('Leia a fatura, confira a UC e aplique os dados.');
  if(!pdf)passos.push('Preencha os dados do mês.');
  if(geracao && !geracao.value.trim())passos.push('Informe a geração GD2 no período de leitura.');
  if(campo && !campo.value.trim())passos.push('Saldo anterior não encontrado: informe o saldo inicial ou confira o saldo final da Equatorial.');
  if(saldoContextoFormulario && saldoContextoFormulario.aviso)passos.push(saldoContextoFormulario.aviso);
  var check=document.getElementById('confirmar-saldo-conta'),final=document.getElementById('saldo-final-conta');
  if(final && final.value.trim() && check && !check.checked)passos.push('Confirme o saldo final para usá-lo no próximo mês.');
  var dados=lerEnergiaDocumento();if(dados.creditoNovoKwh!==null && dados.creditoNovoKwh>0)passos.push('Créditos novos informados: confira o comprovante antes de salvar.');
  el.textContent=passos.join(' ') || 'Dados preenchidos. Confira a cobrança e clique em Calcular orçamento.';
}
function renderMovimentosSaldo(resumo,draft){
  var el=document.getElementById('saldo-movimentos');if(!el)return;
  var m=resumo.conciliacaoSaldo,novos=m?m.creditosNovosConfirmadosKwh:null;
  var rows=[['Saldo inicial',energiaTexto(resumo.saldoDisponivelKwh)],['Uso de créditos antigos',energiaTexto(resumo.saldoUtilizadoKwh)+(resumo.origemSaldo==='informado'?' — informado':' — calculado')],['Créditos novos',novos===null?'Sem acréscimo confirmado':energiaTexto(novos)+' — informado e confirmado'],['Saldo final',energiaTexto(resumo.saldoRestanteKwh)+(m && m.saldoFinalContaKwh!==null?' — conferido na Equatorial':' — calculado')]];
  if(m && m.diferencaKwh!==null && Math.abs(m.diferencaKwh)>0.000001)rows.push(['Diferença a conferir',energiaTexto(m.diferencaKwh)+' — não classificada como crédito novo']);
  if(draft.confirmacaoSaldoEm)rows.push(['Registrado em',new Date(draft.confirmacaoSaldoEm).toLocaleString('pt-BR')]);
  if(draft.motivoConciliacaoSaldo)rows.push(['Comprovante / observação',draft.motivoConciliacaoSaldo]);
  if(draft.importacaoEquatorial)rows.push(['Fatura de origem',draft.importacaoEquatorial.arquivo || 'Fatura importada']);
  var alerta=document.getElementById('saldo-alerta-topo'),diferenca=m && m.diferencaKwh!==null && Math.abs(m.diferencaKwh)>0.000001;
  if(alerta){alerta.hidden=!diferenca;alerta.textContent=diferenca?'Atenção: o saldo da Equatorial difere do cálculo em '+energiaTexto(m.diferencaKwh)+'. O saldo confirmado será usado no próximo mês; confira os movimentos. Essa diferença não comprova créditos novos.':'';}
  el.innerHTML='<dl>'+rows.map(function(r){return '<dt>'+escapeHtml(r[0])+'</dt><dd>'+escapeHtml(r[1])+'</dd>';}).join('')+'</dl>';
}
function atualizarConsumoAutomatico(profile, draft){
  var campo = document.getElementById('consumo-real-automatico');
  if(!campo) return;
  var resumo = resumoEnergiaDoDocumento(profile,draft), dica = document.getElementById('consumo-real-dica');
  campo.value = resumo.consumoRealKwh === null ? '' : energiaTexto(resumo.consumoRealKwh);
  campo.placeholder = resumo.consumoRealKwh === null ? 'Dados do perfil insuficientes' : 'Calculado automaticamente';
  if(dica) dica.textContent = resumo.consumoRealKwh === null
    ? 'Este perfil não fornece consumo suficiente para apuração automática. Preencha o consumo bruto real.'
    : resumo.origemConsumo === 'informado' ? 'Usando a leitura bruta confirmada e preservada neste registro.'
    : resumo.conferenciaConsumoGD1 && resumo.conferenciaConsumoGD1.origem !== 'leitura da conta'
      ? 'Consumo estimado pela injeção, variação do saldo e parcela não compensada da conta.'
      : 'Apurado automaticamente com os dados do mês, sem descontar o saldo utilizado.';
  var conferencia = document.getElementById('gd1-conferencia-consumo');
  if(conferencia){
    var gd1 = resumo.conferenciaConsumoGD1 || conferirConsumoGD1(profile,draft);
    conferencia.textContent = gd1 ? 'Conferência: ' + energiaTexto(gd1.compensadoKwh) + ' compensados + ' +
      energiaTexto(gd1.naoCompensadoKwh) + ' não compensados = ' + energiaTexto(gd1.totalKwh) + '.' +
      (gd1.origem === 'leitura da conta' ? ' Parcela compensada confirmada na conta.' : ' Parcela compensada estimada pela injeção e variação do saldo; confira a leitura da conta.') +
      (gd1.diferencaTotalKwh ? ' A leitura total informada difere desta soma em ' + energiaTexto(Math.abs(gd1.diferencaTotalKwh)) + '; confira as parcelas.' : '') : '';
  }
  var saldoFinal = document.getElementById('saldo-final-automatico');
  if(saldoFinal) saldoFinal.value = energiaTexto(resumo.saldoRestanteKwh);
  var uso = document.getElementById('saldo-resumo-uso');
  if(uso) uso.textContent='Usado: '+energiaTexto(resumo.saldoUtilizadoKwh)+' · Créditos novos: '+(resumo.conciliacaoSaldo && resumo.conciliacaoSaldo.creditosNovosConfirmadosKwh!==null?energiaTexto(resumo.conciliacaoSaldo.creditosNovosConfirmadosKwh):'nenhum confirmado')+' · Saldo final '+(resumo.conciliacaoSaldo && resumo.conciliacaoSaldo.saldoFinalContaKwh!==null?'conferido na Equatorial.':'calculado.');
  renderMovimentosSaldo(resumo,draft);atualizarPendenciasLancamento();
  atualizarLeituraPreservada();
  var resetSaldo = document.getElementById('saldo-reset-automatico');
  if(resetSaldo) resetSaldo.hidden = resumo.origemSaldo !== 'informado';
}
/* 1.10.82: troca a forma de cobrança do cliente pelo quadro "Antes de calcular" (salva no cadastro, como em Editar cliente). */
var salvandoModoCobranca=false;
async function mudarModoCobranca(modo){
  var c=selectedClient();if(!c)return;if(salvandoModoCobranca){atualizarResumoLancamento();return;}modo=modo==='enviado'?'enviado':'consumido';if((c.modoCobranca==='enviado'?'enviado':'consumido')===modo)return;
  var clients=state.clients.map(function(x){return x.id===c.id?Object.assign({},x,{modoCobranca:modo}):x;});
  salvandoModoCobranca=true;var ok;try{ok=await saveClients(clients);}finally{salvandoModoCobranca=false;}
  if(!ok){toast('Não foi possível salvar a forma de cobrança. Confira a conexão e tente novamente.');atualizarResumoLancamento();return;}
  state.clients=clients;marcarFaturaDesatualizada();atualizarResumoLancamento();
  toast(modo==='enviado'?'Este cliente passa a ser cobrado pelo enviado no mês. Calcule de novo.':'Este cliente passa a ser cobrado pelo consumido. Calcule de novo. Atenção: o saldo que ele já pagou no regime "pelo enviado" não deve ser cobrado de novo; quando for usado, marque "Não cobrar" em "Cobrar o saldo usado".');
}
function clienteCobraEnviado(c, profile){ return !!(c && c.modoCobranca === 'enviado' && profile && perfilConsumoGD1(profile) && (profile.variaveis || []).some(function(v){ return v.chave === 'saldoJaCobrado'; })); }
function perfilConsumoGD1(profile){
  var vars = profile.variaveis || [];
  return !profile.possuiItensMultiplos && !/GD2/i.test(profile.nome || '') &&
    ['injecaoTotal','saldoDelta','energiaAtiva'].every(function(chave){return vars.some(function(v){return v.chave === chave;});}) &&
    !vars.some(function(v){return /fioB/i.test(v.chave);}) &&
    !(profile.formulas || []).some(function(f){return /fioB/i.test(f);});
}
function conferirConsumoGD1(profile, draft){
  if(!perfilConsumoGD1(profile)) return null;
  var sc = draft.scope || {}, dados = draft.energiaDocumentoInputs || {};
  var naoCompensado = valorEnergiaInformado(sc.energiaAtiva);
  var leitura = valorEnergiaInformado(dados.consumoCompensadoKwh);
  var compensado = leitura !== null ? leitura :
    sc.injecaoTotal !== undefined && sc.saldoDelta !== undefined ? Math.max(0, Number(sc.injecaoTotal) - Number(sc.saldoDelta)) : null;
  if(naoCompensado === null || compensado === null || !isFinite(compensado)) return null;
  var total = compensado + naoCompensado, informado = valorEnergiaInformado(dados.consumoRealKwh);
  return {compensadoKwh:compensado, naoCompensadoKwh:naoCompensado, totalKwh:total,
    origem:leitura !== null ? 'leitura da conta' : 'estimado pela injeção e variação de saldo',
    diferencaTotalKwh:informado === null ? 0 : informado-total};
}
function consumoBrutoDoCalculo(profile, draft){
  var sc = draft.scope || {}, anterior = draft.resumoEnergia || {};
  var informado = valorEnergiaInformado(sc.consumoReal);
  if(informado !== null) return informado;
  var gd1 = conferirConsumoGD1(profile,draft);
  if(gd1 && gd1.origem === 'leitura da conta') return gd1.totalKwh;
  if(profile.possuiItensMultiplos && draft.itensResultado){
    var conhecidos = draft.itensResultado.filter(function(it){ return valorEnergiaInformado(it.consumoKwh) !== null; });
    if(conhecidos.length === draft.itensResultado.length && conhecidos.length){
      var soma = conhecidos.reduce(function(t,it){ return t + Number(it.consumoKwh); }, 0);
      /* consumoTotal é uma entrada da conta principal em alguns perfis. O rateio
         bruto pode apurar mais energia do que essa entrada: não esconda o excedente. */
      return Math.max(soma, valorEnergiaInformado(sc.consumoTotal) || 0);
    }
  }
  var bruto = valorEnergiaInformado(sc.consumoTotal);
  if(bruto !== null) return bruto;
  if(!profile.possuiItensMultiplos && sc.injecaoTotal !== undefined && sc.saldoDelta !== undefined){
    return Math.max(0, Number(sc.injecaoTotal) - Number(sc.saldoDelta)) + Math.max(0, Number(sc.energiaAtiva) || 0);
  }
  return valorEnergiaInformado(anterior.consumoRealKwh);
}
function construirResumoEnergia(profile, draft){
  var sc = draft.scope || {}, dados = draft.energiaDocumentoInputs || {};
  var realCalculo = consumoBrutoDoCalculo(profile, draft);
  var conferenciaGD1 = conferirConsumoGD1(profile,draft);
  var realInformado = valorEnergiaInformado(dados.consumoRealKwh);
  var consumo = realInformado !== null ? realInformado : realCalculo;
  var injInformada = valorEnergiaInformado(dados.injecaoMesKwh);
  var injecao = injInformada !== null ? injInformada : valorEnergiaInformado(sc.injecaoTotal);
  var disponivel = valorEnergiaInformado(dados.saldoDisponivelKwh);
  var naoCompensado = !profile.possuiItensMultiplos ? Math.max(0, Number(sc.energiaAtiva) || 0) : 0;
  naoCompensado = consumo === null ? null : Math.min(consumo, naoCompensado);
  /* 1.10.80/1.10.81: usinas do mês. A energia de usina não cobrada compensou a conta, mas não é injeção cobrada nem saldo. */
  var imp = draft.importacaoEquatorial, fontes = null, naoCobrada = 0;
  if(imp && imp.fontesInjecao && imp.fontesInjecao.length > 1 && injecao !== null){
    var nc = Math.max(0, Number(imp.injecaoNaoCobradaKwh) || 0);
    if(Math.abs(somaKwh(imp.fontesInjecao) - (injecao + nc)) < 0.02){ fontes = copiarDados(imp.fontesInjecao); naoCobrada = nc; }
  }
  var conhecida = consumo !== null && injecao !== null;
  /* Revisão 1.10.81 (R1): da usina não cobrada, conta só o que cabe no compensado (o resto sobrou). */
  var naoCobradaComp = conhecida ? Math.min(naoCobrada, Math.max(0, consumo - naoCompensado)) : 0;
  var compensavel = conhecida ? Math.max(0, consumo - naoCompensado - naoCobradaComp) : null;
  /* A: injeção deste mês. B: saldo só cobre a diferença ao final. */
  var mesUtilizado = conhecida ? Math.min(compensavel, injecao) : null;
  var falta = conhecida ? Math.max(0, compensavel - mesUtilizado) : null;
  var saldoInformado = valorEnergiaInformado(dados.saldoUtilizadoKwh);
  var saldoAutomatico = conhecida ? (disponivel === null ? falta : Math.min(falta, disponivel)) : null;
  var erroSaldo = null;
  if(saldoInformado !== null && disponivel !== null && saldoInformado > disponivel + 0.000001)
    erroSaldo = 'O saldo utilizado não pode ser maior que o saldo disponível antes do uso.';
  if(saldoInformado !== null && falta !== null && saldoInformado > falta + 0.000001)
    erroSaldo = 'O saldo utilizado não pode superar a diferença após a injeção do mês.';
  var saldo = saldoInformado !== null ? saldoInformado : saldoAutomatico;
  if(!erroSaldo && saldo !== null){
    if(disponivel !== null) saldo = Math.min(saldo,disponivel);
    if(falta !== null) saldo = Math.min(saldo,falta);
  }
  var restante = disponivel !== null && saldo !== null ? Math.max(0,disponivel - saldo) : null;
  var descoberto = conhecida ? Math.max(0, falta - saldo) : null;
  var isento = null;
  if(conhecida && !profile.possuiItensMultiplos && sc.injecaoEfetiva !== undefined){
    isento = sc.saldoJaCobrado ? saldo : 0;
  } else if(conhecida && profile.distribuicaoAutomaticaPontos){
    var historico = draft.resumoEnergia || {};
    var creditoSemCusto = draft.saldoIsentoKwh !== undefined ? draft.saldoIsentoKwh
      : historico.saldoNaoCobradoKwh !== undefined ? historico.saldoNaoCobradoKwh
      : sc.precoComDesconto > 0 ? (draft.ajusteExcedenteRS || 0) / sc.precoComDesconto : 0;
    isento = Math.min(saldo, Math.max(0, creditoSemCusto));
  }
  var pontos = (draft.itensResultado || []).map(function(it){
    return {nome:it.nome, uc:it.uc || '', consumoRealKwh:valorEnergiaInformado(it.consumoKwh),
      saldoUtilizadoKwh:it.pontoPrincipal && conhecida ? saldo : 0};
  });
  var diverge = (realInformado !== null && realCalculo !== null && Math.abs(realInformado-realCalculo) > 0.000001) ||
    (conferenciaGD1 && conferenciaGD1.origem === 'leitura da conta' && sc.injecaoTotal !== undefined && sc.saldoDelta !== undefined &&
      Math.abs(Math.max(0,conferenciaGD1.compensadoKwh-naoCobrada)-Math.max(0,Number(sc.injecaoTotal)-Number(sc.saldoDelta))) > 0.000001) ||
    (injInformada !== null && sc.injecaoTotal !== undefined && Math.abs(injInformada-Number(sc.injecaoTotal)) > 0.000001) ||
    (saldoInformado !== null && saldoAutomatico !== null && Math.abs(saldoInformado-saldoAutomatico) > 0.000001);
  return conciliarSaldoConfirmado({schema:'fluxo-energia-v2', consumoRealKwh:consumo, injecaoMesKwh:injecao, fontesInjecao:fontes, injecaoNaoCobradaKwh:naoCobrada, injecaoNaoCobradaCompensadaKwh:naoCobradaComp, cobrancaPeloEnviado:!!sc.cobrancaPeloEnviado, sobraParaSaldoKwh:sc.cobrancaPeloEnviado ? Math.max(0, Number(sc.saldoDelta) || 0) : 0,
    injecaoMesUtilizadaKwh:mesUtilizado, saldoDisponivelKwh:disponivel, saldoUtilizadoKwh:saldo,
    saldoRestanteKwh:restante, saldoNaoCobradoKwh:isento,
    saldoCobradoKwh:isento === null || saldo === null ? null : Math.max(0,saldo-isento),
    faturadoKwh:conhecida && sc.cobrancaPeloEnviado ? injecao : conhecida && isento !== null ? mesUtilizado + saldo - isento : null,
    energiaNaoCompensadaKwh:naoCompensado, consumoNaoCobertoKwh:descoberto,
    creditoMesNaoUtilizadoKwh:conhecida ? Math.max(0,injecao-mesUtilizado) : null,
    origemConsumo:realInformado !== null ? 'informado' : realCalculo !== null ? 'apurado nos dados do perfil' : 'não informado',
    dadosDivergemDoCalculo:diverge, origemSaldo:saldoInformado !== null ? 'informado' : 'apurado', erroSaldo:erroSaldo,
    conferenciaConsumoGD1:conferenciaGD1, pontos:pontos},draft);
}
function resumoEnergiaDoDocumento(profile, draft){
  return draft.resumoEnergia && draft.resumoEnergia.schema === 'fluxo-energia-v2'
    ? draft.resumoEnergia : construirResumoEnergia(profile, draft);
}
function energiaTexto(v){ return v === null || v === undefined ? 'Não informado' : fmtKwh(v); }
function linhasResumoEnergia(resumo){
  return [
    {rotulo:'Consumo total real (kWh)', valor:energiaTexto(resumo.consumoRealKwh)},
    {rotulo:resumo.injecaoNaoCobradaKwh > 0 ? 'Injeção cobrada do mês (kWh)' : 'Geração / injeção do mês (kWh)', valor:energiaTexto(resumo.injecaoMesKwh)},
    {rotulo:'Saldo utilizado (kWh)', valor:energiaTexto(resumo.saldoUtilizadoKwh)},
    {rotulo:'Saldo restante (kWh)', valor:energiaTexto(resumo.saldoRestanteKwh)}
  ];
}
function notaResumoEnergia(r){
  var partes = r.consumoRealKwh === null || r.injecaoMesKwh === null
    ? ['Informe consumo bruto e injeção do mês para completar o resumo de energia.']
    : ['Compensação: ' + energiaTexto(r.injecaoMesUtilizadaKwh) + ' do mês' + (r.injecaoNaoCobradaKwh > 0 ? ' (usinas cobradas) + ' + energiaTexto(r.injecaoNaoCobradaCompensadaKwh !== undefined ? r.injecaoNaoCobradaCompensadaKwh : r.injecaoNaoCobradaKwh) + ' de usina não cobrada' : '') + ' + ' + energiaTexto(r.saldoUtilizadoKwh) + ' de saldo.'];
  if(r.fontesInjecao && r.fontesInjecao.length > 1 && r.injecaoMesKwh !== null)
    partes.push('A energia do mês veio de ' + r.fontesInjecao.length + ' usinas diferentes: ' + r.fontesInjecao.map(function(f){return 'UC ' + (String(f.uc || '').replace(/^0+/,'') || String(f.uc || '')) + ' (' + energiaTexto(f.kwh) + (f.cobrar === true ? ', cobrada' : f.cobrar === false ? ', não cobrada' : '') + ')';}).join(' + ') + '.');
  /* 1.10.84 (pedido do usuário): só quando há sobra ou uso de saldo; sem isso a frase não muda nada. */
  if(r.cobrancaPeloEnviado && (r.sobraParaSaldoKwh > 0 || r.saldoUtilizadoKwh > 0)) partes.push('Cobrança pelo total enviado no mês' + (r.sobraParaSaldoKwh > 0 ? ', incluindo ' + energiaTexto(r.sobraParaSaldoKwh) + ' que foram para o saldo' : '') + '; o saldo usado depois não é cobrado de novo.');
  if(r.energiaNaoCompensadaKwh > 0) partes.push(energiaTexto(r.energiaNaoCompensadaKwh) + ' de energia não compensada na concessionária.');
  if(r.saldoUtilizadoKwh > 0){
    if(r.saldoNaoCobradoKwh === null) partes.push('Cobrança do saldo conforme o perfil de faturamento.');
    else if(r.saldoNaoCobradoKwh === r.saldoUtilizadoKwh) partes.push('Saldo utilizado sem nova cobrança de energia.');
    else if(r.saldoNaoCobradoKwh > 0) partes.push(energiaTexto(r.saldoNaoCobradoKwh) + ' sem nova cobrança; o restante segue a regra do contrato.');
    else partes.push('Saldo utilizado incluído na cobrança de energia.');
  }
  if(r.consumoNaoCobertoKwh > 0) partes.push('Diferença sem cobertura de energia: ' + energiaTexto(r.consumoNaoCobertoKwh) + '.');
  /* Com conciliação, a nota seguinte já traz o saldo final conferido: aqui só o aviso do saldo inicial, sem repetir. */
  if(r.saldoDisponivelKwh === null) partes.push(r.conciliacaoSaldo && r.saldoRestanteKwh !== null ? 'Saldo inicial não informado.' : 'Saldo antes do uso e saldo final não informados.');
  else if(!r.conciliacaoSaldo)partes.push('Saldo: ' + energiaTexto(r.saldoDisponivelKwh) + ' antes do uso − ' + energiaTexto(r.saldoUtilizadoKwh) + ' utilizado = ' + energiaTexto(r.saldoRestanteKwh) + ' disponível após a fatura.');
  if(r.conciliacaoSaldo)partes.push(notaConciliacaoSaldo(r));
  if(r.creditoMesNaoUtilizadoKwh > 0 && !(r.cobrancaPeloEnviado && r.sobraParaSaldoKwh > 0)) partes.push('Injeção do mês não utilizada: ' + energiaTexto(r.creditoMesNaoUtilizadoKwh) + ' (separada do saldo anterior).');
  return partes.join(' ');
}
function resumoEnergiaHtml(profile, draft, cor){
  var r = resumoEnergiaDoDocumento(profile,draft), linhas = linhasResumoEnergia(r);
  return '<div style="padding:10px 14px;margin:8px 0;background:#f4f7f3;border-radius:6px">' +
    '<table style="width:100%;border-collapse:collapse">' + [0,2].map(function(i){
      return '<tr>' + linhas.slice(i,i+2).map(function(l){return '<td style="width:50%;padding:4px 8px 4px 0;vertical-align:top">' +
        '<div style="font-size:10px;color:#5c6f63;margin-bottom:2px">' + escapeHtml(l.rotulo) + '</div>' +
        '<div style="font-size:14px;font-weight:700;color:' + cor + '">' + escapeHtml(l.valor) + '</div></td>';}).join('') + '</tr>';
    }).join('') + '</table><p style="font-size:10px;color:#5c6f63;margin:6px 0 0;line-height:1.4">' + escapeHtml(notaResumoEnergia(r)) + '</p></div>';
}

/* Campos essenciais vêm do resumo físico; bases de fórmula nunca são chamadas de consumo real. */
var CAMPOS_ENERGIA_RESUMO = ['consumoTotal','consumoReal','injecaoTotal','saldoDisponivelKwh','saldoUtilizadoKwh','saldoRestanteKwh'];
/* Nomes e unidades são de apresentação; as chaves e as fórmulas permanecem iguais. */
var CAMPOS_INTERNOS_FATURA = ['saldoDelta','saldoDeltaEfetivo','saldoCobreNegativo','saldoJaCobrado',
  'injecaoEfetiva','consumoEfetivo','consumoAlocadoTotal','autoConsumo','valorFioBPorKwh',
  'somaComponentes','valorComSolar','liquidoTotal','fioBAlocadoTotal','ajusteConsumoExcedente',
  'descontoReal','multasEAdicionais'];
function camposOpcionaisCliente(profile){
  return camposDisponiveisPerfil(profile).filter(function(c){
    return CAMPOS_ENERGIA_RESUMO.indexOf(c.chave)===-1 && CAMPOS_INTERNOS_FATURA.indexOf(c.chave)===-1 && !/^lucro/i.test(c.chave);
  });
}
function apresentacaoCampoFatura(campo,profile,draft){
  var nomes={
    precoBase:'Preço da energia sem bandeira',taxaBandeira:'Bandeira tarifária por kWh',
    precoSemDesconto:'Preço da energia sem desconto',precoComDesconto:'Preço da energia com desconto',
    desconto:'Desconto contratado',descontoRS:'Economia com o desconto',descontoReal:'Economia estimada',
    injecaoTotal:'Energia gerada / injetada no mês',injecaoNaConta:'Energia injetada que aparece na conta',
    consumoTotal:'Consumo da conta principal',consumoReal:'Consumo total real',
    energiaAtiva:profile.possuiItensMultiplos?'Consumo registrado na conta principal':'Consumo não compensado',
    gastoNaoCompensado:'Gasto não compensado',adicionalBandeira:'Bandeira tarifária',
    iluminacao:'Iluminação pública',adicionais:'Outros adicionais',multas:'Multas',
    valorFaturaImpresso:'Conta da concessionária',valorFaturaInfo:'Conta da concessionária',
    injecaoSemDescontoRS:'Valor da energia sem desconto',injecaoComDescontoRS:'Valor da energia com desconto',
    valorSemSolar:'Gasto estimado sem energia solar',valorComSolar:'Cobrança de energia antes dos ajustes',
    fioB:'Fio B',fioBPonto:'Fio B do ponto',fioBAlocadoTotal:'Fio B total dos pontos',
    saldoDelta:'Variação do saldo no mês',saldoDeltaEfetivo:'Variação do saldo usada na cobrança',
    saldoCobreNegativo:'Saldo utilizado já cobrado anteriormente',saldoJaCobrado:'Saldo utilizado já cobrado anteriormente',
    saldoDisponivelKwh:'Saldo disponível antes do uso',saldoUtilizadoKwh:'Saldo utilizado',saldoRestanteKwh:'Saldo restante',
    injecaoEfetiva:'Energia considerada no cálculo da cobrança',consumoEfetivo:'Consumo considerado no cálculo da cobrança',
    consumoAlocadoTotal:'Consumo somado dos pontos',autoConsumo:'Diferença entre consumo e compensação da conta',
    valorFioBPorKwh:'Fio B por kWh',somaComponentes:'Total dos itens da concessionária',
    multasEAdicionais:'Multas e outros adicionais',liquidoTotal:'Cobrança de energia somada dos pontos',
    ajusteConsumoExcedente:'Abatimento referente ao saldo já cobrado'
  };
  var formato=campo.formato || 'numero',chave=campo.chave;
  if(['precoBase','taxaBandeira','precoSemDesconto','precoComDesconto','valorFioBPorKwh'].indexOf(chave)!==-1)formato='tarifa';
  else if(['desconto','descontoReal'].indexOf(chave)!==-1)formato='percentual';
  else if(['consumoTotal','consumoReal','energiaAtiva','consumoKwh','injecaoTotal','injecaoNaConta','injecaoEfetiva','consumoEfetivo','consumoAlocadoTotal','autoConsumo','saldoDelta','saldoDeltaEfetivo','saldoDisponivelKwh','saldoUtilizadoKwh','saldoRestanteKwh'].indexOf(chave)!==-1)formato='kwh';
  else if(['saldoCobreNegativo','saldoJaCobrado','pontoPrincipal'].indexOf(chave)!==-1)formato='booleano';
  var rotulo=nomes[chave] || campo.rotulo || chave;
  if(chave==='injecaoComDescontoRS' && draft && !profile.possuiItensMultiplos){
    var cliente=clienteDoDocumento(draft) || {};
    var abateFioB=(profile.formulas || []).some(function(f){return /\binjecaoComDescontoRS\s*=.*-\s*fioB\b/.test(f);});
    if(abateFioB && !cliente.locadorPagaFatura)rotulo+=' — Fio B já abatido';
  }
  var unidades={moeda:'R$',kwh:'kWh',tarifa:'R$/kWh',percentual:'%',booleano:'Sim/Não',numero:'número'};
  var unidade=unidades[formato] || 'número';
  rotulo=rotulo.replace(/\s*\((?:R\$\/kWh|R\$|kWh|%|Sim\/Não|número)\)\s*$/i,'');
  return {rotulo:rotulo+' ('+unidade+')',formato:formato};
}
/* Arredondamento apenas na apresentação: o scope e as fórmulas não são alterados. */
function formatarValorFatura(valor,formato,interno){
  if(valor===null || valor===undefined || !isFinite(Number(valor)))return 'Não informado';
  if(formato==='tarifa')return 'R$ '+Number(valor).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:interno?6:2})+'/kWh';
  if(formato==='numero')return interno ? fmtNum(Number(valor)) : Number(valor).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  return formatarValor(valor,formato);
}
function campoDocumento(campo,draft,interno){
  var profile=perfilDoDocumento(draft),sc=draft.scope || {},r=resumoEnergiaDoDocumento(profile,draft);
  var def=apresentacaoCampoFatura(campo,profile,draft),valor=sc[campo.chave];
  if(campo.chave==='consumoTotal' || campo.chave==='consumoReal'){
    valor=r.consumoRealKwh;def.rotulo='Consumo total real (kWh)';
  }
  if(campo.chave==='injecaoTotal')valor=r.injecaoMesKwh;
  return {chave:campo.chave,rotulo:def.rotulo,valor:formatarValorFatura(valor,def.formato,interno)};
}
function camposExtrasDocumento(profile,draft,interno){
  var vistos={};
  return camposOpcionaisCliente(profile).filter(function(c){
    if(vistos[c.chave])return false;vistos[c.chave]=true;
    return (draft.camposVisiveisEscolhidos || []).indexOf(c.chave)!==-1;
  }).map(function(c){return campoDocumento(c,draft,interno);});
}
function linhasFinanceirasDocumento(profile,draft){
  var total = Number(draft.scope[profile.chaveTotalFinal]) || 0;
  var repasse = Number(draft.repasseFatura) || 0, ajuste = Number(draft.ajuste) || 0;
  var locacao = total - repasse + ajuste;
  var linhas = [];
  if(profile.possuiItensMultiplos && draft.itensResultado && draft.itensResultado.length){
    var principal = draft.itensResultado.findIndex(function(it){return !!it.pontoPrincipal;});
    if(principal < 0) principal=0;
    var credito = draft.ajusteExcedenteAplicado === false ? 0 : Number(draft.ajusteExcedenteRS) || 0;
    var soma = 0;
    draft.itensResultado.forEach(function(it,i){
      var valor = (Number(it[draft.chaveItemValor]) || 0) - (i === principal ? credito : 0);
      soma += valor;
      linhas.push({rotulo:it.nome + (it.uc ? ' · UC ' + it.uc : ''), valor:fmtBRL(valor), valorNumerico:valor,
        consumo:energiaTexto(valorEnergiaInformado(it.consumoKwh))});
    });
    /* Perfis personalizados podem ter fórmulas finais além da soma dos pontos. */
    if(Math.abs(locacao-soma) > 0.000001) linhas.push({rotulo:'Complemento da regra de locação',valor:fmtBRL(locacao-soma),valorNumerico:locacao-soma,consumo:'—'});
  } else linhas.push({rotulo:'Locação de energia',valor:fmtBRL(locacao),valorNumerico:locacao});
  if(repasse !== 0) linhas.push({rotulo:'Repasse da concessionária',valor:fmtBRL(repasse),valorNumerico:repasse});
  if(ajuste !== 0) linhas.push({rotulo:ajuste > 0 ? 'Desconto / ajuste do mês' : 'Acréscimo / ajuste do mês',valor:fmtBRL(-ajuste),valorNumerico:-ajuste});
  return linhas;
}
function modeloDocumento(client,profile,draft,dc,interno){
  var r = resumoEnergiaDoDocumento(profile,draft);
  var entradas=[],calculados=[],vistos={};
  if(interno){
    (profile.variaveis || []).forEach(function(v){
      if(vistos[v.chave]) return; vistos[v.chave]=true;
      var c=campoDocumento({chave:v.chave,rotulo:v.rotulo,formato:v.formato},draft,true);
      /* A entrada original deve continuar disponível na auditoria, com rótulo próprio. */
      if(v.chave === 'consumoTotal') c={chave:v.chave,rotulo:'Consumo da conta principal informado ao cálculo (kWh)',valor:formatarValor(draft.scope[v.chave],v.formato)};
      entradas.push(c);
    });
    camposDisponiveisPerfil(profile).forEach(function(c){
      if(vistos[c.chave]) return;vistos[c.chave]=true;calculados.push(campoDocumento(c,draft,true));
    });
    if(r.conferenciaConsumoGD1){
      var gd1 = r.conferenciaConsumoGD1;
      entradas.push({chave:'consumoCompensadoKwh',rotulo:'Consumo compensado (kWh; ' + gd1.origem + ')',valor:energiaTexto(gd1.compensadoKwh)});
      calculados.push({chave:'totalConferenciaGD1',rotulo:'Consumo compensado + não compensado (kWh)',valor:energiaTexto(gd1.totalKwh)});
    }
  }
  var avisos=[];
  if(r.dadosDivergemDoCalculo) avisos.push('Os dados de energia do documento diferem das entradas do cálculo. Confira ambos; o total em reais foi preservado.');
  if(r.consumoNaoCobertoKwh > 0) avisos.push('O saldo disponível não cobre toda a diferença. Confira a parcela sem cobertura; a cobrança em reais segue o cálculo existente.');
  return {client:client,profile:profile,referencia:draft.referencia,total:fmtBRL(draft.scope[profile.chaveTotalFinal]),
    energia:r,financeiro:linhasFinanceirasDocumento(profile,draft),extras:camposExtrasDocumento(profile,draft,interno),
    entradas:entradas,calculados:calculados,avisos:avisos,observacoes:draft.observacoes || '',dc:dc};
}
function linhasContatoEmpresa(dc){
  var linhas=[];
  function adicionar(rotulo,valor){var t=limparTextoExibicao(valor);if(t)linhas.push(rotulo+': '+t);}
  adicionar('Endereço',dc.enderecoContato);
  adicionar('E-mail',dc.email);
  (dc.telefones || []).forEach(function(t){adicionar('Telefone',t);});
  return linhas;
}
function construirHtmlFatura(client,profile,draft,dc,qrDataUrl){
  var m=modeloDocumento(client,profile,draft,dc,false),cor=dc.corPrimaria || '#1B4D3E';
  function tabela(ls){return '<table class="fatura-tabela">'+ls.map(function(l){return '<tr><td>'+textoExibicao(l.rotulo)+'</td><td>'+textoExibicao(l.valor)+'</td></tr>';}).join('')+'</table>';}
  var estilo='<style>.fatura-cliente{font-family:Arial,Helvetica,sans-serif;max-width:698px;color:#16241d;font-size:12px;line-height:1.25;overflow-wrap:anywhere;box-sizing:border-box;background:#fff}.fatura-cliente *{box-sizing:border-box}.fatura-cliente .fatura-header{display:flex;justify-content:space-between;gap:18px;align-items:center;margin-bottom:8px}.fatura-cliente .fatura-header>div{flex:1;min-width:0}.fatura-cliente .fatura-logo{width:300px;max-width:44%;max-height:187px;object-fit:contain;flex-shrink:0}.fatura-cliente .fatura-tipo{font-size:12px;font-weight:700;color:'+escapeHtml(cor)+';letter-spacing:.6px}.fatura-cliente .fatura-muted{font-size:12px;color:#5c6f63}.fatura-cliente .fatura-cliente-id{margin:10px 0}.fatura-cliente .fatura-cliente-id strong{font-size:16px;display:block;margin-bottom:4px}.fatura-cliente .fatura-total{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;border-top:1px solid #dde5da;border-bottom:1px solid #dde5da;padding:8px 0;font-weight:700}.fatura-cliente .fatura-total strong{margin-left:auto;font-size:17px;color:'+escapeHtml(cor)+'}.fatura-cliente .fatura-metricas{display:grid;grid-template-columns:1fr 1fr;background:#f4f7f3;border-radius:5px;padding:10px;gap:9px 14px;margin:8px 0}.fatura-cliente .fatura-metricas strong{display:block;font-size:15px;color:'+escapeHtml(cor)+';margin-top:2px}.fatura-cliente .fatura-nota{font-size:12px;color:#5c6f63;margin:8px 0}.fatura-cliente h3{font-size:12px;color:'+escapeHtml(cor)+';margin:10px 0 5px;font-weight:700}.fatura-cliente .fatura-tabela{width:100%;border-collapse:collapse}.fatura-cliente .fatura-tabela td{padding:4px 0;vertical-align:top}.fatura-cliente .fatura-tabela td:first-child{width:75%;color:#5c6f63;padding-right:12px}.fatura-cliente .fatura-tabela td:last-child{text-align:right;font-weight:600}.fatura-cliente .fatura-extras{display:grid;grid-template-columns:1fr 1fr;gap:5px 12px;color:#5c6f63}.fatura-cliente .fatura-observacoes{white-space:pre-wrap;margin:0;color:#5c6f63}.fatura-cliente .fatura-pagamento{display:flex;justify-content:space-between;align-items:center;gap:16px;border:2px solid '+escapeHtml(cor)+';border-radius:8px;background:#f7faf6;padding:14px 16px;margin-top:12px;break-inside:avoid}.fatura-cliente .fatura-pagar-rotulo{font-size:12px;font-weight:700;color:'+escapeHtml(cor)+';letter-spacing:.4px}.fatura-cliente .fatura-pagar-valor{font-size:34px;font-weight:700;color:'+escapeHtml(cor)+';line-height:1.15;margin:2px 0 4px}.fatura-cliente .fatura-pagar-aviso{font-size:12px;color:#5c6f63;margin:0 0 10px}.fatura-cliente .fatura-pagar-pix{font-size:11px;font-weight:700;color:#5c6f63;margin-bottom:2px}.fatura-cliente .fatura-total-linha{display:flex;justify-content:space-between;gap:12px;border-top:1px solid #dde5da;margin-top:4px;padding-top:6px;font-weight:700;font-size:13px}.fatura-cliente .fatura-total-linha strong{color:'+escapeHtml(cor)+'}.fatura-cliente .fatura-pagamento>div{flex:1;min-width:0}.fatura-cliente .fatura-pagamento img{width:173px;height:173px;flex:none}.fatura-cliente .fatura-contatos{border-top:1px solid #dde5da;margin-top:10px;padding-top:6px;break-inside:avoid}.fatura-cliente .fatura-contatos p{margin:3px 0}.fatura-cliente .fatura-rodape{font-size:12px;color:#859387;margin:8px 0 0}@page{size:A4;margin:12mm}@media print{.fatura-cliente{max-width:none;width:100%;font-size:9pt;line-height:1.2;print-color-adjust:exact;-webkit-print-color-adjust:exact}.fatura-cliente .fatura-logo{width:225pt;max-height:140pt}.fatura-cliente .fatura-pagamento img{width:130pt;height:130pt}.fatura-cliente .fatura-muted,.fatura-cliente .fatura-nota,.fatura-cliente h3,.fatura-cliente .fatura-rodape{font-size:9pt}.fatura-cliente .fatura-header,.fatura-cliente .fatura-metricas,.fatura-cliente .fatura-pagamento,.fatura-cliente tr{break-inside:avoid}.fatura-cliente .fatura-tabela td{padding:3pt 0}.fatura-cliente .fatura-header img{max-width:44%}}</style>';
  return estilo+'<article class="fatura-cliente" aria-label="Fatura do cliente">'+
    '<header class="fatura-header"><div>'+IGCompanies.lines(dc).map(function(l,i){return i?'<div class="fatura-muted">'+textoExibicao(l)+'</div>':'<strong>'+textoExibicao(l)+'</strong>';}).join('')+'</div>'+
    (dc.logoBase64?(setTimeout(function(){prepararLogoPdf(dc.logoBase64).then(function(r){if(!r||!r.data)return;document.querySelectorAll('img.fatura-logo').forEach(function(im){if(im.getAttribute('data-logo-original')===String(dc.logoBase64.length))im.src=r.data;});});},0),'<img draggable="false" class="fatura-logo" data-logo-original="'+dc.logoBase64.length+'" style="width:auto;height:auto;max-height:148px;max-width:270px;object-fit:contain" src="'+escapeHtml(dc.logoBase64)+'" alt="Logo da empresa">'):'')+'</header>'+
    '<section class="fatura-cliente-id"><h3>IDENTIFICAÇÃO DO CLIENTE</h3>'+linhasIdentificacaoCliente(client).map(function(l){return '<div class="fatura-muted">'+textoExibicao(l)+'</div>';}).join('')+'<div class="fatura-muted">Referência: '+textoExibicao(m.referencia)+'</div></section>'+
    '<div class="fatura-metricas">'+linhasResumoEnergia(m.energia).map(function(l){return '<div><span class="fatura-muted">'+escapeHtml(l.rotulo)+'</span><strong>'+escapeHtml(l.valor)+'</strong></div>';}).join('')+'</div>'+
    '<p class="fatura-nota">'+escapeHtml(notaResumoEnergia(m.energia))+'</p>'+
    '<h3>COMPOSIÇÃO DA COBRANÇA</h3>'+tabela(m.financeiro)+'<div class="fatura-total-linha"><span>TOTAL A PAGAR</span><strong>'+escapeHtml(m.total)+'</strong></div>'+
    (m.extras.length?'<h3>DETALHES SELECIONADOS</h3><div class="fatura-extras">'+m.extras.map(function(l){return '<div>'+textoExibicao(l.rotulo)+': <strong>'+textoExibicao(l.valor)+'</strong></div>';}).join('')+'</div>':'')+
    (m.observacoes?'<h3>OBSERVAÇÕES</h3><p class="fatura-observacoes">'+escapeHtml(m.observacoes)+'</p>':'')+
    '<section class="fatura-pagamento"><div><div class="fatura-pagar-rotulo">VALOR A PAGAR</div><div class="fatura-pagar-valor">'+escapeHtml(m.total)+'</div><p class="fatura-pagar-aviso">Este é o valor total da fatura: já soma toda a composição da cobrança.'+(qrDataUrl?' O QR Code já vem com este valor.':'')+'</p><div class="fatura-pagar-pix">PAGAMENTO VIA PIX</div><strong>'+textoExibicao(client.chavePix || 'Chave não informada')+'</strong><div class="fatura-muted">'+textoExibicao([client.banco,client.beneficiario].filter(Boolean).join(' · '))+'</div>'+
    '</div>'+
    (qrDataUrl?'<img draggable="false" src="'+escapeHtml(qrDataUrl)+'" alt="QR Code para pagamento via Pix">':'')+'</section>'+
    (dc.textoRodape?'<p class="fatura-rodape">'+textoExibicao(dc.textoRodape)+'</p>':'')+'</article>';
}


function marcarFaturaDesatualizada(){
  var alerta=document.getElementById('saldo-alerta-topo');if(alerta){alerta.hidden=false;alerta.textContent='Os dados mudaram. Calcule novamente para atualizar o saldo.';}
  var movimentos=document.getElementById('saldo-movimentos');if(movimentos)movimentos.textContent='Calcule novamente para conferir os movimentos atuais.';
  var saldoFinal=document.getElementById('saldo-final-automatico');if(saldoFinal)saldoFinal.value='';
  if(!state.lastDraft)return;state.faturaDesatualizada=true;
  versaoDocumento++;
  limparArquivoPronto();
  var status=document.getElementById('emissao-status');if(status)status.textContent='Os dados mudaram. Calcule novamente antes de emitir a fatura.';
  conferirAtualizacaoFatura();
}
/* 1.10.91 (pedido do usuário): aviso fixo "Atualizar" (shared/atualizar.js) enquanto a fatura calculada estiver velha.
   O botão faz o mesmo que "Calcular orçamento"; o aviso some quando o cálculo volta a valer ou o rascunho é trocado. */
function conferirAtualizacaoFatura(){if(!window.IGAtualizar)return;var ativo=!!(state.lastDraft&&state.faturaDesatualizada&&state.activeTab==='novo');
  IGAtualizar.conferir('org-fatura',ativo,{titulo:'Fatura desatualizada',texto:' Os dados mudaram depois do cálculo. A fatura, o saldo e os PDFs na tela ainda são do cálculo anterior.',botao:'Atualizar cálculo',acao:function(){var b=document.querySelector('[data-action="calcular"]');if(b)b.click();}});}

/* ============================================================
   PREVIEW: DOCUMENTO DO CLIENTE (o gestor confere pelo PDF interno)
   ============================================================ */
function registroImportacaoHtml(d){var m=d.importacaoEquatorial,r=d.resumoEnergia && d.resumoEnergia.conciliacaoSaldo,out='';
  if(m)out+='<p class="hint">Fatura de origem: '+escapeHtml(m.arquivo || '')+' · '+escapeHtml(m.metodo || '')+' · UC '+escapeHtml(m.uc || '')+'. Leitura: '+escapeHtml(m.leituraInicio || '')+' a '+escapeHtml(m.leituraFim || '')+'. Conferida em '+escapeHtml(m.conferidoEm || '')+'.</p>';
  if(r)out+='<p class="hint">Conferência do saldo: '+escapeHtml(r.origem || '')+'. '+escapeHtml(r.motivo || '')+(r.diferencaKwh!==null?' Diferença registrada: '+fmtKwh(r.diferencaKwh)+'.':'')+'</p>';
  return out;
}
function linhasIdentificacaoCliente(client){return IGCompanies.clientLines(Object.assign({},client,{endereco:client.endereco||client.local,projeto:client.projeto||client.nomeUsina}));}
function emissaoEmpresaHtml(d){var cd=clienteDoDocumento(d)||{},emp=configDoDocumento(d)||{};return '<details class="panel emissao-empresa"'+(emp.nomeEmpresa?'':' open')+'><summary><strong>Empresa e cliente do PDF:</strong> '+escapeHtml(emp.nomeEmpresa||'nenhuma empresa escolhida')+' · '+escapeHtml(cd.nome||'cliente')+' <span class="hint">(alterar)</span></summary><div id="organization-company-issue">'+(companyService?IGCompanies.picker(companyService,configDoDocumento(d).id,'Empresa deste PDF'):'<a href="/empresas/">Cadastrar empresas no IG Base</a>')+'</div><p class="hint">Confira os dados antes de emitir. Alterações nesta prévia não modificam o cadastro do cliente nem faturas anteriores.</p><div class="field-row">'+[['nome','Cliente'],['documento','CPF/CNPJ'],['contato','Contato'],['email','E-mail'],['telefone','Telefone'],['local','Endereço'],['projeto','Projeto / unidade'],['uc','UC']].map(function(pair){var c=clienteDoDocumento(d)||{};return '<div class="field"><label>'+pair[1]+'</label><input data-issue-client="'+pair[0]+'" value="'+escapeHtml(c[pair[0]]||'')+'" maxlength="500"></div>';}).join('')+'</div></details>';}
function renderPreview(){
  var col = document.getElementById('preview-col');
  if(!col || !state.lastDraft) return;
  versaoDocumento++;
  limparArquivoPronto();
  var d = state.lastDraft;
  state.faturaDesatualizada=false;
  conferirAtualizacaoFatura();
  var profile = perfilDoDocumento(d);
  atualizarConsumoAutomatico(profile,d);

  /* O gestor confere os números pelo "Baixar PDF interno" — a tela fica só com o
     essencial: o que vai aparecer pro cliente, e os botões pra gerar os arquivos. */
  var camposDisp = camposOpcionaisCliente(profile);
  var checklistHtml = '<div class="panel"><h2>Detalhes extras para o cliente</h2><p class="hint">Energia em kWh; valores em R$; preços por kWh em R$/kWh; descontos em %. O resumo já traz consumo, injeção e saldo. Na fatura do cliente, os números aparecem com duas casas decimais; a conferência interna preserva mais precisão. Escolha somente os detalhes adicionais desejados.</p><div class="checklist">' +
    camposDisp.map(function(campo){
      var checked = d.camposVisiveisEscolhidos.indexOf(campo.chave) > -1;
      return '<label><input type="checkbox" class="campo-visivel-toggle" data-chave="' + campo.chave + '"' + (checked?' checked':'') + '> ' + escapeHtml(campoDocumento(campo,d).rotulo) + '</label>';
    }).join('') +
    '</div><span class="hint" style="font-size:11.5px;color:var(--ink-soft);display:block;margin-top:8px">' +
    (profile.possuiItensMultiplos ? 'Os pontos de consumo e o total sempre aparecem no documento; aqui você escolhe quais campos extras também aparecem.' : 'O valor final sempre aparece no documento; aqui você escolhe quais campos extras também aparecem.') +
    '</span>' +
    '<button type="button" class="btn btn-sm" data-action="salvar-campos-padrao" style="margin-top:10px">Salvar esses campos como padrão deste cliente</button>' +
    '</div>';

  var totalHtml = '<div class="panel"><div class="breakdown-row total"><span class="lbl">' +
    escapeHtml(profile.rotuloTotalCliente || 'Total final') + '</span><span class="val tabular">' +
    fmtBRL(d.scope[profile.chaveTotalFinal]) + '</span></div></div>';

  var botoesHtml = '<div class="emissao-toolbar"><button class="btn btn-primary" data-action="baixar-pdf">Baixar fatura PDF · 1 página</button><button class="btn" data-action="enviar-fatura-email">Enviar e-mails</button><button class="btn" data-action="salvar-historico">Salvar no histórico</button><button class="btn" data-action="copiar-whatsapp">Copiar resumo p/ WhatsApp</button></div>'+
    '<p class="hint" id="emissao-status" role="status">Confira a prévia abaixo.</p>';
  var secundariosHtml='<details class="panel exportacoes-secundarias"><summary>Outros formatos e conferência interna</summary><p class="hint">Para envio e impressão em uma folha, use o PDF do cliente. O documento interno mantém a conferência completa.</p><div class="btn-row"><button class="btn" data-action="baixar-png">PNG</button><button class="btn" data-action="baixar-doc">Word</button><button class="btn" data-action="baixar-pdf-interno">PDF interno</button></div></details>';

  var r = resumoEnergiaDoDocumento(profile,d);
  var avisos = modeloDocumento(clienteDoDocumento(d),profile,d,configDoDocumento(d),false).avisos;
  var avisoHtml = avisos.length ? '<div class="panel" style="border-color:#d5ad72"><b>Conferir dados de energia</b>' +
    avisos.map(function(a){return '<p class="hint">' + escapeHtml(a) + '</p>';}).join('') + '</div>' : '';
  var historicoAviso = d.id ? '<div class="panel"><b>Fatura do histórico</b><p class="hint">Valores originais salvos. Para mudar algum valor, use "Corrigir esta fatura".</p>'+saldoRegistroHtml(d)+registroImportacaoHtml(d)+'</div>' : '';
  var client = clienteDoDocumento(d);
  var documentoHtml = construirHtmlFatura(client,profile,d,configDoDocumento(d),null);
  col.innerHTML = historicoAviso + avisoHtml + botoesHtml +
    '<details class="panel" open><summary style="font-weight:600;cursor:pointer">Prévia da fatura do cliente</summary>' +
    '<div data-fatura-previa style="padding-top:14px">' + documentoHtml + '</div></details>' + emissaoEmpresaHtml(d) + registroTarifarioHtml(d) +
    '<details class="panel"><summary style="font-weight:600;cursor:pointer">Escolher detalhes extras</summary>' + checklistHtml + '</details>' + secundariosHtml;

  var emissaoSelect=col.querySelector('.ig-company-select');if(emissaoSelect)emissaoSelect.addEventListener('change',function(e){state.lastDraft=copiarDados(state.lastDraft);state.lastDraft.docConfigSnapshot=Object.assign(docConfigPadrao(),companyService.get(e.target.value)||{});renderPreview();});
  col.querySelectorAll('[data-issue-client]').forEach(function(inp){inp.addEventListener('change',function(){state.lastDraft=copiarDados(state.lastDraft);var c=copiarDados(clienteDoDocumento(state.lastDraft)||{});c[inp.dataset.issueClient]=inp.value.trim();state.lastDraft.clienteSnapshot=c;renderPreview();});});
  document.querySelectorAll('.campo-visivel-toggle').forEach(function(cb){
    cb.addEventListener('change', function(){
      var chave = cb.dataset.chave;
      var idx = state.lastDraft.camposVisiveisEscolhidos.indexOf(chave);
      if(cb.checked && idx === -1) state.lastDraft.camposVisiveisEscolhidos.push(chave);
      if(!cb.checked && idx > -1) state.lastDraft.camposVisiveisEscolhidos.splice(idx,1);
      var previa = col.querySelector('[data-fatura-previa]');
      if(previa) previa.innerHTML = construirHtmlFatura(clienteDoDocumento(state.lastDraft),perfilDoDocumento(state.lastDraft),state.lastDraft,configDoDocumento(state.lastDraft),null);
    });
  });
}
async function salvarCamposComoPadrao(){
  var d = state.lastDraft; if(!d) return;
  var client = state.clients.find(function(c){ return c.id === d.clientId; });
  if(!client) return;
  var clients=state.clients.map(function(c){return c.id === client.id ? Object.assign({},c,{camposVisiveisPadrao:d.camposVisiveisEscolhidos.slice()}) : c;});
  if(!await saveClients(clients)){toast('Não foi possível salvar os campos padrão. Confira a conexão e tente novamente.');return;}
  state.clients=clients;
  toast('Pronto — os próximos orçamentos deste cliente já vão começar com esses campos marcados.');
}

/* ============================================================
   HISTÓRICO
   ============================================================ */
var salvandoHistorico = false;
async function onSalvarHistorico(){
  if(state.lastDraft && !state.faturaDesatualizada && historicoAutomatico && state.quotes.some(function(x){return x.id===historicoAutomatico.id && x.clientId===state.lastDraft.clientId && x.referencia===state.lastDraft.referencia;})){await salvarHistoricoAutomatico();return;}
  if(!state.lastDraft){ faltaCampo('[data-action="calcular"]','Calcule um orçamento antes de salvar.'); return; }
  if(state.faturaDesatualizada){faltaCampo('[data-action="calcular"]','Os dados mudaram. Calcule novamente antes de salvar no histórico.');return;}
  if(salvandoHistorico) return;
  /* 1.10.71: o botão usa o mesmo caminho do salvamento automático (snapshot profundo, saldo conferido,
     PDF guardado) e, com ele, a regra de uma fatura por cliente e mês. */
  await salvarHistoricoAutomatico();
  if(state.activeTab === 'historico'){ renderTabContent(); }
}
function abrirQuote(id){
  var q = state.quotes.find(function(x){ return x.id === id; });
  if(!q) return;
  state.selectedClientId = q.clientId; state.activeTab = 'novo';
  renderSidebar(); renderTopbar(); renderTabs();
  document.getElementById('tab-content').innerHTML =
    '<div class="btn-row" style="margin-bottom:16px">' +
      '<button class="btn btn-primary" data-action="atualizar-fatura" data-id="' + q.id + '">Atualizar fatura</button>' +
      '<button class="btn" data-action="corrigir-quote" data-id="' + q.id + '">Corrigir esta fatura</button>' +
      '<button class="btn" data-action="duplicar-quote" data-id="' + q.id + '">Usar como base para novo orçamento</button>' +
      '<button class="btn" data-action="set-tab" data-tab="historico">Voltar ao histórico</button>' +
    '</div>'+avisoSaldoHistorico(q)+'<div id="preview-col" style="max-width:720px"></div>';
  state.lastDraft = copiarDados(q);
  renderPreview();
  var preview = document.getElementById('preview-col');
  if(preview && preview.scrollIntoView) preview.scrollIntoView({behavior:'smooth', block:'start'});
  toast(q.perfilSnapshot ? 'Fatura aberta com os valores originais do histórico.' : 'Fatura antiga aberta com os valores salvos. O perfil e os dados do cliente usam o cadastro atual.');
}
/* Datas de referência representam meses; um intervalo inclui os meses que o cruzam. */
function isoDia(ano,mes,dia){ return String(ano).padStart(4,'0') + '-' + String(mes).padStart(2,'0') + '-' + String(dia).padStart(2,'0'); }
function referenciaPeriodo(referencia){
  var ref=textoBusca(referencia), m=/^(\d{1,2})\/(\d{4})$/.exec(ref), mes,ano;
  if(m){mes=Number(m[1]);ano=Number(m[2]);}
  else{
    m=/^([a-z]+)[\/\s-]+(\d{4})$/.exec(ref);
    if(m){ano=Number(m[2]);mes=MESES_PT.findIndex(function(n){return textoBusca(n) === m[1] || textoBusca(n).slice(0,3) === m[1];})+1;}
    else {m=/^(\d{4})-(\d{2})$/.exec(ref);if(m){ano=Number(m[1]);mes=Number(m[2]);}}
  }
  if(!ano || !mes || mes > 12 || ano < 1000) return null;
  return {ano:ano,mes:mes,inicio:isoDia(ano,mes,1),fim:isoDia(ano,mes,new Date(Date.UTC(ano,mes,0)).getUTCDate())};
}
function dataSalvamentoPeriodo(q){
  var d=new Date(q.createdAt);if(!isFinite(d.getTime())) return null;
  var iso=isoDia(d.getFullYear(),d.getMonth()+1,d.getDate());
  return {ano:d.getFullYear(),inicio:iso,fim:iso};
}
function dataFiltroValida(valor){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  var p=valor.split('-').map(Number), d=new Date(Date.UTC(p[0],p[1]-1,p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth()+1 === p[1] && d.getUTCDate() === p[2];
}
function filtrosHistoricoPadrao(){return {escopo:'atual',cliente:'',tipo:'',ano:'',baseData:'referencia',de:'',ate:'',ordem:'recentes'};}
function filtrosHistorico(){ if(!state.filtrosHistorico) state.filtrosHistorico=filtrosHistoricoPadrao();return state.filtrosHistorico; }
function erroFiltrosHistorico(){
  var f=filtrosHistorico();
  if(f.ano && !/^\d{4}$/.test(f.ano)) return 'Informe um ano com quatro dígitos.';
  if((f.de && !dataFiltroValida(f.de)) || (f.ate && !dataFiltroValida(f.ate))) return 'Informe datas válidas para o período.';
  if(f.de && f.ate && f.de > f.ate) return 'A data inicial deve ser anterior ou igual à data final.';
  return '';
}
function clienteBuscaQuote(q){return q.clienteSnapshot || state.clients.find(function(c){return c.id === q.clientId;}) || {nome:'Cliente não encontrado'};}
function historicoItemsFiltrados(c){
  var f=filtrosHistorico(); if(erroFiltrosHistorico()) return [];
  var items=state.quotes.filter(function(q){
    if(f.escopo !== 'todos' && (!c || q.clientId !== c.id)) return false;
    var cliente=clienteBuscaQuote(q), atual=state.clients.find(function(x){return x.id === q.clientId;});
    var campos=dadosBuscaCliente(cliente).concat(dadosBuscaCliente(atual));
    (q.itensResultado || q.itens || []).forEach(function(p){campos.push(p.nome,p.uc);});
    if(!correspondeBusca(f.cliente,campos)) return false;
    if(f.tipo && tipoGDDoPerfil(perfilDoDocumento(q)) !== f.tipo) return false;
    var referencia=referenciaPeriodo(q.referencia), periodo=f.baseData === 'salvamento' ? dataSalvamentoPeriodo(q) : referencia;
    if((f.ano || f.de || f.ate) && !periodo) return false;
    if(f.ano && String(periodo.ano) !== f.ano) return false;
    if(f.de && periodo.fim < f.de) return false;
    if(f.ate && periodo.inicio > f.ate) return false;
    var salvo=dataSalvamentoPeriodo(q);
    return correspondeBusca(state.buscaHistorico,[q.referencia,salvo ? salvo.inicio.split('-').reverse().join('/') : '',
      referencia ? String(referencia.mes).padStart(2,'0')+'/'+referencia.ano : '']);
  });
  if(f.ordem !== 'recentes') return ordenarPorIdentificacao(items,f.ordem,clienteBuscaQuote);
  /* 1.10.74 (pedido do usuário): "Mais recentes" ordena pelo mês da fatura (Outubro antes de Setembro), não pela ordem em que
     foi salva; mesmo mês, a salva por último primeiro. Com "Data de salvamento" no filtro, continua pela data de salvamento. */
  var porSalvamento=f.baseData==='salvamento';
  return items.slice().sort(function(a,b){
    var salvoA=Date.parse(a.updatedAt||a.createdAt)||0,salvoB=Date.parse(b.updatedAt||b.createdAt)||0;
    if(porSalvamento)return salvoB-salvoA;
    return chaveReferenciaOrdem(b.referencia)-chaveReferenciaOrdem(a.referencia) || salvoB-salvoA;
  });
}
/* 1.10.71: faturas repetidas do mesmo mês salvas antes desta versão ficam marcadas para o usuário escolher qual excluir. */
function avisoMesRepetidoHtml(q){var n=faturasMesmoMes(q.clientId,q.referencia,q.id).length;return n?'<p class="aviso-mes-repetido" role="note"><strong>Mês repetido:</strong> este cliente tem '+(n+1)+' faturas de '+escapeHtml(textoExibicao(q.referencia))+'. Deixe só a correta e exclua as outras.</p>':'';}
function historicoItemHtml(q){
  var p=perfilDoDocumento(q), cliente=clienteBuscaQuote(q), local=localCliente(cliente);
  var data=new Date(q.createdAt), dataStr=isFinite(data.getTime()) ? data.toLocaleDateString('pt-BR') : 'não informada';
  var totalStr=fmtBRL((q.scope || {})[p ? p.chaveTotalFinal : 'valorFinal']);
  var saldo=q.resumoEnergia ? valorEnergiaInformado(q.resumoEnergia.saldoRestanteKwh) : null;
  return '<div class="history-item"><label class="hist-marcar"><input type="checkbox" data-hist-sel="' + escapeHtml(q.id) + '" aria-label="Marcar a fatura ' + escapeHtml(textoExibicao(q.referencia)) + '"></label><div class="info"><b>' + textoExibicao(cliente.nome) + ' — ' + textoExibicao(q.referencia) + ' — ' + totalStr + '</b> ' +
    '<span>' + (tipoGDDoPerfil(p) || 'Perfil personalizado') + (cliente.uc ? ' · UC: '+textoExibicao(cliente.uc) : '') + (local ? ' · Local: '+textoExibicao(local) : '') + '</span> ' +
    '<span>Salvo em ' + dataStr + '</span> ' +
    '<span><strong>Saldo disponível após a fatura:</strong> ' + escapeHtml(energiaTexto(saldo)) + '</span>' + envioHistoricoHtml(q) + '</div>' + avisoSaldoHistorico(q) + avisoMesRepetidoHtml(q) +
    '<div class="btn-row"><button class="btn" data-action="abrir-quote" data-id="' + escapeHtml(q.id) + '">Abrir fatura</button>' +
    (q.importacaoEquatorial && (q.importacaoEquatorial.pdfCaminho || q.importacaoEquatorial.uc) ? '<button class="btn" data-action="fatura-original-quote" data-id="' + escapeHtml(q.id) + '" title="O PDF da Equatorial usado nesta fatura">Fatura original (PDF)</button>' : '') +
    '<button class="btn" data-action="atualizar-fatura" data-id="' + escapeHtml(q.id) + '" title="Refaz com o cadastro atual do cliente, sem importar a fatura de novo">Atualizar</button>' +
    '<button class="btn" data-action="corrigir-quote" data-id="' + escapeHtml(q.id) + '">Corrigir</button>' +
    '<button class="btn" data-action="duplicar-quote" data-id="' + escapeHtml(q.id) + '">Usar como base</button>' +
    '<button class="btn btn-danger" data-action="delete-quote-confirm" data-id="' + escapeHtml(q.id) + '">Excluir</button></div></div>';
}
function historicoListaHtml(c){
  var erro=erroFiltrosHistorico();if(erro) return '<div class="empty-state" role="alert"><p>'+escapeHtml(erro)+'</p></div>';
  var items=historicoItemsFiltrados(c);
  return '<p class="hint">' + items.length + ' fatura(s) encontrada(s).</p>' +
    (items.length > 1 ? '<div class="hist-acoes"><label class="checkbox-field"><input type="checkbox" id="hist-todos"> Marcar todas</label><button type="button" class="btn btn-danger" data-action="excluir-marcadas" disabled>Excluir marcadas</button></div>' : '') +
    (items.length ? items.map(historicoItemHtml).join('') : '<div class="empty-state"><p>Nenhuma fatura corresponde aos filtros selecionados.</p></div>');
}
function resumoFiltrosHistorico(){
  var f=filtrosHistorico(),partes=[];
  if(f.tipo)partes.push(f.tipo);
  if(f.ano)partes.push('Ano '+f.ano);
  if(f.de || f.ate)partes.push((f.de?f.de.split('-').reverse().join('/'):'Início')+' até '+(f.ate?f.ate.split('-').reverse().join('/'):'hoje em diante'));
  if(f.baseData==='salvamento')partes.push('Por salvamento');
  if(state.buscaHistorico)partes.push('Referência: '+state.buscaHistorico);
  return partes;
}
function buscaHistoricoInputHtml(){
  var f=filtrosHistorico();
  function select(id,label,key,opcoes){return '<div class="field"><label for="'+id+'">'+label+'</label><select id="'+id+'" data-filtro-historico="'+key+'">'+opcoesFiltro(opcoes,f[key])+'</select></div>';}
  function input(id,label,key,tipo,placeholder){return '<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="'+tipo+'" data-filtro-historico="'+key+'" value="'+escapeHtml(f[key])+'"'+(placeholder?' placeholder="'+placeholder+'"':'')+'></div>';}
  return '<div class="panel filtros-historico" aria-label="Filtros de faturas">'+
    '<div class="historico-busca-principal">'+
      input('hist-cliente','Buscar cliente','cliente','search','Nome, documento, UC ou local')+
      select('hist-escopo','Consultar','escopo',[['atual','Cliente selecionado'],['todos','Todos os clientes']])+
      select('hist-ordem','Ordenar','ordem',[['recentes','Mês mais recente'],['cliente-az','Cliente: A–Z'],['cliente-za','Cliente: Z–A'],['local-az','Cidade: A–Z'],['local-za','Cidade: Z–A']])+'</div>'+
    '<details class="historico-mais-filtros" id="hist-filtros-secundarios"><summary>Mais filtros <span id="hist-filtros-quantidade"></span></summary><div class="filtros-grid">'+
      select('hist-tipo','Tipo de usina','tipo',[['','Todos os tipos'],['GD1','GD1'],['GD2','GD2']])+
      select('hist-base-data','Filtrar datas por','baseData',[['referencia','Mês da fatura'],['salvamento','Data de salvamento']])+
      input('hist-ano','Ano','ano','text','Ex.: 2026')+input('hist-de','De','de','date','')+input('hist-ate','Até','ate','date','')+
      '<div class="field"><label for="busca-historico">Referência ou data</label><div class="busca-wrap">'+ICON_SEARCH+
      '<input type="search" id="busca-historico" class="busca-input" placeholder="Ex.: 09/2026" value="'+escapeHtml(state.buscaHistorico || '')+'" autocomplete="off">'+
      (state.buscaHistorico?'<button type="button" class="busca-clear" data-action="limpar-busca-historico" aria-label="Limpar busca">'+ICON_X+'</button>':'')+'</div></div></div>'+
      '<p class="hint" id="hist-periodo-dica"></p></details>'+
    '<div class="filtros-footer"><p class="hint" id="hist-filtros-ativos" aria-live="polite"></p><button type="button" class="btn btn-ghost" data-action="limpar-filtros-historico">Limpar filtros</button></div></div>';
}
function atualizarResumoFiltrosHistorico(){
  var partes=resumoFiltrosHistorico(),ativo=document.getElementById('hist-filtros-ativos'),contador=document.getElementById('hist-filtros-quantidade');
  if(ativo)ativo.textContent=partes.length?'Filtros ativos: '+partes.join(' · '):'Todos os tipos e períodos.';
  if(contador)contador.textContent=partes.length?'('+partes.length+' ativos)':'';
  var dica=document.getElementById('hist-periodo-dica');if(dica)dica.textContent=filtrosHistorico().baseData==='referencia'
    ?'O período inclui os meses da fatura que cruzam as datas escolhidas.'
    :'O período usa o dia do salvamento, no horário do navegador.';
}
function atualizarListaHistorico(){
  var list=document.getElementById('historico-list');if(list)list.innerHTML=historicoListaHtml(selectedClient());
  atualizarResumoFiltrosHistorico();
  var wrap=document.querySelector('#hist-filtros-secundarios .busca-wrap');if(wrap){
    var botao=wrap.querySelector('.busca-clear');
    if(state.buscaHistorico && !botao)wrap.insertAdjacentHTML('beforeend','<button type="button" class="busca-clear" data-action="limpar-busca-historico" aria-label="Limpar busca">'+ICON_X+'</button>');
    if(!state.buscaHistorico && botao)botao.remove();
  }
}
function limparBuscaHistorico(){state.buscaHistorico='';var input=document.getElementById('busca-historico');if(input){input.value='';input.focus();}atualizarListaHistorico();}
function renderHistorico(){
  /* 1.10.66: cliente editado a partir do Histórico também recebe o aviso com "Atualizar fatura". */
  var c=selectedClient(),avisoHist='';
  if(avisoClienteEditado && c && avisoClienteEditado===c.id){var qa=faturaParaAtualizar(c.id);
    if(qa)avisoHist='<div id="aviso-cliente-editado" class="aviso-cliente-editado" role="status"><p><strong>Dados do cliente atualizados.</strong> Atualize a fatura de '+escapeHtml(qa.referencia||'')+' com os dados novos, sem importar a fatura de novo. Você confere antes e depois antes de salvar.</p><button type="button" class="btn btn-primary" data-action="atualizar-fatura" data-id="'+escapeHtml(qa.id)+'">Atualizar fatura de '+escapeHtml(qa.referencia||'')+'</button></div>';
    avisoClienteEditado=null;}
  document.getElementById('tab-content').innerHTML=avisoHist+emailsFaltandoHtml()+buscaHistoricoInputHtml()+'<div id="historico-list" aria-live="polite">'+historicoListaHtml(c)+'</div>';
  atualizarResumoFiltrosHistorico();
}
/* 1.10.105: e-mails para o envio das faturas. Mostra os clientes sem e-mail no cadastro e deixa preencher todos de uma vez. */
var EMAIL_VALIDO=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function emailsFaltandoHtml(){
  var faltam=(state.clients||[]).filter(function(c){ return !c.arquivado && !String(c.email||'').trim(); }) /* revisão M1: arquivados ficam de fora */.sort(function(a,b){ return String(a.nome||'').localeCompare(String(b.nome||''),'pt-BR'); });
  if(!faltam.length) return '';
  return '<details class="panel emails-faltando"><summary><strong>'+faltam.length+(faltam.length===1?' cliente sem e-mail':' clientes sem e-mail')+'</strong> para o envio das faturas. Preencher agora</summary>'+
    '<p class="hint">Preencha os que souber e clique em Salvar. Quem ficar em branco continua sem e-mail.</p><div class="emails-faltando-lista">'+
    faltam.map(function(c){ return '<label><span>'+escapeHtml(c.nome||'Sem nome')+(c.uc?' <span class="tiny">UC '+escapeHtml(c.uc)+'</span>':'')+'</span><input type="email" data-email-cliente="'+escapeHtml(c.id)+'" autocomplete="off" placeholder="email@cliente.com"></label>'; }).join('')+
    '</div><p class="hint" id="emails-faltando-msg" role="alert"></p><div class="btn-row"><button type="button" class="btn btn-primary" data-action="salvar-emails-clientes">Salvar e-mails</button></div></details>';
}
async function salvarEmailsClientes(btn){
  var novos={},erros=[];
  document.querySelectorAll('[data-email-cliente]').forEach(function(i){ var v=i.value.trim().toLowerCase(); if(!v) return; if(!EMAIL_VALIDO.test(v)){ erros.push(v); i.setAttribute('aria-invalid','true'); } else { novos[i.dataset.emailCliente]=v; i.removeAttribute('aria-invalid'); } });
  var msg=document.getElementById('emails-faltando-msg');
  if(erros.length){ msg.textContent='Confira: '+erros.join(', ')+'.'; return; }
  var ids=Object.keys(novos); if(!ids.length){ msg.textContent='Preencha pelo menos um e-mail.'; return; }
  btn.disabled=true;
  try{
    var clientes=state.clients.map(function(c){ return novos[c.id] && !String(c.email||'').trim() ? Object.assign({},c,{email:novos[c.id]}) : c; });
    if(await salvarColecoesEstado([{campo:'clients',chave:'usinas:v2:clients',valor:clientes}])){ toast(ids.length===1?'E-mail salvo no cadastro.':ids.length+' e-mails salvos no cadastro.'); renderHistorico(); }
  }finally{ btn.disabled=false; }
}


function atualizarFiltroLista(target){
  if(target.id === 'tipo-cliente'){state.tipoCliente=target.value;atualizarListaClientes();}
  if(target.id === 'ordem-cliente'){state.ordemCliente=target.value;atualizarListaClientes();}
  if(target.id === 'situacao-cliente'){state.situacaoCliente=target.value;atualizarListaClientes();}
  if(target.id === 'mes-fechamento'){state.mesFechamento=target.value;atualizarListaClientes();if(state.activeTab==='mes'){renderTopbar();renderTabs();renderTabContent();}}
  if(target.id === 'so-pendentes'){state.soPendentesMes=target.checked;atualizarListaClientes();}
  var chave=target.dataset && target.dataset.filtroHistorico;
  if(chave && Object.prototype.hasOwnProperty.call(filtrosHistorico(),chave)){filtrosHistorico()[chave]=target.value;atualizarListaHistorico();}
}
function limparFiltrosClientes(){state.buscaCliente='';state.tipoCliente='';state.ordemCliente='cliente-az';state.situacaoCliente='';state.soPendentesMes=false;renderSidebar();}
function limparFiltrosHistorico(){state.buscaHistorico='';state.filtrosHistorico=filtrosHistoricoPadrao();renderHistorico();}

function corrigirQuote(id){
  var q=state.quotes.find(function(x){return x.id===id;});if(!q)return;
  if(!confirm('Corrigir a fatura de '+q.referencia+'?\n\nOs dados dela voltam para o lançamento. Ao calcular de novo, a fatura salva é substituída pela corrigida.'))return;
  duplicarQuote(id);historicoAutomatico={id:q.id};toast('Dados da fatura de '+q.referencia+' carregados. Altere o que precisar e clique em Calcular orçamento: a fatura salva será substituída.');
}
/* 1.10.66 (pedido do usuário): "Atualizar fatura". Depois de mudar o cadastro do cliente (e-mail, dados, valores fixos),
   refaz a fatura salva com os mesmos dados do mês (os da fatura lida) e o cadastro atual, sem importar o PDF de novo.
   Mostra antes e depois e só substitui a fatura do histórico quando o usuário confirmar. */
function chaveReferenciaOrdem(ref){var p=referenciaPeriodo(ref);return p?p.ano*100+p.mes:0;}
function faturaParaAtualizar(clientId){
  var atual=historicoAutomatico && state.quotes.find(function(x){return x.id===historicoAutomatico.id && x.clientId===clientId;});
  if(atual)return atual;
  return state.quotes.filter(function(x){return x.clientId===clientId;}).sort(function(a,b){
    return chaveReferenciaOrdem(b.referencia)-chaveReferenciaOrdem(a.referencia) || String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||''));
  })[0] || null;
}
function totalDocumento(d){var p=d && perfilDoDocumento(d);var n=p && d.scope ? Number(d.scope[p.chaveTotalFinal]) : NaN;return isFinite(n)?n:null;}
var atualizacaoFatura=null;
function atualizarFaturaCadastro(id){
  var q=state.quotes.find(function(x){return x.id===id;});if(!q)return;
  var antes=totalDocumento(q),clienteAntes=clienteDoDocumento(q)||{};
  duplicarQuote(id);historicoAutomatico={id:q.id};
  onCalcular();
  var d=state.lastDraft;
  if(!d || state.faturaDesatualizada || d.clientId!==q.clientId || d.referencia!==q.referencia){
    atualizacaoFatura=null;
    toast('Dados da fatura de '+q.referencia+' carregados com o cadastro atual. Confira os campos destacados e clique em Calcular orçamento: a fatura salva será substituída.');
    return;
  }
  var depois=totalDocumento(d),clienteDepois=clienteDoDocumento(d)||{};
  var campos=[['nome','Nome'],['email','E-mail'],['documento','CPF/CNPJ'],['endereco','Endereço'],['telefone','Telefone'],['uc','UC']];
  var mudancas=campos.filter(function(c){return String(clienteAntes[c[0]]||'')!==String(clienteDepois[c[0]]||'');}).map(function(c){
    return '<li><strong>'+c[1]+':</strong> '+escapeHtml(clienteAntes[c[0]]||'—')+' → '+escapeHtml(clienteDepois[c[0]]||'—')+'</li>';}).join('');
  var mudouValor=antes===null || depois===null || Math.abs(antes-depois)>=0.005;
  atualizacaoFatura={id:q.id,clientId:q.clientId,referencia:q.referencia};
  document.getElementById('modal-root').innerHTML =
    '<div class="modal-overlay" data-action="close-modal-bg"><div class="modal" data-stop-close style="max-width:560px">' +
    '<button class="modal-close" data-action="close-modal" aria-label="Fechar">✕</button>' +
    '<h2>Atualizar a fatura de '+escapeHtml(q.referencia||'')+'</h2>' +
    '<p class="hint">A fatura foi refeita com os mesmos dados do mês e o cadastro atual do cliente. Confira e salve para substituir a fatura do histórico.</p>' +
    '<div class="breakdown-row"><span class="lbl">Total antes</span><span class="val tabular">'+(antes===null?'—':fmtBRL(antes))+'</span></div>' +
    '<div class="breakdown-row"><span class="lbl">Total atualizado</span><span class="val tabular"><strong>'+(depois===null?'—':fmtBRL(depois))+'</strong></span></div>' +
    (mudouValor?'<p class="hint"><strong>O valor mudou.</strong> Confira a prévia ao lado antes de salvar.</p>':'<p class="hint">O valor não mudou.</p>') +
    (mudancas?'<p class="hint">Dados do cliente que mudaram:</p><ul class="hint">'+mudancas+'</ul>':'<p class="hint">Nenhum dado de contato do cliente mudou.</p>') +
    '<div class="btn-row" style="justify-content:flex-end"><button class="btn btn-ghost" data-action="close-modal">Agora não</button><button class="btn btn-primary" data-action="confirmar-atualizar-fatura">Salvar fatura atualizada</button></div>' +
    '</div></div>';
}
async function confirmarAtualizarFatura(){
  var a=atualizacaoFatura,d=state.lastDraft;atualizacaoFatura=null;closeModal();
  if(!a || !d || state.faturaDesatualizada || d.clientId!==a.clientId || d.referencia!==a.referencia){toast('Os dados mudaram. Clique em Calcular orçamento para salvar a fatura atualizada.');return;}
  historicoAutomatico={id:a.id};
  await salvarHistoricoAutomatico();
}
function duplicarQuote(id){
  var q = state.quotes.find(function(x){ return x.id === id; });
  if(!q) return;
  state.selectedClientId = q.clientId; state.activeTab = 'novo';
  state.lastDraft = null;
  renderSidebar(); renderTopbar(); renderTabs(); renderNovoOrcamento();
  state.lastDraft = null;
  var preview = document.getElementById('preview-col');
  if(preview) preview.innerHTML = '<div class="panel">Dados carregados como base. Clique em Calcular orçamento para gerar o novo resultado.</div>';
  setReferenciaAtual(q.referencia);
  setIf('f-ajuste', numeroParaFormulario(q.ajuste));
  setIf('f-observacoes', q.observacoes);
  restaurarEnergiaDocumento(q.energiaDocumentoInputs);
  Object.keys(q.valoresEntrada||{}).forEach(function(chave){
    var el = document.querySelector('.in-mensal[data-chave="'+chave+'"]');
    if(!el) return;
    if(el.type === 'checkbox') el.checked = !!q.valoresEntrada[chave];
    else el.value = numeroParaFormulario(q.valoresEntrada[chave]);
  });
  /* 1.10.73 (revisão R1): preço do kWh e bandeira são os da própria fatura escolhida (fixosEntrada),
     não os da última fatura do cliente que o formulário novo traz. */
  if(typeof TARIFAS_DO_MES !== 'undefined')TARIFAS_DO_MES.forEach(function(chave){
    var v = q.fixosEntrada && q.fixosEntrada[chave], el = document.querySelector('.in-tarifa[data-chave="'+chave+'"]');
    if(el && typeof v === 'number' && isFinite(v)) el.value = numeroParaFormulario(v);
  });
  var origemT = document.getElementById('tarifas-mes-origem');
  if(origemT && q.fixosEntrada) origemT.textContent = 'Cobrança: kWh × (preço × (1 − desconto) + bandeira). Preenchidos com os da fatura de ' + (q.referencia || 'origem') + ' (a que está sendo corrigida/usada como base). Ajuste aqui se precisar.';
  if(q.itens && q.itens.length){
    var profile = getProfile(selectedClient().profileId);
    var wrap = document.getElementById('pontos-container');
    if(wrap && profile){ wrap.innerHTML = q.itens.map(function(it){ return itemInputRowHtml(profile, it.nome, it.uc, it); }).join(''); }
  }
  saldoContextoFormulario=q.saldoTransferencia ? copiarDados(q.saldoTransferencia) : {modo:'manual',identidade:identidadeSaldoFormulario(),referencia:getReferenciaAtual(),motivo:'Fatura anterior usada como base',aviso:'Saldo inicial da base preservado. Troque o mês para recuperar o saldo cronologicamente anterior.'};
  setIf('saldo-correcao-motivo',saldoContextoFormulario.motivo || '');renderOrigemSaldo();
  importacaoFormulario=q.importacaoEquatorial ? copiarDados(q.importacaoEquatorial) : null;modoLancamentoFormulario=q.modoLancamento || (importacaoFormulario?'fatura':'manual');var modo=document.getElementById('lancamento-modo');if(modo)modo.value=modoLancamentoFormulario;atualizarModoLancamento();
  document.getElementById('confirmar-saldo-conta').checked=!!q.confirmarSaldoConta;atualizarResumoLancamento();
  setIf('motivo-conciliacao-saldo',q.motivoConciliacaoSaldo || '');renderPeriodoConta();
  toast('Dados carregados como base. O novo cálculo usará o perfil e as configurações atuais.');
}
/* 1.10.53 (pedido do usuário): excluir várias faturas do histórico de uma vez. Só apaga os registros; o rateio e o cálculo não mudam. */
async function excluirMarcadas(){
  var ids=Array.from(document.querySelectorAll('[data-hist-sel]:checked')).map(function(x){return x.getAttribute('data-hist-sel');});
  if(!ids.length)return;
  if(!confirm('Excluir '+ids.length+(ids.length>1?' faturas':' fatura')+' do histórico?\n\nIsso não pode ser desfeito.'))return;
  var quotes=state.quotes.filter(function(q){return ids.indexOf(q.id)<0;});
  if(!await saveQuotes(quotes)){toast('Não foi possível excluir. Confira a conexão e tente novamente.');return;}
  var removidas=state.quotes.filter(function(q){return ids.indexOf(q.id)>=0;});
  state.quotes=quotes;apagarPdfsEquatorialSemUso(removidas);renderHistorico();toast(ids.length>1?ids.length+' faturas excluídas do histórico.':'Fatura excluída do histórico.');
}
document.addEventListener('change',function(e){var t=e.target;if(!t || !t.matches)return;
  if(t.id==='hist-todos')Array.from(document.querySelectorAll('[data-hist-sel]')).forEach(function(x){x.checked=t.checked;});
  if(t.id==='hist-todos' || t.matches('[data-hist-sel]')){var n=document.querySelectorAll('[data-hist-sel]:checked').length,b=document.querySelector('[data-action="excluir-marcadas"]');if(b){b.disabled=!n;b.textContent=n?'Excluir marcadas ('+n+')':'Excluir marcadas';}}
});
async function deleteQuote(id){
  var quotes = state.quotes.filter(function(q){ return q.id !== id; });
  if(!await saveQuotes(quotes)){toast('Não foi possível excluir a fatura. Confira a conexão e tente novamente.');return;}
  var removidas = state.quotes.filter(function(q){ return q.id === id; });
  state.quotes = quotes; apagarPdfsEquatorialSemUso(removidas);
  renderHistorico();
  toast('Orçamento excluído.');
}

/* ============================================================
   DOWNLOAD — PNG / PDF / WORD (cliente) e PDF (interno)
   ============================================================ */
async function baixarDoc(){
  var d = state.lastDraft;
  if(!iniciarExportacao(d,'Word')) return;
  try{
  var client = clienteDoDocumento(d);
  var profile = perfilDoDocumento(d);
  if(!client || !profile) throw new Error('Os dados desta fatura não estão disponíveis. Abra a fatura novamente.');
  var dc = configDoDocumento(d);
  var qrDataUrl = await gerarQrPixDataUrl(client, d.scope[profile.chaveTotalFinal]);
  var corpo = construirHtmlFatura(client, profile, d, dc, qrDataUrl);
  var html = "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>" +
    "<head><meta charset='utf-8'><title>Fatura</title></head><body>" + corpo + "</body></html>";
  var blob = new Blob(['\ufeff', html], { type:'application/msword' });
  var nomeArquivo = nomeArquivoDocumento(client, d.referencia, 'FATURA') + '.doc';
  if(!conferirDraftExportacao(d)) return;
  await compartilharOuBaixarBlob(blob, nomeArquivo, 'application/msword');
  }catch(e){erroExportacao(e,'Não foi possível gerar o Word. Tente novamente.');}
  finally{finalizarExportacao();}
}
/* ============================================================
   PIX — payload BR Code (padrão EMV/Banco Central) + QR Code visual
   ============================================================ */
function bytesUtf8Pix(str){
  return new TextEncoder().encode(str).length;
}
function tlvPix(id, value){
  var len = String(bytesUtf8Pix(value));
  while(len.length < 2) len = '0' + len;
  return id + len + value;
}
function crc16Pix(str){
  var crc = 0xFFFF;
  for(var i=0;i<str.length;i++){
    crc ^= (str.charCodeAt(i) << 8);
    for(var j=0;j<8;j++){
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
  }
  var hex = crc.toString(16).toUpperCase();
  while(hex.length < 4) hex = '0' + hex;
  return hex;
}
/* Remove acentos e troca por espaço qualquer caractere que não seja letra,
   número ou espaço (mantendo as palavras separadas) — exigido pelo padrão EMV
   pros campos de texto (nome do beneficiário, cidade). */
function sanitizarTextoEmv(s, maxLen){
  var limpo = String(s||'')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g,' ').trim();
  return limpo.slice(0, maxLen);
}
/* Validação de CPF pelos dígitos verificadores — usada só pra desambiguar CPF
   de celular quando os dois têm 11 dígitos (ex.: CPF "12345678909" e celular
   "62999674430" têm a mesma quantidade de dígitos, mas só um passa no
   checksum oficial de CPF). */
function ehCpfValidoPix(cpf){
  if(!/^\d{11}$/.test(cpf)) return false;
  if(/^(\d)\1{10}$/.test(cpf)) return false;
  var soma = 0, resto, i;
  for(i=1;i<=9;i++) soma += parseInt(cpf.charAt(i-1),10) * (11-i);
  resto = (soma*10) % 11; if(resto===10||resto===11) resto=0;
  if(resto !== parseInt(cpf.charAt(9),10)) return false;
  soma = 0;
  for(i=1;i<=10;i++) soma += parseInt(cpf.charAt(i-1),10) * (12-i);
  resto = (soma*10) % 11; if(resto===10||resto===11) resto=0;
  if(resto !== parseInt(cpf.charAt(10),10)) return false;
  return true;
}
/* Identifica o tipo da chave Pix (telefone / CPF / CNPJ / e-mail / aleatória)
   a partir de QUALQUER formato digitado (com parênteses, traços, espaços,
   pontos, barras, com ou sem +55) e devolve ela já limpa, exatamente no
   formato que o Banco Central exige dentro do payload — sem isso, o
   Mercado Pago (validação rígida) recusa o QR mesmo que outros bancos leiam. */
function higienizarChavePix(chaveRaw){
  var bruta = String(chaveRaw||'').trim();
  if(!bruta) return '';

  if(bruta.indexOf('@') > -1) return bruta.toLowerCase().replace(/\s+/g,'');

  var evp = bruta.toLowerCase();
  if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(evp)) return evp;

  var comMais = bruta.indexOf('+') === 0;
  var digitos = bruta.replace(/\D/g,'');

  if(digitos.length === 14) return digitos;                     // CNPJ
  if(digitos.length === 11){
    if(ehCpfValidoPix(digitos)) return digitos;                 // CPF
    return '+55' + digitos;                                     // celular sem +55
  }
  if(digitos.length === 10) return '+55' + digitos;              // fixo sem +55
  if(comMais && (digitos.length === 12 || digitos.length === 13)) return '+' + digitos;
  if(!comMais && (digitos.length === 12 || digitos.length === 13) && digitos.indexOf('55') === 0) return '+' + digitos;

  return bruta; // não bateu em nenhum padrão reconhecido — devolve só com espaços das pontas já removidos
}
/* Gera o "copia e cola" do Pix (BR Code) com o valor exato do mês — o cliente
   escaneia e o valor já vem preenchido certinho, sem digitar nada. */
function gerarPayloadPix(chave, nomeBeneficiario, cidade, valor){
  var chaveLimpa = higienizarChavePix(chave);
  var nome = sanitizarTextoEmv(nomeBeneficiario || 'SOLAR ORGANIZATION', 25) || 'SOLAR ORGANIZATION';
  var cid = sanitizarTextoEmv(cidade || 'BRASIL', 15) || 'BRASIL';

  var merchantInfo = tlvPix('00','br.gov.bcb.pix') + tlvPix('01', chaveLimpa);
  var payload =
    tlvPix('00','01') +
    tlvPix('01','11') +
    tlvPix('26', merchantInfo) +
    tlvPix('52','0000') +
    tlvPix('53','986') +
    (valor > 0 ? tlvPix('54', valor.toFixed(2)) : '') +
    tlvPix('58','BR') +
    tlvPix('59', nome) +
    tlvPix('60', cid) +
    tlvPix('62', tlvPix('05','***')) +
    '6304';
  return payload + crc16Pix(payload);
}
var bibliotecasExportacao = {};
function carregarBibliotecaExportacao(chave, fontes, disponivel){
  if(disponivel()) return Promise.resolve(true);
  if(bibliotecasExportacao[chave]) return bibliotecasExportacao[chave];
  var tarefa = new Promise(function(resolve){
    var indice = 0;
    function tentar(){
      if(disponivel()){resolve(true);return;}
      if(indice >= fontes.length){resolve(false);return;}
      var script = document.createElement('script'), concluido = false, timer;
      script.src = fontes[indice++]; script.async = true;
      function terminar(ok){
        if(concluido) return; concluido = true; clearTimeout(timer);
        script.onload = null; script.onerror = null;
        if(ok){resolve(true);return;}
        script.remove(); tentar();
      }
      script.onload = function(){terminar(disponivel());};
      script.onerror = function(){terminar(false);};
      timer = setTimeout(function(){terminar(disponivel());},12000);
      document.head.appendChild(script);
    }
    tentar();
  });
  bibliotecasExportacao[chave] = tarefa;
  tarefa.then(function(){if(bibliotecasExportacao[chave] === tarefa)delete bibliotecasExportacao[chave];});
  return tarefa;
}
function carregarQrCodeLib(){
  return carregarBibliotecaExportacao('qrcode',[
    'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js',
    'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'
  ],function(){return typeof window.qrcode === 'function';});
}
/* Devolve uma data URL (PNG) do QR Code do Pix pra este cliente/mês, ou null se
   o cliente não tiver ligado a opção ou faltar dado essencial (chave/beneficiário). */
async function gerarQrPixDataUrl(client, valorTotal){
  if(!client || !client.gerarQrCodePix || !client.chavePix) return null;
  var ok = await carregarQrCodeLib();
  if(!ok || !window.qrcode)throw new Error('Não foi possível carregar o QR Code Pix. Confira a conexão e tente novamente.');
  try{
    var payload = gerarPayloadPix(client.chavePix, client.beneficiario, client.cidadePix, valorTotal);
    var qr = window.qrcode(0, 'M');
    qr.addData(payload);
    qr.make();
    return qr.createDataURL(10, 10);
  }catch(e){
    console.error(e);
    throw new Error('Não foi possível gerar o QR Code Pix. Confira os dados de pagamento e tente novamente.');
  }
}

function carregarHtml2Canvas(){
  return carregarBibliotecaExportacao('html2canvas',[
    'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
    'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'
  ],function(){return typeof window.html2canvas === 'function';});
}
function escalaPngSegura(largura,altura){
  return Math.min(2,Math.sqrt(3000000 / Math.max(1,largura * altura)),4096 / Math.max(1,largura,altura));
}
async function aguardarImagensDocumento(container){
  if(document.fonts && document.fonts.ready)await esperarComLimite(document.fonts.ready,6000);
  await Promise.all(Array.from(container.querySelectorAll('img')).map(function(img){
    if(img.complete){if(!img.naturalWidth)throw new Error('Não foi possível carregar uma imagem da fatura.');return;}
    return new Promise(function(resolve,reject){
      var timer = setTimeout(function(){limpar();reject(new Error('A imagem da fatura demorou para carregar. Tente novamente.'));},12000);
      function limpar(){clearTimeout(timer);img.onload=null;img.onerror=null;}
      img.onload=function(){limpar();resolve();};
      img.onerror=function(){limpar();reject(new Error('Não foi possível carregar uma imagem da fatura.'));};
    });
  }));
}
async function baixarPng(){
  var d = state.lastDraft;
  if(!iniciarExportacao(d,'imagem')) return;
  var container = null, canvas = null;
  try{
  var ok = await carregarHtml2Canvas();
  if(!ok || !window.html2canvas)throw new Error('Não foi possível carregar o gerador de imagem. Confira a conexão e tente novamente.');
  var client = clienteDoDocumento(d);
  var profile = perfilDoDocumento(d);
  if(!client || !profile)throw new Error('Os dados desta fatura não estão disponíveis. Abra a fatura novamente.');
  var dc = configDoDocumento(d);
  var qrDataUrl = await gerarQrPixDataUrl(client, d.scope[profile.chaveTotalFinal]);

  container = document.createElement('div');
  container.setAttribute('aria-hidden','true');
  container.style.position = 'absolute'; container.style.left = '-10000px'; container.style.top = '0';
  container.style.width = '640px'; container.style.background = '#ffffff'; container.style.padding = '32px';
  container.innerHTML = construirHtmlFatura(client, profile, d, dc, qrDataUrl);
  document.body.appendChild(container);
    await aguardarImagensDocumento(container);
    var largura = container.scrollWidth || 704, altura = container.scrollHeight || 1000;
    canvas = await window.html2canvas(container, { backgroundColor:'#ffffff', scale:escalaPngSegura(largura,altura),
      windowWidth:Math.max(800,largura),windowHeight:altura,scrollX:0,scrollY:0,logging:false });
    var blob = await new Promise(function(resolve){ canvas.toBlob(resolve, 'image/png'); });
    if(!blob)throw new Error('Não foi possível gerar a imagem. Use o PDF ou tente novamente.');
    var nomeArquivo = nomeArquivoDocumento(client, d.referencia, 'FATURA') + '.png';
    if(!conferirDraftExportacao(d)) return;
    await compartilharOuBaixarBlob(blob, nomeArquivo, 'image/png');
  }catch(e){
    erroExportacao(e,'Não foi possível gerar a imagem. Tente novamente.');
  }finally{
    if(container)container.remove();
    if(canvas){canvas.width=0;canvas.height=0;}
    finalizarExportacao();
  }
}
function carregarJsPdf(){
  return carregarBibliotecaExportacao('jspdf',[
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'
  ],function(){return !!(window.jspdf && window.jspdf.jsPDF);});
}
var exportandoDocumento = false, arquivoPronto = null, versaoDocumento = 0, versaoExportacao = 0;
function statusExportacao(mensagem){
  var el=document.getElementById('emissao-status');if(el)el.textContent=mensagem;
}
function iniciarExportacao(d,tipo){
  if(!d){faltaCampo('[data-action="calcular"]','Calcule um orçamento antes de baixar o arquivo.');return false;}
  if(state.faturaDesatualizada){faltaCampo('[data-action="calcular"]','Os dados mudaram. Calcule novamente antes de emitir.');return false;}
  if(exportandoDocumento)return false;
  exportandoDocumento=true;limparArquivoPronto();
  versaoExportacao=versaoDocumento;
  statusExportacao('Gerando '+tipo+'… Aguarde nesta tela.');
  document.querySelectorAll('[data-action^="baixar-"]').forEach(function(el){el.disabled=true;});
  return true;
}
function finalizarExportacao(){
  exportandoDocumento=false;
  document.querySelectorAll('[data-action^="baixar-"]').forEach(function(el){el.disabled=false;});
}
function conferirDraftExportacao(d,versao){
  var esperada=versao === undefined ? versaoExportacao : versao;
  if(state.lastDraft === d && !state.faturaDesatualizada && esperada === versaoDocumento)return true;
  statusExportacao('Os dados mudaram durante a geração. Calcule novamente antes de emitir.');
  toast('Os dados mudaram durante a geração. Calcule novamente.');return false;
}
function erroExportacao(e,padrao){
  console.error(e);var mensagem=(e && e.message) || padrao;
  statusExportacao(mensagem);toast(mensagem);
}
function dispositivoAppleMovel(){
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function limparArquivoPronto(){
  var panel=document.getElementById('arquivo-pronto');if(panel)panel.remove();
  if(arquivoPronto){
    var url=arquivoPronto.url;setTimeout(function(){URL.revokeObjectURL(url);},300000);
    arquivoPronto=null;
  }
}
/* O Safari recebe um link real e um novo toque para salvar/compartilhar,
   sem abrir janelas depois de aguardar a geração do documento. */
async function compartilharOuBaixarBlob(blob, filename, mimeType){
  if(!blob || !blob.size)throw new Error('O arquivo gerado está vazio. Tente novamente.');
  limparArquivoPronto();
  var apple=dispositivoAppleMovel(),arquivo={url:URL.createObjectURL(blob),draft:state.lastDraft,versao:versaoDocumento,file:null};
  arquivoPronto=arquivo;
  try{arquivo.file=new File([blob],filename,{type:mimeType || blob.type});}catch(e){}
  var panel=document.createElement('section');panel.id='arquivo-pronto';panel.className='panel arquivo-pronto';
  panel.setAttribute('aria-label','Arquivo pronto');
  var titulo=document.createElement('h2');titulo.textContent='Arquivo pronto';panel.appendChild(titulo);
  var nome=document.createElement('p');nome.className='hint';nome.style.overflowWrap='anywhere';nome.textContent=filename;panel.appendChild(nome);
  var a=document.createElement('a');a.className='btn btn-primary';a.href=arquivo.url;a.download=filename;
  a.target='_blank';a.rel='noopener';a.textContent=apple?'Abrir / salvar arquivo':'Baixar novamente';
  a.addEventListener('click',function(e){if(arquivoPronto!==arquivo || !conferirDraftExportacao(arquivo.draft,arquivo.versao)){e.preventDefault();return;}});
  var linha=document.createElement('div');linha.className='btn-row';linha.appendChild(a);panel.appendChild(linha);
  var podeCompartilhar=false;
  try{podeCompartilhar=!!(arquivo.file && navigator.share && navigator.canShare && navigator.canShare({files:[arquivo.file]}));}catch(e){}
  if(podeCompartilhar){
    var compartilhar=document.createElement('button');compartilhar.type='button';compartilhar.className='btn';compartilhar.textContent='Compartilhar / Salvar em Arquivos';
    compartilhar.addEventListener('click',async function(){
      if(arquivoPronto!==arquivo || !conferirDraftExportacao(arquivo.draft,arquivo.versao))return;
      compartilhar.disabled=true;
      try{
        await navigator.share({files:[arquivo.file],title:filename});
        statusExportacao('Arquivo entregue ao compartilhamento do dispositivo.');
      }catch(e){
        if(e && e.name==='AbortError')statusExportacao('Compartilhamento cancelado. O arquivo continua disponível para salvar.');
        else statusExportacao('O compartilhamento não está disponível agora. Use Abrir / salvar arquivo.');
      }finally{compartilhar.disabled=false;}
    });linha.appendChild(compartilhar);
  }
  var dica=document.createElement('p');dica.className='hint';
  dica.textContent=apple?'Toque em Abrir / salvar arquivo. Se o Safari mostrar a prévia, use Compartilhar e Salvar em Arquivos.':'Se o download não aparecer, use Baixar novamente.';
  panel.appendChild(dica);
  var host=document.getElementById('preview-col') || document.getElementById('tab-content');
  if(!host)throw new Error('Abra a prévia da fatura novamente antes de baixar.');
  var status=document.getElementById('emissao-status');
  if(status && status.parentNode === host)status.insertAdjacentElement('afterend',panel);else host.prepend(panel);
  statusExportacao(apple?'Arquivo pronto. Toque abaixo para abrir, salvar ou compartilhar.':'Arquivo pronto. Download solicitado; se necessário, use Baixar novamente.');
  if(!apple){
    try{baixarBlobNaMesmaTela(blob,filename,arquivo.url);}
    catch(e){statusExportacao('O download automático não iniciou. Use Baixar novamente.');}
  }
  return apple?'pronto':'iniciado';
}
function nomeArquivoDocumento(client, referencia, sufixo){
  var partes = (referencia || '').split('/');
  var nomeMes = partes[0] || '', ano = partes[1] || '';
  var idxMes = MESES_PT.indexOf(nomeMes);
  var mesNum = idxMes > -1 ? String(idxMes + 1).padStart(2, '0') : '00';
  var nomeCliente = (client.nome || '').toUpperCase();
  return (ano + ' ' + mesNum + ' ' + nomeCliente + ' ' + sufixo).trim();
}
function hexToRgb(hex){
  hex = (hex || '#1B4D3E').replace('#','');
  if(hex.length === 3) hex = hex.split('').map(function(c){ return c+c; }).join('');
  var num = parseInt(hex, 16);
  if(isNaN(num)) num = 0x1B4D3E;
  return [ (num>>16)&255, (num>>8)&255, num&255 ];
}
function carregarDimensoesImagem(base64){
  return new Promise(function(resolve){
    try{
      var img = new Image();
      img.onload = function(){ resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 }); };
      img.onerror = function(){ resolve(null); };
      img.src = base64;
    }catch(e){ resolve(null); }
  });
}
function formatoImagemBase64(base64){
  if(base64.indexOf('image/png') > -1) return 'PNG';
  if(base64.indexOf('image/webp') > -1) return 'WEBP';
  return 'JPEG';
}

/* Composição medida em pontos: o cliente recebe uma página legível ou nenhum
   arquivo. Nunca truncar textos nem produzir uma segunda página silenciosa. */
/* Tamanho máximo do logo da empresa nos PDFs (pt): a área à direita do cabeçalho, pedida pelo usuário em 05/11/2026. */
var LOGO_PDF_MAX_W=250, LOGO_PDF_MAX_H=94;
/* 1.10.64 (pedido do usuário): tamanho padrão da logo na fatura do cliente, igual para toda empresa, sem depender do
   ajuste manual. A logo ocupa a área da direita do cabeçalho (caixa de 200 × 110 pt) e o site corta sozinho as bordas
   vazias da imagem, para logos com muita margem não ficarem pequenas. */
var LOGO_CAIXA_W=200, LOGO_CAIXA_H=110, logoPdfCache=new Map();
function prepararLogoPdf(base64){
  if(!base64)return Promise.resolve(null);
  if(logoPdfCache.has(base64))return logoPdfCache.get(base64);
  var p=new Promise(function(resolve){
    try{
      var img=new Image();
      img.onload=function(){
        try{
          var w=img.naturalWidth||1,h=img.naturalHeight||1,k=Math.min(1,1600/Math.max(w,h)),cw=Math.max(1,Math.round(w*k)),ch=Math.max(1,Math.round(h*k));
          var c=document.createElement('canvas');c.width=cw;c.height=ch;var g=c.getContext('2d');g.drawImage(img,0,0,cw,ch);
          var px=g.getImageData(0,0,cw,ch).data,x0=cw,y0=ch,x1=-1,y1=-1;
          for(var y=0;y<ch;y++)for(var x=0;x<cw;x++){var i=(y*cw+x)*4;if(px[i+3]>16&&!(px[i]>244&&px[i+1]>244&&px[i+2]>244)){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}}
          if(x1<0){resolve({w:w,h:h,data:base64});return;}
          var folga=Math.round(Math.max(x1-x0,y1-y0)*0.02);x0=Math.max(0,x0-folga);y0=Math.max(0,y0-folga);x1=Math.min(cw-1,x1+folga);y1=Math.min(ch-1,y1+folga);
          var tw=x1-x0+1,th=y1-y0+1,t=document.createElement('canvas');t.width=tw;t.height=th;t.getContext('2d').drawImage(c,x0,y0,tw,th,0,0,tw,th);
          resolve({w:tw,h:th,data:t.toDataURL('image/png')});
        }catch(e){resolve({w:img.naturalWidth||1,h:img.naturalHeight||1,data:base64});}
      };
      img.onerror=function(){resolve(null);};img.src=base64;
    }catch(e){resolve(null);}
  });
  logoPdfCache.set(base64,p);return p;
}
function criarPdfClienteUmaPagina(m, qr, logoDim){
  var formatos=[{fonte:10,linha:13,espaco:5},{fonte:9.5,linha:12,espaco:4},{fonte:9,linha:11,espaco:3}];
  var cor=hexToRgb(m.dc.corPrimaria || '#1B4D3E');
  var cinza=[92,111,99], escuro=[22,36,29];
  function texto(v){return limparTextoExibicao(v).replace(/[\u00a0\u202f]/g,' ').replace(/[—–−]/g,'-');}
  for(var tentativa=0;tentativa<formatos.length;tentativa++){
    var f=formatos[tentativa],doc=new window.jspdf.jsPDF({unit:'pt',format:'a4'});
    var pw=doc.internal.pageSize.getWidth(),ph=doc.internal.pageSize.getHeight();
    var margem=36,largura=pw-2*margem,y=38,limite=ph-36;
    function fonte(t,b,c){doc.setFont('helvetica',b?'bold':'normal');doc.setFontSize(t);doc.setTextColor.apply(doc,c || escuro);}
    function cabe(h){if(y+h>limite) throw {codigo:'FATURA_NAO_CABE'};}
    function escreve(s,x,yy,op){doc.text(texto(s),x,yy,op || {});}
    function dividir(s,w,t,b){fonte(t,b);return doc.splitTextToSize(texto(s),w);}
    function paragrafo(s,w,x,t,b,c){
      var ls=dividir(s,w,t || f.fonte,b);cabe(ls.length*f.linha);
      fonte(t || f.fonte,b,c);ls.forEach(function(l){escreve(l,x === undefined?margem:x,y);y+=f.linha;});
    }
    function titulo(s){
      cabe(20);y+=f.espaco;fonte(9.5,true,cor);escreve(s,margem,y);y+=6;
      doc.setDrawColor(221,229,218);doc.setLineWidth(.5);doc.line(margem,y,pw-margem,y);y+=f.linha;
    }
    function tabela(ls){
      ls.forEach(function(l){
        var nomes=dividir(l.rotulo,largura-126,f.fonte,false),valores=dividir(l.valor,116,f.fonte,true);
        var h=Math.max(nomes.length,valores.length)*f.linha+f.espaco;cabe(h);
        fonte(f.fonte,false,cinza);nomes.forEach(function(n,i){escreve(n,margem,y+i*f.linha);});
        fonte(f.fonte,true);valores.forEach(function(v,i){escreve(v,pw-margem,y+i*f.linha,{align:'right'});});y+=h;
      });
    }
    try{
      var escLogo=[1,0.85,0.72][tentativa]||0.72,inicio=y,logoW=logoDim?Math.min(LOGO_CAIXA_W*escLogo,LOGO_CAIXA_H*escLogo*logoDim.w/logoDim.h,largura*0.45):0,logoH=logoDim?logoW*logoDim.h/logoDim.w:0;
      var nomeW=largura-(logoW?logoW+18:0);
      IGCompanies.lines(m.dc).forEach(function(l,i){paragrafo(l,nomeW,margem,i?9:12,!i,cinza);});
      if(logoDim){var logoImg=logoDim.data||m.dc.logoBase64;doc.addImage(logoImg,formatoImagemBase64(logoImg),pw-margem-logoW,inicio-8,logoW,logoH,undefined,'FAST');}
      y=Math.max(y,inicio+logoH)+f.espaco;
      titulo('IDENTIFICAÇÃO DO CLIENTE');
      linhasIdentificacaoCliente(m.client).forEach(function(l){paragrafo(l,largura,margem,9,false,cinza);});
      paragrafo('Referência: '+m.referencia,largura,margem,9,false,cinza);
      /* 1.10.48: o valor a pagar saiu do topo (fica no fim da composição e no quadro do QR Code): menos repetição e mais folga para caber em 1 página. */
      y+=f.espaco;
      var metricas=linhasResumoEnergia(m.energia),metade=largura/2;
      var celulas=metricas.map(function(l){return {rotulo:dividir(l.rotulo,metade-20,9,false),valor:dividir(l.valor,metade-20,11,true)};});
      var alturas=[0,2].map(function(i){return Math.max(celulas[i].rotulo.length+celulas[i].valor.length,celulas[i+1].rotulo.length+celulas[i+1].valor.length)*f.linha+8;});
      var altura=alturas[0]+alturas[1]+4;cabe(altura+f.espaco);
      doc.setFillColor(244,247,243);doc.roundedRect(margem,y,largura,altura,4,4,'F');
      var sy=y+f.linha;
      celulas.forEach(function(l,i){
        var x=margem+10+(i%2)*metade,cy=sy+(i>1?alturas[0]:0);
        fonte(9,false,cinza);l.rotulo.forEach(function(t){escreve(t,x,cy);cy+=f.linha;});
        fonte(11,true,cor);l.valor.forEach(function(t){escreve(t,x,cy);cy+=f.linha;});
      });y+=altura+f.linha;
      paragrafo(notaResumoEnergia(m.energia),largura,margem,9,false,cinza);
      titulo('COMPOSIÇÃO DA COBRANÇA');tabela(m.financeiro);
      /* 1.10.48: a composição fecha com o total, para o último número da lista ser o valor a pagar
         (cliente pagou só o repasse da concessionária, último item, em vez do total). */
      cabe(f.linha+12);doc.setDrawColor(221,229,218);doc.setLineWidth(.5);doc.line(margem,y-f.linha+4,pw-margem,y-f.linha+4);y+=4;
      fonte(f.fonte+1,true);escreve('TOTAL A PAGAR',margem,y);fonte(f.fonte+1,true,cor);escreve(m.total,pw-margem,y,{align:'right'});y+=f.linha+f.espaco;
      if(m.extras.length){
        titulo('DETALHES SELECIONADOS');
        for(var i=0;i<m.extras.length;i+=2){
          var pares=m.extras.slice(i,i+2).map(function(l){return dividir(l.rotulo+': '+l.valor,metade-12,9,false);});
          var h=Math.max.apply(null,pares.map(function(ls){return ls.length;}))*f.linha+f.espaco;cabe(h);
          fonte(9,false,cinza);pares.forEach(function(ls,j){ls.forEach(function(l,k){escreve(l,margem+j*metade,y+k*f.linha);});});y+=h;
        }
      }
      if(m.observacoes){
        titulo('OBSERVAÇÕES');
        String(m.observacoes).split(/\r?\n/).forEach(function(l){if(l.trim())paragrafo(l,largura,margem,9,false,cinza);else{cabe(f.linha);y+=f.linha;}});
      }
      /* 1.10.48: quadro de pagamento com o VALOR A PAGAR em destaque, ao lado do QR Code (pedido do usuário, 14/11/2026). */
      y+=f.espaco;
      var qrSize=[130,120,110][tentativa],pad=12,pixW=largura-2*pad-(qr?qrSize+16:0);
      var banco=[m.client.banco,m.client.beneficiario].filter(Boolean).join(' · ');
      var aviso='Este é o valor total da fatura: já soma toda a composição da cobrança.'+(qr?' O QR Code já vem com este valor.':'');
      var lAviso=dividir(aviso,pixW,9,false),lChave=dividir(m.client.chavePix || 'Chave não informada',pixW,10,true),lBanco=banco?dividir(banco,pixW,9,false):[];
      fonte(26,true);var lTotal=doc.splitTextToSize(texto(m.total),pixW);
      var hEsq=14+14+lTotal.length*28+4+lAviso.length*f.linha+8+12+lChave.length*f.linha+lBanco.length*f.linha;
      var hBox=Math.max(hEsq,qr?qrSize:0)+2*pad;cabe(hBox+f.espaco);
      doc.setDrawColor.apply(doc,cor);doc.setLineWidth(1.4);doc.setFillColor(247,250,246);doc.roundedRect(margem,y,largura,hBox,6,6,'FD');doc.setLineWidth(.5);
      var cx=margem+pad,cy=y+pad+10;
      fonte(9.5,true,cor);escreve('VALOR A PAGAR',cx,cy);cy+=14;
      fonte(26,true,cor);lTotal.forEach(function(t){cy+=14;escreve(t,cx,cy);cy+=14;});cy+=4;
      fonte(9,false,cinza);lAviso.forEach(function(t){escreve(t,cx,cy);cy+=f.linha;});cy+=8;
      fonte(9,true,cinza);escreve('PAGAMENTO VIA PIX',cx,cy);cy+=12;
      fonte(10,true);lChave.forEach(function(t){escreve(t,cx,cy);cy+=f.linha;});
      fonte(9,false,cinza);lBanco.forEach(function(t){escreve(t,cx,cy);cy+=f.linha;});
      if(qr)doc.addImage(qr,formatoImagemBase64(qr),pw-margem-pad-qrSize,y+(hBox-qrSize)/2,qrSize,qrSize);
      y+=hBox+f.linha;
      /* 1.10.48: endereço, e-mail e telefones já estão no cabeçalho; o bloco repetido no fim saiu (fatura mais enxuta). */
      if(m.dc.textoRodape){y+=f.espaco;paragrafo(m.dc.textoRodape,largura,margem,9,false,cinza);}
      cabe(10);fonte(9,false,cinza);escreve('Página 1 de 1',pw-margem,ph-20,{align:'right'});
      return {doc:doc,fonteMinima:9,alturaUtilizada:y,formato:tentativa};
    }catch(e){if(!e || e.codigo!=='FATURA_NAO_CABE')throw e;}
  }
  var erro=new Error('O conteúdo não cabe em uma página legível. Reduza os detalhes extras selecionados ou revise as observações. O PDF interno mantém a conferência completa. Nenhum texto foi cortado.');
  erro.codigo='FATURA_NAO_CABE';throw erro;
}

/* Download direto: sem janela intermediária e sem alterar os dados da fatura. */
function baixarBlobNaMesmaTela(blob,filename,urlExistente){
  var url=urlExistente || URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=filename;a.target='_blank';a.rel='noopener';document.body.appendChild(a);a.click();
  setTimeout(function(){a.remove();},1000);
  if(!urlExistente)setTimeout(function(){URL.revokeObjectURL(url);},300000);
}


var baixandoPdf=false;
/* 1.10.62 (pedido do usuário): depois de conferir a fatura, enviar o PDF do cliente por e-mail, direto do site.
   O envio passa pela função "enviar-fatura" do Supabase (supabase/functions/enviar-fatura), que guarda a chave do serviço
   de e-mail. O site nunca vê essa chave. Cada envio fica registrado na fatura do histórico. */
function emailValidoEnvio(v){ return /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(String(v||'').trim()); }
/* 1.10.68 (pedido do usuário): "Enviar e-mails" manda DOIS e-mails de uma vez:
   - cliente: a fatura (resumo de 1 página) + o PDF original da fatura da Equatorial, quando houver;
   - empresa emissora (e-mail atual em Empresas): a fatura do cliente + o resumo de uso interno (+ a fatura da Equatorial, 1.10.72).
   O PDF da Equatorial fica numa pasta privada do Supabase (docs/solar-organization-faturas.sql), guardado ao salvar
   a fatura no histórico, para ir junto também ao reenviar. */
var PASTA_FATURAS='solar-organization';
function emailEmpresaDoDocumento(emp){
  /* E-mail ATUAL da mesma empresa em Empresas; o da fatura salva só vale se a empresa não existir mais.
     Fatura antiga sem a identificação da empresa usa a empresa padrão atual. */
  var empAtual=null; try{ empAtual=(companyService && emp.id) ? companyService.get(emp.id) : null; }catch(e){ empAtual=null; }
  var emailPadrao=(state.docConfig && state.docConfig.email) || '';
  var email=String(empAtual ? (empAtual.email || '') : (emp.id ? (emp.email || '') : (emailPadrao || emp.email || ''))).trim().toLowerCase();
  return emailValidoEnvio(email) ? email : '';
}
function pdfPendenteDaFatura(d){
  var p=pdfEquatorialPendente;
  return p && d && p.clientId===d.clientId && p.referencia===d.referencia ? p : null;
}
/* 1.10.102: o PDF original vai para a pasta comum das faturas da Equatorial (uma por UC e mês, guardada 3 anos), a mesma do
   Solar Distribution e que aproveita a do Monitoring. Devolve {caminho, balde}. Sem UC ou mês, fica na pasta antiga do Organization. */
async function subirPdfEquatorial(arquivo, imp){
  if(!currentUser || !supabaseClient || !supabaseClient.storage) throw new Error('Entre na conta para guardar o PDF.');
  if(window.IGFaturasEquatorial && imp && IGFaturasEquatorial.caminho(currentUser.id, imp.uc, imp.referencia)){
    var g=await IGFaturasEquatorial.guardar(supabaseClient, currentUser.id, { uc:imp.uc, referencia:imp.referencia, arquivo:arquivo });
    if(!g.ok) throw new Error(g.motivo || 'erro ao guardar');
    return { caminho:g.caminho, balde:g.balde };
  }
  var caminho=currentUser.id + '/equatorial/' + uid() + '.pdf';
  var r=await supabaseClient.storage.from(PASTA_FATURAS).upload(caminho, arquivo, { contentType:'application/pdf', upsert:false });
  if(r.error) throw r.error;
  return { caminho:caminho, balde:PASTA_FATURAS };
}
/* Botão "Fatura original (PDF)" do histórico: pelo caminho guardado; fatura salva antes procura a mesma UC e mês na pasta comum. */
async function abrirFaturaOriginal(id, botao){
  var q=state.quotes.find(function(x){ return x.id===id; }), imp=q && q.importacaoEquatorial;
  if(!imp || !window.IGFaturasEquatorial || !currentUser){ toast('Esta fatura não tem o PDF original guardado.'); return; }
  await IGFaturasEquatorial.abrir(supabaseClient, currentUser.id, { uc:imp.uc, referencia:imp.referencia || q.referencia, balde:imp.pdfCaminho ? (imp.pdfBalde || PASTA_FATURAS) : '', caminho:imp.pdfCaminho || '' }, botao);
}
/* Chamada ao salvar no histórico: guarda o PDF importado e anota o caminho na fatura. Nunca impede o salvamento. */
async function guardarPdfEquatorialNaFatura(q){
  var imp=q && q.importacaoEquatorial, pend=pdfPendenteDaFatura(q);
  if(!imp || imp.pdfCaminho || !pend) return '';
  try{
    var guardado=await subirPdfEquatorial(pend.arquivo, imp); imp.pdfCaminho=guardado.caminho; imp.pdfBalde=guardado.balde; imp.pdfNome=pend.nome || imp.arquivo || 'fatura-equatorial.pdf';
    var rascunho=state.lastDraft; if(rascunho && rascunho.clientId===q.clientId && rascunho.referencia===q.referencia && rascunho.importacaoEquatorial){ rascunho.importacaoEquatorial.pdfCaminho=imp.pdfCaminho; rascunho.importacaoEquatorial.pdfBalde=imp.pdfBalde; rascunho.importacaoEquatorial.pdfNome=imp.pdfNome; }
    if(importacaoFormulario && importacaoFormulario.referencia===q.referencia){ importacaoFormulario.pdfCaminho=imp.pdfCaminho; importacaoFormulario.pdfBalde=imp.pdfBalde; importacaoFormulario.pdfNome=imp.pdfNome; }
    return '';
  }catch(e){
    console.error('PDF da Equatorial não guardado',e);
    return 'O PDF da Equatorial não foi guardado (' + ((e && e.message) || 'erro') + '); ao enviar, escolha o arquivo de novo.';
  }
}
function apagarPdfsEquatorialSemUso(removidas){
  try{
    var emUso={}; state.quotes.forEach(function(q){ var c=q.importacaoEquatorial && q.importacaoEquatorial.pdfCaminho; if(c) emUso[c]=true; });
    /* 1.10.102: só a pasta antiga do Organization; a pasta comum é de todos os sistemas e se limpa sozinha depois de 3 anos. */
    var apagar=(removidas||[]).filter(function(q){ var i=q.importacaoEquatorial; return i && (i.pdfBalde || PASTA_FATURAS)===PASTA_FATURAS; }).map(function(q){ return q.importacaoEquatorial.pdfCaminho; }).filter(function(c){ return c && !emUso[c]; });
    if(apagar.length && supabaseClient && supabaseClient.storage) supabaseClient.storage.from(PASTA_FATURAS).remove(apagar).catch(function(){});
  }catch(e){}
}
function envioHistoricoHtml(q){
  var envios=(q && q.envios) || []; if(!envios.length) return '';
  var u=envios[envios.length-1], dt=new Date(u.em);
  if(u.fora) return ' <span class="envio-historico"><strong>Enviada por fora</strong> (WhatsApp ou em mãos) em ' + (isFinite(dt.getTime())?dt.toLocaleDateString('pt-BR'):'—') + '</span>';
  return ' <span class="envio-historico"><strong>Enviada por e-mail</strong> em ' + (isFinite(dt.getTime())?dt.toLocaleDateString('pt-BR'):'—') + (u.para ? ' para ' + escapeHtml(u.para) + (u.empresa?' e para a empresa':'') : ' só para a empresa (cliente sem e-mail)') + (envios.length>1?' ('+envios.length+' envios)':'') + '</span>';
}
var envioEmailAberto=null;
/* 1.10.96 (UX7): resumo curto da fatura calculada para colar no WhatsApp. Só lê o rascunho calculado; não muda o PDF nem o cálculo.
   Economia só entra se o cliente já mostra esse campo no documento. O cadastro não tem vencimento, então ele não entra. */
function textoResumoWhatsApp(d){
  var client=clienteDoDocumento(d)||{}, emp=configDoDocumento(d)||{}, profile=perfilDoDocumento(d);
  var total=profile && d.scope ? Number(d.scope[profile.chaveTotalFinal]) : NaN;
  var linhas=['Olá, '+(limparTextoExibicao(client.nome)||'tudo bem')+'!','','Fatura de '+(d.referencia||'')+(isFinite(total)?': *'+fmtBRL(total)+'*':'')+'.'];
  var visiveis=d.camposVisiveisEscolhidos||[];
  [['descontoRS','Economia com o desconto'],['descontoReal','Economia estimada']].some(function(x){
    var v=d.scope?Number(d.scope[x[0]]):NaN;
    if(visiveis.indexOf(x[0])>-1 && isFinite(v) && v>0){linhas.push(x[1]+': '+fmtBRL(v)+'.');return true;}return false;
  });
  if(client.chavePix){linhas.push('','Pix: '+client.chavePix+(client.beneficiario?' ('+limparTextoExibicao(client.beneficiario)+')':''));}
  linhas.push('','Qualquer dúvida, estou à disposição.',emp.nomeEmpresa||'IG Solar');
  return linhas.join('\n');
}
async function copiarTexto(texto){
  try{ if(navigator.clipboard && window.isSecureContext){ await navigator.clipboard.writeText(texto); return true; } }catch(e){}
  var ta=document.createElement('textarea');ta.value=texto;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();
  var ok=false;try{ok=document.execCommand('copy');}catch(e){}ta.remove();return ok;
}
async function copiarResumoWhatsApp(btn){
  var d=state.lastDraft;
  if(!d){ faltaCampo('[data-action="calcular"]','Calcule a fatura antes de copiar o resumo.'); return; }
  if(state.faturaDesatualizada){ faltaCampo('[data-action="calcular"]','Os dados mudaram. Calcule novamente antes de copiar o resumo.'); return; }
  if(await copiarTexto(textoResumoWhatsApp(d))){
    toast('Resumo copiado. Cole no WhatsApp do cliente.');
    if(btn){btn.textContent='Copiado ✓';setTimeout(function(){btn.textContent='Copiar resumo p/ WhatsApp';},2200);}
  } else toast('Não foi possível copiar. Tente de novo.');
}
function abrirEnvioEmail(){
  var d=state.lastDraft;
  if(!d){ faltaCampo('[data-action="calcular"]','Calcule a fatura antes de enviar.'); return; }
  if(state.faturaDesatualizada){ faltaCampo('[data-action="calcular"]','Os dados mudaram. Calcule novamente antes de enviar.'); return; }
  var client=clienteDoDocumento(d)||{}, emp=configDoDocumento(d)||{}, profile=perfilDoDocumento(d), emailCadastro=(function(){var cad=state.clients.find(function(c){return c.id===d.clientId;});return cad?(cad.email||""):(client.email||"");})();
  var total=profile && d.scope ? fmtBRL(d.scope[profile.chaveTotalFinal]) : '';
  var empresa=emp.nomeEmpresa || 'IG Solar';
  var assunto='Fatura ' + (d.referencia||'') + ' — ' + empresa;
  var imp=d.importacaoEquatorial, pend=pdfPendenteDaFatura(d);
  var mensagem='Olá, ' + (client.nome||'') + '!\n\nSegue em anexo a fatura de ' + (d.referencia||'') + (total?', no valor de '+total:'') + (imp?', junto com a fatura da Equatorial do mês':'') + '.' + (client.gerarQrCodePix?'\nO QR Code do Pix está na própria fatura.':'') + '\n\nQualquer dúvida, é só responder este e-mail.\n\n' + empresa;
  var emailEmpresa=emailEmpresaDoDocumento(emp);
  envioEmailAberto={draft:d, empresa:emailEmpresa, empresaNome:empresa, total:total};
  var eqHtml;
  if(pend) eqHtml='<li>Fatura da Equatorial: <strong>' + escapeHtml(pend.nome || 'PDF importado') + '</strong></li>';
  else if(imp && imp.pdfCaminho) eqHtml='<li>Fatura da Equatorial: <strong>' + escapeHtml(imp.pdfNome || imp.arquivo || 'PDF guardado') + '</strong> (guardada com a fatura)</li>';
  else eqHtml='<li>Fatura da Equatorial: ' + (imp?'o PDF não está guardado com esta fatura.':'lançamento manual, sem PDF da Equatorial.') + ' Se quiser anexar, escolha o arquivo: <input type="file" id="env-eq-arquivo" accept="application/pdf,.pdf" style="margin-top:4px"></li>';
  document.getElementById('modal-root').innerHTML =
    '<div class="modal-overlay" data-action="close-modal-bg"><div class="modal" data-stop-close style="max-width:600px">' +
    '<button class="modal-close" data-action="close-modal" aria-label="Fechar">✕</button>' +
    '<h2>Enviar e-mails</h2>' +
    '<p class="hint">Confira antes de enviar. Saem dois e-mails: um para o cliente e outro para a empresa. Se o cliente não tiver e-mail, deixe o campo em branco: a fatura vai só para a empresa.</p>' +
    '<h3 style="margin:14px 0 6px">1. E-mail para o cliente <span class="hint" style="font-weight:400">(opcional)</span></h3>' +
    '<div class="field"><label for="env-para">Para</label><input type="email" id="env-para" value="' + escapeHtml(emailCadastro) + '" placeholder="cliente@exemplo.com (em branco: só a empresa recebe)" autocomplete="off">' + (emailCadastro?'':'<span class="hint">Este cliente não tem e-mail no cadastro. Em branco, a fatura vai só para a empresa.</span><label class="checkbox-field" style="margin-top:6px"><input type="checkbox" id="env-salvar" checked> Se eu digitar um e-mail, salvar no cadastro do cliente</label><span class="hint">Desmarque para um envio de teste (por exemplo, para o seu próprio e-mail).</span>') + '</div>' +
    '<div class="field"><label for="env-assunto">Assunto</label><input type="text" id="env-assunto" value="' + escapeHtml(assunto) + '" maxlength="150"></div>' +
    '<div class="field"><label for="env-mensagem">Mensagem</label><textarea id="env-mensagem" rows="6" maxlength="3000">' + escapeHtml(mensagem) + '</textarea></div>' +
    '<p class="hint" style="margin:0">Anexos:</p><ul class="hint" style="margin:4px 0 0 18px"><li>Fatura (resumo de 1 página)</li>' + eqHtml + '</ul>' +
    '<h3 style="margin:16px 0 6px">2. E-mail para a empresa</h3>' +
    (emailEmpresa
      ? '<label class="checkbox-field"><input type="checkbox" id="env-empresa" checked> Enviar para a empresa (' + escapeHtml(emailEmpresa) + ')</label><ul class="hint" style="margin:4px 0 0 18px"><li>Fatura do cliente (a mesma do e-mail acima)</li><li>Resumo (uso interno)</li><li>Fatura da Equatorial (quando houver PDF, a mesma do e-mail acima)</li></ul>'
      : '<p class="hint">A empresa emissora não tem e-mail no cadastro, então só sai o e-mail do cliente (e o e-mail do cliente passa a ser obrigatório). Cadastre o e-mail em Empresas.</p>') +
    '<p class="hint" id="env-status" role="status"></p>' +
    '<div class="btn-row" style="justify-content:flex-end"><button class="btn btn-ghost" data-action="close-modal">Cancelar</button><button class="btn btn-primary" data-action="confirmar-envio-email">Enviar e-mails</button></div>' +
    '</div></div>';
  var campo=document.getElementById(emailCadastro?'env-assunto':'env-para'); if(campo) campo.focus();
}
function blobParaBase64(blob){ return new Promise(function(ok,no){ var r=new FileReader(); r.onload=function(){ ok(String(r.result).split(',')[1]||''); }; r.onerror=function(){ no(new Error('Não foi possível preparar o PDF.')); }; r.readAsDataURL(blob); }); }
async function anexoDe(blob,nome){ return { nomeArquivo:nome, pdfBase64:await blobParaBase64(blob) }; }
async function chamarEnvio(corpo){
  var resp=await supabaseClient.functions.invoke('enviar-fatura',{ body:corpo });
  if(resp.error){
    var detalhe=''; try{ var c=resp.error.context && await resp.error.context.json(); detalhe=c && c.erro || ''; }catch(e){}
    var status=resp.error.context && resp.error.context.status;
    if(status===404 || /not found|Failed to send a request/i.test(resp.error.message||'')) throw new Error('O envio por e-mail ainda não está configurado no Supabase (falta publicar a função "enviar-fatura").');
    throw new Error(detalhe || resp.error.message || 'Não foi possível enviar.');
  }
  return (resp.data && resp.data.id) || null;
}
/* PDF da Equatorial para o e-mail do cliente: o que acabou de ser importado, o guardado com a fatura ou o escolhido na janela. */
async function pdfEquatorialParaEnvio(d){
  var MAX_PDF_ENVIO=4*1024*1024;
  var pend=pdfPendenteDaFatura(d);
  if(pend){
    if(pend.arquivo && pend.arquivo.size>MAX_PDF_ENVIO) throw new Error('O PDF da Equatorial passa de 4 MB, grande demais para o e-mail. Use o PDF original da Equatorial.');
    return { blob:pend.arquivo, nome:pend.nome || 'fatura-equatorial.pdf' };
  }
  var imp=d.importacaoEquatorial;
  if(imp && imp.pdfCaminho){
    var r=await supabaseClient.storage.from(imp.pdfBalde || PASTA_FATURAS).download(imp.pdfCaminho);
    if(r.error || !r.data) throw new Error('Não foi possível pegar o PDF da Equatorial guardado. Tente de novo ou escolha o arquivo.');
    if(r.data.size>MAX_PDF_ENVIO) throw new Error('O PDF da Equatorial guardado passa de 4 MB, grande demais para o e-mail. Escolha uma versão menor.');
    return { blob:r.data, nome:imp.pdfNome || imp.arquivo || 'fatura-equatorial.pdf' };
  }
  var el=document.getElementById('env-eq-arquivo'), f=el && el.files && el.files[0];
  if(!f) return null;
  if(!/\.pdf$/i.test(f.name) && f.type!=='application/pdf') throw new Error('A fatura da Equatorial precisa ser um PDF.');
  if(f.size>MAX_PDF_ENVIO) throw new Error('O PDF da Equatorial passa de 4 MB, grande demais para o e-mail. Use o PDF original da Equatorial.');
  return { blob:f, nome:f.name, escolhido:true };
}
var enviandoEmail=false;
async function confirmarEnvioEmail(){
  if(enviandoEmail || !envioEmailAberto) return;
  var d=envioEmailAberto.draft, st=document.getElementById('env-status'), botao=document.querySelector('[data-action="confirmar-envio-email"]');
  var salvarNoCadastro=!document.getElementById('env-salvar') || document.getElementById('env-salvar').checked, para=txt('env-para').toLowerCase(), assunto=txt('env-assunto'), mensagem=(document.getElementById('env-mensagem')||{}).value||'';
  var empEl=document.getElementById('env-empresa'), paraEmpresa=(envioEmailAberto.empresa && (!empEl || empEl.checked)) ? envioEmailAberto.empresa : '';
  /* 1.10.72 (pedido do usuário): sem e-mail do cliente, a fatura vai só para a empresa. */
  if(para && !emailValidoEnvio(para)){ faltaCampo('#env-para','Confira o e-mail do cliente (ou deixe em branco para enviar só para a empresa).'); return; }
  if(!para && !paraEmpresa){ faltaCampo('#env-para', envioEmailAberto.empresa ? 'Informe o e-mail do cliente ou marque o envio para a empresa.' : 'Informe o e-mail do cliente. A empresa emissora não tem e-mail cadastrado.'); return; }
  if(para && !assunto){ faltaCampo('#env-assunto','Informe o assunto.'); return; }
  if(state.lastDraft!==d || state.faturaDesatualizada){ st.textContent='Os dados mudaram. Feche, calcule novamente e envie.'; return; }
  enviandoEmail=true; if(botao){ botao.disabled=true; botao.textContent='Enviando…'; } st.textContent='Gerando os PDFs…';
  var clienteOk=false, registro=null;
  try{
    var faturaCliente=await baixarPdf('cliente',{retornar:true});
    if(!faturaCliente) throw new Error('Não foi possível gerar a fatura do cliente.');
    var eq=await pdfEquatorialParaEnvio(d);
    var anexoFatura=await anexoDe(faturaCliente.blob,faturaCliente.nome), anexoEq=eq ? await anexoDe(eq.blob,eq.nome) : null;
    var anexosCliente=[anexoFatura];
    if(anexoEq) anexosCliente.push(anexoEq);
    var anexosEmpresa=null, faturaInterna=null;
    if(paraEmpresa){
      faturaInterna=await baixarPdf('interno',{retornar:true});
      if(!faturaInterna) throw new Error('Não foi possível gerar o resumo (uso interno).');
      /* 1.10.72: a empresa recebe os 3 arquivos: fatura do cliente, fatura completa e fatura da Equatorial. */
      anexosEmpresa=[anexoFatura, await anexoDe(faturaInterna.blob,faturaInterna.nome)];
      if(anexoEq) anexosEmpresa.push(anexoEq);
    }
    if(state.lastDraft!==d || state.faturaDesatualizada) throw new Error('Os dados mudaram durante a geração. Feche, calcule novamente e envie.');
    registro={ para:para, em:new Date().toISOString(), anexos:anexosCliente.map(function(a){ return a.nomeArquivo; }) };
    if(para){
      st.textContent='Enviando para ' + para + '…';
      registro.id=await chamarEnvio({ para:para, assunto:assunto, mensagem:mensagem, anexos:anexosCliente });
      clienteOk=true;
    }else{ registro.soEmpresa=true; registro.anexos=[]; }
    var avisoEmpresa='';
    if(paraEmpresa){
      st.textContent='Enviando para a empresa (' + paraEmpresa + ')…';
      var client=clienteDoDocumento(d)||{};
      var assuntoEmpresa='Fatura ' + (d.referencia||'') + ' — ' + (client.nome||'cliente') + (para?' (enviada ao cliente)':' (cliente sem e-mail)');
      var msgEmpresa='Fatura de ' + (client.nome||'cliente') + ' referente a ' + (d.referencia||'') + (envioEmailAberto.total?', no valor de '+envioEmailAberto.total:'') + (para ? ', enviada para ' + para + ' em ' + new Date().toLocaleString('pt-BR') + '.' : '.\n\nO cliente não tem e-mail cadastrado: a fatura NÃO foi enviada a ele por e-mail. Entregue por outro meio (WhatsApp, impresso).') +
        '\n\nEm anexo:\n- a fatura do cliente' + (para?' (a mesma que ele recebeu)':'') + ';\n- o resumo, de uso interno' + (anexoEq ? ';\n- a fatura da Equatorial do mês.' : '.\n\nSem fatura da Equatorial anexada (lançamento manual ou PDF não guardado).') + '\n\nIG Base';
      try{
        registro.idEmpresa=await chamarEnvio({ para:paraEmpresa, assunto:assuntoEmpresa, mensagem:msgEmpresa, anexos:anexosEmpresa });
        registro.empresa=paraEmpresa;
        registro.anexosEmpresa=anexosEmpresa.map(function(a){ return a.nomeArquivo; });
        if(!para) clienteOk=true; /* já saiu um e-mail: não deixar reenviar em caso de erro depois */
      }catch(e){ if(!para) throw e; avisoEmpresa=(e && e.message) || 'erro'; }
    }
    /* Guarda o e-mail no cadastro, se ainda não tinha, e registra o envio na fatura do histórico. */
    var cadastro=state.clients.find(function(c){ return c.id===d.clientId; });
    if(para && cadastro && !cadastro.email && salvarNoCadastro){ var clientes=state.clients.map(function(c){ return c.id===cadastro.id ? Object.assign({},c,{email:para}) : c; }); if(await saveClients(clientes)) state.clients=clientes; }
    var alvo=state.quotes.find(function(x){ return (historicoAutomatico && x.id===historicoAutomatico.id) || (x.clientId===d.clientId && mesmoMesReferencia(x.referencia,d.referencia)); });
    if(alvo){
      var extra={};
      /* PDF da Equatorial escolhido agora numa fatura do histórico: fica guardado para os próximos envios. */
      if(eq && eq.escolhido && alvo.importacaoEquatorial && !alvo.importacaoEquatorial.pdfCaminho){
        try{ var cam=await subirPdfEquatorial(eq.blob, Object.assign({}, alvo.importacaoEquatorial, { referencia:alvo.importacaoEquatorial.referencia || alvo.referencia })); extra.importacaoEquatorial=Object.assign({},alvo.importacaoEquatorial,{pdfCaminho:cam.caminho,pdfBalde:cam.balde,pdfNome:eq.nome}); }catch(e){ console.error('PDF da Equatorial não guardado',e); }
      }
      var quotes=state.quotes.map(function(x){ return x.id===alvo.id ? Object.assign({},x,extra,{envios:(x.envios||[]).concat([registro])}) : x; });
      if(await saveQuotes(quotes)) state.quotes=quotes;
    }
    var es=document.getElementById('emissao-status');
    if(avisoEmpresa){
      st.textContent='O cliente recebeu. O e-mail da empresa falhou: ' + avisoEmpresa;
      if(es) es.textContent='Fatura enviada para ' + para + '. O e-mail da empresa falhou.';
      toast('Cliente recebeu; o e-mail da empresa falhou.');
      envioEmailAberto=null; if(botao){ botao.disabled=true; botao.textContent='Enviado ao cliente'; }
      return;
    }
    closeModal(); envioEmailAberto=null;
    var texto=para ? 'Fatura enviada para ' + para + (registro.empresa?' e para a empresa ('+registro.empresa+')':'') + '.' : 'Cliente sem e-mail: fatura enviada só para a empresa (' + registro.empresa + ').';
    if(es) es.textContent=texto;
    toast(texto);
  }catch(e){
    if(clienteOk){ envioEmailAberto=null; if(botao){ botao.disabled=true; botao.textContent=para?'Enviado ao cliente':'Enviado à empresa'; } }
    st.textContent=(clienteOk?(para?'O cliente recebeu':'A empresa recebeu')+', mas houve um erro depois: ':'') + ((e && e.message) || 'Não foi possível enviar.');
  }finally{
    enviandoEmail=false; if(botao && document.body.contains(botao) && envioEmailAberto){ botao.disabled=false; botao.textContent='Enviar e-mails'; }
  }
}
/* 1.10.68: com {retornar:true} não baixa: devolve {blob,nome} para anexar no e-mail (mesmo PDF do botão Baixar). */
async function baixarPdf(modo,opcoes){
  modo=modo || 'cliente';
  var draftFixo=opcoes && opcoes.draft, d=draftFixo || state.lastDraft, retornar=!!(opcoes && opcoes.retornar); /* revisão R3 (1.10.114): a aba Faturas do mês passa a fatura salva aqui, sem trocar state.lastDraft */
  if(retornar){ if(!d || (!draftFixo && state.faturaDesatualizada)) throw new Error('Calcule a fatura novamente antes de enviar.'); }
  else if(!iniciarExportacao(d,modo==='interno'?'PDF interno':'fatura PDF'))return;
  if(!retornar)baixandoPdf=true;
  var emissaoStatus=document.getElementById('emissao-status');
  if(emissaoStatus)emissaoStatus.textContent='Gerando a fatura nesta tela…';
  try{
  var abaPreAberta=null;
  if(abaPreAberta){try{abaPreAberta.document.write('<title>Gerando PDF…</title><body style="font-family:sans-serif;padding:40px">Gerando o PDF, aguarde…</body>');}catch(e){}}
  var ok=await carregarJsPdf();
  if(retornar && (!ok || !window.jspdf))throw new Error('Não foi possível carregar o gerador de PDF. Tente de novo em instantes.');
  if(!ok || !window.jspdf){if(emissaoStatus)emissaoStatus.textContent='Não foi possível carregar o PDF. Tente novamente nesta tela.';toast('Não deu para carregar o gerador de PDF agora. Tente de novo em instantes.');return;}
  var client=clienteDoDocumento(d),profile=perfilDoDocumento(d);
  if(!client || !profile){if(retornar)throw new Error('Os dados desta fatura não estão disponíveis. Calcule novamente.');if(abaPreAberta)abaPreAberta.close();return;}
  var dc=configDoDocumento(d),interno=modo==='interno';
  var m=modeloDocumento(client,profile,d,dc,interno),rgb=hexToRgb(dc.corPrimaria || '#1B4D3E');
  var logoDim=dc.logoBase64 ? await prepararLogoPdf(dc.logoBase64) : null;
  var qr=interno ? null : await gerarQrPixDataUrl(client,d.scope[profile.chaveTotalFinal]);
  try{
    if(!interno){
      var clientePdf=criarPdfClienteUmaPagina(m,qr,logoDim);
      var nomeClientePdf=nomeArquivoDocumento(client,d.referencia,'FATURA')+'.pdf';
      clientePdf.doc.setProperties({title:nomeClientePdf});
      if(retornar)return {blob:clientePdf.doc.output('blob'),nome:nomeClientePdf};
      if(!conferirDraftExportacao(d))return;
      await compartilharOuBaixarBlob(clientePdf.doc.output('blob'),nomeClientePdf,'application/pdf');
      return;
    }
    var doc=new window.jspdf.jsPDF({unit:'pt',format:'a4'});
    var pageW=doc.internal.pageSize.getWidth(),pageH=doc.internal.pageSize.getHeight();
    var margin=44,width=pageW-margin*2,y=42;
    /* jsPDF Helvetica suporta acentos latinos; NBSP vindo do Intl precisa virar
       espaço normal para não quebrar a largura/kerning dos valores monetários. */
    function texto(s){return String(s === null || s === undefined ? '' : s).replace(/[\u00a0\u202f]/g,' ').replace(/[—–−]/g,'-');}
    function fonte(size,bold,color){doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor.apply(doc,color || [22,36,29]);}
    function escrever(s,x,yy,opts){doc.text(texto(s),x,yy,opts || {});}
    function novaPagina(){
      doc.addPage();y=38;
      fonte(9,true,rgb);escrever('FATURA · USO INTERNO',margin,y);
      fonte(8,false,[92,111,99]);escrever(m.referencia + ' · ' + client.nome,pageW-margin,y,{align:'right',maxWidth:width-130});
      y+=12;doc.setDrawColor(221,229,218);doc.line(margin,y,pageW-margin,y);y+=24;
    }
    function checkBreak(h){if(y+h>pageH-48)novaPagina();}
    function paragrafo(s,size,color,gap){
      fonte(size || 9,false,color || [92,111,99]);
      doc.splitTextToSize(texto(s),width).forEach(function(l){checkBreak((size || 9)+4);escrever(l,margin,y);y+=(size || 9)+4;});
      y+=gap === undefined ? 7 : gap;
    }
    function titulo(s){
      checkBreak(44);fonte(10,true,rgb);escrever(s,margin,y);y+=9;
      doc.setDrawColor(221,229,218);doc.setLineWidth(0.5);doc.line(margin,y,pageW-margin,y);y+=18;
    }
    function linhas(linhas){
      linhas.forEach(function(l){
        fonte(9.5,false,[92,111,99]);
        var ls=doc.splitTextToSize(texto(l.rotulo),width-155),vs=doc.splitTextToSize(texto(l.valor),145);
        var h=Math.max(ls.length,vs.length)*12+6;
        checkBreak(h);
        fonte(9.5,false,[92,111,99]);ls.forEach(function(s,i){escrever(s,margin,y+i*12);});
        fonte(9.5,true);vs.forEach(function(s,i){escrever(s,pageW-margin,y+i*12,{align:'right'});});
        y+=h;
      });y+=8;
    }
    /* Cabeçalho compacto, para não empurrar o valor da cobrança para outra folha. */
    var logoW=0,logoH=0,cabecalhoY=y;
    if(logoDim){logoW=Math.min(LOGO_PDF_MAX_W,LOGO_PDF_MAX_H*logoDim.w/logoDim.h);logoH=logoW*logoDim.h/logoDim.w;doc.addImage(logoDim.data||dc.logoBase64,formatoImagemBase64(logoDim.data||dc.logoBase64),pageW-margin-logoW,y-8,logoW,logoH,undefined,'FAST');}
    var cabecalhoW=width-(logoW?logoW+20:0);
    IGCompanies.lines(dc).forEach(function(l,i){fonte(i?9:12,!i);doc.splitTextToSize(texto(l),cabecalhoW).forEach(function(t){checkBreak(15);escrever(t,margin,y);y+=15;});});
    y=Math.max(y,cabecalhoY+logoH)+12;
    titulo('IDENTIFICAÇÃO DO CLIENTE');linhasIdentificacaoCliente(client).forEach(function(l){paragrafo(l);});paragrafo('Referência: '+m.referencia);
    titulo('FATURA · USO INTERNO');linhas([{rotulo:'TOTAL DA FATURA',valor:m.total}]);
    /* Quadro 2 × 2: consumo bruto, injeção atual, uso e restante de saldo. */
    checkBreak(66);
    doc.setFillColor(244,247,243);doc.roundedRect(margin,y,width,58,5,5,'F');
    var metricas=linhasResumoEnergia(m.energia);
    metricas.forEach(function(l,i){
      var x=margin+12+(i%2)*(width/2),yy=y+13+Math.floor(i/2)*27;
      fonte(8.2,false,[92,111,99]);escrever(l.rotulo,x,yy);
      fonte(11.5,true,rgb);escrever(l.valor,x,yy+13);
    });y+=69;
    paragrafo(notaResumoEnergia(m.energia),8.5,[92,111,99],7);
    titulo('COMPOSIÇÃO DA COBRANÇA');linhas(m.financeiro);
    if(m.extras.length && !interno){titulo('DETALHES SELECIONADOS');linhas(m.extras);}
    if(interno){
      paragrafo('Perfil: '+profile.nome+' · Consumo: '+m.energia.origemConsumo+'. O total financeiro foi preservado.',9);
      if(client.condicaoPagamento)paragrafo('Condição de pagamento (uso interno, não sai na fatura do cliente): '+client.condicaoPagamento,9);
      if(m.avisos.length){titulo('CONFERÊNCIA');m.avisos.forEach(function(a){paragrafo(a,9,[139,76,30]);});}
      if(d.vigenciaTarifaria){titulo('TARIFAS DO PERÍODO');paragrafo('Referência: '+d.vigenciaTarifaria.referencia+'. Fórmulas '+d.versaoCalculo+' preservadas.',9);d.vigenciaTarifaria.aplicadas.forEach(function(r){paragrafo('Vigência '+r.inicio+' · '+(r.observacao || 'Valores conferidos no cadastro'),9);});}
      if(d.importacaoEquatorial && d.importacaoEquatorial.tributosConferencia){titulo('TRIBUTOS — CONFERÊNCIA DA FATURA');paragrafo('Trechos do PDF; podem já integrar a tarifa ou o total. Não foram adicionados automaticamente.',8.5);d.importacaoEquatorial.tributosConferencia.forEach(function(l){paragrafo(l,8.5);});}
      titulo('DADOS LANÇADOS DA CONTA');linhas(m.entradas);
      if(d.importacaoEquatorial && d.importacaoEquatorial.exibirExcedenteInterno!==false && linhasExcedenteRecebido(d.importacaoEquatorial).length){titulo('EXCEDENTE RECEBIDO — EQUATORIAL');linhas(linhasExcedenteRecebido(d.importacaoEquatorial));paragrafo('Informação da fatura SCEE, separada da geração e do crédito recebido. Não foi somada novamente ao saldo final confirmado.',8.5);}
      if(m.calculados.length){titulo('CONFERÊNCIA DO CÁLCULO');paragrafo('Valores intermediários para conferência. As quantidades usadas nas fórmulas não substituem o consumo total real. R$ = valor; kWh = energia; R$/kWh = tarifa; % = percentual.',8.5);linhas(m.calculados);}
      if(profile.possuiItensMultiplos && d.itensResultado){
        checkBreak(90);titulo('RATEIO POR PONTO');
        var colunas=[{x:margin,w:width-265,rotulo:'Ponto'},{x:margin+width-255,w:85,rotulo:'Consumo (kWh)'},
          {x:margin+width-165,w:65,rotulo:'Fio B (R$)'},{x:margin+width-95,w:95,rotulo:'Valor (R$)'}];
        function cabecalhoRateio(){
          fonte(8,true,[92,111,99]);
          colunas.forEach(function(c,i){escrever(c.rotulo,i ? c.x+c.w : c.x,y,i?{align:'right'}:{});});y+=20;
        }
        cabecalhoRateio();
        d.itensResultado.forEach(function(it){
          fonte(9,false);
          var nome=it.nome+(it.pontoPrincipal?' (principal)':'')+(it.uc?' · UC '+it.uc:'');
          var nomes=doc.splitTextToSize(texto(nome),colunas[0].w),h=nomes.length*12+9;
          var paginaAntes=doc.internal.getNumberOfPages();checkBreak(h+20);
          if(doc.internal.getNumberOfPages()!==paginaAntes)cabecalhoRateio();
          fonte(9,false);nomes.forEach(function(l,i){escrever(l,margin,y+i*12);});
          var valores=[energiaTexto(valorEnergiaInformado(it.consumoKwh)),
            profile.chaveItemFioB ? formatarValor(it[profile.chaveItemFioB],'moeda') : '—',fmtBRL(it[d.chaveItemValor])];
          fonte(9,true);valores.forEach(function(v,i){var c=colunas[i+1];escrever(v,c.x+c.w,y,{align:'right'});});y+=h;
          var outros=(profile.itemVariaveis || []).filter(function(v){return ['consumoKwh','pontoPrincipal',profile.chaveItemFioB].indexOf(v.chave)===-1;});
          outros.forEach(function(v){paragrafo(it.nome+' · '+v.rotulo+': '+formatarValor(it[v.chave],v.formato),8.5,null,3);});
        });y+=8;
        if(d.ajusteExcedenteAplicado !== false && d.ajusteExcedenteRS > 0.004){
          linhas([{rotulo:'Compensação financeira do saldo já cobrado',valor:fmtBRL(-d.ajusteExcedenteRS)}]);
        }
      }
    }
    if(m.observacoes){titulo('OBSERVAÇÕES');paragrafo(m.observacoes,9);}
    if(!interno){
      var pixH=qr?114:62;checkBreak(pixH+16);
      doc.setDrawColor(221,229,218);doc.setLineWidth(0.6);doc.line(margin,y,pageW-margin,y);y+=18;
      fonte(9,true,rgb);escrever('PAGAMENTO VIA PIX',margin,y);
      var pixY=y+17,pixW=width-(qr?126:0);
      fonte(10.5,true);
      var chaveLinhas=doc.splitTextToSize(texto(client.chavePix || 'Chave não informada'),pixW);
      chaveLinhas.forEach(function(l){checkBreak(14);escrever(l,margin,pixY);pixY+=14;});
      fonte(8.5,false,[92,111,99]);
      doc.splitTextToSize(texto([client.banco,client.beneficiario].filter(Boolean).join(' · ')),pixW).forEach(function(l){escrever(l,margin,pixY);pixY+=11;});
      if(qr){try{doc.addImage(qr,'PNG',pageW-margin-100,y-8,100,100);}catch(e){}}
      y=Math.max(pixY+10,y+(qr?106:45));
      if(client.condicaoPagamento)paragrafo(client.condicaoPagamento,8.5);
    }
    var contatosEmpresa=linhasContatoEmpresa(dc);
    if(contatosEmpresa.length){
      titulo('ENDEREÇO E CONTATO DA EMPRESA');
      contatosEmpresa.forEach(function(c){paragrafo(c,8.5,null,2);});
    }
    if(dc.textoRodape)paragrafo(dc.textoRodape,8,[133,147,135]);
    var paginas=doc.internal.getNumberOfPages();
    for(var i=1;i<=paginas;i++){
      doc.setPage(i);fonte(8,false,[133,147,135]);
      if(interno)escrever('Uso interno - não enviar ao cliente.',margin,pageH-24);
      escrever('Página '+i+' de '+paginas,pageW-margin,pageH-24,{align:'right'});
    }
    var filename=nomeArquivoDocumento(client,d.referencia,interno?'RESUMO':'FATURA')+'.pdf';
    doc.setProperties({title:filename});
    if(retornar)return {blob:doc.output('blob'),nome:filename};
    if(!conferirDraftExportacao(d))return;
    await compartilharOuBaixarBlob(doc.output('blob'),filename,'application/pdf');
  }catch(e){
    if(retornar)throw e;
    console.error(e);var mensagem=e && e.codigo==='FATURA_NAO_CABE'?e.message:'Erro ao gerar o PDF. Tente novamente em instantes.';
    if(emissaoStatus)emissaoStatus.textContent=mensagem;toast(mensagem);
  }
  }catch(e){
    if(retornar)throw e;
    console.error(e);var erroEmissao='Não foi possível gerar o PDF. Tente novamente nesta tela.';
    if(emissaoStatus)emissaoStatus.textContent=erroEmissao;toast(erroEmissao);
  }finally{if(!retornar){baixandoPdf=false;finalizarExportacao();}}
}


function handleConfirmClick(el, cb, rotulo){
  if(el.dataset.confirming === '1'){ clearTimeout(el._confirmTimeout); cb(); }
  else{
    var original = el.textContent;
    el.dataset.confirming = '1'; el.dataset.original = original; el.textContent = rotulo || 'Confirmar exclusão';
    el._confirmTimeout = setTimeout(function(){ el.dataset.confirming=''; el.textContent = el.dataset.original; }, 3000);
  }
}

/* ============================================================
   PERFIS DE FATURAMENTO — LISTA + EDITOR
   ============================================================ */
function varRowHtml(v, withCategoria){
  v = v || {};
  var rid = uid();
  var formatoVisivel=apresentacaoCampoFatura(v,{possuiItensMultiplos:false},null).formato;
  var categoriaHtml = withCategoria ? (
    '<select class="v-categoria">' +
      '<option value="mensal"'+(v.categoria==='mensal'?' selected':'')+'>Mensal</option>' +
      '<option value="fixo"'+(v.categoria==='fixo'?' selected':'')+'>Fixo do perfil</option>' +
    '</select>') : '';
  /* "Tipo" e "Calc." só existem para variáveis de item (por ponto): a maioria é numérica
     e digitada; às vezes um ponto precisa de uma marcação Sim/Não (ex.: "é o ponto
     principal?"), e às vezes o valor não é digitado — é sempre calculado pelo sistema
     (ex.: consumo/Fio B quando "distribuição automática" está ligada no perfil). */
  var tipoHtml = !withCategoria ? (
    '<select class="v-tipo">' +
      '<option value="numero"'+(v.tipo!=='checkbox'?' selected':'')+'>Número</option>' +
      '<option value="checkbox"'+(v.tipo==='checkbox'?' selected':'')+'>Sim / Não</option>' +
    '</select>') : '';
  var calcHtml = !withCategoria ? (
    '<label class="v-calc-label" title="Somente leitura — preenchido pelo sistema, não digitado"><input type="checkbox" class="v-calc"'+(v.calculado?' checked':'')+'> calc.</label>') : '';
  return '<div class="var-row' + (withCategoria?'':' item-row') + '" data-var-id="' + rid + '">' +
    '<input type="text" class="v-rotulo" placeholder="Rótulo (ex: Consumo do mês)" value="' + escapeHtml(v.rotulo||'') + '">' +
    '<input type="text" class="v-chave" placeholder="chave" value="' + escapeHtml(v.chave||'') + '" data-touched="' + (v.chave?'1':'0') + '">' +
    categoriaHtml + tipoHtml +
    '<input type="text" inputmode="decimal" class="v-padrao" placeholder="valor padrão" value="' + (v.valorPadrao!==undefined?numeroParaFormulario(v.valorPadrao):'0') + '">' +
    '<select class="v-formato">' +
      '<option value="moeda"'+(formatoVisivel==='moeda'?' selected':'')+'>R$</option>' +
      '<option value="tarifa"'+(formatoVisivel==='tarifa'?' selected':'')+'>R$/kWh</option>' +
      '<option value="kwh"'+(formatoVisivel==='kwh'?' selected':'')+'>kWh</option>' +
      '<option value="percentual"'+(formatoVisivel==='percentual'?' selected':'')+'>%</option>' +
      '<option value="numero"'+(formatoVisivel==='numero'?' selected':'')+'>número</option>' +
      '<option value="booleano"'+(formatoVisivel==='booleano'?' selected':'')+'>Sim/Não</option>' +
    '</select>' +
    calcHtml +
    '<button type="button" class="rm-btn" data-action="'+(withCategoria?'remove-var-row':'remove-itemvar-row')+'" data-id="' + rid + '">✕</button>' +
  '</div>';
}
function readVarRows(containerId, withCategoria){
  var rows = document.querySelectorAll('#'+containerId+' .var-row');
  var list = [];
  rows.forEach(function(row){
    var rotulo = row.querySelector('.v-rotulo').value.trim();
    if(!rotulo) return;
    var chave = row.querySelector('.v-chave').value.trim() || slugify(rotulo);
    var categoriaEl = row.querySelector('.v-categoria');
    var categoria = withCategoria && categoriaEl ? categoriaEl.value : 'mensal';
    var tipoEl = row.querySelector('.v-tipo');
    var tipo = (!withCategoria && tipoEl) ? tipoEl.value : 'numero';
    var valorPadrao = tipo === 'checkbox'
      ? (row.querySelector('.v-padrao') ? (parseNumBR(row.querySelector('.v-padrao').value) ? 1 : 0) : 0)
      : parseNumBR(row.querySelector('.v-padrao').value);
    var formato = row.querySelector('.v-formato').value;
    var item = {chave:chave, rotulo:rotulo, categoria:categoria, valorPadrao:valorPadrao, formato:formato};
    if(!withCategoria){
      item.tipo = tipo;
      var calcEl = row.querySelector('.v-calc');
      item.calculado = calcEl ? calcEl.checked : false;
    }
    list.push(item);
  });
  return list;
}

function abrirPerfisModal(){
  var root = document.getElementById('modal-root');
  root.innerHTML =
    '<div class="modal-overlay" data-action="close-modal-bg">' +
      '<div class="modal modal-lg" data-stop-close role="dialog" aria-modal="true" aria-labelledby="perfis-modal-title">' +
        '<button class="modal-close" data-action="close-modal" aria-label="Fechar">✕</button>' +
        '<button class="cfg-back" data-action="abrir-config">' + CFG_ICONS.back + 'Configurações</button>' +
        '<h2 class="cfg-modal-title" id="perfis-modal-title">Perfis de Faturamento</h2>' +
        '<div id="perfis-modal-body"></div>' +
      '</div>' +
    '</div>';
  state.editingProfileId = null;
  renderPerfis();
}
function renderPerfis(){
  var container = document.getElementById('perfis-modal-body');
  if(!container) return;
  if(state.editingProfileId !== undefined && state.editingProfileId !== null && state.editingProfileId !== false){
    renderProfileEditor(state.editingProfileId === 'new' ? null : getProfile(state.editingProfileId));
    return;
  }
  var cardsHtml = state.profiles.map(function(p){
    var emUso = state.clients.some(function(c){ return c.profileId === p.id; });
    return '<div class="profile-card"><div class="head"><div>' +
      '<h3>' + escapeHtml(p.nome) + ' <span class="pill ' + (p.possuiItensMultiplos?'multi':'single') + '">' + (p.possuiItensMultiplos?'múltiplos pontos':'ponto único') + '</span>' + (p.isPreset ? ' <span class="pill">modelo padrão</span>' : '') + '</h3>' +
      '<p class="desc">' + escapeHtml(p.descricao||'') + '</p></div>' +
      '<div class="btn-row">' +
        (p.isPreset ? '<button class="btn btn-sm" data-action="duplicate-profile" data-id="'+p.id+'">Duplicar para editar</button>'
                    : '<button class="btn btn-sm" data-action="edit-profile" data-id="'+p.id+'">Editar</button>' +
                      '<button class="btn btn-sm" data-action="duplicate-profile" data-id="'+p.id+'">Duplicar</button>' +
                      (emUso ? '' : '<button class="btn btn-sm btn-danger" data-action="delete-profile-confirm" data-id="'+p.id+'">Excluir</button>')) +
      '</div></div></div>';
  }).join('');
  container.innerHTML = '<div class="btn-row" style="margin-bottom:14px"><button class="btn btn-primary" data-action="new-profile">+ Novo modelo do zero</button></div>' + cardsHtml;
}

function novoPerfilVazio(){
  return {
    id: null, isPreset:false, nome:'', descricao:'', possuiItensMultiplos:false,
    variaveis: [{chave:'valorFaturaImpresso', rotulo:'Valor da fatura (R$)', categoria:'mensal', valorPadrao:0, formato:'moeda'}],
    formulas: ['valorFinal = valorFaturaImpresso - ajuste'],
    formulasCompartilhadas: ['precoComDesconto = 0'],
    itemVariaveis: [{chave:'consumoKwh', rotulo:'Consumo do ponto (kWh)', valorPadrao:0, formato:'kwh'}],
    itemFormulas: ['valorItem = consumoKwh * precoComDesconto'],
    chaveItemFioB: null, rotuloItemFioBPrefixo: 'Fio B em ', distribuicaoAutomaticaPontos: false,
    formulasFinais: ['liquidoTotal = sum(itens_valorItem)', 'valorFinal = liquidoTotal - ajuste'],
    chaveTotalFinal: 'valorFinal', rotuloTotalCliente: 'VALOR FINAL A SER PAGO', rotuloItemPrefixo: 'Injeção em ',
    camposVisiveisCliente: [], textoIntroducao: 'Segue o resumo do orçamento de {referencia}:'
  };
}

function renderProfileEditor(profile, overrideDraft){
  var isNew = (state.editingProfileId === 'new');
  var p = overrideDraft ? overrideDraft : (profile ? JSON.parse(JSON.stringify(profile)) : novoPerfilVazio());
  var container = document.getElementById('perfis-modal-body');
  if(!container) return;
  var varsHeader = '<div class="var-header"><span>Rótulo</span><span>Chave</span><span>Categoria</span><span>Valor padrão</span><span>Formato</span><span></span></div>';
  var varsRows = (p.variaveis||[]).map(function(v){ return varRowHtml(v, true); }).join('');
  var itemVarsHeader = '<div class="var-header item-header"><span>Rótulo</span><span>Chave</span><span>Tipo</span><span>Valor padrão</span><span>Formato</span><span>Calc.</span><span></span></div>';
  var itemVarsRows = (p.itemVariaveis||[]).map(function(v){ return varRowHtml(v, false); }).join('');

  var multiSection = '';
  if(p.possuiItensMultiplos){
    multiSection =
      '<fieldset><legend>Fórmulas compartilhadas (calculadas uma vez, antes dos itens)</legend>' +
        '<div class="formula-box"><textarea id="pe-formulas-compartilhadas" spellcheck="false">' + escapeHtml((p.formulasCompartilhadas||[]).join('\n')) + '</textarea>' +
        '<span class="hint">Uma atribuição por linha, ex.: precoComDesconto = precoBase*(1-desconto) + taxaBandeira</span></div>' +
      '</fieldset>' +
      '<label class="checkbox-field" style="margin:4px 0 12px"><input type="checkbox" id="pe-distribuicao-auto"' + (p.distribuicaoAutomaticaPontos?' checked':'') + '> Calcular automaticamente o consumo/Fio B de cada ponto a partir dos dados da conta (nenhum ponto digita consumo/Fio B próprio)</label>' +
      '<p class="hint" style="margin:-8px 0 12px">Quando ligado: crie uma variável de item do tipo "Sim/Não" com a chave <code class="mono">pontoPrincipal</code> (só um ponto pode ficar marcado por vez — os outros são desmarcados automaticamente) e duas variáveis numéricas marcadas como "calculado" com as chaves <code class="mono">consumoKwh</code> e a que você escolher no campo "Qual variável do item mostrar separadamente ao cliente?" abaixo (ex.: Fio B). Nas variáveis mensais/fixas do perfil, use as chaves <code class="mono">energiaAtiva</code>, <code class="mono">fioB</code>, <code class="mono">consumoTotal</code>, <code class="mono">injecaoNaConta</code> e <code class="mono">injecaoTotal</code> — o sistema calcula: consumo do principal = energiaAtiva + (consumoTotal − injecaoNaConta); Fio B do principal = fioB; e os demais pontos dividem entre si o que sobra de injecaoTotal, com Fio B na mesma proporção R$/kWh do principal (fioB ÷ energiaAtiva).</p>' +
      '<fieldset><legend>Variáveis por item (preenchidas a cada ponto de consumo)</legend>' +
        '<div id="pe-item-vars">' + itemVarsHeader + itemVarsRows + '</div>' +
        '<button type="button" class="add-var-btn" data-action="add-itemvar-row">+ Adicionar variável do item</button>' +
      '</fieldset>' +
      '<fieldset><legend>Fórmula do item (uma ou mais linhas, roda para cada ponto)</legend>' +
        '<div class="formula-box"><textarea id="pe-item-formulas" spellcheck="false">' + escapeHtml((p.itemFormulas||(p.itemFormula?[p.itemFormula]:[])).join('\n')) + '</textarea>' +
        '<span class="hint">Uma atribuição por linha. A última linha é o valor total do ponto. Ex.: valorItem = consumoKwh*precoComDesconto - fioBPonto</span></div>' +
      '</fieldset>' +
      '<fieldset><legend>Fórmulas finais (após somar os itens)</legend>' +
        '<div class="formula-box"><textarea id="pe-formulas-finais" spellcheck="false">' + escapeHtml((p.formulasFinais||[]).join('\n')) + '</textarea>' +
        '<span class="hint">Use itens_&lt;chave&gt; para agregações, ex.: sum(itens_valorItem). Variável sempre disponível: ajuste.</span></div>' +
      '</fieldset>' +
      '<div class="field"><label>Rótulo de cada item no documento do cliente</label><input type="text" id="pe-rotulo-item" value="' + escapeHtml(p.rotuloItemPrefixo||'Injeção em ') + '"><span class="hint">Aparece antes do nome do ponto, ex.: "Injeção em Casa: R$ ..."</span></div>' +
      '<div class="field"><label>Qual variável do item mostrar separadamente ao cliente? (opcional, ex.: Fio B)</label><select id="pe-item-fiob-chave"></select><span class="hint">Deixe em "(nenhuma)" se não precisar mostrar um valor extra por ponto.</span></div>' +
      '<div class="field"><label>Rótulo desse valor extra por ponto</label><input type="text" id="pe-rotulo-item-fiob" value="' + escapeHtml(p.rotuloItemFioBPrefixo||'Fio B em ') + '"></div>';
  } else {
    multiSection =
      '<fieldset><legend>Fórmulas (uma atribuição por linha, executadas em ordem)</legend>' +
        '<div class="formula-box"><textarea id="pe-formulas" spellcheck="false">' + escapeHtml((p.formulas||[]).join('\n')) + '</textarea>' +
        '<span class="hint">Ex.: precoComDesconto = precoBase*(1-desconto) + taxaBandeira · use se(condição, a, b) para if/else · variável sempre disponível: ajuste</span></div>' +
      '</fieldset>';
  }

  container.innerHTML =
    '<div class="panel">' +
      '<div class="field-row">' +
        '<div class="field"><label>Nome do modelo</label><input type="text" id="pe-nome" value="' + escapeHtml(p.nome) + '"></div>' +
        '<div class="field"><label>Descrição</label><input type="text" id="pe-descricao" value="' + escapeHtml(p.descricao) + '"></div>' +
      '</div>' +
      '<label class="checkbox-field"><input type="checkbox" id="pe-multiplos"' + (p.possuiItensMultiplos?' checked':'') + '> Este modelo tem múltiplos pontos de consumo compartilhando a mesma injeção</label>' +
    '</div>' +
    '<fieldset><legend>Variáveis' + (p.possuiItensMultiplos?' compartilhadas':'') + '</legend>' +
      '<div id="pe-vars">' + varsHeader + varsRows + '</div>' +
      '<button type="button" class="add-var-btn" data-action="add-var-row">+ Adicionar variável</button>' +
    '</fieldset>' +
    multiSection +
    '<div class="panel">' +
      '<div class="btn-row"><button class="btn" data-action="testar-formulas">Testar fórmulas</button></div>' +
      '<div id="pe-test-result"></div>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="field"><label>Qual variável representa o valor final a pagar?</label><select id="pe-total-final"></select></div>' +
      '<div class="field"><label>Rótulo do total no documento do cliente</label><input type="text" id="pe-rotulo-total" value="' + escapeHtml(p.rotuloTotalCliente||'VALOR FINAL A SER PAGO') + '"></div>' +
      '<div class="field"><label>Quais campos aparecem por padrão no documento do cliente?</label>' +
        '<div id="pe-campos-visiveis" class="checklist"><span class="hint">Clique em "Testar fórmulas" acima para atualizar esta lista.</span></div></div>' +
      '<div class="field"><label>Texto de introdução da carta</label><textarea id="pe-intro">' + escapeHtml(p.textoIntroducao||'') + '</textarea><span class="hint">Use {referencia} para o mês, ex.: "...fatura de {referencia}:"</span></div>' +
    '</div>' +
    '<div class="btn-row">' +
      '<button class="btn btn-ghost" data-action="cancel-edit-profile">Cancelar</button>' +
      '<button class="btn btn-primary" data-action="save-profile" data-new="'+(isNew?'1':'0')+'">' + (isNew ? 'Salvar como novo modelo' : 'Salvar alterações') + '</button>' +
    '</div>';

  popularSelectTotalFinal(p);
  popularSelectItemFioB(p);
  popularChecklistCampos(p, p.camposVisiveisCliente||[]);
  document.getElementById('pe-multiplos').addEventListener('change', function(e){
    toggleMultiploFields(e.target.checked, profile);
  });
}

/* Alternar "ponto único" <-> "múltiplos pontos" troca a seção de fórmulas por um preset
   correspondente (as fórmulas de um modo não fazem sentido no outro), mas preserva
   nome/descrição já digitados e, principalmente, preserva qual perfil está sendo editado
   (via state.editingProfileId, nunca via p.id) para que "Salvar" continue atualizando o
   perfil certo em vez de criar um duplicado. */
function toggleMultiploFields(isMulti, profileOriginal){
  var nome = txt('pe-nome');
  var descricao = txt('pe-descricao');
  var novoDraft = isMulti ? presetGD2ComFioBMultiplos() : presetGD1();
  novoDraft.nome = nome;
  novoDraft.descricao = descricao;
  novoDraft.isPreset = false;
  renderProfileEditor(profileOriginal, novoDraft);
}

function lerProfileDoFormulario(){
  var isMulti = document.getElementById('pe-multiplos') ? document.getElementById('pe-multiplos').checked : false;
  var p = {
    nome: txt('pe-nome'), descricao: txt('pe-descricao'), possuiItensMultiplos: isMulti,
    variaveis: readVarRows('pe-vars', true),
    rotuloTotalCliente: txt('pe-rotulo-total') || 'VALOR FINAL A SER PAGO',
    textoIntroducao: txt('pe-intro')
  };
  if(isMulti){
    var fc = document.getElementById('pe-formulas-compartilhadas');
    p.formulasCompartilhadas = fc ? fc.value.split('\n') : [];
    p.itemVariaveis = document.getElementById('pe-item-vars') ? readVarRows('pe-item-vars', false) : [];
    var ifEl = document.getElementById('pe-item-formulas');
    p.itemFormulas = ifEl ? ifEl.value.split('\n') : [];
    var ff = document.getElementById('pe-formulas-finais');
    p.formulasFinais = ff ? ff.value.split('\n') : [];
    var riEl = document.getElementById('pe-rotulo-item');
    p.rotuloItemPrefixo = riEl ? riEl.value : 'Injeção em ';
    var fioBSel = document.getElementById('pe-item-fiob-chave');
    p.chaveItemFioB = fioBSel && fioBSel.value ? fioBSel.value : null;
    var riFioBEl = document.getElementById('pe-rotulo-item-fiob');
    p.rotuloItemFioBPrefixo = riFioBEl ? riFioBEl.value : 'Fio B em ';
    var distAutoEl = document.getElementById('pe-distribuicao-auto');
    p.distribuicaoAutomaticaPontos = distAutoEl ? distAutoEl.checked : false;
    p.formulas = [];
  } else {
    var fe = document.getElementById('pe-formulas');
    p.formulas = fe ? fe.value.split('\n') : [];
    p.formulasCompartilhadas = []; p.itemVariaveis = []; p.itemFormulas = []; p.formulasFinais = [];
    p.chaveItemFioB = null; p.rotuloItemFioBPrefixo = ''; p.distribuicaoAutomaticaPontos = false;
  }
  var totalSel = document.getElementById('pe-total-final');
  p.chaveTotalFinal = totalSel ? totalSel.value : '';
  p.camposVisiveisCliente = Array.prototype.slice.call(document.querySelectorAll('.campo-visivel-editor:checked')).map(function(cb){ return cb.dataset.chave; });
  var rotulosCampos = Object.assign({},p.rotulosCampos || {}), formatosCampos = Object.assign({},p.formatosCampos || {});
  document.querySelectorAll('.campo-rotulo-editor').forEach(function(inp){ rotulosCampos[inp.dataset.chave] = inp.value.trim() || inp.dataset.chave; });
  document.querySelectorAll('.campo-formato-editor').forEach(function(sel){ formatosCampos[sel.dataset.chave] = sel.value; });
  p.rotulosCampos = rotulosCampos;
  p.formatosCampos = formatosCampos;
  return p;
}

function popularSelectTotalFinal(p){
  var sel = document.getElementById('pe-total-final');
  if(!sel) return;
  var chaves = [];
  (p.variaveis||[]).forEach(function(v){ chaves.push(v.chave); });
  var linhas = p.possuiItensMultiplos
    ? linhasExecutaveis(p.formulasCompartilhadas).concat(linhasExecutaveis(p.formulasFinais))
    : linhasExecutaveis(p.formulas);
  linhas.forEach(function(line){ var k = parseAssignKey(line); if(k && chaves.indexOf(k)===-1) chaves.push(k); });
  sel.innerHTML = chaves.map(function(k){ return '<option value="'+k+'"'+(k===p.chaveTotalFinal?' selected':'')+'>'+k+'</option>'; }).join('');
  if(!p.chaveTotalFinal && chaves.length){ sel.value = chaves[chaves.length-1]; }
}
function popularSelectItemFioB(p){
  var sel = document.getElementById('pe-item-fiob-chave');
  if(!sel) return;
  if(!p.possuiItensMultiplos){ sel.innerHTML = ''; return; }
  var chaves = (p.itemVariaveis||[]).map(function(v){ return v.chave; });
  linhasExecutaveis(p.itemFormulas).forEach(function(line){ var k = parseAssignKey(line); if(k && chaves.indexOf(k)===-1) chaves.push(k); });
  var opcoes = '<option value="">(nenhuma)</option>' + chaves.map(function(k){
    return '<option value="'+k+'"'+(k===p.chaveItemFioB?' selected':'')+'>'+k+'</option>';
  }).join('');
  sel.innerHTML = opcoes;
}
function popularChecklistCampos(p, selecionados){
  var el = document.getElementById('pe-campos-visiveis');
  if(!el) return;
  var campos = camposOpcionaisCliente(p);
  if(campos.length === 0){ el.innerHTML = '<span class="hint">Nenhum campo disponível ainda — escreva as fórmulas e clique em "Testar fórmulas".</span>'; return; }
  el.innerHTML = campos.map(function(c){
    var checked = selecionados.indexOf(c.chave) > -1;
    var formatoVisivel=apresentacaoCampoFatura(c,p,null).formato;
    if(!c.editavel){
      return '<label><input type="checkbox" class="campo-visivel-editor" data-chave="'+c.chave+'"'+(checked?' checked':'')+'> ' + escapeHtml(apresentacaoCampoFatura(c,p,null).rotulo) + ' <span class="mono" style="color:var(--ink-soft);font-size:11px">(' + c.chave + ')</span></label>';
    }
    /* campo calculado por fórmula: rótulo e formato de exibição são editáveis */
    return '<div style="display:flex;align-items:center;gap:6px;">' +
      '<input type="checkbox" class="campo-visivel-editor" data-chave="'+c.chave+'"'+(checked?' checked':'')+'>' +
      '<input type="text" class="campo-rotulo-editor" data-chave="'+c.chave+'" value="'+escapeHtml(apresentacaoCampoFatura(c,p,null).rotulo)+'" placeholder="Rótulo para o cliente" style="flex:1;padding:5px 7px;border:1px solid var(--line);border-radius:3px;font-size:12.5px">' +
      '<select class="campo-formato-editor" data-chave="'+c.chave+'" style="padding:5px 6px;border:1px solid var(--line);border-radius:3px;font-size:12px">' +
        '<option value="moeda"'+(formatoVisivel==='moeda'?' selected':'')+'>R$</option>' +
        '<option value="tarifa"'+(formatoVisivel==='tarifa'?' selected':'')+'>R$/kWh</option>' +
        '<option value="kwh"'+(formatoVisivel==='kwh'?' selected':'')+'>kWh</option>' +
        '<option value="percentual"'+(formatoVisivel==='percentual'?' selected':'')+'>%</option>' +
        '<option value="numero"'+(formatoVisivel==='numero'?' selected':'')+'>número</option>' +
      '</select>' +
      '<span class="mono" style="color:var(--ink-soft);font-size:11px;white-space:nowrap">(' + c.chave + ')</span>' +
    '</div>';
  }).join('');
}

function onTestarFormulas(){
  var p = lerProfileDoFormulario();
  var resultEl = document.getElementById('pe-test-result');
  var valoresEntrada = {};
  (p.variaveis||[]).forEach(function(v){ valoresEntrada[v.chave] = v.valorPadrao; });
  valoresEntrada.ajuste = 0;
  var itensInput = null;
  if(p.possuiItensMultiplos){
    var itemVals = {}; (p.itemVariaveis||[]).forEach(function(v){ itemVals[v.chave] = v.valorPadrao; });
    itensInput = [ Object.assign({nome:'Item de teste 1'}, itemVals), Object.assign({nome:'Item de teste 2'}, itemVals) ];
  }
  var resultado = avaliarPerfil(p, valoresEntrada, itensInput);
  var selectedBefore = document.getElementById('pe-total-final') ? document.getElementById('pe-total-final').value : p.chaveTotalFinal;
  p.chaveTotalFinal = selectedBefore;
  popularSelectTotalFinal(p);
  popularSelectItemFioB(p);
  var selecionadosAntes = Array.prototype.slice.call(document.querySelectorAll('.campo-visivel-editor:checked')).map(function(cb){ return cb.dataset.chave; });
  popularChecklistCampos(p, selecionadosAntes);

  if(!resultado.ok){
    resultEl.innerHTML = '<div class="test-result error">' + escapeHtml(mensagemErroAvaliacao(resultado.erro)) + '</div>';
    return;
  }
  var linhasResultado = Object.keys(resultado.scope).filter(function(k){ return k.indexOf('itens_')!==0; })
    .map(function(k){ return '<div class="kv"><span>'+k+'</span><span>'+ (typeof resultado.scope[k]==='number' ? resultado.scope[k].toFixed(4) : resultado.scope[k]) +'</span></div>'; }).join('');
  resultEl.innerHTML = '<div class="test-result success">Fórmulas OK com os valores padrão.</div>' + linhasResultado;
}

function addVarRow(){ var wrap = document.getElementById('pe-vars'); if(wrap) wrap.insertAdjacentHTML('beforeend', varRowHtml(null, true)); }
function removeVarRow(id){ var el = document.querySelector('#pe-vars .var-row[data-var-id="'+id+'"]'); if(el) el.remove(); }
function addItemVarRow(){ var wrap = document.getElementById('pe-item-vars'); if(wrap) wrap.insertAdjacentHTML('beforeend', varRowHtml(null, false)); }
function removeItemVarRow(id){ var el = document.querySelector('#pe-item-vars .var-row[data-var-id="'+id+'"]'); if(el) el.remove(); }

async function onSaveProfile(isNew){
  var p = lerProfileDoFormulario();
  if(!p.nome){ faltaCampo('#pe-nome','Dê um nome ao modelo.'); return; }
  if(!p.chaveTotalFinal){ faltaCampo('#pe-total-final','Escolha qual variável representa o valor final a pagar.'); return; }
  p.isPreset = false;
  var profiles = state.profiles.slice();
  if(isNew){ p.id = uid(); profiles.push(p); }
  else {
    var idx = state.profiles.findIndex(function(x){ return x.id === state.editingProfileId; });
    p.id = state.editingProfileId;
    if(idx > -1) profiles[idx] = p;
  }
  if(!await saveProfiles(profiles)){toast('Não foi possível salvar o modelo. Confira a conexão e tente novamente.');return;}
  state.profiles = profiles;
  state.editingProfileId = null;
  renderPerfis();
  toast('Modelo salvo.');
}
function onCancelEditProfile(){ state.editingProfileId = null; renderPerfis(); }
function onNewProfile(){ state.editingProfileId = 'new'; renderPerfis(); }
function onEditProfile(id){ state.editingProfileId = id; renderPerfis(); }
async function onDuplicateProfile(id){
  var orig = getProfile(id); if(!orig) return;
  var copia = JSON.parse(JSON.stringify(orig));
  copia.id = uid(); copia.isPreset = false; copia.nome = orig.nome + ' (cópia)';
  var profiles = state.profiles.concat([copia]);
  if(!await saveProfiles(profiles)){toast('Não foi possível duplicar o modelo. Confira a conexão e tente novamente.');return;}
  state.profiles = profiles;
  state.editingProfileId = copia.id;
  renderPerfis();
  toast('Modelo duplicado — edite e salve como seu.');
}
async function onDeleteProfile(id){
  if(state.clients.some(function(c){return c.profileId === id;})){toast('Este modelo está vinculado a um cliente. Troque o modelo do cliente antes de excluir.');return;}
  var profiles = state.profiles.filter(function(p){ return p.id !== id; });
  if(!await saveProfiles(profiles)){toast('Não foi possível excluir o modelo. Confira a conexão e tente novamente.');return;}
  state.profiles = profiles;
  renderPerfis();
  toast('Modelo excluído.');
}

/* ============================================================
   CONFIGURAÇÕES
   ============================================================ */
var CFG_ICONS = {
  user: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  sliders: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/></svg>',
  file: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>',
  trash: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  life: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/><circle cx="12" cy="12" r="4"/></svg>',
  imagePlus: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><circle cx="9" cy="9" r="2"/></svg>',
  back: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>'
};
function cfgCard(iconSvg, title, sub, bodyHtml, extraClass){
  return '<section class="cfg-card' + (extraClass ? ' ' + extraClass : '') + '">' +
    '<div class="cfg-head"><span class="cfg-icon">' + iconSvg + '</span><div><h3 class="cfg-title">' + title + '</h3>' +
    (sub ? '<p class="cfg-sub">' + sub + '</p>' : '') + '</div></div>' + bodyHtml + '</section>';
}
function abrirConfigModal(){
  var root = document.getElementById('modal-root');
  root.innerHTML =
    '<div class="modal-overlay" data-action="close-modal-bg">' +
      '<div class="modal modal-md" data-stop-close role="dialog" aria-modal="true" aria-labelledby="cfg-modal-title">' +
        '<button class="modal-close" data-action="close-modal" aria-label="Fechar">✕</button>' +
        '<h2 class="cfg-modal-title" id="cfg-modal-title">Configurações</h2>' +
        '<div id="config-modal-body"></div>' +
      '</div>' +
    '</div>';
  renderConfig();
}
function renderConfig(){
  var container = document.getElementById('config-modal-body');
  if(!container) return;
  var d = state.docConfig;
  var logoThumb = d.logoBase64 ? '<img draggable="false" src="' + d.logoBase64 + '" alt="Logo">' : CFG_ICONS.imagePlus;
  var logoZone =
    '<label class="cfg-dropzone" for="dc-logo-input"><span class="cfg-dz-row">' +
      '<span class="cfg-dz-thumb">' + logoThumb + '</span>' +
      '<span class="cfg-dz-text"><b>' + (d.logoBase64 ? 'Trocar logo' : 'Enviar logo') + '</b>' +
      '<span>PNG ou JPG — fundo transparente funciona melhor. Fica salva na sua conta.</span></span>' +
      '</span><input type="file" id="dc-logo-input" accept="image/png,image/jpeg,image/webp">' +
    '</label>' +
    (d.logoBase64 ? '<button type="button" class="btn btn-ghost btn-sm" data-action="remove-logo" style="margin-top:8px">Remover logo</button>'
                  : '<p class="hint" style="margin:8px 0 0">Sem logo, o PDF sai só com o nome da empresa.</p>');

  var telefonesSeed = (d.telefones && d.telefones.length) ? d.telefones : [''];
  var telefonesHtml = telefonesSeed.map(function(tel, i){
    return '<div class="field-row" style="align-items:flex-end;margin-bottom:8px">' +
      '<div class="field" style="flex:1;margin-bottom:0"><input type="text" class="dc-telefone-input" value="' + escapeHtml(tel) + '" placeholder="Ex.: (62) 99999-9999"></div>' +
      '<button type="button" class="rm-btn" data-action="remove-dc-telefone" data-idx="' + i + '">✕</button>' +
    '</div>';
  }).join('');

  container.innerHTML =
    cfgCard(CFG_ICONS.user, 'Conta', 'Sua conta compartilhada no IG Base.',
      '<div class="cfg-pill">'+escapeHtml(IGAccount.name(state.username || currentUser?.user_metadata?.username))+'</div><div class="cfg-actions"><a class="btn" href="/#configuracoes">Gerenciar conta no IG Base</a></div>') +
    cfgCard(CFG_ICONS.sliders, 'Perfis de Faturamento', 'Modelos de cálculo usados em todos os clientes.',
      '<p class="cfg-text">Aqui você cria e edita os modelos (GD1, GD2, os seus próprios) que definem como cada fatura é calculada. Valem para o sistema inteiro, não para um cliente específico.</p>' +
      '<div class="cfg-actions"><button class="btn btn-primary" data-action="abrir-perfis">Gerenciar perfis</button></div>') +
    cfgCard(CFG_ICONS.file, 'Empresa emissora dos documentos', 'Cadastro compartilhado com o Solar Budget.',
      '<div id="organization-company-settings">'+(companyService?IGCompanies.picker(companyService,companyService.selected('solar-organization')?.id):'<p>Cadastro indisponível. Confira a conexão ou abra <a href="/empresas/">Empresas no IG Base</a>.</p>')+'</div><p class="hint">A escolha padrão vale para novos cálculos. Faturas salvas preservam os dados da emissão.</p>') +
    cfgCard(CFG_ICONS.trash, 'Dados', 'Zona de cuidado.',
      '<p class="cfg-text">Apaga os clientes, faturas e perfis do Solar Organization desta conta e restaura os modelos padrão. Não apaga empresas compartilhadas nem cotações do Solar Budget. Não dá para desfazer.</p>' +
      '<div class="cfg-actions"><button class="btn btn-danger" data-action="reset-all-confirm">Apagar dados do Solar Organization</button></div>', 'danger') +
    cfgCard(CFG_ICONS.life, 'Suporte', 'Precisa de ajuda com o IG Base?',
      '<div class="cfg-actions"><a href="/suporte/" class="btn btn-primary" style="text-decoration:none;display:inline-block">Falar com o Suporte</a></div>');

  var companyPicker=container.querySelector('.ig-company-select');if(companyPicker)companyPicker.addEventListener('change',async function(e){try{await companyService.select('solar-organization',e.target.value);state.docConfig=Object.assign(docConfigPadrao(),companyService.selected('solar-organization')||{});toast('Empresa padrão salva. Documentos anteriores preservados.');}catch(err){toast(err.message);renderConfig();}});
  var logoInput = document.getElementById('dc-logo-input');
  if(logoInput){
    logoInput.addEventListener('change', function(e){
      var file = e.target.files && e.target.files[0];
      if(!file) return;
      if(file.size > 900*1024){ toast('Essa imagem é grande demais — use uma logo com menos de 900KB.'); return; }
      var reader = new FileReader();
      reader.onload = function(ev){
        state.docConfig.logoBase64 = ev.target.result;
        renderConfig();
      };
      reader.readAsDataURL(file);
    });
  }
}
async function removerLogo(){
  state.docConfig.logoBase64 = null;
  renderConfig();
}

function addDcTelefoneRow(){
  var wrap = document.getElementById('dc-telefones-container');
  if(!wrap) return;
  wrap.insertAdjacentHTML('beforeend',
    '<div class="field-row" style="align-items:flex-end;margin-bottom:8px">' +
      '<div class="field" style="flex:1;margin-bottom:0"><input type="text" class="dc-telefone-input" value="" placeholder="Ex.: (62) 99999-9999"></div>' +
      '<button type="button" class="rm-btn" data-action="remove-dc-telefone" data-idx="-1">✕</button>' +
    '</div>');
}
function removeDcTelefoneRow(el){
  var wrap = document.getElementById('dc-telefones-container');
  if(!wrap) return;
  var linhas = wrap.querySelectorAll('.field-row');
  if(linhas.length <= 1){ toast('É preciso manter ao menos um campo de telefone (pode deixar em branco).'); return; }
  var row = el.closest('.field-row');
  if(row) row.remove();
}
async function salvarDocConfig(){
  var config = copiarDados(state.docConfig);
  config.nomeEmpresa = txt('dc-nome');
  config.corPrimaria = document.getElementById('dc-cor').value || '#1B4D3E';
  config.enderecoContato = txt('dc-endereco');
  config.textoRodape = txt('dc-rodape');
  config.email = txt('dc-email');
  config.telefones = Array.prototype.map.call(document.querySelectorAll('.dc-telefone-input'), function(inp){ return inp.value.trim(); }).filter(function(v){ return v; });
  if(!await saveDocConfig(config)){toast('Não foi possível salvar a personalização. Confira a conexão e tente novamente.');return;}
  state.docConfig = config;
  toast('Personalização do documento salva.');
}

/* Compara e aplica as correções dos modelos padrão (GD1/GD2) automaticamente.
   Só mexe em perfis com isPreset:true — no momento em que o usuário edita ou
   duplica um preset, o próprio código já marca isPreset:false (ver salvarPerfil
   e duplicarPerfil), então perfis personalizados NUNCA são tocados aqui.
   mostrarToast=true: sempre avisa (usado pelo botão manual).
   mostrarToast=false: só avisa se algo realmente mudou (usado no login automático),
   para não incomodar o usuário toda vez que abrir o app sem necessidade. */
async function sincronizarModelosPadrao(mostrarToast){
  var anteriores = copiarDados(state.profiles);
  var novos = presetsPadrao();
  var nomesAtuais = novos.map(function(np){ return np.nome; });
  var atualizados = 0, adicionados = 0, removidos = 0, presosEmUso = [];
  novos.forEach(function(np){
    var existente = state.profiles.find(function(p){ return p.isPreset && p.nome === np.nome; });
    if(existente){
      var comparavel = Object.assign({}, np, { id: existente.id });
      var mudou = assinaturaDados(existente) !== assinaturaDados(comparavel);
      if(mudou){
        np.id = existente.id; /* preserva o id: clientes já vinculados continuam apontando certo */
        var idx = state.profiles.indexOf(existente);
        state.profiles[idx] = np;
        atualizados++;
      }
    } else {
      state.profiles.push(np);
      adicionados++;
    }
  });
  /* Presets antigos que saíram da lista (ex.: um modelo descontinuado) são removidos
     sozinhos, desde que nenhum cliente ainda esteja vinculado a eles — só apagamos o
     que dá pra apagar com segurança, sem quebrar vínculo de cliente nenhum. */
  state.profiles = state.profiles.filter(function(p){
    if(!p.isPreset || nomesAtuais.indexOf(p.nome) > -1) return true;
    var emUso = state.clients.some(function(c){ return c.profileId === p.id; });
    if(emUso){ presosEmUso.push(p.nome); return true; }
    removidos++;
    return false;
  });
  if(atualizados > 0 || adicionados > 0 || removidos > 0){
    if(!await saveProfiles()){state.profiles=anteriores;throw new Error('Não foi possível salvar os modelos padrão. Confira a conexão e tente novamente.');}
    if(mostrarToast){
      var partes = [];
      if(atualizados) partes.push(atualizados + ' corrigido(s)');
      if(adicionados) partes.push(adicionados + ' novo(s)');
      if(removidos) partes.push(removidos + ' descontinuado(s) removido(s)');
      toast('Modelos padrão atualizados (' + partes.join(', ') + '). Clientes e orçamentos não foram alterados.');
    }
  } else if(mostrarToast === true){
    toast('Os modelos padrão já estavam atualizados.');
  }
  if(presosEmUso.length){
    toast('Modelo(s) descontinuado(s) ainda em uso por algum cliente, então não foram removidos: ' + presosEmUso.join(', ') + '. Troque o perfil desse(s) cliente(s) em "Editar cliente" se quiser limpar.');
  }
  return { atualizados: atualizados, adicionados: adicionados, removidos: removidos };
}
async function atualizarModelosPadrao(){
  try{await sincronizarModelosPadrao(true);renderPerfis();}
  catch(e){console.error(e);toast(e.message || 'Não foi possível atualizar os modelos. Tente novamente.');}
}
async function resetAllData(){
  var profiles=presetsPadrao(),clients=seedClients(profiles);
  if(!await salvarColecoesEstado([
    {campo:'profiles',chave:'usinas:v2:profiles',valor:profiles},
    {campo:'clients',chave:'usinas:v2:clients',valor:clients},
    {campo:'quotes',chave:'usinas:v2:quotes',valor:[]},
    {campo:'docConfig',chave:'usinas:v2:docconfig',valor:docConfigPadrao()}
  ]))return;
  state.selectedClientId = state.clients[0].id;
  state.activeTab = 'novo'; state.editingProfileId = null;
  renderAll();
  toast('Dados do Solar Organization apagados e modelos padrão restaurados. Empresas e Solar Budget preservados.');
}

/* ============================================================
   MODAL DE CLIENTE
   ============================================================ */
/* 1.10.72 (pedido do usuário): preço do kWh e bandeira são do mês e ficam só em "Dados da conta — conferir ou ajustar".
   O cadastro do cliente mostra só o que é do contrato (ex.: desconto). Os valores antigos guardados não se perdem. */
var TARIFAS_DO_MES=['precoBase','taxaBandeira'];
function renderClientOverridesFixos(profile, overridesAtuais){
  if(!profile) return '<span class="hint">Selecione um perfil.</span>';
  var fixos = (profile.variaveis||[]).filter(function(v){ return v.categoria === 'fixo' && TARIFAS_DO_MES.indexOf(v.chave)<0; });
  if(fixos.length === 0) return '<span class="hint">Este perfil não possui valores de contrato para ajustar por cliente.</span>';
  return fixos.map(function(v){
    var val = (overridesAtuais && overridesAtuais[v.chave] !== undefined) ? overridesAtuais[v.chave] : v.valorPadrao;
    return '<div class="field"><label>' + escapeHtml(v.rotulo) + '</label><input type="text" inputmode="decimal" class="m-fixo" data-chave="' + v.chave + '" value="' + numeroParaFormulario(val) + '"></div>';
  }).join('');
}

function openClientModal(id){
  var editing = id ? state.clients.find(function(c){ return c.id === id; }) : null;
  setTimeout(function(){ preencherUsinaMonit(editing); }, 0); /* 1.10.115 */
  var root = document.getElementById('modal-root');
  var profileAtual = editing ? getProfile(editing.profileId) : (state.profiles[0]||null);

  /* 1.10.76 (pedido do usuário): cliente novo entra por "Iniciar novo aluguel", em 3 passos (fatura → dados → cobrança),
     com UC obrigatória. Os campos têm os mesmos ids do cadastro, então saveClientFromModal continua o mesmo. */
  var semUc = editing && !chaveUcSaldo(editing.uc);
  var blocoDados =
        '<div class="field-row">' +
          '<div class="field"><label for="m-nome">Nome do cliente</label><input type="text" id="m-nome" value="' + (editing?escapeHtml(editing.nome):'') + '" placeholder="Ex.: Maria Aparecida dos Santos"></div>' +
          '<div class="field"><label for="m-uc">UC da conta de energia</label><input type="text" id="m-uc" value="' + (editing?escapeHtml(editing.uc):'') + '" inputmode="numeric" placeholder="Ex.: 1.234.567.012-89" aria-describedby="m-uc-hint"><span class="hint" id="m-uc-hint">' + (semUc ? '<strong>Falta a UC.</strong> Sem ela a fatura importada não é reconhecida e o saldo não é localizado.' : editing ? 'É o "Número da UC" da fatura da Equatorial. Usada para reconhecer a fatura importada e localizar o saldo.' : 'Obrigatória. É o "Número da UC" da fatura da Equatorial.') + '</span></div>' +
        '</div>' +
        '<div class="field"><label>Documento do cliente (CPF/CNPJ, opcional)</label><input type="text" id="m-documento" value="' + (editing ? escapeHtml(editing.documento || editing.cpf || editing.cnpj || '') : '') + '" inputmode="numeric"></div>' +
        '<div class="field"><label>E-mail do cliente (para enviar a fatura)</label><input type="email" id="m-email" value="' + (editing?escapeHtml(editing.email||''):'') + '" autocomplete="off" placeholder="cliente@exemplo.com"><span class="hint">Opcional. Com ele, a fatura conferida pode ser enviada ao cliente direto do site.</span></div>' +
        '<div class="field"><label>Local / endereço (opcional)</label><input type="text" id="m-local" value="' + (editing ? escapeHtml(localCliente(editing)) : '') + '" placeholder="Ex.: Unidade Centro — Rua das Flores, 120"></div>' +
        (function(x){return '<div class="field-pair"><div class="field"><label for="m-cidade">Cidade</label><input type="text" id="m-cidade" value="' + escapeHtml(x.cidade||'') + '" placeholder="Ex.: Goiânia" maxlength="80"></div><div class="field field-uf"><label for="m-uf">Estado</label><select id="m-uf"><option value="">—</option>' + UFS_BR.map(function(u){return '<option'+(u===x.uf?' selected':'')+'>'+u+'</option>';}).join('') + '</select></div></div>';})((editing && cidadeUfCliente(editing)) || {}) +
        '<div class="field"><label>Projeto / unidade</label><input type="text" id="m-projeto" value="' + (editing?escapeHtml(editing.projeto||''):'') + '" maxlength="500"></div>' +
        '<div class="field"><label for="m-profile">Perfil de faturamento</label><select id="m-profile" aria-describedby="m-gd-hint">' +
          state.profiles.map(function(p){ return '<option value="'+p.id+'"'+(profileAtual&&p.id===profileAtual.id?' selected':'')+'>'+escapeHtml(p.nome+rotuloGdPerfil(p))+'</option>'; }).join('') +
        '</select><span class="hint" id="m-gd-hint"></span></div>' +
        '<div class="field" id="m-usina-monit-wrap" hidden><label for="m-usina-monit">Usina no Solar Monitoring (geração do GD2)</label><select id="m-usina-monit"><option value="">Nenhuma (digitar a geração)</option></select><span class="hint">Com a usina ligada, a geração do período da fatura é preenchida sozinha.</span></div>' +
        '<div class="field" id="m-fixos-wrap"><label>Valores do contrato deste cliente</label><div id="m-fixos">' + renderClientOverridesFixos(profileAtual, editing?editing.overridesFixos:null) + '</div><span class="hint">O preço do kWh e a bandeira são conferidos a cada mês, em "Dados da conta — conferir ou ajustar" no lançamento.</span></div>' +
        (editing && editing.vigenciasTarifarias && editing.vigenciasTarifarias.length ? vigenciasTarifariasHtml(profileAtual,editing) : '') +
        '<div class="field" id="m-pontos-field" style="' + (profileAtual&&profileAtual.possuiItensMultiplos?'':'display:none') + '">' +
          '<label>Pontos de consumo (um por linha)</label>' +
          '<textarea id="m-pontos" placeholder="Casa - 12345678\nBeach Tennis - 87654321">' + escapeHtml(editing ? pontosPadraoDoCliente(editing).map(function(p){ return p.nome + (p.uc ? ' - ' + p.uc : ''); }).join('\n') : '') + '</textarea>' +
          '<span class="hint">Formato: Nome - UC (a UC é opcional). Esses nomes/UCs pré-preenchem o orçamento todo mês.</span>' +
        '</div>';
  var blocoCobranca =
        '<div class="field-row">' +
          '<div class="field"><label>Chave Pix</label><input type="text" id="m-pix" value="' + (editing?escapeHtml(editing.chavePix):'') + '"></div>' +
          '<div class="field"><label>Banco</label><input type="text" id="m-banco" value="' + (editing?escapeHtml(editing.banco):'') + '"></div>' +
        '</div>' +
        '<div class="field-row">' +
          '<div class="field"><label>Nome do beneficiário (para o Pix)</label><input type="text" id="m-beneficiario" value="' + (editing?escapeHtml(editing.beneficiario):'') + '"></div>' +
          '<div class="field"><label>Cidade do beneficiário (para o QR Code)</label><input type="text" id="m-cidade-pix" value="' + (editing?escapeHtml(editing.cidadePix||''):'') + '" placeholder="Ex.: Anapolis"></div>' +
        '</div>' +
        '<label class="checkbox-field" style="margin:4px 0 4px"><input type="checkbox" id="m-gerar-qr-pix"' + (editing&&editing.gerarQrCodePix?' checked':'') + '> Gerar QR Code do Pix nos documentos deste cliente</label>' +
        '<p class="hint" style="margin:0 0 12px">Precisa da Chave Pix, do nome do beneficiário e da cidade preenchidos. O QR já sai com o valor certo de cada mês — o cliente só escaneia e confirma.</p>' +
        '<div class="field"><label>Condição de pagamento (opcional, uso interno)</label><input type="text" id="m-condicao" value="' + (editing?escapeHtml(editing.condicaoPagamento):'') + '" placeholder="Ex.: Débito automático"></div>' +
        '<div class="field"><label for="m-modo-cobranca">Como cobrar a energia (GD1)</label><select id="m-modo-cobranca" aria-describedby="m-modo-cobranca-hint">'+
          '<option value="consumido"'+(!editing || editing.modoCobranca!=='enviado'?' selected':'')+'>Pelo consumido: cobra o compensado; o saldo é cobrado quando for usado</option>'+
          '<option value="enviado"'+(editing && editing.modoCobranca==='enviado'?' selected':'')+'>Pelo enviado: cobra tudo o que foi enviado no mês; o saldo usado depois não é cobrado de novo</option>'+
        '</select><span class="hint" id="m-modo-cobranca-hint">Vale para perfis GD1. "Pelo enviado" inclui na fatura do mês a energia que sobrou e foi para o saldo.</span></div>' +
        '<label class="checkbox-field" style="margin:4px 0 4px"><input type="checkbox" id="m-paga-fatura"' + (editing&&editing.locadorPagaFatura?' checked':'') + '> Eu pago a fatura da concessionária deste cliente</label>' +
        '<p class="hint" style="margin:0 0 12px">Quando marcado, o valor da fatura (campo "Valor da fatura" do mês) é somado ao total cobrado do cliente, sem margem — é só repasse, porque essa é a parte que eu uso pra pagar a conta. Desmarcado (padrão): o cliente paga a fatura direto pra concessionária, e eu só cobro a locação da usina.</p>';
  if(!editing){ abrirNovoAluguel(root, blocoDados, blocoCobranca); return; }
  root.innerHTML =
    '<div class="modal-overlay" data-action="close-modal-bg">' +
      '<div class="modal" data-stop-close style="max-width:560px">' +
        '<button class="modal-close" data-action="close-modal" aria-label="Fechar">✕</button>' +
        '<h2>Editar cliente</h2>' + blocoDados + blocoCobranca +
        '<div class="btn-row" style="justify-content:space-between;margin-top:8px">' +
          (editing ? '<span class="btn-row" style="margin:0"><button class="btn btn-danger" data-action="delete-client-confirm" data-id="' + editing.id + '" title="Apaga o cliente e as faturas dele do histórico">Excluir cliente</button><button class="btn" data-action="archive-client" data-id="' + editing.id + '" title="' + (editing.arquivado?'Volta para a lista de clientes':'Some da lista, mas o cadastro e o histórico ficam guardados') + '">' + (editing.arquivado?'Reativar cliente':'Arquivar cliente') + '</button></span>' : '<span></span>') +
        (editing ? '<p class="hint" style="margin:8px 0 0">Arquivar esconde o cliente da lista sem apagar nada (para ver, Filtros → Situação: Arquivados). Excluir apaga o cliente e as '+state.quotes.filter(function(q){return q.clientId===editing.id;}).length+' fatura(s) dele do histórico, sem volta.</p>' : '') +
          '<button class="btn btn-primary" data-action="save-client" data-id="' + (editing?editing.id:'') + '">Salvar</button>' +
        '</div>' +
      '</div>' +
    '</div>';

  configurarVigenciasModal();
  ligarPerfilModal();
}
function ligarPerfilModal(){
  document.getElementById('m-profile').addEventListener('change', function(e){
    var novoProfile = getProfile(e.target.value);
    document.getElementById('m-fixos').innerHTML = renderClientOverridesFixos(novoProfile, null);
    document.getElementById('m-pontos-field').style.display = (novoProfile && novoProfile.possuiItensMultiplos) ? '' : 'none';
  });
}
function rotuloGdPerfil(p){ return /\bGD\s*[12]\b/i.test(p.nome || '') ? '' : ' ('+(perfilConsumoGD1(p)?'GD1':'GD2')+')'; }

/* ============================================================
   INICIAR NOVO ALUGUEL (1.10.76) — fatura → dados → cobrança
   ============================================================ */
var novoAluguelPdf=null, novoAluguelLeitura=0;
function abrirNovoAluguel(root, blocoDados, blocoCobranca){
  novoAluguelPdf=null;novoAluguelLeitura++;
  root.innerHTML =
    '<div class="modal-overlay" data-action="close-modal-bg">' +
      '<div class="modal novo-aluguel" data-stop-close role="dialog" aria-modal="true" aria-labelledby="na-titulo">' +
        '<button class="modal-close" data-action="close-modal" aria-label="Fechar">✕</button>' +
        '<h2 id="na-titulo">Iniciar novo aluguel</h2>' +
        '<ol class="na-passos" aria-label="Etapas">' +
          '<li data-passo="1" aria-current="step"><span class="na-num">1</span>Fatura</li>' +
          '<li data-passo="2"><span class="na-num">2</span>Dados do cliente</li>' +
          '<li data-passo="3"><span class="na-num">3</span>Cobrança</li>' +
        '</ol>' +
        '<section class="na-passo" data-passo="1">' +
          '<p class="na-lead">Comece pela fatura mais recente da Equatorial deste cliente. O site lê o nome, a UC, o CPF/CNPJ, o endereço e o tipo da usina (GD1 ou GD2), e você confere tudo no próximo passo.</p>' +
          '<div class="field"><label for="na-pdf">Fatura em PDF</label><input type="file" id="na-pdf" accept="application/pdf,.pdf"></div>' +
          '<p class="hint" id="na-status" role="status">A fatura é lida neste navegador. Ela fica anexada para a primeira conferência do mês.</p>' +
          '<div class="btn-row na-acoes"><button type="button" class="btn btn-ghost" data-action="na-pular">Digitar sem fatura</button><button type="button" class="btn btn-primary" data-action="na-ler">Ler fatura</button></div>' +
        '</section>' +
        '<section class="na-passo" data-passo="2" hidden>' +
          '<div id="na-lido"></div>' + blocoDados +
          '<label class="checkbox-field na-confere"><input type="checkbox" id="na-conferi"> Conferi o nome, a UC e o perfil de faturamento com a fatura.</label>' +
          '<div class="btn-row na-acoes"><button type="button" class="btn" data-action="na-ir" data-passo="1">Voltar</button><button type="button" class="btn btn-primary" data-action="na-ir" data-passo="3">Continuar</button></div>' +
        '</section>' +
        '<section class="na-passo" data-passo="3" hidden>' +
          '<p class="na-lead">Como o cliente vai pagar. Tudo aqui pode ser ajustado depois em "Editar dados do cliente".</p>' + blocoCobranca +
          '<div class="btn-row na-acoes"><button type="button" class="btn" data-action="na-ir" data-passo="2">Voltar</button><button type="button" class="btn btn-primary" data-action="save-client" data-id="">Salvar e começar</button></div>' +
        '</section>' +
      '</div>' +
    '</div>';
  ligarPerfilModal();
  document.getElementById('m-uc').addEventListener('input', avisoUcRepetidaNovoAluguel);
  var pdf=document.getElementById('na-pdf');if(pdf)pdf.focus();
}
function passoNovoAluguel(){var s=document.querySelector('.novo-aluguel .na-passo:not([hidden])');return s?Number(s.dataset.passo):0;}
function irPassoNovoAluguel(n){
  if(n===3 && passoNovoAluguel()===2 && !validarDadosNovoAluguel())return;
  document.querySelectorAll('.novo-aluguel .na-passo').forEach(function(s){s.hidden=Number(s.dataset.passo)!==n;});
  document.querySelectorAll('.novo-aluguel .na-passos li').forEach(function(li){var p=Number(li.dataset.passo);if(p===n)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current');li.classList.toggle('na-feito',p<n);});
  var ov=document.querySelector('.modal-overlay');if(ov)ov.scrollTop=0;
  var alvo=document.querySelector('.novo-aluguel .na-passo[data-passo="'+n+'"] input:not([type=hidden]), .novo-aluguel .na-passo[data-passo="'+n+'"] select');if(alvo)alvo.focus({preventScroll:true});
}
function validarDadosNovoAluguel(){
  if(!limparTextoExibicao(txt('m-nome'))){faltaCampo('#m-nome','Informe o nome do cliente.');return false;}
  if(!chaveUcSaldo(txt('m-uc'))){faltaCampo('#m-uc','Informe a UC da conta de energia. Ela está na fatura, em "Número da UC".');return false;}
  if(txt('m-email') && !emailValidoEnvio(txt('m-email'))){faltaCampo('#m-email','Confira o e-mail do cliente (ex.: cliente@exemplo.com).');return false;}
  var conf=document.getElementById('na-conferi');if(conf && !conf.checked){faltaCampo('#na-conferi','Confira o nome, a UC e o perfil com a fatura e marque esta caixa.');return false;}
  return true;
}
function avisoUcRepetidaNovoAluguel(){
  var hint=document.getElementById('m-uc-hint'),uc=txt('m-uc');if(!hint)return;
  var igual=chaveUcSaldo(uc) && state.clients.find(function(c){return ucEquivalenteConta(c.uc,uc);});
  hint.innerHTML=igual?'<strong>Já existe um cliente com esta UC:</strong> '+escapeHtml(igual.nome)+(igual.arquivado?' (arquivado)':'')+'. Confira antes de criar outro.':'Obrigatória. É o "Número da UC" da fatura da Equatorial.';
}
function perfilSugeridoGd(tipo){
  var ps=state.profiles || [];
  if(tipo==='GD1')return ps.find(function(p){return perfilConsumoGD1(p);}) || null;
  if(tipo==='GD2')return ps.find(function(p){return !perfilConsumoGD1(p) && !p.possuiItensMultiplos && /GD\s*2/i.test(p.nome || '');}) || ps.find(function(p){return !perfilConsumoGD1(p) && !p.possuiItensMultiplos;}) || ps.find(function(p){return !perfilConsumoGD1(p);}) || null;
  return null;
}
async function lerFaturaNovoAluguel(){
  var input=document.getElementById('na-pdf'),file=input && input.files && input.files[0],status=document.getElementById('na-status'),btn=document.querySelector('[data-action="na-ler"]');
  if(!file){faltaCampo('#na-pdf','Escolha o PDF da fatura ou use "Digitar sem fatura".');return;}
  if(file.size>20*1024*1024){faltaCampo('#na-pdf','Este PDF passa de 20 MB. Use o PDF original baixado da Equatorial.');return;}
  var seq=++novoAluguelLeitura,task=null;function atual(){return seq===novoAluguelLeitura && document.getElementById('na-pdf');}
  if(btn){btn.disabled=true;btn.textContent='Lendo…';}status.textContent='Lendo a fatura…';
  try{
    var lib=await carregarPdfConta();if(!atual())return;
    var bytesNa=new Uint8Array(await file.arrayBuffer());if(!atual())return;
    if(String.fromCharCode.apply(null,bytesNa.slice(0,5))!=='%PDF-')throw new Error('O arquivo escolhido não é um PDF válido. Use o PDF baixado da Equatorial.');
    task=lib.getDocument({data:bytesNa,isEvalSupported:false,enableScripting:false,useSystemFonts:true,stopAtErrors:true});
    var pdf=await task.promise;if(pdf.numPages>6)throw new Error('Selecione a fatura (PDF com até 6 páginas).');
    var textos=[];for(var i=1;i<=pdf.numPages;i++){if(!atual())return;var page=await pdf.getPage(i);textos.push(linhasPdfConta((await page.getTextContent()).items));page.cleanup();}
    if(!atual())return;var texto=textos.join('\n');
    if(texto.replace(/\s/g,'').length<80){limparLeituraNovoAluguel();status.textContent='PDF sem texto legível: '+file.name+'.';var hostE=document.getElementById('na-lido');if(hostE)hostE.innerHTML='<div class="na-lido"><p><strong>Este PDF não tem texto legível</strong> (parece escaneado). Digite os dados abaixo conferindo na fatura; ela fica anexada para a conferência do mês, que tem leitura por OCR.</p></div>';novoAluguelPdf=file;irPassoNovoAluguel(2);return;}
    if(!/EQUATORIAL/i.test(texto)){status.textContent='Este PDF não parece uma fatura da Equatorial. Escolha a fatura certa ou use "Digitar sem fatura".';return;}
    preencherNovoAluguel(dadosCadastroFatura(texto));novoAluguelPdf=file;status.textContent='Fatura lida: '+file.name+'.';irPassoNovoAluguel(2);
  }catch(e){if(atual())status.textContent=e && e.name==='PasswordException'?'O PDF está protegido por senha. Use uma cópia desbloqueada.':((e && e.message) || 'Não foi possível ler a fatura. Tente de novo ou digite os dados.');}
  finally{if(task)try{await task.destroy();}catch(e){}if(btn && document.body.contains(btn)){btn.disabled=false;btn.textContent='Ler fatura';}}
}
/* "Digitar sem fatura" e PDF escaneado: some o PDF e o resumo de uma leitura anterior (os campos digitados ficam). */
function limparLeituraNovoAluguel(){
  novoAluguelPdf=null;var host=document.getElementById('na-lido'),gd=document.getElementById('m-gd-hint'),st=document.getElementById('na-status');
  if(host)host.innerHTML='';if(gd)gd.textContent='';if(st)st.textContent='A fatura é lida neste navegador. Ela fica anexada para a primeira conferência do mês.';
}
function preencherNovoAluguel(d){
  /* Cada leitura substitui a anterior (trocar de PDF não mistura dados de duas faturas) e pede nova conferência. */
  function setLido(id,v){var el=document.getElementById(id);if(el)el.value=v || '';}
  setLido('m-nome',d.titular);setLido('m-uc',d.uc);setLido('m-documento',d.documento);setLido('m-local',d.endereco);(function(x){var cid=document.getElementById('m-cidade'),uf=document.getElementById('m-uf');if(!x){if(cid)cid.value='';if(uf)uf.value='';return;}setLido('m-cidade',x.cidade);if(uf)uf.value=x.uf;})(cidadeUfDoEndereco(d.endereco)); /* revisão M2 (1.10.114): sem cidade no PDF novo, não fica a do anterior */
  var conf=document.getElementById('na-conferi');if(conf)conf.checked=false;
  var lidos=[['nome',d.titular],['UC',d.uc],['CPF/CNPJ',d.documento],['endereço',d.endereco]].filter(function(x){return x[1];}).map(function(x){return x[0];});
  var listaLidos=lidos.length>1?lidos.slice(0,-1).join(', ')+' e '+lidos[lidos.length-1]:lidos.join('');
  var faltam=[['nome',d.titular],['UC',d.uc]].filter(function(x){return !x[1];}).map(function(x){return x[0];});
  var host=document.getElementById('na-lido');
  if(host)host.innerHTML='<div class="na-lido"><p><strong>Lido da fatura.</strong> '+(lidos.length?'Preenchemos '+listaLidos+'.':'Nenhum dado de cadastro foi encontrado.')+(faltam.length?' Não achamos '+faltam.join(' e ')+': complete abaixo.':' Confira abaixo.')+'</p></div>';
  var gdHint=document.getElementById('m-gd-hint'),sel=document.getElementById('m-profile'),sug=perfilSugeridoGd(d.tipoGd);
  if(sug && sel && sel.value!==sug.id){sel.value=sug.id;sel.dispatchEvent(new Event('change'));}
  if(gdHint)gdHint.innerHTML=d.tipoGd==='GD1'||d.tipoGd==='GD2'?'<strong>A fatura indica usina '+d.tipoGd+'</strong> (linhas "'+(d.tipoGd==='GD1'?'GD I':'GD II')+'" da injeção SCEE). '+(sug?'Sugerimos o perfil "'+escapeHtml(sug.nome)+'"; confira.':'Nenhum perfil '+d.tipoGd+' cadastrado: escolha o perfil pelo contrato.'):d.tipoGd==='misto'?'A fatura tem usinas GD1 e GD2. Escolha o perfil pelo contrato deste aluguel.':'A fatura não diz se a usina é GD1 ou GD2 (não há linhas de injeção SCEE). Escolha o perfil pelo contrato da usina.';
  avisoUcRepetidaNovoAluguel();
}
/* 1.10.115: fatura recebida por e-mail (aba Faturas do mês): abre o cliente, anexa o PDF e já lê. Nada é salvo sem a pessoa conferir. */
function abrirFaturaRecebida(clientId,file){
  selectClient(clientId);
  setTimeout(function(){var input=document.getElementById('eq-arquivo');if(!input){toast('Abra o cliente e anexe a fatura pelo campo "Fatura em PDF".');return;}
    try{var dt=new DataTransfer();dt.items.add(file);input.files=dt.files;}catch(e){toast('Este navegador não deixou anexar a fatura sozinho. Baixe e anexe pelo campo "Fatura em PDF".');return;}
    modoLancamentoFormulario='fatura';var modo=document.getElementById('lancamento-modo');if(modo)modo.value='fatura';atualizarModoLancamento();
    var bloco=document.getElementById('importacao-equatorial');if(bloco)bloco.scrollIntoView({block:'center'});
    lerContaEquatorial(false);},0);
}
/* Depois de salvar: a fatura lida no cadastro já fica anexada na importação do primeiro lançamento. */
function anexarFaturaNovoAluguel(){
  var file=novoAluguelPdf;novoAluguelPdf=null;if(!file)return;
  setTimeout(function(){var input=document.getElementById('eq-arquivo');if(!input)return;
    try{var dt=new DataTransfer();dt.items.add(file);input.files=dt.files;}catch(e){return;}
    /* O lançamento começa no modo manual, que esconde a importação: com a fatura anexada, abre o modo fatura. */
    modoLancamentoFormulario='fatura';var modo=document.getElementById('lancamento-modo');if(modo)modo.value='fatura';atualizarModoLancamento();
    statusImportacaoConta('A fatura do cadastro já está anexada. Clique em "Ler PDF" para conferir os valores do mês.');
    var bloco=document.getElementById('importacao-equatorial');if(bloco)bloco.scrollIntoView({block:'center'});},0);
}
function closeModal(){ document.getElementById('modal-root').innerHTML = ''; }

/* 1.10.115: lista de usinas do Solar Monitoring para ligar ao cliente (só quem vê o Monitoring recebe a lista; os outros não veem o campo). */
var usinasMonit=null;
async function preencherUsinaMonit(editing){
  var wrap=document.getElementById('m-usina-monit-wrap'),sel=document.getElementById('m-usina-monit');if(!wrap || !sel || !supabaseClient)return;
  if(!usinasMonit){try{var r=await supabaseClient.from('monit_usinas').select('id,nome,fonte').order('nome');usinasMonit=r.error?[]:(r.data||[]);}catch(e){usinasMonit=[];}}
  sel=document.getElementById('m-usina-monit');wrap=document.getElementById('m-usina-monit-wrap');if(!sel || !wrap || !usinasMonit.length)return;
  var atual=editing && editing.usinaMonitId ? String(editing.usinaMonitId) : '';
  sel.innerHTML='<option value="">Nenhuma (digitar a geração)</option>'+usinasMonit.map(function(u){return '<option value="'+escapeHtml(String(u.id))+'"'+(String(u.id)===atual?' selected':'')+'>'+escapeHtml(limparTextoExibicao(u.nome||('Usina '+u.id)))+' · '+(u.fonte==='solaredge'?'SolarEdge':'APsystems')+'</option>';}).join('');
  wrap.hidden=false;
}
async function saveClientFromModal(existingId){
  /* 1.10.76: o novo aluguel só salva com nome, UC e conferência marcada (volta ao passo 2 se faltar). */
  if(!existingId && document.querySelector('.novo-aluguel') && !validarDadosNovoAluguel()){ irPassoNovoAluguel(2); validarDadosNovoAluguel(); return; }
  var nome = limparTextoExibicao(txt('m-nome'));
  if(!nome){ faltaCampo('#m-nome','Informe o nome do cliente.'); return; }
  if(txt('m-email') && !emailValidoEnvio(txt('m-email'))){ faltaCampo('#m-email','Confira o e-mail do cliente (ex.: cliente@exemplo.com).'); return; }
  var profileId = document.getElementById('m-profile').value;
  var programacao=lerVigenciasModal();if(programacao.erro){toast(programacao.erro);return;}
  var overridesFixos = {}, anteriores = (existingId && (state.clients.find(function(c){ return c.id === existingId; })||{}).overridesFixos) || {};
  TARIFAS_DO_MES.forEach(function(k){ if(anteriores[k]!==undefined) overridesFixos[k]=anteriores[k]; });
  document.querySelectorAll('.m-fixo').forEach(function(inp){ overridesFixos[inp.dataset.chave] = parseNumBR(inp.value); });
  var pontosTexto = txt('m-pontos');
  var pontosPadrao = pontosTexto ? pontosTexto.split('\n').map(function(linha){
    var partes = linha.split(' - ');
    if(partes.length >= 2){ return { nome: limparTextoExibicao(partes[0]), uc: limparTextoExibicao(partes.slice(1).join(' - ')) }; }
    return { nome: limparTextoExibicao(linha), uc: '' };
  }).filter(function(p){ return p.nome; }) : [];

  var existente = existingId ? state.clients.find(function(c){ return c.id === existingId; }) : null;
  var data = Object.assign({}, existente || {}, {
    id: existingId || uid(), nome: nome, uc: limparTextoExibicao(txt('m-uc')), profileId: profileId,
    documento:limparTextoExibicao(txt('m-documento')), email:txt('m-email').toLowerCase(), local:limparTextoExibicao(txt('m-local')), cidade:limparTextoExibicao(txt('m-cidade')), uf:(document.getElementById('m-uf')||{}).value||'', projeto:txt('m-projeto'),
    overridesFixos: overridesFixos, pontosPadrao: pontosPadrao,
    vigenciasTarifarias: programacao.rows,
    chavePix: txt('m-pix'), banco: txt('m-banco'), beneficiario: txt('m-beneficiario'), condicaoPagamento: txt('m-condicao'),
    locadorPagaFatura: !!(document.getElementById('m-paga-fatura') && document.getElementById('m-paga-fatura').checked),
    modoCobranca: document.getElementById('m-modo-cobranca') && document.getElementById('m-modo-cobranca').value==='enviado' ? 'enviado' : 'consumido',
    cidadePix: txt('m-cidade-pix'),
    gerarQrCodePix: !!(document.getElementById('m-gerar-qr-pix') && document.getElementById('m-gerar-qr-pix').checked),
    camposVisiveisPadrao: existente ? existente.camposVisiveisPadrao : undefined
  });
  var selUsina=document.getElementById('m-usina-monit'),wrapUsina=document.getElementById('m-usina-monit-wrap');
  if(selUsina && wrapUsina && !wrapUsina.hidden)data.usinaMonitId=selUsina.value?Number(selUsina.value):''; /* campo escondido: mantém o que já estava */
  var clients = state.clients.slice();
  if(existingId){
    var idx = state.clients.findIndex(function(c){ return c.id === existingId; });
    if(idx > -1) clients[idx] = data;
  } else { clients.push(data); }
  if(!await saveClients(clients)){toast('Não foi possível salvar o cliente. Confira a conexão e tente novamente.');return;}
  state.clients = clients;
  state.selectedClientId = data.id;
  if(existingId)avisoClienteEditado=data.id;
  else { state.activeTab='novo'; state.lastDraft=null; }
  closeModal(); renderAll();
  if(existingId) toast('Cliente salvo.');
  else { anexarFaturaNovoAluguel(); toast('Aluguel iniciado para '+data.nome+'. Agora confira a fatura do mês em "Novo orçamento".'); }
}
/* Arquivar: o cliente some da lista (cadastro e histórico continuam). Reativar devolve. */
async function arquivarCliente(id){
  var c=state.clients.find(function(x){return x.id===id;});if(!c)return;var arquivar=!c.arquivado;
  var lista=state.clients.map(function(x){if(x.id!==id)return x;var n=Object.assign({},x);if(arquivar){n.arquivado=true;n.arquivadoEm=new Date().toISOString();}else{delete n.arquivado;delete n.arquivadoEm;}return n;});
  if(!await salvarColecoesEstado([{campo:'clients',chave:'usinas:v2:clients',valor:lista}]))return;
  if(arquivar && state.selectedClientId===id && state.situacaoCliente!=='arquivados' && state.situacaoCliente!=='todos'){var prox=state.clients.find(function(x){return !x.arquivado;});state.selectedClientId=prox?prox.id:null;}
  closeModal(); renderAll();
  toast(arquivar?'Cliente arquivado: '+c.nome+'. Saiu da lista; para ver, use Filtros → Situação: Arquivados. Nada foi apagado.':'Cliente reativado: '+c.nome+'.');
}
async function deleteClient(id){
  var removidas = state.quotes.filter(function(q){ return q.clientId === id; });
  if(!await salvarColecoesEstado([
    {campo:'clients',chave:'usinas:v2:clients',valor:state.clients.filter(function(c){return c.id !== id;})},
    {campo:'quotes',chave:'usinas:v2:quotes',valor:state.quotes.filter(function(q){return q.clientId !== id;})}
  ]))return;
  apagarPdfsEquatorialSemUso(removidas);
  if(state.selectedClientId === id){ state.selectedClientId = state.clients.length ? state.clients[0].id : null; }
  closeModal(); renderAll();
  toast('Cliente excluído.');
}

/* ============================================================
   AUTENTICAÇÃO (Supabase Auth)
   ============================================================ */
var authMode = 'signin'; /* 'signin' | 'signup' */
var authMsg = null; /* {tipo:'error'|'info', texto} */
var authStep = 'form'; /* 'form' | 'verify' — 'verify' = tela de código enviado por e-mail */
var pendingSignup = null; /* {email, username} — guardado entre o cadastro e a confirmação do código */

/* Nome de usuário: letras/números/ponto/underscore, começando com letra, 3–30 caracteres. */
function usernameValido(u){ return /^[A-Za-z][A-Za-z0-9_.]{2,29}$/.test(u || ''); }

function renderAuthConfigWarning(motivo){
  var texto = motivo === 'sdk'
    ? '<p>A biblioteca do Supabase não carregou (conexão instável, bloqueador de scripts, ou o CDN está fora do ar). Verifique sua internet e recarregue a página.</p>'
    : '<p>Este arquivo precisa da URL e da anon key do seu projeto Supabase para funcionar. Abra o arquivo, procure por <code>SUPABASE_URL</code> e <code>SUPABASE_ANON_KEY</code> perto do início do &lt;script&gt;, e cole os valores do seu projeto (Painel do Supabase → Settings → API). Depois, rode o script <code>setup-supabase.sql</code> uma vez no SQL Editor do Supabase.</p>';
  document.getElementById('auth-root').innerHTML =
    '<div class="auth-config-warning">' +
      '<h2 style="font-family:var(--serif);margin-top:0">' + (motivo==='sdk' ? 'Não foi possível carregar o Supabase' : 'Supabase ainda não configurado') + '</h2>' +
      texto +
    '</div>';
  document.getElementById('app-root').style.display = 'none';
  document.getElementById('app-footer').style.display = 'none';
}

function renderAuthScreen(){
  if(authMode === 'signup' && authStep === 'verify'){ renderAuthVerifyScreen(); return; }
  var msgHtml = authMsg ? '<div class="auth-msg ' + authMsg.tipo + '">' + escapeHtml(authMsg.texto) + '</div>' : '';
  var usernameFieldHtml = authMode === 'signup'
    ? '<div class="field"><label>Nome de usuário</label>' +
      '<input type="text" id="auth-username" autocomplete="off" placeholder="usuario123" maxlength="30">' +
      '<span class="hint">Letras, números, ponto ou _ — começando com letra (3 a 30 caracteres). Precisa ser único.</span></div>'
    : '';
  var loginLabel = authMode === 'signin' ? 'E-mail ou nome de usuário' : 'E-mail';
  var loginPlaceholder = authMode === 'signin' ? 'voce@exemplo.com ou seu usuário' : 'voce@exemplo.com';
  document.getElementById('auth-root').innerHTML =
    '<div class="auth-screen"><div class="auth-card">' +
      '<div class="brand" style="flex-direction:column;text-align:center;margin-bottom:18px">' + sunIconSvg('clamp(90px,22vw,130px)') + '<span style="color:var(--ink-soft);font-size:12.5px;margin-top:6px">faturamento do aluguel de usinas</span></div>' +
      '<p class="hint">A mesma conta vale para todos os sistemas do IG Base.</p>' +
      /* 1.10.61 (pedido do usuário): só cria conta quem teve o e-mail liberado pelo administrador da IG Solar. */
      '<div class="auth-tabs">' +
        '<button class="auth-tab-btn' + (authMode==='signin'?' active':'') + '" data-action="auth-set-mode" data-mode="signin">Entrar</button>' +
        '<button class="auth-tab-btn' + (authMode==='signup'?' active':'') + '" data-action="auth-set-mode" data-mode="signup">Criar conta</button>' +
      '</div>' +
      (authMode==='signup'?'<p class="hint">Só para e-mails liberados pela IG Solar. Use o mesmo e-mail que o administrador cadastrou.</p>':'') +
      msgHtml +
      usernameFieldHtml +
      '<div class="field"><label>' + loginLabel + '</label><input type="text" id="auth-email" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="' + loginPlaceholder + '"></div>' +
      '<div class="field"><label>Senha</label><input type="password" id="auth-password" autocomplete="' + (authMode==='signin'?'current-password':'new-password') + '" placeholder="Sua senha"></div>' +
      '<div class="btn-row"><button class="btn btn-primary btn-block" style="width:100%;justify-content:center" data-action="' + (authMode==='signin'?'sign-in':'sign-up') + '">' + (authMode==='signin'?'Entrar':'Criar conta') + '</button></div>' +
      (authMode==='signin'?'<p class="hint" style="text-align:center;margin-top:10px"><a href="/?voltar=/solar-organization/#esqueci-senha">Esqueci minha senha</a></p>':'') +
    '</div></div>';
  document.getElementById('app-root').style.display = 'none';
  document.getElementById('app-footer').style.display = 'none';
}

function renderAuthVerifyScreen(){
  var msgHtml = authMsg ? '<div class="auth-msg ' + authMsg.tipo + '">' + escapeHtml(authMsg.texto) + '</div>' : '';
  var email = pendingSignup ? pendingSignup.email : '';
  document.getElementById('auth-root').innerHTML =
    '<div class="auth-screen"><div class="auth-card">' +
      '<div class="brand" style="flex-direction:column;text-align:center;margin-bottom:18px">' + sunIconSvg('clamp(90px,22vw,130px)') + '</div>' +
      '<h1>Confirme seu e-mail</h1>' +
      '<div class="sub">Enviamos um código de 6 dígitos para<br><b>' + escapeHtml(email) + '</b></div>' +
      msgHtml +
      '<div class="field"><label>Código de verificação</label>' +
      '<input type="text" id="auth-code" class="auth-code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Código"></div>' +
      '<div class="btn-row"><button class="btn btn-primary btn-block" style="width:100%;justify-content:center" data-action="confirm-code">Confirmar código</button></div>' +
      '<div class="auth-resend">Não recebeu? <button type="button" class="btn btn-ghost btn-sm" data-action="resend-code">Reenviar código</button></div>' +
      '<div class="btn-row" style="justify-content:center;margin-top:6px"><button type="button" class="btn btn-ghost btn-sm" data-action="cancel-verify">Voltar</button></div>' +
    '</div></div>';
  document.getElementById('app-root').style.display = 'none';
  document.getElementById('app-footer').style.display = 'none';
}

function setAuthMode(mode){ authMode = mode === 'signup' ? 'signup' : 'signin'; authStep = 'form'; authMsg = null; pendingSignup = null; renderAuthScreen(); }

var signInBusy=false;
async function onSignIn(){
  if(signInBusy)return;
  var entrada=txt('auth-email'),senha=document.getElementById('auth-password').value;
  if(!entrada||!senha){authMsg={tipo:'error',texto:'Preencha e-mail ou nome de usuário e senha.'};renderAuthScreen();return;}
  signInBusy=true;var button=document.querySelector('[data-action="sign-in"]');if(button){button.disabled=true;button.textContent='Entrando…';}
  try{await IGLogin.signIn(supabaseClient,entrada,senha);}
  catch(e){authMsg={tipo:'error',texto:e.message};renderAuthScreen();var campoSenha=document.getElementById('auth-password');if(campoSenha){campoSenha.focus();}}
  finally{signInBusy=false;if(button?.isConnected){button.disabled=false;button.textContent='Entrar';}}
}

async function onSignUp(){
  var email = txt('auth-email'), senha = document.getElementById('auth-password').value;
  var username = txt('auth-username');
  if(!email || !senha || !username){ authMsg = {tipo:'error', texto:'Preencha nome de usuário, e-mail e senha.'}; renderAuthScreen(); return; }
  if(senha.length < 6){ authMsg = {tipo:'error', texto:'A senha precisa ter pelo menos 6 caracteres.'}; renderAuthScreen(); return; }
  if(!usernameValido(username)){
    authMsg = {tipo:'error', texto:'Nome de usuário inválido — use letras, números, ponto ou _, começando com letra (3 a 30 caracteres).'};
    renderAuthScreen(); return;
  }

  /* 1) Verificação de nome de usuário único (checagem no banco via função RPC,
        pois o cadastro ainda não tem uma sessão autenticada nesse momento). */
  var disponivel;
  try{ disponivel = await supabaseClient.rpc('username_disponivel', { p_username: username }); }
  catch(e){ disponivel = { error: e }; }
  if(disponivel.error){
    authMsg = {tipo:'error', texto:'Não foi possível verificar o nome de usuário agora. Confirme se o script SQL de configuração foi executado no Supabase e tente novamente.'};
    renderAuthScreen(); return;
  }
  if(disponivel.data === false){
    authMsg = {tipo:'error', texto:'Esse nome de usuário já está em uso. Escolha outro.'};
    renderAuthScreen(); return;
  }

  /* 2) Cria a conta no Supabase Auth (o username fica também salvo nos metadados do
        usuário, como referência extra, além da tabela perfis_usuario). */
  var resp = await supabaseClient.auth.signUp({ email: email, password: senha, options: { data: { username: username } } });
  if(resp.error){ authMsg = {tipo:'error', texto: /IGBASE_EMAIL_NAO_LIBERADO|Database error saving new user/i.test(resp.error.message||'') ? 'Este e-mail não foi liberado pela IG Solar. Peça a liberação ao administrador e use exatamente o e-mail cadastrado.' : resp.error.message}; renderAuthScreen(); return; }

  var user = resp.data && resp.data.user;

  /* 3) Verificação de e-mail único: quando o e-mail já pertence a uma conta CONFIRMADA,
        o Supabase (por segurança, para não revelar quais e-mails existem) responde sem
        erro e sem enviar e-mail, mas com "identities" vazio — é assim que detectamos
        o reuso e bloqueamos o cadastro. */
  var emailJaCadastrado = user && Array.isArray(user.identities) && user.identities.length === 0;
  if(emailJaCadastrado){
    authMsg = {tipo:'error', texto:'Este e-mail já está cadastrado. Faça login ou use "Esqueci minha senha".'};
    authMode = 'signin';
    renderAuthScreen();
    return;
  }

  if(user && !resp.data.session){
    /* Conta criada (ou reenvio de uma conta ainda não confirmada) — falta digitar o código. */
    pendingSignup = { email: email, username: username };
    authStep = 'verify';
    authMsg = null;
    renderAuthScreen();
    return;
  }

  /* Caso a confirmação por e-mail esteja desativada no projeto, a sessão já vem pronta
     e onAuthStateChange mostra o app sozinho — só falta gravar o username. */
  if(user){ await salvarUsername(user.id, username, email); }
}

/* 4) Confirmação via código: o usuário digita o código de 6 dígitos recebido por e-mail
      (o template "Confirm signup" do Supabase precisa estar configurado para mostrar
      {{ .Token }} — veja a explicação enviada junto com este arquivo). Só depois de
      confirmado o código a conta é ativada e uma sessão é aberta. */
async function onConfirmarCodigo(){
  if(!pendingSignup) return;
  var codigo = txt('auth-code');
  if(!codigo){ authMsg = {tipo:'error', texto:'Digite o código recebido por e-mail.'}; renderAuthScreen(); return; }
  var resp = await supabaseClient.auth.verifyOtp({ email: pendingSignup.email, token: codigo, type: 'signup' });
  if(resp.error){
    authMsg = {tipo:'error', texto:'Código inválido ou expirado. Confira o número ou peça um novo código.'};
    renderAuthScreen(); return;
  }
  var user = resp.data && resp.data.user;
  var dadosPendentes = pendingSignup;
  pendingSignup = null; authStep = 'form'; authMsg = null;
  if(user){ await salvarUsername(user.id, dadosPendentes.username, dadosPendentes.email); }
  /* onAuthStateChange detecta a nova sessão e chama aoLogar() automaticamente. */
}
async function onReenviarCodigo(){
  if(!pendingSignup) return;
  var resp = await supabaseClient.auth.resend({ type: 'signup', email: pendingSignup.email });
  if(resp.error){ authMsg = {tipo:'error', texto: resp.error.message}; }
  else { authMsg = {tipo:'info', texto:'Novo código enviado para ' + pendingSignup.email + '.'}; }
  renderAuthScreen();
}
function onCancelarVerificacao(){
  pendingSignup = null; authStep = 'form'; authMsg = null; authMode = 'signin';
  renderAuthScreen();
}
/* Grava o nome de usuário (único) vinculado ao usuário autenticado. Se, por uma corrida
   rara, alguém tiver acabado de registrar o mesmo nome, a restrição UNIQUE do banco
   rejeita a gravação — a conta continua válida, só o username fica pendente. */
async function salvarUsername(userId, username, email){
  try{
    var resp = await supabaseClient.from('perfis_usuario').upsert(
      { user_id: userId, username: username, email: email },
      { onConflict: 'user_id' }
    );
    if(resp.error){
      console.error(resp.error);
      toast('Conta criada, mas não foi possível reservar esse nome de usuário (pode ter sido usado por outra pessoa agora há pouco).');
    }
  }catch(e){ console.error(e); }
}
async function onSignOut(){
  await supabaseClient.auth.signOut();
  /* onAuthStateChange cuida de limpar o estado e voltar pra tela de login */
}

/* ============================================================
   VERSÃO E AVISO DE NOVIDADES (padrão IG Base — mesmo código nos dois sites)
   A cada atualização grande: subir IG_BASE_VERSION e reescrever IG_BASE_CHANGELOG.
   O aviso aparece uma vez por versão por navegador (localStorage compartilhado
   entre o site principal e os subsites, pois ficam no mesmo domínio).
   ============================================================ */
var IG_BASE_VERSION = window.IGBaseRelease?.version || '1.10.124';
var IG_BASE_RELEASE_ID = window.IGBaseRelease?.releaseId || '1.10.124-2026-10-30';
var IG_BASE_CHANGELOG = [
  "1.10.124: No Solar Replacement, os alertas abertos da SolarEdge aparecem em qualquer chamado de usina SolarEdge, inclusive nos internos, e o serial digitado no cadastro de backup não se perde mais quando a tela se atualiza ou você troca de aba.",
  "1.10.123: O Solar Monitoring e o Solar Replacement mostram tudo o que os fabricantes informam: avisos da APsystems também nas usinas normais e sem internet, peça, número de série, erros e última ocorrência dos alertas da SolarEdge, e o defeito de cada equipamento dentro do chamado. As duas telas se atualizam sozinhas a cada 5 minutos, sem apagar o que você está digitando.",
  "1.10.122: O Solar Replacement passa a usar as mesmas usinas e os mesmos chamados do Solar Monitoring, para a equipe toda: status e e-mails do fabricante dentro do chamado, várias visitas por chamado e por usina, serial sugerido pela APsystems, e a troca final encerra o chamado nos dois. Quem pode ver o Solar Monitoring já pode usar.",
  "1.10.121: O Solar Monitoring mostra o motivo das falhas da APsystems, tirado do e-mail diário dela: na lista, o motivo e quantos microinversores; na ficha, o número de cada um, os canais e o que a APsystems indica fazer.",
  "1.10.120: As janelas seguem a mesma regra em todo o IG Base: com algo digitado, Esc avisa antes de fechar. No Solar Monitoring, a ficha não fecha mais ao clicar na margem, guarda o que você digitou nas outras partes, mostra Salvo ✓, deixa corrigir o número do chamado, e a lista pode ser ordenada por gravidade, sem internet, com falha ou maior perda.",
  "1.10.119: Solar Monitoring: botões da aba Situação mais claros. Agora cada linha responde a uma pergunta (como a usina está e se tem chamado aberto), as contas fecham e uma frase explica a lista. Usina normal no portal do fabricante com 0 kWh nas últimas leituras fica em Normais, com essa observação.",
  "1.10.118: Solar Monitoring: controle dos chamados de garantia para toda a equipe. A aba Situação separa as usinas sem chamado e com chamado aberto; na ficha dá para registrar, atualizar e encerrar chamados da Ecori, SolarEdge, APsystems ou internos. Os e-mails dos fabricantes atualizam os chamados sozinhos.",
  "1.10.117: Solar Monitoring: na lista de usinas, clique em \"Usina\" para ordenar pelo nome (A a Z, clique de novo para Z a A) ou em \"Desde\" para ver primeiro a falha mais recente (de novo, a mais antiga; o 3º clique volta à ordem padrão); no celular, pela caixa \"Ordenar por\".",
  "1.10.116: Solar Organization: o Fechamento do mês subiu para logo abaixo de Sistemas, menor e em destaque verde; na aba Faturas do mês, o botão \"Marcar como enviada por fora\" registra a fatura entregue pelo WhatsApp ou em mãos (conta como enviada no fechamento, sem mandar e-mail) e pode ser desfeito.",
  "1.10.115: Solar Organization, aba Faturas do mês: as faturas da Equatorial que chegam por e-mail aparecem em Recebidas por e-mail, ligadas ao cliente pela UC. O botão Abrir e lançar anexa o PDF no cliente e já lê a fatura; você confere e salva. UC sem cliente cadastrado fica como ignorada. No GD2, com a usina do Solar Monitoring ligada no cadastro do cliente, a geração do período da fatura é preenchida sozinha; se faltar dia, o sistema oferece buscar na usina (pede confirmação antes de usar a API) e, se falhar, pede para digitar.",
  "1.10.114: Solar Organization ganhou a aba Faturas do mês: cada fatura é conferida por uma pessoa (com nome e hora) e um botão envia todas as conferidas; também mostra todas as faturas, enviadas e a enviar, por cliente. A lista de clientes mostra só cidade e estado, o fechamento abre no mês anterior e fatura enviada só para a empresa conta como enviada.",
  "1.10.113: Solar Monitoring mostra só o que dá para usar agora: as abas Créditos e Histórico saíram (voltam com o plano de monitoramento pago); a ajuda fala das usinas prioritárias e do resumo às 11h30.",
  "1.10.112: Solar Monitoring: a comparação da geração mostra o período (a APsystems é lida uma vez por mês) e usina sem geração aparece como \"não gerou nada\".",
  "1.10.111: Solar Monitoring: usinas prioritárias (marcadas na ficha, com e-mail a cada mudança), anotação da equipe, quadro com o que os dados mostram (entradas em alarme, geração comparada e dias sem internet) e alertas da SolarEdge pela lista oficial, em português.",
  "1.10.110: Solar Organization: quando outra aba já salvou, a mensagem explica isso (em vez de pedir para conferir a conexão); ajustes de segurança na conferência das gravações.",
  "1.10.109: Solar Organization protegido contra duas abas ou dois aparelhos salvando ao mesmo tempo: se outra aba já salvou, esta não grava por cima e mostra um aviso para recarregar.",
  "1.10.108: Solar Distribution: o botão Depois fica desligado na última usina do cliente e a lateral já abre com o título Clientes.",
  "1.10.107: Solar Distribution: o botão Todos os clientes só aparece quando há outro cliente ativo; a ordem das usinas no rateio e os botões Antes/Depois contam só as usinas do cliente aberto.",
  "1.10.106: Solar Distribution organizado só por cliente: a lateral lista os clientes ativos (arquivados não entram na contagem) e as usinas e unidades ficam dentro de cada cliente, com botões para trocar entre elas e cadastrar novas.",
  "1.10.105: Esqueci minha senha (no Hub, com código ou link por e-mail); Solar Replacement com dossiê em PDF para o fabricante, etiquetas A4 com QR e importação da planilha de garantias; Solar Distribution usa a geração real das usinas quando houver; Solar Organization mostra os clientes sem e-mail para preencher de uma vez; código do Organization separado em arquivos.",
  "1.10.104: entrar pelo nome de usuário ficou mais seguro: o e-mail da conta só é usado quando a senha está certa, e 8 senhas erradas seguidas travam esse usuário por 15 minutos (pelo e-mail continua igual).",
  "1.10.103: o histórico do Solar Organization guarda a logo da empresa uma vez só (antes ia uma cópia em cada fatura), sem mudar nada nas faturas e PDFs; banco mais rápido e mais seguro; Solar Distribution avisa quando o cliente ainda usa a regra antiga do consumo; logo do site mais leve.",
  "1.10.102: pasta comum das faturas da Equatorial: o PDF original fica guardado por 3 anos, uma vez por UC e mês, e abre pelo histórico do Solar Distribution (Faturas originais) e do Solar Organization (Fatura original); aproveita a fatura que o Monitoring já guardou e avisa quando o espaço passar de 80%.",
  "1.10.101: Solar Distribution pede a base do consumo do rateio por cliente (consumo do mês da fatura ou média de 3, 6 ou 13 meses) e guarda todos os rateios no histórico, sem substituir; Distribution, Budget, Replacement e Monitoring ganham o histórico no padrão do Solar Organization (busca por cliente, filtros e ações).",
  "1.10.100: Solar Distribution compara a geração de 1 ou 2 meses com a injeção e o consumo da rede desses mesmos meses da fatura da geradora (antes usava a média de 3 ou 13 meses); geração nova empurra os meses antigos; o PDF do cliente mostra o consumo real da geradora e quanto ela consome a mais do que gera.",
  "1.10.99: Solar Distribution soma ao que falta o consumo da própria geradora quando ela consome mais do que gera (autoconsumo + rede acima do mínimo), na situação, no aviso e na sugestão de kWp.",
"1.10.98: Solar Distribution pede o cliente antes das faturas (escolher um que já existe ou criar com nome) e mostra a energia injetada e o autoconsumo da geradora com o nome certo; Solar Budget só salva a cotação com o cliente e Solar Replacement só abre chamado de usina com cliente.",
"1.10.97: Solar Distribution e Solar Replacement com a barra de salvamento discreta (Salvo na conta às HH:MM); o botão Salvar agora só aparece quando há alteração esperando ou erro. Correções da revisão: Solar Monitoring só tira a fatura da lista depois que o descarte foi gravado e o menu Sistemas não esconde o Monitoring de outra conta.",
"1.10.96: botão Copiar resumo p/ WhatsApp na fatura calculada do Solar Organization e Copiar pedido em cada carrinho do Solar Budget.",
"1.10.95: Solar Organization mostra o fechamento do mês na lista de clientes: quem falta faturar, quem já foi calculado e quem já recebeu por e-mail, com filtro Só pendentes e o atalho Próximo pendente.",
"1.10.94: Solar Monitoring com o símbolo de lupa no início.",
"1.10.93: menu Minha conta com um só item Configurações; Como usar com o Solar Monitoring e o Solar Replacement; cartões do início equilibrados e o Solar Monitoring só para quem pode ver; Empresas mostra a empresa padrão de cada sistema; e-mail do Suporte já vai com a versão e a página de origem.",
"1.10.92: correções da revisão do Antigravity: Distribution reconfere o mês de todas as faturas lidas; Solar Monitoring não descarta fatura do e-mail sem confirmar, mostra o aviso de permissão quando não consegue conferir, mantém as abas sem usinas e não perde a data \"Desde\"; aviso Atualizar some ao sair da conta.",
"1.10.91: Solar Distribution não aplica faturas de meses diferentes, com leitura incompleta ou mais antigas que as já aplicadas sem você confirmar; aviso Atualizar no rodapé quando um resultado fica velho (fatura do Organization, rateio do histórico, cotação do Budget).",
"1.10.90: Solar Monitoring, aba Créditos: faturas da Equatorial recebidas por e-mail; as duvidosas esperam a conferência do administrador.",
  "1.10.89: Solar Monitoring, aba Créditos: as faturas da Equatorial já guardadas no Solar Organization entram com um clique.",
  "1.10.88: Solar Monitoring, aba Créditos: o administrador envia os PDFs da Equatorial e a equipe vê saldo, vencimento e rateio de cada unidade.",
  "1.10.87: Solar Monitoring no celular: primeiro os números e o que mudou, depois uma lista curta. Cada usina do e-mail diário abre direto na ficha dela.",
  "1.10.86: Solar Monitoring: resumo diário por e-mail às 8h30. O administrador escolhe quem recebe na aba Avisos.",
  "1.10.85: Novo sistema Solar Monitoring (em teste): situação, internet, falhas e geração das usinas dos clientes. O administrador marca, em Configurações, quem pode ver. Agora a conta também é criada no próprio IG Base, em Entrar.",
  "1.10.84: Organization: na fatura de cliente cobrado pelo enviado, a frase sobre a cobrança do saldo só aparece quando há sobra ou uso de saldo no mês.",
  "1.10.83: Organization: não há mais bandeira mínima. Quando a fatura não traz bandeira, a conferência propõe R$ 0,00/kWh (antes R$ 0,015/kWh); se a fatura tiver bandeira, o valor lido continua valendo.",
  "1.10.82: Organization: cada cliente GD1 tem a forma de cobrança da energia: pelo consumido (como antes: cobra o compensado e o saldo quando for usado) ou pelo enviado (cobra tudo o que foi enviado no mês, inclusive a sobra; o saldo usado depois não é cobrado de novo). Escolha em Editar cliente ou no quadro Antes de calcular, e pode ser trocada quando quiser.",
  "1.10.81: Organization: conta com energia de 2 ou mais usinas: na conferência da fatura você escolhe, usina por usina, o que entra na cobrança (obrigatório antes de aplicar), com o total enviado, o compensado e o cobrado; o painel das usinas mostra o total de todas; a janela de editar cliente não fecha mais sozinha.",
  "1.10.80: Organization: quando a injeção do mês vem de usinas diferentes, o resumo do cliente mostra a parte de cada usina.",
  "1.10.79: Organization: fatura com crédito de mais de uma usina (GD1). A injeção de uma usina que não aparece na GERAÇÃO CICLO agora soma à injeção do mês e não é mais lida como saldo utilizado.",
  "1.10.78: Organization: ao abrir um cliente com lançamento não salvo no modo fatura, sem a fatura aplicada, o site não calcula mais sozinho (o aviso “Leia a fatura…” aparecia sem você clicar em Calcular); agora só pede para ler a fatura.",
  "1.10.77: Organization: lançamento mais simples — abas “Com a fatura (PDF)” e “Digitar os dados”; quadro “Antes de calcular” sempre aberto acima do botão, com o saldo em números, a pergunta Sim/Não sobre cobrar o saldo usado, o preço aplicado e os avisos da leitura; opções raras do saldo agrupadas e ajuste em R$ junto das observações. Cálculo sem mudança.",
  "1.10.76: Organization: novo cliente agora entra por “Iniciar novo aluguel”, em 3 passos (fatura → dados → cobrança): o site lê da fatura o nome, a UC, o CPF/CNPJ, o endereço e se a usina é GD1 ou GD2 (sugere o perfil, você confere), e a UC passa a ser obrigatória. A fatura lida já fica anexada para a primeira conferência. Leitura da fatura: iluminação pública lida pela posição (antes falhava ou pegava número do gráfico), conta toda compensada e conta sem compensação reconhecidas, avisos de crédito por duplicidade de pagamento, de energia de outra UC e de perfil GD diferente do da fatura. Nos números digitados, o ponto também vale como decimal (52.53 = 52,53).",
  "1.10.75: visual: as novidades mostram só as 3 mais recentes (as anteriores ficam recolhidas) e só aparecem para quem entrou; o rodapé do IG Base não mostra mais um aviso fixo de sistemas operacionais; cartões do IG Base alinhados pelo topo; tela de entrada do Organization com o subtítulo certo (faturamento); campos e foco do teclado mais claros no login, no Budget e no Suporte.",
  "1.10.74: Organization: campos de preço do kWh e bandeira alinhados com os demais em Dados do mês; histórico em ordem pelo mês da fatura (mais recente primeiro), não pela ordem em que foi salva; PDF de uso interno passa a se chamar AAAA MM CLIENTE RESUMO. Distribution: rateios salvos em ordem de data.",
  "1.10.73: Organization: Corrigir/Atualizar uma fatura antiga mantém o preço do kWh e a bandeira dela (não pega os da última fatura); preço ou bandeira vazios bloqueiam o cálculo já no 1º clique; ao substituir fatura do mesmo mês, o PDF antigo da Equatorial sem uso é apagado; envio só para a empresa não exige assunto do cliente (também no Distribution).",
  "1.10.72: Organization: preço do kWh e bandeira (R$/kWh) do mês agora ficam em Dados da conta — conferir ou ajustar (vêm da última fatura ou da fatura importada) e saíram de Editar dados do cliente; o e-mail da empresa leva os 3 arquivos (fatura do cliente, fatura completa e fatura da Equatorial); cliente sem e-mail: a fatura vai só para a empresa (vale também no Distribution).",
  "1.10.71: uma fatura por cliente e mês no histórico do Organization (salvar de novo o mesmo mês pergunta e a última substitui a anterior; meses repetidos antigos ficam marcados) e um rateio por cliente e mês no Distribution",
  "1.10.70: envio por e-mail mais seguro (histórico de envios mantido ao corrigir a fatura, PDF da Equatorial guardado também ao salvar à mão e apagado ao excluir o cliente, limites de tamanho conferidos antes de enviar)",
  "Envio por e-mail no Distribution (relatório ao cliente; relatório e formulários à empresa) e no Budget (PDFs da cotação à empresa)",
  "Fatura do Organization: botão Enviar e-mails manda a fatura e o PDF da Equatorial ao cliente, e a fatura e a fatura completa à empresa",
  "Fatura por e-mail: a cópia oculta vai para o e-mail atual da empresa em Empresas, também nas faturas antigas",
  "Fatura do Organization: cópia oculta do e-mail para a empresa, botão Atualizar fatura e preço/bandeira propostos quando não vêm na fatura (GD1)",
];
function igbMostrarChangelog(){
  var KEY = 'igbase_changelog_visto';
  try{ if(window.localStorage.getItem(KEY) === IG_BASE_RELEASE_ID) return; }
  catch(e){ return; } /* sem acesso ao armazenamento: melhor não insistir a cada carregamento */
  if(document.getElementById('igb-cl-overlay')) return;
  var check = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
  var spark = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/></svg>';
  function li(t){ return '<li>' + check + '<span>' + escapeHtml(t) + '</span></li>'; }
  /* Só as 3 mais recentes à vista; as anteriores ficam recolhidas (antes era um paredão de texto). */
  var itens = IG_BASE_CHANGELOG.slice(0,3).map(li).join('');
  var antigas = IG_BASE_CHANGELOG.slice(3);
  var antigasHtml = antigas.length ? '<details class="igb-cl-old"><summary>Atualizações anteriores (' + antigas.length + ')</summary><ul class="igb-cl-list">' + antigas.map(li).join('') + '</ul></details>' : '';
  var wrap = document.createElement('div');
  wrap.id = 'igb-cl-overlay';
  wrap.className = 'igb-cl-overlay';
  wrap.innerHTML =
    '<div class="igb-cl-card" role="dialog" aria-modal="true" aria-labelledby="igb-cl-title">' +
      '<div class="igb-cl-top"><span class="igb-cl-badge">' + spark + '</span><span class="igb-cl-ver">Versão ' + escapeHtml(IG_BASE_VERSION) + '</span></div>' +
      '<h2 class="igb-cl-title" id="igb-cl-title">Novidades do IG Base</h2>' +
      '<p class="igb-cl-sub">Veja o que mudou nesta atualização:</p>' +
      '<ul class="igb-cl-list">' + itens + '</ul>' + antigasHtml +
      '<button type="button" class="igb-cl-btn" id="igb-cl-ok">Entendi</button>' +
    '</div>';
  function fechar(){
    try{ window.localStorage.setItem(KEY, IG_BASE_RELEASE_ID); }catch(e){}
    document.removeEventListener('keydown', onKey);
    if(wrap.parentNode) wrap.parentNode.removeChild(wrap);
  }
  function onKey(e){ if(e.key === 'Escape') fechar(); }
  wrap.addEventListener('click', function(e){ if(IGJanela.clicouFora(wrap,e)) fechar(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(wrap);
  var ok = document.getElementById('igb-cl-ok');
  ok.addEventListener('click', fechar);
  ok.focus({preventScroll:true});
}
function mostrarVersaoNoRodape(){
  var el = document.querySelector('#app-footer .version');
  if(el) el.textContent = 'IG Base v' + IG_BASE_VERSION;
}

var cargaUsuario = null, usuarioProntoId = null, geracaoInicio = 0;
function esperarComLimite(tarefa, ms){
  return new Promise(function(resolve,reject){
    var timer = setTimeout(function(){reject(new Error('Tempo de carregamento excedido.'));},ms);
    Promise.resolve(tarefa).then(function(v){clearTimeout(timer);resolve(v);},function(e){clearTimeout(timer);reject(e);});
  });
}
function renderInicio(mensagem, erro){
  document.getElementById('app-root').style.display = 'none';
  document.getElementById('app-footer').style.display = 'none';
  document.getElementById('auth-root').innerHTML = '<div class="auth-screen startup-screen"><div class="startup-card" aria-busy="' + (!erro) + '">' +
    '<div class="startup-brand">' + sunIconSvg('90px') + '</div>' +
    (erro?'':'<div class="startup-spinner" aria-hidden="true"></div>') +
    '<h1 class="startup-title">' + (erro?'Não foi possível carregar o sistema':'Carregando o sistema') + '</h1>' +
    '<p class="startup-message" role="' + (erro?'alert':'status') + '" aria-live="polite">' + escapeHtml(mensagem) + '</p>' +
    (erro?'<div class="btn-row"><button class="btn btn-primary" data-action="retry-startup">Tentar novamente</button>' +
      (currentUser?'<button class="btn" data-action="sign-out">Sair da conta</button>':'') + '</div>':'') + '</div></div>';
}
async function carregarSdkSupabase(){
  if(window.supabase && typeof window.supabase.createClient === 'function') return true;
  var urls = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js',
    'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'];
  for(var i=0;i<urls.length;i++){
    try{
      await new Promise(function(resolve,reject){
        var script = document.createElement('script'), acabou = false;
        var timer = setTimeout(function(){finalizar(new Error('A biblioteca não respondeu.'));},8000);
        function finalizar(erro){
          if(acabou) return; acabou = true; clearTimeout(timer); script.onload = script.onerror = null;
          if(erro){script.remove();reject(erro);}else resolve();
        }
        script.async = true; script.src = urls[i];
        script.onload = function(){finalizar(window.supabase && typeof window.supabase.createClient === 'function' ? null : new Error('Biblioteca inválida.'));};
        script.onerror = function(){finalizar(new Error('Falha ao carregar a biblioteca.'));};
        document.head.appendChild(script);
      });
      return true;
    }catch(e){console.warn('Tentativa de carregar a biblioteca indisponível.');}
  }
  return false;
}
function aoLogar(user){
  if(window.IGAccount && IGAccount.bloquearSemAcesso) IGAccount.bloquearSemAcesso(supabaseClient, user);
  if(cargaUsuario && currentUser && currentUser.id === user.id) return cargaUsuario;
  if(usuarioProntoId === user.id && currentUser && currentUser.id === user.id) return Promise.resolve(true);
  currentUser = user; var geracao = ++geracaoInicio;
  renderInicio('Carregando seus clientes, perfis e faturas…',false);
  companyService=null;state.profiles = []; state.clients = []; state.quotes = []; state.docConfig = docConfigPadrao(); state.username = ''; state.buscaCliente = ''; state.buscaHistorico = ''; state.tipoCliente='';state.ordemCliente='cliente-az';state.filtrosHistorico=null;
  state.selectedClientId = null; state.activeTab = 'novo'; state.editingProfileId = null; state.lastDraft = null;
  var tarefa = (async function(){
    try{
      await loadAll();
      if(geracao !== geracaoInicio || !currentUser || currentUser.id !== user.id) return false;
      document.getElementById('auth-root').innerHTML = '';
      document.getElementById('app-root').style.display = '';
      document.getElementById('app-footer').style.display = '';
      renderAll(); mostrarVersaoNoRodape(); igbMostrarChangelog(); usuarioProntoId = user.id;
      if(window.IGFaturasEquatorial) IGFaturasEquatorial.manutencao(supabaseClient, user.id, function(t){ toast(t); });
      return true;
    }catch(e){
      console.error(e);
      if(geracao === geracaoInicio) renderInicio('Confira sua conexão e tente novamente. Não foi possível carregar seus dados; seus registros salvos não foram substituídos.',true);
      return false;
    }finally{if(geracao === geracaoInicio) cargaUsuario = null;}
  })();
  cargaUsuario = tarefa; return tarefa;
}
async function tentarInicioNovamente(){
  if(currentUser && supabaseClient) return aoLogar(currentUser);
  window.location.reload();
}
function aoDeslogar(){
  usinasMonit=null;geracaoMonitCache={}; /* 1.10.115 */
  logosGuardadas = {}; versaoGravada = {}; var avisoConflito=document.getElementById("aviso-conflito-gravacao"); if(avisoConflito) avisoConflito.remove(); /* 1.10.109 */ /* revisão R1 (1.10.103): a próxima conta confirma as próprias logos */
  if(window.IGAtualizar)IGAtualizar.limpar(); /* revisão M1: o aviso não fica sobre a tela de entrar */
  if(FaturasMes)FaturasMes.limpar(); /* revisão M2 (1.10.114): filtros da aba Faturas do mês não passam para a próxima conta */
  state.situacaoCliente='';state.mesFechamento='';state.soPendentesMes=false; /* revisão 1.10.97 (M1): filtros da conta anterior não passam para a próxima */
  geracaoInicio++; cargaUsuario = null; usuarioProntoId = null;
  currentUser = null;
  companyService=null;state.profiles = []; state.clients = []; state.quotes = []; state.docConfig = docConfigPadrao(); state.username = ''; state.buscaCliente = ''; state.buscaHistorico = ''; state.tipoCliente='';state.ordemCliente='cliente-az';state.filtrosHistorico=null;
  state.selectedClientId = null; state.lastDraft = null;
  authMsg = null; authMode = 'signin';
  renderAuthScreen();
}

/* ============================================================
   RENDER GERAL
   ============================================================ */
function renderTabContent(){
  var el = document.getElementById('tab-content');
  el.style.opacity = '0';
  el.style.transform = 'translateY(6px)';
  if(state.activeTab === 'mes' && FaturasMes) FaturasMes.render(el);
  else if(state.activeTab === 'novo') renderNovoOrcamento();
  else renderHistorico();
  requestAnimationFrame(function(){
    requestAnimationFrame(function(){
      el.style.opacity = '1';
      el.style.transform = 'translateY(0)';
    });
  });
}
function renderAll(){ renderSidebar(); renderTopbar(); renderTabs(); renderTabContent(); conferirAtualizacaoFatura(); }

/* ============================================================
   EVENTOS (DELEGAÇÃO)
   ============================================================ */
document.addEventListener('input', function(e){
  atualizarFiltroLista(e.target);
  if(e.target.id === 'busca-cliente'){ state.buscaCliente = e.target.value; atualizarListaClientes(); }
  if(e.target.id === 'busca-historico'){ state.buscaHistorico = e.target.value; atualizarListaHistorico(); }
  if(e.target.classList && e.target.classList.contains('v-rotulo')){
    var row = e.target.closest('.var-row');
    var chaveInput = row ? row.querySelector('.v-chave') : null;
    if(chaveInput && chaveInput.dataset.touched !== '1'){ chaveInput.value = slugify(e.target.value); }
  }
  if(e.target.classList && e.target.classList.contains('v-chave')){ e.target.dataset.touched = '1'; }
});

/* Auto-salva um rascunho local (com atraso curto) sempre que o usuário digita
   nos campos do orçamento — assim, se a página recarregar (ex.: ao abrir um
   PDF gerado e voltar), o que já foi digitado não se perde. */
var _rascunhoTimer = null;
document.addEventListener('input', function(e){
  var t = e.target;
  registrarEdicaoSaldo(t);
  var relevante = t.id === 'f-ref-mes' || t.id === 'f-ref-ano' || t.id === 'f-ajuste' || t.id === 'f-observacoes' || t.id === 'saldo-correcao-motivo' || t.id === 'confirmar-saldo-conta' || t.id === 'motivo-conciliacao-saldo' ||
    (t.classList && (t.classList.contains('in-mensal') || t.classList.contains('energia-documento-input') || t.classList.contains('item-nome') || t.classList.contains('item-uc') || t.classList.contains('item-val')));
  if(!relevante) return;
  atualizarResumoLancamento();
  marcarFaturaDesatualizada();
  if(t.classList && (t.classList.contains('in-mensal') || t.classList.contains('item-val') || t.classList.contains('energia-documento-input'))){
    var consumoEl = document.getElementById('consumo-real-automatico');
    var dicaEl = document.getElementById('consumo-real-dica');
    if(consumoEl){consumoEl.value='';consumoEl.placeholder='Recalcule para atualizar';}
    if(dicaEl) dicaEl.textContent='Os dados mudaram. Clique em Calcular orçamento para atualizar o consumo real.';
    var conferenciaEl = document.getElementById('gd1-conferencia-consumo');
    if(conferenciaEl) conferenciaEl.textContent='Os dados mudaram. Recalcule para conferir consumo compensado + não compensado.';
    var saldoEl = document.getElementById('saldo-final-automatico');
    var usoEl = document.getElementById('saldo-resumo-uso');
    if(saldoEl){saldoEl.value='';saldoEl.placeholder='Recalcule para atualizar';}
    if(usoEl) usoEl.textContent='Os dados mudaram. Calcule o orçamento para atualizar o saldo utilizado e o saldo final.';
  }
  clearTimeout(_rascunhoTimer);
  _rascunhoTimer = setTimeout(salvarRascunhoAtual, 400);
});

/* Dentro de "Pontos de consumo", no máximo um ponto pode ser "principal" por vez —
   marcar um desmarca os outros automaticamente (comportamento de rádio). */
document.addEventListener('change', function(e){
  atualizarFiltroLista(e.target);
  var t = e.target;
  if(t.name==='chk-modo'){mudarModoCobranca(t.value);return;}
  if(t.matches('[data-usina-idx]')){var idx=Number(t.dataset.usinaIdx),sim=t.value==='sim';
    if(t.closest('#eq-usinas') && importacaoEquatorial && importacaoEquatorial.usinasEscolha && importacaoEquatorial.usinasEscolha[idx]){importacaoEquatorial.usinasEscolha[idx].cobrar=sim;var tot=document.querySelector('#eq-usinas [data-usinas-totais]');if(tot)tot.innerHTML=usinasTotaisHtml(importacaoEquatorial.usinasEscolha,importacaoEquatorial.dados.valores.compensadoKwh);}
    else if(t.closest('#chk-usinas'))definirCobrancaUsina(idx,sim);
    return;}
  if(t.name==='chk-cobrar'){var caixa=document.querySelector('#lancamento-condicao-saldo .in-mensal');if(caixa && caixa.checked!==(t.value==='nao')){caixa.checked=t.value==='nao';caixa.dispatchEvent(new Event('change',{bubbles:true}));}return;}
  if(t.id==='lancamento-modo'){modoLancamentoFormulario=t.value==='fatura'?'fatura':'manual';if(modoLancamentoFormulario==='manual' && (leituraEquatorial || leituraPreparando))cancelarLeituraConta();atualizarModoLancamento();marcarFaturaDesatualizada();salvarRascunhoAtual();return;}
  atualizarResumoLancamento();
  if((t.id==='excedente-exibir-resumo' || t.id==='excedente-exibir-interno') && importacaoFormulario){importacaoFormulario[t.id==='excedente-exibir-resumo'?'exibirExcedenteResumo':'exibirExcedenteInterno']=t.checked;renderExcedenteRecebido();marcarFaturaDesatualizada();salvarRascunhoAtual();return;}
  if(t.id==='gd2-geracao-base' && importacaoFormulario){importacaoFormulario.usarGeracaoBase=t.checked;salvarRascunhoAtual();}
  if(t.id === 'eq-arquivo' && (importacaoEquatorial || leituraEquatorial || leituraPreparando))cancelarLeituraConta();
  if(t.matches && t.matches('.in-mensal,.item-val,.energia-documento-input,#f-ref-mes,#f-ref-ano,#confirmar-saldo-conta')){marcarFaturaDesatualizada();salvarRascunhoAtual();}
  if(t.classList && t.classList.contains('item-val-checkbox') && t.dataset.chave === 'pontoPrincipal' && t.checked){
    var wrap = document.getElementById('pontos-container');
    if(!wrap) return;
    wrap.querySelectorAll('.item-val-checkbox[data-chave="pontoPrincipal"]').forEach(function(cb){
      if(cb !== t) cb.checked = false;
    });
  }
  registrarEdicaoSaldo(t);
  if(t.matches && t.matches('#f-ref-mes,#f-ref-ano,.item-uc,[data-chave="pontoPrincipal"]'))salvarRascunhoAtual();
});

/* 1.10.81: a janela só fecha pelo fundo num clique que começa e termina no próprio fundo (arrastar de dentro para fora,
   selecionar texto ou usar a barra de rolagem não fecham mais) e nunca se algo foi digitado nela: aí só pelo ✕ ou Cancelar. */
var inicioCliqueFundo=null;
document.addEventListener('pointerdown', function(e){ inicioCliqueFundo = e.target; }, true);
function marcarJanelaAlterada(e){ var ov = e.target && e.target.closest && e.target.closest('.modal-overlay'); if(ov) ov.dataset.alterado = '1'; }
document.addEventListener('input', marcarJanelaAlterada, true);
document.addEventListener('change', marcarJanelaAlterada, true);
/* Revisão 1.10.81 (M2): botões que mexem nos dados da janela (ex.: adicionar ou remover vigência) também contam. */
document.addEventListener('click', function(e){ var b = e.target && e.target.closest && e.target.closest('.modal-overlay [data-action]'); if(b && !/^(close-modal|close-modal-bg|abrir-config|abrir-perfis)$/.test(b.dataset.action || '')) marcarJanelaAlterada(e); }, true);
function fecharPeloFundo(overlay, e){
  if(e.target !== overlay || inicioCliqueFundo !== overlay) return false;
  if(e.clientX >= overlay.clientWidth || e.clientY >= overlay.clientHeight) return false;
  if(overlay.dataset.alterado){ toast('Há dados digitados nesta janela. Salve ou feche pelo ✕.'); return false; }
  return true;
}
document.addEventListener('click', function(e){
  var overlay = e.target.closest('[data-action="close-modal-bg"]');
  if(overlay && !e.target.closest('[data-stop-close]')){ if(fecharPeloFundo(overlay, e)) closeModal(); return; }

  var el = e.target.closest('[data-action]');
  if(!el) return;
  var action = el.dataset.action;
  if(action === 'reset-consumo-automatico'){
    ['consumoRealKwh','consumoCompensadoKwh'].forEach(function(k){var input=document.querySelector('.energia-documento-input[data-chave="'+k+'"]');if(input)input.value='';});
    atualizarLeituraPreservada();salvarRascunhoAtual();onCalcular();return;
  }
  if(action === 'reset-saldo-automatico'){
    var saldoAntigo = document.querySelector('.energia-documento-input[data-chave="saldoUtilizadoKwh"]');
    if(saldoAntigo) saldoAntigo.value = '';
    el.hidden = true;
    salvarRascunhoAtual(); onCalcular(); return;
  }
  var id = el.dataset.id;
  /* 1.10.114: ações da aba Faturas do mês (faturas-mes.js). */
  if(/^fm-/.test(action) && FaturasMes && FaturasMes.acao(action, el)) return;

  switch(action){
    case 'auth-set-mode': setAuthMode(el.dataset.mode); break;
    case 'retry-startup': tentarInicioNovamente(); break;
    case 'sign-in': onSignIn(); break;
    case 'sign-up': onSignUp(); break;
    case 'sign-out': onSignOut(); break;
    case 'confirm-code': onConfirmarCodigo(); break;
    case 'resend-code': onReenviarCodigo(); break;
    case 'cancel-verify': onCancelarVerificacao(); break;

    case 'select-client': selectClient(id); break;
    case 'new-client': openClientModal(null); break;
    case 'na-ler': lerFaturaNovoAluguel(); break;
    case 'modo-lancamento': {var sel=document.getElementById('lancamento-modo');if(sel && sel.value!==el.dataset.modo){sel.value=el.dataset.modo;sel.dispatchEvent(new Event('change',{bubbles:true}));}break;}
    case 'na-pular': novoAluguelLeitura++; limparLeituraNovoAluguel(); irPassoNovoAluguel(2); break;
    case 'na-ir': irPassoNovoAluguel(Number(el.dataset.passo)); break;
    case 'limpar-filtros-clientes': limparFiltrosClientes(); break;
    case 'proximo-pendente': proximoPendente(); break;
    case 'copiar-whatsapp': copiarResumoWhatsApp(el); break;
    case 'limpar-filtros-historico': limparFiltrosHistorico(); break;
    case 'limpar-busca-cliente': limparBuscaCliente(); break;
    case 'limpar-busca-historico': limparBuscaHistorico(); break;
    case 'edit-client': openClientModal(id); break;
    case 'delete-client-confirm': handleConfirmClick(el, function(){ deleteClient(id); }, 'Confirmar: apagar cliente e histórico'); break;
    case 'archive-client': arquivarCliente(id); break;
    case 'close-modal': closeModal(); break;
    case 'save-client': saveClientFromModal(id || null); break;
    case 'set-tab': setTab(el.dataset.tab); break;

    case 'add-ponto': addPontoRow(); marcarFaturaDesatualizada(); break;
    case 'remove-ponto': removePontoRow(id); marcarFaturaDesatualizada(); break;
    case 'recuperar-saldo-anterior': atualizarSaldoAnterior(true);marcarFaturaDesatualizada();salvarRascunhoAtual();break;
    case 'ler-conta-equatorial': lerContaEquatorial(false);break;
    case 'ler-conta-ocr': lerContaEquatorial(true);break;
    case 'cancelar-importacao': cancelarLeituraConta();break;
    case 'aplicar-conta-equatorial': aplicarContaEquatorial();break;
    case 'variacao-conta-gd2': completarVariacaoContaGd2();break;
    case 'gd2-buscar-geracao': handleConfirmClick(el, function(){ buscarGeracaoNaUsina(el); }, 'Confirmar: usar a API da usina'); break;
    case 'calcular': onCalcular({salvar:true}); break;
    case 'salvar-historico': onSalvarHistorico(); break;
    case 'baixar-doc': baixarDoc(); break;
    case 'baixar-png': baixarPng(); break;
    case 'baixar-pdf': baixarPdf('cliente'); break;
    case 'enviar-fatura-email': abrirEnvioEmail(); break;
    case 'confirmar-envio-email': confirmarEnvioEmail(); break;
    case 'baixar-pdf-interno': baixarPdf('interno'); break;

    case 'abrir-quote': abrirQuote(id); break;
    case 'salvar-emails-clientes': salvarEmailsClientes(el); break;
    case 'fatura-original-quote': abrirFaturaOriginal(id, el); break;
    case 'duplicar-quote': duplicarQuote(id); break;
    case 'corrigir-quote': corrigirQuote(id); break;
    case 'atualizar-fatura': atualizarFaturaCadastro(id); break;
    case 'confirmar-atualizar-fatura': confirmarAtualizarFatura(); break;
    case 'delete-quote-confirm': handleConfirmClick(el, function(){ deleteQuote(id); }); break;
    case 'excluir-marcadas': excluirMarcadas(); break;

    case 'new-profile': onNewProfile(); break;
    case 'edit-profile': onEditProfile(id); break;
    case 'duplicate-profile': onDuplicateProfile(id); break;
    case 'delete-profile-confirm': handleConfirmClick(el, function(){ onDeleteProfile(id); }); break;
    case 'cancel-edit-profile': onCancelEditProfile(); break;
    case 'save-profile': onSaveProfile(el.dataset.new === '1'); break;
    case 'testar-formulas': onTestarFormulas(); break;
    case 'add-var-row': addVarRow(); break;
    case 'remove-var-row': removeVarRow(id); break;
    case 'add-itemvar-row': addItemVarRow(); break;
    case 'remove-itemvar-row': removeItemVarRow(id); break;

    case 'atualizar-modelos-padrao': atualizarModelosPadrao(); break;
    case 'abrir-config': abrirConfigModal(); break;
    case 'abrir-perfis': abrirPerfisModal(); break;
    case 'remove-logo': removerLogo(); break;
    case 'add-dc-telefone': addDcTelefoneRow(); break;
    case 'remove-dc-telefone': removeDcTelefoneRow(el); break;
    case 'salvar-doc-config': salvarDocConfig(); break;
    case 'salvar-campos-padrao': salvarCamposComoPadrao(); break;
    case 'reset-all-confirm': handleConfirmClick(el, function(){ resetAllData(); }); break;
  }
});

/* 1.10.114: aba Faturas do mês (faturas-mes.js). Este arquivo é uma função fechada: o módulo recebe o que usa. */
var FaturasMes = window.FaturasMesCriar ? window.FaturasMesCriar({ state:state, usuario:function(){ return currentUser; },
  perfilDoDocumento:perfilDoDocumento, clienteDoDocumento:clienteDoDocumento, emailValidoEnvio:emailValidoEnvio, emailEmpresaDoDocumento:emailEmpresaDoDocumento, configDoDocumento:configDoDocumento, mesmoMesReferencia:mesmoMesReferencia, ordenarPorIdentificacao:ordenarPorIdentificacao, tipoGDDoPerfil:tipoGDDoPerfil, fmtKwh:fmtKwh, fmtBRL:fmtBRL, escapeHtml:escapeHtml, textoExibicao:textoExibicao, cidadeUfTexto:cidadeUfTexto, getProfile:getProfile, mesFechamento:mesFechamento, opcoesFiltro:opcoesFiltro, opcoesMesFechamento:opcoesMesFechamento, referenciaPeriodo:referenciaPeriodo, limparTextoExibicao:limparTextoExibicao, atualizarListaClientes:atualizarListaClientes, renderTopbar:renderTopbar, renderTabs:renderTabs, saveQuotes:saveQuotes, toast:toast, faltaCampo:faltaCampo, closeModal:closeModal, copiarDados:copiarDados, baixarPdf:baixarPdf, compartilharOuBaixarBlob:compartilharOuBaixarBlob, pdfEquatorialParaEnvio:pdfEquatorialParaEnvio, anexoDe:anexoDe, chamarEnvio:chamarEnvio, handleConfirmClick:handleConfirmClick, abrirFaturaOriginal:abrirFaturaOriginal, selectClient:selectClient, abrirFaturaRecebida:abrirFaturaRecebida, renderAll:renderAll, supabase:function(){ return supabaseClient; } }) : null;

/* ============================================================
   INIT
   ============================================================ */
(async function init(){
  try{
    if(!SUPABASE_CONFIGURADO){ renderAuthConfigWarning('config'); return; }
    renderInicio('Conectando ao sistema…',false);
    SUPABASE_SDK_OK = await carregarSdkSupabase();
    if(!SUPABASE_SDK_OK){renderInicio('A biblioteca de conexão não carregou. Confira sua conexão ou bloqueador de scripts e tente novamente.',true);return;}
    supabaseClient = window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
    supabaseClient.auth.onAuthStateChange(function(event,session){
      /* As consultas ficam fora do callback de autenticação, evitando esperar
         por requisições que também precisam do bloqueio interno da sessão. */
      setTimeout(function(){
        if(session && session.user){ aoLogar(session.user); }
        else if(event === 'SIGNED_OUT'){aoDeslogar();}
        else if(!currentUser){renderAuthScreen();}
      },0);
    });
    var sessionResp = await esperarComLimite(supabaseClient.auth.getSession(),15000);
    if(sessionResp.error) throw sessionResp.error;
    var session = sessionResp.data && sessionResp.data.session;
    if(session && session.user){await aoLogar(session.user);}
    else if(!currentUser){renderAuthScreen();}
  }catch(e){
    console.error(e);
    if(!usuarioProntoId && !cargaUsuario) renderInicio('Não foi possível verificar sua sessão. Confira a conexão e tente novamente.',true);
  }
})();

})();
