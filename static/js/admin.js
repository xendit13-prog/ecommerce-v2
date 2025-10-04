// Admin Dashboard JavaScript

document.addEventListener("DOMContentLoaded", () => {
  // Elements
  const sidebar = document.getElementById("adminSidebar")
  const sidebarToggle = document.getElementById("sidebarToggle")
  const mobileToggle = document.getElementById("mobileToggle")

  // Create overlay for mobile
  const overlay = document.createElement("div")
  overlay.className = "sidebar-overlay"
  document.body.appendChild(overlay)

  // Sidebar Toggle (Desktop)
  if (sidebarToggle) {
    sidebarToggle.addEventListener("click", () => {
      sidebar.classList.toggle("collapsed")
    })
  }

  // Mobile Toggle
  if (mobileToggle) {
    mobileToggle.addEventListener("click", () => {
      sidebar.classList.add("active")
      overlay.classList.add("active")
    })
  }

  // Close sidebar when clicking overlay
  overlay.addEventListener("click", () => {
    sidebar.classList.remove("active")
    overlay.classList.remove("active")
  })

  // Logout handler
  const logoutBtn = document.querySelector(".logout-btn")
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async (e) => {
      e.preventDefault()
      if (confirm("Are you sure you want to logout?")) {
        try {
          // Call logout API to clear server-side session
          await API.post('/auth/logout', {})
        } catch (error) {
          console.log('Logout API call failed, but continuing with client-side logout')
        }
        
        // Clear client-side tokens and session data
        TokenManager.remove()
        sessionStorage.clear()
        
        // Redirect to home page
        window.location.href = '/'
      }
    })
  }

  // Search functionality
  const searchInput = document.querySelector(".search-box input")
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      const searchTerm = e.target.value.toLowerCase()
      // Add your search logic here
    })
  }

  // Notification button
  const notificationBtn = document.querySelector(".topbar-action .fa-bell")
  if (notificationBtn) {
    notificationBtn.parentElement.addEventListener("click", () => {
      // Add your notification logic here
    })
  }

  // Message button
  const messageBtn = document.querySelector(".topbar-action .fa-envelope")
  if (messageBtn) {
    messageBtn.parentElement.addEventListener("click", () => {
      // Add your message logic here
    })
  }

  // Handle window resize
  window.addEventListener("resize", () => {
    if (window.innerWidth > 1024) {
      sidebar.classList.remove("active")
      overlay.classList.remove("active")
    }
  })

  // API Configuration
  const API_CONFIG = {
    baseURL: "http://localhost:5000/api", // Flask backend URL
    timeout: 10000,
  }

  // Token management
  const TokenManager = {
    get: () => localStorage.getItem("token") || localStorage.getItem("admin_token"),
    set: (token) => {
      localStorage.setItem("token", token)
      localStorage.setItem("admin_token", token)
    },
    remove: () => {
      localStorage.removeItem("token")
      localStorage.removeItem("admin_token")
    },
    isValid: () => !!TokenManager.get(),
  }

  // API utility functions
  const API = {
    async request(endpoint, options = {}) {
      const token = TokenManager.get()
      const headers = {
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
        ...options.headers,
      }

      try {
        const response = await fetch(`${API_CONFIG.baseURL}${endpoint}`, {
          ...options,
          headers,
        })

        const data = await response.json()

        if (!response.ok) {
          throw new Error(data.error || "Request failed")
        }

        return data
      } catch (error) {
        console.error("[v0] API request failed:", error)
        throw error
      }
    },

    get(endpoint) {
      return this.request(endpoint, { method: "GET" })
    },

    post(endpoint, body) {
      return this.request(endpoint, {
        method: "POST",
        body: JSON.stringify(body),
      })
    },

    put(endpoint, body) {
      return this.request(endpoint, {
        method: "PUT",
        body: JSON.stringify(body),
      })
    },

    delete(endpoint) {
      return this.request(endpoint, { method: "DELETE" })
    },
  }

  // UI utility functions
  const UI = {
    showLoading(container) {
      container.innerHTML = `
        <div style="display: flex; justify-content: center; align-items: center; padding: 60px;">
          <div style="text-align: center;">
            <i class="fas fa-spinner fa-spin" style="font-size: 48px; color: var(--primary-color); margin-bottom: 15px;"></i>
            <p style="color: var(--text-secondary);">Loading...</p>
          </div>
        </div>
      `
    },

    showError(container, message) {
      container.innerHTML = `
        <div style="display: flex; justify-content: center; align-items: center; padding: 60px;">
          <div style="text-align: center;">
            <i class="fas fa-exclamation-circle" style="font-size: 48px; color: #f5576c; margin-bottom: 15px;"></i>
            <p style="color: var(--text-secondary); margin-bottom: 10px;">Error loading data</p>
            <p style="color: var(--text-muted); font-size: 14px;">${message}</p>
            <button onclick="location.reload()" class="btn-secondary" style="margin-top: 20px;">
              <i class="fas fa-redo"></i> Retry
            </button>
          </div>
        </div>
      `
    },

    showEmpty(container, message) {
      container.innerHTML = `
        <div style="display: flex; justify-content: center; align-items: center; padding: 60px;">
          <div style="text-align: center;">
            <i class="fas fa-inbox" style="font-size: 48px; color: var(--gray-400); margin-bottom: 15px;"></i>
            <p style="color: var(--text-secondary);">${message}</p>
          </div>
        </div>
      `
    },

    formatDate(dateString) {
      if (!dateString) return "N/A"
      const date = new Date(dateString)
      return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    },

    formatCurrency(amount) {
      return new Intl.NumberFormat("en-PH", {
        style: "currency",
        currency: "PHP",
      }).format(amount)
    },
  }

  // Dashboard specific functions
  const Dashboard = {
    async loadStats() {
      try {
        const data = await API.get("/admin/stats")

        if (data.success && data.stats) {
          this.updateStatsCards(data.stats)
          this.updateNavigationBadges(data.stats)
        }
      } catch (error) {
        console.error("[Admin] Failed to load dashboard stats:", error)
      }
    },

    updateNavigationBadges(stats) {
      // Update seller applications badge
      const sellerBadge = document.getElementById('sellerAppsBadge')
      if (sellerBadge && stats.pending_applications !== undefined) {
        // For now, show total pending applications
        // You could split this by application type if needed
        sellerBadge.textContent = Math.floor(stats.pending_applications / 2) || 0
        sellerBadge.style.display = stats.pending_applications > 0 ? 'inline' : 'none'
      }
      
      // Update rider applications badge  
      const riderBadge = document.getElementById('riderAppsBadge')
      if (riderBadge && stats.pending_applications !== undefined) {
        riderBadge.textContent = Math.ceil(stats.pending_applications / 2) || 0
        riderBadge.style.display = stats.pending_applications > 0 ? 'inline' : 'none'
      }
    },

    updateStatsCards(stats) {
      const statsGrid = document.querySelector(".stats-grid")
      if (!statsGrid) return

      statsGrid.innerHTML = `
        <div class="stat-card">
          <div class="stat-icon" style="background: linear-gradient(135deg, #FF2BAC 0%, #FF6BCE 100%);">
            <i class="fas fa-shopping-cart"></i>
          </div>
          <div class="stat-details">
            <h3 class="stat-value">${stats.total_orders || 0}</h3>
            <p class="stat-label">Total Orders</p>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon" style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);">
            <i class="fas fa-users"></i>
          </div>
          <div class="stat-details">
            <h3 class="stat-value">${stats.total_users || 0}</h3>
            <p class="stat-label">Active Users</p>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon" style="background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);">
            <i class="fas fa-box"></i>
          </div>
          <div class="stat-details">
            <h3 class="stat-value">${stats.active_products || 0}</h3>
            <p class="stat-label">Active Products</p>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon" style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%);">
            <i class="fas fa-clock"></i>
          </div>
          <div class="stat-details">
            <h3 class="stat-value">${stats.pending_applications || 0}</h3>
            <p class="stat-label">Pending Applications</p>
          </div>
        </div>
      `
    },

    async loadRecentOrders() {
      const tableContainer = document.querySelector("#recentOrdersTable")
      const tbody = document.querySelector("#recentOrdersTable .data-table tbody")
      if (!tbody || !tableContainer) return

      try {
        UI.showLoading(tableContainer)

        // Use the admin orders endpoint that should return recent orders
        const data = await API.get("/admin/orders?limit=5")

        if (data.success && data.orders && data.orders.length > 0) {
          // Restore table structure
          tableContainer.innerHTML = `
            <table class="data-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${data.orders.map(order => `
                  <tr>
                    <td>${order.order_number}</td>
                    <td>
                      <div class="customer-cell">
                        <img src="/static/images/user-placeholder.png" alt="Customer" onerror="this.src='/static/images/default-avatar.png'">
                        <span>${order.full_name || "N/A"}</span>
                      </div>
                    </td>
                    <td>Order Items</td>
                    <td>₱${parseFloat(order.total_amount || 0).toFixed(2)}</td>
                    <td><span class="status-badge status-${order.status}">${order.status}</span></td>
                    <td>${UI.formatDate(order.created_at)}</td>
                    <td>
                      <button class="action-icon" onclick="viewOrder(${order.id})" title="View Order">
                        <i class="fas fa-eye"></i>
                      </button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `
        } else {
          UI.showEmpty(tableContainer, "No recent orders found")
        }
      } catch (error) {
        console.error('Error loading recent orders:', error)
        UI.showError(tableContainer, error.message || 'Failed to load recent orders')
      }
    },
  }

  // Seller Applications functions
  const SellerApplications = {
    async load() {
      const tbody = document.querySelector(".data-table tbody")
      if (!tbody) return

      try {
        UI.showLoading(tbody.parentElement)

        const data = await API.get("/admin/applications")

        if (data.success && data.applications) {
          const sellerApps = data.applications.filter((app) => app.application_type === "seller")

          if (sellerApps.length === 0) {
            UI.showEmpty(tbody.parentElement, "No seller applications found")
            return
          }

          // Update badge count
          const badge = document.querySelector('.nav-item[href="seller-applications.html"] .nav-badge')
          if (badge) badge.textContent = sellerApps.length

          tbody.innerHTML = sellerApps
            .map(
              (app) => `
            <tr>
              <td>#SA-${String(app.id).padStart(3, "0")}</td>
              <td>
                <div class="customer-cell">
                  <img src="/placeholder.svg?height=32&width=32" alt="Seller">
                  <span>${app.user_name}</span>
                </div>
              </td>
              <td>${app.business_name || "N/A"}</td>
              <td>${this.getCategory(app.experience)}</td>
              <td>${UI.formatDate(app.created_at)}</td>
              <td><span class="status-badge status-pending">Pending</span></td>
              <td>
                <button class="action-icon" onclick="SellerApplications.viewDetails(${app.id})" title="View Details">
                  <i class="fas fa-eye"></i>
                </button>
                <button class="action-icon" onclick="SellerApplications.approve(${app.id})" title="Approve">
                  <i class="fas fa-check"></i>
                </button>
                <button class="action-icon" onclick="SellerApplications.reject(${app.id})" title="Reject">
                  <i class="fas fa-times"></i>
                </button>
              </td>
            </tr>
          `,
            )
            .join("")
        }
      } catch (error) {
        UI.showError(tbody.parentElement, error.message)
      }
    },

    getCategory(experienceStr) {
      try {
        const exp = JSON.parse(experienceStr || "{}")
        return exp.categories?.[0] || "General"
      } catch {
        return "General"
      }
    },

    async approve(appId) {
      if (!confirm("Are you sure you want to approve this application?")) return

      try {
        const data = await API.post(`/admin/applications/${appId}/approve`, {})

        if (data.success) {
          alert("Application approved successfully!")
          this.load()
        }
      } catch (error) {
        alert("Failed to approve application: " + error.message)
      }
    },

    async reject(appId) {
      if (!confirm("Are you sure you want to reject this application?")) return

      try {
        const data = await API.post(`/admin/applications/${appId}/reject`, {})

        if (data.success) {
          alert("Application rejected")
          this.load()
        }
      } catch (error) {
        alert("Failed to reject application: " + error.message)
      }
    },

    viewDetails(appId) {
      alert(`View details for application #${appId} - Full details modal would be implemented here`)
    },
  }

  // Rider Applications functions
  const RiderApplications = {
    async load() {
      const tbody = document.querySelector(".data-table tbody")
      if (!tbody) return

      try {
        UI.showLoading(tbody.parentElement)

        const data = await API.get("/admin/applications")

        if (data.success && data.applications) {
          const riderApps = data.applications.filter((app) => app.application_type === "rider")

          if (riderApps.length === 0) {
            UI.showEmpty(tbody.parentElement, "No rider applications found")
            return
          }

          // Update badge count
          const badge = document.querySelector('.nav-item[href="rider-applications.html"] .nav-badge')
          if (badge) badge.textContent = riderApps.length

          tbody.innerHTML = riderApps
            .map(
              (app) => `
            <tr>
              <td>#RA-${String(app.id).padStart(3, "0")}</td>
              <td>
                <div class="customer-cell">
                  <img src="/placeholder.svg?height=32&width=32" alt="Rider">
                  <span>${app.user_name}</span>
                </div>
              </td>
              <td>${app.email}</td>
              <td>${this.getVehicleType(app.experience)}</td>
              <td>${UI.formatDate(app.created_at)}</td>
              <td><span class="status-badge status-pending">Pending</span></td>
              <td>
                <button class="action-icon" onclick="RiderApplications.viewDetails(${app.id})" title="View Details">
                  <i class="fas fa-eye"></i>
                </button>
                <button class="action-icon" onclick="RiderApplications.approve(${app.id})" title="Approve">
                  <i class="fas fa-check"></i>
                </button>
                <button class="action-icon" onclick="RiderApplications.reject(${app.id})" title="Reject">
                  <i class="fas fa-times"></i>
                </button>
              </td>
            </tr>
          `,
            )
            .join("")
        }
      } catch (error) {
        UI.showError(tbody.parentElement, error.message)
      }
    },

    getVehicleType(experienceStr) {
      try {
        const exp = JSON.parse(experienceStr || "{}")
        return exp.vehicle_type || "N/A"
      } catch {
        return "N/A"
      }
    },

    async approve(appId) {
      if (!confirm("Are you sure you want to approve this application?")) return

      try {
        const data = await API.post(`/admin/applications/${appId}/approve`, {})

        if (data.success) {
          alert("Application approved successfully!")
          this.load()
        }
      } catch (error) {
        alert("Failed to approve application: " + error.message)
      }
    },

    async reject(appId) {
      if (!confirm("Are you sure you want to reject this application?")) return

      try {
        const data = await API.post(`/admin/applications/${appId}/reject`, {})

        if (data.success) {
          alert("Application rejected")
          this.load()
        }
      } catch (error) {
        alert("Failed to reject application: " + error.message)
      }
    },

    viewDetails(appId) {
      alert(`View details for application #${appId} - Full details modal would be implemented here`)
    },
  }

  // Order Management functions
  const OrderManagement = {
    async load() {
      const tbody = document.querySelector(".data-table tbody")
      if (!tbody) return

      try {
        UI.showLoading(tbody.parentElement)

        const data = await API.get("/orders")

        if (data.success && data.orders) {
          if (data.orders.length === 0) {
            UI.showEmpty(tbody.parentElement, "No orders found")
            return
          }

          tbody.innerHTML = data.orders
            .map(
              (order) => `
            <tr>
              <td>${order.order_number}</td>
              <td>
                <div class="customer-cell">
                  <img src="/placeholder.svg?height=32&width=32" alt="Customer">
                  <span>${order.buyer?.name || "N/A"}</span>
                </div>
              </td>
              <td>${order.items?.length || 0} item(s)</td>
              <td>${UI.formatCurrency(order.total_amount)}</td>
              <td><span class="status-badge status-${order.status}">${order.status}</span></td>
              <td>${UI.formatDate(order.created_at)}</td>
              <td>
                <button class="action-icon" onclick="viewOrder(${order.id})"><i class="fas fa-eye"></i></button>
              </td>
            </tr>
          `,
            )
            .join("")
        }
      } catch (error) {
        UI.showError(tbody.parentElement, error.message)
      }
    },

    viewDetails(orderId) {
      alert(`View details for order #${orderId} - Full order details modal would be implemented here`)
    },

    async updateStatus(orderId) {
      const newStatus = prompt("Enter new status (pending, confirmed, prepared, shipped, delivered, cancelled):")
      if (!newStatus) return

      try {
        const data = await API.put(`/orders/${orderId}/status`, { status: newStatus })

        if (data.success) {
          alert("Order status updated successfully!")
          this.load()
        }
      } catch (error) {
        alert("Failed to update order status: " + error.message)
      }
    },
  }

  // Initialize page-specific functionality
  function initializePage() {
    const currentPath = window.location.pathname
    console.log("[Admin] Initializing page:", currentPath)

    // Check authentication
    if (!TokenManager.isValid()) {
      console.warn("[Admin] No valid token found - redirecting to login")
      // Redirect to login page if no valid token
      window.location.href = '/templates/Authenticator/login.html'
      return
    }

    // Route based on URL path
    if (currentPath.includes('/admin/dashboard') || currentPath === '/admin/dashboard') {
      Dashboard.loadStats()
      Dashboard.loadRecentOrders()
    } else if (currentPath.includes('/admin/seller-applications')) {
      SellerApplications.load()
    } else if (currentPath.includes('/admin/rider-applications')) {
      RiderApplications.load()
    } else if (currentPath.includes('/admin/order-management')) {
      OrderManagement.load()
    } else if (currentPath.includes('/admin/reports')) {
      console.log('[Admin] Reports page loaded')
    } else if (currentPath.includes('/admin/settings')) {
      console.log('[Admin] Settings page loaded')
    }
  }

  initializePage()

  // Make functions globally accessible
  window.SellerApplications = SellerApplications
  window.RiderApplications = RiderApplications
  window.OrderManagement = OrderManagement
  window.Dashboard = Dashboard
  
  window.viewOrder = function(orderId) {
    alert(`View order #${orderId} - Full order details would be shown here`)
  }
  
  // Global logout function
  window.adminLogout = async function() {
    if (confirm("Are you sure you want to logout?")) {
      try {
        // Call logout API to clear server-side session
        await API.post('/auth/logout', {})
      } catch (error) {
        console.log('Logout API call failed, but continuing with client-side logout')
      }
      
      // Clear client-side tokens and session data
      TokenManager.remove()
      sessionStorage.clear()
      
      // Redirect to home page
      window.location.href = '/'
    }
  }
})
