document.addEventListener('DOMContentLoaded', function() {
  // Product form functionality
  const formSteps = document.querySelectorAll('.form-step');
  const stepIndicators = document.querySelectorAll('.step');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const submitBtn = document.getElementById('submitBtn');
  const form = document.getElementById('addProductForm');
  let currentStep = 1;
  
  // Separate size and color management
  const sizePills = document.querySelectorAll('.size-pill');
  const presetColorBtns = document.querySelectorAll('.preset-color-btn');
  const addCustomColorBtn = document.getElementById('addCustomColorBtn');
  const customColorName = document.getElementById('customColorName');
  const customColorPicker = document.getElementById('customColorPicker');
  
  const colorsConfigGrid = document.getElementById('colorsConfigGrid');
  
  // Data storage
  const selectedSizes = new Set();
  const selectedColors = new Map(); // color hex -> {name, hex}
  const colorConfigs = {}; // color -> {name, images}
  const variantMatrix = {}; // size_color -> {size, color, colorName, price, discountPrice, stock, colorImages}
  
  // Toast notification function
  function showToast(message, type = 'info') {
    const colors = {
      success: '#28a745',
      error: '#dc3545', 
      info: '#007bff'
    };
    
    const toast = document.createElement('div');
    toast.className = 'toast align-items-center text-white';
    toast.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      min-width: 250px;
      z-index: 1055;
      background: ${colors[type]};
      border-radius: 8px;
      padding: 10px 15px;
      margin-bottom: 10px;
    `;
    toast.innerHTML = `
      <div class="d-flex">
        <div class="toast-body">${message}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" onclick="this.parentElement.parentElement.remove()"></button>
      </div>
    `;
    const style = document.createElement('style');
    style.textContent = `
        .is-invalid {
            border-color: #dc3545 !important;
            background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' width='12' height='12' fill='none' stroke='%23dc3545'%3e%3ccircle cx='6' cy='6' r='4.5'/%3e%3cpath stroke-linejoin='round' d='M5.8 3.6h.4L6 6.5z'/%3e%3ccircle cx='6' cy='8.2' r='.6' fill='%23dc3545' stroke='none'/%3e%3c/svg%3e");
            background-repeat: no-repeat;
            background-position: right calc(0.375em + 0.1875rem) center;
            background-size: calc(0.75em + 0.375rem) calc(0.75em + 0.375rem);
        }
    `;
    document.body.appendChild(toast);
    
    setTimeout(() => {
      if (toast.parentElement) {
        toast.remove();
      }
    }, 4000);
  }

  // Validation helpers
  function validatePrice(originalPrice, discountPrice) {
    if (discountPrice && parseFloat(discountPrice) >= parseFloat(originalPrice)) {
      return false;
    }
    return true;
  }

  function calculateDiscountPercentage(originalPrice, discountPrice) {
    if (!discountPrice || !originalPrice) return 0;
    return Math.round(((originalPrice - discountPrice) / originalPrice) * 100);
  }
  
  // Initialize form
  initProductForm();
  
  function initProductForm() {
    // Step navigation
    if (nextBtn) {
      nextBtn.addEventListener('click', goToNextStep);
    }
    
    if (prevBtn) {
      prevBtn.addEventListener('click', goToPrevStep);
    }
    
    // Size selection (simplified - no individual config)
    sizePills.forEach(pill => {
      pill.addEventListener('click', () => {
        const size = pill.getAttribute('data-size');
        
        if (selectedSizes.has(size)) {
          selectedSizes.delete(size);
          pill.classList.remove('selected');
        } else {
          selectedSizes.add(size);
          pill.classList.add('selected');
        }
        
        updateVariantMatrix();
      });
    });

    // Preset color selection
    presetColorBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const colorHex = btn.getAttribute('data-color');
        const colorName = btn.getAttribute('data-name');
        
        if (selectedColors.has(colorHex)) {
          selectedColors.delete(colorHex);
          btn.classList.remove('selected');
          delete colorConfigs[colorHex];
        } else {
          selectedColors.set(colorHex, { name: colorName, hex: colorHex });
          btn.classList.add('selected');
          colorConfigs[colorHex] = {
            name: colorName,
            images: []
          };
        }
        
        updateColorConfigDisplay();
        updateVariantMatrix();
      });
    });

    // Custom color addition
    if (addCustomColorBtn) {
      addCustomColorBtn.addEventListener('click', addCustomColor);
    }

    // Enter key for custom color
    if (customColorName) {
      customColorName.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          addCustomColor();
        }
      });
    }
    
    // Form submission
    if (form) {
      form.addEventListener('submit', handleFormSubmit);
    }
  }

  function addCustomColor() {
    const name = customColorName.value.trim();
    const hex = customColorPicker.value;

    if (!name) {
      showToast('Please enter a color name', 'error');
      customColorName.focus();
      return;
    }

    if (selectedColors.has(hex)) {
      showToast('This color is already added', 'error');
      return;
    }

    // Add to selected colors
    selectedColors.set(hex, { name: name, hex: hex });
    colorConfigs[hex] = {
      name: name,
      images: []
    };

    // Clear inputs
    customColorName.value = '';
    customColorPicker.value = '#ff0000';

    updateColorConfigDisplay();
    updateVariantMatrix();
    showToast(`${name} color added successfully`, 'success');
  }
  
  function updateColorConfigDisplay() {
    colorsConfigGrid.innerHTML = '';
    
    if (selectedColors.size === 0) {
        colorsConfigGrid.innerHTML = `
            <div class="empty-state" style="text-align: center; padding: 3rem; color: #6c757d;">
                <i class="fas fa-palette" style="font-size: 3rem; margin-bottom: 1rem; opacity: 0.3;"></i>
                <p>Select colors above to configure them with images</p>
            </div>
        `;
        return;
    }

    selectedColors.forEach((colorData, colorHex) => {
        const colorCard = createColorConfigCard(colorHex, colorData);
        colorsConfigGrid.appendChild(colorCard);
        
        // Restore image previews if they exist
        const config = colorConfigs[colorHex];
        if (config && config.images && config.images.length > 0) {
            const previewContainer = colorCard.querySelector('.image-previews');
            config.images.forEach(file => {
                createImagePreview(file, colorHex, 'color', previewContainer);
            });
        }
    });
  }

  function createImagePreview(file, identifier, type, previewContainer) {
    const preview = document.createElement('div');
    preview.className = 'image-preview';
    preview.style.cssText = `
        position: relative;
        border-radius: 8px;
        overflow: hidden;
        aspect-ratio: 1;
        border: 2px solid #dee2e6;
        transition: all 0.2s ease;
    `;
    
    // If file is already a URL (for existing images)
    if (typeof file === 'string') {
        renderPreview(file);
    } else {
        // If file is a File object
        const reader = new FileReader();
        reader.onload = (e) => renderPreview(e.target.result);
        reader.readAsDataURL(file);
    }

    function renderPreview(src) {
        preview.innerHTML = `
            <img src="${src}" alt="Preview" style="width: 100%; height: 100%; object-fit: cover;">
            <button type="button" class="image-remove-btn" style="
                position: absolute;
                top: -8px;
                right: -8px;
                width: 20px;
                height: 20px;
                border-radius: 50%;
                background: #dc3545;
                color: white;
                border: 2px solid white;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 0.6rem;
                cursor: pointer;
                box-shadow: 0 2px 4px rgba(0,0,0,0.2);
                transition: all 0.2s ease;
            ">
                <i class="fas fa-times"></i>
            </button>
        `;

        // Add remove functionality
        const removeBtn = preview.querySelector('.image-remove-btn');
        removeBtn.addEventListener('click', () => {
            const index = Array.from(previewContainer.children).indexOf(preview);
            if (type === 'color') {
                colorConfigs[identifier].images.splice(index, 1);
            }
            preview.remove();
        });
    }
    
    previewContainer.appendChild(preview);
  }

  function createColorConfigCard(colorHex, colorData) {
    const config = colorConfigs[colorHex];
    
    const card = document.createElement('div');
    card.className = 'color-config-card';
    
    card.innerHTML = `
      <div class="color-config-header" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <span class="color-dot" style="
            width: 20px;
            height: 20px;
            border-radius: 50%;
            border: 2px solid white;
            box-shadow: 0 0 0 1px rgba(0,0,0,0.1);
            background-color: ${colorHex};
          "></span>
          <h6 class="mb-0">${colorData.name}</h6>
        </div>
        <button type="button" class="btn btn-sm btn-outline-danger remove-color-btn" data-color="${colorHex}">
          <i class="fas fa-trash"></i>
        </button>
      </div>
      
      <div class="color-config-form">
        <div class="mt-3">
          <label class="form-label">Color Images (Optional)</label>
          <div class="image-upload-area" data-color="${colorHex}" style="
            border: 2px dashed #dee2e6;
            border-radius: 8px;
            padding: 1rem;
            text-align: center;
            background: white;
            cursor: pointer;
            margin-bottom: 0.75rem;
            transition: all 0.2s ease;
          ">
            <div class="upload-icon" style="font-size: 1.5rem; color: #6c757d; margin-bottom: 0.5rem;">
              <i class="fas fa-cloud-upload-alt"></i>
            </div>
            <div class="upload-text" style="font-size: 0.9rem; color: #6c757d; margin-bottom: 0.5rem;">Click or drag images here</div>
            <div class="upload-hint" style="font-size: 0.75rem; color: #868e96;">PNG, JPG up to 5MB each</div>
            <input type="file" class="d-none color-image-input" multiple accept="image/*" data-color="${colorHex}">
          </div>
          <div class="image-previews" data-color="${colorHex}" style="
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
            margin-top: 10px;
            min-height: 30px;
          ">
            <small class="text-muted">No images uploaded yet</small>
          </div>
        </div>
      </div>
    `;
    
    // Setup event listeners for this color card
    setupColorCardListeners(card, colorHex);
    
    return card;
  }

  function setupColorCardListeners(card, colorHex) {
    // Remove color button
    const removeBtn = card.querySelector('.remove-color-btn');
    removeBtn.addEventListener('click', () => {
      const colorName = selectedColors.get(colorHex).name;
      if (confirm(`Remove ${colorName} color and all its configurations?`)) {
        selectedColors.delete(colorHex);
        delete colorConfigs[colorHex];
        
        // Update preset color button if it exists
        const presetBtn = document.querySelector(`.preset-color-btn[data-color="${colorHex}"]`);
        if (presetBtn) {
          presetBtn.classList.remove('selected');
        }
        
        updateColorConfigDisplay();
        updateVariantMatrix();
      }
    });

    // Image upload
    setupImageUpload(card, colorHex, 'color');
  }

  function setupImageUpload(container, identifier, type) {
    const uploadArea = container.querySelector('.image-upload-area');
    const fileInput = container.querySelector(`.${type}-image-input`);
    const previewContainer = container.querySelector('.image-previews');
    
    // Upload area hover effects
    uploadArea.addEventListener('mouseenter', () => {
      uploadArea.style.borderColor = '#fe8982';
      uploadArea.style.background = '#fef7f6';
    });
    
    uploadArea.addEventListener('mouseleave', () => {
      uploadArea.style.borderColor = '#dee2e6';
      uploadArea.style.background = 'white';
    });
    
    // Click to upload
    uploadArea.addEventListener('click', () => {
      fileInput.click();
    });
    
    // Drag and drop
    uploadArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadArea.style.borderColor = '#fe8982';
      uploadArea.style.background = '#fef7f6';
    });
    
    uploadArea.addEventListener('dragleave', () => {
      uploadArea.style.borderColor = '#dee2e6';
      uploadArea.style.background = 'white';
    });
    
    uploadArea.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadArea.style.borderColor = '#dee2e6';
      uploadArea.style.background = 'white';
      const files = Array.from(e.dataTransfer.files).filter(file => file.type.startsWith('image/'));
      handleImageFiles(files, identifier, type, previewContainer);
    });
    
    // File input change
    fileInput.addEventListener('change', (e) => {
      const files = Array.from(e.target.files);
      handleImageFiles(files, identifier, type, previewContainer);
    });
  }

  function handleImageFiles(files, identifier, type, previewContainer) {
    // Clear previous previews
    previewContainer.innerHTML = '';
    
    files.forEach(file => {
        if (file.size > 5 * 1024 * 1024) {
            showToast(`Image ${file.name} is too large (max 5MB)`, 'error');
            return;
        }
        
        // Add to appropriate config
        if (type === 'color') {
            if (!colorConfigs[identifier].images) {
                colorConfigs[identifier].images = [];
            }
            colorConfigs[identifier].images.push(file);

            // Create preview immediately
            const reader = new FileReader();
            reader.onload = (e) => {
                const imageContainer = document.createElement('div');
                imageContainer.className = 'color-image-preview';
                imageContainer.style.cssText = `
                    position: relative;
                    aspect-ratio: 1;
                    border-radius: 8px;
                    overflow: hidden;
                    border: 2px solid #dee2e6;
                    margin: 5px;
                    display: inline-block;
                    width: 50px;
                    height: 50px;
                `;

                imageContainer.innerHTML = `
                    <img src="${e.target.result}" 
                         alt="Color preview" 
                         title="${file.name}"
                         style="width: 100%; height: 100%; object-fit: cover;">
                    <button type="button" class="remove-image-btn" style="
                        position: absolute;
                        top: 2px;
                        right: 2px;
                        width: 16px;
                        height: 16px;
                        border-radius: 50%;
                        background: #dc3545;
                        color: white;
                        border: none;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        cursor: pointer;
                        font-size: 10px;
                        padding: 0;
                    ">×</button>
                `;

                // Add remove functionality
                const removeBtn = imageContainer.querySelector('.remove-image-btn');
                removeBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const index = Array.from(previewContainer.children).indexOf(imageContainer);
                    colorConfigs[identifier].images.splice(index, 1);
                    imageContainer.remove();
                    
                    // Show "No images" message if no images left
                    if (colorConfigs[identifier].images.length === 0) {
                        previewContainer.innerHTML = '<small class="text-muted">No images uploaded yet</small>';
                    }
                    
                    updateVariantMatrix();
                });

                previewContainer.appendChild(imageContainer);
            };
            reader.readAsDataURL(file);
        }
    });

    updateVariantMatrix();
  }

  function updateVariantMatrix() {
    // Clear existing matrix
    Object.keys(variantMatrix).forEach(key => delete variantMatrix[key]);

    // Show/hide matrix section based on selections
    const matrixSection = document.getElementById('variantMatrixSection');
    const matrixContainer = document.getElementById('variantMatrix');
    
    if (selectedSizes.size === 0 || selectedColors.size === 0) {
      matrixSection.style.display = 'none';
      return;
    }
    
    matrixSection.style.display = 'block';

    // Generate matrix for each size-color combination
    selectedSizes.forEach(size => {
      selectedColors.forEach((colorData, colorHex) => {
        const key = `${size}_${colorHex}`;
        const existing = variantMatrix[key] || {};

        variantMatrix[key] = {
          size: size,
          color: colorHex,
          colorName: colorData.name,
          price: existing.price || 0,
          discountPrice: existing.discountPrice || null,
          stock: existing.stock || 0,
          colorImages: colorConfigs[colorHex]?.images || []
        };
      });
    });

    // Generate matrix HTML
    generateVariantMatrixHTML();
  }

  function generateVariantMatrixHTML() {
    const matrixContainer = document.getElementById('variantMatrix');
    const sizesArray = Array.from(selectedSizes);
    const colorsArray = Array.from(selectedColors.values());

    let matrixHTML = `
      <div class="table-responsive">
        <table class="table table-bordered matrix-table">
          <thead class="table-light">
            <tr>
              <th style="min-width: 80px;">Size / Color</th>
              ${colorsArray.map(color => `
                <th style="min-width: 250px;">
                  <div class="d-flex align-items-center gap-2">
                    <span class="color-dot" style="
                      width: 16px; height: 16px; border-radius: 50%;
                      background-color: ${color.hex}; border: 1px solid #ccc;
                    "></span>
                    <span>${color.name}</span>
                  </div>
                </th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
    `;

    sizesArray.forEach(size => {
      matrixHTML += `<tr><td class="fw-bold text-center">${size}</td>`;
      
      colorsArray.forEach(color => {
        const key = `${size}_${color.hex}`;
        const variant = variantMatrix[key] || {};
        
        matrixHTML += `
          <td class="p-2">
            <div class="variant-cell">
              <div class="row g-2">
                <div class="col-6">
                  <label class="form-label small mb-1">Base Price (₱)</label>
                  <input type="number" class="form-control form-control-sm variant-price" 
                         data-variant="${key}" data-field="price"
                         value="${variant.price || ''}" min="0" step="0.01" placeholder="0.00">
                </div>
                <div class="col-6">
                  <label class="form-label small mb-1">Stock</label>
                  <input type="number" class="form-control form-control-sm variant-stock" 
                         data-variant="${key}" data-field="stock"
                         value="${variant.stock || ''}" min="0" placeholder="0">
                </div>
                <div class="col-12">
                  <label class="form-label small mb-1">Discount Price (₱)</label>
                  <input type="number" class="form-control form-control-sm variant-discount" 
                         data-variant="${key}" data-field="discountPrice"
                         value="${variant.discountPrice || ''}" min="0" step="0.01" placeholder="Optional">
                  <div class="invalid-feedback text-danger small">
                    Discount must be less than base price
                  </div>
                </div>
              </div>
              <div class="pricing-preview mt-2" id="preview-${key}" style="display: none;">
                <!-- Price preview will be shown here -->
              </div>
            </div>
          </td>
        `;
      });
      
      matrixHTML += '</tr>';
    });

    matrixHTML += '</tbody></table></div>';
    matrixContainer.innerHTML = matrixHTML;

    // Add event listeners to matrix inputs
    setupMatrixEventListeners();
  }

  function setupMatrixEventListeners() {
    // Add event listeners for all matrix inputs
    document.querySelectorAll('.variant-price, .variant-stock, .variant-discount').forEach(input => {
      input.addEventListener('input', handleVariantInputChange);
      input.addEventListener('blur', handleVariantInputBlur);
    });
  }

  function handleVariantInputChange(e) {
    const key = e.target.dataset.variant;
    const field = e.target.dataset.field;
    const value = e.target.value;
    
    if (!variantMatrix[key]) return;
    
    // Update the variant data
    if (field === 'discountPrice') {
      variantMatrix[key][field] = value ? parseFloat(value) : null;
    } else {
      variantMatrix[key][field] = value ? parseFloat(value) : 0;
    }
    
    // Update price preview
    updateVariantPricePreview(key);
  }

  function handleVariantInputBlur(e) {
    const key = e.target.dataset.variant;
    const field = e.target.dataset.field;
    
    if (field === 'discountPrice') {
      const variant = variantMatrix[key];
      const basePrice = variant.price || 0;
      const discountPrice = variant.discountPrice;
      
      if (discountPrice && basePrice > 0 && discountPrice >= basePrice) {
        e.target.classList.add('is-invalid');
        showToast(`Discount price must be less than base price (₱${basePrice.toFixed(2)}) for ${variant.size} - ${variant.colorName}`, 'error');
      } else {
        e.target.classList.remove('is-invalid');
      }
    }
  }

  function updateVariantPricePreview(key) {
    const variant = variantMatrix[key];
    const preview = document.getElementById(`preview-${key}`);
    
    if (!variant || !preview) return;
    
    const hasPrice = variant.price > 0;
    const hasStock = variant.stock > 0;
    const hasDiscount = variant.discountPrice && variant.discountPrice < variant.price;
    
    if (!hasPrice && !hasStock) {
      preview.style.display = 'none';
      return;
    }
    
    let previewHTML = '<div class="pricing-display small">';
    
    if (hasPrice) {
      if (hasDiscount) {
        const savings = Math.round(((variant.price - variant.discountPrice) / variant.price) * 100);
        previewHTML += `
          <div class="price-info text-success">
            <strong>₱${variant.discountPrice.toFixed(2)}</strong>
            <span class="text-muted text-decoration-line-through ms-1">₱${variant.price.toFixed(2)}</span>
            <span class="badge bg-success ms-1">${savings}% off</span>
          </div>
        `;
      } else {
        previewHTML += `<div class="price-info"><strong>₱${variant.price.toFixed(2)}</strong></div>`;
      }
    }
    
    if (hasStock) {
      previewHTML += `<div class="stock-info text-muted">${variant.stock} in stock</div>`;
    }
    
    previewHTML += '</div>';
    preview.innerHTML = previewHTML;
    preview.style.display = 'block';
  }

  function goToNextStep() {
    if (!validateStep(currentStep)) return;
    
    document.getElementById(`step${currentStep}`).classList.remove('active');
    stepIndicators[currentStep - 1].classList.remove('active');
    
    currentStep++;
    
    document.getElementById(`step${currentStep}`).classList.add('active');
    stepIndicators[currentStep - 1].classList.add('active');
    
    updateNavigationButtons();
    
    if (currentStep === 3) {
      updateSummary();
    }
  }
  
  function goToPrevStep() {
    document.getElementById(`step${currentStep}`).classList.remove('active');
    stepIndicators[currentStep - 1].classList.remove('active');
    
    currentStep--;
    
    document.getElementById(`step${currentStep}`).classList.add('active');
    stepIndicators[currentStep - 1].classList.add('active');
    
    updateNavigationButtons();
  }
  
  function updateNavigationButtons() {
    if (currentStep === 1) {
      prevBtn.style.display = 'none';
      nextBtn.style.display = 'block';
      submitBtn.style.display = 'none';
    } else if (currentStep === 3) {
      prevBtn.style.display = 'block';
      nextBtn.style.display = 'none';
      submitBtn.style.display = 'block';
    } else {
      prevBtn.style.display = 'block';
      nextBtn.style.display = 'block';
      submitBtn.style.display = 'none';
    }
  }
  
  function validateStep(step) {
    switch(step) {
      case 1:
        const name = document.querySelector('input[name="name"]').value.trim();
        const category = document.querySelector('select[name="category"]').value;
        
        if (!name) {
          showToast('Please enter a product name', 'error');
          return false;
        }
        if (!category) {
          showToast('Please select a category', 'error');
          return false;
        }
        break;
        
      case 2:
        if (selectedColors.size === 0) {
          showToast('Please select at least one color', 'error');
          return false;
        }
        
        if (selectedSizes.size === 0) {
          showToast('Please select at least one size', 'error');
          return false;
        }
        
        // Validate that at least one variant has proper configuration
        let hasValidVariant = false;
        let hasInvalidDiscounts = false;
        const invalidVariants = [];
        
        Object.entries(variantMatrix).forEach(([key, variant]) => {
          if (variant.price > 0 && variant.stock > 0) {
            hasValidVariant = true;
            
            // Check discount price validity
            if (variant.discountPrice && variant.discountPrice >= variant.price) {
              hasInvalidDiscounts = true;
              invalidVariants.push(`${variant.size} - ${variant.colorName}`);
            }
          }
        });
        
        if (!hasValidVariant) {
          showToast('Please configure at least one size-color variant with price and stock', 'error');
          return false;
        }
        
        if (hasInvalidDiscounts) {
          const variantList = invalidVariants.join(', ');
          showToast(`Invalid discount prices for: ${variantList}. Discount must be less than base price.`, 'error');
          
          // Highlight invalid inputs
          invalidVariants.forEach(variantName => {
            const [size, colorName] = variantName.split(' - ');
            const colorHex = Array.from(selectedColors.entries())
              .find(([hex, data]) => data.name === colorName)?.[0];
            if (colorHex) {
              const key = `${size}_${colorHex}`;
              const discountInput = document.querySelector(`.variant-discount[data-variant="${key}"]`);
              if (discountInput) {
                discountInput.classList.add('is-invalid');
              }
            }
          });
          
          return false;
        }
        
        // Remove any existing invalid markers if validation passes
        document.querySelectorAll('.variant-discount.is-invalid').forEach(input => {
          input.classList.remove('is-invalid');
        });
        return true;
        
      case 3:
        // Final validation before submission
        if (selectedSizes.size === 0) {
          showToast('Please add at least one size', 'error');
          return false;
        }
        if (selectedColors.size === 0) {
          showToast('Please add at least one color', 'error');
          return false;
        }
        
        // Check if variants have stock and price
        let hasValidVariantFinal = false;
        Object.values(variantMatrix).forEach(variant => {
          if (variant.stock > 0 && variant.price > 0) {
            hasValidVariantFinal = true;
          }
        });
        
        if (!hasValidVariantFinal) {
          showToast('Please add stock and price for at least one variant', 'error');
          return false;
        }
        break;
    }
    return true;
  }

  function updateSummary() {
    // Basic info
    document.getElementById('summary-name').textContent = 
        document.querySelector('input[name="name"]').value || '-';
    document.getElementById('summary-category').textContent = 
        document.querySelector('select[name="category"]').value || '-';
    document.getElementById('summary-description').textContent = 
        document.querySelector('textarea[name="description"]').value || '-';
    
    // Flash sale status
    const isFlashSale = document.querySelector('input[name="is_flash_sale"]').checked;
    document.getElementById('summary-flash-sale').innerHTML = isFlashSale 
        ? '<span class="badge bg-warning text-dark"><i class="fas fa-bolt me-1"></i>Enabled</span>' 
        : '<span class="text-muted">Disabled</span>';

    // Configuration summary
    const sizesArray = Array.from(selectedSizes);
    const colorsArray = Array.from(selectedColors.values());

    document.getElementById('summary-sizes').innerHTML = sizesArray.length > 0 
        ? sizesArray.map(size => `<span class="badge bg-secondary me-1">${size}</span>`).join('')
        : '-';

    document.getElementById('summary-colors').innerHTML = colorsArray.length > 0 
        ? colorsArray.map(color => `<span class="badge me-1" style="background-color: ${color.hex}; color: ${getContrastColor(color.hex)};">${color.name}</span>`).join('')
        : '-';

    // Variants and stock from matrix
    const totalVariants = Object.keys(variantMatrix).length;
    let totalStock = 0;

    Object.values(variantMatrix).forEach(variant => {
      totalStock += variant.stock || 0;
    });

    document.getElementById('summary-total-variants').textContent = totalVariants;
    document.getElementById('summary-total-stock').textContent = totalStock;

    // Matrix preview
    updateMatrixPreview();

    // Images preview
    updateImagesPreview();
  }

  function updateMatrixPreview() {
    const matrixContainer = document.getElementById('summary-variants-matrix');
    
    if (Object.keys(variantMatrix).length === 0) {
      matrixContainer.innerHTML = '<p class="text-muted">No variants configured</p>';
      return;
    }

    const sizesArray = Array.from(selectedSizes);
    const colorsArray = Array.from(selectedColors.values());

    let tableHTML = `
      <div style="overflow-x: auto;">
        <table class="table table-sm matrix-table">
          <thead>
            <tr>
              <th>Size / Color</th>
              ${colorsArray.map(color => `
                <th style="min-width: 120px;">
                  <div style="display: flex; align-items: center; gap: 0.25rem;">
                    <span class="color-dot" style="
                      width: 12px; height: 12px; border-radius: 50%;
                      background-color: ${color.hex}; border: 1px solid #ccc;
                    "></span>
                    <small>${color.name}</small>
                  </div>
                </th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
    `;

    sizesArray.forEach(size => {
      tableHTML += `<tr><td><strong>${size}</strong></td>`;
      
      colorsArray.forEach(color => {
        const variant = variantMatrix[`${size}_${color.hex}`];
        const hasStock = variant && variant.stock > 0;
        const price = variant ? variant.price : 0;
        const discountPrice = variant ? variant.discountPrice : null;
        
        let cellContent = '';
        let cellClass = hasStock ? 'matrix-cell-filled' : 'matrix-cell-empty';
        
        if (hasStock) {
          if (discountPrice && discountPrice < price) {
            const savings = calculateDiscountPercentage(price, discountPrice);
            cellContent = `
              <div style="font-size: 0.7rem;">
                <div>₱${discountPrice.toFixed(2)} <small class="text-muted text-decoration-line-through">₱${price.toFixed(2)}</small></div>
                <div>${variant.stock} pcs <span class="badge bg-success">${savings}%</span></div>
              </div>
            `;
          } else {
            cellContent = `
              <div style="font-size: 0.7rem;">
                <div>₱${price.toFixed(2)}</div>
                <div>${variant.stock} pcs</div>
              </div>
            `;
          }
        } else {
          cellContent = '<small class="text-muted">No stock</small>';
        }
        
        tableHTML += `<td class="${cellClass}">${cellContent}</td>`;
      });
      
      tableHTML += '</tr>';
    });

    tableHTML += '</tbody></table></div>';
    matrixContainer.innerHTML = tableHTML;
  }

  function updateImagesPreview() {
    const imagesContainer = document.getElementById('summary-images-preview');
    imagesContainer.innerHTML = '';

    // Default image
    const defaultImageInput = document.querySelector('input[name="default_image"]');
    if (defaultImageInput.files[0]) {
      const defaultPreview = document.createElement('div');
      defaultPreview.className = 'image-preview-item';
      defaultPreview.innerHTML = `
        <img src="${URL.createObjectURL(defaultImageInput.files[0])}" alt="Default image">
        <div class="image-label" style="
          position: absolute; bottom: 0; left: 0; right: 0;
          background: rgba(0,0,0,0.7); color: white;
          padding: 0.25rem 0.5rem; font-size: 0.7rem;
        ">Default</div>
      `;
      defaultPreview.style.position = 'relative';
      imagesContainer.appendChild(defaultPreview);
    }

    // Color images
    selectedColors.forEach((colorData, colorHex) => {
      const config = colorConfigs[colorHex];
      if (config.images && config.images.length > 0) {
        config.images.forEach((file, index) => {
          const preview = document.createElement('div');
          preview.className = 'image-preview-item';
          preview.innerHTML = `
            <img src="${URL.createObjectURL(file)}" alt="${colorData.name} image ${index + 1}">
            <div class="image-label" style="
              position: absolute; bottom: 0; left: 0; right: 0;
              background: rgba(0,0,0,0.7); color: white;
              padding: 0.25rem 0.5rem; font-size: 0.7rem;
            ">${colorData.name}</div>
          `;
          preview.style.position = 'relative';
          imagesContainer.appendChild(preview);
        });
      }
    });

    if (imagesContainer.children.length === 0) {
      imagesContainer.innerHTML = '<p class="text-muted">No images uploaded</p>';
    }
  }

  function getContrastColor(hexColor) {
    // Convert hex to RGB
    const r = parseInt(hexColor.substr(1, 2), 16);
    const g = parseInt(hexColor.substr(3, 2), 16);
    const b = parseInt(hexColor.substr(5, 2), 16);
    
    // Calculate luminance
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    
    return luminance > 0.5 ? '#000000' : '#ffffff';
  }

  async function handleFormSubmit(e) {
    e.preventDefault();

    if (!validateStep(3)) return;

    const formData = new FormData();
    
    // Add basic product info
    const name = document.querySelector('input[name="name"]').value.trim();
    const category = document.querySelector('select[name="category"]').value;
    const description = document.querySelector('textarea[name="description"]').value.trim();
    const isFlashSale = document.querySelector('input[name="is_flash_sale"]').checked;

    if (!name || !category) {
        showToast('Product name and category are required', 'error');
        return;
    }

    formData.append('name', name);
    formData.append('category', category);
    formData.append('description', description);
    formData.append('is_flash_sale', isFlashSale ? '1' : '0');

    // Add default product image
    const defaultImage = document.querySelector('input[name="default_image"]').files[0];
    if (defaultImage) {
        formData.append('default_image', defaultImage);
    }

    // Add variant images with color information and display order
    selectedColors.forEach((colorData, colorHex) => {
        const config = colorConfigs[colorHex];
        if (config && config.images && config.images.length > 0) {
            config.images.forEach((file, index) => {
                formData.append('variant_images[]', file);
                formData.append('variant_colors[]', colorHex);
                formData.append('variant_color_names[]', colorData.name);
                formData.append('variant_display_orders[]', index); // Add display order
            });
        }
    });

    // Process size-color variants
    const sizeColorData = {};
    let totalStock = 0;
    let minPrice = Infinity;

    selectedSizes.forEach(size => {
        sizeColorData[size] = {};
        
        selectedColors.forEach((colorData, colorHex) => {
            const variant = variantMatrix[`${size}_${colorHex}`];
            if (variant && variant.price > 0) {
                sizeColorData[size][colorHex] = {
                    name: colorData.name,
                    price: variant.price,
                    discount_price: variant.discountPrice || null,
                    stock: variant.stock || 0,
                    images: colorConfigs[colorHex]?.images?.map(file => URL.createObjectURL(file)) || []
                };
                
                totalStock += variant.stock || 0;
                const effectivePrice = variant.discountPrice || variant.price;
                if (effectivePrice < minPrice) {
                    minPrice = effectivePrice;
                }
            }
        });
    });

    if (Object.keys(sizeColorData).length === 0) {
        showToast('Please configure at least one valid size/color variant', 'error');
        return;
    }

    formData.append('size_color_data', JSON.stringify(sizeColorData));
    formData.append('total_stock', totalStock);
    formData.append('min_price', minPrice === Infinity ? 0 : minPrice);

    try {
        const submitBtn = document.getElementById('submitBtn');
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Saving...';

        const token = localStorage.getItem('token');
        if (!token) {
            throw new Error('You must be logged in to add products');
        }

        const response = await fetch('/api/products', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`
            },
            body: formData
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || 'Failed to add product');
        }

        showToast('Product added successfully!', 'success');
        setTimeout(() => {
            window.location.href = '/templates/SellerDashboard/inventory.html';
        }, 1500);

    } catch (error) {
        console.error('Error:', error);
        showToast(error.message, 'error');
    } finally {
        const submitBtn = document.getElementById('submitBtn');
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fas fa-save me-2"></i>Save Product';
    }
}
});

