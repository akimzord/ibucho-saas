from routes import create_app
from models import db
from werkzeug.middleware.proxy_fix import ProxyFix
from flask import request
import logging
import os

# Cria a aplicação Flask usando a factory function
app = create_app()
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_port=1)
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger('security_monitor')

@app.errorhandler(404)
def page_not_found(e):
    ip = request.remote_addr
    user_agent = request.headers.get('User-Agent', 'Desconhecido')
    path = request.path
    if "cdn-cgi" in path or "https:" in path:
        logger.warning(f"🚨 SUSPEITA DE BOT | IP: {ip} | Path: {path} | UA: {user_agent}")
    else:
        logger.info(f"404 Comum | IP: {ip} | Path: {path}")
    return "Página não encontrada", 404

# --- Inicialização ---
if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        try:
            from sqlalchemy import text
            db.session.execute(text("ALTER TABLE menu_items MODIFY description TEXT"))
            db.session.execute(text("ALTER TABLE categories CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"))
            db.session.execute(text("ALTER TABLE categories MODIFY icon VARCHAR(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"))
            db.session.execute(text("ALTER TABLE evaluations CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"))
            try:
                db.session.execute(text("ALTER TABLE evaluations ADD COLUMN reply TEXT"))
            except Exception:
                pass
            try:
                db.session.execute(text("ALTER TABLE evaluations ADD COLUMN reply_created_at DATETIME NULL"))
            except Exception:
                pass
            db.session.commit()
        except Exception:
            pass
         #db.drop_all() 
    port = int(os.environ.get("PORT", "80"))
    try:
        from waitress import serve
        serve(app, host="0.0.0.0", port=port)
    except Exception:
        app.run(debug=True, host="0.0.0.0", port=port)
