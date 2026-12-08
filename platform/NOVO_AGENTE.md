### Versão 3.5.12 (Build 238) - 02/12/2026
- **Multi-Filial e Múltiplos Fornecedores em Todas as Consultas e Cotações**:
  - O sistema agora retorna **todas as opções disponíveis com estoque em todas as filiais** (`1.CTR MATRIZ`, `2.CTR PALMAS VAREJO`, `4.CTR PORTO`, `5.CTR REDENÇÃO`) e **todos os cadastros distintos de marcas/fornecedores** para o mesmo produto ou referência cruzada, permitindo que o vendedor escolha livremente a melhor combinação.
  - **Identificação Clara de Filial e Fornecedor (`DemandaFilial.estoquesTodas` / `filiaisComEstoque`)**: Cada opção exibida traz badge identificando exatamente de qual filial pertence o estoque (`MATRIZ`, `PALMAS`, `PORTO`, `REDENÇÃO`), o fabricante/fornecedor (`🏷️`), o saldo exato daquela filial e o preço correspondente.
  - **Novo Motor `DemandaSearch.smartMatchAll`**: Reúne todas as combinações válidas de SKU ERP × filial com estoque across match de concorrente, código exato, referência cruzada, rolamento normativo, código na descrição, dimensão de fixador e descrição, expandindo cada SKU para todas as filiais que possuem saldo (mantendo 1 entrada sem estoque quando zerado em todas as filiais).
  - **Busca Unificada Multi-Filial (`_searchCompactSkus` e `search`)**: Lista todas as combinações de cadastro/fornecedor e filial com estoque tanto na Busca Manual da Nova Cotação, quanto no Modal Comparativo ERP, Pesquisa de Peças e na Conferência de Importação (com pílulas clicáveis para o vendedor alternar entre filiais e fornecedores na própria linha).
  - **Preservação da Escolha do Vendedor**: `filialEstoqueId`, `filialEstoqueNome` e `fornecedor`/`fabricante` ficam gravados no item da cotação e visíveis na tabela de itens.

### Versão 3.5.11 (Build 237) - 02/12/2026
- **Identificação Precisa de Todos os Produtos Reais em Planilhas Excel/CSV**:
  - Corrigido problema em que planilhas com blocos extensos de cabeçalho/solicitação (ex.: `SOLICITAÇÃO DE COTAÇÃO`, `Unidade produtiva`, `CNPJ`, `Frota`, `SC`, `OS`, `Serviço:`) faziam o Mapeador parar nas 10 primeiras linhas e cortar os produtos reais abaixo da linha de corte (`cfg.fim`).
  - **Busca Estendida de Cabeçalho Real (até 60 linhas)**: Tanto `DemandaMapeador.sugerir` quanto `DemandaImport.parseExcel` agora localizam automaticamente a linha verdadeira de títulos das colunas (ex.: `Item | Cód. AgroSB | Descrição | Qtde`) mesmo após dezenas de linhas de metadados.
  - **Proteção contra Cortes Falsos (`cfg.fim`) e Rótulos com `:`**: Rótulos de formulário terminados em dois-pontos (como `Serviço:`, `Equipamento:`) não acionam mais corte prematuro do restante da planilha; linhas de metadados, banners de seção (`SC ... · OS ...`) e cabeçalhos repetidos no meio da tabela são filtrados individualmente sem nunca descartar os produtos seguintes.
  - **Prioridade Inteligente de Referência**: Quando a planilha possui tanto código interno/do cliente quanto coluna explícita de `Referência` / `Part Number` / `Cód. Fabricante`, o sistema prioriza a referência OEM para busca no ERP e preserva o código interno em `codInterno` (ou usa o código do cliente como referência quando for a única coluna de código).
  - **Suporte Multi-abas**: Na leitura de Excel, seleciona automaticamente a primeira aba que contenha os dados da cotação caso a primeira aba esteja vazia.

### Versão 3.5.10 (Build 233) - 27/11/2026
- **Leitura Completa de Todas as Páginas em PDFs John Deere e Gerais**:
  - Eliminada a limitação que lia apenas a 1ª página do arquivo PDF importado.
  - **Extração de Texto Multipáginas (`DemandaPDF.extrairTextoTodasPaginas`)**: Percorre iterativamente todas as páginas do PDF (1 a N), unifica o fluxo textual e submete ao parser inteligente John Deere (`DemandaImport.parseJohnDeere`), extraindo 100% dos produtos do carrinho/orçamento instantaneamente.
  - **Renderização Composta Contínua Multipáginas (`DemandaPDF.renderizarTodasPaginasComoImagem`)**: Para PDFs digitalizados/escaneados ou sem camada vetorial, todas as páginas (até 20 páginas) são renderizadas em alta resolução e combinadas verticalmente em um canvas unificado, permitindo demarcação visual e OCR em toda a extensão do documento.
  - **Identificação com Feedback Visual**: Ao concluir a leitura, o sistema informa a quantidade total de produtos identificados e o número de páginas processadas (ex: `✓ 72 produtos identificados em todas as 4 páginas do PDF!`).

### Versão 3.5.9 (Build 232) - 27/11/2026
- **Aba e Fluxo Especializado de Importação John Deere**: Criado canal dedicado para importação de orçamentos e carrinhos de compras do portal John Deere, adaptado ao layout não padronizado em cartões verticais.
- **Botão e Modal Dedicado John Deere**:
  - Novo botão John Deere destacado em verde/amarelo na barra de importação (`.import-bar`) e na barra superior da Central de Cotação.
  - Modal com abas para upload de fotos/prints/arquivos e aba para colar texto copiado diretamente do portal John Deere.
- **Parser Inteligente de Blocos Verticais John Deere (`parseJohnDeere`)**:
  - Reconhece a estrutura onde cada item possui o nome da peça acima, o `Número de peça: [CÓDIGO]` logo abaixo e a quantidade à direita.
  - Detecta e processa o aviso `ⓘ Esta peça é um substituto para [CÓDIGO_ANTERIOR]`.
  - Agrupa os dados dispersos em uma linha unificada de 5 colunas padronizadas (`Item | Código | Descrição | Quantidade | Substituto / Obs`), integrando perfeitamente com o Mapeador de Colunas.
- **Modo John Deere no Demarcador Visual de Imagens**:
  - Botão de alternância rápida na barra de ferramentas do demarcador (`[Modo John Deere]`).
  - Calibração de corte vertical otimizada (Peça 78% / Quantidade 22%).
  - Algoritmo de OCR que correlaciona blocos de texto da coluna esquerda com a quantidade demarcada na coluna direita pela altura vertical.
- **Integração Cruzada com o Catálogo ERP**:
  - Reconhecimento automático da marca `JOHN DEERE`.
  - Códigos substitutos são extraídos para `alternativas`, permitindo que o sistema consulte o ERP tanto pelo código novo quanto pelo código substituído.

### Versão 3.5.8 (Build 231) - 27/11/2026
- **Correção Definitiva da Importação de Excel e CSV**: Solucionada a falha que impedia o carregamento de arquivos `.xlsx`, `.xls`, `.csv` e `.txt` na Central de Cotação.
- **Parser Nativo e Resiliente de CSV / TXT**:
  - Leitura direta via JavaScript nativo sem dependência de bibliotecas externas (SheetJS).
  - Reconhecimento automático de delimitadores brasileiros comuns em ERPs: ponto e vírgula (`;`), vírgula (`,`), tabulação (`\t`) e pipe (`|`).
  - Suporte completo a células entre aspas duplas (`"..."`) e quebras de linha internas.
  - Compatibilidade com codificações brasileiras: suporte a UTF-8 com fallback automático para Windows-1252 / ISO-8859-1 para evitar perda de acentos em textos exportados de ERPs.
- **Carregamento Dinâmico e Fallback do SheetJS para Excel**:
  - Carregamento sob demanda com fallback automático entre CDNs (Cloudflare -> jsDelivr -> unpkg) caso a biblioteca não esteja disponível no primeiro momento.
  - O operador não é mais bloqueado se uma CDN oscilar ou demorar a carregar.
- **Desbloqueio do Seletor de Arquivos (`input[type="file"]`)**:
  - Limpeza automática do valor do seletor de arquivos (`input.value = ''`) tanto ao abrir o modal quanto ao clicar ou selecionar o arquivo.
  - Permite ao operador selecionar o mesmo arquivo novamente sem travamento ou falta de resposta do navegador.
- **Feedback Visual e Tratamento de Erros**:
  - Exibição de spinner de carregamento durante a leitura de arquivos volumosos.
  - Notificações de toast descritivas e mensagens visuais em caso de arquivos vazios ou ilegíveis.

### Versão 3.5.7 (Build 229) - 26/11/2026
- **Clareza e Alta Resolução na Digitalização OCR**: Canvas de pré-processamento otimizado com densidade ótica balanceada (mínimo de ~2400px de largura) e interpolação de alta fidelidade sem artefatos JPEG de bloco, preservando nitidez de números finos, vírgulas e pontos decimais.
- **Clusterização Geométrica das Linhas Horizontais no Demarcador**: Substituído o cálculo de centróide móvel por agrupamento robusto baseado na altura mediana `H` e sobreposição vertical (`vertical overlap`), impedindo que números da coluna de identificação/Item sejam engolidos pela linha vizinha ou que linhas colidam.
- **Consolidação Inteligente de Quebras de Descrição (Multiline Merge)**: Quando a descrição de uma peça ocupa mais de uma linha física na tabela impressa, as palavras secundárias são automaticamente consolidadas na descrição do item principal, eliminando a criação de linhas fantasmas vazias.
- **Blindagem e Fidelidade de Quantidade**:
  - Eliminação de inserção artificial de quantidade: itens secundários e quebras de linha não recebem mais quantidade inventada.
  - No Mapeador de Colunas, colunas de NCM, datas e códigos internos deixam de ser sugeridas erroneamente como quantidade.
  - Quando a imagem original não possuir quantidade legível ou não tiver coluna de quantidade demarcada, a prévia do mapeador indica explicitamente `1 (padrão)` com transparência total ao operador, diferenciando dados da imagem de valores padrão.

### Versão 3.5.6 (Build 228) - 26/11/2026
- **Edição e Organização de Texto / WhatsApp no Modal de Importação**: O modal *Colar Texto / WhatsApp* agora conta com ferramentas completas de organização e edição antes de processar os itens.
- **Botão Organizar por Linha**: Processamento inteligente que detecta múltiplos produtos colados na mesma linha, quebra por marcadores (`•`, `-`, `*`, `1.`, `2.`), barras (`/`) e vírgulas, além de remover automaticamente carimbos de data/hora do WhatsApp (ex: `[10:15, 26/11/2026] Cliente:`) e saudações (`Bom dia`, `Segue cotação`, `Obrigado`).
- **Quebras Rápidas por Separador**: Atalhos de 1 clique para quebrar por Barra (`/`), Vírgula (`,`), Ponto e Vírgula (`;`) ou Limpar WhatsApp.
- **Editor Linha a Linha Interativo**: Aba *Editar por Linhas* permitindo editar cada produto individualmente com numeração `#1`, `#2`..., excluir linhas irrelevantes com `✕` e incluir novas linhas com `+ Nova Linha`, sincronizado em tempo real com o texto livre.
- **Ações Claras**: Botão direto *Processar e Revisar* (envia produtos direto para conferência com validação de códigos) e *Mapear em Colunas* (abre no assistente de tabela para estruturar colunas).

### Versão 3.5.5 (Build 227) - 26/11/2026
- **Barra de Ajuste de Enquadramento no Demarcador de Imagem**: Adicionada ferramenta retrátil no Demarcador Visual (`[Ajustar Enquadramento]`) para fotos e digitalizações de documentos tortos, inclinados ou com orientação invertida.
- **Rotação Rápida em Passos de 90° e 180°**: Permite girar a imagem para a esquerda, para a direita ou inverter de ponta cabeça, reconfigurando os limites da tabela automaticamente para o novo formato.
- **Ajuste Fino de Inclinação (Deskew -15° a +15°)**: Slider de ajuste fino com precisão de 0.2° e botões de passo `－0.5°`, `＋0.5°` e `0° Zerar`, com pré-visualização fluida a 60 FPS e linhas de grade guia horizontais para alinhamento perfeito das tabelas com as colunas verticais.
- **Filtros de Nitidez e Preto & Branco**: Botões de ampliação de contraste (Normal, +35%, +60%) e conversão P&B em escala de cinza para realçar textos e dígitos apagados antes do reconhecimento OCR.
- **Sincronização 1:1 com OCR**: As transformações de rotação, inclinação e contraste são renderizadas matematicamente no canvas de recorte enviado à API `/api/ocr`, garantindo correspondência exata entre o que o operador vê e o texto extraído.

### Versão 3.5.4 (Build 226) - 25/11/2026
- **Correção no Retorno ao Demarcador de Imagem**: Corrigido erro de escopo de variáveis que impedia a reabertura da tela de demarcação da imagem ao clicar em "Reajustar Linhas na Foto" ou "Voltar ao Demarcador".
- **Carregamento Imediato de Imagem em Cache**: No Demarcador Visual, adicionada checagem direta `imgEl.complete` para disparar instantaneamente a renderização das linhas e cortes na foto quando a imagem já estiver em memória, garantindo retorno suave e sem tela em branco.


### Versão 3.5.3 (Build 225) - 25/11/2026
- **Abas Modo Mapeamento <---> Modo Edição de Dados**: O Mapeador de Colunas agora conta com abas superiores permitindo alternar instantaneamente entre a definição das colunas e a grade completa de edição de dados da planilha/arquivo, com ferramentas de +Linha, +Coluna e exclusão.
- **Botão Voltar Inteligente**: Clicar em "Voltar" agora direciona para a tela de edição dos dados (se planilha/texto) ou para o demarcador visual (se foto/PDF), impedindo o fechamento acidental para a tela inicial da Central de Cotação.
- **Banner de Retomada na Central de Cotação**: Se o operador fechar a tela, um banner persistente no topo da Central de Cotação exibe o arquivo ativo e permite retomar o mapeamento/edição com 1 clique sem perda de dados.


### Versão 3.5.2 (Build 224) - 25/11/2026
- **Navegação com Voltar sem Perder Arquivo**: Adicionado botão proeminente "Voltar" no Mapeador de Colunas e no Demarcador de Imagem. O operador pode alternar livremente entre a tela de demarcação de colunas na foto e o mapeador de colunas sem perder o arquivo carregado, os cortes feitos ou os mapeamentos já atribuídos.
- **Edição Direta de Células na Grade do Mapeador**: Células tornadas editáveis in-place (`contenteditable="true"`), permitindo corrigir números, códigos ou descrições na hora com recálculo instantâneo do preview de conferência e Live ERP Match, sem sair da tela.
- **Ferramentas de Linha**: Adicionados botões de Shift (`⇥` e `⇤`) em cada linha para corrigir colunas desalinhadas pelo OCR, e botão `+ Linha` para inserção manual de produtos.
- **Preservação em Memória**: `_ultimoArquivoImportado` armazena o arquivo ativo em memória evitando que o operador precise fazer upload novamente caso deseje reajustar opções.


- **2026-11-03** (v3.4.0 / Plataforma v3.21.121 - Build 221): Melhorias no Módulo Cotação & Demanda — Auto-Match aprimorado (prefixos de montadoras OEM, zeros à esquerda, correção de OCR e detecção de códigos CNH na descrição), priorização de colunas tabulares, Live Match no Mapeador de Colunas e ações diretas de Vincular/Desvincular ERP na tabela de Cotação e Conferência.
# NOVO AGENTE: Guia Fundamental do ParreiraLog

Olá, novo agente (ou desenvolvedor)! Se você está lendo isso, assumiu o desenvolvimento contínuo da plataforma **ParreiraLog** (ou Parreira Plataforma). Este documento é a **espinha dorsal** do projeto. Leia-o atentamente para compreender a estrutura, os padrões de integração e, principalmente, as regras rigorosas de atualização antes de modificar o código.

---

## 1. Visão Geral e Arquitetura

O sistema é uma **Plataforma Web Multi-Modular e Multi-Tenant** desenvolvida para gestão logística e empresarial.

*   **Frontend**: Single Page Applications (SPAs) híbridas. Utilizamos tecnologias web padrão (Vanilla JS, HTML5, CSS3) sem frameworks pesados (como React ou Vue). O foco é máxima performance, leveza e facilidade de manutenção.
*   **Backend / Banco de Dados**: Google Firebase.
    *   **Autenticação**: Firebase Auth.
    *   **Banco de Dados**: Firestore (NoSQL). Rigorosamente estruturado para abrigar múltiplos clientes (Tenants) em uma única instância, garantindo o isolamento total dos dados.
*   **Estratégia Local-First**: O sistema faz uso intenso de `localStorage`. Ele sincroniza os dados da nuvem para o navegador, opera de forma performática (e até offline dependendo do módulo), e depois sincroniza as atualizações de volta para o Firestore.

---

## 2. Estrutura de Diretórios (`/platform`)

A arquitetura moderna reside na pasta `/platform`. (A antiga subpasta `/web` ainda existe como fallback legado).

*   `platform/index.html`: Portal principal. É a tela de login e o Hub centralizador (Dashboard Principal) de onde o usuário navega para os módulos.
*   `platform/shared/` (e `/core/`): Contém CSS global, scripts compartilhados de sessão, controle de tenants, logout e identidade visual.
*   `platform/modules/`: Onde a mágica acontece. Cada módulo é um "micro-frontend" isolado com seu próprio `index.html`, `css/` e `js/`:
    *   **master**: Gestão global da plataforma (criação de tenants e super-usuários). Acesso exclusivo de administradores globais.
    *   **dispatch**: Módulo de Despacho Logístico (Bússola Log). Cotação de fretes, montagem de carga, romaneios, faturas e conciliação de frete.
    *   **demanda**: Módulo de Inteligência de Demanda, Pré-venda, Cotação de Peças e Análise de Estoque. Integrado com ParreiraAuth/Firebase + busca MaxData + Firestore primário (produtos e clientes) + OCR serverless (/api/ocr).
    *   **prospeccao (MAXCRM)**: PWA Mobile Offline-first para prospecção comercial externa. Check-in de visitas com geolocalização, busca de CNPJ, questionário guiado de 12 etapas, Painel Web do Gestor (painel.html) com inteligência concorrencial territorial, exportação CSV e sync Firestore bidirecional com reconciliação forçada total (forcarSincronizacaoTotal) e diagnóstico visual inline.
    *   **wms**: Warehouse Management System (Gestão de Armazéns, endereçamento, inventário e visão 3D).
    *   **wms-coletor**: Versão do WMS estritamente otimizada para coletores móveis (Zebra/Android) utilizados na operação de piso.
    *   **erp-consultoria (Bússola Gestão)**: Análise financeira executiva, conciliação e projeções financeiras.
*   **`platform/shared/integrations/`** (v3.15.0+): Camada centralizada de integração com ERPs externos.
    *   **`erp-adapter.js`**: Contrato genérico (interface). Todo ERP deve implementar `syncClients()`, `syncProducts()`, `syncOrders()`, `syncNFs()`, `confirmDispatch()`.
    *   **`erp-registry.js`**: Registro multi-tenant. Lê do Firestore qual ERP cada tenant usa e instancia o adaptador correto. Token fica em `sessionStorage`.
    *   **`erp-ui.js`**: Interface de configuração reutilizável (Dispatch, WMS e futuros módulos).
    *   **`{erp-slug}/adapter.js`**: Implementação específica de cada ERP parceiro (ex: `acontec/adapter.js`, `maxdata/adapter.js`). Cada novo ERP ganha sua própria subpasta seguindo o mesmo contrato.
    *   **`index.js`**: Registra provedores e exporta `window.ErpIntegration` para os módulos consumirem.

> ⚠️ **IMPORTANTE — Ambiente de Desenvolvimento Canônico (desde 2026-06-17):**
> O diretório `OneDrive\Área de Trabalho\TESTE` foi **descontinuado** como ambiente de trabalho.
> Todo desenvolvimento do módulo Dispatch deve ser feito **exclusivamente** em:
> `C:\Users\Paulo H Parreira\.gemini\antigravity\scratch\platform\modules\dispatch\`
> O deploy é feito pelo script `scratch\deploy.ps1`. O TESTE é mantido apenas como histórico.


---

## 3. Padrões de Integração e Construção

*   **Isolamento Multi-Tenant**: É a **regra de segurança número 1**. Nenhuma query no Firestore deve ser feita sem referenciar o `/tenants/{tenant_id}/...`. O acesso aos dados cruza sempre a validação da sessão do usuário.
*   **Acoplamento Fraco (Adapter Pattern)**: Os módulos não devem depender criticamente de arquivos uns dos outros. Para integrações, usamos o conceito de adaptadores. Exemplo: A camada `shared/integrations/` age como tradutor entre a plataforma e o ERP parceiro externo (MaxData, Acontec, etc.).
*   **Componentização Visual**: Reutilize classes e variáveis CSS (ex: `var(--primary-color)`) do escopo global. Crie interfaces modernas, intuitivas e responsivas.

---

## 4. Ecossistema e Fluxo de Integração (Diagrama Geral)

```mermaid
graph TD
    A[Portal ParreiraLog<br>/platform/index.html] -->|Autenticação Centralizada| B(Firebase Auth / SSO)
    B -->|Sessão & Tenant ID| C{Seletor de Módulos}
    
    C -->|Acesso Global| M[Módulo Master<br>Gestão de Tenants]
    C -->|Operacional| D[Módulo Dispatch<br>Logística & Fretes]
    C -->|Inteligência Comercial| DMD[Módulo Demanda<br>Cotação & Estoque]
    C -->|Prospecção Externa| CRM[Módulo MAXCRM<br>PWA Visitas em Campo]
    C -->|Gestão de Armazém| W[Módulo WMS<br>Estoque & Mapa 3D]
    C -->|Chão de Fábrica| WC[WMS Coletor<br>Coletores RF/Zebra]
    C -->|Análise Financeira| FC[Bússola Gestão<br>Consultoria Financeira]

    ERP[(ERP Parceiro Externo<br>MaxData / Acontec)] <-->|Adapter Layer<br>shared/integrations| D
    ERP <-->|Adapter Layer<br>shared/integrations| DMD
    ERP <-->|WmsProcedures<br>Recebimento / Conferência| W
    ERP <-->|WmsProcedures<br>Bipagem e MarkAsChecked| WC
```

---

## 5. Árvores e POP (Procedimento Operacional Padrão) por Módulo

Abaixo está o detalhamento estrutural (ramificações) e os POPs de cada módulo. Os POPs são os guias passo-a-passo base para entender como cada fluxo funciona na prática.

### 5.1. Módulo Master (Administração Global)
```mermaid
graph LR
    Master[Master] --> CadTenant[Cadastro de Tenants]
    Master --> CadUser[Gestão de Usuários]
    CadTenant -->|Cria silo isolado| BD[(Firestore Isolado)]
```
**POP (Procedimento Operacional Padrão):**
*   **Cadastro de Tenant:** O Admin acessa o Módulo Master -> Novo Cliente -> Define o 'slug' (ID único, ex. `ltdistribuidora`) -> Salva. O sistema gera as permissões e o silo de banco de dados exclusivo.
*   **Gestão de Usuários:** O Admin cadastra Novo Usuário -> Define Email/Senha -> Associa ao Tenant correspondente (ou 'parreira' se for acesso super-admin) -> Salva.

### 5.2. Módulo Dispatch (Logística & Entregas)
```mermaid
graph LR
    Disp[Dispatch] --> Imp[Importação CSV/API]
    Disp --> Rot[Roteirização]
    Disp --> Acom[Acompanhamento]
    Imp -->|Gera Cargas| Rot
    Rot -->|Atribui Motorista| Acom
```
**POP (Procedimento Operacional Padrão):**
*   **Importação:** Operador exporta NF de ERP (ou recebe via API) -> Importa arquivo (ex. CSV) -> Mapeia campos (NF, Cliente, Endereço, Volumes) -> Transfere para painel local.
*   **Roteirização:** Operador seleciona NFs pendentes no dashboard -> Agrupa por região ou rota logística -> Atribui ao veículo/Motorista/Transportadora -> Emite Romaneio de Carga.
*   **Baixa e Ocorrências:** Motorista informa status -> Operador altera status para 'Entregue' (dispara Webhook/Sync) ou registra ocorrência (ex: "Destinatário Ausente", que reabre processo para reentrega).

### 5.3. Módulo Demanda & Cotação (Inteligência de Compras e Estoque)
Módulo analítico com 5 grupos estratégicos:
1. **Cotações:** Nova Cotação, Minhas Cotações, Pesquisar Peças, Cotação Concorrente e Orçamentos.
2. **Análise Estoque:** Visão Executiva & KPIs Globais, Curva ABC & Vendas, Estoque Físico & Cobertura, Sazonalidade & Calendário Agro, Cadastro Geral ERP e Carga Massiva MaxData.
3. **Ações Gerenciais:** Rupturas Comerciais, Capital Excedente & Plano de Desova, Curva X > 90d Sem Giro e Devoluções.
4. **Compras:** Sugestões unificadas de compras (Start AGORA/Safra, Fila Unificada, Reposição & Lead Time, Curva de Fornecedores).
5. **Ações Comerciais:** Positivação, Mix, Recorrência, Ticket Médio, Churn 90d e Desempenho de Vendedores.

### 5.4. Módulo MAXCRM (Prospecção Comercial em Campo)
PWA Mobile Offline-First com IndexedDB + sync Firestore:
*   **Visitas em Campo:** Check-in geolocalizado, questionário guiado de 12 etapas, fotos e diagnóstico de concorrentes.
*   **Painel do Gestor (`painel.html`):** Gestão territorial, filtro por promotor, mapa de calor e exportação de relatórios.
*   **Sincronização:** Sincronização forçada (`forcarSincronizacaoTotal`), reconciliação cruzada IndexedDB ↔ Firestore e importação/exportação de backups.

### 5.5. Módulo WMS (Warehouse Management System)
```mermaid
graph TD
    WMS[WMS] --> In[1. Inbound<br>Recebimento]
    WMS --> Arm[2. Armazenagem<br>Putaway]
    WMS --> Pick[3. Picking<br>Separação]
    WMS --> Out[4. Outbound<br>Expedição]
    WMS --> Inv[5. Inventário<br>Controle]
    WMS --> Vis[6. Visão 3D<br>Dashboard]
    
    In --> Arm
    Arm --> Pick
    Pick --> Out
    Inv -.->|Ajusta estoque| Arm
    Vis -.->|Lê wms_mock_data + wms_estoque + wms_tarefas| Arm
```
**POP (Procedimento Operacional Padrão):**
*   **1. Inbound (Recebimento):** Operador bipa a **chave NF-e (44 dígitos)** na tela de scanner → sistema chama `proc_buscar_nf_destinada` consultando a API MaxData (`/entry`). Se localizada, abre **Card de Conferência** auto-preenchido com dados do ERP (fornecedor, itens, volumes, transportadora). Em caso de divergência → registra fotos da avaria e envia relatório.
*   **2. Armazenagem (Putaway):** Sugestão de endereços vazios baseados em tipo e cubagem -> Operador move -> Confirma operação no app Web.
*   **3. Picking (Separação):** Ondas de separação otimizadas no Mapa Visual -> Vai ao endereço -> Coleta SKU -> Leva à área de packing.
*   **4. Outbound (Expedição):** Conferência final -> Etiqueta de transporte -> Despacha.
*   **5. Inventário:** Bloqueio contábil -> Bipagem de endereços e contagem cega -> Reconciliação no ERP.
*   **6. Visão 3D (Dashboard):** Visualizador Three.js usando InstancedMesh para renderizar até 12.349+ endereços.

### 5.6. Módulo WMS Coletor (Chão de Fábrica)
```mermaid
graph LR
    Col[WMS Coletor] --> Task[Fila de Tarefas]
    Task --> Bip[Bipagem Código de Barras]
    Bip --> Conf[Confirmação de Ação]
    Conf -.->|Sync Real-time| WMS[WMS Desktop / MaxData]
```
**POP (Procedimento Operacional Padrão):**
*   **Operação Mobile:** Operador loga com credencial no browser do coletor Zebra/Android -> Bipagem de produtos e endereços -> Ao finalizar conferência, envia `PUT /entry/markaschecked` alterando o status da NF na Tela 102 do MaxData de PENDENTE para CONCLUÍDO.

### 5.7. Módulo Bússola Gestão (ERP Consultoria / Projeções Financeiras)
```mermaid
graph LR
    FC[ERP Consultoria] --> Imp[Importação Maxdata 343]
    FC --> Proj[Motor de Projeções]
    FC --> Dash[Dashboard Visual]
    FC --> Exp[Exportação SheetJS]
    Imp -->|Extração Local| Proj
    Proj -->|Gera Meses Futuros| Dash
```
**POP:**
*   **Acesso e Seleção (Multi-tenant):** Usuário acessa o módulo e seleciona/cria o cliente desejado na tela inicial.
*   **Calibração (uma vez por cliente):** Usuário acessa "Importar PDF" → clica em "Calibrar" → faz upload do PDF "834 - Fluxo de Caixa Mensal" (Janeiro a Maio) e do Excel (com abas JANEIRO, FEVEREIRO...). O motor `PdfMapper` detecta colunas por posição X no PDF, lê cada aba do Excel e compara valores: se o valor de qualquer mês bater → vínculo criado. Ao mapear 100%, clica em "🔒 Travar Mapeamento" → salvo permanentemente no Firestore.
*   **Importação de Dados Reais:** Após calibrado, usuário arrasta qualquer PDF 834 mensal → sistema aplica o mapeamento automaticamente e salva os valores por mês no Firestore.
*   **Projeções:** Usuário define premissa de crescimento (ex: 5% a.m). O sistema replica automaticamente a base dos dados reais para os meses futuros.
*   **Exportação:** Em "Exportar Excel", o módulo consolida todas as abas mensais com saldo e variação, e emite o arquivo original em padrão Contábil.

---

## 6. O Processo de Atualização e Deploy (REGRA DE OURO)

Nossa esteira de atualização tem um fluxo cravado em pedra para **evitar perda de dados e assegurar redundância**. Todas as vezes que um novo recurso for finalizado, seja uma correção ou grande fase de projeto, siga obrigatoriamente nesta ordem:

> 🚨 **REGRA ABSOLUTA PARA AGENTES — LEIA ANTES DE QUALQUER DEPLOY**
>
> **NUNCA use `git push` direto para a branch `main`.**
> **NUNCA faça `git push origin staging:main` ou merge manual de branches.**
> **NUNCA promova para produção sem a aprovação explícita do usuário.**
>
> O único fluxo permitido é:
> 1. **Deploy em Homologação:** use SEMPRE o script `.\deploy.ps1` (nunca `git push` manual). Ele faz backup, commit e push para `staging`.
> 2. **Aguarde** o usuário testar no ambiente de homologação e dar aprovação explícita.
> 3. **Promoção para Produção:** somente após aprovação, use `.\promote.ps1`. Nunca antes.
>
> Ignorar este processo coloca código não testado em produção e compromete a operação em tempo real dos clientes.

> 🚨 **REGRA ABSOLUTA — PROIBIDO ABRIR NAVEGADOR PARA TESTES (SUBAGENTES)**
> O agente está **terminantemente proibido de abrir o navegador** (seja via Edge, Chrome, subagente de browser ou scripts de automação visual) para testar o funcionamento, telas, formulários ou fluxos da aplicação.
> **Procedimento Obrigatório:** Conclua a implementação, faça a validação estática/sintática e o deploy para homologação via deploy.ps1. Em seguida, **solicite diretamente ao usuário (Paulo Parreira) que faça os testes no navegador**.
> *Regra incluída em 2026-11-03 por ordem expressa do usuário (Paulo Parreira).*

### Passo 1: Backup Preventivo em Camadas (ANTES de qualquer alteração)
**OBRIGATÓRIO antes de tocar em qualquer código.** Essa etapa garante que existe uma cópia de segurança íntegra do estado atual caso algo dê errado durante o desenvolvimento.

**Procedimento (rotação em camadas):**
1.  **Camada 2 ← Camada 1:** Copiar todo o conteúdo de `platform backup 1/` → para `platform backup 2/` (sobrescreve o backup mais antigo).
2.  **Camada 1 ← Produção:** Copiar todo o conteúdo de `platform/` (código atual/produção) → para `platform backup 1/`.

**Estrutura de pastas envolvidas (raiz do projeto):**
```
scratch/
├── platform/              ← Código atual (produção)
├── platform backup 1/     ← Backup recente (snapshot pré-alteração)
└── platform backup 2/     ← Backup mais antigo (segurança extra)
```

> ⚠️ **Nunca pule esta etapa.** Somente após confirmar que os backups foram concluídos com sucesso, inicie as modificações no código.

### Passo 2: Atualizar este documento (NOVO_AGENTE.md)
Se a sua implementação introduzir um novo módulo, mudar a arquitetura ou alterar algo base na estrutura, edite **primeiro** este arquivo para manter a "espinha dorsal" atualizada. (Você já fez isso para ver as árvores do sistema acima!).

### Passo 3: Executar e validar Melhorias
Garanta que as modificações foram testadas e estão funcionais localmente no projeto.

### Passo 4: Atualizar a Versão
Modifique o controle de versão do sistema. Atualize o arquivo `platform/version.json` (ou manifest/json do módulo modificado). Crie uma nova nota de `last_change`, suba o número principal da `version` e atualize a data e a `build`.

> 🚨 **REGRA OBRIGATÓRIA — VERIFICAR VERSÃO ANTES DE QUALQUER COMMIT**
> O contexto do agente pode estar truncado ou desatualizado em sessões longas.
> **NUNCA use um número de versão de memória ou de sessões anteriores.**
> **Antes de nomear qualquer versão em commits, mensagens ou código, LEIA SEMPRE o arquivo `platform/version.json`:**
> ```powershell
> Get-Content "platform/version.json"
> ```
> A versão atual é a fonte da verdade. Incremente a partir dela (ex: `3.16.0` → `3.16.1`).
> Ignorar esta regra gera commits com versões erradas e histórico inconsistente.

> 🚨 **REGRA OBRIGATÓRIA — SEMPRE INFORMAR MÓDULO E VERSÃO AO USUÁRIO**
> Ao concluir qualquer deploy (mesmo pequenos ajustes de UI ou texto), **sempre informe ao usuário o módulo atualizado e a versão gerada**, no seguinte formato de tabela:
>
> | Campo | Valor |
> |---|---|
> | **Módulo** | `nome-do-modulo` |
> | **Arquivo** | `nome-do-arquivo.js` (ou `index.html`, etc.) |
> | **Versão** | `v1.X.Y` |
> | **Commit** | `hash curto` |
> | **Branch** | `staging → main` |
>
> Nunca finalize um deploy sem comunicar explicitamente o módulo, o arquivo alterado e o número da versão.
> Regra registrada em 2026-09-04 a pedido do usuário (Paulo Parreira).

### Passo 5: Subir Deploy para Homologação (`deploy.ps1`)
Abra o terminal do PowerShell na raiz do projeto (`C:\Users\Paulo H Parreira\.gemini\antigravity\scratch`) e rode o comando:
```powershell
.\deploy.ps1
```

**O que o script faz por baixo dos panos?**
1.  **Backup em Camadas (redundância adicional):** Copia a versão antiga de segurança `backup 1` → para a pasta `backup 2`.
2.  Depois copia o código atual de produção `platform/` → para a pasta de segurança `backup 1`. (Faz o mesmo com o diretório web).
3.  **Controle de Versão Git:** Executa `git add .`, faz um commit com a data/hora exata do deploy, e envia para a branch de homologação (`git push origin staging`).
4.  **Deploy em Staging**: O Vercel escuta a branch `staging` do GitHub e reconstrói o ambiente de homologação.

### Passo 6: Validação pelo Usuário e Promoção para Produção (`promote.ps1`)
> ⚠️ **REGRA DE OURO CRÍTICA: NUNCA DEPLOYE PARA PRODUÇÃO SIMULTANEAMENTE COM HOMOLOGAÇÃO.**
> O ambiente de homologação (`staging`) existe especificamente para proteger a produção de falhas ou comportamentos inesperados. 
> 
> **Fluxo obrigatório (regra geral):**
> 1. Execute o deploy em homologação (`deploy.ps1`).
> 2. Solicite e aguarde a validação de testes do usuário no ambiente de staging.
> 3. **Apenas após a aprovação/confirmação explícita do usuário**, promova as alterações para produção executando:
> ```powershell
> .\promote.ps1
> ```
> O script `promote.ps1` fará o merge seguro de `staging` em `main` e enviará a versão estável para a Vercel de produção.

---

### 🚦 Política de Deploy por Módulo (EXCEÇÕES AUTORIZADAS)

> ⚠️ As regras abaixo foram definidas explicitamente pelo usuário (Paulo Parreira) e substituem a regra geral acima **apenas para os módulos listados**. Para qualquer módulo **não** listado, aplica-se sempre a regra geral (staging → aprovação → promote).

| Módulo | Pasta | Política de Deploy | Rationale |
|---|---|---|
| **3.21.37** | 2026-09-17 | Integrações ERP / Despacho: Resolução robusta de tenant no `ErpUI` e `ErpRegistry` via URL pathname (`/centralpecas`), query string, `parreira_session` e fallbacks. Elimina erro `tenantId é obrigatório para salvar config` e impede que a tela de integração pareça desconfigurada ao recarregar a página. |
| **3.21.36** | 2026-09-17 | WMS Coletor (v3.18.10): Suporte provisório para NFs homologadas 15105, 15107 e 35845 (concluídas na Tela 102 do ERP MaxData) com carga de SKUs e códigos de barras para conferência física no coletor, com filtro de descarte automático após recebimento. |
| **3.21.35** | 2026-09-17 | Ambientes / Licenças HML: Restauração da Bússola Gestão para `centralpecas_hml` e Cotação para `centralpecas`. Ativação da faixa amarela de homologação quando o tenant autenticado for de testes (`_hml`). |
| **3.21.34** | 2026-09-16 | WMS Coletor (v3.18.9): Fluxo de recebimento e conferência de NF no coletor 100% integrado ao ERP MaxData (proxy HTTPS anti Mixed-Content, busca por chave ou número de NF, carga de itens para conferência cega/aberta, consultas Firestore index-safe e listagem de NFs pendentes do ERP na Doca). |
| **3.21.32** | 2026-09-16 | Hub / Licenças: Sincronização em tempo real das licenças do tenant via Firestore e `platform_tenants_registry`. Correção dos módulos padrão da Central Peças (`centralpecas`), habilitando o card Cotação (`demanda`) e ocultando Bússola Gestão. |
| **3.21.37** | 2026-09-17 | Integrações ERP / Despacho: Resolução robusta de tenant no `ErpUI` e `ErpRegistry` via URL pathname (`/centralpecas`), query string, `parreira_session` e fallbacks. Elimina erro `tenantId é obrigatório para salvar config` e impede que a tela de integração pareça desconfigurada ao recarregar a página. |
| **3.21.36** | 2026-09-17 | WMS Coletor (v3.18.10): Suporte provisório para NFs homologadas 15105, 15107 e 35845 (concluídas na Tela 102 do ERP MaxData) com carga de SKUs e códigos de barras para conferência física no coletor, com filtro de descarte automático após recebimento. |
| **3.21.35** | 2026-09-17 | Ambientes / Licenças HML: Restauração da Bússola Gestão para `centralpecas_hml` e Cotação para `centralpecas`. Ativação da faixa amarela de homologação quando o tenant autenticado for de testes (`_hml`). |
| **3.21.34** | 2026-09-16 | Hub / Cotação: Habilitação do módulo Cotação para o tenant Central Peças (`centralpecas`), remoção de Bússola Gestão e sincronização em tempo real das licenças do tenant com o Painel Master. |
| **3.21.31** | 2026-09-16 | Hub / Ocultação Estrita de Módulos: Módulos não contratados pelo tenant agora são completamente ocultados do Hub (`display: none`), não aparecendo para o cliente. Corrigida desestruturação de `aliases` no loop de permissões. |
| **3.21.30** | 2026-09-16 | Hub / Identidade (Transparência de Tenant): Exibição explícita do nome e slug da empresa no cabeçalho do Hub da plataforma (`{Role} • {Empresa} ({Tenant})`) e no cartão inicial do MAXCRM, eliminando dúvidas sobre qual empresa está autenticada na sessão. |
| **3.21.29** | 2026-09-16 | Segurança / Multi-Tenant (Isolamento e Precedência Absoluta): Correção de conflito de sessão entre tenants no Despacho Logístico quando acessado por URL direta (precedência absoluta do tenant da URL sobre sessões gravadas em storage, descartando sessões divergentes no SSO). Restrição do Painel Admin (Master) exclusivamente ao tenant 'parreira'. Bloqueio funcional e visual de módulos não contratados no Hub e validação de permissões no Bússola Gestão (ERP Consultoria) e MAXCRM. |
| **3.21.27** | 2026-09-16 | Despacho Logístico (v3.21.27): Correção de transportadoras de redespacho (TRANSPORTE TUERE) na Conferência de Fatura. Inclusão no seletor independente de valor pré-calculado, alocação de taxas por volume/TDA ao fornecedor de redespacho no motor de cálculo de frete, conciliação balanceada da fatura da transportadora principal (desconto do redespacho) e reparo retroativo de lançamentos no Firestore. |
| **3.21.25** | 2026-09-16 | Arquitetura / Autenticação (Modelo A): Implantação do Login Unificado por Tenant com Matriz de Permissões por Módulo. Validação de perfil no ParreiraAuth (`users_index` + `tenants/{id}/users`), matriz dinâmica de módulos no Hub da plataforma, SSO transparente no Despacho Logístico (bypassa modal de login se já autenticado) e suporte a autenticação rápida por PIN de 4 dígitos em terminais de bancada de expedição. |
| **3.21.24** | 2026-09-15 | Hub / Login: Correção do loop de redirecionamento para o módulo despacho (tenant centralpecas). Removido o redirecionamento forçado de tenants não-parreira para /:tenant no index.html; o hub da plataforma agora permanece acessível a todos os tenants autenticados. Limpeza de parreira_session_ls nos logouts e suporte a logout explícito no login.html sem BOM UTF-8. |
| **3.21.23** | 2026-09-12 | Despacho Logístico / Master: Correção do redirecionamento e carregamento de usuários no modal de login em ambiente de homologação (_hml). Provisionamento de centralpecas_hml no Firestore (doc, subcoleção users com admin CENTRAL PEÇAS e legacy_store/app_users) e implementação de fallback transparente no app.js de dispatch para tenants HML sem perfil próprio. Adição de centralpecas_hml no mockTenants do Master Admin. |
| **3.21.22** | 2026-09-12 | Master Panel (v1.4.3): Correção de layout da sidebar com banner de homologação (classe has-staging-banner) e integração do indicador de versão no sticky footer do painel administrativo. |
| **3.21.21** | 2026-09-12 | MAXCRM (v1.2.0): Motor e UI de importação de clientes territorial com mapeamento das 20 colunas da planilha (XLSX/CSV), upload interativo no Painel e no App, correção de rotas Firestore (tenants/parreira/empresas), resolução de erro de sincronização e busca com normalização de acentos. Carga completa dos 449 cadastros no Firestore. |
| **3.21.20** | 2026-09-12 | MAXCRM (v1.1.1): Exibição dinâmica da versão do sistema na top-bar e no modal de perfil do usuário. |
| **3.21.19** | 2026-09-12 | Roteamento Opção A: Desvinculação da rota /centralpecas (Despacho Logístico) e links diretos com sincronização de permissões no Master. |---|
| **Bússola Log** | `dispatch` | 🔴 **Staging obrigatório** — aguardar aprovação explícita antes do `promote.ps1` | Operação logística em tempo real. Bugs afetam clientes e motoristas diretamente. |
| **Intelig. Demanda** | `demanda` | 🟢 **Deploy direto em produção** — pode rodar `deploy.ps1 + promote.ps1` na mesma sequência sem aprovação intermediária | Autorizado pelo usuário em 2026-09-04. Iterações frequentes liberadas. |
| **Bússola Gestão** | `erp-consultoria` | 🟢 **Deploy direto em produção** — pode rodar `deploy.ps1 + promote.ps1` na mesma sequência sem aprovação intermediária | Módulo de gestão interna, sem impacto operacional imediato. Iterações frequentes autorizadas pelo usuário em 2026-08-20. |
| **WMS / WMS Coletor** | `wms`, `wms-coletor` | 🟢 **Deploy direto em produção** — rodar `deploy.ps1 + promote.ps1` na mesma sequência até segunda ordem | Atualizações e melhorias diretas em produção autorizadas pelo usuário em 2026-09-01. |
| **MAXCRM** | `prospeccao` | 🟢 **Deploy direto em produção** — rodar commit+push direto para `main` sem staging intermediário até segunda ordem | PWA de prospecção comercial em desenvolvimento ativo. Iterações frequentes autorizadas pelo usuário em 2026-09-12. |
| **Master** | `master` | 🔴 **Staging obrigatório** | Gestão de tenants e permissões. Erro pode bloquear acesso de todos os usuários. |

**Como aplicar na prática:**

```powershell
# ✅ Bússola Gestão (erp-consultoria) — direto em produção (autorizado):
.\deploy.ps1; .\promote.ps1

# 🔴 Bússola Log (dispatch) — OBRIGATÓRIO aguardar usuário:
.\deploy.ps1
# → PARE AQUI. Informe o usuário que o deploy de homologação foi feito.
# → Aguarde aprovação explícita antes de rodar:
.\promote.ps1
```

> 💡 **Dica crítica para o agente:** Ao final de qualquer deploy no módulo **dispatch (Bússola Log)**, sempre pergunte explicitamente ao usuário:
> *"Deploy em homologação concluído (v3.X.Y). Deseja que eu promova para produção agora?"*
> **Nunca assuma aprovação implícita para o módulo de despacho.**

---

Bem-vindo ao desenvolvimento! Siga as diretrizes, respeite o processo de deploy em camadas, e vamos juntos evoluir a plataforma.


---

## 7. Histórico de Versões Relevantes

| Versão | Data | Mudanças Principais |
| **3.21.153 (WMS v2.12.1 / Coletor v3.23.12)** | 2026-12-08 | Multi-filial por Usuário (`auth.js`, `wms-usuarios.js`, `wms-filial.js`, `coletor-core.js`): (1) Cadastro de Usuário ganhou `filialPadraoEmpId` (filial preferencial que abre automaticamente ao logar) e `filiaisPermitidas` (filiais liberadas), preenchidos automaticamente na importação `GET /v2/users` quando a API informar empresa/filial; (2) `WmsFilial.resolverFilialDoUsuario()` aplica a filial do usuário tanto no WMS Web quanto no Coletor sem sobrescrever outras lojas no Firestore (`ouvir()` respeita `filialPadraoEmpId`); (3) Fix `COLETOR_VERSION = '3.23.12'` em `coletor-core.js` eliminando o banner persistente de atualização. |
| **3.21.150 (WMS v2.12.0)** | 2026-12-08 | Padrão universal de filtros livres por coluna em todas as grids do WMS (`wms-grid-filters.js` + `wms.css`, inspirado no padrão `.filter-input` do Despacho Logístico): injeta automaticamente uma linha de inputs livres (`🔍`) no `<thead>` de todas as grids do sistema (Cadastros, Usuários, Filiais, Clientes, Produtos, Estoque, Endereçamento, Entrada, Saída, Controle, Divergências, Relatórios), ignorando colunas de ações/checkbox e modais, com filtro combinado (AND) sem acentos/maiúsculas e botão `✕ Limpar`. |
| **3.21.146 (WMS v2.11.0 / Coletor v3.23.7)** | 2026-12-08 | Implantação Operacional WMS: (1) **Inventário de Implantação & Reconciliação `SEM ENDEREÇO`** (`wms-store.js`, `wms-erp-catalog.js`, `controle.js`, `coletor-putaway.js`): `salvarItemInventariado()`, `finalizarInventario()` e Putaway recalculam `SEM ENDEREÇO = Saldo ERP − Σ Endereçado` (suportando o mesmo SKU em Picking + múltiplos Pulmões sem duplicar saldo), removendo o gerador `Math.random()` de `criarInventario()`; (2) **Embalagens, Múltiplos e Caixa Master com EANs distintos** (`cadastros.js`, `wms-erp-catalog.js`, `coletor-inventario.js`): modal `📦 Embalagens` por produto persistido no Firestore (`wms_config/produtos_embalagens`) e reconhecido automaticamente no Coletor com fator de conversão; (3) **Quebra configurável de Picking/Pulmão & Roteamento Estoquista vs Empilhadeira** (`configuracoes.js`, `wms-usuarios.js`, `saida.js`, `picking-app.js`): quebra por saldo insuficiente, quebra por Caixa Master condicionada à fila da empilhadeira abaixo de `X` tarefas pendentes, e campo `funcaoOperacional` filtrando tarefas no Coletor; (4) **Sync Automático por Setor** (`wms-integration.js`, `wms-filial.js`): Recebimento (5 min), Expedição/Pedidos (15s) e Caixa/Retorno NF-e (15s) configuráveis. |
| **3.21.145 (WMS v2.10.0 / Coletor v3.23.6)** | 2026-12-07 | Fechamento do roadmap WMS & Coletor: (1) **Ponte WMS Expedição → Despacho Logístico** (`saida.js` → `liberarExpedicao()`): localiza NFs da expedição em `tenants/{t}/dispatches_db` e grava `wmsExpedicaoId`, `wmsStatus: 'EXPEDIDO'`, `wmsLiberadoEm`, `wmsMotorista`, `wmsPlaca` e `wmsVolumes`; (2) **Usuários / Conferentes do MaxData** (`wms-maxdata-auth.js` → `fetchUsers()`, `wms-usuarios.js` → `importarMaxdata()`): importa usuários via `GET /v2/users` mantendo o mesmo ID numérico (`maxdataId`) e `wms-procedures.js` passa a enviar o `maxdataId` do usuário logado no `PUT /entry/{id}/markaschecked`; (3) **Coletor multi-filial** (`coletor-core.js`, `coletor-conferencia.js`, `coletor-putaway.js`, `coletor-inbound.js`, `coletor-screens.js`, `picking-app.js`): suporte a `getBranchSuffix()` isolando caches locais na Filial 5. |
| **3.21.144 (WMS v2.9.0 / Coletor v3.23.5)** | 2026-12-05 | Prioridade 4 WMS — Isolamento Multi-Filial de Estoque e Operação (`wms-filial.js`, `wms-core.js`, `wms-store.js`, `wms-sync.js`, `wms-erp-catalog.js`, `estoque.js`, `controle.js`, `saida.js`, `entrada.js`, `locations.js`, `bi_operacional.js`): (1) `WmsFilial.getEmpId()` / `getEmpSuffix()` retorna `''` para Matriz (`empId 1`, preservando 100% dos caminhos atuais) e `'_emp' + empId` (ex.: `'_emp5'`) para filiais adicionais; (2) `window.getBranchSuffix()` isola `wms_mock_data`, pedidos, ondas, picking, kardex, ajustes, inventários e transferências por filial, mantendo `wms_cadastros` (clientes/filiais) e `wms_config` compartilhados; (3) `WmsStore` isola `enderecos_empN`, `receipts_empN`, `putaway_empN`, `WmsSync` isola `wms_snapshots_empN` e `WmsErpCatalog` isola `wms_catalog_chunks_empN`, `sem_endereco_empN` e o IndexedDB da filial; (4) listener `wms-filial-changed` recarrega automaticamente endereços, snapshots e catálogo ao trocar a Filial Ativa. |
| **3.21.143 (WMS v2.8.0)** | 2026-12-05 | Prioridade 3 WMS — Eliminação de mocks de Entrada/Controle/Auditoria e Ajuste de Estoque integrado ao MaxData (`entrada.js`, `controle.js`, `wms-integration.js`, `wms-sync.js`): (1) `entrada.js` passa a ler docas de `wms_cadastros.docas`, conferências reais de `wms_receipts` e remove seeds fictícios (`AG-001..006`, `CONF-001..003`, `PUT-001..005`), além de sincronizar `wms_putaway` via `WmsSync`; (2) `controle.js` remove seeds simulados de inventário (`INV-001..002`), ajuste (`AJ-001..002`), Kardex (`DEMO`), Contagem Rotativa (passa a calcular por Rua real de `wms_mock_data`) e Log de Operações (passa a ler `wms_kardex` + `wms_sync_log`); (3) `novoAjuste()` e `aprovarAjuste()` com trava gerencial (`WmsFilial.isGerente()`), gravação no Firestore (`WmsStore.salvarEndereco`) e envio completo ao MaxData em `wms-integration.js` (`POST /adjustmentstock` → `/items` → `/conclude`). |
| **3.21.142 (WMS v2.7.0)** | 2026-12-05 | Prioridade 2 WMS — Saída / Separação integrada ao MaxData (`saida.js`, `wms-sync.js`, `wms-integration.js`, `erp-ui.js`): (1) removida a semente fictícia `PED-001..004` em `getPedidosMock()` (limpa registros legados antigos automaticamente); (2) criada `window.sincronizarPedidosERP()` + botão **Sincronizar Pedidos (MaxData)** na tela Formação de Ondas (e conectado em `ErpUI → Sincronizar Pedidos`), importando vendas via `GET /v2/sale`, itens via `GET /sale/{id}/items` e NF-e via `GET /fiscal/venda/{id}` para `wms_pedidos` e `erp_vendas`; (3) resolução automática do endereço de picking em `wms_mock_data` (`_resolverEnderecoPicking`) e correção da trava de estoque insuficiente em `liberarOnda()` antes de alterar a onda para `SEPARANDO`; (4) `'wms_pedidos': 'pedidos'` adicionado ao `WmsSync` e `'sales-orders': 'sale'` mapeado no conector MaxData. |
| **3.21.141 (WMS v2.6.0 / Coletor v3.23.4)** | 2026-12-05 | Prioridade 1 WMS — Cloud Sync em lotes (chunks < 1 MB no Firestore) via `wms-erp-catalog.js`: (1) **Catálogo ERP (~19.027 produtos)** publicado automaticamente após `syncProducts()` em `tenants/{t}/wms_catalog_chunks/{meta,chunk_N}` (sem `_busca`, reconstruído localmente ao hidratar) e hidratado automaticamente em novos PCs/Coletores; (2) **Saldo SEM ENDEREÇO** sincronizado em `tenants/{t}/wms_config/sem_endereco_{meta,chunk_N}` após carga inicial e baixas/devoluções; (3) **Clientes (~3.700+)** sincronizados em `tenants/{t}/wms_config/clientes_{meta,chunk_N}` via `importClients()` e `cadastros.js` com re-renderização automática (`wms:clientes-atualizados` / `wms:catalogo-atualizado`); (4) **Coletor Inventário** (`coletor-inventario.js`) corrigido de `wms_mock_cadastros` para `wms_cadastros` + fallback assíncrono em `WmsErpCatalog.findByCode()`. |
| **3.21.140 (WMS v2.5.1)** | 2026-12-04 | Fix WMS Integrações (`wms-filial.js`, `wms/index.html`, `wms-core.js`, `erp-ui.js`): conectado o painel **Filial Ativa — Parâmetro Gerencial** (`Testar Filiais`, `Definir como Filial Ativa`, atalho `Cadastrar Filiais`) diretamente dentro de `#view-cfg-integracao` (`#wms-filial-container`, acima de `#erp-config-container`), pois a view real de Integrações do WMS usa `ErpUI` em vez de `view-dynamic`. Bloqueada também a edição do formulário `ErpUI` no contexto `wms` para usuários não gerentes, mantendo `erp_config/settings` e `wms_config/integration` sincronizados ao definir a filial ativa. |
| **3.21.139 (WMS v2.5.0 / Coletor v3.23.3)** | 2026-12-04 | WMS multi-filial MaxData. (1) **Cadastros → Filial** ganhou `empIdErp`, `terminalErp` e `conferidorIdErp`; o cadastro de filiais é espelhado em `tenants/{t}/wms_config/filiais` (`saveCadastroData` → `WmsFilial.pushFiliais`). (2) Novo `modules/wms/js/wms-filial.js` (`window.WmsFilial`): **Filial Ativa é parâmetro gerencial** (roles `supervisor`/`admin`/`master`) no painel "Filial Ativa — Parâmetro Gerencial" em Configurações → Integração, com teste de autenticação por filial (`403` = terminal não cadastrado na filial). Grava `filialAtiva` + `empId`/`terminal`/`conferidorId` em `tenants/{t}/wms_config/integration`; listener `onSnapshot` propaga a troca para todos os computadores e coletores (invalida o token JWT ao mudar de filial). (3) Operador: campos de integração desabilitados, `salvarCfgIntegracao` bloqueado e apenas **badge somente leitura** da filial no cabeçalho do WMS e do Coletor. (4) Coletor (`coletor-core.js`) prioriza a `filialAtiva` de `wms_config/integration` sobre `erp_config/settings`; `wms-core.js` preserva `filialAtiva`/`conferidorId` ao hidratar do Firestore. Pendente na TI: cadastrar o terminal nas filiais 2, 4 e 5 do MaxData. |
| **3.21.136 (Dispatch v3.25.13)** | 2026-12-02 | Despacho Logístico (v3.25.13): Adicionada função de **Exportar Excel (.xlsx)** no **Cadastro de Clientes** (`window.exportClientsToExcel` em `app.js` + botão `Exportar Excel` ao lado de `Importar Excel/CSV` em `index.html`). Gera planilha via SheetJS (com autofiltro, largura de colunas ajustada e fallback CSV UTF-8 BOM) respeitando os filtros ativos (busca e `Sem Cobertura`), incluindo Código, Nome/Razão Social, CNPJ/CPF, Cidade/UF, Bairro, Endereço, Telefone, Taxa Região (%) e Cobertura Logística. |
| **3.21.135 (Dispatch v3.25.12)** | 2026-12-02 | Despacho Logístico (v3.25.12): (1) **Performance na Cotação e Montagem de Carga** — cache incremental (`upsertDispatchInCache` / `removeDispatchFromCache`) com TTL de 5 min e deduplicação de requisições simultâneas (`_dispatchesDbInflight`) em `utils.js`, eliminando o wipe total do cache de 4.100+ documentos ao confirmar/remover despachos ou receber snapshots, além de busca não-bloqueante do último despacho por cliente em `selectClient`/`calculateAndSave` (`app.js`); (2) **Proteção do Cadastro de Clientes** — inclusão de `clients` em `CRITICAL_KEYS` (anti-evicção de `localStorage` e anti-rollback em snapshots legados vazios/reduzidos em `utils.js`), correção do overwrite por array vazio em `renderClientsList` e auto-recuperação automática via `reloadClientsFromCloud()` sem precisar de F5. |
| **3.21.134 (Dispatch v3.25.11)** | 2026-11-27 | Despacho Logístico (v3.25.11): Correção na Conferência de Fatura (`processInvoicePayment` em `app.js`): (1) gravação atômica única no mesmo `batch.commit()` para `dispatches_db` e `invoice_history_db`, eliminando o bug onde uma NF ficava marcada como Paga mas sem fatura na Análise de Faturas; (2) `try/catch/finally` + timeout (10s leitura / 20s commit), garantindo que o botão nunca mais trave em "Processando..."; (3) atualização correta dos caches em memória (incluindo redespacho); (4) ampliação do botão **Recuperar** (`recoverInvoiceFromAuditLog`) para detectar também NFs pagas órfãs (últimos 90 dias) em `dispatches_db` sem registro em `invoice_history_db`. |
| **3.21.133 (WMS v2.4.1)** | 2026-11-27 | Transferência de Endereço passa a movimentar o estoque de verdade (endereço→endereço e SEM ENDEREÇO→endereço), com validação de saldo/destino, Kardex e gravação no Firestore `tenants/{t}/enderecos` — fonte oficial dos endereços (o `wms-core` regrava o `wms_mock_data` local a partir dele, então movimentações só locais sumiam). Antes, endereço→endereço apenas registrava o histórico. Consulta de Estoque vazia agora orienta a carga inicial do saldo ERP. |
| **3.21.132 (WMS v2.4.0)** | 2026-11-27 | Integração ERP passa a alimentar o WMS de fato. Antes, "Sincronizar Produtos" gravava na base da Cotação (Firestore `demanda/techbase/products`) e "Sincronizar Clientes" na do Despacho — o WMS lê `wms_cadastros` e `wms_mock_data` e ficava vazio. Novo `wms-erp-catalog.js` (`window.WmsErpCatalog`, IndexedDB): catálogo de ~19 mil produtos com busca/paginação no Cadastro de Produtos, "Saldo ERP" informativo e carga inicial SEM ENDEREÇO na Consulta de Estoque, distribuição via Transferência (origem SEM ENDEREÇO), clientes do ERP no Cadastro de Clientes e identificação de código desconhecido no Coletor. |
| **3.21.131 (WMS v2.3.2)** | 2026-11-27 | Integração MaxData — recebimento: baixa da NF de entrada pelo endpoint oficial `PUT /v2/entry/{id}/markaschecked` com body `{ conferidorId, pendente: false }`. Removidas 3 chamadas inexistentes na API (`PUT /entry/checkin`, `PUT /entry/markaschecked` sem ID, `PUT /entry/{id}`). Finalização da conferência no Coletor deixou de depender de `window.WmsIntegration` (não carregado no Coletor) e uma falha no ERP não bloqueia mais a finalização local. Novo campo opcional `conferidorId`. |
| **3.21.130 (WMS v2.3.1)** | 2026-11-26 | Integração MaxData — renovação automática do token JWT (válido 1h). Expiração real lida do JWT (`expiresAt`, com nanossegundos normalizados), renovação preventiva faltando 3 min, retry automático em HTTP 401, token amarrado a empId+terminal e deduplicação de renovações. Novo `modules/wms/js/wms-maxdata-auth.js` (`window.WmsMaxdataAuth`) usado pelo conector/poller (`wms-integration.js`) e `wms-procedures.js` (WMS e Coletor); `shared/integrations/maxdata/adapter.js` com `_fetchWithAuth`. Chaves oficiais do integrador `CENTRALROLAMENTOS` como padrão. |
| **3.21.129 (WMS v2.3.0)** | 2026-11-26 | WMS Gestão de Armazém (v2.3.0): Implementação da codificação e nomenclatura física real de vigas/porta-paletes conforme etiqueta padrão industrial (RUA, PRÉDIO, APTO em bloco invertido preto com QR Code + ID de endereço). Customização flexível de rótulos (permitindo renomear Rua, Prédio, Apto para Corredor, Bloco, Vão, etc.) e adição de campos customizados dinâmicos no cadastro de endereços para preservar regras e sistemas legados de clientes sem perda de dados. Renderização ZPL II nativa e impressão térmica/HTML fiel à etiqueta física. |
| **3.21.119 (Dispatch v3.25.9)** | 2026-10-30 | Despacho Logístico (v3.25.9): Implementação da funcionalidade **Ativar/Desativar Transportadoras** (soft-disable). (1) Botão de alternância com 1 clique (`toggleCarrierStatus`) na tabela de Parâmetros de Cálculo; (2) Badge visual de alto contraste (`🟢 ATIVA` / `🔴 INATIVA`) e atenuação visual na linha de transportadoras inativas; (3) Checkbox no formulário de cadastro/edição (`newCarrierAtivo`); (4) Filtro por status (Todas, Somente Ativas, Somente Inativas); (5) Bloqueio/exclusão automática de transportadoras inativas no cálculo de cotação de frete (`calculateAndSave`), no seletor de coleta FOB, nas listas de sugestão de troca de transportadora (`carrier-switch.js`) e no autocomplete de redespacho; (6) Preservação total de parâmetros, tabelas de frete, regras e histórico de faturas/despachos com possibilidade de reativação imediata a qualquer momento com apenas 1 clique. |
| **3.21.107 (Dispatch v3.25.5)** | 2026-10-16 | Despacho Logístico (v3.25.5): Correção na Conferência de Fatura com divergência (`forceInvoicePayment` e `confirmEstorno`) via helper unificado `window.verifySupervisorCredentials(pass)` (suporte a roles `supervisor`, `admin`, `master`, `adm`, `gerente`, `diretor`, `direcao`, validação por SHA-256 `senhaHash`, `pin` e texto puro `pass` no cache local e Firestore `tenants/{tenantId}/users` Modelo A + fallback Master `parreira`). Correção do `window.showToast` onde o 2º argumento `'error'` causava `setTimeout(..., NaN)` (0ms) e sumia instantaneamente; agora exibe alerta vermelho por 6,5s + mensagem de erro persistente dentro do modal (`#invoiceSupervisorError` / `#invoiceEstornoError`). |
| **3.21.80** | 2026-10-07 | WMS / WMS Coletor (Fases P2 e P3): Implementação da fila transacional offline com IndexedDB (`wms-offline-queue.js`) no coletor mobile (opera 100% sem sinal Wi-Fi e sincroniza no retorno). Separação de pedidos unificada em tempo real (`saida.js` ➔ `picking-app.js`) com persistência em Firestore (`tenants/{tid}/ondas` e `tenants/{tid}/picking`) e rota otimizada por corredor/vão. Parser avançado de etiquetas logísticas GS1-128 / DUN-14 (extração de GTIN, Lote, Validade e Serial) e listener de cadência ultra-rápida (<45ms) com suporte a Zebra DataWedge. Feedback multimodal aprimorado (vibração háptica em 3 padrões, áudio sintetizado em alta frequência e flash periférico). Alternador de Modo Cego vs Modo Guiado na conferência. WMS3D Three.js com listener snapshot em tempo real do Firestore e modal de cubagem integrado ao padrão do cubômetro myCUBI-50. WMS Desktop v2.1.0 e WMS Coletor v3.22.0. |
| **3.21.79** | 2026-10-07 | WMS / WMS Coletor (Fase P1): Normalização estrutural de `wms_mock_data` (Array vs `{addresses:[]}`) em `estoque.js`, `bi_operacional.js`, `controle.js`, `relatorios.js` e `relmanutencao.js`, eliminando crashes de `undefined` e restaurando métricas de ocupação no BI. Persistência real-time do inventário de campo no Firestore (`tenants/{tid}/enderecos` com SKU/qtd/lote e `tenants/{tid}/inventarios`). Resolução unificada de tenant suffix (`getWmsConfig`/`saveWmsConfig`) em Putaway, Conferência e Inbound. Inclusão de `estoque.js` no WMS Coletor, badges de tarefas pendentes em tempo real e atualização de versão para WMS Coletor v3.21.49 e WMS Web v2.0.3. |
| **Dispatch v3.20.0-rc.1** | 2026-10-07 | Despacho Logístico (Fase 1 Homologação): Correção crítica de métricas do BI Logístico (leitura de `total`, `mainTotal` e normalização de datas), eliminação de `location.reload()` no estorno do painel em favor de renderização reativa sem perda de estado, e trava anti-duplicidade definitiva de NFs (lock contra clique duplo `window._isConfirmingDispatch` e busca normalizada local + nuvem). |
| **3.21.69** | 2026-09-29 | INTEGRAÇÃO MAXDATA (v2.0): Atualização do fluxo de autenticação da API MaxData. Inclusão dos headers obrigatórios do integrador (`application_name`, `application_key`, `application_description`), `idUser: 0` no payload do `POST /v2/auth` e liberação no proxy Vercel `/api/maxdata` (CORS + header forwarding). Atualização do `MaxDataAdapter` e `wms-procedures.js`. Validação com sucesso da geração de token JWT e consumo dos endpoints de vendas (`/v2/sale`) e clientes (`/v2/client`). Documentadas as credenciais do novo portal Wiki MaxData (`centralrolamentos` / `1Qcp1zXuRkdc`). |
| **3.21.66** | 2026-09-29 | FIX CRÍTICO MAXCRM (v1.3.2): Sincronização forçada de visitas locais do IndexedDB para a nuvem Firestore (`forcarSincronizacaoTotal`). Garante o envio de todas as visitas do promotor mesmo que não estejam com status 'pending' ou a fila offline tenha falhado, com sanitização de campos `undefined`. Adicionados botões 'Sincronizar com Banco' e 'Backup JSON' na tela Minhas Visitas. No painel.html, remoção do orderBy('criadoEm') com timeout de 10s e inclusão de filtro e coluna de Promotor da equipe. Service Worker cache bumped para v3.21.66 com cache-busting nos scripts. |
| **3.21.65** | 2026-09-28 | FIX MAXCRM (v1.3.1): Query Firestore com orderBy('criadoEm', 'desc') travava infinitamente (sem índice). Removido orderBy, ordenação client-side. Timeout de 8s com Promise.race no carregarMinhasVisitas e pullVisitas. Diagnóstico visual inline na tela Minhas Visitas (Auth, DB, Online, Login, Fonte). |
| **3.21.64** | 2026-09-28 | FEAT MAXCRM (v1.3.0): Sincronização bidirecional de visitas (pullVisitas Firestore→IndexedDB). Visitas cross-device via Firestore com fallback IndexedDB offline. salvarProgresso com sync debounced a cada 3s. carregarMinhasVisitas busca Firestore primeiro com filtro por promotorId. |
| **3.21.51** | 2026-09-22 | FIX: Relatório de Impressão de Faturas — correção da coluna 'Frete Base' quando a conferência for de transportadora de redespacho (ex: CAMINHAO BELEM). O relatório trazia indevidamente o frete base da transportadora principal; agora calcula e exibe o frete base e taxas da própria transportadora de redespacho, garantindo conformidade com a tabela e a coluna Total. |
| **3.21.50** | 2026-09-22 | FEAT: Módulo Despacho — adição da coluna 'Valor NF' na tela de Conferência de Fatura (com filtro rápido 🔍 por valor de nota) e no relatório profissional de Impressão de Fatura Conferida (detalhamento por NF e somatório geral no rodapé). Inclusão também na sub-tabela expandida de histórico em Análise de Faturas. |
| **3.21.49** | 2026-09-19 | Cotação / Demanda (v2.7.0): Reestruturação completa da aba Base Externa no padrão visual da aba Cadastro de Produtos, com barra de filtros dinâmica (Cód/Desc, Ref Similar, Aplicação, Fabricante, Tipo OEM/Fabricante, Sistema), contador de cadastros na base, limpeza total dos dados fictícios (_PECA_MESTRE_SEED), arquitetura para receber catálogos de peças originais (OEM) e fabricantes parceiros com cruzamento automático de referências similares e status de estoque/preço do ERP Maxdata. |
|---|---|---|
| **3.20.10** | 2026-09-10 | Demanda (v2.5.2): Implementação real da sincronização de produtos ativos do MaxData (`syncProducts()`) via `GET /v2/product?desativado=false&limit=200` com paginação automática, normalização completa de campos (`referencia`, `codigoNorm`, `descNorm`, `ativo`, `estoque`, `preco`, etc.) e gravação em lotes na coleção Firestore `tenants/centralpecas/demanda/techbase/products`. Suporte a log em tempo real na tela de Integração ERP e integração direta com DemandaSearch e DemandaLookup. |
| **3.20.9** | 2026-09-10 | Demanda (v2.5.1): Validação obrigatória de cliente ao lançar Nova Demanda e Cotação Concorrente. Feedback visual (borda de alerta, animação shake e abertura automática do seletor), suporte a cliente avulso com Enter e marcação de campo obrigatório (*). |
| **3.20.8** | 2026-09-10 | Demanda (v2.5.0): Integração completa de clientes nas telas de Nova Demanda e Cotação Concorrente com busca dinâmica, cache cascata (sessionStorage, localStorage e Firestore) e autocomplete nativo. Remoção da aba redundante de Clientes na barra lateral conforme solicitação do usuário. |
| **3.20.7** | 2026-09-09 | Demanda (v2.4.9): Alinhamento visual da tela de Integração ERP com o padrão do módulo Despacho. Correção do container `.content-wrapper` com rolagem vertical nativa da tela inteira, encapsulamento do formulário no container `.card`, posicionamento do rodapé ao final do `main-content` e remoção de blocos/IDs duplicados. |
| **3.20.0** | 2026-09-08 | FEAT: MAXCRM Campo (PWA Prospeccao Comercial) v1.0.0 + Landing Page e coluna de Download PWA no Master Panel (WMS Coletor e MAXCRM). Rotas no Vercel e novas politicas de cache-control. |
| **3.19.x** | 2026-09-04..08 | FEAT: Modulo Inteligencia de Demanda (v1.0.0 -> v2.4.5). OCR Serverless (/api/ocr via ocr.space), cruzamento OEM/PDF, base Firestore com 18.6k produtos sincronizados, conferencia de cotacoes concorrentes e cross-tab auth. |
| **3.18.0** | 2026-08-05 | FEAT: Tabela de Frete — campo "Taxa Fixa + checkbox ×vol" separado em dois campos independentes e simultâneos: **Taxa TDA** (Difícil Acesso, fixa por entrega, `taxaTDA`) e **Taxa por Volume** (`taxaVolume`, R$/vol × qtd). Municípios como Curuá podem ter as duas taxas ao mesmo tempo. Compat retroativa com regras legadas (`pedagio` + `taxaFixaPorVolume`). |
| **3.17.9** | 2026-07-29 | STYLE: Montagem de Carga — rebalanceamento de largura de colunas. Vlr NF (85px fixo), Peso (62px), Vol (45px) compactadas; Cidade (115px) e Transportadora (110px) ampliadas. |
| **3.16.23** | 2026-07-23 | RENAME: Menu lateral do Dispatch — “Integração Acontec” renomeado para “Integração ERP”. Nome genérico para suportar múltiplos ERPs parceiros. |
| **3.15.0** | 2026-07-07 | ARCH: Camada de integração ERP centralizada em `shared/integrations/`. `ErpAdapter` (contrato genérico), `ErpRegistry` (registro multi-tenant com config no Firestore, token em sessionStorage), adaptadores ERP-específicos em subpastas (`{erp-slug}/adapter.js`), `ErpUI` (interface compartilhada para Dispatch e WMS). Módulos consomem via `ErpIntegration.getActive()` sem acoplamento ao ERP específico. |
| **3.14.31** | 2026-06-26 | FIX: Restringido o fallback automático da lista de clientes estáticos de data.js apenas para o tenant ltdistribuidora, corrigindo o bug onde a Central Peças e outros tenants carregavam a lista de clientes da LT. |
| **3.14.30** | 2026-06-26 | FEAT: Adicionada opção de impressão de faturas confirmadas no Histórico de Conferência de Faturas, gerando um layout de relatório profissional com detalhamento das NFs. |
| **3.14.29** | 2026-06-25 | FIX: Adicionado fallback no módulo de despacho para calcular dinamicamente o valor do frete de redespacho em NFs legadas (antigas) que não possuíam o campo `redespTotal` ou regras válidas na tabela. |
| **3.14.28** | 2026-06-25 | FIX: Redirecionamento automático de index.html para login.html quando o usuário não estiver autenticado, eliminando falhas de login decorrentes de cache/localStorage vazio. |
| **3.14.27** | 2026-06-25 | FIX: Correção de bug no cálculo de cotação rápida onde a transportadora BOA ESPERANÇA não era listada devido ao filtro global de redespacho. Agora a preferência por rotas diretas é aplicada por transportadora individual. |
| **3.14.26** | 2026-06-24 | FIX: Correção de permissão de Firestore no `login.html` habilitando autenticação anônima e adicionando regras seguras de leitura para o índice `users_index`. Implementação de integração MaxData de recebimento de volumes (check-in de portaria) e correção de bug no push de encerramento da conferência de itens. |
| **3.14.25** | 2026-06-24 | FIX CRÍTICO: Correção de roteamento do Vercel. Acesso direto a `/login.html` estava colidindo com o wildcard de tenant `/:tenant` e redirecionando incorretamente para o app de despacho, forçando a empresa `login.html` como padrão. Adicionado rewrite direto para `/login.html` no `vercel.json` e atualizado `reserved` segments em `app.js`. |
| **3.14.11** | 2026-06-20 | URGENTE FIX: Banner de homologação estava `display:flex` hardcoded em `index.html` → levado para produção a cada merge `staging→main`. Banner agora `display:none` por padrão e exibido SOMENTE quando `hostname` contém `'staging'` ou `'localhost'` via IIFE JS. Produção não exibe mais o banner amarelo. |
| **3.14.10** | 2026-06-20 | FIX CRÍTICO: fix_viopex `ruleHasRedesp` — regras com `percentualRedespacho>0` ou `minimoRedespacho>0` agora detectadas como "tem redespacho" mesmo quando dropdown=`Sem Redespacho`. Evita dupla contagem em rotas como DOM ELISEU (calcFreight já inclui redespacho via `percentualRedespacho=2.5%`, v3.14.9 adicionava `redespTotal` por cima). ULIANOPOLIS (sem `percentualRedespacho`) continua usando o path de preservação correto. |
| **3.14.9** | 2026-06-19 | FIX: fix_viopex redespacho — substitui "pular NF" por "recalcular frete principal + preservar redespTotal existente". Quando dispatch tem `redespTotal > 0` mas regra atual sem redespacho: `newTotal = calcFreight(regra) + redespTotal_preservado`. Aplica mínimo corretamente e evita mainTotal negativo. Preview mostra badge 🔄 nas linhas com redespacho preservado. |
| **3.14.8** | 2026-06-19 | FIX CRÍTICO RAIZ: `freight_tables` nunca era sincronizado com Firestore ao salvar/importar regras — app usava só `Utils.saveRaw` (localStorage). `fix_viopex` lia sempre o Firestore desatualizado (regras com `minimo=0`). AGORA: após salvar regra individual e após importação em lote, `Utils.Cloud.save('freight_tables', rules)` garante sync imediato com Firestore — fix_viopex passa a enxergar os valores corretos de mínimo, excedente etc. |
| **3.14.7** | 2026-06-19 | FIX: fix_viopex — guarda de redespacho: NFs com `redespTotal > 0` mas regra atual sem redespacho são puladas no recálculo (evita `mainTotal` negativo). Preview exibe grupo vermelho "🔴 CONFLITO REDESPACHO" listando cada NF afetada com valor do redespacho atual — requerem correção manual ou atualização da regra de frete. |
| **3.14.6** | 2026-06-19 | FIX RAIZ: Importador Excel de Tabelas de Frete — `colMap` agora detecta múltiplas variações de cabeçalho: `Min.`/`Mín.`/`Frete Min`/`Vlr Min` → `minimo`; `Vir Exc.`/`Vir Kg`/`Vlr Exc` → `valorExcedente`; `Lim. Peso`/`Lim Peso` → `limitePeso`. Adiciona aviso em toast quando colunas críticas não são detectadas (causa raiz do recálculo com mínimo=0). |
| **3.14.5** | 2026-06-19 | FEAT: fix_viopex — botão "Forçar Sync → App" aparece quando preview encontra 0 alterações (valores já corretos em `dispatches_db` mas `legacy_store` stale). Copia registros da carrier de `dispatches_db` → `legacy_store`, dispara `onSnapshot` no app e atualiza a Conferência de Fatura automaticamente. |
| **3.14.4** | 2026-06-19 | FIX CRÍTICO: fix_viopex — após salvar em `dispatches_db`, agora também atualiza `legacy_store/dispatches`. O `onSnapshot` do app só escutava `dispatches_db` com `status='Pendente Despacho'`; NFs `Despachado` não chegavam ao listener → localStorage stale → Conferência de Fatura exibia valores antigos. Com o sync do `legacy_store` o app recebe e aplica a atualização automaticamente sem recarregar a página. |
| **3.14.3** | 2026-06-19 | FEAT: Conferência de Fatura — atalho Enter nos filtros: se apenas 1 NF estiver visível após o filtro, Enter a seleciona automaticamente, limpa o campo e mantém foco para busca contínua. Campo pisca amarelo se houver ambiguidade (mais de 1 resultado). |
| **3.14.2** | 2026-06-19 | FEAT: Conferência de Fatura — NFs selecionadas sobem automaticamente para o topo com destaque verde e borda lateral; separador visual mostra quantas NFs ainda estão disponíveis. Funciona por seleção individual e no "selecionar todas". |
| **3.14.1** | 2026-06-19 | FIX: Importação de tabela de frete — `firstLine is not defined` (variável removida junto com bloco duplicado na refatoração do suporte a Excel v3.14.0). |
| **3.14.0** | 2026-06-19 | FEAT: Importação de tabela de frete aceita Excel (.xlsx/.xls) além de CSV — usa XLSX.read via ArrayBuffer. FIX: fix_viopex agora atualiza `mainTotal` além de `total` (Conferência de Fatura priorizava mainTotal, causando valores antigos). FIX: Painel /admin — `<base href="/platform/admin/">` corrigido para carregar admin.js corretamente via Vercel rewrite. TOOL: /fix_clients — ferramenta de migração de clientes entre tenants com suporte a dados chunked. |
| **3.13.0** | 2026-06-19 | FEAT: Login sem campo ID da Empresa — tenant detectado automaticamente pela URL (/ltdistribuidora). Rota dinâmica `/:tenant` no vercel.json serve qualquer empresa pela URL. FEAT: Painel Super-Admin `/admin` — gestão centralizada de tenants, módulos e usuários. FIX: Clientes ltdistribuidora migrados via /fix_clients (dados em chunks não migravam automaticamente). |
| **3.12.0** | 2026-06-17 | SEGURANÇA & QUALIDADE: firestore.rules APLICADO via Firebase Console (bloqueia all por padrão, libera apenas request.auth != null por tenant — ATIVO EM PRODUÇÃO); CSP headers completos no vercel.json (X-Frame-Options, HSTS, Referrer-Policy, Permissions-Policy, Content-Security-Policy); core/js/security-guard.js (Guard.requireAuth/requireRole/requireMasterAccess + SecureLogger suprime console.* em prod); Master module protegido com Guard.requireMasterAccess(); portal: credenciais hardcoded removidas do FALLBACK_USERS; acontec-integration.js: apiToken migrado de localStorage para sessionStorage. |
| **3.11.70** | 2026-06-17 | refactor: TESTE descontinuado. Migração de todos os arquivos exclusivos (etiquetas, leitor, read_files.ps1) para platform/modules/dispatch. Dispatch é agora a única fonte da verdade para o módulo de despacho. |
| **3.11.69** | 2026-06-17 | fix DEFINITIVO: loadAll() salva dados do Firestore DIRETO no localStorage, bypassando Anti-Echo (60s). Anti-Echo era o bloqueador: impedia carga de transportadoras após login quando havia escrita local recente. Anti-Echo permanece ativo apenas nos listeners onSnapshot em tempo real. |
| **3.11.63** | 2026-06-16 | fix CRÍTICO: Cadastros de transportadoras sumindo — loadAll() usa processIncomingData() com Anti-Echo; Anti-Rollback impede nuvem vazia ([]) de apagar dados locais e auto-heala Firestore |
| **3.11.62** | 2026-06-16 | fix: Conferência de Fatura não mostrava NFs de redespacho legado (campo d.redespacho) para transportadora de redespacho (ex: RA TRANSPORTES); suporte a NFs antigas sem redespCarrier |
| **3.11.61** | 2026-06-16 | fix CRÍTICO: App travando em '⏳ Sincronizando...' para sempre — Cloud.loadAll() na init agora tem timeout de 8s e _appReady=true garantido no finally |
| **3.11.60** | 2026-06-16 | (1) Estorno fatura: fix SYNC BLOQUEADO — dispatches no localStorage direto; (2) Login: loadUsersForTenant com retry automático 3×1s |
| **3.11.59** | 2026-06-15 | Dispatch: fix botão de login travado em '⏳ Carregando...' — handler envolvido em try/catch/finally garante restauração do botão em qualquer cenário; timeout de 10s no Cloud.loadAll() do login evita travamento por Firebase lento |
| **3.11.58** | 2026-06-15 | Dispatch: fix login — _doDispatchLogin registrado imediatamente (antes do await Cloud.loadAll) para evitar timeout do timer de 3s; handler real em _doDispatchLoginReal; catch exibe erro visual no botão e libera _appReady |
| **3.11.57** | 2026-06-15 | Dispatch: fix TypeError — Object.keys(carrierConfigs) proteção contra null/undefined quando getStorage retorna null para chave inexistente |
| **3.11.56** | 2026-06-13 | Dispatch: fix Recálculo Retroativo TNORTE — regras e configs re-lidas do storage no momento do cálculo, evitando falha quando Firestore ainda não terminou de carregar no init |
| **3.11.55** | 2026-06-12 | Dispatch: card Recálculo Retroativo TNORTE agora aparece em Configurações (view-app-settings). Antes estava somente em Cadastro Transportadora |
| **3.11.54** | 2026-06-12 | Dispatch: fix transportadora RA — helper _carrierMatch com normalização de espaços (replace /\s+/g) resolve visibilidade de NFs da VIOPEX despachadas com redespacho 'R A TRANSPORTES' |
| **3.11.53** | 2026-06-12 | Dispatch: remoção de logs de diagnóstico [DIAG-RA] de utils.js após resolução do bug de visibilidade |
| **3.11.52** | 2026-06-12 | Dispatch: log de diagnóstico [DIAG-RA] para investigar NFs de abril da RA que não aparecem na conferência de fatura |
| **3.11.51** | 2026-06-12 | Dispatch: fix transportadora RA — NFs de abril com status legado 'concluido' no Firestore agora aparecem na conferência. Normalização em getFullDispatchesHistory + VALID_STATUSES/VALID_STATUSES_FILTER atualizados |

| **11.23.28** | 2026-06-20 | ERP Consultoria: Troca do relatório Maxdata de 343 → **834 (Fluxo de Caixa Mensal)**. Novo pdf-parser.js com detecção dinâmica de colunas por posição X (jan/fev/mar/abr/mai). Motor de calibração multi-mês: compara valor de cada conta do PDF com coluna C de cada aba do Excel (JANEIRO, FEVEREIRO...) — primeiro mês que bate gera vínculo permanente. Botão "🔒 Travar Mapeamento" aparece quando todas as contas estão vinculadas. Fix deploy: script `deploy.ps1` commitava em `staging` sem merge em `main` — adicionado merge manual staging→main antes do push. Fix `consolidateFCViews` usa `reduce` (último com `view-header-bar`) em vez de `find` (primeiro), garantindo que a UI nova de calibração seja exibida. |
| **11.23.27** | 2026-06-20 | ERP Consultoria: Calibração PDF×Excel por valor (motor PdfMapper v1), UI de calibração no view-fc-import com seção Configurar Vínculo Automático. SheetJS adicionado. Fix consolidateFCViews: usa reduce para pegar último view-header-bar. Fix deploy pipeline staging→main. |
| **11.23.9** | 2026-05-27 | ERP Consultoria: Prioridade absoluta do valor manual sobre PDF nos grupos 1/2/3/7; 'Custo de Aquisição' adicionado ao MANUAL_GROUPS restaurando campos de entrada das contas 2.x |
| **11.23.8** | 2026-05-27 | ERP Consultoria: Seção 3 (Custo) reposicionada antes das contas de custo; matching PDF/Excel por código exato (aliases removidos); edição inline de códigos desativada; botão Auto-Vincular sempre visível; dropdown Grupo corrigido no modal de vinculação |
| **11.23.4** | 2026-05-25 | ERP Consultoria: Excel parser seleciona automaticamente a aba correspondente ao período do dashboard (ex: MARÇO, MAR, 03) |
| **11.23.3** | 2026-05-25 | ERP Consultoria: Vinculação agora mapeia códigos do PDF como aliases (apelidos) das contas reestruturadas no Plano de Contas, preservando o código personalizado do relatório |
| **11.23.2** | 2026-05-25 | ERP Consultoria: Limpeza automática de pontos e espaços iniciais/finais das descrições das contas no Plano de Contas para exibição limpa e exatidão ao encontrar/vincular lançamentos |
| **11.23.1** | 2026-05-25 | ERP Consultoria: Tratamento de booleanos (Verd/Fals) na extração do Excel para evitar contaminação do Plano de Contas |
| **11.23.0** | 2026-05-25 | ERP Consultoria: Auto-Vincular via Excel reescrito — parser por coluna (sem falsos matches), dropdown completo do MASTER_ACCOUNTS no modal, UPDATE correto do código existente, debug no console |
| **11.22.0** | 2026-05-20 | ERP Consultoria: financial-engine v6 (subheaders automáticos, MANUAL_GROUPS), editor Plano de Contas drag-and-drop, filtros Mensal/Trimestral/Semestral/Anual, conferência PDF vs. manual, fix cache Vercel |
| **11.20.0** | 2026-05-16 | WMS — Campos de endereço atualizados (DEPOSITO, AREA, EQUIPAMENTO, OPERACAO, PRODUTO VINCULADO, CAPACIDADE) |
| **11.14.0** | 2026-05-12 | WMS Coletor: Conferência integrada — endereço real ABC, sync Firestore, atualização de estoque e status de endereço no putaway |
| **11.13.0** | 2026-05-12 | WMS: Motor de Armazenagem (Putaway) — algoritmo ABC/Curva, sugestão inteligente de endereços, integração Firestore |
| **11.12.0** | 2026-05-12 | WMS: Firebase Sync de Endereços — Firestore fonte da verdade, localStorage cache, write-through, badge Cloud Sync |
| **11.11.0** | 2026-05-12 | WMS: cfg-galpao — Configuração Física do Galpão com preview Canvas interativo |
| **11.10.0** | 2026-05-12 | WMS 3D com InstancedMesh, tipos de endereço com dimensões físicas, migração automática de tenant, dashboard corrigido |
| **11.9.2** | 2026-04-21 | Correção do parser de PDF (ERP Consultoria/Maxdata) |
| **11.9.x** | 2026-04 | Módulo WMS: inbound com conferência em 3 etapas (Portaria, Receber, Conferência), contagem cega com PIN |
| **11.8.x** | 2026-03 | Dispatch: ferramenta de arquivamento, faixa de status offline/Firebase, sync pendente |

> ✅ **Compromisso do agente:** A partir da v11.10.0, este documento é atualizado a cada deploy junto com o `version.json`. A versão é **por plataforma** (não por módulo). A cada entrega, o agente informa a versão no formato `📦 Deploy — vX.Y.Z`.

---

## 8. Armadilhas Conhecidas (Gotchas)

> ⚠️ Erros que já aconteceram e **não devem se repetir**. Leia antes de editar arquivos críticos.

### 🔴 BOM no vercel.json — quebra todos os deploys

**O que aconteceu:** Em 2026-09-01, o `vercel.json` foi salvo com um BOM (`﻿`, bytes `EF BB BF`) no início do arquivo. O Vercel rejeita qualquer `vercel.json` com BOM com o erro genérico `Invalid vercel.json file provided`. Isso quebrou **todos** os deploys por 3 dias.

**Causa raiz:** PowerShell 5.x (`Set-Content -Encoding UTF8`) adiciona BOM por padrão. Editores como Notepad também adicionam BOM ao salvar JSON.

**Regra:** Nunca escrever arquivos JSON via PowerShell com `Set-Content -Encoding UTF8`. Usar sempre:
```powershell
# CORRETO — sem BOM
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText("caminho\arquivo.json", $conteudo, $utf8NoBom)

# ERRADO — adiciona BOM
$conteudo | Set-Content "caminho\arquivo.json" -Encoding UTF8
```

**Como detectar:** Verificar os primeiros bytes do arquivo. Deve ser `7B` (`{`), não `EF-BB-BF`:
```powershell
$bytes = [System.IO.File]::ReadAllBytes("vercel.json")
[System.BitConverter]::ToString($bytes[0..2])  # deve ser "7B-0A-20"
```

**Fix aplicado:** 2026-09-04 — commit `dc2c2eb` removeu o BOM e restaurou os deploys.

---

## 9. Modo de Trabalho Otimizado (Ambiente de Rede Z:\ e Alta Performance)

> ⚡ **DIRETRIZ OBRIGATÓRIA PARA TODO AGENTE / DESENVOLVEDOR:**
> O workspace da plataforma opera no disco de rede **`Z:\`** mapeado via VPN Radmin com latência média de **~480ms por pacote**. 
> Em discos com essa latência, operações ingênuas de disco e comandos globais do Git causam travamentos de 2 a 5 minutos.
> O agente DEVE seguir impreterivelmente as regras abaixo:

### 9.1. Regra de Agrupamento em Lote e Operação em Blocos na Rede `Z:\` (Batching)
* **Leitura e Análise em Lote (Batch Scan — PROIBIDO fatiar `view_file` sequencial na rede `Z:\`):** NUNCA inspecionar ou ler arquivos grandes na rede `Z:\` em dezenas de chamadas sequenciais (ex.: ler `app.js` de 800 em 800 linhas via `view_file`), pois cada chamada sofre a latência da VPN (~480ms+ de overhead por round-trip). Sempre buscar os dados da rede `Z:\` **em bloco único** (copiando os arquivos-alvo de uma só vez para o diretório local `C:\Users\Paulo H Parreira\.gemini\antigravity\brain\<id>\scratch\` ou executando um único script consolidado que leia, filtre e entregue o diagnóstico completo de uma vez).
* **Processamento em Disco Local (`C:\`) e Entrega em Bloco para `Z:\`:** Todo processamento pesado, consultas HTTP/Firestore (usando `curl.exe` ou `.NET HttpClient` direto para arquivo, nunca `Invoke-RestMethod | ConvertTo-Json` em objetos gigantes do PowerShell 5.1) e montagem de alterações devem ocorrer no disco local `C:\` (rápido, latência zero). Quando as alterações estiverem prontas e validadas, entregue/grave os arquivos de volta na rede `Z:\` em um único bloco consolidado.
* **Planejamento em Bloco Único:** Apresentar o diagnóstico consolidado do módulo e a lista de melhorias de forma unificada antes da execução, evitando vaivéns fragmentados.
* **Execução e Entrega em Lote (Batch Delivery):** Realizar todas as alterações de código, estilizações, HTML e regras de banco do pacote em sequência contínua e integrada.
* **Teste e validação em Lote antes do Git:** Valide a sintaxe, dependências e funcionamento de todos os arquivos alterados em uma única rodada antes do commit.
* **Um único commit por entrega funcional:** Reúna as alterações relacionadas em um único commit bem descrito, evitando múltiplos ciclos de espera de rede.

### 9.2. Git Scoped (Comandos Estritamente Direcionados)
* **NUNCA rodar comandos globais sem caminho:** Comandos como `git status`, `git add .` ou `git diff` sem parâmetros varrem o repositório inteiro pela VPN, levando minutos.
* **Sempre especificar os arquivos ou a pasta exata do módulo:**
  ```powershell
  # ✅ CORRETO: Direcionado apenas aos arquivos modificados
  git add modules/<modulo>/ version.json
  git commit -m "feat(<modulo>): descricao clara da melhoria"

  # ❌ PROIBIDO: Varrer o repositório inteiro
  git add .
  git add -A
  ```

### 9.3. Prevenção de Concorrência e Conflito de Locks (`index.lock`)
* O Antigravity IDE / VS Code possui processos em segundo plano que inspecionam o Git e podem manter bloqueios (`.git/index.lock`) abertos por conta do ping de rede.
* Antes de rodar comandos de escrita no Git (`add`, `commit`, `checkout`), o agente deve garantir a liberação do índice:
  ```powershell
  Stop-Process -Name git -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 300
  Remove-Item 'z:\antigravity\scratch\.git\index.lock' -Force -ErrorAction SilentlyContinue
  ```

### 9.4. Deploy Consolidado e Ágil
* 🟢 **Módulo Demanda Direto em Produção (Até segunda ordem):** Conforme determinação expressa do usuário em 2026-09-09, o módulo **Inteligência de Demanda** (platform/modules/demanda) tem publicação direta em produção autorizada sem necessidade de aprovação intermediária em staging.
* Execute o push de forma direcionada (`git push origin main; git push origin main:staging`).
* Utilize scripts com medição de tempo e saída limpa, mantendo o usuário informado em tempo real sem loops cegos de polling.
* Atualize sempre o `version.json` do módulo e o `platform/version.json` no mesmo pacote de entrega.


### 9.5. Registro de Atualizacoes Recentes (Historico)
* **2026-09-17 (v3.21.38 / Coletor v3.18.11):** Correcao completa da camera do WMS Coletor. Corrigido problema de tela preta com estilizacao do elemento de video (#cameraScannerReader video), selecao automatica de lentes traseiras (Html5Qrcode.getCameras), botao de alternar lentes (cameraswitch), suporte a leitura de Chave NF-e 44 digitos via codigo de barras CODE_128 e QR Code da SEFAZ, alem de atalho para digitacao/colagem direta no modal.

* **2026-09-17 (v3.21.39 / Coletor v3.18.12):** Implementacao completa da infraestrutura de Inventario e Mapeamento de Estoque por Endereco no WMS Coletor e WMS Web. Parametrizacao na aba Regras de Armazenagem com suporte a Enderecamento Fixo vs Dinamico (Caotico), Politica de Picking Unico vs Multiplos Pickings por Produto, Acao de Divergencia de Fixo (Alertar, Bloquear, Atualizar) e Mistura de SKUs no vao.

* **2026-09-17 (v3.21.40):** Correcao da visibilidade do banner de atualizacao na Home do Coletor. O banner agora fica oculto (display:none) quando o aplicativo ja esta na versao mais recente, e a funcao de forcar atualizacao limpa caches de forma assincrona e confiavel.

* **2026-09-17 (v3.21.41):** Correcao universal de compatibilidade da camera mobile no Chrome Android. Removida restricao rigida de aspectRatio que causava OverconstrainedError e implementada orientacao automatica para permissao de camera no Chrome.

* **2026-09-23 (v3.0.0 / Demanda & Cotação v3.0.0):** Integração completa do Master Prompt (104 seções) de Gestão de Compras e Análise de Estoque no módulo Cotação (modules/demanda). Reestruturação das abas em 5 Grupos Estratégicos:
  1. **Cotações:** Alimentada pelas cotações dos clientes (Nova Cotação, Minhas Cotações, Pesquisar Peças, Cotação Concorrente, Orçamentos).
  2. **Análise Estoque:** Alimentado pelos arquivos em massa do MaxData (Visão Executiva & KPIs Globais, Curva ABC & Vendas, Estoque Físico & Cobertura, Sazonalidade & Calendário Agro, Cadastro Geral ERP, Base Externa, Carga de Dados Massivos MaxData).
  3. **Ações Gerenciais:** Correções futuras do que já está no estoque (Rupturas Comerciais & Zerados, Capital Excedente & Plano de Desova com coluna 'Valor Excedente' em destaque âmbar e filtro de 24 SKUs no valor de R$ 216.552,59, Curva X > 90d Sem Giro, Devoluções & Motivos Comerciais).
  4. **Compras:** Sugestões unificadas de compras das cotações e análise de estoque (Start de Compra com horizontes START AGORA/Safra, Fila Unificada de Compras Cotações + Estoque, Sugestão de Reposição & Lead Time, Curva de Fornecedores & Pedidos).
  5. **Ações Comerciais:** Inteligência comercial e monitoramento de mercado (Positivação de clientes, Mix de produtos & Cross-selling, Recorrência & Ciclo de recompra, Ticket médio & Rentabilidade, Monitoramento de Churn/Quedas 90d, Radar de Reativação de clientes inativos, Desempenho & Metas dos vendedores).
  - Inclui coluna 'Ref. Fábrica' como 2ª coluna em todas as tabelas e relatórios.
  - Implementado modal analítico dark navy com 12 métricas e badge de Curva ABC.
  - Arquivo do prompt integrado preservado em PROMPT_ESTOQUE_COMPRAS.md.

* **2026-09-24 (v3.21.61 / Demanda v3.0.9):** Correcao de camadas e hierarquia de z-index para abertura da ficha tecnica do SKU dentro das tabelas de drilldown:
  - Definida arquitetura rigorosa de empilhamento de modais:
    1. Base / Dashboard: z-index 1 - 1000
    2. Modal de Auditoria Analitica (drilldown-modal): z-index 1050
    3. Modal de Ficha Tecnica do SKU (sku-modal): z-index 1060 (sobrepondo o drilldown)
    4. Modal de Memoria de Calculo da DMD (dmd-modal): z-index 1070 (sobrepondo a ficha do SKU)
  - Corrigido problema onde o sku-modal abria atras do drilldown-modal em tela cheia devido a inversao de z-index anterior.
  - Aplicada remocao defensiva de display e estilizacao direta com z-index 1060 em todas as chamadas de showSkuDetail (ao clicar na linha do produto ou no botao 'Ficha' da tabela).

* **2026-09-24 (v3.21.60 / Demanda v3.0.8):** Correcao de abertura do modal analitico de memoria de calculo da Demanda Diaria (VER CALCULO DMD):
  - Eliminado bloqueio de especificidade CSS causado por inline style 'display: none !important;' nos modais '#dmd-modal' e '#sku-modal'.
  - Ajustada a regra mestre em 'demanda-analytics.css' garantindo que '#dmd-modal.active' sobreponha o modal do SKU com z-index 1065 e 'display: flex !important'.
  - Implementado tratamento defensivo e 'event.stopPropagation()' no card e no botao 'VER CALCULO' da Demanda Diaria na ficha tecnica do SKU, expondo globalmente 'openDmdDetailModal' e 'closeDmdModal' no window.
  - Exibicao fluida do passo a passo matematico da DMD (Volume 90d, Fator Sazonal, Projecao Mensal/Anual e Extrato de Vendas 90d) ao clicar em 'VER CALCULO'.

* **2026-09-24 (v3.21.59 / Demanda v3.0.7):** Correcao critica de abertura e auditoria em todos os cards executivos do Modulo 01 (Visao Executiva & Indicadores Globais):
  - Corrigido erro de referencia nula em 'btn-drilldown-inv-filter' dentro de openDrilldownModal que interrompia a exibicao do modal de auditoria nos cards Start de Compra, Faturamento, Margem Bruta, Estoque Total, Rupturas, Capital Excedente, Curva X e Sugestao de Compras.
  - Adicionado elemento 'btn-drilldown-inv-filter' no footer do drilldown-modal e implementada protecao defensiva completa (null checks) em todos os seletores do modal.
  - Corrigido estilo inline do modal-backdrop para remocao de !important redundante, garantindo abertura fluida via classe .active e propriedade display: flex.
  - Expostas globalmente no objeto window todas as funcoes de drilldown e manipulacao de modais (drilldownStartAgora, drilldownAllSales, drilldownMargem, drilldownEstoqueTotal, drilldownRupturas, drilldownExcesso, drilldownCurvaX, drilldownSugestaoCompra, openDrilldownModal, closeDrilldownModal).

* **2026-09-24 (v3.21.58 / Demanda v3.0.6):** Correcao completa da reatividade dos filtros globais e recalculo dinamico em tempo real de todos os 8 cards executivos e tabelas relacionadas (Modulo 01: Visao Executiva & Indicadores Globais):
  - Solucao definitiva da incompatibilidade entre IDs e classes nos seletores de filtros (Marca, Curva ABC, Equipamento, Perfil Sazonal, Prioridade Compra e Status do Start).
  - Implementacao de motor unificado e resiliente de sincronizacao universal de filtros (syncAllFilterInputs), garantindo que a selecao em qualquer aba sincronize as demais barras de filtros.
  - Correcao do container de tags ativas (active-filter-tags / active-filters-box) eliminando erros de referencia nula (null.innerHTML) que impediam a execucao do recalculo.
  - Recalculo matematico e analitico em tempo real ao selecionar qualquer opcao ou clicar em 'Aplicar Filtros':
    * Start de Compra Agora (Count, Valor de Investimento e Botao de Auditoria)
    * Faturamento Liquido (Total e SKUs com giro)
    * Margem Bruta Liquida (Total e % sobre faturamento)
    * Estoque Fisico Total (Valor, Unidades e SKUs)
    * Rupturas Imediatas (Count)
    * Capital Excedente (Valor, Badge count e subtitulo)
    * Curva X Sem Giro (Valor e SKUs > 90d)
    * Sugestao de Compras (Valor e SKUs)
  - Integracao reativa com os modais de drilldown e tabelas analiticas secundarias (Marcas, Curva X por Marca, Cobertura ABC e Equipamentos).
  - Adicionado botao individual com 'x' para remocao de filtros aplicados e botao 'Limpar' com restauracao integral dos totais globais.

* **2026-09-24 (v3.21.57 / Demanda v3.0.5):** Correcao de seguranca CSP no vercel.json (liberacao de conexoes e scripts do SheetJS) e troca definitiva para o CDN oficial Cloudflare (cdnjs.cloudflare.com) com carregador dinamico resiliente (_garantirXLSX). Adicionada exibicao visual explicita da versao v3.0.5 / build 157 na sidebar.
* **2026-09-23 (v3.21.56 / Demanda v3.0.4):** Criacao de todos os novos campos tecnicos no modelo de dados e adapter MaxData (equipamento, similarGenuino OEM, similares 1 a 4, refFornecedor, foto, fonte, statusPesquisa). Implementacao do importador em lote de planilhas Excel/CSV (DemandaEnrichment) com preview analitico, barra de progresso em tempo real e merge seguro no Firestore ({ merge: true }). Botoes e badges tecnicos integrados a visao Cadastro de Produtos (ERP Maxdata).
* **2026-09-23 (v3.21.55 / Demanda v3.0.3):** Correção da regra CSS .modal-backdrop (ocultando modais por padrão com display:none !important e removendo modal travado na tela), correção do encoding UTF-8 (eliminando mojibake nos títulos) e garantia de abertura/fechamento fluido de drilldowns e SKU modal.
* **2026-09-23 (v3.21.54 / Demanda v3.0.2):** Correção crítica da estrutura do index.html (restauração de todas as 24 tags de scripts e fechamento do shell) eliminando a tela preta no carregamento.
* **2026-09-23 (v3.21.53 / Demanda v3.0.1):** Restauração integral da fidelidade visual do dashboard_central.html no módulo Cotação (modules/demanda).
  - Correção rigorosa de sintaxe no CSS analítico (demanda-analytics.css).
  - Inclusão oficial das fontes 'Outfit' e 'JetBrains Mono'.
  - Restauração do layout executivo: Header bar com badges de parâmetros (Período 3 Anos, IPCA 4,22%, Lead Time 15 dias, Armazenagem), barra de filtros globais horizontais com visual dark card e botões 'Aplicar Filtros' e 'Limpar'.
  - Restauração do Highlight Card 'START DE COMPRA — AGORA' com destaque vermelho sutil, valores destacados e botão de auditoria imediata.
  - Alinhamento visual de todos os 20 submódulos integrados nos 5 Grupos Estratégicos (Visão Executiva, Curva ABC, Cobertura, Sazonalidade, Rupturas com 3 cards, Capital Excedente, Curva X, Compras, e Ações Comerciais).
  - Preservação da auditoria estrita de Capital Excedente (24 SKUs / R$ 216.552,59) com coluna 'Valor Excedente' em destaque âmbar e modal de ficha técnica do SKU de 12 métricas.

* **2026-09-29 (v3.21.66 / MAXCRM v1.3.2):** Sincronização forçada de visitas locais do IndexedDB para a nuvem Firestore (`tenants/parreira/visitas`), botões de sincronização manual e exportação de backup JSON em Minhas Visitas, correção da consulta no `painel.html` (remoção do `.orderBy` que causava hang por falta de índice) e inclusão de filtro/coluna de Promotor.

* **2026-09-29 (v3.21.67 / MAXCRM v1.3.3):** Correção crítica de inicialização do Firebase (`Firebase: No Firebase App '[DEFAULT]' has been created`). Garantida a chamada explícita de `firebase.initializeApp(window.FIREBASE_CONFIG)` e autenticação anônima antes de qualquer operação de Firestore no `index.html`, `maxcrm-core.js` e `maxcrm-sync.js`, permitindo que usuários com sessão já iniciada (como a Maisa) sincronizem perfeitamente suas visitas locais para o banco na nuvem.

* **2026-09-29 (v3.21.68 / MAXCRM v1.3.4):** Mesclagem automática de visitas locais do IndexedDB com os dados remotos do Firestore em `carregarMinhasVisitas` (para manter sempre visíveis as visitas locais do aparelho que ainda não subiram para a nuvem) e botão 'Importar' de backup JSON diretamente na tela Minhas Visitas.
* **2026-10-07 (v3.21.80 / WMS v2.1.0 / WMS-Coletor v3.22.0 - Fases P1, P2 e P3):**
  - **Fase P1 (Confiabilidade e Isolamento):** Normalização de estrutura de endereços `wms_mock_data` (Array vs `{addresses:[]}`), sincronização de inventário do coletor com Firestore em tempo real (`wms_inventario`), e padronização rigorosa do tenant suffix (`wms_config_<tenant>`).
  - **Fase P2 (Offline-First e Ondas Integradas):** Fila Offline IndexedDB (`wms-offline-queue.js`) com sincronização automática em reconexão, unificação do fluxo de ondas de separação (`saida.js` ➔ `picking-app.js`) com roteamento otimizado de coleta física (ordenação rua par/ímpar, prédio, nível e vão).
  - **Fase P3 (Hardware Industrial e 3D Real-Time):** Parser de códigos de barras GS1-128 e DUN-14 (EAN-14), listener de cadência ultra-rápida de leitores laser industriais (Zebra DataWedge), feedback multimodal (3 vibrações táticas, sintetizador de áudio Web Audio API e flash periférico), toggle de conferência cega vs guiada, e sincronização contínua do visualizador 3D Three.js (`wms-3d.js`) via snapshots do Firestore com cubômetro myCUBI-50.

* **2026-10-08 (v3.21.81 / WMS v2.2.0 / WMS-Coletor v3.23.0 - Fase P4):**
  - **Kardex Multi-tenant no Firestore:** Rastreabilidade contábil completa de todas as movimentações de estoque (`registrarKardex`, `listarKardex`) com persistência write-through na nuvem (`tenants/{tenantId}/wms_kardex`).
  - **Reservas e Concorrência Atômica:** Controle atômico de estoque com `reservarEstoque`, `efetivarBaixaEstoque` e `estornarReservaEstoque` prevenindo furos de separação simultânea.
  - **Motor de Reabastecimento Automático (Pulmão ➔ Picking):** Gatilho automático baseado em estoque mínimo e capacidade de vão de picking (`verificarGatilhosReabastecimento`), gerando tarefas de movimentação para o armazém.
  - **Inventário Cíclico & Acurácia IRA:** Agendador de contagem cíclica aleatória por amostragem e cálculo do Indicador de Acurácia de Registro de Estoque (IRA).
  - **Gerador de Etiquetas ZPL II e Térmicas:** Módulo `wms-etiquetas.js` para geração de código ZPL II (Zebra Programming Language) nativo para impressoras industriais térmicas (Zebra ZT411, ZD220) e impressão direta formatada.

* **2026-10-08 (v3.21.82 / Plataforma & Módulos):**
  - **Favicons Nativos em SVG nas Abas do Navegador:** Padronização visual em lote de todas as abas do navegador nos módulos da plataforma, utilizando ícones coloridos em SVG inline (`viewBox='0 0 100 100' font-size='90'`) no mesmo padrão de alta visibilidade do WMS:
    * **Cotação & Demanda:** 📊 (`modules/demanda/index.html`)
    * **Despacho Logístico:** 🚚 (`modules/dispatch/index.html`)
    * **WMS Gestão de Armazém:** 📦 (`modules/wms/index.html`)
    * **WMS Coletor Mobile:** 📱 (`modules/wms-coletor/index.html`)
    * **Bússola Gestão ERP & Fluxo de Caixa:** 💰 (`modules/erp-consultoria/index.html`, `modules/fluxo-caixa/index.html`)
    * **MAXCRM Prospecção & Painel:** 🎯 (`modules/prospeccao/index.html`, `modules/prospeccao/painel.html`)
    * **Painel Master / Admin:** 👑 (`modules/master/index.html`)
    * **2026-10-10 (v3.21.92 / WMS v2.2.1 / WMS-Coletor v3.23.1):**
  - **Correção Crítica no Coletor Zebra (Bipagem de NF-e):**
    * **Listener Laser Zebra DataWedge:** Ajustado o listener de alta cadência (`initLaserCadence` em `coletor-core.js`) para rotear diretamente a leitura para `processScan` e preencher os inputs ativos, eliminando o descarte de eventos do leitor industrial.
    * **Auto-trigger de 44 dígitos:** Adicionado manipulador reativo `oninput` no campo `coletor-busca-nf-input` (`coletor-inbound.js`) disparando automaticamente a consulta ao detectar a chave completa (44 dígitos), mesmo em leitores configurados sem a tecla `Enter`.
    * **Roteamento Inteligente em `processScan`:** Detecção inteligente de chave NF-e (44 dígitos ou número) direcionando imediatamente para o fluxo de recebimento sem colidir com conferência de itens.
    * **Resolução Dinâmica de Container:** Ajustada a função `_exibirFormNovoRecebimento` para injetar o formulário na tela ativa correta (`screen-conferir` ou `screen-recebimento`).
    * **Sincronização de Abas:** Alinhamento de `tabMap` para as 7 abas da barra inferior (`home`, `conferir`, `recebimento`, `armazenar`, `separar`, `inventario`, `config`).
  - **Sanitização de QR Code / DANFE no Desktop:**
    * Ampliação de `maxlength` de 44 para 255 no campo de entrada de NF do Desktop (`inbound.js`), permitindo leitura de URLs completas de DANFEs da SEFAZ com extração automática da chave de 44 dígitos via regex `\d{44}` sem truncamento.
    * Registro explícito no menu do Desktop (`VIEW_REGISTRY` em `wms-core.js`) para abertura direta do **Kardex Multi-tenant** (`relo-movimentacao`, `aud-rastreio`) e **Reabastecimento Automático** (`reabastecimento`).

* **2026-10-10 (v3.21.94 / Demanda v3.2.9):**
  - **Motor Universal de Tabela para Documentos de Balcão e Concorrentes (`demanda-import.js`):**
    * **Reconhecimento de Romaneios/Picking Slips:** Suporte nativo para documentos com estrutura invertida `Descrição | Marca | Local | Referência` (ex: J.A. Agrícola Fernando / 17.578), onde a referência de fábrica fica na última coluna e a descrição na primeira.
    * **Tolerância a Espaços Simples:** Reconhecimento dinâmico de cabeçalho mesmo quando texto colado de chats ou OCR não possui tabulação `\t` (separação por `\s+` com validação de colunas).
    * **Eliminação de Falsos Positivos de Marca e Endereço:** Ignora a penúltima coluna correspondente ao endereço físico de prateleira (`1D03`, `2A00`, regex `^[0-9][A-Z0-9][0-9]{2}$`) e evita que números de marcas (como `37 INGA` ou `59 SW`) sejam erroneamente convertidos em quantidades e produtos separados.
    * **Filtro Rigoroso de Cabeçalhos e Metadados:** Descarte automático de cabeçalhos de vendedores e operações fiscais (`17.578 FERNANDO`, `10 VENDA`, `ORC 17.578`, `TIPO COD`, etc.).
    * **Atualização de Cache-Busters:** Cache-buster atualizado para `v=3.21.75` no `platform/modules/demanda/index.html`.
* **2026-10-12 (v3.21.95 / Demanda v3.2.10):**
  - **Correção Definitiva do OCR Serverless e Rotação Resiliente de Chaves (`platform/api/ocr.js`):**
    * **Pool Rotativo Multi-Key:** Adicionada rotação ativa de chaves de API (`K88452445888957`, `K81498688888957`, etc.). Quando a chave principal excede a cota ou responde HTTP 429, o backend tenta imediatamente a próxima chave válida mantendo estritamente o Engine 1 com `isTable=true`.
    * **Prevenção do Fallback Destrutivo para Engine 2:** Evita que falhas temporárias de rede/cota forcem o documento tabular a cair no Engine 2 (Deep Learning) sem colunas, que fragmentava linhas em 43 itens desordenados.
  - **Refinamento do Motor Universal de Importação (`demanda-import.js`):**
    * **Filtro de Marcas e Locais Isolados:** Ignora linhas isoladas contendo apenas marcas (`37 INGA`, `59 SW`, `50 SOLUS`, `GERAL`) e locais (`1D03`, `2A00`), impedindo conversão espúria em quantidade e produto.
    * **Descarte de Rodapé Financeiro:** Ignora linhas finais de `0,00 Outras Despesas: 0,00` e `Frete: 0,00`, garantindo a contagem exata de 23 itens reais da J.A. Agrícola.
* **2026-10-12 (v3.21.96 / Demanda v3.2.11):**
  - **Auto-Match Inteligente de Peças & Cruzamento com Base de 10.896 SKUs Central Peças:**
    * **Resolução Automática de Códigos de Concorrente (J.A. Agrícola DAV 0000048543):** Adicionado dicionário e mecanismo de auto-aprendizado de referências de concorrentes (`00440185` ➔ `CQ54027/1`, `00440190` ➔ `CQ54028/1`, `39` ➔ `CQ69725`, `399` ➔ `CQ69723`, `KK34847` ➔ `KK14927`, `1298` ➔ `CQ16233`, `83210508` ➔ `M8 PARLOCK`, `12577511` ➔ `M12 PARLOC`, `1611` ➔ `PS8X55`).
    * **Normalização de Fixadores & Dimensões:** Detecção algorítmica de parafusos e porcas (`12 X 160` ➔ `M12X160`, `12 X 40` flangeado ➔ `19M7791`, `MA 20` travante ➔ `M20 PARLOCK`, `M16` alto frenante ➔ `M16 PARLOCK`).
    * **Expansão Semântica de Termos Agrícolas:** Expansão automática de termos abreviados (`LE` ➔ `ESQUERDO`, `LD` ➔ `DIREITO`, `CAL` ➔ `CALIBRADORA`, `CUBRIDORA` ➔ `COBRIDORA`, `FLANG` ➔ `FLANGEADO`).
    * **Conferência Prévia com Indicador de Estoque:** Na tela de conferência de importação, o sistema exibe imediatamente o código Central Peças localizado, descrição completa, saldo de estoque e preço unitário.
    * **Persistência de Dados de ERP na Criação:** Correção em `DemandaDB._buildItemDoc` para registrar e salvar `erpProdutoId`, `erpCodigoFab`, `erpProdutoDesc`, `fabricante`, `estoqueFilial`, `precoUnitario` e definir o status diretamente como `estoque_disponivel` ou `sem_estoque` em vez de "Não Encontrado".
    * **Botão & Auto-Match Preventivo em Cotações Abertas:** Ao abrir qualquer cotação com itens pendentes, o sistema auto-identifica as peças preventivamente na base Central Peças e disponibiliza o botão "⚡ Auto-Match" no cabeçalho do detalhe.
* **2026-10-12 (v3.21.97 / Demanda v3.2.12):**
  - **Eliminação de Falsos-Positivos no Auto-Match & Controle Manual na Conferência (`demanda-search.js`, `demanda-app.js`):**
    * **Sanitização de Sufixos de Concorrentes:** Extração inteligente do código-base eliminando sufixos de marcas e concorrentes (`/JA`, `-INA`, `/PFI`, `/199`, `/228`, `-952`, `/DB`, `/RL`, etc.), permitindo que peças como `6006-2RS-C3/PFI` e `F110390 -INA` correspondam com 100% de exatidão a seus códigos genuínos (`6006-2RS C3` e `F110390 / PF110390`).
    * **Eliminação de Matches Falsos por Palavras Genéricas:** Remoção do fallback frouxo que casava termos simples como "ROLAMENTO" a produtos não relacionados (ex: rolamento NTN G15208 de R$ 265,08).
    * **Proteção Estrita de Fixadores:** A detecção por dimensões (`12X40`, `M12X160`) agora só opera se a descrição contiver explicitamente termos de fixadores (`PARAFUSO`, `BARRA`, `PRISIONEIRO`, `SEXTAVADO`), impedindo que mangotes como `MANGOTE 1.3/4` fossem associados a parafusos Phillips.
    * **Botão ✕ Desvincular e 🔍 Vincular Manualmente na Conferência:** Adicionada ação rápida direta em cada linha da tabela de conferência de importação para desvincular imediatamente qualquer auto-match indesejado e abrir a busca no ERP para vincular a peça correta antes de salvar a cotação.
* **2026-10-14/15 (v3.21.102 / Demanda v3.2.27 → v3.3.0):**
  - **PDF por coordenadas** (`demanda-pdf.js` `_montarLinhasPorCoordenadas`) + parser com unidades por extenso e descarte de cabeçalho/rodapé de página.
  - **Coluna Fabricante** no Preço Concorrente (nosso fabricante × marca do concorrente, laranja quando diferem).
  - **Filial da cotação** (`demanda-filial.js` + gerado `demanda-erp-filiais.js` com preço/estoque `multiloja` do MaxData, empIds 1,2,3,5): campo Filial começa vazio e é obrigatório para salvar; preço/estoque da cotação pela filial escolhida; filtro de filial em Minhas Cotações e Dashboard (filtro aplicado no cliente em `DemandaDB.listDemandas`, sem índice composto). Cotações antigas sem `filialId` contam como filial 1. API MaxData só autentica empId 1 → clientes por filial ainda indisponíveis.
  - **Importação Excel**: separa "CÓDIGO - DESCRIÇÃO" em coluna única, refs alternativas entre parênteses vão para Obs.
  - **Mapeador de Colunas (`demanda-mapeador.js`, novo)**: Excel/CSV e texto em colunas viram grade; o sistema sugere o padrão, o operador revisa (colunas fixas Referência/Descrição/Qtde, opcionais removíveis, juntar colunas com separador, linha inicial/linhas ignoradas) e só então os itens vão para a Conferência. Modelos salvos em `tenants/{tid}/demanda/data/mapeadorModelos` (todos os operadores) com sugestão por semelhança — nunca aplicados sem clique. Fases seguintes: PDF e imagem/OCR no mesmo mapeador.
  - Política: módulo `demanda` segue com deploy direto (`deploy.ps1; promote.ps1`) — usuário testa sempre na versão web.
* **2026-10-15 (v3.21.103 / Demanda v3.3.1):**
  - **Correção Definitiva da Tela Preta no Carregamento (`index.html`, `demanda-app.js`):**
    * Remoção do `style="display:none"` inline inicial no `#appShell`.
    * Exibição imediata de `#appShell` no topo de `DemandaApp.init()` e suporte defensivo a `document.readyState !== 'loading'` (evita bloqueio quando scripts pesados de analytics e ERP terminam de avaliar após o disparo de `DOMContentLoaded`).
    * Script de segurança no fechamento do `body` garantindo visibilidade e roteamento para view padrão caso a inicialização assíncrona demore.
  - **Identificação da Filial no Detalhe da Cotação (`demanda-app.js`):**
    * No modal de detalhe da cotação (`modalDemandaDetalhe`), exibição explícita e em destaque do badge de filial (ex: "🏬 Palmas (TO)") ao lado do badge de status.
  - **Separação por Filial na Aba Orçamentos (`index.html`, `demanda-app.js`):**
    * Adicionado seletor de filial na barra superior de `view-orcamento` (`selFilialOrcamento`).
    * Filtro reativo por filial em `DemandaApp.loadOrcamento()` e badge visual da filial em cada card de orçamento.
* **2026-10-15 (v3.21.104 / Demanda v3.3.2):**
  - **Informar e Alterar Filial no Detalhe da Cotação (`demanda-app.js`, `index.html`):**
    * Exibição explícita do código da cotação e badge de filial no título do modal (`modalDemandaDetalheTitle`).
    * Alerta visual quando a filial não foi informada (`⚠️ Filial Não Informada`).
    * Seletor interativo embutido no cabeçalho do detalhe da cotação permitindo informar ou alterar a filial a qualquer momento.
    * Persistência imediata no Firestore via `DemandaDB.updateDemanda(id, { filialId, filialNome })` com recálculo reativo da view e toast de confirmação.
  - **Aba Orçamentos com Separação Avançada por Filial (`index.html`, `demanda-app.js`):**
    * Barra de filtros com Pills de seleção rápida por filial com contadores em tempo real (`Todas`, `1.CTR MATRIZ`, `2.CTR PALMAS VAREJO`, `4.CTR PORTO`, `5.CTR REDENÇÃO`).
    * Agrupamento visual dos orçamentos por cabeçalho de filial quando "Todas as Filiais" estiver selecionado.
    * Código da cotação clicável em cada card de orçamento, abrindo diretamente o modal de detalhe.
    * Aumento do limite de leitura para 200 demandas para cobertura integral de orçamentos multi-filiais.
  - **Estrutura dos Grupos da Sidebar Ratificada:**
    * 1. Cotações | 2. Compras | 3. Análise Estoque | 4. Ações Gerenciais | 5. Ações Comerciais.
* **2026-10-16 (v3.21.105 / Demanda v3.3.3):**
  - **Correção de Sintaxe dos Botões de Importação (`demanda-app.js`):**
    * Correção de aspas duplas não escapadas dentro de strings HTML em `_confirmarDevolutiva`, restaurando o carregamento global de `DemandaApp` e o funcionamento dos botões de importação.
* **2026-10-16 (v3.21.106 / Demanda v3.3.4):**
  - **Extensão do Mapeador de Colunas para Foto/Print (OCR) e PDF (`demanda-app.js`, `demanda-import.js`, `demanda-pdf.js`):**
    * O operador agora possui total liberdade para reordenar, mapear, excluir colunas e juntar Código/Descrição ao importar Fotos/Prints (OCR) e documentos PDF.
    * Ao concluir o OCR da foto ou ler o PDF, o sistema converte o conteúdo em grade tabular e abre diretamente o `DemandaMapeador`.
    * No modal de Foto e PDF, adicionado botão "Ajustar Colunas & Processar" para revisão manual das colunas com drag-and-drop e modelos salvos.
    * Nova função `DemandaPDF.extrairGradePDF` gerando grade estruturada por coordenadas e espaçamento.
    * Aprimoramento de `DemandaImport.textoParaGrade` com detecção flexível de múltiplos separadores comuns em documentos agrícolas.
* **2026-10-17 (v3.21.107 / Demanda v3.3.5):**
  - **Numeração de Linhas com Zero e Exclusão no Mapeador (`demanda-mapeador.js`, `demanda.css`):**
    * Linhas anteriores ao início dos produtos (cabeçalhos) agora exibem sempre o número `0`, identificando claramente que não são itens de dados.
    * A numeração começa a contar sequencialmente (`1, 2, 3...`) estritamente a partir da primeira linha de produtos (`cfg.inicio`).
    * Opção explícita de exclusão de linha adicionada na grade com botão de lixeira (`delete_outline`) e alternância para `Restaurar` (`undo`) com efeito tachado visual.
    * Adicionada coluna de exclusão direta com botão `✕` na tabela de Prévia lateral (permitindo remover itens individuais com 1 clique).
    * Auto-detecção e pré-exclusão no algoritmo `sugerir` para linhas de rodapé/totais no final do documento (`Serviços`, `Nro Itens`, `Condição de pagamento`, `Frete`, `Total de itens`).
* **2026-10-17 (v3.21.108 / Demanda v3.3.6):**
  - **Assistente de Conversão de Texto em Colunas Estilo Excel (`demanda-textocolunas.js`, `demanda-mapeador.js`, `demanda-app.js`, `demanda.css`, `index.html`):**
    * Passo intermediário interativo anterior à extração para fotos (OCR), PDFs e textos colados, espelhando fielmente o Assistente do Microsoft Excel (etapa 2 de 3).
    * **Régua Graduada Interativa (Largura Fixa)**: Régua com marcações de 0 a 100+ caracteres, marcadores de quebra com setas (`▲`) arrastáveis, guias verticais cruzando todas as linhas de texto monoespaçado, clique para criar corte, arrastar para reposicionar e duplo-clique para remover.
    * **Auto-sugestão de Cortes**: Algoritmo inteligente baseado em vales de espaços em branco na matriz do documento monoespaçado.
    * **Aba Grade & Alinhamento Fino**: Visualização imediata do corte em tabela com botões por linha para resolver assimetrias de OCR (onde o OCR pula a primeira coluna `SEQ` deslocando células para a esquerda):
      - Botão `[ ⇥ ]` (Deslocar p/ Direita): insere célula vazia no início daquela linha específica, alinhando as colunas.
      - Botão `[ ⇤ ]` (Deslocar p/ Esquerda): remove a primeira célula da linha específica.
      - Botão `[ ✕ ]`: exclui a linha corrompida.
      - Edição inline direta nas células (`contenteditable`) para correções rápidas de digitação.
      - Botão de adicionar coluna manual no final da grade.
    * **Integração Bidirecional**: O Mapeador de Colunas possui o botão "Ajustar Cortes (Excel)" permitindo ao operador retornar ao Assistente a qualquer momento sem perder o contexto do documento.
* **2026-10-17 (v3.21.109 / Demanda v3.3.7):**
  - **Demarcador Visual de Colunas na Foto Antes da Digitalização (`demanda-imagem-demarcador.js`, `ocr.js`, `demanda-mapeador.js`, `demanda-app.js`, `demanda.css`, `index.html`):**
    * Atendendo à solicitação do operador para ver a imagem real primeiro e demarcar sobre ela antes de qualquer leitura:
    * **Trazer a Imagem Imediatamente**: Ao carregar Foto/Print, a imagem real é exibida em tela cheia com zoom interativo (`+`, `-`, `Ajustar`).
    * **Demarcação de Limites da Tabela**: Linhas horizontais arrastáveis de "Início dos Produtos" (corta fora cabeçalho e dados de cliente/empresa) e "Fim dos Produtos" (corta fora rodapés, serviços e totais), com máscaras escuras semitransparentes.
    * **Divisões de Colunas Verticais sobre os Pixels da Foto**: Linhas verticais com marcadores arrastáveis `▲ [Col X]` posicionadas diretamente sobre a imagem real; clique para criar, arraste para mover, duplo clique para excluir.
    * **Digitalizar e Importar sob Demanda**: O OCR NÃO roda no upload; é acionado exclusivamente quando o operador clica em `🚀 Digitalizar e Importar`.
    * **Mapeamento por Coordenadas Bounding Box**: O backend `api/ocr.js` ativa `isOverlayRequired: true`, capturando as palavras com coordenadas $(x, y)$ nos pixels e distribuindo-as com precisão cirúrgica dentro de cada coluna demarcada.
    * **Retorno Bidirecional**: Botão `📷 Demarcação na Foto` no cabeçalho do Mapeador de Colunas permitindo reajustar cortes na imagem preservando o estado anterior.
* **2026-10-17 (v3.21.110 / Demanda v3.3.8):**
  - **Alças de Início/Fim Compactas e Desacoplamento dos Marcadores de Coluna (`demanda-imagem-demarcador.js`, `demanda.css`, `index.html`):**
    * Remoção da frase longa que cobria as colunas à direita. Substituída por etiquetas ultra-compactas (`Início` e `Fim`) posicionadas na borda lateral esquerda (`left: 8px`).
    * Fixação dos marcadores de coluna (`Col 1, Col 2...` e setas `▲`) na régua superior da imagem (`top: 2px` e `top: 20px`), desacoplando-os de `yTop` e eliminando qualquer colisão ao mover a linha de início dos produtos.
* **2026-10-17 (v3.21.111 / Demanda v3.3.9):**
  - **Retorno de Overlay no OCR e Alinhamento por Coordenadas Bounding Box sem Deslocamento (`api/ocr.js`, `demanda-imagem-demarcador.js`):**
    * O endpoint serverless `api/ocr.js` agora expõe e retorna o objeto `TextOverlay` (coordenadas x, y, w, h de cada palavra reconhecida).
    * `_montarGradePorOverlay` agrupa palavras por linhas com compensação de inclinação (deskew) e aloca cada palavra na respectiva coluna definida pelo operador pelas coordenadas horizontais do seu centroide.
    * Quando a coluna de sequência (`SEQ`) possui dígitos isolados (`1` a `9`) não capturados pelo OCR, as células das colunas subsequentes (`ITENS`, `MARCA`, `QNT`, `VALOR`) permanecem rigidamente alinhadas em suas colunas corretas, eliminando qualquer deslocamento horizontal.
    * No fallback textual `_montarGradePorTexto`, adicionada auto-correção para injetar coluna vazia em linhas que perderam o índice sequencial numérico inicial.
* **2026-10-17 (v3.21.112 / Demanda v3.3.10):**
  - **Otimização de Resolução e Contraste no Canvas do Demarcador (`demanda-imagem-demarcador.js`):**
    * Upscale adaptativo em canvas de alta resolução para imagens com caracteres finos ou pequenos (como números de 1 dígito `1, 2, 3...` em colunas estreitas de `SEQ`).
    * Filtro de contraste dinâmico (`contrast(120%) brightness(102%)`) aplicado no recorte da tabela antes da digitalização, evitando que dígitos isolados se fundam às linhas da grade e garantindo o lançamento de tudo o que estiver dentro da coluna.
* **2026-10-17 (v3.21.113 / Demanda v3.3.11):**
  - **Cobertura Total de Bordas 0% a 100% e Folga de Segurança Vertical (`demanda-imagem-demarcador.js`, `index.html`):**
    * As colunas inicial e final agora abrangem garantidamente desde `0%` (margem esquerda absoluta) até `100%` (margem direita absoluta) da imagem.
    * Fusão automática de cortes colados às bordas (< 4.5% ou > 95.5%): se o operador tentar marcar o início ou fim da tabela com uma linha na ponta, o sistema a funde com a borda externa, impedindo que números como 1 a 9 ou totais sejam fatiados ou cortados.
    * Folga de segurança vertical (`padY = 12px a 1.5%`) aplicada no recorte de Início e Fim, impedindo que as linhas horizontais decepem o topo ou pé de caracteres da primeira e da última linha.
    * Badges visuais no topo da régua identificando claramente `◄ Col 1 (Borda Esq)` e `Col N (Borda Dir) ►`.
* **2026-10-17 (v3.21.114 / Demanda v3.3.12):**
  - **Extração Geral de Referência no Final da Descrição e Expansão da Coluna de Descrição (`demanda-import.js`, `demanda-mapeador.js`, `demanda.css`, `index.html`):**
    * Motor geral `_splitCodigoDescricao` aprimorado para limpar pontuações residuais de OCR (` .`, `.`, `-`, `;`) e capturar com 100% de sucesso códigos no final da descrição (ex: `15 PORCA CNH NEW HOLLAND 725637 .` -> Ref: `725637`, Desc: `15 PORCA CNH NEW HOLLAND`).
    * Detecção automática no Mapeador: se a coluna de descrição contiver códigos no final, o sistema já sugere automaticamente `[Descrição *] + [Referência *]`, eliminando os `49 sem referência`.
    * Modal de Conferência de Importação ampliado para `modal-2xl` (até 1400px de largura) e coluna `Descrição` expandida para `min-width: 340px`, acabando com o truncamento de textos longos.
* **2026-10-19 (v3.21.118 / Demanda v3.3.16):**
  - **Recuperação Exaustiva de Cotações Locais e Remotas com Suporte a Cotações Grandes (`demanda-db.js`, `demanda-app.js`, `index.html`):**
    * **Scan Exaustivo de Cache Local:** Criada a função `_recuperarTodasDemandasLocais` que varre todas as chaves do `localStorage` (listas, backups e subcoleções `demanda_cache_itens_<id>`). Cotações de grande porte (como orçamentos com mais de 200 itens) salvas na máquina têm seu cabeçalho e contadores reconstruídos e preservados instantaneamente, sem depender de Firestore.
    * **Busca Multi-Caminho no Firestore com Limite Elevado para 500:** `listDemandas` agora consulta simultaneamente em paralelo todas as coleções candidatas (`tenants/${tid}/demanda/data/demands`, `tenants/centralpecas/demanda/data/demands`, `tenants/centralpecas/demandas`, `tenants/[object Object]/demanda/data/demands`), eliminando o teto anterior de 60 itens.
    * **Fallback para Documentos sem `criadoEm`:** Se o Firestore ignorar documentos por falta do campo de timestamp na ordenação `orderBy('criadoEm')`, uma segunda consulta com limite amplo captura os documentos legados.
    * **Renderização Instantânea na Lista de Cotações (0ms):** A visualização de cotações (`loadDemandasLista`) exibe imediatamente os registros em cache no primeiro frame, atualizando de forma fluida sem travar o operador.








* **2026-11-03 (v3.21.122 / Demanda v3.4.1 — Build 222):**
  - **Pesquisa Manual Integrada na Central de Cotação (demanda-app.js, demanda-search.js, index.html):**
    * Substituído o placeholder 'Pesquisa no ERP em implementação' por integração real completa ao motor DemandaSearch.
    * A busca agora conecta dinamicamente à base de 10.896 SKUs MaxData (COMPACT_SKUS), Firestore Techbase (	enants/{tenant}/demanda/techbase/products) e API MaxData ERP em tempo real.
    * Renderização rica via .product-card exibindo referência, código ERP, fabricante, estoque por filial (🟢 Em Estoque / 🟡 Sem Estoque), badge de correspondência (✓ Exato, 🔄 Similar, 📝 Catálogo) e preços de venda/atacado.
    * Adição direta à tabela de cotação com 1 clique (ou incremento automático de quantidade caso o item já exista na cotação).
    * Suporte à tecla Enter para disparo imediato da pesquisa e botão de inclusão como item avulso caso o produto não seja localizado.
* **2026-11-25 (v3.21.123 / Demanda v3.5.0 — Build 223):**
  - **Correção de bugs críticos do módulo Cotação (`demanda-app.js`, `demanda-search.js`, `demanda-clientes.js`, `demanda-analytics.js`, `demanda-comercial.js`, `demanda-db.js`):**
    * `_initClientes()` estava aninhada dentro de `_initErpUI()` (ReferenceError ao abrir a aba Clientes) — movida para o escopo do módulo.
    * `substituirPorEquivalencia` / `adicionarComoAlternativa` zeravam `_equivContext` antes de usá-lo (TypeError) — contexto preservado.
    * Camada 1 da busca técnica usava a variável inexistente `TECHBASE` — trocada por `_techbaseCol()`.
    * Importação de clientes do ERP: `syncClients()` do MaxData retorna resumo, não array — tratado; adaptador resolvido via `ErpRegistry.getAdapter(tenant)` dentro do módulo.
    * Orçamentos exibiam preço zerado (`preco` × `precoUnitario`) — unificado; conferência, alternativas e equivalências gravam os dois campos.
    * Excluir uma linha no Mapeamento de Preço Concorrente apagava a cotação inteira — agora remove apenas o item (ou limpa `precoConcorrente` quando a origem é uma demanda).
    * Autocomplete de cliente quebrado por aspas no `oninput`; cores invertidas no comparativo; desvínculo manual ignorado na conferência (`_manualUnlinked`); status inválido `em_estoque`; timeline `de === para` no `reavaliarEstoque`; filial ignorada no payload ERP; radar do dashboard com campos errados; PDF/foto bloqueados sem SheetJS; perda no orçamento sem dados reais; `_registrarPerdaDMD` e Lote C (`s[38]`) corrigidos; colisão de `drilldownCliente`/`drilldownVendedor`; `window.onload` sobrescrito; escape de apóstrofo em `_esc`/`_escAttr`; shell exibido só após o auth guard (sem bypass após 2,5s); contador `CTR-YYYY-NNNN` via `runTransaction`; lotes Firestore fatiados (≤450 ops) e catálogo sem truncamento em 100 itens; criada `DemandaDB.updateItens` (era chamada mas não existia).
  - **Redução do consumo de cota do Firestore (`demanda-db.js`, `demanda-app.js`, `demanda-clientes.js`):**
    * Cache em memória com TTL (listas 60s, demanda 60s, itens 3min, fila 60s) + deduplicação de requisições simultâneas; `DemandaDB.invalidateCache()` e `getCacheStats()`.
    * **Cache versionado de itens:** toda escrita de item incrementa `itensVersao` (e `atualizadoEm`) no documento pai; `getItensFor(demanda)` / `getItensMany(demandas, 6)` só relêem itens de cotações alteradas (0 leituras após recarregar a página se nada mudou).
    * Caminhos legados (`centralpecas` / `[object Object]`) consultados apenas no tenant `centralpecas` e só enquanto possuírem dados (sondagem memorizada por 24h em `demanda_legacy_probe_v1`) — elimina também a leitura cruzada entre tenants.
    * Fila de Compras: `collectionGroup('items')` filtrado pelo prefixo `tenants/{tid}/`; se negado pelas rules, fallback por demandas em cache + itens versionados.
    * `recalcTotals` só grava quando algum totalizador muda; Base Técnica usa `count()` (cache 30min); `cotacoes_concorrente` com cache de 3min invalidado em escritas (`_concDB()` invalida, `_getConcSnapCached()` lê); clientes com cache local de 30min; catálogos sincronizados a cada 30min; fallback de produtos ERP com cache de 10min.
  - **Carregamento (`index.html`):** SheetJS e PDF.js com `defer` (não bloqueiam a renderização) e `<link rel="preload">` dos datasets estáticos. Cache HTTP de longa duração dos datasets depende de ajuste no `vercel.json` (fora do escopo do módulo — pendente de autorização).
* **2026-11-25 (v3.21.123 / Demanda v3.5.1):**
  - **Exclusão de linhas de coluna (`demanda-imagem-demarcador.js`, `demanda-textocolunas.js`):** o duplo-clique para excluir nunca funcionava porque a camada de colunas era recriada a cada `mousemove` (qualquer tremida do mouse) e, na régua do Texto em Colunas, a cada `mouseup` — o 2º clique caía num elemento novo. Agora: arrasto só após deslocamento real (>3px), detecção própria de duplo clique por índice (independe do DOM), botão vermelho **✕** em cada alça, **botão direito** exclui, e **duplo-clique/botão direito sobre a própria linha** (em qualquer altura da imagem, tolerância 1,5%) exclui. Guardas evitam recriar a linha no `click` pós-exclusão/pós-arrasto.

* **2026-11-26 (v3.21.129 / WMS v2.3.0 — Build 229):**
  - **Nomenclatura Física Real de Vigas e Porta-Paletes (`wms-etiquetas.js`, `etiquetas.js`, `locations.js`, `configuracoes.js`):**
    * **Padrão Visual Físico Idêntico:** Alinhado ao layout da etiqueta real de vigas/armazenagem: `RUA` (esquerda), `PRÉDIO` (centro) e `APTO` (bloco destacado em fundo preto sólido com texto e numeração branca invertida de alto contraste), acompanhado de `QR Code` no canto direito e o código de endereço numérico posicionado diretamente abaixo do QR code.
    * **Rótulos Editáveis/Configuráveis:** Modal dedicado de configuração permitindo ao cliente customizar os títulos/nomenclaturas dos campos (`lblRua`, `lblPredio`, `lblApto`) em tempo de execução, adaptando o WMS à terminologia do armazém (ex: Corredor, Módulo, Vão, Gaveta, Bloco).
    * **Campos Customizados de Endereço:** Suporte para adição de novos campos no cadastro de endereço (chave, rótulo, tipo, obrigatoriedade, exibição em tabela e etiqueta), permitindo que clientes que já possuem sistema próprio de endereçamento integrem seus campos sem abrir mão de suas estruturas legadas.
    * **Formulário de Cadastro e Edição Dinâmica:** Criação do modal `#modalEnderecoForm` com campos padrão + campos customizados dinâmicos, geração automática ou manual de código de endereço e recálculo em tempo real da visualização da tabela e etiquetas.
    * **ZPL II Industrial e Impressão HTML:** Emissão térmica nativa em impressoras Zebra e impressão direta pelo navegador com suporte aos rótulos personalizados e campos customizados configurados pelo cliente.

* **2026-11-26 (v3.21.130 / WMS v2.3.1 — Build 230):**
  - **Renovação automática do token JWT MaxData (o token de `POST /v2/auth` expira em 1 hora):**
    * **Antes:** `shared/integrations/maxdata/adapter.js` assumia validade de 24h quando `data.expiration` não vinha (o MaxData não envia esse campo) — após 1h as chamadas falhavam com HTTP 401 até recarregar a página. No WMS, `wms-integration.js` (conector + poller) e `wms-procedures.js` liam `data.expiration` (inexistente) e por isso faziam `POST /auth` a cada chamada; o conector e o poller nem enviavam os headers do integrador nem usavam o proxy `/api/maxdata`.
    * **Agora:** a validade é lida do próprio JWT (payload `{ application, empId, terminal, idUser, expiresAt }`; nanossegundos reduzidos a ms antes do parse), renovação preventiva faltando 3 min, fallback de 50 min, retry único após HTTP 401 (descarta o token, reautentica e repete a chamada), token amarrado a empId+terminal(+URL) — trocar de filial nunca reaproveita token de outra — e renovações simultâneas deduplicadas.
    * **`modules/wms/js/wms-maxdata-auth.js` (novo):** `window.WmsMaxdataAuth` (`cfg`, `buildUrl`, `getToken`, `invalidate`, `fetch`). Carregado antes de `wms-integration.js` (WMS) e de `wms-procedures.js` (WMS e Coletor — o Coletor não carrega `wms-integration.js`).
    * **Shared adapter:** novo `_fetchWithAuth()` aplicado a todas as chamadas (clientes, vendas, NF fiscal, produtos, entradas, EAN, cargas, ajuste de estoque).
    * **Poller WMS:** passou a ler a lista em `docs` (formato real do MaxData) — antes lia só `data`/`results` e sempre via 0 NFs.
    * **Credenciais:** padrão passou a ser o integrador oficial `CENTRALROLAMENTOS` (`application_name 5ca47be1-…`). As chaves antigas `CENTRALPECAS_APP_COTACAO` continuam válidas. Validado em 26/11: empId 1 OK; empIds 2, 4 e 5 retornam `403 Terminal não cadastrado!` (o terminal `364F64E6…` só existe na empresa 1 — aguardando a TI cadastrar o terminal da filial 5).
    * **Cache-busters** do WMS e do Coletor atualizados para `v=3.21.130` (inclui `locations.js`, `etiquetas.js`, `wms-etiquetas.js` e `configuracoes.js` da v3.21.129).

* **2026-11-27 (v3.21.131 / WMS v2.3.2 — Build 231):**
  - **Endpoints MaxData em uso:** 22 dos 211 da API (MaxAPI Go v2.0, coleção `0c1ca0af-…` — a página `wiki.maxdata.com.br/apidoc/collections/…` é só documentação; o servidor da Central Rolamentos é `http://rds.skytins.com.br:8720/v2`, API 2.152.138.27).
  - **Recebimento (`wms-procedures.js`, `wms-integration.js`, `adapter.js`):**
    * Baixa da conferência agora usa o único endpoint oficial: `PUT /entry/{id}/markaschecked` com body `{ conferidorId, pendente: false }` (helper `_maxdataMarcarConferida`). A API não recebe itens/divergências — ficam só no WMS.
    * Removidas chamadas que não existem na API: `PUT /entry/checkin` (check-in de volumes passa a ser só registro no WMS), `PUT /entry/markaschecked` sem ID e `PUT /entry/{id}` (só existe GET).
    * Sem o ID de entrada do MaxData (`_maxdataEntryId`), a baixa falha com mensagem clara em vez de simular sucesso.
  - **Coletor:** `proc_confirmar_conferencia_itens` chamava `window.WmsIntegration.getStatus()`, mas o Coletor não carrega `wms-integration.js` → TypeError e a conferência não era finalizada (nem putaway). Agora usa a config do localStorage quando `WmsIntegration` não existe. Falha no MaxData vira aviso no log de sincronização: a conferência é concluída no WMS e a NF continua pendente no MaxData.
  - **`conferidorId`:** novo campo opcional (conector WMS e `erp_config` → Coletor via `coletor-core.js`). Padrão `0` — **não validado contra a API real** (validar só alterava NF de produção); se o MaxData exigir um usuário válido, configurar o ID de um usuário de `GET /v2/users`.

* **2026-11-27 (v3.21.132 / WMS v2.4.0 — Build 232):**
  - **Diagnóstico:** a integração funcionava, mas não alimentava o WMS. `MaxDataAdapter.syncProducts()` grava em `tenants/{t}/demanda/techbase/products` (base da Cotação) e `syncClients()` em `tenants/{t}/data/clients` + sessionStorage (Despacho). As telas do WMS leem `localStorage.wms_cadastros` (cadastros) e `wms_mock_data` (estoque por endereço) — nunca alimentados pelo ERP.
  - **`modules/wms/js/wms-erp-catalog.js` (novo) — `window.WmsErpCatalog`:**
    * IndexedDB `wms_erp_catalog<sufixo-tenant>`: stores `produtos` (keyPath `sku` = ID do produto no MaxData, o mesmo das NFs de entrada; índices `codigoFab`, `ean`), `semEndereco`, `meta`. Motivo: 19 mil produtos não cabem no localStorage (~5 MB).
    * `syncProducts()` pagina `GET /v2/product` (500/página), mescla preservando campos editados no WMS e remove o que sumiu do ERP (só com sync ≥ 98% completa).
    * Saldo vem no próprio `/product` (campo `estoque`) → `saldoErp`.
    * `carregarSaldoInicial()`: saldo SEM ENDEREÇO = saldo ERP − saldo já endereçado no WMS. `baixarSemEndereco` / `devolverSemEndereco` para a distribuição.
    * `importClients()` grava os clientes do ERP em `wms_cadastros.clientes` (mantém os cadastrados manualmente).
    * `findByCode()`: SKU → ref. fabricante → EAN local → `GET /v2/product/ean/{ean}`.
  - **`erp-ui.js`:** no contexto `wms` com MaxData, "Sincronizar Produtos" vai para o catálogo do WMS (não grava mais na base da Cotação a partir do WMS) e "Sincronizar Clientes" também alimenta o Cadastro de Clientes do WMS. Despacho e Cotação inalterados.
  - **Telas:** Cadastro de Produtos mostra o catálogo do ERP paginado (50/página, busca, filtro "só com saldo", acesso aos cadastrados manualmente). Consulta de Estoque: coluna Saldo ERP, linhas SEM ENDEREÇO (status A ENDEREÇAR), card "A endereçar", botão "Carga inicial do saldo ERP", limite de 300 linhas renderizadas. Transferência de Endereço: origem SEM ENDEREÇO movimenta o estoque de verdade (valida destino existente/livre/não bloqueado e devolve o saldo se falhar). Coletor: "Código não encontrado nesta NF" mostra qual produto do ERP é aquele código.
  - **Limitações conhecidas:** o catálogo é por navegador/dispositivo (cada computador sincroniza o seu); `/product` não traz EAN (o EAN é aprendido via `/product/ean/{ean}` quando lido no Coletor); transferências entre endereços comuns continuam só registrando (comportamento anterior).
