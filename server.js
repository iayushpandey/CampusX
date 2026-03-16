require('dotenv').config();
const express = require('express');
const session = require('express-session');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));
app.use(session({
    secret: 'campusx-secret-key-12345',
    resave: false,
    saveUninitialized: true,
    cookie: { secure: false } // Set secure: true if using HTTPS
}));

// JSON File Database
const DB_PATH = path.join(__dirname, 'db.json');

function loadDb() {
    if (fs.existsSync(DB_PATH)) {
        return JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
    }
    return { users: [], items: [], requests: [], borrowings: [] };
}

function saveDb() {
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
}

const db = loadDb();

// Multer Storage Configuration
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/images/');
    },
    filename: (req, file, cb) => {
        cb(null, Date.now() + '-' + file.originalname);
    }
});
const upload = multer({ storage });

// Google Gemini Setup
const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;
const model = genAI ? genAI.getGenerativeModel({ model: "gemini-2.5-flash" }) : null;

// Auth Middleware
const requireAuth = (req, res, next) => {
    if (req.session.userId) {
        next();
    } else {
        res.redirect('/login');
    }
};

// ========================
// HTML View Routes
// ========================
app.get('/', (req, res) => {
    if (req.session.userId) {
        res.redirect('/dashboard');
    } else {
        res.redirect('/login');
    }
});

app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'views', 'login.html')));
app.get('/register', (req, res) => res.sendFile(path.join(__dirname, 'views', 'register.html')));
app.get('/dashboard', requireAuth, (req, res) => res.sendFile(path.join(__dirname, 'views', 'dashboard.html')));
app.get('/add-item', requireAuth, (req, res) => res.sendFile(path.join(__dirname, 'views', 'add-item.html')));
app.get('/item', requireAuth, (req, res) => res.sendFile(path.join(__dirname, 'views', 'item.html')));
app.get('/requests', requireAuth, (req, res) => res.sendFile(path.join(__dirname, 'views', 'requests.html')));
app.get('/request-item', requireAuth, (req, res) => res.sendFile(path.join(__dirname, 'views', 'request-item.html')));
app.get('/borrowings', requireAuth, (req, res) => res.sendFile(path.join(__dirname, 'views', 'borrowings.html')));
app.get('/borrow-item', requireAuth, (req, res) => res.sendFile(path.join(__dirname, 'views', 'borrow-item.html')));

// ========================
// API Routes: Auth
// ========================
app.post('/api/register', (req, res) => {
    const { name, email, password, department, mobile, livesInHostel, roomNo, hostelType, hostelWing } = req.body;

    if (db.users.find(u => u.email === email)) {
        return res.status(400).json({ error: 'User already exists' });
    }

    const newUser = {
        id: Date.now().toString(),
        name, email, password, department, mobile,
        hostel: livesInHostel ? { roomNo, hostelType, hostelWing } : null
    };
    db.users.push(newUser);
    saveDb();

    res.json({ success: true, message: 'Registration successful. You can now login.' });
});

app.post('/api/login', (req, res) => {
    const { email, password } = req.body;
    const user = db.users.find(u => u.email === email && u.password === password);
    
    if (user) {
        req.session.userId = user.id;
        res.json({ success: true });
    } else {
        res.status(401).json({ error: 'Invalid email or password' });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

app.get('/api/currentUser', requireAuth, (req, res) => {
    const user = db.users.find(u => u.id === req.session.userId);
    if (user) {
        const { password, ...safeUser } = user;
        res.json({ user: safeUser });
    } else {
        res.status(404).json({ error: 'User not found' });
    }
});

// ========================
// API Routes: Items
// ========================
app.post('/api/add-item', requireAuth, upload.single('image'), (req, res) => {
    const { name, price, condition, description } = req.body;
    const user = db.users.find(u => u.id === req.session.userId);
    
    const newItem = {
        id: Date.now().toString(),
        name,
        price: parseFloat(price),
        condition,
        description,
        image: req.file ? '/images/' + req.file.filename : '/images/placeholder.png',
        sellerId: user.id,
        sellerName: user.name,
        sellerEmail: user.email,
        sellerMobile: user.mobile,
        department: user.department,
        createdAt: new Date().toISOString()
    };
    
    db.items.push(newItem);
    saveDb();
    res.json({ success: true, item: newItem });
});

app.get('/api/items', requireAuth, (req, res) => {
    // Return all items sorted by newest, filtering out sold items
    const availableItems = db.items.filter(item => item.status !== 'sold');
    const sortedItems = availableItems.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ items: sortedItems });
});

app.get('/api/items/:id', requireAuth, (req, res) => {
    const item = db.items.find(i => i.id === req.params.id);
    if (item) {
        res.json({ item });
    } else {
        res.status(404).json({ error: 'Item not found' });
    }
});

app.put('/api/items/:id/status', requireAuth, (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    
    if (status !== 'sold') {
        return res.status(400).json({ error: 'Invalid status' });
    }

    const item = db.items.find(i => i.id === id);
    if (!item) {
        return res.status(404).json({ error: 'Item not found' });
    }

    if (item.sellerId !== req.session.userId) {
        return res.status(403).json({ error: 'Unauthorized. Only the seller can update status.' });
    }

    item.status = status;
    saveDb();
    res.json({ success: true, item });
});

// ========================
// API Routes: Requests
// ========================
app.post('/api/add-request', requireAuth, (req, res) => {
    const { itemName, maxBudget, conditionPref, description } = req.body;
    const user = db.users.find(u => u.id === req.session.userId);

    const newRequest = {
        id: Date.now().toString(),
        itemName,
        maxBudget: parseFloat(maxBudget),
        conditionPref,
        description,
        requesterId: user.id,
        requesterName: user.name,
        requesterMobile: user.mobile,
        department: user.department,
        createdAt: new Date().toISOString()
    };

    db.requests.push(newRequest);
    saveDb();
    res.json({ success: true, request: newRequest });
});

app.get('/api/requests', requireAuth, (req, res) => {
    const sorted = [...db.requests].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ requests: sorted });
});

// ========================
// API Routes: Borrowings
// ========================
app.post('/api/add-borrow', requireAuth, (req, res) => {
    const { itemName, maxDuration, deposit, description } = req.body;
    const user = db.users.find(u => u.id === req.session.userId);

    if (!db.borrowings) db.borrowings = [];

    const newBorrow = {
        id: Date.now().toString(),
        itemName,
        maxDuration,
        deposit: parseFloat(deposit) || 0,
        description,
        ownerId: user.id,
        ownerName: user.name,
        ownerMobile: user.mobile,
        department: user.department,
        createdAt: new Date().toISOString()
    };

    db.borrowings.push(newBorrow);
    saveDb();
    res.json({ success: true, borrow: newBorrow });
});

app.get('/api/borrowings', requireAuth, (req, res) => {
    const available = (db.borrowings || []).filter(b => b.status !== 'borrowed');
    const sorted = [...available].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ borrowings: sorted });
});

app.put('/api/borrowings/:id/status', requireAuth, (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    if (status !== 'borrowed') {
        return res.status(400).json({ error: 'Invalid status' });
    }

    if (!db.borrowings) {
        return res.status(404).json({ error: 'No borrowings found' });
    }

    const borrow = db.borrowings.find(b => b.id === id);
    if (!borrow) {
        return res.status(404).json({ error: 'Borrow listing not found' });
    }

    if (borrow.ownerId !== req.session.userId) {
        return res.status(403).json({ error: 'Unauthorized. Only the owner can update status.' });
    }

    borrow.status = status;
    saveDb();
    res.json({ success: true, borrow });
});

// ========================
// API Routes: Gemini AI
// ========================
app.post('/generate-description', requireAuth, async (req, res) => {
    try {
        const { name, condition } = req.body;
        if (!model) {
            return res.status(500).json({ error: 'Gemini API not configured' });
        }
        
        const prompt = `Generate a short marketplace description for a ${condition} engineering student item: ${name}. Keep it concise and attractive.`;
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const text = response.text();
        
        res.json({ description: text });
    } catch (error) {
        console.error('Gemini API Error:', error);
        res.status(500).json({ error: 'Failed to generate description' });
    }
});

app.post('/suggest-price', requireAuth, async (req, res) => {
    try {
        const { name, condition } = req.body;
        if (!model) {
            return res.status(500).json({ error: 'Gemini API not configured' });
        }
        
        const prompt = `Suggest a reasonable second-hand price range in INR for this student item: ${name} (Condition: ${condition}). Respond only with the price range, e.g., ₹500 - ₹800.`;
        const result = await model.generateContent(prompt);
        const response = await result.response;
        const text = response.text();
        
        res.json({ priceSuggestion: text.trim() });
    } catch (error) {
        console.error('Gemini API Error:', error);
        res.status(500).json({ error: 'Failed to suggest price' });
    }
});

// Start Server
app.listen(PORT, () => {
    console.log(`CampusX server running on http://localhost:${PORT}`);
});
