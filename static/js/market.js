        (function() {
            "use strict";

            // API Configuration
            const API_CONFIG = {
                BASE_URL: 'http://localhost:5000/api',
                ENDPOINTS: {
                    PRODUCTS: '/products',
                    CATEGORIES: '/categories',
                    SELLERS: '/sellers'
                }
            };

            // Configuration
            const CART_KEY = "bellaFashionCart";
            const CART_COUNT_KEY = "cart_count";
            const USER_INFO_KEYS = ["user_info", "loggedInUser"];
            const TOKEN_KEY = "jwt_token";
            const PLACEHOLDER_IMG = "/static/uploads/products/placeholder.svg";

            // State management
            const state = {
                page: 1,
                per_page: 24,
                sort_by: "relevance",
                search: "",
                total: 0,
                pages: 0,
                filters: {
                    categories: [],
                    sizes: [],
                    rating: null,
                    priceMin: "",
                    priceMax: "",
                },
                products: [],
                categories: [],
                loading: false
            };

            // Initialize the application
            document.addEventListener("DOMContentLoaded", () => {
                initializeCartSystem();
                initializeAuthState();
                initializeFilters();
                initializeSearch();
                initializePagination();
                initializeMobileFilters();
                loadInitialData();
            });

            async function apiRequest(endpoint, options = {}) {
                const url = `${API_CONFIG.BASE_URL}${endpoint}`;
                const token = localStorage.getItem(TOKEN_KEY);
                
                const defaultOptions = {
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token && { 'Authorization': `Bearer ${token}` })
                    }
                };

                try {
                    console.log('Making API request to:', url);
                    const response = await fetch(url, { ...defaultOptions, ...options });
                    
                    if (!response.ok) {
                        throw new Error(`HTTP error! status: ${response.status}`);
                    }
                    
                    const data = await response.json();
                    console.log('API response:', data);
                    return data;
                } catch (error) {
                    console.error('API request failed:', error);
                    throw error;
                }
            }

            async function fetchProducts(params = {}) {
                const queryParams = new URLSearchParams();
                
                // Add pagination
                queryParams.append('page', params.page || state.page);
                queryParams.append('per_page', params.per_page || state.per_page);
                
                // Add sorting
                queryParams.append('sort_by', params.sort_by || state.sort_by);
                
                // Add search
                if (params.search || state.search) {
                    queryParams.append('search', params.search || state.search);
                }
                
                // Add filters
                if (state.filters.categories.length > 0) {
                    queryParams.append('category', state.filters.categories[0]);
                }
                
                if (state.filters.sizes.length > 0) {
                    state.filters.sizes.forEach(size => {
                        queryParams.append('sizes[]', size);
                    });
                }
                
                if (state.filters.rating) {
                    queryParams.append('rating', state.filters.rating);
                }
                
                if (state.filters.priceMin) {
                    queryParams.append('price_min', state.filters.priceMin);
                }
                
                if (state.filters.priceMax) {
                    queryParams.append('price_max', state.filters.priceMax);
                }
                
                // Add stock filter - only show products with stock > 0
                queryParams.append('stock_min', 1);
                
                console.log('Fetching products with params:', queryParams.toString());
                return apiRequest(`${API_CONFIG.ENDPOINTS.PRODUCTS}?${queryParams}`);
            }

            async function fetchCategories() {
                return apiRequest(API_CONFIG.ENDPOINTS.CATEGORIES);
            }

            // Load initial data
            async function loadInitialData() {
                state.loading = true;
                showLoadingState();

                try {
                    // Load categories for filters
                    try {
                        await loadCategories();
                    } catch (error) {
                        console.warn('Failed to load categories from API, using defaults:', error);
                        useDefaultCategories();
                    }
                    
                    // Load initial products
                    await loadProducts();
                } catch (error) {
                    console.error('Failed to load initial data:', error);
                    showErrorState('Failed to load products. Please check your connection and try again.');
                } finally {
                    state.loading = false;
                }
            }

            async function loadCategories() {
                try {
                    const categoriesData = await fetchCategories();
                    state.categories = categoriesData.categories || categoriesData;
                    renderCategoryFilters();
                } catch (error) {
                    console.error('Failed to load categories:', error);
                    throw error;
                }
            }

            function useDefaultCategories() {
                state.categories = [
                    { id: 1, name: 'Dresses', slug: 'dresses' },
                    { id: 2, name: 'Tops', slug: 'tops' },
                    { id: 3, name: 'Bottoms', slug: 'bottoms' },
                    { id: 4, name: 'Outerwear', slug: 'outerwear' },
                    { id: 5, name: 'Activewear', slug: 'activewear' },
                    { id: 6, name: 'Accessories', slug: 'accessories' },
                    { id: 7, name: 'Footwear', slug: 'footwear' }
                ];
                renderCategoryFilters();
            }

            async function loadProducts() {
                state.loading = true;
                showLoadingState();

                try {
                    const response = await fetchProducts({
                        page: state.page,
                        per_page: state.per_page,
                        sort_by: state.sort_by,
                        search: state.search
                    });
                    
                    state.products = response.products || response.data || [];
                    state.total = response.meta?.total || state.products.length;
                    state.pages = response.meta?.pages || Math.ceil(state.total / state.per_page);
                    
                    renderProducts(state.products);
                    updateProductCount(state.total);
                    updatePagination();
                } catch (error) {
                    console.error('Failed to load products:', error);
                    showErrorState('Failed to load products. Please try again.');
                }
                
                state.loading = false;
            }

            function showLoadingState() {
                const grid = document.getElementById("productsGrid");
                if (grid) {
                    grid.innerHTML = `
                        <div class="products-loading">
                            <div class="loading-spinner"></div>
                            <p>Loading products...</p>
                        </div>
                    `;
                }
            }

            function showErrorState(message) {
                const grid = document.getElementById("productsGrid");
                if (grid) {
                    grid.innerHTML = `
                        <div class="no-products">
                            <i class="fas fa-exclamation-triangle" style="color: var(--accent-coral);"></i>
                            <p style="font-size: 1.1rem; margin: 0;">${message}</p>
                            <button onclick="window.location.reload()" class="btn" style="margin-top: 1rem; padding: 0.5rem 1rem; background: var(--primary-dark); color: white; border: none; border-radius: 8px; cursor: pointer;">
                                Try Again
                            </button>
                        </div>
                    `;
                }
            }

            // Render dynamic filter options
            function renderCategoryFilters() {
                const container = document.getElementById('categoryFilters');
                if (!container || !state.categories.length) return;

                container.innerHTML = state.categories.map(category => `
                    <div class="filter-option">
                        <input type="checkbox" id="category-${category.slug}" value="${category.slug}">
                        <label for="category-${category.slug}">${escapeHtml(category.name)}</label>
                    </div>
                `).join('');

                // Add event listeners
                container.querySelectorAll('input[type="checkbox"]').forEach(checkbox => {
                    checkbox.addEventListener('change', handleFilterChange);
                });
            }

            // Cart system initialization
            function initializeCartSystem() {
                if (!localStorage.getItem(CART_COUNT_KEY)) {
                    localStorage.setItem(CART_COUNT_KEY, "0");
                }
                updateCartCountDisplay();
                
                window.addEventListener("storage", (e) => {
                    if (e.key === CART_KEY || e.key === CART_COUNT_KEY) {
                        updateCartCountDisplay();
                    }
                });
            }

            function updateCartCountDisplay() {
                const cartCountEl = document.querySelector(".cart-count");
                if (cartCountEl) {
                    const count = parseInt(localStorage.getItem(CART_COUNT_KEY) || "0", 10);
                    cartCountEl.textContent = isNaN(count) ? 0 : count;
                }
            }

            // Auth state management
            function initializeAuthState() {
                const authLinks = document.getElementById("authLinks");
                const userInfo = getUserInfo();
                
                if (authLinks && userInfo) {
                    const userName = userInfo.name || userInfo.email?.split("@")[0] || "User";
                    authLinks.innerHTML = `
                        <div class="dropdown">
                            <a class="nav-link dropdown-toggle" href="#" role="button" data-bs-toggle="dropdown" style="color: var(--primary-dark); font-weight: 600;">
                                Hi, ${escapeHtml(userName)}
                            </a>
                            <ul class="dropdown-menu dropdown-menu-end">
                                <li><a class="dropdown-item" href="profile.html"><i class="fas fa-user-circle me-2"></i>Profile</a></li>
                                <li><a class="dropdown-item" href="orders.html"><i class="fas fa-box me-2"></i>My Orders</a></li>
                                <li><hr class="dropdown-divider"></li>
                                <li><a class="dropdown-item text-danger" href="#" id="logoutBtn"><i class="fas fa-sign-out-alt me-2"></i>Logout</a></li>
                            </ul>
                        </div>
                    `;
                    
                    const logoutBtn = document.getElementById("logoutBtn");
                    if (logoutBtn) {
                        logoutBtn.addEventListener("click", (e) => {
                            e.preventDefault();
                            USER_INFO_KEYS.forEach(key => localStorage.removeItem(key));
                            localStorage.removeItem(TOKEN_KEY);
                            location.reload();
                        });
                    }
                }
            }

            function getUserInfo() {
                for (const key of USER_INFO_KEYS) {
                    const data = localStorage.getItem(key);
                    if (data) {
                        try {
                            return JSON.parse(data);
                        } catch {
                            return { email: data };
                        }
                    }
                }
                return null;
            }

            // Filter system
            function initializeFilters() {
                // Rating filters
                document.querySelectorAll('input[name="rating"]').forEach(radio => {
                    radio.addEventListener("change", handleFilterChange);
                });
                
                // Size filters
                document.querySelectorAll('#sizeFilters input[type="checkbox"]').forEach(checkbox => {
                    checkbox.addEventListener('change', handleFilterChange);
                });
                
                // Price range filters
                const priceMin = document.getElementById("priceMin");
                const priceMax = document.getElementById("priceMax");
                
                if (priceMin) {
                    priceMin.addEventListener("input", debounce(handleFilterChange, 500));
                }
                
                if (priceMax) {
                    priceMax.addEventListener("input", debounce(handleFilterChange, 500));
                }
                
                // Clear filters
                const clearFiltersBtn = document.getElementById("clearFilters");
                if (clearFiltersBtn) {
                    clearFiltersBtn.addEventListener("click", clearAllFilters);
                }
                
                // Sort functionality
                const sortSelect = document.getElementById("sortSelect");
                if (sortSelect) {
                    sortSelect.addEventListener("change", handleSortChange);
                }
            }

            function handleFilterChange() {
                collectFilters();
                state.page = 1; // Reset to first page when filters change
                loadProducts();
            }

            function collectFilters() {
                // Categories
                state.filters.categories = Array.from(document.querySelectorAll('#categoryFilters input[type="checkbox"]:checked'))
                    .map(cb => cb.value);
                
                // Sizes
                state.filters.sizes = Array.from(document.querySelectorAll('#sizeFilters input[type="checkbox"]:checked'))
                    .map(cb => cb.value.toUpperCase());
                
                // Rating
                const ratingRadio = document.querySelector('input[name="rating"]:checked');
                state.filters.rating = ratingRadio ? parseInt(ratingRadio.value) : null;
                
                // Price range
                state.filters.priceMin = document.getElementById("priceMin")?.value || "";
                state.filters.priceMax = document.getElementById("priceMax")?.value || "";
            }

            function clearAllFilters() {
                // Clear checkboxes and radios
                document.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);
                document.querySelectorAll('input[type="radio"]').forEach(rb => rb.checked = false);
                
                // Clear price inputs
                const priceMin = document.getElementById("priceMin");
                const priceMax = document.getElementById("priceMax");
                if (priceMin) priceMin.value = "";
                if (priceMax) priceMax.value = "";
                
                // Reset state
                state.filters = {
                    categories: [],
                    sizes: [],
                    rating: null,
                    priceMin: "",
                    priceMax: ""
                };
                
                state.page = 1;
                loadProducts();
            }

            function handleSortChange() {
                const sortSelect = document.getElementById("sortSelect");
                if (!sortSelect) return;
                
                state.sort_by = sortSelect.value;
                state.page = 1; // Reset to first page when sort changes
                loadProducts();
            }

            // Search functionality
            function initializeSearch() {
                const searchInput = document.querySelector(".search-input");
                if (searchInput) {
                    searchInput.addEventListener("input", debounce(handleSearchChange, 300));
                }
            }

            function handleSearchChange(e) {
                state.search = e.target.value.trim();
                state.page = 1; // Reset to first page when search changes
                loadProducts();
            }

            // Pagination functionality
            function initializePagination() {
                const pagination = document.getElementById("pagination");
                if (!pagination) return;

                // Add event listeners to page buttons
                pagination.addEventListener("click", (e) => {
                    if (e.target.matches(".page-btn") && !e.target.disabled) {
                        const page = e.target.dataset.page;
                        
                        if (page === "prev") {
                            if (state.page > 1) {
                                state.page--;
                                loadProducts();
                            }
                        } else if (page === "next") {
                            if (state.page < state.pages) {
                                state.page++;
                                loadProducts();
                            }
                        } else if (page) {
                            state.page = parseInt(page);
                            loadProducts();
                        }
                    }
                });
            }

            function updatePagination() {
                const pagination = document.getElementById("pagination");
                if (!pagination) return;

                const totalPages = state.pages;
                const currentPage = state.page;
                
                if (totalPages <= 1) {
                    pagination.innerHTML = '';
                    return;
                }
                
                let paginationHTML = `
                    <button class="page-btn" data-page="prev" ${currentPage <= 1 ? 'disabled' : ''}>
                        <i class="fas fa-chevron-left"></i>
                    </button>
                `;

                // Always show first page
                paginationHTML += `<button class="page-btn ${currentPage === 1 ? 'active' : ''}" data-page="1">1</button>`;

                // Show ellipsis if current page is far from start
                if (currentPage > 4) {
                    paginationHTML += '<span class="page-ellipsis">•••</span>';
                }

                // Show pages around current page
                const start = Math.max(2, currentPage - 1);
                const end = Math.min(totalPages - 1, currentPage + 1);

                for (let i = start; i <= end; i++) {
                    if (i !== 1 && i !== totalPages) {
                        paginationHTML += `<button class="page-btn ${currentPage === i ? 'active' : ''}" data-page="${i}">${i}</button>`;
                    }
                }

                // Show ellipsis if current page is far from end
                if (currentPage < totalPages - 3) {
                    paginationHTML += '<span class="page-ellipsis">•••</span>';
                }

                // Always show last page (if more than 1 page)
                if (totalPages > 1) {
                    paginationHTML += `<button class="page-btn ${currentPage === totalPages ? 'active' : ''}" data-page="${totalPages}">${totalPages}</button>`;
                }

                paginationHTML += `
                    <button class="page-btn" data-page="next" ${currentPage >= totalPages ? 'disabled' : ''}>
                        <i class="fas fa-chevron-right"></i>
                    </button>
                `;

                pagination.innerHTML = paginationHTML;
            }

            // Mobile filters
            function initializeMobileFilters() {
                const mobileFilterToggle = document.getElementById('mobileFilterToggle');
                const filtersSidebar = document.getElementById('filtersSidebar');
                
                if (mobileFilterToggle && filtersSidebar) {
                    mobileFilterToggle.addEventListener('click', () => {
                        filtersSidebar.classList.toggle('active');
                        document.body.style.overflow = filtersSidebar.classList.contains('active') ? 'hidden' : '';
                    });

                    // Close filters when clicking outside
                    document.addEventListener('click', (e) => {
                        if (!filtersSidebar.contains(e.target) && !mobileFilterToggle.contains(e.target)) {
                            filtersSidebar.classList.remove('active');
                            document.body.style.overflow = '';
                        }
                    });
                }
            }

            // Product rendering
            function renderProducts(products) {
                const grid = document.getElementById("productsGrid");
                if (!grid) return;

                if (!products || products.length === 0) {
                    grid.innerHTML = `
                        <div class="no-products">
                            <i class="fas fa-search"></i>
                            <p style="font-size: 1.1rem; margin: 0;">No products found matching your criteria.</p>
                        </div>
                    `;
                    return;
                }

                grid.innerHTML = products.map(product => createProductCard(product)).join('');

                // Add event listeners to product cards for navigation to product detail
                grid.querySelectorAll('.product-card').forEach(card => {
                    card.addEventListener('click', (e) => {
                        // Don't navigate if clicking on action buttons
                        if (e.target.closest('.product-action-btn')) {
                            return;
                        }
                        
                        const productId = card.dataset.productId;
                        if (productId) {
                            window.location.href = `product.html?id=${productId}`;
                        }
                    });
                });

                // Add event listeners to action buttons (eye icon)
                grid.querySelectorAll('.product-action-btn').forEach(button => {
                    button.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        
                        const productId = e.target.closest('.product-card')?.dataset.productId;
                        if (productId) {
                            window.location.href = `product.html?id=${productId}`;
                        }
                    });
                });
            }

            function createProductCard(product) {
                // Get price range from all sizes/colors if available
                let minPrice = product.price;
                let maxPrice = product.price;
                
                if (product.size_color_stock) {
                    const prices = [];
                    Object.values(product.size_color_stock).forEach(colorVariants => {
                        Object.values(colorVariants).forEach(variant => {
                            const price = variant.effective_price || variant.price || product.price;
                            prices.push(price);
                        });
                    });
                    
                    if (prices.length > 0) {
                        minPrice = Math.min(...prices);
                        maxPrice = Math.max(...prices);
                    }
                }

                const priceDisplay = minPrice === maxPrice ? 
                    `₱${minPrice.toFixed(2)}` : 
                    `₱${minPrice.toFixed(2)} - ₱${maxPrice.toFixed(2)}`;

                // Calculate discount if original price exists
                let discountHTML = '';
                let badgeHTML = '';
                if (product.original_price && product.original_price > minPrice) {
                    const discountPercent = Math.round(((product.original_price - minPrice) / product.original_price) * 100);
                    discountHTML = `<span class=\"original-price\">₱${product.original_price.toFixed(2)}</span>`;
                    badgeHTML = `<div class=\"product-badge\">-${discountPercent}%</div>`;
                }

                const displayImage = getProductDisplayImage(product);

                return `
                    <div class="product-card" data-product-id="${product.id}">
                        <div class="product-image-container">
                            <img src="${displayImage}" alt="${escapeHtml(product.name)}" class="product-image" 
                                 onerror="this.src='${PLACEHOLDER_IMG}'">
                            ${badgeHTML}
                            <div class="product-actions">
                                <button class="product-action-btn" title="View Product">
                                    <i class="fas fa-eye"></i>
                                </button>
                            </div>
                        </div>
                        <div class="product-info">
                            <h3 class="product-title">${escapeHtml(product.name)}</h3>
                            <div class="product-price">
                                <span class="current-price">${priceDisplay}</span>
                                ${discountHTML}
                            </div>
                            <div class="product-rating">
                                ${generateStarRating(product.rating || 0)}
                                <span class="rating-count">(${product.review_count || 0})</span>
                            </div>
                        </div>
                    </div>
                `;
            }

            function updateProductCount(count) {
                const productCountEl = document.getElementById("productCount");
                if (productCountEl) {
                    productCountEl.textContent = `${count} products found`;
                }
            }

            // Utility functions
            function generateStarRating(rating) {
                const fullStars = Math.floor(rating);
                const hasHalfStar = rating % 1 >= 0.5;
                const emptyStars = 5 - fullStars - (hasHalfStar ? 1 : 0);
                
                let stars = '';
                
                for (let i = 0; i < fullStars; i++) {
                    stars += '<i class="fas fa-star"></i>';
                }
                
                if (hasHalfStar) {
                    stars += '<i class="fas fa-star-half-alt"></i>';
                }
                
                for (let i = 0; i < emptyStars; i++) {
                    stars += '<i class="far fa-star"></i>';
                }
                
                return stars;
            }

            function escapeHtml(text) {
                const div = document.createElement('div');
                div.textContent = text;
                return div.innerHTML;
            }

            // Choose the best image to display for a product card
            function getProductDisplayImage(product) {
                // 1) explicit default image
                if (product.default_image_url) return product.default_image_url;
                // 2) legacy single image fields
                if (product.image_url) return product.image_url;
                if (product.image) return product.image;
                // 3) first variant image from variant_images
                if (Array.isArray(product.variant_images) && product.variant_images.length > 0) {
                    const first = product.variant_images[0];
                    return first.image_url || first.url || first;
                }
                // 4) look into size_color_stock for any image_url
                if (product.size_color_stock) {
                    try {
                        for (const colorVariants of Object.values(product.size_color_stock)) {
                            for (const variant of Object.values(colorVariants)) {
                                if (variant.image_url) return variant.image_url;
                            }
                        }
                    } catch (_) {}
                }
                // 5) fallback placeholder
                return PLACEHOLDER_IMG;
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

            function showToast(message, type = "info") {
                // Remove existing toasts
                const existingToasts = document.querySelectorAll('.custom-toast');
                existingToasts.forEach(toast => toast.remove());
                
                const toast = document.createElement('div');
                toast.className = `custom-toast custom-toast-${type}`;
                toast.innerHTML = `
                    <div class="toast-content">
                        <i class="fas ${type === 'success' ? 'fa-check-circle' : type === 'error' ? 'fa-exclamation-circle' : 'fa-info-circle'}"></i>
                        <span>${escapeHtml(message)}</span>
                    </div>
                `;
                
                document.body.appendChild(toast);
                
                // Show toast
                setTimeout(() => {
                    toast.classList.add('show');
                }, 10);
                
                // Hide after 3 seconds
                setTimeout(() => {
                    toast.classList.remove('show');
                    setTimeout(() => {
                        if (toast.parentNode) {
                            toast.parentNode.removeChild(toast);
                        }
                    }, 300);
                }, 3000);
            }

            // Make functions available globally for HTML event handlers
            window.clearAllFilters = clearAllFilters;
            window.handleSortChange = handleSortChange;
            window.handleSearchChange = handleSearchChange;
            window.handleFilterChange = handleFilterChange;
        })();

        
