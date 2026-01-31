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
    PRIMARY: '#2c3e50',    // Dark Blue
    SECONDARY: '#7f8c8d',  // Grey for labels
    ACCENT: '#ecf0f1',     // Light grey background
    TEXT: '#000000',
    BORDER: '#bdc3c7'
};

// --- HELPER FUNCTIONS ---

function generateHeader(doc, invoiceNo) {
    // 1. Company Title
    doc
        .fillColor(COLORS.PRIMARY)
        .fontSize(22)
        .font(FONTS.BOLD)
        .text('TAX INVOICE', 50, 45, { align: 'left' })
        .fontSize(9)
        .font(FONTS.REGULAR)
        .fillColor(COLORS.SECONDARY)
        .text('Original for Recipient', 50, 72, { align: 'left' });

    // 2. Invoice Meta Data
    const labelX = 350;
    const valueX = 440;
    const labelWidth = 80;
    const valueWidth = 100;

    // Row 1: Invoice No
    doc.font(FONTS.BOLD).fontSize(9).fillColor(COLORS.SECONDARY)
       .text('INVOICE NO:', labelX, 48, { width: labelWidth, align: 'right' });
    
    doc.font(FONTS.BOLD).fontSize(10).fillColor(COLORS.TEXT)
       .text(invoiceNo, valueX, 48, { width: valueWidth, align: 'right' });

    // Row 2: Date
    doc.font(FONTS.BOLD).fontSize(9).fillColor(COLORS.SECONDARY)
       .text('DATE:', labelX, 65, { width: labelWidth, align: 'right' });

    doc.font(FONTS.REGULAR).fontSize(10).fillColor(COLORS.TEXT)
       .text(new Date().toLocaleDateString('en-IN'), valueX, 65, { width: valueWidth, align: 'right' });

    doc.moveDown();
}

function generateCustomerInformation(doc, sellerName, gstin) {
    const customerInfoTop = 100;

    // Seller Box
    doc
        .roundedRect(50, customerInfoTop, 500, 75, 4)
        .fill(COLORS.ACCENT);

    doc
        .fillColor(COLORS.PRIMARY)
        .fontSize(10)
        .font(FONTS.BOLD)
        .text('SOLD BY (SELLER DETAILS)', 65, customerInfoTop + 15);

    doc
        .fillColor(COLORS.TEXT)
        .fontSize(12)
        .font(FONTS.BOLD)
        .text(sellerName, 65, customerInfoTop + 30);
    
    // Condition: GSTIN tabhi dikhaye agar user ne dala ho
    if (gstin && gstin.toString().trim() !== "") {
        doc
            .fontSize(10)
            .font(FONTS.REGULAR)
            .text(`GSTIN: ${gstin}`, 65, customerInfoTop + 50);
    }
}

function generateInvoiceTable(doc, orderItems) {
    const invoiceTableTop = 200;

    // Table Header
    doc
        .rect(50, invoiceTableTop, 500, 25)
        .fill(COLORS.PRIMARY);

    doc.fillColor('#FFFFFF').fontSize(9).font(FONTS.BOLD);
    generateTableRow(doc, invoiceTableTop + 7, "ITEM DESCRIPTION", "QTY", "PRICE", "TOTAL");
    
    doc.fillColor(COLORS.TEXT).fontSize(9).font(FONTS.REGULAR);

    let subtotal = 0;
    let position = 0;

    // --- SHIPPING FIX ---
    // Shipping ko pehle item se nikal rahe hain (kyunki Shopify har row me shipping deta hai)
    let shippingCost = 0;
    if (orderItems.length > 0) {
        // Alag alag header names check kar rahe hain taaki galti na ho
        const shippingVal = orderItems[0]['Shipping'] || orderItems[0]['Shipping Charge'] || orderItems[0]['shipping_lines_amount'] || 0;
        shippingCost = parseFloat(shippingVal);
        if (isNaN(shippingCost)) shippingCost = 0;
    }

    for (let i = 0; i < orderItems.length; i++) {
        const item = orderItems[i];
        
        const itemName = item['Lineitem name'] || item['Name'] || item['Product'] || "Item";
        const quantity = parseInt(item['Lineitem quantity'] || item['Qty'] || item['Quantity'] || 1);
        const price = parseFloat(item['Lineitem price'] || item['Price'] || item['Unit Price'] || 0);
        
        // Safety check for NaN
        const safePrice = isNaN(price) ? 0 : price;
        const safeQty = isNaN(quantity) ? 1 : quantity;
        
        const total = safeQty * safePrice;

        subtotal += total;
        position = invoiceTableTop + 25 + ((i + 1) * 30);

        if (i % 2 === 0) {
            doc.rect(50, position - 5, 500, 30).fill(COLORS.ACCENT);
            doc.fillColor(COLORS.TEXT);
        }

        generateTableRow(
            doc,
            position + 5,
            itemName.substring(0, 50),
            safeQty,
            safePrice.toFixed(2),
            total.toFixed(2)
        );
        
        generateHr(doc, position + 25);
    }

    // --- SUMMARY SECTION ---
    const summaryTop = position + 40;

    // 1. Subtotal
    doc.font(FONTS.BOLD);
    generateTableRow(doc, summaryTop, "", "", "Subtotal:", subtotal.toFixed(2));
    
    // 2. GST Calculation
    const gstAmount = subtotal * 0.18;
    generateTableRow(doc, summaryTop + 20, "", "", "GST (18%):", gstAmount.toFixed(2));
    
    // 3. Shipping Row Logic
    let grandTotalY = summaryTop + 45; 
    
    if (shippingCost > 0) {
        generateTableRow(doc, summaryTop + 40, "", "", "Shipping:", shippingCost.toFixed(2));
        grandTotalY = summaryTop + 65; 
    }

    // 4. Grand Total Calculation
    const grandTotal = subtotal + gstAmount + shippingCost;
    
    // Grand Total Box
    doc
        .rect(350, grandTotalY, 200, 35) 
        .fill(COLORS.PRIMARY);
    
    doc
        .fillColor('#FFFFFF')
        .fontSize(11)
        .text("GRAND TOTAL", 360, grandTotalY + 12, { width: 90, align: 'left' })
        .text(grandTotal.toFixed(2), 450, grandTotalY + 12, { width: 90, align: 'right' });


    // --- FOOTER ---
    const footerTop = grandTotalY + 80; 

    doc.fillColor(COLORS.TEXT).fontSize(9).font(FONTS.REGULAR);
    doc.text("Thank you for your business.", 50, footerTop);
    
    doc
        .text("Authorized Signatory", 350, footerTop - 40, { align: 'right', width: 190 })
        .strokeColor(COLORS.SECONDARY)
        .lineWidth(1)
        .moveTo(350, footerTop - 10)
        .lineTo(550, footerTop - 10)
        .stroke();

    doc
        .fontSize(8)
        .fillColor(COLORS.SECONDARY)
        .text("This is a computer generated invoice.", 50, footerTop + 20, { align: 'center', width: 500 });
}

function generateTableRow(doc, y, item, qty, price, total) {
    doc
        .text(item, 60, y, { width: 230, align: 'left' })
        .text(qty, 300, y, { width: 50, align: 'center' })
        .text(price, 360, y, { width: 80, align: 'right' })
        .text(total, 450, y, { width: 90, align: 'right' });
}

function generateHr(doc, y) {
    doc
        .strokeColor(COLORS.BORDER)
        .lineWidth(0.5)
        .moveTo(50, y)
        .lineTo(550, y)
        .stroke();
}

// --- MAIN EXPORT ---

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
                resolve(zipPath);
            });

            archive.on('error', function(err) {
                reject(err);
            });

            archive.pipe(output);

            for (const [orderId, items] of Object.entries(orders)) {
                const doc = new PDFDocument({ margin: 50, size: 'A4' }); 
                
                let buffers = [];
                doc.on('data', buffers.push.bind(buffers));
                doc.on('end', () => {
                    let pdfData = Buffer.concat(buffers);
                    archive.append(pdfData, { name: `Invoice-${orderId}.pdf` });
                });

                generateHeader(doc, orderId);
                generateCustomerInformation(doc, sellerName, gstin);
                generateInvoiceTable(doc, items);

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
