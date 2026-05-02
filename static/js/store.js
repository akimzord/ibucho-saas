document.addEventListener("DOMContentLoaded", () => {
    // --- Variáveis de Estado ---
    const storeSlug = document.body.dataset.storeSlug
    let storeData = null
    let menuData = null
  let cart = [] // Array de { product, quantity, observations, price }
    let currentProduct = null // Produto sendo visualizado no modal
  
    // --- Referências do DOM ---
    const loading = document.getElementById("loading")
    const errorMessage = document.getElementById("error-message")
    const errorText = document.getElementById("error-text")
    const menuContent = document.getElementById("menu-content")
    const storeName = document.getElementById("store-name")
  
    const cartButton = document.getElementById("cart-button")
    const cartCount = document.getElementById("cart-count")
    const cartSidebar = document.getElementById("cart-sidebar")
    const cartItems = document.getElementById("cart-items")
    const cartTotal = document.getElementById("cart-total")
    const closeCart = document.getElementById("close-cart")
    const checkoutBtn = document.getElementById("checkout-btn")
  
    const productModal = document.getElementById("product-modal")
    const modalProductName = document.getElementById("modal-product-name")
    const modalProductDescription = document.getElementById("modal-product-description")
    const modalProductPrice = document.getElementById("modal-product-price")
    const productObservations = document.getElementById("product-observations")
    const productQuantity = document.getElementById("product-quantity")
    const increaseQty = document.getElementById("increase-qty")
    const decreaseQty = document.getElementById("decrease-qty")
    const addToCartBtn = document.getElementById("add-to-cart-btn")
    const closeModal = document.getElementById("close-modal")
  
    const checkoutModal = document.getElementById("checkout-modal")
    const checkoutForm = document.getElementById("checkout-form")
    const closeCheckout = document.getElementById("close-checkout")
    const deliveryType = document.getElementById("delivery-type")
    const addressFields = document.getElementById("address-fields")
    const changeSection = document.getElementById("change-section")
    const changeForInput = document.getElementById("change-for-input")
  
    // Novos elementos do checkout (Fase 6)
    const checkoutCity = document.getElementById("checkout-city")
    const checkoutNeighborhood = document.getElementById("checkout-neighborhood")
    const deliveryFeeDisplay = document.getElementById("delivery-fee-display")
    const deliveryFeeValue = document.getElementById("delivery-fee-value")
    const couponCodeInput = document.getElementById("coupon-code-input")
    const applyCouponBtn = document.getElementById("apply-coupon-btn")
    const couponMessage = document.getElementById("coupon-message")
    const paymentMethodsContainer = document.getElementById("payment-methods-container")
    const manualPixDisplay = document.getElementById("manual-pix-display")
    const manualPixKeyDisplay = document.getElementById("manual-pix-key-display")
    const checkoutSubtotal = document.getElementById("checkout-subtotal")
    const couponDiscountRow = document.getElementById("coupon-discount-row")
    const couponDiscountValue = document.getElementById("coupon-discount-value")
    const deliveryFeeRow = document.getElementById("delivery-fee-row")
    const checkoutDeliveryFee = document.getElementById("checkout-delivery-fee")
    const checkoutTotal = document.getElementById("checkout-total")
  
    // Estado do checkout (Fase 6)
    let selectedDeliveryFee = 0
    let appliedCoupon = null
    let availableDeliveryFees = []
  
    const messageToast = document.getElementById("message-toast")
    const messageText = document.getElementById("message-text")
  
    // --- Funções Principais ---
  
    async function loadStoreMenu() {
      try {
        const response = await fetch(`/api/store/${storeSlug}/menu`)
  
        if (!response.ok) {
          if (response.status === 404) {
            showError("Loja não encontrada")
          } else {
            showError("Erro ao carregar cardápio")
          }
          return
        }
  
        const data = await response.json()
  
        if (!data || !data.store || !data.menu) {
          throw new Error("Resposta inválida do servidor")
        }
  
        storeData = data.store
        menuData = data.menu || {}
        const categoriesData = Array.isArray(data.categories) ? data.categories : [] // Lista de categorias dinâmicas (Fase 5)
  
        // Atualiza o título
        document.title = `${storeData.name} - Cardápio`
        storeName.textContent = storeData.name
  
        // Atualiza o logo da loja (Fase 5)
        const storeLogo = document.getElementById("store-logo")
        if (storeLogo && storeData.logo_url) {
          storeLogo.innerHTML = `<img src="${storeData.logo_url}" alt="${storeData.name}" class="w-full h-full object-cover">`
        }
  
        // Renderiza informações da loja (descrição, tempo, horário - Fase 5)
        renderStoreInfo(storeData)
  
        // Renderiza o menu com categorias dinâmicas (Fase 5)
        try {
          renderMenu(categoriesData)
        } catch (error) {
          console.error("Erro ao renderizar menu:", error)
          showError("Erro ao carregar cardápio")
          return
        }
  
        // Banner de loja fechada e bloqueios
        const storeClosedBanner = document.getElementById("store-closed-banner")
        if (storeClosedBanner) {
          if (storeData.is_open === false) {
            storeClosedBanner.classList.remove("hidden")
            if (checkoutBtn) checkoutBtn.disabled = true
          } else {
            storeClosedBanner.classList.add("hidden")
            if (checkoutBtn) checkoutBtn.disabled = false
          }
        }

        // Oculta loading e mostra conteúdo
        loading.classList.add("hidden")
        menuContent.classList.remove("hidden")
  
        // Carrega avaliações
        loadEvaluations()
  
        // Atualiza opções de pagamento se MP estiver habilitado
        updatePaymentOptions()
      } catch (error) {
        console.error("Erro ao carregar menu:", error)
        showError("Erro ao carregar cardápio. Tente novamente.")
      }
    }
  
    function updatePaymentOptions() {
      const paymentMethodsContainer = document.querySelector('#checkout-form [name="payment_method"]').closest(".mb-4")
      if (!paymentMethodsContainer) return
  
      const paymentOptions = paymentMethodsContainer.querySelector(".space-y-2")
      if (!paymentOptions) return
  
      // Verifica se já existe a opção de pagamento online
      const existingOnlinePayment = paymentOptions.querySelector('input[value="Pagar Online (Pix/Cartão)"]')
  
      // Temporariamente desativado: ocultar pagamento online sempre
      if (existingOnlinePayment) {
        // Remove opção se MP não estiver habilitado
        existingOnlinePayment.closest("label").remove()
      }
    }
  
    async function loadEvaluations() {
      try {
        const response = await fetch(`/api/store/${storeSlug}/evaluations`)
  
        if (!response.ok) {
          // Se não houver avaliações, não mostra erro, apenas não exibe a seção
          return
        }
  
        const data = await response.json()
  
        const evaluationsSection = document.getElementById("evaluations-section")
        const averageRating = document.getElementById("average-rating")
        const totalEvaluations = document.getElementById("total-evaluations")
        const evaluationsList = document.getElementById("evaluations-list")
        const evaluationsEmpty = document.getElementById("evaluations-empty")
  
        if (data.total_evaluations === 0) {
          evaluationsSection.classList.remove("hidden")
          evaluationsEmpty.classList.remove("hidden")
          evaluationsList.classList.add("hidden")
          return
        }
  
        // Atualiza média e total
        averageRating.textContent = data.average_rating.toFixed(1)
        totalEvaluations.textContent = `(${data.total_evaluations} avaliação${data.total_evaluations > 1 ? "ões" : ""})`
  
        // Renderiza avaliações (máximo 5)
        evaluationsList.innerHTML = ""
        const evaluationsToShow = data.evaluations.slice(0, 5)
  
        evaluationsToShow.forEach((evalObj) => {
          // Renomeado 'eval' para 'evalObj' para evitar conflito com palavra reservada
          const evalCard = document.createElement("div")
          evalCard.className = "border-b border-gray-200 pb-4"
  
          // Renderiza estrelas
          let starsHtml = ""
          for (let i = 1; i <= 5; i++) {
            if (i <= evalObj.rating) {
              starsHtml +=
                '<svg class="w-4 h-4 text-yellow-400" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" /></svg>'
            } else {
              starsHtml +=
                '<svg class="w-4 h-4 text-gray-300" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" /></svg>'
            }
          }
  
          evalCard.innerHTML = `
                      <div class="flex items-start gap-3">
                          <div class="flex-1">
                              <div class="flex items-center gap-2 mb-1">
                                  <span class="font-medium text-gray-900">${evalObj.customer_name || "Cliente"}</span>
                                  ${starsHtml}
                                  <span class="text-sm text-gray-500">${evalObj.created_at}</span>
                              </div>
                              ${evalObj.comment ? `<p class="text-gray-700 mt-2">${evalObj.comment}</p>` : ""}
                              ${evalObj.reply ? `<div class="mt-3 p-3 bg-gray-50 rounded-lg border"><p class=\"text-sm font-semibold text-gray-700\">Resposta do lojista</p><p class=\"text-sm text-gray-600\">${evalObj.reply}</p></div>` : ""}
                          </div>
                      </div>
                  `
  
          evaluationsList.appendChild(evalCard)
        })
  
        evaluationsSection.classList.remove("hidden")
        evaluationsEmpty.classList.add("hidden")
        evaluationsList.classList.remove("hidden")
      } catch (error) {
        console.error("Erro ao carregar avaliações:", error)
        // Não mostra erro, apenas não exibe a seção
      }
    }
  
    // Renderizar Informações da Loja (Fase 5)
    function renderStoreInfo(storeData) {
      const storeInfoSection = document.getElementById("store-info-section")
      if (!storeInfoSection) return
  
      const descriptionContainer = document.getElementById("store-description-container")
      const descriptionEl = document.getElementById("store-description")
      const deliveryTimeContainer = document.getElementById("store-delivery-time-container")
      const deliveryTimeEl = document.getElementById("store-delivery-time")
      const openingHoursContainer = document.getElementById("store-opening-hours-container")
      const openingHoursEl = document.getElementById("store-opening-hours")
  
      let hasInfo = false
  
      // Descrição da loja
      if (storeData.description && descriptionEl && descriptionContainer) {
        descriptionEl.textContent = storeData.description
        descriptionContainer.classList.remove("hidden")
        hasInfo = true
      }
  
      // Tempo médio de entrega
      if (storeData.avg_delivery_time && deliveryTimeEl && deliveryTimeContainer) {
        deliveryTimeEl.textContent = `Entrega: ${storeData.avg_delivery_time}`
        deliveryTimeContainer.classList.remove("hidden")
        hasInfo = true
      }
  
      // Taxa de entrega (Fase 6)
      if (storeData.min_fee !== null && storeData.max_fee !== null) {
        const feeText =
          storeData.min_fee === storeData.max_fee
            ? `Taxa de Entrega: R$ ${storeData.min_fee.toFixed(2).replace(".", ",")}`
            : `Taxa de Entrega: R$ ${storeData.min_fee.toFixed(2).replace(".", ",")} - R$ ${storeData.max_fee.toFixed(2).replace(".", ",")}`
        deliveryTimeEl.textContent = `${deliveryTimeEl.textContent} | ${feeText}`
        hasInfo = true
      }
  
      // Horário de funcionamento
      if (storeData.opening_hours && openingHoursEl && openingHoursContainer) {
        openingHoursEl.textContent = storeData.opening_hours
        openingHoursContainer.classList.remove("hidden")
        hasInfo = true
      }
  
      // Carrega taxas de entrega e métodos de pagamento
      loadDeliveryFeesForCheckout()
      updatePaymentMethods()
  
      // Mostra a seção apenas se houver pelo menos uma informação
      if (hasInfo) {
        storeInfoSection.classList.remove("hidden")
      } else {
        storeInfoSection.classList.add("hidden")
      }
    }
  
    function renderMenu(categoriesData = null) {
      menuContent.innerHTML = ""

      const defaultMap = {
        burgers: { name: "Hambúrgueres", icon: "🍔" },
        extras: { name: "Acompanhamentos", icon: "🍟" },
        drinks: { name: "Bebidas", icon: "🥤" },
      }

      let categories = []
      if (Array.isArray(categoriesData) && categoriesData.length > 0) {
        categories = categoriesData
      } else {
        const keys = Object.keys(menuData || {})
        if (keys.length > 0) {
          categories = keys.map((k) => ({
            key: k,
            name: (defaultMap[k] && defaultMap[k].name) || k,
            icon: (defaultMap[k] && defaultMap[k].icon) || "📦",
          }))
        } else {
          categories = [
            { key: "burgers", name: "Hambúrgueres", icon: "🍔" },
            { key: "extras", name: "Acompanhamentos", icon: "🍟" },
            { key: "drinks", name: "Bebidas", icon: "🥤" },
          ]
        }
      }

      if (!Array.isArray(categories) || categories.length === 0) {
        return
      }

      categories.forEach((category) => {
        const items = menuData[category.key] || []
        if (items.length === 0) return
  
        const categorySection = document.createElement("div")
        categorySection.className = "mb-8"
  
        categorySection.innerHTML = `
                  <h2 class="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-2">
                      <span>${category.icon}</span>
                      <span>${category.name}</span>
                  </h2>
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                      ${items
                        .map(
                          (item) => `
                          <div class="product-card bg-white rounded-xl shadow-md overflow-hidden cursor-pointer hover:shadow-xl transition-shadow" data-product-id="${item.id}">
                              <div class="aspect-video bg-gray-200 flex items-center justify-center overflow-hidden">
                                  ${
                                    item.image_url
                                      ? `<img src="${item.image_url}" alt="${item.name}" class="w-full h-full object-cover">`
                                      : `<div class="text-6xl text-gray-400">🍽️</div>`
                                  }
                                  ${!item.available ? '<div class="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center"><span class="bg-red-600 text-white px-3 py-1 rounded-full text-sm font-bold">Indisponível</span></div>' : ""}
                              </div>
                              <div class="p-4">
                                  <h3 class="font-bold text-lg text-gray-900 mb-2">${item.name}</h3>
                                  ${item.description ? `<p class="text-sm text-gray-600 mb-3 line-clamp-2">${item.description}</p>` : ""}
                                  <div class="flex items-center justify-between">
                                      ${item.promo_percent && item.promo_percent > 0
                                        ? `<div class="flex items-center gap-2">
                                             <span class="text-sm line-through text-gray-400">R$ ${item.price.toFixed(2).replace(".", ",")}</span>
                                             <span class="text-xl font-bold text-red-600">R$ ${(applyPromo(item.price, item.promo_percent)).toFixed(2).replace(".", ",")}</span>
                                           </div>`
                                        : `<span class="text-xl font-bold text-red-600">R$ ${item.price.toFixed(2).replace(".", ",")}</span>`}
                                  </div>
                              </div>
                          </div>
                      `,
                        )
                        .join("")}
                  </div>
              `
  
        menuContent.appendChild(categorySection)
  
        // Adiciona eventos de clique nos produtos
        categorySection.querySelectorAll(".product-card").forEach((card) => {
          if (items.find((item) => item.id === Number.parseInt(card.dataset.productId))?.available) {
            card.addEventListener("click", () => {
              const product = items.find((item) => item.id === Number.parseInt(card.dataset.productId))
              openProductModal(product)
            })
          }
        })
      })
    }
  
    function applyPromo(price, percent) {
      if (!percent || percent <= 0) return price
      return price * (1 - percent / 100)
    }

    function openProductModal(product) {
      currentProduct = product
      modalProductName.textContent = product.name
      modalProductDescription.textContent = product.description || "Sem descrição"
      if (product.promo_percent && product.promo_percent > 0) {
        const discounted = applyPromo(product.price, product.promo_percent)
        modalProductPrice.innerHTML = `<span class="text-sm line-through text-gray-400 mr-2">R$ ${product.price.toFixed(2).replace(".", ",")}</span><span class="text-red-600 font-bold">R$ ${discounted.toFixed(2).replace(".", ",")}</span>`
      } else {
        modalProductPrice.textContent = `R$ ${product.price.toFixed(2).replace(".", ",")}`
      }
      productObservations.value = ""
      productQuantity.value = 1
      productModal.classList.remove("hidden")
    }
  
    function closeProductModal() {
      productModal.classList.add("hidden")
      currentProduct = null
    }
  
    function addToCart() {
      if (!currentProduct) return
      if (storeData && storeData.is_open === false) {
        showMessage("Loja fechada no momento. Pedidos indisponíveis.", "error")
        return
      }
  
      const quantity = Number.parseInt(productQuantity.value) || 1
      const observations = productObservations.value.trim()
  
      cart.push({
        product: currentProduct,
        quantity: quantity,
        observations: observations,
        price: applyPromo(currentProduct.price, currentProduct.promo_percent || 0),
      })
  
      updateCartUI()
      closeProductModal()
      showMessage("Produto adicionado ao carrinho!", "success")
    }
  
    function removeFromCart(index) {
      cart.splice(index, 1)
      updateCartUI()
    }
  
    function updateCartQuantity(index, newQuantity) {
      if (newQuantity <= 0) {
        removeFromCart(index)
        return
      }
      cart[index].quantity = newQuantity
      updateCartUI()
    }
  
    function updateCartUI() {
      // Atualiza contador
      const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0)
      if (totalItems > 0) {
        cartCount.textContent = totalItems
        cartCount.classList.remove("hidden")
      } else {
        cartCount.classList.add("hidden")
      }
  
      // Atualiza lista de itens
      if (cart.length === 0) {
        cartItems.innerHTML = '<p class="text-center text-gray-500 py-8">Carrinho vazio</p>'
        cartTotal.textContent = "R$ 0,00"
        return
      }
  
      cartItems.innerHTML = cart
        .map((item, index) => {
          const subtotal = item.price * item.quantity
          return `
                  <div class="bg-white rounded-lg p-4 mb-3 border border-gray-200">
                      <div class="flex justify-between items-start mb-2">
                          <div class="flex-1">
                              <h4 class="font-semibold text-gray-900">${item.product.name}</h4>
                              <p class="text-sm text-gray-600">R$ ${item.price.toFixed(2).replace(".", ",")} cada</p>
                              ${item.observations ? `<p class="text-xs text-gray-500 mt-1">Obs: ${item.observations}</p>` : ""}
                          </div>
                          <button class="text-red-500 hover:text-red-700" data-remove-index="${index}">
                              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                          </button>
                      </div>
                      <div class="flex items-center gap-2">
                          <button class="bg-gray-200 text-gray-700 w-8 h-8 rounded font-bold" data-decrease-index="${index}">-</button>
                          <span class="w-8 text-center">${item.quantity}</span>
                          <button class="bg-gray-200 text-gray-700 w-8 h-8 rounded font-bold" data-increase-index="${index}">+</button>
                          <span class="ml-auto font-bold text-red-600">R$ ${subtotal.toFixed(2).replace(".", ",")}</span>
                      </div>
                  </div>
              `
        })
        .join("")
  
      // Adiciona eventos
      cartItems.querySelectorAll("[data-remove-index]").forEach((btn) => {
        btn.addEventListener("click", () => {
          removeFromCart(Number.parseInt(btn.dataset.removeIndex))
        })
      })
  
      cartItems.querySelectorAll("[data-increase-index]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const index = Number.parseInt(btn.dataset.increaseIndex)
          updateCartQuantity(index, cart[index].quantity + 1)
        })
      })
  
      cartItems.querySelectorAll("[data-decrease-index]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const index = Number.parseInt(btn.dataset.decreaseIndex)
          updateCartQuantity(index, cart[index].quantity - 1)
        })
      })
  
      // Atualiza total
      const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
      cartTotal.textContent = `R$ ${total.toFixed(2).replace(".", ",")}`
    }
  
    async function submitOrder() {
      if (cart.length === 0) {
        showMessage("Adicione itens ao carrinho primeiro", "error")
        return
      }
  
      const formData = new FormData(checkoutForm)
      const deliveryTypeValue = formData.get("delivery_type")
      const paymentMethod = formData.get("payment_method")
  
      console.log("[v0] Starting order submission")
      console.log("[v0] Delivery type:", deliveryTypeValue)
      console.log("[v0] Payment method:", paymentMethod)
  
      // Validação manual dos campos obrigatórios
      const name = formData.get("name")
      const whatsapp = formData.get("whatsapp")
  
      if (!name || !name.trim()) {
        showMessage("Por favor, preencha seu nome completo", "error")
        return
      }
  
      if (!whatsapp || !whatsapp.trim()) {
        showMessage("Por favor, preencha seu WhatsApp", "error")
        return
      }
  
      if (!paymentMethod) {
        showMessage("Por favor, selecione uma forma de pagamento", "error")
        return
      }
  
      // Validação de endereço apenas se for entrega
      if (deliveryTypeValue === "delivery") {
        const address = formData.get("address")
        const neighborhood = checkoutNeighborhood ? checkoutNeighborhood.value : formData.get("neighborhood")
  
        if (!address || !address.trim()) {
          showMessage("Por favor, preencha o endereço completo", "error")
          return
        }
  
        // Valida bairro apenas se o campo não estiver disabled
        if (checkoutNeighborhood && !checkoutNeighborhood.disabled) {
          if (!neighborhood || !neighborhood.trim()) {
            showMessage("Por favor, selecione o bairro", "error")
            return
          }
        }
      }
  
      // Calcula valores
      const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
      let discount = 0
      if (appliedCoupon) {
        if (appliedCoupon.type === "percent") {
          discount = subtotal * (appliedCoupon.value / 100)
        } else {
          discount = appliedCoupon.value
        }
      }
  
      let deliveryFee = 0
      if (deliveryTypeValue === "delivery") {
        deliveryFee = selectedDeliveryFee
      }
  
      const total = subtotal - discount + deliveryFee
  
      const orderData = {
        customer_info: {
          name: formData.get("name").trim(),
          whatsapp: formData.get("whatsapp").trim(),
        },
        payment_info: {
          method: paymentMethod,
          needs_change: formData.get("needs_change") === "sim",
          change_for: formData.get("change_for") ? Number.parseFloat(formData.get("change_for")) : null,
        },
        items: cart.map((item) => ({
          id: item.product.id,
          quantity: item.quantity,
          observations: item.observations || "",
        })),
        delivery_type: deliveryTypeValue,
        delivery_fee: deliveryFee,
        coupon_code: appliedCoupon ? appliedCoupon.code : null,
      }
  
      if (deliveryTypeValue === "delivery") {
        orderData.customer_info.address = formData.get("address").trim()
        orderData.customer_info.neighborhood = checkoutNeighborhood
          ? checkoutNeighborhood.value.trim()
          : formData.get("neighborhood").trim()
        orderData.customer_info.city = checkoutCity ? checkoutCity.value.trim() : null
      }
  
      console.log("[v0] Order data prepared:", JSON.stringify(orderData, null, 2))
  
      // Se for pagamento online (PIX Online), usa endpoint diferente
      const endpoint =
        paymentMethod === "PIX (Online)" ? `/api/store/${storeSlug}/create-payment` : `/api/store/${storeSlug}/order`
  
      console.log("[v0] Using endpoint:", endpoint)
  
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(orderData),
        })
  
        console.log("[v0] Response status:", response.status)
  
        const data = await response.json()
        console.log("[v0] Response data:", data)
  
        if (!response.ok) {
          if (response.status === 403) {
            showMessage(data.error || "Loja fechada no momento.", "error")
          } else {
            showMessage(data.error || "Erro ao processar pedido", "error")
          }
          return
        }
  
        // Se for pagamento online, mostra modal de pagamento
        if (paymentMethod === "PIX (Online)" && data.pix) {
          showPaymentModal(data)
        } else {
          // Sucesso para pagamento na entrega!
          showMessage("Pedido realizado com sucesso! Aguarde o contato do restaurante.", "success")
          cart = []
          selectedDeliveryFee = 0
          appliedCoupon = null
          updateCartUI()
          checkoutModal.classList.add("hidden")
          cartSidebar.classList.add("hidden")
          checkoutForm.reset()
          if (checkoutCity) checkoutCity.value = ""
          if (checkoutNeighborhood) {
            checkoutNeighborhood.innerHTML = '<option value="">Selecione o bairro</option>'
            checkoutNeighborhood.disabled = true
          }
          deliveryFeeDisplay.classList.add("hidden")
          couponMessage.classList.add("hidden")
          manualPixDisplay.classList.add("hidden")
        }
      } catch (error) {
        console.error("[v0] Error submitting order:", error)
        showMessage("Erro ao processar pedido. Tente novamente.", "error")
      }
    }
  
    function showError(message) {
      errorText.textContent = message
      errorMessage.classList.remove("hidden")
      loading.classList.add("hidden")
    }
  
    function showMessage(message, type = "success") {
      messageText.textContent = message
      messageToast.className = `fixed top-4 left-1/2 transform -translate-x-1/2 z-50 px-6 py-3 rounded-lg shadow-lg text-white font-medium`
      messageToast.classList.add(type === "success" ? "bg-green-500" : "bg-red-500")
      messageToast.classList.remove("hidden")
  
      setTimeout(() => {
        messageToast.classList.add("hidden")
      }, 4000)
    }
  
    // --- Event Listeners ---
  
    // Modal de produto
    closeModal.addEventListener("click", closeProductModal)
    productModal.addEventListener("click", (e) => {
      if (e.target === productModal) closeProductModal()
    })
  
    increaseQty.addEventListener("click", () => {
      productQuantity.value = Number.parseInt(productQuantity.value) + 1
    })
  
    decreaseQty.addEventListener("click", () => {
      const current = Number.parseInt(productQuantity.value) || 1
      if (current > 1) {
        productQuantity.value = current - 1
      }
    })
  
    addToCartBtn.addEventListener("click", addToCart)
  
    // Carrinho
    cartButton.addEventListener("click", () => {
      cartSidebar.classList.remove("hidden")
    })
  
    closeCart.addEventListener("click", () => {
      cartSidebar.classList.add("hidden")
    })
  
    cartSidebar.addEventListener("click", (e) => {
      if (e.target === cartSidebar) {
        cartSidebar.classList.add("hidden")
      }
    })
  
    checkoutBtn.addEventListener("click", () => {
      if (storeData && storeData.is_open === false) {
        showMessage("Loja fechada no momento. Pedidos indisponíveis.", "error")
        return
      }
      if (cart.length === 0) {
        showMessage("Adicione itens ao carrinho primeiro", "error")
        return
      }
      cartSidebar.classList.add("hidden")
      checkoutModal.classList.remove("hidden")
    })
  
    // Checkout
    closeCheckout.addEventListener("click", () => {
      checkoutModal.classList.add("hidden")
    })
  
    checkoutModal.addEventListener("click", (e) => {
      if (e.target === checkoutModal) {
        checkoutModal.classList.add("hidden")
      }
    })
  
    deliveryType.addEventListener("change", (e) => {
      const addressInput = document.getElementById("checkout-address")
      const citySelect = document.getElementById("checkout-city")
      const neighborhoodSelect = document.getElementById("checkout-neighborhood")
  
      if (e.target.value === "delivery") {
        addressFields.classList.remove("hidden")
        // Marca campos como required apenas se não estiverem disabled
        if (addressInput) addressInput.required = true
        if (citySelect) citySelect.required = true
        if (neighborhoodSelect && !neighborhoodSelect.disabled) {
          neighborhoodSelect.required = true
        }
      } else {
        addressFields.classList.add("hidden")
        // Remove required quando tipo é pickup
        if (addressInput) addressInput.required = false
        if (citySelect) citySelect.required = false
        if (neighborhoodSelect) {
          neighborhoodSelect.required = false
        }
      }
      updateCheckoutTotal()
    })
  
    checkoutForm.querySelectorAll('input[name="payment_method"]').forEach((radio) => {
      radio.addEventListener("change", (e) => {
        if (e.target.value === "Dinheiro") {
          changeSection.classList.remove("hidden")
        } else {
          changeSection.classList.add("hidden")
        }
      })
    })
  
    checkoutForm.querySelectorAll('input[name="needs_change"]').forEach((radio) => {
      radio.addEventListener("change", (e) => {
        if (e.target.value === "sim") {
          changeForInput.classList.remove("hidden")
          changeForInput.required = true
        } else {
          changeForInput.classList.add("hidden")
          changeForInput.required = false
        }
      })
    })
  
    checkoutForm.addEventListener("submit", (e) => {
      e.preventDefault()
      submitOrder()
    })
  
    // --- FUNÇÕES DO CHECKOUT (Fase 6) ---
  
    // Carregar Taxas de Entrega para o Checkout
    async function loadDeliveryFeesForCheckout() {
      try {
        const response = await fetch(`/api/store/${storeSlug}/delivery-fees`)
        if (response.ok) {
          availableDeliveryFees = await response.json()

          // Popula cidades disponíveis
          populateCities()

          // Quando cidade for selecionada, popula bairros
          if (checkoutCity) {
            checkoutCity.addEventListener("change", () => {
              populateNeighborhoods()
            })
          }
        }
      } catch (error) {
        console.error("Erro ao carregar taxas de entrega:", error)
      }
    }

    // Popular dropdown de cidades
    function populateCities() {
      if (!checkoutCity) return
      const uniqueCities = Array.from(new Set(availableDeliveryFees.map((f) => f.city)))
      checkoutCity.innerHTML = '<option value="">Selecione a cidade</option>'
      uniqueCities.forEach((city) => {
        const option = document.createElement("option")
        option.value = city
        option.textContent = city
        checkoutCity.appendChild(option)
      })
      // Limpa bairros até escolher cidade
      if (checkoutNeighborhood) {
        checkoutNeighborhood.innerHTML = '<option value="">Selecione o bairro</option>'
        checkoutNeighborhood.disabled = true
        checkoutNeighborhood.required = false
      }
    }

    // Popular dropdown de bairros
    function populateNeighborhoods() {
      if (!checkoutNeighborhood || !checkoutCity) return

      const selectedCity = checkoutCity.value
      const cityFees = availableDeliveryFees.filter((fee) => fee.city === selectedCity)
  
      checkoutNeighborhood.innerHTML = '<option value="">Selecione o bairro</option>'
  
      if (cityFees.length > 0) {
        checkoutNeighborhood.disabled = false
        // Se o tipo de entrega for delivery, marca como required
        if (deliveryType && deliveryType.value === "delivery") {
          checkoutNeighborhood.required = true
        }
        cityFees.forEach((fee) => {
          const option = document.createElement("option")
          option.value = fee.neighborhood
          option.textContent = fee.neighborhood
          option.dataset.fee = fee.fee
          checkoutNeighborhood.appendChild(option)
        })
      } else {
        checkoutNeighborhood.disabled = true
        // Remove required quando está disabled
        checkoutNeighborhood.required = false
      }
    }
  
    // Atualizar Métodos de Pagamento
    function updatePaymentMethods() {
      if (!paymentMethodsContainer) return
  
      paymentMethodsContainer.innerHTML = ""
  
      if (storeData && storeData.mp_enabled && storeData.mp_ready) {
        const pixOnlineLabel = document.createElement("label")
        pixOnlineLabel.className = "payment-method-option"
        pixOnlineLabel.innerHTML = `
                  <input type="radio" name="payment_method" value="PIX (Online)" required>
                  <span>PIX (Online)</span>
              `
        paymentMethodsContainer.appendChild(pixOnlineLabel)
      }
  
      // PIX Manual
      const pixManualLabel = document.createElement("label")
      pixManualLabel.className = "payment-method-option"
      pixManualLabel.innerHTML = `
              <input type="radio" name="payment_method" value="PIX (Chave Manual)" required>
              <span>PIX (Chave Manual)</span>
          `
      paymentMethodsContainer.appendChild(pixManualLabel)
  
      // Cartão Maquininha
      const cardMachineLabel = document.createElement("label")
      cardMachineLabel.className = "payment-method-option"
      cardMachineLabel.innerHTML = `
              <input type="radio" name="payment_method" value="Cartão (Maquininha na entrega)" required>
              <span>Cartão (Maquininha na entrega)</span>
          `
      paymentMethodsContainer.appendChild(cardMachineLabel)
  
      // Dinheiro
      const moneyLabel = document.createElement("label")
      moneyLabel.className = "payment-method-option"
      moneyLabel.innerHTML = `
              <input type="radio" name="payment_method" value="Dinheiro" required>
              <span>Dinheiro</span>
          `
      paymentMethodsContainer.appendChild(moneyLabel)
  
      // Event listeners para métodos de pagamento com feedback visual
      paymentMethodsContainer.querySelectorAll('input[name="payment_method"]').forEach((radio) => {
        radio.addEventListener("change", (e) => {
          const method = e.target.value
  
          // Remove selected class from all labels
          paymentMethodsContainer.querySelectorAll("label").forEach((label) => {
            label.classList.remove("payment-method-selected")
          })
  
          // Add selected class to current label
          e.target.closest("label").classList.add("payment-method-selected")
  
          // Mostra/oculta seção de troco
          if (method === "Dinheiro") {
            changeSection.classList.remove("hidden")
          } else {
            changeSection.classList.add("hidden")
          }
  
          // Mostra/oculta chave PIX manual (Fase 6)
          if (method === "PIX (Chave Manual)" && storeData.manual_pix_key) {
            manualPixDisplay.classList.remove("hidden")
            manualPixKeyDisplay.textContent = storeData.manual_pix_key
            const manualPixKeyCopyInput = document.getElementById("manual-pix-key-copy")
            if (manualPixKeyCopyInput) manualPixKeyCopyInput.value = storeData.manual_pix_key
          } else {
            manualPixDisplay.classList.add("hidden")
          }
        })
      })
    }
  
    // Event listener para seleção de bairro
    if (checkoutNeighborhood) {
      checkoutNeighborhood.addEventListener("change", (e) => {
        const selectedOption = e.target.options[e.target.selectedIndex]
        if (selectedOption && selectedOption.dataset.fee) {
          selectedDeliveryFee = Number.parseFloat(selectedOption.dataset.fee)
          deliveryFeeValue.textContent = `R$ ${selectedDeliveryFee.toFixed(2).replace(".", ",")}`
          deliveryFeeDisplay.classList.remove("hidden")
          updateCheckoutTotal()
        } else {
          selectedDeliveryFee = 0
          deliveryFeeDisplay.classList.add("hidden")
          updateCheckoutTotal()
        }
        // Atualiza required baseado no tipo de entrega
        if (deliveryType && deliveryType.value === "delivery" && !checkoutNeighborhood.disabled) {
          checkoutNeighborhood.required = true
        } else {
          checkoutNeighborhood.required = false
        }
      })
    }
  
    // Aplicar Cupom
    if (applyCouponBtn) {
      applyCouponBtn.addEventListener("click", async () => {
        const code = couponCodeInput.value.trim().toUpperCase()
  
        if (!code) {
          couponMessage.textContent = "Digite um código de cupom."
          couponMessage.className = "text-sm mt-1 text-red-600"
          couponMessage.classList.remove("hidden")
          return
        }
  
        try {
          const response = await fetch(`/api/store/${storeSlug}/validate-coupon?code=${encodeURIComponent(code)}`)
  
          if (!response.ok) {
            const data = await response.json()
            throw new Error(data.error || "Cupom inválido")
          }
  
          const couponData = await response.json()
          appliedCoupon = {
            code: code,
            type: couponData.type,
            value: couponData.value,
          }
  
          couponMessage.textContent = "Cupom aplicado com sucesso!"
          couponMessage.className = "text-sm mt-1 text-green-600"
          couponMessage.classList.remove("hidden")
  
          updateCheckoutTotal()
        } catch (error) {
          appliedCoupon = null
          couponMessage.textContent = error.message || "Cupom inválido"
          couponMessage.className = "text-sm mt-1 text-red-600"
          couponMessage.classList.remove("hidden")
          updateCheckoutTotal()
        }
      })
    }
  
    // Atualizar Total do Checkout
    function updateCheckoutTotal() {
      if (!checkoutSubtotal || !checkoutTotal) return
  
      // Calcula subtotal
      const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
      checkoutSubtotal.textContent = `R$ ${subtotal.toFixed(2).replace(".", ",")}`
  
      // Calcula desconto do cupom
      let discount = 0
      if (appliedCoupon) {
        if (appliedCoupon.type === "percent") {
          discount = subtotal * (appliedCoupon.value / 100)
        } else {
          discount = appliedCoupon.value
        }
      }
  
      // Atualiza exibição do desconto
      if (discount > 0) {
        couponDiscountRow.classList.remove("hidden")
        couponDiscountValue.textContent = `- R$ ${discount.toFixed(2).replace(".", ",")}`
      } else {
        couponDiscountRow.classList.add("hidden")
      }
  
      // Calcula taxa de entrega (apenas se for entrega)
      let deliveryFee = 0
      if (deliveryType && deliveryType.value === "delivery") {
        deliveryFee = selectedDeliveryFee
      }
  
      // Atualiza exibição da taxa
      if (deliveryFee > 0) {
        deliveryFeeRow.classList.remove("hidden")
        checkoutDeliveryFee.textContent = `R$ ${deliveryFee.toFixed(2).replace(".", ",")}`
      } else {
        deliveryFeeRow.classList.add("hidden")
      }
  
      // Calcula total
      const total = subtotal - discount + deliveryFee
      checkoutTotal.textContent = `R$ ${total.toFixed(2).replace(".", ",")}`
    }
  
    // Atualiza total quando carrinho muda
    const originalUpdateCartUI = updateCartUI
    updateCartUI = () => {
      originalUpdateCartUI()
      if (checkoutModal && !checkoutModal.classList.contains("hidden")) {
        updateCheckoutTotal()
      }
    }
  
    // Atualiza total quando modal de checkout abre
    if (checkoutBtn) {
      checkoutBtn.addEventListener("click", () => {
        updateCheckoutTotal()
      })
    }
  
    // Atualiza total quando tipo de entrega muda
    if (deliveryType) {
      deliveryType.addEventListener("change", () => {
        updateCheckoutTotal()
      })
    }
  
    // --- FUNÇÕES DE PAGAMENTO PIX (FASE 4) ---
  
    const paymentModal = document.getElementById("payment-modal")
    const paymentOrderId = document.getElementById("payment-order-id")
    const paymentLoading = document.getElementById("payment-loading")
    const paymentContent = document.getElementById("payment-content")
    const qrCodeImage = document.getElementById("qr-code-image")
    const pixCopyPaste = document.getElementById("pix-copy-paste")
    const copyPixBtn = document.getElementById("copy-pix-btn")
    const paymentStatus = document.getElementById("payment-status")
    const paymentSuccess = document.getElementById("payment-success")
    const paymentError = document.getElementById("payment-error")
    const closePaymentSuccess = document.getElementById("close-payment-success")
    const closePaymentError = document.getElementById("close-payment-error")
  
    let paymentPollingInterval = null
    let currentOrderId = null
  
    function showPaymentModal(paymentData) {
      currentOrderId = paymentData.order_id
      paymentOrderId.textContent = paymentData.order_id
  
      // Fecha checkout modal
      checkoutModal.classList.add("hidden")
  
      // Mostra modal de pagamento
      paymentModal.classList.remove("hidden")
      paymentLoading.classList.remove("hidden")
      paymentContent.classList.add("hidden")
      paymentSuccess.classList.add("hidden")
      paymentError.classList.add("hidden")
  
      // Se já tem dados do Pix, mostra
      if (paymentData.pix && paymentData.pix.qr_code_base64) {
        displayPixData(paymentData.pix)
      } else {
        // Aguarda um pouco e tenta novamente (caso o QR Code ainda esteja sendo gerado)
        setTimeout(() => {
          if (paymentData.pix && paymentData.pix.qr_code_base64) {
            displayPixData(paymentData.pix)
          }
        }, 1000)
      }
  
      // Inicia polling
      startPaymentPolling(paymentData.order_id)
    }
  
    function displayPixData(pixData) {
      paymentLoading.classList.add("hidden")
      paymentContent.classList.remove("hidden")
  
      // Mostra QR Code
      if (pixData.qr_code_base64) {
        qrCodeImage.src = `data:image/png;base64,${pixData.qr_code_base64}`
      }
  
      // Mostra Copia e Cola
      if (pixData.qr_code) {
        pixCopyPaste.value = pixData.qr_code
      }
    }
  
    function startPaymentPolling(orderId) {
      // Limpa polling anterior se existir
      if (paymentPollingInterval) {
        clearInterval(paymentPollingInterval)
      }
  
      console.log(`[Pagamento] 🔄 Iniciando polling para pedido #${orderId}`)
  
      // Armazena o status anterior para detectar mudanças
      let lastStatus = null
      let pollCount = 0
  
      // Polling a cada 5 segundos para resposta mais rápida
      paymentPollingInterval = setInterval(async () => {
        pollCount++
        try {
          console.log(`[Pagamento] 🔍 Verificando status do pedido #${orderId} (tentativa ${pollCount})...`)
          const response = await fetch(`/api/store/${storeSlug}/order-status/${orderId}`)
          if (!response.ok) {
            console.warn(`[Pagamento] ⚠️ Erro ao verificar status do pedido #${orderId}:`, response.status)
            return
          }
  
          const data = await response.json()
          const currentStatus = data.status
  
          console.log(`[Pagamento] 📊 Status atual do pedido #${orderId}: '${currentStatus}'`)
  
          // Detecta mudança de status
          if (lastStatus !== null && lastStatus !== currentStatus) {
            console.log(
              `[Pagamento] 🔔 MUDANÇA DE STATUS DETECTADA! Pedido #${orderId}: '${lastStatus}' -> '${currentStatus}'`,
            )
          }
  
          lastStatus = currentStatus
  
          if (currentStatus === "Pagamento Realizado") {
            console.log(`[Pagamento] ✅✅✅ Pagamento aprovado para pedido #${orderId}! Atualizando modal...`)
            stopPaymentPolling()
            showPaymentSuccess()
          } else if (currentStatus === "Pagamento Cancelado") {
            console.log(`[Pagamento] ❌ Pagamento cancelado para pedido #${orderId}`)
            stopPaymentPolling()
            showPaymentError()
          } else {
            console.log(`[Pagamento] ⏳ Aguardando pagamento... (status: '${currentStatus}')`)
          }
        } catch (error) {
          console.error("[Pagamento] ❌ Erro ao verificar status do pagamento:", error)
        }
      }, 5000) // Intervalo de 5 segundos
    }
  
    function stopPaymentPolling() {
      if (paymentPollingInterval) {
        console.log("[Pagamento] Parando polling de pagamento")
        clearInterval(paymentPollingInterval)
        paymentPollingInterval = null
      }
    }
  
    function showPaymentSuccess() {
      console.log("[Pagamento] Mostrando mensagem de sucesso")
  
      // Atualiza visualmente o modal
      paymentContent.classList.add("hidden")
      paymentSuccess.classList.remove("hidden")
  
      // Limpa carrinho e fecha modais
      cart = []
      updateCartUI()
      checkoutForm.reset()
  
      // Força atualização visual (caso necessário)
      paymentModal.style.display = "flex"
    }
  
    function showPaymentError() {
      paymentContent.classList.add("hidden")
      paymentError.classList.remove("hidden")
    }

    // Utilitários para gerar payload EMV do PIX (sem campos opcionais)
    function tlv(id, value) {
      const len = String(value.length).padStart(2, "0")
      return id + len + value
    }
    function crc16(payload) {
      let crc = 0xffff
      for (let i = 0; i < payload.length; i++) {
        crc ^= payload.charCodeAt(i) << 8
        for (let j = 0; j < 8; j++) {
          if ((crc & 0x8000) !== 0) {
            crc = (crc << 1) ^ 0x1021
          } else {
            crc = crc << 1
          }
          crc &= 0xffff
        }
      }
      return crc.toString(16).toUpperCase().padStart(4, "0")
    }
    function generatePixPayload(key, amount, txid) {
      const fpi = tlv("00", "01")
      const pim = tlv("01", "11")
      const gui = tlv("00", "BR.GOV.BCB.PIX")
      const chave = tlv("01", key)
      const mai = tlv("26", gui + chave)
      const mcc = tlv("52", "0000")
      const moeda = tlv("53", "986")
      const valor = amount && amount > 0 ? tlv("54", amount.toFixed(2)) : ""
      const pais = tlv("58", "BR")
      const nomeEstabelecimento = (storeData && storeData.name ? String(storeData.name).slice(0, 25) : "LOJA")
      const cidadeEstabelecimento = (storeData && storeData.city ? String(storeData.city).slice(0, 15) : "BRASIL")
      const nome = tlv("59", nomeEstabelecimento)
      const cidade = tlv("60", cidadeEstabelecimento)
      const txidSafe = String(txid || "")
      const adicional = tlv("62", tlv("05", txidSafe))
      const semCrc = fpi + pim + mai + mcc + moeda + valor + pais + nome + cidade + adicional + "6304"
      const crc = crc16(semCrc)
      return semCrc + crc
    }
  
    // Botão copiar Pix
    if (copyPixBtn) {
      copyPixBtn.addEventListener("click", () => {
        pixCopyPaste.select()
        document.execCommand("copy")
        copyPixBtn.textContent = "Copiado!"
        setTimeout(() => {
          copyPixBtn.textContent = "Copiar"
        }, 2000)
      })
    }

    const copyManualPixBtn = document.getElementById("copy-manual-pix-btn")
    if (copyManualPixBtn) {
      copyManualPixBtn.addEventListener("click", () => {
        const input = document.getElementById("manual-pix-key-copy")
        if (input) {
          input.select()
          document.execCommand("copy")
          copyManualPixBtn.textContent = "Copiado!"
          setTimeout(() => {
            copyManualPixBtn.textContent = "Copiar"
          }, 2000)
        }
      })
    }
  
    // Fechar modais
    if (closePaymentSuccess) {
      closePaymentSuccess.addEventListener("click", () => {
        paymentModal.classList.add("hidden")
        cartSidebar.classList.add("hidden")
      })
    }
  
    if (closePaymentError) {
      closePaymentError.addEventListener("click", () => {
        paymentModal.classList.add("hidden")
      })
    }
  
    // Fecha modal ao clicar fora
    paymentModal.addEventListener("click", (e) => {
      if (e.target === paymentModal) {
        // Não fecha se estiver aguardando pagamento
        if (!paymentSuccess.classList.contains("hidden") || !paymentError.classList.contains("hidden")) {
          paymentModal.classList.add("hidden")
        }
      }
    })
  
    // Inicialização
    loadStoreMenu()
  })
  
