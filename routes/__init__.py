import os
from flask import Flask, session
from flask_bcrypt import Bcrypt
from flask_login import LoginManager, logout_user, current_user
from sqlalchemy.orm import joinedload
from datetime import datetime
from config import Config
from models import db, User
from flask_mail import Mail
from whitenoise import WhiteNoise  # Importar WhiteNoise

# Inicializa as extensões (serão inicializadas no create_app)
bcrypt = Bcrypt()
login_manager = LoginManager()
mail = Mail()

def create_app():
    """Factory function para criar e configurar a aplicação Flask"""
    # Obtém o diretório raiz do projeto
    basedir = os.path.abspath(os.path.dirname(os.path.dirname(__file__)))
    
    app = Flask(__name__, 
                template_folder=os.path.join(basedir, 'templates'),
                static_folder=os.path.join(basedir, 'static'))
    
    app.config.from_object(Config)
    
    # --- CONFIGURAÇÃO CRÍTICA PARA HOSPEDAGEM ---
    # Isso faz o Flask servir os arquivos estáticos (CSS/JS/Img) mesmo em produção
    # sem depender da configuração do Nginx/Apache.
    app.wsgi_app = WhiteNoise(app.wsgi_app, root=os.path.join(basedir, 'static'), prefix='static/')
    # --------------------------------------------

    # Inicializa as extensões
    db.init_app(app)
    bcrypt.init_app(app)
    login_manager.init_app(app)
    mail.init_app(app)
    login_manager.login_view = 'pages_bp.auth_page'
    login_manager.login_message = 'Por favor, faça login para acessar esta página.'

    @app.before_request
    def enforce_session_timeout():
        try:
            if current_user.is_authenticated:
                now_ts = datetime.utcnow().timestamp()
                last_ts = session.get('last_activity')
                timeout_seconds = int(app.config.get('PERMANENT_SESSION_LIFETIME').total_seconds()) if app.config.get('PERMANENT_SESSION_LIFETIME') else 1800
                if last_ts and (now_ts - float(last_ts)) > timeout_seconds:
                    logout_user()
                    session.clear()
                session['last_activity'] = now_ts
        except Exception:
            pass

    @app.teardown_appcontext
    def shutdown_session(exception=None):
        try:
            db.session.remove()
        except Exception:
            pass
    
    # Função do Flask-Login para carregar usuário
    @login_manager.user_loader
    def load_user(user_id):
        # Força o carregamento da loja (store) junto com o usuário
        return db.session.query(User).options(joinedload(User.store)).get(int(user_id))
    
    # Importa e registra os blueprints
    from routes.pages import pages_bp
    from routes.auth import auth_bp
    from routes.dashboard import dashboard_bp
    from routes.orders import orders_bp
    from routes.crm import crm_bp
    from routes.chat import chat_bp
    from routes.store import store_bp
    from routes.evaluations import evaluations_bp
    from routes.webhooks import webhooks_bp
    from routes.payments import payments_bp
    from routes.coupons import coupons_bp
    from routes.delivery_fees import delivery_fees_bp
    from routes.super_admin import super_admin_bp
    
    app.register_blueprint(pages_bp)
    app.register_blueprint(auth_bp, url_prefix='/api')
    app.register_blueprint(dashboard_bp, url_prefix='/api/dashboard')
    app.register_blueprint(orders_bp, url_prefix='/api/dashboard')
    app.register_blueprint(crm_bp, url_prefix='/api/dashboard')
    app.register_blueprint(chat_bp, url_prefix='/api')
    app.register_blueprint(store_bp, url_prefix='/api')
    app.register_blueprint(evaluations_bp, url_prefix='/api')
    app.register_blueprint(webhooks_bp, url_prefix='/api')
    app.register_blueprint(payments_bp, url_prefix='/api')
    app.register_blueprint(coupons_bp, url_prefix='/api/dashboard')
    app.register_blueprint(delivery_fees_bp, url_prefix='/api/dashboard')
    app.register_blueprint(super_admin_bp)
    
    return app
