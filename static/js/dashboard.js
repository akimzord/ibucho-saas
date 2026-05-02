// No início do seu arquivo JavaScript
'use strict';

document.addEventListener("DOMContentLoaded", () => {
    // --- Variáveis de Estado ---
    let currentStoreData = null
    let currentMenuData = null
    let currentProfileData = null
    const FREE_PLAN_MAX_PRODUCTS = 10 // Limite do plano
  
    // --- Referências do DOM ---
    const dashboardContent = document.getElementById("dashboard-content")
    const logoutButton = document.getElementById("logout-button")
    const publicLink = document.getElementById("public-link")
    const saveMessage = document.getElementById("save-message")
    const limitMessage = document.getElementById("limit-message") // Mensagem de limite
    const planBadge = document.getElementById("plan-badge") // Badge do plano
  
    // Configs da Loja
    const settingsForm = document.getElementById("store-settings-form")
    const storeNameInput = document.getElementById("store-name")
    const storeSlugInput = document.getElementById("store-slug")
    const whatsappInput = document.getElementById("whatsapp-number")
    const whatsappMessage = document.getElementById("whatsapp-message")
    const saveSettingsBtn = document.getElementById("save-settings-btn")
  
    // Perfil do Lojista
    const ownerNameInput = document.getElementById("owner-name")
    const ownerCpfCnpjInput = document.getElementById("owner-cpf-cnpj")
    const ownerAddressInput = document.getElementById("owner-address")
    const ownerCityInput = document.getElementById("owner-city")
    const ownerStateInput = document.getElementById("owner-state")
    const ownerCepInput = document.getElementById("owner-cep")
  
    // Editor de Cardápio
    const menuEditorTabs = document.querySelectorAll("#panel-menu .tab-button")
    const menuPanelsContainer = document.getElementById("menu-panels")
    const itemTemplate = document.getElementById("menu-item-template")
    const categoryPanelTemplate = document.getElementById("category-panel-template")
    const productCountLabel = document.getElementById("product-count-label")
    const productLimitCta = document.querySelector('[data-plan-feature="free-items-lock"]')
  
    // Abas de Navegação Principal
    const mainNavTabs = document.querySelectorAll("main > .mb-8 .tab-button")
    const mainTabPanels = document.querySelectorAll(".tab-panel")
  
    // --- Referências de Estatísticas ---
    const statsFaturamentoDia = document.getElementById("stats-faturamento-dia")
    const statsPedidosDia = document.getElementById("stats-pedidos-dia")
    const statsCanceladosDia = document.getElementById("stats-cancelados-dia")
    const statsValorCanceladoDia = document.getElementById("stats-valor-cancelado-dia")
    // ... (outras referências de stats)
    const statsFaturamentoSemana = document.getElementById("stats-faturamento-semana")
    const statsPedidosSemana = document.getElementById("stats-pedidos-semana")
    const statsCanceladosSemana = document.getElementById("stats-cancelados-semana")
    const statsValorCanceladoSemana = document.getElementById("stats-valor-cancelado-semana")
    const statsFaturamentoMes = document.getElementById("stats-faturamento-mes")
    const statsPedidosMes = document.getElementById("stats-pedidos-mes")
    const statsCanceladosMes = document.getElementById("stats-cancelados-mes")
    const statsValorCanceladoMes = document.getElementById("stats-valor-cancelado-mes")
  
    // --- Referências de Pedidos ---
    // Lista Vertical (Fase 6)
    const ordersList = document.getElementById("orders-list")
    const ordersLoading = document.getElementById("orders-loading")
    const statusFilterBtns = document.querySelectorAll(".status-filter-btn")
    const orderRowTemplate = document.getElementById("order-row-template")
    const refreshOrdersBtn = document.getElementById("refresh-orders-btn")
    let currentStatusFilter = "all" // Filtro de status atual
    let allOrders = [] // Armazena todos os pedidos para filtragem
    let ordersPollingInterval = null // Polling para aba de Pedidos
  
    // --- NOVAS Referências do CRM ---
    const crmTableBody = document.getElementById("crm-table-body")
    const crmLoading = document.getElementById("crm-loading")
    const crmRowTemplate = document.getElementById("crm-row-template")
    let crmDataLoaded = false // Flag para carregar só uma vez
  
    // --- Lógica Principal ---

    function formatBRDateTime(value) {
      try {
        const date = typeof value === "string" || typeof value === "number" ? new Date(value) : value
        if (isNaN(date.getTime())) return String(value || "")
        return new Intl.DateTimeFormat("pt-BR", {
          timeZone: "America/Sao_Paulo",
          dateStyle: "short",
          timeStyle: "short",
        }).format(date)
      } catch (e) {
        return String(value || "")
      }
    }

    function ngrokHeaders() {
      try {
        return (location && location.hostname && location.hostname.includes('ngrok-free.dev'))
          ? { 'ngrok-skip-browser-warning': 'true' }
          : {}
      } catch (e) {
        return {}
      }
    }
  
    // 1. Carregar Dados do Dashboard
    async function loadDashboardData() {
      try {
        const response = await fetch("/api/dashboard/data")
  
        if (!response.ok) {
          if (response.status === 401) {
            // Não autorizado
            window.location.href = "/auth"
            return
          }
          throw new Error("Falha ao carregar dados.")
        }
  
        const data = await response.json()
        currentStoreData = data.store
        currentMenuData = data.menu
        currentProfileData = data.profile
  
        // --- Preenche dados e ATUALIZA UI BASEADO NO PLANO ---
        storeNameInput.value = currentStoreData.name || ""
        storeSlugInput.value = currentStoreData.slug || ""
        whatsappInput.value = currentStoreData.whatsappNumber || ""
        publicLink.href = `/${currentStoreData.slug}`
        checkWhatsAppDelay()
  
        ownerNameInput.value = currentProfileData.name || ""
        ownerCpfCnpjInput.value = currentProfileData.cpfCnpj || ""
        ownerAddressInput.value = currentProfileData.address || ""
        ownerCityInput.value = currentProfileData.city || ""
        ownerStateInput.value = currentProfileData.state || ""
        ownerCepInput.value = currentProfileData.cep || ""
  
        buildMenuEditor()
        updateUIAccordingToPlan() // Aplica as restrições/liberações do plano
  
        loadStoreSettings() // Carrega configurações da loja (logo, etc. - Fase 5)
        loadStats() // Carrega estatísticas (agora depende do plano)
        loadOrders()
  
        // Não carrega CRM no load inicial, espera o clique na aba (item 9)
  
        dashboardContent.style.display = "block"
      } catch (error) {
        console.error("Erro ao carregar dados do dashboard:", error)
        alert("Erro ao carregar seus dados. Redirecionando para o login.")
        window.location.href = "/auth"
      }
    }
  
    // 2. Upload de Logo da Loja (Fase 5)
    const logoUploadBtn = document.getElementById("logo-upload-btn")
    const logoUploadInput = document.getElementById("logo-upload")
    const logoPreview = document.getElementById("logo-preview")
    const logoPlaceholder = document.getElementById("logo-placeholder")
    const logoUrlInput = document.getElementById("logo-url")
  
    if (logoUploadBtn && logoUploadInput) {
      logoUploadBtn.addEventListener("click", () => {
        logoUploadInput.click()
      })
  
      logoUploadInput.addEventListener("change", async (e) => {
        const file = e.target.files[0]
        if (!file) return
  
        // Validação de tipo
        const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"]
        if (!allowedTypes.includes(file.type)) {
          alert("Tipo de arquivo inválido. Use JPG, PNG, GIF ou WEBP.")
          return
        }
  
        // Validação de tamanho (5MB)
        const maxSize = 5 * 1024 * 1024 // 5MB
        if (file.size > maxSize) {
          alert("Arquivo muito grande. Tamanho máximo: 5MB.")
          return
        }
  
        // Preview da imagem
        const reader = new FileReader()
        reader.onload = (event) => {
          if (logoPreview) {
            logoPreview.src = event.target.result
            logoPreview.classList.remove("hidden")
            if (logoPlaceholder) logoPlaceholder.classList.add("hidden")
          }
        }
        reader.readAsDataURL(file)
  
        // Upload para servidor
        logoUploadBtn.disabled = true
        logoUploadBtn.textContent = "Enviando..."
  
        try {
          const formData = new FormData()
          formData.append("file", file)
  
          const response = await fetch("/api/dashboard/upload-image", {
            method: "POST",
            body: formData,
          })
  
          if (!response.ok) {
            // Try to get error message from JSON, or use response text
            let errorMessage = "Erro ao fazer upload"
            try {
              const errorData = await response.json()
              errorMessage = errorData.error || errorMessage
            } catch {
              // If JSON parsing fails, get text response
              const errorText = await response.text()
              if (errorText.includes("Unauthorized") || errorText.includes("Login")) {
                errorMessage = "Sessão expirada. Faça login novamente."
              } else {
                errorMessage = `Erro ${response.status}: ${response.statusText}`
              }
            }
            throw new Error(errorMessage)
          }
  
          const data = await response.json()
  
          // Salva a URL do logo
          if (logoUrlInput) {
            logoUrlInput.value = data.url
          }
  
          // Atualiza preview com URL do servidor
          if (logoPreview) {
            logoPreview.src = data.url
          }
  
          showSaveMessage('Logo enviado com sucesso! Clique em "Salvar Configurações" para salvar.')
        } catch (error) {
          console.error("Erro ao fazer upload:", error)
          alert(error.message || "Erro ao fazer upload. Tente novamente.")
  
          // Restaura preview anterior se houver
          if (logoUrlInput && logoUrlInput.value) {
            if (logoPreview) {
              logoPreview.src = logoUrlInput.value
            }
          } else {
            if (logoPreview) logoPreview.classList.add("hidden")
            if (logoPlaceholder) logoPlaceholder.classList.remove("hidden")
          }
        } finally {
          logoUploadBtn.disabled = false
          logoUploadBtn.textContent = "Escolher Imagem"
        }
      })
    }
  
    // Carregar configurações da loja quando dashboard carregar (Fase 5)
    async function loadStoreSettings() {
      try {
        const response = await fetch("/api/dashboard/store-settings")
        if (response.ok) {
          const settings = await response.json()
  
          // Carrega logo
          if (settings.logo_url && logoPreview && logoUrlInput) {
            logoPreview.src = settings.logo_url
            logoPreview.classList.remove("hidden")
            if (logoPlaceholder) logoPlaceholder.classList.add("hidden")
            logoUrlInput.value = settings.logo_url
          }
          const headerLogo = document.getElementById("dashboard-store-logo")
          const headerLogoFallback = document.getElementById("dashboard-store-logo-fallback")
          if (headerLogo && settings.logo_url) {
            headerLogo.src = settings.logo_url
            headerLogo.classList.remove("hidden")
            if (headerLogoFallback) headerLogoFallback.classList.add("hidden")
          }
  
          // Carrega descrição da loja
          const descriptionInput = document.getElementById("store-description")
          if (descriptionInput && settings.description) {
            descriptionInput.value = settings.description
          }
  
          // Carrega tempo médio de entrega
          const deliveryTimeInput = document.getElementById("store-delivery-time")
          if (deliveryTimeInput && settings.avg_delivery_time) {
            deliveryTimeInput.value = settings.avg_delivery_time
          }
  
          // Carrega horário de funcionamento
          const openingHoursInput = document.getElementById("store-opening-hours")
          if (openingHoursInput && settings.opening_hours) {
            openingHoursInput.value = settings.opening_hours
          }
  
          // Carrega chave PIX manual (Fase 6)
        const manualPixKeyInput = document.getElementById("manual-pix-key")
        if (manualPixKeyInput && settings.manual_pix_key) {
          manualPixKeyInput.value = settings.manual_pix_key
        }
        const seoTitleInput = document.getElementById("seo-title")
        const seoDescInput = document.getElementById("seo-description")
        const seoKeywordsInput = document.getElementById("seo-keywords")
        if (seoTitleInput) seoTitleInput.value = settings.seo_title || ""
        if (seoDescInput) seoDescInput.value = settings.seo_description || ""
        if (seoKeywordsInput) seoKeywordsInput.value = settings.seo_keywords || ""
          const storeOpenToggle = document.getElementById("store-open-toggle")
          const storeOpenLabel = document.getElementById("store-open-label")
          const storeOpenToggleHeader = document.getElementById("store-open-toggle-header")
          const storeOpenLabelHeader = document.getElementById("store-open-label-header")
          const isOpen = !!settings.is_open
          if (storeOpenToggle) {
            storeOpenToggle.checked = isOpen
            if (storeOpenLabel) storeOpenLabel.textContent = isOpen ? "Loja aberta" : "Loja fechada"
          }
          if (storeOpenToggleHeader) {
            storeOpenToggleHeader.checked = isOpen
            if (storeOpenLabelHeader) storeOpenLabelHeader.textContent = isOpen ? "Loja aberta" : "Loja fechada"
          }

          try {
            const resp = await fetch('/api/dashboard/printing-settings')
            if (resp.ok) {
              const prefs = await resp.json()
              const printEnabledInput = document.getElementById('printing-enabled')
              const printerNameInput = document.getElementById('printer-name')
              if (printEnabledInput) printEnabledInput.checked = !!prefs.print_enabled
              if (printerNameInput) printerNameInput.value = prefs.printer_name || ''
            }
          } catch (e) {
            console.warn('Falha ao carregar configuração de impressão', e)
          }
        }
  
        // Carrega taxas de entrega
        loadDeliveryFees()
      } catch (error) {
        console.error("Erro ao carregar configurações da loja:", error)
      }
    }
  
    // 2.1. Salvar Configurações da Loja (WhatsApp + Logo + Descrição + Tempo + Horário - Fase 5)
    settingsForm.addEventListener("submit", async (e) => {
      e.preventDefault()
      if (saveSettingsBtn.disabled) return
  
      const newWhatsApp = whatsappInput.value
      const logoUrl = logoUrlInput ? logoUrlInput.value : null
      const descriptionInput = document.getElementById("store-description")
      const deliveryTimeInput = document.getElementById("store-delivery-time")
      const openingHoursInput = document.getElementById("store-opening-hours")
  
      const description = descriptionInput ? descriptionInput.value.trim() : ""
      const deliveryTime = deliveryTimeInput ? deliveryTimeInput.value.trim() : ""
      const openingHours = openingHoursInput ? openingHoursInput.value.trim() : ""
      const manualPixKeyInput = document.getElementById("manual-pix-key")
      const manualPixKey = manualPixKeyInput ? manualPixKeyInput.value.trim() : ""
      const seoTitleInput = document.getElementById("seo-title")
      const seoDescInput = document.getElementById("seo-description")
      const seoKeywordsInput = document.getElementById("seo-keywords")
      const storeOpenToggle = document.getElementById("store-open-toggle")
  
      // Prepara dados para salvar
      const updateData = {}
  
      // WhatsApp
      if (newWhatsApp !== currentStoreData.whatsappNumber) {
        updateData.whatsappNumber = newWhatsApp
      }
  
      // Logo
      if (logoUrl) {
        updateData.logo_url = logoUrl
      }
  
      // Descrição da loja (Fase 5)
      if (descriptionInput) {
        updateData.description = description || null
      }
  
      // Tempo médio de entrega (Fase 5)
      if (deliveryTimeInput) {
        updateData.avg_delivery_time = deliveryTime || null
      }
  
      // Horário de funcionamento (Fase 5)
      if (openingHoursInput) {
        updateData.opening_hours = openingHours || null
      }
  
      // Chave PIX manual (Fase 6)
      if (manualPixKeyInput) {
        updateData.manual_pix_key = manualPixKey || null
      }
      if (seoTitleInput) {
        updateData.seo_title = seoTitleInput.value.trim() || null
      }
      if (seoDescInput) {
        updateData.seo_description = seoDescInput.value.trim() || null
      }
      if (seoKeywordsInput) {
        updateData.seo_keywords = seoKeywordsInput.value.trim() || null
      }
      if (storeOpenToggle) {
        updateData.is_open = !!storeOpenToggle.checked
      }
  
      if (Object.keys(updateData).length === 0) {
        showSaveMessage("Nenhuma alteração detectada.", "info")
        return
      }
  
      saveSettingsBtn.disabled = true
      saveSettingsBtn.textContent = "Salvando..."
  
      try {
        // Atualiza configurações da loja (Fase 5)
        const response = await fetch("/api/dashboard/store-settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updateData),
        })
  
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || "Erro ao salvar")
        }
  
        // Atualiza dados locais
        if (updateData.whatsappNumber) {
          currentStoreData.whatsappNumber = newWhatsApp
          currentStoreData.whatsappLastUpdated = new Date().toISOString()
          checkWhatsAppDelay()
        }
  
        showSaveMessage("Configurações salvas com sucesso!")
      } catch (error) {
        showSaveMessage(error.message, "error")
      } finally {
        saveSettingsBtn.disabled = false
        saveSettingsBtn.textContent = "Salvar Configurações"
      }
    })

    const printingForm = document.getElementById('printing-settings-form')
    const printingMsg = document.getElementById('printing-settings-message')
    const savePrintingBtn = document.getElementById('save-printing-btn')
    if (printingForm) {
      printingForm.addEventListener('submit', async (e) => {
        e.preventDefault()
        if (savePrintingBtn) savePrintingBtn.disabled = true
        try {
          const printEnabled = !!document.getElementById('printing-enabled')?.checked
          const printerName = document.getElementById('printer-name')?.value?.trim() || ''
          const resp = await fetch('/api/dashboard/printing-settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ print_enabled: printEnabled, printer_name: printerName })
          })
          const data = await resp.json()
          if (!resp.ok) throw new Error(data.error || 'Erro ao salvar impressão')
          if (printingMsg) {
            printingMsg.textContent = 'Configurações de impressão salvas!'
            printingMsg.className = 'hidden mt-2 text-sm'
            printingMsg.classList.remove('hidden')
            printingMsg.className = 'mt-2 text-green-700 bg-green-100 p-2 rounded'
            setTimeout(() => printingMsg.classList.add('hidden'), 3000)
          }
        } catch (err) {
          if (printingMsg) {
            printingMsg.textContent = err.message
            printingMsg.className = 'mt-2 text-red-700 bg-red-100 p-2 rounded'
            printingMsg.classList.remove('hidden')
            setTimeout(() => printingMsg.classList.add('hidden'), 5000)
          }
        } finally {
          if (savePrintingBtn) savePrintingBtn.disabled = false
        }
      })
    }

    const storeOpenToggle = document.getElementById("store-open-toggle")
    const storeOpenToggleHeader = document.getElementById("store-open-toggle-header")
    function onStoreOpenToggleChanged(checked) {
      return (async () => {
        try {
          const response = await fetch("/api/dashboard/store-settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_open: !!checked }),
          })
          const data = await response.json()
          if (!response.ok) {
            throw new Error(data.error || "Erro ao salvar status da loja")
          }
          const storeOpenLabel = document.getElementById("store-open-label")
          const storeOpenLabelHeader = document.getElementById("store-open-label-header")
          if (storeOpenToggle) storeOpenToggle.checked = !!checked
          if (storeOpenToggleHeader) storeOpenToggleHeader.checked = !!checked
          if (storeOpenLabel) storeOpenLabel.textContent = checked ? "Loja aberta" : "Loja fechada"
          if (storeOpenLabelHeader) storeOpenLabelHeader.textContent = checked ? "Loja aberta" : "Loja fechada"
          showSaveMessage("Status da loja atualizado com sucesso!")
        } catch (error) {
          showSaveMessage(error.message || "Erro ao atualizar status", "error")
        }
      })()
    }
    if (storeOpenToggle) {
      storeOpenToggle.addEventListener("change", (e) => onStoreOpenToggleChanged(!!e.target.checked))
    }
    if (storeOpenToggleHeader) {
      storeOpenToggleHeader.addEventListener("change", (e) => onStoreOpenToggleChanged(!!e.target.checked))
    }
  
    // 3. Construir o Editor de Cardápio
    function buildMenuEditor() {
      menuPanelsContainer.innerHTML = ""
      const categories = ["burgers", "extras", "drinks"]
      let totalItems = 0
  
      categories.forEach((categoryKey, index) => {
        const panelClone = categoryPanelTemplate.content.cloneNode(true)
        const panel = panelClone.querySelector(".category-panel")
        const itemsContainer = panel.querySelector(".items-container")
  
        panel.id = `menu-panel-${categoryKey}`
        if (index === 0) panel.style.display = "block"
  
        const items = currentMenuData[categoryKey] || []
        items.forEach((item) => {
          itemsContainer.appendChild(createMenuItemElement(item))
        })
        totalItems += items.length
  
        // Adicionar Item (com verificação de limite)
        const addItemBtn = panel.querySelector(".add-item-btn")
        addItemBtn.addEventListener("click", () => {
          if (checkProductLimit(true)) {
            // true = verificando ao adicionar
            const newItemEl = createMenuItemElement({
              name: "",
              description: "",
              price: 0.0,
              stockType: "unlimited",
              stockQty: 0,
            })
            itemsContainer.appendChild(newItemEl)
            updateProductCount() // Atualiza a contagem
          }
        })
  
        // Salvar Cardápio
        panel.querySelector(".save-menu-btn").addEventListener("click", () => saveMenu(categoryKey))
  
        menuPanelsContainer.appendChild(panel)
      })
  
      updateProductCount(totalItems) // Define a contagem inicial
    }
  
    // 4. Criar um elemento de item do menu
  function createMenuItemElement(item) {
      // ... (código existente, sem alteração) ...
      const itemClone = itemTemplate.content.cloneNode(true)
      const itemEl = itemClone.querySelector(".menu-item")
  
      itemEl.querySelector('[data-field="name"]').value = item.name || ""
      // Promoção por item: extrai marcador [PROMO:x] da descrição
      const descInput = itemEl.querySelector('[data-field="description"]')
      const promoActiveInput = itemEl.querySelector('[data-field="promoActive"]')
      const promoPercentInput = itemEl.querySelector('[data-field="promoPercent"]')
      let description = item.description || ""
      let promoPercent = 0
      const promoMatch = description.match(/\[PROMO:(\d{1,3})\]/)
      if (promoMatch) {
        promoPercent = Number.parseInt(promoMatch[1]) || 0
        description = description.replace(/\s*\[PROMO:\d{1,3}\]\s*/g, "").trim()
      }
      descInput.value = description
      if (promoActiveInput) promoActiveInput.checked = promoPercent > 0
      if (promoPercentInput) promoPercentInput.value = promoPercent || ""
      itemEl.querySelector('[data-field="price"]').value = item.price ? Number.parseFloat(item.price).toFixed(2) : ""
  
      // Upload de Imagem do Produto (Fase 5)
      const imageUploadBtn = itemEl.querySelector(".product-image-upload-btn")
      const imageUploadInput = itemEl.querySelector(".product-image-upload")
      const imagePreview = itemEl.querySelector(".product-image-preview-img")
      const imagePlaceholder = itemEl.querySelector(".product-image-placeholder")
      const imageUrlInput = itemEl.querySelector(".product-image-url")
  
      // Preenche imagem se existir
      if (item.image_url && imagePreview && imageUrlInput) {
        imagePreview.src = item.image_url
        imagePreview.classList.remove("hidden")
        if (imagePlaceholder) imagePlaceholder.classList.add("hidden")
        imageUrlInput.value = item.image_url
      }
  
      // Event listener para upload de imagem
      if (imageUploadBtn && imageUploadInput) {
        imageUploadBtn.addEventListener("click", () => {
          imageUploadInput.click()
        })
  
        imageUploadInput.addEventListener("change", async (e) => {
          const file = e.target.files[0]
          if (!file) return
  
          // Validação de tipo
          const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"]
          if (!allowedTypes.includes(file.type)) {
            alert("Tipo de arquivo inválido. Use JPG, PNG, GIF ou WEBP.")
            return
          }
  
          // Validação de tamanho (5MB)
          const maxSize = 5 * 1024 * 1024 // 5MB
          if (file.size > maxSize) {
            alert("Arquivo muito grande. Tamanho máximo: 5MB.")
            return
          }
  
          // Preview da imagem
          const reader = new FileReader()
          reader.onload = (event) => {
            if (imagePreview) {
              imagePreview.src = event.target.result
              imagePreview.classList.remove("hidden")
              if (imagePlaceholder) imagePlaceholder.classList.add("hidden")
            }
          }
          reader.readAsDataURL(file)
  
          // Upload para servidor
          imageUploadBtn.disabled = true
          imageUploadBtn.textContent = "Enviando..."
  
          try {
            const formData = new FormData()
            formData.append("file", file)
  
            const response = await fetch("/api/dashboard/upload-image", {
              method: "POST",
              body: formData,
            })
  
            if (!response.ok) {
              // Try to get error message from JSON, or use response text
              let errorMessage = "Erro ao fazer upload"
              try {
                const errorData = await response.json()
                errorMessage = errorData.error || errorMessage
              } catch {
                // If JSON parsing fails, get text response
                const errorText = await response.text()
                if (errorText.includes("Unauthorized") || errorText.includes("Login")) {
                  errorMessage = "Sessão expirada. Faça login novamente."
                } else {
                  errorMessage = `Erro ${response.status}: ${response.statusText}`
                }
              }
              throw new Error(errorMessage)
            }
  
            const data = await response.json()
  
            // Salva a URL da imagem
            if (imageUrlInput) {
              imageUrlInput.value = data.url
            }
  
            // Atualiza preview com URL do servidor
            if (imagePreview) {
              imagePreview.src = data.url
            }
          } catch (error) {
            console.error("Erro ao fazer upload:", error)
            alert(error.message || "Erro ao fazer upload. Tente novamente.")
  
            // Restaura preview anterior se houver
            if (imageUrlInput && imageUrlInput.value) {
              if (imagePreview) {
                imagePreview.src = imageUrlInput.value
              }
            } else {
              if (imagePreview) imagePreview.classList.add("hidden")
              if (imagePlaceholder) imagePlaceholder.classList.remove("hidden")
            }
          } finally {
            imageUploadBtn.disabled = false
            imageUploadBtn.textContent = "Escolher Imagem"
          }
        })
      }
  
      const stockTypeSelect = itemEl.querySelector('[data-field="stockType"]')
      const stockQtyInput = itemEl.querySelector('[data-field="stockQty"]')
  
      stockTypeSelect.value = item.stockType || "unlimited"
      stockQtyInput.value = item.stockQty || 0
      stockQtyInput.style.display = stockTypeSelect.value === "limited" ? "block" : "none"
      stockTypeSelect.addEventListener("change", (e) => {
        stockQtyInput.style.display = e.target.value === "limited" ? "block" : "none"
      })
  
      itemEl.querySelector(".remove-item-btn").addEventListener("click", () => {
        itemEl.remove()
        updateProductCount() // Atualiza contagem ao remover
      })
  
      return itemEl
    }
  
    // 5. Salvar uma categoria do cardápio
  async function saveMenu(categoryKey) {
      // ... (código existente, sem alteração) ...
      // Verifica o limite ANTES de enviar
      if (!checkProductLimit(false)) {
        // false = verificando ao salvar
        showLimitMessage(`Limite de ${FREE_PLAN_MAX_PRODUCTS} produtos atingido. Remova itens ou faça upgrade.`)
        return
      }
  
      const panel = document.getElementById(`menu-panel-${categoryKey}`)
      const itemElements = panel.querySelectorAll(".menu-item")
  
      const newCategoryData = []
      itemElements.forEach((itemEl) => {
        const imageUrlInput = itemEl.querySelector(".product-image-url")
        const baseDesc = itemEl.querySelector('[data-field="description"]').value.trim()
        const promoActive = itemEl.querySelector('[data-field="promoActive"]').checked
        const promoPercent = Number.parseInt(itemEl.querySelector('[data-field="promoPercent"]').value) || 0
        const finalDesc = promoActive && promoPercent > 0 ? `${baseDesc} [PROMO:${promoPercent}]` : baseDesc

        newCategoryData.push({
          name: itemEl.querySelector('[data-field="name"]').value,
          description: finalDesc,
          price: Number.parseFloat(itemEl.querySelector('[data-field="price"]').value) || 0,
          stockType: itemEl.querySelector('[data-field="stockType"]').value,
          stockQty: Number.parseInt(itemEl.querySelector('[data-field="stockQty"]').value) || 0,
          image_url: imageUrlInput ? imageUrlInput.value : null,
        })
      })
  
      try {
        const response = await fetch("/api/dashboard/menu", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ category: categoryKey, items: newCategoryData }),
        })
  
        const data = await response.json()
        // A API checa o limite (backend), então se der erro 403, vai cair aqui
        if (!response.ok) {
          showLimitMessage(data.message) // Mostra a msg de erro da API
          throw new Error(data.message)
        }
  
        showSaveMessage("Cardápio salvo!")
      } catch (error) {
        console.error(error.message)
        // showSaveMessage(error.message, "error"); // Opcional
      }
    }
  
    // 6. Lógica das Abas do Editor de Cardápio
    menuEditorTabs.forEach((tab) => {
      // ... (código existente, sem alteração) ...
      tab.addEventListener("click", () => {
        menuEditorTabs.forEach((t) => t.classList.remove("tab-active"))
        document.querySelectorAll("#menu-panels .category-panel").forEach((p) => (p.style.display = "none"))
        tab.classList.add("tab-active")
        document.getElementById(tab.dataset.panel).style.display = "block"
      })
    })
  
    // 7. Logout
    logoutButton.addEventListener("click", async () => {
      // ... (código existente, sem alteração) ...
      await fetch("/api/logout", { method: "POST" })
      window.location.href = "/auth"
    })
  
    // 8. Mensagens (Salvo / Limite)
    function showSaveMessage(message, type = "success") {
      // ... (código existente, sem alteração) ...
      saveMessage.textContent = message
      saveMessage.className = "p-4 rounded-lg mb-6 text-center font-medium"
      if (type === "success") saveMessage.classList.add("bg-green-100", "text-green-700")
      else if (type === "error") saveMessage.classList.add("bg-red-100", "text-red-700")
      else saveMessage.classList.add("bg-blue-100", "text-blue-700")
  
      saveMessage.classList.remove("hidden")
      limitMessage.classList.add("hidden") // Oculta a outra msg
      setTimeout(() => saveMessage.classList.add("hidden"), 3000)
    }
  
    function showLimitMessage(message) {
      // ... (código existente, sem alteração) ...
      limitMessage.textContent = message
      limitMessage.className = "p-4 rounded-lg mb-6 text-center font-medium bg-yellow-100 text-yellow-700"
  
      limitMessage.classList.remove("hidden")
      saveMessage.classList.add("hidden") // Oculta a outra msg
      setTimeout(() => limitMessage.classList.add("hidden"), 5000)
    }
  
    // 9. Lógica das Abas de Navegação Principal
    mainNavTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        mainNavTabs.forEach((t) => t.classList.remove("tab-active"))
        mainTabPanels.forEach((p) => p.classList.remove("active"))
        tab.classList.add("tab-active")
        document.getElementById(tab.dataset.panel).classList.add("active")
  
        // NOVO: Carrega dados do CRM ao clicar na aba (se for premium)
        if (tab.id === "nav-tab-crm" && currentStoreData.plan === "premium" && !crmDataLoaded) {
          loadCrmData()
        }
      })
    })
  
    // 10. Lógica de Delay do WhatsApp
    function checkWhatsAppDelay() {
      // ... (código existente, sem alteração) ...
      const lastUpdated = currentStoreData.whatsappLastUpdated
      if (!lastUpdated) {
        whatsappInput.disabled = false
        saveSettingsBtn.disabled = false
        whatsappMessage.textContent = "Ex: 5511999998888. Lembre-se de incluir o 55 (código do país)."
        return
      }
  
      const lastUpdatedDate = new Date(lastUpdated)
      const nextAvailableDate = new Date(lastUpdatedDate.getTime() + 7 * 24 * 60 * 60 * 1000)
      const now = new Date()
  
      if (now < nextAvailableDate) {
        whatsappInput.disabled = true
        saveSettingsBtn.disabled = true
        whatsappMessage.textContent = `Próxima alteração disponível em: ${nextAvailableDate.toLocaleDateString("pt-BR")}`
        whatsappMessage.classList.add("text-red-500")
      } else {
        whatsappInput.disabled = false
        saveSettingsBtn.disabled = false
        whatsappMessage.textContent = "Ex: 5588994082299. Lembre-se de incluir o 55 (código do país)."
        whatsappMessage.classList.remove("text-red-500")
      }
    }
  
    // --- FUNÇÕES DO PLANO FREEMIUM (ATUALIZADAS) ---
  
    // 11. Atualizar UI (Mostrar/Ocultar Recursos) - LÓGICA CORRIGIDA
    function updateUIAccordingToPlan() {
      const plan = currentStoreData.plan
  
      if (plan === "free") {
        planBadge.textContent = "Plano Grátis"
        planBadge.className = "ml-2 text-sm font-bold px-3 py-1 rounded-full bg-yellow-200 text-yellow-800 align-middle"
  
        // Oculta recursos Premium
        document.querySelectorAll('[data-plan-feature="premium"]').forEach((el) => (el.style.display = "none"))
  
        // Mostra gatilhos do Plano Grátis
        document.querySelectorAll('[data-plan-feature="free-stats-lock"]').forEach((el) => (el.style.display = "block"))
  
        // Oculta todos os CTAs de upgrade (só o de stats e de limite de itens devem aparecer)
        document.querySelectorAll(".upgrade-cta").forEach((el) => {
          if (!el.dataset.planFeature) {
            el.style.display = "none"
          }
        })
        productLimitCta.style.display = "none" // Garante que o de limite de itens está oculto
      } else {
        // premium
        planBadge.textContent = "Plano Premium"
        planBadge.className = "ml-2 text-sm font-bold px-3 py-1 rounded-full bg-red-200 text-red-800 align-middle"
  
        // Mostra recursos Premium
        document.querySelectorAll('[data-plan-feature="premium"]').forEach((el) => {
          // --- CORREÇÃO AQUI ---
          // Se o elemento for um PAINEL DE ABA (ex: panel-crm),
          // remova o 'display: none' INLINE para que o CSS (.tab-panel) possa assumir.
          // A lógica de abas (.active) cuidará do resto.
          if (el.classList.contains("tab-panel")) {
            el.style.display = "" // Remove o 'display: none' inline
          } else {
            // Para todos os *outros* elementos premium (botões, spans, divs de stats)...
            const tagName = el.tagName.toUpperCase()
            if (tagName === "BUTTON" || tagName === "A") {
              el.style.display = "inline-block" // Abas de navegação
            } else if (tagName === "SPAN") {
              el.style.display = "inline" // Valor de R$ cancelado
            } else {
              el.style.display = "block" // Divs de faturamento, etc.
            }
          }
        })
  
        // Oculta TODOS os gatilhos de upgrade (pois o usuário já é premium)
        document.querySelectorAll(".upgrade-cta").forEach((el) => (el.style.display = "none"))
      }
    }
  
    // 12. Contar Itens e Checar Limite (Menu)
    function getTotalProductCount() {
      // ... (código existente, sem alteração) ...
      return document.querySelectorAll("#menu-panels .menu-item").length
    }
  
    function updateProductCount(initialCount = null) {
      // ... (código existente, sem alteração) ...
      const count = initialCount !== null ? initialCount : getTotalProductCount()
  
      if (currentStoreData.plan === "free") {
        productCountLabel.textContent = `${count} / ${FREE_PLAN_MAX_PRODUCTS} produtos`
        checkProductLimit(false) // Apenas checa e mostra/oculta o CTA
      } else {
        productCountLabel.textContent = `${count} produtos`
      }
    }
  
    function checkProductLimit(isAddingItem) {
      // ... (código existente, sem alteração) ...
      if (currentStoreData.plan !== "free") return true // Premium pode tudo
  
      const count = getTotalProductCount()
  
      if (isAddingItem) {
        // Se estiver tentando adicionar MAIS UM além do limite
        if (count >= FREE_PLAN_MAX_PRODUCTS) {
          productLimitCta.style.display = "block"
          showLimitMessage(`Limite de ${FREE_PLAN_MAX_PRODUCTS} produtos atingido. Faça upgrade.`)
          return false // Não pode adicionar
        }
      }
  
      // Se estiver salvando ou apenas checando
      if (count >= FREE_PLAN_MAX_PRODUCTS) {
        productLimitCta.style.display = "block"
        // Desabilita botões de adicionar
        document.querySelectorAll(".add-item-btn").forEach((btn) => (btn.disabled = true))
      } else {
        productLimitCta.style.display = "none"
        // Habilita botões de adicionar
        document.querySelectorAll(".add-item-btn").forEach((btn) => (btn.disabled = false))
      }
  
      // Permite salvar se estiver *exatamente* no limite (mas não adicionar mais)
      return count <= FREE_PLAN_MAX_PRODUCTS
    }
  
    // --- FIM FUNÇÕES FREEMIUM ---
  
    // 13. Carregar Estatísticas
    async function loadStats() {
      // ... (código existente, sem alteração) ...
      try {
        const response = await fetch("/api/dashboard/stats")
        if (!response.ok) throw new Error("Erro ao buscar estatísticas")
  
        const stats = await response.json()
  
        const formatCurrency = (value) => {
  // Converte para número. Se for null/undefined/NaN, assume 0.
  const number = Number(value) || 0; 
  return number.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

 function formatBRDateTime(value) {
  try {
    const date = typeof value === "string" || typeof value === "number" ? new Date(value) : value
    if (isNaN(date.getTime())) return String(value || "")
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      dateStyle: "short",
      timeStyle: "short",
    }).format(date)
  } catch (e) {
    return String(value || "")
  }
}
  
        // Preenche os cards (a API já vai retornar 0.0 para faturamento no plano grátis)
        statsFaturamentoDia.textContent = formatCurrency(stats.day.faturamento)
        statsPedidosDia.textContent = stats.day.pedidos
        statsCanceladosDia.textContent = stats.day.cancelados_count
        statsValorCanceladoDia.textContent = formatCurrency(stats.day.cancelados_valor)
  
        statsFaturamentoSemana.textContent = formatCurrency(stats.week.faturamento)
        statsPedidosSemana.textContent = stats.week.pedidos
        statsCanceladosSemana.textContent = stats.week.cancelados_count
        statsValorCanceladoSemana.textContent = formatCurrency(stats.week.cancelados_valor)
  
        statsFaturamentoMes.textContent = formatCurrency(stats.month.faturamento)
        statsPedidosMes.textContent = stats.month.pedidos
        statsCanceladosMes.textContent = stats.month.cancelados_count
        statsValorCanceladoMes.textContent = formatCurrency(stats.month.valor_cancelado) // Correção: usar valor_cancelado
      } catch (error) {
        console.error(error.message)
      }
    }
  
    // 14. Carregar Pedidos (Lista Vertical - Fase 6)
    async function loadOrders() {
      console.log("[Dashboard] loadOrders() - Iniciando carregamento de pedidos")
  
      // Verifica se elementos DOM existem
      if (!ordersLoading) {
        console.error("[Dashboard] loadOrders() - Elemento ordersLoading não encontrado")
        return
      }
  
      if (!ordersList) {
        console.error("[Dashboard] loadOrders() - Elemento ordersList não encontrado")
        return
      }
  
      ordersLoading.textContent = "Carregando pedidos..."
      ordersLoading.style.display = "block"
      ordersList.style.display = "none"
  
      try {
        console.log("[Dashboard] loadOrders() - Fazendo fetch para /api/dashboard/orders")
        const response = await fetch("/api/dashboard/orders")
        console.log("[Dashboard] loadOrders() - Resposta recebida:", response.status, response.statusText)
  
        if (!response.ok) {
          const errorText = await response.text()
          console.error("[Dashboard] loadOrders() - Erro na resposta:", response.status, errorText)
          throw new Error(`Erro ao buscar pedidos: ${response.status} - ${errorText}`)
        }
  
        const orders = await response.json()
        console.log("[Dashboard] loadOrders() - Pedidos recebidos:", orders.length, "pedidos")
  
        // Armazena todos os pedidos
        allOrders = orders || []
  
        if (allOrders.length === 0) {
          console.log("[Dashboard] loadOrders() - Nenhum pedido encontrado")
          ordersList.innerHTML = ""
          ordersLoading.textContent = "Nenhum pedido encontrado."
          ordersLoading.style.display = "block"
          return
        }
  
        ordersLoading.style.display = "none"
        ordersList.style.display = "block"
  
        // Inicializa armazenamento de status anteriores se não existir
        if (!window.lastOrdersStatus) {
          window.lastOrdersStatus = new Map()
        }
  
        // Detecta mudanças de status (especialmente para "Pagamento Realizado")
        const statusChangedOrders = []
  
        orders.forEach((order) => {
          const lastStatus = window.lastOrdersStatus.get(order.id)
  
          if (lastStatus && lastStatus !== order.status) {
            if (order.status === "Pagamento Realizado") {
              statusChangedOrders.push(order)
            }
          }
  
          window.lastOrdersStatus.set(order.id, order.status)
        })
  
        // Toca som se algum pedido mudou para "Pagamento Realizado"
        if (statusChangedOrders.length > 0) {
          console.log(
            `[Dashboard] ${statusChangedOrders.length} pedido(s) com pagamento realizado! Tocando notificação...`,
          )
          playNotificationSound()
        }
  
        // Renderiza a lista com o filtro atual
        renderOrdersList()
      } catch (error) {
        console.error("[Dashboard] loadOrders() - ERRO:", error)
        if (ordersLoading) {
          ordersLoading.textContent = "Falha ao carregar pedidos: " + error.message
          ordersLoading.style.display = "block"
        }
        if (ordersList) {
          ordersList.style.display = "none"
        }
      }
    }
  
    // 15. Renderizar Lista Vertical de Pedidos (Fase 6)
    function renderOrdersList() {
      if (!ordersList) return
  
      // Filtra pedidos baseado no status selecionado
      let filteredOrders = allOrders
      if (currentStatusFilter !== "all") {
        // Normaliza status para comparação
        filteredOrders = allOrders.filter((order) => {
          let status = order.status
          // Normaliza 'pending' para 'Aguardando Pagamento'
          if (status === "pending") status = "Aguardando Pagamento"
          if (status === "Pagamento Cancelado") status = "canceled"
          return status === currentStatusFilter
        })
      }
  
      // Limpa a lista
      ordersList.innerHTML = ""
  
      if (filteredOrders.length === 0) {
        ordersList.innerHTML = '<p class="text-center text-gray-500 py-8">Nenhum pedido encontrado para este filtro.</p>'
        return
      }
  
      // Renderiza cada pedido
      filteredOrders.forEach((order) => {
        const card = createOrderCard(order)
        ordersList.appendChild(card)
      })
    }
  
    // 15.1. Criar Card de Pedido (Lista Vertical - Fase 6)
    function createOrderCard(order) {
      const card = document.createElement("div")
      card.className = "bg-white border-l-4 rounded-lg shadow-md p-4 mb-4"
      card.setAttribute("data-order-id", order.id)
  
      // Normaliza status para exibição
      let displayStatus = order.status
      if (displayStatus === "pending") displayStatus = "Aguardando Pagamento"
  
      // Cores de borda por status
      if (displayStatus === "Aguardando Pagamento") card.classList.add("border-yellow-500")
      else if (order.status === "Em Preparo") card.classList.add("border-orange-500")
      else if (order.status === "Saiu para Entrega") card.classList.add("border-blue-500")
      else if (order.status === "Concluído") card.classList.add("border-green-500")
      else if (order.status === "canceled" || order.status === "Pagamento Cancelado")
        card.classList.add("border-gray-500")
      else card.classList.add("border-red-500")
  
      // Formata data
      const formattedDate = formatBRDateTime(order.created_at)
  
      // Formata itens
      let itemsHtml = ""
      try {
        let items = order.items_info
        if (typeof items === "string") {
          try {
            items = JSON.parse(items)
          } catch (e) {
            items = []
          }
        }
        if (Array.isArray(items) && items.length > 0) {
          itemsHtml = items
            .map((item) => {
              const name = item.name || "Item"
              const quantity = item.quantity || 1
              return `<li class="text-sm text-gray-700">${quantity}x ${name}</li>`
            })
            .join("")
        } else {
          itemsHtml = '<li class="text-sm text-gray-500">Itens não disponíveis</li>'
        }
      } catch (e) {
        itemsHtml = '<li class="text-sm text-gray-500">Itens não disponíveis</li>'
      }
  
      // Determina botões de ação rápida baseado no status
      let actionButtons = ""
      if (displayStatus === "Aguardando Pagamento") {
        actionButtons = `
                  <button class="quick-action-btn bg-green-500 text-white px-3 py-1 rounded text-sm font-medium hover:bg-green-600"
                          data-action="Pagamento Realizado" data-order-id="${order.id}">
                      Marcar como Pago
                  </button>
              `
      } else if (order.status === "Pagamento Realizado") {
        actionButtons = `
                  <button class="quick-action-btn bg-orange-500 text-white px-3 py-1 rounded text-sm font-medium hover:bg-orange-600"
                          data-action="Em Preparo" data-order-id="${order.id}">
                      Mover para Preparo
                  </button>
              `
      } else if (order.status === "Em Preparo") {
        actionButtons = `
                  <button class="quick-action-btn bg-blue-500 text-white px-3 py-1 rounded text-sm font-medium hover:bg-blue-600"
                          data-action="Saiu para Entrega" data-order-id="${order.id}">
                      Marcar como Saiu
                  </button>
              `
      } else if (order.status === "Saiu para Entrega") {
        actionButtons = `
                  <button class="quick-action-btn bg-green-500 text-white px-3 py-1 rounded text-sm font-medium hover:bg-green-600"
                          data-action="Concluído" data-order-id="${order.id}">
                      Marcar como Entregue
                  </button>
              `
      }
  
      card.innerHTML = `
              <div class="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                  <div class="flex-1">
                      <div class="flex items-center justify-between mb-2">
                          <h3 class="font-bold text-lg text-gray-900">${order.customer_name || "Cliente"}</h3>
                          <span class="px-2 py-1 rounded text-xs font-medium ${
                            displayStatus === "Aguardando Pagamento"
                              ? "bg-yellow-100 text-yellow-800"
                              : order.status === "Em Preparo"
                                ? "bg-orange-100 text-orange-800"
                                : order.status === "Saiu para Entrega"
                                  ? "bg-blue-100 text-blue-800"
                                  : order.status === "Concluído"
                                    ? "bg-green-100 text-green-800"
                                    : order.status === "canceled" || order.status === "Pagamento Cancelado"
                                      ? "bg-gray-100 text-gray-800"
                                      : "bg-red-100 text-red-800"
                          }">${displayStatus}</span>
                      </div>
                      <p class="text-sm text-gray-500 mb-3">${formattedDate}</p>
                      <div class="mb-3">
                          <p class="text-sm font-medium text-gray-700 mb-1">Itens:</p>
                          <ul class="list-disc list-inside space-y-1">
                              ${itemsHtml}
                          </ul>
                      </div>
                      <div class="flex items-center gap-4">
                          <div>
                              <p class="text-xs text-gray-500">Total</p>
                              <p class="text-xl font-bold text-red-600">R$ ${(order.total || 0).toFixed(2).replace(".", ",")}</p>
                          </div>
                          ${
                            order.customer_whatsapp
                              ? `
                          <button class="notify-customer-btn bg-green-600 text-white px-3 py-2 rounded-lg font-medium hover:bg-green-700 flex items-center gap-2"
                                  title="Notificar Cliente" data-whatsapp="${order.customer_whatsapp}">
                              <span>📱</span>
                              <span>WhatsApp</span>
                          </button>
                          `
                              : ""
                          }
                      </div>
                  </div>
                  <div class="flex flex-col gap-2 sm:items-end">
                      ${actionButtons}
                      <select class="status-select border border-gray-300 rounded px-3 py-2 text-sm" data-order-id="${order.id}">
                          <option value="Aguardando Pagamento" ${order.status === "Aguardando Pagamento" || order.status === "pending" ? "selected" : ""}>Aguardando Pagamento</option>
                          <option value="Pagamento Realizado" ${order.status === "Pagamento Realizado" ? "selected" : ""}>Pagamento Realizado</option>
                          <option value="Em Preparo" ${order.status === "Em Preparo" ? "selected" : ""}>Em Preparo</option>
                          <option value="Saiu para Entrega" ${order.status === "Saiu para Entrega" ? "selected" : ""}>Saiu para Entrega</option>
                          <option value="Concluído" ${order.status === "Concluído" ? "selected" : ""}>Concluído</option>
                          <option value="canceled" ${order.status === "canceled" || order.status === "Pagamento Cancelado" ? "selected" : ""}>Cancelado</option>
                      </select>
                  </div>
              </div>
          `
  
      // Adiciona eventos
      const notifyBtn = card.querySelector(".notify-customer-btn")
      if (notifyBtn) {
        notifyBtn.addEventListener("click", (e) => {
          e.stopPropagation()
          const whatsapp = notifyBtn.getAttribute("data-whatsapp")
          if (whatsapp) {
            const normalizedPhone = normalizePhoneNumber(whatsapp)
            if (normalizedPhone) {
              const message = generateMessage(order.status, order.id, currentStoreData.slug)
              const encodedMessage = encodeURIComponent(message)
              window.open(`https://wa.me/${normalizedPhone}?text=${encodedMessage}`, "_blank")
            }
          }
        })
      }
  
      // Botões de ação rápida
      const quickActionBtns = card.querySelectorAll(".quick-action-btn")
      quickActionBtns.forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation()
          const newStatus = btn.getAttribute("data-action")
          const orderId = Number.parseInt(btn.getAttribute("data-order-id"))
          handleStatusChange(orderId, newStatus, null)
        })
      })
  
      // Select de status
      const statusSelect = card.querySelector(".status-select")
      if (statusSelect) {
        statusSelect.addEventListener("change", (e) => {
          const orderId = Number.parseInt(e.target.getAttribute("data-order-id"))
          const newStatus = e.target.value
          handleStatusChange(orderId, newStatus, e.target)
        })
      }
  
      return card
    }

    async function updateOrderStatus(orderId, status) {
  try {
    const response = await fetch(`/api/orders/${orderId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    
    if (!response.ok) throw new Error('Falha na atualização');
    return await response.json();
  } catch (error) {
    console.error('Erro ao atualizar status:', error);
  }
}
  
    // 16. Atualizar Linha Existente da Tabela
    function updateOrderRow(row, order) {
      // Atualiza o status no select
      const statusSelect = row.querySelector('[data-field="status"]')
      if (statusSelect) {
        const oldStatus = statusSelect.value
        const newStatus = order.status
  
        // Atualiza o valor do select (sem restrições - permite alterar livremente)
        statusSelect.value = newStatus
  
        // Normaliza status para exibição
        let displayStatus = newStatus
        if (displayStatus === "pending") displayStatus = "Aguardando Pagamento"
  
        // Atualiza cores baseadas no status
        statusSelect.classList.remove(
          "text-red-600",
          "border-red-400",
          "text-orange-600",
          "border-orange-400",
          "text-green-600",
          "border-green-400",
          "text-yellow-600",
          "border-yellow-400",
        )
        if (displayStatus === "Aguardando Pagamento") {
          statusSelect.classList.add("text-yellow-600", "border-yellow-400")
        } else if (newStatus === "Pagamento Realizado") {
          statusSelect.classList.add("text-green-600", "border-green-400")
        } else if (newStatus === "Pagamento Cancelado" || newStatus === "canceled") {
          statusSelect.classList.add("text-red-600", "border-red-400")
        } else if (newStatus === "Em Preparo") {
          statusSelect.classList.add("text-orange-600", "border-orange-400")
        }
      }
  
      // Atualiza outros campos se necessário (ex: data de atualização)
      // Por enquanto, apenas o status é atualizado
    }
  
    // 17. Criar Linha da Tabela de Pedidos
    function createOrderRowElement(order) {
      const rowClone = orderRowTemplate.content.cloneNode(true)
      const row = rowClone.querySelector("tr")
  
      // Adiciona atributo data-order-id para rastreamento
      row.setAttribute("data-order-id", order.id)
  
      // Preenche os dados
      row.querySelector('[data-field="created_at"]').textContent = formatBRDateTime(order.created_at)
      row.querySelector('[data-field="customer_name"]').textContent = order.customer_name
      row.querySelector('[data-field="items_summary"]').textContent = order.items_summary
      row.querySelector('[data-field="total"]').textContent = `R$ ${order.total.toFixed(2)}`
  
      // Configura o <select>
      const statusSelect = row.querySelector('[data-field="status"]')
  
      // Adiciona opções para novos status se não existirem
      const existingOptions = Array.from(statusSelect.options).map((opt) => opt.value)
      if (!existingOptions.includes("Aguardando Pagamento")) {
        const option1 = document.createElement("option")
        option1.value = "Aguardando Pagamento"
        option1.textContent = "Aguardando Pagamento"
        statusSelect.appendChild(option1)
      }
      if (!existingOptions.includes("Pagamento Realizado")) {
        const option2 = document.createElement("option")
        option2.value = "Pagamento Realizado"
        option2.textContent = "Pagamento Realizado"
        statusSelect.appendChild(option2)
      }
      if (!existingOptions.includes("Pagamento Cancelado")) {
        const option3 = document.createElement("option")
        option3.value = "Pagamento Cancelado"
        option3.textContent = "Pagamento Cancelado"
        statusSelect.appendChild(option3)
      }
  
      statusSelect.value = order.status
  
      // Normaliza status para exibição
      let displayStatus = order.status
      if (displayStatus === "pending") displayStatus = "Aguardando Pagamento"
  
      // Aplica cores baseadas no status (sem restrições - permite alterar livremente)
      statusSelect.classList.remove(
        "text-red-600",
        "border-red-400",
        "text-orange-600",
        "border-orange-400",
        "text-green-600",
        "border-green-400",
        "text-yellow-600",
        "border-yellow-400",
      )
      if (displayStatus === "Aguardando Pagamento") {
        statusSelect.classList.add("text-yellow-600", "border-yellow-400")
      } else if (order.status === "Pagamento Realizado") {
        statusSelect.classList.add("text-green-600", "border-green-400")
      } else if (order.status === "Pagamento Cancelado" || order.status === "canceled") {
        statusSelect.classList.add("text-red-600", "border-red-400")
      } else if (order.status === "Em Preparo") {
        statusSelect.classList.add("text-orange-600", "border-orange-400")
      }
  
      // Sempre habilita o select para permitir alteração livre
      statusSelect.disabled = false
      statusSelect.title = ""
  
      // Adiciona o evento de mudança
      statusSelect.addEventListener("change", (e) => {
        // Atualiza as cores
        e.target.classList.remove(
          "text-red-600",
          "border-red-400",
          "text-orange-600",
          "border-orange-400",
          "text-green-600",
          "border-green-400",
        )
        if (e.target.value === "Aguardando Pagamento") {
          e.target.classList.add("text-orange-600", "border-orange-400")
        } else if (e.target.value === "Pagamento Realizado") {
          e.target.classList.add("text-green-600", "border-green-400")
        } else if (e.target.value === "Pagamento Cancelado" || e.target.value === "canceled") {
          e.target.classList.add("text-red-600", "border-red-400")
        }
        // Envia a atualização para a API
        handleStatusChange(order.id, e.target.value, e.target)
      })
  
      // Configura o botão de notificação
      const notifyBtn = row.querySelector(".notify-customer-btn")
      const customerWhatsapp = order.customer_whatsapp
  
      if (!customerWhatsapp) {
        notifyBtn.disabled = true
        notifyBtn.classList.add("opacity-50", "cursor-not-allowed")
        notifyBtn.title = "Número de telefone não disponível"
      } else {
        notifyBtn.addEventListener("click", (e) => {
          e.stopPropagation()
          // Usa o status atual do select (que pode ter sido alterado)
          const currentStatus = statusSelect.value
          const message = generateMessage(currentStatus, order.id, currentStoreData.slug)
          const encodedMessage = encodeURIComponent(message)
          // Normaliza o telefone (adiciona 55 se necessário)
          const normalizedPhone = normalizePhoneNumber(customerWhatsapp)
          if (normalizedPhone) {
            window.open(`https://wa.me/${normalizedPhone}?text=${encodedMessage}`, "_blank")
          }
        })
      }
  
      return row
    }
  
    // 18. Atualizar Status do Pedido
    async function handleStatusChange(orderId, newStatus, selectElement) {
      if (selectElement) selectElement.disabled = true // Desabilita o select
  
      try {
        // Busca o pedido atual para obter informações do cliente
        const currentOrder = allOrders.find((o) => o.id === orderId)
  
        const response = await fetch("/api/dashboard/order/update_status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order_id: orderId, status: newStatus }),
        })
  
        const data = await response.json()
        if (!response.ok) throw new Error(data.message)
  
        showSaveMessage(`Pedido #${orderId} atualizado!`, "success")
  
        // Atualiza o pedido na lista local
        const orderIndex = allOrders.findIndex((o) => o.id === orderId)
        if (orderIndex !== -1) {
          allOrders[orderIndex].status = newStatus
        }
  
        // Se o status foi alterado para "Concluído", envia mensagem WhatsApp automática
        if (newStatus === "Concluído" && currentOrder) {
          const customerPhone =
            currentOrder.customer_whatsapp || (currentOrder.customer_info && currentOrder.customer_info.whatsapp)
  
          if (customerPhone && currentStoreData) {
            const message = generateMessage("Concluído", orderId, currentStoreData.slug)
            const encodedMessage = encodeURIComponent(message)
            const normalizedPhone = normalizePhoneNumber(customerPhone)
            if (normalizedPhone) {
              // Abre WhatsApp automaticamente com a mensagem
              window.open(`https://wa.me/${normalizedPhone}?text=${encodedMessage}`, "_blank")
            }
          }
        }
  
        // Re-renderiza a lista
        renderOrdersList()
  
        // ATUALIZA AS ESTATÍSTICAS IMEDIATAMENTE
        loadStats()
  
        // ATUALIZA O CRM (pois o total gasto pode mudar se um pedido for cancelado)
        if (currentStoreData && currentStoreData.plan === "premium") {
          crmDataLoaded = false // Força o recarregamento
          loadCrmData()
        }
      } catch (error) {
        showSaveMessage(error.message, "error")
        // Reverte o select para o valor antigo (opcional)
      } finally {
        if (selectElement) selectElement.disabled = false // Re-habilita
      }
    }
  
    // 19. Botão de Refresh
    if (refreshOrdersBtn) {
      refreshOrdersBtn.addEventListener("click", (e) => {
        e.preventDefault()
        loadOrders()
        loadStats() // Também atualiza as estatísticas
        if (currentStoreData && currentStoreData.plan === "premium") {
          crmDataLoaded = false // Força o recarregamento do CRM
          loadCrmData()
        }
      })
    }
  
    // 19.0. Toggle de Atualização Automática
    const autoRefreshToggle = document.getElementById("auto-refresh-toggle")
    if (autoRefreshToggle) {
      autoRefreshToggle.addEventListener("change", (e) => {
        if (e.target.checked) {
          // Inicia polling automático (30 segundos)
          if (!ordersPollingInterval) {
            ordersPollingInterval = setInterval(() => {
              loadOrders()
            }, 30000) // 30 segundos
          }
        } else {
          // Para o polling automático
          if (ordersPollingInterval) {
            clearInterval(ordersPollingInterval)
            ordersPollingInterval = null
          }
        }
      })
    }
  
    // 19.1. Filtros de Status (Fase 6)
    statusFilterBtns.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault()
        const status = btn.getAttribute("data-status")
  
        // Atualiza o filtro atual
        currentStatusFilter = status
  
        // Atualiza os estilos dos botões
        statusFilterBtns.forEach((b) => {
          if (b.getAttribute("data-status") === status) {
            b.classList.remove("bg-gray-100", "text-gray-700")
            b.classList.add("bg-red-600", "text-white")
          } else {
            b.classList.remove("bg-red-600", "text-white")
            b.classList.add("bg-gray-100", "text-gray-700")
          }
        })
  
        // Re-renderiza a lista com o novo filtro
        renderOrdersList()
      })
    })
  
    // --- NOVAS FUNÇÕES DO CRM ---
  
    // 18. Carregar Dados do CRM (ATUALIZADA)
    async function loadCrmData() {
        if (crmDataLoaded) return; // Não recarrega se já carregou
        
        const crmTableBody = document.getElementById("crm-table-body");
        // Proteção: Se a tabela não existir, para aqui
        if (!crmTableBody) {
            console.warn("Tabela de CRM não encontrada.");
            return;
        }

        // Renderiza Loading Dinamicamente (evita erro de elemento null)
        crmTableBody.innerHTML = `
            <tr>
                <td colspan="4" class="p-6 text-center text-gray-500">
                    <span class="inline-block animate-spin mr-2">↻</span> Carregando dados dos clientes...
                </td>
            </tr>
        `;

        try {
            // Chamada à API
            const response = await fetch("/api/dashboard/crm");
            
            // Tratamento de Erro HTTP (Ex: 404, 500)
            if (!response.ok) {
                const statusText = response.statusText;
                let errorMessage = `Erro na API: ${response.status} ${statusText}`;
                
                // Tenta ler JSON de erro se disponível
                try {
                    const errorData = await response.json();
                    if (errorData.message) errorMessage = errorData.message;
                    if (errorData.error) errorMessage = errorData.error;
                } catch(e) {
                    // Se não for JSON, tenta pegar texto
                    const textError = await response.text();
                    if(textError) errorMessage += ` - ${textError.substring(0, 50)}...`;
                }
                
                throw new Error(errorMessage);
            }

            // Verificação de segurança do tipo de conteúdo
            const contentType = response.headers.get("content-type");
            if (!contentType || !contentType.includes("application/json")) {
                throw new Error("Resposta inválida do servidor (HTML recebido em vez de JSON).");
            }

            const customers = await response.json();

            if (!Array.isArray(customers) || customers.length === 0) {
                crmTableBody.innerHTML = `
                    <tr>
                        <td colspan="4" class="p-6 text-center text-gray-500">
                            Nenhum cliente com histórico de pedidos encontrado.
                        </td>
                    </tr>
                `;
                return;
            }

            crmTableBody.innerHTML = ""; // Limpa loading

            customers.forEach((customer) => {
                crmTableBody.appendChild(createCrmRowElement(customer));
            });

            crmDataLoaded = true;

        } catch (error) {
            console.error("[CRM Error]", error);
            
            // Feedback visual na tabela em vez de alert/crash
            crmTableBody.innerHTML = `
                <tr>
                    <td colspan="4" class="p-6 text-center text-red-600 bg-red-50 rounded-lg border border-red-100">
                        <p class="font-bold mb-1">Erro ao carregar clientes</p>
                        <p class="text-sm opacity-90">${error.message}</p>
                        <button onclick="window.location.reload()" class="mt-3 text-xs bg-red-600 text-white px-3 py-1 rounded hover:bg-red-700">Recarregar Página</button>
                    </td>
                </tr>
            `;
        }
    }
  
    // 19. Criar Linha da Tabela de CRM
    function createCrmRowElement(customer) {
      const rowClone = crmRowTemplate.content.cloneNode(true)
      const row = rowClone.querySelector("tr")
      const formatCurrency = (value) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

      row.querySelector('[data-field="name"]').textContent = customer.name
      row.querySelector('[data-field="phone"]').textContent = customer.phone
      row.querySelector('[data-field="total_orders"]').textContent = customer.total_orders
      row.querySelector('[data-field="total_spent"]').textContent = formatCurrency(customer.total_spent)

      const whatsappBtn = row.querySelector('.crm-whatsapp-btn')
      const rescueBtn = row.querySelector('.crm-rescue-coupon-btn')
      if (whatsappBtn) {
        whatsappBtn.addEventListener('click', (e) => {
          e.preventDefault()
          const rawPhone = String(customer.phone || '').replace(/\D/g, '')
          if (!rawPhone) return
          const message = encodeURIComponent(`Olá${customer.name ? `, ${customer.name}` : ''}! Aqui é da ${currentStoreData.name}. Podemos te enviar uma promoção exclusiva?`) 
          const waUrl = `https://wa.me/55${rawPhone}?text=${message}`
          window.open(waUrl, '_blank')
        })
      }
      if (rescueBtn) {
        rescueBtn.addEventListener('click', async (e) => {
          e.preventDefault()
          try {
            const response = await fetch('/api/dashboard/coupons/rescue', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ customer_id: customer.id })
            })
            const data = await response.json()
            if (!response.ok) throw new Error(data.error || 'Erro ao criar cupom')
            const code = data.coupon && data.coupon.code ? data.coupon.code : ''
            const msgEl = document.getElementById('save-message')
            if (msgEl) {
              msgEl.textContent = `Cupom criado: ${code}`
              msgEl.className = 'bg-green-100 text-green-700 p-4 rounded-lg mb-6 text-center font-medium'
              msgEl.classList.remove('hidden')
              setTimeout(() => msgEl.classList.add('hidden'), 5000)
            }
            if (code) {
              const rawPhone = String(customer.phone || '').replace(/\D/g, '')
              const message = encodeURIComponent(`Olá${customer.name ? `, ${customer.name}` : ''}! Preparamos um cupom exclusivo para você: ${code}. Use hoje e ganhe desconto!`) 
              const waUrl = `https://wa.me/55${rawPhone}?text=${message}`
              window.open(waUrl, '_blank')
            }
          } catch (err) {
            const msgEl = document.getElementById('save-message')
            if (msgEl) {
              msgEl.textContent = err.message
              msgEl.className = 'bg-red-100 text-red-700 p-4 rounded-lg mb-6 text-center font-medium'
              msgEl.classList.remove('hidden')
              setTimeout(() => msgEl.classList.add('hidden'), 5000)
            }
          }
        })
      }

      return row
    }
  
    // --- FUNÇÕES DE RECEBIMENTO DE PEDIDOS (FASE 1) ---
  
    // Referências do DOM
    const newOrdersBadge = document.getElementById("new-orders-badge")
    const newOrdersLoading = document.getElementById("new-orders-loading")
    const newOrdersList = document.getElementById("new-orders-list")
    const newOrdersEmpty = document.getElementById("new-orders-empty")
    const refreshNewOrdersBtn = document.getElementById("refresh-new-orders-btn")
    const newOrderCardTemplate = document.getElementById("new-order-card-template")
    const orderDetailsModal = document.getElementById("order-details-modal")
    const closeOrderModal = document.getElementById("close-order-modal")
    const modalOrderId = document.getElementById("modal-order-id")
    const orderDetailsContent = document.getElementById("order-details-content")
  
    let pollingInterval = null
    let lastOrderIds = new Set() // Para detectar novos pedidos
    const notificationSound = null // Áudio de notificação
    let isNotificationPlaying = false
  
    // Cria o áudio de notificação (som simples usando Web Audio API)
    function createNotificationSound() {
      try {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)()
        const oscillator = audioContext.createOscillator()
        const gainNode = audioContext.createGain()
  
        oscillator.connect(gainNode)
        gainNode.connect(audioContext.destination)
  
        oscillator.frequency.value = 800
        oscillator.type = "sine"
  
        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime)
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5)
  
        oscillator.start(audioContext.currentTime)
        oscillator.stop(audioContext.currentTime + 0.5)
      } catch (e) {
        console.warn("Não foi possível criar som de notificação:", e)
      }
    }
  
    // Toca o som de notificação continuamente até que o usuário veja
    function playNotificationSound() {
      if (isNotificationPlaying) return
  
      isNotificationPlaying = true
      const playSound = () => {
        if (isNotificationPlaying) {
          createNotificationSound()
          setTimeout(playSound, 2000) // Toca a cada 2 segundos
        }
      }
      playSound()
    }
  
    function stopNotificationSound() {
      isNotificationPlaying = false
    }
  
    // Carrega pedidos novos
    async function loadNewOrders() {
      try {
        const response = await fetch("/api/dashboard/new-orders", { headers: ngrokHeaders() })
        if (!response.ok) throw new Error("Erro ao buscar pedidos novos")
  
        const orders = await response.json()
        const currentOrderIds = new Set(orders.map((o) => o.id))
  
        // Detecta novos pedidos
        const newOrders = orders.filter((o) => !lastOrderIds.has(o.id))
  
        // Armazena status anteriores para detectar mudanças
        if (!window.lastOrderStatuses) {
          window.lastOrderStatuses = new Map()
        }
  
        // Detecta mudanças de status (especialmente para "Pagamento Realizado")
        const statusChangedOrders = []
        orders.forEach((order) => {
          const lastStatus = window.lastOrderStatuses.get(order.id)
          if (lastStatus && lastStatus !== order.status) {
            // Status mudou
            if (order.status === "Pagamento Realizado") {
              statusChangedOrders.push(order)
            }
          }
          // Atualiza o status atual
          window.lastOrderStatuses.set(order.id, order.status)
        })
  
        // Toca som se houver novos pedidos ou se algum pedido mudou para "Pagamento Realizado"
        if ((newOrders.length > 0 && lastOrderIds.size > 0) || statusChangedOrders.length > 0) {
          playNotificationSound()
        }
  
        lastOrderIds = currentOrderIds
  
        // Atualiza badge
        if (orders.length > 0) {
          newOrdersBadge.textContent = orders.length
          newOrdersBadge.classList.remove("hidden")
        } else {
          newOrdersBadge.classList.add("hidden")
        }
  
        // Renderiza pedidos
        if (orders.length === 0) {
          newOrdersLoading.classList.add("hidden")
          newOrdersList.classList.add("hidden")
          newOrdersEmpty.classList.remove("hidden")
        } else {
          newOrdersLoading.classList.add("hidden")
          newOrdersEmpty.classList.add("hidden")
          newOrdersList.classList.remove("hidden")
          newOrdersList.innerHTML = ""
  
          orders.forEach((order) => {
            const card = createNewOrderCard(order)
            newOrdersList.appendChild(card)
          })
        }
      } catch (error) {
        console.error("Erro ao carregar pedidos novos:", error)
      }
    }
  
    // Normaliza número de telefone (adiciona 55 se não começar com 55)
    function normalizePhoneNumber(phone) {
      if (!phone) return null
      // Remove todos os caracteres não numéricos
      let cleanPhone = phone.replace(/\D/g, "")
      // Se não começar com 55, adiciona
      if (!cleanPhone.startsWith("55")) {
        cleanPhone = "55" + cleanPhone
      }
      return cleanPhone
    }
  
    // Gera mensagem para WhatsApp baseada no status (textos humanizados)
    function generateMessage(status, orderId, storeSlug) {
      const baseUrl = window.location.origin // URL base da loja
      let message = ""
  
      switch (status) {
        case "Aguardando Pagamento":
          message = `Olá! 👋 Sua comanda (${orderId}) foi criada e está aguardando o pagamento. Por favor, finalize o pagamento para que possamos começar a preparar seu pedido! 💳`
          break
        case "Pagamento Realizado":
          message = `Ótimas notícias! 🎉 O pagamento da sua comanda (${orderId}) foi confirmado! Agora vamos começar a preparar seu pedido. Em breve estará pronto! 👨‍🍳`
          break
        case "Pagamento Cancelado":
          message = `Olá, precisamos informar que o pagamento da sua comanda (${orderId}) foi cancelado ou expirou. Se tiver alguma dúvida, entre em contato conosco.`
          break
        case "Em Preparo":
        case "processed":
          message = `Oi! 👋 Sua comanda (${orderId}) foi confirmada e já está sendo preparada! 👨‍🍳 Em breve estará pronto!`
          break
        case "Saiu para Entrega":
        case "delivery":
          message = `Ótimas notícias! 🎉 Sua comanda (${orderId}) saiu para entrega e logo estará aí! 🛵 Fique de olho!`
          break
        case "Concluído":
        case "completed":
          message = `Sua comanda (${orderId}) foi finalizada! ✅ Esperamos que tenha gostado! \n\nQue tal nos contar como foi sua experiência? Clique no link abaixo para avaliar:\n${baseUrl}/${storeSlug}/avaliar?pedido=${orderId}`
          break
        case "Pronto para Retirada":
          message = `Oi! 😊 Sua comanda (${orderId}) está pronta para retirada! Pode vir buscar quando quiser!`
          break
        case "Cancelado":
        case "canceled":
          message = `Olá, precisamos informar que seu pedido (${orderId}) foi recusado. Se tiver alguma dúvida, entre em contato conosco.`
          break
        default:
          message = `Olá! Sua comanda (${orderId}) teve uma atualização. Status: ${status}`
      }
  
      return message
    }
  
    // Cria um card de pedido novo
    function createNewOrderCard(order) {
      const cardClone = newOrderCardTemplate.content.cloneNode(true)
      const card = cardClone.querySelector(".new-order-card")
  
      card.dataset.orderId = order.id
      card.querySelector('[data-field="customer_name"]').textContent = order.customer_info?.name || "Cliente"
      card.querySelector('[data-field="created_at"]').textContent = formatBRDateTime(order.created_at)
      card.querySelector('[data-field="total"]').textContent = `R$ ${order.total.toFixed(2).replace(".", ",")}`
  
      // Aplica cores baseadas no status (Fase 4)
      const status = order.status
      if (status === "Aguardando Pagamento") {
        card.classList.add("border-orange-500", "bg-orange-50")
      } else if (status === "Pagamento Realizado") {
        card.classList.add("border-green-500", "bg-green-50")
      } else if (status === "Pagamento Cancelado") {
        card.classList.add("border-red-500", "bg-red-50")
      }
  
      // Atualiza badge de status
      const statusBadge = card.querySelector("span")
      if (statusBadge) {
        if (status === "Aguardando Pagamento") {
          statusBadge.textContent = "AGUARDANDO PAGAMENTO"
          statusBadge.className = "bg-orange-100 text-orange-800 text-xs font-bold px-3 py-1 rounded-full"
        } else if (status === "Pagamento Realizado") {
          statusBadge.textContent = "PAGAMENTO REALIZADO"
          statusBadge.className = "bg-green-100 text-green-800 text-xs font-bold px-3 py-1 rounded-full"
        } else if (status === "Pagamento Cancelado") {
          statusBadge.textContent = "CANCELADO"
          statusBadge.className = "bg-red-100 text-red-800 text-xs font-bold px-3 py-1 rounded-full"
        }
      }
  
      // Lista de itens
      const itemsList = card.querySelector('[data-field="items_list"]')
      itemsList.innerHTML = ""
      if (Array.isArray(order.items_info) && order.items_info.length > 0) {
        order.items_info.forEach((item) => {
          const li = document.createElement("li")
          li.textContent = `${item.quantity}x ${item.name}${item.observations ? ` (${item.observations})` : ""}`
          itemsList.appendChild(li)
        })
      }
  
      // Botão de aceitar pedido
      const acceptBtn = card.querySelector(".accept-order-btn")
      if (acceptBtn) {
        acceptBtn.addEventListener("click", (e) => {
          e.stopPropagation()
          acceptOrder(order.id, order)
        })
      }
  
      // Botão de recusar pedido
      const rejectBtn = card.querySelector(".reject-order-btn")
      if (rejectBtn) {
        rejectBtn.addEventListener("click", (e) => {
          e.stopPropagation()
          if (confirm("Tem certeza que deseja recusar este pedido?")) {
            rejectOrder(order.id, order)
          }
        })
      }
  
      // Botão de notificação WhatsApp
      const notifyBtn = card.querySelector(".notify-customer")
      const customerPhone = order.customer_info?.whatsapp
  
      if (!customerPhone) {
        if (notifyBtn) {
          notifyBtn.disabled = true
          notifyBtn.classList.add("opacity-50", "cursor-not-allowed")
          notifyBtn.title = "Número de telefone não disponível"
        }
      } else {
        if (notifyBtn) {
          notifyBtn.addEventListener("click", (e) => {
            e.stopPropagation()
            const message = generateMessage(order.status, order.id, currentStoreData.slug)
            const encodedMessage = encodeURIComponent(message)
            // Normaliza o telefone (adiciona 55 se necessário)
            const normalizedPhone = normalizePhoneNumber(customerPhone)
            if (normalizedPhone) {
              window.open(`https://wa.me/${normalizedPhone}?text=${encodedMessage}`, "_blank")
            }
          })
        }
      }
  
      // Evento de clique para ver detalhes
      const viewDetailsBtn = card.querySelector(".view-order-details")
      if (viewDetailsBtn) {
        viewDetailsBtn.addEventListener("click", (e) => {
          e.stopPropagation()
          showOrderDetails(order.id)
        })
      }
  
      return card
    }
  
    // Função para aceitar pedido
    async function acceptOrder(orderId, order) {
      try {
        // Determina o novo status baseado no status atual
        let newStatus = "Pagamento Realizado"
        if (order.status === "Aguardando Pagamento" || order.status === "pending") {
          newStatus = "Pagamento Realizado"
        } else if (order.status === "Pagamento Realizado") {
          newStatus = "Em Preparo"
        }
  
        // Atualiza o status do pedido
        const response = await fetch(`/api/dashboard/orders/${orderId}/status`, {
          method: "PATCH",
          headers: { ...ngrokHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ status: newStatus }),
        })
  
        if (!response.ok) {
          const data = await response.json()
          throw new Error(data.error || "Erro ao aceitar pedido")
        }
  
        // Envia mensagem WhatsApp automática
        const customerPhone = order.customer_info?.whatsapp
        if (customerPhone) {
          const message =
            newStatus === "Pagamento Realizado"
              ? `Olá! 👋 Seu pedido #${orderId} foi aceito e o pagamento foi confirmado! Agora vamos começar a preparar seu pedido. Em breve estará pronto! 👨‍🍳`
              : `Olá! 👋 Seu pedido #${orderId} foi aceito e já está sendo preparado! 👨‍🍳 Em breve estará pronto!`
  
          const encodedMessage = encodeURIComponent(message)
          const normalizedPhone = normalizePhoneNumber(customerPhone)
          if (normalizedPhone) {
            window.open(`https://wa.me/${normalizedPhone}?text=${encodedMessage}`, "_blank")
          }
        }
  
        const cardEl = document.querySelector(`.new-order-card[data-order-id="${orderId}"]`)
        if (cardEl) cardEl.remove()
        if (newOrdersBadge) {
          const current = parseInt(newOrdersBadge.textContent || "0", 10)
          const next = Math.max(0, current - 1)
          if (next > 0) {
            newOrdersBadge.textContent = String(next)
            newOrdersBadge.classList.remove("hidden")
          } else {
            newOrdersBadge.classList.add("hidden")
          }
        }
        loadNewOrders()
        if (typeof showSaveMessage === "function") {
          showSaveMessage(`Pedido #${orderId} aceito com sucesso!`, "success")
        }
      } catch (error) {
        console.error("Erro ao aceitar pedido:", error)
        alert("Erro ao aceitar pedido: " + error.message)
      }
    }
  
    // Função para recusar pedido
    async function rejectOrder(orderId, order) {
      try {
        // Atualiza o status do pedido para cancelado
        const response = await fetch(`/api/dashboard/orders/${orderId}/status`, {
          method: "PATCH",
          headers: { ...ngrokHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ status: "canceled" }),
        })
  
        if (!response.ok) {
          const data = await response.json()
          throw new Error(data.error || "Erro ao recusar pedido")
        }
  
        // Envia mensagem WhatsApp automática (opcional)
        const customerPhone = order.customer_info?.whatsapp
        if (customerPhone) {
          const message = `Olá, precisamos informar que seu pedido #${orderId} foi recusado. Se tiver alguma dúvida, entre em contato conosco.`
          const encodedMessage = encodeURIComponent(message)
          const normalizedPhone = normalizePhoneNumber(customerPhone)
          if (normalizedPhone) {
            // Abre WhatsApp mas não força envio (usuário pode cancelar)
            window.open(`https://wa.me/${normalizedPhone}?text=${encodedMessage}`, "_blank")
          }
        }
  
        const cardEl = document.querySelector(`.new-order-card[data-order-id="${orderId}"]`)
        if (cardEl) cardEl.remove()
        if (newOrdersBadge) {
          const current = parseInt(newOrdersBadge.textContent || "0", 10)
          const next = Math.max(0, current - 1)
          if (next > 0) {
            newOrdersBadge.textContent = String(next)
            newOrdersBadge.classList.remove("hidden")
          } else {
            newOrdersBadge.classList.add("hidden")
          }
        }
        loadNewOrders()
        if (typeof showSaveMessage === "function") {
          showSaveMessage(`Pedido #${orderId} recusado.`, "success")
        }
      } catch (error) {
        console.error("Erro ao recusar pedido:", error)
        alert("Erro ao recusar pedido: " + error.message)
      }
    }
  
    // Mostra detalhes do pedido
    async function showOrderDetails(orderId) {
      try {
        const response = await fetch(`/api/dashboard/order/${orderId}`)
        if (!response.ok) throw new Error("Erro ao carregar detalhes")
  
        const order = await response.json()
  
        modalOrderId.textContent = order.id
  
        // Para o som quando o usuário vê o pedido
        stopNotificationSound()
  
        // Remove o pedido da lista de novos (atualiza a lista)
        loadNewOrders()
  
        // Renderiza detalhes
        const customerPhone = order.customer_info?.whatsapp
        const notifyButtonHtml = customerPhone
          ? `<button id="notify-from-modal" class="bg-green-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-green-700 flex items-center gap-2">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                      </svg>
                      Notificar Cliente
                  </button>`
          : `<button disabled class="bg-gray-400 text-white px-4 py-2 rounded-lg font-medium opacity-50 cursor-not-allowed">
                      Telefone não disponível
                  </button>`
  
        orderDetailsContent.innerHTML = `
                  <div class="space-y-4">
                      <div>
                          <h3 class="font-bold text-gray-900 mb-2">Cliente</h3>
                          <p class="text-gray-700">${order.customer_info && order.customer_info.name ? order.customer_info.name : "N/A"}</p>
                          <p class="text-gray-600 text-sm">${order.customer_info?.whatsapp || "N/A"}</p>
                          ${order.customer_info?.address ? `<p class="text-gray-600 text-sm">${order.customer_info.address}</p>` : ""}
                          ${order.customer_info?.neighborhood ? `<p class="text-gray-600 text-sm">${order.customer_info.neighborhood}</p>` : ""}
                      </div>
                      
                      <div>
                          <h3 class="font-bold text-gray-900 mb-2">Itens do Pedido</h3>
                          <ul class="space-y-2">
                              ${(Array.isArray(order.items_info) ? order.items_info : []) // <--- CORREÇÃO AQUI
                                .map(
                                  (item) => `
                                  <li class="flex justify-between items-start border-b pb-2">
                                      <div>
                                          <p class="font-medium">${item.quantity}x ${item.name}</p>
                                          ${item.observations ? `<p class="text-sm text-gray-500">Obs: ${item.observations}</p>` : ""}
                                      </div>
                                      <p class="font-bold text-red-600">R$ ${(item.price * item.quantity).toFixed(2).replace(".", ",")}</p>
                                  </li>
                              `,
                                )
                                .join("")}
                          </ul>
                      </div>
                      
                      <div>
                          <h3 class="font-bold text-gray-900 mb-2">Pagamento</h3>
                          <p class="text-gray-700">${order.payment_info?.method || "N/A"}</p>
                          ${order.payment_info?.needs_change ? `<p class="text-gray-600 text-sm">Troco para: R$ ${order.payment_info.change_for || "N/A"}</p>` : ""}
                      </div>
                      
                      <div class="pt-4 border-t">
                          <div class="flex justify-between items-center mb-4">
                              <span class="text-lg font-bold">Total:</span>
                              <span class="text-2xl font-bold text-red-600">R$ ${order.total.toFixed(2).replace(".", ",")}</span>
                          </div>
                          ${notifyButtonHtml}
                      </div>
                  </div>
              `
  
        // Adiciona evento ao botão de notificação no modal
        const notifyFromModal = document.getElementById("notify-from-modal")
        if (notifyFromModal && customerPhone) {
          notifyFromModal.addEventListener("click", () => {
            const message = generateMessage(order.status, order.id, currentStoreData.slug)
            const encodedMessage = encodeURIComponent(message)
            // Normaliza o telefone (adiciona 55 se necessário)
            const normalizedPhone = normalizePhoneNumber(customerPhone)
            if (normalizedPhone) {
              window.open(`https://wa.me/${normalizedPhone}?text=${encodedMessage}`, "_blank")
            }
          })
        }
  
        orderDetailsModal.classList.remove("hidden")
      } catch (error) {
        console.error("Erro ao carregar detalhes:", error)
        alert("Erro ao carregar detalhes do pedido")
      }
    }
  
    // Fecha modal de detalhes
    closeOrderModal.addEventListener("click", () => {
      orderDetailsModal.classList.add("hidden")
    })
  
    orderDetailsModal.addEventListener("click", (e) => {
      if (e.target === orderDetailsModal) {
        orderDetailsModal.classList.add("hidden")
      }
    })
  
    // Botão de atualizar manualmente
    refreshNewOrdersBtn.addEventListener("click", () => {
      loadNewOrders()
    })
  
    // Inicia polling quando as abas são abertas
    mainNavTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        if (tab.id === "nav-tab-new-orders") {
          // Inicia polling se ainda não estiver ativo
          if (!pollingInterval) {
            loadNewOrders() // Carrega imediatamente
            pollingInterval = setInterval(loadNewOrders, 10000) // A cada 10 segundos (reduzido de 30s)
          }
          // Para o polling de pedidos se estiver ativo
          if (ordersPollingInterval) {
            clearInterval(ordersPollingInterval)
            ordersPollingInterval = null
          }
        } else if (tab.id === "nav-tab-orders") {
          // Carrega pedidos imediatamente ao abrir a aba
          loadOrders()
          // Para o polling de novos pedidos se estiver ativo
          if (pollingInterval) {
            clearInterval(pollingInterval)
            pollingInterval = null
          }
          // Polling automático será controlado pelo toggle (desligado por padrão)
        } else if (tab.id === "nav-tab-evaluations") {
          // Carrega avaliações quando a aba é aberta
          loadAdminEvaluations()
          // Para os pollings se estiverem ativos
          if (pollingInterval) {
            clearInterval(pollingInterval)
            pollingInterval = null
          }
          // Para o polling de pedidos apenas se não estiver no modo automático
          const autoRefreshToggleCheck = document.getElementById("auto-refresh-toggle")
          if (ordersPollingInterval && (!autoRefreshToggleCheck || !autoRefreshToggleCheck.checked)) {
            clearInterval(ordersPollingInterval)
            ordersPollingInterval = null
          }
        } else {
          // Para o som quando sai da aba
          stopNotificationSound()
          // Para os pollings se estiverem ativos
          if (pollingInterval) {
            clearInterval(pollingInterval)
            pollingInterval = null
          }
          // Para o polling de pedidos apenas se não estiver no modo automático
          const autoRefreshToggleCheck = document.getElementById("auto-refresh-toggle")
          if (ordersPollingInterval && (!autoRefreshToggleCheck || !autoRefreshToggleCheck.checked)) {
            clearInterval(ordersPollingInterval)
            ordersPollingInterval = null
          }
        }
      })
    })
  
    // --- FUNÇÕES DE AVALIAÇÕES (FASE 3) ---
  
    // Referências do DOM
    const evaluationsLoading = document.getElementById("evaluations-loading")
    const evaluationsTableBody = document.getElementById("evaluations-table-body")
    const evaluationRowTemplate = document.getElementById("evaluation-row-template")
    const statsAvgRating = document.getElementById("stats-avg-rating")
    const statsTotalEvaluations = document.getElementById("stats-total-evaluations")
    const statsVisibleEvaluations = document.getElementById("stats-visible-evaluations")
  
    // Carrega avaliações do admin
    async function loadAdminEvaluations() {
      evaluationsLoading.textContent = "Carregando avaliações..."
      evaluationsLoading.style.display = "table-cell"
      evaluationsTableBody.innerHTML = ""
      evaluationsTableBody.appendChild(evaluationsLoading)
  
      try {
        const response = await fetch("/api/admin/evaluations")
        if (!response.ok) throw new Error("Erro ao buscar avaliações")
  
        const data = await response.json()
  
        // Atualiza estatísticas
        statsAvgRating.textContent = data.statistics.average_rating.toFixed(1)
        statsTotalEvaluations.textContent = data.statistics.total_evaluations
        statsVisibleEvaluations.textContent = data.statistics.visible_evaluations
  
        if (data.evaluations.length === 0) {
          evaluationsLoading.textContent = "Nenhuma avaliação encontrada."
          return
        }
  
        evaluationsLoading.style.display = "none"
  
        // Renderiza avaliações
        data.evaluations.forEach((evaluation) => {
          const row = createEvaluationRow(evaluation)
          evaluationsTableBody.appendChild(row)
        })
      } catch (error) {
        console.error("Erro ao carregar avaliações:", error)
        evaluationsLoading.textContent = "Falha ao carregar avaliações."
      }
    }
  
    // Cria uma linha da tabela de avaliações
  function createEvaluationRow(evaluation) {
    const rowClone = evaluationRowTemplate.content.cloneNode(true)
    const row = rowClone.querySelector("tr")
  
      row.querySelector('[data-field="order_id"]').textContent = `#${evaluation.order_id}`
      row.querySelector('[data-field="customer_name"]').textContent = evaluation.customer_name || "N/A"
      row.querySelector('[data-field="created_at"]').textContent = evaluation.created_at
  
      // Renderiza estrelas
      const starsContainer = row.querySelector('[data-field="rating-stars"]')
      starsContainer.innerHTML = ""
      for (let i = 1; i <= 5; i++) {
        const star = document.createElement("svg")
        star.className = "w-4 h-4"
        star.setAttribute("fill", "currentColor")
        star.setAttribute("viewBox", "0 0 20 20")
        star.classList.add(i <= evaluation.rating ? "text-yellow-400" : "text-gray-300")
        star.innerHTML =
          '<path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />'
        starsContainer.appendChild(star)
      }
  
    const commentCell = row.querySelector('[data-field="comment"]')
    commentCell.textContent = evaluation.comment ? evaluation.comment : "Sem comentário"
    if (!evaluation.comment) commentCell.classList.add("text-gray-400", "italic")
    const actionsCellButton = row.querySelector('.reply-evaluation-btn')
    if (actionsCellButton) {
      actionsCellButton.addEventListener('click', (e) => {
        e.preventDefault()
        const modal = document.getElementById('evaluation-reply-modal')
        const form = document.getElementById('evaluation-reply-form')
        const idInput = document.getElementById('evaluation-reply-id')
        const textInput = document.getElementById('evaluation-reply-text')
        const closeBtn = document.getElementById('close-evaluation-reply-modal')
        const cancelBtn = document.getElementById('cancel-evaluation-reply-btn')
        if (!modal || !form || !idInput || !textInput) return
        idInput.value = evaluation.id
        textInput.value = evaluation.reply || ''
        modal.classList.remove('hidden')
        const onClose = () => modal.classList.add('hidden')
        if (closeBtn) closeBtn.onclick = onClose
        if (cancelBtn) cancelBtn.onclick = onClose
        form.onsubmit = async (ev) => {
          ev.preventDefault()
          const reply = textInput.value.trim()
          try {
            const res = await fetch(`/api/admin/evaluations/${idInput.value}/reply`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', ...ngrokHeaders() },
              body: JSON.stringify({ reply })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Erro ao responder avaliação')
            showSaveMessage('Resposta salva com sucesso!')
            modal.classList.add('hidden')
          } catch (err) {
            showSaveMessage(err.message || 'Erro ao salvar resposta', 'error')
          }
        }
      })
    }
  
      // Tempo de entrega
      const deliveryTimeCell = row.querySelector('[data-field="delivery_time"]')
      if (evaluation.delivery_time_minutes !== null && evaluation.delivery_time_minutes !== undefined) {
        const hours = Math.floor(evaluation.delivery_time_minutes / 60)
        const minutes = evaluation.delivery_time_minutes % 60
        if (hours > 0) {
          deliveryTimeCell.textContent = `${hours}h ${minutes}min`
        } else {
          deliveryTimeCell.textContent = `${minutes}min`
  }
      } else {
        deliveryTimeCell.textContent = "-"
      }
  
      // Status badge
      const statusBadge = row.querySelector('[data-field="status-badge"]')
      if (evaluation.is_visible) {
        statusBadge.textContent = "Visível"
        statusBadge.classList.add("bg-green-100", "text-green-800")
      } else {
        statusBadge.textContent = "Oculta"
        statusBadge.classList.add("bg-gray-100", "text-gray-800")
      }
  
      return row
    }
  
    // --- FUNÇÕES DE CONFIGURAÇÕES DE PAGAMENTO (FASE 4) ---
  
    // Referências do DOM
    const paymentSettingsForm = document.getElementById("payment-settings-form")
    const mpEnabledCheckbox = document.getElementById("mp-enabled")
    const mpModeSelect = document.getElementById("mp-mode")
    const mpTestPublicKeyInput = document.getElementById("mp-test-public-key")
    const mpTestAccessTokenInput = document.getElementById("mp-test-access-token")
    const mpProdPublicKeyInput = document.getElementById("mp-prod-public-key")
    const mpProdAccessTokenInput = document.getElementById("mp-prod-access-token")
    const toggleTestTokenVisibility = document.getElementById("toggle-test-token-visibility")
    const toggleProdTokenVisibility = document.getElementById("toggle-prod-token-visibility")
    const eyeTestIcon = document.getElementById("eye-test-icon")
    const eyeOffTestIcon = document.getElementById("eye-off-test-icon")
    const eyeProdIcon = document.getElementById("eye-prod-icon")
    const eyeOffProdIcon = document.getElementById("eye-off-prod-icon")
    const paymentSettingsMessage = document.getElementById("payment-settings-message")
  
    // Toggle de visibilidade do token de teste
    if (toggleTestTokenVisibility) {
      toggleTestTokenVisibility.addEventListener("click", () => {
        const isPassword = mpTestAccessTokenInput.type === "password"
        mpTestAccessTokenInput.type = isPassword ? "text" : "password"
        eyeTestIcon.classList.toggle("hidden", !isPassword)
        eyeOffTestIcon.classList.toggle("hidden", isPassword)
      })
    }
  
    // Toggle de visibilidade do token de produção
    if (toggleProdTokenVisibility) {
      toggleProdTokenVisibility.addEventListener("click", () => {
        const isPassword = mpProdAccessTokenInput.type === "password"
        mpProdAccessTokenInput.type = isPassword ? "text" : "password"
        eyeProdIcon.classList.toggle("hidden", !isPassword)
        eyeOffProdIcon.classList.toggle("hidden", isPassword)
      })
    }
  
    // Carrega configurações de pagamento
    async function loadPaymentSettings() {
      try {
        const response = await fetch("/api/dashboard/payment-settings")
        if (!response.ok) throw new Error("Erro ao carregar configurações")

        const data = await response.json()

        if (mpEnabledCheckbox) mpEnabledCheckbox.checked = !!data.mp_enabled
        if (document.getElementById("mp-mode-test-toggle")) {
          document.getElementById("mp-mode-test-toggle").checked = (data.mp_mode || "test") === "test"
        }
        if (mpModeSelect) mpModeSelect.value = data.mp_mode || "test"
        if (mpTestPublicKeyInput) mpTestPublicKeyInput.value = data.mp_test_public_key || ""
        if (mpProdPublicKeyInput) mpProdPublicKeyInput.value = data.mp_prod_public_key || ""

        // Se os tokens já estão configurados, mostra placeholder
        if (data.mp_test_access_token_set && mpTestAccessTokenInput) {
          mpTestAccessTokenInput.placeholder = "•••••••••••• (já configurado)"
        }
        if (data.mp_prod_access_token_set && mpProdAccessTokenInput) {
          mpProdAccessTokenInput.placeholder = "•••••••••••• (já configurado)"
        }
      } catch (error) {
        console.error("Erro ao carregar configurações de pagamento:", error)
      }
    }
  
    // Salva configurações de pagamento
    if (paymentSettingsForm) {
      paymentSettingsForm.addEventListener("submit", async (e) => {
        e.preventDefault()
  
        const saveBtn = document.getElementById("save-payment-settings-btn")
        saveBtn.disabled = true
        saveBtn.textContent = "Salvando..."
  
        try {
          const mode = document.getElementById("mp-mode-test-toggle") ? (document.getElementById("mp-mode-test-toggle").checked ? "test" : "production") : (mpModeSelect ? mpModeSelect.value : "test")
          const data = {
            mp_enabled: mpEnabledCheckbox ? !!mpEnabledCheckbox.checked : false,
            mp_mode: mode,
            mp_test_public_key: mpTestPublicKeyInput ? mpTestPublicKeyInput.value.trim() : undefined,
            mp_test_access_token: mpTestAccessTokenInput ? mpTestAccessTokenInput.value.trim() || undefined : undefined,
            mp_prod_public_key: mpProdPublicKeyInput ? mpProdPublicKeyInput.value.trim() : undefined,
            mp_prod_access_token: mpProdAccessTokenInput ? mpProdAccessTokenInput.value.trim() || undefined : undefined,
          }
  
          const response = await fetch("/api/dashboard/payment-settings", {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(data),
          })
  
          const result = await response.json()
  
          if (!response.ok) {
            throw new Error(result.error || "Erro ao salvar configurações")
          }
  
          // Mostra mensagem de sucesso
          paymentSettingsMessage.className = "mt-4 p-4 rounded-lg bg-green-100 text-green-700"
          paymentSettingsMessage.textContent = result.message || "Configurações salvas com sucesso!"
          paymentSettingsMessage.classList.remove("hidden")
  
          // Se os tokens foram salvos, limpa os campos e atualiza placeholders
          if (result.settings && result.settings.mp_test_access_token_set) {
            mpTestAccessTokenInput.value = ""
            mpTestAccessTokenInput.placeholder = "•••••••••••• (já configurado)"
          }
          if (result.settings && result.settings.mp_prod_access_token_set) {
            mpProdAccessTokenInput.value = ""
            mpProdAccessTokenInput.placeholder = "•••••••••••• (já configurado)"
          }
  
          setTimeout(() => {
            paymentSettingsMessage.classList.add("hidden")
          }, 5000)
        } catch (error) {
          paymentSettingsMessage.className = "mt-4 p-4 rounded-lg bg-red-100 text-red-700"
          paymentSettingsMessage.textContent = error.message || "Erro ao salvar configurações"
          paymentSettingsMessage.classList.remove("hidden")
        } finally {
          saveBtn.disabled = false
          saveBtn.textContent = "Salvar Configurações"
        }
      })
    }
  
    // Carrega configurações quando a aba de pagamentos é aberta
    mainNavTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        if (tab.id === "nav-tab-payments") {
          loadPaymentSettings()
        } else if (tab.id === "nav-tab-coupons") {
          loadCoupons()
        }
      })
    })
  
    // --- FUNÇÕES DE CUPONS (FASE 5) ---
  
    // Carregar Cupons
    async function loadCoupons() {
      const couponsLoading = document.getElementById("coupons-loading")
      const couponsList = document.getElementById("coupons-list")
      const couponsEmpty = document.getElementById("coupons-empty")
  
      if (!couponsLoading || !couponsList || !couponsEmpty) return
  
      couponsLoading.classList.remove("hidden")
      couponsList.innerHTML = ""
      couponsEmpty.classList.add("hidden")
  
      try {
        const response = await fetch("/api/dashboard/coupons")
        if (!response.ok) {
          if (response.status === 403) {
            couponsLoading.textContent = "Recurso exclusivo do Plano Premium"
          } else {
            throw new Error("Erro ao carregar cupons")
          }
          return
        }
  
        const coupons = await response.json()
  
        couponsLoading.classList.add("hidden")
  
        if (coupons.length === 0) {
          couponsEmpty.classList.remove("hidden")
          updateCouponsStats([])
          return
        }
  
        // Renderiza cupons
        coupons.forEach((coupon) => {
          const couponCard = createCouponCard(coupon)
          couponsList.appendChild(couponCard)
        })
  
        updateCouponsStats(coupons)
      } catch (error) {
        console.error("Erro ao carregar cupons:", error)
        couponsLoading.textContent = "Erro ao carregar cupons. Tente novamente."
      }
    }
  
    // Criar Card de Cupom
    function createCouponCard(coupon) {
      const card = document.createElement("div")
      card.className = "bg-white border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow"
      card.setAttribute("data-coupon-id", coupon.id)
  
      const discountText =
        coupon.type === "percent" ? `${coupon.value}% OFF` : `R$ ${coupon.value.toFixed(2).replace(".", ",")} OFF`
  
      const limitText = coupon.use_limit
        ? `${coupon.use_count} / ${coupon.use_limit} usos`
        : `${coupon.use_count} usos (ilimitado)`
  
      const statusBadge = coupon.is_active
        ? '<span class="bg-green-100 text-green-800 text-xs font-bold px-2 py-1 rounded-full">Ativo</span>'
        : '<span class="bg-gray-100 text-gray-800 text-xs font-bold px-2 py-1 rounded-full">Inativo</span>'
  
      card.innerHTML = `
              <div class="flex justify-between items-start mb-3">
                  <div>
                      <div class="flex items-center gap-2 mb-1">
                          <h4 class="text-lg font-bold text-gray-900">${coupon.code}</h4>
                          ${statusBadge}
                      </div>
                      <p class="text-2xl font-bold text-red-600">${discountText}</p>
                  </div>
                  <div class="flex gap-2">
                      <button class="toggle-coupon-btn bg-gray-200 text-gray-700 px-3 py-1 rounded-lg text-sm font-medium hover:bg-gray-300"
                              data-coupon-id="${coupon.id}"
                              data-active="${coupon.is_active}">
                          ${coupon.is_active ? "Desativar" : "Ativar"}
                      </button>
                      <button class="delete-coupon-btn bg-red-100 text-red-600 px-3 py-1 rounded-lg text-sm font-medium hover:bg-red-200"
                              data-coupon-id="${coupon.id}">
                          Excluir
                      </button>
                  </div>
              </div>
              <div class="flex justify-between items-center text-sm text-gray-600 pt-3 border-t border-gray-200">
                  <span>${limitText}</span>
                  <span>Criado em: ${coupon.created_at || "N/A"}</span>
              </div>
          `
  
      // Event listeners
      const deleteBtn = card.querySelector(".delete-coupon-btn")
      deleteBtn.addEventListener("click", () => deleteCoupon(coupon.id))
  
      const toggleBtn = card.querySelector(".toggle-coupon-btn")
      toggleBtn.addEventListener("click", () => toggleCoupon(coupon.id, !coupon.is_active))
  
      return card
    }
  
    // Criar Cupom
    const couponForm = document.getElementById("coupon-form")
    if (couponForm) {
      couponForm.addEventListener("submit", async (e) => {
        e.preventDefault()
  
        const codeInput = document.getElementById("coupon-code")
        const typeInput = document.getElementById("coupon-type")
        const valueInput = document.getElementById("coupon-value")
        const limitInput = document.getElementById("coupon-limit")
        const submitBtn = couponForm.querySelector('button[type="submit"]')
  
        const code = codeInput.value.trim().toUpperCase()
        const type = typeInput.value
        const value = Number.parseFloat(valueInput.value)
        const limit = limitInput.value ? Number.parseInt(limitInput.value) : null
  
        // Validações
        if (!code || code.length > 20) {
          alert("Código inválido. Máximo 20 caracteres.")
          return
        }
  
        if (!value || value <= 0) {
          alert("Valor deve ser maior que zero.")
          return
        }
  
        if (type === "percent" && value > 100) {
          alert("Porcentagem não pode ser maior que 100%.")
          return
        }
  
        if (limit && limit < 1) {
          alert("Limite de uso deve ser maior que zero.")
          return
        }
  
        submitBtn.disabled = true
        submitBtn.textContent = "Criando..."
  
        try {
          const response = await fetch("/api/dashboard/coupons", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              code,
              type,
              value,
              use_limit: limit,
            }),
          })
  
          const data = await response.json()
  
          if (!response.ok) {
            throw new Error(data.error || "Erro ao criar cupom")
          }
  
          // Limpa formulário
          couponForm.reset()
          document.getElementById("coupon-value-hint").textContent = "Valor em porcentagem (0-100) ou valor fixo em R$"
  
          // Recarrega lista
          loadCoupons()
  
          // Mensagem de sucesso
          const saveMessage = document.getElementById("save-message")
          if (saveMessage) {
            saveMessage.textContent = "Cupom criado com sucesso!"
            saveMessage.classList.remove("hidden")
            setTimeout(() => saveMessage.classList.add("hidden"), 3000)
          }
        } catch (error) {
          console.error("Erro ao criar cupom:", error)
          alert(error.message || "Erro ao criar cupom. Tente novamente.")
        } finally {
          submitBtn.disabled = false
          submitBtn.textContent = "Criar Cupom"
        }
      })
  
      // Atualiza hint quando tipo muda
      const typeInput = document.getElementById("coupon-type")
      const valueHint = document.getElementById("coupon-value-hint")
      if (typeInput && valueHint) {
        typeInput.addEventListener("change", (e) => {
          if (e.target.value === "percent") {
            valueHint.textContent = "Valor em porcentagem (0-100)"
          } else {
            valueHint.textContent = "Valor fixo em R$"
          }
        })
      }
    }
  
    // Deletar Cupom
    async function deleteCoupon(couponId) {
      if (!confirm("Tem certeza que deseja excluir este cupom?")) {
        return
      }
  
      try {
        const response = await fetch(`/api/dashboard/coupons/${couponId}`, {
          method: "DELETE",
        })
  
        const data = await response.json()
  
        if (!response.ok) {
          throw new Error(data.error || "Erro ao deletar cupom")
        }
  
        // Recarrega lista
        loadCoupons()
  
        // Mensagem de sucesso
        const saveMessage = document.getElementById("save-message")
        if (saveMessage) {
          saveMessage.textContent = "Cupom excluído com sucesso!"
          saveMessage.classList.remove("hidden")
          setTimeout(() => saveMessage.classList.add("hidden"), 3000)
        }
      } catch (error) {
        console.error("Erro ao deletar cupom:", error)
        alert(error.message || "Erro ao deletar cupom. Tente novamente.")
      }
    }
  
    // Alternar Status do Cupom (Ativar/Desativar)
    async function toggleCoupon(couponId, newStatus) {
      try {
        const response = await fetch(`/api/dashboard/coupons/${couponId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: newStatus }),
        })
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || "Erro ao atualizar status do cupom")
        }
        loadCoupons()
        const saveMessage = document.getElementById("save-message")
        if (saveMessage) {
          saveMessage.textContent = newStatus ? "Cupom ativado com sucesso!" : "Cupom desativado com sucesso!"
          saveMessage.classList.remove("hidden")
          setTimeout(() => saveMessage.classList.add("hidden"), 3000)
        }
      } catch (error) {
        console.error("Erro ao alternar status do cupom:", error)
        alert(error.message || "Erro ao alternar status do cupom. Tente novamente.")
      }
    }
  
    // Atualizar Estatísticas de Cupons
    function updateCouponsStats(coupons) {
      const totalCoupons = document.getElementById("stats-total-coupons")
      const activeCoupons = document.getElementById("stats-active-coupons")
      const totalUses = document.getElementById("stats-total-uses")
  
      if (!totalCoupons || !activeCoupons || !totalUses) return
  
      const total = coupons.length
      const active = coupons.filter((c) => c.is_active).length
      const uses = coupons.reduce((sum, c) => sum + (c.use_count || 0), 0)
  
      totalCoupons.textContent = total
      activeCoupons.textContent = active
      totalUses.textContent = uses
    }
  
    // --- FUNÇÕES DE CATEGORIAS (Fase 5) ---
  
    let currentCategories = [] // Armazena categorias carregadas
    const defaultCategories = [
      { key: "burgers", name: "Hambúrgueres", icon: "🍔" },
      { key: "extras", name: "Complementos", icon: "🍟" },
      { key: "drinks", name: "Bebidas", icon: "🥤" },
    ]
  
    // Carregar Categorias
    async function loadCategories() {
      const categoriesList = document.getElementById("categories-list")
      const categoriesLoading = document.getElementById("categories-loading")
      const categoriesEmpty = document.getElementById("categories-empty")
  
      if (!categoriesList || !categoriesLoading || !categoriesEmpty) return
  
      categoriesLoading.classList.remove("hidden")
      categoriesList.innerHTML = ""
      categoriesEmpty.classList.add("hidden")
  
      try {
        const response = await fetch("/api/dashboard/categories", { headers: ngrokHeaders() })
        if (!response.ok) {
          throw new Error("Erro ao carregar categorias")
        }
  
        const allCategories = await response.json()
  
        categoriesLoading.classList.add("hidden")
  
        if (allCategories.length === 0) {
          categoriesEmpty.classList.remove("hidden")
          currentCategories = defaultCategories
        } else {
          // Atualiza currentCategories com todas as categorias (incluindo padrão)
          currentCategories = allCategories.map((cat) => ({
            key: cat.key,
            name: cat.name,
            icon: cat.icon || "📦",
          }))
  
          // Renderiza todas as categorias (padrão e personalizadas)
          allCategories.forEach((category) => {
            const categoryCard = createCategoryCard(category)
            categoriesList.appendChild(categoryCard)
          })
        }
  
        // Atualiza tabs e painéis do menu
        updateMenuTabsAndPanels()
      } catch (error) {
        console.error("Erro ao carregar categorias:", error)
        categoriesLoading.textContent = "Erro ao carregar categorias. Usando categorias padrão."
        currentCategories = defaultCategories
        updateMenuTabsAndPanels()
      }
    }
  
    // Criar Card de Categoria
    function createCategoryCard(category) {
      const card = document.createElement("div")
      card.className = "bg-white border border-gray-200 rounded-lg p-3 hover:shadow-md transition-shadow"
      card.setAttribute("data-category-id", category.id)
  
      const isDefault = category.is_default || false
  
      card.innerHTML = `
              <div class="flex justify-between items-center mb-2">
                  <div class="flex items-center gap-2">
                      <span class="text-2xl">${category.icon || "📦"}</span>
                      <div>
                          <h4 class="font-bold text-gray-900">${category.name}</h4>
                          <p class="text-xs text-gray-500">${category.items_count || 0} produto(s)</p>
                      </div>
                  </div>
                  <div class="flex gap-1">
                      <button class="edit-category-btn text-blue-600 hover:text-blue-800 text-sm" data-category-id="${category.id}">
                          ✏️
                      </button>
                      <button class="delete-category-btn text-red-600 hover:text-red-800 text-sm" data-category-id="${category.id}">
                          🗑️
                      </button>
                  </div>
              </div>
          `
  
      // Sempre permite editar e deletar (incluindo categorias padrão)
      const editBtn = card.querySelector(".edit-category-btn")
      editBtn.addEventListener("click", () => openCategoryModal(category))
  
      const deleteBtn = card.querySelector(".delete-category-btn")
      deleteBtn.addEventListener("click", () => deleteCategory(category.id))
  
      return card
    }
  
    // Atualizar Tabs e Painéis do Menu
    function updateMenuTabsAndPanels() {
      const categoryTabs = document.getElementById("category-tabs")
      if (!categoryTabs) return
  
      categoryTabs.innerHTML = ""
      menuPanelsContainer.innerHTML = ""
  
      currentCategories.forEach((category, index) => {
        // Cria tab
        const tab = document.createElement("button")
        tab.className = `tab-button ${index === 0 ? "tab-active" : ""}`
        tab.textContent = `${category.icon || ""} ${category.name}`
        tab.setAttribute("data-panel", `menu-panel-${category.key}`)
        tab.id = `tab-${category.key}`
        tab.addEventListener("click", () => switchMenuTab(category.key))
        categoryTabs.appendChild(tab)
  
        // Cria painel
        const panelClone = categoryPanelTemplate.content.cloneNode(true)
        const panel = panelClone.querySelector(".category-panel")
        const itemsContainer = panel.querySelector(".items-container")
  
        panel.id = `menu-panel-${category.key}`
        panel.style.display = index === 0 ? "block" : "none"
  
        const items = currentMenuData[category.key] || []
        items.forEach((item) => {
          itemsContainer.appendChild(createMenuItemElement(item))
        })
  
        // Event listeners do painel
        const addItemBtn = panel.querySelector(".add-item-btn")
        addItemBtn.addEventListener("click", () => {
          if (checkProductLimit(true)) {
            const newItemEl = createMenuItemElement({
              name: "",
              description: "",
              price: 0.0,
              stockType: "unlimited",
              stockQty: 0,
            })
            itemsContainer.appendChild(newItemEl)
            updateProductCount()
          }
        })
  
        panel.querySelector(".save-menu-btn").addEventListener("click", () => saveMenu(category.key))
  
        menuPanelsContainer.appendChild(panel)
      })
  
      // Atualiza contagem de produtos
      let totalItems = 0
      Object.values(currentMenuData || {}).forEach((items) => {
        totalItems += (items || []).length
      })
      updateProductCount(totalItems)
    }
  
    // Trocar Tab do Menu
    function switchMenuTab(categoryKey) {
      // Remove active de todas as tabs
      document.querySelectorAll("#category-tabs .tab-button").forEach((btn) => {
        btn.classList.remove("tab-active")
      })
  
      // Adiciona active na tab clicada
      const clickedTab = document.getElementById(`tab-${categoryKey}`)
      if (clickedTab) clickedTab.classList.add("tab-active")
  
      // Oculta todos os painéis
      document.querySelectorAll(".category-panel").forEach((panel) => {
        panel.style.display = "none"
      })
  
      // Mostra o painel correspondente
      const panel = document.getElementById(`menu-panel-${categoryKey}`)
      if (panel) panel.style.display = "block"
    }
  
    // Abrir Modal de Categoria
    function openCategoryModal(category = null) {
      const modal = document.getElementById("category-modal")
      const title = document.getElementById("category-modal-title")
      const form = document.getElementById("category-form")
      const keyInput = document.getElementById("category-key")
      const nameInput = document.getElementById("category-name")
      const iconInput = document.getElementById("category-icon")
      const idInput = document.getElementById("category-id")
  
      if (!modal || !form) return
  
      if (category) {
        // Editar
        title.textContent = "Editar Categoria"
        idInput.value = category.id
        keyInput.value = category.key
        keyInput.disabled = true // Não permite editar a key
        nameInput.value = category.name
        iconInput.value = category.icon || ""
      } else {
        // Novo
        title.textContent = "Adicionar Categoria"
        idInput.value = ""
        keyInput.value = ""
        keyInput.disabled = false
        nameInput.value = ""
        iconInput.value = ""
      }
  
      modal.classList.remove("hidden")
    }
  
    // Fechar Modal de Categoria
    function closeCategoryModal() {
      const modal = document.getElementById("category-modal")
      const form = document.getElementById("category-form")
      if (modal) modal.classList.add("hidden")
      if (form) form.reset()
    }
  
    // Event Listeners do Modal de Categoria
    const addCategoryBtn = document.getElementById("add-category-btn")
    const closeCategoryModalBtn = document.getElementById("close-category-modal")
    const cancelCategoryBtn = document.getElementById("cancel-category-btn")
    const categoryForm = document.getElementById("category-form")
  
    if (addCategoryBtn) {
      addCategoryBtn.addEventListener("click", () => openCategoryModal())
    }
  
    if (closeCategoryModalBtn) {
      closeCategoryModalBtn.addEventListener("click", closeCategoryModal)
    }
  
    if (cancelCategoryBtn) {
      cancelCategoryBtn.addEventListener("click", closeCategoryModal)
    }
  
    if (categoryForm) {
      categoryForm.addEventListener("submit", async (e) => {
        e.preventDefault()
  
        const idInput = document.getElementById("category-id")
        const keyInput = document.getElementById("category-key")
        const nameInput = document.getElementById("category-name")
        const iconInput = document.getElementById("category-icon")
        const submitBtn = categoryForm.querySelector('button[type="submit"]')
  
        const categoryId = idInput.value
        const key = keyInput.value.trim().toLowerCase()
        const name = nameInput.value.trim()
        const icon = iconInput.value.trim()
  
        // Validações
        if (!key || !/^[a-z0-9_]+$/.test(key)) {
          alert("Chave inválida. Use apenas letras minúsculas, números e underscores.")
          return
        }
  
        if (!name) {
          alert("Nome da categoria é obrigatório.")
          return
        }
  
        // Verifica se é categoria padrão
        const defaultKeys = defaultCategories.map((c) => c.key)
        if (defaultKeys.includes(key) && !categoryId) {
          alert("Esta chave é reservada para categorias padrão.")
          return
        }
  
        submitBtn.disabled = true
        submitBtn.textContent = "Salvando..."
  
        try {
          let response
  
          if (categoryId) {
            // Atualizar
            response = await fetch(`/api/dashboard/categories/${categoryId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name, icon }),
            })
          } else {
            // Criar
            response = await fetch("/api/dashboard/categories", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ key, name, icon }),
            })
          }
  
          const data = await response.json()
  
          if (!response.ok) {
            throw new Error(data.error || "Erro ao salvar categoria")
          }
  
          closeCategoryModal()
          loadCategories() // Recarrega categorias
  
          const saveMessage = document.getElementById("save-message")
          if (saveMessage) {
            saveMessage.textContent = categoryId ? "Categoria atualizada com sucesso!" : "Categoria criada com sucesso!"
            saveMessage.classList.remove("hidden")
            setTimeout(() => saveMessage.classList.add("hidden"), 3000)
          }
        } catch (error) {
          console.error("Erro ao salvar categoria:", error)
          alert(error.message || "Erro ao salvar categoria. Tente novamente.")
        } finally {
          submitBtn.disabled = false
          submitBtn.textContent = "Salvar"
        }
      })
    }
  
    // Deletar Categoria
    async function deleteCategory(categoryId) {
      if (
        !confirm(
          "Tem certeza que deseja excluir esta categoria? Produtos nesta categoria não serão deletados, mas precisarão ser movidos para outra categoria.",
        )
      ) {
        return
      }
  
      try {
        const response = await fetch(`/api/dashboard/categories/${categoryId}`, {
          method: "DELETE",
        })
  
        const data = await response.json()
  
        if (!response.ok) {
          throw new Error(data.error || "Erro ao deletar categoria")
        }
  
        loadCategories() // Recarrega categorias
  
        const saveMessage = document.getElementById("save-message")
        if (saveMessage) {
          saveMessage.textContent = "Categoria excluída com sucesso!"
          saveMessage.classList.remove("hidden")
          setTimeout(() => saveMessage.classList.add("hidden"), 3000)
        }
      } catch (error) {
        console.error("Erro ao deletar categoria:", error)
        alert(error.message || "Erro ao deletar categoria. Tente novamente.")
      }
    }
  
    // Modificar buildMenuEditor para usar categorias dinâmicas
    const originalBuildMenuEditor = buildMenuEditor
    buildMenuEditor = () => {
      // Carrega categorias e depois constrói o editor
      loadCategories()
    }
  
    // Carrega categorias quando a aba de menu é aberta
    mainNavTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        if (tab.id === "nav-tab-menu") {
          if (currentCategories.length === 0) {
            loadCategories()
          }
        }
      })
    })
  
    // --- FUNÇÕES DE TAXAS DE ENTREGA (FASE 6) ---
  
    
  
    // Carregar Taxas de Entrega
    async function loadDeliveryFees() {
      const feesList = document.getElementById("delivery-fees-list")
      const feesLoading = document.getElementById("delivery-fees-loading")
      const feesEmpty = document.getElementById("delivery-fees-empty")
  
      if (!feesList || !feesLoading || !feesEmpty) return
  
      feesLoading.classList.remove("hidden")
      feesList.innerHTML = ""
      feesEmpty.classList.add("hidden")
  
      try {
        const response = await fetch("/api/dashboard/delivery-fees")
        if (!response.ok) {
          throw new Error("Erro ao carregar taxas")
        }
  
        const fees = await response.json()
  
        feesLoading.classList.add("hidden")
  
        if (fees.length === 0) {
          feesEmpty.classList.remove("hidden")
        } else {
          fees.forEach((fee) => {
            const feeRow = createDeliveryFeeRow(fee)
            feesList.appendChild(feeRow)
          })
        }
      } catch (error) {
        console.error("Erro ao carregar taxas:", error)
        feesLoading.textContent = "Erro ao carregar taxas."
      }
    }
  
    // Criar Linha de Taxa
    function createDeliveryFeeRow(fee) {
      const row = document.createElement("div")
      row.className = "flex items-center justify-between p-3 bg-white border border-gray-200 rounded-lg"
      row.setAttribute("data-fee-id", fee.id)
  
      const isEditing = row.hasAttribute("data-editing")
  
      if (isEditing) {
        row.innerHTML = `
                  <div class="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                          <input type="text" class="edit-fee-city w-full px-3 py-2 rounded border border-gray-300" value="${fee.city}">
                      </div>
                      <div>
                          <input type="text" class="edit-fee-neighborhood w-full px-3 py-2 rounded border border-gray-300" value="${fee.neighborhood}">
                      </div>
                      <div>
                          <input type="number" step="0.01" min="0" class="edit-fee-value w-full px-3 py-2 rounded border border-gray-300" value="${fee.fee}">
                      </div>
                  </div>
                  <div class="flex gap-2 ml-4">
                      <button class="save-fee-btn bg-green-600 text-white px-3 py-2 rounded text-sm font-medium hover:bg-green-700" data-fee-id="${fee.id}">
                          Salvar
                      </button>
                      <button class="cancel-edit-fee-btn bg-gray-500 text-white px-3 py-2 rounded text-sm font-medium hover:bg-gray-600" data-fee-id="${fee.id}">
                          Cancelar
                      </button>
                  </div>
              `
      } else {
        row.innerHTML = `
                  <div class="flex-1">
                      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div>
                              <p class="text-sm text-gray-500">Cidade</p>
                              <p class="font-medium">${fee.city}</p>
                          </div>
                          <div>
                              <p class="text-sm text-gray-500">Bairro</p>
                              <p class="font-medium">${fee.neighborhood}</p>
                          </div>
                          <div>
                              <p class="text-sm text-gray-500">Taxa</p>
                              <p class="font-medium text-red-600">R$ ${fee.fee.toFixed(2)}</p>
                          </div>
                      </div>
                  </div>
                  <div class="flex gap-2 ml-4">
                      <button class="edit-fee-btn text-blue-600 hover:text-blue-800 text-sm font-medium" data-fee-id="${fee.id}">
                          ✏️ Editar
                      </button>
                      <button class="delete-fee-btn text-red-600 hover:text-red-800 text-sm font-medium" data-fee-id="${fee.id}">
                          🗑️ Excluir
                      </button>
                  </div>
              `
      }
  
      // Event listeners
      if (!isEditing) {
        const editBtn = row.querySelector(".edit-fee-btn")
        const deleteBtn = row.querySelector(".delete-fee-btn")
  
        if (editBtn) {
          editBtn.addEventListener("click", () => {
            row.setAttribute("data-editing", "true")
            const newRow = createDeliveryFeeRow(fee)
            newRow.setAttribute("data-editing", "true")
            row.replaceWith(newRow)
          })
        }
  
        if (deleteBtn) {
          deleteBtn.addEventListener("click", () => deleteDeliveryFee(fee.id))
        }
      } else {
        const saveBtn = row.querySelector(".save-fee-btn")
        const cancelBtn = row.querySelector(".cancel-edit-fee-btn")
  
        if (saveBtn) {
          saveBtn.addEventListener("click", () => {
            const city = row.querySelector(".edit-fee-city").value.trim()
            const neighborhood = row.querySelector(".edit-fee-neighborhood").value.trim()
            const feeValue = Number.parseFloat(row.querySelector(".edit-fee-value").value)
  
            if (!city || !neighborhood || isNaN(feeValue) || feeValue < 0) {
              alert("Preencha todos os campos corretamente.")
              return
            }
  
            updateDeliveryFee(fee.id, { city, neighborhood, fee: feeValue })
          })
        }
  
        if (cancelBtn) {
          cancelBtn.addEventListener("click", () => {
            loadDeliveryFees()
          })
        }
      }
  
      return row
    }
  
    // Criar Taxa
    const deliveryFeeForm = document.getElementById("delivery-fee-form")
    if (deliveryFeeForm) {
      deliveryFeeForm.addEventListener("submit", async (e) => {
        e.preventDefault()
  
        const cityInput = document.getElementById("fee-city")
        const neighborhoodInput = document.getElementById("fee-neighborhood")
        const valueInput = document.getElementById("fee-value")
  
        const city = cityInput.value.trim()
        const neighborhood = neighborhoodInput.value.trim()
        const fee = Number.parseFloat(valueInput.value)
  
        if (!city || !neighborhood || isNaN(fee) || fee < 0) {
          alert("Preencha todos os campos corretamente.")
          return
        }
  
        try {
          const response = await fetch("/api/dashboard/delivery-fees", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ city, neighborhood, fee }),
          })
  
          const data = await response.json()
  
          if (!response.ok) {
            throw new Error(data.error || "Erro ao criar taxa")
          }
  
          // Limpa formulário
          deliveryFeeForm.reset()
  
          // Recarrega lista
          loadDeliveryFees()
  
          showSaveMessage("Taxa adicionada com sucesso!", "success")
        } catch (error) {
          console.error("Erro ao criar taxa:", error)
          alert(error.message || "Erro ao criar taxa. Tente novamente.")
        }
      })
    }
  
    // Atualizar Taxa
    async function updateDeliveryFee(feeId, data) {
      try {
        const response = await fetch(`/api/dashboard/delivery-fees/${feeId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        })
  
        const result = await response.json()
  
        if (!response.ok) {
          throw new Error(result.error || "Erro ao atualizar taxa")
        }
  
        loadDeliveryFees()
        showSaveMessage("Taxa atualizada com sucesso!", "success")
      } catch (error) {
        console.error("Erro ao atualizar taxa:", error)
        alert(error.message || "Erro ao atualizar taxa. Tente novamente.")
      }
    }
  
    // Deletar Taxa
    async function deleteDeliveryFee(feeId) {
      if (!confirm("Tem certeza que deseja excluir esta taxa?")) {
        return
      }
  
      try {
        const response = await fetch(`/api/dashboard/delivery-fees/${feeId}`, {
          method: "DELETE",
        })
  
        const data = await response.json()
  
        if (!response.ok) {
          throw new Error(data.error || "Erro ao deletar taxa")
        }
  
        loadDeliveryFees()
        showSaveMessage("Taxa excluída com sucesso!", "success")
      } catch (error) {
        console.error("Erro ao deletar taxa:", error)
        alert(error.message || "Erro ao deletar taxa. Tente novamente.")
      }
    }
  
    // --- SISTEMA DE MENSAGENS (FASE 10) ---
    const messagesButton = document.getElementById("messages-button")
    const messagesBadge = document.getElementById("messages-badge")
    const messagesModal = document.getElementById("messages-modal")
    const closeMessagesModal = document.getElementById("close-messages-modal")
    const messagesContent = document.getElementById("messages-content")
    const messageItemTemplate = document.getElementById("message-item-template")
  
    // Carregar mensagens
    async function loadMessages() {
      try {
        const response = await fetch("/api/dashboard/my-messages", { headers: ngrokHeaders() })
        if (!response.ok) throw new Error("Erro ao carregar mensagens")
  
        const data = await response.json()
  
        // Atualiza badge
        if (data.unread_count > 0) {
          messagesBadge.textContent = data.unread_count
          messagesBadge.classList.remove("hidden")
        } else {
          messagesBadge.classList.add("hidden")
        }
  
        // Renderiza mensagens no modal
        if (data.messages.length === 0) {
          messagesContent.innerHTML = '<div class="text-center py-8 text-gray-500">Nenhuma mensagem ainda.</div>'
        } else {
          messagesContent.innerHTML = ""
          data.messages.forEach((msg) => {
            const item = messageItemTemplate.content.cloneNode(true)
            const container = item.querySelector(".message-item")
            container.setAttribute("data-message-id", msg.id)
  
            item.querySelector('[data-field="subject"]').textContent = msg.subject
            item.querySelector('[data-field="body"]').textContent = msg.body
            item.querySelector('[data-field="created_at"]').textContent = formatBRDateTime(msg.created_at)
  
            const readBadge = item.querySelector('[data-field="read-badge"]')
            if (msg.is_read) {
              readBadge.textContent = "✓ Lida"
              readBadge.classList.add("bg-green-100", "text-green-800")
            } else {
              readBadge.textContent = "Nova"
              readBadge.classList.add("bg-red-100", "text-red-800")
            }
  
            // Marca como lida ao clicar
            container.addEventListener("click", () => {
              if (!msg.is_read) {
                markMessageAsRead(msg.id)
              }
            })
  
            messagesContent.appendChild(item)
          })
        }
      } catch (error) {
        console.error("Erro ao carregar mensagens:", error)
      }
    }
  
    // Marcar mensagem como lida
    async function markMessageAsRead(messageId) {
      try {
        const response = await fetch(`/api/dashboard/messages/${messageId}/read`, {
          method: "POST",
          headers: { ...ngrokHeaders() },
        })
        if (response.ok) {
          loadMessages() // Recarrega para atualizar badge
        }
      } catch (error) {
        console.error("Erro ao marcar mensagem como lida:", error)
      }
    }
  
    // Event listeners de mensagens
    if (messagesButton) {
      messagesButton.addEventListener("click", () => {
        messagesModal.classList.remove("hidden")
        loadMessages()
      })
    }
    if (closeMessagesModal) {
      closeMessagesModal.addEventListener("click", () => {
        messagesModal.classList.add("hidden")
      })
    }
  
    // Carrega mensagens ao iniciar
    loadMessages()
    // Atualiza a cada 30 segundos
    setInterval(loadMessages, 30000)
  
    // --- SISTEMA DE TICKETS (FASE 10) ---
    const newTicketBtn = document.getElementById("new-ticket-btn")
    const newTicketModal = document.getElementById("new-ticket-modal")
    const closeNewTicketModal = document.getElementById("close-new-ticket-modal")
    const cancelNewTicketBtn = document.getElementById("cancel-new-ticket-btn")
    const newTicketForm = document.getElementById("new-ticket-form")
    const ticketsList = document.getElementById("tickets-list")
    const ticketsLoading = document.getElementById("tickets-loading")
    const ticketsEmpty = document.getElementById("tickets-empty")
    const ticketCardTemplate = document.getElementById("ticket-card-template")
    const ticketDetailsModal = document.getElementById("ticket-details-modal")
    const closeTicketModal = document.getElementById("close-ticket-modal")
    const ticketDetailsContent = document.getElementById("ticket-details-content")
    const ticketReplyForm = document.getElementById("ticket-reply-form")
    const ticketReplyTemplate = document.getElementById("ticket-reply-template")
    let currentTicketId = null
  
    // Carregar tickets
    async function loadTickets() {
      try {
        ticketsLoading.classList.remove("hidden")
        ticketsList.classList.add("hidden")
        ticketsEmpty.classList.add("hidden")
  
        const response = await fetch("/api/dashboard/support", { headers: ngrokHeaders() })
        if (!response.ok) throw new Error("Erro ao carregar tickets")
  
        const tickets = await response.json()
  
        ticketsLoading.classList.add("hidden")
  
        if (tickets.length === 0) {
          ticketsEmpty.classList.remove("hidden")
        } else {
          ticketsList.classList.remove("hidden")
          ticketsList.innerHTML = ""
  
          tickets.forEach((ticket) => {
            const card = ticketCardTemplate.content.cloneNode(true)
            const container = card.querySelector(".ticket-card")
            container.setAttribute("data-ticket-id", ticket.id)
  
            card.querySelector('[data-field="subject"]').textContent = ticket.subject
            card.querySelector('[data-field="created_at"]').textContent =
              `Criado em: ${formatBRDateTime(ticket.created_at)}`
            card.querySelector('[data-field="replies_count"]').textContent = `${ticket.replies_count} resposta(s)`
  
            const statusBadge = card.querySelector('[data-field="status-badge"]')
            statusBadge.textContent =
              ticket.status === "open" ? "Aberto" : ticket.status === "answered" ? "Respondido" : "Fechado"
  
            if (ticket.status === "open") {
              statusBadge.classList.add("bg-yellow-100", "text-yellow-800")
            } else if (ticket.status === "answered") {
              statusBadge.classList.add("bg-green-100", "text-green-800")
            } else {
              statusBadge.classList.add("bg-gray-100", "text-gray-800")
            }
  
            container.addEventListener("click", () => {
              openTicketDetails(ticket.id)
            })
  
            ticketsList.appendChild(card)
          })
        }
      } catch (error) {
        console.error("Erro ao carregar tickets:", error)
        ticketsLoading.classList.add("hidden")
        alert("Erro ao carregar tickets. Tente novamente.")
      }
    }
  
    // Abrir detalhes do ticket
    async function openTicketDetails(ticketId) {
      try {
        currentTicketId = ticketId
  
        // Verifica se os elementos existem
        if (!ticketDetailsModal || !ticketDetailsContent) {
          console.error("Elementos do modal não encontrados")
          return
        }
  
        ticketDetailsModal.classList.remove("hidden")
        ticketDetailsContent.innerHTML = '<div class="text-center py-8 text-gray-500">Carregando...</div>'
  
        const response = await fetch(`/api/dashboard/support/${ticketId}`, { headers: ngrokHeaders() })
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: "Erro desconhecido" }))
          throw new Error(errorData.error || "Erro ao carregar ticket")
        }
  
        const ticket = await response.json()
  
        // Atualiza o título do modal corretamente (mantém o formato "Ticket #ID")
        const modalIdEl = document.getElementById("ticket-modal-id")
        const modalTitleEl = document.getElementById("ticket-modal-title")
        if (modalIdEl) {
          modalIdEl.textContent = ticket.id
        }
        if (modalTitleEl) {
          // Mantém o formato original: "Ticket #ID" e adiciona o assunto
          modalTitleEl.innerHTML = `Ticket #${ticket.id} - ${ticket.subject}`
        }
  
        const html = `<div class="mb-4">
                  <h3 class="font-bold text-lg mb-2">${ticket.subject}</h3>
                  <p class="text-sm text-gray-500">Status: <span class="font-medium">${ticket.status === "open" ? "Aberto" : ticket.status === "answered" ? "Respondido" : "Fechado"}</span></p>
                  <p class="text-sm text-gray-500">Criado em: ${formatBRDateTime(ticket.created_at)}</p>
              </div>
              <div class="border-t pt-4">
                  <h4 class="font-bold mb-3">Conversa</h4>
                  <div id="ticket-replies-container"></div>
              </div>`
  
        ticketDetailsContent.innerHTML = html
  
        const repliesContainer = document.getElementById("ticket-replies-container")
        if (!repliesContainer) {
          console.error("Container de respostas não encontrado")
          return
        }
  
        // Verifica se o template existe
        if (!ticketReplyTemplate) {
          console.error("Template de resposta não encontrado")
          return
        }
  
        ticket.replies.forEach((reply) => {
          const replyItem = ticketReplyTemplate.content.cloneNode(true)
          const container = replyItem.querySelector('[data-field="reply-container"]')
  
          if (!container) {
            console.warn("Container de resposta não encontrado no template")
            return
          }
  
          if (reply.is_admin) {
            container.classList.add("bg-blue-50", "border-l-4", "border-blue-500")
          } else {
            container.classList.add("bg-gray-50", "border-l-4", "border-gray-300")
          }
  
          const userNameEl = replyItem.querySelector('[data-field="user_name"]')
          const createdAtEl = replyItem.querySelector('[data-field="created_at"]')
          const messageEl = replyItem.querySelector('[data-field="message"]')
          const badgeEl = replyItem.querySelector('[data-field="badge"]')
  
          if (userNameEl) userNameEl.textContent = reply.user_name
          if (createdAtEl) createdAtEl.textContent = formatBRDateTime(reply.created_at)
          if (messageEl) messageEl.textContent = reply.message
  
          if (badgeEl) {
            if (reply.is_admin) {
              badgeEl.textContent = "Admin"
              badgeEl.classList.add("bg-blue-100", "text-blue-800")
            } else {
              badgeEl.textContent = "Você"
              badgeEl.classList.add("bg-gray-100", "text-gray-800")
            }
          }
  
          repliesContainer.appendChild(replyItem)
        })
  
        // Só mostra formulário de resposta se não estiver fechado
        if (ticketReplyForm) {
          if (ticket.status !== "closed") {
            ticketReplyForm.style.display = "block"
          } else {
            ticketReplyForm.style.display = "none"
          }
        }
      } catch (error) {
        console.error("Erro ao carregar ticket:", error)
        // Não mostra alert se for um recarregamento silencioso (após enviar resposta)
        // Apenas loga o erro para debug
        if (ticketDetailsContent) {
          const errorHtml = document.createElement("div")
          errorHtml.className = "text-center py-8"
          errorHtml.innerHTML = `
                      <p class="text-red-600 mb-4">Erro ao carregar ticket: ${error.message}</p>
                      <button class="retry-ticket-btn bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700">
                          Tentar Novamente
                      </button>
                  `
  
          // Adiciona event listener ao botão
          const retryBtn = errorHtml.querySelector(".retry-ticket-btn")
          if (retryBtn) {
            retryBtn.addEventListener("click", () => {
              openTicketDetails(ticketId)
            })
          }
  
          ticketDetailsContent.innerHTML = ""
          ticketDetailsContent.appendChild(errorHtml)
        }
      }
    }
  
    // Event listeners de tickets
    if (newTicketBtn) {
      newTicketBtn.addEventListener("click", () => {
        newTicketModal.classList.remove("hidden")
        document.getElementById("ticket-subject").value = ""
        document.getElementById("ticket-message").value = ""
      })
    }
    if (closeNewTicketModal) {
      closeNewTicketModal.addEventListener("click", () => {
        newTicketModal.classList.add("hidden")
      })
    }
    if (cancelNewTicketBtn) {
      cancelNewTicketBtn.addEventListener("click", () => {
        newTicketModal.classList.add("hidden")
      })
    }
    if (closeTicketModal) {
      closeTicketModal.addEventListener("click", () => {
        ticketDetailsModal.classList.add("hidden")
        currentTicketId = null
      })
    }
  
    // Criar novo ticket
    if (newTicketForm) {
      newTicketForm.addEventListener("submit", async (e) => {
        e.preventDefault()
  
        const subject = document.getElementById("ticket-subject").value.trim()
        const message = document.getElementById("ticket-message").value.trim()
  
        if (!subject || !message) {
          alert("Preencha todos os campos.")
          return
        }
  
        try {
          const response = await fetch("/api/dashboard/support", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ subject, message }),
          })
  
          const data = await response.json()
  
          if (!response.ok) {
            throw new Error(data.error || "Erro ao criar ticket")
          }
  
          newTicketModal.classList.add("hidden")
          newTicketForm.reset()
          loadTickets()
          showSaveMessage("Ticket criado com sucesso!", "success")
        } catch (error) {
          console.error("Erro ao criar ticket:", error)
          alert(error.message || "Erro ao criar ticket. Tente novamente.")
        }
      })
    }
  
    // Responder ticket
    if (ticketReplyForm) {
      ticketReplyForm.addEventListener("submit", async (e) => {
        e.preventDefault()
  
        if (!currentTicketId) return
  
        const message = document.getElementById("ticket-reply-message").value.trim()
        if (!message) {
          alert("Digite uma mensagem.")
          return
        }
  
        try {
          const response = await fetch(`/api/dashboard/support/${currentTicketId}/reply`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message }),
          })
  
          // Verifica se a resposta é JSON válido
          let data
          const contentType = response.headers.get("content-type")
          if (contentType && contentType.includes("application/json")) {
            data = await response.json()
          } else {
            const text = await response.text()
            throw new Error(`Resposta inválida do servidor: ${text.substring(0, 100)}`)
          }
  
          if (!response.ok) {
            throw new Error(data.error || "Erro ao enviar resposta")
          }
  
          // Limpa o campo de mensagem
          const messageInput = document.getElementById("ticket-reply-message")
          if (messageInput) {
            messageInput.value = ""
          }
  
          // Mostra mensagem de sucesso imediatamente
          showSaveMessage("Resposta enviada com sucesso!", "success")
  
          // Adiciona a nova resposta diretamente ao DOM (melhor UX)
          const repliesContainer = document.getElementById("ticket-replies-container")
          if (repliesContainer && ticketReplyTemplate) {
            // Cria a nova resposta com os dados do servidor
            // Usa o nome do perfil se disponível, senão usa "Você"
            const userName = currentProfileData?.name || "Você"
            const newReply = {
              id: data.reply_id,
              user_id: 0,
              user_name: userName,
              is_admin: false,
              is_me: true,
              message: message,
              created_at: new Date().toISOString(),
            }
  
            const replyItem = ticketReplyTemplate.content.cloneNode(true)
            const container = replyItem.querySelector('[data-field="reply-container"]')
  
            if (container) {
              container.classList.add("bg-gray-50", "border-l-4", "border-gray-300")
  
              const userNameEl = replyItem.querySelector('[data-field="user_name"]')
              const createdAtEl = replyItem.querySelector('[data-field="created_at"]')
              const messageEl = replyItem.querySelector('[data-field="message"]')
              const badgeEl = replyItem.querySelector('[data-field="badge"]')
  
              if (userNameEl) userNameEl.textContent = newReply.user_name
              if (createdAtEl) createdAtEl.textContent = formatBRDateTime(new Date())
              if (messageEl) messageEl.textContent = newReply.message
  
              if (badgeEl) {
                badgeEl.textContent = "Você"
                badgeEl.classList.add("bg-gray-100", "text-gray-800")
              }
  
              repliesContainer.appendChild(replyItem)
  
              // Scroll para a nova mensagem
              container.scrollIntoView({ behavior: "smooth", block: "nearest" })
            }
          } else {
            // Se não conseguir adicionar diretamente, tenta recarregar
            try {
              await openTicketDetails(currentTicketId)
            } catch (reloadError) {
              console.warn("Erro ao recarregar detalhes do ticket:", reloadError)
              // Mesmo se falhar, a mensagem já foi salva e aparecerá no F5
            }
          }
  
          // Atualiza lista de tickets em background
          loadTickets().catch((err) => console.warn("Erro ao atualizar lista de tickets:", err))
        } catch (error) {
          console.error("Erro ao responder ticket:", error)
          // Verifica se é erro de rede ou de parsing
          if (error instanceof TypeError && error.message.includes("JSON")) {
            alert("Erro ao processar resposta do servidor. A mensagem pode ter sido enviada. Verifique com F5.")
          } else {
            alert(error.message || "Erro ao enviar resposta. Tente novamente.")
          }
        }
      })
    }
  
    // Carrega tickets quando a aba é aberta
    const supportTab = document.getElementById("nav-tab-support")
    if (supportTab) {
      supportTab.addEventListener("click", () => {
        loadTickets()
      })
    }

    // --- Inicia a aplicação ---
    loadDashboardData()
  })
    
