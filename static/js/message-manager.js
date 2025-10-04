(function(){
  // Optional shim to avoid runtime errors if AuthManager isn't loaded here
  if (typeof window.AuthManager === 'undefined') {
    window.AuthManager = {
      isLoggedIn: function(){ return false; }
    };
  }

  // Message Manager Class (copied from index.html, lightly adapted for globals)
  class MessageManager {
    constructor() {
      this.messages = [];
      this.unreadCount = 0;
      this.messageBtn = document.getElementById('messageBtn');
      this.messageDropdown = document.getElementById('messageDropdown');
      this.messageList = document.getElementById('messageList');
      this.isLoading = false;
      this.hideTimeout = null;
      
      this.init();
    }
    
    async init() {
      this.setupEventListeners();
      
      if (window.AuthManager && typeof AuthManager.isLoggedIn === 'function' && AuthManager.isLoggedIn()) {
        await this.loadMessages();
      } else {
        this.renderUnauthenticatedState();
      }
    }

    setupEventListeners() {
      if (!this.messageBtn || !this.messageDropdown) {
        console.warn('Message elements not found');
        return;
      }

      // Always support click/tap to toggle (desktop and mobile)
      this.messageBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.toggleDropdown();
      });

      document.addEventListener('click', (e) => {
        if (!this.messageBtn.contains(e.target) && 
            !this.messageDropdown.contains(e.target)) {
          this.hideDropdown();
        }
      });

      // Desktop hover enhancement
      if (window.innerWidth > 768) {
        this.messageBtn.addEventListener('mouseenter', () => {
          this.showDropdown();
        });

        this.messageDropdown.addEventListener('mouseenter', () => {
          clearTimeout(this.hideTimeout);
        });

        this.messageBtn.addEventListener('mouseleave', () => {
          this.hideTimeout = setTimeout(() => {
            if (!this.messageDropdown.matches(':hover')) {
              this.hideDropdown();
            }
          }, 100);
        });

        this.messageDropdown.addEventListener('mouseleave', () => {
          this.hideDropdown();
        });
      }

      // Mark all as read button
      const markAllReadBtn = document.getElementById('markAllMessagesRead');
      if (markAllReadBtn) {
        markAllReadBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.markAllAsRead();
        });
      }
    }

    showDropdown() {
      if (!this.messageDropdown) return;
      
      clearTimeout(this.hideTimeout);
      this.messageDropdown.style.display = 'block';
      this.messageDropdown.style.zIndex = '1060';
      
      if (window.AuthManager && typeof AuthManager.isLoggedIn === 'function' && AuthManager.isLoggedIn()) {
        if (this.messages.length === 0 && !this.isLoading) {
          this.loadMessages();
        }
      } else {
        this.renderUnauthenticatedState();
      }
    }

    hideDropdown() {
      if (this.messageDropdown) {
        this.messageDropdown.style.display = 'none';
      }
    }

    toggleDropdown() {
      if (this.messageDropdown.style.display === 'block') {
        this.hideDropdown();
      } else {
        this.showDropdown();
      }
    }

    async loadMessages() {
      if (this.isLoading) return;
      
      // Token-based backend loading could be added here akin to NotificationManager
      // For now, replicate the index.html sample behavior
      this.isLoading = true;
      
      if (this.messageList) {
        this.messageList.innerHTML = `
          <div class="loading-messages">
            <div class="spinner"></div>
            <p style="margin-top: 10px; font-size: 0.9rem; color: #666;">Loading messages...</p>
          </div>
        `;
      }

      try {
        this.messages = [
          {
            id: 1,
            sender: 'Customer Support',
            preview: 'Thank you for your recent order! Your items are being prepared for shipment.',
            time: '2 hours ago',
            is_read: false,
            avatar: 'CS'
          },
          {
            id: 2,
            sender: 'Order Updates',
            preview: 'Your order #12345 has been shipped and is on its way to you.',
            time: '1 day ago',
            is_read: true,
            avatar: 'OU'
          }
        ];
        
        this.unreadCount = this.messages.filter(msg => !msg.is_read).length;
        this.renderMessages();
        
      } catch (error) {
        console.error('Error loading messages:', error);
        this.handleMessageLoadError(error);
      } finally {
        this.isLoading = false;
      }
    }

    handleMessageLoadError(error) {
      if (this.messageList) {
        this.messageList.innerHTML = `
          <div class="message-empty">
            <i class="fas fa-exclamation-triangle"></i>
            <p>Failed to load messages</p>
            <small>${error.message}</small>
            <button onclick="messageManager.loadMessages()" 
                    class="btn btn-primary-custom btn-sm mt-3">
              <i class="fas fa-sync"></i> Retry
            </button>
          </div>
        `;
      }
    }

    renderUnauthenticatedState() {
      if (!this.messageList) return;
      
      this.messageList.innerHTML = `
        <div class="message-empty">
          <i class="fas fa-comments"></i>
          <p>Login to view messages</p>
          <small>Sign in to see your messages and communications</small>
          <a href="/templates/Authenticator/login.html" 
             class="btn btn-primary-custom btn-sm mt-3">
            <i class="fas fa-sign-in-alt"></i> Login
          </a>
        </div>
      `;
    }

    renderMessages() {
      if (!this.messageList) return;

      if (!this.messages || this.messages.length === 0) {
        this.messageList.innerHTML = `
          <div class="message-empty">
            <i class="fas fa-comments"></i>
            <p>No messages yet</p>
            <small>Your messages and communications will appear here</small>
          </div>
        `;
        return;
      }

      this.messageList.innerHTML = this.messages.map(message => `
        <div class="message-item ${message.is_read ? '' : 'unread'}" 
             data-id="${message.id}">
          <div class="message-avatar">
            ${message.avatar}
          </div>
          <div class="message-content">
            <div class="message-sender">${message.sender}</div>
            <div class="message-preview">${message.preview}</div>
            <div class="message-time">${message.time}</div>
          </div>
        </div>
      `).join('');
    }

    markAllAsRead() {
      this.messages.forEach(message => message.is_read = true);
      this.unreadCount = 0;
      this.renderMessages();
    }
  }

  // Expose globally
  window.MessageManager = MessageManager;
})();
