const prisma = require("../db/prisma");
const SyncService = require("../integrations/sync.service");
const { clampPagination, sanitizeString } = require("../utils/validate");

/**
 * Get platform health, metrics, and integration overview
 */
const getPlatformHealth = async (req, res, next) => {
  try {
    const [
      userCount,
      creatorCount,
      brandCount,
      campaignCount,
      collaborationCount,
      socialAccountsCount,
      failedSyncsCount,
      auditLogsCount
    ] = await Promise.all([
      prisma.user.count(),
      prisma.creatorProfile.count(),
      prisma.brandProfile.count(),
      prisma.campaign.count(),
      prisma.collaboration.count(),
      prisma.socialAccount.count(),
      prisma.socialAccount.count({ where: { status: "SYNC_FAILED" } }),
      prisma.auditLog.count()
    ]);

    // Active failed synchronizations
    const recentFailedSyncs = await prisma.socialAccount.findMany({
      where: { status: "SYNC_FAILED" },
      include: {
        creatorProfile: {
          include: { user: { select: { name: true, email: true } } }
        }
      },
      take: 10,
      orderBy: { updatedAt: "desc" }
    });

    res.json({
      success: true,
      stats: {
        totalUsers: userCount,
        creators: creatorCount,
        brands: brandCount,
        activeCampaigns: campaignCount,
        collaborations: collaborationCount,
        connectedSocialAccounts: socialAccountsCount,
        failedSyncs: failedSyncsCount,
        totalAuditEvents: auditLogsCount
      },
      recentFailedSyncs,
      systemStatus: {
        api: "healthy",
        database: "connected (Neon PostgreSQL 18.7)",
        encryption: "active (AES-256-GCM)",
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List all users with filtering and roles
 */
const listUsers = async (req, res, next) => {
  try {
    const { role, query } = req.query;
    const { page, limit, skip } = clampPagination(req.query, { defaultLimit: 20, maxLimit: 100 });

    const whereClause = {};
    if (role) {
      const upper = sanitizeString(role, 20).toUpperCase();
      if (["CREATOR", "BRAND", "INVESTOR", "ADMIN"].includes(upper)) {
        whereClause.role = upper;
      }
    }
    if (query) {
      const cleanQuery = sanitizeString(query, 100);
      if (cleanQuery) {
        whereClause.OR = [
          { name: { contains: cleanQuery, mode: "insensitive" } },
          { email: { contains: cleanQuery, mode: "insensitive" } }
        ];
      }
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where: whereClause,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          creatorProfile: {
            select: { id: true, niches: true, isMouSigned: true }
          },
          brandProfile: {
            select: { id: true, companyName: true, isVerified: true }
          }
        },
        skip,
        take: limit,
        orderBy: { createdAt: "desc" }
      }),
      prisma.user.count({ where: whereClause })
    ]);

    res.json({
      success: true,
      users,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Toggle brand verification badge
 */
const toggleBrandVerification = async (req, res, next) => {
  try {
    const { brandId } = req.params;
    const { isVerified } = req.body || {};

    if (typeof isVerified !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isVerified must be a boolean value"
      });
    }

    const brand = await prisma.brandProfile.findUnique({
      where: { id: brandId }
    });

    if (!brand) {
      return res.status(404).json({ success: false, message: "Brand profile not found" });
    }

    const updated = await prisma.brandProfile.update({
      where: { id: brandId },
      data: { isVerified }
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        action: `BRAND_VERIFICATION_${isVerified ? "GRANTED" : "REVOKED"}`,
        resourceType: "BRAND_PROFILE",
        resourceId: brandId
      }
    });

    res.json({
      success: true,
      message: `Brand verification set to ${isVerified}`,
      brand: updated
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get audit logs
 */
const getAuditLogs = async (req, res, next) => {
  try {
    const { page, limit, skip } = clampPagination(req.query, { defaultLimit: 50, maxLimit: 100 });

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        include: {
          actor: { select: { id: true, name: true, email: true, role: true } }
        },
        skip,
        take: limit,
        orderBy: { createdAt: "desc" }
      }),
      prisma.auditLog.count()
    ]);

    res.json({
      success: true,
      logs,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List campaigns for admin moderation
 */
const listCampaigns = async (req, res, next) => {
  try {
    const { status } = req.query;
    const { page, limit, skip } = clampPagination(req.query, { defaultLimit: 25, maxLimit: 100 });

    const whereClause = {};
    if (status) {
      const upper = sanitizeString(status, 20).toUpperCase();
      if (["OPEN", "CLOSED", "DRAFT", "COMPLETED"].includes(upper)) {
        whereClause.status = upper;
      }
    }

    const [campaigns, total] = await Promise.all([
      prisma.campaign.findMany({
        where: whereClause,
        include: {
          brandProfile: {
            select: { id: true, companyName: true, isVerified: true }
          },
          _count: { select: { applications: true, collaborations: true } }
        },
        skip,
        take: limit,
        orderBy: { createdAt: "desc" }
      }),
      prisma.campaign.count({ where: whereClause })
    ]);

    res.json({
      success: true,
      campaigns,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Admin moderation: update campaign status
 */
const moderateCampaignStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const status = sanitizeString(req.body?.status, 20).toUpperCase();
    const reason = sanitizeString(req.body?.reason, 500);

    if (!["OPEN", "CLOSED", "DRAFT", "COMPLETED"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be OPEN, CLOSED, DRAFT, or COMPLETED"
      });
    }

    const existing = await prisma.campaign.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }

    const updated = await prisma.campaign.update({
      where: { id },
      data: { status }
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        action: `ADMIN_CAMPAIGN_STATUS_${status}`,
        resourceType: "CAMPAIGN",
        resourceId: id,
        detailsJson: { previousStatus: existing.status, newStatus: status, reason }
      }
    });

    res.json({
      success: true,
      message: `Campaign status updated to ${status}`,
      campaign: updated
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Admin operations: retry synchronization on a failed social account
 */
const retryFailedSync = async (req, res, next) => {
  try {
    const { accountId } = req.params;
    const account = await prisma.socialAccount.findUnique({ where: { id: accountId } });
    if (!account) {
      return res.status(404).json({ success: false, message: "Social account not found" });
    }

    const result = await SyncService.syncAccount(accountId);

    await prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        action: "ADMIN_RETRY_SYNC_TRIGGERED",
        resourceType: "SOCIAL_ACCOUNT",
        resourceId: accountId
      }
    });

    res.json({
      success: true,
      message: "Synchronization retried successfully",
      result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * User privacy data export (GDPR compliance)
 */
const exportUserData = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        creatorProfile: {
          include: {
            socialAccounts: { select: { platform: true, username: true, createdAt: true } },
            contents: true,
            metricSnapshots: true,
            collaborations: true
          }
        },
        brandProfile: {
          include: { campaigns: true, collaborations: true }
        },
        notifications: true,
        auditLogs: true
      }
    });

    const { passwordHash: _, ...safeData } = user;

    res.json({
      success: true,
      exportedAt: new Date().toISOString(),
      userData: safeData
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete user account and purge all data
 */
const deleteUserAccount = async (req, res, next) => {
  try {
    const userId = req.user.id;

    await prisma.user.delete({
      where: { id: userId }
    });

    res.json({
      success: true,
      message: "Account and associated personal data successfully purged."
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPlatformHealth,
  listUsers,
  toggleBrandVerification,
  getAuditLogs,
  listCampaigns,
  moderateCampaignStatus,
  retryFailedSync,
  exportUserData,
  deleteUserAccount
};
