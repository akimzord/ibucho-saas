from flask import Blueprint, request, jsonify
from flask_login import login_required, current_user
from datetime import datetime, timedelta, timezone
try:
    from zoneinfo import ZoneInfo
    _ZONEINFO_AVAILABLE = True
except Exception:
    ZoneInfo = None
    _ZONEINFO_AVAILABLE = False
from models import db, Order
from utils.printing import print_order_ticket
import json

orders_bp = Blueprint('orders_bp', __name__)

def safe_json_parse(data, default_value):
    """Converte string JSON do banco para objeto Python de forma segura"""
    if data is None:
        return default_value
    if isinstance(data, (dict, list)):
        return data
    if isinstance(data, (int, float)):
        return default_value
    if isinstance(data, str):
        try:
            return json.loads(data)
        except Exception:
            return default_value
    return default_value

def format_sp_datetime(dt):
    if not dt:
        return ''
    base = dt
    if dt.tzinfo is None:
        base = dt.replace(tzinfo=timezone.utc)
    if _ZONEINFO_AVAILABLE:
        try:
            tz_sp = ZoneInfo("America/Sao_Paulo")
            return base.astimezone(tz_sp).strftime('%d/%m/%Y %H:%M')
        except Exception:
            pass
    # Fallback manual: UTC-3
    local = (base.astimezone(timezone.utc) - timedelta(hours=3))
    return local.strftime('%d/%m/%Y %H:%M')

@orders_bp.route('/orders', methods=['GET'], strict_slashes=False)
@login_required
def get_orders():
    """ Busca os últimos 50 pedidos da loja (Lista Geral) """
    store_id = current_user.store.id
    
    orders = Order.query.filter_by(store_id=store_id)\
                        .order_by(Order.created_at.desc())\
                        .limit(50).all()
    
    orders_data = []
    for order in orders:
        # Parse seguro dos dados
        customer_info = safe_json_parse(order.customer_info, {})
        items_info = safe_json_parse(order.items_info, [])
        
        # Gera resumo dos itens para a tabela
        items_summary = ", ".join([f"{i.get('quantity')}x {i.get('name')}" for i in items_info])
        
        orders_data.append({
            'id': order.id,
            'status': order.status,
            'created_at': format_sp_datetime(order.created_at),
            'total': float(order.total) if order.total else 0.0,
            
            # Campos processados para o Dashboard.js
            'customer_name': customer_info.get('name', 'Cliente'),
            'customer_whatsapp': customer_info.get('whatsapp', ''),
            'items_summary': items_summary,
            
            # Dados brutos completos
            'customer_info': customer_info,
            'items_info': items_info
        })
        
    return jsonify(orders_data)

@orders_bp.route('/new-orders', methods=['GET'])
@login_required
def get_new_orders():
    """Retorna pedidos novos para o painel de Recebimento"""
    store_id = current_user.store.id
    
    # Filtra apenas status relevantes para "Novos Pedidos"
    orders = Order.query.filter(
        Order.store_id == store_id,
        Order.status.in_(['pending', 'Aguardando Pagamento'])
    ).order_by(Order.created_at.desc()).limit(20).all()
    
    orders_data = []
    for order in orders:
        # Parse seguro é CRUCIAL aqui para evitar "N/A" nos cards
        customer_info = safe_json_parse(order.customer_info, {})
        payment_info = safe_json_parse(order.payment_info, {})
        items_info = safe_json_parse(order.items_info, [])

        orders_data.append({
            'id': order.id,
            'status': order.status,
            'created_at': format_sp_datetime(order.created_at),
            'total': float(order.total) if order.total else 0.0,
            'customer_info': customer_info, # Agora é um objeto, não string
            'payment_info': payment_info,
            'items_info': items_info,
            'customer_whatsapp': customer_info.get('whatsapp', '')
        })
        
    return jsonify(orders_data)

@orders_bp.route('/order/<int:order_id>', methods=['GET'])
@login_required
def get_order_details(order_id):
    """Retorna os detalhes completos de um pedido (Modal)"""
    order = db.session.get(Order, order_id)
    
    if not order or order.store_id != current_user.store.id:
        return jsonify(error="Pedido não encontrado ou não autorizado"), 404
    
    # Parse seguro para o modal
    customer_info = safe_json_parse(order.customer_info, {})
    payment_info = safe_json_parse(order.payment_info, {})
    items_info = safe_json_parse(order.items_info, [])
    
    return jsonify({
        'id': order.id,
        'status': order.status,
        'created_at': format_sp_datetime(order.created_at),
        'total': float(order.total) if order.total else 0.0,
        'customer_info': customer_info,
        'payment_info': payment_info,
        'items_info': items_info
    })

# --- ROTAS DE ATUALIZAÇÃO DE STATUS ---

@orders_bp.route('/order/update_status', methods=['POST'], strict_slashes=False)
@login_required
def update_order_status_post():
    """ Atualiza status via POST (usado pelo select da lista) """
    data = request.json
    order_id = data.get('order_id')
    new_status = data.get('status')
    
    if not order_id or not new_status:
        return jsonify(success=False, message='Dados incompletos.'), 400
        
    order = db.session.get(Order, order_id)
    
    if not order or order.store_id != current_user.store.id:
        return jsonify(success=False, message='Pedido não encontrado.'), 404
    
    try:
        order.status = new_status
        db.session.commit()
        if current_user and getattr(current_user, 'store', None):
            if current_user.store.plan_type == 'premium' and new_status in ['Pagamento Realizado']:
                prefs = {}
                try:
                    settings = getattr(current_user.store, 'settings', None)
                    if settings and isinstance(settings.opening_hours, str):
                        prefs = json.loads(settings.opening_hours) or {}
                except Exception:
                    prefs = {}
                if prefs.get('print_enabled'):
                    printer_name = prefs.get('printer_name') or None
                    print_order_ticket(order, printer_name)
        return jsonify(success=True, message='Status atualizado.')
    except Exception as e:
        db.session.rollback()
        return jsonify(success=False, message=str(e)), 500

@orders_bp.route('/orders/<int:order_id>/status', methods=['PATCH'])
@login_required
def update_order_status_patch(order_id):
    """Atualiza status via PATCH (usado pelos botões aceitar/recusar)"""
    data = request.json
    new_status = data.get('status')
    
    if not new_status:
        return jsonify(error="Status não fornecido"), 400
    
    order = db.session.get(Order, order_id)
    
    if not order or order.store_id != current_user.store.id:
        return jsonify(error="Pedido não encontrado"), 404
    
    try:
        order.status = new_status
        db.session.commit()
        if current_user and getattr(current_user, 'store', None):
            if current_user.store.plan_type == 'premium' and new_status in ['Pagamento Realizado']:
                prefs = {}
                try:
                    settings = getattr(current_user.store, 'settings', None)
                    if settings and isinstance(settings.opening_hours, str):
                        prefs = json.loads(settings.opening_hours) or {}
                except Exception:
                    prefs = {}
                if prefs.get('print_enabled'):
                    printer_name = prefs.get('printer_name') or None
                    print_order_ticket(order, printer_name)
        return jsonify({'success': True})
    except Exception as e:
        db.session.rollback()
        return jsonify(error=str(e)), 500

@orders_bp.route('/stats', methods=['GET'], strict_slashes=False)
@login_required
def get_stats():
    """ Calcula estatísticas (mantido do original) """
    store = current_user.store
    store_id = store.id
    plan = store.plan_type
    
    tz_sp = ZoneInfo("America/Sao_Paulo")
    now_sp = datetime.now(tz_sp)
    today_start_sp = now_sp.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start_sp = today_start_sp - timedelta(days=now_sp.weekday())
    month_start_sp = today_start_sp.replace(day=1)

    def to_utc_naive(dt):
        return dt.astimezone(timezone.utc).replace(tzinfo=None)

    today_start = to_utc_naive(today_start_sp)
    week_start = to_utc_naive(week_start_sp)
    month_start = to_utc_naive(month_start_sp)

    def get_scalar(query):
        result = query.scalar()
        return result or 0

    def get_stats_for_period(start_date):
        q_base = Order.query.filter(
            Order.store_id == store_id,
            Order.created_at >= start_date
        )
        
        q_valid = q_base.filter(Order.status != 'canceled', Order.status != 'Pagamento Cancelado').subquery()
        q_canceled = q_base.filter(Order.status == 'canceled').subquery()

        pedidos = get_scalar(db.session.query(db.func.count(q_valid.c.id)))
        cancelados_count = get_scalar(db.session.query(db.func.count(q_canceled.c.id)))
        
        if plan == 'free':
            faturamento = 0.0
            cancelados_valor = 0.0
        else:
            faturamento = get_scalar(db.session.query(db.func.sum(q_valid.c.total)))
            cancelados_valor = get_scalar(db.session.query(db.func.sum(q_canceled.c.total)))

        return {
            'pedidos': pedidos,
            'faturamento': faturamento,
            'cancelados_count': cancelados_count,
            'cancelados_valor': cancelados_valor
        }

    return jsonify({
        'day': get_stats_for_period(today_start),
        'week': get_stats_for_period(week_start),
        'month': get_stats_for_period(month_start)
    })
