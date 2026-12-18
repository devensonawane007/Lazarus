const express = require("express");
const router = express.Router();
const adminController = require("../controllers/admin.controller");
const { authenticate, authorize } = require("../middleware/auth.middleware");

// Privacy endpoints accessible by any authenticated user for their own account
router.get("/privacy/export", authenticate, adminController.exportUserData);
router.delete("/privacy/delete-account", authenticate, adminController.deleteUserAccount);

// Operations endpoints strictly restricted to ADMIN role
router.get("/health", authenticate, authorize("ADMIN"), adminController.getPlatformHealth);
router.get("/users", authenticate, authorize("ADMIN"), adminController.listUsers);
router.get("/campaigns", authenticate, authorize("ADMIN"), adminController.listCampaigns);
router.patch("/campaigns/:id/status", authenticate, authorize("ADMIN"), adminController.moderateCampaignStatus);
router.post("/integrations/:accountId/retry-sync", authenticate, authorize("ADMIN"), adminController.retryFailedSync);
router.patch("/brands/:brandId/verification", authenticate, authorize("ADMIN"), adminController.toggleBrandVerification);
router.get("/audit-logs", authenticate, authorize("ADMIN"), adminController.getAuditLogs);

module.exports = router;
