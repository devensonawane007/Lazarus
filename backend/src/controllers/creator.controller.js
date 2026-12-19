const prisma = require("../db/prisma");
const MetricsService = require("../services/metrics.service");
const MatchingService = require("../services/matching.service");
const {
  clampPagination,
  sanitizeString,
  parseStringArray,
  isValidHttpUrl
} = require("../utils/validate");

/**
 * Get Creator Profile
 */
const getProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const profile = await prisma.creatorProfile.findUnique({
      where: { userId },
      include: {
        user: { select: { id: true, name: true, email: true } },
        mous: { orderBy: { signedAt: "desc" }, take: 1 },
        socialAccounts: { where: { status: "CONNECTED" } },
        projects: { include: { milestones: true } }
      }
    });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Creator profile not found"
      });
    }

    res.json({
      success: true,
      profile
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Public/Brand view of a creator profile by ID or userId
 */
const getPublicProfile = async (req, res, next) => {
  try {
    const { id } = req.params;
    const profile = await prisma.creatorProfile.findFirst({
      where: {
        OR: [{ id }, { userId: id }]
      },
      include: {
        user: { select: { id: true, name: true } },
        socialAccounts: { where: { status: "CONNECTED" } },
        projects: { where: { status: "COMPLETED" } }
      }
    });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Creator not found"
      });
    }

    res.json({
      id: profile.id,
      name: profile.user.name,
      bio: profile.bio,
      niches: profile.niches,
      portfolio: {
        platform: profile.platform,
        url: profile.portfolioUrl,
        followers: profile.followers,
        avgViews: profile.avgViews
      },
      socialAccounts: profile.socialAccounts,
      isMouSigned: profile.isMouSigned
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Create or Update Creator Profile
 */
const updateProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { niches, platform, url, followers, avgViews, bio } = req.body || {};

    if (url !== undefined && url !== "" && !isValidHttpUrl(url)) {
      return res.status(400).json({
        success: false,
        message: "Portfolio URL must be a valid http(s) URL"
      });
    }

    const normalizedNiches = parseStringArray(niches, {
      maxItems: 15,
      maxItemLength: 40,
      caseTransform: "lower"
    });
    const cleanPlatform = sanitizeString(platform, 30).toLowerCase() || "youtube";
    const cleanBio = bio !== undefined ? sanitizeString(bio, 1000) : undefined;
    const cleanUrl = url !== undefined ? sanitizeString(url, 500) : undefined;

    const profile = await prisma.creatorProfile.upsert({
      where: { userId },
      update: {
        ...(Array.isArray(niches) && { niches: normalizedNiches }),
        ...(platform !== undefined && { platform: cleanPlatform }),
        ...(cleanUrl !== undefined && { portfolioUrl: cleanUrl }),
        ...(followers !== undefined && { followers: String(followers).slice(0, 30) }),
        ...(avgViews !== undefined && { avgViews: String(avgViews).slice(0, 30) }),
        ...(cleanBio !== undefined && { bio: cleanBio })
      },
      create: {
        userId,
        niches: normalizedNiches,
        platform: cleanPlatform,
        portfolioUrl: cleanUrl || "",
        followers: followers !== undefined ? String(followers).slice(0, 30) : "",
        avgViews: avgViews !== undefined ? String(avgViews).slice(0, 30) : "",
        bio: cleanBio || ""
      },
      include: { user: { select: { id: true, name: true, email: true } } }
    });

    res.json({
      success: true,
      message: "Creator profile updated successfully",
      creator: {
        id: profile.id,
        name: profile.user.name,
        niches: profile.niches,
        portfolio: {
          platform: profile.platform,
          url: profile.portfolioUrl,
          followers: profile.followers,
          avgViews: profile.avgViews
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Sign Agentic AI Creator MOU
 */
const signMOU = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { signatureData, documentTitle } = req.body;

    if (!signatureData) {
      return res.status(400).json({
        success: false,
        message: "Digital signature is required"
      });
    }

    const profile = await prisma.creatorProfile.findUnique({
      where: { userId }
    });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Creator profile not found. Please register as creator."
      });
    }

    const mou = await prisma.$transaction(async (tx) => {
      const created = await tx.mOUAgreement.create({
        data: {
          creatorProfileId: profile.id,
          documentTitle: documentTitle || "Agentic AI Creator MOU Agreement",
          signatureData
        }
      });

      await tx.creatorProfile.update({
        where: { id: profile.id },
        data: { isMouSigned: true }
      });

      return created;
    });

    res.status(201).json({
      success: true,
      message: "MOU signed and recorded successfully",
      mouId: mou.id
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Matched Campaigns for Creator with Explainable Matching Scores
 */
const getMatchedCampaigns = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const profile = await prisma.creatorProfile.findUnique({
      where: { userId }
    });

    if (!profile) {
      return res.json([]);
    }

    const rankedOpportunities = await MatchingService.getOpportunitiesForCreator(profile.id);
    res.json(rankedOpportunities);
  } catch (error) {
    next(error);
  }
};

/**
 * Creator applies to a brand campaign
 */
const applyToCampaign = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { campaignId, pitch } = req.body;

    if (!campaignId) {
      return res.status(400).json({
        success: false,
        message: "Campaign ID is required"
      });
    }

    const profile = await prisma.creatorProfile.findUnique({
      where: { userId }
    });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Creator profile not found"
      });
    }

    if (!profile.isMouSigned) {
      return res.status(403).json({
        success: false,
        message: "You must sign the Agentic AI MOU before applying to campaigns"
      });
    }

    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      include: { brandProfile: true }
    });

    if (!campaign) {
      return res.status(404).json({
        success: false,
        message: "Campaign not found"
      });
    }

    if (campaign.status !== "OPEN") {
      return res.status(400).json({
        success: false,
        message: `This campaign is currently ${campaign.status} and not accepting applications`
      });
    }

    const existingApp = await prisma.campaignApplication.findUnique({
      where: {
        campaignId_creatorProfileId: {
          campaignId,
          creatorProfileId: profile.id
        }
      }
    });

    if (existingApp) {
      return res.status(400).json({
        success: false,
        message: "Already applied to this campaign"
      });
    }

    // Create both application and initiate collaboration lifecycle in transaction
    const { application, collaboration } = await prisma.$transaction(async (tx) => {
      const app = await tx.campaignApplication.create({
        data: {
          campaignId,
          creatorProfileId: profile.id,
          pitch: pitch || ""
        }
      });

      const collab = await tx.collaboration.create({
        data: {
          campaignId,
          creatorProfileId: profile.id,
          brandProfileId: campaign.brandProfileId,
          status: "APPLIED",
          agreedAmount: campaign.budget,
          currency: "INR",
          deliverableTerms: campaign.deliverables,
          deadline: campaign.deadline
        }
      });

      // Notify Brand
      await tx.notification.create({
        data: {
          userId: campaign.brandProfile.userId,
          title: "New Creator Application Received",
          message: `A creator applied to your campaign "${campaign.title}". Pitch: ${
            pitch ? pitch.slice(0, 100) : "Review application"
          }`,
          type: "APPLICATION_STATUS",
          linkUrl: `/collaborations/${collab.id}`
        }
      });

      return { application: app, collaboration: collab };
    });

    res.status(201).json({
      success: true,
      message: "Application submitted and collaboration workspace initialized! 🚀",
      application,
      collaborationId: collaboration.id
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get unified cross-platform analytics for Creator Studio
 */
const getUnifiedAnalytics = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const profile = await prisma.creatorProfile.findUnique({
      where: { userId }
    });

    if (!profile) {
      return res.status(404).json({ success: false, message: "Creator profile not found" });
    }

    const analytics = await MetricsService.getUnifiedMetrics(profile.id);
    res.json({
      success: true,
      analytics
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get unified content library for Creator Studio
 */
const getContentLibrary = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { platform } = req.query;
    const { page, limit, skip } = clampPagination(req.query, { defaultLimit: 20, maxLimit: 100 });

    const profile = await prisma.creatorProfile.findUnique({
      where: { userId }
    });

    if (!profile) {
      return res.status(404).json({ success: false, message: "Creator profile not found" });
    }

    const whereClause = { creatorProfileId: profile.id };
    if (platform && platform !== "ALL") {
      const upper = String(platform).toUpperCase().trim();
      if (["YOUTUBE", "INSTAGRAM", "TWITCH"].includes(upper)) {
        whereClause.platform = upper;
      }
    }

    const [contents, total] = await Promise.all([
      prisma.creatorContent.findMany({
        where: whereClause,
        orderBy: { publishedAt: "desc" },
        skip,
        take: limit
      }),
      prisma.creatorContent.count({ where: whereClause })
    ]);

    res.json({
      success: true,
      contents,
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
 * Get automatically generated Creator Media Kit
 */
const getMediaKit = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const profile = await prisma.creatorProfile.findUnique({
      where: { userId }
    });

    if (!profile) {
      return res.status(404).json({ success: false, message: "Creator profile not found" });
    }

    const mediaKit = await MetricsService.generateMediaKit(profile.id, { includePrivate: true });
    res.json({
      success: true,
      mediaKit
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Public Creator Media Kit View (Accessible without auth — strips PII & private deal values)
 */
const getPublicMediaKit = async (req, res, next) => {
  try {
    const { id } = req.params;
    const profile = await prisma.creatorProfile.findFirst({
      where: {
        OR: [{ id }, { userId: id }]
      }
    });

    if (!profile) {
      return res.status(404).json({ success: false, message: "Creator not found" });
    }

    const mediaKit = await MetricsService.generateMediaKit(profile.id, { includePrivate: false });
    res.json({
      success: true,
      mediaKit
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getProfile,
  getPublicProfile,
  updateProfile,
  signMOU,
  getMatchedCampaigns,
  applyToCampaign,
  getUnifiedAnalytics,
  getContentLibrary,
  getMediaKit,
  getPublicMediaKit
};
