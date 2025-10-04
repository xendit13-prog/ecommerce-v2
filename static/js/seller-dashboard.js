// Unified auth helpers to match public pages
function getValidToken() {
  const keys = ['auth_token','jwt_token','token','authToken'];
  for (const k of keys) {
    const v = localStorage.getItem(k);
    if (v && v !== 'null' && v !== 'undefined') return v;
  }
  return null;
}
function getStoredUser() {
  const keys = ['auth_user','user_info','logged_in_user','loggedInUser','user'];
  for (const k of keys) {
    const raw = localStorage.getItem(k);
    if (!raw || raw === 'null' || raw === 'undefined') continue;
    try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_) {
      return { email: String(raw), name: String(raw).split('@')[0] };
    }
  }
  return null;
}

document.addEventListener('DOMContentLoaded', async function() {
    try {
        // Get auth data
        const token = getValidToken();
        const userInfo = getStoredUser();

        if (!token || !userInfo) {
            console.log('No authentication found');
            window.location.href = '/templates/Authenticator/login.html';
            return;
        }

        // Check if user is a seller
        if (userInfo.role !== 'seller') {
            console.log('Not a seller account');
            showToast('Access denied. Seller account required.', 'error');
            window.location.href = '/templates/Public/index.html';
            return;
        }

        // Initialize dashboard components
        initializeSidebar();
        await loadDashboardStats();
        
        // Load initial inventory if on inventory section
        const inventorySection = document.getElementById('inventorySection');
        if (inventorySection && inventorySection.classList.contains('active')) {
            await loadInventory();
        }

    } catch (error) {
        console.error('Dashboard initialization error:', error);
        showToast('Failed to initialize dashboard', 'error');
    }
});

function initializeSidebar() {
  const sidebarToggle = document.getElementById('sidebarToggle');
  const adminSidebar = document.getElementById('adminSidebar');
  const mobileToggle = document.getElementById('mobileToggle');

  if (sidebarToggle && adminSidebar) {
    sidebarToggle.addEventListener('click', () => {
      adminSidebar.classList.toggle('collapsed');
    });
  }

  if (mobileToggle && adminSidebar) {
    mobileToggle.addEventListener('click', () => {
      adminSidebar.classList.toggle('collapsed');
    });
  }
}

async function loadDashboardStats() {
    try {
        const token = getValidToken();
        if (!token) {
            window.location.href = '/templates/Authenticator/login.html';
            return;
        }

        const response = await fetch('/api/seller/dashboard-stats', {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        if (!response.ok) {
            throw new Error('Failed to fetch dashboard stats');
        }

        const data = await response.json();

        // Update dashboard stats
        document.getElementById('statRevenue').textContent = `₱${data.total_revenue.toFixed(2)}`;
        document.getElementById('statOrders').textContent = data.total_orders;
        document.getElementById('statProducts').textContent = data.total_products;
        document.getElementById('statPending').textContent = data.pending_orders;

    } catch (error) {
        console.error('Error loading dashboard stats:', error);
        // Show error message to user
        const dashboardSection = document.getElementById('dashboardSection');
        if (dashboardSection) {
            dashboardSection.innerHTML = `
                <div class="alert alert-danger">
                    Failed to load dashboard statistics. Please try refreshing the page.
                </div>
            `;
        }
    }
}

function checkAuthentication() {
    const token = getValidToken();
    const userInfo = getStoredUser();
    
    if (!token || !userInfo) {
        window.location.href = '/templates/Authenticator/login.html';
        return false;
    }

    if (userInfo.role !== 'seller') {
        window.location.href = '/templates/Public/index.html';
        return false;
    }

    return true;
}

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user_info');
    window.location.href = '/templates/Public/index.html';
} 

// Export functions for use in other scripts
window.logout = logout;
window.loadDashboardStats = loadDashboardStats;
document.addEventListener('DOMContentLoaded', function() {
      // Sidebar functionality
      const adminSidebar = document.getElementById('adminSidebar');
      const sidebarToggle = document.getElementById('sidebarToggle');
      const mobileToggle = document.getElementById('mobileToggle');

      if (sidebarToggle && adminSidebar) {
        sidebarToggle.addEventListener('click', () => {
          adminSidebar.classList.toggle('collapsed');
        });
      }

      if (mobileToggle && adminSidebar) {
        mobileToggle.addEventListener('click', () => {
          adminSidebar.classList.toggle('collapsed');
        });
      }

      // Navigation
      const navLinks = document.querySelectorAll('.admin-sidebar .nav-item[data-section]');
      const contentSections = document.querySelectorAll('.content-section');
      
      navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          const clickable = e.target.closest('.nav-item');
          const targetSection = clickable.dataset.section;
          
          // Update active nav
          navLinks.forEach(nl => nl.classList.remove('active'));
          clickable.classList.add('active');
          
          // Update active section
          contentSections.forEach(section => section.classList.remove('active'));
          const targetElement = document.getElementById(targetSection + 'Section');
          if (targetElement) {
            targetElement.classList.add('active');
          }

          // On mobile just collapse sidebar
          const adminSidebar = document.getElementById('adminSidebar');
          if (window.innerWidth < 992 && adminSidebar) {
            adminSidebar.classList.add('collapsed');
          }
        });
      });

      // Highlight active sidebar item by current URL
      (function setActiveLinkByURL() {
        const links = document.querySelectorAll('.admin-sidebar a.nav-item');
        let matched = false;
        links.forEach(link => {
          const href = link.getAttribute('href');
          if (!href) return;
          // Normalize case and compare end of path to support absolute paths
          try {
            const current = window.location.pathname.toLowerCase();
            const target = href.toLowerCase();
            if (current.endsWith(target)) {
              links.forEach(l => l.classList.remove('active'));
              link.classList.add('active');
              matched = true;
            }
          } catch (err) {}
        });
        // If no match, keep existing active (e.g., dashboard by default)
      })();

      // IMPROVED PRODUCT FORM FUNCTIONALITY
      const PRESET_COLORS = {
        'Black': '#000000', 'White': '#FFFFFF', 'Gray': '#808080', 'Navy': '#000080',
        'Red': '#FF0000', 'Blue': '#0000FF', 'Green': '#008000', 'Yellow': '#FFFF00',
        'Pink': '#FFC0CB', 'Purple': '#800080', 'Orange': '#FFA500', 'Brown': '#8B4513',
        'Beige': '#F5DEB3', 'Khaki': '#F0E68C', 'Maroon': '#800000', 'Teal': '#008080'
      };

      let currentStep = 1;
      let selectedSizes = new Set();
      let productVariants = new Map(); // size -> [{color, price, stock}]

      // Step navigation
      const steps = document.querySelectorAll('.step');
      const formSteps = document.querySelectorAll('.form-step');
      const prevBtn = document.getElementById('prevStep');
      const nextBtn = document.getElementById('nextStep');
      const submitBtn = document.getElementById('submitProduct');

      function updateStepDisplay() {
        // Update step indicators
        steps.forEach((step, index) => {
          const stepNum = index + 1;
          step.classList.remove('active', 'completed');
          if (stepNum < currentStep) {
            step.classList.add('completed');
          } else if (stepNum === currentStep) {
            step.classList.add('active');
          }
        });

        // Update form steps
        formSteps.forEach((step, index) => {
          step.classList.remove('active');
          if (index + 1 === currentStep) {
            step.classList.add('active');
          }
        });

        // Update navigation buttons
        prevBtn.style.visibility = currentStep > 1 ? 'visible' : 'hidden';
        nextBtn.style.display = currentStep < 3 ? 'inline-block' : 'none';
        submitBtn.style.display = currentStep === 3 ? 'inline-block' : 'none';
      }

      nextBtn.addEventListener('click', () => {
        if (validateCurrentStep()) {
          if (currentStep === 2) {
            generateProductSummary();
          }
          currentStep = Math.min(3, currentStep + 1);
          updateStepDisplay();
        }
      });

      prevBtn.addEventListener('click', () => {
        currentStep = Math.max(1, currentStep - 1);
        updateStepDisplay();
      });

      function validateCurrentStep() {
        if (currentStep === 1) {
          const name = document.querySelector('[name="name"]').value.trim();
          const image = document.querySelector('[name="image"]').files[0];
          if (!name) {
            showToast('Please enter a product name', 'error');
            return false;
          }
          if (!image) {
            showToast('Please select a product image', 'error');
            return false;
          }
          return true;
        } else if (currentStep === 2) {
          if (selectedSizes.size === 0) {
            showToast('Please select at least one size', 'error');
            return false;
          }
          
          let hasVariants = false;
          for (const size of selectedSizes) {
            const variants = productVariants.get(size) || [];
            if (variants.length > 0) {
              hasVariants = true;
              break;
            }
          }
          
          if (!hasVariants) {
            showToast('Please add at least one color variant with price and stock', 'error');
            return false;
          }
          return true;
        }
        return true;
      }

      // Size selection
      const sizePills = document.querySelectorAll('.size-pill');
      const sizeColorGrid = document.getElementById('sizeColorGrid');

      sizePills.forEach(pill => {
        pill.addEventListener('click', () => {
          const size = pill.dataset.size;
          
          if (pill.classList.contains('selected')) {
            // Deselect size
            pill.classList.remove('selected');
            selectedSizes.delete(size);
            productVariants.delete(size);
          } else {
            // Select size
            pill.classList.add('selected');
            selectedSizes.add(size);
            if (!productVariants.has(size)) {
              productVariants.set(size, []);
            }
          }
          
          updateSizeColorGrid();
        });
      });

      function updateSizeColorGrid() {
        if (selectedSizes.size === 0) {
          sizeColorGrid.innerHTML = `
            <div class="empty-state">
              <i class="fas fa-tshirt"></i>
              <p>Select sizes above to start configuring colors, prices, and stock</p>
            </div>
          `;
          return;
        }

        sizeColorGrid.innerHTML = '';
        
        selectedSizes.forEach(size => {
          const sizeSection = createSizeSection(size);
          sizeColorGrid.appendChild(sizeSection);
        });
      }

      function createSizeSection(size) {
        const variants = productVariants.get(size) || [];
        const hasColors = variants.length > 0;
        
        const section = document.createElement('div');
        section.className = `size-section ${hasColors ? 'has-colors' : ''}`;
        section.innerHTML = `
          <div class="size-header">
            <div class="size-title">
              <span class="size-badge">${escapeHtml(size)}</span>
              <span class="variant-count">${variants.length} variant${variants.length !== 1 ? 's' : ''}</span>
            </div>
            <button type="button" class="btn btn-sm btn-outline-danger" onclick="removeSize('${escapeHtml(size)}')">
              <i class="fas fa-times"></i>
            </button>
          </div>
          
          <div class="color-variants" id="variants-${escapeHtml(size)}">
            ${variants.map((variant, index) => createVariantHTML(size, variant, index)).join('')}
            <div class="add-color-btn" onclick="showColorSelector('${escapeHtml(size)}')">
              <i class="fas fa-plus"></i>
              <span>Add Color Variant</span>
            </div>
          </div>
        `;
        
        return section;
      }

      function createVariantHTML(size, variant, index) {
        return `
          <div class="color-variant" style="position: relative;">
            <div class="color-header">
              <div class="color-dot" style="background: ${variant.color};"></div>
              <div class="color-name">${variant.colorName}</div>
            </div>
            <div class="variant-inputs">
              <div class="input-group input-group-sm">
                <span class="input-group-text">$</span>
                <input type="number" class="form-control" step="0.01" min="0" 
                       value="${variant.price}" placeholder="Price"
                       onchange="updateVariant('${size}', ${index}, 'price', this.value)">
              </div>
              <input type="number" class="form-control form-control-sm" min="0" 
                     value="${variant.stock}" placeholder="Stock"
                     onchange="updateVariant('${size}', ${index}, 'stock', this.value)">
            </div>
            <button type="button" class="remove-variant-btn" onclick="removeVariant('${size}', ${index})">
              <i class="fas fa-times"></i>
            </button>
          </div>
        `;
      }

      // Global functions for onclick handlers
      window.removeSize = function(size) {
        selectedSizes.delete(size);
        productVariants.delete(size);
        document.querySelector(`[data-size="${size}"]`).classList.remove('selected');
        updateSizeColorGrid();
      };

      window.showColorSelector = function(size) {
        // Create modal for color selection
        const colorModal = document.createElement('div');
        colorModal.className = 'modal fade';
        colorModal.innerHTML = `
          <div class="modal-dialog">
            <div class="modal-content">
              <div class="modal-header">
                <h6 class="modal-title">Add Color for ${size}</h6>
                <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
              </div>
              <div class="modal-body">
                <div class="preset-colors">
                  ${Object.entries(PRESET_COLORS).map(([name, hex]) => `
                    <div class="preset-color-btn" data-color-name="${name}" data-color-hex="${hex}">
                      <div class="color-preview" style="background: ${hex};"></div>
                      <span>${name}</span>
                    </div>
                  `).join('')}
                </div>
                <hr>
                <div class="d-flex gap-2 align-items-center">
                  <input type="color" id="customColor" class="form-control" style="width: 60px;">
                  <input type="text" id="customColorName" class="form-control" placeholder="Custom color name">
                  <button type="button" class="btn btn-sm btn-outline-primary" onclick="addCustomColor('${size}')">Add</button>
                </div>
              </div>
            </div>
          </div>
        `;
        
        document.body.appendChild(colorModal);
        const modal = new bootstrap.Modal(colorModal);
        modal.show();
        
        // Add event listeners for preset colors
        colorModal.querySelectorAll('.preset-color-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            addColorVariant(size, btn.dataset.colorName, btn.dataset.colorHex);
            modal.hide();
          });
        });
        
        colorModal.addEventListener('hidden.bs.modal', () => {
          document.body.removeChild(colorModal);
        });
      };

      window.addCustomColor = function(size) {
        const colorInput = document.getElementById('customColor');
        const nameInput = document.getElementById('customColorName');
        const colorName = nameInput.value.trim();
        
        if (!colorName) {
          showToast('Please enter a color name', 'error');
          return;
        }
        
        addColorVariant(size, colorName, colorInput.value);
        bootstrap.Modal.getInstance(document.querySelector('.modal.show')).hide();
      };

      function addColorVariant(size, colorName, colorHex) {
        const variants = productVariants.get(size) || [];
        
        // Check if color already exists
        if (variants.some(v => v.colorName === colorName)) {
          showToast('This color already exists for this size', 'error');
          return;
        }
        
        variants.push({
          colorName: colorName,
          color: colorHex,
          price: 0,
          stock: 0
        });
        
        productVariants.set(size, variants);
        updateSizeColorGrid();
      }

      window.updateVariant = function(size, index, field, value) {
        const variants = productVariants.get(size);
        if (variants && variants[index]) {
          variants[index][field] = parseFloat(value) || 0;
        }
      };

      window.removeVariant = function(size, index) {
        const variants = productVariants.get(size);
        if (variants) {
          variants.splice(index, 1);
          updateSizeColorGrid();
        }
      };

      function generateProductSummary() {
        const formData = new FormData(document.getElementById('addProductForm'));
        const name = formData.get('name');
        const category = formData.get('category');
        const description = formData.get('description');
        
        let totalVariants = 0;
        let totalStock = 0;
        let minPrice = Infinity;
        let maxPrice = 0;
        
        const variantsList = [];
        
        productVariants.forEach((variants, size) => {
          variants.forEach(variant => {
            if (variant.price > 0) {
              totalVariants++;
              totalStock += variant.stock || 0;
              minPrice = Math.min(minPrice, variant.price);
              maxPrice = Math.max(maxPrice, variant.price);
              
              variantsList.push(`
                <div class="d-flex justify-content-between align-items-center py-1">
                  <div class="d-flex align-items-center gap-2">
                    <div class="color-dot" style="background: ${variant.color}; width: 16px; height: 16px;"></div>
                    <span>${size} - ${variant.colorName}</span>
                  </div>
                  <div class="text-end">
                    <div>${variant.price.toFixed(2)}</div>
                    <small class="text-muted">${variant.stock} in stock</small>
                  </div>
                </div>
              `);
            }
          });
        });
        
        const priceRange = minPrice === maxPrice ? 
          `${minPrice.toFixed(2)}` : 
          `${minPrice.toFixed(2)} - ${maxPrice.toFixed(2)}`;
        
        document.getElementById('productSummary').innerHTML = `
          <div class="summary-item">
            <strong>Product Name:</strong>
            <span>${escapeHtml(name)}</span>
          </div>
          <div class="summary-item">
            <strong>Category:</strong>
            <span>${escapeHtml(category || 'Not specified')}</span>
          </div>
          <div class="summary-item">
            <strong>Description:</strong>
            <span>${escapeHtml(description || 'No description')}</span>
          </div>
          <div class="summary-item">
            <strong>Total Variants:</strong>
            <span>${totalVariants}</span>
          </div>
          <div class="summary-item">
            <strong>Total Stock:</strong>
            <span>${totalStock} items</span>
          </div>
          <div class="summary-item">
            <strong>Price Range:</strong>
            <span>${priceRange}</span>
          </div>
          <div class="mt-3">
            <strong>Variants:</strong>
            <div class="mt-2" style="max-height: 200px; overflow-y: auto;">
              ${variantsList.join('')}
            </div>
          </div>
        `;
      }

      // Form submission
      document.getElementById('addProductForm').addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const token = localStorage.getItem('token'); // Changed from 'jwt_token' to 'token'
        if (!token) {
          showToast('Please log in to add products', 'error');
          return;
        }
        
        const formData = new FormData(this);
        
        // Add variant data - this matches your Flask API structure
        const sizeColorData = {};
        productVariants.forEach((variants, size) => {
          const colorEntries = {};
          variants.forEach(variant => {
            if (variant.price > 0) {
              colorEntries[variant.colorName] = {
                price: variant.price,
                stock: variant.stock || 0,
                color: variant.color
              };
            }
          });
          if (Object.keys(colorEntries).length > 0) {
            sizeColorData[size] = colorEntries;
          }
        });
        
        formData.set('size_color_data', JSON.stringify(sizeColorData));
        
        const submitBtn = document.getElementById('submitProduct');
        submitBtn.disabled = true;
        const prevText = submitBtn.innerHTML;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-1"></i> Saving...';
        
        try {
          // Make actual API call to your Flask backend
          const response = await fetch('/api/products', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`
            },
            body: formData
          });
          
          const data = await response.json();
          
          if (response.ok) {
            showToast('Product added successfully! It will now appear in the market.', 'success');
            
            // Reset form
            this.reset();
            currentStep = 1;
            selectedSizes.clear();
            productVariants.clear();
            updateStepDisplay();
            updateSizeColorGrid();
            
            // Reset size pills
            sizePills.forEach(pill => pill.classList.remove('selected'));
            
            // Close modal
            bootstrap.Modal.getInstance(document.getElementById('addProductModal')).hide();
            
            // Refresh inventory if we're on that page
            if (document.getElementById('inventorySection').classList.contains('active')) {
              loadInventory();
            }
            
            // Update dashboard stats
            loadDashboardStats();
            
          } else {
            throw new Error(data.error || 'Failed to add product');
          }
          
        } catch (error) {
          console.error('Product submission error:', error);
          showToast('Failed to add product: ' + error.message, 'error');
        } finally {
          submitBtn.disabled = false;
          submitBtn.innerHTML = prevText;
        }
      });

      // Load seller's inventory
      async function loadInventory() {
        const token = getValidToken();
        const user = getStoredUser() || {};
        
        if (!token || !user.id) return;
        
        try {
          const response = await fetch(`/api/products?seller_id=${user.id}`, {
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });
          
          const data = await response.json();
          
          if (response.ok) {
            displayInventory(data.products || []);
          } else {
            console.error('Failed to load inventory:', data.error);
          }
        } catch (error) {
          console.error('Error loading inventory:', error);
        }
      }

      function displayInventory(products) {
        const tbody = document.querySelector('#inventorySection tbody');
        if (!tbody) return;
        
        if (products.length === 0) {
          tbody.innerHTML = `
            <tr>
              <td colspan="6" class="text-center text-muted py-4">
                <i class="fas fa-box-open fa-3x mb-3 d-block"></i>
                No products found. Add your first product to get started!
              </td>
            </tr>
          `;
          return;
        }
        
        tbody.innerHTML = products.map(product => {
          const variantCount = Object.keys(product.size_color_stock || {}).reduce((total, size) => {
            return total + Object.keys(product.size_color_stock[size] || {}).length;
          }, 0);
          
          const totalStock = Object.values(product.size_color_stock || {}).reduce((total, sizeData) => {
            return total + Object.values(sizeData).reduce((sizeTotal, colorData) => {
              return sizeTotal + (colorData.stock || 0);
            }, 0);
          }, 0);
          
          const prices = [];
          Object.values(product.size_color_stock || {}).forEach(sizeData => {
            Object.values(sizeData).forEach(colorData => {
              if (colorData.price > 0) prices.push(colorData.price);
            });
          });
          
          const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
          const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
          const priceRange = minPrice === maxPrice ? 
            `${minPrice.toFixed(2)}` : 
            `${minPrice.toFixed(2)} - ${maxPrice.toFixed(2)}`;
          
          return `
            <tr>
              <td>
                <div class="d-flex align-items-center gap-2">
                  <img src="${product.image_url || '/static/images/placeholder.jpg'}" 
                       class="rounded" alt="Product" style="width: 48px; height: 48px; object-fit: cover;">
                  <div>
                    <div class="fw-medium">${escapeHtml(product.name)}</div>
                    <small class="text-muted">Created ${formatDate(product.created_at)}</small>
                  </div>
                </div>
              </td>
              <td>${escapeHtml(product.category || 'Uncategorized')}</td>
              <td>
                <span class="badge bg-light text-dark">${variantCount} variant${variantCount !== 1 ? 's' : ''}</span>
              </td>
              <td>
                <span class="text-${totalStock > 0 ? 'success' : 'danger'} fw-medium">
                  ${totalStock} in stock
                </span>
              </td>
              <td>${priceRange}</td>
              <td>
                <button class="btn btn-sm btn-outline-primary me-1" onclick="editProduct(${product.id})">
                  <i class="fas fa-edit"></i> Edit
                </button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteProduct(${product.id})">
                  <i class="fas fa-trash"></i> Delete
                </button>
              </td>
            </tr>
          `;
        }).join('');
      }

      function formatDate(dateString) {
        if (!dateString) return 'Unknown';
        const date = new Date(dateString);
        const now = new Date();
        const diffTime = Math.abs(now - date);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        if (diffDays === 1) return 'today';
        if (diffDays === 2) return 'yesterday';
        if (diffDays <= 7) return `${diffDays - 1} days ago`;
        return date.toLocaleDateString();
      }

      // Load dashboard stats
      async function loadDashboardStats() {
        const token = getValidToken();
        const user = getStoredUser() || {};
        
        if (!token || !user.id) return;
        
        try {
          const response = await fetch(`/api/products?seller_id=${user.id}`, {
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });
          
          const data = await response.json();
          
          if (response.ok) {
            const products = data.products || [];
            const totalProducts = products.length;
            let totalStock = 0;
            let totalRevenue = 0;
            
            products.forEach(product => {
              Object.values(product.size_color_stock || {}).forEach(sizeData => {
                Object.values(sizeData).forEach(colorData => {
                  totalStock += colorData.stock || 0;
                  // This is potential revenue, not actual sales
                  totalRevenue += (colorData.stock || 0) * (colorData.price || 0);
                });
              });
            });
            
            // Update stats display
            const statElements = {
              'statRevenue': `${totalRevenue.toFixed(2)}`,
              'statOrders': '0', // You'd need to fetch actual orders
              'statProducts': totalProducts.toString(),
              'statPending': '0' // You'd need to fetch pending orders
            };
            
            Object.entries(statElements).forEach(([id, value]) => {
              const element = document.getElementById(id);
              if (element) element.textContent = value;
            });
          }
        } catch (error) {
          console.error('Error loading dashboard stats:', error);
        }
      }

      // Global functions for inventory management
      window.editProduct = function(productId) {
        showToast('Edit functionality coming soon!', 'info');
      };

      window.deleteProduct = function(productId) {
        if (confirm('Are you sure you want to delete this product?')) {
          // Implement delete functionality
          showToast('Delete functionality coming soon!', 'info');
        }
      };

      // Load initial data when switching to inventory section
      const inventoryNavLink = document.querySelector('[data-section="inventory"]');
      if (inventoryNavLink) {
        inventoryNavLink.addEventListener('click', () => {
          setTimeout(loadInventory, 100); // Small delay to ensure section is active
        });
      }

      // Load dashboard stats on page load
      loadDashboardStats();

      // Utility functions
      function showToast(message, type = 'info') {
        const colors = {
          success: 'var(--accent-coral)',
          error: 'var(--accent-pink)', 
          info: 'var(--primary-dark)'
        };
        
        const toast = document.createElement('div');
        toast.className = 'toast align-items-center text-white';
        toast.style = `position:fixed;top:20px;right:20px;min-width:250px;z-index:1055;background:${colors[type]};border-radius:8px;`;
        toast.innerHTML = `
          <div class="d-flex">
            <div class="toast-body">${message}</div>
            <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
          </div>
        `;
        
        document.body.appendChild(toast);
        const bsToast = new bootstrap.Toast(toast, { delay: 4000 });
        bsToast.show();
        
        toast.addEventListener('hidden.bs.toast', () => toast.remove());
      }

      function escapeHtml(text) {
        const map = {
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#039;'
        };
        return text.replace(/[&<>"']/g, function(m) { return map[m]; });
      }

      // Initialize
      updateStepDisplay();
    });

