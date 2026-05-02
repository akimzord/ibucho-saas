from flask_sqlalchemy import SQLAlchemy
from flask_login import UserMixin
from sqlalchemy import Text  # Adicionado Text para substituir JSON
from datetime import datetime
import json # Importante ter o json disponível caso precise serializar defaults

db = SQLAlchemy()

# Tabela para os Lojistas (Donos de Hamburgueria)
class User(db.Model, UserMixin):
    __tablename__ = 'users'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(150), nullable=False)
    email = db.Column(db.String(150), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    
    # Verificação de Email
    is_verified = db.Column(db.Boolean, default=False, nullable=False)
    confirmed_at = db.Column(db.DateTime, nullable=True)
    
    # Dados do Perfil
    cpf_cnpj = db.Column(db.String(20))
    address = db.Column(db.String(255))
    city = db.Column(db.String(100))
    state = db.Column(db.String(50))
    cep = db.Column(db.String(15))
    
    # --- CAMPO PARA SUPER ADMIN (FASE 9) ---
    is_superuser = db.Column(db.Boolean, default=False, nullable=False)
    # ---------------------------------------
    
    # Relacionamento: 1 Usuário tem 1 Loja
    store = db.relationship('Store', backref='owner', uselist=False, cascade="all, delete-orphan")

# Tabela para as Lojas
class Store(db.Model):
    __tablename__ = 'stores'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, unique=True)
    
    name = db.Column(db.String(100), nullable=False)
    slug = db.Column(db.String(100), unique=True, nullable=False, index=True)
    whatsapp_number = db.Column(db.String(25), default="")
    whatsapp_last_updated = db.Column(db.DateTime)
    
    # --- NOVOS CAMPOS PARA O FREEMIUM ---
    plan_type = db.Column(db.String(20), default='free', nullable=False, index=True)
    plan_created_at = db.Column(db.DateTime, default=datetime.utcnow)
    subscription_expires_at = db.Column(db.DateTime, nullable=True)
    # ------------------------------------
    
    # --- CAMPOS PARA INTEGRAÇÃO MERCADO PAGO (FASE 4) ---
    mp_enabled = db.Column(db.Boolean, default=False, nullable=False)
    mp_mode = db.Column(db.String(20), default='test', nullable=False)
    mp_public_key = db.Column(db.String(255), nullable=True)
    mp_access_token = db.Column(db.String(255), nullable=True)
    mp_test_public_key = db.Column(db.String(255), nullable=True)
    mp_test_access_token = db.Column(db.String(255), nullable=True)
    mp_prod_public_key = db.Column(db.String(255), nullable=True)
    mp_prod_access_token = db.Column(db.String(255), nullable=True)
    # -----------------------------------------------------
    
    # --- CAMPOS PARA CONFIGURAÇÕES DA LOJA (FASE 5) ---
    description = db.Column(db.Text, nullable=True)
    logo_url = db.Column(db.String(255), nullable=True)
    avg_delivery_time = db.Column(db.String(50), nullable=True)
    opening_hours = db.Column(db.Text, nullable=True)
    seo_title = db.Column(db.String(255), nullable=True)
    seo_description = db.Column(db.Text, nullable=True)
    seo_keywords = db.Column(db.Text, nullable=True)
    # ---------------------------------------------------
    
    # --- CAMPO PARA PIX MANUAL (FASE 6) ---
    manual_pix_key = db.Column(db.String(255), nullable=True)
    # ----------------------------------------
    
    # --- CAMPO PARA LOJAS EM DESTAQUE (FASE 7) ---
    is_featured = db.Column(db.Boolean, default=False, nullable=False)
    # ----------------------------------------------
    
    is_open = db.Column(db.Boolean, default=True, nullable=False)

    # Relacionamentos
    menu_items = db.relationship('MenuItem', backref='store', lazy=True, cascade="all, delete-orphan")
    orders = db.relationship('Order', backref='store', lazy=True, cascade="all, delete-orphan")
    customers = db.relationship('Customer', backref='store', lazy=True, cascade="all, delete-orphan")
    coupons = db.relationship('Coupon', backref='store', lazy=True, cascade="all, delete-orphan")
    categories = db.relationship('Category', backref='store', lazy=True, cascade="all, delete-orphan")

# Tabela para os Itens do Cardápio
class MenuItem(db.Model):
    __tablename__ = 'menu_items'
    id = db.Column(db.Integer, primary_key=True)
    store_id = db.Column(db.Integer, db.ForeignKey('stores.id'), nullable=False)
    
    category = db.Column(db.String(50), nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False)
    description = db.Column(db.Text)
    price = db.Column(db.Float, nullable=False)
    
    stock_type = db.Column(db.String(20), default='unlimited')
    stock_qty = db.Column(db.Integer, default=0)
    
    # --- CAMPO PARA IMAGEM DO PRODUTO (FASE 5) ---
    image_url = db.Column(db.String(255), nullable=True)
    # ----------------------------------------------
    
    option_groups = db.relationship('OptionGroup', backref='menu_item', lazy=True, cascade="all, delete-orphan")

# Tabela para registrar os Pedidos
class Order(db.Model):
    __tablename__ = 'orders'
    id = db.Column(db.Integer, primary_key=True)
    store_id = db.Column(db.Integer, db.ForeignKey('stores.id'), nullable=False)
    
    # ALTERADO: De JSON para Text para compatibilidade com MySQL antigo
    customer_info = db.Column(db.Text, nullable=True) 
    payment_info = db.Column(db.Text, nullable=True)
    items_info = db.Column(db.Text, nullable=True)
    
    total = db.Column(db.Float)
    status = db.Column(db.String(50), default='pending', index=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    mp_payment_id = db.Column(db.String(255), nullable=True)
    
    coupon_code = db.Column(db.String(50), nullable=True)
    coupon_discount = db.Column(db.Float, nullable=True)

# --- MODELOS DA FASE 2 (PREMIUM) ---

class OptionGroup(db.Model):
    __tablename__ = 'option_groups'
    id = db.Column(db.Integer, primary_key=True)
    menu_item_id = db.Column(db.Integer, db.ForeignKey('menu_items.id'), nullable=False)
    
    name = db.Column(db.String(100), nullable=False)
    type = db.Column(db.String(20), default='optional')
    max_selections = db.Column(db.Integer, default=1)
    
    options = db.relationship('OptionItem', backref='option_group', lazy=True, cascade="all, delete-orphan")

class OptionItem(db.Model):
    __tablename__ = 'option_items'
    id = db.Column(db.Integer, primary_key=True)
    option_group_id = db.Column(db.Integer, db.ForeignKey('option_groups.id'), nullable=False)
    
    name = db.Column(db.String(100), nullable=False)
    price = db.Column(db.Float, default=0.0)
    available = db.Column(db.Boolean, default=True)

class StoreSettings(db.Model):
    __tablename__ = 'store_settings'
    id = db.Column(db.Integer, primary_key=True)
    store_id = db.Column(db.Integer, db.ForeignKey('stores.id'), nullable=False, unique=True)
    
    # ALTERADO: De JSON para Text. Default agora é STRING '{}' e '[]'
    opening_hours = db.Column(db.Text, default='{}')
    delivery_fees = db.Column(db.Text, default='[]')
    
    payment_enabled = db.Column(db.Boolean, default=False)
    mercado_pago_access_token = db.Column(db.String(255))
    mercado_pago_public_key = db.Column(db.String(255))
    
    store = db.relationship('Store', backref='settings', uselist=False)

# --- MODELOS DA FASE 3 ---

class Evaluation(db.Model):
    __tablename__ = 'evaluations'
    id = db.Column(db.Integer, primary_key=True)
    store_id = db.Column(db.Integer, db.ForeignKey('stores.id'), nullable=False)
    order_id = db.Column(db.Integer, db.ForeignKey('orders.id'), nullable=False, unique=True)
    
    rating = db.Column(db.Integer, nullable=False)
    comment = db.Column(db.Text)
    is_visible = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    reply = db.Column(db.Text, nullable=True)
    reply_created_at = db.Column(db.DateTime, nullable=True)
    
    store = db.relationship('Store', backref='evaluations')
    order = db.relationship('Order', backref='evaluation', uselist=False)

# --- MODELOS DA FASE 5 (CRM E CUPONS) ---

class Customer(db.Model):
    __tablename__ = 'customers'
    id = db.Column(db.Integer, primary_key=True)
    store_id = db.Column(db.Integer, db.ForeignKey('stores.id'), nullable=False)
    phone = db.Column(db.String(25), nullable=False)
    name = db.Column(db.String(150), nullable=True)
    last_neighborhood = db.Column(db.String(100), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    __table_args__ = (db.UniqueConstraint('store_id', 'phone', name='_store_phone_uc'),)

class Coupon(db.Model):
    __tablename__ = 'coupons'
    id = db.Column(db.Integer, primary_key=True)
    store_id = db.Column(db.Integer, db.ForeignKey('stores.id'), nullable=False)
    code = db.Column(db.String(50), nullable=False)
    type = db.Column(db.String(20), nullable=False)
    value = db.Column(db.Float, nullable=False)
    use_limit = db.Column(db.Integer, nullable=True)
    use_count = db.Column(db.Integer, default=0)
    is_active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    customer_id = db.Column(db.Integer, db.ForeignKey('customers.id'), nullable=True)
    customer = db.relationship('Customer')
    
    __table_args__ = (db.UniqueConstraint('store_id', 'code', name='_store_code_uc'),)

class Category(db.Model):
    __tablename__ = 'categories'
    id = db.Column(db.Integer, primary_key=True)
    store_id = db.Column(db.Integer, db.ForeignKey('stores.id'), nullable=False)
    key = db.Column(db.String(50), nullable=False)
    name = db.Column(db.String(100), nullable=False)
    icon = db.Column(db.String(10), nullable=True)
    display_order = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    __table_args__ = (db.UniqueConstraint('store_id', 'key', name='_store_category_key_uc'),)

class DeliveryFee(db.Model):
    __tablename__ = 'delivery_fees'
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    city = db.Column(db.String(100), nullable=False)
    neighborhood = db.Column(db.String(100), nullable=False)
    fee = db.Column(db.Numeric(10, 2), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    
    tenant = db.relationship('User', backref='delivery_fees')
    
    __table_args__ = (db.UniqueConstraint('tenant_id', 'city', 'neighborhood', name='_tenant_city_neighborhood_uc'),)

# --- MODELOS DA FASE 10 (SISTEMA DE MENSAGENS, TICKETS E SEGURANÇA) ---

class VerificationToken(db.Model):
    __tablename__ = 'verification_tokens'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    token = db.Column(db.String(255), unique=True, nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    expires_at = db.Column(db.DateTime, nullable=False)
    used = db.Column(db.Boolean, default=False, nullable=False)
    
    user = db.relationship('User', backref='verification_tokens')

class SystemMessage(db.Model):
    __tablename__ = 'system_messages'
    id = db.Column(db.Integer, primary_key=True)
    sender_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    recipient_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)
    subject = db.Column(db.String(255), nullable=False)
    body = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False, index=True)
    
    sender = db.relationship('User', foreign_keys=[sender_id], backref='sent_messages')
    recipient = db.relationship('User', foreign_keys=[recipient_id], backref='received_messages')
    reads = db.relationship('MessageRead', backref='message', cascade='all, delete-orphan')

class MessageRead(db.Model):
    __tablename__ = 'message_reads'
    id = db.Column(db.Integer, primary_key=True)
    message_id = db.Column(db.Integer, db.ForeignKey('system_messages.id'), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    read_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    
    user = db.relationship('User', backref='message_reads')
    
    __table_args__ = (db.UniqueConstraint('message_id', 'user_id', name='_message_user_uc'),)

class SupportTicket(db.Model):
    __tablename__ = 'support_tickets'
    id = db.Column(db.Integer, primary_key=True)
    tenant_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    subject = db.Column(db.String(255), nullable=False)
    status = db.Column(db.String(20), default='open', nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False, index=True)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
    
    tenant = db.relationship('User', foreign_keys=[tenant_id], backref='support_tickets')
    replies = db.relationship('TicketReply', backref='ticket', cascade='all, delete-orphan', order_by='TicketReply.created_at')

class TicketReply(db.Model):
    __tablename__ = 'ticket_replies'
    id = db.Column(db.Integer, primary_key=True)
    ticket_id = db.Column(db.Integer, db.ForeignKey('support_tickets.id'), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    message = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False, index=True)
    
    user = db.relationship('User', backref='ticket_replies')
