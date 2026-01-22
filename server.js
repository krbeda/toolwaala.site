const express = require('express');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');
require('dotenv').config();
const { generateInvoicesArchive } = require('./services/pdfService');

const app = express();
const port = process.env.PORT || 3000;

// Enable CORS for toolwaala.site
app.use(cors({
    origin: ['https://toolwaala.site', 'http://localhost:3000'],
    methods: ['POST', 'GET'],
    credentials: true
}));

// Configure Multer for file uploads
// Use /tmp for ephemeral storage on Render or ensure 'uploads' exists
const uploadDir = process.env.NODE_ENV === 'production' ? '/tmp' : 'uploads/';
if (!fs.existsSync(uploadDir) && uploadDir !== '/tmp') {
    fs.mkdirSync(uploadDir);
}
const upload = multer({ dest: uploadDir });

app.use(express.static('public'));
app.use(express.json());

app.post('/generate', upload.single('csvFile'), async (req, res) => {
    try {
        const { sellerName, gstin } = req.body;

        if (!req.file) {
            return res.status(400).send('No CSV file uploaded.');
        }

        const csvPath = req.file.path;

        const orders = {};

        let rowCount = 0;
        // Parse CSV
        fs.createReadStream(csvPath)
            .pipe(csv())
            .on('headers', (headers) => {
                console.log('CSV Headers:', headers);
            })
            .on('data', (row) => {
                rowCount++;
                // Group by Order Name or ID
                const orderId = row['Name'] || row['Order ID']; // Adjust based on Shopify format
                if (!orderId) {
                    if (rowCount < 5) console.log('Skipping row without Order ID:', row);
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

                    // Send file to user
                    res.download(zipPath, 'invoices.zip', (err) => {
                        if (err) console.error('Error sending file:', err);

                        // Cleanup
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
        res.status(500).send('Internal Server Error');
    }
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});
