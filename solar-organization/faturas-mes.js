/* Solar Organization — aba "Faturas do mês" (1.10.114, pedido do Iogo em 19/12/2026).
   Conferência humana antes do envio: cada fatura do mês é confirmada por uma pessoa (quem, quando) e um botão envia
   todas as conferidas (empresa sempre; cliente quando tem e-mail). Também lista todas as faturas, enviadas e a enviar,
   separadas por cliente. Não calcula nada: só lê o histórico salvo.
   A confirmação fica no próprio lançamento (q.conferencia) e cai sozinha se a fatura for recalculada depois.
   O app.js fica todo dentro de uma função fechada; por isso ele chama window.FaturasMesCriar(A) entregando, em A,
   o estado, o usuário atual (A.usuario()) e as funções que este módulo usa. Carregar este arquivo antes do app.js. */
window.FaturasMesCriar = function(A){
  'use strict';
  var state = A.state;
  var MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  var perfilDoDocumento = A.perfilDoDocumento,
    clienteDoDocumento = A.clienteDoDocumento,
    emailValidoEnvio = A.emailValidoEnvio,
    emailEmpresaDoDocumento = A.emailEmpresaDoDocumento,
    configDoDocumento = A.configDoDocumento,
    mesmoMesReferencia = A.mesmoMesReferencia,
    ordenarPorIdentificacao = A.ordenarPorIdentificacao,
    tipoGDDoPerfil = A.tipoGDDoPerfil,
    fmtKwh = A.fmtKwh,
    fmtBRL = A.fmtBRL,
    escapeHtml = A.escapeHtml,
    textoExibicao = A.textoExibicao,
    cidadeUfTexto = A.cidadeUfTexto,
    getProfile = A.getProfile,
    mesFechamento = A.mesFechamento,
    opcoesFiltro = A.opcoesFiltro,
    opcoesMesFechamento = A.opcoesMesFechamento,
    referenciaPeriodo = A.referenciaPeriodo,
    limparTextoExibicao = A.limparTextoExibicao,
    atualizarListaClientes = A.atualizarListaClientes,
    renderTopbar = A.renderTopbar,
    renderTabs = A.renderTabs,
    saveQuotes = A.saveQuotes,
    toast = A.toast,
    faltaCampo = A.faltaCampo,
    closeModal = A.closeModal,
    copiarDados = A.copiarDados,
    baixarPdf = A.baixarPdf,
    compartilharOuBaixarBlob = A.compartilharOuBaixarBlob,
    pdfEquatorialParaEnvio = A.pdfEquatorialParaEnvio,
    anexoDe = A.anexoDe,
    chamarEnvio = A.chamarEnvio,
    handleConfirmClick = A.handleConfirmClick,
    abrirFaturaOriginal = A.abrirFaturaOriginal,
    selectClient = A.selectClient,
    abrirFaturaRecebida = A.abrirFaturaRecebida,
    renderAll = A.renderAll;
  var vista = 'mes';            /* 'mes' = conferir e enviar; 'todas' = todas as faturas por cliente */
  var filtroCliente = '', filtroSituacao = '';
  var enviando = false;

  /* 1.10.115: faturas da Equatorial recebidas por e-mail (robô monit-receber → tabela monit_recebidos + pasta monit-faturas).
     Nada é lançado sozinho: "Abrir e lançar" anexa o PDF no cliente da UC e já lê; a pessoa confere e salva (DECISOES §6).
     UC sem cliente cadastrado fica como ignorada. Só o administrador lê essas tabelas (RLS); para os outros a lista vem vazia. */
  var recebidas = null, recebidasErro = '', carregandoRec = false;
  function ucNum(v){ return String(v || '').replace(/\D/g, '').replace(/^0+/, ''); }
  function ucDaRecebida(r){ var m = /UC\s*0*(\d{5,15})/i.exec(r.assunto || '') || /^0*(\d{5,15})\//.exec(r.arquivo || ''); return m ? m[1] : ''; }
  function nomeRecebida(r){ return r.nome || ('recebida-' + r.id + '.pdf'); }
  /* Revisão R1: a fatura de UC já cadastrada o robô guarda em monit_faturas (com a leitura atual e o caminho <uc>/<AAAA-MM>.pdf);
     monit_recebidos fica só com as que esperam conferência ('conferir'). As duas entram na lista, no mesmo formato. */
  function daFatura(f){ var mes = /\/(\d{4}-\d{2})\.pdf$/.exec(f.arquivo || ''); return { id:'f' + f.id, origem:'fatura', uc:ucNum(f.uc), leitura:f.leitura || '', recebido_em:f.enviada_em, arquivo:f.arquivo, nome:'equatorial-' + ucNum(f.uc) + '-' + (mes ? mes[1] : f.id) + '.pdf' }; }
  function doRecebido(x){ return { id:'r' + x.id, origem:'recebido', uc:ucDaRecebida(x), leitura:'', recebido_em:x.recebido_em, arquivo:x.arquivo, nome:x.nome || ('recebida-' + x.id + '.pdf') }; }
  function clienteDaUc(uc){ return uc ? state.clients.find(function(c){ return !c.arquivado && ucNum(c.uc) === uc; }) || null : null; }
  /* Já lançada (1 fatura por mês; salvar outra do mesmo mês já pede para substituir):
     - com a data de leitura do robô (monit_faturas): a fatura do cliente com a mesma leitura atual;
     - sem ela: leitura atual até 20 dias antes de o e-mail chegar (a do mês anterior fica ~30 dias antes);
     - pelo nome do arquivo só se foi salva depois de a fatura chegar (revisão R2: a Equatorial pode repetir nomes). */
  var JANELA_LEITURA = 20 * 864e5;
  function lancada(r, c){
    var n = nomeRecebida(r), chegou = Date.parse(r.recebido_em);
    return (state.quotes || []).some(function(q){
      var imp = q && q.clientId === c.id && q.importacaoEquatorial; if(!imp) return false;
      if(r.leitura) return imp.leituraFim === r.leitura;
      var lf = Date.parse(imp.leituraFim || ''), salva = Date.parse(q.updatedAt || q.createdAt || '');
      if(imp.arquivo === n && isFinite(salva) && isFinite(chegou) && salva >= chegou - 36e5) return true;
      return isFinite(lf) && isFinite(chegou) && lf <= chegou + 864e5 && lf >= chegou - JANELA_LEITURA;
    });
  }
  function pendentesRecebidas(){
    return (recebidas || []).map(function(r){ return { r:r, c:clienteDaUc(r.uc) }; }).filter(function(x){ return !x.c || !lancada(x.r, x.c); });
  }
  async function carregarRecebidas(forcar){
    var sb = A.supabase && A.supabase(), dono = A.usuario() && A.usuario().id;
    if(carregandoRec || !sb || !dono || (recebidas && !forcar)) return;
    carregandoRec = true;
    try{
      var res = await Promise.all([
        sb.from('monit_recebidos').select('id,recebido_em,assunto,nome,arquivo').eq('situacao', 'conferir').not('arquivo', 'is', null).order('recebido_em', { ascending:false }).limit(200),
        sb.from('monit_faturas').select('id,uc,leitura,arquivo,enviada_em').eq('enviada_por', 'e-mail').not('arquivo', 'is', null).order('enviada_em', { ascending:false }).limit(200)]);
      if(!A.usuario() || A.usuario().id !== dono) return; /* trocou de conta no meio */
      if(res[0].error) throw res[0].error; if(res[1].error) throw res[1].error;
      recebidas = (res[1].data || []).map(daFatura).concat((res[0].data || []).map(doRecebido))
        .sort(function(a, b){ return String(b.recebido_em).localeCompare(String(a.recebido_em)); });
      recebidasErro = '';
    }catch(e){ recebidas = []; recebidasErro = 'Não foi possível ler as faturas recebidas por e-mail agora.'; }
    finally{ carregandoRec = false; redesenhar(); }
  }
  function botaoRecebida(r, rotulo){ return '<button type="button" class="btn btn-primary" data-action="fm-rec-abrir" data-id="' + escapeHtml(String(r.id)) + '">' + (rotulo || 'Abrir e lançar') + '</button>'; }
  function htmlRecebidas(){
    if(recebidas === null){ carregarRecebidas(false); return '<section class="panel fm-recebidas"><p class="hint" style="margin:0">Procurando faturas recebidas por e-mail…</p></section>'; }
    var pend = pendentesRecebidas(), comCliente = pend.filter(function(x){ return x.c; }), ignoradas = pend.filter(function(x){ return !x.c; });
    var h = '<section class="panel fm-recebidas"><header><h3>Recebidas por e-mail</h3><button type="button" class="btn-link" data-action="fm-rec-atualizar">Atualizar</button></header>';
    if(recebidasErro) h += '<p class="fm-alerta">' + escapeHtml(recebidasErro) + '</p>';
    if(comCliente.length) h += '<ul class="fm-rec-lista">' + comCliente.map(function(x){
      return '<li><span><b>' + textoExibicao(x.c.nome) + '</b> · UC ' + escapeHtml(x.r.uc) + '<br><small>Chegou em ' + dataHora(x.r.recebido_em) + ' · ' + escapeHtml(nomeRecebida(x.r)) + '</small></span>' + botaoRecebida(x.r) + '</li>'; }).join('') + '</ul>';
    else if(!recebidasErro) h += '<p class="hint" style="margin:0">Nenhuma fatura recebida por e-mail esperando lançamento.</p>';
    if(ignoradas.length) h += '<details class="fm-rec-ignoradas"><summary>' + ignoradas.length + ' de UC sem cliente cadastrado (ignorada' + (ignoradas.length === 1 ? '' : 's') + ')</summary><ul>' + ignoradas.map(function(x){
      return '<li>UC ' + escapeHtml(x.r.uc || '?') + ' · chegou em ' + dataHora(x.r.recebido_em) + '</li>'; }).join('') + '</ul><p class="hint">Para usar uma delas, cadastre a UC num cliente e clique em Atualizar.</p></details>';
    return h + '</section>';
  }
  async function abrirRecebida(id, botao){
    var r = (recebidas || []).find(function(x){ return String(x.id) === String(id); }), c = r && clienteDaUc(r.uc), sb = A.supabase && A.supabase(), dono = A.usuario() && A.usuario().id;
    if(!r || !c || !sb){ toast('Esta fatura não está mais na lista. Clique em Atualizar.'); return; }
    if(botao){ botao.disabled = true; botao.textContent = 'Baixando…'; }
    try{
      var d = await sb.storage.from('monit-faturas').download(r.arquivo);
      if(!A.usuario() || A.usuario().id !== dono) return;
      if(d.error || !d.data) throw d.error || new Error('vazio');
      abrirFaturaRecebida(c.id, new File([d.data], nomeRecebida(r), { type:'application/pdf' }));
    }catch(e){ toast('Não foi possível baixar a fatura recebida. Tente de novo.'); if(botao && botao.isConnected){ botao.disabled = false; botao.textContent = 'Abrir e lançar'; } }
  }

  function total(q){ var p = perfilDoDocumento(q); var v = p && q.scope ? Number(q.scope[p.chaveTotalFinal]) : NaN; return isFinite(v) ? v : null; }
  function assinatura(q){ var t = total(q); return [q.updatedAt || q.createdAt || '', t === null ? '' : t.toFixed(2)].join('|'); }
  /* Envio que conta: por e-mail (cliente/empresa) ou marcado à mão como enviado por fora (WhatsApp ou em mãos; pedido do Iogo, 19/12/2026). */
  function envioConta(e){ return !!(e && (e.para || e.empresa || e.fora)); }
  function enviada(q){ return (q.envios || []).some(envioConta); }
  function soPorFora(q){ var v = (q.envios || []).filter(envioConta); return v.length > 0 && v.every(function(e){ return e.fora; }); }
  function conferida(q){ return !!(q.conferencia && q.conferencia.assinatura === assinatura(q)); }
  /* Situação de uma fatura: enviada > conferida > a conferir. */
  function situacao(q){ return enviada(q) ? 'enviada' : (conferida(q) ? 'conferida' : 'conferir'); }
  var ROTULO = { aguardando:'Aguardando fatura', conferir:'A conferir', conferida:'Conferida', enviada:'Enviada' };
  function chip(st){ return '<span class="fm-chip fm-' + st + '">' + ROTULO[st] + '</span>'; }
  function dataHora(iso){ var d = new Date(iso); return isFinite(d.getTime()) ? d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' }) : '—'; }
  function dataCurta(iso){ var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '/' + m[2] : ''; }
  function diasEntre(a, b){ var x = Date.parse(a), y = Date.parse(b); return isFinite(x) && isFinite(y) ? Math.round((y - x) / 864e5) : null; }
  function quem(){ return (state.username || (A.usuario() && A.usuario().user_metadata && A.usuario().user_metadata.username) || (A.usuario() && A.usuario().email) || 'usuário'); }
  function cliente(q){ return state.clients.find(function(c){ return c.id === q.clientId; }) || clienteDoDocumento(q) || {}; }
  function emailCliente(q){ var e = String(cliente(q).email || '').trim().toLowerCase(); return emailValidoEnvio(e) ? e : ''; }
  function emailEmpresa(q){ return emailEmpresaDoDocumento(configDoDocumento(q) || {}); }
  function doMes(q, ref){ return mesmoMesReferencia(q.referencia, ref); }
  /* A fatura mais recente de cada cliente no mês (a repetida do mesmo mês já é substituída ao salvar). */
  function faturasDoMes(ref){
    var porCliente = {};
    (state.quotes || []).forEach(function(q){ if(q && q.clientId && doMes(q, ref)){ var a = porCliente[q.clientId]; if(!a || String(q.updatedAt || q.createdAt) > String(a.updatedAt || a.createdAt)) porCliente[q.clientId] = q; } });
    return porCliente;
  }
  function clientesAtivos(){ return ordenarPorIdentificacao(state.clients.filter(function(c){ return !c.arquivado; }), 'cliente-az', function(c){ return c; }); }

  /* Conferência automática: só o que o lançamento salvo já mostra; nada é recalculado. */
  function checagens(q){
    var out = [], imp = q.importacaoEquatorial, r = q.resumoEnergia, p = perfilDoDocumento(q), gd = tipoGDDoPerfil(p);
    if(imp && imp.leituraInicio && imp.leituraFim){ var d = diasEntre(imp.leituraInicio, imp.leituraFim); out.push(['ok', 'Leitura de ' + dataCurta(imp.leituraInicio) + ' a ' + dataCurta(imp.leituraFim) + (d ? ' (' + d + ' dias)' : '')]); }
    else out.push(['aviso', 'Sem as datas de leitura da Equatorial (lançamento manual).']);
    if(gd === 'GD2'){ var g = q.valoresEntrada && q.valoresEntrada.injecaoTotal; out.push([g ? 'ok' : 'aviso', g ? 'Geração usada: ' + fmtKwh(g) + ' (confira com a APsystems no período)' : 'Geração da usina não informada.']); }
    var cs = r && r.conciliacaoSaldo;
    if(cs && typeof cs.diferencaKwh === 'number') out.push([Math.abs(cs.diferencaKwh) < 0.01 ? 'ok' : 'aviso', Math.abs(cs.diferencaKwh) < 0.01 ? 'Saldo final bate com a conta (' + fmtKwh(cs.saldoFinalContaKwh) + ')' : 'Saldo calculado difere da conta em ' + fmtKwh(cs.diferencaKwh)]);
    if(r && r.dadosDivergemDoCalculo) out.push(['aviso', 'Os dados da conta divergem do cálculo: abra e confira.']);
    out.push(imp && imp.pdfCaminho ? ['ok', 'PDF da Equatorial guardado'] : ['aviso', 'PDF da Equatorial não guardado: o envio sai sem ele.']);
    ((imp && imp.avisosLeitura) || []).slice(0, 3).forEach(function(a){ out.push(['aviso', a]); });
    return out;
  }
  function numeros(q){
    var r = q.resumoEnergia || {}, v = q.valoresEntrada || {}, itens = [];
    if(r.consumoRealKwh !== undefined && r.consumoRealKwh !== null) itens.push(['Consumo', fmtKwh(r.consumoRealKwh)]);
    if(r.injecaoMesKwh !== undefined && r.injecaoMesKwh !== null) itens.push(['Energia do mês', fmtKwh(r.injecaoMesKwh)]);
    if(r.saldoRestanteKwh !== undefined && r.saldoRestanteKwh !== null) itens.push(['Saldo restante', fmtKwh(r.saldoRestanteKwh)]);
    if(v.fioB) itens.push(['Fio B', fmtBRL(v.fioB)]);
    if(q.repasseFatura) itens.push(['Conta repassada', fmtBRL(q.repasseFatura)]);
    return itens.slice(0, 5).map(function(x){ return '<div><dt>' + x[0] + '</dt><dd>' + escapeHtml(x[1]) + '</dd></div>'; }).join('');
  }
  function destinos(q){ var c = emailCliente(q), e = emailEmpresa(q); return [c ? 'cliente (' + c + ')' : '', e ? 'empresa (' + e + ')' : ''].filter(Boolean).join(' e ') || 'ninguém: cadastre o e-mail da empresa em Empresas'; }
  function ultimoEnvio(q){ var e = (q.envios || []).filter(envioConta).pop(); if(e && e.fora) return 'Marcada como enviada por fora (WhatsApp ou em mãos) por <strong>' + escapeHtml(e.por || '') + '</strong> em ' + dataHora(e.em); return e ? 'Enviada em ' + dataHora(e.em) + (e.para ? ' para ' + escapeHtml(e.para) + (e.empresa ? ' e para a empresa' : '') : ' para a empresa') : ''; }

  function cartao(c, q){
    var st = q ? situacao(q) : 'aguardando', p = q ? perfilDoDocumento(q) : getProfile(c.profileId), gd = tipoGDDoPerfil(p), t = q ? total(q) : null;
    var linhaInfo = (c.uc ? 'UC ' + textoExibicao(c.uc) : 'UC não informada') + (gd ? ' · ' + gd : '') + (cidadeUfTexto(c) ? ' · ' + escapeHtml(cidadeUfTexto(c)) : '');
    var h = '<article class="fm-card fm-card-' + st + '" data-fm-quote="' + escapeHtml(q ? q.id : '') + '">' +
      '<header class="fm-card-topo"><div><h3>' + textoExibicao(c.nome) + '</h3><p class="fm-sub">' + linhaInfo + '</p></div>' +
      '<div class="fm-card-valor">' + (t !== null ? '<strong>' + fmtBRL(t) + '</strong>' : '') + chip(st) + '</div></header>';
    var rec = !q && pendentesRecebidas().filter(function(x){ return x.c && x.c.id === c.id; })[0];
    if(rec) return h + '<p class="fm-vazio">Chegou por e-mail uma fatura da Equatorial em ' + dataHora(rec.r.recebido_em) + '. ' + botaoRecebida(rec.r) + '</p></article>';
    if(!q) return h + '<p class="fm-vazio">A fatura da Equatorial deste mês ainda não foi lançada. <button type="button" class="btn-link" data-action="fm-lancar" data-id="' + escapeHtml(c.id) + '">Lançar agora</button></p></article>';
    h += '<dl class="fm-numeros">' + numeros(q) + '</dl>';
    h += '<ul class="fm-checks">' + checagens(q).map(function(x){ return '<li class="fm-' + x[0] + '">' + escapeHtml(x[1]) + '</li>'; }).join('') + '</ul>';
    h += '<div class="fm-docs"><span>Documentos:</span>' +
      (q.importacaoEquatorial && q.importacaoEquatorial.pdfCaminho ? '<button type="button" class="btn-link" data-action="fm-pdf-eq" data-id="' + escapeHtml(q.id) + '">Conta da Equatorial</button>' : '') +
      '<button type="button" class="btn-link" data-action="fm-pdf" data-modo="cliente" data-id="' + escapeHtml(q.id) + '">Fatura do cliente</button>' +
      '<button type="button" class="btn-link" data-action="fm-pdf" data-modo="interno" data-id="' + escapeHtml(q.id) + '">Resumo interno</button></div>';
    var rodape;
    var porFora = '<button type="button" class="btn btn-ghost" data-action="fm-marcar-fora" data-id="' + escapeHtml(q.id) + '">Marcar como enviada por fora</button>';
    if(st === 'enviada') rodape = '<p class="fm-feito">' + ultimoEnvio(q) + '.</p>' + (soPorFora(q) ? '<div class="btn-row"><button type="button" class="btn btn-ghost" data-action="fm-desmarcar-fora" data-id="' + escapeHtml(q.id) + '">Desfazer: não foi enviada</button></div>' : '');
    else if(st === 'conferida') rodape = '<p class="fm-feito">Conferida por <strong>' + escapeHtml(q.conferencia.por) + '</strong> em ' + dataHora(q.conferencia.em) + '. Vai para: ' + escapeHtml(destinos(q)) + '.</p><div class="btn-row"><button type="button" class="btn btn-ghost" data-action="fm-desfazer" data-id="' + escapeHtml(q.id) + '">Desfazer conferência</button>' + porFora + '<button type="button" class="btn btn-ghost" data-action="abrir-quote" data-id="' + escapeHtml(q.id) + '">Abrir lançamento</button></div>';
    else rodape = (q.conferencia ? '<p class="fm-alerta">A fatura mudou depois da conferência de ' + escapeHtml(q.conferencia.por) + '. Confira de novo.</p>' : '') +
      '<div class="btn-row"><button type="button" class="btn btn-primary" data-action="fm-conferir" data-id="' + escapeHtml(q.id) + '">Conferir</button>' + porFora + '<button type="button" class="btn btn-ghost" data-action="abrir-quote" data-id="' + escapeHtml(q.id) + '">Abrir lançamento</button></div>';
    return h + '<footer class="fm-card-rodape">' + rodape + '</footer></article>';
  }

  function htmlMes(){
    var ref = mesFechamento(), mapa = faturasDoMes(ref), ativos = clientesAtivos();
    var lista = ativos.map(function(c){ return { c:c, q:mapa[c.id] || null }; });
    /* Cliente arquivado com fatura no mês também aparece. */
    Object.keys(mapa).forEach(function(id){ if(!ativos.some(function(c){ return c.id === id; })) lista.push({ c:cliente(mapa[id]), q:mapa[id] }); });
    var conta = { aguardando:0, conferir:0, conferida:0, enviada:0 };
    lista.forEach(function(x){ conta[x.q ? situacao(x.q) : 'aguardando']++; });
    var ordem = { conferir:0, conferida:1, aguardando:2, enviada:3 };
    lista.sort(function(a, b){ return ordem[a.q ? situacao(a.q) : 'aguardando'] - ordem[b.q ? situacao(b.q) : 'aguardando']; });
    var feitas = conta.conferida + conta.enviada, totalN = lista.length || 1;
    return '<section class="fm-cabeca panel"><div class="fm-cabeca-linha"><div><label class="filter-label" for="fm-mes">Mês das faturas</label><select id="fm-mes">' + opcoesFiltro(opcoesMesFechamento(), ref) + '</select></div>' +
      '<div class="fm-acao"><button type="button" class="btn btn-primary" data-action="fm-enviar-todas"' + (conta.conferida ? '' : ' disabled') + '>Enviar as conferidas' + (conta.conferida ? ' (' + conta.conferida + ')' : '') + '</button></div></div>' +
      '<div class="fm-progresso" role="img" aria-label="' + feitas + ' de ' + lista.length + ' conferidas ou enviadas"><span class="fm-barra-enviada" style="width:' + (conta.enviada / totalN * 100) + '%"></span><span class="fm-barra-conferida" style="width:' + (conta.conferida / totalN * 100) + '%"></span></div>' +
      '<p class="fm-contagem">' + [[conta.conferir, 'a conferir'], [conta.conferida, conta.conferida === 1 ? 'conferida' : 'conferidas'], [conta.enviada, conta.enviada === 1 ? 'enviada' : 'enviadas'], [conta.aguardando, 'aguardando fatura']].map(function(x){ return '<span><b>' + x[0] + '</b> ' + x[1] + '</span>'; }).join('') + '</p>' +
      '<p class="hint" style="margin:0">Abra os documentos, confira e clique em <b>Conferir</b>. Só as faturas conferidas são enviadas; se uma fatura for recalculada depois, ela volta para conferir.</p></section>' +
      htmlRecebidas() +
      (lista.length ? '<div class="fm-lista">' + lista.map(function(x){ return cartao(x.c, x.q); }).join('') + '</div>' : '<div class="panel">Nenhum cliente ativo.</div>');
  }

  function htmlTodas(){
    var qs = (state.quotes || []).filter(function(q){ return q && q.clientId && (!filtroCliente || q.clientId === filtroCliente) && (!filtroSituacao || (filtroSituacao === 'enviada' ? enviada(q) : !enviada(q))); });
    var grupos = {}, porId = {};
    function ord(q){ var r = referenciaPeriodo(q.referencia); return r ? r.ano * 100 + r.mes : 0; }
    qs.forEach(function(q){ (grupos[q.clientId] = grupos[q.clientId] || []).push(q); });
    /* Próxima fatura de cada cliente ativo: o mês seguinte à última lançada (ou o mês do fechamento, se nunca faturou). */
    var proxima = {};
    if(filtroSituacao !== 'enviada') state.clients.forEach(function(c){
      if(c.arquivado || (filtroCliente && c.id !== filtroCliente)) return;
      var ult = (state.quotes || []).filter(function(q){ return q && q.clientId === c.id; }).reduce(function(m, q){ return Math.max(m, ord(q)); }, 0);
      var ref;
      if(ult){ var ano = Math.floor(ult / 100), mes = ult % 100 + 1; if(mes > 12){ mes = 1; ano++; } ref = MESES[mes - 1] + '/' + ano; }
      else ref = mesFechamento();
      proxima[c.id] = ref; grupos[c.id] = grupos[c.id] || [];
    });
    Object.keys(grupos).forEach(function(id){ var c = grupos[id][0] ? cliente(grupos[id][0]) : state.clients.find(function(c){ return c.id === id; }); porId[id] = c ? Object.assign({}, c, { id:id }) : null; }); /* revisão M2: snapshot antigo sem id não quebra o agrupamento */
    var nomes = ordenarPorIdentificacao(Object.keys(porId).map(function(id){ return porId[id]; }).filter(Boolean), 'cliente-az', function(c){ return c; });
    var corpo = nomes.map(function(c){
      var lista = grupos[c.id].sort(function(a, b){ return ord(b) - ord(a); });
      var aEnviar = lista.filter(function(q){ return !enviada(q); }).length;
      var linhaProxima = proxima[c.id] ? '<tr class="fm-proxima"><td>' + escapeHtml(proxima[c.id]) + '</td><td>—</td><td>' + chip('aguardando') + '</td><td class="fm-envio">Próxima: entra quando a conta da Equatorial for lançada</td><td></td></tr>' : '';
      return '<section class="panel fm-grupo"><header><h3>' + textoExibicao(c.nome) + '</h3><span class="fm-sub">' + (lista.length ? lista.length + ' fatura' + (lista.length === 1 ? '' : 's') + (aEnviar ? ' · ' + aEnviar + ' a enviar' : ' · todas enviadas') : 'nenhuma fatura ainda') + '</span></header>' +
        '<table class="fm-tabela"><colgroup><col class="fm-c-mes"><col class="fm-c-valor"><col class="fm-c-sit"><col><col class="fm-c-acoes"></colgroup><thead><tr><th>Mês</th><th>Valor</th><th>Situação</th><th>Envio</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody>' + linhaProxima +
        lista.map(function(q){ var t = total(q), st = situacao(q);
          return '<tr><td>' + escapeHtml(q.referencia || '') + '</td><td>' + (t !== null ? fmtBRL(t) : '—') + '</td><td>' + chip(st) + '</td><td class="fm-envio">' + (st === 'enviada' ? ultimoEnvio(q) : (st === 'conferida' ? 'Conferida por ' + escapeHtml(q.conferencia.por) + '; aguarda envio' : 'Aguarda conferência')) + '</td>' +
            '<td class="fm-tabela-acoes"><button type="button" class="btn-link" data-action="fm-pdf" data-modo="cliente" data-id="' + escapeHtml(q.id) + '">Fatura</button>' + (q.importacaoEquatorial && q.importacaoEquatorial.pdfCaminho ? '<button type="button" class="btn-link" data-action="fm-pdf-eq" data-id="' + escapeHtml(q.id) + '">Equatorial</button>' : '') + '<button type="button" class="btn-link" data-action="abrir-quote" data-id="' + escapeHtml(q.id) + '">Abrir</button></td></tr>';
        }).join('') + '</tbody></table></section>';
    }).join('');
    var clientes = ordenarPorIdentificacao(state.clients.slice(), 'cliente-az', function(c){ return c; });
    return '<section class="panel fm-filtros"><div><label class="filter-label" for="fm-cliente">Cliente</label><select id="fm-cliente">' + opcoesFiltro([['', 'Todos os clientes']].concat(clientes.map(function(c){ return [c.id, limparTextoExibicao(c.nome)]; })), filtroCliente) + '</select></div>' +
      '<div><label class="filter-label" for="fm-situacao">Situação</label><select id="fm-situacao">' + opcoesFiltro([['', 'Enviadas e a enviar'], ['enviada', 'Só enviadas'], ['aenviar', 'Só a enviar']], filtroSituacao) + '</select></div></section>' +
      (corpo || '<div class="panel">Nenhuma fatura com esses filtros.</div>');
  }

  function render(el){
    el.innerHTML = '<div class="fm" id="fm-raiz"><div class="modo-abas fm-vistas" role="tablist" aria-label="Faturas">' +
      '<button type="button" role="tab" class="modo-aba' + (vista === 'mes' ? ' ativo' : '') + '" aria-selected="' + (vista === 'mes') + '" data-action="fm-vista" data-vista="mes">Conferir e enviar</button>' +
      '<button type="button" role="tab" class="modo-aba' + (vista === 'todas' ? ' ativo' : '') + '" aria-selected="' + (vista === 'todas') + '" data-action="fm-vista" data-vista="todas">Todas as faturas</button></div>' +
      (vista === 'mes' ? htmlMes() : htmlTodas()) + '</div>';
    var raiz = document.getElementById('fm-raiz');
    raiz.addEventListener('change', function(e){
      var t = e.target;
      if(t.id === 'fm-mes'){ state.mesFechamento = t.value; var lat = document.getElementById('mes-fechamento'); if(lat) lat.value = t.value; atualizarListaClientes(); renderTopbar(); redesenhar(); }
      else if(t.id === 'fm-cliente'){ filtroCliente = t.value; redesenhar(); }
      else if(t.id === 'fm-situacao'){ filtroSituacao = t.value; redesenhar(); }
    });
  }
  function redesenhar(){ if(state.activeTab === 'mes'){ var el = document.getElementById('tab-content'); if(el) render(el); renderTabs(); } }

  /* Número para a aba: faturas do mês a conferir ou conferidas sem envio. */
  function pendentes(){ var mapa = faturasDoMes(mesFechamento()); return Object.keys(mapa).filter(function(id){ return !enviada(mapa[id]); }).length; }

  /* Revisão R3 (1.10.114): uma gravação por vez; o 2º clique não dispara um falso conflito de outra aba. */
  var gravando = false;
  async function gravar(id, mudar, botao){
    if(gravando) return false;
    gravando = true; if(botao) botao.disabled = true;
    try{
      var quotes = state.quotes.map(function(x){ return x.id === id ? mudar(Object.assign({}, x)) : x; });
      if(await saveQuotes(quotes)){ state.quotes = quotes; return true; }
      toast('Não foi possível salvar. Recarregue a página e tente de novo.'); return false;
    }finally{ gravando = false; if(botao && botao.isConnected) botao.disabled = false; }
  }

  function abrirConferir(id){
    var q = state.quotes.find(function(x){ return x.id === id; }); if(!q) return;
    var c = cliente(q), gd = tipoGDDoPerfil(perfilDoDocumento(q)), t = total(q);
    var itens = [['uc', 'A UC e o mês (' + escapeHtml(q.referencia || '') + ') são os da conta da Equatorial.'], ['conta', 'Os valores da conta conferem com o PDF da Equatorial.']];
    if(gd === 'GD2') itens.push(['geracao', 'A geração da usina no período confere com a APsystems.']);
    itens.push(['total', 'O total de ' + (t !== null ? fmtBRL(t) : '—') + ' e a fatura do cliente estão corretos.']);
    document.getElementById('modal-root').innerHTML = '<div class="modal-overlay" data-action="close-modal-bg"><div class="modal" data-stop-close style="max-width:520px">' +
      '<button class="modal-close" data-action="close-modal" aria-label="Fechar">✕</button><h2>Conferir fatura — ' + textoExibicao(c.nome) + '</h2>' +
      '<p class="hint">Abra os documentos antes de confirmar. A conferência fica registrada com o seu nome e a hora.</p>' +
      '<div class="fm-docs" style="margin:0 0 12px">' + (q.importacaoEquatorial && q.importacaoEquatorial.pdfCaminho ? '<button type="button" class="btn-link" data-action="fm-pdf-eq" data-id="' + escapeHtml(q.id) + '">Conta da Equatorial</button>' : '') + '<button type="button" class="btn-link" data-action="fm-pdf" data-modo="cliente" data-id="' + escapeHtml(q.id) + '">Fatura do cliente</button><button type="button" class="btn-link" data-action="fm-pdf" data-modo="interno" data-id="' + escapeHtml(q.id) + '">Resumo interno</button></div>' +
      '<fieldset class="fm-lista-conferir"><legend>Conferi:</legend>' + itens.map(function(x){ return '<label class="checkbox-field"><input type="checkbox" data-fm-item="' + x[0] + '"> ' + x[1] + '</label>'; }).join('') + '</fieldset>' +
      '<p class="hint">Vai para: ' + escapeHtml(destinos(q)) + '.</p>' +
      '<div class="btn-row" style="justify-content:flex-end"><button class="btn btn-ghost" data-action="close-modal">Cancelar</button><button class="btn btn-primary" data-action="fm-confirmar" data-id="' + escapeHtml(q.id) + '">Confirmar fatura</button></div></div></div>';
  }
  async function confirmar(id, botao){
    if(gravando) return;
    var faltam = Array.prototype.filter.call(document.querySelectorAll('[data-fm-item]'), function(x){ return !x.checked; });
    if(faltam.length){ faltaCampo('[data-fm-item="' + faltam[0].dataset.fmItem + '"]', 'Marque todos os itens que você conferiu.'); return; }
    var q = state.quotes.find(function(x){ return x.id === id; }); if(!q) return;
    var marca = { por:quem(), em:new Date().toISOString(), assinatura:assinatura(q) };
    if(await gravar(id, function(x){ x.conferencia = marca; return x; }, botao)){ closeModal(); toast('Fatura conferida.'); redesenhar(); }
  }
  /* Só registra no histórico que a fatura já foi entregue por fora; não manda e-mail nem muda valores. */
  async function marcarFora(id, botao){
    var registro = { id:'fora-' + Date.now(), em:new Date().toISOString(), fora:true, por:quem() };
    if(await gravar(id, function(x){ x.envios = (x.envios || []).concat([registro]); return x; }, botao)){ toast('Fatura marcada como enviada por fora.'); redesenharFundo(); atualizarListaClientes(); }
  }
  async function desmarcarFora(id, botao){
    if(await gravar(id, function(x){ x.envios = (x.envios || []).filter(function(e){ return !(e && e.fora); }); if(!x.envios.length) delete x.envios; return x; }, botao)){ toast('Marcação desfeita: a fatura volta a aparecer como não enviada.'); redesenharFundo(); atualizarListaClientes(); }
  }
  async function desfazer(id, botao){ if(await gravar(id, function(x){ delete x.conferencia; return x; }, botao)){ toast('Conferência desfeita.'); redesenhar(); } }

  /* Gera o PDF de uma fatura salva com o mesmo gerador da tela. Revisão R3: passa a fatura em opcoes.draft,
     sem trocar state.lastDraft (dois PDFs abertos juntos não se misturam). */
  function pdfDe(q, modo){ return baixarPdf(modo, { retornar:true, draft:copiarDados(q) }); }
  async function verPdf(id, modo, botao){
    var q = state.quotes.find(function(x){ return x.id === id; }); if(!q) return;
    var aba = window.open('', '_blank'); if(botao) botao.disabled = true;
    try{
      var r = await pdfDe(q, modo); var url = URL.createObjectURL(r.blob);
      if(aba){ aba.location.href = url; } else await compartilharOuBaixarBlob(r.blob, r.nome, 'application/pdf');
      setTimeout(function(){ URL.revokeObjectURL(url); }, 60000);
    }catch(e){ if(aba) aba.close(); toast((e && e.message) || 'Não foi possível gerar o PDF.'); }
    finally{ if(botao) botao.disabled = false; }
  }

  function abrirEnviarTodas(){
    var mapa = faturasDoMes(mesFechamento()), lista = Object.keys(mapa).map(function(k){ return mapa[k]; }).filter(function(q){ return situacao(q) === 'conferida'; });
    if(!lista.length){ toast('Nenhuma fatura conferida para enviar.'); return; }
    var semDestino = lista.filter(function(q){ return !emailCliente(q) && !emailEmpresa(q); });
    document.getElementById('modal-root').innerHTML = '<div class="modal-overlay" data-action="close-modal-bg"><div class="modal" data-stop-close style="max-width:600px">' +
      '<button class="modal-close" data-action="close-modal" aria-label="Fechar">✕</button><h2>Enviar ' + lista.length + ' fatura' + (lista.length === 1 ? '' : 's') + ' de ' + escapeHtml(mesFechamento()) + '</h2>' +
      '<p class="hint">Cada fatura vai para a empresa (fatura do cliente, resumo interno e conta da Equatorial) e para o cliente quando ele tem e-mail no cadastro.</p>' +
      '<ul class="fm-envio-lista">' + lista.map(function(q){ var t = total(q); return '<li data-fm-envio="' + escapeHtml(q.id) + '"><span><b>' + textoExibicao(cliente(q).nome) + '</b> · ' + (t !== null ? fmtBRL(t) : '—') + '<br><small>' + escapeHtml(destinos(q)) + '</small></span><span class="fm-envio-st">Na fila</span></li>'; }).join('') + '</ul>' +
      (semDestino.length ? '<p class="fm-alerta">' + semDestino.length + ' fatura(s) sem nenhum e-mail de destino serão puladas.</p>' : '') +
      '<p class="hint" id="fm-envio-status" role="status"></p><div class="btn-row" style="justify-content:flex-end"><button class="btn btn-ghost" data-action="close-modal">Cancelar</button><button class="btn btn-primary" data-action="fm-enviar-confirmar">Enviar agora</button></div></div></div>';
  }
  async function enviarUma(q){
    var para = emailCliente(q), empresa = emailEmpresa(q), c = cliente(q), t = total(q), emp = configDoDocumento(q) || {}, nomeEmp = emp.nomeEmpresa || 'IG Solar';
    if(!para && !empresa) throw new Error('sem e-mail de destino');
    var fatura = await pdfDe(q, 'cliente'), eq = null;
    /* Revisão R1: se a fatura tem PDF da Equatorial guardado e ele não baixa, a fatura não sai incompleta: o erro sobe e ela fica conferida. */
    if(q.importacaoEquatorial && q.importacaoEquatorial.pdfCaminho) eq = await pdfEquatorialParaEnvio(q);
    else { try{ eq = await pdfEquatorialParaEnvio(q); }catch(e){ eq = null; } }
    var anexoFatura = await anexoDe(fatura.blob, fatura.nome), anexoEq = eq ? await anexoDe(eq.blob, eq.nome) : null;
    var registro = { em:new Date().toISOString(), para:para, anexos:[anexoFatura.nomeArquivo].concat(anexoEq ? [anexoEq.nomeArquivo] : []), lote:true, conferidoPor:q.conferencia.por };
    if(para){
      var msg = 'Olá, ' + limparTextoExibicao(c.nome) + '!\n\nSegue em anexo a fatura de ' + (q.referencia || '') + (t !== null ? ', no valor de ' + fmtBRL(t) : '') + (anexoEq ? ', junto com a fatura da Equatorial do mês' : '') + '.' + (c.gerarQrCodePix ? '\nO QR Code do Pix está na própria fatura.' : '') + '\n\nQualquer dúvida, é só responder este e-mail.\n\n' + nomeEmp;
      registro.id = await chamarEnvio({ para:para, assunto:'Fatura ' + (q.referencia || '') + ' — ' + nomeEmp, mensagem:msg, anexos:[anexoFatura].concat(anexoEq ? [anexoEq] : []) });
    }
    if(empresa){
      var interno = await pdfDe(q, 'interno'), anexos = [anexoFatura, await anexoDe(interno.blob, interno.nome)].concat(anexoEq ? [anexoEq] : []);
      var msgEmp = 'Fatura de ' + limparTextoExibicao(c.nome) + ' referente a ' + (q.referencia || '') + (t !== null ? ', no valor de ' + fmtBRL(t) : '') + '.\nConferida por ' + q.conferencia.por + ' em ' + dataHora(q.conferencia.em) + '.\n' +
        (para ? 'Enviada também para ' + para + '.' : 'O cliente não tem e-mail cadastrado: entregue por outro meio (WhatsApp, impresso).') + '\n\nEm anexo: a fatura do cliente, o resumo de uso interno' + (anexoEq ? ' e a fatura da Equatorial do mês.' : '.') + '\n\nIG Base';
      try{ registro.idEmpresa = await chamarEnvio({ para:empresa, assunto:'Fatura ' + (q.referencia || '') + ' — ' + limparTextoExibicao(c.nome) + (para ? ' (enviada ao cliente)' : ' (cliente sem e-mail)'), mensagem:msgEmp, anexos:anexos }); registro.empresa = empresa; registro.anexosEmpresa = anexos.map(function(a){ return a.nomeArquivo; }); if(!para) registro.soEmpresa = true; }
      catch(e){ if(!para) throw e; registro.falhaEmpresa = (e && e.message) || 'erro'; }
    }
    /* Revisão R2: o e-mail saiu mas o histórico não gravou: avisar e parar o lote, para não reenviar. */
    if(!(await gravar(q.id, function(x){ x.envios = (x.envios || []).concat([registro]); return x; }))) registro.naoSalvou = true;
    return registro;
  }
  async function enviarTodas(){
    if(enviando) return; enviando = true;
    var botao = document.querySelector('[data-action="fm-enviar-confirmar"]'), st = document.getElementById('fm-envio-status');
    if(botao){ botao.disabled = true; botao.textContent = 'Enviando…'; }
    travarFechar(true); /* revisão M1: a janela não fecha com e-mails saindo */
    var ok = 0, falhas = 0, parou = false;
    try{
      var itens = Array.prototype.map.call(document.querySelectorAll('[data-fm-envio]'), function(li){ return li.dataset.fmEnvio; });
      for(var i = 0; i < itens.length; i++){
        var q = state.quotes.find(function(x){ return x.id === itens[i]; }), li = document.querySelector('[data-fm-envio="' + itens[i] + '"] .fm-envio-st');
        if(!q || situacao(q) !== 'conferida'){ if(li) li.textContent = 'Pulada (mudou)'; continue; }
        if(li){ li.textContent = 'Enviando…'; }
        if(st) st.textContent = 'Enviando ' + (i + 1) + ' de ' + itens.length + '…';
        var r;
        try{ r = await enviarUma(q); }
        catch(e){ falhas++; if(li){ li.textContent = 'Falhou: ' + ((e && e.message) || 'erro'); li.classList.add('fm-falha'); } continue; }
        ok++;
        if(r.naoSalvou){ parou = true; if(li){ li.textContent = 'E-mail saiu, mas não gravou no histórico'; li.classList.add('fm-falha'); } break; }
        if(li){ li.textContent = r.falhaEmpresa ? 'Cliente ok; empresa falhou' : 'Enviada ✓'; li.classList.add('fm-ok'); }
      }
      if(st) st.textContent = parou ? 'Envio parado: o último e-mail saiu, mas não foi gravado no histórico. Recarregue a página antes de tentar de novo, para não enviar duas vezes.' :
        ok + ' enviada(s)' + (falhas ? ', ' + falhas + ' com falha. As que falharam continuam conferidas para tentar de novo.' : '.');
      if(botao){ botao.textContent = 'Concluído'; }
      redesenharFundo();
    }finally{ enviando = false; travarFechar(false); }
  }
  function travarFechar(sim){
    var raiz = document.getElementById('modal-root'); if(!raiz) return;
    var fundo = raiz.querySelector('.modal-overlay');
    if(fundo){ if(sim){ fundo.dataset.fmTravado = '1'; fundo.removeAttribute('data-action'); } else if(fundo.dataset.fmTravado){ delete fundo.dataset.fmTravado; delete fundo.dataset.alterado; fundo.setAttribute('data-action', 'close-modal-bg'); } }
    raiz.querySelectorAll('[data-action="close-modal"]').forEach(function(b){ b.disabled = sim; });
  }
  function redesenharFundo(){ var el = document.getElementById('tab-content'); if(state.activeTab === 'mes' && el) render(el); renderTabs(); }

  /* Ações vindas do despachante do app.js. Devolve true quando tratou. */
  function acao(action, el){
    var id = el.dataset.id;
    switch(action){
      case 'fm-vista': vista = el.dataset.vista === 'todas' ? 'todas' : 'mes'; redesenhar(); return true;
      case 'fm-conferir': abrirConferir(id); return true;
      case 'fm-confirmar': confirmar(id, el); return true;
      case 'fm-marcar-fora': handleConfirmClick(el, function(){ marcarFora(id, el); }, 'Confirmar: já foi enviada'); return true;
      case 'fm-desmarcar-fora': handleConfirmClick(el, function(){ desmarcarFora(id, el); }, 'Confirmar: desfazer'); return true;
      case 'fm-desfazer': handleConfirmClick(el, function(){ desfazer(id, el); }, 'Confirmar: desfazer'); return true;
      case 'fm-pdf': verPdf(id, el.dataset.modo === 'interno' ? 'interno' : 'cliente', el); return true;
      case 'fm-pdf-eq': abrirFaturaOriginal(id, el); return true;
      case 'fm-enviar-todas': abrirEnviarTodas(); return true;
      case 'fm-enviar-confirmar': enviarTodas(); return true;
      case 'fm-lancar': selectClient(id); return true;
      case 'fm-rec-abrir': abrirRecebida(id, el); return true;
      case 'fm-rec-atualizar': recebidas = null; carregarRecebidas(true); redesenhar(); return true;
      case 'fm-abrir': state.activeTab = 'mes'; renderAll(); return true;
    }
    return false;
  }
  /* Revisão M2: ao sair ou trocar de conta, os filtros da conta anterior não ficam. */
  function limpar(){ vista = 'mes'; filtroCliente = ''; filtroSituacao = ''; recebidas = null; recebidasErro = ''; }
  return { render:render, acao:acao, pendentes:pendentes, limpar:limpar, _teste:{ assinatura:assinatura, situacao:situacao, faturasDoMes:faturasDoMes, checagens:checagens, gravar:gravar, enviarUma:enviarUma, pdfDe:pdfDe, ucDaRecebida:ucDaRecebida, pendentesRecebidas:pendentesRecebidas, definirRecebidas:function(l){ recebidas = l; }, daFatura:daFatura, doRecebido:doRecebido } };
};
