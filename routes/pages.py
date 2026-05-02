from flask import Blueprint, render_template, redirect, url_for, jsonify, Response
import time
from flask_login import login_required, current_user
from models import Store, MenuItem, db
from sqlalchemy import func, distinct
from utils.constants import RESERVED_SLUGS

pages_bp = Blueprint('pages_bp', __name__)
CACHE_BUSTER = str(int(time.time()))

@pages_bp.route('/favicon.ico')
def favicon():
    return "", 204

@pages_bp.route('/')
def landing_page():
    from flask import current_app
    plan_payment_url = current_app.config.get('PAGBANK_BETA_LINK') or ''
    return render_template('landing.html', plan_payment_url=plan_payment_url)

@pages_bp.route('/auth')
def auth_page():
    if current_user.is_authenticated:
        return redirect(url_for('pages_bp.dashboard_page'))
    return render_template('auth.html')

@pages_bp.route('/dashboard')
@login_required
def dashboard_page():
    return render_template('dashboard.html', cache_buster=CACHE_BUSTER)

# Rota de retorno do PagSeguro removida (integração desativada)

@pages_bp.route('/reset_password')
def reset_request_page():
    if current_user.is_authenticated:
        return redirect(url_for('pages_bp.dashboard_page'))
    return render_template('auth/reset_request.html')

@pages_bp.route('/reset_password/<token>')
def reset_token_page(token):
    if current_user.is_authenticated:
        return redirect(url_for('pages_bp.dashboard_page'))
    return render_template('auth/reset_token.html')

@pages_bp.route('/public/featured-stores', methods=['GET'])
def get_featured_stores():
    """Endpoint público para buscar lojas aleatórias com produtos (Fase 7)"""
    try:
        # Busca lojas que tenham pelo menos 1 produto no cardápio
        # Primeiro, obtém os store_ids que têm produtos
        store_ids_with_products = db.session.query(distinct(MenuItem.store_id)).all()
        store_ids_list = [row[0] for row in store_ids_with_products]
        
        # Busca todas as lojas que têm produtos e ordena aleatoriamente
        # Usa func.rand() do MySQL para randomização eficiente
        if store_ids_list:
            all_stores = Store.query.filter(
                Store.id.in_(store_ids_list)
            ).order_by(func.rand()).limit(6).all()
        else:
            all_stores = []
        
        # Se não houver lojas suficientes com produtos, busca todas as lojas
        if len(all_stores) < 6:
            all_stores = Store.query.order_by(func.rand()).limit(6).all()
        
        stores_data = []
        for store in all_stores:
            stores_data.append({
                'store_name': store.name,
                'slug': store.slug,
                'logo_url': store.logo_url or None,
                'description': store.description or ''
            })
        
        return jsonify(stores_data)
    except Exception as e:
        return jsonify(error=f"Erro ao buscar lojas: {str(e)}"), 500

@pages_bp.route('/<store_slug>')
def store_page(store_slug):
    # Verifica se o slug NÃO é uma rota reservada (dupla checagem)
    if store_slug.lower() in RESERVED_SLUGS:
        return "Página não encontrada.", 404
        
    store = Store.query.filter_by(slug=store_slug).first()
    if not store:
        return "Loja não encontrada", 404
    if not bool(store.is_open):
        return render_template('store_closed.html', store=store)
    # SEO defaults
    seo_title = store.seo_title or f"{store.name} - Delivery e Cardápio Online | iBucho"
    from models import DeliveryFee
    city_row = DeliveryFee.query.filter_by(tenant_id=store.user_id).first()
    city_name = city_row.city if city_row else None
    seo_description = store.seo_description or f"Peça o melhor em {city_name or 'sua cidade'}. Confira nosso cardápio completo."
    seo_keywords = store.seo_keywords or f"{store.name}, delivery, cardápio online, ibucho"
    return render_template('store.html', store_slug=store_slug, store=store, seo_title=seo_title, seo_description=seo_description, seo_keywords=seo_keywords)

@pages_bp.route('/robots.txt')
def robots_txt():
    content = """User-agent: *
Allow: /
Disallow: /dashboard/
Disallow: /super-admin/
Disallow: /auth/
Disallow: /api/
Disallow: /api/dashboard/
"""
    return Response(content, mimetype='text/plain')

@pages_bp.route('/<store_slug>/avaliar')
def evaluate_page(store_slug):
    """Página pública para avaliação de pedidos"""
    # Verifica se o slug NÃO é uma rota reservada
    if store_slug.lower() in RESERVED_SLUGS:
        return "Página não encontrada.", 404
        
    store = Store.query.filter_by(slug=store_slug).first()
    if not store:
        return "Loja não encontrada", 404
    return render_template('evaluate.html', store_slug=store_slug)

