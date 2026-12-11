import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { asyncHandler, AppError } from '../utils/errors.js';
import { optionalAuth, requireAuth, requireAdmin, requireCustomer } from '../middleware/auth.js';

import * as authCtrl from '../controllers/authController.js';
import * as catCtrl from '../controllers/catalogueController.js';
import * as cartCtrl from '../controllers/cartController.js';
import * as orderCtrl from '../controllers/orderController.js';
import * as admCatCtrl from '../controllers/adminCatalogueController.js';
import * as admInvCtrl from '../controllers/adminInventoryController.js';
import * as admOrdCtrl from '../controllers/adminOrderController.js';
import * as admRetCtrl from '../controllers/adminReturnController.js';
import * as admAccCtrl from '../controllers/adminAccessController.js';
import * as admPolCtrl from '../controllers/adminPolicyController.js';
import * as admRepCtrl from '../controllers/adminReportController.js';
import * as devCtrl from '../controllers/devController.js';

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').slice(0, 10).replace(/[^a-zA-Z0-9.]/g, '');
    cb(null, `evidence-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  },
});

const uploadEvidence = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const ok = /^(image\/|video\/|application\/pdf$)/.test(file.mimetype);
    if (!ok) {
      return cb(new AppError(400, 'Evidence files must be images, videos, or PDF documents.', 'INVALID_FILE_TYPE'));
    }
    cb(null, true);
  },
});

const router = Router();

// Health check
router.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'manyfans-api', timestamp: new Date().toISOString() });
});

// Public Storefront & Policy (C1, C2)
router.get('/policy/active', asyncHandler(catCtrl.getPublicPolicy));
router.get('/fans', asyncHandler(catCtrl.listFans));
router.get('/fans/compare', asyncHandler(catCtrl.compareFans));
router.get('/fans/:modelId', asyncHandler(catCtrl.getFanDetails));
router.post('/dossier', asyncHandler(catCtrl.requestDossier));

// Account & Authentication (U1 + S1, U2, U3, U4, U5)
router.post('/auth/register', asyncHandler(authCtrl.register));
router.post('/auth/resend-verification', asyncHandler(authCtrl.resendVerificationEmail));
router.get('/auth/verify-email', asyncHandler(authCtrl.verifyEmail));
router.post('/auth/verify-email', asyncHandler(authCtrl.verifyEmail));
router.post('/auth/login', asyncHandler(authCtrl.login));
router.post('/auth/logout', optionalAuth, asyncHandler(authCtrl.logout));
router.get('/auth/me', requireAuth, asyncHandler(authCtrl.me));
router.post('/auth/forgot-password', asyncHandler(authCtrl.requestPasswordReset));
router.post('/auth/reset-password', asyncHandler(authCtrl.resetPassword));
router.put('/auth/profile', requireAuth, asyncHandler(authCtrl.updateProfile));

// Customer Cart (C3)
router.get('/cart', requireCustomer, asyncHandler(cartCtrl.getCart));
router.post('/cart/items', requireCustomer, asyncHandler(cartCtrl.addCartItem));
router.patch('/cart/items/:sku', requireCustomer, asyncHandler(cartCtrl.updateCartItem));
router.delete('/cart/items/:sku', requireCustomer, asyncHandler(cartCtrl.removeCartItem));

// Customer Orders, Checkout (C4 + S2), Tracking (C5), Cancel (C6), Whole-Order Return (C7)
router.get('/orders', requireCustomer, asyncHandler(orderCtrl.listMyOrders));
router.post('/orders', requireCustomer, asyncHandler(orderCtrl.placeOrder));
router.get('/orders/:orderNo', requireAuth, asyncHandler(orderCtrl.getMyOrder));
router.post('/orders/:orderNo/cancel', requireCustomer, asyncHandler(orderCtrl.cancelMyOrder));
router.post(
  '/orders/:orderNo/return',
  requireCustomer,
  uploadEvidence.array('evidence', 5),
  asyncHandler(orderCtrl.submitReturnRequest)
);

// Simulated External Payment Service Webhook (C4 bank transfer verification)
router.post('/payments/webhook', asyncHandler(orderCtrl.paymentWebhook));

// Administrator Console Routes (A1 - A7)
router.get('/admin/catalogue', requireAdmin, asyncHandler(admCatCtrl.listAdminCatalogue));
router.get('/admin/catalogue/export', requireAdmin, asyncHandler(admCatCtrl.exportCatalogueCsv));
router.post('/admin/models', requireAdmin, asyncHandler(admCatCtrl.createFanModel));
router.put('/admin/models/:modelId', requireAdmin, asyncHandler(admCatCtrl.updateFanModel));
router.patch('/admin/variants/:sku/status', requireAdmin, asyncHandler(admCatCtrl.toggleVariantStatus));

router.get('/admin/inventory', requireAdmin, asyncHandler(admInvCtrl.getInventoryOverview));
router.post('/admin/inventory/receipt', requireAdmin, asyncHandler(admInvCtrl.recordStockReceipt));
router.post('/admin/inventory/adjustment', requireAdmin, asyncHandler(admInvCtrl.recordStockAdjustment));

router.get('/admin/orders', requireAdmin, asyncHandler(admOrdCtrl.listAdminOrders));
router.post('/admin/orders/:orderNo/dispatch', requireAdmin, asyncHandler(admOrdCtrl.dispatchOrder));
router.post('/admin/orders/:orderNo/deliver', requireAdmin, asyncHandler(admOrdCtrl.deliverOrder));
router.post('/admin/orders/:orderNo/cod', requireAdmin, asyncHandler(admOrdCtrl.recordCodCollection));

router.get('/admin/returns', requireAdmin, asyncHandler(admRetCtrl.listReturnsAndRefunds));
router.post('/admin/returns/:returnId/decision', requireAdmin, asyncHandler(admRetCtrl.decideReturnRequest));
router.post('/admin/returns/:returnId/inspect', requireAdmin, asyncHandler(admRetCtrl.inspectWholeOrderReturn));
router.post('/admin/refunds/:orderNo', requireAdmin, asyncHandler(admRetCtrl.recordFullOrderRefund));

router.get('/admin/accounts', requireAdmin, asyncHandler(admAccCtrl.listAccounts));
router.post('/admin/accounts', requireAdmin, asyncHandler(admAccCtrl.createAccount));
router.patch('/admin/accounts/:accountId', requireAdmin, asyncHandler(admAccCtrl.updateAccountAccess));

router.get('/admin/policies', requireAdmin, asyncHandler(admPolCtrl.listPolicies));
router.post('/admin/policies', requireAdmin, asyncHandler(admPolCtrl.publishPolicy));

router.get('/admin/reports', requireAdmin, asyncHandler(admRepCtrl.getReports));
router.get('/admin/reports/export', requireAdmin, asyncHandler(admRepCtrl.exportReportCsv));

// Dev Sandbox (Email Service Outbox & S1 failure toggle — disabled when ENABLE_DEV_SANDBOX=false)
if (config.enableDevSandbox) {
  router.get('/dev/sandbox', asyncHandler(devCtrl.getDevEmails));
  router.post('/dev/email-failure', asyncHandler(devCtrl.toggleEmailFailure));
  router.delete('/dev/emails', asyncHandler(devCtrl.clearDevEmails));
}

export default router;
