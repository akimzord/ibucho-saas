from flask import Blueprint, current_app, request, jsonify, url_for, redirect, session
from flask_login import login_user, logout_user, login_required
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload
from models import db, User, Store, MenuItem, VerificationToken
from routes import bcrypt
from utils.constants import RESERVED_SLUGS
from utils.email import confirm_token, send_email, generate_token
from datetime import datetime, timedelta
import secrets

auth_bp = Blueprint('auth_bp', __name__)

@auth_bp.route('/check_slug/<slug>', methods=['GET'])
def check_slug(slug):
    # Verifica se o slug é uma palavra reservada
    if slug.lower() in RESERVED_SLUGS:
        return jsonify(available=False)
        
    store = Store.query.filter_by(slug=slug).first()
    return jsonify(available=(store is None))

@auth_bp.route('/register', methods=['POST'], strict_slashes=False)
def register():
    data = request.json
    
    # Validações
    if not data or not data.get('email') or not data.get('password'):
        return jsonify(success=False, message='Dados incompletos.'), 400
    if data.get('password') != data.get('confirmPassword'):
        return jsonify(success=False, message='As senhas não conferem.'), 400
    if not data.get('terms'):
        return jsonify(success=False, message='Você precisa aceitar os termos.'), 400

    if User.query.filter_by(email=data['email']).first():
        return jsonify(success=False, message='Este email já está em uso.'), 400
    
    store_slug_lower = data['storeSlug'].lower()
    if store_slug_lower in RESERVED_SLUGS:
        return jsonify(success=False, message='Este link (slug) não é permitido.'), 400
    if Store.query.filter_by(slug=store_slug_lower).first():
        return jsonify(success=False, message='Este link (slug) já está em uso.'), 400

    hashed_password = bcrypt.generate_password_hash(data['password']).decode('utf-8')
    
    try:
        # Cria o Lojista
        new_user = User(
            email=data['email'],
            password_hash=hashed_password,
            name=data['ownerInfo'].get('name'),
            cpf_cnpj=''.join(filter(str.isdigit, data['ownerInfo'].get('cpfCnpj', ''))),
            address=data['ownerInfo'].get('address'),
            city=data['ownerInfo'].get('city'),
            state=data['ownerInfo'].get('state'),
            cep=data['ownerInfo'].get('cep')
        )
        db.session.add(new_user)
        db.session.flush() # Obtém o new_user.id

        # Cria a Loja
        new_store = Store(
            user_id=new_user.id,
            name=data['storeName'],
            slug=store_slug_lower,
            plan_type='free', # Define o plano como 'free' no registro
            plan_created_at=datetime.utcnow() # Define a data de início do plano
        )
        db.session.add(new_store)
        db.session.flush() # Obtém o new_store.id

        # Cria os itens de exemplo
        menu_exemplo = MenuItem(
            store_id=new_store.id,
            category='burgers',
            name='Meu Primeiro Burger',
            description='Edite este item no seu dashboard.',
            price=20.00,
            stock_type='unlimited'
        )
        db.session.add(menu_exemplo)
        
        db.session.commit()
        
        # Gera token seguro para verificação de email
        token = secrets.token_urlsafe(32)
        expires_at = datetime.utcnow() + timedelta(minutes=10)
        
        verification_token = VerificationToken(
            user_id=new_user.id,
            token=token,
            expires_at=expires_at,
            used=False
        )
        db.session.add(verification_token)
        db.session.commit()
        
        # Envia email de verificação
        verify_url = url_for('auth_bp.verify_email', token=token, _external=True)
        send_email(new_user.email, 'Confirme seu email - iBucho', 'email/verify_email.html', confirm_url=verify_url, user=new_user)
        
        return jsonify(success=True, message='Conta criada! Verifique seu email para ativar sua conta.')
        
    except IntegrityError as e:
        db.session.rollback()
        orig_msg = getattr(e.orig, 'msg', str(e))
        return jsonify(success=False, message=f'Erro de banco de dados: {orig_msg}'), 500
    except Exception as e:
        db.session.rollback()
        return jsonify(success=False, message=f'Erro inesperado: {str(e)}'), 500

@auth_bp.route('/login', methods=['POST'], strict_slashes=False)
def login():
    data = request.json
    
    # Força o carregamento da loja (store) no momento do login
    user = User.query.options(joinedload(User.store)).filter_by(email=data.get('email')).first()
    
    if user and bcrypt.check_password_hash(user.password_hash, data.get('password')):
        # Verifica se o email foi verificado
        if not user.is_verified:
            return jsonify(success=False, message='Email não verificado. Verifique sua caixa de entrada e clique no link de ativação.'), 403
        
        session.permanent = True
        login_user(user, remember=True, duration=timedelta(minutes=30))
        return jsonify(success=True)
        
    return jsonify(success=False, message='Email ou senha inválidos.'), 401

@auth_bp.route('/logout', methods=['POST'])
@login_required
def logout():
    logout_user()
    return jsonify(success=True)

@auth_bp.route('/verify-email/<token>', methods=['GET'], strict_slashes=False)
def verify_email(token):
    """Endpoint para verificar email usando token seguro (uso único)"""
    # Busca o token no banco
    verification_token = VerificationToken.query.filter_by(token=token).first()
    
    # Validação 1: Token existe?
    if not verification_token:
        return jsonify(success=False, message='Link de verificação inválido.'), 404
    
    # Validação 2: Token já foi usado?
    if verification_token.used:
        return jsonify(success=False, message='Este link já foi utilizado. Solicite um novo link de verificação.'), 400
    
    # Validação 3: Token expirou?
    if datetime.utcnow() > verification_token.expires_at:
        return jsonify(success=False, message='Link expirado. Solicite um novo link de verificação.'), 400
    
    # Busca o usuário
    user = User.query.get(verification_token.user_id)
    if not user:
        return jsonify(success=False, message='Usuário não encontrado.'), 404
    
    # Se já está verificado, apenas marca o token como usado
    if user.is_verified:
        verification_token.used = True
        db.session.commit()
        return redirect('/auth?verified=already')
    
    # Sucesso: Verifica o email e marca o token como usado
    user.is_verified = True
    user.confirmed_at = datetime.utcnow()
    verification_token.used = True
    
    db.session.commit()
    
    # Redireciona para página de login com mensagem de sucesso
    return redirect('/auth?verified=success')

@auth_bp.route('/resend-verification', methods=['POST'], strict_slashes=False)
def resend_verification():
    """Reenvia email de verificação"""
    data = request.json
    email = data.get('email')
    
    if not email:
        return jsonify(success=False, message='Email é obrigatório.'), 400
    
    user = User.query.filter_by(email=email).first()
    
    if not user:
        # Por segurança, não revela se o email existe ou não
        return jsonify(success=True, message='Se o email existir e não estiver verificado, você receberá um novo link.')
    
    if user.is_verified:
        return jsonify(success=True, message='Este email já está verificado.')
    
    # Gera novo token
    token = secrets.token_urlsafe(32)
    expires_at = datetime.utcnow() + timedelta(minutes=10)
    
    # Marca tokens antigos como usados (opcional, para limpeza)
    VerificationToken.query.filter_by(user_id=user.id, used=False).update({'used': True})
    
    # Cria novo token
    verification_token = VerificationToken(
        user_id=user.id,
        token=token,
        expires_at=expires_at,
        used=False
    )
    db.session.add(verification_token)
    db.session.commit()
    
    # Envia email
    verify_url = url_for('auth_bp.verify_email', token=token, _external=True)
    send_email(user.email, 'Confirme seu email - iBucho', 'email/verify_email.html', confirm_url=verify_url, user=user)
    
    return jsonify(success=True, message='Novo link de verificação enviado! Verifique sua caixa de entrada.')

# Mantém o endpoint antigo para compatibilidade (redireciona para o novo)
@auth_bp.route('/confirm/<token>')
def confirm_email(token):
    """Endpoint legado - redireciona para o novo sistema"""
    return redirect(url_for('auth_bp.verify_email', token=token))

@auth_bp.route('/reset_password', methods=['POST'])
def reset_password_request():
    data = request.json
    email = data.get('email')
    user = User.query.filter_by(email=email).first()
    
    if user:
        token = generate_token(user.email)
        # Corrigido: Aponta para a página de reset (GET), não para a API (POST)
        reset_url = url_for('pages_bp.reset_token_page', token=token, _external=True)
        send_email(user.email, 'Redefinição de Senha - iBucho', 'email/reset_password.html', reset_url=reset_url, user=user)
        
    return jsonify(success=True, message='Se o email existir, você receberá um link para redefinir a senha.')

@auth_bp.route('/test-email', methods=['POST'], strict_slashes=False)
def test_email():
    data = request.json or {}
    to = data.get('to', '').strip()
    subject = data.get('subject', 'Teste de Email - iBucho').strip()
    if not to:
        return jsonify(success=False, message='Destino (to) é obrigatório.'), 400
    try:
        send_email(to, subject, 'email/test.html', message='Este é um teste de envio de email do iBucho.')
        return jsonify(success=True, message='Email de teste enviado (se o envio estiver habilitado).')
    except Exception as e:
        return jsonify(success=False, message=f'Falha ao enviar: {str(e)}'), 500

@auth_bp.route('/mail-config', methods=['GET'], strict_slashes=False)
def get_mail_config():
    cfg = current_app.config
    return jsonify({
        'MAIL_ENABLED': bool(cfg.get('MAIL_ENABLED', False)),
        'MAIL_SERVER': cfg.get('MAIL_SERVER'),
        'MAIL_PORT': int(cfg.get('MAIL_PORT', 0)),
        'MAIL_USE_TLS': bool(cfg.get('MAIL_USE_TLS', False)),
        'MAIL_USE_SSL': bool(cfg.get('MAIL_USE_SSL', False)),
        'MAIL_USERNAME': cfg.get('MAIL_USERNAME'),
        'MAIL_DEFAULT_SENDER': cfg.get('MAIL_DEFAULT_SENDER'),
    })

@auth_bp.route('/reset_password/<token>', methods=['POST'])
def reset_password(token):
    try:
        email = confirm_token(token)
    except:
        return jsonify(success=False, message='Link inválido ou expirado.'), 400
        
    data = request.json
    password = data.get('password')
    confirm_password = data.get('confirmPassword')
    
    if not password or password != confirm_password:
        return jsonify(success=False, message='Senhas não conferem.'), 400
        
    user = User.query.filter_by(email=email).first_or_404()
    user.password_hash = bcrypt.generate_password_hash(password).decode('utf-8')
    db.session.add(user)
    db.session.commit()
    
    return jsonify(success=True, message='Senha alterada com sucesso!')

