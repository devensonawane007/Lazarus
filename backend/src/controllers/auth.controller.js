const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const prisma = require("../db/prisma");
const { JWT_SECRET } = require("../middleware/auth.middleware");
const {
  isValidEmail,
  validatePassword,
  sanitizeString,
  parseStringArray
} = require("../utils/validate");

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

// Security: Never permit public self-registration as ADMIN.
const PUBLIC_ROLES = ["CREATOR", "BRAND", "INVESTOR"];

const normalizePublicRole = (role) => {
  if (!role || typeof role !== "string") return "CREATOR";
  const upper = role.toUpperCase().trim();
  if (PUBLIC_ROLES.includes(upper)) {
    return upper;
  }
  return null;
};

/**
 * Register new user
 */
const register = async (req, res, next) => {
  try {
    const { email, password, name, role, companyName, organization, niches } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: "A valid email address is required"
      });
    }

    const cleanName = sanitizeString(name, 120);
    if (cleanName.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Name must be at least 2 characters"
      });
    }

    const pwdCheck = validatePassword(password);
    if (!pwdCheck.valid) {
      return res.status(400).json({
        success: false,
        message: pwdCheck.message
      });
    }

    const assignedRole = normalizePublicRole(role);
    if (!assignedRole) {
      return res.status(403).json({
        success: false,
        message: "Invalid or disallowed role for public registration"
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail }
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists"
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // Create user with corresponding role profile in a transaction
    const user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          name: cleanName,
          role: assignedRole
        }
      });

      if (assignedRole === "CREATOR") {
        await tx.creatorProfile.create({
          data: {
            userId: newUser.id,
            niches: parseStringArray(niches, { maxItems: 15, maxItemLength: 40, caseTransform: "lower" })
          }
        });
      } else if (assignedRole === "BRAND") {
        await tx.brandProfile.create({
          data: {
            userId: newUser.id,
            companyName: sanitizeString(companyName, 120) || cleanName
          }
        });
      } else if (assignedRole === "INVESTOR") {
        await tx.investorProfile.create({
          data: {
            userId: newUser.id,
            organization: sanitizeString(organization, 120)
          }
        });
      }

      return await tx.user.findUnique({
        where: { id: newUser.id },
        include: {
          creatorProfile: true,
          brandProfile: true,
          investorProfile: true
        }
      });
    });

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    const { passwordHash: _, ...safeUser } = user;

    res.status(201).json({
      success: true,
      message: "User registered successfully",
      token,
      user: safeUser
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Login user (email-only lookup to prevent name-collision impersonation)
 */
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password || typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({
        success: false,
        message: "Email and password are required"
      });
    }

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        creatorProfile: true,
        brandProfile: true,
        investorProfile: true
      }
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials"
      });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials"
      });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    const { passwordHash: _, ...safeUser } = user;

    res.json({
      success: true,
      message: "Login successful",
      token,
      user: safeUser
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get current authenticated user profile
 */
const getMe = async (req, res) => {
  res.json({
    success: true,
    user: req.user
  });
};

/**
 * Update current authenticated user account name
 */
const updateMe = async (req, res, next) => {
  try {
    const cleanName = sanitizeString(req.body?.name, 120);
    if (cleanName.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Name must be at least 2 characters"
      });
    }

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: { name: cleanName },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        creatorProfile: true,
        brandProfile: true,
        investorProfile: true
      }
    });

    res.json({
      success: true,
      message: "Account updated successfully",
      user: updated
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Change password for authenticated user
 */
const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || typeof currentPassword !== "string") {
      return res.status(400).json({
        success: false,
        message: "Current password is required"
      });
    }

    const pwdCheck = validatePassword(newPassword);
    if (!pwdCheck.valid) {
      return res.status(400).json({
        success: false,
        message: pwdCheck.message
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message: "New password must be different from current password"
      });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Current password is incorrect"
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: req.user.id },
      data: { passwordHash }
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        action: "USER_PASSWORD_CHANGED",
        resourceType: "USER",
        resourceId: req.user.id
      }
    });

    res.json({
      success: true,
      message: "Password updated successfully"
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getMe,
  updateMe,
  changePassword
};
