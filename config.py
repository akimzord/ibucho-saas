import os
from datetime import timedelta
try:
    import pymysql
    pymysql.install_as_MySQLdb()
except Exception:
    pass

class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'uma-chave-secreta-muito-dificil-de-adivinhar'
    
    # --- Configuração do MySQL ---
    # Conexão com o banco de dados
    # Formato: 'mysql+pymysql://USUARIO:SENHA@HOST:PORTA/NOME_DO_DB'
    # Exemplo: mysql+pymysql://root:password@localhost/ibucho_db?charset=utf8mb4
    SQLALCHEMY_DATABASE_URI = os.environ.get('SQLALCHEMY_DATABASE_URI') or 'mysql+pymysql://usuario:senha@localhost/ibucho_db?charset=utf8mb4'
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 280,
    }

    # --- Configuração de Email (Flask-Mail) ---
    MAIL_SERVER = os.environ.get('MAIL_SERVER', 'smtp.seuservidor.com')
    MAIL_PORT = int(os.environ.get('MAIL_PORT', '587'))
    MAIL_USE_TLS = bool(int(os.environ.get('MAIL_USE_TLS', '1')))
    MAIL_USE_SSL = bool(int(os.environ.get('MAIL_USE_SSL', '0')))
    MAIL_USERNAME = os.environ.get('MAIL_USERNAME', 'seu_email@dominio.com')
    MAIL_PASSWORD = os.environ.get('MAIL_PASSWORD', 'sua_senha_de_email')
    MAIL_DEFAULT_SENDER = os.environ.get('MAIL_DEFAULT_SENDER', 'contato@seudominio.com')
    MAIL_ENABLED = bool(int(os.environ.get('MAIL_ENABLED', '0')))
    MAIL_SUPPRESS_SEND = False

    # --- Integração de Pagamento (PagBank) ---
    # Segurança: nunca deixar token fixo em código. Use variáveis de ambiente.
    PAGBANK_AUTH_TOKEN = os.environ.get('PAGBANK_AUTH_TOKEN', '')
    PAGBANK_SANDBOX_TOKEN = os.environ.get('PAGBANK_SANDBOX_TOKEN', '')
    PAGBANK_PROD_TOKEN = os.environ.get('PAGBANK_PROD_TOKEN', '')
    PAGBANK_API_BASE = os.environ.get('PAGBANK_API_BASE', 'https://api.pagseguro.com')
    PAGBANK_BETA_LINK = os.environ.get('PAGBANK_BETA_LINK', '')
    PAGBANK_FORCE_SANDBOX = bool(int(os.environ.get('PAGBANK_FORCE_SANDBOX', '0')))

    # --- Sessão e Lembrar Login ---
    PERMANENT_SESSION_LIFETIME = timedelta(minutes=30)
    SESSION_REFRESH_EACH_REQUEST = True
    REMEMBER_COOKIE_DURATION = timedelta(minutes=30)
    REMEMBER_COOKIE_REFRESH_EACH_REQUEST = True

    # --- Impressão de Comanda ---
    PRINT_ENABLED = bool(int(os.environ.get('PRINT_ENABLED', '0')))
    PRINT_PRINTER_NAME = os.environ.get('PRINT_PRINTER_NAME', '')
