/* Solar Distribution: leitura de fatura e cálculo do rateio. Dados 100% fictícios (repositório público). */
const test=require('node:test');const assert=require('node:assert/strict');
const E=require('../solar-distribution/engine.js');

const fatura=(o={})=>`Classificação: B B1 RESIDENCIAL
Tipo de fornecimento: ${o.fases||'MONOFÁSICO'}
${o.leitura||'01/08/2026 31/08/2026 30 30/09/2026'}
FULANO DE TESTE
CNPJ/CPF: 000.000.001-91
PERDAS DE TRANSFORMAÇÃO / RAMAL: 0% ${o.uc||'9.999.001.012-11'}
SET/2026 R$*********${o.valor||'50,00'} 15/10/2026
${o.scee===false?'':'INFORMAÇÕES DO SCEE: GERAÇÃO CICLO (8/2026) KWH: UC 000999000001299 : 2.000,00, EXCEDENTE RECEBIDO KWH: UC 000999000001299 : 600,00, CRÉDITO RECEBIDO KWH 700,00, SALDO KWH: 1.234,56, SALDO A EXPIRAR EM 30 DIAS KWH: 0,00,'}
${o.rateio||'CADASTRO RATEIO GERAÇÃO: UC 000999000001299 = 30%'}
CONSUMO NÃO COMPENSADO kWh ${o.nc||'30,00'} 1,000000 30,00
MÊS/ANO CONSUMO FATURADO(kWh) DIAS FATURAMENTO
700,00 30 LIDA
600,00 31 MÉDIA
800,00 30 LIDA
99999999-9 ENERGIA ATIVA - KWH ÚNICO 1000 1700 1,000000 700
${o.extra||''}`;

test('fatura de unidade: campos usados no rateio',()=>{const f=E.parseInvoice(fatura());
 assert.equal(f.uc,'9.999.001.012-11');assert.equal(f.fases,'MONO');assert.equal(f.minimo,30);assert.equal(f.leituraAtual,'2026-08-31');assert.equal(f.referencia,'SET/2026');assert.equal(f.valorFatura,50);
 assert.equal(f.consumoMes,700);assert.equal(f.consumoMedio,700);assert.equal(f.naoCompensado,30);assert.equal(f.ehGeradora,false);
 assert.deepEqual(f.scee,{geradoras:[{uc:'9.990.000.012-99',geracaoCiclo:2000,excedenteRecebido:600}],cicloGeracao:'08/2026',ucGeradora:'9.990.000.012-99',geracaoCiclo:2000,excedenteRecebido:600,creditoRecebido:700,saldo:1234.56,saldoExpira30:0,saldoExpira60:null});
 assert.deepEqual(f.rateioCadastrado,[{uc:'9.990.000.012-99',percentual:30}]);assert.deepEqual(f.avisos,[]);});

test('fatura da geradora: geração medida e sem média de consumo',()=>{const f=E.parseInvoice(fatura({fases:'TRIFÁSICO',extra:'99999999-9 ENERGIA GERAÇÃO - KWH ÚNICO 5000 8000 1,000000 3000'}));
 assert.equal(f.ehGeradora,true);assert.equal(f.geracaoMedida,3000);assert.equal(f.consumoMedio,null);assert.equal(f.minimo,100);});

test('não compensado acima do mínimo gera aviso; campo ausente fica vazio (não zero)',()=>{const f=E.parseInvoice(fatura({nc:'250,00'}));assert.match(f.avisos.join(' '),/geração não cobriu/);
 const g=E.parseInvoice('texto qualquer sem fatura');assert.equal(g.uc,null);assert.equal(g.consumoMedio,null);assert.equal(g.naoCompensado,null);assert.ok(g.avisos.length>=2);});

test('UC compara formatos diferentes',()=>{assert.equal(E.ucKey('9.876.543.012-10'),E.ucKey('000987654301210'));assert.equal(E.ucFormat('000987654301210'),'9.876.543.012-10');});

test('porcentagens inteiras sempre fecham o total',()=>{for(const p of [[1,1,1],[1,1,1,1],[7.1,34.8,19.7,17.8,20.5],[0.2,0.2,99.6],[5]]){const r=E.inteiros(p,100);assert.equal(r.reduce((a,b)=>a+b,0),100);assert.ok(r.every(Number.isInteger));}
 assert.deepEqual(E.inteiros([1,1,1,1],100),[25,25,25,25]);});

function cenario(){const d=E.fresh(),u=E.usina('Usina A');Object.assign(u,{kwp:10,fator:100});d.usinas.push(u);
 for(const [n,c] of [['U1',300],['U2',300],['U3',300],['U4',100]]){const x=E.unidade(n);Object.assign(x,{consumoMedio:c,minimo:0,saldo:0,usinas:[u.id]});d.unidades.push(x);}return d;}

test('uma usina: proporcional ao consumo, inteiros, 100%',()=>{const d=cenario(),r=E.calcular(d),f=Object.values(r.usinas[0].final);assert.deepEqual(f,[30,30,30,10]);assert.equal(r.usinas[0].soma,100);assert.equal(r.ok,true);});

test('ajuste manual precisa fechar 100%',()=>{const d=cenario(),[u1,u2]=d.unidades;d.usinas[0].ajustes={[u1.id]:5};let r=E.calcular(d);assert.equal(r.ok,false);assert.equal(r.usinas[0].soma,105);
 d.usinas[0].ajustes={[u1.id]:5,[u2.id]:-5};r=E.calcular(d);assert.equal(r.ok,true);assert.equal(r.usinas[0].final[u1.id],35);assert.equal(r.usinas[0].final[u2.id],25);});

test('reserva da geradora: padrão 0%, opcional',()=>{const d=cenario();assert.equal(E.calcular(d).usinas[0].alvo,100);d.usinas[0].reservaGeradora=10;const r=E.calcular(d);assert.equal(r.usinas[0].alvo,90);assert.equal(r.usinas[0].soma,90);assert.equal(r.ok,true);});

test('várias usinas: a que atende só uma unidade entrega 100% a ela e a outra cobre o resto (caso Silas)',()=>{const d=E.fresh(),a=E.usina('A'),b=E.usina('B');Object.assign(a,{kwp:10,fator:100});Object.assign(b,{kwp:10,fator:100});d.usinas.push(a,b);
 const mk=(n,c,us)=>{const x=E.unidade(n);Object.assign(x,{consumoMedio:c,minimo:30,saldo:0,usinas:us});d.unidades.push(x);return x;};
 const x1=mk('X1',300,[a.id]),x2=mk('X2',300,[a.id]),big=mk('Grande',2000,[a.id,b.id]);
 let r=E.calcular(d),ra=r.usinas[0].final,rb=r.usinas[1].final;assert.equal(r.usinas[0].usinaId,a.id);
 assert.equal(rb[big.id],100);assert.ok(ra[big.id]>0);assert.equal(ra[x1.id],ra[x2.id]);assert.equal(ra[x1.id]+ra[x2.id]+ra[big.id],100);
 d.usinas.reverse();r=E.calcular(d);const rb2=r.usinas.find(u=>u.usinaId===b.id).final,ra2=r.usinas.find(u=>u.usinaId===a.id).final;assert.equal(rb2[big.id],100);assert.equal(ra2[big.id],ra[big.id]);});

test('geradora que consome na hora: só a sobra entra no rateio (produção − injeção + consumo da rede acima do mínimo)',()=>{const u=E.usina('G1');Object.assign(u,{geracaoMeses:[1200],injecao3:634.33,consumoGeradora:345.67,minimoGeradora:30});
 const en=E.energiaUsina(u);assert.equal(Math.round(en.autoconsumo),566);assert.equal(Math.round(en.rede),316);assert.equal(Math.round(en.liquida),319);
 u.injecao3=null;u.injecaoFatura=null;assert.equal(Math.round(E.energiaUsina(u).liquida),884);});

test('alerta quando as usinas não atendem o consumo total',()=>{const d=cenario();d.unidades[0].consumoMedio=2000;const r=E.calcular(d);assert.ok(r.deficit>0);assert.match(r.alertas.map(a=>a.texto).join(' '),/não atendem/);});

test('geração: média dos últimos 3 meses (ou dos meses existentes); sem meses usa potência × fator',()=>{const d=cenario(),u=d.usinas[0];
 assert.equal(E.fonteGeracao(u),'media3');assert.equal(E.energiaUsina(u).bruta,1000);assert.equal(E.energiaUsina(u).fonte,'estimada');
 u.geracaoMeses=[1200,null,null];assert.equal(E.energiaUsina(u).bruta,1200);assert.equal(E.energiaUsina(u).meses,1);
 u.geracaoMeses=[1200,1100,1300];assert.equal(E.energiaUsina(u).bruta,1200);assert.equal(E.energiaUsina(u).meses,3);assert.equal(E.energiaUsina(u).origem,'real');
 u.fonteGeracao='estimada';assert.equal(E.energiaUsina(u).bruta,1000);
 u.fonteGeracao='fatura';u.injecaoFatura=639;assert.equal(E.energiaUsina(u).bruta,639);u.injecao3=634.33;u.meses3=3;assert.equal(E.energiaUsina(u).bruta,634.33);
 const antigo=E.usina('Antiga');delete antigo.geracaoMeses;Object.assign(antigo,{kwp:10,fonteGeracao:'solaredge',geracaoReal:900});assert.equal(E.energiaUsina(antigo).bruta,900);
 const velho=E.usina('Velha');delete velho.fonteGeracao;delete velho.geracaoMeses;Object.assign(velho,{kwp:10,usarGeracaoReal:true,geracaoReal:800});assert.equal(E.energiaUsina(velho).bruta,800);});

test('fatura da geradora: meses de consumo da rede e injeção, média dos últimos 3',()=>{const f=E.parseInvoice(fatura({extra:'99999999-9 ENERGIA GERAÇÃO - KWH ÚNICO 5000 5639 1,000000 639'}).replace('MÊS/ANO CONSUMO FATURADO(kWh) DIAS FATURAMENTO\n700,00 30 LIDA\n600,00 31 MÉDIA\n800,00 30 LIDA','MÊS/ANO CONSUMO FATURADO(kWh) DIAS FATURAMENTO\n329,92\n669,92\n400,00\n639,00 31 LIDA\n303,00\n697,00 29 LIDA\n334,00 31 LIDA\n567,00\n365,00\n571,00 31 LIDA\nTOTAL 10,00'));
 assert.equal(f.ehGeradora,true);assert.equal(f.historicoGeradora.length,4);assert.deepEqual(f.historicoGeradora[2],{consumo:334,injecao:567});assert.equal(f.injecao3,634.33);assert.equal(f.consumoRede3,345.67);assert.equal(f.meses3,3);assert.equal(f.mediaInjecaoImpressa,669.92);});

test('não compensado acima do mínimo da fase sugere ampliação',()=>{const d=cenario(),un=d.unidades[0];un.minimo=50;un.naoCompensado=165;const a=E.calcular(d).alertas.find(x=>x.unidadeId===un.id&&x.ampliacao);
 assert.ok(a);assert.equal(a.ampliacao.kwh,115);assert.equal(a.ampliacao.kwp,1.15);assert.match(a.texto,/cerca de \d+,\d kWp/);assert.doesNotMatch(a.texto,/placa/);
 un.naoCompensado=50;assert.equal(E.calcular(d).alertas.some(x=>x.unidadeId===un.id&&x.ampliacao),false);});

test('consumo da geradora acima do mínimo sai da geração para rateio',()=>{const d=cenario(),u=d.usinas[0];
 u.consumoGeradora=64;u.minimoGeradora=100;assert.equal(E.energiaUsina(u).liquida,1000);
 u.consumoGeradora=300;assert.equal(E.energiaUsina(u).liquida,800);u.minimoGeradora=null;assert.equal(E.energiaUsina(u).liquida,700);});

test('o mínimo da unidade nunca é compensado: mínimo 100 e consumo 200 → precisa de 100; o rateio segue essa necessidade',()=>{const un=E.unidade('X');Object.assign(un,{consumoMedio:200,minimo:100});assert.equal(E.necessidade(un),100);
 un.consumoMedio=80;assert.equal(E.necessidade(un),0);un.consumoMedio=null;assert.equal(E.necessidade(un),0);
 const d=cenario();d.unidades.forEach(x=>x.minimo=100);const r=E.calcular(d),f=Object.values(r.usinas[0].final);assert.deepEqual([...f].sort((a,b)=>a-b),[1,33,33,33]);assert.equal(f[3],1);assert.equal(Math.round(r.totalConsumo),600);});

test('fator editável muda a geração e a sugestão de ampliação',()=>{const d=cenario(),u=d.usinas[0];u.fator=130;assert.equal(E.energiaUsina(u).bruta,1300);
 const un=d.unidades[0];un.minimo=30;un.naoCompensado=160;const a=E.calcular(d).alertas.find(x=>x.ampliacao);assert.equal(a.ampliacao.kwp,1);});

test('modo homogêneo (padrão) × prioritário quando falta energia',()=>{const d=cenario();const [a,b,c,e]=d.unidades;a.consumoMedio=1000;a.prioritaria=true;
 assert.equal(E.modo(d),'homogenea');let r=E.calcular(d),f=r.usinas[0].final;assert.equal(f[a.id],59);assert.equal(r.usinas[0].soma,100);
 d.modo='prioritaria';r=E.calcular(d);f=r.usinas[0].final;assert.equal(f[a.id],97);assert.equal(f[b.id],1);assert.equal(r.usinas[0].soma,100);
 a.consumoMedio=600;r=E.calcular(d);f=r.usinas[0].final;assert.equal(f[a.id],60);assert.equal(f[b.id]+f[c.id]+f[e.id],40);assert.equal(f[b.id],f[c.id]);assert.ok(f[e.id]<f[b.id]);});

test('ampliação só em kWp: nunca sugere placas nem inversores (dimensionamento é do instalador)',()=>{const d=cenario(),un=d.unidades[0];un.minimo=30;un.naoCompensado=130;d.unidades[1].consumoMedio=5000;
 const c=E.calcular(d),al=c.alertas.filter(x=>x.ampliacao||x.sistema);assert.ok(al.length>=2);for(const a of al){assert.match(a.texto,/kWp/);assert.doesNotMatch(a.texto,/placa|inversor|painel|m[óo]dulo/i);}
 const a=al.find(x=>x.ampliacao);assert.deepEqual(Object.keys(a.ampliacao).sort(),['kwh','kwp']);});

test('fatura com UC ao lado do CEP, rateio quebrado em duas linhas e duas geradoras no SCEE',()=>{const f=E.parseInvoice(`Tipo de fornecimento: MONOFÁSICO
04/08/2026 02/09/2026 29 02/10/2026
FULANO DE TESTE
CNPJ/CPF: 000.000.001-91
CEP: 74000000 GOIANIA GO BRASIL 999.888.012-77
PERDAS DE TRANSFORMAÇÃO / RAMAL: 0%
SET/2026 R$*********100,00 10/10/2026
INFORMAÇÕES DO SCEE: GERAÇÃO CICLO (9/2026) KWH: UC 000999000001299 : 269,00, UC 000888000001288 : 188,00, EXCEDENTE RECEBIDO KWH: UC 000999000001299 : 134,50, UC 000888000001288 : 178,60, CRÉDITO RECEBIDO KWH 313,10, SALDO KWH: 0,00, CADASTRO
RATEIO GERAÇÃO: UC 000888000001288 = 95%
PERÍODO DE REFERÊNCIA DA APURAÇÃO
CONSUMO NÃO COMPENSADO kWh 182,35 1,0 182,35`);
 assert.equal(f.uc,'999.888.012-77');assert.deepEqual(f.rateioCadastrado,[{uc:'8.880.000.012-88',percentual:95}]);
 assert.deepEqual(f.scee.geradoras,[{uc:'9.990.000.012-99',geracaoCiclo:269,excedenteRecebido:134.5},{uc:'8.880.000.012-88',geracaoCiclo:188,excedenteRecebido:178.6}]);});

test('saldo que vence em 30/60 dias gera aviso',()=>{const d=cenario(),un=d.unidades[1];un.saldoExpira30=120;un.saldoExpira60=80;const a=E.calcular(d).alertas.find(x=>x.unidadeId===un.id&&/vencem/.test(x.texto));assert.ok(a);assert.match(a.texto,/200 kWh/);
 un.saldoExpira30=0;un.saldoExpira60=null;assert.equal(E.calcular(d).alertas.some(x=>x.unidadeId===un.id&&/vencem/.test(x.texto)),false);
 const f=E.parseInvoice(fatura());assert.equal(f.scee.saldoExpira30,0);});

test('dois clientes na mesma conta: a falta é avisada por sistema, sem somar os dois',()=>{const d=cenario();d.unidades[0].consumoMedio=2000;
 const b=E.usina('Outro cliente');Object.assign(b,{kwp:10,fator:100});d.usinas.push(b);const x=E.unidade('Casa sobrando');Object.assign(x,{consumoMedio:200,minimo:30,saldo:0,usinas:[b.id]});d.unidades.push(x);
 const r=E.calcular(d);assert.equal(r.sistemas.length,2);const al=r.alertas.filter(a=>/não atendem/.test(a.texto));assert.equal(al.length,1);assert.match(al[0].texto,/^Sistema Usina A:/);assert.match(al[0].texto,/faltam 1\.700 kWh/);
 assert.equal(Math.round(r.deficit),1700);});

test('saldo dura saldo ÷ (consumo médio − mínimo) meses; fatura traz classe, endereço, CEP e cidade',()=>{const d=cenario(),un=d.unidades[3];un.saldo=1283;un.consumoMedio=129;un.minimo=30;const u=E.calcular(d).unidades.find(x=>x.id===un.id);assert.equal(Math.round(u.meses*10)/10,13);
 un.saldo=0;assert.equal(E.calcular(d).unidades.find(x=>x.id===un.id).meses,null);
 const f=E.parseInvoice(fatura().replace('CNPJ/CPF: 000.000.001-91','CNPJ/CPF: 000.000.001-91\nRUA 03, Q. 8, L. 1, S/N\nSETOR SANTO ANTONIO\nCEP: 76520000 NOVA CRIXAS GO BRASIL NOTA FISCAL Nº 1'));
 assert.equal(f.classe,'B B1 RESIDENCIAL');assert.equal(f.endereco,'RUA 03, Q. 8, L. 1, S/N');assert.equal(f.bairro,'SETOR SANTO ANTONIO');assert.equal(f.cep,'76520-000');assert.equal(f.cidade,'NOVA CRIXAS');});

test('com saldo: unidade com saldo para mais de 3 meses fica com 1%; as demais pelo consumo; sempre inteiros (exemplo do usuário 49/49/1/1)',()=>{const d=cenario();const [a,b,c,e]=d.unidades;
 [a,b,c,e].forEach(u=>{u.consumoMedio=2500;u.minimo=0;});d.usinas[0].kwp=100;c.saldo=8000;e.saldo=7600;
 let f=E.calcular(d).usinas[0].final;assert.deepEqual([a,b,c,e].map(u=>f[u.id]),[25,25,25,25]);
 d.considerarSaldo=true;assert.equal(E.coberta(c,d),true);assert.equal(E.coberta(e,d),true);
 f=E.calcular(d).usinas[0].final;assert.deepEqual([a,b,c,e].map(u=>f[u.id]),[49,49,1,1]);assert.ok(Object.values(f).every(Number.isInteger));
 e.saldo=7000;assert.equal(E.coberta(e,d),false);f=E.calcular(d).usinas[0].final;assert.equal(f[c.id],1);assert.equal(f[e.id],f[a.id]);});

test('mínimo vazio usa o da fase em todo o cálculo; classe sem traço sobrando no fim',()=>{const d=cenario(),un=d.unidades[3];Object.assign(un,{minimo:null,fases:'MONO',consumoMedio:130,saldo:200});
 assert.equal(E.necessidade(un),100);assert.equal(E.calcular(d).unidades.find(x=>x.id===un.id).uso,100);
 const f=E.parseInvoice(fatura().replace('Classificação: B B1 RESIDENCIAL','Classificação: B B3 COMERCIAL OU SERVIÇOS E OUTRAS ATIVIDADES -'));assert.equal(f.classe,'B B3 COMERCIAL OU SERVIÇOS E OUTRAS ATIVIDADES');});

test('mínimo de 1% para toda unidade, em qualquer modo; ajuste abaixo de 1% é erro',()=>{const d=cenario();const [a,b,c,e]=d.unidades;e.consumoMedio=0;
 let r=E.calcular(d);assert.equal(r.usinas[0].final[e.id],1);assert.equal(r.usinas[0].soma,100);
 d.modo='prioritaria';a.prioritaria=true;a.consumoMedio=5000;r=E.calcular(d);assert.ok(Object.values(r.usinas[0].final).every(v=>v>=1));assert.equal(r.usinas[0].soma,100);
 d.modo='homogenea';a.prioritaria=false;a.consumoMedio=300;e.consumoMedio=100;d.usinas[0].ajustes={[e.id]:-10,[a.id]:10};r=E.calcular(d);assert.equal(r.ok,false);assert.match(r.alertas.map(x=>x.texto).join(' '),/pelo menos 1%/);});

test('clientes: dados antigos são agrupados pelo CPF/CNPJ do titular; organizar de novo dá o mesmo resultado',()=>{const d=E.fresh(),a=E.usina('A'),b=E.usina('B'),c=E.usina('Outro');
 Object.assign(a,{documento:'000.000.001-91',titular:'FULANO'});Object.assign(b,{documento:'00000000191'});Object.assign(c,{documento:'11.111.111/0001-11',titular:'EMPRESA X'});d.usinas.push(a,b,c);
 const u1=E.unidade('U1');u1.usinas=[a.id];const u2=E.unidade('U2');u2.usinas=[c.id];const solta=E.unidade('Solta');solta.documento='000.000.001-91';d.unidades.push(u1,u2,solta);delete d.clientes;
 assert.equal(E.organizarClientes(d),true);assert.equal(d.clientes.length,2);assert.equal(a.clienteId,b.clienteId);assert.notEqual(a.clienteId,c.clienteId);
 assert.equal(u1.clienteId,a.clienteId);assert.equal(u2.clienteId,c.clienteId);assert.equal(solta.clienteId,a.clienteId);assert.equal(d.clientes.find(x=>x.id===a.clienteId).nome,'FULANO');
 const ids=d.clientes.map(x=>x.id);assert.equal(E.organizarClientes(d),false);assert.deepEqual(d.clientes.map(x=>x.id),ids);
 const it=E.itensCliente(d,a.clienteId);assert.deepEqual(it.usinas.map(u=>u.nome),['A','B']);assert.deepEqual(it.unidades.map(u=>u.nome).sort(),['Solta','U1']);});

test('pendências do cliente na ordem: geração, ligações, consumo, 100%, contato; vazia quando pronto',()=>{const d=cenario();E.organizarClientes(d);const id=d.clientes[0].id,us=d.usinas[0];
 assert.deepEqual(E.pendencias(d,E.calcular(d),id).map(p=>p.etapa),['formulario']);us.telefone='(62) 90000-0000';
 assert.deepEqual(E.pendencias(d,E.calcular(d),id),[]);
 us.kwp=null;let p=E.pendencias(d,E.calcular(d),id);assert.equal(p[0].etapa,'geracao');assert.equal(p[0].usinaId,us.id);us.kwp=10;
 d.unidades[0].usinas=[];d.unidades[1].consumoMedio=null;p=E.pendencias(d,E.calcular(d),id);assert.deepEqual(p.map(x=>x.etapa),['ligacoes','dados']);d.unidades[0].usinas=[us.id];d.unidades[1].consumoMedio=300;
 us.ajustes={[d.unidades[0].id]:5};p=E.pendencias(d,E.calcular(d),id);assert.equal(p.length,1);assert.equal(p[0].etapa,'ajuste');assert.match(p[0].texto,/105%/);});

test('resumo do cliente: só as usinas, unidades e falta dele (dois clientes na mesma conta)',()=>{const d=cenario();d.unidades[0].consumoMedio=2000;
 const b=E.usina('Outro cliente');Object.assign(b,{kwp:10,fator:100,documento:'22.222.222/0001-22'});d.usinas.push(b);const x=E.unidade('Casa sobrando');Object.assign(x,{consumoMedio:200,minimo:30,saldo:0,usinas:[b.id]});d.unidades.push(x);
 E.organizarClientes(d);const c=E.calcular(d),[ca,cb]=[d.usinas[0].clienteId,b.clienteId];assert.notEqual(ca,cb);
 const ra=E.resumoCliente(d,c,ca),rb=E.resumoCliente(d,c,cb);assert.equal(ra.unidades.length,4);assert.equal(rb.unidades.length,1);assert.equal(Math.round(ra.deficit),1700);assert.equal(rb.deficit,0);assert.equal(rb.ok,true);
 assert.ok(ra.alertas.some(a=>/não atendem/.test(a.texto)));assert.equal(rb.alertas.some(a=>/não atendem/.test(a.texto)),false);});

test('classificação GD lida da fatura: da própria geradora e de cada usina que manda crédito à unidade',()=>{
 const un=E.parseInvoice(fatura({extra:'INJEÇÃO SCEE - UC 000296554301272 - GD I kWh 178,60 0,787589 -140,66\nINJEÇÃO SCEE - UC 000318790201259 - GD II kWh 337,05 0,787589 -265,46'}));
 assert.deepEqual(un.gdUsinas,[{uc:'2.965.543.012-72',gd:'GD1'},{uc:'3.187.902.012-59',gd:'GD2'}]);assert.equal(un.gd,null);
 const ger=E.parseInvoice(fatura({extra:'99999999-9 ENERGIA GERAÇÃO - KWH ÚNICO 5000 5639 1,000000 639\nINJEÇÃO SCEE - GD I kWh 370,00 0,787589 -291,41'}));assert.equal(ger.gd,'GD1');
 const d=E.fresh(),a=E.usina('A'),b=E.usina('B');a.gd='GD1';d.usinas.push(a,b);const x=E.unidade('X');x.usinas=[a.id,b.id];
 assert.deepEqual(E.gdUnidade(d,x).map(g=>g.gd),['GD1',null]);assert.equal(E.gdNome('III'),'GD3');});

test('consumo médio igual ao impresso na fatura: entram todos os meses, inclusive MÍNIMO',()=>{const f=E.parseInvoice(fatura().replace('MÊS/ANO CONSUMO FATURADO(kWh) DIAS FATURAMENTO\n700,00 30 LIDA\n600,00 31 MÉDIA\n800,00 30 LIDA','MÊS/ANO CONSUMO FATURADO(kWh) DIAS FATURAMENTO\n100,00 30 LIDA\n23,00 31 MÍNIMO\n130,00 30 MÉDIA'));
 assert.equal(f.consumoMedio,84.33);});

test('período da geradora: 3 meses (padrão) ou 13 meses (média impressa); sem as médias de 13, usa 3',()=>{const u=E.usina('G1');Object.assign(u,{geracaoMeses:[1200],injecao3:634.33,consumoGeradora:345.67,minimoGeradora:30});
 assert.equal(Math.round(E.energiaUsina(u).liquida),319);assert.equal(E.energiaUsina(u,13).periodoUsado,3);assert.equal(Math.round(E.energiaUsina(u,13).liquida),319);
 Object.assign(u,{mediaInjecao13:669.92,mediaRede13:329.92});const e=E.energiaUsina(u,13);assert.equal(e.periodoUsado,13);assert.equal(Math.round(e.liquida),370);
 const d=E.fresh();assert.equal(E.periodoGeradora(d),3);d.periodoGeradora=13;assert.equal(E.periodoGeradora(d),13);d.periodoGeradora='13';assert.equal(E.periodoGeradora(d),13);
 const f=E.parseInvoice(fatura({extra:'99999999-9 ENERGIA GERAÇÃO - KWH ÚNICO 5000 5639 1,000000 639'}).replace('MÊS/ANO CONSUMO FATURADO(kWh) DIAS FATURAMENTO\n700,00 30 LIDA\n600,00 31 MÉDIA\n800,00 30 LIDA','MÊS/ANO CONSUMO FATURADO(kWh) DIAS FATURAMENTO\n329,92\n669,92\n400,00\n639,00 31 LIDA\n303,00\n697,00 29 LIDA\nTOTAL 10,00'));
 assert.equal(f.mediaInjecaoImpressa,669.92);assert.equal(f.mediaConsumoImpressa,329.92);});

test('ajuste de consumo: média da fatura + ajuste (ex.: 2 ares novos) entra no rateio, na falta e no saldo; vazio não muda nada',()=>{const d=cenario(),un=d.unidades[0];un.minimo=30;
 const antes=E.calcular(d);assert.equal(E.consumoConsiderado(un),300);assert.equal(E.necessidade(un,d),270);
 un.consumoAjuste=334;un.consumoAjusteMotivo='2 ares novos';assert.equal(E.consumoConsiderado(un),634);assert.equal(E.necessidade(un,d),604);
 const c=E.calcular(d);assert.ok(c.usinas[0].final[un.id]>antes.usinas[0].final[un.id]);assert.equal(c.unidades.find(x=>x.id===un.id).uso,604);
 un.consumoAjuste=-500;assert.equal(E.consumoConsiderado(un),0);assert.equal(E.necessidade(un,d),0);
 un.consumoMedio=null;assert.equal(E.consumoConsiderado(un),null);});

test('unidade fora do rateio sai do cálculo e o pedido à Equatorial separa exclusão de inclusão/alteração (caso fictício no modelo do usuário)',()=>{
 const d=E.fresh(),us=E.usina('Usina');us.uc='9.999.000.012-99';us.geracaoMeses=[1000,null,null];us.fonteGeracao='media3';d.usinas.push(us);
 const mk=(nome,uc,consumo,atual)=>{const u=E.unidade(nome);Object.assign(u,{uc,fases:'MONO',minimo:30,consumoMedio:consumo,usinas:[us.id],fatura:{rateioCadastrado:atual===null?[]:[{uc:'9.999.000.012-99',percentual:atual}]}});d.unidades.push(u);return u;};
 const casa=mk('Casa','9.999.001.012-01',330,20),antiga=mk('Loja antiga','9.999.002.012-02',1030,80),nova=mk('Loja nova','9.999.003.012-03',130,null);
 let c=E.calcular(d),r=c.usinas[0];
 assert.equal(Object.keys(r.final).length,3);
 antiga.foraDoRateio=true;c=E.calcular(d);r=c.usinas[0];
 assert.deepEqual(Object.keys(r.final).sort(),[casa.id,nova.id].sort(),'loja antiga não entra no rateio');
 assert.equal(r.soma,100);assert.equal(r.final[casa.id],75);assert.equal(r.final[nova.id],25);
 assert.ok(!c.alertas.some(a=>a.unidadeId===antiga.id),'unidade fora do rateio não gera avisos de falta');
 const p=E.pedidoEquatorial(d,c,us.id);
 assert.equal(p.inclusao,true,'loja nova não tem % hoje: inclusão');assert.equal(p.alteracao,true,'casa muda de 20% para 75%: alteração');
 assert.deepEqual(p.exclusoes.map(x=>[x.nome,x.percentual]),[['Loja antiga',80]],'exclusão leva o % de hoje');
 antiga.foraDoRateio=false;c=E.calcular(d);assert.equal(E.pedidoEquatorial(d,c,us.id).exclusoes.length,0,'voltar ao rateio desfaz a exclusão');});

test('conferência da leitura: mês do lançamento, mês diferente, incompleta, mais antiga e UC repetida',()=>{
 assert.equal(E.mesRef('NOV/2026'),202611);assert.equal(E.mesRef(null),null);assert.equal(E.mesRef('XYZ/2026'),null);assert.equal(E.mesTexto(202601),'JAN/2026');
 const u=(uc,ref,o={})=>({f:Object.assign({uc,referencia:ref,consumoMedio:300,fases:'MONO'},o),ehGeradora:false});
 const a=u('1.000.001.012-11','NOV/2026'),b=u('1.000.002.012-11','NOV/2026'),c=u('1.000.003.012-11','OUT/2026'),g={f:{uc:'9.000.001.012-11',referencia:'NOV/2026',geracaoMedida:1000},ehGeradora:true};
 let r=E.conferirLeitura([a,b,c,g],()=>null);assert.equal(r.mes,202611);assert.deepEqual(r.itens.map(x=>x.problemas.length),[0,0,1,0]);assert.match(r.itens[2].problemas[0],/OUT\/2026.*NOV\/2026/);
 /* empate: vale o mês mais recente */
 r=E.conferirLeitura([u('1','OUT/2026'),u('2','NOV/2026')],()=>null);assert.equal(r.mes,202611);
 /* leitura incompleta: sem mês e sem consumo médio; geradora sem energia injetada */
 r=E.conferirLeitura([a,u('1.000.009.012-11',null,{consumoMedio:null}),{f:{uc:'9',referencia:'NOV/2026',geracaoMedida:null},ehGeradora:true}],()=>null);
 assert.match(r.itens[1].problemas[0],/mês da fatura, consumo médio/);assert.match(r.itens[2].problemas[0],/energia injetada/);
 /* mais antiga que a já aplicada na UC */
 r=E.conferirLeitura([a],uc=>uc==='1.000.001.012-11'?'DEZ/2026':null);assert.match(r.itens[0].problemas.join(' '),/Mais antiga.*DEZ\/2026/);
 /* mesma UC duas vezes marcada: duplicada; desmarcada a antiga, só ela fica com o aviso de mês */
 const a2=u('1.000.001.012-11','OUT/2026');r=E.conferirLeitura([a,b,a2],()=>null,[a,b,a2]);assert.deepEqual(r.itens.map(x=>x.duplicada),[true,false,true]);
 r=E.conferirLeitura([a,b,a2],()=>null,[a,b]);assert.deepEqual(r.itens.map(x=>x.duplicada),[false,false,false]);assert.equal(r.itens[2].problemas.length,1);});
test('1.10.99: geradora que consome mais do que gera entra no que falta (caso real de 18/12, média de 13 meses)',()=>{const d=E.fresh();d.periodoGeradora=13;
 const u=E.usina('G');Object.assign(u,{geracaoMeses:[3150],fonteGeracao:'media3',mediaInjecao13:95.69,mediaRede13:1761.23,injecao3:69.33,consumoGeradora:2311.33,minimoGeradora:100});d.usinas.push(u);
 const x=E.unidade('U');Object.assign(x,{consumoMedio:225,minimo:100,saldo:0,usinas:[u.id]});d.unidades.push(x);
 const en=E.energiaUsina(u,13);assert.equal(Math.round(en.autoconsumo),3054);assert.equal(Math.round(en.rede),1661);assert.equal(en.liquida,0);assert.equal(Math.round(en.faltaGeradora),1566);
 const r=E.calcular(d);assert.equal(Math.round(r.deficit),1691);const al=r.alertas.find(a=>/não atendem/.test(a.texto));assert.match(al.texto,/125 das unidades e 1\.?566 da própria geradora/);
 /* geradora com sobra: nada muda */
 u.geracaoMeses=[6000];u.mediaInjecao13=4000;const r2=E.calcular(d);assert.equal(E.energiaUsina(u,13).faltaGeradora,0);assert.ok(r2.deficit<=0.5);});

test('1.10.100: geração de 1 ou 2 meses usa a injeção e a rede dos mesmos meses da fatura (3 ou 13 meses)',()=>{const u=E.usina('G');
 Object.assign(u,{geracaoMeses:[3150],fonteGeracao:'media3',mediaInjecao13:95.69,mediaRede13:1761.23,injecao3:69.33,consumoGeradora:2311.33,minimoGeradora:100,
  historicoGeradora:[{consumo:900,injecao:150},{consumo:2500,injecao:40},{consumo:3534,injecao:18}]});
 for(const p of [3,13]){const en=E.energiaUsina(u,p);assert.equal(en.alinhado,1);assert.equal(en.injecao,150);assert.equal(en.consumoRede,900);assert.equal(en.autoconsumo,3000);assert.equal(en.rede,800);assert.equal(en.faltaGeradora,650);}
 u.geracaoMeses=[3150,3050];let en=E.energiaUsina(u,13);assert.equal(en.alinhado,2);assert.equal(en.injecao,95);assert.equal(en.consumoRede,1700);assert.equal(en.bruta,3100);
 /* 3 meses: nada muda (média de 3 ou de 13, como antes) */
 u.geracaoMeses=[3150,3050,2950];en=E.energiaUsina(u,13);assert.equal(en.alinhado,null);assert.equal(en.injecao,95.69);assert.equal(E.energiaUsina(u,3).injecao,69.33);
 /* usina lançada antes, sem os meses guardados: fica a média e avisa */
 u.geracaoMeses=[3150];delete u.historicoGeradora;en=E.energiaUsina(u,13);assert.equal(en.alinhado,null);assert.equal(en.semMesesFatura,true);assert.equal(en.injecao,95.69);
 /* fonte "fatura" e estimada: não se aplica */
 u.historicoGeradora=[{consumo:900,injecao:150}];u.fonteGeracao='fatura';assert.equal(E.energiaUsina(u,3).alinhado,null);});

test('1.10.100 (revisão R2): sobra de uma usina não esconde a falta da outra geradora; falta = unidades + geradora',()=>{const d=E.fresh();
 const g1=E.usina('G1');Object.assign(g1,{geracaoMeses:[1000],fonteGeracao:'media3',injecao3:0,consumoGeradora:1500,minimoGeradora:0});
 const g2=E.usina('G2');Object.assign(g2,{geracaoMeses:[2000],fonteGeracao:'media3',injecao3:2000,consumoGeradora:0,minimoGeradora:0});d.usinas.push(g1,g2);
 const x=E.unidade('U');Object.assign(x,{consumoMedio:1100,minimo:100,saldo:0,usinas:[g1.id,g2.id]});d.unidades.push(x);
 const r=E.calcular(d),s=r.sistemas[0];assert.equal(s.faltaUnidades,0);assert.equal(Math.round(s.faltaGeradora),1500);assert.equal(Math.round(s.deficit),1500);
 assert.match(r.alertas.find(a=>/não atendem/.test(a.texto)).texto,/faltam 1\.?500 kWh\/mês \(0 das unidades e 1\.?500 da própria geradora/);});

test('1.10.100 (Iogo, M2): geração nova empurra os meses antigos; fatura do mesmo mês só troca o mais recente',()=>{
 assert.deepEqual(E.empurrarGeracao([3000,2900,2800],3150,false),[3150,3000,2900]);
 assert.deepEqual(E.empurrarGeracao([3000,2900,2800],3150,true),[3150,2900,2800]);
 assert.deepEqual(E.empurrarGeracao([null,null,null],3150,false),[3150,null,null]);
 assert.deepEqual(E.empurrarGeracao(undefined,3150,false),[3150,null,null]);
 assert.deepEqual(E.empurrarGeracao([3000],3150,false),[3150,3000,null]);});

test('1.10.101: base do consumo por cliente (mês da fatura, 3, 6 ou 13 meses) nas unidades e na geradora',()=>{const d=E.fresh();const cli=E.cliente('C');d.clientes=[cli];
 const u=E.usina('G');Object.assign(u,{clienteId:cli.id,geracaoMeses:[3150,3000,2900],fonteGeracao:'media3',mediaInjecao13:95.69,mediaRede13:1761.23,injecao3:69.33,consumoGeradora:2311.33,minimoGeradora:100,
  historicoGeradora:[{consumo:2240,injecao:79},{consumo:2500,injecao:60},{consumo:2194,injecao:69},{consumo:1000,injecao:200},{consumo:1000,injecao:200},{consumo:1000,injecao:200}]});d.usinas.push(u);
 const x=E.unidade('U');Object.assign(x,{clienteId:cli.id,consumoMedio:225,consumoMes:648,historicoConsumo:[648,300,200,100,100,100,100],minimo:100,saldo:0,usinas:[u.id]});d.unidades.push(x);
 /* sem escolha: como antes (unidade pela média da fatura, geradora pelo período da conta) */
 assert.equal(E.baseCliente(d,cli.id),null);assert.equal(E.consumoConsiderado(x,d),225);assert.equal(E.periodoUsina(d,u),3);
 cli.baseConsumo='mes';assert.equal(E.consumoConsiderado(x,d),648);assert.equal(E.necessidade(x,d),548);assert.equal(E.periodoUsina(d,u),1);
 let en=E.energiaUsina(u,E.periodoUsina(d,u));assert.equal(en.bruta,3150);assert.equal(en.injecao,79);assert.equal(en.consumoRede,2240);assert.equal(en.periodoUsado,1);
 let r=E.calcular(d);assert.equal(Math.round(r.deficit),548+Math.round(3150-79+2140-3150));
 cli.baseConsumo='3';assert.equal(E.consumoConsiderado(x,d),round(1148/3));en=E.energiaUsina(u,3);assert.equal(en.bruta,(3150+3000+2900)/3);
 cli.baseConsumo='6';assert.equal(E.consumoConsiderado(x,d),round(1448/6));en=E.energiaUsina(u,E.periodoUsina(d,u));assert.equal(en.periodoUsado,6);assert.equal(en.injecao,round(808/6));
 cli.baseConsumo='13';assert.equal(E.consumoConsiderado(x,d),225);assert.equal(E.energiaUsina(u,E.periodoUsina(d,u)).injecao,95.69);
 /* fatura lançada antes, sem os meses: usa a média da fatura e avisa */
 cli.baseConsumo='3';delete x.historicoConsumo;const nb=E.consumoNaBase(x,'3');assert.equal(nb.valor,225);assert.equal(nb.semDados,true);
 /* ajuste manual continua somando sobre a base */
 cli.baseConsumo='mes';x.consumoAjuste=-48;assert.equal(E.consumoConsiderado(x,d),600);});
function round(v){return Math.round(v*100)/100;}

test('1.10.101: o saldo projetado de cada unidade usa a base do cliente (consumo do mês)',()=>{const d=E.fresh();const cli=E.cliente('C');cli.baseConsumo='mes';d.clientes=[cli];
 const u=E.usina('G');Object.assign(u,{clienteId:cli.id,geracaoMeses:[1000],fonteGeracao:'media3',minimoGeradora:0});d.usinas.push(u);
 const x=E.unidade('U');Object.assign(x,{clienteId:cli.id,consumoMedio:225,consumoMes:648,minimo:100,saldo:0,usinas:[u.id]});d.unidades.push(x);
 const r=E.calcular(d),pu=r.unidades.find(z=>z.id===x.id);assert.equal(pu.consumo,648);assert.equal(Math.round(pu.projetado),1000-548);});

test('revisão M1: unidade só com o consumo do mês (base mês) não fica pendente de consumo',()=>{const d=E.fresh();const cli=E.cliente('C');cli.baseConsumo='mes';d.clientes=[cli];
 const u=E.usina('G');Object.assign(u,{clienteId:cli.id,geracaoMeses:[1000],fonteGeracao:'media3',minimoGeradora:0});d.usinas.push(u);
 const x=E.unidade('U');Object.assign(x,{clienteId:cli.id,consumoMedio:null,consumoMes:400,minimo:100,usinas:[u.id]});d.unidades.push(x);
 assert.ok(!E.resumoCliente(d,E.calcular(d),cli.id).pendencias.some(p=>p.etapa==='dados'&&p.unidadeId===x.id));
 cli.baseConsumo="13";assert.ok(E.resumoCliente(d,E.calcular(d),cli.id).pendencias.some(p=>p.etapa==='dados'&&p.unidadeId===x.id));});

test('1.10.105: usina antiga sem fonte escolhida usa a geração real; sem leitura estima por kWp × fator', () => {
  const E = require('../solar-distribution/engine.js');
  assert.equal(E.fonteGeracao({ geracaoMeses: [900, 1000, 1100] }), 'media3');
  assert.equal(E.fonteGeracao({ fonteGeracao: 'estimada', geracaoMeses: [900] }), 'estimada', 'escolha explícita fica');
  const real = E.energiaUsina({ kwp: 10, fator: 115, geracaoMeses: [900, 1000, 1100] });
  assert.equal(real.fonte, 'media3');
  assert.deepEqual(real, E.energiaUsina({ kwp: 10, fator: 115, fonteGeracao: 'media3', geracaoMeses: [900, 1000, 1100] }));
  const sem = E.energiaUsina({ kwp: 10, fator: 115 });
  assert.equal(sem.fonte, 'estimada');
});
