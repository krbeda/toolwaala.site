const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const archiver = require('archiver');

exports.generateInvoicesArchive = (orders, sellerName, gstin) => {
    return new Promise((resolve, reject) => {
        try {
            // Determine storage path (Use /tmp for Render/Production)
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
                const doc = new PDFDocument();
                
                // Buffer the PDF in memory to add to zip
                let buffers = [];
                doc.on('data', buffers.push.bind(buffers));
                doc.on('end', () => {
                    let pdfData = Buffer.concat(buffers);
                    archive.append(pdfData, { name: `Invoice-${orderId}.pdf` });
                });

                // --- PDF DESIGN START ---
                doc.fontSize(20).text('TAX INVOICE', { align: 'center' });
                doc.moveDown();
                
                doc.fontSize(12).text(`Seller: ${sellerName}`);
                doc.text(`GSTIN: ${gstin}`);
                doc.text(`Order ID: ${orderId}`);
                doc.moveDown();

                // Table Header
                doc.text('Item Name | Qty | Price | Total', { underline: true });
                doc.moveDown(0.5);

                let totalAmount = 0;

                // Items
                items.forEach(item => {
                    // Adjust these field names based on your CSV columns
                    const itemName = item['Lineitem name'] || item['Name'] || 'Item';
                    const qty = item['Lineitem quantity'] || item['Quantity'] || 1;
                    const price = item['Lineitem price'] || item['Price'] || 0;
                    const total = qty * price;
                    totalAmount += total;

                    doc.text(`${itemName.substring(0, 30)} | ${qty} | ${price} | ${total}`);
                });

                doc.moveDown();
                doc.fontSize(14).text(`Grand Total: ${totalAmount.toFixed(2)}`, { align: 'right' });

                // --- PDF DESIGN END ---

                doc.end();
            }

            // Verify if we have finished adding all orders before finalizing
            // Since doc.end() is synchronous for the 'end' event trigger in this context regarding buffers
            // We can finalize the archive.
            setTimeout(() => {
                archive.finalize();
            }, 1000); // Small delay to ensure streams clear

        } catch (error) {
            reject(error);
        }
    });
};
