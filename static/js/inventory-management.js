document.addEventListener('DOMContentLoaded', function() {
      // Global variables
      let currentView = 'product';
      let inventoryData = [];
      let filteredData = [];

      // DOM elements
      const inventoryTableBody = document.getElementById('inventoryTableBody');
      const inventoryGridContainer = document.getElementById('inventoryGridContainer');
      const inventoryListContainer = document.getElementById('inventoryListContainer');
      const emptyState = document.getElementById('emptyState');
      const totalCount = document.getElementById('totalCount');
      const totalProducts = document.getElementById('totalProducts');
      const totalVariants = document.getElementById('totalVariants');
      const lowStockCount = document.getElementById('lowStockCount');
      const outOfStockCount = document.getElementById('outOfStockCount');
      const paginationInfo = document.getElementById('paginationInfo');
      const searchInput = document.getElementById('searchInput');
      const categoryFilter = document.getElementById('categoryFilter');
      const stockFilter = document.getElementById('stockFilter');
      const gridViewBtn = document.getElementById('gridViewBtn');
      const listViewBtn = document.getElementById('listViewBtn');
      const tableViewBtn = document.getElementById('tableViewBtn');
      
      // Current view mode
      let currentViewMode = 'grid'; // grid, list, table

      // Initialize
      initInventory();

      function initInventory() {
        setupEventListeners();
        loadInventoryData();
      }

      function setupEventListeners() {
        // View mode toggle
        if (gridViewBtn) gridViewBtn.addEventListener('click', () => switchViewMode('grid'));
        if (listViewBtn) listViewBtn.addEventListener('click', () => switchViewMode('list'));
        if (tableViewBtn) tableViewBtn.addEventListener('click', () => switchViewMode('table'));

        // Filters
        if (searchInput) searchInput.addEventListener('input', debounce(applyFilters, 300));
        if (categoryFilter) categoryFilter.addEventListener('change', applyFilters);
        if (stockFilter) stockFilter.addEventListener('change', applyFilters);

        // Sidebar toggle
        const sidebarToggle = document.getElementById('sidebarToggle');
        const sidebar = document.getElementById('sidebar');
        const sidebarOverlay = document.getElementById('sidebarOverlay');

        if (sidebarToggle) {
          sidebarToggle.addEventListener('click', () => {
            sidebar.classList.toggle('show');
            sidebarOverlay.classList.toggle('show');
          });
        }

        if (sidebarOverlay) {
          sidebarOverlay.addEventListener('click', () => {
            sidebar.classList.remove('show');
            sidebarOverlay.classList.remove('show');
          });
        }
      }

      function switchViewMode(mode) {
        currentViewMode = mode;
        
        // Update buttons
        if (gridViewBtn) gridViewBtn.classList.toggle('active', mode === 'grid');
        if (listViewBtn) listViewBtn.classList.toggle('active', mode === 'list');
        if (tableViewBtn) tableViewBtn.classList.toggle('active', mode === 'table');
        
        // Show/hide view containers
        const gridView = document.getElementById('gridView');
        const listView = document.getElementById('listView');
        const tableView = document.getElementById('tableView');
        
        if (gridView) gridView.style.display = mode === 'grid' ? 'block' : 'none';
        if (listView) listView.style.display = mode === 'list' ? 'block' : 'none';
        if (tableView) tableView.style.display = mode === 'table' ? 'block' : 'none';
        
        // Redisplay inventory
        displayInventory();
      }

      async function loadInventoryData() {
        try {
            showLoading();
            
            const token = localStorage.getItem('token'); // Changed from jwt_token to token
            if (!token) {
                window.location.href = '/templates/Authenticator/login.html';
                return;
            }

            const params = new URLSearchParams({
                search: searchInput ? searchInput.value : '',
                category: categoryFilter ? categoryFilter.value : '',
                stock_filter: stockFilter ? stockFilter.value : ''
            });

            const response = await fetch(`/api/seller/inventory?${params}`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                throw new Error('Failed to load inventory');
            }

            const data = await response.json();
            if (data.success) {
                inventoryData = data.items || [];
                filteredData = [...inventoryData];
                displayInventory();
            } else {
                throw new Error(data.error || 'Failed to load inventory');
            }
        } catch (error) {
            console.error('Error loading inventory:', error);
            showError('Failed to load inventory data');
        }
      }

      function displayInventory() {
        if (filteredData.length === 0) {
          showEmptyState();
          updateStats(); // Update stats even when empty
          return;
        }

        hideEmptyState();
        
        // Display based on current view mode
        if (currentViewMode === 'grid') {
          displayGridView();
        } else if (currentViewMode === 'list') {
          displayListView();
        } else if (currentViewMode === 'table') {
          displayTableView();
        }

        updateStats();
        updatePaginationInfo();
      }

function displayGridView() {
        if (!inventoryGridContainer) return;
        
        inventoryGridContainer.innerHTML = '';
        
        filteredData.forEach(item => {
          const productCard = document.createElement('div');
          productCard.className = 'col-lg-3 col-md-4 col-sm-6';
          
          // Determine which image to display
          const displayImage = getProductDisplayImage(item);
          
          productCard.innerHTML = `
            <div class="product-inventory-card">
              <div class="product-image">
                <img src="${displayImage.url}" alt="${escapeHtml(item.name)}" class="img-fluid" data-product-id="${item.id}">
                ${displayImage.colorIndicator ? `<div class="image-color-indicator" title="${displayImage.colorName}" style="position: absolute; top: 8px; left: 8px; width: 20px; height: 20px; border-radius: 50%; background-color: ${displayImage.colorHex}; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.2);"></div>` : ''}
                <div class="product-badges">
                  <span class="badge ${getStatusBadgeClass(item.total_stock)}">${getStatusText(item.total_stock)}</span>
                </div>
                <div class="product-actions">
                  <button class="action-btn" onclick="editProduct('${item.id}')" title="Edit Product">
                    <i class="fas fa-edit"></i>
                  </button>
                  <button class="action-btn" onclick="viewVariants('${item.id}')" title="View Variants">
                    <i class="fas fa-eye"></i>
                  </button>
                  <button class="action-btn delete-btn" onclick="deleteProduct('${item.id}')" title="Delete Product">
                    <i class="fas fa-trash"></i>
                  </button>
                </div>
                ${getColorSwatches(item)}
              </div>
              <div class="product-info">
                <h6 class="product-name">${escapeHtml(item.name)}</h6>
                <p class="product-category">${item.category || 'Uncategorized'}</p>
                <div class="product-stats">
                  <div class="stat-item">
                    <span class="stat-label">Stock:</span>
                    <span class="stat-value ${getStockColorClass(item.total_stock)}">${item.total_stock}</span>
                  </div>
                  <div class="stat-item">
                    <span class="stat-label">Variants:</span>
                    <span class="stat-value">${item.variant_count || 0}</span>
                  </div>
                  <div class="stat-item">
                    <span class="stat-label">Price:</span>
                    <span class="stat-value">${item.price_range || 'N/A'}</span>
                  </div>
                </div>
              </div>
              ${renderVariantThumbnails(item)}
            </div>
          `;
          inventoryGridContainer.appendChild(productCard);
          
          // Add hover functionality for color swatches
          setupColorSwatchHover(productCard, item);
        });
      }

function displayListView() {
        if (!inventoryListContainer) return;
        
        inventoryListContainer.innerHTML = '';
        
        filteredData.forEach(item => {
          const displayImage = getProductDisplayImage(item);
          const listItem = document.createElement('div');
          listItem.className = 'product-list-item';
          listItem.innerHTML = `
            <div class="product-image-small" style="position: relative;">
              <img src="${displayImage.url}" alt="${escapeHtml(item.name)}">
              ${displayImage.colorIndicator ? `<div class="image-color-indicator" title="${displayImage.colorName}" style="position: absolute; top: 4px; right: 4px; width: 12px; height: 12px; border-radius: 50%; background-color: ${displayImage.colorHex}; border: 1px solid white;"></div>` : ''}
            </div>
            <div class="product-details" style="width:100%">
              <div class="product-main-info">
                <h6 class="product-name">${escapeHtml(item.name)}</h6>
                <p class="product-category">${item.category || 'Uncategorized'}</p>
              </div>
              <div class="product-metrics">
                <div class="metric">
                  <span class="metric-label">Stock:</span>
                  <span class="metric-value ${getStockColorClass(item.total_stock)}">${item.total_stock}</span>
                </div>
                <div class="metric">
                  <span class="metric-label">Variants:</span>
                  <span class="metric-value">${item.variant_count || 0}</span>
                </div>
                <div class="metric">
                  <span class="metric-label">Price Range:</span>
                  <span class="metric-value">${item.price_range || 'N/A'}</span>
                </div>
              </div>
              ${renderVariantThumbnails(item)}
            </div>
            <div class="product-status">
              <span class="badge ${getStatusBadgeClass(item.total_stock)}">${getStatusText(item.total_stock)}</span>
            </div>
            <div class="product-actions">
              <button class="btn btn-sm btn-outline-primary me-1" onclick="editProduct('${item.id}')">
                <i class="fas fa-edit"></i> Edit
              </button>
              <button class="btn btn-sm btn-outline-info me-1" onclick="viewVariants('${item.id}')">
                <i class="fas fa-eye"></i> Variants
              </button>
              <button class="btn btn-sm btn-outline-danger" onclick="deleteProduct('${item.id}')">
                <i class="fas fa-trash"></i>
              </button>
            </div>
          `;
          inventoryListContainer.appendChild(listItem);
        });
      }

function displayTableView() {
        if (!inventoryTableBody) return;
        
        inventoryTableBody.innerHTML = '';
        
        filteredData.forEach(item => {
          const row = document.createElement('tr');
          const firstImage = getProductDisplayImage(item).url || item.image_url || '/static/image.png';
          row.innerHTML = `
            <td>
              <div class="product-image-table">
                <img src="${firstImage}" alt="${escapeHtml(item.name)}">
                ${renderVariantThumbnails(item)}
              </div>
            </td>
            <td>
              <div class="product-name-cell">
                <strong>${escapeHtml(item.name)}</strong>
                <small class="text-muted d-block">Added ${formatDate(item.created_at)}</small>
              </div>
            </td>
            <td><span class="category-tag">${item.category || 'Uncategorized'}</span></td>
            <td><span class="variants-count">${item.variant_count || 0} variants</span></td>
            <td><span class="stock-indicator ${getStockColorClass(item.total_stock)}">${item.total_stock}</span></td>
            <td><span class="price-range">${item.price_range || 'N/A'}</span></td>
            <td><span class="badge ${getStatusBadgeClass(item.total_stock)}">${getStatusText(item.total_stock)}</span></td>
            <td>
              <div class="table-actions">
                <button class="table-action-btn" onclick="editProduct('${item.id}')" title="Edit">
                  <i class="fas fa-edit"></i>
                </button>
                <button class="table-action-btn" onclick="viewVariants('${item.id}')" title="View Variants">
                  <i class="fas fa-eye"></i>
                </button>
                <button class="table-action-btn" onclick="deleteProduct('${item.id}')" title="Delete">
                  <i class="fas fa-trash"></i>
                </button>
              </div>
            </td>
          `;
          inventoryTableBody.appendChild(row);
        });
      }
      
      function updateStats() {
        const stats = calculateStats(inventoryData);
        
        if (totalProducts) totalProducts.textContent = stats.totalProducts;
        if (totalVariants) totalVariants.textContent = stats.totalVariants;
        if (lowStockCount) lowStockCount.textContent = stats.lowStock;
        if (outOfStockCount) outOfStockCount.textContent = stats.outOfStock;
        if (totalCount) totalCount.textContent = `${filteredData.length} products`;
      }
      
      function updatePaginationInfo() {
        if (paginationInfo) {
          if (filteredData.length === 0) {
            paginationInfo.textContent = 'No products to display';
          } else {
            paginationInfo.innerHTML = `Showing <strong>1-${filteredData.length}</strong> of <strong>${inventoryData.length}</strong> products`;
          }
        }
      }
      
      function calculateStats(data) {
        return {
          totalProducts: data.length,
          totalVariants: data.reduce((sum, item) => sum + (item.variant_count || 0), 0),
          lowStock: data.filter(item => item.total_stock > 0 && item.total_stock <= 10).length,
          outOfStock: data.filter(item => item.total_stock === 0).length
        };
      }
      
      function getStatusBadgeClass(stock) {
        if (stock === 0) return 'bg-danger';
        if (stock <= 10) return 'bg-warning';
        return 'bg-success';
      }
      
      function getStatusText(stock) {
        if (stock === 0) return 'Out of Stock';
        if (stock <= 10) return 'Low Stock';
        return 'In Stock';
      }
      
// Image display logic functions
      function getAllProductImageUrls(item) {
        // Build a list of all images: default image first, then unique variant images
        const urls = [];
        const defaultUrl = item.default_image_url || item.image_url;
        if (defaultUrl) urls.push(defaultUrl);

        if (item.color_variants && Array.isArray(item.color_variants)) {
          item.color_variants.forEach(variant => {
            const images = Array.isArray(variant.images) ? variant.images.slice() : [];
            images
              .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
              .forEach(img => {
                const url = img && (img.url || img);
                if (url && !urls.includes(url)) urls.push(url);
              });
          });
        }

        // Fallback placeholder when nothing exists
        if (urls.length === 0) urls.push('/static/image.png');
        return urls;
      }

      function renderVariantThumbnails(item) {
        const urls = getAllProductImageUrls(item);
        if (!urls || urls.length <= 1) return '';

        // Render small thumbnails row
        const thumbs = urls.map(u => `
          <img src="${u}" alt="thumb" onerror="this.style.visibility='hidden'" 
               style="width:48px;height:48px;object-fit:cover;border:1px solid #e9ecef;border-radius:6px;">
        `).join('');

        return `
          <div class="variant-thumbs" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;">
            ${thumbs}
          </div>
        `;
      }

      function getProductDisplayImage(item) {
        // Priority order:
        // 1. Default product image
        // 2. First color variant image (lowest display_order)
        // 3. Legacy image_url or placeholder image
        
        let displayImage = {
          url: '/static/image.png',
          colorIndicator: false,
          colorName: '',
          colorHex: ''
        };
        
        // 1) Prefer explicit default image if available
        if (item.default_image_url) {
          displayImage.url = item.default_image_url;
          return displayImage;
        }
        
        // 2) Otherwise, try first available color variant image
        if (item.color_variants && item.color_variants.length > 0) {
          const colorWithImage = item.color_variants
            .filter(variant => variant.images && variant.images.length > 0)
            .sort((a, b) => {
              const aOrder = (a.images[0]?.display_order ?? 999);
              const bOrder = (b.images[0]?.display_order ?? 999);
              return aOrder - bOrder || (a.color || '').localeCompare(b.color || '');
            })[0];
          
          if (colorWithImage) {
            const primaryImage = colorWithImage.images
              .slice()
              .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))[0];
            
            displayImage = {
              url: (primaryImage && (primaryImage.url || primaryImage)) || displayImage.url,
              colorIndicator: true,
              colorName: colorWithImage.color,
              colorHex: colorWithImage.color_hex || getColorHex(colorWithImage.color)
            };
            return displayImage;
          }
        }
        
        // 3) Fallbacks
        if (item.image_url) {
          displayImage.url = item.image_url; // Legacy field support
        }
        
        return displayImage;
      }
      
      function getColorSwatches(item) {
        if (!item.color_variants || item.color_variants.length <= 1) {
          return '';
        }
        
        const swatches = item.color_variants.slice(0, 5).map(variant => {
          const primaryImage = variant.images && variant.images.length > 0 
            ? (variant.images.sort((a, b) => (a.display_order || 0) - (b.display_order || 0))[0])
            : null;
          
          const imageUrl = primaryImage ? (primaryImage.url || primaryImage) : '';
          const colorHex = variant.color_hex || getColorHex(variant.color);
          
          return `<div class="color-swatch" 
                data-color-hex="${colorHex}" 
                data-color-name="${variant.color}" 
                data-image="${imageUrl}" 
                style="background-color: ${colorHex}; width: 16px; height: 16px; border-radius: 50%; border: 2px solid white; margin: 2px; cursor: pointer; box-shadow: 0 2px 4px rgba(0,0,0,0.2);" 
                title="${variant.color}"></div>`;
        }).join('');
        
        const moreCount = item.color_variants.length > 5 ? item.color_variants.length - 5 : 0;
        const moreIndicator = moreCount > 0 ? `<small class="text-muted">+${moreCount}</small>` : '';
        
        return `<div class="color-swatches" style="position: absolute; bottom: 8px; left: 8px; display: flex; align-items: center; flex-wrap: wrap;">
          ${swatches}
          ${moreIndicator}
        </div>`;
      }
      
      // Utility function to get hex color from color name
      function getColorHex(colorName) {
        const colorMap = {
          'black': '#000000',
          'white': '#FFFFFF',
          'red': '#FF0000',
          'blue': '#0000FF',
          'green': '#008000',
          'yellow': '#FFFF00',
          'pink': '#FFC0CB',
          'purple': '#800080',
          'gray': '#808080',
          'grey': '#808080',
          'brown': '#A52A2A',
          'beige': '#F5F5DC',
          'navy': '#000080',
          'orange': '#FFA500',
          'coral': '#FF7F50',
          'maroon': '#800000',
          'olive': '#808000',
          'teal': '#008080',
          'silver': '#C0C0C0',
          'gold': '#FFD700'
        };
        
        const lowerColorName = colorName.toLowerCase();
        return colorMap[lowerColorName] || '#808080'; // Default to gray if color not found
      }
      
      function setupColorSwatchHover(productCard, item) {
        const swatches = productCard.querySelectorAll('.color-swatch');
        const productImage = productCard.querySelector('.product-image img');
        const colorIndicator = productCard.querySelector('.image-color-indicator');
        
        if (!productImage) return;
        
        // Store original image data
        const originalImage = productImage.src;
        const originalColor = colorIndicator ? {
          hex: colorIndicator.style.backgroundColor,
          name: colorIndicator.title
        } : null;
        
        swatches.forEach(swatch => {
          swatch.addEventListener('mouseenter', () => {
            const newImage = swatch.dataset.image;
            const colorHex = swatch.dataset.colorHex;
            const colorName = swatch.dataset.colorName;
            
            if (newImage) {
              productImage.src = newImage;
              
              if (colorIndicator) {
                colorIndicator.style.backgroundColor = colorHex;
                colorIndicator.title = colorName;
              }
            }
          });
          
          swatch.addEventListener('mouseleave', () => {
            // Restore original image
            productImage.src = originalImage;
            
            if (colorIndicator && originalColor) {
              colorIndicator.style.backgroundColor = originalColor.hex;
              colorIndicator.title = originalColor.name;
            }
          });
        });
      }


      function applyFilters() {
        const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
        const categoryValue = categoryFilter ? categoryFilter.value : '';
        const stockValue = stockFilter ? stockFilter.value : '';

        filteredData = inventoryData.filter(item => {
          // Search filter
          if (searchTerm && !item.name.toLowerCase().includes(searchTerm)) {
            return false;
          }

          // Category filter
          if (categoryValue && item.category !== categoryValue) {
            return false;
          }

          // Stock filter
          const stock = item.total_stock;
          if (stockValue === 'low' && stock > 10) return false;
          if (stockValue === 'out' && stock > 0) return false;
          if (stockValue === 'in' && stock === 0) return false;

          return true;
        });

        displayInventory();
      }

      function showEmptyState() {
        if (emptyState) emptyState.style.display = 'block';
        
        // Hide all view containers
        const gridView = document.getElementById('gridView');
        const listView = document.getElementById('listView');
        const tableView = document.getElementById('tableView');
        
        if (gridView) gridView.style.display = 'none';
        if (listView) listView.style.display = 'none';
        if (tableView) tableView.style.display = 'none';
        
        const emptyMessage = document.getElementById('emptyMessage');
        if (emptyMessage) {
          emptyMessage.innerHTML = 'You haven\'t added any products yet.';
        }
      }

      function hideEmptyState() {
        if (emptyState) emptyState.style.display = 'none';
        
        // Show current view container
        const gridView = document.getElementById('gridView');
        const listView = document.getElementById('listView');
        const tableView = document.getElementById('tableView');
        
        if (gridView) gridView.style.display = currentViewMode === 'grid' ? 'block' : 'none';
        if (listView) listView.style.display = currentViewMode === 'list' ? 'block' : 'none';
        if (tableView) tableView.style.display = currentViewMode === 'table' ? 'block' : 'none';
      }

      function showLoading() {
        inventoryTableBody.innerHTML = `
          <tr>
            <td colspan="8" class="text-center py-4">
              <div class="spinner-border text-primary" role="status">
                <span class="visually-hidden">Loading...</span>
              </div>
            </td>
          </tr>
        `;
      }

      function showError(message) {
        inventoryTableBody.innerHTML = `
          <tr>
            <td colspan="8" class="text-center py-4 text-danger">
              <i class="fas fa-exclamation-triangle me-2"></i>${message}
            </td>
          </tr>
        `;
      }

      // Global functions
      window.viewVariants = async function(productId) {
        const modalEl = document.getElementById('variantModal');
        const detailsEl = document.getElementById('variantDetails');
        if (!modalEl || !detailsEl) return;
        
        // Find the product in current data
        const item = (filteredData || []).find(p => String(p.id) === String(productId)) ||
                     (inventoryData || []).find(p => String(p.id) === String(productId));
        
        if (!item) {
          detailsEl.innerHTML = '<div class="alert alert-warning">Product not found.</div>';
          new bootstrap.Modal(modalEl).show();
          return;
        }
        
        // Build variant content
        let html = '';
        
        // Default image section
        if (item.default_image_url || item.image_url) {
          const url = item.default_image_url || item.image_url;
          html += `
            <div class="mb-4">
              <h6 class="mb-2"><i class="fas fa-image me-2"></i>Default Image</h6>
              <img src="${url}" alt="${escapeHtml(item.name || 'Product')}" class="img-fluid rounded border" onerror="this.style.display='none'">
            </div>
          `;
        }
        
        // Color variants with images
        if (item.color_variants && item.color_variants.length > 0) {
          html += `
            <div class="mb-3">
              <h6 class="mb-2"><i class="fas fa-palette me-2"></i>Variant Images</h6>
            </div>
          `;
          
          item.color_variants.forEach(variant => {
            const colorName = variant.color || 'Variant';
            const colorHex = variant.color_hex || getColorHex(colorName);
            const images = Array.isArray(variant.images) ? variant.images.slice() : [];
            // Sort images by display_order if objects
            images.sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
            
            const urls = images.map(img => (img && (img.url || img))).filter(Boolean);
            
            html += `
              <div class="mb-3">
                <div class="d-flex align-items-center mb-2" style="gap:8px;">
                  <span class="d-inline-block" style="width:14px;height:14px;border-radius:50%;background:${colorHex};border:1px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.1)"></span>
                  <strong>${escapeHtml(colorName)}</strong>
                  <small class="text-muted">${urls.length} image(s)</small>
                </div>
                <div class="d-flex flex-wrap" style="gap:8px;">
                  ${urls.length > 0 ? urls.map(u => `
                    <img src="${u}" alt="${escapeHtml(colorName)}" class="rounded border" style="width:80px;height:80px;object-fit:cover;" onerror="this.style.display='none'">
                  `).join('') : `
                    <div class="text-muted" style="font-size:0.9rem;">No images for this variant</div>
                  `}
                </div>
              </div>
            `;
          });
        } else {
          html += `<div class="alert alert-info">This product has no color variants configured.</div>`;
        }
        
        detailsEl.innerHTML = html;
        new bootstrap.Modal(modalEl).show();
      };

      window.editProduct = function(productId) {
        showToast('Edit product functionality coming soon!', 'info');
      };

      window.editVariant = async function(variantId) {
        // Implementation for editing variant
        const variant = filteredData.find(item => item.variant_id == variantId);
        if (!variant) return;

        document.getElementById('editVariantId').value = variantId;
        document.getElementById('editStock').value = variant.stock;
        document.getElementById('editPrice').value = variant.price;

        const modal = new bootstrap.Modal(document.getElementById('editVariantModal'));
        modal.show();
      };

      window.saveVariantChanges = async function() {
        // Implementation for saving variant changes
        showToast('Save variant changes functionality coming soon!', 'info');
      };

      window.deleteProduct = function(productId) {
        if (confirm('Are you sure you want to delete this product and all its variants?')) {
          showToast('Delete product functionality coming soon!', 'warning');
        }
      };

      window.deleteVariant = function(variantId) {
        if (confirm('Are you sure you want to delete this variant?')) {
          showToast('Delete variant functionality coming soon!', 'warning');
        }
      };

      // Utility functions
      function getStockColorClass(stock) {
        if (stock === 0) return 'text-danger';
        if (stock <= 10) return 'text-warning';
        return 'text-success';
      }

      function escapeHtml(text) {
        const map = {
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#039;'
        };
        return text.replace(/[&<>"']/g, m => map[m]);
      }

      function formatDate(dateString) {
        if (!dateString) return 'Unknown';
        return new Date(dateString).toLocaleDateString();
      }

      function debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
          const later = () => {
            clearTimeout(timeout);
            func(...args);
          };
          clearTimeout(timeout);
          timeout = setTimeout(later, wait);
        };
      }

      function showToast(message, type = 'info') {
        // Simple toast implementation
        const toast = document.createElement('div');
        toast.className = `alert alert-${type} position-fixed`;
        toast.style.cssText = 'top: 20px; right: 20px; z-index: 9999; max-width: 300px;';
        toast.innerHTML = `
          ${message}
          <button type="button" class="btn-close ms-2" onclick="this.parentElement.remove()"></button>
        `;
        document.body.appendChild(toast);
        
        setTimeout(() => toast.remove(), 5000);
      }
    });