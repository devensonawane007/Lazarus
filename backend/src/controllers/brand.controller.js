const prisma = require("../db/prisma");
const MetricsService = require("../services/metrics.service");
const {
  clampPagination,
  sanitizeString,
  parseStringArray,
  parsePositiveNumber,
  isValidHttpUrl
} = require("../utils/validate");

/**
 * Get authenticated Brand Profile
 */
const getBrandProfile = async (req, res, next) => {
  try {
    const profile = await prisma.brandProfile.findUnique({
      where: { userId: req.user.id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        _count: { select: { campaigns: true, collaborations: true } }
      }
    });

    if (!profile) {
      return res.status(404).json({ success: false, message: "Brand profile not found" });
    }

    res.json({ success: true, profile });
  } catch (error) {
    next(error);
  }
};

/**
 * Update authenticated Brand Profile
 */
const updateBrandProfile = async (req, res, next) => {
  try {
    const { companyName, website, industry, description } = req.body || {};

    if (website !== undefined && website !== "" && !isValidHttpUrl(website)) {
      return res.status(400).json({
        success: false,
        message: "Website must be a valid http(s) URL"
      });
    }

    const profile = await prisma.brandProfile.upsert({
      where: { userId: req.user.id },
      update: {
        ...(companyName !== undefined && { companyName: sanitizeString(companyName, 120) }),
        ...(website !== undefined && { website: sanitizeString(website, 300) }),
        ...(industry !== undefined && { industry: sanitizeString(industry, 80) }),
        ...(description !== undefined && { description: sanitizeString(description, 1000) })
      },
      create: {
        userId: req.user.id,
        companyName: sanitizeString(companyName, 120) || req.user.name,
        website: sanitizeString(website, 300),
        industry: sanitizeString(industry, 80),
        description: sanitizeString(description, 1000)
      }
    });

    res.json({
      success: true,
      message: "Brand profile updated successfully",
      profile
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Create a new brand campaign with targeting criteria
 */
const createCampaign = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const {
      title,
      description,
      niches,
      targetPlatforms,
      minFollowers,
      minEngagementRate,
      budget,
      deliverables,
      deadline,
      brandName
    } = req.body || {};

    const cleanTitle = sanitizeString(title, 180);
    const parsedBudget = parsePositiveNumber(budget, { min: 1, max: 1e9 });

    if (!cleanTitle || parsedBudget === null) {
      return res.status(400).json({
        success: false,
        message: "A valid title and positive budget are required"
      });
    }

    const brandProfile = await prisma.brandProfile.upsert({
      where: { userId },
      update: {
        ...(brandName && { companyName: sanitizeString(brandName, 120) })
      },
      create: {
        userId,
        companyName: sanitizeString(brandName, 120) || req.user.name
      }
    });

    const normalizedNiches = parseStringArray(niches, { maxItems: 15, maxItemLength: 40, caseTransform: "lower" });
    const normalizedPlatforms = parseStringArray(targetPlatforms, { maxItems: 10, maxItemLength: 20, caseTransform: "upper" });
    const parsedMinFollowers = minFollowers !== undefined ? parsePositiveNumber(minFollowers, { min: 0, max: 1e9 }) : 0;
    const parsedMinEngagement = minEngagementRate !== undefined ? parsePositiveNumber(minEngagementRate, { min: 0, max: 100 }) : 0;

    const campaign = await prisma.campaign.create({
      data: {
        brandProfileId: brandProfile.id,
        title: cleanTitle,
        description: sanitizeString(description, 4000),
        niches: normalizedNiches,
        targetPlatforms: normalizedPlatforms,
        minFollowers: parsedMinFollowers ?? 0,
        minEngagementRate: parsedMinEngagement ?? 0,
        budget: parsedBudget,
        deliverables: sanitizeString(deliverables, 2000),
        deadline: deadline ? new Date(deadline) : null,
        status: "OPEN"
      },
      include: {
        brandProfile: true
      }
    });

    res.status(201).json({
      success: true,
      message: "Campaign brief published successfully 🚀",
      campaign: {
        id: campaign.id,
        brandName: campaign.brandProfile.companyName,
        title: campaign.title,
        description: campaign.description,
        niches: campaign.niches,
        targetPlatforms: campaign.targetPlatforms,
        minFollowers: campaign.minFollowers,
        minEngagementRate: campaign.minEngagementRate,
        budget: campaign.budget,
        deliverables: campaign.deliverables,
        status: campaign.status,
        createdAt: campaign.createdAt,
        applicants: []
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update or pause/close an owned brand campaign
 */
const updateCampaign = async (req, res, next) => {
  try {
    const { id } = req.params;
    const brandProfile = await prisma.brandProfile.findUnique({
      where: { userId: req.user.id }
    });

    const existing = await prisma.campaign.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }
    if (!brandProfile || existing.brandProfileId !== brandProfile.id) {
      if (req.user.role !== "ADMIN") {
        return res.status(403).json({
          success: false,
          message: "Forbidden: You can only modify campaigns you own"
        });
      }
    }

    const { title, description, niches, targetPlatforms, minFollowers, minEngagementRate, budget, deliverables, deadline, status } = req.body || {};

    const allowedStatuses = ["OPEN", "CLOSED", "DRAFT", "COMPLETED"];
    let nextStatus = undefined;
    if (status !== undefined) {
      const upper = String(status).toUpperCase().trim();
      if (!allowedStatuses.includes(upper)) {
        return res.status(400).json({
          success: false,
          message: `Invalid campaign status. Must be one of: ${allowedStatuses.join(", ")}`
        });
      }
      nextStatus = upper;
    }

    const parsedBudget = budget !== undefined ? parsePositiveNumber(budget, { min: 1, max: 1e9 }) : undefined;
    if (budget !== undefined && parsedBudget === null) {
      return res.status(400).json({ success: false, message: "Budget must be a positive number" });
    }

    const updated = await prisma.campaign.update({
      where: { id },
      data: {
        ...(title !== undefined && { title: sanitizeString(title, 180) }),
        ...(description !== undefined && { description: sanitizeString(description, 4000) }),
        ...(Array.isArray(niches) && { niches: parseStringArray(niches, { maxItems: 15, maxItemLength: 40, caseTransform: "lower" }) }),
        ...(Array.isArray(targetPlatforms) && { targetPlatforms: parseStringArray(targetPlatforms, { maxItems: 10, maxItemLength: 20, caseTransform: "upper" }) }),
        ...(minFollowers !== undefined && { minFollowers: parsePositiveNumber(minFollowers, { min: 0, max: 1e9 }) ?? 0 }),
        ...(minEngagementRate !== undefined && { minEngagementRate: parsePositiveNumber(minEngagementRate, { min: 0, max: 100 }) ?? 0 }),
        ...(parsedBudget !== undefined && { budget: parsedBudget }),
        ...(deliverables !== undefined && { deliverables: sanitizeString(deliverables, 2000) }),
        ...(deadline !== undefined && { deadline: deadline ? new Date(deadline) : null }),
        ...(nextStatus !== undefined && { status: nextStatus })
      }
    });

    res.json({
      success: true,
      message: "Campaign updated successfully",
      campaign: updated
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get campaigns (Brand views their own, or all active if requested)
 */
const getCampaigns = async (req, res, next) => {
  try {
    let whereClause = {};

    if (req.user && req.user.role === "BRAND" && req.query.all !== "true") {
      const brandProfile = await prisma.brandProfile.findUnique({
        where: { userId: req.user.id }
      });
      if (brandProfile) {
        whereClause.brandProfileId = brandProfile.id;
      }
    }

    const campaigns = await prisma.campaign.findMany({
      where: whereClause,
      include: {
        brandProfile: { include: { user: { select: { name: true } } } },
        applications: {
          include: {
            creatorProfile: {
              include: {
                user: { select: { id: true, name: true, email: true } },
                socialAccounts: { where: { status: "CONNECTED" } }
              }
            }
          }
        },
        collaborations: true
      },
      orderBy: { createdAt: "desc" }
    });

    const formatted = campaigns.map((c) => ({
      id: c.id,
      brandName: c.brandProfile.companyName || c.brandProfile.user.name,
      title: c.title,
      description: c.description,
      niches: c.niches,
      targetPlatforms: c.targetPlatforms,
      budget: c.budget,
      deliverables: c.deliverables,
      status: c.status,
      applicantsCount: c.applications.length,
      collaborationsCount: c.collaborations.length,
      deadline: c.deadline,
      createdAt: c.createdAt
    }));

    res.json(formatted);
  } catch (error) {
    next(error);
  }
};

/**
 * Get applicants for a specific campaign (Enforces Brand Ownership)
 */
const getApplicants = async (req, res, next) => {
  try {
    const { id } = req.params;

    const brandProfile = await prisma.brandProfile.findUnique({
      where: { userId: req.user.id }
    });

    const campaign = await prisma.campaign.findUnique({
      where: { id },
      include: {
        applications: {
          include: {
            creatorProfile: {
              include: {
                user: { select: { id: true, name: true, email: true } },
                socialAccounts: { where: { status: "CONNECTED" } }
              }
            }
          },
          orderBy: { appliedAt: "desc" }
        },
        collaborations: true
      }
    });

    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }

    if (!brandProfile || campaign.brandProfileId !== brandProfile.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only view applicants for campaigns you own"
      });
    }

    const applicants = campaign.applications.map((app) => {
      const collab = campaign.collaborations.find(
        (c) => c.creatorProfileId === app.creatorProfileId
      );

      return {
        applicationId: app.id,
        creatorId: app.creatorProfile.id,
        userId: app.creatorProfile.userId,
        name: app.creatorProfile.user.name,
        bio: app.creatorProfile.bio,
        niches: app.creatorProfile.niches,
        connectedPlatforms: app.creatorProfile.socialAccounts.map((s) => ({
          platform: s.platform,
          username: s.username,
          avatarUrl: s.avatarUrl
        })),
        portfolio: {
          platform: app.creatorProfile.platform,
          url: app.creatorProfile.portfolioUrl,
          followers: app.creatorProfile.followers,
          avgViews: app.creatorProfile.avgViews
        },
        status: app.status,
        collaborationId: collab?.id || null,
        collaborationStatus: collab?.status || null,
        pitch: app.pitch,
        appliedAt: app.appliedAt
      };
    });

    res.json(applicants);
  } catch (error) {
    next(error);
  }
};

/**
 * Update application status (Accept / Reject / Shortlist) (Enforces Brand Ownership)
 */
const updateApplicationStatus = async (req, res, next) => {
  try {
    const { id: campaignId, appId } = req.params;
    const { status } = req.body; // 'ACCEPTED' | 'REJECTED' | 'SHORTLISTED'

    const upperStatus = status ? status.toUpperCase() : null;
    if (!["ACCEPTED", "REJECTED", "SHORTLISTED"].includes(upperStatus)) {
      return res.status(400).json({
        success: false,
        message: "Status must be ACCEPTED, REJECTED, or SHORTLISTED"
      });
    }

    const brandProfile = await prisma.brandProfile.findUnique({
      where: { userId: req.user.id }
    });

    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId }
    });

    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }

    if (!brandProfile || campaign.brandProfileId !== brandProfile.id) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You can only manage applications for campaigns you own"
      });
    }

    const application = await prisma.campaignApplication.findUnique({
      where: { id: appId },
      include: { creatorProfile: true }
    });

    if (!application) {
      return res.status(404).json({ success: false, message: "Application not found" });
    }

    // Map to AppStatus enum (Prisma enum: APPLIED, ACCEPTED, REJECTED)
    const appDbStatus = upperStatus === "SHORTLISTED" ? "APPLIED" : upperStatus;

    await prisma.campaignApplication.update({
      where: { id: appId },
      data: {
        status: appDbStatus,
        reviewedAt: new Date()
      }
    });

    // Update or create linked Collaboration record
    let collab = await prisma.collaboration.findUnique({
      where: {
        campaignId_creatorProfileId: {
          campaignId,
          creatorProfileId: application.creatorProfileId
        }
      }
    });

    const collabTargetStatus =
      upperStatus === "ACCEPTED"
        ? "ACCEPTED"
        : upperStatus === "SHORTLISTED"
        ? "SHORTLISTED"
        : "REJECTED";

    if (collab) {
      collab = await prisma.collaboration.update({
        where: { id: collab.id },
        data: { status: collabTargetStatus }
      });
    } else {
      collab = await prisma.collaboration.create({
        data: {
          campaignId,
          creatorProfileId: application.creatorProfileId,
          brandProfileId: brandProfile.id,
          status: collabTargetStatus,
          agreedAmount: campaign.budget,
          currency: "INR",
          deliverableTerms: campaign.deliverables,
          deadline: campaign.deadline
        }
      });
    }

    // If accepted and no deliverables exist yet, create initial deliverables from campaign terms
    if (upperStatus === "ACCEPTED") {
      const existingDelivs = await prisma.collaborationDeliverable.count({
        where: { collaborationId: collab.id }
      });

      if (existingDelivs === 0) {
        await prisma.collaborationDeliverable.create({
          data: {
            collaborationId: collab.id,
            title: "Primary Campaign Deliverable",
            description: campaign.deliverables || "Standard sponsored content integration",
            dueDate: campaign.deadline || new Date(Date.now() + 14 * 86400000)
          }
        });
      }
    }

    // Notify creator
    await prisma.notification.create({
      data: {
        userId: application.creatorProfile.userId,
        title: `Application ${upperStatus} for "${campaign.title}"`,
        message:
          upperStatus === "ACCEPTED"
            ? `Congratulations! Brand accepted your application. Collaboration workspace is now active.`
            : `Your application status for "${campaign.title}" was updated to ${upperStatus}.`,
        type: "APPLICATION_STATUS",
        linkUrl: `/collaborations/${collab.id}`
      }
    });

    res.json({
      success: true,
      message: `Application marked as ${upperStatus}`,
      application,
      collaborationId: collab.id
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Brand Creator Discovery Catalog
 * Filters creators by verified metrics, niches, platforms, and keyword
 */
const discoverCreators = async (req, res, next) => {
  try {
    const { query, niche, platform, minFollowers } = req.query;
    const { page, limit, skip } = clampPagination(req.query, { defaultLimit: 15, maxLimit: 50 });

    const whereClause = {};

    if (niche) {
      whereClause.niches = { has: sanitizeString(niche, 40).toLowerCase() };
    }

    if (platform) {
      const upper = sanitizeString(platform, 20).toUpperCase();
      if (["YOUTUBE", "INSTAGRAM", "TWITCH"].includes(upper)) {
        whereClause.socialAccounts = {
          some: {
            platform: upper,
            status: "CONNECTED"
          }
        };
      }
    }

    if (query) {
      const cleanQuery = sanitizeString(query, 100);
      if (cleanQuery) {
        whereClause.OR = [
          { bio: { contains: cleanQuery, mode: "insensitive" } },
          { user: { name: { contains: cleanQuery, mode: "insensitive" } } }
        ];
      }
    }

    const parsedMinFollowers =
      minFollowers !== undefined ? parsePositiveNumber(minFollowers, { min: 0, max: 1e9 }) : null;

    const [creators, total] = await Promise.all([
      prisma.creatorProfile.findMany({
        where: whereClause,
        include: {
          user: { select: { id: true, name: true } },
          socialAccounts: { where: { status: "CONNECTED" } },
          contents: { take: 3, orderBy: { viewCount: "desc" } }
        },
        skip,
        take: limit,
        orderBy: { updatedAt: "desc" }
      }),
      prisma.creatorProfile.count({ where: whereClause })
    ]);

    // Format safe verified discovery cards and apply numeric minFollowers filter
    let discoveryList = creators.map((cr) => {
      const parsedFollowers = parseInt(String(cr.followers || "0").replace(/[^0-9]/g, ""), 10);
      const numericReach = Number.isFinite(parsedFollowers) ? parsedFollowers : 0;

      return {
        creatorId: cr.id,
        name: cr.user.name,
        bio: cr.bio || "Content Creator & Influencer",
        niches: cr.niches,
        connectedPlatforms: cr.socialAccounts.map((s) => ({
          platform: s.platform,
          username: s.username,
          avatarUrl: s.avatarUrl
        })),
        verifiedReach: numericReach || cr.followers || "Not synced",
        numericReach,
        avgViews: cr.avgViews || "N/A",
        featuredContent: cr.contents.map((c) => ({
          title: c.title,
          thumbnailUrl: c.thumbnailUrl,
          viewCount: c.viewCount
        })),
        isMouSigned: cr.isMouSigned
      };
    });

    if (parsedMinFollowers !== null && parsedMinFollowers > 0) {
      discoveryList = discoveryList.filter((c) => c.numericReach >= parsedMinFollowers);
    }

    res.json({
      success: true,
      creators: discoveryList,
      pagination: {
        total: parsedMinFollowers && parsedMinFollowers > 0 ? discoveryList.length : total,
        page,
        limit,
        totalPages: Math.ceil(
          (parsedMinFollowers && parsedMinFollowers > 0 ? discoveryList.length : total) / limit
        )
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getBrandProfile,
  updateBrandProfile,
  createCampaign,
  updateCampaign,
  getCampaigns,
  getApplicants,
  updateApplicationStatus,
  discoverCreators
};
