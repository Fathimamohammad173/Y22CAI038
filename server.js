const express = require('express');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware for JSON parsing
app.use(express.json());

// In-memory storage (replace with database in production)
const urlDatabase = new Map();

// Logging Middleware (as required by specifications)
const loggingMiddleware = (req, res, next) => {
    const timestamp = new Date().toISOString();
    const method = req.method;
    const url = req.url;
    const ip = req.ip || req.connection.remoteAddress;
    
    console.log(`[${timestamp}] ${method} ${url} - IP: ${ip} - User-Agent: ${req.get('User-Agent') || 'Unknown'}`);
    
    // Log request body for POST requests
    if (method === 'POST' && req.body) {
        console.log(`[${timestamp}] Request Body:`, JSON.stringify(req.body, null, 2));
    }
    
    // Override res.json to log responses
    const originalJson = res.json;
    res.json = function(body) {
        console.log(`[${timestamp}] Response Status: ${res.statusCode} - Body:`, JSON.stringify(body, null, 2));
        return originalJson.call(this, body);
    };
    
    // Override res.redirect to log redirects
    const originalRedirect = res.redirect;
    res.redirect = function(status, url) {
        if (typeof status === 'string') {
            url = status;
            status = 302;
        }
        console.log(`[${timestamp}] Redirecting to: ${url} with status: ${status}`);
        return originalRedirect.call(this, status, url);
    };
    
    next();
};

// Apply logging middleware to all routes
app.use(loggingMiddleware);

// Utility functions
const isValidUrl = (string) => {
    try {
        const url = new URL(string);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (error) {
        return false;
    }
};

const generateShortcode = () => {
    return crypto.randomBytes(3).toString('base64').replace(/[^a-zA-Z0-9]/g, '').substring(0, 5) + 
           Math.random().toString(36).substring(2, 4);
};

const isShortcodeUnique = (shortcode) => {
    return !urlDatabase.has(shortcode);
};

// Clean expired URLs every 5 minutes
setInterval(() => {
    const now = new Date();
    for (const [shortcode, data] of urlDatabase.entries()) {
        if (new Date(data.expiry) < now) {
            console.log(`[${new Date().toISOString()}] Cleaning expired URL: ${shortcode}`);
            urlDatabase.delete(shortcode);
        }
    }
}, 5 * 60 * 1000);

// GET / - Health check and API info
app.get('/', (req, res) => {
    console.log(`[${new Date().toISOString()}] Health check requested`);
    res.json({
        service: 'URL Shortener Microservice',
        status: 'Running',
        endpoints: {
            'POST /shorturls': 'Create a new short URL',
            'GET /:shortcode': 'Redirect to original URL',
            'GET /stats/:shortcode': 'Get URL statistics'
        },
        activeUrls: urlDatabase.size,
        uptime: process.uptime()
    });
});

// POST /shorturls - Create short URL
app.post('/shorturls', (req, res) => {
    const { url, validity = 30, shortcode } = req.body;
    
    console.log(`[${new Date().toISOString()}] Creating short URL for: ${url}`);
    
    // Validate required fields
    if (!url) {
        console.log(`[${new Date().toISOString()}] Error: URL is required`);
        return res.status(400).json({
            error: 'Bad Request',
            message: 'URL is required'
        });
    }
    
    // Validate URL format
    if (!isValidUrl(url)) {
        console.log(`[${new Date().toISOString()}] Error: Invalid URL format - ${url}`);
        return res.status(400).json({
            error: 'Bad Request',
            message: 'Invalid URL format. URL must start with http:// or https://'
        });
    }
    
    // Validate validity (should be positive integer)
    if (validity && (!Number.isInteger(validity) || validity <= 0)) {
        console.log(`[${new Date().toISOString()}] Error: Invalid validity - ${validity}`);
        return res.status(400).json({
            error: 'Bad Request',
            message: 'Validity must be a positive integer representing minutes'
        });
    }
    
    let finalShortcode = shortcode;
    
    // If custom shortcode provided, validate it
    if (shortcode) {
        if (typeof shortcode !== 'string' || shortcode.length === 0) {
            console.log(`[${new Date().toISOString()}] Error: Invalid shortcode format`);
            return res.status(400).json({
                error: 'Bad Request',
                message: 'Shortcode must be a non-empty string'
            });
        }
        
        if (!isShortcodeUnique(shortcode)) {
            console.log(`[${new Date().toISOString()}] Error: Shortcode collision - ${shortcode}`);
            return res.status(409).json({
                error: 'Conflict',
                message: 'Shortcode already exists. Please choose a different shortcode.'
            });
        }
    } else {
        // Generate unique shortcode
        let attempts = 0;
        do {
            finalShortcode = generateShortcode();
            attempts++;
            if (attempts > 10) {
                console.log(`[${new Date().toISOString()}] Error: Could not generate unique shortcode after 10 attempts`);
                return res.status(500).json({
                    error: 'Internal Server Error',
                    message: 'Could not generate unique shortcode'
                });
            }
        } while (!isShortcodeUnique(finalShortcode));
    }
    
    // Calculate expiry time
    const now = new Date();
    const expiryTime = new Date(now.getTime() + (validity * 60 * 1000));
    
    // Store the URL mapping
    urlDatabase.set(finalShortcode, {
        originalUrl: url,
        expiry: expiryTime.toISOString(),
        createdAt: now.toISOString(),
        accessCount: 0
    });
    
    const shortlink = `http://localhost:${PORT}/${finalShortcode}`;
    
    console.log(`[${new Date().toISOString()}] Successfully created short URL: ${shortlink} -> ${url}`);
    console.log(`[${new Date().toISOString()}] Expiry: ${expiryTime.toISOString()}`);
    
    res.status(201).json({
        shortlink: shortlink,
        expiry: expiryTime.toISOString()
    });
});

// GET /:shortcode - Redirect to original URL
app.get('/:shortcode', (req, res) => {
    const { shortcode } = req.params;
    
    console.log(`[${new Date().toISOString()}] Attempting to redirect shortcode: ${shortcode}`);
    
    const urlData = urlDatabase.get(shortcode);
    
    if (!urlData) {
        console.log(`[${new Date().toISOString()}] Error: Shortcode not found - ${shortcode}`);
        return res.status(404).json({
            error: 'Not Found',
            message: 'Short URL not found'
        });
    }
    
    // Check if URL has expired
    const now = new Date();
    const expiryTime = new Date(urlData.expiry);
    
    if (now > expiryTime) {
        console.log(`[${new Date().toISOString()}] Error: Short URL expired - ${shortcode}`);
        // Remove expired URL
        urlDatabase.delete(shortcode);
        return res.status(410).json({
            error: 'Gone',
            message: 'Short URL has expired'
        });
    }
    
    // Increment access count
    urlData.accessCount++;
    console.log(`[${new Date().toISOString()}] Redirecting ${shortcode} to ${urlData.originalUrl} (Access count: ${urlData.accessCount})`);
    
    // Redirect to original URL
    res.redirect(302, urlData.originalUrl);
});

// GET /stats/:shortcode - Get statistics (bonus endpoint)
app.get('/stats/:shortcode', (req, res) => {
    const { shortcode } = req.params;
    
    console.log(`[${new Date().toISOString()}] Getting stats for shortcode: ${shortcode}`);
    
    const urlData = urlDatabase.get(shortcode);
    
    if (!urlData) {
        console.log(`[${new Date().toISOString()}] Error: Shortcode not found for stats - ${shortcode}`);
        return res.status(404).json({
            error: 'Not Found',
            message: 'Short URL not found'
        });
    }
    
    const now = new Date();
    const expiryTime = new Date(urlData.expiry);
    const isExpired = now > expiryTime;
    
    res.json({
        shortcode: shortcode,
        originalUrl: urlData.originalUrl,
        createdAt: urlData.createdAt,
        expiry: urlData.expiry,
        accessCount: urlData.accessCount,
        isExpired: isExpired,
        timeRemaining: isExpired ? 0 : Math.max(0, Math.floor((expiryTime - now) / (60 * 1000)))
    });
});

// Error handling middleware
app.use((error, req, res, next) => {
    console.error(`[${new Date().toISOString()}] Unhandled error:`, error);
    res.status(500).json({
        error: 'Internal Server Error',
        message: 'An unexpected error occurred'
    });
});

// 404 handler for undefined routes
app.use((req, res) => {
    console.log(`[${new Date().toISOString()}] 404 - Route not found: ${req.method} ${req.url}`);
    res.status(404).json({
        error: 'Not Found',
        message: 'Route not found'
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`[${new Date().toISOString()}] URL Shortener Microservice running on port ${PORT}`);
    console.log(`[${new Date().toISOString()}] API Base URL: http://localhost:${PORT}`);
    console.log(`[${new Date().toISOString()}] Ready to accept requests!`);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log(`[${new Date().toISOString()}] Received SIGINT. Graceful shutdown initiated...`);
    console.log(`[${new Date().toISOString()}] Active URLs in database: ${urlDatabase.size}`);
    process.exit(0);
});

module.exports = app;