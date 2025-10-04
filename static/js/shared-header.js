// Shared Header UI logic for notifications, messages, cart dropdown, and user auth
// Namespaced to avoid conflicts: window.HeaderUI
(function () {
  const HeaderUI = {
    state: {
      isNotificationsOpen: false,
      isCartOpen: false,
      notifications: [],
      unreadNotifCount: 0,
      cart: { items: [], total: 0 },
    },

    getToken() {
      const keys = ['auth_token', 'jwt_token', 'token', 'authToken'];
      for (const k of keys) {
        const val = localStorage.getItem(k);
        if (val && val !== 'null' && val !== 'undefined') return val;
      }
      return null;
    },

    getUser() {
      const keys = ['auth_user', 'user_info', 'logged_in_user', 'user'];
      for (const k of keys) {
        const raw = localStorage.getItem(k);
        if (!raw || raw === 'null' || raw === 'undefined') continue;
        try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_) {
          return { email: String(raw), name: String(raw).split('@')[0] };
        }
      }
      return null;
    },

    isLoggedIn() {
      return !!(this.getToken() && this.getUser());
    },

    initAuthUI() {
      const userSection = document.getElementById('userSection');
      const authLinks = document.getElementById('authLinks');
      const userDropdownContainer = document.getElementById('userDropdownContainer');
      if (!userSection || !authLinks) return;

      if (!this.isLoggedIn()) {
        // Show login/register
        authLinks.style.display = 'flex';
        if (userDropdownContainer) userDropdownContainer.style.display = 'none';
        return;
      }

      const user = this.getUser();
      const name = user?.name || (user?.email ? user.email.split('@')[0] : 'User');
      const role = user?.role || 'Member';

      authLinks.style.display = 'none';
      if (userDropdownContainer) {
        // Fill basic info
        const nameEls = [
          document.getElementById('userName'),
          document.getElementById('dropdownUserName')
        ];
        nameEls.forEach(el => { if (el) el.textContent = name; });
        const roleEls = [
          document.getElementById('userRole'),
          document.getElementById('dropdownUserRole')
        ];
        roleEls.forEach(el => { if (el) el.textContent = role; });
        const emailEl = document.getElementById('dropdownUserEmail');
        if (emailEl && user?.email) emailEl.textContent = user.email;

        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) logoutBtn.onclick = (e) => {
          e.preventDefault();
          ['auth_user','user_info','logged_in_user','user','auth_token','jwt_token','token','authToken']
            .forEach(k => localStorage.removeItem(k));
          window.location.href = '/templates/Authenticator/login.html';
        };
        userDropdownContainer.style.display = 'block';
      }
    },

    // Notifications
    async loadNotifications() {
      const list = document.getElementById('notificationList');
      const badge = document.getElementById('notificationCount');
      if (!this.isLoggedIn()) {
        if (list) list.innerHTML = '<div class="notification-empty"><i class="fas fa-bell-slash"></i><p>Login to view notifications</p></div>';
        if (badge) badge.style.display = 'none';
        return;
      }
      const token = this.getToken();
      try {
        if (list) list.innerHTML = '<div class="loading-notifications"><div class="spinner"></div></div>';
        const res = await fetch('/api/notifications', { headers: { 'Authorization': `Bearer ${token}` } });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed');
        this.state.notifications = data.notifications || [];
        this.state.unreadNotifCount = data.unread_count || 0;
        this.renderNotifications();
      } catch (e) {
        if (list) list.innerHTML = '<div class="notification-empty"><i class="fas fa-exclamation-triangle"></i><p>Failed to load notifications</p></div>';
        if (badge) badge.style.display = 'none';
      }
    },

    renderNotifications() {
      const list = document.getElementById('notificationList');
      const badge = document.getElementById('notificationCount');
      const items = this.state.notifications || [];
      if (badge) {
        if (this.state.unreadNotifCount > 0) {
          badge.textContent = this.state.unreadNotifCount > 99 ? '99+' : this.state.unreadNotifCount;
          badge.style.display = 'flex';
        } else {
          badge.style.display = 'none';
        }
      }
      if (!list) return;
      if (items.length === 0) {
        list.innerHTML = '<div class="notification-empty"><i class="fas fa-bell"></i><p>No notifications yet</p></div>';
        return;
      }
      list.innerHTML = items.map(n => `
        <div class="notification-item ${n.is_read ? '' : 'unread'}" data-id="${n.id}">
          ${n.image_url ? `<img src="${n.image_url}" class="notification-image" alt="">` : `
            <div class="notification-icon"><i class="fas fa-bell"></i></div>`}
          <div class="notification-content">
            <div class="notification-message">${n.message || ''}</div>
            <div class="notification-time">${n.time_ago || ''}</div>
          </div>
        </div>`).join('');
    },

    // Messages (placeholder UI)
    renderMessages() {
      const dropdown = document.getElementById('messageDropdown');
      const list = document.getElementById('messageList');
      if (!dropdown || !list) return;
      if (!this.isLoggedIn()) {
        list.innerHTML = '<div class="message-empty"><i class="fas fa-comments"></i><p>Login to view messages</p></div>';
        return;
      }
      list.innerHTML = '<div class="message-empty"><i class="fas fa-inbox"></i><p>No new messages</p></div>';
    },

    // Cart
    async loadCart() {
      const token = this.getToken();
      const itemsEl = document.getElementById('cartDropdownItems');
      const totalEl = document.getElementById('cartTotal');
      const countEls = document.querySelectorAll('#cartCount, .cart-count');
      try {
        const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
        const res = await fetch('/api/cart', { headers });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error('Failed to load cart');
        const items = data.items || [];
        this.state.cart.items = items;
        const total = items.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0);
        this.state.cart.total = total;

        if (itemsEl) {
          if (items.length === 0) {
            itemsEl.innerHTML = '<div class="cart-empty-message"><i class="fas fa-shopping-bag"></i><p>Your cart is empty</p></div>';
          } else {
            itemsEl.innerHTML = items.map(it => `
              <div class="cart-item">
                <img src="${it.image_url || it.image || ''}" class="cart-item-image" alt="">
                <div class="cart-item-details">
                  <div class="cart-item-name">${it.name || ''}</div>
                  <div class="cart-item-price">₱${(Number(it.price)||0).toFixed(2)} × ${it.quantity}</div>
                </div>
              </div>`).join('');
          }
          const footer = document.getElementById('cartDropdownFooter');
          if (footer) footer.style.display = items.length > 0 ? 'block' : 'none';
        }
        if (totalEl) totalEl.textContent = `₱${total.toFixed(2)}`;
        countEls.forEach(el => { if (el.id === 'cartCount') el.textContent = String(items.length); });
      } catch (_) {
        if (itemsEl) itemsEl.innerHTML = '<div class="cart-empty-message"><p>Unable to load cart</p></div>';
      }
    },

    bindEvents() {
      const notifBtn = document.getElementById('notificationBtn');
      const notifDropdown = document.getElementById('notificationDropdown');
      const msgBtn = document.getElementById('messageBtn');
      const msgDropdown = document.getElementById('messageDropdown');
      const cartBtn = document.getElementById('cartBtn');
      const cartDropdown = document.getElementById('cartDropdown');

      if (notifBtn && notifDropdown) {
        const toggle = (e) => {
          e?.preventDefault(); e?.stopPropagation();
          const show = notifDropdown.style.display === 'block' ? 'none' : 'block';
          notifDropdown.style.display = show;
          if (show === 'block') this.loadNotifications();
        };
        if (window.innerWidth > 768) {
          notifBtn.addEventListener('mouseenter', () => { notifDropdown.style.display = 'block'; this.loadNotifications(); });
          notifDropdown.addEventListener('mouseleave', () => { notifDropdown.style.display = 'none'; });
        } else {
          notifBtn.addEventListener('click', toggle);
          document.addEventListener('click', (e) => {
            if (!notifDropdown.contains(e.target) && !notifBtn.contains(e.target)) notifDropdown.style.display = 'none';
          });
        }
      }

      if (msgBtn && msgDropdown) {
        const toggle = (e) => { e?.preventDefault(); e?.stopPropagation();
          msgDropdown.style.display = msgDropdown.style.display === 'block' ? 'none' : 'block'; this.renderMessages(); };
        if (window.innerWidth > 768) {
          msgBtn.addEventListener('mouseenter', () => { msgDropdown.style.display = 'block'; this.renderMessages(); });
          msgDropdown.addEventListener('mouseleave', () => { msgDropdown.style.display = 'none'; });
        } else {
          msgBtn.addEventListener('click', toggle);
          document.addEventListener('click', (e) => {
            if (!msgDropdown.contains(e.target) && !msgBtn.contains(e.target)) msgDropdown.style.display = 'none';
          });
        }
      }

      if (cartBtn && cartDropdown) {
        const toggle = (e) => { e?.preventDefault(); e?.stopPropagation();
          const show = cartDropdown.style.display === 'block' ? 'none' : 'block';
          cartDropdown.style.display = show; if (show === 'block') this.loadCart(); };
        if (window.innerWidth > 768) {
          cartBtn.addEventListener('mouseenter', () => { cartDropdown.style.display = 'block'; this.loadCart(); });
          cartDropdown.addEventListener('mouseleave', () => { cartDropdown.style.display = 'none'; });
        } else {
          cartBtn.addEventListener('click', toggle);
          document.addEventListener('click', (e) => {
            if (!cartDropdown.contains(e.target) && !cartBtn.contains(e.target)) cartDropdown.style.display = 'none';
          });
        }
      }
    },

    init() {
      this.initAuthUI();
      this.bindEvents();
      // initial badge/cart fetch
      this.loadNotifications();
      this.loadCart();
    }
  };

  window.HeaderUI = HeaderUI;
  document.addEventListener('DOMContentLoaded', () => HeaderUI.init());
})();
