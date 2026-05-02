# iBucho - Sistema de Gestão de Delivery (SaaS)

O **iBucho** é uma plataforma multi-tenant (SaaS) completa para gestão de restaurantes, hamburguerias e deliverys. Construído com Python (Flask) no backend e Tailwind CSS no frontend, ele permite que múltiplos lojistas criem e gerenciem seus próprios cardápios digitais, pedidos, clientes e muito mais.

## 🚀 Principais Funcionalidades

### Para Lojistas (Tenants)
* **Gestão de Loja:** Configuração de horários de funcionamento, taxas de entrega (por bairro/cidade), cupons de desconto, tempo médio de entrega e identidade visual.
* **Cardápio Digital:** Criação de categorias, itens e opcionais (adicionais), com controle de estoque e disponibilidade.
* **Gestão de Pedidos:** Acompanhamento de pedidos em tempo real via dashboard, impressão de comandas e histórico detalhado.
* **CRM e Clientes:** Base de dados de clientes, histórico de pedidos por cliente e sistema de avaliações/feedbacks.
* **Integração de Pagamentos:** Suporte a PIX manual e integrações com **PagBank** (e Mercado Pago) para pagamentos automáticos no checkout.
* **Chat e Suporte:** Sistema de mensagens e abertura de tickets de suporte direto pela plataforma.

### Para Administradores (Super Admin)
* **Gestão de Assinaturas:** Controle de planos (Free, Premium), bloqueio/desbloqueio de lojas e gestão financeira.
* **Monitoramento Global:** Visão geral de todas as lojas, usuários cadastrados e faturamento total do sistema.

## 🛠️ Tecnologias Utilizadas

* **Backend:** Python 3, Flask, Flask-SQLAlchemy, Flask-Login, Flask-Mail.
* **Banco de Dados:** MySQL (PyMySQL) com SQLAlchemy ORM.
* **Frontend:** HTML5, Jinja2, Tailwind CSS, JavaScript (Vanilla).
* **Pagamentos:** PagBank API / Mercado Pago SDK.
* **Servidor de Produção:** Waitress.

## 📁 Estrutura do Projeto

```text
├── app.py                  # Ponto de entrada da aplicação Flask
├── config.py               # Configurações do sistema (DB, Email, Tokens)
├── models.py               # Definição dos modelos de banco de dados (SQLAlchemy)
├── routes/                 # Controladores e Rotas divididas por módulos
│   ├── auth.py             # Autenticação (Login, Registro, Recuperação de Senha)
│   ├── dashboard.py        # Painel do Lojista
│   ├── orders.py           # Processamento e gestão de pedidos
│   ├── payments.py         # Integração com PagBank
│   ├── store.py            # Visualização da loja (Vitrine do cliente)
│   └── super_admin.py      # Painel do Super Administrador
├── static/                 # Arquivos estáticos (CSS gerado pelo Tailwind, JS, Imagens)
├── templates/              # Templates Jinja2 (HTML)
└── utils/                  # Funções utilitárias (Envio de e-mail, formatações)
```

## ⚙️ Como Executar o Projeto Localmente

### 1. Pré-requisitos
* Python 3.10+
* Node.js e npm (Para compilar o Tailwind CSS, opcional caso já use o `output.css` existente)
* Servidor MySQL

### 2. Instalação e Configuração

1. Clone o repositório ou extraia os arquivos.
2. Crie um ambiente virtual e instale as dependências:
   ```bash
   python -m venv .venv
   source .venv/Scripts/activate  # No Windows
   pip install -r requirements.txt
   ```
3. Copie o arquivo de exemplo `.env.example` para `.env` (ou defina diretamente no `config.py` as variáveis de ambiente) e preencha as credenciais do banco de dados MySQL e serviços de e-mail/pagamento.

### 3. Tailwind CSS (Opcional)
Se precisar modificar o CSS, instale as dependências do Node e rode o watcher do Tailwind:
```bash
npm install
npx tailwindcss -i ./static/src/input.css -o ./static/css/output.css --watch
```

### 4. Iniciando a Aplicação
Inicie o servidor Flask:
```bash
python app.py
```
O sistema criará automaticamente as tabelas no banco de dados configurado e estará acessível em `http://localhost:80` (ou na porta configurada via variável de ambiente `PORT`).

## 🛡️ Segurança e Descontinuação
Este projeto foi descontinuado e higienizado para código aberto. Todos os dados sensíveis (tokens, chaves de API, senhas de banco de dados) foram removidos do código fonte. Certifique-se de configurar suas próprias chaves de ambiente para colocar o projeto em produção.
