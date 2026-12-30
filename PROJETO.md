# Projeto AGENTE-READY — sites e sistemas operáveis por IA

> Documento vivo. Versão 1.0 — 30/12/2026
> Toda premissa marcada **[VERIFICAR]** é hipótese, não fato.

---

## 1. O produto, em uma frase

Vendemos para pequenas e médias empresas um **site/sistema que um agente de IA consegue entrar, ler e operar** — consultar serviços e preços, ver disponibilidade, agendar, pedir orçamento, acompanhar pedido — sem deixar de ser bonito e funcional para gente.

Não vendemos "site". Não vendemos "IA". Vendemos **o cliente chegando**, inclusive quando quem bate na porta é o assistente de IA do cliente.

### 1.1 O que torna um site operável por agente (definição técnica)

Seis requisitos. Todos verificáveis por teste automatizado.

| # | Requisito | Por quê | Como verificamos |
|---|---|---|---|
| 1 | **Conteúdo no HTML servido** | Agente que lê HTML cru não executa JS. Se o conteúdo só aparece depois do React montar, o agente vê página vazia | `curl` + comparação com DOM renderizado |
| 2 | **Zero trava de leitura** | Sem bot-fight do Cloudflare, sem captcha na leitura, sem cookie wall bloqueante, `robots.txt` liberando agentes | Requisição com UA de agente e sem JS |
| 3 | **Dado estruturado** | JSON-LD schema.org: `LocalBusiness`, `Service`, `Offer`, `OpeningHoursSpecification`, `FAQPage` | Validador de schema |
| 4 | **Formulário operável** | Form HTML real: `label` associado, `name`, `autocomplete`, sem captcha bloqueante, confirmação legível no retorno | Playwright preenche e submete |
| 5 | **Endpoint de máquina** | `/api/servicos`, `/api/disponibilidade`, `POST /api/agendamento`, `POST /api/orcamento` em JSON, documentados em `/.well-known/` e `/llms.txt` | Chamada direta |
| 6 | **Teste de ponta a ponta** | Um agente nosso entra como um Muse entraria e tenta agendar de verdade | Playwright headless + nosso agente `qa-agentico` |

O item 6 é o ativo. Os outros cinco qualquer um copia. **O teste reproduzível é o que não se copia** — vira laudo, vira selo, vira o gancho de venda.

### 1.2 Por que isso funciona (evidência, não teoria)

A evidência não é padrão de mercado nem artigo. É observação direta:

- O Muse agenda, encontra empresa por serviço, preenche formulário e conclui.
- Agendamento de corte fechado num site que tinha botão de agendar funcionando.
- Sites travados (bloqueio de bot, SPA sem conteúdo no HTML, captcha) ficam de fora dessa rota.

**O mecanismo real é navegação + formulário + dado estruturado.** Não é um arquivo mágico. Por isso expomos os seis requisitos ao mesmo tempo: qualquer rota que o agente use, ele passa.

### 1.3 Regra de escopo do item 5

`llms.txt` entra porque custa ~zero e cobre a hipótese de virar padrão. **Nunca é vendido como benefício** — não há evidência de retorno. Benefício vendido é o que o teste prova.

---

## 2. Arquitetura

### 2.1 Decisão: Lovable como plataforma de produto, estático como plataforma de demo

| Camada | Onde roda | Por quê |
|---|---|---|
| **Demo de prospecção** (volume alto, receita zero) | Página estática gerada por template, hospedada em Cloudflare Pages / Hostinger | Custo marginal ~$0. HTML puro é *mais* agent-readable que SPA. E não queima credit do Lovable |
| **Site do cliente pagante** | Lovable (projeto novo, stack TanStack/SSR) | SSR nativo resolve o requisito 1. Banco, auth, storage e edge functions inclusos |
| **Sistema / agente de atendimento** | Lovable Cloud: edge function + tool calling + RLS | Confirmado pelo próprio Lovable: agente atende, consulta catálogo, monta e grava pedido, com RLS por usuário |
| **Orquestração, disparo, scraping, webhooks** | n8n próprio (`n8n.novia.live`) | Já existe. Custo incremental ~$0 |

### 2.2 Descoberta que vira regra operacional

Projetos Lovable criados **a partir de 13/05/2026** saem com TanStack Start e **SSR real** — cada requisição devolve HTML renderizado. Projetos React+Vite antigos recebem apenas **pré-renderização para crawlers verificados** (Google, Bing, bots de preview, engines de IA).

**Isso é armadilha para nós.** Um agente navegando com browser headless e UA comum pode não ser "crawler verificado" — e então vê o SPA vazio. Daí três regras duras:

1. **Sempre projeto novo.** Nunca reaproveitar projeto Vite antigo para cliente.
2. **Nunca exportar e auto-hospedar** um projeto Lovable sem resolver renderização — o export perde a correção de renderização da hospedagem da Lovable.
3. **Todo site entregue passa pelo `qa-agentico` antes de ir ao cliente.** Sem exceção. É o que transforma "deve funcionar" em "funciona, aqui está o log".

### 2.4 Onde cada coisa roda — correção de arquitetura

Erro da versão anterior: eu tratei a sessão de desenvolvimento como se fosse também o ambiente de execução. Não é, e isso tem consequência direta no projeto.

**O container da sessão de desenvolvimento tem um único ponto de saída, por proxy com lista de hosts permitidos.** Alcançar o domínio de um prospect exige autorização host a host. Para auditar milhares de empresas, isso é inviável por construção — não é atrito, é impedimento.

| Camada | Onde roda | Por quê |
|---|---|---|
| **Construção** — código dos agentes, templates, auditor, scripts | Sessão de desenvolvimento (este container) | Rede restrita não atrapalha: aqui não se alcança prospect |
| **Execução do pipeline** — descoberta, enriquecimento, auditoria, disparo | **n8n próprio (`n8n.novia.live`)** | Rede aberta, já de pé, custo incremental zero, roda em cron sem sessão ligada |
| **Produção de site** | Lovable (pagante) / gerador estático (demo) | — |
| **Teste de operabilidade do site NOSSO** | n8n ou runner com Playwright | Precisa alcançar o site publicado |

**Consequência prática:** `tools/auditor.cjs` foi escrito para rodar fora daqui. Sem dependência quando recebe HTML salvo; com Playwright quando busca ao vivo (`--url`). O n8n chama o script, guarda o laudo, devolve para a fila.

**Consequência para o cronograma:** a Semana 1 ganha uma tarefa zero — subir o auditor no n8n e ligar o gatilho. Meio dia de trabalho. Sem isso, nenhum laudo sai em volume.

### 2.3 Regra de imagem

- **Demo privado:** usa as fotos públicas do próprio cliente (perfil do Google). É o conteúdo dele, mostrado de volta para ele.
- **Site final:** fotos que o cliente fornece, ou banco licenciado.
- **Imagem gerada (Canva):** só elementos gráficos — ícones, padrões, banners abstratos, capas de serviço.
- **Proibido:** gerar foto que simule o estabelecimento real, a equipe ou o resultado de um serviço. Dono reconhece a própria loja na hora; foto falsa mata a credibilidade da proposta antes da primeira linha.

Canva já está pago e tem geração de imagem acessível por mim — **custo marginal zero**. Não há motivo para buscar alternativa nesse volume.

---

## 3. O time de agentes

Doze agentes, três squads mais coordenação. Modelo escolhido por custo/tarefa, não por capricho.

### Squad Inteligência de Mercado

| Agente | Modelo | Função |
|---|---|---|
| `cacador-bh` | Haiku 5.5 | Descobre empresas por nicho + geo, normaliza, deduplica, mede o universo real |
| `enriquecedor` | Haiku 5.5 | Telefone, e-mail, site, Instagram, volume e nota de avaliações, sinais de atividade |
| `auditor-operabilidade` | Haiku 5.5 + Playwright | **Roda o teste dos 6 requisitos no site ATUAL do prospect** e emite o laudo. É o gancho |
| `priorizador` | Haiku 5.5 | Score de aderência: tem agendamento? tem orçamento? tem volume? site trava? |

### Squad Abordagem

| Agente | Modelo | Função |
|---|---|---|
| `estrategista-outbound` | Sonnet 5.6 | Define ângulo por nicho, sequência de toques, assunto, canal |
| `redator-abordagem` | Sonnet 5.6 | Escreve a mensagem a partir do laudo. Específica, verificável, sem ofensa |
| `operador-cadencia` | Haiku 5.5 + n8n | Dispara, controla volume por caixa, respeita opt-out, registra resposta |

### Squad Produção

| Agente | Modelo | Função |
|---|---|---|
| `arquiteto-de-conteudo` | Sonnet 5.6 | Estrutura do site, textos, FAQ, JSON-LD, mapa de serviços e preços |
| `produtor-visual` | Canva | Imagens, paleta, capas de serviço |
| `construtor` | Sonnet 5.6 | Gera o site — estático no demo, Lovable no pagante |
| `qa-agentico` | Haiku 5.5 + Playwright | Entra como agente entraria e **tenta agendar/orçar de verdade**. Emite o selo ou a lista de falhas |

### Coordenação

| Agente | Modelo | Função |
|---|---|---|
| `gerente-de-operacao` | Opus 5.6 | Fila, exceções, controle de qualidade, relatório diário, decisão sobre caso fora do padrão |

**Loop de correção:** `construtor` → `qa-agentico` → se falhar, o laudo de falha volta para o `construtor` com o erro exato. Até passar. Isso é exatamente o "cria um agente que tenta usar e corrige com o parecer dele" — e é o coração do produto.

---

## 4. Praça e nichos

**Praça piloto:** Belo Horizonte.

**Critério dos nichos:** (a) dor de agendamento ou orçamento, (b) muito dado público na internet, (c) ticket que suporta R$ 200/mês, (d) decisor é o dono, ciclo curto.

| # | Nicho | Dor central | Por que tem dado |
|---|---|---|---|
| 1 | Barbearia, salão, studio de unhas, estúdio de sobrancelha | Agendamento. Perde horário por não responder WhatsApp | Alta densidade no Google, muita avaliação, Instagram ativo |
| 2 | Clínica de estética e odontologia estética | Agendamento + orçamento. Lead caro, resposta lenta | Perfil completo, site frequente, anúncio ativo |
| 3 | Limpeza de carpete, sofá, estofado, higienização | Orçamento com visita. Mede metragem, varia preço | Telefone e WhatsApp público, atuação por região |
| 4 | Pet shop com banho e tosa | Agendamento recorrente, alta frequência | Densidade alta, avaliação alta, base fiel |
| 5 | Oficina e centro automotivo | Agendamento + orçamento. Cliente quer saber preço antes | Google bem preenchido, muita avaliação |

**[VERIFICAR] — tarefa 1 do `cacador-bh`:** medir o universo real de cada nicho em BH. Não há número aqui porque eu não vou inventar número.

---

## 5. Funil e modelo de venda

```
1. DESCOBERTA        cacador-bh + enriquecedor          → base bruta
2. AUDITORIA         auditor-operabilidade              → laudo dos 6 requisitos  [CUSTO BAIXO, TODOS]
3. PRIORIZAÇÃO       priorizador                        → fila ordenada
4. ABORDAGEM         estrategista + redator + operador  → e-mail / DM / WhatsApp
5. RESPOSTA          ───────────────────────────────────→ gatilho
6. DEMO              arquiteto + visual + construtor    → site em link privado  [CUSTO, SÓ QUEM RESPONDEU]
7. SELO              qa-agentico                        → prova de operabilidade
8. PROPOSTA          link privado + laudo antes/depois
9. FECHAMENTO
10. BRIEFING         2 rodadas grátis, respondidas a um agente. 3ª em diante é paga
11. ENTREGA + MANUTENÇÃO
```

**O demo só é produzido depois da resposta.** Está certo: inverte a economia do funil. O que vai para todo mundo é o laudo, que custa centavos.

### 5.1 O gancho

Não é "você precisa de site". É:

> "Rodei um teste no seu site: um assistente de IA tentou agendar e travou em [ponto exato]. Hoje, quando alguém pede pro assistente marcar [serviço] em [bairro], você fica fora da lista. Segue o laudo."

Específico, verificável, não ofende, e termina numa prova. É o oposto de "vi que você tem reclamações".

### 5.2 Parâmetros de disparo (os limites, para operar dentro deles)

| Canal | Limite operacional | Infra |
|---|---|---|
| E-mail frio | 20–40/dia por caixa, 3–5 domínios separados do domínio principal, aquecimento de 2–3 semanas, opt-out em toda mensagem, SPF/DKIM/DMARC | Domínios dedicados + cadência no n8n. **SES não serve para frio** — a política de uso proíbe; SES fica só no transacional (entrega de demo, notificação) |
| DM Instagram | Volume baixo, conta aquecida, mensagem única por perfil | Manual ou semiautomático |
| Formulário do site do prospect | Sem limite relevante, baixa taxa, custo zero | n8n |
| WhatsApp | Risco de banimento é o passivo real. Número dedicado, volume baixo, nunca o número principal, mensagem curta com saída clara | Número separado e descartável |

Base legal para contato B2B com dado público de empresa: legítimo interesse. Exige registro da base e opt-out funcional. Dado de pessoa física não entra na base.

**Reclame Aqui fica fora.** Não por lei — por retorno. Raspagem viola termo de uso e reputação negativa como gancho gera defesa, não compra.

---

## 6. Precificação (hipótese — você ajusta)

### Modelo A — Site + manutenção
| Item | Valor |
|---|---|
| Setup | R$ 997 |
| Manutenção mensal | R$ 197 |
| Inclui | Hospedagem, dado vivo, agendamento, selo revalidado mensalmente, 1 alteração/mês |

### Modelo B — Site estático entregue, serviço apartado
| Item | Valor |
|---|---|
| Site estático (entrega única) | R$ 697 |
| Hospedagem (opcional) | R$ 49/mês |
| Serviço de agente/atendimento | R$ 297–697/mês conforme volume |
| Alteração avulsa | R$ 150/h |

### Tier 3 — Sistema (o upsell real)
O cliente percebe que tem 5 sistemas soltos. Juntamos tudo dentro do Lovable: catálogo, pedido, agenda, cliente, atendimento por agente.

| Item | Valor |
|---|---|
| Setup | R$ 4.900 – 12.000 |
| Mensalidade | R$ 697 – 1.497 |

**É aqui que está o dinheiro.** O site de R$ 997 é a porta. O sistema é a casa.

---

## 7. Custos reais

### 7.1 Preços de insumo confirmados hoje

| Insumo | Preço |
|---|---|
| Claude Haiku 5.5 | US$ 0,10 entrada / US$ 0,50 saída por milhão de tokens |
| Claude Sonnet 5.6 | US$ 2,00 / US$ 10,00 |
| Claude Opus 5.6 | US$ 4,00 / US$ 20,00 |
| Leitura de cache | US$ 0,20 (Opus) / US$ 0,10 (Sonnet) por milhão — **~95% de desconto no prefixo repetido** |
| Lote (Batch) | **−50%** |
| Lovable Pro | US$ 25/mês, 100 credits. Recarga US$ 15 / 50 credits (US$ 0,30 por credit) |
| Google Place Details (Essentials) | US$ 5 / mil, 10 mil grátis/mês |
| Google Nearby Search (Pro) | US$ 32 / mil, 5 mil grátis/mês |
| Amazon SES (à la carte) | US$ 0,10 / mil e-mails |
| Canva | já assinado — marginal US$ 0 |
| n8n | já rodando — marginal US$ 0 |

Duas alavancas que cortam a conta pela metade: **cache do prompt de sistema** (prefixo fixo de marca, template e regras) e **lote** para tudo que não é urgente (descoberta, enriquecimento, auditoria).

### 7.2 Custo por lead prospectado

| Etapa | Modelo | Custo |
|---|---|---|
| Descoberta e normalização | Haiku, lote | US$ 0,0010 |
| Auditoria de operabilidade do site atual | Haiku, lote | US$ 0,0028 |
| Score e priorização | Haiku, lote | US$ 0,0003 |
| Redação da abordagem | Sonnet com cache | US$ 0,0170 |
| Google Places (estimativa conservadora) | — | US$ 0,0200 |
| Envio | — | US$ 0,0001 |
| **Total** | | **≈ US$ 0,04 / lead** |

### 7.3 Custo por demo produzido

| Etapa | Custo |
|---|---|
| Arquiteto de conteúdo (estrutura, textos, JSON-LD) | US$ 0,29 |
| Imagens (Canva) | US$ 0 |
| QA agêntico, 3 rodadas | US$ 0,03 |
| Correção quando o QA reprova | US$ 0,12 |
| Hospedagem estática | US$ 0 |
| **Total** | **≈ US$ 0,44** — orçar **US$ 1,00** com retrabalho |

### 7.4 Fixos mensais

| Item | Custo |
|---|---|
| Lovable Pro | US$ 25 |
| Domínios (4 de outbound + 1 de produto), amortizado | US$ 6 |
| Infra de envio e cadência | US$ 5 |
| Hospedagem de demos | US$ 0 |
| Google Places (dentro da franquia grátis nos primeiros meses) | US$ 0 – 20 |
| **Base** | **US$ 36 – 56 / mês** |

### 7.5 Orçamento por cenário

Câmbio assumido: **R$ 5,50 / US$ 1 — [VERIFICAR] e ajustar.**

| | Mês 1 (piloto) | Mês 3 | Mês 6 |
|---|---|---|---|
| Leads prospectados | 300 | 1.000 | 3.000 |
| Base fixa | US$ 45 | US$ 50 | US$ 60 |
| Custo de leads | US$ 12 | US$ 40 | US$ 120 |
| Demos produzidos (6% de resposta) | 18 → US$ 18 | 60 → US$ 60 | 180 → US$ 180 |
| Credits Lovable (clientes pagantes) | US$ 0 | US$ 40 | US$ 150 |
| **Custo total** | **US$ 75** | **US$ 190** | **US$ 510** |
| **Em reais** | **≈ R$ 413** | **≈ R$ 1.045** | **≈ R$ 2.805** |

### 7.6 Retorno

Mês 1, hipótese conservadora: 300 leads → 18 respostas → 2 fechamentos no Modelo A.

| | Valor |
|---|---|
| Receita de setup | R$ 1.994 |
| Receita recorrente iniciada | R$ 394/mês |
| Custo do mês | R$ 413 |
| **CAC por venda** | **R$ 207** |
| **Payback** | No primeiro setup |

**A conta fecha com folga.** O custo não é o risco deste projeto.

---

## 8. Cronograma — 30 dias

| Semana | Entrega | Critério de pronto |
|---|---|---|
| **0** | Auditor publicado no n8n com gatilho ligado | Um laudo gerado via n8n de ponta a ponta |
| **1** | `cacador-bh`, `enriquecedor`, `auditor-operabilidade` no ar. Universo dos 5 nichos medido. Auditoria rodada em 100 empresas reais de BH | 100 laudos gerados, taxa de falha por requisito medida |
| **2** | Template estático agent-ready + `qa-agentico` + selo. 5 demos de teste gerados e aprovados no teste de ponta a ponta | Playwright agenda com sucesso em 5/5 demos |
| **3** | `estrategista-outbound`, `redator-abordagem`, `operador-cadencia`. Domínios aquecendo. Primeiro lote de 100 abordagens | Taxa de resposta medida, não estimada |
| **4** | 2–3 pilotos fechados. Primeiro site Lovable de cliente pagante. Preço ajustado pelo que o mercado respondeu | Receita entrando |

---

## 9. Riscos abertos — o que pode quebrar

| # | Risco | Gravidade | Como some |
|---|---|---|---|
| 1 | **Taxa de resposta desconhecida.** Assumi 6%. Se vier 2%, o CAC triplica | Alta | Primeiro lote de 100 mede. Semana 3 |
| 2 | **Pré-renderização só para crawler verificado** não cobre agente com browser headless | Alta | Projeto novo sempre + `qa-agentico` em todo site. Já virou regra |
| 3 | **Credits do Lovable por site** não medidos | Média | Primeiro site pagante mede. Demo nunca vai no Lovable |
| 4 | **Campo de telefone/site/horário no Places pode estar no tier caro** (US$ 20/mil) | Baixa | Orçado no pior caso. Confirmar na primeira chamada |
| 5 | **Entregabilidade de e-mail frio** | Média | Domínios separados, aquecimento, volume baixo. SES fora do frio |
| 6 | **Nenhum padrão de "site para agente" venceu ainda** | Média | Por isso os 6 requisitos simultâneos. Custa pouco, cobre qualquer rota |
| 7 | **Execução presa a ambiente de rede restrita.** Pipeline não roda na sessão de desenvolvimento | Resolvido | Pipeline vai para o n8n. Ver 2.4 |
| 8 | **Commodity.** Hospedagens já embutem verificação de prontidão para agente | Alta no médio prazo | Defesa não é o site: é o dado vivo e o selo testado. E o tier 3 (sistema), que não é commodity |

---

## 10. O que depende de você

1. **Confirmar os preços** — Modelo A/B e tier 3. Os números são hipótese minha; venda é seu território.
2. **Câmbio** para fechar o orçamento em reais.
3. **Domínio de produto** — nome da oferta. Não precisa ser NÓVIA.
4. **Liberar 3–5 domínios** para outbound (custo ~R$ 240/ano total).
5. **URL de um projeto Lovable publicado seu** (LeadFlow serve) para eu rodar o teste de operabilidade e medir onde a plataforma está de verdade.

---

## Fontes consultadas

Preços da API Claude: documentação interna da plataforma, consultada em 30/12/2026.
Demais insumos: pesquisa web em 29–30/12/2026, em fontes secundárias (blogs de fornecedor e comparadores). Todos os valores de terceiros devem ser conferidos na página oficial antes de virar contrato.
