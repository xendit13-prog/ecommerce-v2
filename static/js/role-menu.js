// Enhanced User Menu and Authentication System
(function () {
  'use strict';
  
  let currentUser = null;
  let userDropdownOpen = false;

  // Initialize when DOM is loaded
  document.addEventListener('DOMContentLoaded', function () {
    initializeUserSystem();
    setupEventListeners();
  });

  function initializeUserSystem() {
    // Get user info from various storage locations
    currentUser = getCurrentUser();
    updateUIBasedOnAuthState();
    updateRoleSpecificContent();
  }

  function getCurrentUser() {
    const userInfo = localStorage.getItem('user_info');
    const loggedInUser = localStorage.getItem('loggedInUser');
    const token = localStorage.getItem('token');

    let user = null;

    try {
      if (userInfo) {
        user = JSON.parse(userInfo);
      } else if (loggedInUser) {
        const parsed = JSON.parse(loggedInUser);
        user = parsed;
      }
    } catch (e) {
      // Handle legacy string format
      if (loggedInUser && typeof loggedInUser === 'string' && loggedInUser.includes('@')) {
        user = { email: loggedInUser, role: 'buyer' };
      }
    }

    // Validate user has required properties
    if (user && (!user.role || !user.email)) {
      user.role = user.role || 'buyer';
      user.name = user.name || user.email?.split('@')[0] || 'User';
    }

    return user;
  }

  function updateUIBasedOnAuthState() {
    const authLinks = document.getElementById('authLinks');
    const userDropdownContainer = document.getElementById('userDropdownContainer');
    const roleDropdown = document.getElementById('roleDropdown');

    if (currentUser) {
      // User is logged in - show user dropdown, hide auth links
      if (authLinks) authLinks.style.display = 'none';
      if (userDropdownContainer) {
        userDropdownContainer.style.display = 'block';
        populateUserDropdown();
      }
      if (roleDropdown) roleDropdown.style.display = 'none'; // Hide old role dropdown
    } else {
      // User is not logged in - show auth links, hide user dropdown
      if (authLinks) authLinks.style.display = 'flex';
      if (userDropdownContainer) userDropdownContainer.style.display = 'none';
      if (roleDropdown) roleDropdown.style.display = 'inline-block'; // Show old role dropdown for guests
    }
  }

  function populateUserDropdown() {
    if (!currentUser) return;

    // Update profile button
    const userName = document.getElementById('userName');
    const userRole = document.getElementById('userRole');
    const userAvatar = document.getElementById('userAvatar');

    if (userName) userName.textContent = currentUser.name || 'User';
    if (userRole) {
      // Only show role for sellers, riders, and admins - hide for buyers
      if (currentUser.role === 'buyer') {
        userRole.textContent = '';
        userRole.style.display = 'none';
      } else {
        userRole.textContent = currentUser.role || '';
        userRole.style.display = 'block';
      }
    }
    if (userAvatar) {
      // You could add logic here to show user's actual avatar image
      const initial = (currentUser.name || currentUser.email || 'U').charAt(0).toUpperCase();
      userAvatar.innerHTML = initial;
    }

    // Update dropdown header
    const dropdownUserName = document.getElementById('dropdownUserName');
    const dropdownUserEmail = document.getElementById('dropdownUserEmail');
    const dropdownUserRole = document.getElementById('dropdownUserRole');
    const userAvatarLarge = document.querySelector('.user-avatar-large');

    if (dropdownUserName) dropdownUserName.textContent = currentUser.name || 'User';
    if (dropdownUserEmail) dropdownUserEmail.textContent = currentUser.email || '';
    if (dropdownUserRole) {
      // Only show role badge for sellers, riders, and admins - hide for buyers
      if (currentUser.role === 'buyer') {
        dropdownUserRole.style.display = 'none';
      } else {
        dropdownUserRole.textContent = currentUser.role || '';
        dropdownUserRole.style.display = 'inline-block';
      }
    }
    if (userAvatarLarge) {
      const initial = (currentUser.name || currentUser.email || 'U').charAt(0).toUpperCase();
      userAvatarLarge.innerHTML = initial;
    }

    // Update role-specific dashboard links
    updateRoleDashboardSection();
  }

  function updateRoleDashboardSection() {
    const roleDashboardSection = document.getElementById('roleDashboardSection');
    const roleDivider = document.getElementById('roleDivider');
    
    if (!roleDashboardSection || !currentUser) return;

    let dashboardHTML = '';

    switch (currentUser.role) {
      case 'seller':
        dashboardHTML = `
          <a href="/templates/SellerDashboard/sellerdashboard.html" class="dropdown-item">
            <i class="fas fa-store"></i>
            <span>Seller Dashboard</span>
          </a>
          <a href="/templates/SellerDashboard/inventory.html" class="dropdown-item">
            <i class="fas fa-boxes"></i>
            <span>Inventory</span>
          </a>
          <a href="/templates/SellerDashboard/add_product.html" class="dropdown-item">
            <i class="fas fa-plus-circle"></i>
            <span>Add Product</span>
          </a>`;
        break;
      case 'rider':
        dashboardHTML = `
          <a href="/templates/RiderDashboard/rider-dashboard.html" class="dropdown-item">
            <i class="fas fa-bicycle"></i>
            <span>Rider Dashboard</span>
          </a>
          <a href="#" class="dropdown-item">
            <i class="fas fa-route"></i>
            <span>Active Deliveries</span>
          </a>`;
        break;
      case 'admin':
        dashboardHTML = `
          <a href="/admin/dashboard" class="dropdown-item">
            <i class="fas fa-crown"></i>
            <span>Admin Dashboard</span>
          </a>
          <a href="/admin/users" class="dropdown-item">
            <i class="fas fa-users-cog"></i>
            <span>User Management</span>
          </a>`;
        break;
      default:
        // For buyers, show become seller/rider options
        dashboardHTML = `
          <a href="/templates/Public/become-seller.html" class="dropdown-item">
            <i class="fas fa-store"></i>
            <span>Become a Seller</span>
          </a>
          <a href="/templates/Public/become-rider.html" class="dropdown-item">
            <i class="fas fa-motorcycle"></i>
            <span>Become a Rider</span>
          </a>`;
    }

    roleDashboardSection.innerHTML = dashboardHTML;
    
    // Show/hide divider based on content
    if (roleDivider) {
      roleDivider.style.display = dashboardHTML.trim() ? 'block' : 'none';
    }
  }

  function setupEventListeners() {
    // User profile button click
    const userProfileBtn = document.getElementById('userProfileBtn');
    const userDropdownMenu = document.getElementById('userDropdownMenu');
    const logoutBtn = document.getElementById('logoutBtn');

    if (userProfileBtn && userDropdownMenu) {
      userProfileBtn.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        toggleUserDropdown();
      });

      // Close dropdown when clicking outside
      document.addEventListener('click', function(e) {
        if (!userProfileBtn.contains(e.target) && !userDropdownMenu.contains(e.target)) {
          closeUserDropdown();
        }
      });
    }

    // Logout functionality is handled by inline onclick in HTML
    // Removed duplicate handler to prevent double logout issue
  }

  function toggleUserDropdown() {
    const userProfileBtn = document.getElementById('userProfileBtn');
    const userDropdownMenu = document.getElementById('userDropdownMenu');
    
    if (!userProfileBtn || !userDropdownMenu) return;

    if (userDropdownOpen) {
      closeUserDropdown();
    } else {
      openUserDropdown();
    }
  }

  function openUserDropdown() {
    const userProfileBtn = document.getElementById('userProfileBtn');
    const userDropdownMenu = document.getElementById('userDropdownMenu');
    
    if (!userProfileBtn || !userDropdownMenu) return;

    userProfileBtn.classList.add('active');
    userDropdownMenu.classList.add('show');
    userDropdownOpen = true;
  }

  function closeUserDropdown() {
    const userProfileBtn = document.getElementById('userProfileBtn');
    const userDropdownMenu = document.getElementById('userDropdownMenu');
    
    if (!userProfileBtn || !userDropdownMenu) return;

    userProfileBtn.classList.remove('active');
    userDropdownMenu.classList.remove('show');
    userDropdownOpen = false;
  }

  // handleLogout function removed - logout is now handled by AuthManager.logout() in index.html

  function updateRoleSpecificContent() {
    // Legacy support for old role dropdown system
    updateRoleMenu();
  }

  // Legacy updateRoleMenu function for backward compatibility
  function updateRoleMenu() {
    const userInfo = JSON.parse(localStorage.getItem('user_info') || '{}');
    const roleDropdownMenu = document.getElementById('roleDropdownMenu');
    
    if (!roleDropdownMenu) return;

    if (userInfo && userInfo.role === 'seller') {
        roleDropdownMenu.innerHTML = `
            <li><a class="dropdown-item" href="/templates/SellerDashboard/sellerdashboard.html">
                <i class="fas fa-store me-2"></i>Seller Dashboard</a>
            </li>`;
    } else if (userInfo && userInfo.role === 'rider') {
        roleDropdownMenu.innerHTML = `
            <li><a class="dropdown-item" href="/templates/RiderDashboard/rider-dashboard.html">
                <i class="fas fa-bicycle me-2"></i>Rider Dashboard</a>
            </li>`;
    } else {
        roleDropdownMenu.innerHTML = `
            <li><a class="dropdown-item" href="/templates/Public/become-seller.html">
                <i class="fas fa-user-plus me-2"></i>Become a Seller</a></li>
            <li><a class="dropdown-item" href="/templates/Public/become-rider.html">
                <i class="fas fa-motorcycle me-2"></i>Become a Rider</a></li>`;
    }
  }

  // Global functions for external access
  window.UserSystem = {
    getCurrentUser: () => currentUser,
    refreshUser: () => {
      currentUser = getCurrentUser();
      updateUIBasedOnAuthState();
      updateRoleSpecificContent();
    }
  };
  
  // Legacy global function
  window.updateRoleMenu = updateRoleMenu;
})();

function updateRoleMenu() {
    const userInfo = JSON.parse(localStorage.getItem('user_info') || '{}');
    const roleDropdownMenu = document.getElementById('roleDropdownMenu');
    
    if (!roleDropdownMenu) return;

    if (userInfo && userInfo.role === 'seller') {
        roleDropdownMenu.innerHTML = `
            <li><a class="dropdown-item" href="/templates/SellerDashboard/sellerdashboard.html">
                <i class="fas fa-store me-2"></i>Seller Dashboard</a>
            </li>`;
    } else if (userInfo && userInfo.role === 'rider') {
        roleDropdownMenu.innerHTML = `
            <li><a class="dropdown-item" href="/templates/RiderDashboard/rider-dashboard.html">
                <i class="fas fa-bicycle me-2"></i>Rider Dashboard</a>
            </li>`;
    } else {
        roleDropdownMenu.innerHTML = `
            <li><a class="dropdown-item" href="/templates/Public/become-seller.html">
                <i class="fas fa-user-plus me-2"></i>Become a Seller</a></li>
            <li><a class="dropdown-item" href="/templates/Public/become-rider.html">
                <i class="fas fa-motorcycle me-2"></i>Become a Rider</a></li>`;
    }
}

// Call this when page loads
document.addEventListener('DOMContentLoaded', function() {
    updateRoleMenu();
});
