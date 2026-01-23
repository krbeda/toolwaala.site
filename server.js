const express = require('express');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
const os = require('os'); // Added for system-independent temp paths
require('dotenv').config();
const { generateInvoicesArchive } = require('./services/pdfService');

const app = express();
const port = process.env.PORT || 3000;

// --- FIX 1: Enhanced CORS Settings ---
// This allows connections from your live site and various localhost ports
app.use(cors({
    origin: function (origin, callback) {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);
        
        // List of allowed domains
        const allowedOrigins = [
            'https://toolwaala.site', 
            'https://www.toolwaala.site',
            'http://localhost', 
            'http://localhost:3000',
            'http://127.0.0.1:5500' // Common VS Code Live Server port
        ];
        
        // Check if the origin is in the list
        if (allowedOrigins.indexOf(origin) === -1) {
            // During development, you might want to allow everything to debug
            // For strict security later, you can uncomment the error line below
            // return callback(new Error('Not allowed by CORS'));
            return callback(null, true); 
        }
        return callback(null, true);
    },
    methods: ['POST', 'GET'],
    credentials: true
}));

// --- FIX 2: Universal Upload Directory ---
// Uses the system's default temporary directory (Works on Render & Localhost)
const uploadDir = os.tmpdir(); 
const upload = multer({ dest: uploadDir });

app.use(express.static('public'));
app.use(express.json());

// --- FIX 3: Health Check Route ---
// This lets you see if the server is running by visiting the URL directly
app.get('/', (req, res) => {
    res.status(200).send('Toolwaala Backend is Running! 🚀');
});

app.post('/generate', upload.single('csvFile'), async (req, res) => {
    try {
        console.log('Request received for invoice generation'); 

        const { sellerName, gstin } = req.body;

        if (!req.file) {
            console.error('No file uploaded');
            return res.status(400).send('No CSV file uploaded.');
        }

        const csvPath = req.file.path;
        console.log('File uploaded to:', csvPath);

        const orders = {};
        let rowCount = 0;

        // Parse CSV
        fs.createReadStream(csvPath)
            .pipe(csv())
            .on('headers', (headers) => {
                console.log('CSV Headers parsed');
            })
            .on('data', (row) => {
                rowCount++;
                // Handle various CSV formats for Order ID
                const orderId = row['Name'] || row['Order ID'] || row['order_name']; 
                
                if (!orderId) {
                    // Skip empty rows
                    return;
                }

                if (!orders[orderId]) {
                    orders[orderId] = [];
                }
                orders[orderId].push(row);
            })
            .on('end', async () => {
                console.log(`Parsed ${rowCount} rows. Found ${Object.keys(orders).length} orders.`);
                try {
                    // Generate ZIP of PDFs
                    const zipPath = await generateInvoicesArchive(orders, sellerName, gstin);
                    console.log('ZIP generated successfully at:', zipPath);

                    // Send file to user
                    res.download(zipPath, 'invoices.zip', (err) => {
                        if (err) console.error('Error sending file:', err);

                        // Cleanup (Delete temp files)
                        try {
                            if (fs.existsSync(csvPath)) fs.unlinkSync(csvPath);
                            if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
                        } catch (cleanupErr) {
                            console.error('Cleanup error:', cleanupErr);
                        }
                    });
                } catch (error) {
                    console.error('Error generating PDFs:', error);
                    res.status(500).send('Error generating invoices: ' + error.message);
                }
            });

    } catch (error) {
        console.error('Server error:', error);
        res.status(500).send('Internal Server Error: ' + error.message);
    }
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});
