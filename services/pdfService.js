const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const os = require('os');

// --- HELPER FUNCTIONS FOR DESIGN (START) ---
function generateHeader(doc, invoiceNo) {
    doc
        .fillColor('#444444')
        .fontSize(20)
        .text('TAX INVOICE', 50, 57)
        .fontSize(10)
        .text('Invoice Number:', 200, 50, { align: 'right' })
        .text(invoiceNo, 200, 65, { align: 'right' })
        .text('Date: ' + new Date().toLocaleDateString(), 200, 80, { align: 'right' })
        .moveDown();
}

function generateCustomerInformation(doc, sellerName, gstin) {
    doc
        .fillColor('#000000')
        .fontSize(12)
        .text('Seller Details:', 50, 100)
        .font('Helvetica-Bold')
        .text(sellerName, 50, 115)
        .font('Helvetica')
        .text(`GSTIN: ${gstin}`, 50, 130)
        .moveDown();

    generateHr(doc, 150);
}

function generateInvoiceTable(doc, orderItems) {
    let i;
    const invoiceTableTop = 170;

    doc.font('Helvetica-Bold');
    generateTableRow(
        doc,
        invoiceTableTop,
        "Item Name",
        "Qty",
        "Unit Price",
        "Total"
    );
    generateHr(doc, invoiceTableTop + 20);
    doc.font('Helvetica');

    let subtotal = 0;
    let position = 0;

    for (i = 0; i < orderItems.length; i++) {
        const item = orderItems[i];
        
        // Handle CSV field names (Matching your variable logic)
        const itemName = item['Lineitem name'] || item['Name'] || item['Product'] || "Item";
        const quantity = parseInt(item['Lineitem quantity'] || item['Qty'] || item['Quantity'] || 1);
        const price = parseFloat(item['Lineitem price'] || item['Price'] || item['Unit Price'] || 0);
        const total = quantity * price;

        subtotal += total;
        position = invoiceTableTop + (i + 1) * 30;

        generateTableRow(
            doc,
            position,
            itemName.substring(0, 30), // Limit text length
            quantity,
            price.toFixed(2),
            total.toFixed(2)
        );

        generateHr(doc, position + 20);
    }

    // Tax Calculations
    const gstRate = 0.18; // 18% GST
    const gstAmount = subtotal * gstRate;
    const grandTotal = subtotal + gstAmount;

    const subtotalPosition = position + 40;
    
    doc.font('Helvetica-Bold');
    generateTableRow(doc, subtotalPosition, "", "", "Subtotal:", subtotal.toFixed(2));
    generateTableRow(doc, subtotalPosition + 20, "", "", "GST (18%):", gstAmount.toFixed(2));
    
    doc.fontSize(12).fillColor('green');
    generateTableRow(doc, subtotalPosition + 45, "", "", "Grand Total:", grandTotal.toFixed(2));
}

function generateTableRow(doc, y, item, qty, price, total) {
    doc
        .fontSize(10)
        .fillColor('black')
        .text(item, 50, y)
        .text(qty, 280, y, { width: 90, align: 'right' })
        .text(price, 370, y, { width: 90, align: 'right' })
        .text(total, 0, y, { align: 'right' });
}

function generateHr(doc, y) {
    doc
        .strokeColor('#aaaaaa')
        .lineWidth(1)
        .moveTo(50, y)
        .lineTo(550, y)
        .stroke();
}
// --- HELPER FUNCTIONS FOR DESIGN (END) ---


exports.generateInvoicesArchive = (orders, sellerName, gstin) => {
    return new Promise((resolve, reject) => {
        try {
            // Determine storage path (Keeping your exact logic)
            // Use os.tmpdir() is safer, but keeping your logic to avoid errors
            const tempDir = process.env.NODE_ENV === 'production' ? '/tmp' : __dirname;
            if (!fs.existsSync(tempDir) && tempDir !== '/tmp') {
                fs.mkdirSync(tempDir);
            }

            const zipFileName = `invoices-${Date.now()}.zip`;
            const zipPath = path.join(tempDir, zipFileName);
            
            const output = fs.createWriteStream(zipPath);
            const archive = archiver('zip', {
                zlib: { level: 9 } // Sets the compression level.
            });

            output.on('close', function() {
                console.log(archive.pointer() + ' total bytes');
                resolve(zipPath);
            });

            archive.on('error', function(err) {
                reject(err);
            });

            archive.pipe(output);

            // Iterate through each order and create a PDF
            for (const [orderId, items] of Object.entries(orders)) {
                // Added margin:50 for better spacing
                const doc = new PDFDocument({ margin: 50 }); 
                
                // Buffer the PDF in memory to add to zip (Keeping your logic)
                let buffers = [];
                doc.on('data', buffers.push.bind(buffers));
                doc.on('end', () => {
                    let pdfData = Buffer.concat(buffers);
                    archive.append(pdfData, { name: `Invoice-${orderId}.pdf` });
                });

                // --- NEW DESIGN IMPLEMENTATION START ---
                // Calling the helper functions defined above
                generateHeader(doc, orderId);
                generateCustomerInformation(doc, sellerName, gstin);
                generateInvoiceTable(doc, items);
                // --- NEW DESIGN IMPLEMENTATION END ---

                doc.end();
            }

            // Keeping your timeout logic
            setTimeout(() => {
                archive.finalize();
            }, 1000); 

        } catch (error) {
            reject(error);
        }
    });
};
