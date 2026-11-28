const { requireAdmin } = require('../lib/admin-auth');
const { clients, checked } = require('../lib/backend');
const { buildSupplierBatchPdf } = require('../lib/supplier-batch-pdf');

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const adminPassword = process.env.ADMIN_ORDERS_PASSWORD;

  if (typeof adminPassword !== 'string' || adminPassword.length < 32) {
    return res.status(503).json({
      error: 'Supplier batches are not configured.'
    });
  }

  if (!(await requireAdmin(req, res, { workspace: 'orders' }))) return;

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const batchId = new URL(
      req.url,
      'https://admin.internal'
    ).searchParams.get('batch_id');

    if (typeof batchId !== 'string' || !UUID_PATTERN.test(batchId)) {
      return res.status(400).json({ error: 'Invalid batch.' });
    }

    const { db } = clients();

    const batch = checked(
      await db
        .from('supplier_batches')
        .select(
          `
          id,
          name,
          status,
          created_at,
          suppliers (
            id,
            name,
            contact_name,
            email
          ),
          supplier_batch_items (
  id,
  order_id,
  order_item_id,
  product_name,
  variant_size,
  quantity,
  supplier_sku,
  supplier_name,
  lot_number,
  fulfillment_notes,
  store_orders (
    order_number
  )
)
        `
        )
        .eq('id', batchId)
        .single()
    );

    const batchItems = batch.supplier_batch_items || [];
    const orderIds = [...new Set(batchItems.map((item) => item.order_id).filter(Boolean))];



    const items = batchItems.map((item) => ({
      order_number: item.store_orders?.order_number,
      order_id: item.order_id,
      product_name: item.product_name,
      variant_size: item.variant_size,
      quantity: item.quantity,
      supplier_sku: item.supplier_sku,
      supplier_name: item.supplier_name,
      lot_number: item.lot_number,
      fulfillment_notes: item.fulfillment_notes
    }));

    const pdf = buildSupplierBatchPdf({
      batch: { name: batch.name, items },
      supplier: batch.suppliers || { name: 'Unknown supplier' },
      generatedAt: new Date().toISOString()
    });

    // Record the report only after PDF generation has succeeded.
    if (orderIds.length) {
      checked(
        await db
          .from('store_orders')
          .update({ supplier_report_generated_at: new Date().toISOString() })
          .in('id', orderIds)
          .select('id')
      );
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${batch.name.replace(/[^a-z0-9-_]/gi, '_')}.pdf"`
    );

    return res.status(200).send(pdf);
  } catch (error) {
    console.error('Supplier batch PDF failed', {
      name: error.name,
      code: error.code
    });

    return res.status(500).json({ error: 'PDF could not be generated.' });
  }
};
