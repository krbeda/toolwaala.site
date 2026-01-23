const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const os = require('os');

// --- DESIGN CONFIGURATION ---
const FONTS = {
    BOLD: 'Helvetica-Bold',
    REGULAR: 'Helvetica'
};
const COLORS = {
    PRIMARY: '#2c3e50',    // Dark Blue-Grey (Professional)
    SECONDARY: '#7f8c8d',  // Grey for labels
    ACCENT: '#34495e',     // Divider lines
    TABLE_HEADER: '#f8f9fa', // Light grey background for headers
    TEXT: '#000000'
};

// --- HELPER FUNCTIONS ---

function generateHeader(doc, invoiceNo) {
    // Company Title / Logo Area
    doc
        .fillColor(COLORS.PRIMARY)
        .fontSize(24)
        .font(FONTS.BOLD)
        .text('TAX INVOICE', 50, 45, { align: 'left' }) // Left Aligned Title
        .fontSize(10)
        .font(FONTS.REGULAR)
        .fillColor(COLORS.SECONDARY)
        .text('Original for Recipient', 50, 75, { align: 'left' });

    // Invoice Meta (Right Side)
    doc
        .fillColor(COLORS.TEXT)
        .fontSize(10)
        .font(FONTS.BOLD)
        .text('INVOICE NO:', 350, 45, { align: 'right' })
        .font(FONTS.REGULAR)
        .text(invoiceNo, 440, 45, { align: 'right' }) // Value aligned
        
        .font(FONTS.BOLD)
        .text('DATE:', 350, 60, { align: 'right' })
        .font(FONTS.REGULAR)
        .text(new Date().toLocaleDateString('en-IN'), 440, 60, { align: 'right' }); // Indian Date Format

    doc.moveDown();
}

function generateCustomerInformation(doc, sellerName, gstin) {
    const customerInfoTop = 110;

    // Gray Box for Seller Info
    doc
        .roundedRect(50, customerInfoTop - 10, 500, 65, 5) // x, y, w, h, radius
        .fillOpacity(0.05)
        .fill(COLORS.PRIMARY)
        .fillOpacity(1);

    doc
        .fillColor(COLORS.PRIMARY)
        .fontSize(14)
        .font(FONTS.BOLD)
        .text('Sold By:', 65, customerInfoTop + 5)
        .fontSize(10)
        .font(FONTS.BOLD)
        .fillColor(COLORS.TEXT)
        .text(sellerName, 65, customerInfoTop + 25)
        .font(FONTS.REGULAR)
        .text(`GSTIN: ${gstin}`, 65, customerInfoTop + 40);

    doc.moveDown();
}

function generateInvoiceTable(doc, orderItems) {
    let i;
    const invoiceTableTop = 200;

    // Table Header Background
    doc
        .rect(50, invoiceTableTop, 500, 25)
        .fill(COLORS.TABLE_HEADER);

    doc.fillColor(COLORS.PRIMARY);
    generateTableRow(
        doc,
        invoiceTableTop + 7, // Vertical center align
        "ITEM DESCRIPTION",
        "QTY",
        "UNIT PRICE",
        "TOTAL"
    );
    
    // Header Line
    generateHr(doc, invoiceTableTop + 25);
    doc.font(FONTS.REGULAR).fillColor(COLORS.TEXT);

    let subtotal = 0;
    let position = 0;

    for (i = 0; i < orderItems.length; i++) {
        const item = orderItems[i];
        
        // Smart Data Extraction
        const itemName = item['Lineitem name'] || item['Name'] || item['Product'] || "Item";
        const quantity = parseInt(item['Lineitem quantity'] || item['Qty'] || item['Quantity'] || 1);
        const price = parseFloat(item['Lineitem price'] || item['Price'] || item['Unit Price'] || 0);
        const total = quantity * price;

        subtotal += total;
        position = invoiceTableTop + (i + 1) * 35; // More spacing (35px row height)

        generateTableRow(
            doc,
            position,
            itemName.substring(0, 45), // Limit length
            quantity,
            price.toFixed(2),
            total.toFixed(2)
        );

        // Light separator line
        generateHr(doc, position + 25);
    }

    // --- TOTALS SECTION ---
    const subtotalPosition = position + 40;
    
    // Tax Logic
    const gstRate = 0.18;
    const gstAmount = subtotal * gstRate;
    const grandTotal = subtotal + gstAmount;

    // Right-aligned totals box
    doc.font(FONTS.BOLD);
    
    generateTableRow(doc, subtotalPosition, "", "", "Subtotal:", subtotal.toFixed(2));
    generateTableRow(doc, subtotalPosition + 20, "", "", "GST (18%):", gstAmount.toFixed(2));
    
    // Grand Total Highlight
    doc
        .rect(350, subtotalPosition + 40, 200, 30)
        .fillOpacity(0.1)
        .fill(COLORS.PRIMARY)
        .fillOpacity(1); // Reset opacity

    doc
        .fillColor(COLORS.PRIMARY)
        .fontSize(12)
        .text("GRAND TOTAL:", 360, subtotalPosition + 48, { width: 100, align: 'left' })
        .text(grandTotal.toFixed(2), 0, subtotalPosition + 48, { align: 'right' }); // 0 means use right margin

    // Footer
    doc
        .fontSize(10)
        .font(FONTS.REGULAR)
        .fillColor(COLORS.SECONDARY)
        .text("Thank you for your business.", 50, subtotalPosition + 100, { align: 'center', width: 500 });
}

function generateTableRow(doc, y, item, qty, price, total) {
    doc
        .fontSize(10)
        .text(item, 60, y, { width: 230 }) // Description wider
        .text(qty, 300, y, { width: 50, align: 'center' })
        .text(price, 370, y, { width: 70, align: 'right' })
        .text(total, 0, y, { align: 'right' }); // Auto-align to right margin
}

function generateHr(doc, y) {
    doc
        .strokeColor('#e0e0e0') // Very light grey
        .lineWidth(1)
        .moveTo(50, y)
        .lineTo(550, y)
        .stroke();
}

// --- MAIN EXPORT FUNCTION ---

exports.generateInvoicesArchive = (orders, sellerName, gstin) => {
    return new Promise((resolve, reject) => {
        try {
            const tempDir = process.env.NODE_ENV === 'production' ? '/tmp' : __dirname;
            if (!fs.existsSync(tempDir) && tempDir !== '/tmp') {
                fs.mkdirSync(tempDir);
            }

            const zipFileName = `invoices-${Date.now()}.zip`;
            const zipPath = path.join(tempDir, zipFileName);
            
            const output = fs.createWriteStream(zipPath);
            const archive = archiver('zip', { zlib: { level: 9 } });

            output.on('close', function() {
                console.log(archive.pointer() + ' total bytes');
                resolve(zipPath);
            });

            archive.on('error', function(err) {
                reject(err);
            });

            archive.pipe(output);

            for (const [orderId, items] of Object.entries(orders)) {
                // Professional Margins
                const doc = new PDFDocument({ margin: 50, size: 'A4' }); 
                
                let buffers = [];
                doc.on('data', buffers.push.bind(buffers));
                doc.on('end', () => {
                    let pdfData = Buffer.concat(buffers);
                    archive.append(pdfData, { name: `Invoice-${orderId}.pdf` });
                });

                // --- BUILD PDF ---
                generateHeader(doc, orderId);
                generateCustomerInformation(doc, sellerName, gstin);
                generateInvoiceTable(doc, items);
                // ----------------

                doc.end();
            }

            setTimeout(() => {
                archive.finalize();
            }, 1000); 

        } catch (error) {
            reject(error);
        }
    });
};
