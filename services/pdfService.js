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
    // 1. Company Title (Left Side)
    doc
        .fillColor(COLORS.PRIMARY)
        .fontSize(22)
        .font(FONTS.BOLD)
        .text('TAX INVOICE', 50, 45, { align: 'left' })
        .fontSize(9)
        .font(FONTS.REGULAR)
        .fillColor(COLORS.SECONDARY)
        .text('Original for Recipient', 50, 72, { align: 'left' });

    // 2. Invoice Meta Data (Right Side - Fixed Alignment)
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

    // Seller Box (Rounded & Light Background)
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
    
    // --- FIX: Only show GSTIN if provided (Optional Logic) ---
    if (gstin && gstin.trim() !== "") {
        doc
            .fontSize(10)
            .font(FONTS.REGULAR)
            .text(`GSTIN: ${gstin}`, 65, customerInfoTop + 50);
    }
}

function generateInvoiceTable(doc, orderItems) {
    const invoiceTableTop = 200;

    // Table Header Bar
    doc
        .rect(50, invoiceTableTop, 500, 25)
        .fill(COLORS.PRIMARY);

    // Table Header Text (White)
    doc.fillColor('#FFFFFF').fontSize(9).font(FONTS.BOLD);
    generateTableRow(doc, invoiceTableTop + 7, "ITEM DESCRIPTION", "QTY", "PRICE", "TOTAL");
    
    // Reset Font for Items
    doc.fillColor(COLORS.TEXT).fontSize(9).font(FONTS.REGULAR);

    let subtotal = 0;
    let position = 0;

    // --- FIX: Check for Shipping in the first item (Shopify repeats shipping in every row) ---
    let shippingCost = 0;
    if (orderItems.length > 0) {
        // Check common Shopify CSV headers for shipping
        shippingCost = parseFloat(orderItems[0]['Shipping'] || orderItems[0]['Shipping Charge'] || 0);
    }

    for (let i = 0; i < orderItems.length; i++) {
        const item = orderItems[i];
        
        const itemName = item['Lineitem name'] || item['Name'] || item['Product'] || "Item";
        const quantity = parseInt(item['Lineitem quantity'] || item['Qty'] || item['Quantity'] || 1);
        const price = parseFloat(item['Lineitem price'] || item['Price'] || item['Unit Price'] || 0);
        const total = quantity * price;

        subtotal += total;
        position = invoiceTableTop + 25 + ((i + 1) * 30);

        // Zebra Striping
        if (i % 2 === 0) {
            doc.rect(50, position - 5, 500, 30).fill(COLORS.ACCENT);
            doc.fillColor(COLORS.TEXT);
        }

        generateTableRow(
            doc,
            position + 5,
            itemName.substring(0, 50),
            quantity,
            price.toFixed(2),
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
    
    // 3. --- FIX: Add Shipping Row Logic ---
    let grandTotalY = summaryTop + 45; // Default start position for Grand Total
    
    if (shippingCost > 0) {
        // Agar shipping hai, to use GST ke niche dikhao
        generateTableRow(doc, summaryTop + 40, "", "", "Shipping:", shippingCost.toFixed(2));
        grandTotalY = summaryTop + 65; // Grand Total ko thoda niche khiskao
    }

    // 4. --- FIX: Grand Total Calculation (Subtotal + GST + Shipping) ---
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


    // --- FOOTER & SIGNATURE ---
    // Push footer further down dynamically so it doesn't overlap
    const footerTop = grandTotalY + 80; 

    doc.fillColor(COLORS.TEXT).fontSize(9).font(FONTS.REGULAR);
    
    // Terms / Note
    doc.text("Thank you for your business.", 50, footerTop);
    
    // Authorized Signatory Area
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
        .text("This is a computer generated invoice.", 50, footerTop
