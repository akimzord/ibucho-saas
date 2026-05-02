from flask_mail import Message
from flask import current_app, render_template
from itsdangerous import URLSafeTimedSerializer
from routes import mail
import threading

def send_async_email(app, msg):
    with app.app_context():
        try:
            mail.send(msg)
        except Exception as e:
            try:
                current_app.logger.error(f"Falha ao enviar email: {e}")
            except Exception:
                pass

def send_email(to, subject, template, **kwargs):
    app = current_app._get_current_object()
    # Só envia se habilitado explicitamente
    if not bool(app.config.get('MAIL_ENABLED', False)):
        return None
    msg = Message(subject, recipients=[to])
    msg.html = render_template(template, **kwargs)
    thr = threading.Thread(target=send_async_email, args=[app, msg])
    thr.daemon = True
    thr.start()
    return thr

def generate_token(email):
    serializer = URLSafeTimedSerializer(current_app.config['SECRET_KEY'])
    return serializer.dumps(email, salt=current_app.config['SECRET_KEY'])

def confirm_token(token, expiration=3600):
    serializer = URLSafeTimedSerializer(current_app.config['SECRET_KEY'])
    try:
        email = serializer.loads(
            token,
            salt=current_app.config['SECRET_KEY'],
            max_age=expiration
        )
    except:
        return False
    return email
