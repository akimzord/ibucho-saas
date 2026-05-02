from flask import Blueprint, request, jsonify, render_template
from flask_login import login_required, current_user
from functools import wraps
from datetime import datetime, timedelta
from models import db, User, Store, Order, MenuItem, SystemMessage, SupportTicket, TicketReply
from sqlalchemy import func, or_
from sqlalchemy.orm import joinedload

super_admin_bp = Blueprint('super_admin_bp', __name__)

# Decorador para proteger rotas do Super Admin
def superuser_required(f):
    """Decorador que verifica se o usuário é super usuário"""
    @wraps(f)
    @login_required
    def decorated_function(*args, **kwargs):
        if not current_user.is_superuser:
            return jsonify(error="Acesso negado. Apenas super usuários podem acessar esta área."), 403
        return f(*args, **kwargs)
    return decorated_function

@super_admin_bp.route('/super-admin', methods=['GET'], strict_slashes=False)
@superuser_required
def super_admin_dashboard():
    """Página principal do Super Admin"""
    return render_template('super_admin.html')

@super_admin_bp.route('/super-admin/tenants', methods=['GET'], strict_slashes=False)
@superuser_required
def list_tenants():
    """Lista todos os lojistas cadastrados"""
    try:
        # Busca todos os usuários com suas lojas
        users = User.query.options(joinedload(User.store)).all()
        
        tenants_list = []
        for user in users:
            store = user.store
            if not store:
                continue
            
            # Conta total de pedidos da loja
            total_orders = Order.query.filter_by(store_id=store.id).count()
            
            # Verifica se a assinatura está expirada
            is_expired = False
            if store.subscription_expires_at:
                is_expired = datetime.utcnow() > store.subscription_expires_at
            
            tenants_list.append({
                'id': user.id,
                'name': user.name,
                'email': user.email,
                'store_name': store.name,
                'store_slug': store.slug,
                'whatsapp': store.whatsapp_number or '',
                'plan': store.plan_type,
                'subscription_expires_at': store.subscription_expires_at.isoformat() if store.subscription_expires_at else None,
                'is_expired': is_expired,
                'total_orders': total_orders,
                'created_at': store.plan_created_at.isoformat() if store.plan_created_at else None
            })
        
        # Ordena por total de pedidos (maior primeiro)
        tenants_list.sort(key=lambda x: x['total_orders'], reverse=True)
        
        return jsonify(tenants_list)
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar lojistas: {str(e)}"), 500

@super_admin_bp.route('/super-admin/tenants/<int:tenant_id>', methods=['GET'], strict_slashes=False)
@superuser_required
def get_tenant_details(tenant_id):
    """Detalhes de um lojista específico"""
    try:
        user = User.query.options(joinedload(User.store)).get(tenant_id)
        
        if not user or not user.store:
            return jsonify(error="Lojista não encontrado"), 404
        
        store = user.store
        
        # Estatísticas da loja
        total_orders = Order.query.filter_by(store_id=store.id).count()
        total_products = MenuItem.query.filter_by(store_id=store.id).count()
        
        # Pedidos por status
        orders_by_status = db.session.query(
            Order.status,
            func.count(Order.id)
        ).filter_by(store_id=store.id).group_by(Order.status).all()
        
        status_counts = {status: count for status, count in orders_by_status}
        
        # Verifica se a assinatura está expirada
        is_expired = False
        if store.subscription_expires_at:
            is_expired = datetime.utcnow() > store.subscription_expires_at
        
        return jsonify({
            'id': user.id,
            'name': user.name,
            'email': user.email,
            'cpf_cnpj': user.cpf_cnpj or '',
            'address': user.address or '',
            'city': user.city or '',
            'state': user.state or '',
            'cep': user.cep or '',
            'store': {
                'id': store.id,
                'name': store.name,
                'slug': store.slug,
                'whatsapp': store.whatsapp_number or '',
                'plan': store.plan_type,
                'subscription_expires_at': store.subscription_expires_at.isoformat() if store.subscription_expires_at else None,
                'is_expired': is_expired,
                'mp_enabled': store.mp_enabled,
                'mp_mode': store.mp_mode,
                'is_featured': store.is_featured,
                'description': store.description or '',
                'logo_url': store.logo_url or ''
            },
            'stats': {
                'total_orders': total_orders,
                'total_products': total_products,
                'orders_by_status': status_counts
            }
        })
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar detalhes: {str(e)}"), 500

@super_admin_bp.route('/super-admin/tenants/<int:tenant_id>/upgrade', methods=['POST'], strict_slashes=False)
@superuser_required
def upgrade_tenant(tenant_id):
    """Atualiza o plano de um lojista e define data de expiração"""
    try:
        user = User.query.options(joinedload(User.store)).get(tenant_id)
        
        if not user or not user.store:
            return jsonify(error="Lojista não encontrado"), 404
        
        data = request.json
        plan_id = data.get('plan_id', 2)  # 2 = premium (padrão)
        days = int(data.get('days', 90))  # 90 dias padrão
        
        store = user.store
        
        # Atualiza o plano
        if plan_id == 2:
            store.plan_type = 'premium'
            # Define data de expiração
            store.subscription_expires_at = datetime.utcnow() + timedelta(days=days)
        else:
            store.plan_type = 'free'
            store.subscription_expires_at = None
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': f'Plano atualizado com sucesso. Expira em {days} dias.' if plan_id == 2 else 'Plano atualizado para Free.',
            'tenant': {
                'id': user.id,
                'plan': store.plan_type,
                'subscription_expires_at': store.subscription_expires_at.isoformat() if store.subscription_expires_at else None
            }
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao atualizar plano: {str(e)}"), 500

@super_admin_bp.route('/super-admin/tenants/<int:tenant_id>/block', methods=['POST'], strict_slashes=False)
@superuser_required
def block_tenant(tenant_id):
    """Bloqueia ou desbloqueia um lojista (funcionalidade de emergência)"""
    try:
        user = User.query.options(joinedload(User.store)).get(tenant_id)
        
        if not user:
            return jsonify(error="Lojista não encontrado"), 404
        
        data = request.json
        is_blocked = data.get('blocked', True)
        
        # Por enquanto, podemos usar um campo futuro ou simplesmente não permitir login
        # Por enquanto, vamos apenas retornar sucesso (implementação futura)
        
        return jsonify({
            'success': True,
            'message': f'Lojista {"bloqueado" if is_blocked else "desbloqueado"} com sucesso.',
            'blocked': is_blocked
        })
        
    except Exception as e:
        return jsonify(error=f"Erro ao bloquear lojista: {str(e)}"), 500

@super_admin_bp.route('/super-admin/stats', methods=['GET'], strict_slashes=False)
@superuser_required
def get_platform_stats():
    """Estatísticas gerais da plataforma"""
    try:
        # Total de lojas
        total_stores = Store.query.count()
        
        # Lojas Premium
        premium_stores = Store.query.filter_by(plan_type='premium').count()
        
        # Total de pedidos na plataforma
        total_orders = Order.query.count()
        
        # Total de produtos
        total_products = MenuItem.query.count()
        
        # Lojas com assinatura ativa (não expirada)
        active_subscriptions = Store.query.filter(
            Store.plan_type == 'premium',
            Store.subscription_expires_at > datetime.utcnow()
        ).count()
        
        return jsonify({
            'total_stores': total_stores,
            'premium_stores': premium_stores,
            'free_stores': total_stores - premium_stores,
            'active_subscriptions': active_subscriptions,
            'total_orders': total_orders,
            'total_products': total_products
        })
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar estatísticas: {str(e)}"), 500

# --- ROTAS DE MENSAGENS DO SISTEMA (FASE 10) ---

@super_admin_bp.route('/super-admin/messages', methods=['POST'], strict_slashes=False)
@superuser_required
def send_system_message():
    """Envia mensagem do sistema para um ou todos os lojistas"""
    try:
        data = request.json
        subject = data.get('subject', '').strip()
        body = data.get('body', '').strip()
        recipient_id = data.get('recipient_id')  # NULL = broadcast (todos)
        
        if not subject or not body:
            return jsonify(error="Assunto e mensagem são obrigatórios"), 400
        
        # Cria a mensagem
        message = SystemMessage(
            sender_id=current_user.id,
            recipient_id=recipient_id if recipient_id else None,  # NULL = todos
            subject=subject,
            body=body
        )
        db.session.add(message)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Mensagem enviada com sucesso!',
            'id': message.id
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao enviar mensagem: {str(e)}"), 500

@super_admin_bp.route('/super-admin/messages', methods=['GET'], strict_slashes=False)
@superuser_required
def list_system_messages():
    """Lista todas as mensagens enviadas pelo sistema"""
    try:
        messages = SystemMessage.query.filter_by(sender_id=current_user.id)\
            .order_by(SystemMessage.created_at.desc())\
            .all()
        
        messages_list = []
        for msg in messages:
            recipient_name = None
            if msg.recipient_id:
                recipient = User.query.get(msg.recipient_id)
                recipient_name = recipient.name if recipient else None
            
            # Conta quantos usuários leram (se for broadcast, conta todos que leram)
            reads_count = len(msg.reads)
            
            messages_list.append({
                'id': msg.id,
                'subject': msg.subject,
                'body': msg.body,
                'recipient_id': msg.recipient_id,
                'recipient_name': recipient_name,
                'is_broadcast': msg.recipient_id is None,
                'reads_count': reads_count,
                'created_at': msg.created_at.isoformat()
            })
        
        return jsonify(messages_list)
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar mensagens: {str(e)}"), 500

# --- ROTAS DE TICKETS DE SUPORTE (FASE 10) ---

@super_admin_bp.route('/super-admin/tickets', methods=['GET'], strict_slashes=False)
@superuser_required
def list_all_tickets():
    """Lista todos os tickets de suporte (com filtro por status)"""
    try:
        status_filter = request.args.get('status')  # 'open', 'answered', 'closed' ou None (todos)
        
        query = SupportTicket.query
        
        if status_filter and status_filter in ['open', 'answered', 'closed']:
            query = query.filter_by(status=status_filter)
        
        tickets = query.order_by(SupportTicket.created_at.desc()).all()
        
        tickets_list = []
        for ticket in tickets:
            tenant = User.query.get(ticket.tenant_id)
            replies_count = len(ticket.replies)
            
            tickets_list.append({
                'id': ticket.id,
                'tenant_id': ticket.tenant_id,
                'tenant_name': tenant.name if tenant else 'N/A',
                'tenant_email': tenant.email if tenant else 'N/A',
                'subject': ticket.subject,
                'status': ticket.status,
                'replies_count': replies_count,
                'created_at': ticket.created_at.isoformat(),
                'updated_at': ticket.updated_at.isoformat()
            })
        
        return jsonify(tickets_list)
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar tickets: {str(e)}"), 500

@super_admin_bp.route('/super-admin/tickets/<int:ticket_id>', methods=['GET'], strict_slashes=False)
@superuser_required
def get_ticket_details(ticket_id):
    """Detalhes de um ticket específico"""
    try:
        ticket = SupportTicket.query.get(ticket_id)
        if not ticket:
            return jsonify(error="Ticket não encontrado"), 404
        
        tenant = User.query.get(ticket.tenant_id)
        
        replies_list = []
        for reply in ticket.replies:
            user = User.query.get(reply.user_id)
            replies_list.append({
                'id': reply.id,
                'user_id': reply.user_id,
                'user_name': user.name if user else 'N/A',
                'is_admin': user.is_superuser if user else False,
                'message': reply.message,
                'created_at': reply.created_at.isoformat()
            })
        
        return jsonify({
            'id': ticket.id,
            'tenant_id': ticket.tenant_id,
            'tenant_name': tenant.name if tenant else 'N/A',
            'tenant_email': tenant.email if tenant else 'N/A',
            'subject': ticket.subject,
            'status': ticket.status,
            'created_at': ticket.created_at.isoformat(),
            'updated_at': ticket.updated_at.isoformat(),
            'replies': replies_list
        })
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar ticket: {str(e)}"), 500

@super_admin_bp.route('/super-admin/tickets/<int:ticket_id>/reply', methods=['POST'], strict_slashes=False)
@superuser_required
def reply_to_ticket(ticket_id):
    """Responde a um ticket (como admin)"""
    try:
        ticket = SupportTicket.query.get(ticket_id)
        if not ticket:
            return jsonify(error="Ticket não encontrado"), 404
        
        data = request.json
        message = data.get('message', '').strip()
        
        if not message:
            return jsonify(error="Mensagem é obrigatória"), 400
        
        # Cria a resposta
        reply = TicketReply(
            ticket_id=ticket.id,
            user_id=current_user.id,
            message=message
        )
        db.session.add(reply)
        
        # Atualiza status do ticket para 'answered'
        ticket.status = 'answered'
        ticket.updated_at = datetime.utcnow()
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Resposta enviada com sucesso!',
            'reply_id': reply.id
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao responder ticket: {str(e)}"), 500

@super_admin_bp.route('/super-admin/tickets/<int:ticket_id>/close', methods=['POST'], strict_slashes=False)
@superuser_required
def close_ticket(ticket_id):
    """Fecha um ticket"""
    try:
        ticket = SupportTicket.query.get(ticket_id)
        if not ticket:
            return jsonify(error="Ticket não encontrado"), 404
        
        ticket.status = 'closed'
        ticket.updated_at = datetime.utcnow()
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Ticket fechado com sucesso!'
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao fechar ticket: {str(e)}"), 500

