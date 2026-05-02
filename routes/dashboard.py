from flask import Blueprint, request, jsonify, current_app, Response
from flask_login import login_required, current_user
from datetime import datetime, timedelta
# Adicionei Order e Customer nas importações
from models import db, MenuItem, Category, SystemMessage, MessageRead, SupportTicket, TicketReply, User, Order, Customer, StoreSettings
from utils.constants import MAX_PRODUCTS_FREE
from sqlalchemy import or_, func
from sqlalchemy.exc import DataError
import os
import uuid
import csv
import io
from werkzeug.utils import secure_filename

dashboard_bp = Blueprint('dashboard_bp', __name__)

@dashboard_bp.route('/data', methods=['GET'], strict_slashes=False)
@login_required
def get_dashboard_data():
    store = current_user.store 
    if not store:
        return jsonify(error="Loja não encontrada para este usuário."), 404
        
    # Serializa os dados da loja (incluindo o plano)
    store_data = {
        'name': store.name,
        'slug': store.slug,
        'whatsappNumber': store.whatsapp_number,
        'whatsappLastUpdated': store.whatsapp_last_updated.isoformat() if store.whatsapp_last_updated else None,
        'plan': store.plan_type # Envia o tipo de plano para o frontend
    }
    
    # Serializa os dados do perfil
    profile_data = {
        'name': current_user.name,
        'cpfCnpj': current_user.cpf_cnpj,
        'address': current_user.address,
        'city': current_user.city,
        'state': current_user.state,
        'cep': current_user.cep
    }
    
    # Serializa o cardápio (incluindo categorias dinâmicas - Fase 5)
    # Categorias padrão
    default_categories = ['burgers', 'extras', 'drinks']
    menu_data = {cat: [] for cat in default_categories}
    
    # Busca categorias personalizadas da loja
    custom_categories = Category.query.filter_by(store_id=store.id).all()
    for cat in custom_categories:
        if cat.key not in menu_data:
            menu_data[cat.key] = []
    
    # Adiciona itens do menu organizados por categoria
    items = MenuItem.query.filter_by(store_id=store.id).all()
    for item in items:
        if item.category not in menu_data:
            menu_data[item.category] = []  # Cria categoria se não existir
        
        menu_data[item.category].append({
            'id': item.id,
            'name': item.name,
            'description': item.description,
            'price': item.price,
            'stockType': item.stock_type,
            'stockQty': item.stock_qty,
            'image_url': item.image_url or None
        })
            
    return jsonify(
        store=store_data,
        profile=profile_data,
        menu=menu_data
    )

@dashboard_bp.route('/settings', methods=['POST'], strict_slashes=False)
@login_required
def update_settings():
    store = current_user.store
    data = request.json
    
    if 'whatsappNumber' in data:
        if store.whatsapp_last_updated:
            next_available = store.whatsapp_last_updated + timedelta(days=7)
            if datetime.utcnow() < next_available:
                return jsonify(success=False, message=f'Você só pode alterar o WhatsApp após {next_available.strftime("%d/%m/%Y")}.'), 403
        
        store.whatsapp_number = data['whatsappNumber']
        store.whatsapp_last_updated = datetime.utcnow()
        db.session.commit()
        return jsonify(success=True, message='WhatsApp atualizado.')

    return jsonify(success=False, message='Nenhum dado válido para atualizar.'), 400

@dashboard_bp.route('/menu', methods=['POST'], strict_slashes=False)
@login_required
def update_menu():
    data = request.json
    category_key = data.get('category')
    items_data = data.get('items')
    store = current_user.store
    
    if not category_key or items_data is None:
        return jsonify(success=False, message='Dados incompletos.'), 400

    # --- VERIFICAÇÃO DE LIMITE DE PRODUTOS (PLANO GRÁTIS) ---
    if store.plan_type == 'free':
        # Conta quantos itens a loja já tem nas *outras* categorias
        outros_itens = db.session.query(db.func.count(MenuItem.id))\
                        .filter(MenuItem.store_id == store.id, MenuItem.category != category_key)\
                        .scalar()
        
        total_itens = outros_itens + len(items_data)
        
        if total_itens > MAX_PRODUCTS_FREE:
            return jsonify(success=False, message=f'Plano Grátis: Limite de {MAX_PRODUCTS_FREE} produtos atingido.'), 403 # 403 = Forbidden

    try:
        store_id = store.id
        
        # Apaga os itens antigos *apenas* desta categoria
        MenuItem.query.filter_by(store_id=store_id, category=category_key).delete()
        
        # Adiciona os novos itens
        for item_data in items_data:
            new_item = MenuItem(
                store_id=store_id,
                category=category_key,
                name=item_data.get('name'),
                description=item_data.get('description'),
                price=float(item_data.get('price', 0)),
                stock_type=item_data.get('stockType', 'unlimited'),
                stock_qty=int(item_data.get('stockQty', 0)),
                image_url=item_data.get('image_url') if item_data.get('image_url') else None
            )
            db.session.add(new_item)
            
        db.session.commit()
        return jsonify(success=True, message='Cardápio salvo!')
        
    except Exception as e:
        db.session.rollback()
        return jsonify(success=False, message=f'Erro ao salvar: {e}'), 500

@dashboard_bp.route('/payment-settings', methods=['PATCH'], strict_slashes=False)
@login_required
def update_payment_settings():
    """Atualiza as configurações de pagamento do Mercado Pago"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    data = request.json
    
    try:
        # Atualiza o modo de operação
        if 'mp_enabled' in data:
            store.mp_enabled = bool(data['mp_enabled'])
        
        if 'mp_mode' in data:
            mp_mode = data['mp_mode'].strip().lower() if data['mp_mode'] else 'test'
            if mp_mode not in ['test', 'production']:
                return jsonify(error="Modo inválido. Deve ser 'test' ou 'production'"), 400
            store.mp_mode = mp_mode
        
        # Atualiza credenciais de teste
        if 'mp_test_public_key' in data:
            store.mp_test_public_key = data['mp_test_public_key'].strip() if data['mp_test_public_key'] else None
        
        if 'mp_test_access_token' in data:
            token = data['mp_test_access_token'].strip() if data['mp_test_access_token'] else None
            if token:
                store.mp_test_access_token = token
            # Se não enviar o token, mantém o atual (para não sobrescrever com vazio)
        
        # Atualiza credenciais de produção
        if 'mp_prod_public_key' in data:
            store.mp_prod_public_key = data['mp_prod_public_key'].strip() if data['mp_prod_public_key'] else None
        
        if 'mp_prod_access_token' in data:
            token = data['mp_prod_access_token'].strip() if data['mp_prod_access_token'] else None
            if token:
                store.mp_prod_access_token = token
            # Se não enviar o token, mantém o atual (para não sobrescrever com vazio)
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Configurações de pagamento salvas com sucesso!',
            'settings': {
                'mp_enabled': store.mp_enabled,
                'mp_mode': store.mp_mode,
                'mp_test_public_key': store.mp_test_public_key or '',
                'mp_test_access_token_set': bool(store.mp_test_access_token),
                'mp_prod_public_key': store.mp_prod_public_key or '',
                'mp_prod_access_token_set': bool(store.mp_prod_access_token)
            }
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao salvar configurações: {str(e)}"), 500

@dashboard_bp.route('/payment-settings', methods=['GET'], strict_slashes=False)
@login_required
def get_payment_settings():
    """Retorna as configurações de pagamento do Mercado Pago"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    return jsonify({
        'mp_enabled': store.mp_enabled,
        'mp_mode': store.mp_mode or 'test',
        'mp_test_public_key': store.mp_test_public_key or '',
        'mp_test_access_token_set': bool(store.mp_test_access_token),
        'mp_prod_public_key': store.mp_prod_public_key or '',
        'mp_prod_access_token_set': bool(store.mp_prod_access_token)
    })

@dashboard_bp.route('/upload-image', methods=['POST'], strict_slashes=False)
@login_required
def upload_image():
    """Endpoint para upload de imagens (logo da loja ou imagens de produtos)"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    # Verifica se arquivo foi enviado
    if 'file' not in request.files:
        return jsonify(error="Nenhum arquivo enviado"), 400
    
    file = request.files['file']
    
    # Verifica se arquivo tem nome
    if file.filename == '':
        return jsonify(error="Nome de arquivo vazio"), 400
    
    # Valida tipo de arquivo (apenas imagens)
    allowed_extensions = {'jpg', 'jpeg', 'png', 'gif', 'webp'}
    file_ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else ''
    
    if file_ext not in allowed_extensions:
        return jsonify(error=f"Tipo de arquivo não permitido. Use: {', '.join(allowed_extensions)}"), 400
    
    # Valida tamanho do arquivo (máx 5MB)
    file.seek(0, os.SEEK_END)
    file_size = file.tell()
    file.seek(0)  # Volta ao início do arquivo
    
    max_size = 5 * 1024 * 1024  # 5MB
    if file_size > max_size:
        return jsonify(error="Arquivo muito grande. Tamanho máximo: 5MB"), 400
    
    try:
        # Gera nome único para o arquivo
        timestamp = int(datetime.utcnow().timestamp())
        unique_id = str(uuid.uuid4())[:8]
        original_name = secure_filename(file.filename)
        name_parts = original_name.rsplit('.', 1)
        base_name = name_parts[0] if len(name_parts) > 1 else original_name
        file_ext = name_parts[1] if len(name_parts) > 1 else file_ext
        
        filename = f"{store.id}_{timestamp}_{unique_id}_{base_name}.{file_ext}"
        
        # Cria diretório de uploads se não existir
        upload_dir = os.path.join(current_app.static_folder, 'uploads', str(store.id))
        os.makedirs(upload_dir, exist_ok=True)
        
        # Salva o arquivo
        file_path = os.path.join(upload_dir, filename)
        file.save(file_path)
        
        # Retorna URL relativa
        image_url = f"/static/uploads/{store.id}/{filename}"
        
        return jsonify({
            'success': True,
            'url': image_url,
            'message': 'Imagem enviada com sucesso'
        })
        
    except Exception as e:
        return jsonify(error=f"Erro ao fazer upload: {str(e)}"), 500

@dashboard_bp.route('/store-settings', methods=['PATCH'], strict_slashes=False)
@login_required
def update_store_settings():
    """Atualiza as configurações da loja (descrição, logo, tempo de entrega, horários)"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    data = request.json
    
    try:
        if 'description' in data:
            store.description = data['description'] if data['description'] else None
        
        if 'logo_url' in data:
            store.logo_url = data['logo_url'] if data['logo_url'] else None
        
        if 'avg_delivery_time' in data:
            store.avg_delivery_time = data['avg_delivery_time'] if data['avg_delivery_time'] else None
        
        if 'opening_hours' in data:
            store.opening_hours = data['opening_hours'] if data['opening_hours'] else None
        
        if 'manual_pix_key' in data:
            store.manual_pix_key = data['manual_pix_key'] if data['manual_pix_key'] else None
        if 'seo_title' in data:
            store.seo_title = data['seo_title'] if data['seo_title'] else None
        if 'seo_description' in data:
            store.seo_description = data['seo_description'] if data['seo_description'] else None
        if 'seo_keywords' in data:
            store.seo_keywords = data['seo_keywords'] if data['seo_keywords'] else None
        
        if 'is_open' in data:
            store.is_open = bool(data['is_open'])
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Configurações da loja atualizadas com sucesso',
            'settings': {
                'description': store.description,
                'logo_url': store.logo_url,
                'avg_delivery_time': store.avg_delivery_time,
                'opening_hours': store.opening_hours,
                'manual_pix_key': store.manual_pix_key,
                'seo_title': store.seo_title,
                'seo_description': store.seo_description,
                'seo_keywords': store.seo_keywords,
                'is_open': bool(store.is_open)
            }
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao salvar configurações: {str(e)}"), 500

@dashboard_bp.route('/store-settings', methods=['GET'], strict_slashes=False)
@login_required
def get_store_settings():
    """Retorna as configurações da loja"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    return jsonify({
        'description': store.description or '',
        'logo_url': store.logo_url or '',
        'avg_delivery_time': store.avg_delivery_time or '',
        'opening_hours': store.opening_hours or '',
        'manual_pix_key': store.manual_pix_key or '',
        'seo_title': store.seo_title or '',
        'seo_description': store.seo_description or '',
        'seo_keywords': store.seo_keywords or '',
        'is_open': bool(store.is_open)
    })

@dashboard_bp.route('/printing-settings', methods=['GET'], strict_slashes=False)
@login_required
def get_printing_settings():
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    settings = store.settings or StoreSettings(store_id=store.id)
    try:
        import json
        prefs = json.loads(settings.opening_hours) if settings.opening_hours else {}
    except Exception:
        prefs = {}
    return jsonify({
        'print_enabled': bool(prefs.get('print_enabled', False)),
        'printer_name': prefs.get('printer_name', '')
    })

@dashboard_bp.route('/printing-settings', methods=['PATCH'], strict_slashes=False)
@login_required
def update_printing_settings():
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    data = request.json or {}
    settings = store.settings
    if not settings:
        settings = StoreSettings(store_id=store.id)
        db.session.add(settings)
        db.session.flush()
    try:
        import json
        prefs = json.loads(settings.opening_hours) if settings.opening_hours else {}
    except Exception:
        prefs = {}
    try:
        prefs['print_enabled'] = bool(data.get('print_enabled', False))
        pn = data.get('printer_name')
        prefs['printer_name'] = pn.strip() if isinstance(pn, str) else ''
        settings.opening_hours = json.dumps(prefs, ensure_ascii=False)
        db.session.add(settings)
        db.session.commit()
        return jsonify(success=True)
    except Exception as e:
        db.session.rollback()
        return jsonify(error=str(e)), 500

# --- ENDPOINTS DE CATEGORIAS (Fase 5) ---

@dashboard_bp.route('/categories', methods=['GET'], strict_slashes=False)
@login_required
def get_categories():
    """Retorna lista de categorias da loja (incluindo padrão)"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    try:
        # Categorias padrão
        default_categories_map = {
            'burgers': {'name': 'Hambúrgueres', 'icon': '🍔'},
            'extras': {'name': 'Complementos', 'icon': '🍟'},
            'drinks': {'name': 'Bebidas', 'icon': '🥤'}
        }
        
        categories_list = []
        
        # Busca todas as categorias da loja (incluindo padrão)
        all_categories = Category.query.filter_by(store_id=store.id).all()
        
        # Remove duplicatas de categorias padrão (mantém apenas a primeira de cada key)
        seen_default_keys = set()
        categories_to_delete = []
        categories_dict = {}
        
        for cat in all_categories:
            if cat.key in default_categories_map:
                if cat.key in seen_default_keys:
                    # Duplicata encontrada - marca para deletar
                    categories_to_delete.append(cat)
                else:
                    seen_default_keys.add(cat.key)
                    categories_dict[cat.key] = cat
            else:
                # Categoria personalizada
                categories_dict[cat.key] = cat
        
        # Deleta duplicatas
        for dup_cat in categories_to_delete:
            db.session.delete(dup_cat)
        
        # Se a loja não possui nenhuma categoria, cria as padrão (bootstrap inicial)
        if len(all_categories) == 0:
            for key, default_data in default_categories_map.items():
                new_cat = Category(
                    store_id=store.id,
                    key=key,
                    name=default_data['name'],
                    icon=default_data['icon'],
                    display_order=0
                )
                db.session.add(new_cat)
            db.session.commit()
            all_categories = Category.query.filter_by(store_id=store.id).all()
            categories_dict = {cat.key: cat for cat in all_categories}

        # Processa categorias existentes (padrão e personalizadas)
        for key, default_data in default_categories_map.items():
            if key in categories_dict:
                cat = categories_dict[key]
                items_count = MenuItem.query.filter_by(store_id=store.id, category=cat.key).count()
                categories_list.append({
                    'id': cat.id,
                    'key': cat.key,
                    'name': cat.name,
                    'icon': cat.icon or default_data['icon'],
                    'display_order': cat.display_order,
                    'items_count': items_count,
                    'is_default': True
                })
        
        # Adiciona categorias personalizadas (não padrão)
        for cat in all_categories:
            if cat.key not in default_categories_map and cat not in categories_to_delete:
                items_count = MenuItem.query.filter_by(store_id=store.id, category=cat.key).count()
                categories_list.append({
                    'id': cat.id,
                    'key': cat.key,
                    'name': cat.name,
                    'icon': cat.icon or '📦',
                    'display_order': cat.display_order,
                    'items_count': items_count,
                    'is_default': False
                })
        
        db.session.commit()
        return jsonify(categories_list)
        
    except Exception as e:
        db.session.rollback()
        try:
            default_categories_map = {
                'burgers': {'name': 'Hambúrgueres', 'icon': '🍔'},
                'extras': {'name': 'Complementos', 'icon': '🍟'},
                'drinks': {'name': 'Bebidas', 'icon': '🥤'}
            }
            categories_list = []
            # Usa categorias presentes nos itens do menu como fallback
            distinct_keys = [r[0] for r in db.session.query(MenuItem.category).filter_by(store_id=store.id).distinct().all()]
            keys = distinct_keys or list(default_categories_map.keys())
            for key in keys:
                items_count = db.session.query(db.func.count(MenuItem.id)).filter_by(store_id=store.id, category=key).scalar() or 0
                meta = default_categories_map.get(key, {'name': key, 'icon': '📦'})
                categories_list.append({
                    'id': None,
                    'key': key,
                    'name': meta['name'],
                    'icon': meta['icon'],
                    'display_order': 0,
                    'items_count': items_count,
                    'is_default': key in default_categories_map
                })
            return jsonify(categories_list)
        except Exception:
            return jsonify(error="Falha ao buscar categorias"), 500

@dashboard_bp.route('/categories', methods=['POST'], strict_slashes=False)
@login_required
def create_category():
    """Cria uma nova categoria"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    data = request.json
    
    if not data:
        return jsonify(error="Dados não fornecidos"), 400
    
    key = data.get('key', '').strip().lower()
    name = data.get('name', '').strip()
    icon = data.get('icon', '').strip()
    display_order = data.get('display_order', 0)
    
    # Validações
    if not key:
        return jsonify(error="Chave da categoria é obrigatória"), 400
    
    if not name:
        return jsonify(error="Nome da categoria é obrigatório"), 400
    
    # Valida formato da key (apenas letras, números e underscores)
    import re
    if not re.match(r'^[a-z0-9_]+$', key):
        return jsonify(error="Chave inválida. Use apenas letras minúsculas, números e underscores"), 400
    
    # Verifica se key já existe para essa loja
    existing_category = Category.query.filter_by(store_id=store.id, key=key).first()
    if existing_category:
        return jsonify(error=f"Categoria com chave '{key}' já existe"), 400
    
    try:
        # Obtém a maior ordem de exibição
        max_order = db.session.query(db.func.max(Category.display_order)).filter_by(store_id=store.id).scalar() or 0
        if display_order == 0:
            display_order = max_order + 1
        
        new_category = Category(
            store_id=store.id,
            key=key,
            name=name,
            icon=icon or '📦',
            display_order=display_order
        )
        
        db.session.add(new_category)
        try:
            db.session.commit()
        except DataError as de:
            db.session.rollback()
            if 'Incorrect string value' in str(de):
                new_category.icon = '📦'
                db.session.add(new_category)
                db.session.commit()
            else:
                raise
        
        return jsonify({
            'success': True,
            'message': 'Categoria criada com sucesso',
            'category': {
                'id': new_category.id,
                'key': new_category.key,
                'name': new_category.name,
                'icon': new_category.icon,
                'display_order': new_category.display_order
            }
        }), 201
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao criar categoria: {str(e)}"), 500

@dashboard_bp.route('/categories/<int:category_id>', methods=['PATCH'], strict_slashes=False)
@login_required
def update_category(category_id):
    """Atualiza uma categoria"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    category = Category.query.filter_by(id=category_id, store_id=store.id).first()
    if not category:
        return jsonify(error="Categoria não encontrada"), 404
    
    data = request.json
    if not data:
        return jsonify(error="Dados não fornecidos"), 400
    
    try:
        if 'name' in data:
            category.name = data['name'].strip()
        
        if 'icon' in data:
            category.icon = data['icon'].strip() or '📦'
        
        if 'display_order' in data:
            category.display_order = int(data['display_order'])
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Categoria atualizada com sucesso',
            'category': {
                'id': category.id,
                'key': category.key,
                'name': category.name,
                'icon': category.icon,
                'display_order': category.display_order
            }
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao atualizar categoria: {str(e)}"), 500

@dashboard_bp.route('/categories/<int:category_id>', methods=['DELETE'], strict_slashes=False)
@login_required
def delete_category(category_id):
    """Deleta uma categoria (apenas se não tiver produtos)"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    category = Category.query.filter_by(id=category_id, store_id=store.id).first()
    if not category:
        return jsonify(error="Categoria não encontrada"), 404
    
    # Verifica se tem produtos nesta categoria
    items_count = MenuItem.query.filter_by(store_id=store.id, category=category.key).count()
    if items_count > 0:
        return jsonify(error=f"Não é possível deletar categoria com {items_count} produto(s). Remova os produtos primeiro."), 400
    
    try:
        db.session.delete(category)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Categoria deletada com sucesso'
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao deletar categoria: {str(e)}"), 500

# --- ROTAS DE MENSAGENS DO SISTEMA (FASE 10) ---

@dashboard_bp.route('/my-messages', methods=['GET'], strict_slashes=False)
@login_required
def get_my_messages():
    """Lista mensagens do sistema para o lojista (próprias ou broadcast)"""
    try:
        # Busca mensagens onde recipient_id == my_id OU recipient_id IS NULL (broadcast)
        messages = SystemMessage.query.filter(
            or_(
                SystemMessage.recipient_id == current_user.id,
                SystemMessage.recipient_id.is_(None)
            )
        ).order_by(SystemMessage.created_at.desc()).all()
        
        messages_list = []
        for msg in messages:
            # Verifica se já foi lida
            read_record = MessageRead.query.filter_by(
                message_id=msg.id,
                user_id=current_user.id
            ).first()
            
            is_read = read_record is not None
            
            sender = User.query.get(msg.sender_id)
            sender_name = sender.name if sender else "Sistema"
            
            messages_list.append({
                'id': msg.id,
                'subject': msg.subject,
                'body': msg.body,
                'is_read': is_read,
                'read_at': read_record.read_at.isoformat() if read_record else None,
                'created_at': msg.created_at.isoformat(),
                'sender_name': sender_name
            })
        
        # Conta não lidas
        unread_count = sum(1 for m in messages_list if not m['is_read'])
        
        return jsonify({
            'messages': messages_list,
            'unread_count': unread_count
        })
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar mensagens: {str(e)}"), 500

@dashboard_bp.route('/messages/<int:message_id>/read', methods=['POST'], strict_slashes=False)
@login_required
def mark_message_as_read(message_id):
    """Marca uma mensagem como lida"""
    try:
        # Verifica se a mensagem existe e pertence ao usuário
        message = SystemMessage.query.filter(
            or_(
                SystemMessage.recipient_id == current_user.id,
                SystemMessage.recipient_id.is_(None)
            ),
            SystemMessage.id == message_id
        ).first()
        
        if not message:
            return jsonify(error="Mensagem não encontrada"), 404
        
        # Verifica se já foi marcada como lida
        existing_read = MessageRead.query.filter_by(
            message_id=message_id,
            user_id=current_user.id
        ).first()
        
        if not existing_read:
            # Marca como lida
            read_record = MessageRead(
                message_id=message_id,
                user_id=current_user.id
            )
            db.session.add(read_record)
            db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Mensagem marcada como lida'
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao marcar mensagem: {str(e)}"), 500

# --- ROTAS DE TICKETS DE SUPORTE (FASE 10) ---

@dashboard_bp.route('/support', methods=['POST'], strict_slashes=False)
@login_required
def create_support_ticket():
    """Cria um novo ticket de suporte"""
    try:
        data = request.json
        subject = data.get('subject', '').strip()
        message = data.get('message', '').strip()
        
        if not subject or not message:
            return jsonify(error="Assunto e mensagem são obrigatórios"), 400
        
        # Cria o ticket
        ticket = SupportTicket(
            tenant_id=current_user.id,
            subject=subject,
            status='open'
        )
        db.session.add(ticket)
        db.session.flush()  # Para obter o ID
        
        # Cria a primeira mensagem (do lojista)
        reply = TicketReply(
            ticket_id=ticket.id,
            user_id=current_user.id,
            message=message
        )
        db.session.add(reply)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Ticket criado com sucesso!',
            'ticket_id': ticket.id
        }), 201
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao criar ticket: {str(e)}"), 500

@dashboard_bp.route('/support', methods=['GET'], strict_slashes=False)
@login_required
def list_my_tickets():
    """Lista os tickets do lojista"""
    try:
        tickets = SupportTicket.query.filter_by(tenant_id=current_user.id)\
            .order_by(SupportTicket.created_at.desc()).all()
        
        tickets_list = []
        for ticket in tickets:
            replies_count = len(ticket.replies)
            last_reply = ticket.replies[-1] if ticket.replies else None
            
            tickets_list.append({
                'id': ticket.id,
                'subject': ticket.subject,
                'status': ticket.status,
                'replies_count': replies_count,
                'created_at': ticket.created_at.isoformat(),
                'updated_at': ticket.updated_at.isoformat(),
                'has_new_reply': last_reply and last_reply.user_id != current_user.id if last_reply else False
            })
        
        return jsonify(tickets_list)
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar tickets: {str(e)}"), 500

@dashboard_bp.route('/support/<int:ticket_id>', methods=['GET'], strict_slashes=False)
@login_required
def get_ticket_details(ticket_id):
    """Detalhes de um ticket específico (com todas as respostas)"""
    try:
        ticket = SupportTicket.query.filter_by(
            id=ticket_id,
            tenant_id=current_user.id
        ).first()
        
        if not ticket:
            return jsonify(error="Ticket não encontrado"), 404
        
        replies_list = []
        for reply in ticket.replies:
            user = db.session.get(User, reply.user_id)
            replies_list.append({
                'id': reply.id,
                'user_id': reply.user_id,
                'user_name': user.name if user else 'N/A',
                'is_admin': user.is_superuser if user else False,
                'is_me': reply.user_id == current_user.id,
                'message': reply.message,
                'created_at': reply.created_at.isoformat()
            })
        
        return jsonify({
            'id': ticket.id,
            'subject': ticket.subject,
            'status': ticket.status,
            'created_at': ticket.created_at.isoformat(),
            'updated_at': ticket.updated_at.isoformat(),
            'replies': replies_list
        })
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar ticket: {str(e)}"), 500

@dashboard_bp.route('/support/<int:ticket_id>/reply', methods=['POST'], strict_slashes=False)
@login_required
def reply_to_ticket(ticket_id):
    """Adiciona resposta a um ticket (lojista respondendo)"""
    try:
        ticket = SupportTicket.query.filter_by(
            id=ticket_id,
            tenant_id=current_user.id
        ).first()
        
        if not ticket:
            return jsonify(error="Ticket não encontrado"), 404
        
        if ticket.status == 'closed':
            return jsonify(error="Ticket fechado. Não é possível responder."), 400
        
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
        
        # Se estava como 'answered', volta para 'open' (lojista está respondendo)
        if ticket.status == 'answered':
            ticket.status = 'open'
            
        ticket.updated_at = datetime.utcnow()
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Resposta enviada com sucesso!',
            'reply_id': reply.id,
            'ticket_id': ticket.id,
            'ticket_status': ticket.status
        })
        
    except Exception as e:
        db.session.rollback()
        import traceback
        print(f"Erro ao responder ticket: {traceback.format_exc()}")
        return jsonify(error=f"Erro ao responder ticket: {str(e)}"), 500

@dashboard_bp.route('/crm', methods=['GET'], strict_slashes=False)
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
            # FIX 500 ERROR: Tratamento robusto para customer_info
            info = order.customer_info
            
            # Se for None, pula
            if not info:
                continue
                
            # Se for string (JSON mal formatado no banco), tenta converter
            if isinstance(info, str):
                try:
                    import json
                    info = json.loads(info)
                except:
                    # Se falhar ao converter, assume vazio e continua
                    continue
            
            # Garante que é um dicionário antes de usar .get()
            if not isinstance(info, dict):
                continue

            # Pega o telefone com segurança
            whatsapp = info.get('whatsapp')
            phone = info.get('phone')
            order_phone = str(whatsapp or phone or '')
            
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
        import traceback
        print(f"Erro CRÍTICO no CRM: {traceback.format_exc()}") # Log no servidor para debug
        return jsonify(error=f"Erro interno ao processar dados: {str(e)}"), 500

@dashboard_bp.route('/export-csv', methods=['GET'], strict_slashes=False)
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
