#!/usr/bin/env node
/* Auditor de operabilidade por agente de IA — Projeto AGENTE-READY
 * Roda onde a rede e aberta (sua maquina, n8n, edge function).
 *
 *   node tools/auditor.cjs <arquivo.html> [url]   -> audita HTML salvo (nao precisa de playwright)
 *   node tools/auditor.cjs --url <url>            -> busca e audita ao vivo (precisa de playwright)
 */
const fs = require('fs');
const args = process.argv.slice(2);
const live = args[0] === '--url';
const target = live ? args[1] : args[0];
if (!target) { console.error('uso: node tools/auditor.cjs <arquivo.html|--url <url>>'); process.exit(1); }

const BOOK = /(agend|marcar|marque|reserv|book|hor[aá]rio)/i;
const TERCEIROS = ['trinks','booksy','appbarber','belasy','agendor','calendly','simplybook','fresha','zenoti','wa.me','api.whatsapp.com','instagram.com','linktr.ee','play.google.com','apps.apple.com','bit.ly'];
const BLOQUEIO = /(cf-browser-verification|cf_chl|__cf_bm|challenge-platform|recaptcha|hcaptcha|turnstile|Just a moment)/i;
const QUEREM = ['LocalBusiness','HealthAndBeautyBusiness','BarberShop','HairSalon','Service','Offer','OpeningHoursSpecification','FAQPage','PostalAddress'];

const txtOf = h => h.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ')
  .replace(/<[^>]+>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim();
const attr = (tag,n) => (tag.match(new RegExp(n+'\\s*=\\s*["\']([^"\']*)["\']','i'))||[])[1] || null;

function auditar(html, url, domText) {
  const raw = txtOf(html);
  const dom = domText || raw;

  // R1 conteudo no HTML servido
  const shell = [];
  for (const id of ['root','app','__next']) {
    const m = html.match(new RegExp('<div[^>]*\\bid\\s*=\\s*["\']?'+id+'["\']?[\\s>][^>]*>([\\s\\S]{0,200})','i'));
    if (m) shell.push({ seletor:'#'+id, parece_vazio: txtOf(m[1]).length < 20 });
  }
  const razao = dom.length ? +(raw.length/dom.length).toFixed(2) : 0;
  const vazio = shell.some(s=>s.parece_vazio);
  const r1 = { status: (raw.length>800 && !vazio) ? 'passa' : (raw.length>300 ? 'parcial':'falha'),
               chars_html_cru: raw.length, chars_dom: dom.length, razao, shell_spa: shell };

  // R2 travas
  const travas = [];
  if (BLOQUEIO.test(html)) travas.push('desafio/captcha detectado');
  const robots = attr((html.match(/<meta[^>]*name=["\']robots["\'][^>]*>/i)||[''])[0],'content');
  if (robots && /noindex|nofollow/i.test(robots)) travas.push('meta robots: '+robots);
  const r2 = { status: travas.length?'falha':'passa', meta_robots: robots, travas };

  // R3 dado estruturado
  const blocos = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1].trim());
  const tipos = [];
  for (const b of blocos) { try { const j=JSON.parse(b);
    (Array.isArray(j)?j:[j]).forEach(o=>{ if(o['@type']) tipos.push(...[].concat(o['@type']));
      (o['@graph']||[]).forEach(g=>g['@type']&&tipos.push(...[].concat(g['@type']))); });
  } catch { tipos.push('JSON_INVALIDO'); } }
  const r3 = { status: tipos.length ? (QUEREM.some(t=>tipos.includes(t))?'parcial':'falha') : 'falha',
               blocos: blocos.length, presentes:[...new Set(tipos)], ausentes: QUEREM.filter(t=>!tipos.includes(t)), conteudo: blocos };

  // R4 agendamento + formulario  <<< o ponto que mais importa
  const links = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(m=>({ href: attr(m[1],'href')||'', texto: txtOf(m[2]).slice(0,80) }));
  const agend = links.filter(l=>BOOK.test(l.texto)||BOOK.test(l.href)).map(l=>{
    const t = TERCEIROS.find(d=>l.href.includes(d));
    return { texto:l.texto, href:l.href, terceiro:t||null,
             tipo: l.href.startsWith('#')?'ancora' : /^https?:/i.test(l.href)?'externo' : l.href.startsWith('javascript')?'javascript' : 'interno' };
  });
  const botoes = [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)].map(m=>txtOf(m[1])).filter(t=>t&&BOOK.test(t));
  const forms = [...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)].map(m=>{
    const campos = [...m[2].matchAll(/<(input|select|textarea)\b([^>]*)>/gi)]
      .map(c=>({ tag:c[1].toLowerCase(), name:attr(c[2],'name'), type:attr(c[2],'type')||'text', id:attr(c[2],'id'), autocomplete:attr(c[2],'autocomplete') }))
      .filter(c=>c.type!=='hidden' && c.type!=='submit');
    const labels = [...m[2].matchAll(/<label[^>]*for=["\']([^"\']+)["\']/gi)].map(l=>l[1]);
    campos.forEach(c=>c.temLabel = !!(c.id && labels.includes(c.id)));
    return { action: attr(m[1],'action'), method: attr(m[1],'method'), campos };
  });
  const todos = forms.flatMap(f=>f.campos);
  const r4 = { status: agend.some(a=>a.tipo==='interno'&&!a.terceiro) ? 'passa' : (agend.length||botoes.length ? 'parcial':'falha'),
               links_agendamento: agend, botoes_agendamento: botoes,
               botao_sem_link: botoes.length>0 && agend.length===0,
               formularios: forms, campos_sem_name: todos.filter(c=>!c.name).length, campos_sem_label: todos.filter(c=>!c.temLabel).length };

  // R7 tecnologia
  const tech = []; const gen = attr((html.match(/<meta[^>]*name=["\']generator["\'][^>]*>/i)||[''])[0],'content');
  if (gen) tech.push('generator: '+gen);
  [['wp-content','WordPress'],['wp-includes','WordPress'],['_next/','Next.js'],['/assets/index-','Vite/React'],
   ['elementor','Elementor'],['wixstatic','Wix'],['webflow','Webflow'],['cdn.shopify','Shopify'],
   ['tanstack','TanStack'],['lovable','Lovable'],['squarespace','Squarespace']]
   .forEach(([m,n])=>{ if(html.toLowerCase().includes(m)&&!tech.includes(n)) tech.push(n); });

  // sinais de negocio
  const sinais = {
    telefone: (raw.match(/\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/)||[])[0]||null,
    cep: (raw.match(/\d{5}-?\d{3}/)||[])[0]||null,
    preco: (raw.match(/R\$\s?\d+[.,]?\d*/g)||[]).slice(0,8),
    horario: /(seg|ter|qua|qui|sex|s[áa]b|dom)[^.]{0,40}\d{1,2}[h:]/i.test(raw) ? 'mencionado' : 'ausente'
  };

  const passou = [r1,r2,r3,r4].filter(x=>x.status==='passa').length;
  return { dominio:url, auditado_em:new Date().toISOString(),
    requisitos:{ '1_html_servido':r1,'2_sem_travas':r2,'3_dado_estruturado':r3,'4_agendamento_formulario':r4,
      '5_endpoint_maquina':{status:'a_testar'},'6_ponta_a_ponta':{status: live?'a_testar':'nao_testado'} },
    tecnologia:tech, sinais_de_negocio:sinais, nota_parcial: passou+'/4 requisitos testaveis em HTML' };
}

(async () => {
  if (live) {
    const { chromium } = require('playwright');
    const b = await chromium.launch({ args:['--no-sandbox'] });
    const p = await b.newPage({ userAgent:'Mozilla/5.0 (compatible; agent-readiness-check)' });
    const res = await p.goto(target, { waitUntil:'networkidle', timeout:45000 });
    const servido = await p.content(); // DOM apos JS
    const domText = (await p.evaluate(()=>document.body?document.body.innerText:'')).replace(/\s+/g,' ').trim();
    // HTML realmente servido, sem executar JS:
    const bruto = await p.request.get(target).then(r=>r.text()).catch(()=>servido);
    const laudo = auditar(bruto, p.url(), domText);
    laudo.requisitos['2_sem_travas'].status_http = res ? res.status() : null;
    console.log(JSON.stringify(laudo,null,2));
    await b.close();
  } else {
    console.log(JSON.stringify(auditar(fs.readFileSync(target,'utf8'), args[1]||target), null, 2));
  }
})();
