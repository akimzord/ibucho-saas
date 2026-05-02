from flask import Blueprint, jsonify, Response
from flask_login import login_required, current_user
from models import db, Order, Customer
from sqlalchemy import func, and_
import csv
import io

crm_bp = Blueprint('crm_bp', __name__)

@crm_bp.route('/api/dashboard/crm', methods=['GET'])
@login_required
def get_crm_data():
    store = current_user.store
    
    # Proteção: Apenas usuários premium podem acessar
    if store.plan_type != 'premium':
        return jsonify(success=False, message='Recurso exclusivo do Plano Premium.'), 403

    try:
        # Busca todos os clientes da loja da tabela customers
        customers = Customer.query.filter_by(store_id=store.id).all()
        
        customers_list = []
        
        # Busca todos os pedidos não cancelados da loja uma única vez
        all_orders = Order.query.filter(
            Order.store_id == store.id,
            Order.status != 'canceled'
        ).all()
        
        # Cria mapa de telefone para pedidos para melhor performance
        phone_to_orders = {}
        for order in all_orders:
            if not order.customer_info:
                continue
            order_phone = str(order.customer_info.get('whatsapp') or order.customer_info.get('phone') or '')
            if order_phone:
                if order_phone not in phone_to_orders:
                    phone_to_orders[order_phone] = []
                phone_to_orders[order_phone].append(order)
        
        for customer in customers:
            # Busca pedidos do cliente no mapa
            customer_orders = phone_to_orders.get(str(customer.phone), [])
            
            # Calcula estatísticas
            total_orders = len(customer_orders)
            total_spent = sum(order.total or 0.0 for order in customer_orders)
            ticket_medio = (total_spent / total_orders) if total_orders > 0 else 0.0
            
            customers_list.append({
                'id': customer.id,
                'name': customer.name or 'N/A',
                'phone': customer.phone,
                'last_neighborhood': customer.last_neighborhood or '',
                'total_orders': total_orders,
                'total_spent': total_spent,
                'ticket_medio': ticket_medio
            })
        
        return jsonify(customers_list)
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar clientes: {str(e)}"), 500

@crm_bp.route('/export-csv', methods=['GET'], strict_slashes=False)
@login_required
def export_customers_csv():
    """Exporta lista de clientes em formato CSV"""
    store = current_user.store
    
    # Proteção: Apenas usuários premium podem acessar
    if store.plan_type != 'premium':
        return jsonify(success=False, message='Recurso exclusivo do Plano Premium.'), 403
    
    try:
        # Busca todos os clientes da loja da tabela customers
        customers = Customer.query.filter_by(store_id=store.id).all()
        
        # Busca todos os pedidos não cancelados da loja uma única vez
        all_orders = Order.query.filter(
            Order.store_id == store.id,
            Order.status != 'canceled'
        ).all()
        
        # Cria mapa de telefone para pedidos para melhor performance
        phone_to_orders = {}
        for order in all_orders:
            if not order.customer_info:
                continue
            order_phone = str(order.customer_info.get('whatsapp') or order.customer_info.get('phone') or '')
            if order_phone:
                if order_phone not in phone_to_orders:
                    phone_to_orders[order_phone] = []
                phone_to_orders[order_phone].append(order)
        
        # Cria o CSV em memória
        output = io.StringIO()
        writer = csv.writer(output)
        
        # Cabeçalho
        writer.writerow(['Nome', 'Telefone', 'Bairro', 'Total de Pedidos', 'Total Gasto (R$)', 'Ticket Médio (R$)'])
        
        # Dados
        for customer in customers:
            customer_orders = phone_to_orders.get(str(customer.phone), [])
            total_orders = len(customer_orders)
            total_spent = sum(order.total or 0.0 for order in customer_orders)
            ticket_medio = (total_spent / total_orders) if total_orders > 0 else 0.0
            
            writer.writerow([
                customer.name or 'N/A',
                customer.phone,
                customer.last_neighborhood or '',
                total_orders,
                f'{total_spent:.2f}',
                f'{ticket_medio:.2f}'
            ])
        
        # Prepara a resposta
        output.seek(0)
        csv_data = output.getvalue()
        output.close()
        
        return Response(
            csv_data,
            mimetype='text/csv',
            headers={
                'Content-Disposition': 'attachment;filename=clientes.csv',
                'Content-Type': 'text/csv; charset=utf-8'
            }
        )
        
    except Exception as e:
        return jsonify(error=f"Erro ao exportar clientes: {str(e)}"), 500

