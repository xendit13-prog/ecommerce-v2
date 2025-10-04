from flask import Flask, request, jsonify, send_from_directory, send_file, render_template
from flask import session, redirect, url_for
from authlib.integrations.flask_client import OAuth
from dotenv import load_dotenv
import os, json, uuid, jwt
import mysql.connector as mysql
from mysql.connector import Error
from flask_cors import CORS
from datetime import datetime, timedelta, timezone
from werkzeug.utils import secure_filename
from functools import wraps
from xendit_service import XenditService
from flask_login import login_required, current_user, LoginManager

app = Flask(__name__, 
    static_folder='../static',  # Points to /test5/static
    static_url_path='/static',
    template_folder='../templates'  # Points to /test5/templates
)

login_manager = LoginManager()
login_manager.init_app(app)
login_manager.login_view = 'login'

@login_manager.user_loader
def load_user(user_id):
    connection = get_db_connection()
    if connection:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT * FROM users WHERE id = %s", (user_id,))
        user = cursor.fetchone()
        cursor.close()
        connection.close()
        
        if user:
            # You might want to create a User class that implements Flask-Login's required methods
            # For simplicity, we'll return a dictionary with the required methods
            class User:
                def __init__(self, user_data):
                    self.id = user_data['id']
                    self.email = user_data['email']
                    self.name = user_data['name']
                    self.role = user_data['role']
                    self.is_authenticated = True
                    self.is_active = user_data['status'] == 'active'
                    self.is_anonymous = False
                
                def get_id(self):
                    return str(self.id)
            
            return User(user)
    return None

# load environment from project root .env
env_path = os.path.join(os.path.dirname(__file__), '..', '.env')
if os.path.isfile(env_path):
    load_dotenv(env_path)

# Use SECRET_KEY from .env if set, else existing one
app.config['SECRET_KEY'] = os.getenv('SECRET_KEY', "your-secret-key")
CORS(app)

# OAuth setup (Google)
GOOGLE_CLIENT_ID = os.getenv('GOOGLE_CLIENT_ID')
GOOGLE_CLIENT_SECRET = os.getenv('GOOGLE_CLIENT_SECRET')



XENDIT_SECRET_KEY = os.getenv("XENDIT_SECRET_KEY")
XENDIT_PUBLIC_KEY = os.getenv("XENDIT_PUBLIC_KEY")
XENDIT_WEBHOOK_TOKEN = os.getenv("XENDIT_WEBHOOK_TOKEN")

xendit = XenditService(
    secret_key=XENDIT_SECRET_KEY,
    public_key=XENDIT_PUBLIC_KEY
)


oauth = OAuth(app)
if GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET:
    oauth.register(
        name='google',
        client_id=GOOGLE_CLIENT_ID,
        client_secret=GOOGLE_CLIENT_SECRET,
        server_metadata_url='https://accounts.google.com/.well-known/openid-configuration',
        client_kwargs={'scope': 'openid email profile'}
    )
else:
    print("Warning: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set in .env")

# Update UPLOAD_FOLDER path
UPLOAD_FOLDER = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'static', 'uploads', 'products'))
if not os.path.exists(UPLOAD_FOLDER):
    os.makedirs(UPLOAD_FOLDER)

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER

# Add or update the static file serving route
@app.route('/static/<path:filename>')
def serve_static(filename):
    return send_from_directory(app.static_folder, filename)

@app.route('/static/uploads/products/<path:filename>')
def serve_product_image(filename):
    return send_from_directory(os.path.join(app.static_folder, 'uploads', 'products'), filename)

ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif'}

def allowed_file(filename):
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

@app.route('/')
def serve_index():
    return send_from_directory('../templates/Public', 'index.html')

@app.route('/<path:filename>')
def serve_static_files(filename):
    if filename.startswith('templates/'):
        # Serve from templates folder
        template_path = filename.replace('templates/', '', 1)
        return send_from_directory('../templates', template_path)
    elif filename.startswith('static/'):
        # Serve from static folder
        static_path = filename.replace('static/', '', 1)
        return send_from_directory('../static', static_path)
    else:
        # Default to templates for .html files
        if filename.endswith('.html'):
            return send_from_directory('../templates', filename)
        # Try static folder for other files
        return send_from_directory('../static', filename)

# ================== MYSQL CONNECTION ==================
def get_db_connection():
    try:
        # mysql is imported as "import mysql.connector as mysql"
        connection = mysql.connect(
            host="localhost",
            user="root",        # default XAMPP user
            password="",        # default no password
            database="ecommerce"  # must create in phpMyAdmin
        )
        return connection
    except Error as e:
        print(f"Error connecting to MySQL: {e}")
        return None

# ================== DATABASE INITIALIZATION ==================
def init_database():
    connection = get_db_connection()
    if connection:
        cursor = connection.cursor()
        
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                email VARCHAR(255) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                role ENUM('buyer', 'seller', 'rider', 'admin') DEFAULT 'buyer',
                status ENUM('active', 'suspended', 'pending') DEFAULT 'active',
                phone VARCHAR(20),
                address TEXT,
                last_login TIMESTAMP NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS applications (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT,
                application_type ENUM('seller', 'rider') NOT NULL,
                status ENUM('pending', 'approved', 'rejected') DEFAULT 'pending',
                business_name VARCHAR(255),
                business_registration VARCHAR(100),
                tax_id VARCHAR(50),
                experience TEXT,
                vehicle_type VARCHAR(50),
                license_number VARCHAR(50),
                documents TEXT,
                admin_notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)
        
        cursor.execute("""
CREATE TABLE IF NOT EXISTS products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price DECIMAL(10,2) NOT NULL,
    original_price DECIMAL(10,2),
    category VARCHAR(100),
    total_stock INT DEFAULT 0,
    is_active TINYINT(1) DEFAULT 1,
    image_url VARCHAR(500),
    discount_percentage DECIMAL(5,2) DEFAULT 0.00,
    sizes JSON, -- use JSON to store sizes like ["S","M","L"]
    seller_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    is_flash_sale TINYINT(1) DEFAULT 0
)
""")

        
        cursor.execute("""
        CREATE TABLE IF NOT EXISTS cart (
                id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    product_id INT NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    size VARCHAR(10),
    color VARCHAR(50),
    price DECIMAL(10, 2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
            )
    """)
        
        # Create orders table
        cursor.execute("""
    CREATE TABLE IF NOT EXISTS orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_number VARCHAR(50) UNIQUE NOT NULL,
        buyer_id INT,
        full_name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        address TEXT NOT NULL,
        city VARCHAR(100) NOT NULL,
        postal_code VARCHAR(20) NOT NULL,
        country VARCHAR(100) DEFAULT 'Philippines',
        total_amount DECIMAL(10, 2) NOT NULL,
        seller_id INT NOT NULL,
        size_color_stock VARCHAR(255),
        payment_method VARCHAR(50) DEFAULT 'GCASH',
        status ENUM('pending', 'confirmed', 'prepared', 'shipped', 'delivered', 'cancelled') DEFAULT 'pending',
        payment_status ENUM('pending', 'paid', 'failed', 'refunded') DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (buyer_id) REFERENCES users(id)
    )
""")
        
        # Create order_items table
        cursor.execute("""
           CREATE TABLE IF NOT EXISTS order_items (
                id INT AUTO_INCREMENT PRIMARY KEY,
                order_id INT NOT NULL,
                product_id INT NOT NULL, -- Link to products table
                product_name VARCHAR(255) NOT NULL,
                quantity INT NOT NULL,
                price DECIMAL(10, 2) NOT NULL,
                size VARCHAR(10),
                color VARCHAR(50),
                subtotal DECIMAL(10, 2) GENERATED ALWAYS AS (quantity * price) STORED,
                FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
            )
        """)
        
        # Create deliveries table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS deliveries (
                id INT AUTO_INCREMENT PRIMARY KEY,
                order_id INT,
                rider_id INT NULL,
                delivery_address TEXT,
                delivery_fee DECIMAL(10, 2) DEFAULT 0,
                estimated_time VARCHAR(50),
                distance VARCHAR(50),
                status ENUM('pending', 'assigned', 'picked_up', 'delivered', 'cancelled') DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                completed_at TIMESTAMP NULL,
                FOREIGN KEY (order_id) REFERENCES orders(id),
                FOREIGN KEY (rider_id) REFERENCES users(id)
            )
        """)

        # Update the product_size_stock table creation in init_database()
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS product_size_stock (
                id INT AUTO_INCREMENT PRIMARY KEY,
                product_id INT NOT NULL,
                size VARCHAR(10) NOT NULL,
                color VARCHAR(50) NOT NULL,
                color_name VARCHAR(100),
                stock_quantity INT NOT NULL DEFAULT 0,
                price DECIMAL(10, 2) NOT NULL,
                discount_price DECIMAL(10, 2) NULL,
                image_order INT DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
                UNIQUE KEY unique_product_size_color (product_id, size, color)
            )
        """)

        cursor.execute("""
    CREATE TABLE IF NOT EXISTS product_variant_images (
        id INT AUTO_INCREMENT PRIMARY KEY,
        product_id INT NOT NULL,
        size VARCHAR(20) NOT NULL,
        color VARCHAR(50) NOT NULL,
        image_url VARCHAR(255) NOT NULL,
        display_order INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    )
""")

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS notifications (
                id INT PRIMARY KEY AUTO_INCREMENT,
                user_id INT NOT NULL,
                type VARCHAR(50) NOT NULL,
                message TEXT NOT NULL,
                image_url VARCHAR(255) NULL,
                reference_id INT NULL, -- order id for linking
                is_read BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
        """)
        connection.commit()
        cursor.close()
        connection.close()
        print("Database tables created successfully!")

# ================== HELPER FUNCTIONS ==================
def generate_order_number():
    return f"ORD-{datetime.now().strftime('%Y%m%d')}-{str(uuid.uuid4())[:8].upper()}"

def get_user_by_id(user_id):
    connection = get_db_connection()
    if connection:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT * FROM users WHERE id = %s", (user_id,))
        user = cursor.fetchone()
        cursor.close()
        connection.close()
        return user
    return None

# Add this with other helper functions
def get_user_id_from_token(token):
    """Extract user_id from JWT token"""
    if not token:
        return None
        
    try:
        # Remove 'Bearer ' prefix if present
        if token.startswith('Bearer '):
            token = token.split(' ')[1]
            
        # Decode the JWT token
        payload = jwt.decode(
            token,
            app.config['SECRET_KEY'],
            algorithms=["HS256"]
        )
        
        return payload.get('user_id')
        
    except jwt.ExpiredSignatureError:
        print("Token has expired")
        return None
    except jwt.InvalidTokenError as e:
        print(f"Invalid token: {str(e)}")
        return None
    except Exception as e:
        print(f"Error decoding token: {str(e)}")
        return None
    

# ================== AUTH DECORATOR ==================
def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = None
        print("Authorization header:", request.headers.get('Authorization'))
        
        if 'Authorization' in request.headers:
            try:
                auth_header = request.headers['Authorization']
                print("Auth header:", auth_header)
                token = auth_header.split(" ")[1]
                print("Extracted token:", token)
            except IndexError:
                print("Invalid authorization header format")
                return jsonify({'error': 'Invalid authorization header'}), 401

        if not token:
            return jsonify({'error': 'Token is missing'}), 401

        try:
            data = jwt.decode(token, app.config['SECRET_KEY'], algorithms=["HS256"])
            
            connection = get_db_connection()
            if not connection:
                return jsonify({'error': 'Database connection failed'}), 500

            cursor = connection.cursor(dictionary=True)
            cursor.execute('SELECT * FROM users WHERE id = %s', (data.get('user_id'),))
            current_user = cursor.fetchone()
            cursor.close()
            connection.close()

            if not current_user:
                return jsonify({'error': 'User not found'}), 401

            return f(current_user, *args, **kwargs)
            
        except jwt.ExpiredSignatureError:
            return jsonify({'error': 'Token has expired'}), 401
        except jwt.InvalidTokenError:
            return jsonify({'error': 'Invalid token'}), 401
        except Exception as e:
            return jsonify({'error': str(e)}), 401

    return decorated

@app.after_request
def after_request(response):
    response.headers.add('Access-Control-Allow-Origin', '*')
    response.headers.add('Access-Control-Allow-Headers', 'Content-Type,Authorization')
    response.headers.add('Access-Control-Allow-Methods', 'GET,PUT,POST,DELETE')
    return response


def admin_required(f):
    @wraps(f)
    def wrapper(current_user, *args, **kwargs):
        if not current_user:
            return jsonify({'error': 'Authentication required'}), 401
        role = current_user.get('role') or ''
        if role != 'admin':
            return jsonify({'error': 'Admin access required'}), 403
        return f(current_user, *args, **kwargs)
    return wrapper
def create_notification(user_id, notification_type, message, reference_id=None, image_url=None):
    """Create a notification for a user"""
    connection = get_db_connection()
    if not connection:
        return False
    
    cursor = connection.cursor()
    try:
        cursor.execute("""
            INSERT INTO notifications (user_id, type, message, reference_id, image_url)
            VALUES (%s, %s, %s, %s, %s)
        """, (user_id, notification_type, message, reference_id, image_url))
        
        connection.commit()
        return True
    except Exception as e:
        print(f"Error creating notification: {str(e)}")
        connection.rollback()
        return False
    finally:
        cursor.close()
        connection.close()

# Notification status messages
def get_status_message(status, order_number):
    """Get user-friendly notification message based on order status"""
    messages = {
        'pending': f"Your order #{order_number} has been received and is being processed.",
        'confirmed': f"Your order #{order_number} has been confirmed by the seller.",
        'prepared': f"Your order #{order_number} is being prepared for shipment.",
        'shipped': f"Your order #{order_number} has been shipped and is on its way!",
        'delivered': f"Your order #{order_number} has been successfully delivered.",
        'cancelled': f"Your order #{order_number} has been cancelled."
    }
    return messages.get(status, f"Your order #{order_number} status has been updated to {status}.")

def get_time_ago(created_at):
    """Get human-readable time ago string"""
    if not created_at:
        return "Unknown"
    
    now = datetime.now()
    diff = now - created_at
    
    seconds = diff.total_seconds()
    
    if seconds < 60:
        return "Just now"
    elif seconds < 3600:
        minutes = int(seconds / 60)
        return f"{minutes} minute{'s' if minutes != 1 else ''} ago"
    elif seconds < 86400:
        hours = int(seconds / 3600)
        return f"{hours} hour{'s' if hours != 1 else ''} ago"
    elif seconds < 604800:
        days = int(seconds / 86400)
        return f"{days} day{'s' if days != 1 else ''} ago"
    else:
        weeks = int(seconds / 604800)
        return f"{weeks} week{'s' if weeks != 1 else ''} ago"

def validate_status_transition(current_status, new_status, user_role):
    """
    Validate order status transitions based on business rules
    Returns (is_valid, error_message)
    """
    # Define valid status transitions
    status_flow = {
        'pending': ['confirmed', 'cancelled'],
        'confirmed': ['prepared', 'cancelled'],
        'prepared': ['shipped', 'cancelled'],
        'shipped': ['delivered'],  # Only riders can set to delivered
        'delivered': [],  # Final state
        'cancelled': []   # Final state
    }
    
    # Role-based restrictions
    if user_role == 'seller':
        # Sellers can only move forward in the workflow, not set delivered
        if new_status == 'delivered':
            return False, "Only riders/couriers can mark orders as delivered"
        
        # Check if the transition is valid for sellers
        valid_transitions = status_flow.get(current_status, [])
        if new_status not in valid_transitions:
            return False, f"Cannot change status from {current_status} to {new_status}"
        
        # Sellers cannot cancel after shipped
        if current_status == 'shipped' and new_status == 'cancelled':
            return False, "Cannot cancel order after it has been shipped"
            
    elif user_role == 'rider':
        # Riders can only set to delivered from shipped status
        if new_status != 'delivered':
            return False, "Riders can only mark orders as delivered"
        if current_status != 'shipped':
            return False, "Order must be shipped before it can be delivered"
            
    elif user_role == 'buyer':
        # Buyers can only cancel, and only before shipped
        if new_status != 'cancelled':
            return False, "Buyers can only cancel orders"
        if current_status == 'shipped':
            return False, "Cannot cancel order after it has been shipped"
        if current_status == 'delivered':
            return False, "Cannot cancel a delivered order"
    
    return True, None

def get_valid_next_statuses(current_status, user_role):
    """Get list of valid next statuses based on current status and user role"""
    status_flow = {
        'pending': ['confirmed', 'cancelled'],
        'confirmed': ['prepared', 'cancelled'],
        'prepared': ['shipped', 'cancelled'],
        'shipped': ['delivered'],
        'delivered': [],
        'cancelled': []
    }
    
    valid_statuses = status_flow.get(current_status, [])
    
    # Filter based on user role
    if user_role == 'seller':
        # Sellers cannot set delivered or cancel shipped orders
        valid_statuses = [s for s in valid_statuses if s != 'delivered']
        if current_status == 'shipped':
            valid_statuses = [s for s in valid_statuses if s != 'cancelled']
    elif user_role == 'rider':
        # Riders can only set to delivered
        valid_statuses = ['delivered'] if current_status == 'shipped' else []
    elif user_role == 'buyer':
        # Buyers can only cancel (and only before shipped)
        valid_statuses = ['cancelled'] if current_status in ['pending', 'confirmed', 'prepared'] else []
    
    return valid_statuses
    
# Simple endpoint to validate token and return user info (used by admin.html)
@app.route('/api/auth/me', methods=['GET'])
@token_required
def api_auth_me(current_user):
    try:
        return jsonify({
            'success': True,
            'user': {
                'id': current_user.get('id'),
                'name': current_user.get('name'),
                'email': current_user.get('email'),
                'role': current_user.get('role')
            }
        })
    except Exception as e:
        print("api_auth_me error:", e)
        return jsonify({'error': 'Failed to return user info'}), 500

@app.route('/api/auth/verify', methods=['GET'])
def verify_token():
    token = None
    if 'Authorization' in request.headers:
        try:
            token = request.headers['Authorization'].split(" ")[1]
        except IndexError:
            return jsonify({'error': 'Invalid authorization header'}), 401

    if not token:
        return jsonify({'error': 'Token is missing'}), 401

    try:
        data = jwt.decode(token, app.config['SECRET_KEY'], algorithms=["HS256"])
        
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute('SELECT * FROM users WHERE id = %s AND role = "seller"', 
                      (data.get('user_id'),))
        user = cursor.fetchone()
        cursor.close()
        connection.close()

        if not user:
            return jsonify({'error': 'User not found or not a seller'}), 403

        return jsonify({
            'success': True,
            'user': {
                'id': user['id'],
                'email': user['email'],
                'role': user['role']
            }
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 401

# ================== AUTHENTICATION ROUTES ==================
@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json()

    # Validate required fields
    required_fields = ['name', 'email', 'password', 'confirm_password']
    for field in required_fields:
        if field not in data or not data[field]:
            return jsonify({'error': f'Missing {field}'}), 400

    if data['password'] != data['confirm_password']:
        return jsonify({'error': 'Passwords do not match'}), 400

    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor()

    # Check if email exists
    cursor.execute("SELECT id FROM users WHERE email = %s", (data['email'],))
    if cursor.fetchone():
        cursor.close()
        connection.close()
        return jsonify({'error': 'Email already exists'}), 400

    # ⚠️ Store password in plain text (ONLY DEV) – better: hash it with bcrypt
    cursor.execute("""
        INSERT INTO users (name, email, password, role)
        VALUES (%s, %s, %s, 'buyer')
    """, (
        data['name'],
        data['email'],
        data['password']
    ))

    user_id = cursor.lastrowid
    connection.commit()
    cursor.close()
    connection.close()

    # Generate token
    token = jwt.encode(
        {
            'user_id': user_id,
            'exp': int((datetime.now(timezone.utc) + timedelta(days=1)).timestamp())
        },
        app.config['SECRET_KEY'],
        algorithm='HS256'
    )
    if isinstance(token, bytes):
        token = token.decode('utf-8')

    return jsonify({
        'success': True,
        'token': token,
        'user': {
            'id': user_id,
            'name': data['name'],
            'email': data['email'],
            'role': 'buyer'
        }
    }), 201


@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json()

    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    cursor.execute("SELECT * FROM users WHERE email = %s", (data['email'],))
    user = cursor.fetchone()

    # ⚠️ Plain text password comparison (for dev only!)
    if user and user['password'] == data['password']:
        cursor.execute("UPDATE users SET last_login = NOW() WHERE id = %s", (user['id'],))
        connection.commit()

        token = jwt.encode(
            {
                'user_id': user['id'],
                'email': user['email'],
                'role': user['role'],
                'exp': int((datetime.now(timezone.utc) + timedelta(days=7)).timestamp()),
                'iat': int(datetime.now(timezone.utc).timestamp())
            },
            app.config['SECRET_KEY'],
            algorithm='HS256'
        )

        session['user_id'] = user['id']
        session['user_role'] = user['role']

        cursor.close()
        connection.close()

        return jsonify({
            'success': True,
            'token': token,
            'user': {
                'id': user['id'],
                'name': user['name'],
                'email': user['email'],
                'role': user['role'],
                'last_login': user['last_login'].isoformat() if user['last_login'] else None
            }
        })

    cursor.close()
    connection.close()
    return jsonify({'success': False, 'error': 'Invalid email or password'}), 401

@app.route('/api/auth/logout', methods=['POST'])
def logout():
    # Clear server-side session data
    session.clear()
    return jsonify({
        'success': True,
        'message': 'Logged out successfully'
    })

# ================== ADMIN ROUTES ==================
@app.route('/api/admin/stats', methods=['GET'])
@token_required
@admin_required
def get_admin_stats(current_user):
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    # Get total users
    cursor.execute("SELECT COUNT(*) as count FROM users WHERE role != 'admin'")
    total_users = cursor.fetchone()['count']
    
    # Get pending applications
    cursor.execute("SELECT COUNT(*) as count FROM applications WHERE status = 'pending'")
    pending_applications = cursor.fetchone()['count']
    
    # Get active products
    cursor.execute("SELECT COUNT(*) as count FROM products WHERE is_active = 1")
    active_products = cursor.fetchone()['count']
    
    # Get total orders
    cursor.execute("SELECT COUNT(*) as count FROM orders")
    total_orders = cursor.fetchone()['count']
    
    cursor.close()
    connection.close()
    
    return jsonify({
        'success': True,
        'stats': {
            'total_users': total_users,
            'pending_applications': pending_applications,
            'active_products': active_products,
            'total_orders': total_orders
        }
    })

@app.route('/api/admin/applications', methods=['GET'])
@token_required
@admin_required
def get_pending_applications(current_user):
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    cursor.execute("""
        SELECT a.*, u.name as user_name, u.email
        FROM applications a
        JOIN users u ON a.user_id = u.id
        WHERE a.status = 'pending'
        ORDER BY a.created_at DESC
    """)
    
    applications = cursor.fetchall()
    cursor.close()
    connection.close()
    
    return jsonify({
        'success': True,
        'applications': [{
            'id': app['id'],
            'user_name': app['user_name'],
            'email': app['email'],
            'application_type': app['application_type'],
            'business_name': app['business_name'],
            'experience': app['experience'],
            'created_at': app['created_at'].isoformat() if app['created_at'] else None
        } for app in applications]
    })

@app.route('/api/admin/applications/<int:app_id>/approve', methods=['POST'])
@token_required
@admin_required
def approve_application(current_user, app_id):
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    # Get application details
    cursor.execute("SELECT * FROM applications WHERE id = %s", (app_id,))
    application = cursor.fetchone()
    
    if not application:
        cursor.close()
        connection.close()
        return jsonify({'error': 'Application not found'}), 404
    
    # Update application status
    cursor.execute("UPDATE applications SET status = 'approved' WHERE id = %s", (app_id,))
    
    # Update user role
    cursor.execute("UPDATE users SET role = %s WHERE id = %s", 
                  (application['application_type'], application['user_id']))
    
    connection.commit()
    cursor.close()
    connection.close()
    
    return jsonify({'success': True, 'message': 'Application approved successfully'})

@app.route('/api/admin/applications/<int:app_id>/reject', methods=['POST'])
@token_required
@admin_required
def reject_application(current_user, app_id):
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor()
    cursor.execute("UPDATE applications SET status = 'rejected' WHERE id = %s", (app_id,))
    connection.commit()
    cursor.close()
    connection.close()
    
    return jsonify({'success': True, 'message': 'Application rejected'})

@app.route('/api/admin/users', methods=['GET'])
@token_required
@admin_required
def get_all_users(current_user):
    page = request.args.get('page', 1, type=int)
    limit = request.args.get('limit', 10, type=int)
    role_filter = request.args.get('role')
    status_filter = request.args.get('status')
    search_query = request.args.get('search')
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    # Build query conditions
    where_clauses = ["u.role != 'admin'"]
    params = []
    
    if role_filter:
        where_clauses.append("u.role = %s")
        params.append(role_filter)
    
    if status_filter:
        where_clauses.append("u.status = %s")
        params.append(status_filter)
    
    if search_query:
        where_clauses.append("(u.name LIKE %s OR u.email LIKE %s)")
        params.extend([f"%{search_query}%", f"%{search_query}%"])
    
    where_sql = " AND ".join(where_clauses)
    
    # Get total count
    cursor.execute(f"SELECT COUNT(*) as total FROM users u WHERE {where_sql}", params)
    total = cursor.fetchone()['total']
    
    # Get users with pagination
    offset = (page - 1) * limit
    cursor.execute(f"""
        SELECT u.*, 
               COALESCE(order_stats.total_orders, 0) as total_orders,
               COALESCE(order_stats.total_spent, 0) as total_spent,
               COALESCE(seller_stats.total_sales, 0) as total_sales
        FROM users u
        LEFT JOIN (
            SELECT buyer_id, COUNT(*) as total_orders, SUM(total_amount) as total_spent
            FROM orders GROUP BY buyer_id
        ) order_stats ON u.id = order_stats.buyer_id
        LEFT JOIN (
            SELECT p.seller_id, SUM(oi.price * oi.quantity) as total_sales
            FROM products p
            JOIN order_items oi ON p.id = oi.product_id
            GROUP BY p.seller_id
        ) seller_stats ON u.id = seller_stats.seller_id
        WHERE {where_sql}
        ORDER BY u.created_at DESC
        LIMIT %s OFFSET %s
    """, params + [limit, offset])
    
    users = cursor.fetchall()
    cursor.close()
    connection.close()
    
    total_pages = (total + limit - 1) // limit
    
    return jsonify({
        'success': True,
        'users': [{
            'id': user['id'],
            'name': user['name'],
            'email': user['email'],
            'role': user['role'],
            'status': user['status'],
            'created_at': user['created_at'].isoformat() if user['created_at'] else None,
            'last_login': user['last_login'].isoformat() if user['last_login'] else None,
            'total_orders': user['total_orders'],
            'total_spent': float(user['total_spent']) if user['total_spent'] else 0,
            'total_sales': float(user['total_sales']) if user['total_sales'] else 0
        } for user in users],
        'total': total,
        'total_pages': total_pages,
        'current_page': page
    })

@app.route('/api/admin/users/<int:user_id>', methods=['GET'])
@token_required
@admin_required
def get_user_details(current_user, user_id):
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    # Get user details
    cursor.execute("""
        SELECT u.*, 
               COALESCE(order_stats.total_orders, 0) as total_orders,
               COALESCE(order_stats.total_spent, 0) as total_spent,
               COALESCE(seller_stats.total_sales, 0) as total_sales
        FROM users u
        LEFT JOIN (
            SELECT buyer_id, COUNT(*) as total_orders, SUM(total_amount) as total_spent
            FROM orders GROUP BY buyer_id
        ) order_stats ON u.id = order_stats.buyer_id
        LEFT JOIN (
            SELECT p.seller_id, SUM(oi.price * oi.quantity) as total_sales
            FROM products p
            JOIN order_items oi ON p.id = oi.product_id
            GROUP BY p.seller_id
        ) seller_stats ON u.id = seller_stats.seller_id
        WHERE u.id = %s
    """, (user_id,))
    
    user = cursor.fetchone()
    
    if not user:
        cursor.close()
        connection.close()
        return jsonify({'error': 'User not found'}), 404
    
    # Get recent orders
    cursor.execute("""
        SELECT id, order_number, total_amount, status, created_at
        FROM orders
        WHERE buyer_id = %s
        ORDER BY created_at DESC
        LIMIT 5
    """, (user_id,))
    
    recent_orders = cursor.fetchall()
    cursor.close()
    connection.close()
    
    return jsonify({
        'success': True,
        'user': {
            'id': user['id'],
            'name': user['name'],
            'email': user['email'],
            'role': user['role'],
            'status': user['status'],
            'created_at': user['created_at'].isoformat() if user['created_at'] else None,
            'last_login': user['last_login'].isoformat() if user['last_login'] else None,
            'total_orders': user['total_orders'],
            'total_spent': float(user['total_spent']) if user['total_spent'] else 0,
            'total_sales': float(user['total_sales']) if user['total_sales'] else 0,
            'recent_orders': [{
                'id': order['id'],
                'order_number': order['order_number'],
                'total': float(order['total_amount']),
                'status': order['status'],
                'created_at': order['created_at'].isoformat() if order['created_at'] else None
            } for order in recent_orders]
        }
    })

@app.route('/api/admin/users/<int:user_id>/role', methods=['PUT'])
@token_required
@admin_required
def change_user_role(current_user, user_id):
    data = request.get_json()
    new_role = data.get('role')
    
    if new_role not in ['buyer', 'seller', 'rider', 'admin']:
        return jsonify({'error': 'Invalid role'}), 400
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor()
    cursor.execute("UPDATE users SET role = %s WHERE id = %s", (new_role, user_id))
    connection.commit()
    cursor.close()
    connection.close()
    
    return jsonify({'success': True, 'message': 'User role updated successfully'})

@app.route('/api/admin/users/bulk-status', methods=['PUT'])
@token_required
@admin_required
def bulk_update_user_status(current_user):
     data = request.get_json()
     user_ids = data.get('user_ids', [])
     status = data.get('status')
     
     if not user_ids or status not in ['active', 'suspended']:
         return jsonify({'error': 'Invalid parameters'}), 400
     
     connection = get_db_connection()
     if not connection:
         return jsonify({'error': 'Database connection failed'}), 500
     
     cursor = connection.cursor()
     placeholders = ','.join(['%s'] * len(user_ids))
     cursor.execute(f"UPDATE users SET status = %s WHERE id IN ({placeholders})", 
                   [status] + user_ids)
     connection.commit()
     cursor.close()
     connection.close()
     
     return jsonify({'success': True, 'message': f'{len(user_ids)} users updated successfully'})

@app.route('/api/admin/users/<int:user_id>', methods=['DELETE'])
@token_required
@admin_required
def delete_user(current_user, user_id):
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    # Check if user exists and is not admin
    cursor.execute("SELECT role FROM users WHERE id = %s", (user_id,))
    user = cursor.fetchone()
    
    if not user:
        cursor.close()
        connection.close()
        return jsonify({'error': 'User not found'}), 404
    
    if user['role'] == 'admin':
        cursor.close()
        connection.close()
        return jsonify({'error': 'Cannot delete admin users'}), 403
    
    # Delete user (cascade will handle related records)
    cursor.execute("DELETE FROM users WHERE id = %s", (user_id,))
    connection.commit()
    cursor.close()
    connection.close()
    
    return jsonify({'success': True, 'message': 'User deleted successfully'})

@app.route('/api/admin/orders', methods=['GET'])
@token_required
@admin_required
def get_admin_orders(current_user):
    limit = request.args.get('limit', 10, type=int)
    page = request.args.get('page', 1, type=int)
    offset = (page - 1) * limit
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    try:
        # Get orders with user details
        cursor.execute("""
            SELECT o.*, u.name as buyer_name
            FROM orders o
            LEFT JOIN users u ON o.buyer_id = u.id
            ORDER BY o.created_at DESC
            LIMIT %s OFFSET %s
        """, (limit, offset))
        
        orders = cursor.fetchall()
        
        # Get total count
        cursor.execute("SELECT COUNT(*) as total FROM orders")
        total = cursor.fetchone()['total']
        
        formatted_orders = []
        for order in orders:
            formatted_orders.append({
                'id': order['id'],
                'order_number': order['order_number'],
                'full_name': order['full_name'],
                'buyer_name': order.get('buyer_name'),
                'email': order['email'],
                'total_amount': float(order['total_amount']),
                'status': order['status'],
                'payment_status': order['payment_status'],
                'created_at': order['created_at'].isoformat() if order['created_at'] else None
            })
        
        return jsonify({
            'success': True,
            'orders': formatted_orders,
            'total': total,
            'page': page,
            'limit': limit
        })
        
    except Exception as e:
        print(f"Error fetching admin orders: {str(e)}")
        return jsonify({'error': 'Failed to fetch orders'}), 500
    finally:
        cursor.close()
        connection.close()

@app.route('/api/applications/seller', methods=['POST'])
@token_required
def submit_seller_application(current_user):
    # FIXED: Allow any user to apply to become a seller, regardless of current role
    # This is the key fix - removing the role restriction completely
    
    data = request.get_json()
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor()
    
    try:
        # Check if application already exists for this user (prevent duplicates)
        cursor.execute("""
            SELECT id FROM applications 
            WHERE user_id = %s AND application_type = 'seller' AND status IN ('pending', 'approved')
        """, (current_user['id'],))
        existing_app = cursor.fetchone()
        
        if existing_app:
            cursor.close()
            connection.close()
            return jsonify({'error': 'You have already submitted a seller application. Please wait for review.'}), 400
        
        # Capture all new fields from the modern HTML form
        experience_data = {
            'business_type': data.get('business_type', ''),
            'business_phone': data.get('business_phone', ''),
            'business_email': data.get('business_email', ''),
            'street_address': data.get('street_address', ''),
            'city': data.get('city', ''),
            'state': data.get('state', ''),
            'zip_code': data.get('zip_code', ''),
            'categories': data.get('categories', []), # This will be a list
            'description': data.get('business_description', ''),
            'website': data.get('website', ''),
            'years_in_business': data.get('years_in_business', '')
        }
        
        cursor.execute("""
            INSERT INTO applications (user_id, application_type, business_name, 
                                    business_registration, tax_id, experience, status)
            VALUES (%s, 'seller', %s, %s, %s, %s, 'pending')
        """, (
            current_user['id'],
            data.get('business_name', ''),
            data.get('business_reg_number', ''), # Ensure this matches the HTML field ID
            data.get('tax_id', ''),
            json.dumps(experience_data)  # Store as JSON string using json.dumps
        ))
        
        connection.commit()
        cursor.close()
        connection.close()
        
        return jsonify({
            'success': True, 
            'message': 'Seller application submitted successfully. You will be notified once it is reviewed.'
        })
        
    except Exception as e:
        cursor.close()
        connection.close()
        print(f"Error submitting seller application: {e}")
        return jsonify({'error': 'An error occurred while submitting your application. Please try again.'}), 500

@app.route('/api/applications/rider', methods=['POST'])
@token_required
def submit_rider_application(current_user):
    # FIXED: Allow any user to apply to become a rider, regardless of current role
    
    data = request.get_json()
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor()
    
    try:
        # Check if application already exists for this user (prevent duplicates)
        cursor.execute("""
            SELECT id FROM applications 
            WHERE user_id = %s AND application_type = 'rider' AND status IN ('pending', 'approved')
        """, (current_user['id'],))
        existing_app = cursor.fetchone()
        
        if existing_app:
            cursor.close()
            connection.close()
            return jsonify({'error': 'You have already submitted a rider application. Please wait for review.'}), 400
        
        # Capture all new fields from the modern HTML form
        experience_data = {
            'full_name': data.get('full_name'),
            'email': data.get('email'),
            'phone': data.get('phone'),
            'license_expiry': data.get('license_expiry'),
            'vehicle_make_model': data.get('vehicle_make_model'),
            'vehicle_plate_number': data.get('vehicle_plate_number'),
            'experience_description': data.get('experience_description'),
            'availability': data.get('availability')
        }

        cursor.execute("""
            INSERT INTO applications (user_id, application_type, vehicle_type, 
                                    license_number, experience, status)
            VALUES (%s, 'rider', %s, %s, %s, 'pending')
        """, (
            current_user['id'],
            data.get('vehicle_type'),
            data.get('license_number'),
            json.dumps(experience_data) # Store as JSON string using json.dumps
        ))
        
        connection.commit()
        cursor.close()
        connection.close()
        
        return jsonify({
            'success': True, 
            'message': 'Rider application submitted successfully. You will be notified once it is reviewed.'
        })
        
    except Exception as e:
        cursor.close()
        connection.close()
        print(f"Error submitting rider application: {e}")
        return jsonify({'error': 'An error occurred while submitting your application. Please try again.'}), 500


# ================== MIGRATION ENDPOINTS ==================
@app.route('/api/migrate/remove-image-columns', methods=['GET', 'POST'])
def remove_image_columns():
    """Migration endpoint to remove image_url columns from products and product_size_stock tables"""
    try:
        connection = get_db_connection()
        if not connection:
            return jsonify({'error': 'Database connection failed'}), 500
        
        cursor = connection.cursor()
        
        # Check if columns exist before trying to drop them
        cursor.execute("SHOW COLUMNS FROM products LIKE 'image_url'")
        products_has_image_url = cursor.fetchone() is not None
        
        cursor.execute("SHOW COLUMNS FROM product_size_stock LIKE 'image_url'")
        pss_has_image_url = cursor.fetchone() is not None
        
        operations = []
        
        # Drop image_url column from products table
        if products_has_image_url:
            cursor.execute("ALTER TABLE products DROP COLUMN image_url")
            operations.append("Dropped image_url column from products table")
        
        # Drop image_url column from product_size_stock table
        if pss_has_image_url:
            cursor.execute("ALTER TABLE product_size_stock DROP COLUMN image_url")
            operations.append("Dropped image_url column from product_size_stock table")
        
        connection.commit()
        cursor.close()
        connection.close()
        
        return jsonify({
            'success': True,
            'message': 'Database cleanup completed successfully',
            'operations': operations,
            'note': 'All images now come from product_variant_images table only'
        })
        
    except Exception as e:
        print(f"Error removing image columns: {str(e)}")
        return jsonify({'error': f'Failed to remove image columns: {str(e)}'}), 500

@app.route('/api/fix/product-images', methods=['GET', 'POST'])
def get_products():
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('per_page', 20, type=int)
    per_page = max(1, min(per_page, 100))
    category = request.args.get('category')
    search = request.args.get('search')
    sort_by = request.args.get('sort_by', 'created_at')
    seller_id = request.args.get('seller') or request.args.get('seller_id')

    connection = get_db_connection()
    if not connection:
        return jsonify({'products': [], 'meta': {'total': 0}}), 500

    where = ["p.is_active = 1"]
    params = []

    if seller_id:
        where.append("p.seller_id = %s")
        params.append(seller_id)

    if category:
        where.append("p.category = %s")
        params.append(category)
    
    if search:
        like = f"%{search}%"
        where.append("(p.name LIKE %s OR p.description LIKE %s)")
        params.extend([like, like])

    where_sql = " AND ".join(where)
    
    # Get total count
    count_cur = connection.cursor(dictionary=True)
    count_cur.execute(f"SELECT COUNT(DISTINCT p.id) as total FROM products p WHERE {where_sql}", params)
    count_row = count_cur.fetchone()
    total = count_row.get('total', 0) if count_row else 0
    count_cur.close()
    
    # Get products with pagination
    offset = (page - 1) * per_page
    
    # Sort mapping
    sort_mapping = {
        'relevance': 'p.created_at DESC',
        'price-low': 'p.price ASC',
        'price-high': 'p.price DESC',
        'rating': 'p.created_at DESC',  # You can add rating field later
        'newest': 'p.created_at DESC',
        'bestseller': 'p.created_at DESC',  # You can add sales count later
        'created_at': 'p.created_at DESC'
    }
    
    order_clause = sort_mapping.get(sort_by, 'p.created_at DESC')

    # Optional stock minimum filter
    stock_min = request.args.get('stock_min', type=int)
    
    select_cur = connection.cursor(dictionary=True)
    
    # Updated query to properly group products and their size/color variations
    query = f"""
    SELECT p.*, u.name as seller_name, u.id as seller_id,
           GROUP_CONCAT(DISTINCT pss.size) as available_sizes,
           GROUP_CONCAT(DISTINCT pss.color) as available_colors,
           MIN(COALESCE(pss.discount_price, pss.price)) as min_display_price,
           MAX(COALESCE(pss.discount_price, pss.price)) as max_display_price,
           SUM(pss.stock_quantity) as total_stock  -- Add this line
    FROM products p
    LEFT JOIN product_size_stock pss ON p.id = pss.product_id
    LEFT JOIN users u ON p.seller_id = u.id
    WHERE {where_sql}
    GROUP BY p.id
    {"HAVING COALESCE(SUM(pss.stock_quantity), 0) >= %s" if stock_min is not None else ""}
    ORDER BY {order_clause}
    LIMIT %s OFFSET %s
    """
    
    exec_params = params.copy()
    if stock_min is not None:
        exec_params.append(stock_min)
    exec_params += [per_page, offset]

    select_cur.execute(query, exec_params)
    products_data = select_cur.fetchall() or []
    
    # Now get detailed size/color/stock information for each product
    products_with_details = []
    
    for product in products_data:
        product_id = product['id']
        
        # Get the primary image - first try products.image_url, then product_variant_images
        product_image_url = product.get('image_url')  # Default image from products table
        
        if not product_image_url:
            # Fallback to first variant image
            image_cur = connection.cursor(dictionary=True)
            image_cur.execute("""
                SELECT image_url
                FROM product_variant_images
                WHERE product_id = %s
                ORDER BY display_order ASC, id ASC
                LIMIT 1
            """, (product_id,))
            
            primary_image = image_cur.fetchone()
            image_cur.close()
            
            product_image_url = primary_image['image_url'] if primary_image else '/static/uploads/products/placeholder.svg'
        
        # Get size-specific data for this product
        size_cur = connection.cursor(dictionary=True)
        size_cur.execute("""
            SELECT size, color, color_name, stock_quantity, price, discount_price
            FROM product_size_stock
            WHERE product_id = %s AND stock_quantity > 0
            ORDER BY 
                CASE size 
                    WHEN 'XS' THEN 1
                    WHEN 'S' THEN 2
                    WHEN 'M' THEN 3
                    WHEN 'L' THEN 4
                    WHEN 'XL' THEN 5
                    WHEN 'XXL' THEN 6
                    ELSE 7
                END
        """, (product_id,))
        
        size_data = size_cur.fetchall()
        size_cur.close()
        
        # Organize size/color stock data
        size_color_stock = {}
        total_stock = 0
        has_discount = False
        
        for item in size_data:
            size = item['size']
            color = item['color']
            color_name = item.get('color_name', color)
            stock = int(item['stock_quantity'] or 0)
            original_price = float(item['price'] or product['price'])
            discount_price = float(item['discount_price']) if item.get('discount_price') else None
            
            if discount_price and discount_price < original_price:
                has_discount = True
            
            if size not in size_color_stock:
                size_color_stock[size] = {}
            
            size_color_stock[size][color] = {
                'name': color_name,
                'stock': stock,
                'price': original_price,
                'discount_price': discount_price,
                'effective_price': discount_price if discount_price else original_price
            }
            total_stock += stock
        
        # Calculate discount percentage if applicable
        discount_percentage = 0
        if has_discount and product.get('min_display_price') and product.get('max_display_price'):
            # Find the best discount percentage among all variants
            best_discount = 0
            for size_variants in size_color_stock.values():
                for variant in size_variants.values():
                    if variant['discount_price'] and variant['price']:
                        variant_discount = ((variant['price'] - variant['discount_price']) / variant['price']) * 100
                        best_discount = max(best_discount, variant_discount)
            discount_percentage = round(best_discount)
        
        # Create the product object with the expected structure
        product_obj = {
            'id': product['id'],
            'name': product['name'] or 'Unknown Product',
            'description': product.get('description', ''),
            'price': float(product['min_display_price']) if product.get('min_display_price') else float(product['price']) if product['price'] else 0,
            'original_price': float(product['price']) if product.get('price') else None,
            'category': product.get('category', ''),
            'image': product_image_url,
            'image_url': product_image_url,
            'total_stock': total_stock,
            'discount_percentage': discount_percentage,
            'has_discount': has_discount,
            'is_flash_sale': bool(product.get('is_flash_sale', False)),
            'sizes': list(size_color_stock.keys()) if size_color_stock else [],
            'size_color_stock': size_color_stock,
            'seller': product.get('seller_name', 'Unknown Seller'),
            'seller_name': product.get('seller_name', 'Unknown Seller'),
            'seller_id': product.get('seller_id'),
            'rating': 4.5,  # Default rating - you can add this to your database later
            'review_count': 0,  # Default review count - you can add this later
            'created_at': product['created_at'].isoformat() if product.get('created_at') else None,
            'is_active': bool(product.get('is_active', True))
        }
        
        products_with_details.append(product_obj)

    select_cur.close()
    connection.close()
    
    pages = (total + per_page - 1) // per_page if per_page else 1
    
    return jsonify({
        'products': products_with_details,
        'meta': {
            'total': total,
            'pages': pages,
            'current_page': page,
            'per_page': per_page
        }
    })


@app.route('/api/products', methods=['GET'])
def list_products():
    # Alias for frontend consumption; uses the same logic as get_products()
    return get_products()

@app.route('/api/products', methods=['POST'])
@token_required
def add_product(current_user):
    if current_user['role'] != 'seller':
        return jsonify({'error': 'Only sellers can add products'}), 403

    try:
        data = request.form
        files = request.files.getlist('variant_images[]')
        default_image = request.files.get('default_image')
        variant_colors = request.form.getlist('variant_colors[]')
        variant_color_names = request.form.getlist('variant_color_names[]')
        
        # Parse size-color-stock data
        size_color_data = json.loads(data.get('size_color_data', '{}'))
        if not size_color_data:
            return jsonify({'error': 'Size and color data is required'}), 400

        connection = get_db_connection()
        if not connection:
            return jsonify({'error': 'Database connection failed'}), 500

        cursor = connection.cursor()

        try:
            # Start transaction
            cursor.execute("START TRANSACTION")
            
            # Insert base product first
            cursor.execute("""
                INSERT INTO products (
                    name, description, price, category,
                    total_stock, seller_id, is_active, is_flash_sale
                ) VALUES (%s, %s, %s, %s, %s, %s, 1, %s)
            """, (
                data.get('name'),
                data.get('description'),
                float(data.get('min_price', 0)),
                data.get('category'),
                int(data.get('total_stock', 0)),
                current_user['id'],
                data.get('is_flash_sale') == '1'
            ))
            
            product_id = cursor.lastrowid

            # Handle default image if provided
            default_image_url = None
            if default_image and default_image.filename:
                # Save default image file
                filename = secure_filename(default_image.filename)
                unique_filename = f"{uuid.uuid4()}_{filename}"
                filepath = os.path.join(app.config['UPLOAD_FOLDER'], unique_filename)
                default_image.save(filepath)
                default_image_url = f"/static/uploads/products/{unique_filename}"
                
                # Update the products table with the default image
                cursor.execute("""
                    UPDATE products 
                    SET image_url = %s 
                    WHERE id = %s
                """, (default_image_url, product_id))

            # Process size-color variants and their images
            total_stock = 0
            for size, colors in size_color_data.items():
                for color_hex, color_data in colors.items():
                    # Insert into product_size_stock
                    cursor.execute("""
                        INSERT INTO product_size_stock (
                            product_id, size, color, color_name,
                            stock_quantity, price, discount_price
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                    """, (
                        product_id,
                        size,
                        color_hex,
                        color_data.get('name', color_hex),
                        color_data.get('stock', 0),
                        color_data.get('price', 0),
                        color_data.get('discount_price')
                    ))
                    
                    total_stock += color_data.get('stock', 0)
            
            # Process variant images
            for i, file in enumerate(files):
                if i < len(variant_colors):  # Make sure we have corresponding color info
                    color_hex = variant_colors[i]
                    color_name = variant_color_names[i] if i < len(variant_color_names) else None
                    
                    # Save image file
                    filename = secure_filename(file.filename)
                    unique_filename = f"{uuid.uuid4()}_{filename}"
                    filepath = os.path.join(app.config['UPLOAD_FOLDER'], unique_filename)
                    file.save(filepath)
                    image_url = f"/static/uploads/products/{unique_filename}"
                    
                    # Insert into product_variant_images
                    cursor.execute("""
                        INSERT INTO product_variant_images (
                            product_id, color, image_url, display_order
                        ) VALUES (%s, %s, %s, %s)
                    """, (
                        product_id,
                        color_hex,
                        image_url,
                        i  # Use index as display order
                    ))

            # Update total stock in products table
            cursor.execute("""
                UPDATE products 
                SET total_stock = %s 
                WHERE id = %s
            """, (total_stock, product_id))

            connection.commit()
            
            return jsonify({
                'success': True,
                'message': 'Product added successfully',
                'product_id': product_id
            })

        except Exception as e:
            connection.rollback()
            print(f"Error adding product: {str(e)}")
            return jsonify({'error': str(e)}), 500
        finally:
            cursor.close()
            connection.close()

    except Exception as e:
        print(f"Error processing request: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/products/<int:product_id>', methods=['PUT'])
@token_required
def update_product(current_user, product_id):
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    cursor.execute("SELECT * FROM products WHERE id = %s", (product_id,))
    product = cursor.fetchone()
    
    if not product:
        cursor.close()
        connection.close()
        return jsonify({'error': 'Product not found'}), 404
    
    if product['seller_id'] != current_user['id']:
        cursor.close()
        connection.close()
        return jsonify({'error': 'You can only update your own products'}), 403
    
    data = request.get_json()
    
    # Handle flash sale toggle
    is_flash_sale = data.get('is_flash_sale', product.get('is_flash_sale', False))
    if isinstance(is_flash_sale, str):
        is_flash_sale = is_flash_sale.lower() in ['true', '1', 'yes']
    
    cursor.execute("""
    UPDATE products SET 
        name = COALESCE(%s, name),
        description = COALESCE(%s, description),
        price = COALESCE(%s, price),
        original_price = COALESCE(%s, original_price),
        category = COALESCE(%s, category),
        total_stock = COALESCE(%s, total_stock),
        discount_percentage = COALESCE(%s, discount_percentage),
        is_flash_sale = COALESCE(%s, is_flash_sale),
        sizes = COALESCE(%s, sizes)
    WHERE id = %s
    """, (
        data.get('name'),
        data.get('description'),
        data.get('price'),
        data.get('original_price'),
        data.get('category'),
        data.get('total_stock'),
        data.get('discount_percentage'),
        is_flash_sale,
        json.dumps(data.get('sizes')) if data.get('sizes') else None,
        product_id
    ))
    
    connection.commit()
    cursor.close()
    connection.close()
    
    return jsonify({'message': 'Product updated successfully'})

@app.route('/api/products/<int:product_id>', methods=['GET'])
def get_product_details(product_id):
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500

    try:
        cursor = connection.cursor(dictionary=True)
        
        # Get product basic info with seller name and business info
        cursor.execute("""
            SELECT 
                p.*,
                u.name as seller_name,
                u.id as seller_id
            FROM products p
            LEFT JOIN users u ON p.seller_id = u.id
            WHERE p.id = %s
        """, (product_id,))
        
        product = cursor.fetchone()
        
        if not product:
            return jsonify({'error': 'Product not found'}), 404

        # Get variant details with stock and pricing
        cursor.execute("""
            SELECT 
                pss.size,
                pss.color,
                pss.color_name,
                pss.stock_quantity,
                pss.price,
                pss.discount_price
            FROM product_size_stock pss
            WHERE pss.product_id = %s
            ORDER BY pss.size, pss.color
        """, (product_id,))
        
        variants = cursor.fetchall()
        
        # Get variant images
        cursor.execute("""
            SELECT 
                size,
                color,
                image_url,
                display_order
            FROM product_variant_images
            WHERE product_id = %s
            ORDER BY display_order, size, color
        """, (product_id,))
        
        variant_images = cursor.fetchall()
        
        # Get primary product image from products table first, then fallback to variant images
        primary_image_url = product.get('image_url') or '/static/uploads/products/placeholder.svg'
        if not primary_image_url or primary_image_url == '/static/uploads/products/placeholder.svg':
            if variant_images:
                primary_image_url = variant_images[0]['image_url']
        
        # Organize variant data
        size_color_stock = {}
        for variant in variants:
            size = variant['size']
            color = variant['color']
            
            if size not in size_color_stock:
                size_color_stock[size] = {}
            
            size_color_stock[size][color] = {
                'name': variant['color_name'] or color,
                'stock': variant['stock_quantity'],
                'price': float(variant['price']),
                'discount_price': float(variant['discount_price']) if variant['discount_price'] else None
            }

        # Format response
        formatted_product = {
            'success': True,
            'product': {
                'id': product['id'],
                'name': product['name'],
                'description': product.get('description', ''),
                'price': float(product['price']),
                'category': product.get('category', ''),
                'image_url': primary_image_url,
                'total_stock': product.get('total_stock', 0),
                'seller_name': product.get('seller_name', 'Unknown Seller'),
                'seller_id': product.get('seller_id'),
                'size_color_stock': size_color_stock,
                'variant_images': variant_images,  # Add variant images to response
                'created_at': product['created_at'].isoformat() if product.get('created_at') else None,
                'is_flash_sale': bool(product.get('is_flash_sale', False))
            }
        }

        return jsonify(formatted_product)

    except Exception as e:
        print(f"Error fetching product details: {str(e)}")
        return jsonify({'error': 'Failed to fetch product details'}), 500
    finally:
        if cursor:
            cursor.close()
        if connection:
            connection.close()

@app.route('/api/products/flash-sale', methods=['GET'])
def get_flash_sale_products():
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('per_page', 20, type=int)
    per_page = max(1, min(per_page, 100))

    connection = get_db_connection()
    if not connection:
        return jsonify({'products': [], 'meta': {'total': 0}}), 500

    try:
        # Get total count of flash sale products
        count_cur = connection.cursor(dictionary=True)
        count_cur.execute("SELECT COUNT(*) as total FROM products WHERE is_flash_sale = 1 AND is_active = 1")
        count_row = count_cur.fetchone()
        total = count_row.get('total', 0) if count_row else 0
        count_cur.close()

        # Get flash sale products with pagination
        offset = (page - 1) * per_page
        
        select_cur = connection.cursor(dictionary=True)
        query = """
        SELECT p.*, u.name as seller_name, u.id as seller_id,
               GROUP_CONCAT(DISTINCT pss.size) as available_sizes,
               GROUP_CONCAT(DISTINCT pss.color) as available_colors,
               MIN(COALESCE(pss.discount_price, pss.price)) as min_display_price,
               MAX(COALESCE(pss.discount_price, pss.price)) as max_display_price
        FROM products p
        LEFT JOIN product_size_stock pss ON p.id = pss.product_id
        LEFT JOIN users u ON p.seller_id = u.id
        WHERE p.is_flash_sale = 1 AND p.is_active = 1
        GROUP BY p.id
        ORDER BY p.created_at DESC
        LIMIT %s OFFSET %s
        """
        
        select_cur.execute(query, [per_page, offset])
        products_data = select_cur.fetchall() or []
        
        # Process products similar to the main get_products function
        products_with_details = []
        
        for product in products_data:
            product_id = product['id']
            
            # Get the primary image from product_variant_images table
            image_cur = connection.cursor(dictionary=True)
            image_cur.execute("""
                SELECT image_url
                FROM product_variant_images
                WHERE product_id = %s
                ORDER BY display_order ASC
                LIMIT 1
            """, (product_id,))
            
            primary_image = image_cur.fetchone()
            image_cur.close()
            
            # Use variant image as primary, fallback to placeholder if none exists
            product_image_url = primary_image['image_url'] if primary_image else '/static/uploads/products/placeholder.svg'
            
            # Get size-specific data for this product
            size_cur = connection.cursor(dictionary=True)
            size_cur.execute("""
                SELECT size, color, color_name, stock_quantity, price, discount_price
                FROM product_size_stock
                WHERE product_id = %s AND stock_quantity > 0
                ORDER BY 
                    CASE size 
                        WHEN 'XS' THEN 1
                        WHEN 'S' THEN 2
                        WHEN 'M' THEN 3
                        WHEN 'L' THEN 4
                        WHEN 'XL' THEN 5
                        WHEN 'XXL' THEN 6
                        ELSE 7
                    END
            """, (product_id,))
            
            size_data = size_cur.fetchall()
            size_cur.close()
            
            # Organize size/color stock data
            size_color_stock = {}
            total_stock = 0
            has_discount = False
            
            for item in size_data:
                size = item['size']
                color = item['color']
                color_name = item.get('color_name', color)
                stock = int(item['stock_quantity'] or 0)
                original_price = float(item['price'] or product['price'])
                discount_price = float(item['discount_price']) if item.get('discount_price') else None
                
                if discount_price and discount_price < original_price:
                    has_discount = True
                
                if size not in size_color_stock:
                    size_color_stock[size] = {}
                
                size_color_stock[size][color] = {
                    'name': color_name,
                    'stock': stock,
                    'price': original_price,
                    'discount_price': discount_price,
                    'effective_price': discount_price if discount_price else original_price
                }
                total_stock += stock
            
            # Calculate discount percentage if applicable
            discount_percentage = 0
            if has_discount:
                best_discount = 0
                for size_variants in size_color_stock.values():
                    for variant in size_variants.values():
                        if variant['discount_price'] and variant['price']:
                            variant_discount = ((variant['price'] - variant['discount_price']) / variant['price']) * 100
                            best_discount = max(best_discount, variant_discount)
                discount_percentage = round(best_discount)
            
            # Create the product object
            product_obj = {
                'id': product['id'],
                'name': product['name'] or 'Unknown Product',
                'description': product.get('description', ''),
                'price': float(product['min_display_price']) if product.get('min_display_price') else float(product['price']) if product['price'] else 0,
                'original_price': float(product['price']) if product.get('price') else None,
                'category': product.get('category', ''),
                'image': product_image_url,
                'image_url': product_image_url,
                'total_stock': total_stock,
                'discount_percentage': discount_percentage,
                'has_discount': has_discount,
                'is_flash_sale': True,  # All products in this endpoint are flash sale
                'sizes': list(size_color_stock.keys()) if size_color_stock else [],
                'size_color_stock': size_color_stock,
                'seller': product.get('seller_name', 'Unknown Seller'),
                'seller_name': product.get('seller_name', 'Unknown Seller'),
                'seller_id': product.get('seller_id'),
                'rating': 4.5,
                'review_count': 0,
                'created_at': product['created_at'].isoformat() if product.get('created_at') else None,
                'is_active': bool(product.get('is_active', True))
            }
            
            products_with_details.append(product_obj)

        select_cur.close()
        
        pages = (total + per_page - 1) // per_page if per_page else 1
        
        return jsonify({
            'products': products_with_details,
            'meta': {
                'total': total,
                'pages': pages,
                'current_page': page,
                'per_page': per_page,
                'flash_sale_only': True
            }
        })

    except Exception as e:
        print(f"Error fetching flash sale products: {str(e)}")
        return jsonify({'error': 'Failed to fetch flash sale products'}), 500
    finally:
        if connection:
            connection.close()

@app.route('/api/products/<int:product_id>/flash-sale', methods=['PATCH'])
@token_required
def toggle_flash_sale(current_user, product_id):
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT * FROM products WHERE id = %s", (product_id,))
        product = cursor.fetchone()
        
        if not product:
            return jsonify({'error': 'Product not found'}), 404
        
        if product['seller_id'] != current_user['id']:
            return jsonify({'error': 'You can only modify your own products'}), 403
        
        data = request.get_json()
        is_flash_sale = data.get('is_flash_sale', False)
        
        cursor.execute("""
            UPDATE products SET is_flash_sale = %s WHERE id = %s
        """, (is_flash_sale, product_id))
        
        connection.commit()
        
        return jsonify({
            'success': True,
            'message': f'Flash sale {"enabled" if is_flash_sale else "disabled"} for product',
            'is_flash_sale': is_flash_sale
        })

    except Exception as e:
        connection.rollback()
        print(f"Error toggling flash sale: {str(e)}")
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        connection.close()

# ================== CART ROUTES ==================
# Fixed server-side cart API to match frontend expectations

@app.route('/api/cart', methods=['GET', 'POST'])
@token_required
def handle_cart(current_user):
    if request.method == 'GET':
        # Fetch cart items
        try:
            connection = get_db_connection()
            cursor = connection.cursor(dictionary=True)
            
            cursor.execute("""
                SELECT 
                    c.*,
                    p.name,
                    pss.color_name,
                    pss.stock_quantity,
                    u.name as seller_name
                FROM cart c
                JOIN products p ON c.product_id = p.id
                JOIN product_size_stock pss ON p.id = pss.product_id 
                    AND c.size = pss.size 
                    AND c.color = pss.color
                JOIN users u ON p.seller_id = u.id
                WHERE c.user_id = %s
            """, (current_user['id'],))
            
            items = cursor.fetchall()
            
            formatted_items = []
            for item in items:
                # Get variant image for this specific color
                image_cursor = connection.cursor(dictionary=True)
                image_cursor.execute("""
                    SELECT image_url
                    FROM product_variant_images
                    WHERE product_id = %s AND (color = %s OR color IS NULL)
                    ORDER BY 
                        CASE WHEN color = %s THEN 0 ELSE 1 END,
                        display_order ASC
                    LIMIT 1
                """, (item['product_id'], item['color'], item['color']))
                
                cart_image = image_cursor.fetchone()
                image_cursor.close()
                
                cart_image_url = cart_image['image_url'] if cart_image else '/static/uploads/products/placeholder.svg'
                
                formatted_items.append({
                    'id': item['id'],
                    'product_id': item['product_id'],
                    'name': item['name'],
                    'quantity': item['quantity'],
                    'size': item['size'],
                    'color': item['color_name'] or item['color'],
                    'price': float(item['price']),
                    'image_url': cart_image_url,
                    'seller_name': item['seller_name'],
                    'stock_quantity': item['stock_quantity']
                })
            
            return jsonify({
                'success': True,
                'items': formatted_items,
                'count': len(items)
            })
            
        except Exception as e:
            print(f"Error fetching cart: {str(e)}")
            return jsonify({'error': 'Failed to fetch cart items'}), 500
        finally:
            if 'cursor' in locals():
                cursor.close()
            if 'connection' in locals():
                connection.close()

    elif request.method == 'POST':
        # Add to cart
        try:
            data = request.get_json()
            product_id = data.get('product_id')
            size = data.get('size')
            color = data.get('color')
            quantity = int(data.get('quantity', 1))

            if not all([product_id, size, color]):
                return jsonify({'error': 'Missing required fields (product_id, size, color)'}), 400

            connection = get_db_connection()
            cursor = connection.cursor(dictionary=True)

            # Check product and variant existence
            cursor.execute("""
                SELECT p.*, pss.stock_quantity, pss.price, pss.color_name
                FROM products p
                JOIN product_size_stock pss ON p.id = pss.product_id
                WHERE p.id = %s AND pss.size = %s AND pss.color = %s
            """, (product_id, size, color))
            
            product = cursor.fetchone()
            
            if not product:
                return jsonify({'error': 'Product variant not found'}), 404

            if product['stock_quantity'] < quantity:
                return jsonify({'error': f'Not enough stock. Only {product["stock_quantity"]} available'}), 400

            # Check if item already in cart
            cursor.execute("""
                SELECT id, quantity FROM cart 
                WHERE user_id = %s AND product_id = %s AND size = %s AND color = %s
            """, (current_user['id'], product_id, size, color))
            
            cart_item = cursor.fetchone()

            if cart_item:
                # Update existing cart item
                new_quantity = cart_item['quantity'] + quantity
                if new_quantity > product['stock_quantity']:
                    return jsonify({'error': 'Not enough stock available'}), 400
                    
                cursor.execute("""
                    UPDATE cart 
                    SET quantity = %s, 
                        price = %s,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = %s
                """, (new_quantity, product['price'], cart_item['id']))
            else:
                # Add new cart item
                cursor.execute("""
                    INSERT INTO cart (
                        user_id, product_id, quantity, size, color, 
                        price, created_at, updated_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                """, (
                    current_user['id'], 
                    product_id,
                    quantity,
                    size,
                    color,
                    product['price']
                ))

            connection.commit()

            # Get updated cart count
            cursor.execute("""
                SELECT COUNT(*) as count FROM cart WHERE user_id = %s
            """, (current_user['id'],))
            
            count = cursor.fetchone()['count']

            return jsonify({
                'success': True,
                'message': 'Added to cart successfully',
                'count': count
            })

        except Exception as e:
            print(f"Error adding to cart: {str(e)}")
            return jsonify({'error': 'Failed to add item to cart'}), 500
        finally:
            if 'cursor' in locals():
                cursor.close()
            if 'connection' in locals():
                connection.close()

# Adding the rest of the file for completeness
@app.route('/api/cart/<int:product_id>', methods=['PUT'])
@token_required
def update_cart_item(current_user, product_id):
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No data provided'}), 400
            
        quantity = int(data.get('quantity', 0))
        size = data.get('size', '')  # NEW: include size

        connection = get_db_connection()
        if not connection:
            return jsonify({'error': 'Database connection failed'}), 500
        
        cursor = connection.cursor(dictionary=True)
        
        if quantity <= 0:
            # Remove item if quantity is 0 or negative
            cursor.execute("""
                DELETE FROM cart 
                WHERE user_id = %s AND product_id = %s AND (size = %s OR (size IS NULL AND %s = ''))
            """, (current_user['id'], product_id, size, size))
        else:
            # Check stock availability (size-aware)
            if size:
                cursor.execute("""
                    SELECT pss.stock_quantity
                    FROM product_size_stock pss
                    JOIN products p ON pss.product_id = p.id
                    WHERE p.id = %s AND pss.size = %s AND p.is_active = 1
                """, (product_id, size))
                row = cursor.fetchone()
                if not row:
                    cursor.close()
                    connection.close()
                    return jsonify({'error': 'Product/size not found or unavailable'}), 404
                size_stock = int(row.get('stock_quantity') or 0)
                if quantity > size_stock:
                    cursor.close()
                    connection.close()
                    return jsonify({'error': 'Not enough stock available'}), 400
            else:
                cursor.execute("""
                    SELECT total_stock FROM products 
                    WHERE id = %s AND is_active = 1
                """, (product_id,))
                product = cursor.fetchone()
                
                if not product:
                    cursor.close()
                    connection.close()
                    return jsonify({'error': 'Product not found or unavailable'}), 404
                if quantity > (product.get('total_stock') or 0):
                    cursor.close()
                    connection.close()
                    return jsonify({'error': 'Not enough stock available'}), 400
            
            # Update quantity
            cursor.execute("""
                UPDATE cart 
                SET quantity = %s, updated_at = NOW() 
                WHERE user_id = %s AND product_id = %s AND (size = %s OR (size IS NULL AND %s = ''))
            """, (quantity, current_user['id'], product_id, size, size))
        
        connection.commit()
        
        # Get updated cart count
        cursor.execute("""
            SELECT SUM(quantity) as total_count 
            FROM cart 
            WHERE user_id = %s
        """, (current_user['id'],))
        count_result = cursor.fetchone()
        total_count = count_result['total_count'] if count_result else 0
        
        cursor.close()
        connection.close()
        
        return jsonify({
            'success': True, 
            'message': 'Cart updated successfully',
            'count': int(total_count) if total_count else 0
        })
        
    except ValueError:
        return jsonify({'error': 'Invalid quantity value'}), 400
    except Exception as e:
        print(f"Error updating cart: {str(e)}")
        return jsonify({'error': 'Failed to update cart'}), 500

@app.route('/api/cart/<int:product_id>', methods=['DELETE'])
@token_required
def remove_from_cart(current_user, product_id):
    try:
        data = request.get_json() or {}
        size = data.get('size', '')

        connection = get_db_connection()
        if not connection:
            return jsonify({'error': 'Database connection failed'}), 500

        cursor = connection.cursor(dictionary=True)

        # Check if item exists in cart
        cursor.execute("""
            SELECT id FROM cart 
            WHERE user_id = %s AND product_id = %s AND (size = %s OR (size IS NULL AND %s = ''))
        """, (current_user['id'], product_id, size, size))
        if not cursor.fetchone():
            cursor.close()
            connection.close()
            return jsonify({'error': 'Item not found in cart'}), 404

        # Remove item
        cursor.execute("""
            DELETE FROM cart 
            WHERE user_id = %s AND product_id = %s AND (size = %s OR (size IS NULL AND %s = ''))
        """, (current_user['id'], product_id, size, size))
        connection.commit()

        # Get updated cart items
        cursor.execute("""
            SELECT c.*, p.name, p.price, p.total_stock > 0 as in_stock,
                   u.name as seller_name
            FROM cart c
            JOIN products p ON c.product_id = p.id
            JOIN users u ON p.seller_id = u.id
            WHERE c.user_id = %s
        """, (current_user['id'],))
        cart_items = cursor.fetchall()

        cursor.close()
        connection.close()

        # Get images from variant table for each cart item
        for item in cart_items:
            # Get variant image for this specific product and color
            image_cursor = connection.cursor(dictionary=True)
            image_cursor.execute("""
                SELECT image_url
                FROM product_variant_images
                WHERE product_id = %s
                ORDER BY display_order ASC
                LIMIT 1
            """, (item['product_id'],))
            
            item_image = image_cursor.fetchone()
            image_cursor.close()
            
            item_image_url = item_image['image_url'] if item_image else '/static/uploads/products/placeholder.svg'
            item['image_url'] = item_image_url
        
        formatted_items = []
        total_count = 0
        for item in cart_items:
            cart_item_id = f"{item['product_id']}-{item.get('size', '')}" if item.get('size') else str(item['product_id'])
            formatted_items.append({
                'id': str(item['product_id']),
                'cartItemId': cart_item_id,
                'name': item['name'],
                'price': float(item['price']),
                'image_url': item['image_url'],
                'seller': item['seller_name'] or '',
                'quantity': int(item['quantity']),
                'selectedSize': item.get('size', ''),
                'in_stock': bool(item['in_stock'])
            })
            total_count += int(item['quantity'])

        return jsonify({
            'success': True,
            'message': 'Item removed from cart successfully',
            'items': formatted_items,
            'count': total_count,
            'total_items': len(formatted_items)
        })

    except Exception as e:
        print(f"Error removing from cart: {str(e)}")
        return jsonify({'error': 'Failed to remove item from cart'}), 500

@app.route('/api/cart/clear', methods=['DELETE'])
@token_required
def clear_cart(current_user):
    try:
        connection = get_db_connection()
        if not connection:
            return jsonify({'error': 'Database connection failed'}), 500
        
        cursor = connection.cursor()
        cursor.execute("DELETE FROM cart WHERE user_id = %s", (current_user['id'],))
        connection.commit()
        cursor.close()
        connection.close()
        
        return jsonify({
            'success': True, 
            'message': 'Cart cleared successfully',
            'count': 0
        })
        
    except Exception as e:
        print(f"Error clearing cart: {str(e)}")
        return jsonify({'error': 'Failed to clear cart'}), 500

# ================== ORDER ROUTES ==================
@app.route('/api/orders', methods=['POST'])
@token_required
def create_order(current_user):
    """Create order before payment"""
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No data provided'}), 400

        # Generate unique order number
        order_number = generate_order_number()
        
        connection = get_db_connection()
        if not connection:
            return jsonify({'error': 'Database connection failed'}), 500

        cursor = connection.cursor(dictionary=True)
        
        try:
            # Start transaction
            cursor.execute("START TRANSACTION")
            
            shipping_info = data.get('shipping_info', {})
            
            # Insert order with pending status
            cursor.execute("""
                INSERT INTO orders (
                    order_number, buyer_id, full_name, email,
                    address, city, postal_code, country,
                    total_amount, payment_method, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending')
            """, (
                order_number,
                current_user['id'],
                shipping_info.get('fullName', ''),
                shipping_info.get('email', ''),
                shipping_info.get('address', ''),
                shipping_info.get('city', ''),
                shipping_info.get('postal', ''),
                shipping_info.get('country', 'Philippines'),
                float(data.get('total_amount', 0)),
                data.get('payment_method', 'GCASH')
            ))
            
            order_id = cursor.lastrowid
            
            # Insert order items
            for item in data.get('items', []):
                # Ensure we have a valid product_id
                product_id = item.get('product_id') or item.get('id')
                if not product_id:
                    raise ValueError(f"Missing product ID for item: {item}")

                cursor.execute("""
                    INSERT INTO order_items (
                        order_id, product_id, product_name,
                        quantity, price, size, color
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                """, (
                    order_id,
                    product_id,
                    item.get('name', 'Unknown Product'),
                    int(item.get('quantity', 1)),
                    float(item.get('price', 0)),
                    item.get('size', ''),
                    item.get('color', '')
                ))

                # Update product stock
                cursor.execute("""
                    UPDATE product_size_stock 
                    SET stock_quantity = stock_quantity - %s
                    WHERE product_id = %s 
                    AND size = %s 
                    AND color = %s
                """, (
                    int(item.get('quantity', 1)),
                    product_id,
                    item.get('size', ''),
                    item.get('color', '')
                ))

            # Clear cart after successful order creation
            cursor.execute("DELETE FROM cart WHERE user_id = %s", (current_user['id'],))
            
            # Commit transaction
            connection.commit()
            
            # Store order number in session
            session['order_number'] = order_number
            
            return jsonify({
                'success': True,
                'order_number': order_number,
                'message': 'Order created successfully'
            })

        except Exception as e:
            connection.rollback()
            print(f"Error creating order: {str(e)}")
            return jsonify({'error': str(e)}), 500
            
        finally:
            cursor.close()
            connection.close()

    except Exception as e:
        print(f"Error processing order: {str(e)}")
        return jsonify({'error': 'Failed to process order'}), 500

@app.route('/api/orders', methods=['GET'])
@token_required
def get_orders(current_user):
    """Get orders with complete details including seller information"""
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    try:
        # Different queries for buyers and sellers
        if current_user['role'] == 'buyer':
            cursor.execute("""
                SELECT 
                    o.*,
                    u.name as buyer_name,
                    u.email as buyer_email,
                    u.phone as buyer_phone,
                    CONCAT(o.address, ', ', o.city, ' ', o.postal_code, ', ', o.country) as shipping_address
                FROM orders o
                LEFT JOIN users u ON o.buyer_id = u.id
                WHERE o.buyer_id = %s
                ORDER BY o.created_at DESC
            """, (current_user['id'],))
        elif current_user['role'] == 'seller':
            cursor.execute("""
                SELECT DISTINCT
                    o.*,
                    u.name as buyer_name,
                    u.email as buyer_email,
                    u.phone as buyer_phone,
                    CONCAT(o.address, ', ', o.city, ' ', o.postal_code, ', ', o.country) as shipping_address
                FROM orders o
                JOIN order_items oi ON o.id = oi.order_id
                JOIN products p ON oi.product_id = p.id
                LEFT JOIN users u ON o.buyer_id = u.id
                WHERE p.seller_id = %s
                ORDER BY o.created_at DESC
            """, (current_user['id'],))
        else:
            return jsonify({'error': 'Unauthorized role'}), 403

        orders = cursor.fetchall()
        
        # Get detailed items for each order with seller information
        detailed_orders = []
        for order in orders:
            # Get items (filtered by seller for seller role)
            if current_user['role'] == 'seller':
                cursor.execute("""
                    SELECT 
                        oi.*,
                        p.name as product_name,
                        (SELECT pvi.image_url FROM product_variant_images pvi WHERE pvi.product_id = p.id ORDER BY pvi.display_order ASC, pvi.id ASC LIMIT 1) as image_url,
                        p.seller_id,
                        u.name as seller_name,
                        u.email as seller_email,
                        u.phone as seller_phone,
                        a.business_name,
                        a.business_registration,
                        a.location
                    FROM order_items oi
                    JOIN products p ON oi.product_id = p.id
                    LEFT JOIN users u ON p.seller_id = u.id
                    LEFT JOIN applications a ON p.seller_id = a.user_id AND a.status = 'approved'
                    WHERE oi.order_id = %s AND p.seller_id = %s
                """, (order['id'], current_user['id']))
            else:
                cursor.execute("""
                    SELECT 
                        oi.*,
                        p.name as product_name,
                        (SELECT pvi.image_url FROM product_variant_images pvi WHERE pvi.product_id = p.id ORDER BY pvi.display_order ASC, pvi.id ASC LIMIT 1) as image_url,
                        p.seller_id,
                        u.name as seller_name,
                        u.email as seller_email,
                        u.phone as seller_phone,
                        a.business_name,
                        a.business_registration,
                        a.location
                    FROM order_items oi
                    JOIN products p ON oi.product_id = p.id
                    LEFT JOIN users u ON p.seller_id = u.id
                    LEFT JOIN applications a ON p.seller_id = a.user_id AND a.status = 'approved'
                    WHERE oi.order_id = %s
                """, (order['id'],))

            items = cursor.fetchall()

            # Format order data with seller information
            detailed_order = {
                'id': order['id'],
                'order_number': order['order_number'],
                'status': order['status'],
                'payment_status': order.get('payment_status', 'pending'),
                'total_amount': float(order['total_amount']),
                'created_at': order['created_at'].isoformat() if order.get('created_at') else None,
                'tracking_number': order.get('tracking_number'),
                'buyer': {
                    'name': order.get('buyer_name', 'N/A'),
                    'email': order.get('buyer_email', 'N/A'),
                    'phone': order.get('buyer_phone', 'N/A')
                },
                'shipping': {
                    'address': order.get('address', ''),
                    'city': order.get('city', ''),
                    'postal_code': order.get('postal_code', ''),
                    'country': order.get('country', 'Philippines'),
                    'full_address': order.get('shipping_address', '')
                },
                'items': [{
                    'id': item['id'],
                    'product_id': item['product_id'],
                    'name': item['product_name'],
                    'quantity': item['quantity'],
                    'price': float(item['price']),
                    'subtotal': float(item['price'] * item['quantity']),
                    'image_url': item.get('image_url', ''),
                    'size': item.get('size', ''),
                    'color': item.get('color', ''),
                    'seller_name': item.get('seller_name', 'Unknown Seller'),
                    'seller_info': {
                        'business_name': item.get('business_name', 'N/A'),
                        'business_registration': item.get('business_registration', 'N/A'),
                        'location': item.get('location', 'N/A'),
                        'phone': item.get('seller_phone', 'N/A'),
                        'email': item.get('seller_email', 'N/A')
                    }
                } for item in items]
            }
            
            detailed_orders.append(detailed_order)

        return jsonify({
            'success': True,
            'orders': detailed_orders
        })

    except Exception as e:
        print(f"Error fetching orders: {str(e)}")
        return jsonify({'error': 'Failed to fetch orders'}), 500
    finally:
        cursor.close()
        connection.close()


# ================== DELIVERY ROUTES ==================
@app.route('/api/deliveries', methods=['GET'])
@token_required
def get_deliveries(current_user):
    if current_user['role'] != 'rider':
        return jsonify({'error': 'Only riders can access deliveries'}), 403
    
    status = request.args.get('status', 'all')
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    where_clauses = []
    params = []
    
    if status == 'active':
        where_clauses.append("d.status IN ('assigned', 'picked_up')")
    elif status == 'available':
        where_clauses.append("d.status = 'pending'")
    elif status != 'all':
        where_clauses.append("d.status = %s")
        params.append(status)
    
    # Show assigned deliveries and available ones
    where_clauses.append("(d.rider_id = %s OR d.rider_id IS NULL)")
    params.append(current_user['id'])
    
    where_sql = " AND ".join(where_clauses)
    
    cursor.execute(f"""
        SELECT d.*, o.order_number, u.name as customer_name
        FROM deliveries d
        JOIN orders o ON d.order_id = o.id
        LEFT JOIN users u ON o.buyer_id = u.id
        WHERE {where_sql}
        ORDER BY d.created_at DESC
    """, params)
    
    deliveries = cursor.fetchall()
    cursor.close()
    connection.close()
    
    return jsonify({
        'success': True,
        'deliveries': [{
            'id': delivery['id'],
            'order_number': delivery['order_number'],
            'status': delivery['status'],
            'delivery_address': delivery['delivery_address'],
            'delivery_fee': float(delivery['delivery_fee']),
            'estimated_time': delivery['estimated_time'],
            'distance': delivery['distance'],
            'customer_name': delivery['customer_name']
        } for delivery in deliveries]
    })

@app.route('/api/deliveries/<int:delivery_id>/accept', methods=['POST'])
@token_required
def accept_delivery(current_user, delivery_id):
    if current_user['role'] != 'rider':
        return jsonify({'error': 'Only riders can accept deliveries'}), 403
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    cursor.execute("SELECT status FROM deliveries WHERE id = %s", (delivery_id,))
    delivery = cursor.fetchone()
    
    if not delivery:
        cursor.close()
        connection.close()
        return jsonify({'error': 'Delivery not found'}), 404
    
    if delivery['status'] != 'pending':
        cursor.close()
        connection.close()
        return jsonify({'error': 'Delivery is not available'}), 400
    
    cursor.execute("UPDATE deliveries SET rider_id = %s, status = 'assigned' WHERE id = %s",
                  (current_user['id'], delivery_id))
    
    connection.commit()
    cursor.close()
    connection.close()
    
    return jsonify({'success': True, 'message': 'Delivery accepted'})

@app.route('/api/deliveries/<int:delivery_id>/status', methods=['PUT'])
@token_required
def update_delivery_status(current_user, delivery_id):
    if current_user['role'] != 'rider':
        return jsonify({'error': 'Only riders can update delivery status'}), 403
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    cursor.execute("SELECT * FROM deliveries WHERE id = %s", (delivery_id,))
    delivery = cursor.fetchone()
    
    if not delivery:
        cursor.close()
        connection.close()
        return jsonify({'error': 'Delivery not found'}), 404
    
    if delivery['rider_id'] != current_user['id']:
        cursor.close()
        connection.close()
        return jsonify({'error': 'This delivery is not assigned to you'}), 403
    
    data = request.get_json()
    new_status = data['status']
    
    if new_status == 'delivered':
        cursor.execute("""
            UPDATE deliveries SET status = %s, completed_at = NOW() WHERE id = %s
        """, (new_status, delivery_id))
        # Update order status
        cursor.execute("UPDATE orders SET status = 'delivered' WHERE id = %s", (delivery['order_id'],))
    else:
        cursor.execute("UPDATE deliveries SET status = %s WHERE id = %s", (new_status, delivery_id))
    
    connection.commit()
    cursor.close()
    connection.close()
    
    return jsonify({'success': True, 'message': 'Delivery status updated'})

# ================== SELLER DASHBOARD ROUTES ==================
@app.route('/api/seller/dashboard-stats', methods=['GET'])
@token_required
def get_dashboard_stats(current_user):
    if current_user['role'] != 'seller':
        return jsonify({'error': 'Unauthorized'}), 403

    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500

    cursor = connection.cursor(dictionary=True)
    
    try:
        # Get total revenue
        cursor.execute("""
            SELECT COALESCE(SUM(oi.price * oi.quantity), 0) as total_revenue
            FROM order_items oi
            JOIN orders o ON oi.order_id = o.id
            JOIN products p ON oi.product_id = p.id
            WHERE p.seller_id = %s
        """, (current_user['id'],))
        total_revenue = cursor.fetchone()['total_revenue']

        # Get total orders
        cursor.execute("""
            SELECT COUNT(DISTINCT o.id) as total_orders
            FROM orders o
            JOIN order_items oi ON o.id = oi.order_id
            JOIN products p ON oi.product_id = p.id
            WHERE p.seller_id = %s
        """, (current_user['id'],))
        total_orders = cursor.fetchone()['total_orders']

        # Get total products
        cursor.execute("""
            SELECT COUNT(*) as total_products
            FROM products
            WHERE seller_id = %s
        """, (current_user['id'],))
        total_products = cursor.fetchone()['total_products']

        # Get pending orders
        cursor.execute("""
            SELECT COUNT(DISTINCT o.id) as pending_orders
            FROM orders o
            JOIN order_items oi ON o.id = oi.order_id
            JOIN products p ON oi.product_id = p.id
            WHERE p.seller_id = %s AND o.status = 'pending'
        """, (current_user['id'],))
        pending_orders = cursor.fetchone()['pending_orders']

        return jsonify({
            'total_revenue': float(total_revenue),
            'total_orders': int(total_orders),
            'total_products': int(total_products),
            'pending_orders': int(pending_orders)
        })

    except Exception as e:
        print(f"Error getting dashboard stats: {str(e)}")
        return jsonify({'error': 'Failed to fetch dashboard statistics'}), 500
    finally:
        cursor.close()
        connection.close()

# ================== CATEGORIES ROUTE ==================
@app.route('/api/categories', methods=['GET'])
def get_categories():
    """Get all categories with product counts"""
    connection = get_db_connection()
    if not connection:
        return jsonify({'categories': []}), 500

    try:
        cursor = connection.cursor(dictionary=True)
        
        # Get categories with product counts
        cursor.execute("""
            SELECT 
                category,
                COUNT(*) as count,
                LOWER(REPLACE(category, ' ', '-')) as slug
            FROM products 
            WHERE is_active = 1 
            GROUP BY category 
            ORDER BY count DESC
        """)
        
        categories_data = cursor.fetchall()
        
        categories = []
        for i, cat in enumerate(categories_data):
            categories.append({
                'id': i + 1,
                'name': cat['category'] or 'Uncategorized',
                'slug': cat['slug'] or 'uncategorized',
                'count': int(cat['count'] or 0)
            })
        
        cursor.close()
        connection.close()
        
        return jsonify({'categories': categories})
        
    except Exception as e:
        print(f"Error fetching categories: {str(e)}")
        if connection:
            connection.close()
        return jsonify({'categories': []}), 500

@app.route('/api/become-seller', methods=['POST'])
@token_required
def become_seller(current_user):
    if current_user['role'] != 'buyer':
        return jsonify({'error': 'Only buyers can apply to become sellers'}), 403
    
    data = request.get_json()
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor()
    
    # Check if application already exists
    cursor.execute("SELECT id FROM applications WHERE user_id = %s AND application_type = 'seller'", 
                  (current_user['id'],))
    if cursor.fetchone():
        cursor.close()
        connection.close()
        return jsonify({'error': 'Application already submitted'}), 400
    
    # Create experience summary from form data
    experience_data = {
        'business_type': data.get('business_type'),
        'business_phone': data.get('business_phone'),
        'business_email': data.get('business_email'),
        'address': f"{data.get('street_address')}, {data.get('city')}, {data.get('state')} {data.get('zip_code')}",
        'categories': data.get('categories', []),
        'description': data.get('business_description'),
        'website': data.get('website'),
        'years_in_business': data.get('years_in_business')
    }
    
    cursor.execute("""
        INSERT INTO applications (user_id, application_type, business_name, 
                                business_registration, tax_id, experience)
        VALUES (%s, 'seller', %s, %s, %s, %s)
    """, (
        current_user['id'],
        data.get('business_name'),
        data.get('business_reg_number'),
        data.get('tax_id'),
        str(experience_data)  # Store as JSON string
    ))
    
    connection.commit()
    cursor.close()
    connection.close()
    
    return jsonify({
        'success': True, 
        'message': 'Seller application submitted successfully. You will be notified once it is reviewed.'
    })

@app.route('/api/seller/orders', methods=['GET'])
@token_required
def get_seller_orders(current_user):
    if current_user['role'] != 'seller':
        return jsonify({'error': 'Seller access required'}), 403

    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT o.*, u.name as buyer_name, u.email as buyer_email
            FROM orders o
            JOIN users u ON o.buyer_id = u.id
            WHERE o.seller_id = %s
            ORDER BY o.created_at DESC
        """, (current_user['id'],))
        
        orders = cursor.fetchall()

        # Get order items for each order
        for order in orders:
            cursor.execute("""
                SELECT oi.*, p.name as product_name 
                FROM order_items oi
                JOIN products p ON oi.product_id = p.id
                WHERE oi.order_id = %s
            """, (order['id'],))
            order['items'] = cursor.fetchall()

        cursor.close()
        connection.close()

        return jsonify({'orders': orders})

    except Exception as e:
        print(f"Error fetching orders: {str(e)}")
        return jsonify({'error': 'Failed to fetch orders'}), 500
    


@app.route('/api/debug/products', methods=['GET'])
@token_required
def debug_products(current_user):
    """Debug endpoint to check product image_url values"""
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500

    cursor = connection.cursor(dictionary=True)
    
    try:
        # Get first 5 products with all fields
        cursor.execute("""
            SELECT id, name, 
                   (SELECT pvi.image_url FROM product_variant_images pvi WHERE pvi.product_id = id ORDER BY pvi.display_order ASC, pvi.id ASC LIMIT 1) AS image_url, 
                   category, created_at
            FROM products 
            WHERE seller_id = %s
            ORDER BY created_at DESC
            LIMIT 5
        """, (current_user['id'],))
        
        products = cursor.fetchall()
        
        return jsonify({
            'success': True,
            'products': products,
            'seller_id': current_user['id']
        })
        
    except Exception as e:
        print(f"Debug error: {str(e)}")
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        connection.close()

@app.route('/api/fix/product-images', methods=['POST'])
@token_required
def fix_product_images(current_user):
    """Deprecated: Images handled by product_variant_images; no-op."""
    return jsonify({'success': True, 'message': 'No migration needed. Product images are sourced from product_variant_images.'}), 200
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500

    cursor = connection.cursor(dictionary=True)
    
    try:
        # Find products without image_url that have variant images
        cursor.execute("""
            SELECT DISTINCT p.id, p.name,
                   (SELECT pvi.image_url 
                    FROM product_variant_images pvi 
                    WHERE pvi.product_id = p.id 
                    ORDER BY pvi.display_order 
                    LIMIT 1) as first_variant_image,
                   (SELECT pss.image_url 
                    FROM product_size_stock pss 
                    WHERE pss.product_id = p.id AND pss.image_url IS NOT NULL 
                    LIMIT 1) as first_stock_image
            FROM products p
            WHERE p.seller_id = %s 
              AND (p.image_url IS NULL OR p.image_url = '')
        """, (current_user['id'],))
        
        products_to_fix = cursor.fetchall()
        fixed_count = 0
        
        for product in products_to_fix:
            # Use first variant image or first stock image
            image_to_use = product['first_variant_image'] or product['first_stock_image']
            
            if image_to_use:
                cursor.execute("""
                    UPDATE products 
                    SET image_url = %s 
                    WHERE id = %s
                """, (image_to_use, product['id']))
                fixed_count += 1
                print(f"Fixed product {product['id']} ({product['name']}) with image: {image_to_use}")
        
        connection.commit()
        
        return jsonify({
            'success': True,
            'message': f'Fixed {fixed_count} products',
            'fixed_count': fixed_count,
            'total_checked': len(products_to_fix)
        })
        
    except Exception as e:
        connection.rollback()
        print(f"Error fixing product images: {str(e)}")
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        connection.close()

@app.route('/api/seller/inventory', methods=['GET'])
@token_required
def get_seller_inventory(current_user):
    if current_user['role'] != 'seller':
        return jsonify({'error': 'Unauthorized'}), 403

    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500

    cursor = connection.cursor(dictionary=True)
    
    try:
        view = request.args.get('view', 'product')
        search = request.args.get('search', '')
        category = request.args.get('category', '')
        stock_filter = request.args.get('stock_filter', '')

        if view == 'product':
            # Get products with aggregated variant data
            query = """
                SELECT 
                    p.*,
                    GROUP_CONCAT(DISTINCT pss.size) as sizes,
                    COUNT(DISTINCT CONCAT(pss.size, pss.color)) as variant_count,
                    SUM(pss.stock_quantity) as total_stock,
                    MIN(pss.price) as min_price,
                    MAX(pss.price) as max_price
                FROM products p
                LEFT JOIN product_size_stock pss ON p.id = pss.product_id
                WHERE p.seller_id = %s
            """
            params = [current_user['id']]

            if search:
                query += " AND (p.name LIKE %s OR p.description LIKE %s)"
                params.extend([f'%{search}%', f'%{search}%'])

            if category:
                query += " AND p.category = %s"
                params.append(category)

            query += " GROUP BY p.id ORDER BY p.created_at DESC"

            cursor.execute(query, params)
            products = cursor.fetchall()

            items = []
            for product in products:
                # Skip products with no variants if looking for in-stock items
                if stock_filter == 'in' and not product['total_stock']:
                    continue
                if stock_filter == 'out' and product['total_stock'] > 0:
                    continue
                if stock_filter == 'low' and product['total_stock'] > 10:
                    continue

                # Get primary image - first try products.image_url, then product_variant_images
                product_image_url = product.get('image_url')  # Default image from products table
                
                if not product_image_url:
                    # Fallback to first variant image
                    image_cursor = connection.cursor(dictionary=True)
                    image_cursor.execute("""
                        SELECT image_url
                        FROM product_variant_images
                        WHERE product_id = %s
                        ORDER BY display_order ASC, id ASC
                        LIMIT 1
                    """, (product['id'],))
                    
                    primary_image = image_cursor.fetchone()
                    image_cursor.close()
                    
                    product_image_url = primary_image['image_url'] if primary_image else '/static/uploads/products/placeholder.svg'

                items.append({
                    'id': product['id'],
                    'name': product['name'],
                    'image_url': product_image_url,
                    'category': product['category'],
                    'sizes': product['sizes'].split(',') if product['sizes'] else [],
                    'variant_count': product['variant_count'] or 0,
                    'total_stock': product['total_stock'] or 0,
                    'price_range': (
                        f"₱{float(product['min_price']):.2f}" 
                        if product['min_price'] == product['max_price'] 
                        else f"₱{float(product['min_price']):.2f} - ₱{float(product['max_price']):.2f}"
                    ) if product['min_price'] and product['max_price'] else '-',
                    'status': 'Out of Stock' if not product['total_stock'] else 'In Stock',
                    'status_class': 'text-danger' if not product['total_stock'] else 'text-success',
                    'created_at': product['created_at'].isoformat() if product['created_at'] else None
                })

        else:  # variant view
            query = """
                SELECT 
                    p.id as product_id,
                    p.name as product_name,
                    p.category,
                    (SELECT pvi.image_url FROM product_variant_images pvi WHERE pvi.product_id = p.id ORDER BY pvi.display_order ASC, pvi.id ASC LIMIT 1) AS image_url,
                    pss.*,
                    COUNT(pvi.id) as image_count
                FROM products p
                JOIN product_size_stock pss ON p.id = pss.product_id
                LEFT JOIN product_variant_images pvi 
                    ON pss.product_id = pvi.product_id 
                    AND pss.size = pvi.size 
                    AND pss.color = pvi.color
                WHERE p.seller_id = %s
            """
            params = [current_user['id']]

            if search:
                query += " AND (p.name LIKE %s OR p.description LIKE %s)"
                params.extend([f'%{search}%', f'%{search}%'])

            if category:
                query += " AND p.category = %s"
                params.append(category)

            query += " GROUP BY p.id, pss.size, pss.color ORDER BY p.created_at DESC, pss.size, pss.color"

            cursor.execute(query, params)
            variants = cursor.fetchall()

            items = []
            for variant in variants:
                if stock_filter == 'in' and not variant['stock_quantity']:
                    continue
                if stock_filter == 'out' and variant['stock_quantity'] > 0:
                    continue
                if stock_filter == 'low' and variant['stock_quantity'] > 10:
                    continue

                # Get specific variant image or primary image
                image_cursor = connection.cursor(dictionary=True)
                image_cursor.execute("""
                    SELECT image_url
                    FROM product_variant_images
                    WHERE product_id = %s AND (color = %s OR color IS NULL)
                    ORDER BY 
                        CASE WHEN color = %s THEN 0 ELSE 1 END,
                        display_order ASC
                    LIMIT 1
                """, (variant['product_id'], variant['color'], variant['color']))
                
                variant_image = image_cursor.fetchone()
                image_cursor.close()
                
                variant_image_url = variant_image['image_url'] if variant_image else '/static/uploads/products/placeholder.svg'

                items.append({
                    'variant_id': variant['id'],
                    'product_id': variant['product_id'],
                    'product_name': variant['product_name'],
                    'category': variant['category'],
                    'image_url': variant_image_url,
                    'size': variant['size'],
                    'color': variant['color'],
                    'stock': variant['stock_quantity'],
                    'price': float(variant['price']),
                    'image_count': variant['image_count'],
                    'status': 'Out of Stock' if not variant['stock_quantity'] else 'In Stock',
                    'status_class': 'text-danger' if not variant['stock_quantity'] else 'text-success'
                })

        return jsonify({
            'success': True,
            'items': items
        })

    except Exception as e:
        print(f"Error getting inventory: {str(e)}")
        return jsonify({'error': 'Failed to fetch inventory data'}), 500
    finally:
        cursor.close()
        connection.close()

@app.route('/api/orders/<int:order_id>', methods=['GET'])
@token_required
def get_order_details(current_user, order_id):
    """Get detailed order information including seller details from applications table"""
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500

    cursor = connection.cursor(dictionary=True)
    
    try:
        # Get order basic information
        cursor.execute("""
            SELECT 
                o.*,
                u.name as buyer_name,
                u.email as buyer_email,
                u.phone as buyer_phone
            FROM orders o
            LEFT JOIN users u ON o.buyer_id = u.id
            WHERE o.id = %s
        """, (order_id,))
        
        order = cursor.fetchone()
        if not order:
            return jsonify({'error': 'Order not found'}), 404

        # Authorization check
        role = current_user.get('role')
        if role == 'buyer' and order.get('buyer_id') != current_user.get('id'):
            return jsonify({'error': 'Unauthorized'}), 403
        elif role == 'seller':
            # Check if seller has products in this order
            cursor.execute("""
                SELECT COUNT(*) as cnt
                FROM order_items oi
                JOIN products p ON oi.product_id = p.id
                WHERE oi.order_id = %s AND p.seller_id = %s
            """, (order_id, current_user['id']))
            cnt = cursor.fetchone()['cnt']
            if cnt == 0:
                return jsonify({'error': 'Unauthorized'}), 403

        # Get order items with seller information from applications table
        cursor.execute("""
            SELECT 
                oi.*,
                p.name as product_name,
                (SELECT pvi.image_url FROM product_variant_images pvi WHERE pvi.product_id = p.id ORDER BY pvi.display_order ASC, pvi.id ASC LIMIT 1) AS image_url,
                p.seller_id,
                u.name as seller_name,
                u.email as seller_email,
                u.phone as seller_phone,
                a.business_name,
                a.business_registration,
                a.location,
                a.phone as business_phone,
                a.email as business_email
            FROM order_items oi
            JOIN products p ON oi.product_id = p.id
            LEFT JOIN users u ON p.seller_id = u.id
            LEFT JOIN applications a ON p.seller_id = a.user_id AND a.status = 'approved'
            WHERE oi.order_id = %s
        """, (order_id,))

        items = cursor.fetchall()

        # Format the response
        detailed_order = {
            'id': order['id'],
            'order_number': order['order_number'],
            'status': order['status'],
            'payment_status': order.get('payment_status', 'pending'),
            'total_amount': float(order['total_amount']),
            'created_at': order['created_at'].isoformat() if order.get('created_at') else None,
            'tracking_number': order.get('tracking_number'),
            'special_notes': order.get('special_notes', ''),
            'buyer': {
                'name': order.get('buyer_name', 'N/A'),
                'email': order.get('buyer_email', 'N/A'),
                'phone': order.get('buyer_phone', 'N/A')
            },
            'shipping': {
                'address': order.get('address', ''),
                'city': order.get('city', ''),
                'postal_code': order.get('postal_code', ''),
                'country': order.get('country', 'Philippines'),
                'full_address': f"{order.get('address', '')}, {order.get('city', '')} {order.get('postal_code', '')}, {order.get('country', 'Philippines')}"
            },
            'items': [{
                'id': item['id'],
                'product_id': item['product_id'],
                'name': item['product_name'],
                'quantity': item['quantity'],
                'price': float(item['price']),
                'subtotal': float(item['price'] * item['quantity']),
                'image_url': item.get('image_url', ''),
                'size': item.get('size', ''),
                'color': item.get('color', ''),
                'seller_name': item.get('seller_name', 'Unknown Seller'),
                'seller_info': {
                    'business_name': item.get('business_name') or item.get('seller_name', 'N/A'),
                    'business_registration': item.get('business_registration', 'N/A'),
                    'location': item.get('location', 'N/A'),
                    'phone': item.get('business_phone') or item.get('seller_phone', 'N/A'),
                    'email': item.get('business_email') or item.get('seller_email', 'N/A')
                }
            } for item in items]
        }

        return jsonify({
            'success': True,
            'order': detailed_order
        })

    except Exception as e:
        print(f"Error fetching order details: {str(e)}")
        return jsonify({'error': 'Failed to fetch order details'}), 500
    finally:
        cursor.close()
        connection.close()

@app.route('/api/orders/<int:order_id>/valid-statuses', methods=['GET'])
@token_required
def get_valid_order_statuses(current_user, order_id):
    """Get valid status transitions for an order"""
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500

    cursor = connection.cursor(dictionary=True)
    
    try:
        cursor.execute("SELECT status FROM orders WHERE id = %s", (order_id,))
        order = cursor.fetchone()
        
        if not order:
            return jsonify({'error': 'Order not found'}), 404
        
        current_status = order['status']
        user_role = current_user.get('role')
        valid_statuses = get_valid_next_statuses(current_status, user_role)
        
        return jsonify({
            'success': True,
            'current_status': current_status,
            'valid_next_statuses': valid_statuses,
            'user_role': user_role
        })
        
    except Exception as e:
        print(f"Error getting valid statuses: {str(e)}")
        return jsonify({'error': 'Failed to get valid statuses'}), 500
    finally:
        cursor.close()
        connection.close()

@app.route('/api/seller/products', methods=['GET'])
@token_required
def get_seller_products(current_user):
    if current_user['role'] != 'seller':
        return jsonify({'error': 'Access denied'}), 403
    
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    try:
        # Get seller's products with size pricing
        cursor.execute("""
            SELECT p.id, p.name, p.description, p.price, p.category, p.image_url,
                   p.total_stock, p.sizes, p.size_pricing, p.created_at
            FROM products p
            WHERE p.seller_id = %s AND p.is_active = 1
            ORDER BY p.created_at DESC
        """, (current_user['id'],))
        
        products = cursor.fetchall() or []
        
        # Process each product to include size pricing info
        processed_products = []
        for product in products:
            # Parse size pricing
            size_pricing = {}
            if product.get('size_pricing'):
                try:
                    size_pricing = json.loads(product['size_pricing'])
                except (json.JSONDecodeError, TypeError):
                    size_pricing = {}
            
            processed_products.append({
                'id': product['id'],
                'name': product['name'],
                'description': product.get('description', ''),
                'price': float(product['price']) if product['price'] else 0,
                'category': product.get('category', ''),
                'image_url': product.get('image_url', ''),
                'total_stock': product.get('total_stock', 0),
                'sizes': json.loads(product['sizes']) if product.get('sizes') else [],
                'size_pricing': size_pricing,  # Include size pricing data
                'created_at': product['created_at'].isoformat() if product.get('created_at') else None
            })
        
        cursor.close()
        connection.close()
        
        return jsonify({
            'products': processed_products,
            'total': len(processed_products)
        })
        
    except Exception as e:
        cursor.close()
        connection.close()
        return jsonify({'error': str(e)}), 500
    
xendit_service = XenditService(secret_key=XENDIT_SECRET_KEY, public_key=XENDIT_PUBLIC_KEY)

@app.route('/api/create-payment', methods=['POST'])
@token_required
def create_payment(current_user):
    """Create Xendit payment for existing order"""
    try:
        data = request.get_json()
        order_number = data.get('order_number')
        
        if not order_number:
            return jsonify({"error": "Missing order number"}), 400
            
        base_url = request.host_url.rstrip('/')
        success_url = f"{base_url}/payment/success?order_number={order_number}"
        failure_url = f"{base_url}/payment/failed?order_number={order_number}"
        
        result = xendit_service.create_payment_request(
            amount=data['amount'],
            reference_id=order_number,
            success_redirect_url=success_url,
            failure_redirect_url=failure_url
        )
        
        return jsonify({
            "success": True,
            "redirect_url": result['checkout_url']
        })
        
    except Exception as e:
        return jsonify({"error": str(e)}), 400

    
@app.route('/api/process-card-payment', methods=['POST'])
@login_required
def process_card_payment():
    try:
        data = request.get_json()
        # For demo purposes, simulate successful payment
        # In production, you'd actually process with Xendit
        charge_result = {
            "status": "CAPTURED",  # Simulate success
            "id": f"charge_{data.get('order_id', '')}"
        }
        
        return jsonify({
            "success": True,
            "status": "completed",
            "charge_id": charge_result["id"]
        })
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 400

@app.route('/webhooks/xendit', methods=['POST'])
def handle_webhook():
    webhook_token = request.headers.get('X-CALLBACK-TOKEN')
    
    if not xendit_service.verify_webhook(webhook_token, XENDIT_WEBHOOK_TOKEN):
        return jsonify({"error": "Invalid webhook token"}), 401

    try:
        data = request.get_json()
        # Update your order status based on the webhook data
        # Example: update_order_status(data['reference_id'], data['status'])
        return jsonify({"success": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 400

@app.route('/payment/success')
def payment_success():
    """Display successful order details"""
    try:
        # Get order number from query params or session
        order_number = (
            request.args.get('order_number') or 
            request.args.get('external_id') or 
            session.get('order_number')
        )
        
        if not order_number:
            return render_template('Public/payment_success.html',
                                error="Order details not found")

        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        # Get order details
        cursor.execute("""
            SELECT o.*, u.name as buyer_name 
            FROM orders o
            LEFT JOIN users u ON o.buyer_id = u.id
            WHERE o.order_number = %s
        """, (order_number,))
        
        order = cursor.fetchone()
        
        if not order:
            return render_template('Public/payment_success.html',
                                error="Order not found")

        # Get order items
        cursor.execute("""
            SELECT oi.*, p.name as product_name, 
                   (SELECT pvi.image_url FROM product_variant_images pvi WHERE pvi.product_id = p.id ORDER BY pvi.display_order ASC LIMIT 1) AS image_url
            FROM order_items oi
            JOIN products p ON oi.product_id = p.id
            WHERE oi.order_id = %s
        """, (order['id'],))
        
        items = cursor.fetchall()

        # Update order status to confirmed
        cursor.execute("""
            UPDATE orders 
            SET status = 'confirmed', 
                payment_status = 'paid'
            WHERE order_number = %s
        """, (order_number,))
        
        connection.commit()
        cursor.close()
        connection.close()

        # Clear order number from session
        session.pop('order_number', None)

        return render_template('Public/payment_success.html',
                            order=order,
                            items=items,
                            transaction_id=order_number)

    except Exception as e:
        print(f"Error in payment_success: {str(e)}")
        return render_template('Public/payment_success.html',
                            error="Error loading order details")


@app.route('/payment/failed')
def payment_failed():
    """Payment failed page"""
    return render_template('Public/payment_failed.html')

@app.route('/api/payment-status/<payment_id>')
@login_required
def get_payment_status(payment_id):
    """Get payment status"""
    try:
        payment_type = request.args.get('type', 'payment_request')
        status = xendit_service.get_payment_status(payment_id, payment_type)
        
        if status:
            return jsonify({'success': True, 'status': status})
        
        return jsonify({'success': False, 'error': 'Payment not found'})
        
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500
    
@app.route('/api/xendit-public-key')
def get_xendit_public_key():
    return jsonify({
        "publicKey": os.getenv('XENDIT_PUBLIC_KEY')
    })

@app.route('/api/orders/<int:order_id>/status', methods=['PUT'])
@token_required
def update_order_status(current_user, order_id):
    """Update order status with validation and automatic buyer notifications"""
    data = request.get_json() or {}
    new_status = data.get('status')
    
    # Validate status
    allowed_statuses = ['pending', 'confirmed', 'prepared', 'shipped', 'delivered', 'cancelled']
    if new_status not in allowed_statuses:
        return jsonify({'error': 'Invalid status'}), 400

    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500

    cursor = connection.cursor(dictionary=True)
    
    try:
        # Get order details with proper product image retrieval
        cursor.execute("""
            SELECT o.id, o.order_number, o.status, o.buyer_id, o.full_name as buyer_name, 
                   o.email as buyer_email,
                   CONCAT(o.address, ', ', o.city, ' ', o.postal_code, ', ', o.country) as shipping_address,
                   o.tracking_number
            FROM orders o
            WHERE o.id = %s
        """, (order_id,))
        order = cursor.fetchone()
        
        if not order:
            return jsonify({'error': 'Order not found'}), 404

        role = current_user.get('role')
        current_status = order['status']
        
        # VALIDATE STATUS TRANSITION
        is_valid, error_msg = validate_status_transition(current_status, new_status, role)
        if not is_valid:
            return jsonify({'error': error_msg}), 400

        # Authorization checks based on user role
        if role == 'seller':
            # Verify seller owns products in this order
            cursor.execute("""
                SELECT COUNT(*) as cnt
                FROM order_items oi
                JOIN products p ON oi.product_id = p.id
                WHERE oi.order_id = %s AND p.seller_id = %s
            """, (order_id, current_user['id']))
            cnt = cursor.fetchone()['cnt']
            
            if cnt == 0:
                return jsonify({'error': 'You cannot modify this order'}), 403

            # When seller sets to "shipped", create/update tracking number and delivery record
            if new_status == 'shipped':
                tracking_number = order.get('tracking_number')
                if not tracking_number:
                    import random
                    import string
                    tracking_number = 'BF' + ''.join(random.choices(string.digits, k=10))
                    
                    cursor.execute("""
                        UPDATE orders SET tracking_number = %s WHERE id = %s
                    """, (tracking_number, order_id))

                cursor.execute("SELECT id FROM deliveries WHERE order_id = %s", (order_id,))
                existing_delivery = cursor.fetchone()
                
                if not existing_delivery:
                    cursor.execute("""
                        INSERT INTO deliveries (order_id, delivery_address, delivery_fee, 
                                              estimated_time, distance, status, created_at)
                        VALUES (%s, %s, %s, %s, %s, 'pending', NOW())
                    """, (order_id, order['shipping_address'] or '', 8.99, '2-3 days', '5.2 km'))
                    
        elif role == 'buyer':
            if order.get('buyer_id') != current_user.get('id'):
                return jsonify({'error': 'You cannot modify this order'}), 403
                
        elif role == 'rider':
            # Additional rider-specific checks can go here
            pass
        else:
            return jsonify({'error': 'Unauthorized'}), 403

        # Get product image for notifications
        product_image = None
        try:
            cursor.execute("""
                SELECT (SELECT pvi2.image_url FROM product_variant_images pvi2 WHERE pvi2.product_id = oi.product_id AND (pvi2.color = oi.color OR pvi2.color IS NULL) ORDER BY CASE WHEN pvi2.color = oi.color THEN 0 ELSE 1 END, pvi2.display_order ASC LIMIT 1) as image_url
                FROM order_items oi
                JOIN products p ON oi.product_id = p.id
                LEFT JOIN product_size_stock pss ON (
                    p.id = pss.product_id 
                    AND oi.size = pss.size 
                    AND oi.color = pss.color
                )
                WHERE oi.order_id = %s
                LIMIT 1
            """, (order_id,))
            
            image_result = cursor.fetchone()
            if image_result and image_result['image_url']:
                product_image = image_result['image_url']
                    
        except Exception as img_error:
            print(f"Error fetching product image: {str(img_error)}")
            pass

        # Update the order status
        cursor.execute("""
            UPDATE orders 
            SET status = %s, updated_at = NOW() 
            WHERE id = %s
        """, (new_status, order_id))
        
        notification_sent = False
        tracking_number = order.get('tracking_number')
        
        # Create notification for buyer only if status actually changed
        if current_status != new_status and order['buyer_id']:
            notification_type = f'order_{new_status}'
            message = get_status_message(new_status, order['order_number'])
            
            # Add tracking number to shipped notification
            if new_status == 'shipped' and tracking_number:
                message = f"Your order #{order['order_number']} has been shipped! Tracking number: {tracking_number}"
            
            try:
                cursor.execute("""
                    INSERT INTO notifications (user_id, type, message, reference_id, image_url, created_at)
                    VALUES (%s, %s, %s, %s, %s, NOW())
                """, (
                    order['buyer_id'], 
                    notification_type, 
                    message, 
                    order_id, 
                    product_image
                ))
                notification_sent = True
                print(f"Notification created for user {order['buyer_id']}: {message}")
            except Exception as e:
                print(f"Error creating notification: {str(e)}")
                pass
        
        connection.commit()
        
        return jsonify({
            'success': True, 
            'message': f'Order status updated to {new_status}',
            'order_id': order_id, 
            'status': new_status,
            'order_number': order['order_number'],
            'notification_sent': notification_sent,
            'tracking_number': tracking_number if new_status == 'shipped' else order.get('tracking_number'),
            'valid_next_statuses': get_valid_next_statuses(new_status, role)
        })
        
    except Exception as e:
        connection.rollback()
        print(f"Error updating order status: {str(e)}")
        return jsonify({'error': 'Failed to update status', 'detail': str(e)}), 500
    finally:
        cursor.close()
        connection.close()


@app.route('/api/notifications', methods=['GET'])
def get_notifications():
    """Get notifications for the current user - handle both authenticated and unauthenticated cases"""
    
    # Check for authorization header
    auth_header = request.headers.get('Authorization')
    if not auth_header or not auth_header.startswith('Bearer '):
        # Return empty notifications for unauthenticated users
        return jsonify({
            'success': True,
            'notifications': [],
            'unread_count': 0,
            'total': 0,
            'message': 'No authentication token provided'
        })
    
    # Extract token
    try:
        token = auth_header.split(" ")[1]
        if not token or token.lower() == 'null':
            return jsonify({
                'success': True,
                'notifications': [],
                'unread_count': 0,
                'total': 0
            })
    except IndexError:
        return jsonify({
            'success': True,
            'notifications': [],
            'unread_count': 0,
            'total': 0
        })
    
    # Try to decode token and get user
    try:
        data = jwt.decode(token, app.config['SECRET_KEY'], algorithms=["HS256"])
        user_id = data.get('user_id')
        
        if not user_id:
            return jsonify({
                'success': True,
                'notifications': [],
                'unread_count': 0,
                'total': 0
            })
            
        connection = get_db_connection()
        if not connection:
            return jsonify({'error': 'Database connection failed'}), 500
        
        cursor = connection.cursor(dictionary=True)
        
        # Get notifications with product image for visualization
        cursor.execute("""
            SELECT 
                n.id,
                n.type,
                n.message,
                n.image_url,
                n.reference_id,
                n.is_read,
                n.created_at,
                CASE 
                    WHEN o.id IS NOT NULL THEN (
                        SELECT pvi.image_url FROM product_variant_images pvi
                        WHERE pvi.product_id = p.id
                        ORDER BY pvi.display_order ASC
                        LIMIT 1
                    )
                    ELSE NULL
                END as product_image
            FROM notifications n
            LEFT JOIN orders o ON n.reference_id = o.id AND n.type LIKE 'order_%'
            LEFT JOIN order_items oi ON o.id = oi.order_id
            LEFT JOIN products p ON oi.product_id = p.id
            WHERE n.user_id = %s
            ORDER BY n.created_at DESC
            LIMIT 20
        """, (user_id,))
        
        notifications = cursor.fetchall()
        
        # Get unread count
        cursor.execute("""
            SELECT COUNT(*) as unread_count 
            FROM notifications 
            WHERE user_id = %s AND is_read = FALSE
        """, (user_id,))
        
        unread_count = cursor.fetchone()['unread_count']
        
        # Format notifications
        formatted_notifications = []
        for notif in notifications:
            formatted_notifications.append({
                'id': notif['id'],
                'type': notif['type'],
                'message': notif['message'],
                'image_url': notif['image_url'] or notif['product_image'],
                'reference_id': notif['reference_id'],
                'is_read': bool(notif['is_read']),
                'created_at': notif['created_at'].isoformat() if notif['created_at'] else None,
                'time_ago': get_time_ago(notif['created_at']) if notif['created_at'] else 'Unknown'
            })
        
        cursor.close()
        connection.close()
        
        return jsonify({
            'success': True,
            'notifications': formatted_notifications,
            'unread_count': unread_count,
            'total': len(formatted_notifications)
        })
        
    except jwt.ExpiredSignatureError:
        return jsonify({
            'success': True,
            'notifications': [],
            'unread_count': 0,
            'total': 0,
            'message': 'Token expired'
        })
    except jwt.InvalidTokenError:
        return jsonify({
            'success': True,
            'notifications': [],
            'unread_count': 0,
            'total': 0,
            'message': 'Invalid token'
        })
    except Exception as e:
        print(f"Error fetching notifications: {str(e)}")
        return jsonify({
            'success': True,
            'notifications': [],
            'unread_count': 0,
            'total': 0,
            'error': 'Failed to fetch notifications'
        })

# Mark notification as read
@app.route('/api/notifications/<int:notification_id>/read', methods=['PUT'])
@token_required
def mark_notification_read(current_user, notification_id):
    """Mark a notification as read"""
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor()
    
    try:
        cursor.execute("""
            UPDATE notifications 
            SET is_read = TRUE 
            WHERE id = %s AND user_id = %s
        """, (notification_id, current_user['id']))
        
        if cursor.rowcount == 0:
            return jsonify({'error': 'Notification not found'}), 404
        
        connection.commit()
        
        return jsonify({
            'success': True,
            'message': 'Notification marked as read'
        })
        
    except Exception as e:
        connection.rollback()
        print(f"Error marking notification as read: {str(e)}")
        return jsonify({'error': 'Failed to update notification'}), 500
    finally:
        cursor.close()
        connection.close()

# Mark all notifications as read
@app.route('/api/notifications/read-all', methods=['PUT'])
@token_required
def mark_all_notifications_read(current_user):
    """Mark all notifications as read for the current user"""
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor()
    
    try:
        cursor.execute("""
            UPDATE notifications 
            SET is_read = TRUE 
            WHERE user_id = %s AND is_read = FALSE
        """, (current_user['id'],))
        
        updated_count = cursor.rowcount
        connection.commit()
        
        return jsonify({
            'success': True,
            'message': f'Marked {updated_count} notifications as read'
        })
        
    except Exception as e:
        connection.rollback()
        print(f"Error marking all notifications as read: {str(e)}")
        return jsonify({'error': 'Failed to update notifications'}), 500
    finally:
        cursor.close()
        connection.close()

# Delete notification
@app.route('/api/notifications/<int:notification_id>', methods=['DELETE'])
@token_required
def delete_notification(current_user, notification_id):
    """Delete a notification"""
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor()
    
    try:
        cursor.execute("""
            DELETE FROM notifications 
            WHERE id = %s AND user_id = %s
        """, (notification_id, current_user['id']))
        
        if cursor.rowcount == 0:
            return jsonify({'error': 'Notification not found'}), 404
        
        connection.commit()
        
        return jsonify({
            'success': True,
            'message': 'Notification deleted'
        })
        
    except Exception as e:
        connection.rollback()
        print(f"Error deleting notification: {str(e)}")
        return jsonify({'error': 'Failed to delete notification'}), 500
    finally:
        cursor.close()
        connection.close()

# Get notification count
@app.route('/api/notifications/count', methods=['GET'])
@token_required
def get_notification_count(current_user):
    """Get notification counts for the current user"""
    connection = get_db_connection()
    if not connection:
        return jsonify({'error': 'Database connection failed'}), 500
    
    cursor = connection.cursor(dictionary=True)
    
    try:
        # Get unread count
        cursor.execute("""
            SELECT COUNT(*) as unread_count 
            FROM notifications 
            WHERE user_id = %s AND is_read = FALSE
        """, (current_user['id'],))
        
        unread_count = cursor.fetchone()['unread_count']
        
        # Get total count
        cursor.execute("""
            SELECT COUNT(*) as total_count 
            FROM notifications 
            WHERE user_id = %s
        """, (current_user['id'],))
        
        total_count = cursor.fetchone()['total_count']
        
        return jsonify({
            'success': True,
            'unread_count': unread_count,
            'total_count': total_count
        })
        
    except Exception as e:
        print(f"Error getting notification count: {str(e)}")
        return jsonify({'error': 'Failed to get notification count'}), 500
    finally:
        cursor.close()
        connection.close()
        
@app.route('/admin/dashboard')
def admin_dashboard():
    if 'user_role' not in session or session['user_role'] != 'admin':
        return redirect('/')  # prevent non-admins from opening it
    
    return render_template('AdminDashboard/admin.html')

@app.route('/admin/seller-applications')
def admin_seller_applications():
    if 'user_role' not in session or session['user_role'] != 'admin':
        return redirect('/')  # prevent non-admins from opening it
    
    return render_template('AdminDashboard/seller-applications.html')

@app.route('/admin/rider-applications')
def admin_rider_applications():
    if 'user_role' not in session or session['user_role'] != 'admin':
        return redirect('/')  # prevent non-admins from opening it
    
    return render_template('AdminDashboard/rider-applications.html')

@app.route('/admin/order-management')
def admin_order_management():
    if 'user_role' not in session or session['user_role'] != 'admin':
        return redirect('/')  # prevent non-admins from opening it
    
    return render_template('AdminDashboard/order-management.html')

@app.route('/admin/reports')
def admin_reports():
    if 'user_role' not in session or session['user_role'] != 'admin':
        return redirect('/')  # prevent non-admins from opening it
    
    return render_template('AdminDashboard/reports.html')

@app.route('/admin/settings')
def admin_settings():
    if 'user_role' not in session or session['user_role'] != 'admin':
        return redirect('/')  # prevent non-admins from opening it
    return render_template('AdminDashboard/settings.html')


if __name__ == '__main__':
    init_database()  # Initialize database tables
    app.run(debug=True)
